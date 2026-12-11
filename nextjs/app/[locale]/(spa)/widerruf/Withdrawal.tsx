'use client';

import { useEffect, useRef, useState } from 'react';
import { Link } from '@/i18n/navigation';
import styles from './Withdrawal.module.css';

type Props = { de: boolean; packs: { packId: string; displayName: string }[] };
type Receipt = { reference: string; received: string; mailed: boolean };

export default function Withdrawal({ de, packs }: Props) {
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [details, setDetails] = useState({ name: '', email: '', packId: '', date: '' });
  const requestId = useRef('');
  const heading = useRef<HTMLHeadingElement>(null);
  const chosen = packs.find((pack) => pack.packId === details.packId);
  useEffect(() => {
    if (review || receipt) heading.current?.focus();
  }, [review, receipt]);

  if (receipt) return (
    <div role="status">
      <h2 tabIndex={-1} ref={heading}>{de ? 'Widerruf eingegangen' : 'Withdrawal received'}</h2>
      <p>{chosen?.displayName} · {receipt.reference} · {new Date(receipt.received).toLocaleString(de ? 'de-DE' : 'en-GB', { timeZoneName: 'short' })}</p>
      <p>{receipt.mailed
        ? (de ? 'Die Eingangsbestätigung wurde per E-Mail versandt.' : 'We sent the acknowledgement by email.')
        : (de ? 'Dein Widerruf ist gespeichert. Der Mailversand ist noch offen. Bitte bewahre die Vorgangsnummer auf.' : 'Your request was recorded. The email is pending. Keep this reference number.')}</p>
      <p>{de ? 'Wir prüfen die Zuordnung zum Kauf und melden uns bei dir.' : 'We will check the purchase details and get back to you.'}</p>
    </div>
  );

  return (
    <form data-sentry-block="" className={styles.form} onSubmit={async (event) => {
      event.preventDefault();
      if (busy) return;
      setError(false);
      if (!review) {
        if (!details.name.trim()) { setError(true); return; }
        setReview(true);
        return;
      }
      setBusy(true);
      try {
        requestId.current ||= crypto.randomUUID();
        const response = await fetch('/api/withdrawal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...details, requestId: requestId.current, locale: de ? 'de' : 'en', confirmed: true }),
        });
        if (!response.ok) throw new Error();
        setReceipt(await response.json());
      } catch {
        setError(true);
      } finally {
        setBusy(false);
      }
    }}>
      {review ? (
        <>
          <h2 tabIndex={-1} ref={heading}>{de ? 'Angaben prüfen' : 'Check your details'}</h2>
          <p>{de ? 'Hiermit widerrufe ich den Vertrag über den Kauf dieses Packs.' : 'I hereby withdraw from the contract for this pack.'}</p>
          <p>{details.name}<br />{details.email}<br />{chosen?.displayName} {details.date}</p>
          <button type="submit" disabled={busy} className="et-btn et-btn-lg">
            {de ? 'Widerruf bestätigen' : 'Confirm withdrawal'}
          </button>
          <button type="button" disabled={busy} className="et-btn et-btn-sm et-btn-paper" onClick={() => { setReview(false); setError(false); }}>
            {de ? 'Angaben ändern' : 'Edit details'}
          </button>
        </>
      ) : (
        <>
          <p>{de ? 'Auch für Gastkäufe. Im nächsten Schritt kannst du deine Angaben prüfen.' : 'Guest purchases are welcome. You can review your details before sending.'}</p>
          <label>{de ? 'Vor- und Nachname' : 'Full name'}
            <input autoComplete="name" required maxLength={120} value={details.name} onChange={(e) => setDetails({ ...details, name: e.target.value })} />
          </label>
          <label>{de ? 'E-Mail für die Eingangsbestätigung' : 'Email for your acknowledgement'}
            <input type="email" autoComplete="email" required maxLength={254} value={details.email} onChange={(e) => setDetails({ ...details, email: e.target.value })} />
          </label>
          <label>Pack
            <select required value={details.packId} onChange={(e) => setDetails({ ...details, packId: e.target.value })}>
              <option value="">{de ? 'Pack auswählen' : 'Choose a pack'}</option>
              {packs.map((pack) => <option key={pack.packId} value={pack.packId}>{pack.displayName}</option>)}
            </select>
          </label>
          <label>{de ? 'Kaufdatum (optional)' : 'Purchase date (optional)'}
            <input type="date" value={details.date} onChange={(e) => setDetails({ ...details, date: e.target.value })} />
          </label>
          <p>{de ? 'Wir verwenden die Angaben zur Bearbeitung und Bestätigung deines Widerrufs.' : 'We use these details to handle and acknowledge your withdrawal.'}{' '}
            <Link href="/datenschutz">{de ? 'Datenschutz' : 'Privacy'}</Link>
          </p>
          <button type="submit" className="et-btn et-btn-lg">{de ? 'Weiter zur Prüfung' : 'Review details'}</button>
        </>
      )}
      {error && <p role="alert">{de ? 'Bitte prüfe die Angaben und versuche es erneut oder nutze die E-Mail-Adresse unten.' : 'Check the details and retry or use the email address below.'}</p>}
    </form>
  );
}
