// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
vi.mock('next-intl', () => ({
  useLocale: () => 'de',
  useTranslations: () => (key: string) => key,
}));
vi.mock('@/lib/map/useFavorites', () => ({ useFavorites: vi.fn() }));
vi.mock('@/app/components/MapIntentLink', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
import { ProfileSpotsContent } from './ProfileSpots';
afterEach(cleanup);
it('searches saved spots by name, district and personal note', () => {
  render(
    <ProfileSpotsContent
      restaurantsById={new Map()}
      loading={false}
      toggle={vi.fn()}
      updateNote={vi.fn()}
      favorites={[
        { restaurantId: 'a', name: 'SOFI', district: 'Mitte', note: 'Croissant' },
        {
          restaurantId: 'b',
          name: 'EIVGI’S',
          district: 'Schöneberg',
          note: 'Sabich',
        },
      ]}
    />
  );
  expect(screen.queryByRole('searchbox')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'spotsSearch' }));
  expect(document.activeElement).toBe(screen.getByRole('searchbox'));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Schöneberg Sabich' } });
  expect(screen.queryByText('SOFI')).toBeNull();
  expect(screen.getByText('EIVGI’S')).toBeTruthy();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Sofi Sabich' } });
  expect(screen.getByRole('status').textContent).toBe('searchEmpty');
  expect(screen.queryByText('spotsMap')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'spotsReset' }));
  expect(screen.getByText('SOFI')).toBeTruthy();
});

it('keeps the banner and opens the full map when the last favorite is removed', () => {
  const props = {
    restaurantsById: new Map([['a', { slug: 'sofi', lat: 52.52, lng: 13.4 }]]),
    loading: false,
    toggle: vi.fn(),
    updateNote: vi.fn(),
  };
  const { rerender } = render(
    <ProfileSpotsContent {...props} favorites={[{ restaurantId: 'a', name: 'SOFI' }]} />
  );
  const banner = screen.getByRole('link', { name: 'spotsMap' });
  expect(banner.parentElement?.textContent).toContain('SOFI');

  rerender(<ProfileSpotsContent {...props} favorites={[]} />);
  expect(screen.getByRole('link', { name: 'spotsMap' })).toBe(banner);
  expect(banner.getAttribute('href')).toBe('/map');
  expect(banner.textContent).toBe('spotsMap');
  expect(banner.parentElement?.textContent).toContain('OpenStreetMap');
  expect(banner.parentElement?.textContent).not.toContain('SOFI');
  expect(screen.getAllByRole('link')).toHaveLength(1);
  expect(screen.getByRole('heading', { name: 'emptySpots' })).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('emptySpotsHint');
});

it('links to the saved map and spot, saves notes on blur and confirms removal', async () => {
  const updateNote = vi.fn().mockResolvedValue(undefined);
  const toggle = vi.fn().mockResolvedValue(true);
  render(
    <ProfileSpotsContent
      restaurantsById={new Map([['a', { slug: 'sofi', lat: 52.52, lng: 13.4 }]])}
      loading={false}
      toggle={toggle}
      updateNote={updateNote}
      favorites={[{ restaurantId: 'a', name: 'SOFI' }]}
    />
  );
  expect(screen.getByRole('link', { name: 'spotsMap' }).getAttribute('href')).toBe('/map?saved=1');
  expect(screen.getByRole('link', { name: 'SOFI' }).getAttribute('href')).toBe('/map?r=sofi');
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: ' Croissant ' } });
  fireEvent.blur(screen.getByRole('textbox'));
  await screen.findByText('spotNoteSaved');
  expect(updateNote).toHaveBeenCalledWith('a', 'Croissant');
  fireEvent.click(screen.getByRole('button', { name: 'removeSaved' }));
  fireEvent.click(screen.getByText('spotKeep'));
  fireEvent.click(screen.getByRole('button', { name: 'removeSaved' }));
  expect(toggle).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('spotRemove'));
  await waitFor(() => expect(screen.queryByText('spotRemove')).toBeNull());
  expect(toggle).toHaveBeenCalledWith(expect.objectContaining({ _id: 'a' }));
});

const oldPhoto = 'https://cdn.sanity.io/images/test/staging/old-800x800.jpg';
const currentPhoto = 'https://cdn.sanity.io/images/test/staging/current-1200x800.jpg';

it('uses standard labels with current metadata, notes and a separate removal action', () => {
  const { container } = render(
    <ProfileSpotsContent
      restaurantsById={new Map([['a', {
        slug: 'fleischerei', district: 'Prenzlauer Berg', cuisineType: 'Steakhouse',
        priceRange: { min: 30, max: 90 }, mustEatCount: 1, photo: currentPhoto,
      }]])}
      loading={false}
      toggle={vi.fn()}
      updateNote={vi.fn()}
      favorites={[{ restaurantId: 'a', name: 'Fleischerei', note: 'Schnitzel' }]}
    />
  );
  const label = container.querySelector('[data-spot-variant="standard"]')!;
  expect(label.querySelector('a')?.getAttribute('href')).toBe('/map?r=fleischerei');
  expect(label.textContent).toContain('Prenzlauer Berg');
  expect(label.textContent).toContain('Steakhouse · 30–90 €');
  expect(label.querySelector('em')?.textContent).toBe('Must Eat.');
  expect(label.querySelector('a button')).toBeNull();
  expect(label.querySelector('button[aria-expanded]')).not.toBeNull();
  expect(screen.getByDisplayValue('Schnitzel')).toBeTruthy();
});

