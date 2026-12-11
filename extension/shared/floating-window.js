/* Reine Geometrie für das schwebende Untertitel-Fenster (ohne DOM, testbar). */
(function (root) {
  'use strict';

  const MIN_WIDTH = 220;
  const MIN_HEIGHT = 96;
  const MARGIN = 8;
  const KEEP_VISIBLE = 56; // so viel bleibt beim Verschieben mindestens im Bild

  function toNumber(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function defaultRect(viewport) {
    const width = clamp(420, MIN_WIDTH, Math.max(MIN_WIDTH, viewport.width - MARGIN * 2));
    const height = clamp(220, MIN_HEIGHT, Math.max(MIN_HEIGHT, viewport.height - MARGIN * 2));
    return {
      x: Math.round(Math.max(MARGIN, viewport.width - width - 48)),
      y: Math.round(Math.max(MARGIN, viewport.height - height - 96)),
      w: Math.round(width),
      h: Math.round(height)
    };
  }

  /** Begrenzt ein Rechteck auf den sichtbaren Bereich (mindestens KEEP_VISIBLE px). */
  function clampRect(rect, viewport) {
    const w = clamp(rect.w, MIN_WIDTH, Math.max(MIN_WIDTH, viewport.width - MARGIN * 2));
    const h = clamp(rect.h, MIN_HEIGHT, Math.max(MIN_HEIGHT, viewport.height - MARGIN * 2));
    return {
      x: Math.round(clamp(rect.x, -w + KEEP_VISIBLE, viewport.width - KEEP_VISIBLE)),
      y: Math.round(clamp(rect.y, 0, Math.max(0, viewport.height - KEEP_VISIBLE))),
      w: Math.round(w),
      h: Math.round(h)
    };
  }

  /** Gespeicherte Werte prüfen und in den Viewport holen. */
  function normalizeRect(saved, viewport) {
    const fallback = defaultRect(viewport);
    const source = saved && typeof saved === 'object' ? saved : {};
    return clampRect(
      {
        x: toNumber(source.x, fallback.x),
        y: toNumber(source.y, fallback.y),
        w: toNumber(source.w, fallback.w),
        h: toNumber(source.h, fallback.h)
      },
      viewport
    );
  }

  /** Verschieben: Position folgt der Zeigerbewegung, Größe bleibt. */
  function computeDrag(startRect, startPointer, pointer, viewport) {
    return clampRect(
      {
        x: startRect.x + (pointer.x - startPointer.x),
        y: startRect.y + (pointer.y - startPointer.y),
        w: startRect.w,
        h: startRect.h
      },
      viewport
    );
  }

  /** Größe ändern über die Ecke unten rechts; Mindestgröße und Viewport gelten. */
  function computeResize(startRect, startPointer, pointer, viewport) {
    return clampRect(
      {
        x: startRect.x,
        y: startRect.y,
        w: startRect.w + (pointer.x - startPointer.x),
        h: startRect.h + (pointer.y - startPointer.y)
      },
      viewport
    );
  }

  root.YTLTFloatingWindow = {
    MIN_WIDTH,
    MIN_HEIGHT,
    KEEP_VISIBLE,
    defaultRect,
    clampRect,
    normalizeRect,
    computeDrag,
    computeResize
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
