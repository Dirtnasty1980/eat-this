// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, render, fireEvent, cleanup, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { BUDDY_ASK_EVENT } from '@/lib/buddy/homeStage';
import HubFragRemy from './HubFragRemy';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });
const show = (locale = 'de') => render(<NextIntlClientProvider locale={locale} messages={{}}><HubFragRemy /></NextIntlClientProvider>);

describe('HubFragRemy', () => {
  it('offers three questions without categories or rotating copy', () => {
    show();
    expect(screen.getByRole('heading').textContent).toBe('Hey, ich bin Remy.');
    expect(document.querySelectorAll('[data-fragremy-chips] button')).toHaveLength(3);
    expect(document.querySelector('[data-hub-categories]')).toBeNull();
    expect(document.querySelector('[data-remy-say]')).toBeNull();
  });
  it('uses a different expression for each question and resets on blur', () => {
    show();
    const buttons = document.querySelectorAll('[data-fragremy-chips] button');
    const figure = document.querySelector('[data-mood]')!;
    ['pizza', 'date', 'surprise'].forEach((expression, index) => {
      fireEvent.focus(buttons[index]);
      expect(figure.getAttribute('data-mood')).toBe(expression);
      fireEvent.blur(buttons[index]);
      expect(figure.getAttribute('data-mood')).toBe('idle');
    });
  });
  it('shows all 24 drawings and four one-shot studies only on request', () => {
    show();
    const button = screen.getByRole('button', { name: 'Remys nächste Pose zeigen' });
    expect(button.querySelector('picture')).toBeNull();
    for (const study of ['fries', 'shrug', 'espresso', 'turn']) {
      fireEvent.click(button);
      const source = button.querySelector('source')!;
      expect(source.getAttribute('srcset')).toBe(`/buddy/${study}.webp`);
      expect(source.media).toBe('(prefers-reduced-motion: no-preference)');
    }
    for (let i = 1; i <= 24; i++) {
      fireEvent.click(button);
      expect(button.querySelector('picture img')?.getAttribute('src')).toBe(`/buddy/pose-${i}.webp`);
    }
    fireEvent.focus(screen.getByRole('textbox'));
    expect(button.querySelector('picture')).toBeNull();
    expect(button.querySelector('[data-mood]')?.getAttribute('data-mood')).toBe('listening');
  });
  it('keeps the previous picture until the latest tap has loaded', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    show();
    const button = screen.getByRole('button', { name: 'Remys nächste Pose zeigen' });
    const ready = () => button.querySelector('picture img[data-ready]');
    fireEvent.click(button);
    const first = button.querySelector('picture img')!;
    fireEvent.load(first);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(ready()).toBe(first);
    const next = button.querySelector('picture img:not([data-ready])')!;
    fireEvent.load(next);
    expect(ready()).toBe(next);
    expect(button.querySelectorAll('picture')).toHaveLength(1);
    fireEvent.blur(button);
    expect(ready()).toBeNull();
  });
  it('lets the latest tap finish before resuming the spontaneous reactions', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    show();
    const button = screen.getByRole('button', { name: 'Remys nächste Pose zeigen' });
    const tap = () => {
      fireEvent.click(button);
      fireEvent.load(button.querySelector('picture img')!);
    };
    tap();
    vi.advanceTimersByTime(5000);
    tap();
    act(() => vi.advanceTimersByTime(1500));
    expect(button.querySelector('picture source')?.getAttribute('srcset')).toBe('/buddy/shrug.webp');
    act(() => vi.advanceTimersByTime(3000));
    expect(button.querySelector('picture')).toBeNull();
  });
  it('opens the selected question immediately with reduced motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn() }));
    const ask = vi.fn();
    window.addEventListener(BUDDY_ASK_EVENT, ask);
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Überrasch mich.' }));
    expect(ask).toHaveBeenCalledOnce();
    expect(ask.mock.calls[0][0].detail).toEqual({ question: 'Überrasch mich.' });
    window.removeEventListener(BUDDY_ASK_EVENT, ask);
  });
  it('sends trimmed free text and clears the input', () => {
    const ask = vi.fn();
    window.addEventListener(BUDDY_ASK_EVENT, ask);
    show();
    const input = screen.getByRole('textbox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '  Gute Ramen  ' } });
    fireEvent.submit(screen.getByRole('form'));
    expect(ask.mock.calls[0][0].detail).toEqual({ question: 'Gute Ramen' });
    expect(input.value).toBe('');
    window.removeEventListener(BUDDY_ASK_EVENT, ask);
  });
  it('does not submit an empty question', () => {
    const ask = vi.fn();
    window.addEventListener(BUDDY_ASK_EVENT, ask);
    show();
    fireEvent.submit(screen.getByRole('form'));
    expect(ask).not.toHaveBeenCalled();
    window.removeEventListener(BUDDY_ASK_EVENT, ask);
  });
  it('offers English questions and an accessible input', () => {
    show('en');
    expect(screen.getByRole('button', { name: 'Surprise me.' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Your question for Remy' })).toBeTruthy();
  });
});
