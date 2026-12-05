// Dummy test-only values; real environment variables win.
process.env.HN_ENC_KEY ??= Buffer.alloc(32, 1).toString('base64');
process.env.HN_LOOKUP_KEY ??= Buffer.alloc(32, 2).toString('base64');
process.env.PIN_MAX_ATTEMPTS ??= '5';
process.env.PIN_LOCK_MINUTES ??= '15';
process.env.PATIENT_LOGIN_THROTTLE_LIMIT ??= '1000';
