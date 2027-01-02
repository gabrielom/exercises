@file:OptIn(ExperimentalWasmJsInterop::class)

package exercises.platform

import exercises.core.UserFiles
import kotlin.js.ExperimentalWasmJsInterop

/**
 * The user's own files, as far as a browser lets a page at them: a backup
 * goes out as a download and comes in through the browser's list of files.
 *
 * The window of the Mac app has no downloads. A link to one does nothing
 * there and says nothing, so its native side writes the file (`save_backup`
 * in src-tauri/src/lib.rs) and says where, as it does for the classic app.
 */
object BrowserUserFiles : UserFiles {
    /** How often the user was asked for a file: only the last asking counts. */
    private var asked = 0

    override fun save(name: String, text: String, saved: (path: String?) -> Unit, failed: (why: String) -> Unit): Unit =
        jsSave(name, text, saved, failed)

    override fun choose(chosen: (text: String) -> Unit, none: () -> Unit, failed: (why: String) -> Unit) {
        val asking = ++asked
        jsChoose(
            { if (asking == asked) chosen(it) },
            { if (asking == asked) none() },
            { if (asking == asked) failed(it) },
        )
    }
}

/**
 * The classic app's `doExport`, but for one thing. That takes the text back
 * from under the link in the same breath, and a browser need not have read
 * it by then. Here it stays for a minute.
 */
private fun jsSave(name: String, text: String, saved: (String?) -> Unit, failed: (String) -> Unit): Unit = js(
    """void (async () => {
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
    })()"""
)

/**
 * A field for a file that nobody sees, pressed for the user. It is on the
 * page while the list of files is open, because a browser may forget one
 * that is not. A browser that does not say when its list was closed again
 * leaves the field there until the next asking.
 */
private fun jsChoose(chosen: (String) -> Unit, none: () -> Unit, failed: (String) -> Unit): Unit = js(
    """(() => {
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
    })()"""
)
