// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // src/legacy holds old copies of screens kept for reference. Nothing
    // imports them and they are not routes, so they are not linted.
    ignores: ['dist/*', 'android/*', 'ios/*', 'src/legacy/*'],
  },
]);
