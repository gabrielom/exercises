
import * as Li9za2lrby5tanM from './skiko.891d104b7307a6f7.mjs';
import * as d2FzbTpqcy1zdHJpbmc from './app.js-builtins.a370c66f8031ae3a.mjs';

const wasmJsTag = WebAssembly.JSTag;
const wasmTag = wasmJsTag ?? new WebAssembly.Tag({ parameters: ['externref'] });

if (typeof process !== 'undefined' && process.release.name === 'node') {
    function doNotUseRequire() {
        throw new Error("Do not use top-level require. Prefer to use JS import or define your own require instead. Read more: https://kotl.in/r9txlt")
    }

    var require = new Proxy((function() {}), {
        apply(target, thisArg, argumentsList) {
            if (globalThis.require != null) {
                return globalThis.require.apply(thisArg, argumentsList);
            } else {
                doNotUseRequire();
            }
        },
        get(target, prop, receiver) {
            if (globalThis.require != null) {
                return Reflect.get(globalThis.require, prop);
            } else {
                doNotUseRequire();
            }
        },
    });
}

const _ref_Li9za2lrby5tanM_ = Li9za2lrby5tanM;
const _ref_Li9za2lrby5tanM_c2tpa29BcGk = Li9za2lrby5tanM.skikoApi;

const cachedJsObjects = new WeakMap();
function getCachedJsObject(ref, ifNotCached) {
    if (typeof ref !== 'object' && typeof ref !== 'function') return ifNotCached;
    const cached = cachedJsObjects.get(ref);
    if (cached !== void 0) return cached;
    cachedJsObjects.set(ref, ifNotCached);
    return ifNotCached;
}

