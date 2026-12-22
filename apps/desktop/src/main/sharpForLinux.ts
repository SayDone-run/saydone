/**
 * Linux only: the window toolkit (GTK) and sharp's native library each bring their own GLib, and inside
 * one Electron program they get mixed up: any picture could crash the app. sharp's WebAssembly build has
 * no system parts, so there it is used in place of the native one. Must run before anything imports sharp.
 */
if (process.platform === "linux" && process.versions.electron) {
  try {
    const native = require.resolve(`@img/sharp-linux-${process.arch}/sharp.node`, { paths: [require.resolve("sharp")] });
    const safe = require.resolve("@img/sharp-wasm32/sharp.node", { paths: [require.resolve("sharp")] });
    require(safe);
    require.cache[native] = require.cache[safe];
  } catch (err) {
    console.warn("Pictures use the native library:", err instanceof Error ? err.message : err);
  }
}

export {};
