// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXPLORATION_SETTLE_MS, useExplorationSettled } from '../useExplorationSettled';

const wheel = () => window.dispatchEvent(new Event('wheel'));
const touchmove = () => window.dispatchEvent(new Event('touchmove'));
const mouseDrag = (buttons: number) =>
  window.dispatchEvent(Object.assign(new Event('pointermove'), { buttons }));

describe('useExplorationSettled', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('bleibt ohne Geste aus', () => {
    const { result } = renderHook(() => useExplorationSettled(true));
    act(() => vi.advanceTimersByTime(60_000));
    expect(result.current).toBe(false);
  });

  it('schaltet erst, wenn die Geste zur Ruhe gekommen ist', () => {
    const { result } = renderHook(() => useExplorationSettled(true));
    act(() => touchmove());
    act(() => vi.advanceTimersByTime(EXPLORATION_SETTLE_MS - 100));
    // Weiter gewischt: die Frist beginnt von vorn.
    act(() => touchmove());
    act(() => vi.advanceTimersByTime(EXPLORATION_SETTLE_MS - 100));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(100));
    expect(result.current).toBe(true);
  });

  it('zählt Scrollrad und Ziehen mit der Maus, aber keine blosse Mausbewegung', () => {
    const hover = renderHook(() => useExplorationSettled(true));
    act(() => mouseDrag(0));
    act(() => vi.advanceTimersByTime(EXPLORATION_SETTLE_MS));
    expect(hover.result.current).toBe(false);

    act(() => mouseDrag(1));
    act(() => vi.advanceTimersByTime(EXPLORATION_SETTLE_MS));
    expect(hover.result.current).toBe(true);

    const scrolled = renderHook(() => useExplorationSettled(true));
    act(() => wheel());
    act(() => vi.advanceTimersByTime(EXPLORATION_SETTLE_MS));
    expect(scrolled.result.current).toBe(true);
  });

  it('wartet auch bei einer zweiten Geste auf das Loslassen beider Finger', () => {
    const { result } = renderHook(() => useExplorationSettled(true));
    const pointer = (type: string, pointerId: number) =>
      window.dispatchEvent(Object.assign(new Event(type), { pointerId }));
    act(() => wheel());
    act(() => vi.advanceTimersByTime(1700));
    act(() => {
      pointer('pointerdown', 1);
      pointer('pointerdown', 2);
      pointer('pointerup', 1);
      vi.advanceTimersByTime(5000);
    });
    expect(result.current).toBe(false);
    act(() => pointer('pointerup', 2));
    act(() => vi.advanceTimersByTime(EXPLORATION_SETTLE_MS - 1));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(true);
  });

  it('verwirft eine laufende Frist beim Öffnen der Suche', () => {
    const { result, rerender } = renderHook(enabled => useExplorationSettled(enabled), { initialProps: true });
    act(() => touchmove());
    rerender(false);
    rerender(true);
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current).toBe(false);
  });
});
