import initRDKitModule from '@rdkit/rdkit';
import type { MainModule } from '@rdkit/rdkit';

export type RDKitModule = MainModule;

let promise: Promise<RDKitModule> | null = null;

/** Memoized RDKit WASM loader; works in the browser (Vite-served wasm) and in Node. */
export function getRDKit(): Promise<RDKitModule> {
  if (!promise) {
    promise = (async () => {
      const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
      if (isBrowser) {
        const wasmUrl = (await import('../../node_modules/@rdkit/rdkit/dist/RDKit_minimal.wasm?url')).default;
        return initRDKitModule({ locateFile: () => wasmUrl });
      }
      return initRDKitModule();
    })();
  }
  return promise;
}
