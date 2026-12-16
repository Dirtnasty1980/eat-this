// Brand typography is rendered locally; fonts never enter an email or deployment.
// Figma: Signup 2629:3084 / Login 2629:3308.
import React from 'react';
import { ImageResponse } from 'next/og';
import sharp from 'sharp';
import { readFile, writeFile, mkdir, readdir, unlink } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { loadBrandFont, BRAND_FONT_NAME } from '../lib/email/brandFont.ts';
import { COLOR } from '../emails/theme.ts';
const out = 'public/pics/email';
await mkdir(out, { recursive: true });
const { faces, isBrandFace, files } = await loadBrandFont();
console.log(
  isBrandFace
    ? `Markenschrift: ${files.join(', ')}`
    : '⚠️ Markenschrift fehlt: sichtbarer Schoolbell-Ersatz.'
);

const mark = await readFile('public/pics/eat-this-crumpled-wordmark.webp');
const logo = await sharp(mark).png().toBuffer();
const data = (b: Buffer) => `data:image/png;base64,${b.toString('base64')}`;
const h = React.createElement;
// Flat type and icons stay PNG. Anything on the paper texture or a photo goes
// out as JPEG: a palette PNG of noise and photos weighs five to ten times as much.
type Format = 'png' | 'jpg';
const manifest: Record<
  string,
  { id: string; file: string; width: number; height: number; alt: string; version: string }
