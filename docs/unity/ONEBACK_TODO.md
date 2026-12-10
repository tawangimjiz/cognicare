# One Back game: required changes once source is available

The current build only reports at `session:end`. See `ONEBACK_PAYLOAD.md` for what it sends today. Spec section 10.6.

- [ ] Stream each event live with `session:event` instead of only batching in `session:end`.
- [ ] Add `tMs` (ms since session start) to every event.
- [ ] Emit `stimulus_shown` and `response` events per trial, in addition to `trial`.
- [ ] Emit `idle`, `pause` and `resume` events (idle threshold 10000 ms).
- [ ] Send the new domain keys (`complex_attention`, ...) instead of legacy `focus`.
- [ ] Handle `idleMs` from the `init` message.
- [ ] Do not block on `session:saved`; never wait for the host acknowledgement before continuing or exiting.

## Elderly-usability findings (Phase 5, measured 10 Dec 2026)

Screenshots of the published build (`version.json` be3016b8d9a5) at 720x768 (tablet upright, game frame) in headless Chrome. Gameplay screens were not reached standalone: without the host the game shows its connection error.

- [ ] Buttons "ออก", "วิธีเล่น", "ธีม", "เสียง" are about 46 px tall; the target is at least 48 px. The level buttons (ง่าย/กลาง/ยาก, about 62 px) pass.
- [ ] Button labels are about 16 px; the target for body text is at least 18 px.
- [ ] The title "One back task" is English; all on-screen text should be Thai (e.g. "จำภาพก่อนหน้า").
- [ ] The error text "เชื่อมต่อระบบไม่สำเร็จ กรุณากดเลือกระดับอีกครั้งเพื่อลองใหม่" is drawn over the level buttons; give it its own area or a dialog.
- [ ] Add a visible pause control during play (none known from the payload; confirm with the team) and emit `pause`/`resume`.
- Note: session length. One observed session took about 6.5 min (within the 10-minute limit).
- [ ] Do not compute the domain score in the game only: the platform may compute it from the per-trial results (decision pending, see `docs/REQUIREMENTS.md`).
