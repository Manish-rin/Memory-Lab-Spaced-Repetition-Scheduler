"""Build MaiMemo forgetting curves and paired half-lives for DHP training."""
import argparse
import json
from pathlib import Path

import duckdb
import numpy as np
import pandas as pd

STATE = ["d", "i", "t_history", "r_history"]
POINT = STATE + ["delta_t"]
RAW = Path("data/raw")


def difficulty_band(probability):
    """Assign the harder band at each exact boundary, e.g. 0.85 -> 2."""
    p = np.asarray(probability)
    if not np.all((0 <= p) & (p <= 1)):
        raise ValueError("Day-one recall must be in [0, 1]")
    return 10 - np.searchsorted(np.arange(45, 90, 5) / 100, p, side="left")


def aggregate_logs(path, difficulty_path, *, deduplicate=True):
    """Pool review events at identical histories, difficulty and delay."""
    with duckdb.connect(config={"threads": 2, "memory_limit": "2GB"}) as db:
        db.read_csv(str(path), delimiter="," if path.suffix == ".csv" else "\t",
                    header=True, all_varchar=True).create_view("raw_logs")
        db.execute(Path(__file__).with_name("reviews.sql").read_text())
        counts = dict(db.execute("SELECT status, count(*) FROM classified GROUP BY status").fetchall())
        audit = {"input_reviews": sum(counts.values())}
        eligible = counts.pop("eligible", 0)
        audit.update(counts)
        distinct = "DISTINCT" if deduplicate else ""
        db.execute(f"""CREATE TEMP TABLE reviews AS
            SELECT {distinct} u, w, i, t_history, r_history, delta_t, r
            FROM classified WHERE status='eligible'""")
        db.execute("DROP TABLE classified")
        remaining = db.execute("SELECT count(*) FROM reviews").fetchall()[0][0]
        audit["duplicates_removed"] = eligible - remaining
        if difficulty_path:
            words = pd.read_csv(difficulty_path, sep="\t", usecols=["w", "d"],
                                dtype={"w": str}, keep_default_na=False)
            if words.w.duplicated().any() or not words.d.isin(range(1, 11)).all():
                raise ValueError("Expected a single difficulty in 1..10 per word")
        else:
            words = db.execute("""SELECT w, avg(r) AS p_recall, count(*) AS total_cnt
                                  FROM reviews WHERE i=2 AND delta_t=1 GROUP BY w""").df()
            words["d"] = difficulty_band(words.p_recall)
        db.register("difficulty", words)
        points = db.execute("""
            SELECT d, i, t_history, r_history, delta_t, count(*) AS total_cnt,
                   sum(r)::BIGINT AS recalled, avg(r) AS p_recall
            FROM reviews JOIN difficulty USING (w)
            GROUP BY d, i, t_history, r_history, delta_t
            ORDER BY d, i, t_history, r_history, delta_t
        """).df()
        audit["missing_difficulty"] = remaining - int(points.total_cnt.sum())
    return points, audit


def read_aggregate(path):
    """Use the same pre-aggregated TSV as MaiMemo's data_preprocessing.py."""
    df = pd.read_csv(path, sep="\t", dtype={"t_history": str, "r_history": str},
                     float_precision="round_trip", keep_default_na=False,
                     usecols=POINT + ["p_recall", "total_cnt"])
    df = df.loc[df.i > 1]
    valid = (df.t_history.str.fullmatch(r"0(,[1-9][0-9]*)*")
             & df.r_history.str.fullmatch(r"0(,[01])*")
             & (df.t_history.str.count(",") == df.i - 2)
             & (df.r_history.str.count(",") == df.i - 2))
    if not valid.all():
        raise ValueError("Aggregate histories must start at 0 and contain i-1 entries")
    return df.sort_values(POINT).reset_index(drop=True)


