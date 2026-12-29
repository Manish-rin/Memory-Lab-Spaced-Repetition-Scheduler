import math

import pytest
from fastapi.testclient import TestClient

from memory_lab.forecast import DIFFICULTY, LOGS, PROCESSED, dhp_step
from memory_lab.web import create_app


@pytest.fixture(scope="module")
def client():
    if not DIFFICULTY.exists() or not (LOGS.exists() or (PROCESSED/"observations.tsv").exists()):
        pytest.skip("Requires the local MaiMemo sample")
    with TestClient(create_app()) as server:
        if server.app.state.planner.stats.get("input_reviews") != 1_081_771:
            pytest.skip("Expected counts refer to the original local sample")
        yield server


def test_reference_equations():
    d, h = dhp_step(7, 9.8543, 1, True)
    assert d == 7 and h == pytest.approx(18.5213168)
    d, h = dhp_step(7, 9.8543, 1, False)
    assert d == 9 and h == pytest.approx(3.86611157)


def test_example_and_goal(client):
    assert client.get("/").status_code == 200
    for goal in (60, 80, 95):
        result = client.post("/api/forecast", json={
            "word": "  Serendipity ", "goal": goal,
            "history": [{"days": 1, "recalled": True}]
        }).json()
        assert result["source"] == "dataset" and result["band"] == 7
        assert result["fit"]["count"] == 11616 and result["steps"] == 0
        assert result["half"] == 9.8543
        assert 2 ** (-result["interval"]/result["half"]) == pytest.approx(goal/100)


def test_unknown_and_override(client):
    for word, expected in [("prelearningness", "spelling"), ("विज्ञान", "default"),
                           ("a new expression", "default")]:
        result = client.post("/api/forecast", json={"word": word, "override": 1}).json()
        assert result["source"] == expected
        assert result["band"] == 1 and result["half"] == 5.7815


def test_lapse_and_custom_history(client):
    for success in (False, True):
        result = client.post("/api/forecast", json={
            "word":"Serendipity", "history":[{"days":1,"recalled":True},
                                             {"days":0.0001,"recalled":success}]
        }).json()
        assert result["steps"] == 1 and math.isfinite(result["half"])
        assert (result["half"] > 9.8543) == success
        assert result["capped"] != success


@pytest.mark.parametrize("options", [{"word":" "}, {"goal":100}, {"override":11},
                                      {"history":[{"days":0,"recalled":True}]}])
def test_invalid_input(options, monkeypatch, tmp_path):
    monkeypatch.setattr("memory_lab.forecast.DIFFICULTY", tmp_path / "missing.tsv")
    with TestClient(create_app()) as client:
        assert client.post("/api/forecast", json={"word":"art", **options}).status_code == 422


def test_ssp_method_and_legacy(client):
    data = {"word":"Serendipity", "history":[{"days":1, "recalled":True}]}
    legacy = client.post("/api/forecast", json=data).json()
    assert legacy["method"] == "threshold" and legacy["interval"] == pytest.approx(3.172376)
    for goal in (60, 95):
        result = client.post("/api/forecast", json=dict(data, method="ssp", goal=goal)).json()
        assert result["interval"] == 2 and result["method"] == "ssp"
        assert result["half"] == pytest.approx(9.730578)
    assert client.post("/api/forecast", json=dict(data, method="invalid")).status_code == 422


def test_ssp_unknown_and_finished(client):
    history = [{"days":days, "recalled":True} for days in (1,3,7,20)]
    res = client.post("/api/forecast", json={"word":"नया शब्द", "override":1,
                      "method":"ssp", "history":history}).json()
    assert res["source"] == "default"
    assert res["interval"] is None and res["half"] >= 360 and res["seconds"] == 0


def test_starter_without_private_data(tmp_path, monkeypatch):
    monkeypatch.setattr("memory_lab.forecast.DIFFICULTY", tmp_path / "missing.tsv")
    with TestClient(create_app()) as client:
        data = {"word": "Serendipity", "history": [{"days": 1, "recalled": True}]}
        result = client.post("/api/forecast", json=dict(data, method="ssp")).json()
        assert result["source"] == "starter" and result["band"] == 7
        assert result["interval"] == 2 and result["half"] == pytest.approx(9.730578)
        default = client.post("/api/forecast", json={"word": "अनुभव"}).json()
        assert default["band"] == 6 and default["fit"] is None
        result = client.post("/api/forecast", json=dict(data, override=3)).json()
        assert result["band"] == 3 and result["fit"] is None
        assert 2 ** (-result["interval"] / result["half"]) == pytest.approx(.8)


def test_difficulty_table_without_logs(tmp_path, monkeypatch):
    table = tmp_path / "difficulty.tsv"
    table.write_text("w\td\nexample\t5\n", encoding="utf8")
    monkeypatch.setattr("memory_lab.forecast.DIFFICULTY", table)
    monkeypatch.setattr("memory_lab.forecast.LOGS", tmp_path / "missing.csv")
    monkeypatch.setattr("memory_lab.forecast.PROCESSED", tmp_path)
    with TestClient(create_app()) as client:
        result = client.post("/api/forecast", json={"word": "Example"}).json()
        assert result["source"] == "dataset" and result["band"] == 5
        assert result["fit"] is None and result["half"] > 0
