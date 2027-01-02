@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import exercises.core.Clipboard
import kotlin.js.ExperimentalWasmJsInterop

/** The device's clipboard, written the way the classic app's `copyText` writes it. */
object BrowserClipboard : Clipboard {
    override fun copy(text: String, done: (copied: Boolean) -> Unit): Unit = jsCopy(text, done)
}

/**
 * The browser's clipboard first. Where it has none for this page, or says
 * no, the old way: the text is selected in a field that nobody sees, and the
 * browser copies what is selected. The field takes the keyboard for that
 * moment, and whatever had it gets it back.
 */
private fun jsCopy(text: String, done: (Boolean) -> Unit): Unit = js(
    """void (async () => {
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
    })()"""
)
