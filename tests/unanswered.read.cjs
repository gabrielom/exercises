// For one experiment, and gone again after it: what the test runner and the browser said to each other from the first question on.
const fs = require('node:fs');
const lines = fs.readFileSync(process.argv[2], 'utf8').split('\n');
const marks = lines.map((line, i) => [i, line]).filter(([, line]) => /MARK the questions begin/.test(line) && /SEND/.test(line)).map(([i]) => i);
console.log(`${lines.length} lines in all, and the questions of ${marks.length} tests begin in lines ${marks.join(', ')}`);
const noise = /Network\.(dataReceived|requestWillBeSent|responseReceived|loadingFinished|loadingFailed|requestServedFromMemoryCache|requestIntercepted)|Console\.|Page\.(setScreencast|screencast)/;
for (const [n, from] of marks.entries()) {
  const to = marks[n + 1] ?? lines.length;
  console.log(`————— test ${n + 1}, lines ${from} to ${to}`);
  let printed = 0, quiet = 0;
  for (let i = from; i < to && printed < 150; i++) {
    if (!lines[i]) continue;
    if (noise.test(lines[i])) { quiet++; continue; }
    if (quiet) console.log(`        (${quiet} lines about the network)`);
    quiet = 0;
    // The code of the question is long and always the same.
    console.log(i + ' ' + lines[i].replace(/\\*"functionDeclaration\\*":.*?\\*"objectId/g, '… "objectId').slice(0, 700));
    printed++;
  }
}
