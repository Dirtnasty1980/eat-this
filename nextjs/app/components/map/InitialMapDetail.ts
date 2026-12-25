import { createContext } from 'react';
import type MapSheetDetail from './MapSheetDetail';
import type MustEatDetail from './MustEatDetail';

// A deep link hydrates with the same detail components that painted the HTML.
export const InitialMapDetail = createContext<{
  Sheet: typeof MapSheetDetail;
  Card?: typeof MustEatDetail;
} | null>(null);
