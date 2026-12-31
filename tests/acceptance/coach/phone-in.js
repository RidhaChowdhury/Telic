/**
 * Puts a test file on a phone in another time zone, named in the first comment of the file. The other tests run in UTC.
 * It is a test environment because a test cannot change its own time zone once it is running.
 */
const { TestEnvironment } = require('jest-environment-node');

module.exports = class PhoneIn extends TestEnvironment {
  constructor(config, context) {
    const before = process.env.TZ;
    process.env.TZ = config.projectConfig.testEnvironmentOptions.timeZone;
    super(config, context);
    this.before = before;
  }

  async teardown() {
    process.env.TZ = this.before;
    await super.teardown();
  }
};
