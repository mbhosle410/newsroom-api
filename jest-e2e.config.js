/** End-to-end tests against real PostgreSQL and Redis (see test/global-setup.ts). */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  testRegex: '.*\\.e2e-spec\\.ts$',
  globalSetup: '<rootDir>/test/global-setup.ts',
  globalTeardown: '<rootDir>/test/global-teardown.ts',
  // Tests share one database, so run the files one after another.
  maxWorkers: 1,
  testTimeout: 30000,
};
