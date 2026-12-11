describe('PLATFORM_CURRENCY', () => {
  const saved = process.env.PLATFORM_CURRENCY;
  afterEach(() => {
    process.env.PLATFORM_CURRENCY = saved;
  });

  it('defaults to EGP when the variable is not set (PAY-04)', () => {
    delete process.env.PLATFORM_CURRENCY;
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { PLATFORM_CURRENCY } = require('./constants') as typeof import('./constants');
      expect(PLATFORM_CURRENCY).toBe('EGP');
    });
  });

  it('uses the configured value when one is set', () => {
    process.env.PLATFORM_CURRENCY = 'AED';
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { PLATFORM_CURRENCY } = require('./constants') as typeof import('./constants');
      expect(PLATFORM_CURRENCY).toBe('AED');
    });
  });
});
