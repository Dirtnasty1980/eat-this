// @vitest-environment jsdom
import { render, screen, cleanup } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import VisitHours from './VisitHours';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const slots = [
  { days: 'Mo', hours: 'Ruhetag' },
  { days: 'Di–So', hours: '12:00-14:00,18:00 – 22:00' },
];

it('ships the whole schedule and a time-independent label in the static page', () => {
  const html = renderToString(<VisitHours calendar={{ openingHours: slots }} locale="de" />);
  expect(html).toContain('Öffnungszeiten');
  expect(html).toContain('18:00 – 22:00');
  expect(html).not.toContain('Heute');
});

it('uses the Berlin day across midnight and localizes split shifts', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-14T23:15:00Z'));
  render(<VisitHours calendar={{ openingHours: slots }} locale="en" />);
  expect(document.querySelector('summary')?.textContent).toBe('Opening hours');
  const today = screen.getByText('Tue–Sun').closest('[aria-current="date"]');
  expect(Array.from(today!.querySelectorAll('dd span'), span => span.textContent))
    .toEqual(['12:00 – 14:00', '18:00 – 22:00']);
});

it('distinguishes a rest day from missing hours', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-14T12:15:00Z'));
  const { rerender } = render(<VisitHours calendar={{ openingHours: slots }} locale="de" />);
  expect(document.querySelector('summary')?.textContent).toBe('Öffnungszeiten');
  expect(document.querySelector('[aria-current="date"] dd')?.textContent).toBe('geschlossen');
  rerender(<VisitHours calendar={{ openingHours: slots.slice(1) }} locale="de" />);
  expect(document.querySelector('[aria-current="date"]')).toBeNull();
});

it('marks a dated closure as current in the schedule only', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-15T12:15:00Z'));
  const specialOpeningHours = [{ from: '2026-12-15', through: '2026-12-17', hours: 'closed' }];
  render(<VisitHours calendar={{ openingHours: slots, specialOpeningHours }} locale="de" />);
  expect(document.querySelector('summary')?.textContent).toBe('Öffnungszeiten');
  expect(document.querySelector('[aria-current="date"] dd')?.textContent).toBe('geschlossen');
  const current = document.querySelectorAll('[aria-current="date"]');
  expect(current).toHaveLength(1);
  expect(current[0].textContent).toContain('15.12.2026');
  expect(current[0].textContent).toContain('17.12.2026');
});

it('renders the full article schedule with both shifts visible and no disclosure', () => {
  render(<VisitHours expanded calendar={{ openingHours: slots }} locale="en" />);
  expect(screen.getByRole('heading', { name: 'Opening hours' })).toBeTruthy();
  expect(document.querySelector('details')).toBeNull();
  expect(screen.getByText('12:00 – 14:00')).toBeTruthy();
  expect(screen.getByText('18:00 – 22:00')).toBeTruthy();
  expect(screen.getByText('closed')).toBeTruthy();
});
