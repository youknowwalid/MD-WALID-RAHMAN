import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, Check, Copy, Loader2, ShieldCheck } from 'lucide-react';
import Navbar from './Navbar';
import Footer from './Footer';
import Seo from './Seo';
import { useProducts } from '../lib/products';
import { formatBdt, submitErrorMessage, submitOrder } from '../lib/payments';
import { useCheckoutConfig } from '../lib/useCheckoutConfig';

const field = 'w-full min-h-12 bg-white border border-[#868d97] rounded-xl px-4 py-3.5 text-base text-text-main placeholder:text-text-muted focus:border-text-main outline-none transition-colors aria-[invalid=true]:border-[#b91c1c]';
const hint = 'mt-1.5 text-xs text-text-muted';
const fieldError = 'mt-1.5 flex items-start gap-1.5 text-sm font-medium text-[#b91c1c]';

type Field = 'email' | 'sender' | 'trxId';
const FIELD_ORDER: Field[] = ['email', 'sender', 'trxId'];

/** The same checks the server makes, so mistakes show up before anything is sent. */
const digitsOf = (v: string) => {
  let d = v.replace(/\D/g, '');
  if (d.startsWith('880') && d.length === 13) d = `0${d.slice(3)}`;
  else if (d.length === 10 && d.startsWith('1')) d = `0${d}`;
  return d;
};
function checkField(name: Field, value: string): string {
  const v = value.trim();
  if (name === 'email') {
    if (!v) return 'Enter your email address so we can send the download link.';
    return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) && v.length <= 254 ? '' : 'This email address looks incomplete. Check it, for example name@gmail.com.';
  }
  if (name === 'sender') {
    if (!v) return 'Enter the number you sent the money from.';
    return /^01[3-9]\d{8}$/.test(digitsOf(v)) ? '' : 'Use the 11-digit number that starts with 01, for example 01712345678.';
  }
  const trx = v.replace(/[^A-Za-z0-9]/g, '');
  if (!trx) return 'Enter the Transaction ID (TrxID) from your SMS.';
  return /^[A-Za-z0-9]{6,20}$/.test(trx) ? '' : 'A TrxID is 6 to 20 letters and numbers. Copy it from the SMS.';
}
const label = 'block text-sm font-semibold text-text-main mb-2';

