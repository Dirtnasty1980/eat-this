import { Link } from '@/i18n/navigation';
import { Fragment, type ReactNode } from 'react';
import type {
  PortableTextBlock,
  MustEatCardBlock,
  SpotCardBlock,
  ArticleImageBlock,
  ArticleCardBlock,
} from './types';
import { splitHeading } from './headingDeck';

type Span = {
  _type?: string;
  _key?: string;
  text?: string;
  marks?: string[];
};

type LinkDef = { _key: string; _type: 'link'; href?: string; blank?: boolean };
type MarkDef = LinkDef | { _key: string; _type: string };

type Block = PortableTextBlock & {
  style?: string;
  listItem?: string;
  level?: number;
  children?: Span[];
  markDefs?: MarkDef[];
};

const CONTACT_EMAIL = 'hello@eatthisdot.com';

function normalizeDisplayText(text: string): string {
  return text.replace(/AMATŌ/g, 'AMATO').replace(/Amatō/g, 'Amato').replace(/amatō/g, 'amato');
}

/**
 * Ein parametrisierter Deep-Link in die Kartenansicht, z. B. `/map?r=sofi` oder
 * `/en/map?me=…`. Diese bekommen rel="nofollow".
 *
 * Jede Kombination aus `?r=`, `?me=`, `?bezirk=` und `?cat=` ist eine eigene
 * URL, die auf dieselbe Seite kanonisiert. Ohne nofollow zählt die Search
 * Console sie einzeln auf.
 *
 * Das blanke `/map` ist bewusst ausgenommen: Die Karte ist die Landingpage für
 * „Berlin Food Map", und ein Guide, der im Fließtext auf sie verweist, soll das
 * auch tun dürfen.
 */
function isMapLink(href: string): boolean {
  return /^\/(?:[a-z]{2}\/)?map\?/.test(href);
}

