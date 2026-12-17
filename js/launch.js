// Runs before the app, from <head>: the one place where "open v2 when the app
// starts" can act before anything is drawn.
//
// The switch is exv2.launch = "1", set from v2's own panel. With it on, this
// page hands over to v2/ at once. Three things keep that from ever locking
// anyone out of the classic app:
//
//   - "?classic" in the address means the classic app was asked for by name
//     (v2's "Classic" link). It holds for the rest of the visit.
//   - Before handing over, a note is left (exv2.pending). v2's start script
//     removes it as its first act. If the note is still there the next time
//     this page runs, v2 never came up: stay here and turn the switch off.
//   - v2's own start script turns the switch off when its app fails to start.
//
// Not a module, and deliberately old-fashioned: it has to run, and finish,
// before js/app.js is fetched.
(function () {
  'use strict';
  try {
    if (!/^https?:$/.test(location.protocol)) return;          // the desktop build ships no v2
    var ls = localStorage, ss = sessionStorage;
    if (/[?&]classic(=|&|$)/.test(location.search)) {
      ss.setItem('exv2.stay', '1');
      ls.removeItem('exv2.pending');
      // The note in the address has done its job. Without it a reload still
      // stays here, because of the line above.
      history.replaceState(history.state, '', location.pathname + location.hash);
      return;
    }
    if (ss.getItem('exv2.stay')) return;
    if (ls.getItem('exv2.launch') !== '1') return;
    if (ls.getItem('exv2.pending')) {
      ls.removeItem('exv2.pending');
      ls.removeItem('exv2.launch');
      ls.setItem('exv2.fellBack', '1');                        // js/app.js says so, once
      return;
    }
    ls.setItem('exv2.pending', String(Date.now()));
    // Nothing of this page should flash by on the way. If the browser refuses
    // to leave for any reason, show the page after all.
    var root = document.documentElement;
    root.style.visibility = 'hidden';
    setTimeout(function () { root.style.visibility = ''; }, 3000);
    location.replace('v2/');
  } catch (e) { /* no storage: stay in the classic app */ }
})();
