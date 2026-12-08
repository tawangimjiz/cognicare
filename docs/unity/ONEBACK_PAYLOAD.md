# One Back payload (captured from the real build)

Captured 2026-12-08 from a real round (`PUT /api/sessions/:id` body, WebGL build, tier 2). The game currently sends everything only in `session:end`; no live `session:event` stream, no `tMs`. Scores use the legacy key `focus`.

## Answered trial (verbatim)

```json
{
  "type": "trial",
  "at": "2026-12-08T05:57:04.333Z",
  "reactionTimeMs": 2888,
  "data": {
    "sequence_no": 5,
    "is_practice": false,
    "is_target": false,
    "is_lure": false,
    "reference_card": "14. Temperance",
    "probe_card": "13. Death",
    "player_answer": "no",
    "outcome": "correct_rejection",
    "points_awarded": 50,
    "combo_streak": 1,
    "display_time_ms": 5500
  }
}
```

## Omission trial (verbatim)

```json
{
  "type": "trial",
  "at": "2026-12-08T05:55:45.042Z",
  "data": {
    "sequence_no": 1,
    "is_practice": false,
    "is_target": false,
    "is_lure": false,
    "reference_card": "4. The Emperor",
    "probe_card": "14. Temperance",
    "player_answer": null,
    "outcome": "omission",
    "points_awarded": 0,
    "combo_streak": 0,
    "display_time_ms": 5500
  }
}
```

## Metrics object (sample, session id masked)

```json
{
  "session": {
    "session_id": "<uuid>",
    "game_code": "ONE_BACK_TASK",
    "difficulty_tier": 2,
    "tier_defaulted": false,
    "n_back": 1,
    "presentation": "reshow_reference",
    "sequence_seed": 1584713397,
    "started_at": "2026-12-08T05:55:45.004Z",
    "ended_at": "2026-12-08T06:02:15.554Z"
  },
  "clinical": {
    "hits": 0,
    "misses": 1,
    "false_alarms": 0,
    "correct_rejections": 1,
    "omissions": 18,
    "anticipations": 0,
    "invalidated": 0,
    "valid_trials": 2,
    "accuracy_percent": 50,
    "d_prime": 0,
    "criterion_c": 0.6744897502234225,
    "mean_rt_ms": 2888,
    "median_rt_ms": 2888,
    "normalized_score": 20,
    "data_quality": "low"
  },
  "game_score": {
    "total_points": 50,
    "max_possible": 1960,
    "best_streak": 1
  },
  "client": {
    "platform": "webgl",
    "rt_resolution_ms": 16,
    "app_version": "1.0"
  }
}
```

## Trial event fields

Event level: `type` (`"trial"`), `at` (ISO string), `reactionTimeMs` (number, only on answered trials; absent on omissions), `data` (object below). There is no `tMs`.

| `data` field | Type | Notes |
|---|---|---|
| `sequence_no` | number | 1-based |
| `is_practice` | boolean | practice trials are excluded from indicators |
| `is_target` | boolean | probe equals the n-back reference |
| `is_lure` | boolean | |
| `reference_card` | string | |
| `probe_card` | string | |
| `player_answer` | `'yes'` \| `'no'` \| `null` | `null` = no answer |
| `outcome` | string | `hit`, `miss`, `false_alarm`, `correct_rejection`, `omission`; the game's metrics also count `anticipations` and `invalidated` |
| `points_awarded` | number | |
| `combo_streak` | number | |
| `display_time_ms` | number | |

## Derivation rule (implemented in `parseOneBackTrial`)

A trial is used for indicators only if `is_target` is boolean, `is_practice` is not `true`, `player_answer` is `'yes'` or `'no'`, and `outcome` is one of `hit`, `miss`, `false_alarm`, `correct_rejection`. Omissions are skipped, matching the game's own `valid_trials` count.

- `isTarget = data.is_target`
- `responded = data.player_answer === 'yes'`
- `correct = outcome === 'hit' || outcome === 'correct_rejection'`
- `reactionTimeMs` = event `reactionTimeMs` (falls back to `data.reactionTimeMs`)

The older camelCase shape (`isTarget`, `correct`, optional `responded`) is still accepted.
