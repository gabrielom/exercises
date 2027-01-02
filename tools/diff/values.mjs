// Test vectors for the lowest layer of the Kotlin core: numbers as text, JSON
// in and out, and the handful of JavaScript rules the classic app's data code
// relies on. Every expected value here is computed by this JavaScript engine.
//
// One vector per line, fields separated by tabs. Text is written as the hex of
// its UTF-16 code units, so that reading a vector needs no parser that is
// itself under test.

const hex = text => {
  let out = '';
  for (let i = 0; i < text.length; i++) out += text.charCodeAt(i).toString(16).padStart(4, '0');
  return out || '-';
};

const f64 = new Float64Array(1);
const u64 = new BigUint64Array(f64.buffer);
const bitsOf = x => { f64[0] = x; return u64[0].toString(16).padStart(16, '0'); };
const fromBits = b => { u64[0] = b; return f64[0]; };

function numbers(r, count) {
  const out = new Set();
  const add = x => { if (typeof x === 'number') out.add(bitsOf(x)); };

  for (const x of [0, -0, 1, -1, NaN, Infinity, -Infinity, 5e-324, 2.2250738585072014e-308, 2.225073858507201e-308,
    1.7976931348623157e308, 0.1, 0.2, 0.1 + 0.2, 0.5, 1.5, 72.5, 1e21, 1e21 - 65536, 1e21 + 131072, 1e-6, 1e-7, 1.5e-7,
    123456789012345680000, 0.000001234, 1 / 3, 2 / 3, 4.35, 0.000035, 9007199254740991, 9007199254740992, 9007199254740993,
    9007199254740994, 4503599627370496.5, 4503599627370495.5, 1e23, 8.41e21, 5e-7, 1.7976931348623157e308 / 3,
    2 ** 60, 2 ** 70, 2 ** -60, 123456.789, 100, 1e15, 1e16, 1e17, 299792458, 6.02214076e23, 6.62607015e-34]) add(x);

  // Around every power of two and of ten: the places where the rules change.
  for (let e = -1074; e <= 1023; e++) {
    const p = 2 ** e;
    add(p);
    if (r.chance(0.3)) { add(fromBits(BigInt('0x' + bitsOf(p)) + 1n)); add(fromBits(BigInt('0x' + bitsOf(p)) - 1n)); }
  }
  for (let e = -323; e <= 308; e++) {
    const p = Number(`1e${e}`);
    add(p);
    const b = BigInt('0x' + bitsOf(p));
    add(fromBits(b + 1n)); add(fromBits(b - 1n));
    add(Number(`${r.between(1, 9)}.${r.between(0, 999)}e${e}`));
  }
  // Whole numbers of every size, halves, and short decimals: what the app stores.
  for (let i = 0; i < count / 8; i++) {
    add(r.between(0, 1000));
    add(r.between(0, 1000) / 2);
    add(1.7e12 + r.int(1e11));
    add(r.int(2 ** 31) * r.pick([1, 1000, 1e6, 2 ** 22, 2 ** 30]));
    add(Number((r.float() * 10 ** r.between(-8, 22)).toPrecision(r.between(1, 17))));
    add(r.between(1, 99999) / 10 ** r.between(1, 9));
    add(-r.between(1, 99999) / 10 ** r.between(1, 9));
    // A short decimal of any length up to the 15 digits a double keeps, and
    // the doubles next to it, which need 16 or 17 digits to tell apart.
    const short = r.int(10 ** r.between(1, 15)) / 10 ** r.between(1, 7);
    add(short);
    if (short > 0 && r.chance(0.5)) {
      const b = BigInt('0x' + bitsOf(short));
      add(fromBits(b + 1n)); add(fromBits(b - 1n));
    }
  }
  // And any double at all.
  while (out.size < count) add(fromBits((BigInt(r.u32()) << 32n) | BigInt(r.u32())));

  return [...out].map(bits => `N\t${bits}\t${hex(String(fromBits(BigInt('0x' + bits))))}`);
}

