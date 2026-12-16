import { HOME_PREVIEW_IMAGE, HOME_PREVIEW_IMAGE_ALT, HOME_PREVIEW_IMAGE_PATH } from '@/lib/constants';
import { getPackContents } from '@/lib/sanity.server';
import { getLandingFaqs } from '@/lib/landing/faqs';
import SiteImage from './SiteImage';
import styles from './HubFaq.module.css';

interface Props {
  locale: 'de' | 'en';
}

export default async function HubFaq({ locale }: Props) {
  const { allBerlin } = await getPackContents();
  const faqs = getLandingFaqs(locale, allBerlin.mustEats);
  if (faqs.length === 0) return null;
  return (
    <section id="hub-faq" className={`homeV2 hv-section hv-wrap ${styles.section}`} data-hub-faq="">
      <div className={styles.board}>
        <div className={styles.intro}>
          <div className="hv-head">
            <h2 className="hv-title">
              {locale === 'de' ? 'Noch Fragen?' : 'Any questions?'}
            </h2>
          </div>
          <div className={styles.frame} data-faq-portrait="">
            <SiteImage
              className={styles.photo}
              src={HOME_PREVIEW_IMAGE_PATH}
              alt={HOME_PREVIEW_IMAGE_ALT[locale]}
              width={HOME_PREVIEW_IMAGE.width}
              height={HOME_PREVIEW_IMAGE.height}
              sizes="(max-width: 767.98px) calc(100vw - 48px), (max-width: 1536px) 32vw, 465px"
            />
          </div>
        </div>
        <div>
          {faqs.map((f) => (
            <details key={f.q} className={styles.item}>
              <summary className={styles.question}>{f.q}</summary>
              <p className={styles.answer}>{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
