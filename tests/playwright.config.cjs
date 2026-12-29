// The v2 shell's tests (tests/v2/), in Chromium and WebKit.
//
// From this folder, after `npm ci` and `npx playwright install chromium webkit`:
//
//   npx playwright test                         both browsers
//   npx playwright test --project chromium      one of them
//   npx playwright test install                 one file
//
// Every worker starts a server of its own (tests/server.mjs) and every test
// gets a browser profile of its own, so files run side by side.

const { defineConfig } = require('playwright/test');

module.exports = defineConfig({
  testDir: './v2',
  testMatch: '*.spec.cjs',
  outputDir: './test-results',
  // The steps of a file build on each other's builds, not on each other's
  // state: files run side by side, the tests of one file one after another.
  fullyParallel: false,
  workers: process.env.CI ? 2 : 3,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['github']] : [['list']],
  use: {
    viewport: { width: 390, height: 844 },
    trace: 'off', video: 'off', screenshot: 'off',
    // v2's worker is part of what is tested.
    serviceWorkers: 'allow',
  },
  projects: [
    // Letters as a phone draws them, on every machine. By itself Playwright's Chromium
    // fits them to whole pixels, so that a line of text comes out up to a twentieth
    // wider or narrower than its font has it, and where the machine's font settings ask
    // for it, as Ubuntu's do, it draws them with coloured edges, for the stripes of a
    // flat screen. The app does neither, and its lines are compared with the classic
    // app's (`inTheAppsFont` in v2/app.cjs).
    { name: 'chromium', use: { browserName: 'chromium', launchOptions: { args: ['--font-render-hinting=none', '--disable-lcd-text'] } } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
});
