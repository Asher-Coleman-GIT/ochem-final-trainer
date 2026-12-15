import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Live result of a CSS media query. */
export function useMediaQuery(q: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(q);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(q).matches,
    () => false,
  );
}

export const DESKTOP = '(min-width: 1024px)';
export const useDesktop = () => useMediaQuery(DESKTOP);

/** The rail's mode-controls slot (desktop only); modes portal their filters into it while active. */
export const RailSlot = createContext<HTMLElement | null>(null);

export function RailPortal({ active, children }: { active: boolean; children: ReactNode }) {
  const slot = useContext(RailSlot);
  if (!active || !slot) return null;
  return createPortal(children, slot);
}