def fit_curves(points):
    """Fit log(p) = slope * t with review-count weights and zero intercept."""
    if points.duplicated(POINT).any():
        raise ValueError("Expected one row per state and delay")
    if not (points.d.isin(range(1, 11)) & (points.i >= 2)
            & (points.delta_t > 0) & (points.delta_t % 1 == 0)
            & (points.total_cnt > 0) & (points.total_cnt % 1 == 0)
            & points.p_recall.between(0, 1)).all():
        raise ValueError("Invalid difficulty, repetition, delay, count or probability")
    valid = points.p_recall.between(0, 1, inclusive="neither")
    if not valid.any():
        raise ValueError("No non-extreme recall rates available for fitting")
    obs = points.loc[valid].copy()
    t, n = obs.delta_t.astype(float), obs.total_cnt
    obs["xy"] = n * t * np.log(obs.p_recall)
    obs["xx"] = n * t**2
    fits = obs.groupby(STATE, as_index=False).agg(
        xy=("xy", "sum"), xx=("xx", "sum"), group_cnt=("total_cnt", "sum"),
        delays=("delta_t", "size"))
    fits["halflife"] = (np.log(0.5) * fits.xx / fits.xy).round(4)
    return fits.drop(columns=["xy", "xx"])


def pair_histories(points, fits):
    """Find the parent by removing exactly one outcome and one elapsed interval."""
    child = fits.loc[fits.i > 2].copy()
    child["last_recall"] = child.r_history.str[-1].astype(int)
    child["previous_r"] = child.r_history.str.rsplit(",", n=1).str[0]
    parts = child.t_history.str.rsplit(",", n=1)
    child["previous_t"] = parts.str[0]
    child["last_interval"] = parts.str[-1].astype(int)
    child["previous_i"] = child.i - 1

    observed = points.loc[points.p_recall.between(0, 1, inclusive="neither"), POINT + ["p_recall"]]
    parent = observed.merge(fits[STATE + ["halflife"]], on=STATE, validate="many_to_one")
    parent = parent.rename(columns={"i": "previous_i", "r_history": "previous_r",
                                    "t_history": "previous_t", "delta_t": "last_interval",
                                    "p_recall": "last_p_recall", "halflife": "last_halflife"})
    keys = ["d", "previous_i", "previous_t", "previous_r", "last_interval"]
    pairs = child.merge(parent, on=keys, validate="many_to_one")
    pairs["halflife_increase"] = (pairs.halflife / pairs.last_halflife).round(4)
    return pairs.drop(columns=["previous_i", "previous_r", "previous_t"])


def run(output, *, logs=None, difficulty=None, aggregate=None, deduplicate=True):
    if aggregate is not None:
        points = read_aggregate(aggregate)
        audit = {"source": aggregate.name, "difficulty": "pre-aggregated"}
    else:
        points, audit = aggregate_logs(logs, difficulty, deduplicate=deduplicate)
        audit.update(source=logs.name, difficulty=difficulty.name if difficulty else "estimated")
    fits = fit_curves(points)
    pairs = pair_histories(points, fits)
    audit.update(pooled_reviews=int(points.total_cnt.sum()), points=len(points),
                 extreme_points=int(points.p_recall.isin([0, 1]).sum()),
                 fitted_reviews=int(fits.group_cnt.sum()), curves=len(fits),
                 single_delay_curves=int((fits.delays == 1).sum()),
                 transitions=len(pairs), unmatched_children=int((fits.i > 2).sum()) - len(pairs))
    output.mkdir(parents=True, exist_ok=True)
    for name, frame in [("observations", points), ("halflives", fits), ("transitions", pairs)]:
        frame.to_csv(output / f"{name}.tsv", sep="\t", index=False)
    (output / "summary.json").write_text(json.dumps(audit, indent=2) + "\n")
    return audit


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    source = cli.add_mutually_exclusive_group()
    source.add_argument("--logs", type=Path, help="Event CSV or TSV")
    source.add_argument("--aggregate", type=Path, help="MaiMemo forgetting-curve TSV")
    bands = cli.add_mutually_exclusive_group()
    bands.add_argument("--difficulty", type=Path, help="Published word-to-difficulty TSV")
    bands.add_argument("--estimate-difficulty", action="store_true", help="Use sample day-one rates")
    cli.add_argument("--keep-duplicates", action="store_true")
    cli.add_argument("--output", type=Path, default=Path("data/processed"))
    args = cli.parse_args()
    if args.aggregate and (args.difficulty or args.estimate_difficulty or args.keep_duplicates):
        cli.error("Raw review options cannot be used with --aggregate")
    audit = run(args.output, logs=args.logs or RAW / "maimemo_sample.csv",
                difficulty=None if args.estimate_difficulty else
                (args.difficulty or RAW / "opensource_dataset_difficulty.tsv"),
                aggregate=args.aggregate, deduplicate=not args.keep_duplicates)
    print(json.dumps(audit, indent=2))
