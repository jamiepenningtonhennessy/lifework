import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Send } from "lucide-react";
import { Streamdown } from "streamdown";

type CoachMessage = { role: "coach" | "advisor"; content: string };
const START_QUESTION = "Please highlight the main themes and fulfilment conditions in this WOW report, and suggest one useful question for our coaching follow-up.";

/** In-memory coach discussion only: never writes to the client's transcript. */
export default function CounsellorAlistairReportChat({ clientId }: { clientId: number }) {
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const discuss = trpc.careerExplorer.discussClientReport.useMutation();
  const turnLimitReached = messages.length >= 40;

  async function send(question: string) {
    const content = question.trim();
    if (!content || content.length > 3000 || sending || turnLimitReached) return;
    const requestMessages: CoachMessage[] = [...messages, { role: "coach", content }];
    setSending(true);
    setSendError(null);
    try {
      const result = await discuss.mutateAsync({ clientId, messages: requestMessages });
      if (typeof result.reply !== "string" || !result.reply.trim()) throw new Error("Empty reply");
      setMessages([...requestMessages, { role: "advisor", content: result.reply }]);
      setDraft("");
    } catch {
      // Keep the question available for retry; never invent a successful reply.
      setDraft(content);
      setSendError("Alistair could not reply just now. Your question is still below; please try sending it again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section aria-label="Coach discussion with Alistair" className="bg-card text-card-foreground border border-border rounded-xl overflow-hidden">
      <div className="px-6 py-5 border-b border-border">
        <h2 className="font-serif text-xl" style={{ color: "var(--lw-navy)" }}>Discuss the WOW report with Alistair</h2>
        <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
          Alistair works from this client’s completed WOW report. You are speaking as their coach, not as the client.
          This discussion stays in this open page only; it is not saved to the client’s chat or report and will clear if you leave or reload the page.
        </p>
      </div>
      <div className="px-6 py-5 space-y-4" aria-live="polite">
        {messages.length === 0 && (
          <div>
            <p className="text-sm leading-relaxed">I can work directly from the WOW report — we don’t need a previous Alistair conversation. What would you like to explore: the main patterns, conditions for fulfilment, possible directions, or something that came up in your debrief?</p>
            <Button variant="outline" size="sm" className="mt-4 h-auto whitespace-normal text-left" disabled={sending} onClick={() => void send(START_QUESTION)}>
              Start with the main themes
            </Button>
          </div>
        )}
        {messages.map((message, index) => (
          <div key={index} className={message.role === "coach" ? "pl-6 sm:pl-12" : "pr-6 sm:pr-12"}>
            <p className="text-xs text-muted-foreground mb-1.5">{message.role === "coach" ? "You — coach" : "Alistair"}</p>
            <div
              className={`rounded-xl px-4 py-3 text-sm leading-relaxed ${message.role === "coach" ? "text-white" : "bg-muted text-foreground"}`}
              style={message.role === "coach" ? { background: "var(--lw-navy)" } : undefined}
            >
              {message.role === "advisor" ? <Streamdown>{message.content}</Streamdown> : message.content}
            </div>
          </div>
        ))}
        {sending && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" /> Alistair is reading the WOW report and considering your question…</p>}
        {sendError && <p role="alert" className="text-sm text-destructive">{sendError}</p>}
      </div>
      <form className="px-6 py-5 border-t border-border space-y-3" onSubmit={event => { event.preventDefault(); void send(draft); }}>
        <label htmlFor={`alistair-coach-question-${clientId}`} className="text-sm font-medium">Your question about the WOW report</label>
        <Textarea
          id={`alistair-coach-question-${clientId}`}
          value={draft}
          onChange={event => setDraft(event.target.value)}
          maxLength={3000}
          rows={3}
          disabled={sending || turnLimitReached}
          placeholder="For example: What might we explore further after today's debrief?"
          className="mt-2"
        />
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">{draft.length}/3000 characters · Coach discussion only</p>
          <Button type="submit" disabled={sending || !draft.trim() || turnLimitReached} size="sm" style={{ background: "var(--lw-navy)", color: "white" }}>
            {sending ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Send className="w-4 h-4 mr-1.5" />} Ask Alistair
          </Button>
        </div>
        {turnLimitReached && <p role="status" className="text-xs text-muted-foreground">This discussion has reached 20 questions. Copy any notes you need before leaving or reloading the page to start a new discussion.</p>}
      </form>
    </section>
  );
}
