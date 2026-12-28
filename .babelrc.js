module.exports = {
  presets: [['@babel/preset-env', { targets: { node: '18' } }], '@babel/preset-typescript'],
  ignore: ['**/*.test.js', '**/*.test.ts', '**/*.test-d.ts', 'tests/**/*', 'src/tests/**/*'],
};
