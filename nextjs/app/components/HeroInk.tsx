import styles from './HubSection.module.css';

// Centre lines traced over the two approved wordmarks. Only the mask moves,
// so the printed edges and stroke weights come from the original artwork.
// One row per pen stroke: time in ms, duration, single-line and two-line art.
const strokes: [number, number, string, string][] = [
  [0, 240, 'M6 28 Q15 64 34 111 L56 52 Q72 74 93 104 L98 15', 'M21 42 L62 163 L94 76 L149 152 L155 22'],
  [240, 135, 'M111 85 C158 74 166 43 139 51 C99 65 105 130 184 88', 'M174 123 C249 108 250 56 209 78 C151 111 177 181 281 129'],
  [427, 75, 'M238 18 Q231 76 242 101', 'M360 27 Q350 104 366 147'],
  [505, 55, 'M210 43 L262 42', 'M320 63 L394 61'],
  [568, 119, 'M270 79 C321 68 312 34 289 55 C256 91 296 101 324 89', 'M407 117 C482 101 470 49 434 81 C391 126 435 153 485 131'],
  [699, 89, 'M346 5 Q337 58 341 107', 'M517 9 Q505 79 511 155'],
  [798, 89, 'M370 8 Q360 51 369 107', 'M552 13 Q539 81 551 157'],
  [953, 60, 'M410 47 Q440 67 456 69', 'M611 69 Q658 99 680 100'],
  [1015, 147, 'M462 34 C462 101 463 123 402 134', 'M686 50 C686 133 691 182 599 196'],
  [1173, 135, 'M500 50 C479 47 458 112 497 98 C542 83 511 45 499 55', 'M744 74 C718 64 681 164 734 144 C804 122 758 66 743 81'],
  [1313, 142, 'M534 46 C527 83 555 145 574 46 Q580 86 592 102', 'M791 67 C782 130 828 195 850 69 Q859 124 877 148'],
  [1535, 190, 'M620 52 L640 107 L657 53 Q676 81 700 102 L698 34', 'M9 263 L37 341 L61 263 Q84 303 125 335 L121 236'],
  [1733, 134, 'M719 19 L717 94 Q731 15 771 92', 'M152 215 L151 324 Q170 216 228 320'],
  [1867, 147, 'M813 55 C804 32 763 82 781 84 Q795 86 815 51 Q816 76 828 94', 'M291 266 C274 230 209 310 249 308 Q272 300 293 262 Q296 301 312 322'],
  [2015, 75, 'M842 18 Q841 63 855 102', 'M332 212 Q330 279 351 335'],
  [2090, 50, 'M822 38 Q848 40 883 32', 'M303 242 Q337 245 392 233'],
  [2180, 75, 'M929 19 Q921 68 933 102', 'M460 213 Q449 282 467 335'],
  [2255, 49, 'M902 43 L952 43', 'M419 250 L493 248'],
  [2304, 115, 'M979 48 C962 57 945 103 984 86 C1016 69 990 35 978 56', 'M531 256 C506 269 480 338 543 311 C583 287 547 236 530 268'],
  [2476, 125, 'M1044 76 C1114 59 1078 38 1060 56 C1032 88 1072 110 1108 85', 'M628 297 C736 277 673 238 650 268 C613 314 674 343 721 313'],
  [2602, 135, 'M1151 54 C1139 34 1091 95 1118 95 Q1131 94 1155 49 Q1155 80 1170 88', 'M784 267 C766 234 702 326 732 325 Q756 329 789 259 Q790 300 810 315'],
  [2737, 78, 'M1185 16 Q1188 77 1194 106', 'M833 211 Q837 293 846 342'],
  [2815, 55, 'M1167 48 Q1199 39 1224 36', 'M807 256 Q858 242 889 239'],
];

export default function HeroInk() {
  return (
    <svg className={styles.ink} width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        {(['wide', 'narrow'] as const).map(layout => {
          const wide = layout === 'wide';
          return (
            <mask key={layout} id={`hero-ink-${layout}`} maskContentUnits="objectBoundingBox">
              {/* Keep the whole slogan readable while the ink darkens each stroke. */}
              <rect width="1" height="1" fill="white" opacity="0.65" />
              <g transform={wide ? `scale(${1 / 1235} ${1 / 140})` : `scale(${1 / 900} ${1 / 351})`}
                fill="none" stroke="white" strokeWidth={wide ? 15 : 21} strokeLinecap="round" strokeLinejoin="round">
                {strokes.map(([start, duration, desktop, phone]) => (
                  <path key={start} d={wide ? desktop : phone} pathLength="1"
                    style={{ animationDelay: `${start + 170}ms`, animationDuration: `${duration}ms` }} />
                ))}
              </g>
            </mask>
          );
        })}
      </defs>
    </svg>
  );
}
