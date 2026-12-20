/**
 * Tamagui 3 reserves `true` as a token key: dev builds throw at startup and
 * release builds resolve styles wrongly. This builds the real config the way
 * a dev build does, so that mistake can't ship again.
 */
describe('Tamagui config', () => {
  it('builds without reserved token keys', () => {
    expect(() => jest.requireActual('../tamagui.config')).not.toThrow();
  });
});
