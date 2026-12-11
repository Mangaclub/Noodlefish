/* Untertitel-Verlauf: reine Datenstruktur ohne DOM, damit sie testbar bleibt. */
(function (root) {
  'use strict';

  const DEFAULT_LIMIT = 5;
  const MAX_LIMIT = 24;

  function normalizeLimit(limit) {
    const value = Number(limit);
    if (!Number.isFinite(value) || value < 1) return DEFAULT_LIMIT;
    return Math.min(MAX_LIMIT, Math.round(value));
  }

  class YTLTSubtitleHistory {
    constructor(limit) {
      this._limit = normalizeLimit(limit);
      this._rows = [];
      this._seq = 0;
    }

    get limit() {
      return this._limit;
    }

    get rows() {
      return this._rows;
    }

    setLimit(limit) {
      this._limit = normalizeLimit(limit);
      this._trim();
    }

    reset() {
      this._rows = [];
      this._seq = 0;
    }

    /** Noch nicht abgeschlossene Zeile (laufender Satz) oder null. */
    open() {
      const last = this._rows[this._rows.length - 1];
      return last && !last.final ? last : null;
    }

    /**
     * Teil- oder Endergebnis einpflegen. Ein Teiltext führt die offene Zeile weiter,
     * ein Endergebnis schließt sie ab; danach beginnt die nächste Zeile.
     * @param {string} source Transkript
     * @param {boolean} isPartial Zwischenergebnis?
     * @param {number|null} [speaker] Sprecher (1-basiert) aus dem STT-Server
     * @returns {number} Zeilen-ID
     */
    upsert(source, isPartial, speaker) {
      const text = String(source == null ? '' : source);
      const speakerId = Number.isFinite(Number(speaker)) && Number(speaker) > 0 ? Number(speaker) : null;
      let row = this.open();
      if (!row) {
        row = {
          id: (this._seq += 1),
          source: '',
          translated: '',
          translatedFrom: '',
          final: false,
          speaker: speakerId
        };
        this._rows.push(row);
      } else if (speakerId !== null) {
        row.speaker = speakerId;
      }
      if (text) row.source = text;
      if (!isPartial) row.final = true;
      this._trim();
      return row.id;
    }

    find(id) {
      for (const row of this._rows) {
        if (row.id === id) return row;
      }
      return null;
    }

    setTranslation(id, translated, from) {
      const row = this.find(id);
      if (!row) return false;
      row.translated = String(translated == null ? '' : translated);
      row.translatedFrom = from == null ? row.source : String(from);
      return true;
    }

    needsTranslation(id, source) {
      const row = this.find(id);
      if (!row) return false;
      return row.translatedFrom !== String(source == null ? '' : source);
    }

    _trim() {
      while (this._rows.length > this._limit) this._rows.shift();
    }
  }

  if (root) root.YTLTSubtitleHistory = YTLTSubtitleHistory;
  if (typeof module !== 'undefined' && module.exports) module.exports = YTLTSubtitleHistory;
})(typeof globalThis !== 'undefined' ? globalThis : this);
