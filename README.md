<p align="center"><img src="web/logo.svg" width="68" alt=""></p>
<h1 align="center">Memory Lab</h1>
<p align="center">A spaced repetition planner that shows you when to review a word and how it chose the date.</p>
<p align="center">
  <strong><a href="https://memorylab-manish.netlify.app/">Open the live planner ↗</a></strong> ·
  <a href="#quick-start">Run locally</a> ·
  <a href="#deployment">Deployment</a> ·
  <a href="docs/scheduling.md">Scheduling maths</a> ·
  <a href="docs/data.md">Data preparation</a> ·
  <a href="docs/api.md">API</a>
</p>

[![Memory Lab showing a review in two days and 87% predicted recall for Serendipity](reports/planner.png)](https://memorylab-manish.netlify.app/)

**[Try Memory Lab in your browser](https://memorylab-manish.netlify.app/)** with no sign-in or setup. Enter a word, choose your study history and see when to practise. Try **apple** (1/10) and **acquiesce** (10/10) with the same history to see how difficulty affects the result.

**Opening example.** Imagine you learned *Serendipity* yesterday and remembered it today. Memory Lab recommends another review in **two days**. If you skip practice entirely, the model puts your chance of recall at 50% after about **9.7 days**. That second number is an estimate, never a deadline for forgetting.

## Quick start

The [live planner](https://memorylab-manish.netlify.app/) calculates forecasts in your browser. Run the local FastAPI edition to work with MaiMemo files or call the [forecast API](docs/api.md).

Use Python 3.11 or newer. The project was tested with Python 3.14. From the repository root on macOS or Linux, run

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m memory_lab.web
```

On Windows PowerShell, use `py -m venv .venv` and `.\.venv\Scripts\Activate.ps1` for the first two steps.

Open [the local planner](http://127.0.0.1:8765/) and leave the terminal running. Press **Ctrl+C** to stop the server.

## Where the predictions come from

The browser and a clean checkout include a [compact model](docs/data.md#the-model-in-the-planner) built from the project's MaiMemo sample. We grouped **1,058,828 reviews** after cleaning and kept **2,185 fitted curves** with at least 30 usable reviews each.

- **MaiMemo match** looks up one of 17,079 distinct spellings. You can edit the rating.
- **Spelling estimate** uses a regression trained on letter pairs and triples for unfamiliar English words.
- **Default estimate** starts at 6/10 when the evidence is too weak, including many phrases.

Open **See why** for the calculation. For the opening example, a group of 11,616 reviews with the same difficulty and history gives a fitted half-life of **9.85 days**. Recall goal uses that estimate directly. SSP-MMC uses the published model and shows the group estimate for comparison.

## Plan your first review

1. Enter a word or phrase. Adjust its difficulty if it feels easier or harder than the suggested rating.
2. Choose **New**, **Learning** or **Familiar**. These mean no reviews, one success after a day, or a second success three days later. Use **Edit history** to provide your real answers and gaps.
3. Set **Last studied** and choose a scheduling method. Open **How was this calculated?** to explore the estimate and equations.
4. Select **Save word**. In **My words**, try recalling the meaning, then log the outcome. The planner uses the actual elapsed time to update your schedule.

| Method | What it optimizes | How to read the result |
| --- | --- | --- |
| **SSP-MMC** · default in the planner | Expected total practice time to reach a 360-day memory half-life | Compare whole-day options with **See why**. Scheduling stops at the target. |
| **Recall goal** | A chosen chance of remembering, from 60% to 95% | A higher target brings the next review closer. The interval may be shorter than a day. |

Saved words and review dates stay in local storage for the browser and site address you use. The live site and localhost each have their own list. Clearing site data removes that list. There are no automatic reminders or cloud sync.

## Explore the research

The app implements the per-item policy in [Ye, Su & Cao, KDD 2022](https://doi.org/10.1145/3534678.3539081) using the authors’ [published model parameters](https://github.com/maimemo/SSP-MMC). It does not reproduce the paper’s multi-item budget simulation or retrain its coefficients. Predicted recall and study time depend on model assumptions.

| Start here | What you will learn |
| --- | --- |
| [01 · Forgetting curves](01_forgetting_curves.ipynb) | Turn reviews into probabilities and derive half-life by weighted least squares. [Data guide](docs/data.md) |
| [02 · SSP-MMC](02_ssp_mmc.ipynb) | Replay a review, compare future costs and solve for the best delay. [Worked example](docs/scheduling.md) |
| [Forecast API](docs/api.md) | Use the [FastAPI server](memory_lab/web.py) independently of the [web interface](web/). |
| [Earlier model](legacy/) | Explore the previous gradient-boosting implementation and its original reports. |

Both notebooks include saved outputs. To rerun them, select the virtual environment in a Jupyter-compatible editor. Only the first notebook requires the local data files.

## Deployment

**Production** · [memorylab-manish.netlify.app](https://memorylab-manish.netlify.app/) · Netlify · Production branch `main`

Each push or merge to `main` triggers a [Netlify build](netlify.toml). Netlify checks JavaScript syntax, runs the test suite and publishes **only `dist/`** after the checks pass. See [deployment history](https://app.netlify.com/projects/memorylab-manish/deploys) or [verify the live commit](docs/deployment.md#continuous-deployment).

To preview the production build locally, activate the Python environment from [Quick start](#quick-start) and run

```sh
python -m memory_lab.static_site
python -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open [the static preview](http://127.0.0.1:8080/) and check that the opening example recommends two days. Press **Ctrl+C** to stop the preview.

The build exports the [Python solver’s cost table](memory_lab/ssp.py). The [browser planner](web/browser-planner.js) uses it to compare review days without sending study history to a server. The build includes the reviewed word ratings, spelling weights and group estimates. Raw logs, learner identifiers and FastAPI endpoints stay local.

**[Read the deployment guide](docs/deployment.md)** for build settings, release verification, manual previews and troubleshooting.

## Development and verification

```sh
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

The [solver tests](tests/test_ssp.py) independently check all 228,996 state and delay combinations against the resulting policy. Tests tied to the original local sample skip when the files are absent. The [preprocessing tests](tests/test_phase1.py) use synthetic reviews.

## Data attribution

The bundled model adapts word ratings and grouped observations from [MaiMemo Student Memory Logs](https://huggingface.co/datasets/Maimemo/student-memory-logs), Ye, Su & Cao (2022), under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Use the data and derivative model for noncommercial purposes with attribution. See the [data guide](docs/data.md) for cleaning, regression and weighted fitting steps.

Bundled fonts include the [DM Sans](web/fonts/dm-sans-LICENSE.txt) and [Lora](web/fonts/lora-LICENSE.txt) licenses.
