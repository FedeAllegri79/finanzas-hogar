// Extracción de texto de PDF (pdf.js) e imágenes (OCR con tesseract.js), todo dentro del teléfono.
// Devuelve líneas de texto ordenadas de arriba a abajo. Los números en superíndice (los centavos de los
// comprobantes de Galicia: "$ 123.456⁷⁸") se unen al número anterior como ",74".

/** Agrupa los fragmentos de texto de una página en líneas. items: [{str, x, y, h}] (y crece hacia abajo). */
export function itemsALineas(items) {
  const its = items.filter((i) => i.str && i.str.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
  const lineas = [];
  for (const it of its) {
    // Misma línea si el centro vertical cae dentro de la línea actual (tolerancia: 60 % de la altura)
    const L = lineas.find((l) => Math.abs(l.yc - (it.y + it.h / 2)) < Math.max(l.h, it.h) * 0.6);
    if (L) { L.items.push(it); L.h = Math.max(L.h, it.h); } else lineas.push({ yc: it.y + it.h / 2, h: it.h, items: [it] });
  }
  lineas.sort((a, b) => a.yc - b.yc);
  return lineas.map((l) => {
    const xs = l.items.sort((a, b) => a.x - b.x);
    const hMax = Math.max(...xs.map((i) => i.h));
    let txt = '';
    let prev = null;
    for (const it of xs) {
      const s = it.str.trim();
      const sup = prev && /^\d{2}$/.test(s) && it.h < hMax * 0.75 && /\d$/.test(txt) && it.y < prev.y + prev.h * 0.3;
      if (sup) txt += ',' + s; // centavos en superíndice
      else txt += (txt && prev && it.x - (prev.x + prev.w) > Math.max(2, it.h * 0.25) ? '  ' : txt ? ' ' : '') + s;
      prev = it;
    }
    return txt.replace(/\s{3,}/g, '  ').trim();
  });
}

let pdfjs = null;
async function cargarPdfjs(base) {
  if (!pdfjs) {
    // Rutas relativas a la página (no a este módulo), así funciona en cualquier carpeta de publicación
    const raiz = new URL(`${base}/vendor/pdfjs/`, document.baseURI).href;
    pdfjs = await import(raiz + 'pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = raiz + 'pdf.worker.min.mjs';
  }
  return pdfjs;
}
/** Texto de un PDF: array de páginas, cada una con sus líneas. */
export async function textoPDF(data, { base = '.', lib = null } = {}) {
  const pj = lib || (await cargarPdfjs(base));
  const doc = await pj.getDocument({ data, isEvalSupported: false, disableFontFace: true }).promise;
  const paginas = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = tc.items.map((i) => {
      const h = Math.hypot(i.transform[2], i.transform[3]) || i.height || 8;
      return { str: i.str, x: i.transform[4], y: vp.height - i.transform[5] - h, h, w: i.width };
    });
    paginas.push(itemsALineas(items));
  }
  return paginas;
}

/** Primera página de un PDF dibujada en un canvas (para guardar el comprobante como imagen). */
export async function canvasPDF(data, { base = '.', escala = 2 } = {}) {
  const pj = await cargarPdfjs(base);
  const doc = await pj.getDocument({ data, isEvalSupported: false }).promise;
  const page = await doc.getPage(1);
  const vp = page.getViewport({ scale: escala });
  const cv = document.createElement('canvas');
  cv.width = vp.width; cv.height = vp.height;
  await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
  return cv;
}

let ocrWorker = null;
/** OCR de una imagen (comprobantes guardados como foto/captura). Usa los archivos locales de vendor/tesseract. */
export async function textoImagen(blob, { base = '.', progreso } = {}) {
  if (!window.Tesseract) {
    await new Promise((res, rej) => { const s = document.createElement('script'); s.src = `${base}/vendor/tesseract/tesseract.min.js`; s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar el lector de imágenes')); document.head.appendChild(s); });
  }
  if (!ocrWorker) {
    const abs = new URL(`${base}/vendor/tesseract/`, document.baseURI).href;
    ocrWorker = await window.Tesseract.createWorker('spa', 1, {
      workerPath: abs + 'worker.min.js', corePath: abs, langPath: abs + 'lang', gzip: true, workerBlobURL: false,
      logger: (m) => progreso?.(m),
    });
  }
  // Las capturas en resolución completa del iPhone (≈1180 px) confunden al OCR ("$123.456" → "$1230.456"):
  // se achica a 800 px de ancho y, si algún importe sale mal formado, se relee a 640 px.
  const lineas = async (W) => {
    const img = await escalar(blob, W);
    const { data } = await ocrWorker.recognize(img);
    return data.text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  };
  let L = await lineas(800);
  if (L.some(importeRaro)) { const L2 = await lineas(640); if (L2.filter(importeRaro).length < L.filter(importeRaro).length) L = L2; }
  return [L];
}
/** Importe con separador de miles mal puesto ("$1230.456,78"): el primer grupo tiene más de 3 dígitos. */
export const importeRaro = (l) => /\$\s?\d{4,}\.\d{3}/.test(l);
async function escalar(blob, W) {
  try {
    const bmp = await createImageBitmap(blob);
    if (bmp.width <= W + 100) return blob; // capturas chicas (WhatsApp ≈ 590 px) se leen bien tal cual
    const k = W / bmp.width;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = Math.round(bmp.height * k);
    const g = cv.getContext('2d');
    g.drawImage(bmp, 0, 0, cv.width, cv.height);
    return await new Promise((r) => cv.toBlob(r, 'image/png'));
  } catch { return blob; }
}