function numberTexts(r, count) {
  const texts = new Set(['0', '-0', '0.0', '1.0', '1e3', '1E3', '1e+3', '1e-3', '0.1e1', '10e-1', '1.50', '0.5', '-0.0e5',
    '1e400', '-1e400', '1e-400', '4.9e-324', '2.4703282292062327e-324', '2.4703282292062328e-324', '2.47e-324', '2.48e-324',
    '1.7976931348623157e308', '1.7976931348623158e308', '1.7976931348623159e308', '17976931348623158079372897140530341507993413271003782693617377898044496829276475094664901797758720709633028641669288791094655554785194040263065748867150582068190890200070838367627385484581771153176447573027006985557136695962284291481986083893647529271907416844436551070434271155969950809304288017790417449779.0',
    '9007199254740993', '9007199254740992.5', '9007199254740993.0000000000000001', '0.30000000000000004', '0.3000000000000000444089209850062616169452667236328125',
    '2.2250738585072012e-308', '2.2250738585072011e-308', '2.225073858507201136057409796709131975934819546351645648023426109724822222021076945516529523908135087914149158913039621106870086438694594645527657207407820621743379988141063267329253552286881372149012981122451451889849057222307285255133155755015914397476397983411801999323962548289017107081850690630666655994938275772572015763062690663332647565300009245888316433037779791869612049497390377829704905051080609940730262937128958950003583799967207254304360284078895771796150945516748243471030702609144621572289880258182545180325707018860872113128079512233426288368622321503775666622503982534335974568884423900265498198385487948292206894721689831099698365846814022854243330660339850886445804001034933970427567186443383770486037861622771738545623065874679014086723327636718751234567890123456789012345678901e-308',
    '6.9e-324', '7.4109846876186981626485318930233205854758970392148714663837852375101326090531312779794975454245398856969484704316857659638998506553390969459816219401617281718945106978546710679176872575177347315553307795408549809608457500958111373034747658096871009590975442271004757307809711118935784838675653998783503015228055934046593739791790738723868299395818481660169122019456499931289798411362062484498678713572180352209017023903285791732520220528974020802906854021606612375549983402671300035812486479041385743401875520901590172592547146296175134159774938718574737870961645638908718119841271673056017045493004705269590165763776884908267986972573366521765567941072508764337560846003984904972149117463085539556354188641513168478436313080237596295773983001708984375e-324',
    '1.00000000000000011102230246251565404236316680908203125', '1.00000000000000011102230246251565404236316680908203124', '1.00000000000000011102230246251565404236316680908203126',
    '123456789012345678901234567890', '0.000000000000000000000000000000000000000000001', '1' + '0'.repeat(400), '0.' + '0'.repeat(400) + '1', '1' + '0'.repeat(30) + 'e-30',
  ]);
  const digits = n => { let s = ''; for (let i = 0; i < n; i++) s += r.between(0, 9); return s; };
  while (texts.size < count) {
    const whole = r.chance(0.2) ? '0' : String(r.between(1, 9)) + digits(r.weighted([[6, r.between(0, 6)], [3, r.between(7, 20)], [1, r.between(20, 60)]]));
    const frac = r.chance(0.5) ? '' : '.' + digits(r.weighted([[6, r.between(1, 6)], [3, r.between(7, 20)], [1, r.between(20, 60)]]));
    const exp = r.chance(0.6) ? '' : r.pick(['e', 'E']) + r.pick(['', '+', '-']) + r.weighted([[8, r.between(0, 30)], [2, r.between(280, 340)]]);
    texts.add((r.chance(0.2) ? '-' : '') + whole + frac + exp);
    // Texts that sit exactly on, or a hair off, the point halfway between two doubles.
    if (r.chance(0.15)) {
      const x = fromBits((BigInt(r.u32()) << 32n) | BigInt(r.u32()));
      if (Number.isFinite(x) && x !== 0) {
        const t = Math.abs(x).toPrecision(r.between(15, 21));
        texts.add(t);
      }
    }
  }
  return [...texts].map(t => `P\t${hex(t)}\t${bitsOf(JSON.parse(t))}`);
}

function toNumberTexts() {
  const texts = ['', ' ', '  12  ', '\t\n 7 \r', '12px', '1e', '1e+', '.5', '5.', '.', '+.5e2', '-.5E-2', '0x10', '0X1f', '0b101', '0o17', '0x', '0b2', '0o8',
    '-0x10', '+0x10', 'Infinity', '-Infinity', '+Infinity', 'infinity', 'Infinityx', 'NaN', 'abc', '1,5', '1 2', '1_000', '00012', '-00012.50', '１２',
    '0x1fffffffffffff', '0x20000000000001', '0x20000000000003', '0x3fffffffffffff', '0x40000000000002', '0x40000000000006', '0xfffffffffffff800',
    '0xfffffffffffffc00', '0xfffffffffffffbff', '0x' + 'f'.repeat(300), '0b' + '1'.repeat(60), '0b1' + '0'.repeat(52) + '1', '0b1' + '0'.repeat(52) + '11',
    '0o777777777777777777777', '\u00a012\u2003', '\ufeff3', '1e1000', '-1e1000', '1.7976931348623159e308', 'true', 'null', '[]', '1e-7', '-', '+', '--1', '1-',
    '72,5', '72.5kg', ' 72.5 kg', '.5.5', '5e3x', 'e3', '-.e3', '0.0000001', '-0', '+0', '0e0', '9007199254740993'];
  const lines = [];
  for (const t of texts) {
    lines.push(`T\t${hex(t)}\t${bitsOf(Number(t))}`);
    lines.push(`F\t${hex(t)}\t${bitsOf(parseFloat(t))}`);
  }
  return lines;
}

