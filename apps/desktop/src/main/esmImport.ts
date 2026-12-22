// The main process compiles to CommonJS, where TypeScript rewrites import()
// into require(). Electron 33 cannot require() ESM-only packages (pdfkit's
// fontkit, marked, mdb-reader), so a static import crashes the app at startup
// with ERR_REQUIRE_ESM. This helper performs a real import() at runtime.
const nativeImport = new Function("specifier", "return import(specifier)") as (
  specifier: string,
) => Promise<unknown>;

const cache = new Map<string, Promise<unknown>>();

export function importEsm<T>(specifier: string): Promise<T> {
  let pending = cache.get(specifier);
  if (!pending) {
    pending = nativeImport(specifier).catch((err: NodeJS.ErrnoException) => {
      // Test runners that evaluate code in a vm context (vitest) have no
      // dynamic import callback; their Node can require() ESM instead.
      if (err?.code === "ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING") {
        const mod = require(specifier);
        // Give a CommonJS export the same shape as an ES module namespace.
        return mod?.__esModule ? mod : { ...mod, default: mod?.default ?? mod };
      }
      cache.delete(specifier);
      throw err;
    });
    cache.set(specifier, pending);
  }
  return pending as Promise<T>;
}
