// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MapRestaurant } from '@/lib/types';
import MapSearchSuggestions from './MapSearchSuggestions';

const spot = (partial: Partial<MapRestaurant>) =>
  ({ _id: 'x', name: 'x', lat: 0, lng: 0, ...partial }) as MapRestaurant;
const base = { query: 'x', terms: [], onTerm: () => {}, locale: 'de' as const, onPick: () => {} };

describe('MapSearchSuggestions', () => {
  it('zeigt Name, Bezirk und Küche und meldet den getippten Spot', () => {
    const onPick = vi.fn();
    const zola = spot({
      _id: 'zola',
      name: 'Zola',
      bezirk: { name: 'Prenzlauer Berg' } as MapRestaurant['bezirk'],
      cuisineType: 'Italian',
    });
    render(<MapSearchSuggestions {...base} spots={[zola]} onPick={onPick} />);

    expect(screen.getByText('Zola')).toBeTruthy();
    expect(screen.getByText('Prenzlauer Berg · Italienisch')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Zola/ }));
    expect(onPick).toHaveBeenCalledWith(zola);
  });

  it('nennt den Bezirk nicht doppelt, wenn er schon im Namen steht', () => {
    const aera = spot({
      name: 'AERA Charlottenburg',
      district: 'Charlottenburg',
      bezirk: { name: 'Charlottenburg' } as MapRestaurant['bezirk'],
    });
    render(<MapSearchSuggestions {...base} spots={[aera]} />);
    expect(screen.getByText('AERA')).toBeTruthy();
    expect(screen.queryByText('AERA Charlottenburg')).toBeNull();
  });

  it('setzt beide Filialen vor den Suchbegriff und behält die übrigen Treffer', () => {
    const spots = [
      spot({ _id: 'weak', name: 'Espresso Bar' }),
      spot({ _id: 'west', name: 'Bar Charlottenburg', district: 'Charlottenburg' }),
      spot({ _id: 'east', name: 'Bar Mitte', district: 'Mitte' }),
    ];
    const onTerm = vi.fn();
    render(<MapSearchSuggestions {...base} query=" bAr " spots={spots}
      terms={[{ label: 'Bar', kind: 'term' }]} onTerm={onTerm} />);
    const rows = screen.getAllByRole('button');
    expect(rows.map(row => row.textContent)).toEqual([
      'BarCharlottenburg', 'BarMitte', 'BarSuchbegriff', 'Espresso Bar',
    ]);
    fireEvent.click(rows[2]);
    expect(onTerm).toHaveBeenCalledWith('Bar');
  });

  it('setzt die gemeinsame Suche vor die Spots und übergibt den vollständigen Begriff', () => {
    const onTerm = vi.fn();
    const spots = ['Cocolo Ramen', 'Fukagawa Ramen', 'SORI Ramen'].map(name => spot({ name, _id: name }));
    render(<MapSearchSuggestions {...base} query="Ram" locale="en" spots={spots} onTerm={onTerm}
      terms={[{ label: 'ramen', kind: 'term', discoverCount: 3 }]} />);
    const rows = screen.getAllByRole('button');
    expect(rows.map(row => row.textContent)).toEqual([
      'ramenExplore all 3 spots', 'Cocolo Ramen', 'Fukagawa Ramen', 'SORI Ramen',
    ]);
    fireEvent.click(rows[0]);
    expect(onTerm).toHaveBeenCalledWith('ramen');
  });

  it('lässt einen einfachen Suchbegriff ohne Gruppentreffer hinter zwei Spots', () => {
    const spots = ['Cocolo Ramen', 'Fukagawa Ramen', 'SORI Ramen'].map(name => spot({ name, _id: name }));
    render(<MapSearchSuggestions {...base} query="Ramen" locale="en" spots={spots}
      terms={[{ label: 'ramen', kind: 'term' }]} />);
    expect(screen.getAllByRole('button').map(row => row.textContent)).toEqual([
      'Cocolo Ramen', 'Fukagawa Ramen', 'ramenSearch term', 'SORI Ramen',
    ]);
  });

  it('stellt das passende Gericht vor den Spot und die allgemeine Suche', () => {
    render(<MapSearchSuggestions {...base} query="Piz" spots={[spot({ name: 'Pizza Klub' })]}
      terms={[{ label: 'Pizza', kind: 'term' }, { label: 'Pizza Margherita', kind: 'dish' }]} />);
    expect(screen.getAllByRole('button').map(row => row.textContent)).toEqual([
      'Pizza MargheritaGericht', 'Pizza Klub', 'PizzaSuchbegriff',
    ]);
  });

  it('sagt es, wenn nichts passt', () => {
    render(<MapSearchSuggestions {...base} spots={[]} />);
    expect(screen.getByText('Kein Spot gefunden')).toBeTruthy();
  });

  it('hält den Fokus im Feld, bis der Tipp gelandet ist', () => {
    render(<MapSearchSuggestions {...base} spots={[spot({ name: 'Zola' })]} />);
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    screen.getByRole('button', { name: /Zola/ }).dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
  });

  /* Am Telefon ging das Wischen sonst an die Map oder Liste dahinter. */
  it('hält eine Geste fest, die die Vorschläge nicht bewegen kann', () => {
    render(<MapSearchSuggestions {...base} spots={[spot({ name: 'Zola' })]} />);
    const list = screen.getByRole('list');
    fireEvent.touchStart(list, { touches: [{ clientY: 200 }] });
    const move = new TouchEvent('touchmove', {
      bubbles: true,
      cancelable: true,
      touches: [{ clientY: 150 } as Touch],
    });
    list.dispatchEvent(move);
    expect(move.defaultPrevented).toBe(true);
  });
});
