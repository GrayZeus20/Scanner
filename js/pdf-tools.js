/*
 * PDF Tools — local, on-device iLovePDF-style toolkit.
 * All files stay in the browser: pdf-lib (edit/organize) + pdf.js (render/extract) + jsPDF (encrypt/export).
 */
const PDF_TOOL_CDN = {
  pdfLib: 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js',
  pdfJs: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  pdfJsWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
};

function elById(id) {
  return document.getElementById(id);
}

function loadScriptOnce(url, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${url}"]`);
    if (existing && existing.dataset.loaded === '1') return resolve();
    let target = existing;
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('timeout'));
    }, timeoutMs);
    const done = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ok) resolve();
      else reject(new Error(url));
    };
    if (target) {
      target.addEventListener('load', () => done(true), { once: true });
      target.addEventListener('error', () => done(false), { once: true });
      return;
    }
    target = document.createElement('script');
    target.src = url;
    target.async = true;
    target.addEventListener('load', () => {
      target.dataset.loaded = '1';
      done(true);
    }, { once: true });
    target.addEventListener('error', () => {
      target.dataset.loadFailed = '1';
      done(false);
    }, { once: true });
    document.head.appendChild(target);
  });
}

async function ensurePdfLib() {
  if (window.PDFLib && window.PDFLib.PDFDocument) return window.PDFLib;
  try {
    await loadScriptOnce(PDF_TOOL_CDN.pdfLib);
  } catch (_) {
    throw new Error(t('pdfErrLib'));
  }
  if (!window.PDFLib || !window.PDFLib.PDFDocument) throw new Error(t('pdfErrLib'));
  return window.PDFLib;
}

async function ensurePdfJsLib() {
  if (!window.pdfjsLib) {
    try {
      await loadScriptOnce(PDF_TOOL_CDN.pdfJs);
    } catch (_) {
      throw new Error(t('pdfErrLib'));
    }
  }
  const lib = window.pdfjsLib;
  if (!lib) throw new Error(t('pdfErrLib'));
  if (lib.GlobalWorkerOptions && !lib.GlobalWorkerOptions.workerSrc) {
    lib.GlobalWorkerOptions.workerSrc = PDF_TOOL_CDN.pdfJsWorker;
  }
  return lib;
}

async function openPdfJs(bytes, password) {
  const lib = await ensurePdfJsLib();
  const data = bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes).slice();
  try {
    return await lib.getDocument({ data, password: password || undefined }).promise;
  } catch (err) {
    if (err && err.name === 'PasswordException') throw new Error(t('pdfErrPassword'));
    if (err && (err.name === 'InvalidPDFException' || err.name === 'FormatError')) throw new Error(t('pdfErrPdf'));
    throw err;
  }
}

async function loadLibDoc(file) {
  const { PDFDocument } = await ensurePdfLib();
  let bytes;
  try {
    bytes = await file.arrayBuffer();
  } catch (_) {
    throw new Error(t('pdfErrPdf'));
  }
  try {
    return await PDFDocument.load(bytes, { ignoreEncryption: true });
  } catch (_) {
    throw new Error(t('pdfErrPdf'));
  }
}

async function docToBlob(doc) {
  const bytes = await doc.save();
  return new Blob([bytes], { type: 'application/pdf' });
}

async function renderPageCanvas(pdf, pageNum, scale) {
  const page = await pdf.getPage(pageNum);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  page.cleanup();
  return canvas;
}

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error(t('pdfErrPdf')));
    }, mime, quality);
  });
}

function pdfBaseName(file) {
  const raw = (file && file.name ? file.name : 'dokumen').replace(/\.[^.]+$/, '');
  if (typeof pdfExport !== 'undefined' && pdfExport.sanitizeFilename) {
    return pdfExport.sanitizeFilename(raw, 'dokumen');
  }
  return raw.replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '_').slice(0, 80) || 'dokumen';
}

function escapeHtmlText(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

function parseFlatPages(str, max) {
  const out = [];
  for (const raw of String(str || '').split(',')) {
    const part = raw.trim();
    if (!part) continue;
    const m = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (m) {
      let a = Number(m[1]);
      let b = Number(m[2]);
      if (a > b) [a, b] = [b, a];
      if (a < 1 || b > max) throw new Error(t('pdfErrRange', max));
      for (let i = a; i <= b; i++) out.push(i);
    } else if (/^\d+$/.test(part)) {
      const n = Number(part);
      if (n < 1 || n > max) throw new Error(t('pdfErrRange', max));
      out.push(n);
    } else {
      throw new Error(t('pdfErrRange', max));
    }
  }
  return out;
}

function parseRangeGroups(str, max) {
  const groups = [];
  for (const raw of String(str || '').split(',')) {
    const part = raw.trim();
    if (!part) continue;
    const m = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (m) {
      let a = Number(m[1]);
      let b = Number(m[2]);
      if (a > b) [a, b] = [b, a];
      if (a < 1 || b > max) throw new Error(t('pdfErrRange', max));
      const pages = [];
      for (let i = a; i <= b; i++) pages.push(i);
      groups.push({ start: a, end: b, pages });
    } else if (/^\d+$/.test(part)) {
      const n = Number(part);
      if (n < 1 || n > max) throw new Error(t('pdfErrRange', max));
      groups.push({ start: n, end: n, pages: [n] });
    } else {
      throw new Error(t('pdfErrRange', max));
    }
  }
  return groups;
}

async function extractTextPages(pdf) {
  const result = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const rows = [];
    for (const item of content.items) {
      const text = String(item.str || '').trim();
      if (!text) continue;
      const x = item.transform ? item.transform[4] : 0;
      const y = item.transform ? item.transform[5] : 0;
      let row = null;
      for (const r of rows) {
        if (Math.abs(r.y - y) <= 3) { row = r; break; }
      }
      if (!row) {
        row = { y, items: [] };
        rows.push(row);
      }
      row.items.push({ x, text });
    }
    rows.sort((a, b) => b.y - a.y);
    const lines = rows
      .map((r) => r.items.sort((a, b) => a.x - b.x).map((it) => it.text).join(' ').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    result.push(lines);
    page.cleanup();
  }
  return result;
}

function diffLines(a, b) {
  const n = a.length;
  const m = b.length;
  if (n * m > 900000) {
    const out = [];
    const max = Math.max(n, m);
    for (let i = 0; i < max; i++) {
      if (a[i] === b[i]) continue;
      if (i < n) out.push({ op: '-', text: a[i] });
      if (i < m) out.push({ op: '+', text: b[i] });
    }
    return out;
  }
  const dp = [];
  for (let i = 0; i <= n; i++) dp.push(new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ op: ' ', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ op: '-', text: a[i] });
      i++;
    } else {
      out.push({ op: '+', text: b[j] });
      j++;
    }
  }
  while (i < n) out.push({ op: '-', text: a[i++] });
  while (j < m) out.push({ op: '+', text: b[j++] });
  return out;
}

