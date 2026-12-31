/* Die oberste Karte gleitet in Wischrichtung weg. Die Karte darunter
   richtet sich am selben Platz auf, im Detail und in der Großansicht. */
export const DEAL_OUT_MS = 305;
export const DEAL_IN_MS = 355;
export const DEAL_IN_DELAY_MS = 25;
export const DEAL_OUT_EASE = [0.24, 0.62, 0.4, 1] as const;
export const DEAL_IN_EASE = [0.22, 1, 0.36, 1] as const;
export const DEAL_TILT_DEG = 7;

export const cssEase = (ease: readonly number[]) => `cubic-bezier(${ease.join(', ')})`;
