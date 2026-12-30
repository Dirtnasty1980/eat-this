import { REVEALED_TARGET } from '@/lib/map/revealed-must-eats';
import { MAX_REFERRALS_PER_INVITER } from '@/lib/referral/constants';
import { STARTER_PACK_CARDS } from '@/lib/starter-pack';

export interface LandingFaqEntry {
  q: string;
  a: string;
}

const FAQS: { de: LandingFaqEntry[]; en: LandingFaqEntry[] } = {
  de: [
    {
      q: 'Was ist ein Must Eat?',
      a: 'Ein Must Eat ist meine Antwort auf die Frage „Was soll ich hier bestellen?“ Für jedes Gericht gibt es eine Karte, die du sammeln kannst.',
    },
    {
      q: 'Wer sucht die Spots und Gerichte aus?',
      a: 'Ich suche die Spots und Gerichte selbst aus. Auf die Map kommen Orte, von denen ich meinen Freunden noch auf dem Heimweg erzähle.',
    },
    {
      q: 'Warum sind manche Karten verdeckt?',
      a: `Den Spot und den Bezirk siehst du sofort. Das Gericht entdeckst du vor Ort, wenn du die Karte aufdeckst. Von aktuell {mustEatCount} Must Eats sind ${REVEALED_TARGET} für alle offen. Mit dem Starterpack bekommst du einmalig ${STARTER_PACK_CARDS} weitere.`,
    },
    {
      q: 'Wie decke ich eine Karte auf?',
      a: 'Melde dich an und erlaube den Zugriff auf deinen Standort. Wenn du höchstens 50 Meter vom Spot entfernt bist, tippe auf die verdeckte Karte. Damit gehört sie zu deiner Sammlung.',
    },
    {
      q: 'Muss ich vor Ort etwas bestellen?',
      a: 'Nein. Du kannst die Karte schon vor der Tür aufdecken und dann in Ruhe entscheiden, was du bestellen möchtest.',
    },
    {
      q: 'Was kostet Eat This?',
      a: 'Die Map und das Sammeln vor Ort kosten nichts. Mit einem Booster Pack kannst du Karten auch von zu Hause aus aufdecken. Eine Kategorie kostet 2,99 €, All Berlin einmalig 9,99 €. Es gibt kein Abo.',
    },
    {
      q: 'Brauche ich ein Konto?',
      a: 'Die Map kannst du ohne Konto nutzen. Zum Sammeln meldest du dich per E-Mail-Link oder mit Google an. So hast du deine Karten auf allen Geräten dabei.',
    },
    {
      q: 'Was bringt es, Freunde einzuladen?',
      a: `Wenn sich jemand über deinen Link neu anmeldet, bekommt ihr beide je eine zusätzliche Karte. Du kannst so bis zu ${MAX_REFERRALS_PER_INVITER} Karten sammeln. Danach bekommen neu eingeladene Freunde weiterhin ihre Karte.`,
    },
    {
      q: 'Kommen neue Must Eats dazu?',
      a: 'Ja, die Sammlung wächst. Mit All Berlin bekommst du auch alle künftigen Must Eats in Berlin ohne Aufpreis.',
    },
    {
      q: 'Kommt Eat This auch in meine Stadt?',
      a: 'Weitere Städte sind geplant. Im Moment konzentriere ich mich auf Berlin.',
    },
  ],
  en: [
    {
      q: 'What’s a Must Eat?',
      a: 'A Must Eat is my answer to “What should I order here?” Each dish has a card you can collect.',
    },
    {
      q: 'Who picks the spots and dishes?',
      a: 'I pick the spots and dishes myself. The places that make it onto the map are the ones I’m already telling my friends about on the way home.',
    },
    {
      q: 'Why are some cards face down?',
      a: `You can see the spot and district right away. Reveal the card when you visit to discover the dish. Of the {mustEatCount} Must Eats, ${REVEALED_TARGET} are visible to everyone. Your Starter Pack gives you ${STARTER_PACK_CARDS} more, once per account.`,
    },
    {
      q: 'How do I reveal a card?',
      a: 'Sign in and allow location access. Once you’re within 50 metres of the spot, tap the face-down card to add it to your collection.',
    },
    {
      q: 'Do I have to order anything?',
      a: 'No. You can reveal the card right outside the door and take your time deciding what to order.',
    },
    {
      q: 'How much does Eat This cost?',
      a: 'Exploring the map and collecting cards on the spot are free. You can also reveal cards from home with a Booster Pack. One category costs €2.99 and All Berlin costs €9.99. Both are one-time purchases.',
    },
    {
      q: 'Do I need an account?',
      a: 'You can explore the map without an account. To collect cards, sign in with an email link or Google. Your collection syncs across your devices.',
    },
    {
      q: 'What do I get for inviting friends?',
      a: `When someone creates an account through your invite link, you each get an extra card. You can earn up to ${MAX_REFERRALS_PER_INVITER} cards this way. After that, new friends who sign up through your link still get theirs.`,
    },
    {
      q: 'Will there be more Must Eats?',
      a: 'Yes, the collection keeps growing. All Berlin includes every new Must Eat in Berlin at no extra cost.',
    },
    {
      q: 'Is Eat This coming to my city?',
      a: 'More cities are planned. For now, I’m focusing on Berlin.',
    },
  ],
};

export function getLandingFaqs(locale: 'de' | 'en', mustEatCount: number): LandingFaqEntry[] {
  // Defensive fallback: callers can receive the raw URL segment as `locale`
  // (dotted paths bypass the locale middleware), and undefined here turns
  // into a 500 on the home page.
  const entries = FAQS[locale];
  if (!entries) return [];
  const count = new Intl.NumberFormat(locale).format(mustEatCount);
  return entries.map((entry) => ({
    ...entry,
    a: entry.a.replaceAll('{mustEatCount}', count),
  }));
}
