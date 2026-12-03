import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, Quote } from "lucide-react";
import {
  CLIENT_TESTIMONIAL_CONSENT,
  TESTIMONIAL_ATTRIBUTION_LIMIT,
  TESTIMONIAL_QUOTE_LIMIT,
} from "../../../shared/verifiedTestimonials";

type Form = { quote: string; attribution: string; consentConfirmed: boolean; website: string };
const EMPTY_FORM: Form = { quote: "", attribution: "", consentConfirmed: false, website: "" };

export default function ClientTestimonialSubmission() {
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const submit = trpc.verifiedTestimonials.submitClientFeedback.useMutation();
  const canSubmit = form.quote.trim().length >= 12 && form.quote.length <= TESTIMONIAL_QUOTE_LIMIT
    && form.attribution.trim().length > 0 && form.attribution.length <= TESTIMONIAL_ATTRIBUTION_LIMIT
    && form.consentConfirmed;

  function update<K extends keyof Form>(key: K, value: Form[K]) {
    setForm(current => ({ ...current, [key]: value }));
    setError(null);
  }

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setError(null);
    try {
      const result = await submit.mutateAsync(form);
      if (!result.submitted) {
        setError("Your testimonial has not been submitted. Please check the form and try again.");
        return;
      }
      setForm(EMPTY_FORM);
      setSubmitted(true);
    } catch (cause) {
      const code = (cause as { data?: { code?: string } })?.data?.code;
      setError(code === "TOO_MANY_REQUESTS"
        ? "You have reached the submission limit for now. Your words are still here; please try again later."
        : "We could not save your testimonial just now. Your words are still here, so you can try again. You may wish to copy them before leaving this page.");
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  return (
    <main className="min-h-screen pb-16" style={{ background: "var(--lw-cream)", color: "var(--lw-navy)" }}>
      <header className="container max-w-6xl border-b border-[var(--lw-gold)]/30 py-5 flex items-center justify-between gap-4">
        <a href="/" className="font-serif text-2xl" style={{ color: "var(--lw-navy)" }} aria-label="Lifework home">Life<span className="font-serif italic" style={{ color: "var(--lw-gold)" }}>work</span></a>
        <span className="text-[10px] sm:text-xs font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--lw-ink-muted)" }}>Your experience, in your words</span>
      </header>

      <div className="container max-w-6xl pt-10 sm:pt-16">
        {submitted ? (
          <section role="status" className="max-w-2xl mx-auto border bg-white p-7 sm:p-12" style={{ borderColor: "rgba(201,151,58,0.35)" }}>
            <CheckCircle2 className="h-10 w-10 text-emerald-700" />
            <p className="lw-eyebrow mt-6" style={{ color: "var(--lw-gold)" }}>Testimonial received</p>
            <h1 className="font-serif text-3xl sm:text-4xl mt-4">Thank you for sharing your experience.</h1>
            <p className="text-base leading-relaxed mt-5" style={{ color: "var(--lw-ink-muted)" }}>Your testimonial has been saved for the Lifework team to review. It will not appear on the website automatically.</p>
            <p className="text-sm leading-relaxed mt-4" style={{ color: "var(--lw-ink-muted)" }}>If you would like to change your words or withdraw permission, please email <a className="underline underline-offset-4" href="mailto:jamie@lifeworkpath.com">jamie@lifeworkpath.com</a> and tell us the display name you used.</p>
            <a href="/" className="mt-8 inline-flex items-center gap-2 text-sm underline underline-offset-4"><ArrowLeft className="h-4 w-4" /> Back to Lifework</a>
          </section>
        ) : (
          <div className="grid gap-9 lg:gap-16 lg:grid-cols-[0.85fr_1.15fr] items-start">
            <aside>
              <p className="lw-eyebrow" style={{ color: "var(--lw-gold)" }}>Share your Lifework experience</p>
              <h1 className="mt-5 max-w-lg font-serif text-4xl sm:text-5xl leading-tight">What has Lifework <span className="font-serif italic" style={{ color: "var(--lw-gold)" }}>meant for you?</span></h1>
              <p className="mt-6 text-base leading-relaxed" style={{ color: "var(--lw-ink-muted)" }}>A few honest words can help someone else decide whether Lifework is right for them. There is no set format and no need to write anything polished.</p>
              <div className="mt-8 border-l-2 pl-5" style={{ borderColor: "var(--lw-gold)" }}>
                <h2 className="font-serif text-xl">If a starting point helps…</h2>
                <ul className="mt-3 space-y-3 text-sm leading-relaxed" style={{ color: "var(--lw-ink-muted)" }}>
                  <li>What brought you to Lifework?</li>
                  <li>What did you discover or find useful?</li>
                  <li>What difference, if any, has it made?</li>
                </ul>
                <p className="mt-4 text-xs" style={{ color: "var(--lw-ink-muted)" }}>These are prompts, not questions you have to answer.</p>
              </div>
              <p className="mt-8 text-sm leading-relaxed" style={{ color: "var(--lw-ink-muted)" }}>For private feedback rather than a public testimonial, you can email <a href="mailto:jamie@lifeworkpath.com" className="underline underline-offset-4">Jamie directly</a>.</p>
            </aside>

            <section className="bg-white border p-6 sm:p-8" style={{ borderColor: "rgba(201,151,58,0.35)" }} aria-label="Your testimonial">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-serif text-2xl sm:text-3xl">In your own words</h2>
                <Quote className="h-6 w-6 shrink-0" style={{ color: "var(--lw-gold)" }} />
              </div>
              <p className="mt-3 text-sm leading-relaxed" style={{ color: "var(--lw-ink-muted)" }}>No account or sign-in needed. Your submission goes directly to our team for review before we choose where to display it.</p>
              <form className="mt-7 space-y-6" onSubmit={event => void send(event)} aria-busy={sending}>
                <div>
                  <label htmlFor="client-testimonial-quote" className="block text-sm font-semibold">Your testimonial <span className="font-normal">(required)</span></label>
                  <Textarea id="client-testimonial-quote" name="quote" value={form.quote} onChange={event => update("quote", event.target.value)} required minLength={12} maxLength={TESTIMONIAL_QUOTE_LIMIT} rows={7} disabled={sending} className="mt-2 min-h-40" placeholder="Tell us about your experience of Lifework…" aria-describedby="testimonial-quote-help" />
                  <p id="testimonial-quote-help" className="mt-2 text-xs" style={{ color: "var(--lw-ink-muted)" }}>At least 12 characters. {form.quote.length}/{TESTIMONIAL_QUOTE_LIMIT} characters.</p>
                </div>
                <div>
                  <label htmlFor="client-testimonial-name" className="block text-sm font-semibold">Name to display with your words <span className="font-normal">(required)</span></label>
                  <Input id="client-testimonial-name" name="attribution" value={form.attribution} onChange={event => update("attribution", event.target.value)} required maxLength={TESTIMONIAL_ATTRIBUTION_LIMIT} disabled={sending} className="mt-2" placeholder="For example: Alex P." aria-describedby="testimonial-name-help" />
                  <p id="testimonial-name-help" className="mt-2 text-xs leading-relaxed" style={{ color: "var(--lw-ink-muted)" }}>Use the name you are comfortable sharing publicly. A first name and initial is fine. Please leave out email addresses and other private details.</p>
                </div>
                <label className="flex items-start gap-3 border p-4 text-sm leading-relaxed cursor-pointer" style={{ borderColor: "rgba(201,151,58,0.35)" }}>
                  <input name="consentConfirmed" type="checkbox" required checked={form.consentConfirmed} onChange={event => update("consentConfirmed", event.target.checked)} disabled={sending} className="mt-1 h-4 w-4 shrink-0 accent-[var(--lw-gold)]" />
                  <span>{CLIENT_TESTIMONIAL_CONSENT}</span>
                </label>
                <input name="website" aria-hidden="true" autoComplete="off" tabIndex={-1} value={form.website} onChange={event => update("website", event.target.value)} className="absolute -left-[10000px] h-px w-px opacity-0" />
                {error && <p role="alert" className="text-sm leading-relaxed text-red-700">{error}</p>}
                <Button type="submit" disabled={!canSubmit || sending} className="gap-2 h-auto min-h-11 whitespace-normal" style={{ background: "var(--lw-navy)", color: "white" }}>
                  {sending ? <Loader2 className="h-4 w-4 animate-spin shrink-0" /> : <ArrowRight className="h-4 w-4 shrink-0" />}
                  {sending ? "Sending your testimonial…" : "Send my testimonial"}
                </Button>
                <p className="text-xs leading-relaxed" style={{ color: "var(--lw-ink-muted)" }}>Nothing is published automatically. To change your submission or withdraw permission later, contact <a href="mailto:jamie@lifeworkpath.com" className="underline underline-offset-4">jamie@lifeworkpath.com</a>.</p>
              </form>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
