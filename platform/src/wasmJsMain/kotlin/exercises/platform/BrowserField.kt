@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import kotlin.js.ExperimentalWasmJsInterop
import kotlin.js.JsAny

/**
 * An element of the page that lies over the app's canvas, at a place that the
 * app keeps free for it.
 *
 * To a browser, all that the app draws is one picture. Where the browser has
 * to know what stands there, the app lays an element over it: a field that is
 * typed into ([BrowserField]), a text to be selected and taken along
 * ([BrowserText]). Pasting, the keyboard on the screen, the list of
 * passwords, the caret and the menu over a selection are the device's own
 * then, as they are in the classic app, and nothing of them is made up.
 *
 * The element shows its letters and nothing else. What they stand on is the
 * app's to draw, and so is whatever lies over them: the element is cut out
 * there ([place]).
 *
 * A finger that comes down on it, and a turn of the wheel, reach what lies
 * under it as well. So a page of the app is scrolled from here as from
 * everywhere else on it.
 */
sealed class OverTheCanvas(protected val element: JsAny) {
    /** The edges of something of the app's that is drawn over the element, counted as [place] counts. */
    data class Cover(val left: Double, val top: Double, val right: Double, val bottom: Double)

    /**
     * Puts it there, and shows it. All numbers are CSS pixels, counted from
     * the corner of the element of the page that it lies in.
     *
     * @param covers what lies over it. No two of them overlap. Neither its
     *   letters nor a finger are on the element there.
     */
    fun place(left: Double, top: Double, width: Double, height: Double, covers: List<Cover> = emptyList()) {
        val holes = covers.joinToString("") { with(it) { "M${it.left - left} ${it.top - top}H${right - left}V${bottom - top}H${it.left - left}Z" } }
        jsPlace(element, left, top, width, height, holes)
    }

    /** It is not to be seen, takes nothing and is told to nobody, and keeps what stands in it. Whoever was typing into it does so no more. */
    fun hide(): Unit = jsHide(element)

    /** It is gone for good. */
    fun remove(): Unit = jsRemove(element)
}

/**
 * A field of one line. While it is empty nothing shows in it.
 *
 * Its letters are the app's own, as those on the canvas are, wherever the
 * build names a file for them ([Shell.fontUrl]).
 *
 * @param within the id of the element of the page that it lies in, over what is there
 * @param name what a screen reader calls it
 * @param secret what is typed is not shown, as for a password
 * @param style how its letters look and how far they stand from its edges, as CSS
 * @param onText its text has changed: a key, something pasted, or a password that the device has filled in. Not where the app has written it
 * @param onKeyboard what is typed goes into this field from now on (true), or no more (false)
 * @param onKey asked at every key that is pressed alone in this field, by the browser's name for the key and with whether it was down
 *   already, before the browser does anything with it. Where the app takes the key, the browser does nothing of its own with it. A key
 *   that ends a word which is still being put together, as in Japanese, is the field's
 */
class BrowserField(
    within: String, name: String, secret: Boolean, style: String,
    onText: () -> Unit, onKeyboard: (Boolean) -> Unit, onKey: (key: String, held: Boolean) -> Boolean = { _, _ -> false },
) : OverTheCanvas(jsLay(within, "input", "appearance:none;outline:none;border-radius:0;font-family:inherit;user-select:text;-webkit-user-select:text;$style")) {

    init {
        jsMakeField(element, name, if (secret) "password" else "text", onText, onKeyboard, onKey)
        jsWriteIn(element, Shell.fontUrl(400))
    }

    /** What stands in it at this moment. Keys that the browser has delivered are in it. Written by the app, whoever types goes on behind it. */
    var text: String
        get() = jsText(element)
        set(value) = jsSetText(element, value)

    /** What is typed goes into this field from now on. It has to be there by then: one that is not to be seen gets no keys. */
    fun focus(): Unit = jsFocus(element)
}