it('shows the current catalog photo in place of an older saved URL', () => {
  const catalog = new Map([['a', { slug: 'sofi', photo: currentPhoto }]]);
  const { container } = render(
    <ProfileSpotsContent
      restaurantsById={catalog}
      loading={false}
      toggle={vi.fn()}
      updateNote={vi.fn()}
      favorites={[{ restaurantId: 'a', name: 'SOFI', slug: 'old-sofi', photo: oldPhoto }]}
    />
  );
  const image = container.querySelector('img');
  expect(image?.getAttribute('src') ?? '').toContain('current-1200x800.jpg');
  expect(image?.getAttribute('srcset') ?? '').toContain('current-1200x800.jpg');
  expect(screen.getByRole('link', { name: 'SOFI' }).getAttribute('href')).toBe('/map?r=sofi');
});

it('keeps a saved favorite without its old photo if it leaves the catalog', () => {
  const { container } = render(
    <ProfileSpotsContent
      restaurantsById={new Map()}
      loading={false}
      toggle={vi.fn()}
      updateNote={vi.fn()}
      favorites={[{ restaurantId: 'a', name: 'SOFI', slug: 'sofi', photo: oldPhoto }]}
    />
  );

  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByRole('link', { name: 'SOFI' }).getAttribute('href')).toBe('/map?r=sofi');
});

it('hides the photo if the current image fails to load', () => {
  const { container } = render(
    <ProfileSpotsContent
      restaurantsById={new Map([['a', { slug: 'sofi', photo: currentPhoto }]])}
      loading={false}
      toggle={vi.fn()}
      updateNote={vi.fn()}
      favorites={[{ restaurantId: 'a', name: 'SOFI', photo: oldPhoto }]}
    />
  );

  const image = container.querySelector('img')!;
  expect(image.getAttribute('src')).toContain('current-1200x800.jpg');
  fireEvent.error(image);
  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByRole('link', { name: 'SOFI' }).getAttribute('href')).toBe('/map?r=sofi');
});

it('does not reuse a saved photo when the current catalog no longer offers it', () => {
  const { container } = render(
    <ProfileSpotsContent
      restaurantsById={new Map([['a', { slug: 'sofi' }]])}
      loading={false}
      toggle={vi.fn()}
      updateNote={vi.fn()}
      favorites={[{ restaurantId: 'a', name: 'SOFI', photo: oldPhoto }]}
    />
  );

  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByRole('link', { name: 'SOFI' })).toBeTruthy();
});

it('saves on idle and keeps a failed draft available for retry', async () => {
  const updateNote = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValue(undefined);
  render(
    <ProfileSpotsContent
      restaurantsById={new Map()}
      loading={false}
      toggle={vi.fn()}
      updateNote={updateNote}
      favorites={[{ restaurantId: 'a', name: 'SOFI', note: 'Alt' }]}
    />
  );
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Neu' } });
  await screen.findByRole('alert', {}, { timeout: 2000 });
  expect(screen.getByDisplayValue('Neu')).toBeTruthy();
  fireEvent.click(screen.getByText('spotNoteRetry'));
  await screen.findByText('spotNoteSaved');
  expect(updateNote).toHaveBeenCalledTimes(2);
  expect(updateNote).toHaveBeenLastCalledWith('a', 'Neu');
});

it('labels nearby spots separately in the banner', () => {
  render(
    <ProfileSpotsContent
      restaurantsById={
        new Map([
          ['a', { slug: 'sofi', lat: 52.52, lng: 13.4 }],
          ['b', { slug: 'basta', lat: 52.521, lng: 13.4 }],
        ])
      }
      loading={false}
      toggle={vi.fn()}
      updateNote={vi.fn()}
      favorites={[
        { restaurantId: 'a', name: 'SOFI' },
        { restaurantId: 'b', name: 'Bar Basta' },
      ]}
    />
  );
  const banner = screen.getByRole('link', { name: 'spotsMap' });
  expect(banner.parentElement?.textContent).toContain('SOFI');
  expect(banner.parentElement?.textContent).toContain('Bar Basta');
});

it('keeps the latest edit when a previous note is still saving', async () => {
  let finish!: () => void;
  const firstWrite = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const updateNote = vi.fn().mockReturnValueOnce(firstWrite).mockResolvedValue(undefined);
  render(
    <ProfileSpotsContent
      restaurantsById={new Map()}
      loading={false}
      toggle={vi.fn()}
      updateNote={updateNote}
      favorites={[{ restaurantId: 'a', name: 'SOFI' }]}
    />
  );
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'Kaffee' } });
  fireEvent.blur(input);
  await waitFor(() => expect(updateNote).toHaveBeenCalledWith('a', 'Kaffee'));
  fireEvent.change(input, { target: { value: 'Kaffee und Croissant' } });
  fireEvent.blur(input);
  expect(updateNote).toHaveBeenCalledTimes(1);
  finish();
  await screen.findByText('spotNoteSaved');
  expect(updateNote).toHaveBeenLastCalledWith('a', 'Kaffee und Croissant');
});
