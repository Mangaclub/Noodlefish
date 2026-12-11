/* Rendert Untertitel-Zeilen in ein Listen-Element – ohne Seiteneffekte testbar. */
(function (root) {
  'use strict';

  function node(doc, className) {
    const element = doc.createElement('div');
    element.className = className;
    return element;
  }

  /**
   * @param {Document} doc
   * @param {HTMLElement} list
   * @param {Array<{source: string, translated: string, final: boolean}>} rows
   * @param {{showOriginal?: boolean}} options
   */
  function renderRows(doc, list, rows, options) {
    const showOriginal = !!(options && options.showOriginal);
    const total = rows.length;

    list.textContent = '';
    rows.forEach((row, index) => {
      const element = node(doc, 'ytlt-sub-row');
      if (!row.final) element.classList.add('ytlt-sub-partial');

      // Ältere Zeilen blasser halten, damit die aktuelle im Blick bleibt.
      const age = total - 1 - index;
      if (age > 0) element.style.opacity = String(Math.max(0.45, 1 - age * 0.14));

      const main = node(doc, 'ytlt-sub-tr');
      main.textContent = row.translated || row.source;
      element.appendChild(main);

      if (showOriginal && row.translated && row.source) {
        const original = node(doc, 'ytlt-sub-src');
        original.textContent = row.source;
        element.appendChild(original);
      }
      list.appendChild(element);
    });

    return list;
  }

  root.YTLTSubtitleView = { renderRows };
})(typeof globalThis !== 'undefined' ? globalThis : this);
