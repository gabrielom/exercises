// Two pictures of one page, the classic app's own and the app's, laid beside
// each other thing by thing (tests/v2/routine.spec.cjs). First what is drawn
// otherwise, pixel by pixel, and then what is a little larger, rounder, paler
// or somewhere else, by measuring.
//
// A picture is what `pixelsOf` in app.cjs makes of a screenshot. A thing is
//   name
//   box      where it stands on the classic app's page: [left, top, width, height] in points
//   corners  it is a field: it has an edge, and is cut into four
//   round    how round its corners are, in points
//   full     what its round corners leave free is its own as well, and not of what lies under it
//   lower    how many points lower the app has the row that it lies in: down a long list the heights of the rows add up
//   rows     it is made of rows, and so many points further down its lower edge may stand
//   square   it is a day of the calendar or a small bar, with others close to it
//   faint    it is a field that is nearly the colour of what it lies on
//   close    others stand right beside it: what is around it is not its own
//   shade    it throws a shadow, so many points far: what lies in that is not compared
//   darkens  the same, but what lies in that is compared pixel by pixel. It is not measured, because two ways of mixing a colour twice come to more than one
//   uneven   it lies on something that shows beside it and is not one even colour
//   filled   what lies on it comes close to its two ends: its colour is not looked for there, but behind what lies on it
//   along    something goes across it in its middle: its edges, its line and its colours are looked at so far along each side, as a part of that side
//   picture  it is a picture
//   rounded  it is a picture whose size is no whole number of pixels: one renderer makes it a pixel larger than the other, and its thin lines come out otherwise
//   lines    at which of its sides a field has a line, and how wide: [left, top, right, bottom], each in points, or true where the test browser draws it otherwise than a phone
//   layers   it is a row of a list: what lies above one another at its upper edge, the line between it and the row above, is told by its colours and by how high each is
//   bar      it is a bar, part of which can be lit
//   ring     it is the ring around the routine's clock
//   sign     it is a sign that is drawn, and not letters
//   bowed    it is a sign that is nearly a circle: one renderer draws so thin a bow a little heavier than the other
//   over     it floats over the page
//   shadow   it throws one, in which its edges are found: they are held to the classic app's picture
//   pressed  a finger rests on it, and it is a little smaller for that: its edges lie wherever that puts them, and not on whole pixels
//   soft     it is not measured: its edges lie in a shadow, or are none of its own
//   foot     it is the bar at the foot or stands on it
//   exact    it is v2's own and laid out in whole points, lines of text as well. So both renderers put it at one place, the app its letters up to half a point lower, and it is held to that
//   beside   the names of things it belongs to, each of which comes before it
//   after    so many words stand in front of it in a row. The app makes each as wide as a whole number of pixels, and that adds up

const zlib = require('node:zlib');

// ————— two pictures of one page, thing by thing —————
//
// The app and the classic app's page, written in one font, are still drawn by
// two renderers that round in their own ways: a line of text stands up to a
// point higher or lower, and the edge of a card lies on a whole pixel here
// and between two of them there. A mean over the page says little then: a
// page that is right comes to more than one whose cards have lost their
// lines. So the page is taken apart into its things. Each of them is laid
// over its like where it fits best, two points aside at most, and
// then every pixel of the one has to be found in the other, next to its
// place, and the other way round: inside an even field its very colour, and
// anywhere else, which is at an edge, a colour between those that lie there.
// What is not found is counted.
//
// A pixel belongs to one thing: to the smallest whose box it lies in, and
// what floats over the page comes before what is under it. What belongs to
// none is the page's ground, where both pictures have to be the same.

