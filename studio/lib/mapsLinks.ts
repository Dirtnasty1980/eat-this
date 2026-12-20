export function parseUrls(input: string) {
  const links = new Set<string>()
  const invalid: number[] = []
  let duplicates = 0
  input.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/^[\s•·\-*\d.)]+/, '').trim()
    if (!line) return
    const url = URL.canParse(line) ? new URL(line) : null
    const host = url?.hostname ?? ''
    const maps = /^maps\.google\.(com|de)$/.test(host) || host === 'maps.app.goo.gl'
    const google = /^(www\.)?google\.(com|de)$/.test(host)
    if (
      !url ||
      url.protocol !== 'https:' ||
      /\s/.test(line) ||
      (!maps && !(google && /^\/maps(\/|$)/.test(url.pathname)))
    ) {
      invalid.push(i + 1)
      return
    }
    if (links.has(url.href)) duplicates++
    links.add(url.href)
  })
  return {urls: [...links], invalid, duplicates}
}
