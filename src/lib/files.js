// Reads dropped files locally. PDF text is extracted with bundled pdf.js (no network).
import * as pdfjs from '../vendor/pdfjs/pdf.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('src/vendor/pdfjs/pdf.worker.min.mjs');

export async function readFile(file) {
  const name = file.name || 'document';
  if (/\.pdf$/i.test(name) || file.type === 'application/pdf') {
    const data = new Uint8Array(await file.arrayBuffer());
    const doc = await pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: true }).promise;
    const pages = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      let line = '', out = '', lastY = null;
      for (const it of content.items) {
        const y = it.transform?.[5];
        if (lastY !== null && Math.abs(y - lastY) > 2) { out += line.trimEnd() + '\n'; line = ''; }
        line += it.str + (it.hasEOL ? '\n' : '');
        lastY = y;
      }
      out += line;
      pages.push(out);
    }
    await doc.destroy();
    const text = pages.join('\n\n').replace(/[ \t]+\n/g, '\n');
    if (text.replace(/\s/g, '').length < 50) throw new Error('This PDF has no selectable text (it may be a scan). Try a text-based PDF.');
    return { title: name, text, pages: pages.length };
  }
  if (/\.(txt|md|text|html?)$/i.test(name) || /^text\//.test(file.type)) {
    let text = await file.text();
    if (/\.html?$/i.test(name)) text = new DOMParser().parseFromString(text, 'text/html').body.innerText || text;
    return { title: name, text };
  }
  throw new Error('Unsupported file. Use PDF, TXT, MD or HTML. For Word files, save as PDF first.');
}
