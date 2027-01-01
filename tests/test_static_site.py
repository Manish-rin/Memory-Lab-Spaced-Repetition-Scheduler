"""Compare the actual browser build with the Python API."""
import json
import shutil
import subprocess

import pytest

from memory_lab import forecast
from memory_lab.static_site import ASSETS, build


def test_static_build(tmp_path):
    build(tmp_path)
    paths = {path.relative_to(tmp_path).as_posix() for path in tmp_path.rglob("*") if path.is_file()}
    assert paths == {*ASSETS, "policy.js", "index.html", "_headers"}
    html = (tmp_path / "index.html").read_text(encoding="utf8")
    assert html.index("policy.js") < html.index("browser-planner.js") < html.index("app.js")
    assert "connect-src 'none'" in (tmp_path / "_headers").read_text()
    (tmp_path / "unexpected.csv").touch()
    with pytest.raises(ValueError, match="Unexpected file"):
        build(tmp_path)


def test_public_revision(tmp_path, monkeypatch):
    revision = "abcd1234" * 5
    monkeypatch.setenv("COMMIT_REF", revision)
    build(tmp_path)
    index = tmp_path / "index.html"
    assert f'<meta name="git-commit" content="{revision}">' in index.read_text(encoding="utf8")
    monkeypatch.setenv("COMMIT_REF", "not-a-commit")
    build(tmp_path)
    assert 'name="git-commit"' not in index.read_text(encoding="utf8")


@pytest.mark.skipif(not shutil.which("node"), reason="Browser parity test needs Node.js")
def test_static_matches_sample(tmp_path, monkeypatch):
    build(tmp_path)
    monkeypatch.setattr(forecast, "DIFFICULTY", tmp_path / "missing.tsv")
    planner = forecast.Planner()
    cases = []
    expected = []
    histories = [
        [], [(1, True)], [(1, True), (2, False)], [(.00001, False)],
        [(1, False)] * 10 + [(4.25, True)], [(i, True) for i in (1, 3, 7, 20)],
    ]
    for method in ("ssp", "threshold"):
        for band in [None, *range(1, 11), "apple", "acquiesce", "prelearningness", "world"]:
            word_override = band if isinstance(band, str) else None
            if word_override:
                band = None
            for history in histories:
                word = word_override or ("Serendipity" if history else "नया शब्द")
                cases.append(dict(word=word, override=band, method=method, goal=83,
                                  history=[dict(days=t, recalled=r) for t, r in history]))
                expected.append(planner.forecast(word, history, 83, band, method))
    script = """
    const fs = require('node:fs');
    const vm = require('node:vm');
    for (const name of ['policy.js','browser-planner.js'])
      vm.runInThisContext(fs.readFileSync(name, 'utf8'));
    console.log(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(browserForecast)));
    """
    result = subprocess.run(["node", "-e", script], input=json.dumps(cases), cwd=tmp_path,
                            capture_output=True, check=True, text=True)
    actual = json.loads(result.stdout)
    assert len(actual) == len(expected)
    for got, want in zip(actual, expected):
        assert got["half"] == pytest.approx(want["half"])
        for key in ("band", "method", "source", "capped"):
            assert got[key] == want[key]
        assert got.get("comparison") == want.get("comparison")
        if want["method"] == "threshold":
            assert got["fit"] == want["fit"]
            assert got["steps"] == want["steps"]
            assert got["interval"] == pytest.approx(want["interval"])
            continue
        assert got["difficulty"] == want["difficulty"]
        assert got["interval"] == want["interval"]
        assert got["seconds"] == pytest.approx(want["seconds"])
        for key in ("p", "seconds"):
            assert [c[key] for c in got["candidates"]] == pytest.approx(
                [c[key] for c in want["candidates"]])


def test_snapshot_support_and_clean_checkout(monkeypatch, tmp_path):
    monkeypatch.setattr(forecast, "DIFFICULTY", tmp_path / "missing")
    planner = forecast.Planner()
    assert planner.stats == {"word_count": 17079, "group_count": 2185, "pooled_reviews": 1058828}
    assert len(planner.words) == planner.stats["word_count"]
    assert len(planner.curves) == planner.stats["group_count"]
    assert planner.lookup("  APPLE ") == (1, "dataset")
    assert planner.lookup("acquiesce") == (10, "dataset")
    assert planner.lookup("prelearningness") == (3, "spelling")
    assert planner.lookup("नया शब्द") == (6, "default")
    for fit in planner.curves.values():
        assert fit["count"] >= 30
        assert sum(n for _, n, _ in fit["points"]) == fit["count"]
    history = [(1, True)]
    ssp = planner.forecast("Serendipity", history, 80, method="ssp")
    threshold = planner.forecast("Serendipity", history, 80, method="threshold")
    assert ssp["comparison"] == threshold["fit"]
    assert ssp["comparison"]["count"] == 11616
    assert ssp["interval"] == 2 and threshold["half"] == 9.8543


@pytest.mark.skipif(not forecast.LOGS.is_file(), reason="Needs the local sample for comparison")
def test_snapshot_matches_local_sample(tmp_path):
    planner = forecast.Planner()
    if planner.stats.get("input_reviews") != 1_081_771:
        pytest.skip("Different local dataset")
    from memory_lab import snapshot
    import gzip

    path = tmp_path / "check.gz"
    snapshot.export(planner, path)
    rebuilt = json.loads(gzip.decompress(path.read_bytes()))
    released = snapshot.read()
    assert rebuilt.pop("weights") == pytest.approx(released.pop("weights"), abs=1e-6)
    assert rebuilt == released
