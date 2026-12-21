'use client';

import { useAuth } from '@/lib/auth';
import { useFavorites } from '@/lib/map/useFavorites';
import { HeartIcon } from './map/icons';

export default function SpotFavorite({ spot, locale }: {
  spot: { _id: string; name: string; slug: string; photo?: string; district?: string };
  locale: 'de' | 'en';
}) {
  const { user } = useAuth();
  const { favoriteIds, toggle } = useFavorites(user?.uid ?? null);
  const { _id, name, slug, photo, district } = spot;
  const saved = favoriteIds.has(_id);
  return (
    <button type="button" aria-pressed={saved}
      aria-label={locale === 'de' ? `${name} merken` : `Save ${name}`}
      onClick={() => void toggle({ _id, name, slug, photo, district })}>
      <HeartIcon filled={saved} />
    </button>
  );
}
