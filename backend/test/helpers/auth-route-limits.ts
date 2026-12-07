/**
 * e2e setup (m9): every suite sends all its requests from 127.0.0.1, and many register or log in far more users than
 * the production per-IP limits allow in 15 minutes. Those suites test other things, so the limits are raised here.
 * login-register-rate-limit.e2e-spec.ts provides the real defaults itself to test the limits.
 */
process.env.AUTH_LOGIN_RATE_LIMIT ??= '100000';
process.env.AUTH_REGISTER_RATE_LIMIT ??= '100000';
