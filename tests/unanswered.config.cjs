// For one experiment, and gone again after it: does WebKit's test browser leave a question to a cache unanswered, and when?
const base = require('./playwright.config.cjs');
module.exports = { ...base, testMatch: '*.tmp.cjs', timeout: 240_000 };
