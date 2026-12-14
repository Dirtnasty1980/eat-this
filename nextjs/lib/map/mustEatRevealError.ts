export class MustEatRevealError extends Error {
  constructor(readonly reason: 'per_minute' | 'per_day' | 'unavailable' | 'network') {
    super(reason);
  }
}