// Any JSON value: mostly small, sometimes strange.
export function anyJson(r, depth = 0) {
  const kind = r.weighted([[3, 'number'], [3, 'string'], [1, 'bool'], [1, 'null'], [depth < 3 ? 2 : 0, 'array'], [depth < 3 ? 3 : 0, 'object']]);
  switch (kind) {
    case 'number': return r.weighted([[5, r.between(-5, 2000)], [2, r.between(0, 400) / 2], [2, 1.7e12 + r.int(1e11)],
      [1, r.pick([0, -0, 1e21, 1e-7, 0.1 + 0.2, 5e-324, 1.7976931348623157e308, 2 ** 53, -(2 ** 53) - 2, 1e300, 123.456e-20])]]);
    case 'string': return anyString(r);
    case 'bool': return r.chance(0.5);
    case 'null': return null;
    case 'array': { const a = []; const n = r.between(0, 4); for (let i = 0; i < n; i++) a.push(anyJson(r, depth + 1)); return a; }
    default: { const o = {}; const n = r.between(0, 5); for (let i = 0; i < n; i++) o[anyKey(r)] = anyJson(r, depth + 1); return o; }
  }
}

export function anyString(r) {
  return r.weighted([
    [6, r.pick(['', 'L', 'R', 'reps', 'time', 'pec-deck', 'ankle-cars', '2026-12-17', 'a|b', 'é', 'Série A', '0', '12', ' 5 ', 'null', 'undefined', 'true'])],
    [2, String.fromCharCode(...Array.from({ length: r.between(1, 6) }, () => r.between(32, 126)))],
    [1, r.pick(['\u0000', '\u001f', '\n\t\r\b\f', '"', '\\', '/', '\u007f', '\u2028\u2029', '💪', '\ud83d', '\udcaa', '\udcaa\ud83d', 'a\ud83dz', '\u00e9\u0301', '\uffff'])],
  ]);
}

function anyKey(r) {
  return r.weighted([
    [8, r.pick(['t', 'd', 'ex', 'mode', 'v', 'w', 'side', 'routine', 'from', 'to', 'deleted', '_ts', 'id', 'name', 'seen', 'x', 'note'])],
    [2, r.pick(['0', '1', '2', '10', '007', '4294967294', '4294967295', '-1', '1.5', '1e3', ' 1', '', 'ünï', '💪'])],
    [1, anyString(r)],
  ]);
}

/**
 * A value written in ways JSON.stringify never writes it: a number with a
 * needless zero or exponent, a string with needless escapes, spaces between
 * the parts, a property twice. Reading such a text and writing it back has to
 * give what JavaScript gives, and not the text that came in.
 */
