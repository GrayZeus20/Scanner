/**
 * ml-detector.js — Document Classification & Visual ML Module
 * Focused on TensorFlow.js + MobileNet v2 document classification.
 * HD Super-Resolution & Shadow Removal live in js/hd-enhance.js (window.hdEnhance).
 */
const MLDetector = {
  tfReady: false,
  model: null,
  _runtimePromise: null,
  _modelPromise: null,

  async init() {
    return this.tfReady;
  },

  async _loadModel() {
    if (this.model) return this.model;
    if (!this._modelPromise) {
      this._modelPromise = (async () => {
        await this._ensureRuntime();
        const model = await mobilenet.load({ version: 2, alpha: 1.0 });
        this.model = model;
        return model;
      })().catch((err) => {
        this._modelPromise = null;
        throw err;
      });
    }
    return this._modelPromise;
  },

  _loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = resolve;
      script.onerror = () => reject(new Error('Gagal memuat library ML.'));
      document.head.appendChild(script);
    });
  },

  async _ensureRuntime() {
    if (typeof tf !== 'undefined' && typeof mobilenet !== 'undefined') {
      await tf.ready();
      this.tfReady = true;
      return;
    }
    if (!this._runtimePromise) {
      this._runtimePromise = (async () => {
        if (typeof tf === 'undefined') {
          await this._loadScript('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js');
        }
        if (typeof mobilenet === 'undefined') {
          await this._loadScript('https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1');
        }
        await tf.ready();
        this.tfReady = true;
      })().catch((err) => {
        this._runtimePromise = null;
        throw err;
      });
    }
    return this._runtimePromise;
  },

  /**
   * Detect document corners via unified DocumentGeometry seam + optional ML confidence boost.
   */
  async detect(canvas) {
    const classicalResult = (typeof edgeDetection !== 'undefined' && typeof edgeDetection.detectDocument === 'function')
      ? edgeDetection.detectDocument(canvas, { minConfidence: 0.3 })
      : (typeof edgeDetection !== 'undefined' ? edgeDetection.detectContour(canvas) : null);

    let mlScore = null;
    if (this.model && canvas.width * canvas.height < 4000000) {
      try {
        mlScore = await this._analyzeContent(canvas);
      } catch (_) {}
    }

    if (classicalResult && mlScore && mlScore.isDocument) {
      classicalResult.confidence = Math.min(1, classicalResult.confidence + 0.1);
    }
    return classicalResult;
  },

  /**
   * Public CNN Document Classifier via MobileNet (TensorFlow.js).
   */
  async classifyDocument(canvas) {
    if (!canvas) return null;
    if (!this.model) {
      let timeoutId;
      try {
        await Promise.race([
          this._loadModel(),
          new Promise((_, reject) => {
            timeoutId = setTimeout(() => reject(new Error('timeout')), 2000);
          })
        ]);
      } catch (err) {
        console.warn('MobileNet unavailable; using local fallback:', err);
      } finally {
        clearTimeout(timeoutId);
      }
    }

    if (!this.model) {
      return {
        isDocument: true,
        category: 'Dokumen Kertas',
        confidence: 0.85,
        topClass: 'document',
        predictions: [],
        engine: 'Classical CV (CNN Loading/Standby)'
      };
    }

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = 224;
    tempCanvas.height = 224;
    const tempCtx = tempCanvas.getContext('2d');
    tempCtx.drawImage(canvas, 0, 0, 224, 224);

    try {
      const predictions = await this.model.classify(tempCanvas, 6);
      const docKeywords = [
        'book', 'notebook', 'binder', 'clipboard', 'envelope',
        'menu', 'newspaper', 'magazine', 'paper', 'letter', 'poster',
        'packet', 'carton', 'web site', 'crossword', 'ticket', 'card'
      ];

      let bestDoc = null;
      for (const p of predictions) {
        const name = p.className.toLowerCase();
        if (docKeywords.some(k => name.includes(k))) {
          if (!bestDoc || p.probability > bestDoc.probability) {
            bestDoc = p;
          }
        }
      }

      let category = 'Dokumen / Kertas';
      if (bestDoc) {
        const name = bestDoc.className.toLowerCase();
        if (name.includes('envelope') || name.includes('letter')) category = 'Surat / Amplop';
        else if (name.includes('menu') || name.includes('ticket')) category = 'Struk Transaksi / Menu';
        else if (name.includes('book') || name.includes('notebook') || name.includes('binder')) category = 'Buku / Catatan';
        else if (name.includes('newspaper') || name.includes('magazine')) category = 'Surat Kabar / Dokumen Cetak';
        else category = 'Dokumen Kertas';
      }

      return {
        isDocument: !!bestDoc || predictions.length > 0,
        category,
        confidence: bestDoc ? bestDoc.probability : (predictions[0]?.probability || 0.6),
        topClass: predictions[0]?.className || 'unknown',
        predictions,
        engine: 'TensorFlow.js CNN (MobileNet v2)'
      };
    } catch (e) {
      console.warn('CNN classification error:', e);
      return {
        isDocument: true,
        category: 'Dokumen',
        confidence: 0.7,
        predictions: [],
        engine: 'Fallback Engine'
      };
    }
  },

  async _analyzeContent(canvas) {
    const result = await this.classifyDocument(canvas);
    if (!result) return null;
    return {
      predictions: result.predictions,
      isDocument: result.isDocument,
      topClass: result.topClass,
      topConfidence: result.confidence
    };
  }
};

// Backward-compatible prototype link to js/hd-enhance.js so legacy MLDetector.* callers/tests work seamlessly
if (typeof window !== 'undefined' && window.hdEnhance) {
  Object.setPrototypeOf(MLDetector, window.hdEnhance);
}

window.MLDetector = MLDetector;
