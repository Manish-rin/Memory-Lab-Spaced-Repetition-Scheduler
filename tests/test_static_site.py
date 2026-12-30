"""Compare the actual browser build with the data-free Python API."""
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
def test_static_matches_starter(tmp_path, monkeypatch):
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
        for band in [None, *range(1, 11)]:
            for history in histories:
                word = "Serendipity" if history else "नया शब्द"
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
        if want["method"] == "threshold":
            assert got["interval"] == pytest.approx(want["interval"])
            continue
        assert got["difficulty"] == want["difficulty"]
        assert got["interval"] == want["interval"]
        assert got["seconds"] == pytest.approx(want["seconds"])
        for key in ("p", "seconds"):
            assert [c[key] for c in got["candidates"]] == pytest.approx(
                [c[key] for c in want["candidates"]])