const js_code = {
    'kotlin.createJsError' : (message, cause) => new Error(message, { cause }),
    'kotlin.wasm.internal.jsThrow' : wasmTag === wasmJsTag ? (e) => { throw e; } : () => {},
    'kotlin.wasm.internal.getJsEmptyString' : () => '',
    'kotlin.wasm.internal.externrefToInt' : (ref) => Number(ref),
    'kotlin.wasm.internal.intToExternref' : (x) => x,
    'kotlin.wasm.internal.externrefToDouble' : (ref) => Number(ref),
    'kotlin.wasm.internal.externrefToString' : (ref) => String(ref),
    'kotlin.wasm.internal.externrefEquals' : (lhs, rhs) => lhs === rhs,
    'kotlin.wasm.internal.externrefHashCode' : 
    (() => {
    const dataView = new DataView(new ArrayBuffer(8));
    function numberHashCode(obj) {
        if ((obj | 0) === obj) {
            return obj | 0;
        } else {
            dataView.setFloat64(0, obj, true);
            return (dataView.getInt32(0, true) * 31 | 0) + dataView.getInt32(4, true) | 0;
        }
    }

    const hashCodes = new WeakMap();
    function getObjectHashCode(obj) {
        const res = hashCodes.get(obj);
        if (res === undefined) {
            const POW_2_32 = 4294967296;
            const hash = (Math.random() * POW_2_32) | 0;
            hashCodes.set(obj, hash);
            return hash;
        }
        return res;
    }

    function getStringHashCode(str) {
        var hash = 0;
        for (var i = 0; i < str.length; i++) {
            var code  = str.charCodeAt(i);
            hash  = (hash * 31 + code) | 0;
        }
        return hash;
    }

    return (obj) => {
        if (obj == null) {
            return 0;
        }
        switch (typeof obj) {
            case "object":
            case "function":
                return getObjectHashCode(obj);
            case "number":
                return numberHashCode(obj);
            case "boolean":
                return obj ? 1231 : 1237;
            default:
                return getStringHashCode(String(obj)); 
        }
    }
    })(),
    'kotlin.wasm.internal.isNullish' : (ref) => ref == null,
    'kotlin.wasm.internal.getJsTrue' : () => true,
    'kotlin.wasm.internal.getJsFalse' : () => false,
    'kotlin.wasm.internal.kotlinUIntToJsNumberUnsafe' : (x) => x >>> 0,
    'kotlin.wasm.internal.kotlinULongToJsBigIntUnsafe' : (x) => x & 0xFFFFFFFFFFFFFFFFn,
    'kotlin.wasm.internal.getCachedJsObject_$external_fun' : (p0, p1) => getCachedJsObject(p0, p1),
    'kotlin.wasm.internal.utoa32_$external_fun' : (p0) => String(p0),
    'kotlin.wasm.internal.utoa64_$external_fun' : (p0) => String(p0),
    'kotlin.wasm.internal.itoa32_$external_fun' : (p0) => String(p0),
    'kotlin.wasm.internal.itoa64_$external_fun' : (p0) => String(p0),
    'kotlin.io.printlnImpl' : (message) => console.log(message),
    'kotlin.js.jsArrayGet' : (array, index) => array[index],
    'kotlin.js.jsArraySet' : (array, index, value) => { array[index] = value },
    'kotlin.js.JsArray_$external_fun' : () => new Array(),
    'kotlin.js.length_$external_prop_getter' : (_this) => _this.length,
    'kotlin.js.stackPlaceHolder_js_code' : () => (''),
    'kotlin.js.message_$external_prop_getter' : (_this) => _this.message,
    'kotlin.js.name_$external_prop_getter' : (_this) => _this.name,
    'kotlin.js.name_$external_prop_setter' : (_this, v) => _this.name = v,
    'kotlin.js.stack_$external_prop_getter' : (_this) => _this.stack,
    'kotlin.js.kotlinException_$external_prop_getter' : (_this) => _this.kotlinException,
    'kotlin.js.kotlinException_$external_prop_setter' : (_this, v) => _this.kotlinException = v,
    'kotlin.js.JsError_$external_class_instanceof' : (x) => x instanceof Error,
    'kotlin.js.JsString_$external_class_instanceof' : (x) => typeof x === 'string',
    'kotlin.js.JsString_$external_class_get' : () => JsString,
    'kotlin.js.then_$external_fun' : (_this, p0) => _this.then(p0),
    'kotlin.js.__convertKotlinClosureToJsClosure_1' : (f, trampoline) => getCachedJsObject(f, (p0) => trampoline(f, p0)),
    'kotlin.js.then_$external_fun_1' : (_this, p0, p1) => _this.then(p0, p1),
    'kotlin.random.initialSeed' : () => ((Math.random() * Math.pow(2, 32)) | 0),
    'kotlin.wasm.internal.getJsClassName' : (jsKlass) => jsKlass.name,
    'kotlin.wasm.internal.instanceOf' : (ref, jsKlass) => ref instanceof jsKlass,
    'kotlin.wasm.internal.getConstructor' : (obj) => obj.constructor,
    'kotlin.time.tryGetPerformance' : () => typeof globalThis !== 'undefined' && typeof globalThis.performance !== 'undefined' ? globalThis.performance : null,
    'kotlin.time.getPerformanceNow' : (performance) => performance.now(),
    'kotlin.time.dateNow' : () => Date.now(),
    'kotlinx.coroutines.tryGetProcess' : () => (typeof(process) !== 'undefined' && typeof(process.nextTick) === 'function') ? process : null,
    'kotlinx.coroutines.tryGetWindow' : () => (typeof(window) !== 'undefined' && window != null && typeof(window.addEventListener) === 'function') ? window : null,
    'kotlinx.coroutines.nextTick_$external_fun' : (_this, p0) => _this.nextTick(p0),
    'kotlinx.coroutines.__convertKotlinClosureToJsClosure_0' : (f, trampoline) => getCachedJsObject(f, () => trampoline(f, )),
    'kotlinx.coroutines.createScheduleMessagePoster' : (process) => () => Promise.resolve(0).then(process),
    'kotlinx.coroutines.__callJsClosure_(()->Unit)' : (f, ) => f(),
    'kotlinx.coroutines.createRescheduleMessagePoster' : (window) => () => window.postMessage('dispatchCoroutine', '*'),
    'kotlinx.coroutines.subscribeToWindowMessages' : (window, process) => {
        const handler = (event) => {
            if (event.source == window && event.data == 'dispatchCoroutine') {
                event.stopPropagation();
                process();
            }
        }
        window.addEventListener('message', handler, true);
    },
    'kotlinx.coroutines.setTimeout' : (window, handler, timeout) => window.setTimeout(handler, timeout),
    'kotlinx.coroutines.clearTimeout' : (handle) => { if (typeof clearTimeout !== 'undefined') clearTimeout(handle); },
    'kotlinx.coroutines.clearTimeout_$external_fun' : (_this, p0) => _this.clearTimeout(p0),
    'kotlinx.coroutines.setTimeout_$external_fun' : (p0, p1) => setTimeout(p0, p1),
    'kotlinx.coroutines.internal.throwAsyncJsError' : (message, className, stack) => { 
            var error = new Error();
            error.message = message;
            error.name = className;
            error.stack = stack;
            if (typeof globalThis.reportError === 'function') {
                // Up-to-date browsers and some non-browser JS runtimes (Deno, Bun)
                globalThis.reportError(error);
            } else {
                // Fallback for old browsers (pre-2022), Node.js
                setTimeout(function () { throw error }, 0);
            }
         },
    'exercises.platform.jsCopy' : (text, done) => void (async () => {
            let copied = false;
            try {
                await globalThis.navigator.clipboard.writeText(text);
                copied = true;
            } catch (refused) {
                const document = globalThis.document;
                let had = document.activeElement;
                while (had && had.shadowRoot && had.shadowRoot.activeElement) had = had.shadowRoot.activeElement;
                const field = document.createElement('textarea');
                field.value = text;
                field.setAttribute('readonly', '');
                field.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0';
                document.body.append(field);
                field.select();
                try { copied = document.execCommand('copy') === true; } catch (e) { copied = false; }
                field.remove();
                if (had && had !== document.body && typeof had.focus === 'function') had.focus({ preventScroll: true });
            }
            done(copied);
        })(),
    'exercises.platform.jsEvery' : (ms, block) => setInterval(() => { block(); }, ms),
    'exercises.platform.jsStop' : (id) => clearInterval(id),
    'exercises.platform.jsNow' : () => Date.now(),
    'exercises.platform.jsLocalDay' : (ms) => (() => {
            const d = new Date(ms), two = n => String(n).padStart(2, '0');
            return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
        })(),
    'exercises.platform.jsLocalTime' : (ms) => (() => {
            const d = new Date(ms);
            return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
        })(),
    'exercises.platform.jsMidnight' : (year, month, day) => (() => {
            const d = new Date(2000, 0, 1);
            d.setFullYear(year, month - 1, day);
            return d.getTime();
        })(),
    'exercises.platform.jsNewId' : () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    'exercises.platform.jsUserAgent' : () => String(globalThis.navigator.userAgent || ''),
    'exercises.platform.jsMaxTouchPoints' : () => (globalThis.navigator.maxTouchPoints | 0),
    'exercises.platform.jsNewContext' : () => (() => {
            try {
                const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
                return AC ? new AC() : null;
            } catch (e) { return null; }
        })(),
    'exercises.platform.jsOnEveryGesture' : (block) => (() => {
            for (const kind of ['pointerdown', 'pointerup', 'touchend', 'keydown']) {
                globalThis.addEventListener(kind, () => { block(); }, { capture: true, passive: true });
            }
        })(),
    'exercises.platform.jsWake' : (ctx) => (() => {
            try {
                if (ctx.state !== 'running' && ctx.state !== 'closed') { const woken = ctx.resume(); if (woken && woken.catch) woken.catch(() => {}); }
            } catch (e) { /* no sound */ }
        })(),
    'exercises.platform.jsState' : (ctx) => String(ctx.state || 'none'),
    'exercises.platform.jsTime' : (ctx) => (() => {
            try { const t = ctx.currentTime; return typeof t === 'number' && t >= 0 ? t : -1; } catch (e) { return -1; }
        })(),
    'exercises.platform.jsTone' : (ctx, hertz, seconds, peak, at) => (() => {
            try {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.frequency.value = hertz;
                osc.type = 'sine';
                gain.gain.setValueAtTime(0.0001, at);
                gain.gain.exponentialRampToValueAtTime(peak, at + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
                osc.connect(gain).connect(ctx.destination);
                osc.start(at);
                osc.stop(at + seconds + 0.02);
                return { osc, gain };
            } catch (e) { return null; }
        })(),
    'exercises.platform.jsLater' : (ms, block) => void setTimeout(() => { block(); }, ms),
    'exercises.platform.jsSilence' : (tone) => (() => {
            try { tone.gain.disconnect(); } catch (e) { /* gone already */ }
            try { tone.osc.stop(); } catch (e) { /* gone already */ }
            try { tone.osc.disconnect(); } catch (e) { /* gone already */ }
        })(),
    'exercises.platform.jsRestart' : (ctx) => (() => {
            const start = () => {
                try { const woken = ctx.resume(); if (woken && woken.catch) woken.catch(() => {}); } catch (e) { /* no sound */ }
            };
            try {
                const stopped = ctx.suspend();
                if (stopped && stopped.then) stopped.then(start, start); else start();
            } catch (e) { start(); }
        })(),
    'exercises.platform.jsGiveBack' : (lock) => (() => {
            try { const gone = lock.release(); if (gone && gone.catch) gone.catch(() => {}); } catch (e) { /* gone already */ }
        })(),
    'exercises.platform.jsReleased' : (lock) => lock.released === true,
    'exercises.platform.jsSupported' : () => !!(globalThis.navigator.wakeLock && globalThis.navigator.wakeLock.request),
    'exercises.platform.jsAsk' : (granted, refused) => (() => {
            try {
                globalThis.navigator.wakeLock.request('screen').then(
                    lock => { granted(lock); },
                    e => { refused(String((e && e.name) || e)); },
                );
            } catch (e) { refused(String((e && e.name) || e)); }
        })(),
    'exercises.platform.jsOnTakenBack' : (lock, block) => (() => {
            try { lock.addEventListener('release', () => { block(); }, { once: true }); } catch (e) { /* no such event here */ }
        })(),
    'exercises.platform.jsVibrate' : (pattern) => (() => {
            try {
                if (globalThis.navigator.vibrate) globalThis.navigator.vibrate(pattern.split(',').map(Number));
            } catch (e) { /* not allowed here */ }
        })(),
    'exercises.platform.jsPlace' : (element, left, top, width, height, holes) => void Object.assign(element.style, {
            left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px', visibility: 'visible',
            clipPath: holes ? 'path(evenodd, "M0 0H' + width + 'V' + height + 'H0Z' + holes + '")' : 'none',
        }),
    'exercises.platform.jsHide' : (element) => { element.style.visibility = 'hidden'; element.blur(); },
    'exercises.platform.jsRemove' : (element) => void element.leave(),
    'exercises.platform.jsLay' : (within, kind, style) => (() => {
            const document = globalThis.document, element = document.createElement(kind), fingers = new Map();
            element.style.cssText = 'position:absolute;left:0;top:0;box-sizing:border-box;margin:0;border:0;padding:0;background:none;color:inherit;touch-action:none;visibility:hidden;' + style;
            const below = (x, y) => {
                let at = null;
                for (let root = document; root; root = at && at.shadowRoot) {
                    const inside = root.elementsFromPoint(x, y).find(other => other !== element && other.getRootNode() === root);
                    if (!inside) break;
                    at = inside;
                }
                return at;
            };
            const say = (type, id, { to, x, y }, { pointerType, isPrimary, pressure }) => to.dispatchEvent(new PointerEvent(type, {
                pointerId: -2 - id, pointerType, isPrimary, pressure, clientX: x, clientY: y, bubbles: true, cancelable: true,
            }));
            for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) element.addEventListener(type, e => {
                if (e.pointerType === 'mouse') return;
                const to = type === 'pointerdown' ? below(e.clientX, e.clientY) : (fingers.get(e.pointerId) || {}).to;
                if (!to) return;
                const finger = { to, x: e.clientX, y: e.clientY, last: e };
                if (type === 'pointerup' || type === 'pointercancel') fingers.delete(e.pointerId); else fingers.set(e.pointerId, finger);
                say(type, e.pointerId, finger, e);
            });
            element.addEventListener('wheel', e => {
                const to = below(e.clientX, e.clientY);
                if (to && !to.dispatchEvent(new WheelEvent('wheel', e))) e.preventDefault();
            }, { passive: false });
            element.leave = () => {
                element.remove();
                for (const [id, finger] of fingers) say('pointercancel', id, finger, finger.last);
                fingers.clear();
            };
            document.getElementById(within).append(element);
            return element;
        })(),
    'exercises.platform.jsMakeField' : (field, name, type, onText, onKeyboard, onKey) => {
            Object.assign(field, { type, autocomplete: 'off', spellcheck: false, autocapitalize: 'off' });
            field.setAttribute('autocorrect', 'off');
            field.setAttribute('aria-label', name);
            field.addEventListener('input', () => { onText(); });
            field.addEventListener('focus', () => { onKeyboard(true); });
            field.addEventListener('blur', () => { onKeyboard(false); });
            field.addEventListener('keydown', e => {
                if (!e.key || e.isComposing || e.keyCode === 229 || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
                if (onKey(e.key, e.repeat === true)) e.preventDefault();
            });
        },
    'exercises.platform.__convertKotlinClosureToJsClosure_2' : (f, trampoline) => getCachedJsObject(f, (p0, p1) => trampoline(f, p0, p1)),
    'exercises.platform.jsWriteIn' : (element, file) => (() => {
            const { document, FontFace } = globalThis, family = 'exv2';
            if (!file || !FontFace) return;
            if (![...document.fonts].some(font => font.family.replace(/["']/g, '') === family)) {
                const font = new FontFace(family, 'url("' + file + '")');
                document.fonts.add(font);
                font.load().catch(() => {});
            }
            element.style.fontFamily = family + ',' + globalThis.getComputedStyle(element.parentElement).fontFamily;
        })(),
    'exercises.platform.jsText' : (field) => field.value,
    'exercises.platform.jsSetText' : (field, text) => { field.value = text; field.setSelectionRange(text.length, text.length); },
    'exercises.platform.jsFocus' : (field) => field.focus({ preventScroll: true }),
    'exercises.platform.jsWrite' : (element, text) => void (element.textContent = text),
    'exercises.platform.jsHeightAt' : (element, width) => (() => {
            const had = element.style.cssText;
            Object.assign(element.style, { width: width + 'px', height: 'auto' });
            const height = element.getBoundingClientRect().height;
            element.style.cssText = had;
            return height;
        })(),
    'exercises.platform.jsDepth' : (deepest) => (() => {
            try {
                const says = globalThis.history.state;
                const ours = says && typeof says === 'object' ? says.exv2 : null;
                const depth = ours && typeof ours === 'object' ? ours.depth : 0;
                return Number.isInteger(depth) && depth > 0 && depth <= deepest ? depth : 0;
            } catch (e) {
                return 0;
            }
        })(),
    'exercises.platform.jsPush' : (depth) => (() => {
            try {
                globalThis.history.pushState({ exv2: { depth: depth } }, '');
                const says = globalThis.history.state;
                return !!(says && says.exv2 && says.exv2.depth === depth);
            } catch (e) {
                return false;
            }
        })(),
    'exercises.platform.jsMark' : (depth) => (() => {
            try {
                const was = globalThis.history.state;
                const says = was && typeof was === 'object' && !Array.isArray(was) ? Object.assign({}, was) : {};
                says.exv2 = Object.assign({}, says.exv2 && typeof says.exv2 === 'object' ? says.exv2 : null, { depth: depth });
                globalThis.history.replaceState(says, '');
                const now = globalThis.history.state;
                return !!(now && now.exv2 && now.exv2.depth === depth);
            } catch (e) {
                return false;
            }
        })(),
    'exercises.platform.jsGo' : (by) => (() => {
            try {
                const list = globalThis.navigation;
                if (list && list.currentEntry && typeof list.entries === 'function') {
                    const to = list.entries()[list.currentEntry.index + by];
                    if (!to || to.sameDocument !== true) return false;
                }
                globalThis.history.go(by);
                return true;
            } catch (e) {
                return false;
            }
        })(),
    'exercises.platform.jsOnPop' : (block) => void globalThis.addEventListener('popstate', () => { block(); }),
    'exercises.platform.jsBuild' : (which, what) => (() => {
            const build = globalThis.__exv2 && globalThis.__exv2[which];
            const text = build && build[what];
            return typeof text === 'string' ? text : '';
        })(),
    'exercises.platform.jsLooked' : () => (globalThis.__exv2 && globalThis.__exv2.update ? String(globalThis.__exv2.update.result) : ''),
    'exercises.platform.jsLookedAt' : () => (globalThis.__exv2 && globalThis.__exv2.update && Number(globalThis.__exv2.update.at) || 0),
    'exercises.platform.jsLook' : (done) => void new Promise(resolve => { resolve(globalThis.__exv2 && typeof globalThis.__exv2.newer === 'function' ? globalThis.__exv2.newer() : ''); })
            .then(word => { done(String(word)); }, () => { done(''); }),
    'exercises.platform.jsDo' : (what) => void (globalThis.__exv2 && typeof globalThis.__exv2[what] === 'function' && globalThis.__exv2[what]()),
    'exercises.platform.jsOpensFirst' : () => (!!globalThis.__exv2 && globalThis.__exv2.opensFirst === true),
    'exercises.platform.jsOpenFirst' : (on) => void (globalThis.__exv2 && (globalThis.__exv2.opensFirst = on === true)),
    'exercises.platform.jsListen' : (heard) => void (globalThis.__exv2 && globalThis.__exv2.listeners && globalThis.__exv2.listeners.add(() => { heard(); })),
    'exercises.platform.jsWriters' : () => (() => {
            const day = how => new Intl.DateTimeFormat(undefined, { ...how, timeZone: 'UTC' });
            try {
                return {
                    weekdayAndDay: day({ weekday: 'short', month: 'short', day: 'numeric' }),
                    month: day({ month: 'short' }),
                    monthAndYear: day({ month: 'short', year: 'numeric' }),
                    wholeMonthAndYear: day({ month: 'long', year: 'numeric' }),
                    date: day({ year: 'numeric', month: 'numeric', day: 'numeric' }),
                    number: new Intl.NumberFormat(),
                    refusal: null,
                };
            } catch (e) {
                return { refusal: String(e) };
            }
        })(),
    'exercises.platform.jsNumber' : (writers, n) => writers.refusal === null ? writers.number.format(n) : null,
    'exercises.platform.jsWriteDay' : (writers, how, year, month, day) => (() => {
            if (writers.refusal !== null) return null;
            const d = new Date(0);
            d.setUTCFullYear(year, month - 1, day);
            return writers[how].format(d);
        })(),
    'exercises.platform.jsOnLink' : (follow) => (() => {
            const look = () => {
                const link = globalThis.location.hash.slice(1);
                if (!link || !follow(link)) return;
                try {
                    globalThis.history.replaceState(globalThis.history.state, '', globalThis.location.pathname + globalThis.location.search);
                } catch (e) { /* a browser that refuses leaves the link where it is */ }
            };
            globalThis.addEventListener('hashchange', look);
            look();
        })(),
    'exercises.platform.jsMayAsk' : (address) => (() => {
            const policy = globalThis.document.querySelector('meta[http-equiv="Content-Security-Policy"]');
            const asked = /(?:^|;)\s*connect-src\s([^;]*)/.exec(policy ? policy.content : '');
            return !!asked && asked[1].split(/\s+/).includes(address);
        })(),
    'exercises.platform.jsSend' : (method, address, headers, body, silence, answered) => void (async () => {
            const stop = new AbortController(), pairs = [], letters = new TextDecoder();
            let status = -1, text = '', limit;
            const wait = ms => { clearTimeout(limit); limit = setTimeout(() => { stop.abort(); }, ms); };
            try {
                for (let i = 0; i < headers.length; i += 2) pairs.push([headers[i], headers[i + 1]]);
                wait(silence + (body === null ? 0 : body.length / 4));
                const answer = await fetch(address, { method, headers: pairs, body, cache: 'no-cache', signal: stop.signal });
                const pieces = answer.body ? answer.body.getReader() : null;
                for (;;) {
                    wait(silence);
                    const { done, value } = pieces ? await pieces.read() : { done: true };
                    if (done) break;
                    text += letters.decode(value, { stream: true });
                }
                text += letters.decode();
                status = answer.status;
            } catch (none) {
                text = '';
            }
            clearTimeout(limit);
            answered(status, text);
        })(),
    'exercises.platform.jsInView' : () => globalThis.document.visibilityState === 'visible',
    'exercises.platform.jsOnAway' : (block) => (() => {
            globalThis.document.addEventListener('visibilitychange', () => {
                if (globalThis.document.visibilityState !== 'visible') block();
            });
            globalThis.addEventListener('pagehide', () => { block(); });
        })(),
    'exercises.platform.jsOnBackInView' : (block) => (() => {
            const look = () => { if (globalThis.document.visibilityState === 'visible') block(); };
            globalThis.document.addEventListener('visibilitychange', look);
            globalThis.addEventListener('pageshow', e => { if (e && e.persisted) look(); });
        })(),
    'exercises.platform.jsSafeBottom' : () => (() => {
            const probe = globalThis.document.createElement('div');
            probe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;visibility:hidden;height:env(safe-area-inset-bottom,0px)';
            globalThis.document.body.appendChild(probe);
            const height = probe.offsetHeight;
            probe.remove();
            return height | 0;
        })(),
    'exercises.platform.jsSafeRight' : () => (() => {
            const probe = globalThis.document.createElement('div');
            probe.style.cssText = 'position:fixed;top:0;right:0;height:0;visibility:hidden;width:env(safe-area-inset-right,0px)';
            globalThis.document.body.appendChild(probe);
            const width = probe.offsetWidth;
            probe.remove();
            return width | 0;
        })(),
    'exercises.platform.jsOnKey' : (block) => void (() => {
            const ours = new Set();
            const where = e => {
                const path = e && typeof e.composedPath === 'function' ? e.composedPath() : [];
                return path.length ? path[0] : e && e.target;
            };
            const place = e => e.code || e.key;
            const onCanvas = e => { const on = where(e); return !!on && on.tagName === 'CANVAS'; };
            const taken = e => {
                if (!e || typeof e.key !== 'string' || !e.key) return false;
                const on = where(e);
                const theirs = !!(on && typeof on.closest === 'function'
                    && on.closest('a[href],button,input,select,textarea,summary,[contenteditable]:not([contenteditable="false"])'));
                const alone = !(e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || theirs);
                const command = e.ctrlKey !== e.metaKey && !(e.altKey || e.shiftKey || e.defaultPrevented);
                const held = e.repeat === true;
                if (!held) ours.delete(place(e));
                if (block(e.key, alone, command, held)) ours.add(place(e));
                if (!ours.has(place(e))) return false;
                e.preventDefault();
                return true;
            };
            globalThis.addEventListener('keydown', e => { if (onCanvas(e) && taken(e)) e.stopPropagation(); }, true);
            globalThis.addEventListener('keyup', e => { if (e && ours.delete(place(e))) e.stopPropagation(); }, true);
            globalThis.addEventListener('keydown', e => { if (!onCanvas(e)) taken(e); });
        })(),
    'exercises.platform.__convertKotlinClosureToJsClosure_4' : (f, trampoline) => getCachedJsObject(f, (p0, p1, p2, p3) => trampoline(f, p0, p1, p2, p3)),
    'exercises.platform.jsPixelRatio' : () => (() => {
            const ratio = Number(globalThis.devicePixelRatio);
            return ratio > 0 ? ratio : 1;
        })(),
    'exercises.platform.jsReducedMotion' : () => (() => {
            try {
                return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
            } catch (e) {
                return false;
            }
        })(),
    'exercises.platform.jsSays' : (words) => void (() => {
            const page = globalThis.document.body;
            if (page.title === words) return;
            if (words) page.title = words;
            else page.removeAttribute('title');
        })(),
    'exercises.platform.jsRead' : (key) => (() => {
            try {
                const value = globalThis.localStorage.getItem(key);
                return value === null ? '' : '=' + value;
            } catch (e) { return '!' + ((e && e.name) || 'Error') + ': ' + ((e && e.message) || e); }
        })(),
    'exercises.platform.jsWrite_1' : (key, value) => (() => {
            try {
                globalThis.localStorage.setItem(key, value);
                return '';
            } catch (e) { return '!' + ((e && e.name) || 'Error') + ': ' + ((e && e.message) || e); }
        })(),
    'exercises.platform.jsRemove_1' : (key) => (() => {
            try {
                globalThis.localStorage.removeItem(key);
                return '';
            } catch (e) { return '!' + ((e && e.name) || 'Error') + ': ' + ((e && e.message) || e); }
        })(),
    'exercises.platform.jsCount' : () => (() => {
            try { return globalThis.localStorage.length | 0; } catch (e) { return -1; }
        })(),
    'exercises.platform.jsWhyNot' : () => (() => {
            try {
                void globalThis.localStorage.length;
                return 'no reason given';
            } catch (e) { return ((e && e.name) || 'Error') + ': ' + ((e && e.message) || e); }
        })(),
    'exercises.platform.jsKeyAt' : (index) => (() => {
            try {
                const key = globalThis.localStorage.key(index);
                return key === null ? '' : '=' + key;
            } catch (e) { return '!' + ((e && e.name) || 'Error') + ': ' + ((e && e.message) || e); }
        })(),
    'exercises.platform.jsSave' : (name, text, saved, failed) => void (async () => {
            const why = e => String((e && e.message) || e);
            if (globalThis.__TAURI_INTERNALS__ || globalThis.location.protocol === 'tauri:') {
                const invoke = globalThis.__TAURI__?.core?.invoke || globalThis.__TAURI_INTERNALS__?.invoke;
                let path;
                try {
                    if (!invoke) throw new Error('desktop bridge unavailable');
                    path = await invoke('save_backup', { name: name, contents: text });
                } catch (e) {
                    failed(why(e));
                    return;
                }
                saved(String(path));
                return;
            }
            try {
                const link = globalThis.document.createElement('a');
                const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
                link.href = url;
                link.download = name;
                link.click();
                setTimeout(() => { URL.revokeObjectURL(url); }, 60000);
            } catch (e) {
                failed(why(e));
                return;
            }
            saved(null);
        })(),
    'exercises.platform.jsChoose' : (chosen, none, failed) => (() => {
            const document = globalThis.document, id = 'exv2-file';
            document.getElementById(id)?.remove();
            const field = document.createElement('input');
            field.id = id;
            field.type = 'file';
            field.accept = 'application/json';
            field.hidden = true;
            field.addEventListener('cancel', () => { field.remove(); none(); });
            field.addEventListener('change', () => {
                const file = field.files[0];
                field.remove();
                if (!file) { none(); return; }
                file.text().then(text => { chosen(text); }, e => { failed(String((e && e.message) || e)); });
            });
            document.body.append(field);
            field.click();
        })(),
    'exercises.platform.jsFetch' : (url) => (async () => {
            try {
                const response = await fetch(url);
                if (!response.ok) return 'HTTP ' + response.status;
                return new Int8Array(await response.arrayBuffer());
            } catch (e) {
                return String((e && e.message) || e) || 'no answer';
            }
        })(),
    'exercises.platform.jsIsText' : (value) => typeof value === 'string',
    'exercises.platform.jsText_1' : (value) => String(value),
    'exercises.platform.jsLength' : (bytes) => bytes.length,
    'exercises.platform.jsByteAt' : (bytes, i) => bytes[i],
    'exercises.platform.jsReady' : () => void (globalThis.__exv2 && typeof globalThis.__exv2.ready === 'function' && globalThis.__exv2.ready()),
    'exercises.platform.jsReport' : (key, json) => void (globalThis.__exv2 && typeof globalThis.__exv2.report === 'function' && globalThis.__exv2.report(key, json)),
    'exercises.platform.jsNames' : (list) => (() => {
            const names = globalThis.__exv2 && globalThis.__exv2[list];
            return Array.isArray(names) ? names.map(String).join('|') : '';
        })(),
    'exercises.platform.jsText_2' : (name, otherwise) => (() => {
            const text = globalThis.__exv2 && globalThis.__exv2[name];
            return typeof text === 'string' && text ? text : otherwise;
        })(),
    'exercises.platform.jsFontUrl' : (weight) => (() => {
            const fonts = globalThis.__exv2 && globalThis.__exv2.fonts;
            const url = fonts && fonts[weight];
            return typeof url === 'string' ? url : '';
        })(),
    'exercises.platform.jsQuiet' : (isQuiet) => void (globalThis.__exv2 && (globalThis.__exv2.quiet = () => isQuiet() === true)),
    'exercises.platform.jsPersist' : () => void (globalThis.__exv2 && typeof globalThis.__exv2.persist === 'function' && globalThis.__exv2.persist()),
    'exercises.platform.jsOffer' : (name, ask, restart, run) => void (globalThis.__exv2 && ((globalThis.__exv2.offers = globalThis.__exv2.offers || {})[name] = Object.assign(() => { run(); }, { ask: ask, restart: restart === true }),
            typeof globalThis.__exv2.changed === 'function' && globalThis.__exv2.changed())),
    'exercises.platform.jsLook_1' : (theme) => void (globalThis.__exv2 && typeof globalThis.__exv2.look === 'function' && globalThis.__exv2.look(theme)),
    'exercises.platform.jsSinceStart' : () => performance.now(),
    'org.khronos.webgl.getMethodImplForInt8Array' : (obj, index) => obj[index],
    'org.khronos.webgl.Int8Array_$external_fun' : (p0, p1, p2, isDefault0, isDefault1) => new Int8Array(p0, isDefault0 ? undefined : p1, isDefault1 ? undefined : p2, ),
    'org.khronos.webgl.length_$external_prop_getter' : (_this) => _this.length,
    'org.khronos.webgl.getParameter_$external_fun' : (_this, p0) => _this.getParameter(p0),
    'org.khronos.webgl.SAMPLES_$external_prop_getter' : (_this) => _this.SAMPLES,
    'org.khronos.webgl.Companion_$external_object_getInstance' : () => WebGLRenderingContext,
    'org.w3c.dom.css.cursor_$external_prop_setter' : (_this, v) => _this.cursor = v,
    'org.w3c.dom.css.display_$external_prop_setter' : (_this, v) => _this.display = v,
    'org.w3c.dom.css.fontSize_$external_prop_getter' : (_this) => _this.fontSize,
    'org.w3c.dom.css.fontSize_$external_prop_setter' : (_this, v) => _this.fontSize = v,
    'org.w3c.dom.css.height_$external_prop_setter' : (_this, v) => _this.height = v,
    'org.w3c.dom.css.left_$external_prop_setter' : (_this, v) => _this.left = v,
    'org.w3c.dom.css.opacity_$external_prop_setter' : (_this, v) => _this.opacity = v,
    'org.w3c.dom.css.outline_$external_prop_setter' : (_this, v) => _this.outline = v,
    'org.w3c.dom.css.position_$external_prop_setter' : (_this, v) => _this.position = v,
    'org.w3c.dom.css.top_$external_prop_setter' : (_this, v) => _this.top = v,
    'org.w3c.dom.css.whiteSpace_$external_prop_setter' : (_this, v) => _this.whiteSpace = v,
    'org.w3c.dom.css.width_$external_prop_setter' : (_this, v) => _this.width = v,
    'org.w3c.dom.css.setProperty_$external_fun' : (_this, p0, p1, p2, isDefault0) => _this.setProperty(p0, p1, isDefault0 ? undefined : p2, ),
    'org.w3c.dom.css.style_$external_prop_getter' : (_this) => _this.style,
    'org.w3c.dom.events.type_$external_prop_getter' : (_this) => _this.type,
    'org.w3c.dom.events.target_$external_prop_getter' : (_this) => _this.target,
    'org.w3c.dom.events.cancelable_$external_prop_getter' : (_this) => _this.cancelable,
    'org.w3c.dom.events.timeStamp_$external_prop_getter' : (_this) => _this.timeStamp,
    'org.w3c.dom.events.preventDefault_$external_fun' : (_this, ) => _this.preventDefault(),
    'org.w3c.dom.events.Event_$external_class_instanceof' : (x) => x instanceof Event,
    'org.w3c.dom.events.Event_$external_class_get' : () => Event,
    'org.w3c.dom.events.key_$external_prop_getter' : (_this) => _this.key,
    'org.w3c.dom.events.code_$external_prop_getter' : (_this) => _this.code,
    'org.w3c.dom.events.ctrlKey_$external_prop_getter' : (_this) => _this.ctrlKey,
    'org.w3c.dom.events.shiftKey_$external_prop_getter' : (_this) => _this.shiftKey,
    'org.w3c.dom.events.altKey_$external_prop_getter' : (_this) => _this.altKey,
    'org.w3c.dom.events.metaKey_$external_prop_getter' : (_this) => _this.metaKey,
    'org.w3c.dom.events.KeyboardEvent_$external_class_instanceof' : (x) => x instanceof KeyboardEvent,
    'org.w3c.dom.events.KeyboardEvent_$external_class_get' : () => KeyboardEvent,
    'org.w3c.dom.events.deltaX_$external_prop_getter' : (_this) => _this.deltaX,
    'org.w3c.dom.events.deltaY_$external_prop_getter' : (_this) => _this.deltaY,
    'org.w3c.dom.events.deltaMode_$external_prop_getter' : (_this) => _this.deltaMode,
    'org.w3c.dom.events.DOM_DELTA_PIXEL_$external_prop_getter' : (_this) => _this.DOM_DELTA_PIXEL,
    'org.w3c.dom.events.DOM_DELTA_LINE_$external_prop_getter' : (_this) => _this.DOM_DELTA_LINE,
    'org.w3c.dom.events.DOM_DELTA_PAGE_$external_prop_getter' : (_this) => _this.DOM_DELTA_PAGE,
    'org.w3c.dom.events.Companion_$external_object_getInstance' : () => WheelEvent,
    'org.w3c.dom.events.WheelEvent_$external_class_instanceof' : (x) => x instanceof WheelEvent,
    'org.w3c.dom.events.WheelEvent_$external_class_get' : () => WheelEvent,
    'org.w3c.dom.events.addEventListener_$external_fun' : (_this, p0, p1, p2) => _this.addEventListener(p0, p1, p2),
    'org.w3c.dom.events.addEventListener_$external_fun_1' : (_this, p0, p1) => _this.addEventListener(p0, p1),
    'org.w3c.dom.events.removeEventListener_$external_fun' : (_this, p0, p1) => _this.removeEventListener(p0, p1),
    'org.w3c.dom.events.ctrlKey_$external_prop_getter_1' : (_this) => _this.ctrlKey,
    'org.w3c.dom.events.shiftKey_$external_prop_getter_1' : (_this) => _this.shiftKey,
    'org.w3c.dom.events.altKey_$external_prop_getter_1' : (_this) => _this.altKey,
    'org.w3c.dom.events.metaKey_$external_prop_getter_1' : (_this) => _this.metaKey,
    'org.w3c.dom.events.button_$external_prop_getter' : (_this) => _this.button,
    'org.w3c.dom.events.buttons_$external_prop_getter' : (_this) => _this.buttons,
    'org.w3c.dom.events.offsetX_$external_prop_getter' : (_this) => _this.offsetX,
    'org.w3c.dom.events.offsetY_$external_prop_getter' : (_this) => _this.offsetY,
    'org.w3c.dom.ShadowRootInit' : (mode) => ({ mode: mode }),
    'org.w3c.dom.navigator_$external_prop_getter' : (_this) => _this.navigator,
    'org.w3c.dom.innerWidth_$external_prop_getter' : (_this) => _this.innerWidth,
    'org.w3c.dom.innerHeight_$external_prop_getter' : (_this) => _this.innerHeight,
    'org.w3c.dom.devicePixelRatio_$external_prop_getter' : (_this) => _this.devicePixelRatio,
    'org.w3c.dom.open_$external_fun' : (_this, p0, p1, p2, isDefault0, isDefault1, isDefault2) => _this.open(isDefault0 ? undefined : p0, isDefault1 ? undefined : p1, isDefault2 ? undefined : p2, ),
    'org.w3c.dom.requestAnimationFrame_$external_fun' : (_this, p0) => _this.requestAnimationFrame(p0),
    'org.w3c.dom.matchMedia_$external_fun' : (_this, p0) => _this.matchMedia(p0),
    'org.w3c.dom.getComputedStyle_$external_fun' : (_this, p0, p1, isDefault0) => _this.getComputedStyle(p0, isDefault0 ? undefined : p1, ),
    'org.w3c.dom.tabIndex_$external_prop_setter' : (_this, v) => _this.tabIndex = v,
    'org.w3c.dom.click_$external_fun' : (_this, ) => _this.click(),
    'org.w3c.dom.focus_$external_fun' : (_this, ) => _this.focus(),
    'org.w3c.dom.HTMLElement_$external_class_instanceof' : (x) => x instanceof HTMLElement,
    'org.w3c.dom.HTMLElement_$external_class_get' : () => HTMLElement,
    'org.w3c.dom.readyState_$external_prop_getter' : (_this) => _this.readyState,
    'org.w3c.dom.body_$external_prop_getter' : (_this) => _this.body,
    'org.w3c.dom.activeElement_$external_prop_getter' : (_this) => _this.activeElement,
    'org.w3c.dom.createElement_$external_fun' : (_this, p0, p1, isDefault0) => _this.createElement(p0, isDefault0 ? undefined : p1, ),
    'org.w3c.dom.createTextNode_$external_fun' : (_this, p0) => _this.createTextNode(p0),
    'org.w3c.dom.hasFocus_$external_fun' : (_this, ) => _this.hasFocus(),
    'org.w3c.dom.getElementById_$external_fun' : (_this, p0) => _this.getElementById(p0),
    'org.w3c.dom.id_$external_prop_setter' : (_this, v) => _this.id = v,
    'org.w3c.dom.shadowRoot_$external_prop_getter' : (_this) => _this.shadowRoot,
    'org.w3c.dom.scrollTop_$external_prop_getter' : (_this) => _this.scrollTop,
    'org.w3c.dom.scrollTop_$external_prop_setter' : (_this, v) => _this.scrollTop = v,
    'org.w3c.dom.scrollLeft_$external_prop_getter' : (_this) => _this.scrollLeft,
    'org.w3c.dom.scrollLeft_$external_prop_setter' : (_this, v) => _this.scrollLeft = v,
    'org.w3c.dom.clientWidth_$external_prop_getter' : (_this) => _this.clientWidth,
    'org.w3c.dom.clientHeight_$external_prop_getter' : (_this) => _this.clientHeight,
    'org.w3c.dom.getAttribute_$external_fun' : (_this, p0) => _this.getAttribute(p0),
    'org.w3c.dom.setAttribute_$external_fun' : (_this, p0, p1) => _this.setAttribute(p0, p1),
    'org.w3c.dom.removeAttribute_$external_fun' : (_this, p0) => _this.removeAttribute(p0),
    'org.w3c.dom.hasAttribute_$external_fun' : (_this, p0) => _this.hasAttribute(p0),
    'org.w3c.dom.attachShadow_$external_fun' : (_this, p0) => _this.attachShadow(p0),
    'org.w3c.dom.getBoundingClientRect_$external_fun' : (_this, ) => _this.getBoundingClientRect(),
    'org.w3c.dom.isConnected_$external_prop_getter' : (_this) => _this.isConnected,
    'org.w3c.dom.parentElement_$external_prop_getter' : (_this) => _this.parentElement,
    'org.w3c.dom.firstChild_$external_prop_getter' : (_this) => _this.firstChild,
    'org.w3c.dom.nextSibling_$external_prop_getter' : (_this) => _this.nextSibling,
    'org.w3c.dom.textContent_$external_prop_getter' : (_this) => _this.textContent,
    'org.w3c.dom.textContent_$external_prop_setter' : (_this, v) => _this.textContent = v,
    'org.w3c.dom.insertBefore_$external_fun' : (_this, p0, p1) => _this.insertBefore(p0, p1),
    'org.w3c.dom.appendChild_$external_fun' : (_this, p0) => _this.appendChild(p0),
    'org.w3c.dom.removeChild_$external_fun' : (_this, p0) => _this.removeChild(p0),
    'org.w3c.dom.dropEffect_$external_prop_setter' : (_this, v) => _this.dropEffect = v,
    'org.w3c.dom.setDragImage_$external_fun' : (_this, p0, p1, p2) => _this.setDragImage(p0, p1, p2),
    'org.w3c.dom.setData_$external_fun' : (_this, p0, p1) => _this.setData(p0, p1),
    'org.w3c.dom.width_$external_prop_getter' : (_this) => _this.width,
    'org.w3c.dom.width_$external_prop_setter' : (_this, v) => _this.width = v,
    'org.w3c.dom.height_$external_prop_getter' : (_this) => _this.height,
    'org.w3c.dom.height_$external_prop_setter' : (_this, v) => _this.height = v,
    'org.w3c.dom.HTMLCanvasElement_$external_class_instanceof' : (x) => x instanceof HTMLCanvasElement,
    'org.w3c.dom.HTMLCanvasElement_$external_class_get' : () => HTMLCanvasElement,
    'org.w3c.dom.HTMLDivElement_$external_class_instanceof' : (x) => x instanceof HTMLDivElement,
    'org.w3c.dom.HTMLDivElement_$external_class_get' : () => HTMLDivElement,
    'org.w3c.dom.HTMLTextAreaElement_$external_class_instanceof' : (x) => x instanceof HTMLTextAreaElement,
    'org.w3c.dom.HTMLTextAreaElement_$external_class_get' : () => HTMLTextAreaElement,
    'org.w3c.dom.TouchEvent_$external_class_instanceof' : (x) => x instanceof TouchEvent,
    'org.w3c.dom.TouchEvent_$external_class_get' : () => TouchEvent,
    'org.w3c.dom.item_$external_fun' : (_this, p0) => _this.item(p0),
    'org.w3c.dom.dataTransfer_$external_prop_getter' : (_this) => _this.dataTransfer,
    'org.w3c.dom.DragEvent_$external_class_instanceof' : (x) => x instanceof DragEvent,
    'org.w3c.dom.DragEvent_$external_class_get' : () => DragEvent,
    'org.w3c.dom.matches_$external_prop_getter' : (_this) => _this.matches,
    'org.w3c.dom.addListener_$external_fun' : (_this, p0) => _this.addListener(p0),
    'org.w3c.dom.removeListener_$external_fun' : (_this, p0) => _this.removeListener(p0),
    'org.w3c.dom.MediaQueryList_$external_class_instanceof' : (x) => x instanceof MediaQueryList,
    'org.w3c.dom.MediaQueryList_$external_class_get' : () => MediaQueryList,
    'org.w3c.dom.matches_$external_prop_getter_1' : (_this) => _this.matches,
    'org.w3c.dom.MediaQueryListEvent_$external_class_instanceof' : (x) => x instanceof MediaQueryListEvent,
    'org.w3c.dom.MediaQueryListEvent_$external_class_get' : () => MediaQueryListEvent,
    'org.w3c.dom.userAgent_$external_prop_getter' : (_this) => _this.userAgent,
    'org.w3c.dom.language_$external_prop_getter' : (_this) => _this.language,
    'org.w3c.dom.fetch_$external_fun' : (_this, p0, p1, isDefault0) => _this.fetch(p0, isDefault0 ? undefined : p1, ),
    'org.w3c.dom.children_$external_prop_getter' : (_this) => _this.children,
    'org.w3c.dom.firstElementChild_$external_prop_getter' : (_this) => _this.firstElementChild,
    'org.w3c.dom.lastElementChild_$external_prop_getter' : (_this) => _this.lastElementChild,
    'org.w3c.dom.Companion_$external_object_getInstance' : () => ({}),
    'org.w3c.dom.top_$external_prop_getter' : (_this) => _this.top,
    'org.w3c.dom.right_$external_prop_getter' : (_this) => _this.right,
    'org.w3c.dom.bottom_$external_prop_getter' : (_this) => _this.bottom,
    'org.w3c.dom.left_$external_prop_getter' : (_this) => _this.left,
    'org.w3c.dom.nextElementSibling_$external_prop_getter' : (_this) => _this.nextElementSibling,
    'org.w3c.dom.remove_$external_fun' : (_this, ) => _this.remove(),
    'org.w3c.dom.Companion_$external_object_getInstance_1' : () => ({}),
    'org.w3c.dom.pointerevents.pointerId_$external_prop_getter' : (_this) => _this.pointerId,
    'org.w3c.dom.pointerevents.pressure_$external_prop_getter' : (_this) => _this.pressure,
    'org.w3c.dom.pointerevents.PointerEvent_$external_class_instanceof' : (x) => x instanceof PointerEvent,
    'org.w3c.dom.pointerevents.PointerEvent_$external_class_get' : () => PointerEvent,
    'org.w3c.fetch.arrayBuffer_$external_fun' : (_this, ) => _this.arrayBuffer(),
    'org.w3c.performance.now_$external_fun' : (_this, ) => _this.now(),
    'org.w3c.performance.performance_$external_prop_getter' : (_this) => _this.performance,
    'kotlinx.browser.window_$external_prop_getter' : () => window,
    'kotlinx.browser.document_$external_prop_getter' : () => document,
    'org.w3c.dom.length_$external_prop_getter' : (_this) => _this.length,
    'androidx.compose.runtime.internal.weakMap_js_code' : () => { const numbers = new WeakMap(); let made = 0; return { get(it) { let n = numbers.get(it); if (n === undefined) numbers.set(it, n = Math.imul(++made, 0x9E3779B1)); return n }, set(it, n) { numbers.set(it, n) } } },
    'androidx.compose.runtime.internal.set_$external_fun' : (_this, p0, p1) => _this.set(p0, p1),
    'androidx.compose.runtime.internal.get_$external_fun' : (_this, p0) => _this.get(p0),
    'androidx.compose.runtime.internal.WeakRef_$external_fun' : (p0) => new WeakRef(p0),
    'androidx.compose.runtime.internal.deref_$external_fun' : (_this, ) => _this.deref(),
    'org.jetbrains.skiko.GL_$external_prop_getter' : () => _ref_Li9za2lrby5tanM_.GL,
    'org.jetbrains.skia.impl.FinalizationRegistry_$external_fun' : (p0) => new FinalizationRegistry(p0),
    'org.jetbrains.skia.impl.register_$external_fun' : (_this, p0, p1, p2) => _this.register(p0, p1, p2),
    'org.jetbrains.skia.impl.unregister_$external_fun' : (_this, p0) => _this.unregister(p0),
    'org.jetbrains.skia.impl._releaseLocalCallbackScope_$external_fun' : () => _ref_Li9za2lrby5tanM_c2tpa29BcGk._releaseLocalCallbackScope(),
    'org.jetbrains.skiko.wasm.awaitSkiko_$external_prop_getter' : () => _ref_Li9za2lrby5tanM_.awaitSkiko,
    'org.jetbrains.skiko.currentNanoTimeWindowPerformance' : () => window.performance.now() * 1000000,
    'org.jetbrains.skiko.currentGLContext' : (gl) => gl.currentContext ? gl.currentContext.GLctx : null,
    'org.jetbrains.skiko.windowRequestAnimationFrame' : (callback) => window.requestAnimationFrame(callback),
    'org.jetbrains.skiko.createContext_$external_fun' : (_this, p0, p1) => _this.createContext(p0, p1),
    'org.jetbrains.skiko.makeContextCurrent_$external_fun' : (_this, p0) => _this.makeContextCurrent(p0),
    'org.jetbrains.skiko.getNavigatorInfo' : () => navigator.userAgentData ? navigator.userAgentData.platform : navigator.platform,
    'org.jetbrains.skiko.defaultFetchInit_js_code' : () => ({}),
    'org.jetbrains.skiko.jsCatch' : function (f) { try { f(); } catch (e) { return e;}; return null; },
    'org.jetbrains.skiko.jsThrow' : (e) => { throw e; },
    'org.jetbrains.skiko.wasm.patchWebGlContext' : (canvas) => {
        if (!canvas.getContext.webGlContextPatched) {
            var oldGetContext = canvas.getContext;
            canvas.getContext = function() {
                var gl = oldGetContext.apply(this, arguments);
                if (gl && !gl.webGlContextPatched) {
                    var oldGetSupportedExtensions = gl.getSupportedExtensions;
                    if (typeof oldGetSupportedExtensions === 'function') {
                        gl.getSupportedExtensions = function() {
                            var exts = oldGetSupportedExtensions.apply(this, arguments);
                            if (exts && exts.filter) {
                                return exts.filter(function(name) {
                                    return name !== 'WEBGL_debug_renderer_info' && name !== 'WEBGL_polygon_mode';
                                });
                            }
                            return exts;
                        };
                    }
                    var oldGetExtension = gl.getExtension;
                    if (typeof oldGetExtension === 'function') {
                        gl.getExtension = function(name) {
                            if (name === 'WEBGL_debug_renderer_info' || name === 'WEBGL_polygon_mode') {
                                return null;
                            }
                            return oldGetExtension.apply(this, arguments);
                        };
                    }
                    var oldGetParameter = gl.getParameter;
                    if (typeof oldGetParameter === 'function') {
                        gl.getParameter = function(pname) {
                            // 0x9245 = UNMASKED_VENDOR_WEBGL, 0x9246 = UNMASKED_RENDERER_WEBGL;
                            // both belong to WEBGL_debug_renderer_info, so hide them to avoid the INVALID_ENUM warning
                            if (pname === 0x9245 || pname === 0x9246) {
                                return "";
                            }
                            // 0x0C02 = READ_BUFFER;
                            // hide to avoid "The READ_BUFFER attachment is multisampled" warning in Firefox
                            if (pname === 0x0C02) {
                                var fbo = oldGetParameter.apply(this, [0x8CAA]); // 0x8CAA = READ_FRAMEBUFFER_BINDING
                                return fbo ? 0x8CE0 : 0x0405; // 0x8CE0 = COLOR_ATTACHMENT0, 0x0405 = BACK
                            }
                            return oldGetParameter.apply(this, arguments);
                        };
                    }
                    gl.webGlContextPatched = true;
                }
                return gl;
            };
            canvas.getContext.webGlContextPatched = true;
        }
    },
    'org.jetbrains.skiko.wasm.contextAttributesWithDefaults' : (attr) => ({
            alpha: attr && attr.alpha != null ? attr.alpha : 1,
            depth: attr && attr.depth != null ? attr.depth : 1,
            stencil: attr && attr.stencil != null ? attr.stencil : 8,
            antialias: attr && attr.antialias != null ? attr.antialias : 0,
            premultipliedAlpha: attr && attr.premultipliedAlpha != null ? attr.premultipliedAlpha : 1,
            preserveDrawingBuffer: attr && attr.preserveDrawingBuffer != null ? attr.preserveDrawingBuffer : 0,
            powerPreference: ['default', 'low-power', 'high-performance'][
                attr && attr.powerPreference != null ? attr.powerPreference : 0
            ],
            failIfMajorPerformanceCaveat: attr && attr.failIfMajorPerformanceCaveat != null ? attr.failIfMajorPerformanceCaveat : 0,
            majorVersion: attr && attr.majorVersion != null ? attr.majorVersion : 2,
            enableExtensionsByDefault: attr && attr.enableExtensionsByDefault != null ? attr.enableExtensionsByDefault : 1,
            explicitSwapControl: attr && attr.explicitSwapControl != null ? attr.explicitSwapControl : 0,
            renderViaOffscreenBackBuffer: attr && attr.renderViaOffscreenBackBuffer != null ? attr.renderViaOffscreenBackBuffer : 0,
            desynchronized: attr && attr.desynchronized != null ? attr.desynchronized : 0,
        }),
    'androidx.lifecycle.WeakRef_$external_fun' : (p0) => new WeakRef(p0),
    'androidx.lifecycle.deref_$external_fun' : (_this, ) => _this.deref(),
    'androidx.compose.ui.text.WeakRef_$external_fun' : (p0) => new WeakRef(p0),
    'androidx.compose.ui.text.deref_$external_fun' : (_this, ) => _this.deref(),
    'androidx.compose.ui.text.intl.parseLanguageTagToIntlLocale' : (languageTag) => new Intl.Locale(languageTag),
    'androidx.compose.ui.text.intl.addLanguageChangeListener' : (listener) => { window.addEventListener('languagechange', listener) },
    'androidx.compose.ui.text.intl.getUserPreferredLanguagesAsArray' : () => window.navigator.languages,
    'androidx.compose.ui.text.intl._language_$external_prop_getter' : (_this) => _this.language,
    'androidx.compose.ui.text.intl._baseName_$external_prop_getter' : (_this) => _this.baseName,
    'androidx.compose.ui.text.FinalizationRegistry_$external_fun' : (p0) => new FinalizationRegistry(p0),
    'androidx.compose.ui.text.register_$external_fun' : (_this, p0, p1) => _this.register(p0, p1),
    'androidx.compose.ui.text.WeakRef_$external_fun_1' : (p0) => new WeakRef(p0),
    'androidx.compose.ui.text.deref_$external_fun_1' : (_this, ) => _this.deref(),
    'androidx.compose.ui.internal.weakMap_js_code' : () => (new WeakMap()),
    'androidx.compose.ui.internal.set_$external_fun' : (_this, p0, p1) => _this.set(p0, p1),
    'androidx.compose.ui.internal.get_$external_fun' : (_this, p0) => _this.get(p0),
    'androidx.compose.ui.platform.warn' : (text) => { console.warn(text) },
    'androidx.compose.ui.events.withSignal' : (signal) => ({signal: signal}),
    'androidx.compose.ui.events.withSignalAndPassive' : (signal, passive) => ({signal: signal, passive: passive}),
    'androidx.compose.ui.events.AbortController_$external_fun' : () => new AbortController(),
    'androidx.compose.ui.events.signal_$external_prop_getter' : (_this) => _this.signal,
    'androidx.compose.ui.events.abort_$external_fun' : (_this, ) => _this.abort(),
    'androidx.compose.ui.internal.focusExt' : (element, _preventScroll) => element.focus({ preventScroll: _preventScroll }),
    'androidx.compose.ui.node.WeakRef_$external_fun' : (p0) => new WeakRef(p0),
    'androidx.compose.ui.node.deref_$external_fun' : (_this, ) => _this.deref(),
    'androidx.compose.ui.platform.isVibrationSupported' : () => 
            typeof window !== 'undefined' &&
            window.navigator != null &&
            typeof window.navigator.vibrate === 'function'
        ,
    'androidx.compose.ui.platform.vibrate' : (pattern) => { window.navigator.vibrate(pattern) },
    'androidx.compose.ui.platform.getW3CClipboard' : () => window.navigator.clipboard,
    'androidx.compose.ui.platform.isSecureContext' : () => window.isSecureContext === true,
    'androidx.compose.ui.platform.isFullClipboardApiSupported' : () => Boolean(
            window.navigator.clipboard && 
            window.navigator.clipboard.write && 
            window.navigator.clipboard.read && 
            typeof(ClipboardItem) !== 'undefined'
            )
        ,
    'androidx.compose.ui.platform.isFallbackWriteTextApiAvailable' : () => Boolean(window.navigator.clipboard && window.navigator.clipboard.writeText),
    'androidx.compose.ui.platform.W3CTemporaryClipboard_$external_class_instanceof' : (x) => x instanceof Clipboard,
    'androidx.compose.ui.platform.W3CTemporaryClipboard_$external_class_get' : () => Clipboard,
    'androidx.compose.ui.platform.isSchedulerApiSupported' : () => Boolean('scheduler' in window),
    'androidx.compose.ui.platform.schedulerPostTask' : (block) => scheduler.postTask(block, { priority: 'user-blocking',}),
    'androidx.compose.ui.platform.isIdleApiSupported' : () => Boolean('requestIdleCallback' in window),
    'androidx.compose.ui.platform.requestIdleCallback' : (callback) => window.requestIdleCallback(callback),
    'androidx.compose.ui.platform.cancelIdleCallback' : (handle) => { window.cancelIdleCallback(handle) },
    'androidx.compose.ui.platform.timeRemaining_$external_fun' : (_this, ) => _this.timeRemaining(),
    'androidx.compose.ui.platform.didTimeout_$external_prop_getter' : (_this) => _this.didTimeout,
    'androidx.compose.ui.platform.isFullWakeLockApiSupported' : () => Boolean(
            window.navigator.wakeLock && 
            typeof(WakeLockSentinel) !== 'undefined'
            )
        ,
    'androidx.compose.ui.platform.hasVirtualKeyboard' : () => ('virtualKeyboard' in navigator),
    'androidx.compose.ui.platform.installSafeAreaCssProperties' : () => (function() {
            let s = document.documentElement.style;
            s.setProperty('--cmp-safe-top', 'env(safe-area-inset-top, 0px)');
            s.setProperty('--cmp-safe-right', 'env(safe-area-inset-right, 0px)');
            s.setProperty('--cmp-safe-bottom', 'env(safe-area-inset-bottom, 0px)');
            s.setProperty('--cmp-safe-left', 'env(safe-area-inset-left, 0px)');
        })(),
    'androidx.compose.ui.platform.enableVirtualKeyboardOverlay' : () => (navigator.virtualKeyboard.overlaysContent = true),
    'androidx.compose.ui.platform.getVirtualKeyboard' : () => navigator.virtualKeyboard,
    'androidx.compose.ui.platform.getVisualViewport' : () => (window.visualViewport || null),
    'androidx.compose.ui.platform.readCssVarLeft' : () => (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cmp-safe-left')) || 0),
    'androidx.compose.ui.platform.readCssVarTop' : () => (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cmp-safe-top')) || 0),
    'androidx.compose.ui.platform.readCssVarRight' : () => (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cmp-safe-right')) || 0),
    'androidx.compose.ui.platform.readCssVarBottom' : () => (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cmp-safe-bottom')) || 0),
    'androidx.compose.ui.platform.readVirtualKeyboardHeight' : () => (navigator.virtualKeyboard.boundingRect.height || 0),
    'androidx.compose.ui.platform.readVisualViewportImeHeight' : () => (function() {
        let vv = window.visualViewport;
        if (!vv) return 0;
        return Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    })(),
    'androidx.compose.ui.platform.accessibility.setA11YAriaRole' : (element, ariaRoleId) => { 
            var roleValue = "";
            switch (ariaRoleId) {
                case 0: // Role.Button
                    roleValue = "button";
                    break;
                case 1: // Role.Checkbox
                    roleValue = "checkbox";
                    break;
                case 2: // Role.Switch
                    roleValue = "switch";
                    break;
                case 3: // Role.RadioButton
                    roleValue = "radio";
                    break;
                case 4: // Role.Tab
                    roleValue = "tab";
                    break;
                case 5: // Role.Image
                    roleValue = "img";
                    break;
                case 6: // Role.DropdownList
                    roleValue = "menu";
                    break;
                case 7: // heading https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/heading_role
                    roleValue = "heading";
                    break;
                case 8: // https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/textbox_role
                    roleValue = "textbox";
                    break;
                case 9: // https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/list_role
                    roleValue = "list";
                    break;
                case 10: // https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/grid_role
                    roleValue = "grid";
                    break;
                case 11: // https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/dialog_role
                    roleValue = "dialog";
                    break;
                case 12: // https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/link_role
                    roleValue = "link";
                    break;
                case 13: // https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/progressbar_role
                    roleValue = "progressbar";
                    break;
                case 14: // https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/slider_role
                    roleValue = "slider";
                    break;
                default:
                    break;
            }
            if (roleValue.length > 0) { 
                element.setAttribute("role", roleValue);
            } else {
                element.removeAttribute("role");
            }
         },
    'androidx.compose.ui.platform.accessibility.setSizeAndPosition' : (element, left, top, width, height) => { 
           const leftValue = "" + left + "px";
           const topValue = "" + top + "px";
           const widthValue = "" + width + "px";
           const heightValue = "" + height + "px";

           if (element.style.left !== leftValue) {
               element.style.left = leftValue;
           }
           if (element.style.top !== topValue) {
               element.style.top = topValue;
           }
           if (element.style.width !== widthValue) {
               element.style.width = widthValue;
           }
           if (element.style.height !== heightValue) {
               element.style.height = heightValue;
           }
         },
    'androidx.compose.ui.platform.accessibility.removeAllChildrenOf' : (element) => { element.replaceChildren() },
    'androidx.compose.ui.platform.accessibility.toggleAttribute_$external_fun' : (_this, p0, p1) => _this.toggleAttribute(p0, p1),
    'androidx.compose.ui.platform.accessibility.setScrollContainerStyle' : (element, horizontal, vertical) => { 
            element.style.overflowX = horizontal ? "scroll" : "hidden";
            element.style.overflowY = vertical ? "scroll" : "hidden";
            element.style.scrollbarWidth = "none";
             },
    'androidx.compose.ui.platform.accessibility.resetScrollContainerStyle' : (element) => { 
            element.style.overflowX = "";
            element.style.overflowY = "";
            element.style.scrollbarWidth = "";
             },
    'androidx.compose.ui.window.clearNodeChildren' : (node) => 
            {
                if (node.hasChildNodes()) node.replaceChildren();
            }
        ,
    'androidx.compose.ui.window.isWebGL2Supported' : () => !!document.createElement('canvas').getContext('webgl2'),
    'androidx.compose.ui.window.documentIsVisible' : () => document.visibilityState === 'visible',
    'androidx.compose.ui.window.checkViewportFitCover' : () => (function() {
            let meta = document.querySelector('meta[name=viewport]');
            let content = meta ? (meta.getAttribute('content') || '') : '';
            if (!content.includes('viewport-fit=cover')) {
                console.warn(
                    "[ComposeWeb] enableBrowserWindowInsets is set to true, but " +
                    "'viewport-fit=cover' is not found in the viewport meta tag. " +
                    "Safe area insets will be zero. Add viewport-fit=cover to your viewport meta tag: " +
                    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\">"
                );
            }
        })(),
    'androidx.compose.ui.window.getVisualViewportScale' : () => window.visualViewport.scale,
    'androidx.compose.ui.window.isTouchEvent' : (event) => event.pointerType === 'touch',
    'androidx.compose.ui.window.releasePointerCapture' : (target, pointerId) => { try { target.releasePointerCapture(pointerId) } catch (e) {} },
    'androidx.compose.ui.window.isMouseEvent' : (event) => event.pointerType === 'mouse',
    'androidx.compose.ui.window.setPointerCapture' : (target, pointerId) => { try { target.setPointerCapture(pointerId) } catch (e) {} },
    'androidx.compose.ui.window.getCoalescedEvents' : (pointerEvent) => pointerEvent.getCoalescedEvents ? pointerEvent.getCoalescedEvents() : [],
    'androidx.compose.ui.window.composeComponentElementCtor' : (weakMap) => 
        (() => {
            class ComposeComponentElement extends HTMLElement {
                disconnectedCallback() {
                    const cb = weakMap.get(this);
                    if (cb) cb();
                }
            }
            return ComposeComponentElement;
        })()
    ,
    'androidx.compose.ui.window.clientXOf' : (event) => event.clientX,
    'androidx.compose.ui.window.clientYOf' : (event) => event.clientY,
    'androidx.compose.ui.window.getPointerEventCode' : (event) => {
            switch (event.type) {
              case 'pointerdown':
                return 1; // PointerEventType.Press
              case 'pointerup':
                return 2; // PointerEventType.Release
              case 'pointermove':
                return 3; // PointerEventType.Move
              case 'pointerenter':
                return 4; //PointerEventType.Enter
              case 'pointerleave':
                return 5; //PointerEventType.Exit
              default:
                return 0; // PointerEventType.Unknown
            } 
        },
    'androidx.compose.ui.window.getVisualViewport' : () => window.visualViewport,
    'androidx.compose.ui.window.activeElement_$external_prop_getter' : (_this) => _this.activeElement,
    'androidx.compose.ui.window.WeakMap_$external_fun' : () => new WeakMap(),
    'androidx.compose.ui.window.set_$external_fun' : (_this, p0, p1) => _this.set(p0, p1),
    'androidx.compose.ui.window.delete_$external_fun' : (_this, p0) => _this.delete(p0),
    'androidx.compose.ui.window.get_$external_fun' : (_this, p0) => _this.get(p0),
    'androidx.compose.ui.window.define_$external_fun' : (_this, p0, p1) => _this.define(p0, p1),
    'androidx.compose.ui.window.customElements_$external_prop_getter' : () => customElements,
    'androidx.compose.ui.window.ResizeObserver_$external_fun' : (p0) => new ResizeObserver(p0),
    'androidx.compose.ui.window.observe_$external_fun' : (_this, p0) => _this.observe(p0),
    'androidx.compose.ui.window.disconnect_$external_fun' : (_this, ) => _this.disconnect(),
    'androidx.compose.ui.window.isMatchMediaSupported' : () => window.matchMedia != undefined,
    'androidx.compose.foundation.gestures.legacyWheelDeltaX' : (event) => (event.wheelDeltaX == null) ? NaN : event.wheelDeltaX,
    'androidx.compose.foundation.gestures.legacyWheelDeltaY' : (event) => (event.wheelDeltaY == null) ? NaN : event.wheelDeltaY
}

const StringConstantsProxy = new Proxy({}, {
  get(_, prop) { return prop; }
});

export { wasmTag as __TAG };

export const importObject = {
    js_code,
    intrinsics: {
        memory: new WebAssembly.Memory({ initial: 0 }),
        tag: wasmTag
    },
    "'": StringConstantsProxy,
    'wasm:js-string': d2FzbTpqcy1zdHJpbmc,
    './skiko.mjs': Li9za2lrby5tanM,
};
    