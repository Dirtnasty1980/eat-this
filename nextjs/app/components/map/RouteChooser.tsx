'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '@/lib/i18n';
import { trackEvent } from '@/lib/analytics';
import type { MapRestaurant } from '@/lib/types';
import { spotRoutes } from './restaurantDetail.helpers';
import styles from './RouteChooser.module.css';

export default function RouteChooser({ spot, preview = false }: { spot: MapRestaurant; preview?: boolean }) {
  const { t, lang } = useTranslation();
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const element = dialog.current!;
    const button = trigger.current;
    element.showModal();
    return () => {
      element.close();
      button?.focus({ preventScroll: true });
    };
  }, [open]);

  const routes = spotRoutes(spot);
  const go = () => {
    trackEvent('restaurant_maps_clicked', { restaurant_id: spot._id, restaurant_slug: spot.slug });
    setOpen(false);
  };

  return (
    <>
      <button ref={trigger} type="button" aria-haspopup="dialog" data-preview-route={preview ? '' : undefined}
        className={preview ? 'et-btn et-btn-sm et-btn-text' : 'et-btn et-btn-sm et-btn-accent et-btn-route'}
        onClick={() => setOpen(true)}>
        {t('map.directions')}
      </button>
      {open && createPortal(
        <dialog ref={dialog} className={styles.chooser} data-route-chooser="" aria-modal="true"
          aria-label={lang === 'en' ? 'Choose a maps app' : 'Karten-App wählen'}
          onCancel={() => setOpen(false)}
          onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
          <div className={styles.choices}>
            <h2>{lang === 'en' ? 'Directions to' : 'Route zu'} {spot.name}</h2>
            <a className="et-btn et-btn-sm" href={routes.apple} onClick={go} target="_blank" rel="noopener noreferrer">
              {lang === 'en' ? 'Apple Maps' : 'Apple Karten'}
            </a>
            <a className="et-btn et-btn-sm" href={routes.google} onClick={go} target="_blank" rel="noopener noreferrer">
              Google Maps
            </a>
            <button type="button" className="et-btn et-btn-sm et-btn-text" onClick={() => setOpen(false)}>
              {lang === 'en' ? 'Cancel' : 'Abbrechen'}
            </button>
          </div>
        </dialog>, document.body
      )}
    </>
  );
}
