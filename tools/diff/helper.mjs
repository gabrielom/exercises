// One of the processes that tools/diff-gen.mjs has its cases made in. A case
// comes from the seed, its family and its number and from nothing else, so it
// does not matter which process makes it, nor what that one made before.
//
// It is a process and not a thread because a case sets the time zone it
// happens in (process.env.TZ in classic.mjs). In a thread that changes nothing
// about a date, and every case would happen in this machine's own zone.
//
// It is asked for a run of cases of one family and hands back, for each of
// them, the line that goes into the file and the little that the generator
// counts by.

import { readFileSync } from 'node:fs';
import { loadClassic } from './classic.mjs';
import { makeCase } from './cases.mjs';

const seed = Number(process.argv[2]);
const backup = process.argv[3] ? readFileSync(process.argv[3], 'utf8') : undefined;
const classic = loadClassic();

process.on('message', async ({ letter, from, to, fromBackup }) => {
  try {
    const made = [];
    for (let n = from; n < to; n++) {
      const c = await makeCase(classic, seed, letter, n, fromBackup ? { backup } : {});
      made.push({ id: c.id, cut: c.cut, steps: c.ops.length, line: JSON.stringify(c) });
    }
    process.send({ made });
  } catch (error) {
    process.send({ failed: `in the cases ${letter}${from} to ${letter}${to - 1}: ${error.stack}` });
  }
});
