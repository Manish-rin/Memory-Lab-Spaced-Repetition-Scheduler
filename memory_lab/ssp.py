"""SSP-MMC for one item, following Ye, Su & Cao (KDD 2022), §§3–5.

Units: gaps and half-lives in days, costs in seconds of active review.
See 02_ssp_mmc.ipynb for the discretization and a worked Bellman update.
"""
import math
from functools import lru_cache

import numpy as np

TARGET = 360
RECALL_COST, FORGET_COST = 3, 9
MAX_D, LAPSE_INCREMENT = 18, 2
BASE = 1.05
MIN_POWER = -30
GRID = np.r_[BASE ** np.arange(MIN_POWER, math.ceil(math.log(TARGET, BASE))), float(TARGET)]
MIN_RECALL = .30
TOL = 1e-10


def initial_half(d):
    """Invert the reference model's day-one recall probability."""
    return -1 / math.log2(max(.925 - .05 * d, .025))


def after_lapse(d):
    return min(MAX_D, d + LAPSE_INCREMENT)


def outcomes(d, h, days):
    """Both DHP branches from the *same* pre-review difficulty. Also accepts arrays."""
    q = -np.expm1(-math.log(2) * days / h)
    success = h * (1 + math.exp(3.81) * d**(-.534) * h**(-.127) * q**.97)
    failure = math.exp(-.041) * d**(-.041) * h**.377 * q**(-.227)
    return 1 - q, success, failure


def dhp_step(d, h, gap, recalled):
    _, success, failure = outcomes(d, h, gap)
    return (d, float(success)) if recalled else (after_lapse(d), float(failure))


def replay(band, history):
    """Rebuild the continuous memory state from actual gaps, without grid drift."""
    h = initial_half(band)
    d = band
    trace = []
    for gap, success in history:
        before = h
        d, h = dhp_step(d, h, gap, success)
        # The study models whole-day reviews. Keep the app's safeguard for
        # fractional-day lapses only, outside the solver's action space.
        capped = gap < 1 and not success and h > before
        if capped:
            h = before
        trace.append(dict(d=d, h=h, probability=2**(-gap/before), capped=capped))
    return d, h, trace


def bucket(h):
    """Floor on a log grid. Only half-lives >= TARGET enter the terminal cell."""
    return np.maximum(0, np.searchsorted(GRID, h, side="right") - 1)


def max_delay(h):
    # Reference action set: nearest whole day to 30% recall, at least one day.
    return np.maximum(1, np.floor(-math.log2(MIN_RECALL) * h + .5).astype(int))


def actions(d, h):
    """Flat, contiguous blocks of candidate days, one block per half-life."""
    counts = np.atleast_1d(max_delay(h))
    ends = counts.cumsum()
    starts = ends - counts
    delays = np.arange(1, ends[-1] + 1) - np.repeat(starts, counts)
    p, success, failure = outcomes(d, np.repeat(h, counts), delays)
    return starts, delays, p, bucket(success), bucket(failure)


class Policy:
    """Undiscounted value iteration with a zero-cost absorbing target."""

    def __init__(self):
        self.cost = np.zeros((MAX_D, len(GRID)))
        self.days = np.zeros_like(self.cost, dtype=int)
        self.iterations = {}
        # A lapse can only raise difficulty, so solve the harder rows first.
        for d in range(MAX_D, 0, -1):
            self._solve_row(d)
        self.cost.flags.writeable = self.days.flags.writeable = False

    def _solve_row(self, d):
        starts, delays, p, yes, no = actions(d, GRID[:-1])
        row = self.cost[d - 1]
        harder = self.cost[after_lapse(d) - 1]
        # At d=18 both branches use the row being updated. Re-evaluate both.
        for iteration in range(1, 10001):
            q = p * (RECALL_COST + row[yes]) + (1 - p) * (FORGET_COST + harder[no])
            best = np.minimum.reduceat(q, starts)
            if np.max(np.abs(best - row[:-1])) < TOL:
                self.iterations[d] = iteration
                # For exact ties choose the longest delay, as in the descending C++ loop.
                counts = np.diff(np.r_[starts, len(q)])
                winners = np.where(q == np.repeat(best, counts), delays, 0)
                self.days[d - 1, :-1] = np.maximum.reduceat(winners, starts)
                return
            row[:-1] = best
        raise RuntimeError(f"SSP-MMC did not converge at difficulty {d}")

    def evaluate(self, d, h):
        """One Bellman minimization at the learner's precise current h.

        Future values come from the solved grid. Expose all choices so the
        website can explain the actual calculation without a second solver.
        """
        if not 1 <= d <= MAX_D or not math.isfinite(h) or h <= 0:
            raise ValueError("Invalid memory state")
        if h >= TARGET:
            return dict(interval=None, seconds=0.0, candidates=[])
        days = np.arange(1, int(max_delay(h)) + 1)
        p, yes, no = outcomes(d, h, days)
        iy, ino = bucket(yes), bucket(no)
        cy = self.cost[d - 1, iy]
        cn = self.cost[after_lapse(d)-1, ino]
        costs = p * (RECALL_COST + cy) + (1-p) * (FORGET_COST + cn)
        best = len(costs) - 1 - int(costs[::-1].argmin())
        candidates = [
            dict(day=int(t), p=float(prob), seconds=float(cost),
                 success=dict(half=float(y), grid=float(GRID[j]), future=float(vy)),
                 failure=dict(half=float(n), grid=float(GRID[k]), future=float(vn)))
            for t, prob, cost, y, n, j, k, vy, vn in zip(days, p, costs, yes, no, iy, ino, cy, cn)
        ]
        return dict(interval=best+1, seconds=float(costs[best]), candidates=candidates)


@lru_cache(maxsize=1)
def policy():
    return Policy()


def schedule(band, history):
    d, h, trace = replay(band, history)
    plan = policy().evaluate(d, h)
    return dict(**plan, half=h, difficulty=d, lapse_difficulty=after_lapse(d),
                initial=initial_half(band), trace=trace, target=TARGET,
                costs=[RECALL_COST, FORGET_COST], base=BASE, grid_size=len(GRID),
                capped=any(row["capped"] for row in trace))
