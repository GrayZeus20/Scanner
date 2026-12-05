let wasmApi = null;
let wasmInitPromise = null;

async function ensureWasm() {
  if (wasmApi) return wasmApi;
  if (!wasmInitPromise) {
    wasmInitPromise = (async () => {
      try {
        const mod = await import('../wasm/webscanner_cv.js');
        await mod.default();
        wasmApi = mod;
        return wasmApi;
      } catch {
        return null;
      }
    })();
  }
  return wasmInitPromise;
}

self.onmessage = async function (e) {
  const { data, width, height, amount } = e.data;

  // Fast path: Rust + WebAssembly kernel
  const api = await ensureWasm();
  if (api && typeof api.sharpen_rgba === 'function') {
    const input = data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const sharpened = api.sharpen_rgba(input, width, height, amount);
    const output = new Uint8ClampedArray(sharpened.buffer, sharpened.byteOffset, sharpened.byteLength);
    self.postMessage({ output, progress: 100, engine: 'rust-wasm' }, [output.buffer]);
    return;
  }

  // Fallback: pure JS 3x3 sharpen kernel
  const factor = amount / 50;
  const kernel = [0, -factor, 0, -factor, 1 + 4 * factor, -factor, 0, -factor, 0];
  const output = new Uint8ClampedArray(data);
  const totalPixels = height - 2;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        let ki = 0;
        for (let ky = -1; ky <= 1; ky++) {
          for (let kx = -1; kx <= 1; kx++) {
            const pidx = ((y + ky) * width + (x + kx)) * 4 + c;
            sum += data[pidx] * kernel[ki++];
          }
        }
        output[idx + c] = Math.min(255, Math.max(0, sum));
      }
    }
    if (y % 20 === 0) {
      self.postMessage({ progress: (y / totalPixels) * 100 });
    }
  }
  self.postMessage({ output, progress: 100, engine: 'js' }, [output.buffer]);
};
