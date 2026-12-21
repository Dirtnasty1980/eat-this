'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { preload } from 'react-dom';
import styles from './FounderPortrait.module.css';

const portrait = '/pics/founder-cutout.webp';

export default function FounderPortrait({ locale }: { locale: 'de' | 'en' }) {
  const id = useId();
  const frame = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(false);
  const de = locale === 'de';
  const label = paused
    ? de
      ? 'Porträtanimation fortsetzen'
      : 'Resume portrait animation'
    : de
      ? 'Porträtanimation pausieren'
      : 'Pause portrait animation';
  preload(portrait, { as: 'image', fetchPriority: 'high' });

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    if (frame.current) observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div className={styles.portrait} ref={frame} data-playing={inView && !paused}>
      {/* Blender cutouts share the original texture. Solid fills cover the parts revealed at each joint. */}
      <svg
        viewBox="0 0 1040 1228"
        role="img"
        aria-label={de ? 'Der Gründer von Eat This am Tisch' : 'The founder of Eat This at a table'}
      >
        <defs>
          <image id={id} href={portrait} width="1040" height="1228" />
          <clipPath id={id + '-chair'}>
            <polygon points="152,337 277,354 243,415 232,420 222,447 222,470 240,514 282,533 270,569 199,668 156,653" />
          </clipPath>
          <clipPath id={id + '-stationary-leg'}>
            <polygon points="354,585 416,542 502,552 556,633 591,737 590,830 1040,920 1040,1228 219,1228 169,1038 165,988 172,954 208,934 211,869 227,878 293,731 307,704" />
          </clipPath>
          <clipPath id={id + '-jacket-tail'}>
            <polygon points="173,615 204,588 270,536 308,518 219,651 193,649 158,636" />
          </clipPath>
          <clipPath id={id + '-trousers'}>
            <polygon points="363,505 475,511 518,552 525,580 523,632 542,679 530,705 438,713 347,649 300,610 337,561 361,572 368,576 394,599 418,586 424,544 402,508" />
          </clipPath>
          <clipPath id={id + '-elbow'}>
            <polygon points="679,317 832,266 846,552 802,554 783,554 757,542 727,535 702,532 696,526 639,445 650,409 669,361" />
          </clipPath>
          <clipPath id={id + '-jacket'}>
            <polygon points="0,0 432,0 455,234 494,238 513,238 578,204 595,185 591,235 639,272 683,324 681,350 665,376 649,416 642,452 607,508 600,541 570,554 525,590 495,556 449,536 416,529 405,511 336,484 299,480 255,539 236,506 213,447 222,420 241,414 272,358 259,330 0,317" />
          </clipPath>
          <clipPath id={id + '-face'}>
            <polygon points="441,0 711,0 716,225 598,232 591,210 591,185 572,219 518,241 477,232 452,230" />
          </clipPath>
          <clipPath id={id + '-knee'}>
            <polygon points="284,518 304,506 317,505 334,510 352,521 367,567 368,594 345,626 311,708 272,795 229,879 195,867 145,836 122,821 173,731 220,649 274,543" />
          </clipPath>
          <clipPath id={id + '-loafer'}>
            <polygon points="153,831 167,838 193,852 208,884 207,942 121,1026 0,1040 0,892 120,866" />
          </clipPath>
          <clipPath id={id + '-resting-hand'}>
            <polygon points="253,538 272,492 304,470 351,482 399,501 421,548 418,570 411,584 404,582 399,590 390,593 387,586 380,585 375,576 375,572 368,570 364,539 349,519 321,507 305,508 283,525" />
          </clipPath>
          <clipPath id={id + '-table'}>
            <polygon points="523,590 554,569 561,558 585,546 621,537 657,532 705,532 754,542 783,555 810,555 848,556 870,495 1040,493 1040,925 590,835 608,671 548,650 521,634" />
          </clipPath>
        </defs>
        <use href={'#' + id} clipPath={'url(#' + id + '-chair)'} />
        <polygon points="220,406 268,366 282,362 274,432 220,454" fill="#f7b762" />
        <polygon points="190,620 223,631 226,760 190,775" fill="#211810" />
        <polygon points="193,622 232,631 223,760 193,774" fill="#f5b560" />
        <polygon points="211,770 238,727 238,921 211,921" fill="#f7b75d" />
        <polygon points="253,635 333,583 351,618 309,718 279,740" fill="#70594a" />
        <polygon points="232,715 321,685 308,738 274,753 231,781" fill="#f2ae54" />
        <polygon points="204,641 309,535 293,601 239,658" fill="#634c40" />
        <use href={'#' + id} clipPath={'url(#' + id + '-stationary-leg)'} />
        <use href={'#' + id} clipPath={'url(#' + id + '-jacket-tail)'} />
        <polygon
          points="275,526 312,488 380,491 462,496 522,542 545,600 512,650 381,641 341,622 301,620 257,601"
          fill="#715a4b"
        />
        <use href={'#' + id} clipPath={'url(#' + id + '-trousers)'} />
        <g className={styles.torso}>
          <g className={styles.elbow}>
            <polygon points="697,518 753,531 813,538 800,570 728,575 703,547" fill="#705749" />
          </g>
          <polygon points="513,568 576,519 595,537 592,585 515,620" fill="#715a4b" />
          <polygon points="528,311 675,330 653,446 599,515 563,517" fill="#715b4b" />
          <g className={styles.elbow}>
            <use href={'#' + id} clipPath={'url(#' + id + '-elbow)'} />
            <polygon points="701,524 734,532 782,543 807,550 803,564 749,560 706,543" fill="#705749" />
          </g>
          <use href={'#' + id} clipPath={'url(#' + id + '-jacket)'} />
          <polygon points="508,236 511,215 573,189 592,184 584,236 573,257 530,270" fill="#ffaa76" />
          <g className={styles.head}>
            <use href={'#' + id} clipPath={'url(#' + id + '-face)'} />
          </g>
        </g>
        <g className={styles.shin}>
          <polygon points="155,806 211,841 193,882 153,909 122,873" fill="#ffac75" />
          <use href={'#' + id} clipPath={'url(#' + id + '-knee)'} />
          <g className={styles.shoe}>
            <use href={'#' + id} clipPath={'url(#' + id + '-loafer)'} />
          </g>
        </g>
        <g className={styles.torso}>
          <use href={'#' + id} clipPath={'url(#' + id + '-resting-hand)'} />
        </g>
        <use href={'#' + id} clipPath={'url(#' + id + '-table)'} />
      </svg>
      <button
        type="button"
        className={styles.toggle}
        aria-label={label}
        title={label}
        onClick={() => setPaused((value) => !value)}
      />
    </div>
  );
}
