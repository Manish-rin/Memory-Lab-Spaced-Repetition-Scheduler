<p align="center"><img src="web/logo.svg" width="68" alt=""></p>
<h1 align="center">Memory Lab</h1>
<p align="center">A spaced repetition planner that shows you when to review a word and how it chose the date.</p>
<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="docs/scheduling.md">Scheduling maths</a> ·
  <a href="docs/data.md">Data preparation</a> ·
  <a href="docs/api.md">API</a>
</p>

![Memory Lab showing a review in two days and 87% predicted recall for Serendipity, using the optional MaiMemo word list](reports/planner.png)

**Try the opening example.** Imagine you learned *Serendipity* yesterday and remembered it today. Memory Lab recommends another review in **two days**. If you skip practice entirely, the model puts your chance of recall at 50% after about **9.7 days**. That second number is an estimate, never a deadline for forgetting.

## Quick start

Use Python 3.11 or newer. The project was tested with Python 3.14. From the repository root on macOS or Linux, run

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m memory_lab.web
```

On Windows PowerShell, use `py -m venv .venv` and `.\.venv\Scripts\Activate.ps1` for the first two steps.

Open [the planner](http://127.0.0.1:8765/) and leave the terminal running. Press **Ctrl+C** to stop the server.

**Starter mode works without a dataset.** It uses the same scheduler with editable starting ratings. Serendipity starts at 7/10 to reproduce the example. Other words and phrases start at 6/10. The [optional MaiMemo files](docs/data.md) enable word lookup, spelling estimates for unfamiliar English words and fitted forgetting curves.

## Plan your first review

1. Enter a word or phrase. Adjust its difficulty if it feels easier or harder than the suggested rating.
2. Choose **New**, **Learning** or **Familiar**. These mean no reviews, one success after a day, or a second success three days later. Use **Edit history** to provide your real answers and gaps.
3. Set **Last studied** and choose a scheduling method. Open **How was this calculated?** to explore the estimate and equations.
4. Select **Save word**. In **My words**, try recalling the meaning, then log the outcome. The planner uses the actual elapsed time to update your schedule.

| Method | What it optimizes | How to read the result |
| --- | --- | --- |
| **SSP-MMC** · default in the planner | Expected total practice time to reach a 360-day memory half-life | Compare whole-day options with **See why**. Scheduling stops at the target. |
| **Recall goal** | A chosen chance of remembering, from 60% to 95% | A higher target brings the next review closer. The interval may be shorter than a day. |

Saved words and review dates live in this browser’s local storage. Clearing site data removes them. The local server calculates forecasts. There are no accounts, automatic reminders or cloud sync.

## Explore the research

The app implements the per-item policy in [Ye, Su & Cao, KDD 2022](https://doi.org/10.1145/3534678.3539081) using the authors’ [published model parameters](https://github.com/maimemo/SSP-MMC). It does not reproduce the paper’s multi-item budget simulation or retrain its coefficients. Predicted recall and study time depend on model assumptions.

| Start here | What you will learn |
| --- | --- |
| [01 · Forgetting curves](01_forgetting_curves.ipynb) | Turn reviews into probabilities and derive half-life by weighted least squares. [Data guide](docs/data.md) |
| [02 · SSP-MMC](02_ssp_mmc.ipynb) | Replay a review, compare future costs and solve for the best delay. [Worked example](docs/scheduling.md) |
| [Forecast API](docs/api.md) | Use the [FastAPI server](memory_lab/web.py) independently of the [web interface](web/). |
| [Earlier model](legacy/) | Explore the previous gradient-boosting implementation and its original reports. |

Both notebooks include saved outputs. To rerun them, select the virtual environment in a Jupyter-compatible editor. Only the first notebook requires the local data files.

## Public browser edition

To build a static site, install the runtime requirements above and run

```sh
python -m memory_lab.static_site
python -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open [the static preview](http://127.0.0.1:8080/). Publish only `dist/`. The build copies a fixed list of assets and exports the [Python solver](memory_lab/ssp.py) cost table. The [browser planner](web/browser-planner.js) replays reviews and evaluates possible delays on the device. The public version always uses Starter mode, including for Recall goal. It needs no running Python service or private input files.

Saved words belong to the current browser and site address. They do not move between localhost and the public site. The Netlify `_headers` file blocks outgoing script data connections. Hosting still involves ordinary requests for site assets.

Run the [static build tests](tests/test_static_site.py) with Node.js available to compare the two planners. Rebuild and republish after changes to the solver or website.

## Development and verification

```sh
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

The [solver tests](tests/test_ssp.py) independently check all 228,996 state and delay combinations against the resulting policy. Tests tied to the original local sample skip when the files are absent. The [preprocessing tests](tests/test_phase1.py) use synthetic reviews.

The current planner does not load the archived model files. Raw and processed data stay outside Git. See [MaiMemo’s dataset terms](https://huggingface.co/datasets/Maimemo/student-memory-logs) before obtaining data. Bundled fonts include the [DM Sans](web/fonts/dm-sans-LICENSE.txt) and [Lora](web/fonts/lora-LICENSE.txt) licenses.
