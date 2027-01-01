# Choosing a review day

Start with the [executed math tutorial](../02_ssp_mmc.ipynb) or the [solver](../memory_lab/ssp.py). In the default *Serendipity* example, learning means one successful review after one day. The published DHP equations give a current 9.731-day half-life. Of 17 candidate waits, day 2 minimizes the expected future practice time at 29.323 seconds, about 0.074 seconds below day 3. The small difference depends on the model and rounding. Individual results will vary.

## Work through the example

1. **Start with difficulty.** For difficulty 7, the model predicts a next-day recall probability of $0.925-0.05(7)=0.575$. A half-life $h$ means recall halves every $h$ days. Setting $2^{-1/h}=0.575$ gives $h=1.253$ days.
2. **Replay the answer.** The difficulty, half-life and probability model (DHP) has separate equations for remembering and forgetting. Remembering on day one raises the half-life to 9.731 days. The [notebook](../02_ssp_mmc.ipynb) shows both branches with the paper’s coefficients.
3. **Try a delay.** If we wait another two days, $p=2^{-2/9.731}=0.8672$. Remembering costs 3 seconds. Forgetting costs 9 seconds. Each outcome also changes the amount of future practice required.
4. **Count the future work.** Let $J$ be the expected seconds of practice remaining under the best policy. At the target, $J=0$. At any earlier state, compare the total cost $Q$ of every allowed delay $t$ and keep the smallest.

$$
Q(t) = p(3+J_{\text{remembered}}) + (1-p)(9+J_{\text{forgotten}}), \qquad J=\min_t Q(t)
$$

For day two this gives $0.867215(3+23.433932)+0.132785(9+39.193378)=29.323$ seconds. This is the total expected active study time from now until the target. The two calendar days of waiting cost zero study seconds.

5. **Solve the circular dependency.** Start every future cost at zero. Repeatedly update each state using its successor costs. Each pass accounts for more possible future reviews. Since a miss can only increase difficulty or leave it unchanged, the solver finishes the hardest difficulty first and works down to the easiest. The resulting table is shared across forecasts.

## Implementation choices

- The web planner defaults to SSP-MMC. The API accepts `"method": "ssp"` or `"method": "threshold"` on `POST /api/forecast`. Omitting the method preserves the original threshold behavior for existing clients and older saved schedules. To change an existing word, select **View plan**, change its method, and choose **Update word**.
- The SSP planner uses the initial word difficulty and [published DHP parameters](https://github.com/maimemo/SSP-MMC/blob/main/model/utils.py) throughout the review history. It does not substitute sample half-lives for the state transitions. Difficulty can rise to 18. Sub-day gaps are an app extension. For a gap below one day, a lapse cannot increase the previous half-life. The solver evaluates only whole days.
- Following [the paper, sections 4–5](https://memodocs.maimemo.com/docs/2022_KDD), each candidate costs the probability-weighted sum of the next review and all later reviews until the target. A successful review costs 3 seconds and a lapse costs 9 seconds. A half-life of 360 days or more has zero remaining cost and returns `interval: null`. The 600-second daily budget and 1,000-day horizon belong to the separate simulation experiment. This app implements the per-item policy.
- The [reference C++ solver](https://github.com/maimemo/SSP-MMC/blob/main/algo/main.cpp) provides the 1.05 grid ratio, minimum exponent −30 and upper delay bound near 30% recall. For successor states we follow the paper’s floor rule, while the C++ code uses nearest rounding. The terminal grid point is exactly 360 days here. At request time we evaluate the current half-life without rounding, using the solved table for future states. This is not a bit-for-bit port of the C++ grid.
- The value function starts at zero as a finite-horizon lower bound. Each difficulty row converges to a maximum absolute Bellman residual below 1e-10 seconds before solving the next easier row. Exact ties favor longer waits. [The verification test](../tests/test_ssp.py) solves an independent linear system for the resulting policy and checks all 228,996 state-action choices. To run only the solver tests, use `.venv/bin/python -m pytest -q tests/test_ssp.py`.

## How the word rating and Recall goal mode work

- [The local API](../memory_lab/web.py) runs [Phase 1](../memory_lab/phase1.py) when the raw inputs or preprocessing code are newer than the tables, or tables are missing. See [optional data setup](data.md#set-up-the-optional-inputs) for the file formats. Without a local word table, the API loads the same [MaiMemo snapshot](data.md#the-model-in-the-planner) as the live site. If both are missing, the worked example starts at 7 and other words at 6. Without a usable starting curve, Recall goal replays the same DHP equations as SSP-MMC before applying the threshold.
- [The estimator](../memory_lab/forecast.py) normalizes spacing, Unicode, apostrophes and case, preferring exact spelling before case-insensitive lookup. It uses the published difficulty for listed words. For unlisted English words it fits ridge regression to the difficulty labels using adjacent letter pairs and triples with boundary markers, retaining fragments present in at least five words. This spelling heuristic is a project extension. In one deterministic 80/20 word split (seed 42, 3,406 held-out words), the mean absolute error was 1.97 difficulty bands compared with 2.31 for a constant rating of 6. This checks difficulty prediction only. Phrases, unsupported scripts and words with poor fragment coverage start at 6/10. Every rating can be changed.
- Recall goal mode uses exact ordered histories with at least 30 retained observations. This minimum is a project choice. For unsupported histories it applies the [published DHP equations](https://github.com/maimemo/SSP-MMC/blob/main/model/utils.py) from the most recent supported state, increasing difficulty by 2 after a lapse up to 18. Sub-day updates extrapolate beyond the day-scale data. The app caps a modelled lapse at the preceding half-life if the equation would extend it. Group estimates may have only one usable delay.
- The Recall goal forecast solves $2^{-t/h}=g$ for a chosen recall goal $g$, giving $t=-h\log_2 g$ days from last study. This threshold policy gives a predictable user-controlled goal. The model estimates group probabilities and has no guarantee of individual accuracy.
