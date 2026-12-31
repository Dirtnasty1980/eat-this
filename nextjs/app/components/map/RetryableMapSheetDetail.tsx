import { InitialMapDetail } from './InitialMapDetail';
import { Component, Suspense, type ComponentProps, type ContextType } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { mustEatDetailSrc } from '@/lib/must-eat/cardImage';
import { mapCardThumbnail } from '@/lib/map/mustEatPeek';
import { normalizeName } from '@/lib/normalizeName';
import { CloseIcon } from './icons';
import { MustEatHeading, MustEatRestaurant, TakeCardPreviewTap } from './MustEatDetailParts';
import card from './MustEatDetail.module.css';
import mount from './MapSheetDetail.module.css';
import RestaurantHero from './RestaurantHero';
import type MapSheetDetail from './MapSheetDetail';
import styles from './MapSheet.module.css';

type Props = ComponentProps<typeof MapSheetDetail> & { locale: string; retryVersion: number; onRetry: () => void };

// Das Motiv aus dem Spot ist bereits im Bildcache. Die Plätze für Karte,
// Überschrift und Restaurant entsprechen dem interaktiven Detail.
function CardPreview({
  mustEat, unlockedIds, mustEatPosition, onClose, onViewRestaurant, uid, onTap,
}: Extract<ComponentProps<typeof MapSheetDetail>, { kind: 'mustEat' }> & { onTap: () => void }) {
  const t = useTranslations('map');
  const face = unlockedIds.has(mustEat._id) ? mustEat.image : undefined;
  const { district } = mustEat.restaurant;
  const back = '/pics/card-back.webp?v=20261028';
  return (
    <div className={`${mount.detailMount} ${mount.detailMountMustEat}`} data-card-preview="">
      <div className={card.detail}>
        <button type="button" className={card.fdClose} aria-label={t('toSpot')} onClick={onClose}>
          <CloseIcon />
        </button>
        <div className={card.scroll} aria-busy="true">
          <div className={card.fdHeroWrap}>
            <div className={card.fdCardStack}>
              <img className={`${card.fdStackCard} ${card.fdStackCardOne}`} src={back} alt="" />
              <img className={`${card.fdStackCard} ${card.fdStackCardThree}`} src={back} alt="" />
              <button type="button" className={face ? card.fdHero : `${card.fdHero} ${card.fdHeroLocked}`}
                aria-label={face ? t('zoomCard') : uid ? t('revealHere') : t('starterCta')} onClick={onTap}>
                <img src={mapCardThumbnail(face)} alt="" />
                <img className={card.fdStackCard} src={mustEatDetailSrc(face) || back} fetchPriority="high" alt="" />
              </button>
            </div>
          </div>
          <div className={card.fdMid}>
            <MustEatHeading district={district} position={mustEatPosition}
              slotText={face && mustEat.dish ? normalizeName(mustEat.dish) : t('proximityAway')} />
          </div>
          <MustEatRestaurant restaurant={mustEat.restaurant} onViewRestaurant={onViewRestaurant} />
        </div>
      </div>
    </div>
  );
}

// React.lazy remembers a rejected import. Each new attempt gets its own loader.
const createDetail = () => dynamic(() => import('./MapSheetDetail'));

function previewKey(props: Props) {
  if (props.kind !== 'mustEat') return null;
  const id = props.mustEat._id;
  return JSON.stringify([props.viewerKey, id, props.unlockedIds.has(id), props.retryVersion]);
}

export default class RetryableMapSheetDetail extends Component<Props> {
  static contextType = InitialMapDetail;
  declare context: ContextType<typeof InitialMapDetail>;
  state = { failed: false, Detail: createDetail() };
  private pendingTap: string | null = null;
  private takePreviewTap = () => {
    const key = this.pendingTap;
    this.pendingTap = null;
    return key !== null && key === previewKey(this.props);
  };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(previous: Props) {
    if (this.pendingTap && (this.state.failed || this.pendingTap !== previewKey(this.props))) {
      this.pendingTap = null;
    }
    if (!this.state.failed) return;
    const id = (p: Props) => p.kind === 'restaurant' ? p.restaurant._id : p.mustEat._id;
    if (previous.retryVersion !== this.props.retryVersion || id(previous) !== id(this.props)) {
      this.setState({ failed: false, Detail: createDetail() });
    }
  }

  render() {
    const { locale, onRetry, ...props } = this.props;
    const english = locale === 'en';
    const title = props.kind === 'restaurant' ? props.restaurant.name : props.mustEat.restaurant.name;
    if (this.state.failed) {
      return <div ref={props.contentRef} className={styles.detailError} data-sheet-content="">
        <h2 className="et-info-title" data-punctuated={/[.!?…]$/u.test(title) || undefined}>{title}</h2>
        <p role="status">{english ? 'Spot details could not be loaded.' : 'Die Spotdetails konnten nicht geladen werden.'}</p>
        <button type="button" className="et-btn et-btn-sm" onClick={onRetry}>
          {english ? 'Retry spot details' : 'Spotdetails erneut laden'}
        </button>
        {props.kind === 'mustEat' && (
          <button type="button" className="et-btn et-btn-sm" onClick={props.onClose}>
            {english ? 'Back' : 'Zurück'}
          </button>
        )}
      </div>;
    }
    const Detail = this.context?.Sheet ?? this.state.Detail;
    const preview = props.kind === 'restaurant'
      ? <div data-detail-root="preview" aria-busy="true">
          <RestaurantHero restaurant={props.restaurant} locale={locale}
            pendingGallery={props.restaurant.hasGallery} previewPhoto={props.restaurant.photo} />
        </div>
      : <CardPreview {...props} onTap={() => { this.pendingTap = previewKey(this.props); }} />;
    return <Suspense fallback={preview}>
      <TakeCardPreviewTap.Provider value={this.takePreviewTap}>
        <Detail {...props} />
      </TakeCardPreviewTap.Provider>
    </Suspense>;
  }
}
