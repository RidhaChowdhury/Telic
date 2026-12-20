// Fixed zone so date-boundary tests behave the same on Windows, macOS and CI.
process.env.TZ = "UTC";

/** Domain logic only: pure TypeScript, no React Native runtime. */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src', '<rootDir>/server/src'],
  testMatch: ['**/*.test.ts'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: { strict: true, esModuleInterop: true, types: ['jest', 'node'], module: 'commonjs', target: 'es2022' } }] },
};
