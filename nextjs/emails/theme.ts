// Die feste E-Mail-Palette folgt den hellen Flächen der App.
// Hex-Farben, Tabellen und vorgerenderte Schrift funktionieren auch in Outlook.

export const COLOR = {
  surface: '#ffffff',
  text: '#15120e',
  muted: '#45423e',
  accent: '#cf3f2f',
  onAccent: '#ffffff',
} as const;

// Body copy only. Every brand-font surface is a pre-rendered image (see
// lib/email/brandFont.ts): Gmail strips @font-face, so live text can never
// carry Neue Haas Grotesk Text Pro. This stack is what the live text actually
// renders in — a neutral system sans, chosen over a wrong-flavoured
// handwriting fallback, which reads worse than clean type.
export const BODY_FONT =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
