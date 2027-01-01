# Forecast API

Run `python -m memory_lab.web` from the repository root. The local server accepts JSON at `POST /api/forecast`. Its [interactive reference](http://127.0.0.1:8765/docs) and [OpenAPI schema](http://127.0.0.1:8765/openapi.json) are available while it runs.

## Request a review

This example models one successful recall a day after initial study. The override makes the example independent of the word list.

```sh
curl -sS http://127.0.0.1:8765/api/forecast \
  -H 'Content-Type: application/json' \
  -d '{"word":"Serendipity","override":7,"method":"ssp","history":[{"days":1,"recalled":true}]}'
```

The response includes these fields, shown here with rounded values.

```json
{
  "word": "Serendipity",
  "method": "ssp",
  "band": 7,
  "difficulty": 7,
  "half": 9.730578,
  "interval": 2,
  "seconds": 29.32325,
  "target": 360
}
```

Add `interval` days to the most recent study time. If the last review happened yesterday, a two-day interval makes the next review due tomorrow. The server keeps no saved schedules. Send the full history with each request.

## Input fields

| Field | Rules |
| --- | --- |
| `word` | Required. A word or phrase of 1–100 characters that contains visible text. |
| `history` | Optional list of up to 300 reviews in chronological order after initial study. For each, supply the gap since the preceding study in `days` (positive, up to 36,500) and a boolean `recalled`. An empty list means newly learned. |
| `method` | Use `ssp` for SSP-MMC or `threshold` for a recall goal. The API defaults to `threshold` for compatibility. The website explicitly selects `ssp`. |
| `override` | Optional integer starting difficulty from 1 (easy) to 10 (hard). |
| `goal` | Integer from 60 to 95, default 80. Only the threshold calculation uses this value. |

Invalid inputs such as a blank word or zero-day review return HTTP 422 with a `detail` field. Fractional days are allowed for past reviews, though the model was fitted to whole-day data.

## Read the result

- Both methods return `half` and `interval` in days. The original suggestion is `suggested`. Its `source` can be `dataset`, `spelling`, `default` or `starter`. The actual starting difficulty after an override is `band`. A clean checkout uses the [MaiMemo snapshot](data.md#the-model-in-the-planner). Only a missing snapshot and missing local word list trigger `starter`. The `stats` field reports available data counts.
- **SSP-MMC** returns the current `difficulty`, a `trace` of past states, and all candidate waits. Each candidate includes the delay in `day`, the probability of recall in `p`, total expected `seconds` and both outcome branches. The optional `comparison` is the fitted group for the full matching history, or null. It has the same structure as `fit` below and does not change the policy. The winning interval is a whole number of days. Once the target is reached, `interval` is null, `seconds` is zero and `candidates` is empty.
- **Recall goal** can return a fractional interval. The `fit` object contains the last supported group’s half-life, review count and points. Each point lists delay, count and recall rate. When no starting group is available, `fit` is null and the memory model supplies the half-life. A `capped` value of true identifies a safeguard applied after a lapse.

See the [worked calculation](scheduling.md) and [input models](../memory_lab/web.py) for implementation details.
