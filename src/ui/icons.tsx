/** Minimal stroke icons (inherit currentColor). */
const P = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
export const IconPrev = () => <svg {...P}><path d="M15 6l-6 6 6 6" /></svg>;
export const IconNext = () => <svg {...P}><path d="M9 6l6 6-6 6" /></svg>;
export const IconShuffle = () => <svg {...P}><path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" /></svg>;
export const IconKeyboard = () => <svg {...P}><rect x="2" y="6" width="20" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" /></svg>;
