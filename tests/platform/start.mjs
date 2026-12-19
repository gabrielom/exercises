// Loads the probe: platform/probe, as Gradle built it
// (./gradlew -Pexercises.withoutCompose :platform:probe:wasmJsBrowserDistribution).
const state = document.getElementById('state');
try {
  await import('../../platform/probe/build/dist/wasmJs/productionExecutable/probe.mjs');
  if (!globalThis.__probe) throw new Error('the probe loaded and left nothing to call');
  state.textContent = 'ready';
} catch (e) {
  state.textContent = 'failed: ' + String((e && e.stack) || e);
}
