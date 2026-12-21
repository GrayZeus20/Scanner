/**
 * session-store.js — Deep Session & Page Store Module
 * Owns page collection mutations, dirty tracking, per-page undo/redo stacks
 * (with 48 MB memory budget), and IndexedDB session persistence.
 */
const sessionStore = {
  _state: null,

  bind(state) {
    this._state = state;
    return this;
  },

  _s() {
    return this._state || window.app?.state;
  },

  currentPage() {
    const s = this._s();
    return s?.pages?.[s.currentPageIndex] || null;
  },

  pageUndoStack() {
    const page = this.currentPage();
    if (!page) return null;
    if (!page._undoStack) { page._undoStack = []; page._redoStack = []; }
    return page._undoStack;
  },

  pageRedoStack() {
    const page = this.currentPage();
    if (!page) return null;
    if (!page._undoStack) { page._undoStack = []; page._redoStack = []; }
    return page._redoStack;
  },

  /**
   * Roll back the last N captured pages cleanly (used by camera.cancel so camera.js
   * never mutates app.state.pages directly across the seam).
   */
  rollbackLastN(count) {
    const s = this._s();
    if (!s || !count || count <= 0) return 0;
    const removed = s.pages.splice(Math.max(0, s.pages.length - count), count).length;
    s.currentPageIndex = Math.min(s.currentPageIndex, Math.max(0, s.pages.length - 1));
    s.dirty = s.pages.length > 0;
    return removed;
  },

  saveUndoSnapshot(canvas) {
    const s = this._s();
    const page = this.currentPage();
    if (!s || !page || !page.originalImage) return false;

    const snapshot = {
      imageData: page.originalImage.src,
      bytes: Math.ceil(page.originalImage.src.length * 0.75),
      canvasWidth: canvas?.width || s.canvasWidth,
      canvasHeight: canvas?.height || s.canvasHeight,
      filters: JSON.parse(JSON.stringify(s.filters))
    };

    const undoStack = this.pageUndoStack();
    if (!undoStack) return false;
    undoStack.push(snapshot);
    if (undoStack.length > (s.maxUndoSteps || 15)) {
      undoStack.shift();
    }
    page._redoStack = [];
    this.trimUndoHistory();
    return true;
  },

  trimUndoHistory() {
    const s = this._s();
    if (!s) return;
    const maxBytes = typeof config !== 'undefined' ? config.MAX_UNDO_BYTES : (48 * 1024 * 1024);
    const allPages = s.pages || [];
    const history = () => allPages.flatMap((p) => (p._undoStack || []).concat(p._redoStack || []));
    const bytes = (snap) => snap.bytes || Math.ceil((snap.imageData?.length || 0) * 0.75);

    let snapshots = history();
    let totalBytes = snapshots.reduce((sum, snap) => sum + bytes(snap), 0);
    while (totalBytes > maxBytes && snapshots.length > 1) {
      let oldest = null;
      for (const p of allPages) {
        if (p._undoStack?.length) { oldest = p._undoStack.shift(); break; }
      }
      if (!oldest) {
        for (const p of allPages) {
          if (p._redoStack?.length) { oldest = p._redoStack.shift(); break; }
        }
      }
      if (!oldest) break;
      totalBytes -= bytes(oldest);
      snapshots = history();
    }
  },

  async persistCurrentSession({ name, pages } = {}) {
    const s = this._s();
    const src = pages || s?.pages || [];
    if (!src.length) return { ok: false, reason: 'empty', saved: null };

    const maxPages = typeof config !== 'undefined' ? config.MAX_SESSION_PAGES : 30;
    const sessionPages = src.map((p, i) => ({
      name: p.name || `page_${i + 1}.jpg`,
      image: p.originalImage?.src || p.image || p.pendingSrc || '',
      w: p.w || p.originalImage?.naturalWidth || 0,
      h: p.h || p.originalImage?.naturalHeight || 0,
      corners: Array.isArray(p.corners) && p.corners.length === 4
        ? p.corners.map((c) => ({ x: Math.round(c.x * 100) / 100, y: Math.round(c.y * 100) / 100 }))
        : null,
      confidence: p.confidence || 0
    }));
    if (sessionPages.length > maxPages) {
      return { ok: false, reason: 'full', saved: null };
    }

    let saved;
    if (s.activeSessionId) {
      saved = await storage.updateSession(s.activeSessionId, { pages: sessionPages });
    } else {
      saved = await storage.saveSession(name, sessionPages);
      s.activeSessionId = saved.id;
    }
    s.dirty = false;
    return { ok: true, saved };
  },

  sessionLabel() {
    const s = this._s();
    const found = (s?.sessionsCache || []).find(x => x.id === s?.activeSessionId);
    if (found) return found.name.replace(/[^\w\-]+/g, '_').slice(0, 40);
    return 'Sesi_' + Date.now().toString(36);
  }
};

window.sessionStore = sessionStore;