function CopyButton({ value, name }: { value: string; name: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const box = document.createElement('textarea');
      box.value = value;
      box.setAttribute('readonly', '');
      box.style.position = 'fixed';
      box.style.opacity = '0';
      document.body.appendChild(box);
      box.select();
      try { document.execCommand('copy'); } catch { /* the number is shown on screen as well */ }
      document.body.removeChild(box);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      type="button"
      onClick={copy}
      className="flex w-full items-center justify-center gap-2 bg-accent text-black font-semibold text-[15px] px-5 min-h-12 rounded-xl hover:opacity-90 transition-opacity sm:w-auto sm:shrink-0"
      aria-label={`Copy ${name} number`}
    >
      {copied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
      <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
    </button>
  );
}

/** Pay by bKash / Nagad "Send Money", then enter the transaction ID to get the download. */
export default function CheckoutPage() {
  const { edition: editionParam } = useParams();
  const navigate = useNavigate();
  const { products } = useProducts();
  const shop = useCheckoutConfig();

  const [email, setEmail] = useState('');
  const [wallet, setWallet] = useState('');
  const [sender, setSender] = useState('');
  const [trxId, setTrxId] = useState('');
  const [spamTrap, setSpamTrap] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Which fields the buyer has left (or tried to submit), and a field the server rejected.
  const [touched, setTouched] = useState<Record<Field, boolean>>({ email: false, sender: false, trxId: false });
  const [serverField, setServerField] = useState<{ name: Field; message: string } | null>(null);

  const item = shop ? shop.products.find((p) => p.key === editionParam) : undefined;
  const edition = item?.key ?? '';
  const supportEmail = shop?.supportEmail ?? '';

  if (shop === undefined) {
    return (
      <div className="home-v2 min-h-screen bg-bg-dark text-text-main">
        <Seo title="Checkout" noindex />
        <Navbar />
        <main className="pt-32 pb-20 px-6 max-w-xl mx-auto text-center" aria-busy="true"><Loader2 className="mx-auto h-6 w-6 animate-spin text-text-muted" aria-label="Loading" /></main>
        <Footer />
      </div>
    );
  }

  if (!item || !shop || shop.wallets.length === 0) {
    return (
      <div className="home-v2 min-h-screen bg-bg-dark text-text-main">
        <Seo title="Checkout" noindex />
        <Navbar />
        <main className="pt-32 pb-20 px-6 max-w-xl mx-auto text-center">
          <h1 className="text-3xl font-semibold mb-4">{shop && item ? 'Checkout is not available right now' : 'We couldn\'t find that product'}</h1>
          <Link to="/resources" className="inline-block bg-accent text-black font-semibold py-3 px-6 rounded-2xl">Back to the products</Link>
        </main>
        <Footer />
      </div>
    );
  }

  const wallets = shop.wallets;
  const product = products.find((p) => (p.paddleUrl || '').trim().toLowerCase() === edition);
  const title = product?.title || item.name;
  const price = item.price;
  const selected = wallets.find((w) => w.id === wallet) ?? wallets[0];
  const walletNames = wallets.map((w) => w.name).join(' or ');

  const values: Record<Field, string> = { email, sender, trxId };
  const errorFor = (name: Field) => (serverField?.name === name ? serverField.message : touched[name] ? checkField(name, values[name]) : '');
  const edit = (name: Field, setter: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setter(e.target.value);
    setError('');
    if (serverField?.name === name) setServerField(null);
  };
  const leave = (name: Field) => () => setTouched((t) => ({ ...t, [name]: true }));
  const a11y = (name: Field, id: string) => {
    const err = errorFor(name);
    return { 'aria-invalid': err ? true : undefined, 'aria-describedby': err ? `${id}-hint ${id}-error` : `${id}-hint`, onBlur: leave(name) };
  };
  const errorLine = (name: Field, id: string) => {
    const err = errorFor(name);
    return err ? <p id={`${id}-error`} className={fieldError}><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{err}</p> : null;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setTouched({ email: true, sender: true, trxId: true });
    const firstBad = FIELD_ORDER.find((f) => checkField(f, values[f]));
    if (firstBad) { document.getElementById(`co-${firstBad === 'trxId' ? 'trx' : firstBad}`)?.focus(); return; }
    setBusy(true);
    setError('');
    setServerField(null);
    const result = await submitOrder({ edition, email, wallet: selected.id, trxId, sender, website: spamTrap });
    if (result.ok && result.order) {
      navigate(`/thank-you?order=${encodeURIComponent(result.order.id)}&t=${encodeURIComponent(result.order.token || '')}`, { replace: true });
      return;
    }
    const message = submitErrorMessage(result.error || 'server', result.field, supportEmail);
    const bad = result.error === 'invalid' && FIELD_ORDER.includes(result.field as Field) ? (result.field as Field) : null;
    if (bad) {
      setServerField({ name: bad, message });
      document.getElementById(`co-${bad === 'trxId' ? 'trx' : bad}`)?.focus();
    } else {
      setError(message);
    }
    setBusy(false);
  };

  return (
    <div className="home-v2 min-h-screen bg-bg-dark text-text-main selection:bg-accent/30 selection:text-text-main">
      <Seo title="Checkout" description={`Pay with ${walletNames} and download your purchase.`} noindex />
      <Navbar />
      <main className="pt-28 pb-20 px-6 max-w-2xl mx-auto">
        <h1 className="text-3xl md:text-4xl font-semibold tracking-tight mb-2">Checkout</h1>
        <p className="text-text-muted mb-8">{title}</p>

        <div className="mb-10 sm:mb-6 sm:bg-bg-card sm:border sm:border-border-subtle sm:rounded-3xl sm:p-8">
          <div className="flex items-baseline justify-between gap-4 mb-6">
            <span className="text-sm font-semibold text-text-main">Amount to send</span>
            <span className="text-3xl font-semibold tracking-tight text-text-main tabular-nums">{formatBdt(price)}</span>
          </div>

          <h2 className="mb-2 flex items-center gap-3 text-lg font-semibold"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-[15px] text-[#0d1117]" aria-hidden="true">1</span>Send the money</h2>
          <p className="text-sm text-text-muted mb-5">
            Open your {walletNames} app, choose <strong className="text-text-main">Send Money</strong> (not Payment or Cash Out), and send exactly{' '}
            <strong className="text-text-main">{formatBdt(price)}</strong> to one of these numbers.
          </p>
          <ul className="space-y-3 mb-2">
            {wallets.map((w) => (
              <li key={w.id} className="flex flex-col gap-3 bg-bg-card border border-border-subtle rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs uppercase tracking-wider text-text-muted font-bold">{w.name} · Send Money</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums tracking-wide text-text-main select-all" data-testid={`wallet-${w.id}`}>{w.number}</p>
                </div>
                <CopyButton value={w.number} name={w.name} />
              </li>
            ))}
          </ul>
          <p className="text-xs text-text-muted">After sending, you will get an SMS from the app with a <strong className="text-text-main">Transaction ID (TrxID)</strong>. You need it for the next step.</p>
        </div>

        <form onSubmit={submit} className="sm:bg-bg-card sm:border sm:border-border-subtle sm:rounded-3xl sm:p-8" noValidate>
          <h2 className="mb-2 flex items-center gap-3 text-lg font-semibold"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-[15px] text-[#0d1117]" aria-hidden="true">2</span>Confirm your payment</h2>
          <p className="text-sm text-text-muted mb-6">We check your payment automatically, usually within a minute, and you can download your purchase right away.</p>

          <div className="space-y-5">
            <div>
              <label htmlFor="co-email" className={label}>Your email (we send the download link here)</label>
              <input id="co-email" type="email" autoComplete="email" required value={email} onChange={edit('email', setEmail)} {...a11y('email', 'co-email')} placeholder="you@example.com" className={field} />
              <p id="co-email-hint" className={hint}>Use an address you can open now.</p>
              {errorLine('email', 'co-email')}
            </div>

            <fieldset>
              <legend className={label}>Which wallet did you pay with?</legend>
              <div className="grid grid-cols-2 gap-3">
                {wallets.map((w) => (
                  <label key={w.id} className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-4 py-3 text-[15px] font-bold cursor-pointer transition-colors ${selected.id === w.id ? 'border-accent bg-accent/10 text-text-main' : 'border-border-subtle text-text-main hover:border-white/30'}`}>
                    <input type="radio" name="wallet" value={w.id} checked={selected.id === w.id} onChange={() => setWallet(w.id)} className="h-5 w-5 accent-accent" />
                    {w.name}
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              <label htmlFor="co-sender" className={label}>The number you paid from</label>
              <input id="co-sender" inputMode="numeric" autoComplete="tel" required value={sender} onChange={edit('sender', setSender)} {...a11y('sender', 'co-sender')} placeholder="01XXXXXXXXX" className={field} />
              <p id="co-sender-hint" className={hint}>11 digits, starting with 01.</p>
              {errorLine('sender', 'co-sender')}
            </div>

            <div>
              <label htmlFor="co-trx" className={label}>Transaction ID (TrxID) from the {selected.name} SMS</label>
              <input id="co-trx" autoCapitalize="characters" autoCorrect="off" spellCheck={false} autoComplete="off" required value={trxId} onChange={edit('trxId', setTrxId)} {...a11y('trxId', 'co-trx')} placeholder="e.g. 8N7A6D5CQ" className={`${field} uppercase placeholder:normal-case`} />
              <p id="co-trx-hint" className={hint}>Letters and numbers from the payment SMS, usually 8 to 12 characters.</p>
              {errorLine('trxId', 'co-trx')}
            </div>

            {/* Spam trap: invisible to people, tempting to bots. */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label>Website<input tabIndex={-1} autoComplete="off" value={spamTrap} onChange={(e) => setSpamTrap(e.target.value)} /></label>
            </div>
          </div>

          {error && (
            <div role="alert" className="mt-5 flex items-start gap-3 rounded-xl border border-[#fecaca] bg-[#fef2f2] p-4 text-sm font-medium text-[#991b1b]">
              <AlertTriangle className="w-5 h-5 shrink-0 text-[#b91c1c]" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-6 flex items-center justify-center gap-3 w-full min-h-14 bg-accent hover:opacity-90 disabled:opacity-60 text-black font-semibold py-4 px-6 rounded-2xl shadow-lg transition-all"
          >
            {busy && <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />}
            {busy ? 'Checking…' : "I've paid, verify my payment"}
          </button>

          <p className="mt-5 flex items-start gap-2 text-xs text-text-muted">
            <ShieldCheck className="w-4 h-4 shrink-0 text-accent" aria-hidden="true" />
            <span>Your payment is matched with the SMS from the {selected.name} app. If something does not match, we confirm it by hand and email you. {supportEmail && <>Questions? <a className="underline hover:text-text-main" href={`mailto:${supportEmail}`}>{supportEmail}</a></>}</span>
          </p>
        </form>
      </main>
      <Footer />
    </div>
  );
}
