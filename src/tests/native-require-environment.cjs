const NodeEnvironment = require('jest-environment-node').TestEnvironment;

module.exports = class NativeRequireEnvironment extends NodeEnvironment {
  constructor(...args) {
    super(...args);
    // Load ESM with Node, outside Jest 29's CommonJS module loader.
    this.global.loadNativePuppeteer = (name) => require(name);
  }
};
