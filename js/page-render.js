/**
 * page-render.js — Unified Page Filter & Render Module
 * Single deep implementation shared by live canvas preview, PDF preview,
 * PDF/PNG/JPG export, and Web Share. Eliminates live-vs-export filter drift.
 */
const pageRender = {
  _worker: null,
  _workerBusy: false,

  buildCssFilter(filters = {}) {
    return [
      `brightness(${100 + (filters.brightness || 0)}%)`,
      `contrast(${100 + (filters.contrast || 0)}%)`,
      `saturate(${100 + (filters.saturation || 0)}%)`,
      filters.grayscale ? 'grayscale(100%)' : '',
      filters.sepia ? 'sepia(100%)' : '',
      filters.invert ? 'invert(100%)' : '',
    ].filter(Boolean).join(' ');
  },

  /**
   * Sharpen ImageData synchronously using Rust/WASM kernel when ready,
   * falling back cleanly to identical 3x3 convolution in pure JS.
   */
  sharpenImageData(imageData, amount) {
    if (!imageData || !amount || amount <= 0) return imageData;
    const { width, height, data } = imageData;

    if (window.wasmCV && window.wasmCV.ready && typeof window.wasmCV.api?.sharpen_rgba === 'function') {
      try {
        const sharpened = window.wasmCV.api.sharpen_rgba(data, width, height, amount);
        return new ImageData(new Uint8ClampedArray(sharpened), width, height);
      } catch (err) {
        console.warn('WASM sharpen fallback:', err);
      }
    }

    const out = new ImageData(width, height);
    const dst = out.data;
    const k = amount / 50; // synchronized with filter-worker.js
    const center = 1 + 4 * k;
    const neighbor = -k;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        for (let ch = 0; ch < 3; ch++) {
          const up = y > 0 ? data[i - width * 4 + ch] : data[i + ch];
          const down = y < height - 1 ? data[i + width * 4 + ch] : data[i + ch];
          const left = x > 0 ? data[i - 4 + ch] : data[i + ch];
          const right = x < width - 1 ? data[i + 4 + ch] : data[i + ch];
          dst[i + ch] = Math.max(0, Math.min(255,
            center * data[i + ch] + neighbor * (up + down + left + right)));
        }
        dst[i + 3] = data[i + 3];
      }
    }
    return out;
  },

  /**
   * Apply sharpness via Web Worker (non-blocking for live preview) with fallback to sync WASM/JS.
   * Serialized with a queue: the worker is shared, so overlapping calls would otherwise
   * overwrite each other's onmessage handler and leave earlier promises pending forever.
   */
  applySharpnessAsync(ctx, width, height, amount) {
    if (!amount || amount <= 0) return Promise.resolve();
    const run = () => this._applySharpnessAsync(ctx, width, height, amount);
    const queued = (this._sharpnessQueue || Promise.resolve()).then(run, run);
    this._sharpnessQueue = queued.catch(() => {});
    return queued;
  },

  async _applySharpnessAsync(ctx, width, height, amount) {
    const imageData = ctx.getImageData(0, 0, width, height);

    if (typeof Worker !== 'undefined') {
      return new Promise((resolve) => {
        try {
          if (!this._worker) {
            this._worker = new Worker('js/filter-worker.js');
          }
          const worker = this._worker;
          let settled = false;
          const finish = (resultData) => {
            if (settled) return;
            settled = true;
            worker.onmessage = null;
            worker.onerror = null;
            if (resultData) ctx.putImageData(resultData, 0, 0);
            resolve();
          };
          worker.onmessage = (e) => {
            const msg = e.data || {};
            if (msg.output) {
              const pixels = msg.output instanceof Uint8ClampedArray
                ? msg.output
                : new Uint8ClampedArray(msg.output);
              finish(new ImageData(pixels, width, height));
              return;
            }
            if (msg.imageData) {
              finish(msg.imageData);
              return;
            }
            // Progress-only message: keep waiting for the final output.
          };
          worker.onerror = () => {
            try {
              ctx.putImageData(this.sharpenImageData(imageData, amount), 0, 0);
            } catch (_) {}
            finish(null);
          };
          worker.postMessage({ data: imageData.data, width, height, amount });
        } catch (_) {
          try {
            ctx.putImageData(this.sharpenImageData(imageData, amount), 0, 0);
          } catch (__) {}
          resolve();
        }
      });
    }

    ctx.putImageData(this.sharpenImageData(imageData, amount), 0, 0);
    return Promise.resolve();
  },

  /**
   * Render source image onto target canvas with full filter chain:
   * CSS filters → shadow removal → B&W threshold → sharpness.
   */
  async renderToCanvas(targetCanvas, sourceImg, filters = {}, opts = {}) {
    const {
      width = targetCanvas.width,
      height = targetCanvas.height,
      useWorker = false
    } = opts;

    const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas context tidak dapat dibuat.');

    ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
    ctx.filter = this.buildCssFilter(filters);
    ctx.drawImage(sourceImg, 0, 0, width, height);
    ctx.filter = 'none';

    const shadowFn = window.hdEnhance?.applyShadowRemovalInPlace || window.MLDetector?.applyShadowRemovalInPlace;
    if (filters.shadowRemove && typeof shadowFn === 'function') {
      shadowFn.call(window.hdEnhance || window.MLDetector, ctx, width, height, 1.0);
    }

    if (filters.bw) {
      const imageData = ctx.getImageData(0, 0, width, height);
      const data = imageData.data;
      const threshold = filters.threshold ?? 128;
      for (let i = 0; i < data.length; i += 4) {
        const avg = (data[i] + data[i + 1] + data[i + 2]) / 3;
        const value = avg > threshold ? 255 : 0;
        data[i] = data[i + 1] = data[i + 2] = value;
      }
      ctx.putImageData(imageData, 0, 0);
    }

    if ((filters.sharpness || 0) > 0) {
      try {
        if (useWorker) {
          await this.applySharpnessAsync(ctx, width, height, filters.sharpness);
        } else {
          const imageData = ctx.getImageData(0, 0, width, height);
          const sharpened = this.sharpenImageData(imageData, filters.sharpness);
          ctx.putImageData(sharpened, 0, 0);
        }
      } catch (err) {
        console.warn('Sharpness pass skipped:', err);
      }
    }

    return targetCanvas;
  },

  /**
   * Render a page object to a fresh offscreen canvas (used by PDF export, JPG/PNG export, Preview, Share).
   */
  async renderPageOffscreen(page, fallbackFilters, maxDimension = (typeof config !== 'undefined' ? config.IMAGE_MAX_SIZE : 3000), pageNumber = 1) {
    if (!page) return null;
    const filters = page._filters || fallbackFilters || {};
    let img = page.originalImage;
    if (!img && page.pendingSrc) {
      img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error(`Gagal memuat halaman ${pageNumber}.`));
        image.src = page.pendingSrc;
      });
    }
    if (!img) return null;

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    const scale = Math.min(1, maxDimension / Math.max(naturalW, naturalH));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(naturalW * scale));
    canvas.height = Math.max(1, Math.round(naturalH * scale));

    await this.renderToCanvas(canvas, img, filters, {
      width: canvas.width,
      height: canvas.height,
      useWorker: true
    });
    return canvas;
  }
};

window.pageRender = pageRender;
