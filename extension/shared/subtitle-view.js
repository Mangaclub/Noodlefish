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
   * @param {Array<{source: string, translated: string, final: boolean, speaker?: number|null}>} rows
   * @param {{showOriginal?: boolean, speakerColors?: string[]}} options
   */
  function renderRows(doc, list, rows, options) {
    const showOriginal = !!(options && options.showOriginal);
    const colors = (options && options.speakerColors) || [];
    const total = rows.length;

    list.textContent = '';
    rows.forEach((row, index) => {
      const element = node(doc, 'ytlt-sub-row');
      if (!row.final) element.classList.add('ytlt-sub-partial');

      // Ältere Zeilen blasser halten, damit die aktuelle im Blick bleibt.
      const age = total - 1 - index;
      if (age > 0) element.style.opacity = String(Math.max(0.45, 1 - age * 0.14));

      // Sprecherfarbe: Balken links + kleines Kürzel, damit die Zuordnung auch ohne Farbwahrnehmung klappt.
      const speaker = Number(row.speaker);
      const hasSpeaker = Number.isFinite(speaker) && speaker > 0;
      if (hasSpeaker) {
        const color = typeof colors[speaker - 1] === 'string' ? colors[speaker - 1] : '';
        element.classList.add('ytlt-sub-has-speaker');
        if (color) element.style.setProperty('--ytlt-speaker', color);
      }

      const main = node(doc, 'ytlt-sub-tr');
      const bodyText = row.translated || row.source;
      if (hasSpeaker) {
        const badge = node(doc, 'ytlt-sub-spk');
        badge.textContent = String(speaker);
        if (typeof colors[speaker - 1] === 'string') badge.style.color = colors[speaker - 1];
        main.appendChild(badge);
        main.appendChild(doc.createTextNode(bodyText));
      } else {
        main.textContent = bodyText;
      }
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
