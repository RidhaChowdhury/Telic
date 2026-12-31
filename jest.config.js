// Fixed zone so date-boundary tests behave the same on Windows, macOS and CI.
process.env.TZ = 'UTC';

const base = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  // Only turned into JavaScript here. The checks `types` and `server-types` read the types of every test file, and
  // scripts/__tests__/typed.test.mjs holds them to it. A second type check in each file took a gigabyte and most of the time.
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: { isolatedModules: true, rootDir: __dirname, strict: true, esModuleInterop: true, types: ['jest', 'node'], module: 'commonjs', target: 'es2022' } }] },
};

/** No React Native runtime here: rules, storage and server only. Screens are proven by `npm run looks` and the walk. */
module.exports = {
  // A worker keeps what every test file loaded and grew to 5 GB, until the system killed it and called that a failed suite.
  workerIdleMemoryLimit: '1GB',
  collectCoverageFrom: ['src/domain/**/*.ts', '!**/__tests__/**'],
  // Where the rules stood when this was set. Raise it, never lower it.
  coverageThreshold: { global: { lines: 95, branches: 85 } },
  projects: [
    { ...base, displayName: 'unit', roots: ['<rootDir>/src', '<rootDir>/server/src', '<rootDir>/server/evals'], testMatch: ['**/*.test.ts'] },
    { ...base, displayName: 'acceptance', roots: ['<rootDir>/tests/acceptance'], testMatch: ['**/*.test.ts'], testPathIgnorePatterns: ['/safety/'] },
    { ...base, displayName: 'safety', roots: ['<rootDir>/tests/acceptance'], testMatch: ['**/safety/**/*.test.ts'] },
  ],
};
