# From reviews to memory half-life

How long until a learner has a 50% chance of recalling a word? This project estimates that **memory half-life** from MaiMemo reviews, following [Ye, Su & Cao, KDD 2022](https://doi.org/10.1145/3534678.3539081). The [paper text](https://memodocs.maimemo.com/docs/2022_KDD) explains how to pool review histories in §§3.1–3.2. The [authors' preprocessing code](https://github.com/maimemo/SSP-MMC/blob/main/data_preprocessing.py) gives the weighting and rounding conventions.

**Start with [the executed tutorial](../01_forgetting_curves.ipynb).** It follows one group from raw answers to its half-life, derives the equation and compares the next two possible outcomes. Try changing `trial_h` in Step 6 to see why the fitted curve minimizes the error.

![Observed recall through day three with the fitted 5.78-day and trial 3-day half-lives. Shading shows extrapolation.](../reports/first_review.png)

## The model in the planner

[Memory Lab](https://memorylab-manish.netlify.app/) and the default local API use [a compressed snapshot](../memory_lab/maimemo.json.gz). Its source is [MaiMemo Student Memory Logs](https://huggingface.co/datasets/Maimemo/student-memory-logs), Ye, Su & Cao (2022), adapted for noncommercial use under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). The snapshot contains the following derived data.

- The published difficulty table gives 17,079 distinct spellings after normalization of 17,080 rows. Lookup prefers exact spelling and then tries a case-insensitive match.
- A ridge regression on letter pairs and triples estimates the starting difficulty of unlisted English words. At least half the distinct fragments must be recognized. Otherwise the editable fallback is 6/10.
- Of the 17,305 fitted curves, 2,185 have at least 30 usable reviews. Each entry stores the starting difficulty, ordered review gaps and outcomes, fitted half-life, total count and grouped rates by delay. The export omits individual events and learner identifiers.

For example, **Serendipity** has difficulty 7. With one successful review after a day, the key is `7|0,1|0,1`. Its 11,616 observations give a 9.8543-day half-life using the weighted fit below. That group includes other words with the same difficulty and review history. Recall goal uses the fit, while SSP-MMC shows it alongside the paper’s prediction. The paper’s transition coefficients remain unchanged.

## Set up the optional inputs

Start in the repository root with the [Python environment activated](../README.md#quick-start). The planner and the SSP-MMC notebook work without downloads. To rerun the first notebook or fit your own curves, obtain authorized data under [MaiMemo’s access terms](https://huggingface.co/datasets/Maimemo/student-memory-logs). The sample used for the saved notebook outputs is local to the author. Other samples will produce different counts and estimates.

| Local file | Format and purpose |
| --- | --- |
| `data/raw/opensource_dataset_difficulty.tsv` | Tab-separated header with `w` (unique word) and `d` (integer from 1 to 10). Enables lookup and spelling estimates. |
| `data/raw/maimemo_sample.csv` | Comma-separated review sample. Provides empirical curves when paired with the difficulty table. |

Use UTF-8 and include the header. Here is a fictional review event. The learner missed the initial encounter, remembered after one day, then forgot after three more days. The history fields exclude the current answer.

```csv
u,w,i,t_history,r_history,delta_t,r
demo-1,example,3,"0,1","0,1",3,0
```

Run these commands after placing both files in `data/raw/`.

```sh
python -m pip install -r requirements-dev.txt
python -m memory_lab.phase1
python -m pytest -q
```

Restart the website after changing inputs. It rebuilds missing or stale tables when both sources are present. With the word list and the processed tables, it can also run without keeping the raw event log in place. Keep the tables together with their corresponding word list. Git ignores the entire `data/` directory.

### Refresh the public model

The local API prioritizes a local word table when present. A static build always reads the committed snapshot. To deliberately replace that snapshot after preprocessing authorized data, run the following from the repository root.

```sh
python -m memory_lab.snapshot
python -m pytest -q
python -m memory_lab.static_site
```

[The exporter](../memory_lab/snapshot.py) checks the ten starting groups and review totals. Inspect the counts, attribution and exported fields before committing. The release tests pin this sample’s counts and example values. Recheck those values and update the tests and documentation for a different sample. Never commit the raw inputs or intermediate tables.

## What happens to each review

1. [Validate the event](../memory_lab/reviews.sql). Expect columns `u,w,i,t_history,r_history,delta_t,r`. Histories have exactly `i-1` entries, starting with a zero-day gap. The first outcome must be 0 to exclude existing knowledge. Current delays are positive whole days.
2. [Pool reviews](../memory_lab/phase1.py) by difficulty, repetition number, both ordered histories and delay. Each observation contains the fraction recalled at that delay. The local run removes exact duplicate events and drops words missing from the published difficulty table. These are sample-cleaning choices. Anonymized identifiers can collide, so use `--keep-duplicates` to check sensitivity.
3. For a fixed history and difficulty, let $t$ denote delay in days, $p_t$ the observed recall rate and $n_t$ its review count. Fit $p(t)=2^{-t/h}$ by minimizing the count-weighted squared log errors through the origin. Keep only $0<p_t<1$ in the fit. The result in days is

$$
\hat h = \ln(0.5) \frac{\sum_t n_t t^2}{\sum_t n_t t \ln p_t}.
$$

4. Pair each later state with its exact parent by removing the last outcome and interval. Look up the parent's empirical recall rate at that interval. Keep both half-lives and their ratio, rounded to four decimal places as in the reference code. The ratio describes a group transition. It can fall below one.

## Why weight the errors?

A delay with 100 reviews contributes 100 times as much as a delay with one review at the same error. The count is a weight, so use it once. The model starts at 100% recall. Taking natural logs turns the curve into a straight line through zero, $\ln p_t \approx bt$, where $b$ is a negative slope.

For each delay, subtract the predicted log recall from the observed log recall, square the difference and multiply by the count. The sum is smallest where its derivative is zero.

$$
E(b)=\sum_t n_t(\ln p_t-bt)^2, \qquad
E'(b)=-2\sum_t n_t t(\ln p_t-bt)=0
$$

Move the terms containing $b$ to one side and divide by the sum of weighted squared delays. Since this sum is positive, the curve of error against slope bends upward and the solution is a minimum.

$$
b = \frac{\sum_t n_t t \ln p_t}{\sum_t n_t t^2}, \qquad
h=\frac{\ln(0.5)}{b}
$$

In the first notebook the easiest group gives $b=-985.1359/8217=-0.119890$ per day. Dividing $-0.693147$ by this slope gives **5.7815 days**. The data stop at day three, so the 50% crossing is an extrapolation.

## Read the outputs

The sample used in the saved notebook started with 1,081,771 rows. We excluded 9 with missing identifiers, 11,612 duplicates and 11,322 lacking a difficulty score. Of 1,058,828 pooled reviews, 854,780 contributed to a fit.

| File under `data/processed/` | Contents |
| --- | --- |
| `observations.tsv` | 182,653 state-delay observations, including 164,093 with recall equal to 0 or 1 |
| `halflives.tsv` | 17,305 states with fitted half-life in days, retained event count and distinct usable delays |
| `transitions.tsv` | 11,759 linked states for Phase 2. Another 5,536 later states lacked an eligible parent observation |
| `summary.json` | Counts for the selected dataset and cleaning options |

**Only 842 fitted states have multiple usable delays.** A single point determines a half-life under the assumed curve shape but cannot test that shape. Inspect the number of usable delays before interpreting an estimate. This phase estimates group memory strength. It does not choose a review date.

## Other input paths

For the full study, obtain the authors' aggregate TSV from the dataset page. This is the shortest route to the reference fit and avoids loading the full event log. The file should contain `d,i,t_history,r_history,delta_t,p_recall,total_cnt`. The aggregate path was tested by replaying our own observations and comparing both result tables byte for byte. The official aggregate was unavailable locally.

```sh
python -m memory_lab.phase1 --aggregate data/raw/opensource_dataset_forgetting_curve.tsv --output data/reference
```

To derive difficulty from the sample itself, group first next-day reviews by word. Assign the ten bands from those rates and skip words with no day-one observations. Sparse rates can be noisy and use the same outcomes as the fit, so this is an exploratory option. For the default run we use the published bands. Reconstructing bands from the rounded published rates matches 17,079 of 17,080 entries.

```sh
python -m memory_lab.phase1 --estimate-difficulty --output data/estimated
```

Use `--logs PATH` to supply another review CSV or TSV and `--difficulty PATH` to select a word table. DuckDB handles raw grouping, and pandas holds the resulting aggregates in memory. Only the local sample has been tested at scale.
