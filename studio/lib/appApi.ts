// Studio ruft Import und Vorschau lokal auf dem Dev-Server und sonst auf der Live-Site auf.
// SANITY_STUDIO_API_BASE überschreibt beides, z. B. für einen zweiten Port.
const studioEnv = (import.meta as unknown as {
  env: {DEV?: boolean; SANITY_STUDIO_API_BASE?: string}
}).env

export const APP_API_BASE: string =
  studioEnv.SANITY_STUDIO_API_BASE ||
  (studioEnv.DEV ? 'http://localhost:3000' : 'https://www.eatthisdot.com')
