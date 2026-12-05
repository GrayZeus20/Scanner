/**
 * wasm-cv.js — Rust + WebAssembly CV bridge for WebScanner
 * Loads wasm/webscanner_cv.js asynchronously and exposes window.wasmCV.
 * Falls back cleanly to pure-JS kernels if WASM is unavailable or still loading.
 */
(function () {
  const wasmCV = {
    ready: false,
    loading: false,
    api: null,
    error: null,

    async init() {
      if (this.ready) return true;
      if (this.loading) return this._promise;
      this.loading = true;

      this._promise = (async () => {
        try {
          if (typeof WebAssembly === 'undefined') {
            throw new Error('WebAssembly not supported');
          }
          const baseUrl = new URL('../wasm/webscanner_cv.js', document.currentScript?.src || window.location.href);
          const mod = await import(baseUrl.href);
          await mod.default();
          this.api = mod;
          this.ready = true;
          this.error = null;
          return true;
        } catch (err) {
          this.ready = false;
          this.error = err;
          return false;
        } finally {
          this.loading = false;
        }
      })();

      return this._promise;
    }
  };

  window.wasmCV = wasmCV;
  // Preload immediately without blocking initial render
  wasmCV.init();
})();
