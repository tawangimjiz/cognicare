# One Back game: required changes once source is available

The current build only reports at `session:end`. See `ONEBACK_PAYLOAD.md` for what it sends today. Spec section 10.6.

- [ ] Stream each event live with `session:event` instead of only batching in `session:end`.
- [ ] Add `tMs` (ms since session start) to every event.
- [ ] Emit `stimulus_shown` and `response` events per trial, in addition to `trial`.
- [ ] Emit `idle`, `pause` and `resume` events (idle threshold 10000 ms).
- [ ] Send the new domain keys (`complex_attention`, ...) instead of legacy `focus`.
- [ ] Handle `idleMs` from the `init` message.
- [ ] Do not block on `session:saved`; never wait for the host acknowledgement before continuing or exiting.
