import { useCallback, useLayoutEffect, useState } from 'react';
import { rowMaxForWidth } from './layout';

/**
 * Row width limit (bond lengths) for a molecule drawn inside the element given the returned callback
 * ref, from its CSS width (rowMaxForWidth): ~8 on a phone, ROW_MAX_W on a laptop, so a wrapped row of
 * fragments keeps bonds (tap targets) >= ~36 CSS px. Measured before paint when the element mounts
 * (it may mount after a loading state) and again on resize (debounced; the value only changes in whole
 * bond lengths, so most resizes don't re-render). undefined until measured.
 */
export function useFitRowMax<T extends HTMLElement>(debounceMs = 150) {
  const [el, setEl] = useState<T | null>(null);
  const ref = useCallback((node: T | null) => setEl(node), []);
  const [rowMax, setRowMax] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setRowMax(rowMaxForWidth(w));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const ro = new ResizeObserver(() => {
      clearTimeout(t);
      t = setTimeout(measure, debounceMs);
    });
    ro.observe(el);
    return () => { clearTimeout(t); ro.disconnect(); };
  }, [el, debounceMs]);
  return [ref, rowMax] as const;
}