function respelled(r, v) {
  const gap = () => (r.chance(0.12) ? r.pick([' ', '\n', '\t', ' \r\n ']) : '');
  const string = t => {
    const plain = JSON.stringify(t);
    return r.weighted([
      [6, plain],
      [1, `"${Array.from({ length: t.length }, (_, i) => `\\u${t.charCodeAt(i).toString(16).padStart(4, '0')}`).join('')}"`],
      [1, `"${Array.from({ length: t.length }, (_, i) => `\\u${t.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')}`).join('')}"`],
      [1, plain.replace(/\//g, '\\/')],
    ]);
  };
  if (v === null || typeof v === 'boolean') return JSON.stringify(v);
  if (typeof v === 'number') {
    const plain = JSON.stringify(v);
    const whole = /^-?\d+$/.test(plain);
    const exponent = /e/.test(plain);
    return r.weighted([
      [6, plain],
      [1, exponent ? plain : whole ? `${plain}.0` : `${plain}0`],
      [1, exponent ? plain.toUpperCase() : `${plain}e0`],
      [1, exponent ? plain : `${plain}E+0`],
      [1, exponent ? plain : `${plain}${whole ? '.' : ''}00e-2`.replace(/^(-?\d+)\.(\d+)00e-2$/, '$1.$200e0')],
      [1, Object.is(v, 0) ? r.pick(['-0', '0.0', '-0.0', '0e5', '0.00']) : plain],
    ]);
  }
  if (typeof v === 'string') return string(v);
  if (Array.isArray(v)) return `[${gap()}${v.map(x => respelled(r, x)).join(`${gap()},${gap()}`)}${gap()}]`;
  const keys = Object.keys(v);
  // The properties in another order now and then. JavaScript keeps the order of the text, except for names that are whole numbers.
  if (r.chance(0.2)) keys.reverse();
  const parts = keys.map(k => `${string(k)}${gap()}:${gap()}${respelled(r, v[k])}`);
  // And one of them twice: the later one counts.
  if (keys.length && r.chance(0.15)) parts.splice(r.int(parts.length + 1), 0, `${JSON.stringify(r.pick(keys))}:${respelled(r, anyJson(r, 3))}`);
  return `{${gap()}${parts.join(`${gap()},${gap()}`)}${gap()}}`;
}

function jsonTexts(r, count) {
  const lines = [];
  const emit = text => {
    let compact = null, pretty = null;
    try { const v = JSON.parse(text); compact = JSON.stringify(v); pretty = JSON.stringify(v, null, 2); } catch { /* not JSON */ }
    lines.push(compact === null ? `J\t${hex(text)}\t!` : `J\t${hex(text)}\t${hex(compact)}\t${hex(pretty)}`);
  };
  for (const text of ['', ' ', 'nul', 'null ', ' true', 'falsE', '01', '-', '-01', '1.', '.5', '+1', '1e', '0x10', 'NaN', 'Infinity', "'a'", '"a', '"\\x41"',
    '"\\u12"', '"\\u00zz"', '"\t"', '"\n"', '"\u007f"', '"\u2028"', '[1,]', '[,1]', '[1 2]', '{"a":1,}', '{a:1}', '{"a" 1}', '{"a":}', '{,}', '[', ']', '{', '}',
    '[]', '{}', ' [ ] ', '\t{\n}\r', '{"a":1,"b":2,"a":3}', '{"b":1,"a":2,"1":3,"0":4,"01":5,"-1":6,"4294967294":7,"4294967295":8,"10":9,"9":10}',
    '{"__proto__":1,"constructor":2,"toString":3}', '"\\ud83d\\udcaa"', '"\\ud83d"', '"\\udcaa\\ud83d"', '"\\/\\b\\f\\n\\r\\t\\"\\\\"', '1e999', '-1e999',
    '-0', '-0.0', '0.0', '1.0', '1E2', '100e-2', '0.1e-6', '1e21', '1e-7', '123456789012345678901234567890', '[[[[[[]]]]]]', '[1]x', '1 1', 'true false',
    '\ufeff1', '\u00a01', '1\u00a0', '"\\u0000"', '"\\U0041"', '[-]', '[1e]', '[1e+]', '{"a":"b"}{', 'tru', 'nulll', '-Infinity', '[0,-0,0.0]',
    // Inside an object, where a text that is written the usual way is kept as it is.
    '{"a":1.0}', '{"a":1.50}', '{"a":-0}', '{"a":0.0}', '{"a":-0.0}', '{"a":0}', '{"a":1e2}', '{"a":1E2}', '{"a":0.5}', '{"a":-0.5}', '{"a":4.35}',
    '{"a":0.001}', '{"a":0.0001}', '{"a":0.00001}', '{"a":0.000001}', '{"a":0.0000001}', '{"a":0.00000015}', '{"a":123456789012345}', '{"a":1234567890123456}',
    '{"a":12345678901234567890}', '{"a":123456789012345678901234}', '{"a":0.12345678901234}', '{"a":0.1234567890123456}', '{"a":9007199254740993}',
    '{"a":100000000000000.5}', '{"a":99999999999999.9}', '{ "a":1}', '{"a" :1}', '{"a": 1}', '{"a":1 }', '{"a":1}', '{"a":[1, 2]}', '{"a":[ ]}', '{"a":{ }}',
    '{"a":{}}', '{"a":[]}', '{"a":"\\u0041"}', '{"a":"\\/"}', '{"a":"x\\"y"}', '{"a":"\\ud83d"}', '{"a":"\ud83d"}', '{"a":"\ud83d\udcaa"}', '{"\\u0061":1}',
    '{"1":1,"0":2}', '{"b":1,"1":2}', '{"a":1,"a":2}', '{"a":1,"b":2,"a":1}', '{"a":{"b":1 }}', '{"a":{"b":1.0}}', '{"a":{"b":1},"c":[{"d":2.0}],"e":{"f":3}}',
    '[{"a":1}, {"b":2}]', '[{"a":1.0},{"b":2}]', '[{"a":1},{"b":2.0},{"c":3}]', '{"a":{"b":{"c":{"d":1}}}}', '{"a":{"b":{"c":{"d":1.0}}},"e":{"f":2}}',
    '{"a":"\u2028","b":"\u007f"}', '{"a":true,"b":null,"c":false}', '{"__proto__":{"a":1}}', '{"a":1,"__proto__":2}']) emit(text);
  for (let i = 0; i < count; i++) {
    const v = anyJson(r);
    let text = r.chance(0.5) ? JSON.stringify(v) : JSON.stringify(v, null, r.pick([1, 2, '\t']));
    // Sometimes the text is damaged, and has to be refused the same way.
    if (r.chance(0.1) && text.length > 1) {
      const at = r.int(text.length);
      text = r.weighted([[1, text.slice(0, at)], [1, text.slice(0, at) + r.pick([',', '"', '}', ']', 'x', '\\', '\u0001']) + text.slice(at)], [1, text.slice(0, at) + text.slice(at + 1)]]);
    }
    emit(text);
    // The same kind of value, spelled in ways JSON.stringify never spells it.
    if (i % 2 === 0) emit(respelled(r, anyJson(r)));
  }
  return lines;
}

function semantics(r, count) {
  const lines = [];
  const text = v => JSON.stringify(v);
  const values = [];
  for (let i = 0; i < count; i++) values.push(anyJson(r, r.pick([0, 0, 2])));
  for (const v of [[], [[]], [null], [1, [2, [3]]], [null, 5], {}, { toString: 1 }, { valueOf: 1 }, { a: { toString: null } }, [{ toString: 0 }], '0', '', ' ', '0x1F', '1e3', [5], ['7'], [1, 2], true, false, null, 0, -0, 'abc', 'ABC', 'b', 'a', '10', '9', [10], [9], ['a'], 12, '12', 12.5]) values.push(v);
  for (const v of values) {
    const t = text(v);
    const a = JSON.parse(t);
    let str, num;
    try { str = hex(String(a)); } catch { str = '!'; }
    try { num = bitsOf(Number(a)); } catch { num = '!'; }
    lines.push(`S\t${hex(t)}\t${str}\t${num}\t${a ? 1 : 0}`);
  }
  // Pairs: equality and order.
  for (let i = 0; i < count; i++) {
    const ta = text(r.pick(values));
    const tb = r.chance(0.3) ? ta : text(r.pick(values));
    const a = JSON.parse(ta), b = JSON.parse(tb);
    let order;
    try { order = `${a < b ? 1 : 0}${a > b ? 1 : 0}${a <= b ? 1 : 0}${a >= b ? 1 : 0}`; } catch { order = '!'; }
    const same = new Set([a, b]).size === 1 ? 1 : 0;
    let sum;
    try { const n = r.pick([1, -1, 15, 0.5]); sum = `${bitsOf(n)}\t${hex(JSON.stringify([a + n]))}`; } catch { sum = '!\t!'; }
    lines.push(`C\t${hex(ta)}\t${hex(tb)}\t${a === b ? 1 : 0}${same}\t${order}\t${sum}`);
  }
  // Sorting by t, the way the log and the weight log are sorted.
  for (let i = 0; i < count / 4; i++) {
    const n = r.weighted([[1, r.between(0, 3)], [3, r.between(4, 40)], [1, r.between(100, 300)]]);
    const few = r.between(1, Math.max(1, n));
    const list = [];
    for (let k = 0; k < n; k++) {
      const t = r.weighted([[10, 1000 + r.int(few)], [1, String(1000 + r.int(few))], [1, null], [1, true], [1, -0], [1, 1000.5], [1, [1001]], [1, ' 1002 ']]);
      list.push({ t, k });
    }
    const before = text(list);
    const sorted = JSON.parse(before).sort((a, b) => a.t - b.t);
    lines.push(`O\t${hex(before)}\t${hex(text(sorted))}`);
  }
  // Property order: set and delete on an object, then write it out.
  for (let i = 0; i < count / 2; i++) {
    const o = {};
    const steps = [];
    const n = r.between(0, 8);
    for (let k = 0; k < n; k++) {
      const key = anyKey(r);
      if (key === '__proto__') continue;
      if (r.chance(0.2)) { delete o[key]; steps.push(`-${hex(key)}`); }
      else { o[key] = k; steps.push(`+${hex(key)}`); }
    }
    lines.push(`K\t${steps.join(',') || '-'}\t${hex(text(o))}\t${hex(text(Object.keys(o)))}`);
  }
  for (let i = 0; i < count; i++) {
    const x = r.weighted([[3, (r.float() - 0.5) * 2000], [3, r.between(-50, 50) + 0.5], [1, r.between(-50, 50)], [1, r.pick([0.49999999999999994, -0.5, -0.4, -0, 0, 2 ** 52 + 0.5, 2 ** 53, -(2 ** 52) - 0.5, NaN, Infinity, -Infinity, 1e300])]]);
    lines.push(`R\t${bitsOf(x)}\t${bitsOf(Math.round(x))}`);
  }
  // Dates as the export file writes them.
  for (let i = 0; i < count / 4; i++) {
    const ms = r.weighted([[6, 1.7e12 + r.int(2e11)], [2, r.int(4e12)], [1, -r.int(1e13)], [1, r.pick([0, -1, 951782400000, 951868799999, 4102444800000, 253402300799999, 253402300800000, -62167219200000, -62167219200001, 8.64e15, -8.64e15])]]);
    lines.push(`D\t${ms}\t${hex(new Date(ms).toISOString())}`);
  }
  return lines;
}

/**
 * Seconds as minutes and seconds. `fmtTime` is the classic app's own
 * function, and what it is handed is whatever a stored preference can hold.
 */
function times(r, count, fmtTime) {
  const lines = [];
  const emit = v => {
    const t = JSON.stringify(v);
    let out;
    try { out = hex(fmtTime(JSON.parse(t))); } catch { out = '!'; }
    lines.push(`M\t${hex(t)}\t${out}`);
  };
  for (const v of [0, -0, 0.4, 0.5, 1, 9, 10, 59, 59.4, 59.5, 60, 61, 90, 119.5, 599, 600, 601, 3599, 3599.5, 3600, 86400, 1e9, 1e21, 1e22,
    1.7976931348623157e308, -1, -0.5, -0.4, -1e9, 5e-324, '90', '', ' ', '0', '15', ' 45 ', '1e3', '0x10', '12abc', 'abc', '-5', '59.5',
    null, true, false, [], [90], ['90'], [1, 2], {}, { a: 1 }, { toString: 1 }]) emit(v);
  for (let i = 0; i < count; i++) {
    emit(r.weighted([[4, 15 * r.between(0, 60)], [4, r.between(0, 7200)], [3, r.between(0, 720000) / 100], [1, r.between(0, 100000) + 0.5],
      [1, String(r.between(0, 900))], [1, -r.between(0, 100) / 7], [1, r.float() * 10 ** r.between(0, 25)]]));
  }
  return lines;
}

/**
 * What the Routine screen writes: the holds of a cycle added up, what is
 * left of a série and of the cycle, and how long ago a série was finished.
 * `own` holds the classic app's own functions for the last three. What is
 * added up and what counts as a moment is whatever was stored.
 *
 * A value is written as "u" where there is none, as "n" and its bits where
 * it is a number that JSON cannot say, and else as "j" and its JSON.
 */
function routineTexts(r, count, own) {
  const lines = [];
  const value = v => (v === undefined ? 'u' : typeof v === 'number' && !Number.isFinite(v) ? `n${bitsOf(v)}` : `j${hex(JSON.stringify(v))}`);
  const inside = v => (v === undefined || typeof v === 'number' ? v : JSON.parse(JSON.stringify(v)));
  const result = x => (typeof x === 'string' ? `s${hex(x)}` : `n${bitsOf(x)}`);
  const odd = [null, undefined, true, false, '', ' 4 ', '07', 'abc', '1e2', [3], [], [1, 2], ['5'], {}, { i: 1 }, { toString: 1 }, 2.5, -2, 1e21, -0, NaN, Infinity];

  // a + b, as the overview adds the holds of the séries: the sum so far is a number, or a text once a text came along.
  const sums = [];
  for (const a of [0, 21, 80, NaN, '0', '05', '021undefined', '']) for (const b of odd) sums.push([a, b]);
  for (let i = 0; i < count; i++) {
    const a = r.weighted([[5, r.between(0, 80)], [3, String(r.between(0, 9999))], [1, r.pick(['NaN', '', '0null', 'x'])], [1, r.pick([NaN, 0.5, -3])]]);
    const b = r.weighted([[5, r.between(0, 25)], [2, String(r.between(0, 25))], [2, r.pick(odd)], [1, anyJson(r, r.pick([0, 0, 2]))]]);
    sums.push([a, b]);
  }
  for (const [a, b] of sums) {
    let sum;
    try { sum = result(inside(a) + inside(b)); } catch { sum = '!'; }
    lines.push(`U\t${value(a)}\t${value(b)}\t${sum}`);
  }

  // What is left of a série ("−17:30", "1:02:05") and of the cycle ("1h 15", "45 min").
  const spans = [0, -0, 0.4, 0.5, 1, 29.5, 30, 59, 59.5, 60, 89, 90, 1259.5, 1260, 1770, 1800, 3569.9, 3570, 3599, 3599.4, 3599.5, 3600, 3601, 3659, 3660,
    5400, 7110, 7199.5, 7200, 35999, 36000, 86399, 86400, 359999.5, 1e9, 1e21, 1.7976931348623157e308, -1, -0.5, -29, -30, -31, -3570, -3600, -7200,
    5e-324, NaN, Infinity, -Infinity];
  for (let i = 0; i < count; i++) {
    spans.push(r.weighted([[4, 90 * r.between(0, 80)], [4, r.between(0, 7200)], [4, r.between(0, 720000) / 100], [1, -r.between(0, 9000)], [1, r.float() * 10 ** r.between(0, 25)]]));
  }
  for (const x of spans) {
    lines.push(`L\t${bitsOf(x)}\t${hex(own.fmtLong(x))}`);
    lines.push(`E\t${bitsOf(x)}\t${hex(own.fmtLeft(x))}`);
  }

  // How long ago a série was finished: "today", "yesterday", "5d ago", "2w ago", "3mo ago".
  const DAY = 86400000;
  const now = 1.8e12;
  const whens = [];
  for (const days of [0, 1, 2, 6, 7, 10, 10.5, 17, 17.5, 24.5, 29, 30, 44, 45, 59, 60, 365, 4000]) {
    for (const off of [-1, 0, 1]) whens.push([now, now - days * DAY + off]);
  }
  for (const v of odd) whens.push([now, v]);
  for (const v of [now + 1, now + 5 * DAY, String(now - 3 * DAY), ` ${now - DAY} `, [now - 8 * DAY], [String(now - 40 * DAY)], 1, -1, 0]) whens.push([now, v]);
  for (let i = 0; i < count; i++) {
    const at = 1.7e12 + r.int(2e11);
    whens.push([at, r.weighted([[6, at - r.int(70 * DAY)], [2, at - r.int(3 * DAY)], [1, at + r.int(3 * DAY)], [1, String(at - r.int(70 * DAY))], [1, at - r.between(0, 60) * DAY]])]);
  }
  for (const [at, v] of whens) {
    let out;
    try { out = hex(own.agoShort(at, v === undefined ? undefined : typeof v === 'number' ? v : JSON.stringify(v))); } catch { out = '!'; }
    lines.push(`G\t${at}\t${value(v)}\t${out}`);
  }
  return lines;
}

/**
 * What the History screen writes: a number rounded to one place behind the
 * point, a number with its thousands set apart, and a stored day read and
 * written in each of the ways the screen writes one. `own` holds the classic
 * app's own functions for the days. The words are English here, as they are
 * in the cases (tools/diff/classic.mjs).
 */
function historyTexts(r, count, own) {
  const lines = [];
  const next = (x, by) => (x === 0 || !Number.isFinite(x) ? x : fromBits(BigInt('0x' + bitsOf(x)) + by));

  // +x.toFixed(1), as the tile and the chips of the weight changes are rounded. The hard ones lie on or beside a half.
  const rounded = new Set();
  const round = x => { for (const y of [x, -x]) rounded.add(bitsOf(y)); };
  for (const x of [0, NaN, Infinity, 5e-324, 0.04, 0.05, 0.15, 0.25, 0.35, 0.45, 1.005, 2.5, 7.25, 8.35, 1e21, 1e22, 1.7976931348623157e308,
    2 ** 49, 2 ** 49 - 0.0625, 2 ** 49 + 0.125, 2 ** 48 + 0.05, 2 ** 52, 2 ** 53, 562949953421311.94, 450359962737049.55, 450359962737049.65]) round(x);
  for (let i = 0; i < count; i++) {
    const x = r.weighted([[4, r.between(0, 4000) / 20], [3, r.between(0, 100000) / 100], [2, r.float() * 10 ** r.between(-2, 17)],
      [2, (2 * r.int(2 ** r.between(1, 49)) + 1) / 20], [1, r.int(2 ** 49) + r.pick([0.05, 0.25, 0.45, 0.55, 0.75, 0.95])]]);
    round(x);
    if (r.chance(0.5)) { round(next(x, 1n)); round(next(x, -1n)); }
  }
  for (const b of rounded) lines.push(`X\t${b}\t${bitsOf(+fromBits(BigInt('0x' + b)).toFixed(1))}`);

  // x.toLocaleString(), as the weight that was moved on a day is written.
  const written = new Set();
  const write = x => { for (const y of [x, -x]) written.add(bitsOf(y)); };
  for (const x of [0, NaN, Infinity, 1, 999, 1000, 1234567, 0.5, 0.0005, 0.00049, 0.0004999999, 1.0005, 2.00049999, 999.9995, 999.9994999, 999999.9996,
    1e15, 1e21, 1.5e21, 123456789012345680000, 1.7976931348623157e308, 5e-324, 1.5e-7, 0.1 + 0.2, 9007199254740993, 2 ** 70, 12345.678901]) write(x);
  for (let i = 0; i < count; i++) {
    write(r.weighted([[4, r.between(0, 40) * r.between(0, 400) / 2], [3, r.between(0, 1e7) / 1000], [3, r.between(0, 1e8) / 10000],
      [2, r.float() * 10 ** r.between(-6, 24)], [2, (r.between(0, 1e6) + 0.5) / 1000], [1, r.int(2 ** 40)]]));
  }
  for (const b of written) lines.push(`Y\t${b}\t${hex(fromBits(BigInt('0x' + b)).toLocaleString('en-US'))}`);

  // A stored day: which day it is, the months up to it, and how it is written on a row of the list, beside the bars, above the heat map and above a
  // month of weight changes. The last day of JavaScript's calendar is left out: whether it is one depends on the time zone.
  const days = new Set(['', 'x', '-', '--', '2026', '2026-07', '2026-07-', '2026--07', '-07-04', '2026-7-4', '2026-13-45', '2025-02-29', '2024-02-29', '1900-02-29',
    '2000-02-29', '2026-00-10', '2026-07-00', '2026-07-32', '2026-1e1-5', ' 2026-07-04 ', '2026-07-4.7', '2026-7.9-4', '2026.5-07-04', '2026-07-04T10', '0x7ea-7-4',
    'Infinity-1-1', '2026-Infinity-1', '2026-1-Infinity', '0-0-0', '0-1-1', '99-12-31', '99.9-1-1', '100-1-1', '100-0-1', '1-1-1000000', '1970-01-02', '1969-12-30',
    '275760-09-12', '275760-09-14', '275761-01-01', '1000000-1-1', '1e21-1-1', '1-1e21-1', '1-1-1e21', '2026-12-25-9', '20260704', 'today']);
  const two = n => String(n).padStart(2, '0');
  for (let i = 0; i < count; i++) {
    days.add(`${r.weighted([[5, r.between(2015, 2035)], [2, r.between(1900, 2200)], [1, r.between(0, 9999)]])}-${two(r.between(1, 12))}-${two(r.between(1, 31))}`);
    if (r.chance(0.2)) days.add(Array.from({ length: r.pick([2, 3, 3, 3, 4]) }, () => r.pick(['', ' ', '7', '07', '12', '13', '0', '31', '45', '400', '1.5', '2026', '1e2', '0b11', 'x'])).join('-'));
  }
  for (const text of days) {
    if (text === '1970-01-01' || text === '1969-12-31') continue;   // "Today" and "Yesterday" on the page that is asked
    const { day, month, name, row } = own.dayTexts(text);
    const since = day ? new Date(Date.UTC(2000, 0, 1)) : null;
    if (since) since.setUTCFullYear(day[0], day[1] - 1, day[2]);
    const [y, m] = text.slice(0, 7).split('-').map(Number);
    lines.push(['Z', hex(text), day ? day.join('/') : '!', bitsOf(month), hex(name), hex(row),
      hex(since ? since.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'Invalid Date'),
      hex(new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }))].join('\t'));
  }

  // The name of a month that is counted from the year 0, as beside the bars, where the count goes back past the beginning and may be no whole number.
  for (const n of [NaN, Infinity, -Infinity, 0, -1, -2, -11, -12, -13, -0.5, 0.5, 11, 11.99, 12, 24311, 24311.5, 24312, 3.3e6, 3309131, 1e21,
    ...Array.from({ length: Math.ceil(count / 4) }, () => r.weighted([[3, r.between(22800, 26400)], [1, r.between(-400, 400)], [1, r.between(-4000, 400000) / 10]]))]) {
    lines.push(`V\t${bitsOf(n)}\t${hex(own.monthName(n))}`);
  }
  return lines;
}

/**
 * What a pasted setup code goes through: the blanks around it are taken off
 * (`trim`), and its Base64 is read (`atob`), which is forgiving about blanks
 * inside and about what ends it, and about nothing else.
 */
function pastedTexts(r, count) {
  const lines = [];
  const blanks = [' ', '\t', '\n', '\v', '\f', '\r', '\u00a0', '\u1680', '\u2000', '\u2007', '\u200a', '\u2028', '\u2029', '\u202f', '\u205f', '\u3000', '\ufeff'];
  const noBlanks = ['\u0000', '\u001c', '\u0085', '\u180e', '\u200b', '\u200d', '\u2060', '\u00ad', 'x'];
  const some = (from, most) => Array.from({ length: r.between(0, most) }, () => r.pick(from)).join('');
  const texts = ['', ' ', ...blanks, ...noBlanks, ...blanks.map(c => `${c}a${c}b${c}`)];
  for (let i = 0; i < count; i++) texts.push(some(r.chance(0.8) ? blanks : [...blanks, ...noBlanks], 4) + r.pick(['', 'ghp_x', 'a b', 'exsync1:YQ==']) + some(r.chance(0.8) ? blanks : [...blanks, ...noBlanks], 4));
  for (const t of texts) lines.push(`W\t${hex(t)}\t${hex(t.trim())}`);

  const codes = ['', '=', '==', '===', '====', 'Y', 'YQ', 'YQ=', 'YQ==', 'YQ===', 'YQ====', 'YWI', 'YWI=', 'YWI==', 'YWJj', 'YWJj=', 'YWJj==', 'YWJjZ', 'YR==', 'YWJ=', 'YWJ', 'Y===', 'Y=Q=', '=YQ=',
    'YQ==YQ==', 'YQ==\n', ' Y Q = = ', '\tY\fW\rJ\nj ', 'YWJj\u00a0', 'YWJj\v', '\ufeffYWJj', '-_-_', '+/+/', '//8=', '/w==', 'YWJj\u0142', 'Y\ud83dWJ', 'AAAA', 'AA', '%%%%', 'YWJj%'];
  for (let i = 0; i < count; i++) {
    const bytes = Array.from({ length: r.between(0, 60) }, () => String.fromCharCode(r.chance(0.7) ? r.between(32, 126) : r.int(256))).join('');
    let text = btoa(bytes);
    if (r.chance(0.3)) text = text.replace(/=+$/, '');
    // Broken over several lines, as by a mail program, or damaged.
    if (r.chance(0.3)) text = text.replace(/.{1,20}/g, line => line + r.pick(['\n', '\r\n', ' ', '']));
    if (r.chance(0.25) && text.length > 1) {
      const at = r.int(text.length);
      text = r.weighted([[2, text.slice(0, at)], [2, text.slice(0, at) + text.slice(at + 1)], [2, text.slice(0, at) + r.pick(['=', '-', '_', '\u00a0', '.', 'A', '\u0101']) + text.slice(at)]]);
    }
    codes.push(text);
  }
  for (const t of codes) {
    let out;
    try { out = hex(atob(t)); } catch { out = '!'; }
    lines.push(`B\t${hex(t)}\t${out}`);
  }
  return lines;
}

/**
 * Every vector, in a fixed order for a given seed. The times come after the
 * rest, then what the Routine screen writes, what the History screen writes,
 * and last what a pasted setup code goes through, so that the vectors before
 * them stay what they were.
 * `own` holds the classic app's own functions: fmtTime; the routine's
 * fmtLong, fmtLeft and agoShort, the last as (now, the stored value as JSON
 * text or as a number); and the History screen's monthName, and dayTexts,
 * which gives for a stored day what dateOf, monthIdx, monthName and dayLabel
 * make of it.
 */
export function valueVectors(r, scale, own) {
  return [
    ...numbers(r, 40 * scale),
    ...numberTexts(r, 20 * scale),
    ...toNumberTexts(),
    ...jsonTexts(r, 10 * scale),
    ...semantics(r, 4 * scale),
    ...times(r, scale, own.fmtTime),
    ...routineTexts(r, scale, own),
    ...historyTexts(r, scale, own),
    ...pastedTexts(r, scale),
  ];
}
