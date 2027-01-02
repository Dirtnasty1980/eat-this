import { whileVisible } from './whileVisible';
import gsap from 'gsap';
import { resizeSanityImage, sanitySrcSet } from '@/lib/sanity-image-presets';
import { makeSheet, sheetPose } from '@/lib/magazineSheet';
import articleStyles from './NewsArticleShell.module.css';
import styles from './MagazineCover.module.css';

// A little under a fifth of the turn, with the loose edge nearly vertical.
const PEEK = .193;

// Read the same server-rendered page the link opens. Keep just the printed
// content, with its original typography. No scripts, links, IDs or widgets.
function printed(node: Node, coverWidth: number): Node | null {
  if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent || '');
  if (!(node instanceof HTMLElement)) return null;
  const tag = node.localName;
  if (!/^(div|span|header|p|time|a|strong|em|i|b|br|h[1-6]|nav|ol|ul|li|img|figure|figcaption|blockquote)$/.test(tag)) return null;
  const copy = document.createElement(tag === 'a' || tag === 'h1' ? 'span' : tag);
  copy.className = node.className;
  for (const prop of ['--title-longest', '--hero-ratio']) {
    const value = node.style.getPropertyValue(prop);
    if (Number(value) > 0) copy.style.setProperty(prop, value);
  }
  if (copy instanceof HTMLImageElement && node instanceof HTMLImageElement) {
    const url = new URL(node.getAttribute('src') || '', location.href);
    if (url.origin !== location.origin && url.origin !== 'https://cdn.sanity.io') return null;
    copy.alt = '';
    // The print is scaled down to the physical cover. The article's fallback
    // can be 3840px wide, even when only a sliver of the page is visible.
    const sources = sanitySrcSet(url.href, [200, 320, 400, 480, 640, 800, 960, 1200]);
    copy.fetchPriority = 'low';
    if (sources) {
      copy.sizes = `${coverWidth}px`;
      copy.srcset = sources;
      copy.src = resizeSanityImage(url.href, 640);
    } else {
      copy.src = url.href;
    }
    if (node.hasAttribute('data-nimg')) {
      Object.assign(copy.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
    }
  }
  for (const child of node.childNodes) {
    const part = printed(child, coverWidth);
    if (part) copy.append(part);
  }
  return copy;
}

export async function preparePeek(page: HTMLElement, slug: string, signal: AbortSignal, onScroll = false) {
  const link = page.closest('a');
  const cover = page.closest<HTMLElement>('[data-magazine-cover]');
  if (!link || !cover || link.origin !== location.origin) return;
  const response = await fetch(link.href, { signal, mode: 'same-origin', priority: 'low' });
  if (!response.ok) return;
  const template = document.createElement('template');
  template.innerHTML = await response.text();
  const article = template.content.querySelector(`[data-article-slug="${CSS.escape(slug)}"]`);
  const header = article?.querySelector('article > header');
  if (!article || !header || signal.aborted) return;
  const print = document.createElement('div');
  print.className = articleStyles.page;
  print.dataset.print = slug;
  print.style.transformOrigin = 'top left';
  let width = cover.offsetWidth;
  print.append(printed(header, width)!);
  const body = article.querySelector('[data-article-content]');
  if (body?.parentElement) {
    const column = document.createElement('div');
    column.className = body.parentElement.className;
    const text = document.createElement('div');
    text.className = body.className;
    if (body.hasAttribute('data-lede')) text.dataset.lede = '';
    for (const child of Array.from(body.children).slice(0, 7)) {
      if (!/^(P|H2|H3|BLOCKQUOTE|UL|OL)$/.test(child.tagName)) break;
      const line = printed(child, width);
      if (line) text.append(line);
    }
    column.append(text);
    print.append(column);
  }
  page.replaceChildren(print);

  const state = { turn: 0 };
  const sheet = document.createElement('span');
  sheet.className = styles.sheet;
  sheet.dataset.sheet = '';
  sheet.setAttribute('aria-hidden', 'true');
  sheet.inert = true;
  let strips: HTMLElement[] = [];
  let target = 0;
  function paint() {
    page.dataset.turn = String(state.turn);
    sheet.style.setProperty('--bend', String(state.turn / PEEK));
    const pose = sheetPose(state.turn, width, strips.length);
    strips.forEach((strip, i) => { strip.style.transform = pose[i].transform; });
  }
  const clear = () => {
    gsap.killTweensOf(state);
    target = 0;
    sheet.remove();
    sheet.replaceChildren();
    strips = [];
    state.turn = 0;
    delete page.dataset.turn;
  };
  const animate = () => {
    gsap.to(state, {
      turn: target, overwrite: true,
      duration: onScroll ? .22 : target ? .78 : .49,
      ease: onScroll ? 'power2.out' : 'power2.inOut',
      onUpdate: paint,
      onComplete: target ? undefined : clear,
    });
  };
  const reveal = (turn: number) => {
    target = turn;
    if (strips.length) {
      if (page.hasAttribute('data-turn')) animate();
      else if (!target) clear();
      return;
    }
    if (!target) return;
    const viewport = document.documentElement.clientWidth;
    const currentWidth = cover.offsetWidth;
    if (width !== currentWidth) {
      width = currentWidth;
      print.querySelectorAll<HTMLImageElement>('img[srcset]').forEach(image => {
        image.sizes = `${width}px`;
      });
    }
    print.style.width = `${viewport}px`;
    print.style.transform = `scale(${width / viewport})`;
    sheet.style.perspective = `${width * 10.5}px`;
    strips = makeSheet(sheet, cover, width).strips;
    strips.forEach((strip, i) => {
      strip.style.setProperty('--paper-width', `${width}px`);
      strip.style.setProperty('--paper-x', `${-i * width / strips.length}px`);
    });
    // Keep the original in front until every strip has decoded its own image.
    // A fast exit or resize can discard these strips while decoding.
    sheet.style.visibility = 'hidden';
    cover.append(sheet);
    const current = strips;
    void Promise.all(Array.from(sheet.querySelectorAll('img'), img => img.decode())).then(() => {
      if (current !== strips) return;
      sheet.style.visibility = '';
      paint();
      animate();
    }, () => {
      if (current === strips) clear();
    });
  };
  signal.addEventListener('abort', () => {
    clear();
    print.remove();
  }, { once: true });
  if (onScroll) {
    const stop = whileVisible(cover, () => {
      const rect = cover.getBoundingClientRect();
      const center = (rect.top + rect.height / 2) / window.innerHeight;
      const distance = Math.abs(center - .52) / .37;
      if (distance >= 1) {
        if (strips.length) clear();
        return;
      }
      if (width !== cover.offsetWidth && strips.length) clear();
      const turn = PEEK * .46 * (1 + Math.cos(distance * Math.PI));
      reveal(turn);
    }, clear);
    signal.addEventListener('abort', stop, { once: true });
    return;
  }
  const update = () => {
    const active = link.matches(':hover, :focus-visible');
    reveal(active ? PEEK : 0);
  };
  for (const event of ['pointerenter', 'pointerleave', 'focus', 'blur']) {
    link.addEventListener(event, update, { signal });
  }
  window.addEventListener('resize', () => { clear(); update(); }, { signal });
  update();
}
