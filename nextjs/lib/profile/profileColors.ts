export const PROFILE_COLORS = {
  lilac: '#b8a4f0',
  pink: '#f4a6c5',
  yellow: '#ffda33',
  orange: '#ff914d',
  blue: '#80b9ff',
} as const;

export type ProfileColor = keyof typeof PROFILE_COLORS;

export function profileColor(value: unknown): ProfileColor {
  return typeof value === 'string' && Object.hasOwn(PROFILE_COLORS, value)
    ? (value as ProfileColor)
    : 'lilac';
}
