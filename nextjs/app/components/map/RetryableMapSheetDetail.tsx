import { InitialMapDetail } from './InitialMapDetail';
import { Component, Suspense, type ComponentProps, type ContextType } from 'react';
import dynamic from 'next/dynamic';
import RestaurantHero from './RestaurantHero';
import type MapSheetDetail from './MapSheetDetail';
import styles from './MapSheet.module.css';

type Props = ComponentProps<typeof MapSheetDetail> & { locale: string; retryVersion: number; onRetry: () => void };

// React.lazy remembers a rejected import. Each new attempt gets its own loader.
const createDetail = () => dynamic(() => import('./MapSheetDetail'));

export default class RetryableMapSheetDetail extends Component<Props> {
  static contextType = InitialMapDetail;
  declare context: ContextType<typeof InitialMapDetail>;
  state = { failed: false, Detail: createDetail() };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(previous: Props) {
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
      : <div className={styles.detailError} aria-busy="true"><h2 className="et-info-title" data-punctuated={/[.!?…]$/u.test(title) || undefined}>{title}</h2></div>;
    return <Suspense fallback={preview}>
      <Detail {...props} />
    </Suspense>;
  }
}
