// A stand-in for the Compose app, for testing the shell without a Kotlin build.
// It does what the shell expects of the real one: draws into #app, reports a
// value, and says when its first frame is on screen.
//
// The tests write label.mjs and late.mjs beside it, one pair per build, so that
// a page can be asked which build its files came from: the ones loaded at
// start (label) and one loaded later, on demand (late).
import { label } from "./label.mjs";

const shell = globalThis.__exv2;
const root = document.getElementById("app");
root.textContent = "";
const p = document.createElement("p");
p.id = "standin";
p.style.cssText = "margin:24px;font:600 17px system-ui";
p.textContent = "stand-in " + label + " · release " + (shell.release ? shell.release.id : "?");
root.append(p);

globalThis.__standin = { label, late: () => import("./late.mjs").then(m => m.late) };
shell.report("standin", JSON.stringify({ label, figures: shell.figures.length, fonts: Object.keys(shell.fonts).length }));
if (label === "broken") throw new Error("the stand-in was asked to fail");
requestAnimationFrame(() => shell.ready());
