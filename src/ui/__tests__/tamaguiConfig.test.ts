/**
 * Tamagui validates tokens only in development builds (the dev client), and a throw
 * there happens while the root layout loads, so every route fails. Load the config
 * the way a development build does.
 */
describe('tamagui config', () => {
  const env = process.env.NODE_ENV;
  afterEach(() => {
    process.env.NODE_ENV = env;
    jest.resetModules();
  });

  it('loads in development without throwing', () => {
    process.env.NODE_ENV = 'development';
    let mod: typeof import('../tamagui.config') | undefined;
    jest.isolateModules(() => {
      mod = jest.requireActual('../tamagui.config');
    });
    expect(mod?.config.themes).toHaveProperty('light');
    expect(mod?.config.themes).toHaveProperty('dark');
  });
});