/**
 * A text that is taken along as a whole: a click on it, or a finger that
 * rests on it, selects all of it.
 *
 * @param style how it looks, as CSS
 */
class BrowserText(within: String, text: String, style: String) :
    OverTheCanvas(jsLay(within, "div", "user-select:all;-webkit-user-select:all;$style")) {

    init {
        jsWrite(element, text)
    }

    /** How high it is where it is that wide, in CSS pixels. */
    fun heightAt(width: Double): Double = jsHeightAt(element, width)
}

/**
 * Makes the element, which does not show yet.
 *
 * What it hears of a finger, and of the wheel, is said again to whatever lies
 * under it at that place. A pen counts as a finger, a mouse does not: what is
 * pressed with a mouse is meant for this element alone. The finger gets
 * another number there. Under its own, what lies below could ask the browser
 * for all that the finger still does (`setPointerCapture`), and this element
 * would not hear when it lifts.
 *
 * What lies below can stand in a tree of its own (a shadow root), as the
 * canvas does. Asked what lies at a place, such a tree names what lies over
 * it as well, this element among it. And what is said again of a finger stays
 * within that tree. The page around it has heard of the finger already.
 */
private fun jsLay(within: String, kind: String, style: String): JsAny = js(
    """(() => {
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
    })()"""
)

private fun jsPlace(element: JsAny, left: Double, top: Double, width: Double, height: Double, holes: String): Unit = js(
    """void Object.assign(element.style, {
        left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px', visibility: 'visible',
        clipPath: holes ? 'path(evenodd, "M0 0H' + width + 'V' + height + 'H0Z' + holes + '")' : 'none',
    })"""
)

/** Not every browser takes the keyboard away from what can no longer be seen. */
private fun jsHide(element: JsAny): Unit = js("{ element.style.visibility = 'hidden'; element.blur(); }")

/** A finger that rests on it then is over for what lies under it. */
private fun jsRemove(element: JsAny): Unit = js("void element.leave()")

/**
 * Neither a token nor the beginning of a name is a sentence: no device writes
 * the first letter of one large, or another word in its place.
 *
 * The Enter that ends a word which is still being put together comes from
 * Safari without a word of that, and with the number 229 for its key.
 */
private fun jsMakeField(
    field: JsAny, name: String, type: String, onText: () -> Unit, onKeyboard: (Boolean) -> Unit, onKey: (key: String, held: Boolean) -> Boolean,
): Unit = js(
    """{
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
    }"""
)

/**
 * The letters of the element are those of the font in this file, and where it
 * lacks one, those that the page writes with. The page gets the file from the
 * build, as the canvas does, and asks for it once.
 */
private fun jsWriteIn(element: JsAny, file: String): Unit = js(
    """(() => {
        const { document, FontFace } = globalThis, family = 'exv2';
        if (!file || !FontFace) return;
        if (![...document.fonts].some(font => font.family.replace(/["']/g, '') === family)) {
            const font = new FontFace(family, 'url("' + file + '")');
            document.fonts.add(font);
            font.load().catch(() => {});
        }
        element.style.fontFamily = family + ',' + globalThis.getComputedStyle(element.parentElement).fontFamily;
    })()"""
)

private fun jsText(field: JsAny): String = js("field.value")

private fun jsSetText(field: JsAny, text: String): Unit = js("{ field.value = text; field.setSelectionRange(text.length, text.length); }")

/** The page does not move for it: the app has its field where it is to be seen. */
private fun jsFocus(field: JsAny): Unit = js("field.focus({ preventScroll: true })")

private fun jsWrite(element: JsAny, text: String): Unit = js("void (element.textContent = text)")

private fun jsHeightAt(element: JsAny, width: Double): Double = js(
    """(() => {
        const had = element.style.cssText;
        Object.assign(element.style, { width: width + 'px', height: 'auto' });
        const height = element.getBoundingClientRect().height;
        element.style.cssText = had;
        return height;
    })()"""
)
