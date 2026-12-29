"""Test the full policy, including cycles at the highest difficulty."""
from bisect import bisect_right
import math

import numpy as np
import pytest
from scipy.sparse import csr_matrix, eye
from scipy.sparse.linalg import spsolve

from memory_lab.ssp import GRID, TARGET, bucket, initial_half, policy, schedule


def test_grid_and_terminal():
    assert len(GRID) == 152
    assert GRID[0] == pytest.approx(1.05 ** -30)
    assert np.allclose(GRID[1:-1] / GRID[:-2], 1.05)
    assert np.array_equal(bucket(GRID), np.arange(len(GRID)))
    assert bucket(.01) == 0
    assert bucket(359.9999) == 150
    assert bucket(360) == 151
    s = policy()
    assert not s.days[:, -1].any() and not s.cost[:, -1].any()
    assert s.evaluate(9, 359.99)["interval"] == 1
    for h in [360, 361, 1200]:
        assert s.evaluate(9, h) == dict(candidates=[], seconds=0., interval=None)


def test_reference_dhp_history():
    assert 2**(-1/initial_half(7)) == pytest.approx(.575)
    a = schedule(7, [(1, True)])
    assert a['half'] == pytest.approx(9.73057826945)
    assert a['interval'] == 2
    assert a['seconds'] == pytest.approx(29.32324978)
    assert len(a['candidates']) == 17
    assert a['candidates'][1]['p'] == pytest.approx(.867215453)
    assert a['seconds'] == min(c["seconds"] for c in a["candidates"])
    assert a['trace'][0]['probability'] == pytest.approx(.575)
    b = schedule(7, [(1, True), (2, False)])
    assert b["half"] == pytest.approx(a["candidates"][1]["failure"]["half"])
    assert b["difficulty"] == 9
    assert schedule(10, [(1, False)] * 8)["difficulty"] == 18
    assert schedule(7, [(.001, False)])["capped"]
    assert schedule(1, [(1, True), (3, True), (7, True), (20, True)])["interval"] is None


def test_policy_by_independent_linear_system():
    """Evaluate the policy exactly as (I-P)J=g and check ALL alternative actions.

    Reconstruct dynamics with scalar math and binary search, independently of the
    vectorized action generator, convergence checks and browser responses.
    """
    plan = policy()
    width = len(GRID) - 1
    size = 18 * width
    rows, cols, probs = [], [], []
    immediate = np.zeros(size)

    def index(d, h):
        if h >= 360:
            return size
        return (d - 1) * width + max(0, bisect_right(GRID, h) - 1)

    def branches(d, h, t):
        p = math.pow(2, -t/h)
        u = math.log(1-p)
        z, x = math.log(h), math.log(d)
        yes = h * (1 + math.exp(3.81 - .534*x - .127*z + .97*u))
        no = math.exp(-.041 - .041*x + .377*z - .227*u)
        return p, index(d, yes), index(min(18, d+2), no)

    states = [(d, float(h)) for d in range(1, 19) for h in GRID[:-1]]
    for i, (d, h) in enumerate(states):
        t = int(plan.days[d-1, i % width])
        assert 1 <= t <= max(1, round(-h * math.log2(.3)))
        p, yes, no = branches(d, h, t)
        immediate[i] = 3*p + 9*(1-p)
        for dest, prob in ((yes,p), (no,1-p)):
            if dest != size:
                rows.append(i)
                cols.append(dest)
                probs.append(prob)
    transition = csr_matrix((probs, (rows, cols)), shape=(size, size))
    exact = np.r_[spsolve(eye(size, format="csr") - transition, immediate), 0.]
    np.testing.assert_allclose(exact[:-1], plan.cost[:, :-1].ravel(), atol=1e-8, rtol=0)
    for i, (d, h) in enumerate(states):
        for day in range(1, max(1, round(-h * math.log2(.3))) + 1):
            p, yes, no = branches(d, h, day)
            alternative = p*(3+exact[yes]) + (1-p)*(9+exact[no])
            assert alternative >= exact[i] - 1e-8
    assert np.all(exact >= 0)
