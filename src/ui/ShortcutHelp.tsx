import { useEffect, useRef } from 'react';

const GROUPS: { title: string; keys: [string, string][] }[] = [
  { title: 'Practice', keys: [['←  →', 'Previous / next problem'], ['R', 'Random problem'], ['?', 'Show / hide this list']] },
  { title: 'Mechanism', keys: [['Enter', 'Check step'], ['H', 'Show next arrow'], ['U  ·  Ctrl/⌘ Z', 'Undo'], ['Esc', 'Cancel the arrow you started']] },
  { title: 'Multiple choice', keys: [['1–5  ·  A–E', 'Select an option'], ['Enter', 'Submit']] },
];

/** Small popover listing the keyboard shortcuts. Closes on Escape or an outside click. */
export default function ShortcutHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as Element).closest?.('[data-shortcut-toggle]')) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('pointerdown', down);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', down); window.removeEventListener('keydown', key); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="popover" ref={ref} role="dialog" aria-label="Keyboard shortcuts">
      {GROUPS.map((g) => (
        <div key={g.title} className="popover-group">
          <div className="eyebrow">{g.title}</div>
          <dl>
            {g.keys.map(([k, v]) => (<div key={k} className="popover-row"><dt className="mono">{k}</dt><dd>{v}</dd></div>))}
          </dl>
        </div>
      ))}
    </div>
  );
}
