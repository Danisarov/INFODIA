/**
 * Clean borderless document-only printing utility.
 * Prints rendered PDF pages inside a dedicated hidden iframe in landscape orientation,
 * stripping away modal UI, page borders, margins, and browser chrome (max 3 pages).
 */

const MAX_PRINT_PAGES = 3;

function printDataUrlsInIframe(dataUrls: string[], title: string): Promise<void> {
  return new Promise((resolve) => {
    if (dataUrls.length === 0) {
      resolve();
      return;
    }

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    const win = iframe.contentWindow;
    if (!doc || !win) {
      document.body.removeChild(iframe);
      resolve();
      return;
    }

    const pagesHtml = dataUrls
      .slice(0, MAX_PRINT_PAGES)
      .map(
        (src, idx) =>
          `<div class="pdf-print-page"><img src="${src}" alt="Página ${idx + 1}" /></div>`
      )
      .join('');

    doc.open();
    doc.write(`<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>${title.replace(/[<>&"]/g, '')}</title>
    <style>
      @page {
        size: letter landscape;
        margin: 0mm;
      }
      * {
        box-sizing: border-box;
        margin: 0;
        padding: 0;
        border: 0;
      }
      html, body {
        width: 100%;
        background: #ffffff;
        margin: 0;
        padding: 0;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .pdf-print-page {
        width: 100vw;
        height: 100vh;
        margin: 0;
        padding: 0;
        background: #ffffff;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        page-break-after: always;
        break-after: page;
      }
      .pdf-print-page:last-child {
        page-break-after: auto;
        break-after: auto;
      }
      .pdf-print-page img {
        width: 100%;
        height: 100%;
        object-fit: contain;
        display: block;
      }
    </style>
  </head>
  <body>${pagesHtml}</body>
</html>`);
    doc.close();

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
        resolve();
      }, 400);
    };

    const images = Array.from(doc.querySelectorAll('img'));
    const waitImages = Promise.all(
      images.map(
        (img) =>
          new Promise<void>((imgResolve) => {
            if (img.complete && img.naturalWidth > 0) {
              imgResolve();
              return;
            }
            img.onload = () => imgResolve();
            img.onerror = () => imgResolve();
          })
      )
    );

    waitImages.then(() => {
      win.addEventListener('afterprint', cleanup, { once: true });
      setTimeout(() => {
        try {
          win.focus();
          win.print();
        } finally {
          setTimeout(cleanup, 2500);
        }
      }, 80);
    });
  });
}

export async function printCanvasElementsBorderless(
  canvases: HTMLCanvasElement[],
  title = 'INFODIA'
): Promise<void> {
  const dataUrls = canvases
    .slice(0, MAX_PRINT_PAGES)
    .map((canvas) => canvas.toDataURL('image/png'));
  await printDataUrlsInIframe(dataUrls, title);
}

export async function printPdfBytesBorderless(
  pdfBytes: Uint8Array,
  title = 'INFODIA'
): Promise<void> {
  const [pdfjs, workerMod] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);

  if (pdfjs.GlobalWorkerOptions && workerMod?.default) {
    pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
  }

  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(pdfBytes) });
  const pdfDoc = await loadingTask.promise;
  const pagesToRender = Math.min(MAX_PRINT_PAGES, pdfDoc.numPages);
  const canvases: HTMLCanvasElement[] = [];

  for (let p = 1; p <= pagesToRender; p++) {
    const page = await pdfDoc.getPage(p);
    const viewport = page.getViewport({ scale: 2.35 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      canvases.push(canvas);
    }
  }

  await printCanvasElementsBorderless(canvases, title);
}
