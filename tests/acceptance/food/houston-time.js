/**
 * Puts a test file on a phone in Houston, where the clocks change twice a year. The other tests run in UTC.
 * It is a test environment because a test cannot change its own time zone once it is running.
 */
const { TestEnvironment } = require('jest-environment-node');

module.exports = class HoustonTime extends TestEnvironment {
  constructor(config, context) {
    const before = process.env.TZ;
    process.env.TZ = 'America/Chicago';
    super(config, context);
    this.before = before;
  }

  async teardown() {
    process.env.TZ = this.before;
    await super.teardown();
  }
};