function renderLink(def: LinkDef, node: ReactNode): ReactNode {
  const href = def.href;
  if (!href) return node;
  const internal = href.startsWith('/') && !href.startsWith('//');
  const rel = [isMapLink(href) ? 'nofollow' : null, internal ? null : 'noopener noreferrer']
    .filter(Boolean)
    .join(' ');
  const target = !internal && def.blank ? '_blank' : undefined;
  if (internal) {
    const explicitLocale = href.match(/^\/(de|en)(?=\/|[?#]|$)/)?.[1] as 'de' | 'en' | undefined;
    const path = explicitLocale ? href.slice(3) || '/' : href;
    return <Link href={path.startsWith('/') ? path : `/${path}`} locale={explicitLocale} {...(rel ? { rel } : {})}>{node}</Link>;
  }
  return (
    <a href={href} {...(rel ? { rel } : {})} {...(target ? { target } : {})}>
      {node}
    </a>
  );
}

function renderEmailText(text: string): ReactNode {
  if (!text.includes(CONTACT_EMAIL)) return text;

  const parts = text.split(CONTACT_EMAIL);
  return parts.map((part, index) => (
    <Fragment key={index}>
      {part}
      {index < parts.length - 1 ? <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> : null}
    </Fragment>
  ));
}

function renderSpan(span: Span, key: number, markDefs: MarkDef[] = []): ReactNode {
  const marks = span.marks ?? [];
  const hasExplicitLink = marks.some((mark) =>
    markDefs.some((d) => d._key === mark && d._type === 'link')
  );
  const text = normalizeDisplayText(span.text ?? '');
  let node: ReactNode = hasExplicitLink ? text : renderEmailText(text);
  for (const mark of marks) {
    if (mark === 'strong') node = <strong>{node}</strong>;
    else if (mark === 'em') node = <em>{node}</em>;
    else {
      // Annotation mark (key into markDefs) — currently only `link`.
      const def = markDefs.find((d) => d._key === mark);
      if (def && def._type === 'link') node = renderLink(def as LinkDef, node);
    }
  }
  return <span key={key}>{node}</span>;
}

function renderChildren(children: Span[] = [], markDefs: MarkDef[] = []): ReactNode {
  return children.map((c, i) => renderSpan(c, i, markDefs));
}

/** Concatenated plain text of a block's spans — used for heading anchors. */
function headingText(children: Span[] = []): string {
  return normalizeDisplayText(children.map((c) => c.text ?? '').join(''));
}

/** An h2 that reads „Name – wofür" comes out in three parts, so a page can set
 *  the name as the headline and the rest as its deck (the article does, see
 *  NewsArticleShell.module.css). The text stays exactly the heading,
 *  separator included — for the anchor, for screen readers and on pages that
 *  style none of the parts.
 *
 *  Most guide headings are bolded whole in the Studio; in a heading that adds
 *  nothing, so `strong` may go. A link or `em` would be lost — those headings
 *  stay as they are. */
function renderHeading(children: Span[] = [], markDefs: MarkDef[] = []): ReactNode {
  const plain = children.every((c) => (c.marks ?? []).every((mark) => mark === 'strong'));
  const parts = plain ? splitHeading(headingText(children)) : null;
  if (!parts) return renderChildren(children, markDefs);
  return (
    <>
      <span data-heading="name">{parts.name}</span>
      <span data-heading="separator">{parts.separator}</span>
      <span data-heading="deck">{parts.deck}</span>
    </>
  );
}

/** Deterministic ASCII anchor slug. Shared by the renderer (heading ids) and
 *  the article TOC so the #-links line up. */
function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Handles block-level style (h2/h3/blockquote/normal), listItem (number/bullet),
// and inline marks (strong/em + link). Inline `mustEatCard` / `spotCard` blocks
// are delegated to the optional `renderMustEatCard` / `renderSpotCard` render-
// props (so this stays presentation-agnostic); callers that don't pass them
// simply skip those blocks. Inline `image` blocks work the same way via
// `renderImage`, `articleCard` via `renderArticleCard`. Other unknown types skip.
export function PortableTextRenderer({
  blocks,
  renderMustEatCard,
  renderSpotCard,
  renderImage,
  renderImageGroup,
  renderArticleCard,
}: {
  blocks?: PortableTextBlock[];
  renderMustEatCard?: (block: MustEatCardBlock) => ReactNode;
  renderSpotCard?: (block: SpotCardBlock) => ReactNode;
  renderImage?: (block: ArticleImageBlock) => ReactNode;
  renderImageGroup?: (blocks: ArticleImageBlock[], between?: ReactNode) => ReactNode;
  renderArticleCard?: (block: ArticleCardBlock) => ReactNode;
}) {
  if (!blocks?.length) return null;

  const out: ReactNode[] = [];
  let listBlocks: Block[] = [];

  // Ein Fazit ist keine weitere Kapitelüberschrift, sondern der Schluss des
  // Textes — die Überschrift wird zum Etikett, und die Absätze darunter gehören
  // in denselben Block statt als Geschwister daneben. Solange einer offen ist,
  // laufen alle Knoten in seinen Körper; die nächste Überschrift schliesst ihn.
  let conclusion: { id: string; label: ReactNode; body: ReactNode[] } | null = null;
  const sink = () => (conclusion ? conclusion.body : out);

  const flushConclusion = () => {
    if (!conclusion) return;
    const done = conclusion;
    conclusion = null;
    out.push(
      <aside key={`conclusion-${out.length}`} id={done.id} data-block="conclusion">
        <p data-block="conclusion-label">{done.label}</p>
        {done.body}
      </aside>
    );
  };

  const flushList = () => {
    if (!listBlocks.length) return;
    let cursor = 0;
    const levelOf = (block: Block) => Math.max(1, block.level ?? 1);
    const renderLists = (level: number): ReactNode[] => {
      const lists: ReactNode[] = [];
      while (cursor < listBlocks.length && levelOf(listBlocks[cursor]) >= level) {
        const Tag = listBlocks[cursor].listItem === 'number' ? 'ol' : 'ul';
        const items: ReactNode[] = [];
        while (cursor < listBlocks.length && levelOf(listBlocks[cursor]) >= level) {
          const block = listBlocks[cursor];
          const tag = block.listItem === 'number' ? 'ol' : 'ul';
          if (tag !== Tag) break;
          cursor++;
          const nested = cursor < listBlocks.length && levelOf(listBlocks[cursor]) > level
            ? renderLists(levelOf(listBlocks[cursor])) : null;
          items.push(<li key={block._key ?? cursor}>{renderChildren(block.children, block.markDefs)}{nested}</li>);
        }
        lists.push(<Tag key={lists.length}>{items}</Tag>);
      }
      return lists;
    };
    const target = sink();
    target.push(<Fragment key={`list-${target.length}`}>{renderLists(1)}</Fragment>);
    listBlocks = [];
  };

  for (let index = 0; index < blocks.length; index++) {
    const raw = blocks[index] as Block;
    if (raw._type === 'mustEatCard') {
      flushList();
      const card = renderMustEatCard?.(raw as unknown as MustEatCardBlock);
      if (card) sink().push(<Fragment key={raw._key ?? sink().length}>{card}</Fragment>);
      continue;
    }
    if (raw._type === 'spotCard') {
      flushList();
      flushConclusion();
      const card = renderSpotCard?.(raw as unknown as SpotCardBlock);
      if (card) sink().push(<Fragment key={raw._key ?? sink().length}>{card}</Fragment>);
      continue;
    }
    if (raw._type === 'articleCard') {
      flushList();
      // Ein Verweis auf den nächsten Artikel gehört nicht ins Fazit: Er
      // schließt es und steht für sich.
      flushConclusion();
      const card = renderArticleCard?.(raw as unknown as ArticleCardBlock);
      if (card) sink().push(<Fragment key={raw._key ?? sink().length}>{card}</Fragment>);
      continue;
    }
    if (raw._type === 'image') {
      flushList();
      const images = [raw as unknown as ArticleImageBlock];
      let between: ReactNode;
      if (renderImageGroup) {
        const paragraph = blocks[index + 1] as Block | undefined;
        const second = blocks[index + 2];
        // Zwei einzelne Fotos ohne Bildunterschrift mit genau einem Absatz
        // dazwischen bilden ein Desktop-Paar. Bestehende Bildreihen bleiben ganz.
        if (images[0].imageUrl && !images[0].caption
          && paragraph?._type === 'block' && !paragraph.listItem
          && (paragraph.style ?? 'normal') === 'normal' && headingText(paragraph.children).trim()
          && second?._type === 'image' && second.imageUrl && !second.caption
          && blocks[index + 3]?._type !== 'image') {
          between = <p>{renderChildren(paragraph.children, paragraph.markDefs)}</p>;
          images.push(second as ArticleImageBlock);
          index += 2;
        }
        while (!between && blocks[index + 1]?._type === 'image') {
          images.push(blocks[++index] as unknown as ArticleImageBlock);
        }
      }
      const figure = renderImageGroup ? renderImageGroup(images, between) : renderImage?.(images[0]);
      if (figure) sink().push(<Fragment key={raw._key ?? sink().length}>{figure}</Fragment>);
      continue;
    }
    if (raw._type !== 'block') {
      flushList();
      continue;
    }

    if (raw.listItem) {
      listBlocks.push(raw);
      continue;
    }

    flushList();
    const style = raw.style ?? 'normal';
    if (style === 'conclusion') {
      flushConclusion();
      conclusion = {
        id: slugifyHeading(headingText(raw.children)),
        label: renderChildren(raw.children, raw.markDefs),
        body: [],
      };
      continue;
    }
    if (style === 'h2' || style === 'h3') flushConclusion();
    const target = sink();
    const key = raw._key ?? target.length;
    if (style === 'h2')
      target.push(
        <h2 key={key} id={slugifyHeading(headingText(raw.children))}>
          {renderHeading(raw.children, raw.markDefs)}
        </h2>
      );
    else if (style === 'h3')
      target.push(
        <h3 key={key} id={slugifyHeading(headingText(raw.children))}>
          {renderChildren(raw.children, raw.markDefs)}
        </h3>
      );
    else if (style === 'blockquote')
      target.push(<blockquote key={key}>{renderChildren(raw.children, raw.markDefs)}</blockquote>);
    else target.push(<p key={key}>{renderChildren(raw.children, raw.markDefs)}</p>);
  }

  flushList();
  flushConclusion();
  return <>{out}</>;
}

/** The article's h2 chapters with the same anchor ids the renderer emits, so
 *  the rail's jump list and the headings can't drift apart. h3 stays out — the
 *  rail is a chapter list, not an outline. */
export function extractHeadings(blocks?: PortableTextBlock[]): { id: string; text: string }[] {
  if (!blocks?.length) return [];
  const seen = new Set<string>();
  const out: { id: string; text: string }[] = [];
  for (const raw of blocks as Block[]) {
    // 'conclusion' zaehlt mit: die Ueberschrift verschwindet nicht, sie wird zum
    // Etikett des Schlussblocks — und traegt dieselbe Ankerkennung.
    if (raw._type !== 'block' || raw.listItem) continue;
    if (raw.style !== 'h2' && raw.style !== 'conclusion') continue;
    const text = headingText(raw.children).trim();
    const id = slugifyHeading(text);
    if (!text || !id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, text });
  }
  return out;
}
