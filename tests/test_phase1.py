from math import log

import numpy as np
import pandas as pd
import pytest

from memory_lab.phase1 import (POINT, aggregate_logs, difficulty_band, fit_curves,
                               pair_histories, run)


def observations(*rows):
    return pd.DataFrame(rows, columns=POINT + ["p_recall", "total_cnt"])


def test_difficulty_bands():
    assert difficulty_band([0, .45, .4501, .55, .85, .8501, 1]).tolist() == [10,10,9,8,2,1,1]
    with pytest.raises(ValueError):
        difficulty_band(1.1)


def test_known_half_life_and_extreme_points():
    df = observations(*[(4, 2, "0", "0", t, 2**(-t/3), 20) for t in (1, 3, 6)],
                      (4, 2, "0", "0", 7, 0, 100), (4, 2, "0", "0", 2, 1, 90))
    row = fit_curves(df).iloc[0]
    assert (row.halflife, row.group_cnt, row.delays) == (3, 60, 3)


def test_weights_and_history_order():
    df = observations((2, 4, "0,1,2", "0,0,1", 1, .9, 10),
                      (2, 4, "0,1,2", "0,0,1", 2, .4, 100),
                      (2, 4, "0,1,2", "0,1,0", 2, .5, 4))
    h = fit_curves(df)
    expected = log(.5) * (10 + 400) / (10*log(.9) + 200*log(.4))
    assert h.halflife.tolist() == [round(expected, 4), 2.0]


def test_parent_requires_correct_history_delay_and_difficulty():
    df = observations((4, 2, "0", "0", 1, .75, 12),
                      (4, 2, "0", "0", 2, .5, 12),
                      (4, 3, "0,2", "0,1", 4, .5, 4),
                      (4, 3, "0,2", "0,0", 1, .5, 4),
                      (4, 3, "0,3", "0,1", 5, .5, 2),
                      (3, 3, "0,2", "0,1", 5, .5, 2))
    pairs = pair_histories(df, fit_curves(df))
    assert pairs.last_recall.tolist() == [0, 1]
    assert pairs.last_p_recall.tolist() == [.5, .5]
    assert pairs.halflife.tolist() == [1, 4]


def test_log_cleaning_and_pooling(tmp_path):
    log = tmp_path / "events.tsv"
    log.write_text("u\tw\ti\tt_history\tr_history\tdelta_t\tr\n"
                   "a\tx\t2\t0\t0\t1\t1\na\tx\t2\t0\t0\t1\t1\n"
                   "b\ty\t2\t0\t0\t1\t0\nc\tx\t2\t0\t1\t1\t1\n"
                   "d\tx\t3\t0,1\t0\t1\t0\ne\tz\t2\t0\t0\t1\t1\n"
                   "f\tx\t2\t0\t0\t0\t0\ng\tx\t2\t0\t0\t1\t2\n")
    diff = tmp_path / "difficulty.tsv"
    diff.write_text("w\td\nx\t1\ny\t1\n")
    points, audit = aggregate_logs(log, diff)
    assert points.p_recall.tolist() == [.5]
    assert audit == dict(input_reviews=8, duplicates_removed=1, already_known=1,
                         invalid_history=1, missing_difficulty=1, no_positive_interval=1,
                         invalid_numbers=1)
    assert aggregate_logs(log, diff, deduplicate=False)[0].p_recall.iloc[0] == 2/3
    assert set(aggregate_logs(log, None)[0].d) == {1, 10}


def test_aggregate_path(tmp_path):
    df = observations((1, 2, "0", "0", 1, .5, 10),
                      (1, 3, "0,1", "0,1", 2, .5, 6))
    path = tmp_path / "input.tsv"
    df.to_csv(path, sep="\t", index=False)
    audit = run(tmp_path, aggregate=path)
    assert audit["transitions"] == 1
    pairs = pd.read_csv(tmp_path / "transitions.tsv", sep="\t")
    assert pairs.halflife_increase.iloc[0] == 2


@pytest.mark.parametrize("p", [np.nan, -.1, 1.1, 0, 1])
def test_unusable_data(p):
    with pytest.raises(ValueError):
        fit_curves(observations((1, 2, "0", "0", 1, p, 1)))


def test_aggregate_rejects_mismatched_histories(tmp_path):
    path = tmp_path / "bad.tsv"
    observations((1, 3, "0,1", "0", 3, .6, 10)).to_csv(path, sep="\t", index=False)
    with pytest.raises(ValueError, match="histories"):
        run(tmp_path, aggregate=path)
