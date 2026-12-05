/**
 * canvas-viewport.js — Self-Contained Zoom, Pan, Inertia & Mobile Page-Swipe Module
 * Extracted from app.js to isolate touch/wheel/mouse gesture math behind one interface.
 */
const canvasViewport = {
  _host: null,

  init(host) {
    this._host = host;
    const wrapper = document.getElementById('canvasWrapper');
    if (!wrapper) return;

    const isInteractive = (e) => {
      const target = e.target;
      return target.closest('button') || target.closest('.nav-btn') || target.closest('.zoom-btn') ||
             target.closest('.camera-action-btn') || target.closest('.filter-action-btn') ||
             target.closest('.export-btn') || target.closest('.tool-action-btn') ||
             target.closest('.crop-action-btn') || target.closest('.crop-handle') ||
             target.closest('.toggle') || target.closest('select') || target.closest('input') ||
             target.closest('.flash-btn') || target.closest('.inpaint-toolbar') ||
             target.closest('#maskCanvas');
    };

    let velX = 0, velY = 0, inertiaId = null;
    let lastMoveX = 0, lastMoveY = 0, lastMoveTime = 0;
    let lastDist = 0;
    let swipeStartX = 0, swipeStartY = 0, swipeStartTime = 0, swipeEligible = false;

    const stopInertia = () => {
      if (inertiaId) { cancelAnimationFrame(inertiaId); inertiaId = null; }
    };

    const startInertia = () => {
      stopInertia();
      const step = () => {
        velX *= 0.92; velY *= 0.92;
        if (Math.abs(velX) < 0.5 && Math.abs(velY) < 0.5) return;
        host.state.panX += velX;
        host.state.panY += velY;
        this.updatePan();
        inertiaId = requestAnimationFrame(step);
      };
      inertiaId = requestAnimationFrame(step);
    };

    wrapper.addEventListener('wheel', (e) => {
      if (isInteractive(e) || host.state.isCropping) return;
      e.preventDefault();
      const factor = e.deltaY > 0 ? 0.9 : 1.1;
      this.setZoom(host.state.zoom * factor, e.clientX, e.clientY);
    }, { passive: false });

    wrapper.addEventListener('touchstart', (e) => {
      if (isInteractive(e) || host.state.isCropping) return;
      stopInertia();
      if (e.touches.length === 2) {
        lastDist = this.getTouchDistance(e.touches);
        host.state.isPanning = false;
        swipeEligible = false;
      } else if (e.touches.length === 1) {
        host.state.isPanning = true;
        host.state.panStartX = e.touches[0].clientX - host.state.panX;
        host.state.panStartY = e.touches[0].clientY - host.state.panY;
        lastMoveX = e.touches[0].clientX;
        lastMoveY = e.touches[0].clientY;
        lastMoveTime = performance.now();
        swipeStartX = lastMoveX;
        swipeStartY = lastMoveY;
        swipeStartTime = lastMoveTime;
        swipeEligible = host.state.zoom <= 1.05 && host.state.pages.length > 1;
      }
    }, { passive: true });

    wrapper.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2) {
        if (host.state.isCropping) return;
        e.preventDefault();
        const dist = this.getTouchDistance(e.touches);
        if (!lastDist || dist <= 0) { lastDist = dist || 1; return; }
        const mid = this.getTouchMidpoint(e.touches);
        this.setZoom(host.state.zoom * (dist / lastDist), mid.x, mid.y);
        lastDist = dist;
      } else if (e.touches.length === 1 && host.state.isPanning) {
        if (host.state.isCropping) return;
        e.preventDefault();
        const cx = e.touches[0].clientX;
        const cy = e.touches[0].clientY;
        host.state.panX = cx - host.state.panStartX;
        host.state.panY = cy - host.state.panStartY;
        velX = cx - lastMoveX;
        velY = cy - lastMoveY;
        lastMoveX = cx;
        lastMoveY = cy;
        lastMoveTime = performance.now();
        this.updatePan();
      }
    }, { passive: false });

    wrapper.addEventListener('touchend', (e) => {
      if (e.touches.length === 0 && host.state.isPanning) {
        host.state.isPanning = false;
        if (swipeEligible && host.state.zoom <= 1.05 && host.state.pages.length > 1 && !host.state.isCropping) {
          const touch = e.changedTouches?.[0];
          const dx = (touch ? touch.clientX : lastMoveX) - swipeStartX;
          const dy = (touch ? touch.clientY : lastMoveY) - swipeStartY;
          const dt = performance.now() - swipeStartTime;
          swipeEligible = false;
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && dt < 450) {
            const nextIdx = host.state.currentPageIndex + (dx < 0 ? 1 : -1);
            if (nextIdx >= 0 && nextIdx < host.state.pages.length) {
              host.goToPage(nextIdx);
              return;
            }
          }
        }
        swipeEligible = false;
        if (Math.abs(velX) > 1 || Math.abs(velY) > 1) startInertia();
      }
    });

    wrapper.addEventListener('touchcancel', () => { host.state.isPanning = false; });

    wrapper.addEventListener('mousedown', (e) => {
      if (isInteractive(e) || host.state.isCropping) return;
      stopInertia();
      host.state.isPanning = true;
      host.state.panStartX = e.clientX - host.state.panX;
      host.state.panStartY = e.clientY - host.state.panY;
      lastMoveX = e.clientX;
      lastMoveY = e.clientY;
      lastMoveTime = performance.now();
      velX = 0; velY = 0;
      wrapper.style.cursor = 'grabbing';
    });

    wrapper.addEventListener('mousemove', (e) => {
      if (!host.state.isPanning) return;
      const cx = e.clientX, cy = e.clientY;
      host.state.panX = cx - host.state.panStartX;
      host.state.panY = cy - host.state.panStartY;
      velX = cx - lastMoveX;
      velY = cy - lastMoveY;
      lastMoveX = cx;
      lastMoveY = cy;
      lastMoveTime = performance.now();
      this.updatePan();
    });

    wrapper.addEventListener('mouseup', () => {
      if (!host.state.isPanning) return;
      host.state.isPanning = false;
      wrapper.style.cursor = 'grab';
      if (Math.abs(velX) > 1 || Math.abs(velY) > 1) startInertia();
    });

    wrapper.addEventListener('mouseleave', () => {
      if (!host.state.isPanning) return;
      host.state.isPanning = false;
      wrapper.style.cursor = 'grab';
    });

    document.getElementById('zoomInBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setZoom(host.state.zoom + 0.2);
    });
    document.getElementById('zoomOutBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setZoom(host.state.zoom - 0.2);
    });
    document.getElementById('zoomResetBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.resetZoom();
      host.showToast(t('resetPosition'));
    });
  },

  setZoom(newZoom, centerX, centerY) {
    const host = this._host;
    if (!host) return;
    const canvas = document.getElementById('mainCanvas');
    const wrapper = document.getElementById('canvasWrapper');
    const oldZoom = host.state.zoom;

    host.state.zoom = Math.max(0.3, Math.min(newZoom, 5));
    if (host.state.zoom === 1) {
      host.state.panX = 0;
      host.state.panY = 0;
    } else if (centerX !== undefined && centerY !== undefined && wrapper) {
      const rect = wrapper.getBoundingClientRect();
      const offsetX = centerX - rect.left - rect.width / 2;
      const offsetY = centerY - rect.top - rect.height / 2;
      const ratio = host.state.zoom / oldZoom;
      host.state.panX = offsetX - (offsetX - host.state.panX) * ratio;
      host.state.panY = offsetY - (offsetY - host.state.panY) * ratio;
    }

    if (canvas) {
      canvas.style.transform = `translate(${host.state.panX}px, ${host.state.panY}px) scale(${host.state.zoom})`;
    }
    const levelEl = document.getElementById('zoomLevel');
    if (levelEl) levelEl.textContent = Math.round(host.state.zoom * 100) + '%';
  },

  updatePan() {
    const host = this._host;
    if (!host) return;
    const canvas = document.getElementById('mainCanvas');
    if (canvas) {
      canvas.style.transform = `translate(${host.state.panX}px, ${host.state.panY}px) scale(${host.state.zoom})`;
    }
  },

  resetZoom() {
    const host = this._host;
    if (!host) return;
    host.state.zoom = 1;
    host.state.panX = 0;
    host.state.panY = 0;
    const canvas = document.getElementById('mainCanvas');
    if (canvas) canvas.style.transform = 'translate(0px, 0px) scale(1)';
    const levelEl = document.getElementById('zoomLevel');
    if (levelEl) levelEl.textContent = '100%';
  },

  getTouchDistance(touches) {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  },

  getTouchMidpoint(touches) {
    return {
      x: (touches[0].clientX + touches[1].clientX) / 2,
      y: (touches[0].clientY + touches[1].clientY) / 2
    };
  }
};

window.canvasViewport = canvasViewport;