async function fileToCanvas(file) {
  let source = null;
  if (typeof createImageBitmap === 'function') {
    try {
      source = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (_) {
      source = null;
    }
  }
  if (!source) {
    const url = URL.createObjectURL(file);
    try {
      source = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(t('pdfErrPdf')));
        img.src = url;
      });
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  const w = source.width || source.naturalWidth;
  const h = source.height || source.naturalHeight;
  if (!w || !h) throw new Error(t('pdfErrPdf'));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(source, 0, 0, w, h);
  if (typeof source.close === 'function') source.close();
  return canvas;
}

function rasterizeToCanvasList(pdf, maxDim, onProgress) {
  return async (idx) => {
    if (onProgress) onProgress(idx);
    const page = await pdf.getPage(idx + 1);
    const baseVp = page.getViewport({ scale: 1 });
    const longest = Math.max(baseVp.width, baseVp.height, 1);
    const scale = Math.min(3, maxDim / longest);
    return renderPageCanvas(pdf, idx + 1, scale);
  };
}

const pdfTools = {
  _initialized: false,
  _running: false,
  currentToolId: null,
  files: [],

  tools: [
    {
      id: 'merge',
      icon: 'combine',
      title: 'pdfMerge',
      desc: 'pdfMergeDesc',
      accept: 'application/pdf,.pdf',
      multiple: true,
      minFiles: 2,
      run: async ({ files, progress }) => {
        const { PDFDocument } = await ensurePdfLib();
        const out = await PDFDocument.create();
        let total = 0;
        for (let i = 0; i < files.length; i++) {
          progress(Math.round((i / files.length) * 80));
          const src = await loadLibDoc(files[i]);
          const copied = await out.copyPages(src, src.getPageIndices());
          copied.forEach((p) => out.addPage(p));
          total += copied.length;
        }
        progress(90);
        return {
          jobs: [{ name: `${pdfBaseName(files[0])}_gabung.pdf`, blob: await docToBlob(out) }],
          info: t('pdfInfoMerged', total)
        };
      }
    },
    {
      id: 'split',
      icon: 'scissors',
      title: 'pdfSplit',
      desc: 'pdfSplitDesc',
      accept: 'application/pdf,.pdf',
      multiple: false,
      options: [
        {
          name: 'mode', type: 'select', label: 'pdfOptSplitMode', value: 'ranges',
          choices: [['ranges', 'pdfOptSplitRanges'], ['each', 'pdfOptSplitEach']]
        },
        { name: 'pages', type: 'text', label: 'pdfOptPages', value: '1-2', placeholder: '1-3,5' }
      ],
      run: async ({ files, opts, progress }) => {
        const { PDFDocument } = await ensurePdfLib();
        const src = await loadLibDoc(files[0]);
        const total = src.getPageCount();
        const base = pdfBaseName(files[0]);
        let groups;
        if (opts.mode === 'each') {
          groups = [];
          for (let i = 1; i <= total; i++) groups.push({ start: i, end: i, pages: [i] });
        } else {
          groups = parseRangeGroups(opts.pages, total);
          if (!groups.length) throw new Error(t('pdfErrRange', total));
        }
        const jobs = [];
        for (let g = 0; g < groups.length; g++) {
          progress(Math.round((g / groups.length) * 90));
          const grp = groups[g];
          const out = await PDFDocument.create();
          const copied = await out.copyPages(src, grp.pages.map((n) => n - 1));
          copied.forEach((p) => out.addPage(p));
          const name = grp.start === grp.end
            ? `${base}_hal_${grp.start}.pdf`
            : `${base}_${grp.start}-${grp.end}.pdf`;
          jobs.push({ name, blob: await docToBlob(out) });
        }
        return { jobs, info: t('pdfInfoSplit', jobs.length) };
      }
    },
    {
      id: 'rotate',
      icon: 'rotate-cw',
      title: 'pdfRotate',
      desc: 'pdfRotateDesc',
      accept: 'application/pdf,.pdf',
      multiple: false,
      options: [
        {
          name: 'angle', type: 'select', label: 'pdfOptAngle', value: '90',
          choices: [['90', '90°'], ['180', '180°'], ['270', '270°']]
        },
        { name: 'pages', type: 'text', label: 'pdfOptPagesOptional', value: '', placeholder: '1-3,5' }
      ],
      run: async ({ files, opts }) => {
        const { degrees } = await ensurePdfLib();
        const doc = await loadLibDoc(files[0]);
        const total = doc.getPageCount();
        const angle = Number(opts.angle) || 90;
        const pagesText = String(opts.pages || '').trim();
        const targets = pagesText ? new Set(parseFlatPages(pagesText, total)) : null;
        doc.getPages().forEach((page, idx) => {
          if (targets && !targets.has(idx + 1)) return;
          const cur = (page.getRotation() && page.getRotation().angle) || 0;
          page.setRotation(degrees((((cur + angle) % 360) + 360) % 360));
        });
        return {
          jobs: [{ name: `${pdfBaseName(files[0])}_putar.pdf`, blob: await docToBlob(doc) }],
          info: t('pdfInfoPages', targets ? targets.size : total)
        };
      }
    },
    {
      id: 'organize',
      icon: 'list-ordered',
      title: 'pdfOrganize',
      desc: 'pdfOrganizeDesc',
      accept: 'application/pdf,.pdf',
      multiple: false,
      options: [
        { name: 'order', type: 'text', label: 'pdfOptOrder', value: '', placeholder: '3,1,2' },
        { name: 'remove', type: 'text', label: 'pdfOptRemove', value: '', placeholder: '2,4' }
      ],
      run: async ({ files, opts }) => {
        const { PDFDocument } = await ensurePdfLib();
        const src = await loadLibDoc(files[0]);
        const total = src.getPageCount();
        const orderText = String(opts.order || '').trim();
        let order = orderText
          ? parseFlatPages(orderText, total)
          : Array.from({ length: total }, (_, i) => i + 1);
        const removeText = String(opts.remove || '').trim();
        const remove = new Set(removeText ? parseFlatPages(removeText, total) : []);
        order = order.filter((n) => !remove.has(n));
        if (!order.length) throw new Error(t('pdfErrRange', total));
        const out = await PDFDocument.create();
        const copied = await out.copyPages(src, order.map((n) => n - 1));
        copied.forEach((p) => out.addPage(p));
        return {
          jobs: [{ name: `${pdfBaseName(files[0])}_susun.pdf`, blob: await docToBlob(out) }],
          info: t('pdfInfoKept', order.length)
        };
      }
    },
    {
      id: 'pagenum',
      icon: 'hash',
      title: 'pdfPageNum',
      desc: 'pdfPageNumDesc',
      accept: 'application/pdf,.pdf',
      multiple: false,
      options: [
        {
          name: 'position', type: 'select', label: 'pdfOptPosition', value: 'bc',
          choices: [['tl', 'posTL'], ['tc', 'posTC'], ['tr', 'posTR'], ['bl', 'posBL'], ['bc', 'posBC'], ['br', 'posBR']]
        },
        {
          name: 'format', type: 'select', label: 'pdfOptFormat', value: 'n_of_N',
          choices: [['n', 'fmtN'], ['n_of_N', 'fmtNofN'], ['page_n_of_N', 'fmtPageNofN']]
        },
        { name: 'start', type: 'number', label: 'pdfOptStart', value: '1' },
        {
          name: 'fontSize', type: 'select', label: 'pdfOptFontSize', value: '12',
          choices: [['10', '10 pt'], ['12', '12 pt'], ['14', '14 pt'], ['16', '16 pt']]
        }
      ],
      run: async ({ files, opts }) => {
        const { PDFDocument, StandardFonts, rgb } = await ensurePdfLib();
        const doc = await loadLibDoc(files[0]);
        const font = await doc.embedFont(StandardFonts.Helvetica);
        const pages = doc.getPages();
        const total = pages.length;
        const start = Math.max(0, parseInt(opts.start, 10) || 1);
        const size = Number(opts.fontSize) || 12;
        const margin = 24;
        const pageWord = document.documentElement.lang === 'en' ? 'Page' : 'Halaman';
        pages.forEach((page, idx) => {
          const num = start + idx;
          let label;
          if (opts.format === 'n') label = String(num);
          else if (opts.format === 'n_of_N') label = `${num}/${total}`;
          else label = `${pageWord} ${num} ${document.documentElement.lang === 'en' ? 'of' : 'dari'} ${total}`;
          const sizeObj = page.getSize();
          const tw = font.widthOfTextAtSize(label, size);
          const pos = opts.position || 'bc';
          const vertical = pos.charAt(0);
          const horizontal = pos.charAt(1);
          const x = horizontal === 'l' ? margin : horizontal === 'r' ? sizeObj.width - margin - tw : (sizeObj.width - tw) / 2;
          const y = vertical === 't' ? sizeObj.height - margin - size : margin;
          page.drawText(label, { x, y, size, font, color: rgb(0.15, 0.2, 0.3) });
        });
        return {
          jobs: [{ name: `${pdfBaseName(files[0])}_nomor.pdf`, blob: await docToBlob(doc) }],
          info: t('pdfInfoPages', total)
        };
      }
    },
    {
      id: 'watermark',
      icon: 'stamp',
      title: 'pdfWatermark',
      desc: 'pdfWatermarkDesc',
      accept: 'application/pdf,.pdf',
      multiple: false,
      options: [
        { name: 'text', type: 'text', label: 'pdfOptText', value: 'SALINAN RESMI', placeholder: 'SALINAN RESMI', maxlength: 60 },
        {
          name: 'style', type: 'select', label: 'pdfOptStyle', value: 'tiled',
          choices: [['tiled', 'pdfOptTiled'], ['single', 'pdfOptSingle']]
        },
        { name: 'opacity', type: 'range', label: 'pdfOptOpacity', value: 25, min: 5, max: 60, suffix: '%' },
        {
          name: 'color', type: 'select', label: 'pdfOptColor', value: 'gray',
          choices: [['gray', 'pdfOptColorGray'], ['red', 'pdfOptColorRed'], ['blue', 'pdfOptColorBlue']]
        },
        { name: 'size', type: 'range', label: 'pdfOptSize', value: 48, min: 20, max: 90, suffix: ' pt' }
      ],
      run: async ({ files, opts }) => {
        const { degrees, StandardFonts, rgb } = await ensurePdfLib();
        const doc = await loadLibDoc(files[0]);
        const txt = String(opts.text || '').trim();
        if (!txt) throw new Error(t('pdfErrTextRequired'));
        const font = await doc.embedFont(StandardFonts.HelveticaBold);
        const size = Number(opts.size) || 48;
        const opacity = Math.max(0.05, Math.min(0.6, (Number(opts.opacity) || 25) / 100));
        const colorMap = {
          gray: [0.45, 0.5, 0.55],
          red: [0.85, 0.15, 0.15],
          blue: [0.1, 0.35, 0.85]
        };
        const c = colorMap[opts.color] || colorMap.gray;
        const color = rgb(c[0], c[1], c[2]);
        const pages = doc.getPages();
        pages.forEach((page) => {
          const sizeObj = page.getSize();
          const width = sizeObj.width;
          const height = sizeObj.height;
          const tw = font.widthOfTextAtSize(txt, size);
          const rad = Math.PI / 4;
          if (opts.style === 'single') {
            const x = width / 2 - (tw / 2) * Math.cos(rad);
            const y = height / 2 - (tw / 2) * Math.sin(rad);
            page.drawText(txt, { x, y, size, font, color, opacity, rotate: degrees(45) });
            return;
          }
          let stepX = Math.max(200, tw + 40);
          let stepY = Math.max(120, size * 2.4);
          const cells = (width / stepX + 2) * (height / stepY + 2);
          if (cells > 300) {
            const k = Math.sqrt(cells / 300);
            stepX *= k;
            stepY *= k;
          }
          for (let y = 0; y < height + stepY; y += stepY) {
            for (let x = -tw; x < width + stepX; x += stepX) {
              page.drawText(txt, { x, y, size, font, color, opacity, rotate: degrees(45) });
            }
          }
        });
        return {
          jobs: [{ name: `${pdfBaseName(files[0])}_watermark.pdf`, blob: await docToBlob(doc) }],
          info: t('pdfInfoPages', pages.length)
        };
      }
    },
    {
      id: 'compress',
      icon: 'minimize-2',
      title: 'pdfCompress',
      desc: 'pdfCompressDesc',
      accept: 'application/pdf,.pdf',
      multiple: false,
      options: [
        { name: 'quality', type: 'range', label: 'pdfOptQuality', value: 60, min: 20, max: 95, suffix: '%' },
        {
          name: 'maxDim', type: 'select', label: 'pdfOptMaxDim', value: '1600',
          choices: [['1200', '1200 px'], ['1600', '1600 px'], ['2000', '2000 px'], ['2400', '2400 px']]
        }
      ],
      run: async ({ files, opts, progress }) => {
        const pdf = await openPdfJs(await files[0].arrayBuffer());
        try {
          const total = pdf.numPages;
          const maxDim = Number(opts.maxDim) || 1600;
          const quality = (Number(opts.quality) || 60) / 100;
          const renderPage = rasterizeToCanvasList(pdf, maxDim, (idx) => {
            progress(Math.round((idx / total) * 90));
          });
          const blob = await pdfExport.toPdfBlobFromPages(total, renderPage, quality, {
            searchable: false,
            noMargin: false
          });
          return {
            jobs: [{ name: `${pdfBaseName(files[0])}_kompres.pdf`, blob }],
            info: t('pdfInfoCompress', pdfExport.formatBytes(files[0].size), pdfExport.formatBytes(blob.size))
          };
        } finally {
          try { await pdf.destroy(); } catch (_) {}
        }
      }
    },
    {
      id: 'unlock',
      icon: 'lock-open',
      title: 'pdfUnlock',
      desc: 'pdfUnlockDesc',
      accept: 'application/pdf,.pdf',
      multiple: false,
      options: [
        { name: 'password', type: 'password', label: 'pdfOptPasswordHint', value: '', placeholder: '••••••' }
      ],
      run: async ({ files, opts, progress }) => {
        let pdf;
        try {
          pdf = await openPdfJs(await files[0].arrayBuffer(), opts.password);
        } catch (err) {
          throw new Error(err && err.message ? err.message : t('pdfErrPassword'));
        }
        try {
          const total = pdf.numPages;
          const renderPage = rasterizeToCanvasList(pdf, 2000, (idx) => {
            progress(Math.round((idx / total) * 90));
          });
          const blob = await pdfExport.toPdfBlobFromPages(total, renderPage, 0.85, {
            searchable: false,
            noMargin: false
          });
          return {
            jobs: [{ name: `${pdfBaseName(files[0])}_terbuka.pdf`, blob }],
            info: t('pdfInfoPages', total)
          };
        } finally {
          try { await pdf.destroy(); } catch (_) {}
        }
      }
    },
    {
      id: 'protect',
      icon: 'lock',
      title: 'pdfProtect',
      desc: 'pdfProtectDesc',
      accept: 'application/pdf,.pdf',
      multiple: false,
      options: [
        { name: 'password', type: 'password', label: 'pdfOptPassword', value: '', placeholder: '••••••', required: true }
      ],
      run: async ({ files, opts, progress }) => {
        const pw = String(opts.password || '');
        if (!pw) throw new Error(t('pdfErrPasswordRequired'));
        const pdf = await openPdfJs(await files[0].arrayBuffer());
        try {
          const total = pdf.numPages;
          const jsPDF = await pdfExport.ensureJsPdf();
          let out = null;
          for (let i = 1; i <= total; i++) {
            progress(Math.round(((i - 1) / total) * 90));
            const page = await pdf.getPage(i);
            const baseVp = page.getViewport({ scale: 1 });
            const scale = Math.min(2.5, 1600 / Math.max(baseVp.width, baseVp.height, 1));
            const canvas = await renderPageCanvas(pdf, i, scale);
            const imgData = pdfExport._prepareCanvas(canvas, 0.85);
            const orientation = canvas.width > canvas.height ? 'l' : 'p';
            if (!out) {
              out = new jsPDF({
                unit: 'mm',
                format: 'a4',
                orientation,
                encryption: {
                  userPassword: pw,
                  ownerPassword: pw,
                  userPermissions: ['print', 'copy']
                }
              });
            } else {
              out.addPage('a4', orientation);
            }
            const pageW = out.internal.pageSize.getWidth();
            const pageH = out.internal.pageSize.getHeight();
            const ratio = canvas.width / canvas.height;
            let w = pageW;
            let h = w / ratio;
            if (h > pageH) {
              h = pageH;
              w = h * ratio;
            }
            const x = (pageW - w) / 2;
            const y = (pageH - h) / 2;
            out.addImage(imgData, 'JPEG', x, y, w, h);
            canvas.width = 0;
            canvas.height = 0;
          }
          progress(95);
          const blob = out.output('blob');
          return {
            jobs: [{ name: `${pdfBaseName(files[0])}_terkunci.pdf`, blob }],
            info: t('pdfInfoPages', total)
          };
        } finally {
          try { await pdf.destroy(); } catch (_) {}
        }
      }
    },
    {
      id: 'pdf2jpg',
      icon: 'image',
      title: 'pdfToJpg',
      desc: 'pdfToJpgDesc',
      accept: 'application/pdf,.pdf',
      multiple: false,
      options: [
        {
          name: 'scale', type: 'select', label: 'pdfOptScale', value: '2',
          choices: [['1.5', '1.5x'], ['2', '2x'], ['3', '3x']]
        },
        { name: 'quality', type: 'range', label: 'pdfOptQuality', value: 85, min: 50, max: 95, suffix: '%' }
      ],
      run: async ({ files, opts, progress }) => {
        const pdf = await openPdfJs(await files[0].arrayBuffer());
        try {
          const total = pdf.numPages;
          const base = pdfBaseName(files[0]);
          const scale = Number(opts.scale) || 2;
          const quality = (Number(opts.quality) || 85) / 100;
          const jobs = [];
          for (let i = 1; i <= total; i++) {
            progress(Math.round(((i - 1) / total) * 90));
            const canvas = await renderPageCanvas(pdf, i, scale);
            const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
            canvas.width = 0;
            canvas.height = 0;
            jobs.push({ name: `${base}_hal_${i}.jpg`, blob });
          }
          return { jobs, info: t('pdfInfoPages', total) };
        } finally {
          try { await pdf.destroy(); } catch (_) {}
        }
      }
    },
    {
      id: 'img2pdf',
      icon: 'file-image',
      title: 'imgToPdf',
      desc: 'imgToPdfDesc',
      accept: 'image/*',
      multiple: true,
      minFiles: 1,
      options: [
        { name: 'quality', type: 'range', label: 'pdfOptQuality', value: 85, min: 40, max: 100, suffix: '%' }
      ],
      run: async ({ files, opts, progress }) => {
        const quality = (Number(opts.quality) || 85) / 100;
        const canvases = [];
        for (let i = 0; i < files.length; i++) {
          progress(Math.round((i / files.length) * 60));
          canvases.push(await fileToCanvas(files[i]));
        }
        progress(70);
        let blob;
        try {
          blob = await pdfExport.toPdfBlob(canvases, quality, { searchable: false, noMargin: false });
        } finally {
          canvases.forEach((c) => {
            c.width = 0;
            c.height = 0;
          });
        }
        return {
          jobs: [{ name: `${pdfBaseName(files[0])}_gambar.pdf`, blob }],
          info: t('pdfInfoPages', files.length)
        };
      }
    },
    {
      id: 'pdf2word',
      icon: 'file-text',
      title: 'pdfToWord',
      desc: 'pdfToWordDesc',
      accept: 'application/pdf,.pdf',
      multiple: false,
      run: async ({ files, progress }) => {
        progress(20);
        const pdf = await openPdfJs(await files[0].arrayBuffer());
        try {
          const lines = await extractTextPages(pdf);
          progress(70);
          const base = pdfBaseName(files[0]);
          const body = lines
            .map((pageLines) => pageLines
              .map((line) => `<p style="margin:0 0 6pt 0;font-family:Calibri,Arial,sans-serif;font-size:11pt;">${escapeHtmlText(line)}</p>`)
              .join(''))
            .join('<br clear="all" style="page-break-before:always" />');
          const html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>'
            + escapeHtmlText(base)
            + '</title></head><body>'
            + body
            + '</body></html>';
          const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
          const words = lines.flat().join(' ').split(/\s+/).filter(Boolean).length;
          return {
            jobs: [{ name: `${base}.doc`, blob }],
            info: `${t('pdfInfoPages', pdf.numPages)} · ${t('pdfWordCount', words)}`
          };
        } finally {
          try { await pdf.destroy(); } catch (_) {}
        }
      }
    },
    {
      id: 'pdf2md',
      icon: 'file-code',
      title: 'pdfToMd',
      desc: 'pdfToMdDesc',
      accept: 'application/pdf,.pdf',
      multiple: false,
      run: async ({ files, progress }) => {
        progress(20);
        const pdf = await openPdfJs(await files[0].arrayBuffer());
        try {
          const lines = await extractTextPages(pdf);
          progress(70);
          const mdPages = lines.map((pageLines) => {
            const parts = [];
            for (const rawLine of pageLines) {
              const line = rawLine.trim();
              if (!line) continue;
              const isBullet = /^[-•*]\s+/.test(line);
              const isAllCaps = line === line.toUpperCase() && /[A-Z]/.test(line) && line.length <= 80 && !/[.!?]$/.test(line);
              const isHeading = isAllCaps || (/^(BAB|BAGIAN|CHAPTER|SECTION)\b/i.test(line) && line.length <= 80);
              if (isBullet) parts.push('- ' + line.replace(/^[-•*]\s+/, ''));
              else if (isHeading) parts.push('## ' + line);
              else parts.push(line);
            }
            return parts.join('\n\n');
          });
          const md = mdPages.map((p, i) => `<!-- Page ${i + 1} -->\n\n${p}`).join('\n\n---\n\n') + '\n';
          const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
          return {
            jobs: [{ name: `${pdfBaseName(files[0])}.md`, blob }],
            info: t('pdfInfoPages', pdf.numPages)
          };
        } finally {
          try { await pdf.destroy(); } catch (_) {}
        }
      }
    },
    {
      id: 'compare',
      icon: 'git-compare',
      title: 'pdfCompare',
      desc: 'pdfCompareDesc',
      accept: 'application/pdf,.pdf',
      multiple: true,
      minFiles: 2,
      exactFiles: 2,
      options: [],
      run: async ({ files, progress }) => {
        progress(15);
        const pdfA = await openPdfJs(await files[0].arrayBuffer());
        let flatA;
        try {
          flatA = (await extractTextPages(pdfA)).flat();
        } finally {
          try { await pdfA.destroy(); } catch (_) {}
        }
        progress(45);
        const pdfB = await openPdfJs(await files[1].arrayBuffer());
        let flatB;
        try {
          flatB = (await extractTextPages(pdfB)).flat();
        } finally {
          try { await pdfB.destroy(); } catch (_) {}
        }
        progress(80);
        const diffs = diffLines(flatA, flatB);
        let added = 0;
        let removed = 0;
        for (const d of diffs) {
          if (d.op === '+') added++;
          else if (d.op === '-') removed++;
        }
        const info = t('pdfInfoCompare', added, removed);
        if (added === 0 && removed === 0) {
          return { info, text: t('pdfCompareIdentical'), jobs: [] };
        }
        const changes = diffs.filter((d) => d.op !== ' ');
        const maxShow = 400;
        const shown = changes.slice(0, maxShow).map((d) => `${d.op} ${d.text}`).join('\n');
        const extra = changes.length > maxShow ? `\n${t('pdfInfoTruncated', changes.length - maxShow)}` : '';
        return { info, text: `${shown}${extra}`, jobs: [] };
      }
    }
  ],

  getTool(id) {
    return this.tools.find((tool) => tool.id === id) || null;
  },

  init() {
    if (this._initialized) return;
    this._initialized = true;

    const btn = elById('pdfToolsBtn');
    if (btn) {
      btn.addEventListener('click', () => {
        this.resetToHome();
        app.toggleSheet('pdfToolsSheet', true);
        window.lucide?.createIcons({ root: elById('pdfToolsSheet') });
      });
    }
    elById('closePdfToolsSheet')?.addEventListener('click', () => app.toggleSheet('pdfToolsSheet', false));
    elById('pdfToolBack')?.addEventListener('click', () => this.resetToHome());

    const fileInput = elById('pdfToolFile');
    fileInput?.addEventListener('change', () => {
      const list = Array.from(fileInput.files || []);
      fileInput.value = '';
      if (list.length) this.setFiles(list);
    });

    const drop = elById('pdfToolDrop');
    if (drop) {
      ['dragover', 'dragenter'].forEach((ev) => drop.addEventListener(ev, (e) => {
        e.preventDefault();
        drop.classList.add('drag');
      }));
      ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => {
        e.preventDefault();
        drop.classList.remove('drag');
      }));
      drop.addEventListener('drop', (e) => {
        const list = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
        if (list.length) this.setFiles(list);
      });
    }

    elById('pdfToolRun')?.addEventListener('click', () => this.runCurrent());
    elById('pdfToolClear')?.addEventListener('click', () => {
      this.files = [];
      this.renderFileList();
      this.clearOutput();
    });

    this.renderGrid();
  },

  resetToHome() {
    this.currentToolId = null;
    this.files = [];
    this.renderGrid();
    elById('pdfToolsHome')?.classList.remove('hidden');
    elById('pdfToolWork')?.classList.add('hidden');
    elById('pdfToolResult') && (elById('pdfToolResult').innerHTML = '');
    elById('pdfToolProgress')?.classList.add('hidden');
    if (elById('pdfToolStatus')) elById('pdfToolStatus').textContent = '';
  },

  renderGrid() {
    const grid = elById('pdfToolsGrid');
    if (!grid) return;
    grid.innerHTML = '';
    this.tools.forEach((tool) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pdf-tool-card';
      btn.dataset.tool = tool.id;
      btn.innerHTML = `<i data-lucide="${tool.icon}" aria-hidden="true"></i><strong></strong><small></small>`;
      btn.querySelector('strong').textContent = t(tool.title);
      btn.querySelector('small').textContent = t(tool.desc);
      btn.addEventListener('click', () => this.openTool(tool.id));
      grid.appendChild(btn);
    });
    window.lucide?.createIcons({ root: grid });
  },

  openTool(id) {
    const tool = this.getTool(id);
    if (!tool) return;
    this.currentToolId = id;
    this.files = [];
    elById('pdfToolsHome')?.classList.add('hidden');
    elById('pdfToolWork')?.classList.remove('hidden');
    elById('pdfToolTitle').textContent = t(tool.title);
    elById('pdfToolDesc').textContent = t(tool.desc);
    this.renderOptions(tool);
    const input = elById('pdfToolFile');
    input.value = '';
    input.accept = tool.accept || 'application/pdf,.pdf';
    input.multiple = tool.multiple === true;
    elById('pdfToolDropText').textContent = tool.multiple === true ? t('pdfToolPickFiles') : t('pdfToolPickFile');
    elById('pdfToolFileList').innerHTML = '';
    this.clearOutput();
    this.updateRunState();
  },

  renderOptions(tool) {
    const box = elById('pdfToolOptions');
    if (!box) return;
    box.innerHTML = '';
    (tool.options || []).forEach((opt) => {
      const row = document.createElement('div');
      row.className = 'pdf-opt-row';
      const label = document.createElement('label');
      label.setAttribute('for', `pdfOpt_${opt.name}`);
      label.textContent = t(opt.label);
      row.appendChild(label);
      if (opt.type === 'select') {
        const sel = document.createElement('select');
        sel.id = `pdfOpt_${opt.name}`;
        sel.className = 'lang-select';
        sel.dataset.opt = opt.name;
        opt.choices.forEach(([value, labelKey]) => {
          const o = document.createElement('option');
          o.value = value;
          o.textContent = t(labelKey);
          sel.appendChild(o);
        });
        sel.value = String(opt.value);
        row.appendChild(sel);
      } else if (opt.type === 'range') {
        const wrap = document.createElement('div');
        wrap.className = 'pdf-range-wrap';
        const input = document.createElement('input');
        input.type = 'range';
        input.id = `pdfOpt_${opt.name}`;
        input.className = 'filter-slider';
        input.min = String(opt.min);
        input.max = String(opt.max);
        input.value = String(opt.value);
        input.dataset.opt = opt.name;
        const val = document.createElement('span');
        val.className = 'filter-val';
        val.textContent = opt.value + (opt.suffix || '');
        input.addEventListener('input', () => {
          val.textContent = input.value + (opt.suffix || '');
        });
        wrap.appendChild(input);
        wrap.appendChild(val);
        row.appendChild(wrap);
      } else {
        const input = document.createElement('input');
        input.type = opt.type === 'password' ? 'password' : opt.type === 'number' ? 'number' : 'text';
        input.id = `pdfOpt_${opt.name}`;
        input.className = 'wm-input';
        input.value = opt.value == null ? '' : String(opt.value);
        input.placeholder = opt.placeholder ? t(opt.placeholder) : '';
        input.dataset.opt = opt.name;
        if (opt.maxlength) input.maxLength = opt.maxlength;
        if (input.type === 'number') input.min = '0';
        row.appendChild(input);
      }
      box.appendChild(row);
    });
  },

  readOptions() {
    const out = {};
    const box = elById('pdfToolOptions');
    if (!box) return out;
    box.querySelectorAll('[data-opt]').forEach((el) => {
      const name = el.dataset.opt;
      out[name] = (el.type === 'range' || el.type === 'number') ? Number(el.value) : el.value;
    });
    return out;
  },

  setFiles(list) {
    const tool = this.getTool(this.currentToolId);
    if (!tool) return;
    let files = Array.from(list || []);
    if (tool.multiple !== true) files = files.slice(0, 1);
    this.files = files;
    this.renderFileList();
    this.clearOutput();
    this.updateRunState();
  },

  renderFileList() {
    const box = elById('pdfToolFileList');
    if (!box) return;
    box.innerHTML = '';
    this.files.forEach((file, idx) => {
      const chip = document.createElement('div');
      chip.className = 'pdf-file-chip';
      const name = document.createElement('span');
      name.className = 'pdf-file-name';
      name.textContent = file.name;
      const size = document.createElement('span');
      size.className = 'pdf-file-size';
      const sz = typeof pdfExport !== 'undefined' && pdfExport.formatBytes
        ? pdfExport.formatBytes(file.size)
        : `${Math.round(file.size / 1024)} KB`;
      size.textContent = sz;
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'pdf-file-remove';
      rm.setAttribute('aria-label', t('cancel'));
      rm.innerHTML = '<i data-lucide="x" aria-hidden="true"></i>';
      rm.addEventListener('click', () => {
        this.files.splice(idx, 1);
        this.renderFileList();
        this.clearOutput();
        this.updateRunState();
      });
      chip.appendChild(name);
      chip.appendChild(size);
      chip.appendChild(rm);
      box.appendChild(chip);
    });
    window.lucide?.createIcons({ root: box });
  },

  updateRunState() {
    const tool = this.getTool(this.currentToolId);
    const btn = elById('pdfToolRun');
    if (!tool || !btn) return;
    const min = tool.minFiles || 1;
    btn.disabled = this._running || this.files.length < min;
  },

  clearOutput() {
    const result = elById('pdfToolResult');
    if (result) {
      result.innerHTML = '';
      result.classList.add('hidden');
    }
    const prog = elById('pdfToolProgress');
    if (prog) prog.classList.add('hidden');
    const status = elById('pdfToolStatus');
    if (status) {
      status.textContent = '';
      status.classList.remove('error');
    }
  },

  setStatus(text, kind) {
    const status = elById('pdfToolStatus');
    if (!status) return;
    status.textContent = text || '';
    status.classList.toggle('error', kind === 'error');
  },

  showProgress(pct, label) {
    const prog = elById('pdfToolProgress');
    const fill = elById('pdfToolProgressFill');
    const text = elById('pdfToolProgressText');
    if (!prog) return;
    prog.classList.remove('hidden');
    const value = Math.max(0, Math.min(100, Math.round(pct || 0)));
    if (fill) fill.style.width = `${value}%`;
    if (text) text.textContent = `${value}%${label ? ' · ' + label : ''}`;
  },

  validate(tool) {
    const min = tool.minFiles || 1;
    if (this.files.length < min) {
      return min > 1 ? t('pdfToolNeedFiles', min) : t('pdfToolPickFileFirst');
    }
    if (tool.exactFiles && this.files.length !== tool.exactFiles) {
      return tool.exactFiles === 2 ? t('pdfErrTwoFiles') : t('pdfErrOneFile');
    }
    return '';
  },

  async runCurrent() {
    const tool = this.getTool(this.currentToolId);
    if (!tool || this._running) return;
    const err = this.validate(tool);
    if (err) {
      this.setStatus(err, 'error');
      return;
    }
    this._running = true;
    this.clearOutput();
    const runBtn = elById('pdfToolRun');
    if (runBtn) {
      runBtn.disabled = true;
      runBtn.textContent = t('pdfToolRunning');
    }
    this.showProgress(0);
    try {
      const result = await tool.run({
        files: this.files,
        opts: this.readOptions(),
        progress: (pct, label) => this.showProgress(pct, label)
      });
      this.showProgress(100);
      this.renderResult(result || {});
      setTimeout(() => elById('pdfToolProgress')?.classList.add('hidden'), 500);
    } catch (e) {
      console.warn('[pdfTools]', e);
      this.setStatus((e && e.message) || t('error'), 'error');
      elById('pdfToolProgress')?.classList.add('hidden');
    } finally {
      this._running = false;
      if (runBtn) {
        runBtn.disabled = false;
        runBtn.textContent = t('pdfToolRun');
      }
      this.updateRunState();
    }
  },

  renderResult(result) {
    const box = elById('pdfToolResult');
    if (!box) return;
    box.innerHTML = '';
    box.classList.remove('hidden');

    if (result.info) {
      const info = document.createElement('div');
      info.className = 'pdf-tool-info';
      info.textContent = result.info;
      box.appendChild(info);
    }

    if (result.text) {
      const pre = document.createElement('pre');
      pre.className = 'pdf-tool-text';
      pre.textContent = result.text;
      box.appendChild(pre);
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-secondary btn-sm';
      copyBtn.textContent = t('pdfToolCopyText');
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(result.text);
          app.showToast?.(t('copyText'), 'success');
        } catch (_) {}
      });
      box.appendChild(copyBtn);
    }

    const jobs = Array.isArray(result.jobs) ? result.jobs : [];
    if (jobs.length > 0) {
      const header = document.createElement('div');
      header.className = 'pdf-result-header';
      const label = document.createElement('strong');
      label.textContent = t('pdfToolResult');
      header.appendChild(label);
      if (jobs.length > 1) {
        const allBtn = document.createElement('button');
        allBtn.type = 'button';
        allBtn.className = 'btn btn-primary btn-sm';
        allBtn.textContent = t('pdfToolDownloadAll');
        allBtn.addEventListener('click', async () => {
          try {
            await pdfExport.saveFiles(jobs);
          } catch (e) {
            this.setStatus((e && e.message) || t('error'), 'error');
          }
        });
        header.appendChild(allBtn);
      }
      box.appendChild(header);

      jobs.forEach((job) => {
        const row = document.createElement('div');
        row.className = 'pdf-result-row';
        const meta = document.createElement('div');
        meta.className = 'pdf-result-meta';
        const name = document.createElement('span');
        name.className = 'pdf-result-name';
        name.textContent = job.name;
        const size = document.createElement('span');
        size.className = 'pdf-result-size';
        size.textContent = pdfExport.formatBytes(job.blob.size);
        meta.appendChild(name);
        meta.appendChild(size);
        const dl = document.createElement('button');
        dl.type = 'button';
        dl.className = 'btn btn-primary btn-sm';
        dl.textContent = t('pdfToolDownload');
        dl.addEventListener('click', () => pdfExport._downloadBlob(job.blob, job.name));
        row.appendChild(meta);
        row.appendChild(dl);
        box.appendChild(row);
      });
    }

    box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
};

window.pdfTools = pdfTools;
