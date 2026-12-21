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
  const src = e.data || {};
  // Support both payload styles: { data, width, height } and { imageData }.
  const imageData = src.imageData || null;
  const data = src.data || imageData?.data;
  const width = src.width || imageData?.width || 0;
  const height = src.height || imageData?.height || 0;
  const amount = src.amount || 0;

  if (!data || !width || !height) return;

  // Fast path: Rust + WebAssembly kernel
  const api = await ensureWasm();
  if (api && typeof api.sharpen_rgba === 'function') {
    const input = data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const sharpened = api.sharpen_rgba(input, width, height, amount);
    const output = new Uint8ClampedArray(sharpened.buffer, sharpened.byteOffset, sharpened.byteLength);
    self.postMessage({ output, progress: 100, engine: 'rust-wasm' }, [output.buffer]);
    return;
  }

  // Fallback: pure JS 3x3 sharpen kernel (edge-clamped, same as page-render.js)
  const k = amount / 50;
  const center = 1 + 4 * k;
  const neighbor = -k;
  const output = new Uint8ClampedArray(data.length);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const up = y > 0 ? data[idx - width * 4 + c] : data[idx + c];
        const down = y < height - 1 ? data[idx + width * 4 + c] : data[idx + c];
        const left = x > 0 ? data[idx - 4 + c] : data[idx + c];
        const right = x < width - 1 ? data[idx + 4 + c] : data[idx + c];
        const val = center * data[idx + c] + neighbor * (up + down + left + right);
        output[idx + c] = val < 0 ? 0 : (val > 255 ? 255 : val);
      }
      output[idx + 3] = data[idx + 3];
    }
    if (y % 20 === 0) {
      self.postMessage({ progress: (y / Math.max(1, height)) * 100 });
    }
  }
  self.postMessage({ output, progress: 100, engine: 'js' }, [output.buffer]);
};
