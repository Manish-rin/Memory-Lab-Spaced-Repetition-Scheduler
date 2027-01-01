"""Group-based estimates, with explicit fallbacks for new words and histories."""
import csv
import json
import math
import re
import unicodedata
from collections import Counter
from pathlib import Path

import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.linalg import lsqr

from memory_lab import snapshot
from memory_lab.phase1 import run
from memory_lab.ssp import dhp_step, policy, replay, schedule

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
DIFFICULTY = DATA / "raw/opensource_dataset_difficulty.tsv"
LOGS = DATA / "raw/maimemo_sample.csv"
PROCESSED = DATA / "processed"
ENGLISH = re.compile("[a-z]+(?:['-][a-z]+)*")


def normalize(text):
    return " ".join(unicodedata.normalize("NFKC", text).split()).replace("’", "'")


def fragments(text):
    padded = "^" + text + "$"
    return Counter(padded[i:i+k] for k in (2, 3) for i in range(len(padded)-k+1))


class SpellingModel:
    """Ridge regression on adjacent letter pairs and triples. Predict initial band only."""
    def __init__(self, examples):
        rows = [fragments(w) for w, _ in examples]
        frequency = Counter(part for row in rows for part in row)
        self.columns = {p: i for i, p in enumerate(sorted(p for p in frequency if frequency[p] >= 5))}
        self.center = np.mean([d for _, d in examples])
        target = np.array([d for _, d in examples]) - self.center
        self.coef = lsqr(self.matrix(rows), target, damp=math.sqrt(40), iter_lim=80)[0]

    @classmethod
    def from_weights(cls, center, weights):
        model = cls.__new__(cls)
        model.center = center
        model.columns = {part: i for i, part in enumerate(weights)}
        model.coef = np.array(list(weights.values()))
        return model

    def matrix(self, rows):
        indices, values, offsets = [], [], [0]
        for row in rows:
            for key, count in row.items():
                if key in self.columns:
                    indices.append(self.columns[key])
                    values.append(count)
            offsets.append(len(values))
        return csr_matrix((values, indices, offsets), shape=(len(rows), len(self.columns)), dtype=float)

    def estimate(self, text):
        if not ENGLISH.fullmatch(text) or not 2 <= len(text) <= 25:
            return None
        parts = fragments(text)
        x = self.matrix([parts])
        if x.nnz < len(parts) / 2:
            return None
        return int(np.clip(round(self.center + (x @ self.coef)[0]), 1, 10))


def table(path):
    with path.open(encoding="utf8", newline="") as file:
        yield from csv.DictReader(file, delimiter="\t")


def prepare():
    """Refresh the Phase 1 output when either source file or preprocessing changes."""
    sources = [DIFFICULTY, LOGS, Path(__file__).with_name("phase1.py"),
               Path(__file__).with_name("reviews.sql")]
    outputs = [PROCESSED / name for name in ("halflives.tsv", "observations.tsv", "summary.json")]
    if not all(p.exists() for p in outputs) or (
        LOGS.exists() and max(p.stat().st_mtime for p in sources) > min(p.stat().st_mtime for p in outputs)
    ):
        run(PROCESSED, logs=LOGS, difficulty=DIFFICULTY)


