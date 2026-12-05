/**
 * signature-overlay.js — Self-Contained Digital Signature & Watermark Module
 * Extracted from app.js so canvas drawing & watermark stamping live behind one narrow interface.
 */
const signatureOverlay = {
  _bound: false,
  _hasInk: false,
  _sigColor: '#0f172a',
  _wmColor: '#475569',
  _onApply: null,

  init({ onApply, getPageCanvas, onToast } = {}) {
    if (this._bound) return;
    const modal = document.getElementById('signatureModal');
    const pad = document.getElementById('signaturePadCanvas');
    if (!modal || !pad) return;
    this._bound = true;
    this._onApply = onApply;
    this._getPageCanvas = getPageCanvas;
    this._onToast = onToast || (() => {});

    const ctx = pad.getContext('2d');
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = this._sigColor;

    let drawing = false;
    let lastX = 0;
    let lastY = 0;

    const getCoords = (e) => {
      const rect = pad.getBoundingClientRect();
      const clientX = e.touches?.[0]?.clientX ?? e.clientX;
      const clientY = e.touches?.[0]?.clientY ?? e.clientY;
      const scaleX = pad.width / Math.max(1, rect.width);
      const scaleY = pad.height / Math.max(1, rect.height);
      return {
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY
      };
    };

    const startDraw = (e) => {
      e.preventDefault();
      drawing = true;
      this._hasInk = true;
      const { x, y } = getCoords(e);
      lastX = x;
      lastY = y;
      ctx.strokeStyle = this._sigColor;
      ctx.fillStyle = this._sigColor;
      ctx.beginPath();
      ctx.arc(x, y, 1.4, 0, Math.PI * 2);
      ctx.fill();
    };

    const moveDraw = (e) => {
      if (!drawing) return;
      e.preventDefault();
      const { x, y } = getCoords(e);
      ctx.strokeStyle = this._sigColor;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(lastX, lastY);
      ctx.lineTo(x, y);
      ctx.stroke();
      lastX = x;
      lastY = y;
    };

    const endDraw = () => { drawing = false; };

    pad.addEventListener('mousedown', startDraw);
    pad.addEventListener('mousemove', moveDraw);
    window.addEventListener('mouseup', endDraw);
    pad.addEventListener('touchstart', startDraw, { passive: false });
    pad.addEventListener('touchmove', moveDraw, { passive: false });
    window.addEventListener('touchend', endDraw);

    const tabSig = document.getElementById('tabSignatureBtn');
    const tabWm = document.getElementById('tabWatermarkBtn');
    const paneSig = document.getElementById('sigPaneSignature');
    const paneWm = document.getElementById('sigPaneWatermark');

    tabSig?.addEventListener('click', () => {
      tabSig.classList.add('active');
      tabWm?.classList.remove('active');
      paneSig?.classList.remove('hidden');
      paneWm?.classList.add('hidden');
    });
    tabWm?.addEventListener('click', () => {
      tabWm.classList.add('active');
      tabSig?.classList.remove('active');
      paneWm?.classList.remove('hidden');
      paneSig?.classList.add('hidden');
    });

    document.querySelectorAll('.sig-color-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.sig-color-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this._sigColor = btn.dataset.color || '#0f172a';
      });
    });

    document.querySelectorAll('.wm-color-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.wm-color-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this._wmColor = btn.dataset.color || '#475569';
      });
    });

    const wmOpacity = document.getElementById('watermarkOpacity');
    const wmOpacityVal = document.getElementById('watermarkOpacityVal');
    wmOpacity?.addEventListener('input', () => {
      if (wmOpacityVal) wmOpacityVal.textContent = wmOpacity.value + '%';
    });

    document.getElementById('clearSignatureBtn')?.addEventListener('click', () => this.clearPad());
    document.getElementById('applySignatureBtn')?.addEventListener('click', () => this.applySignature());
    document.getElementById('applyWatermarkBtn')?.addEventListener('click', () => this.applyWatermark());
    document.getElementById('closeSignatureModal')?.addEventListener('click', () => this.close());
    document.getElementById('signatureBackdrop')?.addEventListener('click', () => this.close());
  },

  clearPad() {
    const pad = document.getElementById('signaturePadCanvas');
    if (!pad) return;
    pad.getContext('2d').clearRect(0, 0, pad.width, pad.height);
    this._hasInk = false;
  },

  open() {
    const modal = document.getElementById('signatureModal');
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.removeAttribute('inert');
    window.lucide?.createIcons({ root: modal });
  },

  close() {
    const modal = document.getElementById('signatureModal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.setAttribute('inert', '');
  },

  async applySignature() {
    const pad = document.getElementById('signaturePadCanvas');
    if (!pad || !this._hasInk) {
      this._onToast?.(t('signatureEmpty'), 'warning');
      return;
    }
    const source = this._getPageCanvas?.();
    if (!source) return;

    const { width: cw, height: ch, drawBase } = source;
    const pos = document.getElementById('signaturePosition')?.value || 'br';
    const sigW = Math.round(cw * 0.28);
    const sigH = Math.round(sigW * (pad.height / pad.width));
    const margin = Math.max(16, Math.round(Math.min(cw, ch) * 0.04));

    let dx = cw - sigW - margin;
    let dy = ch - sigH - margin;
    if (pos === 'bl') dx = margin;
    else if (pos === 'bc') dx = Math.round((cw - sigW) / 2);
    else if (pos === 'cc') {
      dx = Math.round((cw - sigW) / 2);
      dy = Math.round((ch - sigH) / 2);
    }

    const baseCanvas = document.createElement('canvas');
    baseCanvas.width = cw;
    baseCanvas.height = ch;
    const bCtx = baseCanvas.getContext('2d');
    drawBase(bCtx, cw, ch);
    bCtx.drawImage(pad, 0, 0, pad.width, pad.height, dx, dy, sigW, sigH);

    const dataUrl = baseCanvas.toDataURL('image/png');
    baseCanvas.width = 0;
    baseCanvas.height = 0;

    await this._onApply?.(dataUrl, 'signatureApplied');
    this.close();
  },

  async applyWatermark() {
    const textInput = document.getElementById('watermarkTextInput');
    const wmText = (textInput?.value || '').trim();
    if (!wmText) {
      this._onToast?.(t('watermarkText'), 'warning');
      return;
    }
    const source = this._getPageCanvas?.();
    if (!source) return;

    const style = document.getElementById('watermarkStyle')?.value || 'tiled';
    const opacityPct = parseInt(document.getElementById('watermarkOpacity')?.value || '25', 10);
    const alpha = Math.max(0.05, Math.min(0.85, opacityPct / 100));
    const color = this._wmColor || '#475569';

    const { width: cw, height: ch, drawBase } = source;
    const baseCanvas = document.createElement('canvas');
    baseCanvas.width = cw;
    baseCanvas.height = ch;
    const bCtx = baseCanvas.getContext('2d');
    drawBase(bCtx, cw, ch);

    bCtx.save();
    bCtx.globalAlpha = alpha;
    bCtx.fillStyle = color;
    bCtx.strokeStyle = color;
    bCtx.textAlign = 'center';
    bCtx.textBaseline = 'middle';

    const diag = Math.hypot(cw, ch);
    if (style === 'tiled') {
      const fontSize = Math.max(14, Math.round(Math.min(cw, ch) * 0.045));
      bCtx.font = `700 ${fontSize}px sans-serif`;
      bCtx.translate(cw / 2, ch / 2);
      bCtx.rotate(-Math.PI / 6);
      const stepX = Math.max(fontSize * 6, Math.round(bCtx.measureText(wmText).width + fontSize * 3));
      const stepY = Math.max(fontSize * 3.5, Math.round(fontSize * 4));
      for (let y = -diag; y <= diag; y += stepY) {
        for (let x = -diag; x <= diag; x += stepX) {
          bCtx.fillText(wmText, x, y);
        }
      }
    } else if (style === 'single') {
      const fontSize = Math.max(24, Math.round(Math.min(cw, ch) * 0.09));
      bCtx.font = `800 ${fontSize}px sans-serif`;
      bCtx.translate(cw / 2, ch / 2);
      bCtx.rotate(-Math.PI / 6);
      bCtx.fillText(wmText, 0, 0);
    } else if (style === 'stamp') {
      const fontSize = Math.max(18, Math.round(Math.min(cw, ch) * 0.055));
      bCtx.font = `800 ${fontSize}px sans-serif`;
      bCtx.translate(cw / 2, ch / 2);
      bCtx.rotate(-Math.PI / 10);
      const tw = bCtx.measureText(wmText).width;
      const padX = fontSize * 0.8;
      const padY = fontSize * 0.6;
      bCtx.lineWidth = Math.max(3, Math.round(fontSize * 0.14));
      bCtx.strokeRect(-tw / 2 - padX, -fontSize / 2 - padY, tw + padX * 2, fontSize + padY * 2);
      bCtx.fillText(wmText, 0, 0);
    }
    bCtx.restore();

    const dataUrl = baseCanvas.toDataURL('image/png');
    baseCanvas.width = 0;
    baseCanvas.height = 0;

    await this._onApply?.(dataUrl, 'watermarkApplied');
    this.close();
  }
};

window.signatureOverlay = signatureOverlay;