// The four pieces of a thing that has corners. Each finds its own place, because one renderer can draw a card a pixel higher than the other.
const pieces = ([left, top, right, bottom]) => {
  const x = (left + right) >> 1, y = (top + bottom) >> 1;
  return [[left, top, x, y], [x, top, right, y], [left, y, x, bottom], [x, y, right, bottom]];
};
// The places a thing is tried at, up to so many pixels aside. The one it is measured at comes first, and then those next to that.
const placesAside = (far, [x, y]) => {
  const places = [], away = ([dx, dy]) => Math.abs(dx - x) + Math.abs(dy - y);
  for (let dy = -far; dy <= far; dy++) for (let dx = -far; dx <= far; dx++) places.push([dx, dy]);
  return places.sort((a, b) => away(a) - away(b));
};
// Whether the pixel at x, y of one picture is found in another next to X, Y.
const SAME = 4, BETWEEN = 16;                 // of 255: two renderers' ways to write down one colour, and to mix two at an edge
function isFound(one, x, y, other, X, Y) {
  const { data: a, width, height, channels: ca } = one, { data: b, channels: cb } = other;
  if (X < 0 || Y < 0 || X >= width || Y >= height) return true;                    // aside of the page
  if (Y < other.from || Y >= other.to || y < one.from || y >= one.to) return true; // the same, in a picture that was moved
  const i = (y * width + x) * ca, red = a[i], green = a[i + 1], blue = a[i + 2];
  const is = (of, j, by) => Math.abs(of[j] - red) <= by && Math.abs(of[j + 1] - green) <= by && Math.abs(of[j + 2] - blue) <= by;
  if (is(b, (Y * width + X) * cb, SAME)) return true;
  const even = x > 0 && y > 0 && x < width - 1 && y < height - 1 && is(a, i - ca, 1) && is(a, i + ca, 1) && is(a, i - width * ca, 1) && is(a, i + width * ca, 1);
  let r0 = 255, r1 = 0, g0 = 255, g1 = 0, b0 = 255, b1 = 0;
  for (let v = Math.max(0, Y - 1); v <= Math.min(height - 1, Y + 1); v++) {
    for (let u = Math.max(0, X - 1); u <= Math.min(width - 1, X + 1); u++) {
      const j = (v * width + u) * cb;
      if (is(b, j, SAME)) return true;
      r0 = Math.min(r0, b[j]); r1 = Math.max(r1, b[j]);
      g0 = Math.min(g0, b[j + 1]); g1 = Math.max(g1, b[j + 1]);
      b0 = Math.min(b0, b[j + 2]); b1 = Math.max(b1, b[j + 2]);
    }
  }
  if (even) return false;
  return red >= r0 - BETWEEN && red <= r1 + BETWEEN && green >= g0 - BETWEEN && green <= g1 + BETWEEN && blue >= b0 - BETWEEN && blue <= b1 + BETWEEN;
}
// Which thing each pixel belongs to, by its number, and the box of pixels that each thing has.
//   scale    how many pixels of the picture make a point
//   reach    how many points aside a thing can be drawn
const within = (v, most) => Math.min(most, Math.max(0, v));
function belongings(things, width, height, scale, reach) {
  const owner = new Int16Array(width * height).fill(-1);
  // A thing has the room around it as well, that reach where it has an edge and half of it around words, so that a pixel aside is not the ground's.
  const boxes = things.map(({ box: [left, top, wide, high], corners, uneven, close, shade }) => {
    const room = uneven || close ? 0 : Math.ceil((shade ?? (corners ? reach : reach / 2)) * scale);
    return [Math.floor(left * scale) - room, Math.floor(top * scale) - room, Math.ceil((left + wide) * scale) + room, Math.ceil((top + high) * scale) + room];
  });
  const size = at => (boxes[at][2] - boxes[at][0]) * (boxes[at][3] - boxes[at][1]);
  const order = things.map((_, at) => at).sort((a, b) => (things[a].over ? 1 : 0) - (things[b].over ? 1 : 0) || size(b) - size(a));
  for (const at of order) {
    const [left, top, right, bottom] = boxes[at], { box: [, , wide, high], round, full, shade } = things[at], radius = round && !full ? (Math.min(round, wide / 2, high / 2) + (shade ?? reach)) * scale : 0;
    for (let y = within(top, height); y < within(bottom, height); y++) {
      // What a round corner leaves free belongs to what lies under the thing.
      const into = Math.max(0, radius - (y + 0.5 - top), radius - (bottom - y - 0.5)), free = Math.ceil(radius - Math.sqrt(radius * radius - into * into));
      const [from, to] = [within(left + free, width), within(right - free, width)];
      if (from < to) owner.fill(at, y * width + from, y * width + to);
    }
  }
  return { owner, boxes };
}
// A picture moved up, for a thing that stands so many points lower in it than
// in the other one. At its foot some rows are missing then: nothing is known
// from `to` on, nor before `from` where it was moved down.
function movedUp(picture, lower = 0, scale) {
  const by = Math.round(lower * scale), { data, width, height, channels } = picture, line = width * channels;
  if (by === 0) return picture;
  const moved = (picture.moved ??= new Map());
  if (!moved.has(by)) {
    const rows = new Uint8Array(line * height);
    for (let y = 0; y < height; y++) { const from = within(y + by, height - 1) * line; rows.set(data.subarray(from, from + line), y * line); }
    moved.set(by, { width, height, channels, data: rows, from: by < 0 ? 1 - by : 0, to: by > 0 ? height - by - 1 : height });
  }
  return moved.get(by);
}
// How many pixels of each thing are not found, in two pictures of one size.
//   only     which things are asked for: a function that says so of each
//   reach    how many points aside a thing is looked for
function strangePixels(one, moved, things, { scale, only, reach }) {
  if (one.width !== moved.width || one.height !== moved.height) throw new Error(`pictures of two sizes: ${one.width}x${one.height} and ${moved.width}x${moved.height}`);
  const { width, height } = one, { owner, boxes } = belongings(things, width, height, scale, reach), found = [];
  const count = (at, [left, top, right, bottom], dx, dy, enough) => {
    const other = at < 0 ? moved : movedUp(moved, things[at].lower, scale);
    let strange = 0;
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        if (owner[y * width + x] !== at) continue;
        const X = x + dx, Y = y + dy;
        if (!isFound(one, x, y, other, X, Y)) strange++;
        if (X >= 0 && Y >= 0 && X < width && Y < height && !isFound(other, X, Y, one, x, y)) strange++;
        if (strange >= enough) return strange;
      }
    }
    return strange;
  };
  things.forEach((thing, at) => {
    if (!only(thing)) return;
    const [a, b] = [one, movedUp(moved, thing.lower, scale)].map(picture => middleOf(picture, owner, at, thing, scale)), places = placesAside(Math.ceil(Math.max(reach, thing.rows || 0) * scale), a && b ? [0, 1].map(i => Math.round((b[i] - a[i]) * scale)) : [0, 0]);
    const [left, top, right, bottom] = boxes[at].map((v, i) => within(v, i % 2 ? height : width));
    for (const piece of thing.corners ? pieces([left, top, right, bottom]) : [[left, top, right, bottom]]) {
      let of = 0, best = { strange: Infinity };
      for (let y = piece[1]; y < piece[3]; y++) for (let x = piece[0]; x < piece[2]; x++) if (owner[y * width + x] === at) of++;
      for (const [dx, dy] of places) {
        const strange = count(at, piece, dx, dy, best.strange);
        if (strange < best.strange) best = { strange, aside: [dx / scale, dy / scale] };
        if (strange === 0) break;
      }
      found.push({ thing, of, ...best });
    }
  });
  const ground = { name: 'the ground', corners: true };
  if (only(ground)) found.push({ thing: ground, of: owner.filter(at => at === -1).length, strange: count(-1, [0, 0, width, height], 0, 0, Infinity), aside: [0, 0] });
  return found;
}
// What is drawn otherwise, in words: each thing of which more pixels are
// strange than two renderers leave over. That is a few at the round corners
// of a field, more in a large picture, which each of the two makes smaller by
// itself, and more in the letters of a long text.
//   counted  a list that is handed in is given what was counted of each thing
const wordsOf = ({ thing, of, strange, aside }) => `${thing.name}: ${strange} of ${of} pixels, laid ${aside.join(', ')} aside`;
function drawnOtherwise(classic, app, things, { scale = 2, only = () => true, reach = 2, counted = [] } = {}) {
  const allowed = ({ thing, of }) => (thing.picture ? (8 * scale + of / 500) * (thing.rounded ? 4 : 1) : thing.corners ? 24 * scale : 10 * scale + of / 500);
  counted.push(...strangePixels(classic, app, things, { scale, only, reach }).map(found => ({ ...found, allowed: allowed(found) })).sort((a, b) => b.strange - a.strange));
  return counted.filter(found => found.strange > found.allowed).map(wordsOf);
}
// A failure that comes about on another machine only is read from its log,
// where there is room for text alone. So of each thing that is drawn
// otherwise the two pictures are written down as such: the PNG file of the
// thing and what is right around it, in base64, the classic app's and the app's.
const crop = ({ data, width, height, channels }, [left, top, wide, high], scale) => {
  const room = 3 * scale, within = (v, most) => Math.min(most, Math.max(0, Math.round(v)));
  const [x0, y0, x1, y1] = [within(left * scale - room, width), within(top * scale - room, height), within((left + wide) * scale + room, width), within((top + high) * scale + room, height)];
  const rows = Buffer.alloc((y1 - y0) * (1 + 3 * (x1 - x0)));
  for (let y = y0, at = 0; y < y1; y++) {
    at++;                                                // each row begins with the number of its filter: none
    for (let x = x0; x < x1; x++) for (let i = 0; i < 3; i++) rows[at++] = data[(y * width + x) * channels + i];
  }
  const part = (kind, of) => {
    const out = Buffer.alloc(of.length + 12);
    out.writeUInt32BE(of.length, 0);
    out.write(kind, 4, 'latin1');
    of.copy(out, 8);
    out.writeUInt32BE(zlib.crc32(out.subarray(4, of.length + 8)), of.length + 8);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(x1 - x0, 0);
  head.writeUInt32BE(y1 - y0, 4);
  head.set([8, 2], 8);                                    // eight bits for each of red, green and blue
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', zlib.deflateSync(rows)), part('IEND', Buffer.alloc(0))]);
};
function cutOut(classic, app, counted, scale) {
  const lines = [], done = new Set();
  for (const found of counted) {
    if (found.strange <= found.allowed) continue;
    lines.push(wordsOf(found));
    if (!found.thing.box || done.has(found.thing)) continue;         // the ground, or another corner of the same field
    done.add(found.thing);
    for (const [whose, picture] of [['the classic app', classic], ['the app', movedUp(app, found.thing.lower, scale)]]) {
      const file = crop(picture, found.thing.box, scale).toString('base64');
      lines.push(`${whose}: ` + (file.length < 40000 ? 'data:image/png;base64,' + file : `a picture of ${file.length} letters, too large for a log`));
    }
  }
  return lines.join('\n');
}
// What came near its limit and passed. The limits were measured on one machine, and another one can round otherwise.
const nearALimit = counted => counted.filter(found => found.strange > 0.6 * found.allowed && found.strange <= found.allowed).map(found => `${wordsOf(found)}, and ${Math.floor(found.allowed)} may be`);

// ————— two pictures of one page, measured —————
//
// What is one point too small hides in the comparison above: each of its
// pixels is found next to its place. So whatever has an edge, a length or a
// colour of its own is measured as well, to a fraction of a pixel, by how
// much of each pixel it covers:
//
// - a field: how wide and how high it is, where it stands, how round each of
//   its corners is, and its colour near its two ends. Its edges are held to
//   the box that the classic app's page gives it and not to that page's
//   picture, because a test browser puts the edges of a box on whole points,
//   whatever the screen's pixels are. The app puts them on whole pixels
// - the line around a field, which is too thin for the comparison above: its
//   colour, and how wide it is at each side and across each corner. One of a
//   point and a half is not asked how wide it is, because a test browser draws
//   it as one of a point, unlike a phone
// - a row of a list: the line between it and the row above, by its colour and
//   by how many pixels high it is
// - a bar: that, and how much of it is lit
// - words: how wide they are, where they stand across, how much ink they
//   hold, which tells a bold letter from a plain one, their colour and the
//   colour behind them
// - a sign: that, and how high it is
// - the ring: its radius, how wide its line is, its two colours, and how long
//   the lit part is in the middle of the line and near its two edges, which
//   its round ends decide
// - a picture: how large what is drawn in it is, and how hard its lines are.
//   One that is made much smaller in the wrong way passes over most of what it
//   was made from, and its lines come out broken, with steps where there was a
//   slope
// - and of each but a picture, where it says so, how far it stands from what it belongs to.
//
// Each limit lies between what the two renderers come to by themselves and
// what the smallest mistake does that was planted (docs/rewrite/M4.md).
const LIMIT = {
  size: 0.6,          // how wide and how high a field is, in points. The app puts each edge on a whole pixel: up to half a point at two pixels to a point
  across: 0.95,       // where its middle is
  down: 1.3,          // where its upper and its lower edge are. Down a long page that adds up (`down`)
  exact: 0.6,         // both of these for what is laid out in whole points, and where the middle of its letters is
  round: 1.25,        // the radius of a corner
  roundOnUneven: 3,   // the same where what is under the field shows beside it, with edges of its own, and in a shadow
  between: 0.15,      // how far from a whole pixel the edge of a field is drawn, in pixels
  line: { side: 0.15, corner: 0.32 },                     // how wide the line around a field is. At a corner the classic app cuts what lies in a card, and a little of the card's line with it
  lit: 0.75,          // how long the lit part of a bar or of the ring is
  colour: 1,          // of 255: what two ways of mixing a colour that lets another shine through come to
  words: { wide: 0.6, across: 1.2, ink: 14 },             // ink in 100 parts of the classic app's. A single letter, or a part of a line, may be 1.4 times as much wider
  sign: { wide: 0.45, high: 0.45, across: 1.2, ink: 4 },
  beside: { across: 0.75, down: 1.2, wordsDown: 1.6 },    // from what a thing belongs to
  ring: 0.3,          // its radius and its line
  // The lines of a picture, against the classic app's: from softer to harder.
  // The large one of a hold and of the player is made as a browser makes it. A
  // pixel of a small one is the mean of all that it covers. The classic app's
  // are softer than that or rougher, by how far a step between two sizes lies
  // from what is drawn.
  hard: { large: [0.7, 1.07], small: [0.45, 1.35] },
  figure: 1.4,        // how wide and how high what is drawn in a picture is, by how far its ink lies apart, in 100 parts of the classic app's
};
const LEAST = 9;      // the least step of a colour that is an edge, its three parts together
const FAINT = 3;      // the same for a field that is nearly the colour of its ground
const far = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
const colourAt = ({ data, width, channels }, x, y) => { const at = (y * width + x) * channels; return [data[at], data[at + 1], data[at + 2]]; };
// The colour at a place that lies anywhere between pixels: a mix of the four around it.
function colourBetween(picture, x, y) {
  const u = x - 0.5, v = y - 0.5, [i, j] = [Math.floor(u), Math.floor(v)], colour = [0, 0, 0];
  for (const [di, dj, part] of [[0, 0, (1 - u + i) * (1 - v + j)], [1, 0, (u - i) * (1 - v + j)], [0, 1, (1 - u + i) * (v - j)], [1, 1, (u - i) * (v - j)]]) colourAt(picture, i + di, j + dj).forEach((value, n) => { colour[n] += part * value; });
  return colour;
}

// Along a line of pixels from outside a field into it: how far away each one's colour is from the first one's.
function stepsIn(picture, x, y, dx, dy, long) {
  const steps = [];
  let first = null;
  for (let i = 0; i < long; i++, x += dx, y += dy) {
    if (x < 0 || y < 0 || x >= picture.width || y >= picture.height) break;
    const colour = colourAt(picture, x, y);
    steps.push(far(colour, first ??= colour));
  }
  return steps;
}
// And after how many pixels the field begins. One that is partly covered counts as that part. Null where there is no edge.
function edgeIn(steps, least = LEAST) {
  const first = steps.findIndex(step => step >= least);
  return first < 0 ? null : first + 1 - ((steps[first - 1] ?? 0) + steps[first]) / Math.max(steps[first], steps[first + 1] ?? 0, steps[first + 2] ?? 0);
}
// Where the edges of a field are drawn, looked for up to three points from its box, or two where others are near: [left, top, right, bottom] in points.
function edgesOf(picture, { box: [left, top, wide, high], square, uneven, faint, along = 0.5 }, scale) {
  const [l, t, r, b] = [left, top, left + wide, top + high].map(v => Math.round(v * scale)), out = Math.ceil((square ? 2 : 3) * scale), long = 2 * out + 2;
  // In the middle of the side. Where what is beside the field has edges of its own, at nine places along the side, and what most of them say.
  const places = uneven ? [1, 2, 3, 4, 5, 6, 7, 8, 9].map(part => part / 10) : [along];
  const from = (stepsAt, side, by) => {
    const found = places.map(part => edgeIn(stepsAt(part), faint ? FAINT : LEAST)).filter(edge => edge !== null).sort((a, b) => a - b);
    return found.length * 2 > places.length ? side + by * (found[found.length >> 1] - out) : null;
  };
  // First down. Then across, between what was found: a thin bar can stand a point aside of its box.
  const x = part => Math.round(l + (r - l) * part), up = from(part => stepsIn(picture, x(part), t - out, 0, 1, long), t, 1), down = from(part => stepsIn(picture, x(part), b + out - 1, 0, -1, long), b, -1);
  const y = part => Math.floor((up ?? t) + ((down ?? b) - (up ?? t)) * part), start = from(part => stepsIn(picture, l - out, y(part), 1, 0, long), l, 1), end = from(part => stepsIn(picture, r + out - 1, y(part), -1, 0, long), r, -1);
  return [start, up, end, down].map(v => (v === null ? null : v / scale));
}
// How round the four corners of a field are, by how much of the square in each of them it leaves free: the radius in points.
function radiiOf(picture, edges, round, scale) {
  const [l, t, r, b] = edges.map(v => v * scale), side = Math.min(Math.ceil((round + 3) * scale), Math.floor((r - l) / 2), Math.floor((b - t) / 2));
  const radius = (x, y, dx, dy) => {
    let free = 0;
    for (let i = 0; i < side; i++) {
      // Each row from two pixels outside, so that the first is the ground's.
      const row = dy > 0 ? Math.floor(y) + i : Math.ceil(y) - 1 - i, edge = edgeIn(stepsIn(picture, dx > 0 ? Math.floor(x) - 2 : Math.ceil(x) + 1, row, dx, 0, side + 4));
      free += Math.min(side, Math.max(0, (edge ?? side + 2) - 2));
    }
    return Math.sqrt(free / (1 - Math.PI / 4)) / scale;
  };
  return [radius(l, t, 1, 1), radius(r, t, -1, 1), radius(l, b, 1, -1), radius(r, b, -1, -1)];
}
// The colours of a field near its left and its right end, inside the line
// around it and beside what it holds. A bar that is partly lit has another at
// each end, and is lit for so many points from its left one: `lit`.
function endsOf(picture, [start, up, end, down], scale, along = 0.5) {
  const y = Math.floor((up + (down - up) * along) * scale), [from, to] = [start + 2.5, end - 2.5].map(x => Math.floor(x * scale)), [first, last] = [from, to].map(x => colourAt(picture, x, y));
  let x = from;
  while (x < to && far(colourAt(picture, x, y), first) < far(first, last) / 2) x++;
  return { colours: [first, last], lit: far(first, last) < LEAST ? null : x / scale - start };
}
// The colour of the line at each side of a field, in the middle of the side,
// or null where it has none: the first other colour on the way from the field
// to its edge. Where a line has two pixels or more it is the second of them,
// because the first one can be half the field's.
function linesAround(picture, edges, lines, scale, along = 0.5) {
  const [l, t, r, b] = edges.map(v => Math.round(v * scale)), x = Math.floor(l + (r - l) * along), y = Math.floor(t + (b - t) * along), into = Math.ceil(3 * scale);
  return [[l + into, y, -1, 0], [x, t + into, 0, -1], [r - 1 - into, y, 1, 0], [x, b - 1 - into, 0, 1]].map(([x, y, dx, dy], i) => {
    if (!lines[i]) return null;
    const own = colourAt(picture, x, y);
    let step = 1;
    while (step < 2 * into && far(colourAt(picture, x + step * dx, y + step * dy), own) <= 3) step++;
    return colourAt(picture, x + (step + (scale >= 2 ? 1 : 0)) * dx, y + (step + (scale >= 2 ? 1 : 0)) * dy);
  });
}
// How wide that line is, in points, by how much of its colour lies on the way
// across it: in the middle of each side, from the left one on clockwise, and
// across the corner behind each side. Null where that is not asked, where the
// line can hardly be told from the field or from what is beside it, and where
// that is not one even colour.
//   colours  the line's at each side, as `linesAround` found it
function widthsAround(picture, [l, t, r, b], lines, colours, round, scale, along = 0.5) {
  const { width, height } = picture, ROOM = 2.5, STEP = 0.1;
  // How much of a colour there is in a mix of it with another one.
  const partOf = (line, other) => { const step = line.map((v, i) => v - other[i]), whole = step.reduce((sum, v) => sum + v * v, 0); return mix => Math.min(1, Math.max(0, step.reduce((sum, v, i) => sum + v * (mix[i] - other[i]), 0) / whole)); };
  // On a way of so many points, which begins inside the field and ends beside it. Up to the line it is a mix of the field's colour and the line's, and from there on one of the line's and of what is beside it.
  const crossed = (x, y, dx, dy, long, line) => {
    const way = Array.from({ length: Math.round(long * scale / STEP) + 1 }, (_, i) => colourBetween(picture, Math.min(width - 1, Math.max(1, x * scale + i * STEP * dx)), Math.min(height - 1, Math.max(1, y * scale + i * STEP * dy))));
    const [inside, beside] = [way[0], way.at(-1)];
    if (Math.min(far(line, inside), far(line, beside)) < 2 * LEAST || far(way.at(-1 - Math.round(ROOM / 2 * scale / STEP)), beside) > LEAST) return null;
    const at = way.reduce((best, colour, i) => (far(colour, line) < far(way[best], line) ? i : best), 0), [before, behind] = [partOf(line, inside), partOf(line, beside)];
    return way.reduce((sum, colour, i) => sum + (i <= at ? before : behind)(colour), 0) * STEP / scale;
  };
  const asked = i => typeof lines[i] === 'number' && lines[i] > 0;
  const x = l + (r - l) * along, y = t + (b - t) * along;
  const sides = [[l, y, -1, 0], [x, t, 0, -1], [r, y, 1, 0], [x, b, 0, 1]].map(([x, y, dx, dy], i) => (asked(i) && colours[i] ? crossed(x - (lines[i] + ROOM) * dx, y - (lines[i] + ROOM) * dy, dx, dy, lines[i] + 2 * ROOM, colours[i]) : null));
  const corners = [[l + round, t + round, -1, -1], [r - round, t + round, 1, -1], [r - round, b - round, 1, 1], [l + round, b - round, -1, 1]].map(([x, y, dx, dy], i) => {
    const next = (i + 1) % 4, colour = colours[i] || colours[next], from = Math.max(0, round - lines[i] - ROOM), slope = Math.SQRT1_2;
    return asked(i) && asked(next) && colour && round >= 2 ? crossed(x + from * dx * slope, y + from * dy * slope, dx * slope, dy * slope, round + ROOM - from, colour) : null;
  });
  return [sides, corners];
}
// The colours that lie above one another at the upper edge of a row, from what is above it to its own ground, and over how many pixels each goes.
function layersOver(picture, [left, top, wide], scale) {
  const x = Math.round((left + wide / 2) * scale), layers = [];
  for (let y = Math.max(0, Math.round((top - 3) * scale)); y < Math.min(picture.height, (top + 4) * scale); y++) {
    const colour = colourAt(picture, x, y);
    if (!layers.length || far(colour, layers.at(-1).is) > 3) layers.push({ is: colour, high: 0 });
    layers.at(-1).high++;
  }
  return layers;
}
// What lies on the pixels that belong to a thing. Its ground is the colour it
// has most of, and its own colour the one that is farthest from that.
//   ink           how much of it is covered, in square points
//   wide, high    from the first to the last column and row that are covered
//   x, y          the middle of its ink
//   spread        how far from that its ink lies in the mean, across and down
function inkIn(picture, owner, at, [left, top, wide, high], scale) {
  const { width, height } = picture, room = Math.ceil(2 * scale), times = new Map();
  const [l, t] = [left, top].map(v => Math.max(0, Math.floor(v * scale) - room)), r = Math.min(width, Math.ceil((left + wide) * scale) + room), b = Math.min(height, Math.ceil((top + high) * scale) + room);
  const each = what => { for (let y = t; y < b; y++) for (let x = l; x < r; x++) if (owner[y * width + x] === at) what(x, y, colourAt(picture, x, y)); };
  each((x, y, [red, green, blue]) => { const colour = red << 16 | green << 8 | blue; times.set(colour, (times.get(colour) || 0) + 1); });
  if (times.size === 0) return { ink: 0 };             // outside the window, or under other things
  const colours = [...times.keys()].map(colour => ({ is: [colour >> 16, colour >> 8 & 255, colour & 255], times: times.get(colour) }));
  const ground = colours.reduce((a, b) => (b.times > a.times ? b : a)).is, own = colours.reduce((a, b) => (far(b.is, ground) > far(a.is, ground) ? b : a)).is;
  if (far(own, ground) < LEAST) return { ground, ink: 0 };
  const step = own.map((v, i) => v - ground[i]), whole = step.reduce((sum, v) => sum + v * v, 0), columns = new Float64Array(r - l), rows = new Float64Array(b - t);
  let ink = 0, sumX = 0, sumY = 0, sumXX = 0, sumYY = 0;
  each((x, y, colour) => {
    const covered = Math.min(1, step.reduce((sum, v, i) => sum + v * (colour[i] - ground[i]), 0) / whole);
    if (covered < 0.06) return;                        // no ink: a ground that is not one even colour
    ink += covered;
    sumX += covered * (x + 0.5);
    sumY += covered * (y + 0.5);
    sumXX += covered * (x + 0.5) ** 2;
    sumYY += covered * (y + 0.5) ** 2;
    columns[x - l] = Math.max(columns[x - l], covered);
    rows[y - t] = Math.max(rows[y - t], covered);
  });
  // Where it begins and where it ends, by the first and the last column that has ink in it, or row.
  const [[start, end], [up, down]] = [[columns, l], [rows, t]].map(([covered, from]) => {
    const [first, last] = [covered.findIndex(v => v >= 0.25), covered.findLastIndex(v => v >= 0.25)];
    return [from + first + 1 - covered[first], from + last + covered[last]].map(v => v / scale);
  });
  const spread = [[sumX, sumXX], [sumY, sumYY]].map(([sum, squares]) => Math.sqrt(squares / ink - (sum / ink) ** 2) / scale);
  return { ground, own, ink: ink / scale / scale, wide: end - start, high: down - up, x: sumX / ink / scale, y: sumY / ink / scale, middle: (start + end) / 2, spread };
}
// How hard the lines in a picture are: the squares of the steps from each
// pixel to the next, across and down, together. A step in one is twice as
// much as the same step in two.
function hardnessOf(picture, [left, top, wide, high], scale) {
  const [l, t, r, b] = [left, top, left + wide, top + high].map(v => Math.round(v * scale));
  let sum = 0;
  for (let y = t; y < b; y++) for (let x = l; x < r; x++) {
    const is = colourAt(picture, x, y);
    if (x + 1 < r) colourAt(picture, x + 1, y).forEach((v, i) => { sum += (v - is[i]) ** 2; });
    if (y + 1 < b) colourAt(picture, x, y + 1).forEach((v, i) => { sum += (v - is[i]) ** 2; });
  }
  return sum;
}
// The middle of a thing where it is drawn, in points, or null where that cannot be measured.
function middleOf(picture, owner, at, thing, scale) {
  const { box, corners, picture: figure } = thing;
  if (figure) return null;
  if (corners) { const [left, top, right, bottom] = edgesOf(picture, thing, scale); return [left, top, right, bottom].includes(null) ? null : [(left + right) / 2, (top + bottom) / 2]; }
  const { ink, x, y } = inkIn(picture, owner, at, box, scale);
  return ink ? [x, y] : null;
}
// The ring of the routine's clock. The classic app draws it in a square of
// 180: a circle with a radius of 78 in the middle, and a line of 10 along it.
//   radius, line  in points
//   colours       of the lit part and of the rest
//   lit           how long the lit part is, along the middle of the line and a third of the line to either side of that. Null where the ring has one colour
function ringOf(picture, [left, top, side], scale) {
  const unit = side / 180, radius = 78 * unit, line = 10 * unit;
  let x = left + side / 2, y = top + side / 2, outer = 0, inner = 0;
  // The colour at so many points from the middle, in a direction that is counted from the top as a clock's is.
  const on = (angle, away) => colourBetween(picture, (x + away * Math.sin(angle)) * scale, (y - away * Math.cos(angle)) * scale);
  // Where the line begins on the way to its middle: half way from the one colour to the other.
  const edge = (angle, from) => {
    const start = on(angle, from), whole = far(on(angle, radius), start), step = Math.sign(radius - from) * 0.1;
    let away = from;
    while (far(on(angle, away), start) < whole / 2) away += step;
    return away;
  };
  const RAYS = 180;
  for (let look = 0; look < 3; look++) {
    let sumX = 0, sumY = 0, sumOuter = 0, sumInner = 0;
    for (let i = 0; i < RAYS; i++) {
      const angle = 2 * Math.PI * (i + 0.5) / RAYS, [a, b] = [edge(angle, radius + line / 2 + 2.5), edge(angle, radius - line / 2 - 2.5)];
      sumOuter += a;
      sumInner += b;
      sumX += (a + b) / 2 * Math.sin(angle);
      sumY -= (a + b) / 2 * Math.cos(angle);
    }
    // The middle is where it is as far to every side.
    [outer, inner, x, y] = [sumOuter / RAYS, sumInner / RAYS, x + 2 * sumX / RAYS, y + 2 * sumY / RAYS];
  }
  const STEPS = 3600, around = away => Array.from({ length: STEPS }, (_, i) => on(2 * Math.PI * i / STEPS, away));
  const middle = (outer + inner) / 2, ground = on(0, inner - 2), colours = around(middle);
  const lit = colours.reduce((a, b) => (far(b, ground) > far(a, ground) ? b : a)), rest = colours.reduce((a, b) => (far(b, ground) < far(a, ground) ? b : a));
  const step = lit.map((v, i) => v - rest[i]), whole = step.reduce((sum, v) => sum + v * v, 0);
  const long = away => around(away).reduce((sum, colour) => sum + Math.min(1, Math.max(0, step.reduce((s, v, i) => s + v * (colour[i] - rest[i]), 0) / whole)), 0) / STEPS * 2 * Math.PI * away;
  return { radius: middle, line: outer - inner, colours: [lit, rest].map(colour => colour.map(Math.round)), lit: far(lit, rest) < 3 * LEAST ? null : [-0.35, 0, 0.35].map(part => long(middle + part * line)) };
}

// What is measured otherwise in the app's picture than in the classic app's,
// in words. The names of the things that were measured are added to
// `measured`: what is partly outside the window, or under what floats over
// the page, is left to another window.
function measuredOtherwise(classic, app, things, { scale = 2, only = () => true, down = LIMIT.down, measured = new Set() } = {}) {
  const { width, height } = classic, reach = Math.max(2, down), { owner } = belongings(things, width, height, scale, reach), out = [], aside = new Map(), r = v => Math.round(v * 100) / 100;
  const meets = ([a, b, c, d], [e, f, g, h]) => a < e + g && e < a + c && b < f + h && f < b + d, over = things.filter(thing => thing.over).map(({ box: [left, top, wide, high], shade, darkens }) => { const room = shade ?? darkens ?? reach; return [left - room, top - room, wide + 2 * room, high + 2 * room]; });
  things.forEach((thing, at) => {
    const { box } = thing, [left, top, wide, high] = box, wrong = [], pictures = [classic, movedUp(app, thing.lower, scale)], both = what => pictures.map(what);
    if (left < 0 || top < 0 || (left + wide) * scale > width || (top + high) * scale > height || !thing.over && over.some(other => meets(box, other))) return;
    const inARow = (thing.after ?? 0) / 2 / scale;
    const holds = (what, is, should, limit) => { if (!(Math.abs(is - should) <= limit)) wrong.push(`${what} ${r(is)}, in the classic app ${r(should)}`); };
    const coloured = (what, is, should) => { if (is.some((v, i) => Math.abs(v - should[i]) > LIMIT.colour)) wrong.push(`${what} ${is.join(' ')}, in the classic app ${should.join(' ')}`); };
    const lit = (what, is, should) => { if (is !== null || should !== null) holds(what, is ?? 0, should ?? 0, LIMIT.lit); };
    if (thing.layers && only(thing)) {
      const [there, here] = both(picture => layersOver(picture, box, scale));
      if (there.length !== here.length) wrong.push(`${here.length} colours lie above one another at its upper edge, in the classic app ${there.length}`);
      else here.forEach((layer, i) => {
        coloured(`of the colours at its upper edge the ${i + 1}. is`, layer.is, there[i].is);
        // The first and the last go on.
        if (i > 0 && i < here.length - 1) holds(`the ${i + 1}. goes over so many pixels:`, layer.high, there[i].high, 0);
      });
      if (wrong.length) out.push(`${thing.name}: ${wrong.join(', ')}`);
    }
    if (thing.soft || !only(thing)) return;
    measured.add(thing.name);
    if (thing.picture) {
      const [there, here] = both(picture => hardnessOf(picture, box, scale)), hard = here / there, [least, most] = LIMIT.hard[thing.picture];
      if (!(hard >= least && hard <= most)) wrong.push(`its lines are ${r(hard)} times as hard as in the classic app`);
      const [a, b] = both(picture => inkIn(picture, owner, at, box, scale));
      // In a smaller one the classic app's thin lines are gone here and there, and what is left says little about the whole.
      if (a.ink && b.ink && wide * scale >= 300) {
        ['wide', 'high'].forEach((what, i) => holds(`what is drawn in it is so ${what}, in 100 parts of the classic app's:`, 100 * b.spread[i] / a.spread[i], 100, LIMIT.figure));
      }
    } else if (thing.ring) {
      const [there, here] = both(picture => ringOf(picture, box, scale));
      holds('its radius is', here.radius, there.radius, LIMIT.ring);
      holds('its line is', here.line, there.line, LIMIT.ring);
      ['its lit part is', 'the rest of it is'].forEach((what, i) => coloured(what, here.colours[i], there.colours[i]));
      ['near its inner edge', 'in the middle of its line', 'near its outer edge'].forEach((where, i) => lit(`${where} it is lit for`, here.lit && here.lit[i], there.lit && there.lit[i]));
    } else if (thing.corners) {
      const [there, here] = both(picture => edgesOf(picture, thing, scale)), EDGES = ['left', 'top', 'right', 'bottom'], should = [left, top, left + wide, top + high].map((edge, i) => (thing.shadow && there[i]) ?? edge);
      EDGES.forEach((where, i) => { if ((there[i] === null) !== (here[i] === null)) wrong.push(`${there[i] === null ? 'an' : 'no'} edge at its ${where}, unlike in the classic app`); });
      // A button without a field has no edges, and what is as wide as the window has none at its sides.
      const has = (...sides) => sides.every(i => there[i] !== null && here[i] !== null);
      // The app puts the edges of a field on whole pixels. Where a line lies around it that is close in colour to what is beside it, this cannot be told.
      if (!thing.shadow && !thing.uneven && !thing.pressed && !(thing.lines || []).some(Boolean)) EDGES.forEach((where, i) => { if (here[i] !== null && Math.abs(here[i] * scale - Math.round(here[i] * scale)) > LIMIT.between) wrong.push(`its ${where} edge is drawn between two pixels, at ${r(here[i] * scale)}`); });
      if (has(0, 2)) {
        holds('its width is', here[2] - here[0], should[2] - should[0], LIMIT.size);
        holds('its middle is across at', (here[0] + here[2]) / 2, (should[0] + should[2]) / 2, thing.exact ? LIMIT.exact : LIMIT.across + inARow);
      }
      if (has(1, 3)) holds('its height is', here[3] - here[1], should[3] - should[1], thing.rows || LIMIT.size);
      for (const i of [1, 3]) if (has(i)) holds(`its ${EDGES[i]} edge is down at`, here[i], should[i], thing.exact ? LIMIT.exact : i === 3 && thing.rows || down);
      if (has(0, 1, 2, 3)) {
        const [a, b] = [there, here].map((edges, i) => radiiOf(pictures[i], edges, thing.round || 0, scale));
        // Of a small one the four together: each is a few pixels.
        const mean = of => of.reduce((sum, v) => sum + v, 0) / of.length;
        if (thing.square) holds('its corners are as round as', mean(b), mean(a), LIMIT.round);
        else ['top left', 'top right', 'bottom left', 'bottom right'].forEach((where, i) => holds(`its ${where} corner is as round as`, b[i], a[i], thing.uneven || thing.shadow ? LIMIT.roundOnUneven : LIMIT.round));
        aside.set(thing.name, [0, 1].map(i => (here[i] + here[i + 2] - should[i] - should[i + 2]) / 2));
      }
      if (thing.lines && !here.includes(null) && !there.includes(null)) {
        // At a side that is all bow, as each of a round button's is, there is no such place.
        const round = Math.min(thing.round || 0, wide / 2, high / 2), straight = [high, wide, high, wide].map((side, i) => thing.lines[i] && side - 2 * round > 4);
        const [a, b] = [there, here].map((edges, i) => linesAround(pictures[i], edges, straight, scale, thing.along));
        EDGES.forEach((where, i) => { if (a[i]) coloured(`the line at its ${where} is`, b[i], a[i]); });
        const [c, d] = [[there, a], [here, b]].map(([edges, colours], i) => widthsAround(pictures[i], edges, thing.lines, colours, round, scale, thing.along)), asWide = (where, is, should, limit) => { if (is !== null && should !== null) holds(`the line ${where} is so wide:`, is, should, limit); };
        EDGES.forEach((where, i) => asWide(`at its ${where}`, d[0][i], c[0][i], LIMIT.line.side));
        ['top left', 'top right', 'bottom right', 'bottom left'].forEach((where, i) => asWide(`around its ${where} corner`, d[1][i], c[1][i], LIMIT.line.corner));
      }
      if (!thing.filled && here.concat(there).some(edge => edge !== null)) {
        const [a, b] = [there, here].map((edges, i) => endsOf(pictures[i], edges.map((edge, n) => edge ?? should[n]), scale, thing.along));
        ['left', 'right'].forEach((where, i) => coloured(`near its ${where} end it is`, b.colours[i], a.colours[i]));
        if (thing.bar) lit('it is lit for', b.lit, a.lit);
      }
    } else {
      const [there, here] = both(picture => inkIn(picture, owner, at, box, scale)), limit = thing.sign ? LIMIT.sign : LIMIT.words;
      // A test browser draws a sign whole points from the window's edges, wherever its box begins. Its place is where the box is.
      if (thing.sign && there.ink) { there.x += left - Math.round(left); there.y += top - Math.round(top); }
      coloured('the colour behind it is', here.ground, there.ground);
      if (there.ink === 0 || here.ink === 0) {
        if (there.ink !== here.ink) wrong.push(here.ink ? 'something is drawn there, and nothing in the classic app' : 'nothing is drawn there');
      } else {
        coloured('its colour is', here.own, there.own);
        holds('its width is', here.wide, there.wide, limit.wide * (thing.close ? 1.4 : 1));
        if (limit.high) holds('its height is', here.high, there.high, limit.high);
        // The app's letters are a little heavier, and more so at the one end of a line than at the other: half a point, where that is long.
        if (thing.exact) {
          holds('its middle is across at', here.middle, there.middle, LIMIT.exact);
          holds('its middle is down at', here.y, there.y + 0.25, LIMIT.exact);
        } else holds('its middle is across at', here.x, there.x, limit.across + inARow);
        holds('its ink, in 100 parts of the classic app\'s, is', 100 * here.ink / there.ink, 100, limit.ink * (thing.bowed ? 1.6 : 1));
        aside.set(thing.name, [here.x - there.x, here.y - there.y]);
      }
    }
    for (const other of thing.beside || []) {
      if (!aside.has(thing.name) || !aside.has(other)) continue;
      const [a, b] = [aside.get(thing.name), aside.get(other)];
      holds(`from ${other} it is off across by`, a[0] - b[0], 0, LIMIT.beside.across);
      holds(`from ${other} it is off down by`, a[1] - b[1], 0, thing.corners || thing.sign ? LIMIT.beside.down : LIMIT.beside.wordsDown);
    }
    if (wrong.length) out.push(`${thing.name}: ${wrong.join(', ')}`);
  });
  return out;
}

module.exports = { drawnOtherwise, measuredOtherwise, cutOut, nearALimit };
