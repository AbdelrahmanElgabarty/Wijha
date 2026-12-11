/**
 * Test setup: the platform currency defaults to EGP (PAY-04), but the unit and e2e fixtures were written with
 * USD prices and assert `currency: 'USD'`. Pinning it here keeps every suite on one known currency whatever the
 * shell or a local .env says; env.validation.spec.ts still checks the EGP default, because validateEnv reads the
 * object it is given, not process.env.
 */
process.env.PLATFORM_CURRENCY = 'USD';
