// Loaded before anything that reads common/constants.ts, which fixes PLATFORM_CURRENCY when it is first imported.
process.env.PLATFORM_CURRENCY = 'EGP';