class Planner:
    def __init__(self):
        policy()  # Solve once before accepting requests.
        self.curves = {}
        self.stats = {}
        self.words = {}
        self.folded = {}
        self.model = None
        if not DIFFICULTY.is_file():
            if snapshot.SNAPSHOT.is_file():
                data = snapshot.read()
                self.words = dict(data["words"])
                self.folded = {k.casefold(): v for k, v in self.words.items()}
                self.model = SpellingModel.from_weights(data["center"], data["weights"])
                self.stats = data["stats"]
                for key, (h, count, points) in data["groups"].items():
                    band, times, answers = key.split("|")
                    self.curves[int(band), times, answers] = dict(h=h, count=count, points=points)
            return
        self.words = {normalize(r["w"]): int(r["d"]) for r in table(DIFFICULTY)}
        self.folded = {k.casefold(): v for k, v in self.words.items()}
        examples = [(w, d) for w, d in self.folded.items() if ENGLISH.fullmatch(w)]
        if examples:
            self.model = SpellingModel(examples)
        outputs = ("halflives.tsv", "observations.tsv", "summary.json")
        if not LOGS.is_file() and not all((PROCESSED / name).is_file() for name in outputs):
            return
        prepare()
        self.stats = json.loads((PROCESSED / "summary.json").read_text())
        for r in table(PROCESSED / "halflives.tsv"):
            key = (int(r["d"]), r["t_history"], r["r_history"])
            if int(r["group_cnt"]) >= 30:
                self.curves[key] = dict(h=float(r["halflife"]), count=int(r["group_cnt"]), points=[])
        for r in table(PROCESSED / "observations.tsv"):
            key = (int(r["d"]), r["t_history"], r["r_history"])
            p = float(r["p_recall"])
            if key in self.curves and 0 < p < 1:
                self.curves[key]["points"].append([int(r["delta_t"]), int(r["total_cnt"]), p])

        self.stats.update(word_count=len(self.words), group_count=len(self.curves))

    def lookup(self, text):
        word = normalize(text)
        folded = word.casefold()
        known = self.words.get(word, self.words.get(folded, self.folded.get(folded)))
        if known is not None:
            return known, "dataset"
        if not self.words:
            # Keep the worked example reproducible without distributing learner data.
            return (7 if folded == "serendipity" else 6), "starter"
        estimate = self.model.estimate(folded) if self.model else None
        if estimate is None:
            return 6, "default"
        return estimate, "spelling"

    def matching_curve(self, band, history):
        """A comparison requires the entire ordered history, in whole days."""
        if any(days != int(days) for days, _ in history):
            return None
        gaps = "0" + "".join(f",{int(days)}" for days, _ in history)
        answers = "0" + "".join(f",{int(answer)}" for _, answer in history)
        return self.curves.get((band, gaps, answers))

    def forecast(self, word, history, goal, override=None, method="threshold"):
        band, source = self.lookup(word)
        d = override or band
        if method == "ssp":
            return dict(word=normalize(word), band=d, suggested=band, source=source,
                        method=method, stats=self.stats,
                        comparison=self.matching_curve(d, history),
                        **schedule(d, history))
        if method != "threshold":
            raise ValueError("Unknown scheduling method")
        initial = d
        fit = self.curves.get((d, "0", "0"))
        if fit is None:
            _, h, trace = replay(d, history)
            return dict(word=normalize(word), band=d, suggested=band, source=source,
                        half=h, interval=-h * math.log2(goal / 100), fit=None, steps=0,
                        capped=any(step["capped"] for step in trace), stats=self.stats,
                        method=method)
        h = fit["h"]
        t = r = "0"
        fallback_steps = 0
        capped = False
        for gap, success in history:
            t += "," + str(int(gap) if gap == int(gap) else gap)
            r += "," + str(int(success))
            exact = self.curves.get((initial, t, r))
            if exact:
                fit, h, fallback_steps = exact, exact["h"], 0
                capped = False
                if not success:
                    d = min(18, d + 2)
            else:
                d, next_h = dhp_step(d, h, gap, success)
                # The negative exponent on miss probability diverges near zero.
                # A very early lapse must not lengthen a learner's schedule.
                if not success and next_h > h:
                    capped = True
                else:
                    h = next_h
                fallback_steps += 1
        # Continuous crossing of the learner's selected retention threshold.
        interval = -h * math.log2(goal / 100)
        return dict(word=normalize(word), band=initial, suggested=band, source=source,
                    half=h, interval=interval, fit=fit, steps=fallback_steps,
                    capped=capped, stats=self.stats, method=method)
