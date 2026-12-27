import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import BuddyAvatar from './BuddyAvatar';

it('renders a complete portrait even before hydration and defers the stage image', () => {
  const html = renderToStaticMarkup(<BuddyAvatar mood="greeting" lazy />);
  expect(html).toContain('src="/buddy/remy.webp"');
  expect(html).toContain('loading="lazy"');
  expect(html).toContain('aria-hidden="true"');
  expect(html).not.toContain('expressions.webp');
});

it('keeps one eager portrait through chat state changes', () => {
  for (const mood of ['thinking', 'talking', 'happy', 'idle'] as const) {
    const html = renderToStaticMarkup(<BuddyAvatar mood={mood} />);
    expect(html).toContain(`data-mood="${mood}"`);
    expect(html.match(/<img /g)).toHaveLength(1);
    expect(html).toContain('src="/buddy/remy.webp"');
    expect(html).toContain('loading="eager"');
  }
});
