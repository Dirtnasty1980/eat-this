export const CHANNELS = [
  ['google', 'Google-Suche'],
  ['search', 'Andere Suchmaschinen'],
  ['ai', 'KI-Suche und Assistenten'],
  ['social', 'Social Media'],
  ['email', 'Newsletter / E-Mail'],
  ['paid', 'Bezahlte Kampagnen'],
  ['referral', 'Andere Websites'],
  ['none', 'Ohne externen Verweis'],
] as const;
type Channel = (typeof CHANNELS)[number][0];
type ChannelHint = 'email' | 'paid' | 'social' | 'ai';
const within = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);
const assistantHosts = [
  'chatgpt.com',
  'chat.openai.com',
  'claude.ai',
  'perplexity.ai',
  'gemini.google.com',
  'copilot.microsoft.com',
];

/** Kampagnen senden nur eine feste Kategorie; keine UTM-Texte werden gespeichert. */
export function channelOf(referrer: unknown, hint: unknown): Channel {
  if (hint === 'email' || hint === 'paid' || hint === 'social' || hint === 'ai') return hint;
  let host = '';
  try {
    host = new URL(typeof referrer === 'string' ? referrer : '').hostname.toLowerCase();
  } catch {}
  if (!host || within(host, 'eatthisdot.com')) return 'none';
  if (assistantHosts.some((domain) => within(host, domain))) return 'ai';
  if (
    [
      'google.com',
      'google.de',
      'google.co.uk',
      'google.fr',
      'google.it',
      'google.es',
      'google.at',
      'google.ch',
      'google.nl',
      'google.be',
    ].some((domain) => host === domain || host === `www.${domain}`)
  )
    return 'google';
  if (
    [
      'bing.com',
      'duckduckgo.com',
      'ecosia.org',
      'qwant.com',
      'search.yahoo.com',
      'brave.com',
      'yandex.com',
    ].some((domain) => within(host, domain))
  )
    return 'search';
  if (
    [
      'instagram.com',
      'facebook.com',
      't.co',
      'x.com',
      'twitter.com',
      'tiktok.com',
      'pinterest.com',
      'pinterest.de',
      'reddit.com',
      'threads.net',
      'threads.com',
      'linkedin.com',
    ].some((domain) => within(host, domain))
  )
    return 'social';
  return 'referral';
}
export function channelHint(search: string): ChannelHint | null {
  const params = new URLSearchParams(search);
  const medium = (params.get('utm_medium') ?? '').trim().toLowerCase();
  if (['email', 'newsletter'].includes(medium)) return 'email';
  if (['cpc', 'ppc', 'paid', 'paid_social', 'paid-search', 'display'].includes(medium))
    return 'paid';
  if (medium === 'social') return 'social';
  return params.get('utm_source')?.trim().toLowerCase() === 'chatgpt.com' ? 'ai' : null;
}
