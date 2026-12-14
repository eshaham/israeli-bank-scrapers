// For a detailed explanation regarding each configuration property, visit:
// https://jestjs.io/docs/en/configuration.html

// Puppeteer 25+ and parts of its dependency tree ship as ES modules only. Node 22.12+ can require()
// them, but Jest's own module loader cannot, so convert just these packages to CommonJS in tests.
const ESM_ONLY_PACKAGES = ['puppeteer', 'puppeteer-core', '@puppeteer/browsers', 'chromium-bidi', 'modern-tar'];

/** @type {import('jest').Config} */
const config = {
  preset: 'ts-jest',
  clearMocks: true,
  coverageDirectory: 'coverage',
  rootDir: './src',
  transform: {
    '^.+\\.ts$': ['ts-jest'],
    '^.+\\.js$': [
      'babel-jest',
      { babelrc: false, configFile: false, plugins: ['@babel/plugin-transform-modules-commonjs'] },
    ],
  },
  transformIgnorePatterns: [`/node_modules/(?!(${ESM_ONLY_PACKAGES.join('|')})/)`],
  setupFilesAfterEnv: [
    './tests/jest-setup.ts',
  ],
  testEnvironment: 'node',
};

module.exports = config;
