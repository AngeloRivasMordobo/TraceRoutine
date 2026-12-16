// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

// Nocturne (TR-149): every colour and length comes from the token file. These are the design system's own
// adherence rules (raw hex, raw px), plus rgb()/rgba() strings and template literals. Sizes written as plain
// numbers are not covered.
const COLOUR = 'Hard-coded colour: take it from src/ui/tokens.ts (a theme token or a ramp step; rgba() and mix() there derive a tint from one).';
const PX = 'Hard-coded px length: React Native sizes are unitless numbers, and spacing, radii and type sizes come from src/ui/tokens.ts.';

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', 'node_modules/*', '.expo/*'] },
  {
    files: ['app/**/*.{ts,tsx}', 'src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: 'Literal[value=/#[0-9a-fA-F]{3,8}\\b/]', message: COLOUR },
        { selector: 'TemplateElement[value.raw=/#[0-9a-fA-F]{3,8}\\b/]', message: COLOUR },
        { selector: 'Literal[value=/\\brgba?\\(/]', message: COLOUR },
        { selector: 'TemplateElement[value.raw=/\\brgba?\\(\\s*\\d/]', message: COLOUR },
        { selector: 'Literal[value=/\\b\\d+(\\.\\d+)?px\\b/]', message: PX },
        { selector: 'TemplateElement[value.raw=/\\b\\d+(\\.\\d+)?px\\b/]', message: PX },
      ],
    },
  },
  {
    // The token file defines the values; tests and their stand-ins compare against them.
    files: ['src/ui/tokens.ts', 'src/**/*.test.{ts,tsx}', 'src/test/**'],
    rules: { 'no-restricted-syntax': 'off' },
  },
]);
