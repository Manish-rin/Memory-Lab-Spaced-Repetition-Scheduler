"""Export noncommercial, aggregate MaiMemo model data for offline forecasts.

Source: MaiMemo Student Memory Logs, Ye, Su & Cao (2022), CC BY-NC 4.0.
Run explicitly after processing the authorized sample. The hosted build only
reads the reviewed snapshot, never the underlying log or word table.
"""
import gzip
import json
from pathlib import Path

SNAPSHOT = Path(__file__).with_name("maimemo.json.gz")


def read():
    with gzip.open(SNAPSHOT, "rt", encoding="utf8") as stream:
        return json.load(stream)


def export(planner, destination):
    if not planner.model or not all((d, "0", "0") in planner.curves for d in range(1, 11)):
        raise ValueError("Need the word ratings and fitted curves for all ten bands")
    model = planner.model
    # Only publish word ratings, learned weights and pooled group observations.
    groups = {}
    for (band, times, answers), fit in sorted(planner.curves.items()):
        if fit["count"] < 30 or not fit["points"]:
            continue
        points = sorted([t, n, p] for t, n, p in fit["points"])
        if sum(n for _, n, _ in points) != fit["count"]:
            raise ValueError("Group totals disagree with fitted observations")
        groups[f"{band}|{times}|{answers}"] = [fit["h"], fit["count"], points]
    payload = {
        "source": "MaiMemo Student Memory Logs, Ye, Su & Cao (2022), adapted ratings and group fits",
        "url": "https://huggingface.co/datasets/Maimemo/student-memory-logs",
        "license": "https://creativecommons.org/licenses/by-nc/4.0/",
        "words": list(planner.words.items()),
        "center": float(model.center),
        "weights": {part: float(model.coef[i]) for part, i in model.columns.items()},
        "groups": groups,
        "stats": {"pooled_reviews": planner.stats["pooled_reviews"],
                  "word_count": len(planner.words), "group_count": len(groups)},
    }
    encoded = json.dumps(payload, separators=(",", ":"), allow_nan=False).encode()
    destination.write_bytes(gzip.compress(encoded, compresslevel=9, mtime=0))
    return payload["stats"]


if __name__ == "__main__":
    from memory_lab.forecast import Planner, DIFFICULTY, LOGS

    if not (DIFFICULTY.is_file() and LOGS.is_file()):
        raise SystemExit("Supply both local MaiMemo inputs before exporting.")
    print(export(Planner(), SNAPSHOT))