> = {};
async function encode(buffer: Buffer, format: Format) {
  return format === 'jpg'
    ? sharp(buffer)
        .flatten({ background: COLOR.surface })
        .jpeg({ quality: 82, mozjpeg: true, chromaSubsampling: '4:4:4' })
        .toBuffer()
    : sharp(buffer).png({ palette: true, quality: 90, dither: 0.7 }).toBuffer();
}
async function save(
  id: string,
  buffer: Buffer,
  width: number,
  alt: string,
  format: Format = 'png'
) {
  buffer = await encode(buffer, format);
  const meta = await sharp(buffer).metadata();
  const file = `${id}.${format}`;
  await writeFile(`${out}/${file}`, buffer);
  manifest[id.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = {
    id,
    file,
    width,
    height: Math.round(meta.height! / (meta.width! / width)),
    alt,
    version: createHash('sha1').update(buffer).digest('hex').slice(0, 8),
  };
}
async function render(
  w: number,
  height: number,
  children: React.ReactNode[],
  background: string = COLOR.surface
) {
  return Buffer.from(
    await new ImageResponse(
      h(
        'div',
        {
          style: {
            display: 'flex',
            position: 'relative',
            width: w * 2,
            height: height * 2,
            fontFamily: BRAND_FONT_NAME,
            color: COLOR.text,
            background,
          },
        },
        ...children
      ),
      { width: w * 2, height: height * 2, fonts: faces }
    ).arrayBuffer()
  );
}
function text(
  s: string,
  left: number,
  top: number,
  width: number,
  size: number,
  bold = false,
  line = 1.35,
  color: string = COLOR.text
) {
  return h(
    'div',
    {
      style: {
        display: 'flex',
        position: 'absolute',
        left: left * 2,
        top: top * 2,
        width: width * 2,
        color,
        fontSize: size * 2,
        fontWeight: bold ? 700 : 400,
        lineHeight: line,
        letterSpacing: bold ? -size * 0.11 : -size * 0.03,
        justifyContent: 'center',
        textAlign: 'center',
        whiteSpace: 'pre-wrap',
      },
    },
    s
  );
}
const whiteLogo = await sharp(mark).negate({ alpha: false }).png().toBuffer();
const pack = await sharp('public/pics/home/starter-pack-front.webp').resize(480).png().toBuffer();
const cards = await Promise.all(
  ['008', '009'].map((id) =>
    sharp('public/pics/home/must-eat-' + id + '.webp')
      .resize(360)
      .png()
      .toBuffer()
  )
);
const copy = {
  de: {
    title: 'Dein Anmeldelink.',
    login: 'Dein Login-Link.',
    pack: 'Dein Starter Pack wartet.',
    lead: '20 Must-Eat-Karten für deine Sammlung.',
    spotTitle: 'Wo wir essen gehen.',
    links: ['Über mich', 'Kontakt', 'Impressum', 'Datenschutz', 'AGB'],
  },
  en: {
    title: 'Your sign-up link.',
    login: 'Your sign-in link.',
    pack: 'Your Starter Pack awaits.',
    lead: '20 Must Eat cards for your collection.',
    spotTitle: 'Where we eat.',
    links: ['About me', 'Contact', 'Legal notice', 'Privacy', 'Terms'],
  },
};
for (const locale of ['de', 'en'] as const) {
  const c = copy[locale],
    suffix = locale === 'en' ? '-en' : '';
  for (const w of [600, 375]) {
    const mobile = w === 375,
      pad = mobile ? 24 : 32,
      cw = w - pad * 2,
      tag = mobile ? '-mobile' : '';
    const markW = mobile ? 118 : 140;
    const brand = h('img', {
      src: data(whiteLogo),
      width: markW * 2,
      height: (markW * 2 * 645) / 2600,
      style: { position: 'absolute', left: w - markW, top: mobile ? 40 : 54 },
    });
    const pw = mobile ? 128 : 168;
    const cardW = mobile ? 126 : 162;
    const sideCards = cards.map((card, i) =>
      h('img', {
        src: data(card),
        width: cardW * 2,
        height: (cardW * 2 * 1410) / 1026,
        style: {
          position: 'absolute',
          left: w - cardW + (i === 0 ? -1 : 1) * cardW * 1.14,
          top: mobile ? 182 : 244,
          transform: i === 0 ? 'rotate(-16deg)' : 'rotate(16deg)',
          borderRadius: cardW * 0.096,
        },
      })
    );
    await save(
      'pack' + suffix + tag,
      await render(
        w,
        mobile ? 305 : 397,
        [
          brand,
          ...sideCards,
          h('img', {
            src: data(pack),
            width: pw * 2,
            height: (pw * 2 * 1491) / 945,
            style: {
              position: 'absolute',
              left: w - pw,
              top: mobile ? 138 : 176,
              transform: 'rotate(-4deg)',
            },
          }),
        ],
        COLOR.accent
      ),
      w,
      c.pack,
      'jpg'
    );
    await save(
      'intro-signup' + suffix + tag,
      await render(w, mobile ? 116 : 150, [
        text(c.title, 0, mobile ? 24 : 29, w, mobile ? 36 : 55, true, 1.08),
        text(c.lead, 0, mobile ? 73 : 102, w, mobile ? 14 : 19),
      ]),
      w,
      c.title + ' ' + c.lead,
      'jpg'
    );
    await save(
      'intro-login' + suffix + tag,
      await render(
        w,
        mobile ? 148 : 201,
        [
          brand,
          text(c.login, 0, mobile ? 79 : 104, w, mobile ? 40 : 62, true, 1.08, COLOR.onAccent),
        ],
        COLOR.accent
      ),
      w,
      c.login,
      'jpg'
    );
    await save(
      'spot-heading' + suffix + tag,
      await render(cw, mobile ? 66 : 92, [
        text(c.spotTitle, 0, mobile ? 10 : 12, cw, mobile ? 28 : 42, true, 1.2),
      ]),
      cw,
      c.spotTitle,
      'jpg'
    );
  }
  const label = locale === 'en' ? 'Open sign-in link' : 'Anmeldelink öffnen';
  const labelPng = Buffer.from(
    await new ImageResponse(
      h(
        'div',
        {
          style: {
            display: 'flex',
            fontFamily: BRAND_FONT_NAME,
            fontWeight: 700,
            fontSize: 36,
            color: COLOR.onAccent,
            background: COLOR.accent,
            width: 372,
            height: 50,
            alignItems: 'center',
            justifyContent: 'center',
          },
        },
        label
      ),
      { width: 372, height: 50, fonts: faces }
    ).arrayBuffer()
  );
  await save(`cta${suffix}`, labelPng, 186, label);
  for (const [i, key] of ['about', 'contact', 'impressum', 'datenschutz', 'agb'].entries()) {
    const label = c.links[i]!;
    const png = Buffer.from(
      await new ImageResponse(
        h(
          'div',
          {
            style: {
              display: 'flex',
              fontFamily: BRAND_FONT_NAME,
              fontSize: 28,
              color: COLOR.text,
              width: 280,
              height: 40,
              alignItems: 'center',
            },
          },
          label
        ),
        { width: 280, height: 40, fonts: faces }
      ).arrayBuffer()
    );
    const { info } = await sharp(png).trim().toBuffer({ resolveWithObject: true });
    // Crop horizontal whitespace while preserving a shared baseline and 14px type.
    const cropped = await sharp(png)
      .extract({ left: -(info.trimOffsetLeft ?? 0), top: 0, width: info.width, height: 40 })
      .png()
      .toBuffer();
    await save(`footer-${key}${suffix}`, cropped, Math.ceil(info.width / 2), label);
  }
}
const instagram = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="${COLOR.text}" stroke-width="1.9"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.4" cy="6.6" r="1.1" fill="${COLOR.text}" stroke="none"/></svg>`
);
await save('footer-instagram', await sharp(instagram).png().toBuffer(), 28, 'Instagram');
await sharp(logo).resize(260).png().toFile(`${out}/eat-this-logo.png`);
// Keep only artwork in the manifest and the separate spot-card exports.
const keep = new Set([...Object.values(manifest).map((a) => a.file), 'eat-this-logo.png']);
for (const f of await readdir(out))
  if (/\.(png|jpg)$/.test(f) && !keep.has(f)) await unlink(`${out}/${f}`);
await writeFile(
  'emails/art.generated.ts',
  `// Generated by npm run build:email-art.\nexport const BRAND_FACE_AVAILABLE = ${isBrandFace};\nexport interface ArtAsset { id:string; file:string; width:number; height:number; alt:string; version:string }\nexport const ART = ${JSON.stringify(manifest, null, 2)} as const satisfies Record<string,ArtAsset>;\n`
);
console.log(`${Object.keys(manifest).length} locally rendered assets. No runtime font dependency.`);
