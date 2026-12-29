// For one experiment, and gone again after it.
const base = require('./playwright.config.cjs');
module.exports = { ...base, testMatch: '*.tmp.cjs', timeout: 100_000 };
