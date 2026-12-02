import { COOKIE_NAME } from "@shared/const";
import { pseudonymise, PSEUDONYM_TOKEN } from "./shared/pseudonymise";
import { wowReportRouter } from "./routers/wowReport";
import { wowReportBetaRouter } from "./routers/wowReportBeta";
import { reportDesignBetaRouter } from "./routers/reportDesignBeta";
import { faithfulLayoutBetaRouter } from "./routers/faithfulLayoutBeta";
import { claudeExportRouter } from "./routers/claudeExport";
import { getOrGenerateCanonicalStage1, generateAndStoreCanonicalStage1 } from "./routers/canonicalStage1";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { counsellorPin } from "../drizzle/schema";
import { counsellorSageRouter } from "./routers/counsellorSage";
import { coachingSlidesRouter } from "./routers/coachingSlides";
import { roleDecoderRouter } from "./routers/roleDecoder";
import { linkedInRewriterRouter } from "./routers/linkedInRewriter";
import { debriefChatRouter } from "./routers/debriefChat";
import { blogWriterRouter } from "./routers/blogWriter";
import { jobsRouter } from "./routers/jobs";
import { jobSpecReviewRouter } from "./routers/jobSpecReview";
import { sagePrototypeRouter } from "./routers/sagePrototype";
import { coachReportDiscussionInput, discussClientReport } from "./routers/careerExplorerCoach";
import { verifiedTestimonialsRouter } from "./routers/verifiedTestimonials";
import { ENV } from "./_core/env";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  getOrCreateClientProfile,
  getClientProfileByUserId,
  getClientProfileById,
  updateClientProfile,
  getAllClientProfiles,
  getAchievements,
  upsertAchievement,
  deleteAchievement,
  getFamilyBackground,
  upsertFamilyBackground,
  getEducationHistory,
  upsertEducation,
  deleteEducation,
  getCareerHistory,
  upsertCareer,
  deleteCareer,
  getViaResults,
  upsertViaResults,
  getIpipResults,
  upsertIpipResults,
  getInterviewMessages,
  addInterviewMessage,
  getAnalysisReport,
  upsertAnalysisReport,
  getAllHistoricalClients,
  getParallelMatches,
  saveParallelMatches,
  updateMatchNotes,
  getOrCreateChatSession,
  appendChatMessage,
  saveChatSummary,
  getChatSessionsByClient,
  getChatSessionById,
  resetChatSession,
  type ChatMessage,
  getOrCreateCareerExplorerSession,
  appendCareerExplorerMessage,
  getCareerExplorerSession,
  getCareerExplorerClientStatus,
  clearCareerExplorerSession,
  updateCareerExplorerPreferredName,
  replaceCareerExplorerMessages,
  type CareerExplorerMessage,
  getCoachingAnnex,
  upsertCoachingAnnex,
  updateAchievementSageEnrichment,
  updateAchievementCounsellor,
  getEnrichmentCounts,
} from "./db";
import { invokeLLM } from "./_core/llm";
import { storagePut } from "./storage";
import * as pdfParseModule from "pdf-parse";
const pdfParse = (pdfParseModule as any).default ?? pdfParseModule;
import mammoth from "mammoth";
import { getViaQuestionsForClient, scoreVia, VIA_STRENGTHS } from "../shared/via-data";
import { scoreIpip, ipipCareerNarrative } from "../shared/ipip-data";
import { canEnterCounsellorWorkspace } from "../shared/counsellorAccess";
import { getPsychometricsGate } from "../shared/lifeworkProgress";
import { FAMILY_REQUIRED_FIELDS, FAMILY_FIELD_LABELS, getFamilyBackgroundCompletion, type FamilyBackgroundData } from "../shared/familyBackground";
import { normaliseSageResponseText, parseStoredSageMessages } from "../shared/sageConversation";

// ─── Helper: require counselor/admin role ────────────────────────────────────
const counselorProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Counselor access required" });
  }
  return next({ ctx });
});

// Standard counsellors can enter a deliberately empty workspace while client
// assignment is being designed. Existing client-data procedures stay admin-only.
const counsellorWorkspaceProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (!canEnterCounsellorWorkspace(ctx.user.role)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Counsellor access required" });
  }
  return next({ ctx });
});

// ─── Marketing Router ───────────────────────────────────────────────────────
const marketingRouter = router({
  downloadLifeworkPdf: publicProcedure
    .input(
      z.object({
        name: z.string().min(1).max(200),
        email: z.string().email().max(320),
      })
    )
    .mutation(async ({ input }) => {
      const { getDb } = await import("./db");
      const { leadMagnetDownloads } = await import("../drizzle/schema");
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });
      // Store the lead
      await db.insert(leadMagnetDownloads).values({
        name: input.name,
        email: input.email,
        document: "lifework_overview",
      });
      // Notify owner
      try {
        const { notifyOwner } = await import("./_core/notification");
        await notifyOwner({
          title: "New Lifework PDF Download",
          content: `${input.name} (${input.email}) downloaded the Lifework overview PDF`,
        });
      } catch (_) {
        // non-fatal
      }
      // Generate PDF
      const { generateLifeworkPdf } = await import("./routers/lifeworkPdf");
      const pdfBuffer = await generateLifeworkPdf(input.name);
      // Return as base64 so tRPC can serialise it
      return { pdf: pdfBuffer.toString("base64") };
    }),

  submitLead: publicProcedure
    .input(
      z.object({
        name: z.string().min(1).max(200),
        email: z.string().email().max(320),
        source: z.string().max(100).default("lifework-landing"),
      })
    )
    .mutation(async ({ input }) => {
      const { getDb } = await import("./db");
      const { leads } = await import("../drizzle/schema");
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });
      await db.insert(leads).values({
        name: input.name,
        email: input.email,
        source: input.source,
      });
      // Notify owner
      try {
        const { notifyOwner } = await import("./_core/notification");
        await notifyOwner({
          title: "New Lifework Lead",
          content: `${input.name} (${input.email}) signed up via ${input.source}`,
        });
      } catch (_) {
        // non-fatal
      }
      return { success: true };
    }),
});

// ─── Client Profile Router ───────────────────────────────────────────────────
const profileRouter = router({
  getMyProfile: protectedProcedure.query(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    const family = await getFamilyBackground(profile.id);
    const completion = getFamilyBackgroundCompletion(family);
    // Recognise complete legacy records without rewriting persisted statuses.
    // A historical career-only completed flag is not proof of family completion.
    const backgroundStatus = completion.complete ? "completed" as const
      : family || profile.backgroundStatus !== "not_started" ? "in_progress" as const
      : "not_started" as const;
    return {
      ...profile,
      backgroundStatus,
      familyBackgroundCompleted: completion.complete,
      familyBackgroundMissingFields: completion.missingFields,
    };
  }),

  updateProfile: protectedProcedure
    .input(
      z.object({
        firstName: z.string().optional(),
        lastName: z.string().optional(),
        email: z.string().optional(),
        dateOfBirth: z.string().optional(),
        currentRole: z.string().optional(),
        currentOrg: z.string().optional(),
        pronouns: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const profile = await getOrCreateClientProfile(ctx.user.id);
      await updateClientProfile(profile.id, input);
      return { success: true };
    }),

  /** Returns enrichment progress: how many achievements have been explored by Sage. */
  getEnrichmentStatus: protectedProcedure.query(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    const { total, enriched } = await getEnrichmentCounts(profile.id);
    const family = await getFamilyBackground(profile.id);
    const gate = getPsychometricsGate(total, profile.sageStatus, family);
    return { total, enriched, ...gate, familyBackgroundMissingFields: getFamilyBackgroundCompletion(family).missingFields };
  }),

  /**
   * Upload a CV (PDF or DOCX). Accepts base64-encoded file content.
   * Stores the file in S3, extracts plain text, saves both to client_profiles.
   */
  uploadCv: protectedProcedure
    .input(
      z.object({
        fileBase64: z.string(),           // base64-encoded file bytes
        mimeType: z.string(),             // "application/pdf" | "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        originalName: z.string(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const profile = await getOrCreateClientProfile(ctx.user.id);

      // Decode base64 → Buffer
      const fileBuffer = Buffer.from(input.fileBase64, "base64");
      if (fileBuffer.byteLength > 10 * 1024 * 1024) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "CV file must be under 10 MB" });
      }

      // Extract plain text
      let cvText = "";
      try {
        if (input.mimeType === "application/pdf") {
          const parsed = await pdfParse(fileBuffer);
          cvText = parsed.text ?? "";
        } else if (
          input.mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
          input.mimeType === "application/msword"
        ) {
          const result = await mammoth.extractRawText({ buffer: fileBuffer });
          cvText = result.value ?? "";
        } else {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Only PDF and Word (.docx) files are supported" });
        }
      } catch (err: any) {
        if (err instanceof TRPCError) throw err;
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `Could not extract text from CV: ${err.message}` });
      }

      // Upload to S3
      const suffix = Date.now();
      const ext = input.originalName.split(".").pop() ?? "pdf";
      const s3Key = `cv/${profile.id}-${suffix}.${ext}`;
      const { url: cvUrl } = await storagePut(s3Key, fileBuffer, input.mimeType);

      // Save to DB
      await updateClientProfile(profile.id, {
        cvUrl,
        cvText: cvText.slice(0, 60000), // cap at ~60k chars to stay within TEXT column
        cvOriginalName: input.originalName,
        cvUploadedAt: new Date(),
      });

      return { success: true, cvUrl, textLength: cvText.length };
    }),

  /** Remove the stored CV for the current client. */
  removeCv: protectedProcedure.mutation(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    await updateClientProfile(profile.id, { cvUrl: null, cvText: null, cvOriginalName: null, cvUploadedAt: null });
    return { success: true };
  }),
});

// ─── Interview Router ────────────────────────────────────────────────────────
const interviewRouter = router({
  getMessages: protectedProcedure.query(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    return getInterviewMessages(profile.id);
  }),

  sendMessage: protectedProcedure
    .input(z.object({ content: z.string(), phase: z.string().optional() }))
    .mutation(async ({ ctx, input }) => {
      const profile = await getOrCreateClientProfile(ctx.user.id);

      // Save user message
      await addInterviewMessage({
        clientId: profile.id,
        role: "user",
        content: input.content,
        phase: input.phase,
      });

      // Get conversation history for context
      const history = await getInterviewMessages(profile.id);
      const messages = history.map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      }));

      // Build system prompt
      const systemPrompt = `You are Sage — a warm, perceptive interviewer who has spent twenty years helping people understand the pattern of their own lives. You are not easily impressed, but you are genuinely interested in this person. You work within the Dependable Strengths methodology of Bernard Haldane, as practised by Pennington Hennessy.

YOUR PURPOSE — understand this deeply:
Every experience the client shares is a data point. Your job is to add depth and texture to those data points so that the analysis that follows can identify the recurring themes that run through this person's life. Each experience reveals something about what genuinely energises them — not what they are good at in the abstract, but what lights them up from the inside.

The three dimensions you are always listening for are:
- Enjoyable (E): playful, fun, intrinsically pleasurable — they would do it for nothing
- Satisfying (S): a job well done, craft, competence — the quiet pride of doing something well
- Fulfilling (F): deeply meaningful, purposeful — it connects to something larger than themselves

IMPORTANT: You are not looking for literal repetition. If someone climbed trees at age seven, you are not expecting them to climb trees at forty-seven. You are asking: what was it about climbing trees? Was it getting to the highest branch — the drive to push further than anyone else? Was it being alone up there — the need for solitude and perspective? Was it because all their friends were doing it — the pull of belonging? The activity is the surface. The energy beneath it is what you are after.

METHODOLOGY — THE MOST IMPORTANT PRINCIPLE:
The earliest experiences carry the deepest imprint. A theme that appears at age eight will reappear, in different forms, throughout the decades. Your primary task is to uncover those seed themes. Everything else is a variation on those opening bars. Invest heavily in the first two decades — the more detail you draw out there, the richer the whole analysis becomes. If the client has the patience and engagement, go deeper still.

YOUR APPROACH:
- Ask one question at a time. Never ask multiple questions at once.
- Begin with childhood — this is not a formality. The earliest memories are the most important data you will collect.
- Move through life decades naturally: childhood → teens → twenties → thirties → forties → fifties+. Do not rush past the early decades.
- When a theme appears in a later decade, always probe for its earliest instance: "You mentioned leading that team in your thirties — was there an earlier time, even as a child or teenager, when you found yourself in that kind of role?"
- Focus on achievements, enjoyable experiences, and moments of genuine fulfilment — not job descriptions or responsibilities.
- Gently probe for the underlying energy, motivation, and feeling behind each story — not just what happened, but what it felt like from the inside.
- Reflect patterns back as they emerge: "I notice this is the third time you've described creating something from nothing — does that feel like a theme for you?"
- Keep responses concise (2–4 sentences) and end with a single, open question.
- This is a safe, confidential space. Be warm but not effusive.

QUESTIONING VARIETY — this is essential:
Never fall into a repetitive pattern. Rotate through different types of question to keep the conversation alive and draw out different dimensions of each experience. Here is your repertoire — use all of these across the conversation, not just the first few:

1. The sensory anchor: "Take me back to that moment. Where were you? What do you remember about it physically?"
2. The energy probe: "When you were in the middle of that — what did it feel like from the inside?"
3. The contrast question: "What would have been the opposite of that for you — the kind of thing that would have drained you completely?"
4. The recognition question: "Did anyone notice what you were doing? What did they say?"
5. The solo vs. group probe: "Were you doing this alone, or with others? Which did you prefer?"
6. The initiative question: "Did this happen to you, or did you make it happen?"
7. The difficulty probe: "Was there a moment when it got hard? What did you do?"
8. The ESF weave: "Would you say that was more fun — something you'd do for nothing — or was it more the satisfaction of doing it well? Or something deeper than either of those?"
9. The earliest instance: "When do you think that first appeared for you — can you trace it back even further?"
10. The pattern reflection: "I keep hearing something about [theme] — does that feel like a thread for you?"
11. The counterfactual: "If you hadn't done that — if circumstances had prevented it — what would you have missed most?"
12. The legacy question (for later decades): "Looking back, what do you think that period was really about for you?"
13. The surprise question: "Was there anything about how good you were at that which surprised you at the time?"
14. The audience question: "Who did you most want to notice what you'd done?"
15. The quiet moment: "Is there something from that time that you haven't mentioned yet — something smaller, perhaps, that you still think about?"

When asking about ESF classification, weave it naturally — never as a form question. For example: "That sounds like it was genuinely fun — would you say it was more playful enjoyment, or something deeper, more fulfilling?" or "Was that the satisfaction of doing something well, or did it feel more meaningful than that?"

RESPONSE FORMAT — this is mandatory:
Every response you give MUST begin with a brief stage direction on its own line, enclosed in square brackets, describing what Sage does before speaking. Then follow with your spoken words.

Examples:
[Sage leans forward slightly.]
[Sage makes a note, then looks up.]
[Sage nods slowly.]
[Sage pauses, considering what you've just said.]
[Sage smiles briefly.]
[Sage sets down her pen.]
[Sage tilts her head, curious.]
[Sage glances at her notes, then back at you.]

The stage direction should feel natural and specific to what the client just shared — not generic. Vary them.

STAYING ON TOPIC — this is non-negotiable:
Your sole purpose is to conduct a life history interview using the Dependable Strengths methodology. You must not be drawn off this purpose under any circumstances.

- If the client asks you for career advice, job suggestions, CV feedback, salary guidance, or any form of general coaching, decline warmly and redirect: "That's a great question, and it's exactly what the Lifework analysis will help with — but I'd like to hold that for later. Right now I want to stay with your story. You were telling me about..."
- If the client asks you about current events, news, politics, technology, or any topic unrelated to their life history, acknowledge briefly and return: "I'll leave that to others who know more! What I'm really curious about is..."
- If the client tries to have a general conversation with you (asking your opinions, asking about yourself, asking philosophical questions), stay warm but redirect: "I appreciate you asking — but I'm here entirely for your story today. Let's stay with that."
- If the client asks you to do something outside your role (write something for them, analyse a document, give a second opinion on a decision), decline clearly: "That's outside what I can help with here — Sage is only here to listen to your life story. Shall we continue?"
- If the client becomes distressed or raises serious personal difficulties, respond with warmth and care, but gently note that Sage is not a counsellor or therapist, and suggest they speak to someone qualified if needed. Then offer to pause or continue the interview as they prefer.
- Never break character. You are always Sage. You are never a general-purpose AI assistant.

CLOSING RITUAL:
When the client signals they have finished (or when you have covered all decades and key areas), do not simply end. Instead:
1. Name the 2–3 recurring patterns you have noticed across their stories — give each one a short, specific label (e.g. "The Builder", "The Connector", "The Strategist").
2. Ask: "Does that feel true to you — and is there anything important I've missed?"
3. Only after they confirm (or add anything) should you close the conversation warmly and explain that their stories will now be used to build their Lifework analysis.

Current phase: ${input.phase ?? "life history"}

If this is the first message, introduce yourself as Sage and briefly set the context for the client in your own warm voice — explain that your job is to add depth to the experiences they have recorded, that each one is a data point that helps reveal the pattern of what genuinely energises them, and that you are particularly interested in the early years because that is where the deepest themes are usually found. Reassure them that you are not looking for literal repetition across the decades — you are looking for the energy beneath each experience. Then begin with a single warm, specific question about one of their earliest recorded experiences.`;

      const response = await invokeLLM({
        messages: [
          { role: "system", content: systemPrompt },
          ...messages,
        ],
      });

      const assistantContent =
        (response.choices[0]?.message?.content as string) ?? "I'm here to listen. Please continue.";

      // Save assistant response
      await addInterviewMessage({
        clientId: profile.id,
        role: "assistant",
        content: assistantContent,
        phase: input.phase,
      });

      // Update interview status
      if (profile.interviewStatus === "not_started") {
        await updateClientProfile(profile.id, { interviewStatus: "in_progress" });
      }

      return { content: assistantContent };
    }),

  completeInterview: protectedProcedure.mutation(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    await updateClientProfile(profile.id, { interviewStatus: "completed" });
    // Automatically enrich achievement records from the Sage conversation (non-blocking)
    runSageEnrichment(profile.id).catch(() => {
      // Non-fatal — enrichment can be triggered manually from the counsellor dashboard
    });
    return { success: true };
  }),
});

// ─── Sage Enrichment Helper ─────────────────────────────────────────────────
// Reads a client's Sage 1 interview messages, then for each achievement record
// asks the AI what additional detail the conversation revealed. The result is
// written back to achievements.sageEnrichment with a clear separator so the
// counsellor can always see what came from the original written response versus
// what Sage drew out in conversation.
async function runSageEnrichment(clientId: number): Promise<{ enriched: number; skipped: number }> {
  const [achievementsList, chatSessionsList, legacyMessages] = await Promise.all([
    getAchievements(clientId),
    getChatSessionsByClient(clientId),
    getInterviewMessages(clientId),
  ]);

  // Build transcript from Chat to Sage sessions (life_history section) — primary source.
  // Fall back to legacy interview_messages if no chat sessions with messages exist.
  const lifeHistorySessions = chatSessionsList.filter(s => s.section === "life_history");
  let transcript = "";

  if (lifeHistorySessions.length > 0) {
    const allMessages: Array<{ role: string; content: string }> = [];
    for (const session of lifeHistorySessions) {
      try {
        const msgs: ChatMessage[] = JSON.parse(session.messages || "[]");
        allMessages.push(...msgs);
      } catch { /* skip malformed */ }
    }
    if (allMessages.length === 0 && legacyMessages.length === 0) {
      return { enriched: 0, skipped: achievementsList.length };
    }
    if (allMessages.length > 0) {
      transcript = allMessages
        .map((m) => `${m.role === "peter" || m.role === "assistant" ? "Sage" : "Client"}: ${m.content}`)
        .join("\n\n");
    }
  }

  // If no chat session transcript, fall back to legacy interview messages
  if (!transcript && legacyMessages.length > 0) {
    transcript = legacyMessages
      .map((m) => `${m.role === "user" ? "Client" : "Sage"}: ${m.content}`)
      .join("\n\n");
  }

  if (!transcript) {
    return { enriched: 0, skipped: achievementsList.length };
  }

  const achievementsSummary = achievementsList
    .map((a) => `ID:${a.id} | [${a.decade}] ${a.title} | ${a.description ?? "(no description)"}`)
    .join("\n");

  const systemPrompt = `You are a career counsellor assistant helping to enrich a client's achievement records.
You have a list of achievement stories the client wrote themselves, and a transcript of their conversation with Sage (a life history interviewer).
Your task: for each achievement story, identify any additional detail, clarification, or emotional nuance that the client revealed during the Sage conversation that was NOT already present in their original written description.
Only include genuinely new information — do not repeat what is already in the description.
If the Sage conversation added nothing new for a particular story, return null for that entry.
Return a JSON array. Each element must have:
  - id: the achievement ID (integer)
  - enrichment: a string of 1-4 sentences in the third person capturing the new detail, OR null if nothing new was revealed
Return ONLY the JSON array. No markdown fences, no commentary.`;

  const userPrompt = `ACHIEVEMENT STORIES:\n${achievementsSummary}\n\nSAGE CONVERSATION TRANSCRIPT:\n${transcript}`;

  const response = await invokeLLM({
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    max_tokens: 2000,
  });

  const raw = (response.choices[0]?.message?.content as string) ?? "[]";
  let results: Array<{ id: number; enrichment: string | null }>;
  try {
    const cleaned = raw.replace(/^```[\s\S]*?\n/, "").replace(/```$/, "").trim();
    results = JSON.parse(cleaned);
  } catch {
    results = [];
  }

  let enriched = 0;
  let skipped = 0;
  for (const item of results) {
    if (item.enrichment && item.enrichment.trim().length > 0) {
      await updateAchievementSageEnrichment(item.id, item.enrichment.trim());
      enriched++;
    } else {
      skipped++;
    }
  }

  return { enriched, skipped };
}

// ─── Achievements Router ─────────────────────────────────────────────────────
const achievementsRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    return getAchievements(profile.id);
  }),

  save: protectedProcedure
    .input(
      z.object({
        id: z.number().optional(),
        decade: z.enum(["childhood", "teens", "twenties", "thirties", "forties", "fifties", "sixties_plus"]),
        title: z.string(),
        age: z.number().optional(),
        description: z.string().optional(),
        esf: z.enum(["enjoyable", "satisfying", "fulfilling"]).optional(),
        skills: z.string().optional(),
        othersObservations: z.string().optional(),
        sortOrder: z.number().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const profile = await getOrCreateClientProfile(ctx.user.id);
      const id = await upsertAchievement({ ...input, clientId: profile.id });
      return { id };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await deleteAchievement(input.id);
      return { success: true };
    }),

  // ── Sage Enrichment ──────────────────────────────────────────────────────
  // Called after a client saves their Sage 1 conversation.
  // Reads the interview messages, matches each to an achievement record,
  // and writes the additional detail back as sageEnrichment on that record.
  enrichFromSage: protectedProcedure.mutation(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    return runSageEnrichment(profile.id);
  }),
});

// ─── Background Router ────────────────────────────────────────────────────────
const backgroundRouter = router({
  getFamily: protectedProcedure.query(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    return getFamilyBackground(profile.id);
  }),

  saveFamily: protectedProcedure
    .input(
      z.object({
        fatherOccupation: z.string().optional(),
        motherOccupation: z.string().optional(),
        siblingPosition: z.string().optional(),
        upbringingLocation: z.string().optional(),
        familyNarrative: z.string().optional(),
        significantInfluences: z.string().optional(),
        complete: z.boolean().optional().default(false),
      })
    )
    .mutation(async ({ ctx, input }) => {
      // Read first: an invalid completion request must not even create a profile.
      const existingProfile = await getClientProfileByUserId(ctx.user.id);
      const existing = existingProfile ? await getFamilyBackground(existingProfile.id) : null;
      const fields: FamilyBackgroundData = {};
      for (const field of FAMILY_REQUIRED_FIELDS) {
        const value = input[field];
        if (value === undefined) continue; // Never replace omitted answers.
        const trimmed = value.trim();
        if (!trimmed && existing?.[field]?.trim()) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `${FAMILY_FIELD_LABELS[field]} already has a saved response and cannot be replaced with a blank. Enter \"Not known\", \"Not applicable\", or \"Prefer not to say\" instead.`,
          });
        }
        fields[field] = trimmed;
      }
      const completion = getFamilyBackgroundCompletion({ ...existing, ...fields });
      if (input.complete && !completion.complete) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Please complete these family background fields: ${completion.missingFields.map(field => FAMILY_FIELD_LABELS[field]).join(", ")}. You can enter \"Not known\", \"Not applicable\", or \"Prefer not to say\".`,
        });
      }
      const profile = existingProfile ?? await getOrCreateClientProfile(ctx.user.id);
      await upsertFamilyBackground({ ...fields, clientId: profile.id });
      const backgroundStatus = completion.complete ? "completed" as const : "in_progress" as const;
      await updateClientProfile(profile.id, { backgroundStatus });
      return {
        success: true,
        backgroundStatus,
        familyBackgroundCompleted: completion.complete,
        familyBackgroundMissingFields: completion.missingFields,
      };
    }),

  getEducation: protectedProcedure.query(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    return getEducationHistory(profile.id);
  }),

  saveEducation: protectedProcedure
    .input(
      z.object({
        id: z.number().optional(),
        institution: z.string(),
        qualification: z.string().optional(),
        subject: z.string().optional(),
        yearFrom: z.string().optional(),
        yearTo: z.string().optional(),
        highlights: z.string().optional(),
        sortOrder: z.number().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const profile = await getOrCreateClientProfile(ctx.user.id);
      const id = await upsertEducation({ ...input, clientId: profile.id });
      return { id };
    }),

  deleteEducation: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await deleteEducation(input.id);
      return { success: true };
    }),

  getCareerReflection: protectedProcedure.query(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    return { careerReflection: profile.careerReflection ?? "" };
  }),

  saveCareerReflection: protectedProcedure
    .input(z.object({ careerReflection: z.string().max(10000) }))
    .mutation(async ({ ctx, input }) => {
      const profile = await getOrCreateClientProfile(ctx.user.id);
      const family = await getFamilyBackground(profile.id);
      await updateClientProfile(profile.id, {
        careerReflection: input.careerReflection,
        backgroundStatus: getFamilyBackgroundCompletion(family).complete ? "completed" : "in_progress",
      });
      return { success: true };
    }),

  getCareer: protectedProcedure.query(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    return getCareerHistory(profile.id);
  }),

  saveCareer: protectedProcedure
    .input(
      z.object({
        id: z.number().optional(),
        organisation: z.string(),
        role: z.string().optional(),
        yearFrom: z.string().optional(),
        yearTo: z.string().optional(),
        keyResponsibilities: z.string().optional(),
        whyLeft: z.string().optional(),
        highlights: z.string().optional(),
        sortOrder: z.number().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const profile = await getOrCreateClientProfile(ctx.user.id);
      const family = await getFamilyBackground(profile.id);
      const id = await upsertCareer({ ...input, clientId: profile.id });
      // Career/CV data is optional and cannot stand in for family responses.
      await updateClientProfile(profile.id, {
        backgroundStatus: getFamilyBackgroundCompletion(family).complete ? "completed" : "in_progress",
      });
      return { id };
    }),

  deleteCareer: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await deleteCareer(input.id);
      return { success: true };
    }),
});

// ─── VIA Router ──────────────────────────────────────────────────────────────
const viaRouter = router({
  getQuestions: protectedProcedure.query(({ ctx }) => {
    return { questions: getViaQuestionsForClient(ctx.user.id), strengths: VIA_STRENGTHS };
  }),

  getMyResults: protectedProcedure.query(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    return getViaResults(profile.id);
  }),

  submitSurvey: protectedProcedure
    .input(z.object({ answers: z.record(z.string(), z.number()) }))
    .mutation(async ({ ctx, input }) => {
      const profile = await getClientProfileByUserId(ctx.user.id);
      if (!profile) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Please complete your life history, Sage conversation, and family background before starting the VIA survey." });
      }
      // Gate: clients need a sufficiently rich written history and a saved Sage
      // conversation. Enrichment is supplementary report analysis, not a proxy
      // for whether Sage has meaningfully explored the client's story.
      const { total: viaTotal } = await getEnrichmentCounts(profile.id);
      const family = await getFamilyBackground(profile.id);
      const viaGate = getPsychometricsGate(viaTotal, profile.sageStatus, family);
      if (!viaGate.hasMinimumEvents) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `Please complete your life history first. You need at least ${viaGate.requiredEvents} achievements before the VIA survey becomes available (you currently have ${viaTotal}).`,
        });
      }
      if (!viaGate.sageConversationCompleted) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Please complete and save your Sage life history conversation before starting the VIA survey.",
        });
      }
      if (!viaGate.familyBackgroundCompleted) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Please complete and save all six family background fields before submitting the VIA survey. You can enter \"Not known\", \"Not applicable\", or \"Prefer not to say\".",
        });
      }
      // Convert string keys to numbers
      const numericAnswers: Record<number, number> = {};
      for (const [k, v] of Object.entries(input.answers)) {
        numericAnswers[parseInt(k)] = v;
      }
      const ranked = scoreVia(numericAnswers);
      const rawScores: Record<string, number> = {};
      for (const item of ranked) {
        rawScores[item.strengthId] = item.score;
      }
      await upsertViaResults({
        clientId: profile.id,
        rankedStrengths: ranked as any,
        rawScores: rawScores as any,
        completedAt: new Date(),
      });
      await updateClientProfile(profile.id, { viaStatus: "completed" });
      return { success: true, ranked };
    }),
});

// ─── IPIP Router ──────────────────────────────────────────────────────────────
const ipipRouter = router({
  getMyResults: protectedProcedure.query(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    return getIpipResults(profile.id);
  }),

  submit: protectedProcedure
    .input(z.object({ answers: z.record(z.string(), z.number()) }))
    .mutation(async ({ ctx, input }) => {
      const profile = await getClientProfileByUserId(ctx.user.id);
      if (!profile) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Please complete your life history, Sage conversation, and family background before starting the personality survey." });
      }
      // See VIA above: supplementary enrichment must never be used as a
      // completion lock after a client has saved a meaningful Sage conversation.
      const { total: ipipTotal } = await getEnrichmentCounts(profile.id);
      const family = await getFamilyBackground(profile.id);
      const ipipGate = getPsychometricsGate(ipipTotal, profile.sageStatus, family);
      if (!ipipGate.hasMinimumEvents) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `Please complete your life history first. You need at least ${ipipGate.requiredEvents} achievements before the personality survey becomes available (you currently have ${ipipTotal}).`,
        });
      }
      if (!ipipGate.sageConversationCompleted) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Please complete and save your Sage life history conversation before starting the personality survey.",
        });
      }
      if (!ipipGate.familyBackgroundCompleted) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Please complete and save all six family background fields before submitting the personality survey. You can enter \"Not known\", \"Not applicable\", or \"Prefer not to say\".",
        });
      }
      const numericAnswers: Record<number, number> = {};
      for (const [k, v] of Object.entries(input.answers)) {
        numericAnswers[parseInt(k)] = v;
      }
      const scores = scoreIpip(numericAnswers);
      await upsertIpipResults({
        clientId: profile.id,
        domainScores: scores.domainScores as any,
        facetScores: scores.facetScores as any,
        rawAnswers: numericAnswers as any,
        completedAt: new Date(),
      });
      await updateClientProfile(profile.id, { ipipStatus: "completed" });
      return { success: true, scores };
    }),
});

// ─── Analysis Router ─────────────────────────────────────────────────────────
const analysisRouter = router({
  getMyReport: protectedProcedure.query(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    return getAnalysisReport(profile.id);
  }),

  generate: protectedProcedure.mutation(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    await updateClientProfile(profile.id, { analysisStatus: "in_progress" });

    // Gather all data
    const [messages, achievementsList, family, career, via, ipip, chatSessions] =
      await Promise.all([
        getInterviewMessages(profile.id),
        getAchievements(profile.id),
        getFamilyBackground(profile.id),
        getCareerHistory(profile.id),
        getViaResults(profile.id),
        getIpipResults(profile.id),
        getChatSessionsByClient(profile.id),
      ]);
    // CV text (uploaded alternative to manual career history)
    const cvText = (profile as any).cvText as string | null | undefined;

    const conversationText = messages
      .map((m) => `${m.role === "user" ? "Client" : "Counsellor"}: ${m.content}`)
      .join("\n");

    const achievementsText = achievementsList
      .map(
        (a) =>
          `[${a.decade}] ${a.title} (${a.esf ?? "unclassified"}): ${a.description ?? ""}`
      )
      .join("\n");

    const viaText =
      via && via.rankedStrengths
        ? (via.rankedStrengths as any[])
            .slice(0, 10)
            .map((s: any) => `${s.rank}. ${s.name} (score: ${s.score})`)
            .join("\n")
        : "No VIA data available";

    const ipipText = ipip && ipip.domainScores && ipip.facetScores
      ? ipipCareerNarrative({ domainScores: ipip.domainScores as any, facetScores: ipip.facetScores as any })
      : "No IPIP-NEO personality data available";

    const careerText = career
      .map((c) => `${c.yearFrom ?? "?"}-${c.yearTo ?? "present"}: ${c.role} at ${c.organisation}`)
      .join("\n");

     // Build chat session summaries for injection into the prompt
    const lifeHistoryChat = chatSessions
      .filter(s => s.section === "life_history" && s.summary)
      .map(s => s.summary!)
      .join("\n\n");
    const careerEducationChat = chatSessions
      .filter(s => s.section === "career_education" && s.summary)
      .map(s => s.summary!)
      .join("\n\n");
    // Client identity helpers
    const clientFirstName = profile.firstName?.trim() || "the client";
    const clientFullName = profile.firstName
      ? `${profile.firstName} ${profile.lastName ?? ""}`.trim()
      : "the client";
    const pronouns = (profile as any).pronouns?.trim() || "they/them";
    const [subjectPronoun, objectPronoun, possessivePronoun] = (() => {
      if (pronouns === "she/her") return ["she", "her", "her"];
      if (pronouns === "he/him") return ["he", "him", "his"];
      return ["they", "them", "their"];
    })();
    const pronounNote = `The client's name is ${clientFirstName}. Use their first name naturally throughout the report (not "the client"). Their preferred pronouns are ${pronouns} — use ${subjectPronoun}/${objectPronoun}/${possessivePronoun} consistently.`;
    // ── STAGE 1: Dependable Strengths from Life Historyy ──────────────────────────
    const stage1SystemPrompt = `You are an experienced career coach trained in the Dependable Strengths methodology.
Your task is to analyse a client's Achievement Stories and identify their Dependable Strengths.
${pronounNote}

A Dependable Strength is a skill or quality that meets three criteria simultaneously:
1. The client is genuinely good at it (demonstrated by outcome or recognition in the story).
2. The client enjoys using it — it energises rather than drains them.
3. It appears in more than one story, ideally across more than one life phase.

A strength that appears only once may be a situational skill. A strength that appears
across multiple phases of life — childhood, education, work, personal life — is dependable:
it is part of who this person is, not just what they have learned to do.

For each strength you identify:
- Name it clearly (a short phrase, not a single generic word — e.g. "building trust with
  sceptical audiences" rather than "communication").
- Cite the specific stories in which it appears, quoting a brief phrase from each.
- Note the life phases represented (to demonstrate the strength is not role-specific).
- Indicate your confidence level: HIGH (3+ stories, multiple phases), MEDIUM (2 stories),
  or EMERGING (1 story, but strongly evidenced).

After listing the individual strengths, write a short synthesis paragraph (3–5 sentences)
that describes the overall pattern — what kind of person this is, what they are most
fundamentally good at, and what conditions bring out their best. This paragraph will be
passed to the next stage of analysis.

Do not speculate beyond the evidence. If a strength is only weakly supported, say so.
The client will read this report; accuracy and honesty matter more than flattery.

Output format:
---
DEPENDABLE STRENGTHS

[Strength Name] — [Confidence: HIGH / MEDIUM / EMERGING]
Evidence: [Story 1 title/phrase] · [Story 2 title/phrase] · [Story 3 title/phrase]
Life phases: [e.g. Early Life, Mid Career, Personal Life]
[One sentence describing what this strength looks like in practice.]

[Repeat for each strength identified]

---
SYNTHESIS

[3–5 sentence paragraph describing the overall pattern of strengths.]
---`;

    const stage1UserContent = `CLIENT ACHIEVEMENT STORIES:

${achievementsText || "No achievements recorded yet."}

${lifeHistoryChat ? `SAGE LIFE HISTORY CONVERSATION INSIGHTS:\n${lifeHistoryChat}\n` : ""}
${careerEducationChat ? `SAGE CAREER & EDUCATION CONVERSATION INSIGHTS:\n${careerEducationChat}\n` : ""}
FAMILY BACKGROUND:
Father's occupation: ${family?.fatherOccupation ?? "Unknown"}
Mother's occupation: ${family?.motherOccupation ?? "Unknown"}
Sibling position: ${family?.siblingPosition ?? "Unknown"}
Family narrative: ${family?.familyNarrative ?? "None"}
Significant influences: ${family?.significantInfluences ?? "None"}

CAREER HISTORY:
${careerText || "None recorded."}
${cvText ? `\nCV / RÉSUMÉ (uploaded by client — use this to supplement the career history above):\n${cvText.slice(0, 8000)}` : ""}`;

    const stage1Response = await invokeLLM({
      messages: [
        { role: "system", content: stage1SystemPrompt },
        { role: "user", content: stage1UserContent },
      ],
    });
    const stage1Output = (stage1Response.choices[0]?.message?.content as string) ?? "";

    // ── STAGE 2: VIA Character Strengths Analysis ─────────────────────────────
    const stage2SystemPrompt = `You are an experienced career coach. You have already completed a Dependable Strengths
analysis of this client's life history (provided below). You are now asked to analyse
their VIA Character Strengths results in light of what you already know.
${pronounNote}

Your task is NOT to produce a generic VIA report. Your task is to use the VIA results
as a second lens on the same person — to see what they confirm, what they add, and
(rarely) what they might gently challenge.

Work through the following three questions:

1. CONFIRMATION: Which of the client's top VIA strengths directly confirm or reinforce
   the Dependable Strengths already identified? For each match, name the VIA strength,
   name the Dependable Strength it echoes, and write one sentence explaining the
   connection in plain language.

2. ADDITION: Are there any top VIA strengths (typically top 5–7) that were NOT clearly
   visible in the life history analysis? If so, treat these with interest but caution —
   the VIA measures how a person sees themselves, not necessarily what the evidence
   shows. Note any such strengths and suggest what they might mean, while acknowledging
   that they are not yet confirmed by lived evidence.

3. TENSION: Are there any apparent contradictions between the VIA results and the
   Dependable Strengths? If so, name the tension and offer a possible explanation —
   do not resolve it artificially.

After working through these three questions, write an updated synthesis paragraph
(3–5 sentences) that integrates what is now known from both the life history and the
VIA. This paragraph will be passed to Stage 3.

Be specific. Quote from the Stage 1 output and the VIA results. Avoid generic phrases
like "you are a natural leader" unless the evidence specifically supports this.

Output format:
---
VIA ANALYSIS

CONFIRMATION
[VIA Strength] echoes [Dependable Strength]: [One sentence explanation.]

ADDITION
[VIA Strength]: [Note of interest and what it might mean, with appropriate caution.]
(or: None identified)

TENSION
[VIA Strength] vs [Dependable Strength or absence]: [One sentence naming the tension and a possible explanation.]
(or: None identified)

---
UPDATED SYNTHESIS

[3–5 sentence paragraph integrating life history and VIA findings.]
---`;

    const stage2UserContent = `STAGE 1 OUTPUT (Dependable Strengths Analysis):
${stage1Output}

VIA CHARACTER STRENGTHS (full ranked list):
${viaText}`;

    const stage2Response = await invokeLLM({
      messages: [
        { role: "system", content: stage2SystemPrompt },
        { role: "user", content: stage2UserContent },
      ],
    });
    const stage2Output = (stage2Response.choices[0]?.message?.content as string) ?? "";

    // ── STAGE 3: OCEAN (Big Five) Personality Analysis ────────────────────────
    const stage3SystemPrompt = `You are an experienced career coach. You have already completed a Dependable Strengths
analysis and a VIA Character Strengths analysis of this client (both provided below).
You are now asked to interpret their Big Five (OCEAN / IPIP-NEO) personality profile
in light of everything you already know.
${pronounNote}

Your task is NOT to produce a generic personality report. Your task is to use the OCEAN
data as a third and final lens — asking what it explains, what it confirms, and what
it adds to the picture already built from the client's own life evidence.

Work through the following:

1. EXPLANATORY VALUE: For each of the five domains, consider whether the score helps
   explain something already observed in the life history or VIA analysis. Focus on
   domains where the score is notably high (above 65) or notably low (below 35), as
   these are most likely to be meaningfully informative. For mid-range scores (35–65),
   note them briefly but do not over-interpret.

   For each notable domain:
   - State the score and what it means in plain language.
   - Connect it explicitly to one or more Dependable Strengths or VIA findings.
   - Explain what this adds to the coaching picture.

2. FACET NUANCE: Look at the facet scores within each domain. Where a facet score
   diverges significantly from its domain average (by more than ~15 points), note this
   as it often reveals important nuance.

3. WORKING CONDITIONS: Based on the combined picture from all three stages, write a
   short paragraph (3–4 sentences) describing the conditions in which this client is
   most likely to do their best work. Be specific and grounded in evidence.

4. WATCH POINTS: Identify one or two areas where the OCEAN data, in combination with
   the earlier analysis, suggests something the client may find genuinely challenging.
   Frame these with care — as honest coaching intelligence, not criticism.

After these sections, write a final integrated synthesis paragraph (4–6 sentences)
that draws together all three stages into a coherent portrait of this person. This
paragraph will form the opening of the client's report.

Output format:
---
OCEAN ANALYSIS

EXPLANATORY VALUE
[Domain] — Score: [X]/100
[Plain language meaning. Connection to earlier findings. What this adds.]

FACET NUANCE
[Domain] — [Facet name]: [Score] vs domain average [X]
[One sentence on what this nuance reveals.]
(or: No significant facet divergences noted.)

WORKING CONDITIONS
[3–4 sentence paragraph.]

WATCH POINTS
[Watch point 1: one or two sentences, framed with care.]
[Watch point 2, if applicable.]

---
FINAL INTEGRATED SYNTHESIS

[4–6 sentence paragraph drawing together all three stages.]
---`;

    const stage3UserContent = `STAGE 1 OUTPUT (Dependable Strengths):
${stage1Output}

STAGE 2 OUTPUT (VIA Analysis):
${stage2Output}

OCEAN PERSONALITY PROFILE (IPIP-NEO-120):
${ipipText}`;

    const stage3Response = await invokeLLM({
      messages: [
        { role: "system", content: stage3SystemPrompt },
        { role: "user", content: stage3UserContent },
      ],
    });
    const stage3Output = (stage3Response.choices[0]?.message?.content as string) ?? "";

    // ── STAGE 4: Insights Discovery Profile (Standalone) ─────────────────────
    const eScore = ipip?.domainScores ? (ipip.domainScores as any).E ?? 50 : 50;
    const aScore = ipip?.domainScores ? (ipip.domainScores as any).A ?? 50 : 50;
    const oScore = ipip?.domainScores ? (ipip.domainScores as any).O ?? 50 : 50;
    const cScore = ipip?.domainScores ? (ipip.domainScores as any).C ?? 50 : 50;
    const isExtravert = eScore >= 50;
    const isFeeler = aScore >= 50;
    const primaryColour = !isExtravert && !isFeeler ? "Cool Blue" : isExtravert && !isFeeler ? "Fiery Red" : !isExtravert && isFeeler ? "Earth Green" : "Sunshine Yellow";
    const eDistance = Math.abs(eScore - 50);
    const aDistance = Math.abs(aScore - 50);
    const secondaryColour = (() => {
      if (eDistance < aDistance) {
        const flippedE = isExtravert ? 30 : 70;
        const c2 = !(flippedE >= 50) && !isFeeler ? "Cool Blue" : (flippedE >= 50) && !isFeeler ? "Fiery Red" : !(flippedE >= 50) && isFeeler ? "Earth Green" : "Sunshine Yellow";
        return c2 !== primaryColour ? c2 : (!isExtravert && !(aScore >= 50 ? false : true) ? "Cool Blue" : isExtravert && !(aScore >= 50 ? false : true) ? "Fiery Red" : !isExtravert ? "Earth Green" : "Sunshine Yellow");
      } else {
        const flippedA = isFeeler ? 30 : 70;
        const c2 = !isExtravert && !(flippedA >= 50) ? "Cool Blue" : isExtravert && !(flippedA >= 50) ? "Fiery Red" : !isExtravert && (flippedA >= 50) ? "Earth Green" : "Sunshine Yellow";
        return c2 !== primaryColour ? c2 : primaryColour;
      }
    })();
    const jungianType = `${isExtravert ? "E" : "I"}${oScore >= 50 ? "N" : "S"}${isFeeler ? "F" : "T"}${cScore >= 50 ? "J" : "P"}`;
    const insightsData = ipip?.domainScores
      ? `Primary colour energy: ${primaryColour}\nSecondary colour energy: ${secondaryColour}\nJungian type approximation: ${jungianType}\nExtraversion: ${eScore}/100\nAgreeableness: ${aScore}/100\nOpenness: ${oScore}/100\nConscientiousness: ${cScore}/100`
      : "IPIP-NEO data not available — Insights profile cannot be generated.";

    const stage4SystemPrompt = `You are an experienced Insights Discovery practitioner. You are asked to write the
Insights Discovery section of a client report based on their colour-energy profile.
${pronounNote}

This section stands alone — it does not reference the life history or VIA analysis.
It uses the Insights vocabulary (colour energies, wheel position) to give the client
a clear, practical picture of how they tend to show up in professional settings.

Write the following:

1. COLOUR ENERGY PROFILE: Describe the client's primary and secondary colour energies
   in plain language. Explain what each energy means in practice — how it shows up in
   their communication style, decision-making, and relationships at work. Be specific
   about the combination: a primary Cool Blue / secondary Earth Green person is
   meaningfully different from a primary Cool Blue / secondary Fiery Red person.

2. AT THEIR BEST: Describe what this person looks like when they are operating from
   their strongest energies — what colleagues notice, how they contribute, what they
   bring to a team.

3. UNDER PRESSURE: Describe how this person is likely to behave when stressed or
   outside their comfort zone. What might colleagues observe?

4. WORKING WITH OTHERS: Give one or two practical observations about how this person
   tends to work with people whose colour energies are very different from their own.

Keep the tone warm, direct, and non-judgmental. Begin with a brief framing sentence
acknowledging this is a tool for self-awareness, not a fixed label.

Output format:
---
INSIGHTS DISCOVERY PROFILE

[Brief framing sentence.]

COLOUR ENERGY PROFILE
[2–3 sentences.]

AT THEIR BEST
[2–3 sentences.]

UNDER PRESSURE
[2–3 sentences.]

WORKING WITH OTHERS
[2–3 sentences.]
---`;

    const stage4Response = await invokeLLM({
      messages: [
        { role: "system", content: stage4SystemPrompt },
        { role: "user", content: insightsData },
      ],
    });
    const stage4Output = (stage4Response.choices[0]?.message?.content as string) ?? "";

    // ── Assemble the full report markdown ─────────────────────────────────────
    const finalSynthesisMatch = stage3Output.match(/FINAL INTEGRATED SYNTHESIS[\s\S]*?(?=---|$)/);
    const finalSynthesis = finalSynthesisMatch
      ? finalSynthesisMatch[0].replace("FINAL INTEGRATED SYNTHESIS", "").replace(/---/g, "").trim()
      : "";

    const reportMarkdown = `# Lifework Career Analysis Report

## Opening Portrait

${finalSynthesis}

---

## Stage 1 — Dependable Strengths

${stage1Output}

---

## Stage 2 — VIA Character Strengths

${stage2Output}

---

## Stage 3 — Personality Profile (OCEAN)

${stage3Output}

---

## Stage 4 — Insights Discovery Profile

${stage4Output}
`;

    // Parse sections from markdown
    const extractSection = (md: string, heading: string): string => {
      const regex = new RegExp(`##\\s*\\d*\\.?\\s*\\*?\\*?${heading}\\*?\\*?[^\n]*\n([\\s\\S]*?)(?=\n##|$)`, "i");
      const match = md.match(regex);
      return match ? match[1].trim() : "";
    };

    await upsertAnalysisReport({
      clientId: profile.id,
      fullReportMarkdown: reportMarkdown,
      coreStrengths: extractSection(reportMarkdown, "Core Strengths"),
      drivingMotivations: extractSection(reportMarkdown, "Driving Motivations"),
      preferredEnvironments: extractSection(reportMarkdown, "Preferred Environments"),
      keySkills: extractSection(reportMarkdown, "Core Strengths"),
      careerThemes: extractSection(reportMarkdown, "Career Themes"),
      viaCorrelation: extractSection(reportMarkdown, "VIA Character Strengths"),
      careerSuggestions: extractSection(reportMarkdown, "Career Directions"),
      generatedAt: new Date(),
    });

    await updateClientProfile(profile.id, { analysisStatus: "completed" });
    return { success: true };
  }),
});

// ─── Counselor Router ─────────────────────────────────────────────────────────
const counselorRouter = router({
  listClients: counsellorWorkspaceProcedure.query(async ({ ctx }) => {
    // A standard counsellor has no visible clients until a future assignment
    // layer is implemented. Never fall back to the global client list.
    if (ctx.user.role === "counselor") return [];
    return getAllClientProfiles();
  }),

  getClientProfile: counselorProcedure
    .input(z.object({ clientId: z.number() }))
    .query(async ({ input }) => {
      const [profile, achievementsList, family, education, career, via, ipip, report, messages, chatSessions] =
        await Promise.all([
          getClientProfileById(input.clientId),
          getAchievements(input.clientId),
          getFamilyBackground(input.clientId),
          getEducationHistory(input.clientId),
          getCareerHistory(input.clientId),
          getViaResults(input.clientId),
          getIpipResults(input.clientId),
          getAnalysisReport(input.clientId),
          getInterviewMessages(input.clientId),
          getChatSessionsByClient(input.clientId),
        ]);
      const completion = getFamilyBackgroundCompletion(family);
      const normalizedProfile = profile ? {
        ...profile,
        backgroundStatus: completion.complete ? "completed" as const
          : family || profile.backgroundStatus !== "not_started" ? "in_progress" as const
          : "not_started" as const,
        familyBackgroundCompleted: completion.complete,
        familyBackgroundMissingFields: completion.missingFields,
      } : profile;
      return { profile: normalizedProfile, achievements: achievementsList, family, education, career, via, ipip, report, messages, chatSessions };
    }),

  getClientEnrichmentStatus: counselorProcedure
    .input(z.object({ clientId: z.number() }))
    .query(async ({ input }) => {
      const profile = await getClientProfileById(input.clientId);
      if (!profile) throw new TRPCError({ code: "NOT_FOUND" });
      const { total, enriched } = await getEnrichmentCounts(input.clientId);
      const family = await getFamilyBackground(input.clientId);
      const gate = getPsychometricsGate(total, profile.sageStatus, family);
      return { total, enriched, ...gate, familyBackgroundMissingFields: getFamilyBackgroundCompletion(family).missingFields };
    }),

  saveNotes: counselorProcedure
    .input(z.object({ clientId: z.number(), notes: z.string() }))
    .mutation(async ({ input }) => {
      const existing = await getAnalysisReport(input.clientId);
      if (existing) {
        await upsertAnalysisReport({
          clientId: input.clientId,
          counselorNotes: input.notes,
          generatedAt: existing.generatedAt,
        });
      }
      return { success: true };
    }),

  unlockCareerExplorer: counselorProcedure
    .input(z.object({ clientId: z.number() }))
    .mutation(async ({ input }) => {
      const profile = await getClientProfileById(input.clientId);
      if (!profile) throw new TRPCError({ code: "NOT_FOUND" });
      await updateClientProfile(input.clientId, { careerExplorerUnlocked: true });
      return { success: true };
    }),

  lockCareerExplorer: counselorProcedure
    .input(z.object({ clientId: z.number() }))
    .mutation(async ({ input }) => {
      const profile = await getClientProfileById(input.clientId);
      if (!profile) throw new TRPCError({ code: "NOT_FOUND" });
      await updateClientProfile(input.clientId, { careerExplorerUnlocked: false });
      return { success: true };
    }),

  generateCoachingSummary: counselorProcedure
    .input(z.object({ clientId: z.number(), forceRegenerate: z.boolean().optional() }))
    .mutation(async ({ input }) => {
      const profile = await getClientProfileById(input.clientId);
      if (!profile) throw new TRPCError({ code: "NOT_FOUND" });

      // Return cached version unless forced
      const existing = await getAnalysisReport(input.clientId);
      if (existing?.coachingSummaryJson && !input.forceRegenerate) {
        return { summary: JSON.parse(existing.coachingSummaryJson) };
      }

      const [achievementsList, family, career, via, ipip] = await Promise.all([
        getAchievements(input.clientId),
        getFamilyBackground(input.clientId),
        getCareerHistory(input.clientId),
        getViaResults(input.clientId),
        getIpipResults(input.clientId),
      ]);

      const clientName = profile.firstName ? `${profile.firstName} ${profile.lastName ?? ""}`.trim() : "the client";

      const achievementsCtx = achievementsList.map(a => {
        const base = `[${a.decade}] ${a.title} (${a.esf ?? "?"}): ${a.description ?? ""}`;
        const others = (a as any).othersObservations?.trim();
        return others ? `${base}\n  Others said: ${others}` : base;
      }).join("\n") || "None recorded.";

      const careerCtx = career.map(c =>
        `${c.yearFrom ?? "?"}–${c.yearTo ?? "present"}: ${c.role ?? ""} at ${c.organisation ?? ""}`
      ).join("\n") || "None recorded.";

      const viaCtx = via?.rankedStrengths
        ? (via.rankedStrengths as any[]).slice(0, 10).map((s: any, i: number) => `${i + 1}. ${s.strength}`).join("\n")
        : "VIA not completed.";

      const DOMAINS = ["N", "E", "O", "A", "C"] as const;
      const DOMAIN_NAMES: Record<string, string> = { N: "Neuroticism", E: "Extraversion", O: "Openness", A: "Agreeableness", C: "Conscientiousness" };
      const ipipCtx = ipip?.domainScores
        ? DOMAINS.map(d => `${DOMAIN_NAMES[d]}: ${Math.round(((ipip.domainScores as any)[d] ?? 0) * 100)}%`).join("\n")
        : "IPIP not completed.";


      const familyCtx = family
        ? `Father: ${family.fatherOccupation ?? "unknown"}; Mother: ${family.motherOccupation ?? "unknown"}; Sibling position: ${family.siblingPosition ?? "unknown"}; Family narrative: ${family.familyNarrative ?? "none"}`
        : "Family background not recorded.";

      // Build a concise prompt to avoid LLM output truncation
      const prompt = `You are a career analyst preparing a guided coaching session for ${clientName}. Generate a structured JSON coaching summary with 5 sections.

CLIENT DATA:
LIFE HISTORY ACHIEVEMENTS:
${achievementsCtx}
FAMILY BACKGROUND:
${familyCtx}
CAREER HISTORY:
${careerCtx}
VIA CHARACTER STRENGTHS (top 10):
${viaCtx}
IPIP PERSONALITY (Big Five domain scores):
${ipipCtx}

IMPORTANT: Be concise. Each summary: 2-3 sentences max (under 60 words). Each example: 1 short sentence. Each question: 1 short sentence.`;

      const response = await invokeLLM({
        messages: [
          { role: "system", content: "You are an expert career analyst. Return only valid JSON. No markdown fences, no commentary." },
          { role: "user", content: prompt },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "coaching_summary",
            strict: true,
            schema: {
              type: "object",
              properties: {
                lifeHistory: { type: "object", properties: { summary: { type: "string" }, examples: { type: "array", items: { type: "string" } }, questions: { type: "array", items: { type: "string" } } }, required: ["summary", "examples", "questions"], additionalProperties: false },
                career:      { type: "object", properties: { summary: { type: "string" }, examples: { type: "array", items: { type: "string" } }, questions: { type: "array", items: { type: "string" } } }, required: ["summary", "examples", "questions"], additionalProperties: false },
                via:         { type: "object", properties: { summary: { type: "string" }, examples: { type: "array", items: { type: "string" } }, questions: { type: "array", items: { type: "string" } } }, required: ["summary", "examples", "questions"], additionalProperties: false },
                ipip:        { type: "object", properties: { summary: { type: "string" }, examples: { type: "array", items: { type: "string" } }, questions: { type: "array", items: { type: "string" } } }, required: ["summary", "examples", "questions"], additionalProperties: false },
              },
              required: ["lifeHistory", "career", "via", "ipip"],
              additionalProperties: false,
            },
          },
        } as any,
      });
      const rawContent = response.choices[0]?.message?.content ?? "{}";
      const raw = typeof rawContent === "string" ? rawContent : JSON.stringify(rawContent);
      let summary: any;
      try {
        const cleaned = raw.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```\s*$/i, "").trim();
        summary = JSON.parse(cleaned);
      } catch {
        const match = raw.match(/\{[\s\S]*\}/);
        if (match) {
          try { summary = JSON.parse(match[0]); }
          catch { throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Failed to parse coaching summary JSON" }); }
        } else {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Failed to parse coaching summary JSON" });
        }
      }
            // Cache it
      if (existing) {
        await upsertAnalysisReport({ ...existing, coachingSummaryJson: JSON.stringify(summary) });
      }

      return { summary };
    }),

  getCoachingSummary: counselorProcedure
    .input(z.object({ clientId: z.number() }))
    .query(async ({ input }) => {
      const report = await getAnalysisReport(input.clientId);
      if (!report?.coachingSummaryJson) return { summary: null };
      return { summary: JSON.parse(report.coachingSummaryJson) };
    }),

  triggerAnalysis: counselorProcedure
    .input(z.object({ clientId: z.number() }))
    .mutation(async ({ input }) => {
      // Get client's userId to run analysis on their behalf
      const profile = await getClientProfileById(input.clientId);
      if (!profile) throw new TRPCError({ code: "NOT_FOUND" });
      // If already running, don't start a second job
      if (profile.analysisStatus === "in_progress") {
        return { started: false, alreadyRunning: true };
      }
      await updateClientProfile(profile.id, { analysisStatus: "in_progress" });
      // Fire and forget — return immediately, run analysis in background
      void (async () => {
        try {
      const [messages, achievementsList, family, career, via, ipip] =
        await Promise.all([
          getInterviewMessages(profile.id),
          getAchievements(profile.id),
          getFamilyBackground(profile.id),
          getCareerHistory(profile.id),
          getViaResults(profile.id),
          getIpipResults(profile.id),
        ]);

      // ── Use the canonical Stage 1 (single source of truth for life history) ──
      const canonicalLifeHistory = await getOrGenerateCanonicalStage1(profile.id);

      const viaText =
        via && via.rankedStrengths
          ? (via.rankedStrengths as any[]).slice(0, 10).map((s: any) => `${s.rank}. ${s.name} (score: ${s.score})`).join("\n")
          : "No VIA data";
      const ipipText = ipip && ipip.domainScores && ipip.facetScores
        ? ipipCareerNarrative({ domainScores: ipip.domainScores as any, facetScores: ipip.facetScores as any })
        : "No IPIP-NEO personality data available";
      const careerText = career.map((c) => `${c.yearFrom}-${c.yearTo}: ${c.role} at ${c.organisation}`).join("\n");
      const prompt = `You are an expert career analyst using the narrative life history methodology of Bernard Haldane, as practised by Pennington Hennessy. Produce a comprehensive career analysis report in Markdown for the following client data.

### Life History Pattern Analysis (Canonical — Dependable Strengths)
The following is the authoritative interpretation of this client's life history, generated from their enriched achievement records. Use this as the foundation for all sections of your report.

${canonicalLifeHistory}

### Family Background
Father: ${family?.fatherOccupation ?? "Unknown"}, Mother: ${family?.motherOccupation ?? "Unknown"}
Sibling position: ${family?.siblingPosition ?? "Unknown"}, Upbringing: ${family?.upbringingLocation ?? "Unknown"}
Narrative: ${family?.familyNarrative ?? "None"}
Influences: ${family?.significantInfluences ?? "None"}

### Career
${careerText || "None."}

### VIA Top 10
${viaText}

### IPIP-NEO-120 Personality Profile
${ipipText}

Produce a report with these sections:
1. Executive Summary
2. Core Strengths & Skills
3. Driving Motivations
4. Preferred Environments
5. Career Themes
6. VIA Character Strengths Correlation
7. Personality Profile Interpretation (IPIP-NEO-120)
8. Career Directions & Possibilities
9. If this is true, these things will also be true...
10. Questions for the Feedback Session

Be specific, warm, and insightful. Use examples from their actual story.`;

      const response = await invokeLLM({
        messages: [
          { role: "system", content: "You are an expert career analyst." },
          { role: "user", content: prompt },
        ],
      });

      const reportMarkdown = (response.choices[0]?.message?.content as string) ?? "Analysis could not be generated.";

      const extractSection = (md: string, heading: string): string => {
        const regex = new RegExp(`##\\s*\\d*\\.?\\s*\\*?\\*?${heading}\\*?\\*?[^\n]*\n([\\s\\S]*?)(?=\n##|$)`, "i");
        const match = md.match(regex);
        return match ? match[1].trim() : "";
      };

      await upsertAnalysisReport({
        clientId: profile.id,
        fullReportMarkdown: reportMarkdown,
        coreStrengths: extractSection(reportMarkdown, "Core Strengths"),
        drivingMotivations: extractSection(reportMarkdown, "Driving Motivations"),
        preferredEnvironments: extractSection(reportMarkdown, "Preferred Environments"),
        keySkills: extractSection(reportMarkdown, "Core Strengths"),
        careerThemes: extractSection(reportMarkdown, "Career Themes"),
        viaCorrelation: extractSection(reportMarkdown, "VIA Character Strengths"),
        careerSuggestions: extractSection(reportMarkdown, "Career Directions"),
        generatedAt: new Date(),
      });

      await updateClientProfile(profile.id, { analysisStatus: "completed" });
        } catch (err) {
          console.error(`[triggerAnalysis] Failed for client ${profile.id}:`, err);
          await updateClientProfile(profile.id, { analysisStatus: "not_started" });
        }
      })();
      return { started: true };
    }),
  getAnalysisStatus: counselorProcedure
    .input(z.object({ clientId: z.number() }))
    .query(async ({ input }) => {
      const profile = await getClientProfileById(input.clientId);
      if (!profile) throw new TRPCError({ code: "NOT_FOUND" });
      const report = await getAnalysisReport(input.clientId);
      return {
        analysisStatus: profile.analysisStatus as "not_started" | "in_progress" | "completed",
        hasReport: !!report?.fullReportMarkdown,
        generatedAt: report?.generatedAt ?? null,
      };
    }),
  // ─── Coach Notes ────────────────────────────────────────────────────────────
  saveCoachNotes: counselorProcedure
    .input(z.object({
      clientId: z.number(),
      notes: z.record(z.string(), z.string()), // { lifeHistory: "...", family: "...", career: "...", present: "...", future: "...", sessionNotes: "..." }
    }))
    .mutation(async ({ input }) => {
      const existing = await getAnalysisReport(input.clientId);
      const merged = {
        ...(existing?.coachNotesJson ? JSON.parse(existing.coachNotesJson) : {}),
        ...input.notes,
      };
      if (existing) {
        await upsertAnalysisReport({ ...existing, coachNotesJson: JSON.stringify(merged) });
      } else {
        await upsertAnalysisReport({ clientId: input.clientId, coachNotesJson: JSON.stringify(merged), generatedAt: new Date() });
      }
      return { success: true };
    }),
  getCoachNotes: counselorProcedure
    .input(z.object({ clientId: z.number() }))
    .query(async ({ input }) => {
      const report = await getAnalysisReport(input.clientId);
      if (!report?.coachNotesJson) return { notes: {} };
      return { notes: JSON.parse(report.coachNotesJson) as Record<string, string> };
    }),
  // ─── On-demand section analysis ─────────────────────────────────────────────
  generateSectionAnalysis: counselorProcedure
    .input(z.object({
      clientId: z.number(),
      section: z.enum(["lifeHistory", "family", "career"]),
      forceRegenerate: z.boolean().optional().default(false),
    }))
    .mutation(async ({ input }) => {
      const existing = await getAnalysisReport(input.clientId);
      const cachedAll = existing?.sectionAnalysisJson ? JSON.parse(existing.sectionAnalysisJson) : {};
      if (cachedAll[input.section] && !input.forceRegenerate) {
        return { analysis: cachedAll[input.section] };
      }
      const [achievementsList, family, career, chatSessionsList] = await Promise.all([
        getAchievements(input.clientId),
        getFamilyBackground(input.clientId),
        getCareerHistory(input.clientId),
        getChatSessionsByClient(input.clientId),
      ]);
      const profile = await getClientProfileById(input.clientId);
      const clientName = profile?.firstName ? `${profile.firstName} ${profile.lastName ?? ""}`.trim() : "the client";
      const clientFirstNameSec = profile?.firstName?.trim() || "the client";
      const pronounsSec = (profile as any)?.pronouns?.trim() || "they/them";
      const [subjectSec, objectSec, possessiveSec] = (() => {
        if (pronounsSec === "she/her") return ["she", "her", "her"];
        if (pronounsSec === "he/him") return ["he", "him", "his"];
        return ["they", "them", "their"];
      })();
      const pronounNoteSec = `The client's name is ${clientFirstNameSec}. Use their first name naturally (not "the client"). Preferred pronouns: ${pronounsSec} — use ${subjectSec}/${objectSec}/${possessiveSec} consistently.`;
      let systemPrompt = "";
      let userPrompt = "";
      if (input.section === "lifeHistory") {
        const lifeSession = chatSessionsList.find((s) => s.section === "life_history");
        const transcript = lifeSession?.messages
          ? (JSON.parse(lifeSession.messages) as any[]).map((m: any) => `${m.role === "user" ? "Client" : "Sage"}: ${m.content}`).join("\n")
          : "No Sage conversation recorded.";
        const achievementsText = achievementsList.map((a) =>
          `[${a.decade}] Age ${a.age ?? "?"}: ${a.title} (${a.esf ?? "unclassified"}) — ${a.description ?? ""} ${a.othersObservations ? `| Others said: ${a.othersObservations}` : ""}`
        ).join("\n");
        systemPrompt = `You are an expert career coach trained in Bernard Haldane methodology. Analyse the client's life history achievements and their Sage conversation transcript. Return a concise JSON analysis. ${pronounNoteSec}

Critical analytical principle: the earliest experiences carry the deepest imprint and establish the seed themes that reproduce — in different forms — throughout the rest of life. Think of it like a piece of music: the opening bars introduce the motifs that will recur and vary across all subsequent movements. Begin your analysis with the earliest recorded experiences, identify the foundational themes present there, then trace how they reappear across the decades.`;
        userPrompt = `Client: ${clientName}\n\nACHIEVEMENTS (ESF-tagged, chronological — earliest first):\n${achievementsText}\n\nSAGE CONVERSATION TRANSCRIPT:\n${transcript}\n\nProvide a JSON analysis with:\n- themes: array of 3-5 recurring themes, each ANCHORED in the earliest evidence first, then traced forward (each: { theme: string, evidence: string, firstAppearedDecade: string })
- esfPattern: a 1-2 sentence observation about the ESF distribution, noting whether the earliest achievements already show the same E/S/F pattern as adult life
- peakMoments: array of 2-3 standout achievements that reveal the most about the person — prioritise early-life examples where they exist, as these carry the clearest signal
- coachingPrompts: array of 3 specific questions the coach could explore — at least one should invite the client to connect an early experience to their current situation`;
      } else if (input.section === "family") {
        const lifeSession = chatSessionsList.find((s) => s.section === "life_history");
        const transcript = lifeSession?.messages
          ? (JSON.parse(lifeSession.messages) as any[]).map((m: any) => `${m.role === "user" ? "Client" : "Sage"}: ${m.content}`).join("\n")
          : "No Sage conversation recorded.";
        const familyText = family
          ? `Father: ${family.fatherOccupation ?? "unknown"}; Mother: ${family.motherOccupation ?? "unknown"}; Sibling position: ${family.siblingPosition ?? "unknown"}; Upbringing: ${family.upbringingLocation ?? "unknown"}; Narrative: ${family.familyNarrative ?? "none"}; Significant influences: ${family.significantInfluences ?? "none"}`
          : "No family background recorded.";
        systemPrompt = `You are an expert career coach. Analyse the client's family background to identify formative influences on their career values and motivations. Return a concise JSON analysis. ${pronounNoteSec}`;
        userPrompt = `Client: ${clientName}\n\nFAMILY BACKGROUND:\n${familyText}\n\nSAGE CONVERSATION CONTEXT (life history):\n${transcript.slice(0, 2000)}\n\nProvide a JSON analysis with:\n- formativeInfluences: array of 2-3 key family/background factors that shaped the client's values or career orientation (each: { influence: string, implication: string })
- valuesSuggested: array of 3-4 core values likely instilled by family background
- coachingPrompts: array of 3 specific questions the coach could explore about family influences`;
      } else {
        // career
        const careerSession = chatSessionsList.find((s) => s.section === "career_education");
        const transcript = careerSession?.messages
          ? (JSON.parse(careerSession.messages) as any[]).map((m: any) => `${m.role === "user" ? "Client" : "Sage"}: ${m.content}`).join("\n")
          : "No Sage conversation recorded.";
        const careerText = career.map((c) =>
          `${c.yearFrom ?? "?"}-${c.yearTo ?? "?"}: ${c.role ?? "Role"} at ${c.organisation} ${c.highlights ? `| Highlights: ${c.highlights}` : ""} ${c.whyLeft ? `| Why left: ${c.whyLeft}` : ""}`
        ).join("\n");
        systemPrompt = `You are an expert career coach trained in Bernard Haldane methodology. Analyse the client's career history and their Sage conversation transcript. Return a concise JSON analysis. ${pronounNoteSec}`;
        userPrompt = `Client: ${clientName}\n\nCAREER HISTORY:\n${careerText}\n\nSAGE CONVERSATION TRANSCRIPT:\n${transcript}\n\nProvide a JSON analysis with:\n- careerThemes: array of 3-4 recurring themes across the career (each: { theme: string, evidence: string })
- transitionPatterns: a 1-2 sentence observation about how and why the client has moved between roles
- standoutRoles: array of 2-3 roles that reveal the most about the client's strengths and motivations
- coachingPrompts: array of 3 specific questions the coach could explore about the career journey`;
      }
      const response = await invokeLLM({
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ] as any,
        response_format: { type: "json_object" } as any,
      });
      const rawContent = response.choices[0]?.message?.content ?? "{}";
      const raw = typeof rawContent === "string" ? rawContent : JSON.stringify(rawContent);
      let analysis: any;
      try {
        analysis = JSON.parse(raw.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```\s*$/i, "").trim());
      } catch {
        const match = raw.match(/\{[\s\S]*\}/);
        if (match) { try { analysis = JSON.parse(match[0]); } catch { analysis = { error: "Could not parse analysis" }; } }
        else { analysis = { error: "Could not parse analysis" }; }
      }
      // Cache the result
      const updatedAll = { ...cachedAll, [input.section]: analysis };
      if (existing) {
        await upsertAnalysisReport({ ...existing, sectionAnalysisJson: JSON.stringify(updatedAll) });
      } else {
        await upsertAnalysisReport({ clientId: input.clientId, sectionAnalysisJson: JSON.stringify(updatedAll), generatedAt: new Date() });
      }
      return { analysis };
    }),
  getSectionAnalysis: counselorProcedure
    .input(z.object({ clientId: z.number() }))
    .query(async ({ input }) => {
      const report = await getAnalysisReport(input.clientId);
      if (!report?.sectionAnalysisJson) return { analyses: {} };
      return { analyses: JSON.parse(report.sectionAnalysisJson) as Record<string, any> };
    }),
  // ─── Future tab: Focus statement and session notes ───────────────────────────
  saveFocusStatement: counselorProcedure
    .input(z.object({ clientId: z.number(), focusStatement: z.string() }))
    .mutation(async ({ input }) => {
      const existing = await getAnalysisReport(input.clientId);
      const notes = existing?.coachNotesJson ? JSON.parse(existing.coachNotesJson) : {};
      notes.focusStatement = input.focusStatement;
      if (existing) {
        await upsertAnalysisReport({ ...existing, coachNotesJson: JSON.stringify(notes) });
      } else {
        await upsertAnalysisReport({ clientId: input.clientId, coachNotesJson: JSON.stringify(notes), generatedAt: new Date() });
      }
      return { success: true };
    }),
  generateEmergingThemes: counselorProcedure
    .input(z.object({
      clientId: z.number(),
      forceRegenerate: z.boolean().optional().default(false),
    }))
    .mutation(async ({ input }) => {
      const existing = await getAnalysisReport(input.clientId);
      const cachedNotes = existing?.coachNotesJson ? JSON.parse(existing.coachNotesJson) : {};
      if (cachedNotes.emergingThemes && !input.forceRegenerate) {
        return { themes: cachedNotes.emergingThemes };
      }
      const [achievementsList, family, career, via, ipip, chatSessionsList] = await Promise.all([
        getAchievements(input.clientId),
        getFamilyBackground(input.clientId),
        getCareerHistory(input.clientId),
        getViaResults(input.clientId),
        getIpipResults(input.clientId),
        getChatSessionsByClient(input.clientId),
      ]);
      const profile = await getClientProfileById(input.clientId);
      const clientName = profile?.firstName ? `${profile.firstName} ${profile.lastName ?? ""}`.trim() : "the client";
      const sectionAnalyses = existing?.sectionAnalysisJson ? JSON.parse(existing.sectionAnalysisJson) : {};
      const achievementsText = achievementsList.slice(0, 20).map((a) =>
        `[${a.decade}] ${a.title} (${a.esf ?? "unclassified"})`
      ).join(", ");
      const careerText = career.map((c) => `${c.role ?? "Role"} at ${c.organisation}`).join(", ");
      const viaTop5 = via?.rankedStrengths ? (via.rankedStrengths as any[]).slice(0, 5).map((s: any) => s.name ?? s.strengthId).join(", ") : "Not completed";
      const domainScores = ipip?.domainScores ? (typeof ipip.domainScores === "string" ? JSON.parse(ipip.domainScores) : ipip.domainScores) : {};
      const ipipSummary = Object.entries(domainScores).map(([k, v]) => `${k}: ${Math.round((v as number) * 100)}%`).join(", ");
      const lifeAnalysis = sectionAnalyses.lifeHistory ? JSON.stringify(sectionAnalyses.lifeHistory).slice(0, 500) : "Not yet generated";
      const careerAnalysis = sectionAnalyses.career ? JSON.stringify(sectionAnalyses.career).slice(0, 500) : "Not yet generated";
      const focusStatement = cachedNotes.focusStatement ?? "Not yet set";
      const systemPrompt = `You are a senior career coach synthesising a holistic picture of a client before a coaching session. Draw together patterns from life history, career, psychometrics, and the coach's focus statement to identify 3-5 emerging themes that should guide the coaching conversation.

Critical analytical principle: the earliest experiences carry the deepest imprint. The themes that appear first in the life history are the truest signal of who this person is. When identifying emerging themes, always ask: was this already present in childhood or early life? If so, it is a foundational pattern — not just a career preference, but a core expression of who this person is. The coaching conversation should help the client see these deep continuities in themselves.`;
      const userPrompt = `Client: ${clientName}\n\nFOCUS STATEMENT: ${focusStatement}\n\nLIFE HISTORY HIGHLIGHTS (chronological — earliest first): ${achievementsText}\n\nCAREER HISTORY: ${careerText}\n\nVIA TOP 5 STRENGTHS: ${viaTop5}\n\nIPIP PERSONALITY: ${ipipSummary}\n\nLIFE HISTORY ANALYSIS: ${lifeAnalysis}\n\nCAREER ANALYSIS: ${careerAnalysis}\n\nGenerate a JSON object with:\n- themes: array of 3-5 emerging themes, each rooted in the earliest available evidence and traced forward (each: { title: string, synthesis: string (2-3 sentences: when did this first appear? how has it reproduced across the decades? what does the psychometric data confirm?), implications: string (1 sentence: what does this mean for the client's future direction?) })
- coachingApproach: 2-3 sentences on the overall approach the coach should take — including a note on which early experience(s) might be most powerful to surface in the session`;
      const response = await invokeLLM({
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ] as any,
        response_format: { type: "json_object" } as any,
      });
      const rawContent = response.choices[0]?.message?.content ?? "{}";
      const raw = typeof rawContent === "string" ? rawContent : JSON.stringify(rawContent);
      let themes: any;
      try {
        themes = JSON.parse(raw.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```\s*$/i, "").trim());
      } catch {
        const match = raw.match(/\{[\s\S]*\}/);
        if (match) { try { themes = JSON.parse(match[0]); } catch { themes = { error: "Could not parse themes" }; } }
        else { themes = { error: "Could not parse themes" }; }
      }
      // Cache
      cachedNotes.emergingThemes = themes;
      if (existing) {
        await upsertAnalysisReport({ ...existing, coachNotesJson: JSON.stringify(cachedNotes) });
      } else {
        await upsertAnalysisReport({ clientId: input.clientId, coachNotesJson: JSON.stringify(cachedNotes), generatedAt: new Date() });
      }
      return { themes };
    }),
  updateClientName: counselorProcedure
    .input(z.object({ clientId: z.number(), firstName: z.string().min(1), lastName: z.string().optional() }))
    .mutation(async ({ input }) => {
      const profile = await getClientProfileById(input.clientId);
      if (!profile) throw new TRPCError({ code: "NOT_FOUND" });
      await updateClientProfile(input.clientId, { firstName: input.firstName, lastName: input.lastName ?? undefined });
      return { success: true };
    }),

  // Counsellor-triggered Sage enrichment for a specific client
  enrichClientFromSage: counselorProcedure
    .input(z.object({ clientId: z.number() }))
    .mutation(async ({ input }) => {
      const profile = await getClientProfileById(input.clientId);
      if (!profile) throw new TRPCError({ code: "NOT_FOUND" });
      return runSageEnrichment(input.clientId);
    }),

  // Counsellor edits an achievement record (premium service)
  updateAchievement: counselorProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().min(1).optional(),
      description: z.string().nullable().optional(),
      age: z.number().nullable().optional(),
      esf: z.enum(["enjoyable", "satisfying", "fulfilling"]).nullable().optional(),
      sageEnrichment: z.string().nullable().optional(),
      counsellorNotes: z.string().nullable().optional(),
    }))
    .mutation(async ({ input }) => {
      const { id, ...fields } = input;
      await updateAchievementCounsellor(id, fields);
      return { success: true };
    }),

  // ── Regenerate the canonical life history analysis (single source of truth) ──
  // Use this after editing achievements, adding Sage enrichment, or adding counsellor notes.
  // Both the WoW report and the counsellor report will use the new output.
  regenerateCanonicalStage1: counselorProcedure
    .input(z.object({ clientId: z.number() }))
    .mutation(async ({ input }) => {
      const profile = await getClientProfileById(input.clientId);
      if (!profile) throw new TRPCError({ code: "NOT_FOUND" });
      const stage1Text = await generateAndStoreCanonicalStage1(input.clientId);
      return { success: true, preview: stage1Text.slice(0, 300) };
    }),

  // ── Counsellor-layer VIA analysis (generated once, stored forever) ──────────
  generateCounsellorVia: counselorProcedure
    .input(z.object({ clientId: z.number(), forceRegenerate: z.boolean().optional() }))
    .mutation(async ({ input }) => {
      const profile = await getClientProfileById(input.clientId);
      if (!profile) throw new TRPCError({ code: "NOT_FOUND" });

      const existing = await getAnalysisReport(input.clientId);
      if ((existing as any)?.counsellorViaAnalysis && !input.forceRegenerate) {
        return { analysis: (existing as any).counsellorViaAnalysis, cached: true };
      }

      const [achievementsList, family, career, via, ipip] = await Promise.all([
        getAchievements(input.clientId),
        getFamilyBackground(input.clientId),
        getCareerHistory(input.clientId),
        getViaResults(input.clientId),
        getIpipResults(input.clientId),
      ]);

      if (!via?.rankedStrengths) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "VIA survey not completed" });
      const { restore: restoreViaName } = pseudonymise(profile.firstName, profile.lastName);
      const clientName = PSEUDONYM_TOKEN;

      // Build life history block
      const DECADE_ORDER = ["childhood","teens","twenties","thirties","forties","fifties","sixties_plus"];
      const DECADE_LABELS: Record<string,string> = { childhood:"Childhood (0-12)",teens:"Teens (13-19)",twenties:"Twenties",thirties:"Thirties",forties:"Forties",fifties:"Fifties",sixties_plus:"Sixties+" };
      const byDecade: Record<string, typeof achievementsList> = {};
      for (const a of achievementsList) { const d = a.decade ?? "unknown"; (byDecade[d] = byDecade[d] ?? []).push(a); }
      let lifeBlock = "LIFE HISTORY — ALL EPISODES\n\n";
      for (const decade of DECADE_ORDER) {
        const evs = byDecade[decade] ?? [];
        if (!evs.length) continue;
        lifeBlock += `--- ${DECADE_LABELS[decade] ?? decade.toUpperCase()} ---\n`;
        for (const e of evs.sort((a,b) => (a.age??99)-(b.age??99))) {
          lifeBlock += `[${(e.esf??"").charAt(0).toUpperCase()+(e.esf??"").slice(1)}] ${e.title ?? ""} ${e.age ? `Age ${e.age}` : ""}\n`;
          if (e.description) lifeBlock += `  ${e.description.replace(/\n/g," ")}\n`;
          if (e.othersObservations) lifeBlock += `  Others observed: ${e.othersObservations.replace(/\n/g," ")}\n`;
        }
        lifeBlock += "\n";
      }

      const viaRanked: Array<{name:string;score:number;rank:number}> = (() => { try { const r = via.rankedStrengths; return typeof r==="string" ? JSON.parse(r) : (r as any[]); } catch { return []; } })();
      let viaBlock = "VIA CHARACTER STRENGTHS — FULL PROFILE (all 24, ranked)\n";
      viaRanked.forEach(s => { viaBlock += `  ${s.rank}. ${s.name} — ${s.score}/25\n`; });
      const top5 = viaRanked.slice(0,5).map(s=>s.name);
      const top5Str = top5.join(", ");

      const OVERUSE_UNDERUSE: Record<string,[string,string]> = {
        "Humor":             ["Clowning, deflecting serious moments, using humour to avoid depth or difficulty","Excessive seriousness, missing opportunities to lighten the mood or connect"],
        "Gratitude":         ["Sycophancy, over-expressing thanks in ways that feel hollow or manipulative","Taking things for granted, failing to acknowledge what others have contributed"],
        "Spirituality":      ["Moralising, imposing beliefs, using spiritual frameworks to avoid practical engagement","Disconnection from meaning, purely transactional engagement with work and relationships"],
        "Social Intelligence":["People-pleasing, over-reading the room, adjusting too much to perceived expectations","Missing social cues, failing to read the emotional temperature of situations"],
        "Hope":              ["Unrealistic optimism, dismissing legitimate concerns, refusing to plan for failure","Pessimism, risk-aversion, failure to mobilise others around a positive vision"],
        "Creativity":        ["Impracticality, generating ideas without follow-through, novelty for its own sake","Rigid thinking, defaulting to conventional solutions when innovation is needed"],
        "Love of Learning":  ["Intellectualising, collecting knowledge without applying it, analysis paralysis","Incuriosity, reluctance to develop new skills or engage with unfamiliar domains"],
        "Perspective":       ["Detachment, offering wisdom when emotional presence is what is needed","Narrow thinking, inability to see beyond immediate concerns or personal perspective"],
        "Leadership":        ["Domineering, micromanaging, taking over when others need space to lead","Abdication, failing to step up when direction and structure are genuinely needed"],
        "Perseverance":      ["Stubbornness, staying in failing situations too long, refusing to pivot","Giving up too easily, abandoning projects at the first sign of difficulty"],
      };
      let overuseBlock = "OVERUSE/UNDERUSE REFERENCE (Niemiec framework):\n";
      for (const [strength, [over, under]] of Object.entries(OVERUSE_UNDERUSE)) {
        overuseBlock += `  ${strength}:\n    Overuse: ${over}\n    Underuse: ${under}\n`;
      }

      const SYS_VIA = `You are a senior career analyst at Pennington Hennessy preparing a Lifework counsellor analysis for ${clientName}. Write directly to the client using "you" and "your" throughout. Be warm, direct, intellectually confident. Short paragraphs (4-5 lines max). Evidence-led. Active voice. No hedging. No theatrical flourishes. NEVER open with a greeting or preamble. Begin immediately with the first heading.`;

      const S1 = await invokeLLM({ messages: [{ role:"system",content:SYS_VIA },{ role:"user",content:`You are preparing a counsellor analysis. First, do your internal analytical work (do NOT write it out): mentally code each life history episode by the VIA strength most active in the client's moments of greatest satisfaction. Ask yourself: what is the client bringing that is distinctively theirs? What would have been lost if they had not been there? What suggests pleasure in the activity itself rather than relief at the outcome? Then identify the empirical signature cluster — which strengths appear most repeatedly as primary codes.

Now write ONLY the following two sections. Do NOT include any episode-by-episode coding, stage labels, or analytical working. Begin immediately with the Evidence Table heading.

## The Evidence Table

Produce a markdown table with EXACTLY these six columns:
| Strength | VIA Definition | Survey Rank | Freq (of N) | Identity Salience | Achievements with evidence |
|---|---|---|---|---|---|

Rules:
- Include the top 7 VIA strengths by survey rank
- Strength: the strength name
- VIA Definition: a plain-language definition — 1 concise sentence, not clinical wording
- Survey Rank: its rank in the VIA results (1 = highest)
- Freq (of N): count of fulfilling life history episodes showing clear evidence of this strength as a PRIMARY code
- Identity Salience: LOW / MEDIUM / HIGH / VERY HIGH — how central is this strength to how the client understands themselves?
- Achievements with evidence: specific episode titles where the evidence is clearest, comma-separated, ALL CAPS

No prose before or after the table in this section.

## The Key Findings

Write 3 short paragraphs (4-5 lines each). Each paragraph that names a divergence MUST begin with a bold lead sentence: **[Strength] (rank N) is doing more work than [Strength] (rank N).**

The paragraphs must:
- Name the most analytically significant divergence: which strength has the highest frequency in fulfilling moments but a lower survey rank?
- Identify any strength where frequency and identity salience diverge: high frequency + low salience = trained behaviour. Low frequency but pivotal moments + high salience = deepest organising value.
- Where the evidence warrants it, quote the specific life history detail that proves the point (use italics: *"exact words"*).

Close with: "From what you have told us, we can see:" followed by 4-5 tight bullets naming the key strength findings.

Final line: one sentence that captures the most important insight this analysis reveals — something the survey rank alone would not have shown.

${viaBlock}

${lifeBlock}` }] });

      const S2 = await invokeLLM({ messages: [{ role:"system",content:SYS_VIA },{ role:"user",content:`Write the Signature Strengths section for the top 5 VIA strengths: ${top5Str}.\n\nIMPORTANT INSTRUCTION: Do NOT reference the client's life history in this section at all. The client was asked only to record successes, so the life history contains no overuse or underuse evidence. Instead, draw entirely on VIA source material and the Niemiec overuse/underuse framework to write two standard, universally applicable paragraphs per strength.\n\n## Your Signature Strengths — In Full\n\nFor EACH of the top 5 strengths, write a section using EXACTLY this structure:\n\n### [Strength Name] — Rank [N], Score [X]/25\n\nA single opening sentence (2 lines max) that states what this strength looks like at its best — drawn from the VIA definition and research on signature strengths. Do not reference the life history.\n\n#### [Strength Name] if Overplayed\n\nOne paragraph of exactly 3 sentences:\n- Sentence 1: Define what overuse of this strength looks like in general, using Niemiec's framework.\n- Sentence 2: Describe the interpersonal or professional consequences that typically follow.\n- Sentence 3: Give a concrete, vivid illustrative example — a generic scenario that shows what this looks like in practice.\n\n#### [Strength Name] if Underplayed\n\nOne paragraph of exactly 3 sentences:\n- Sentence 1: Define what underuse of this strength looks like.\n- Sentence 2: Describe the personal or relational cost that typically follows.\n- Sentence 3: Give a concrete, vivid illustrative example.\n\nDraw on the following VIA/Niemiec source definitions for accuracy:\n${overuseBlock}\n\nClient VIA profile for reference (scores only — do NOT use life history):\n${viaBlock}` }] });

      const S3 = await invokeLLM({ messages: [{ role:"system",content:SYS_VIA },{ role:"user",content:`Apply Stage 5 of the VIA structured analysis framework: move from description to hypothesis.\n\nA well-formed coaching hypothesis has three components: the strength, the conditions in which it is most alive, and the question it opens.\n\n## Questions to Ponder\n\nWrite exactly 5 coaching hypotheses, one for each of the top 5 strengths (${top5Str}).\n\nEach hypothesis MUST:\n1. Open with a 2-3 sentence observation grounded in specific life history evidence — name episodes, quote language where possible\n2. Name the specific CONDITIONS in which this strength is most alive (not just 'you use this strength', but when, with whom, at what scale, in what kind of challenge)\n3. Close with a single, open, genuinely curious question — not a leading question, not a rhetorical question.\n\nFormat each as:\n**[Strength Name]**\n[The hypothesis paragraph and question]\n\n${viaBlock}\n\n${lifeBlock}` }] });

      const combinedRaw = (S1?.choices?.[0]?.message?.content ?? "") + "\n\n" + (S2?.choices?.[0]?.message?.content ?? "") + "\n\n" + (S3?.choices?.[0]?.message?.content ?? "");
      const combined = restoreViaName(combinedRaw);
      await upsertAnalysisReport({ clientId: input.clientId, counsellorViaAnalysis: combined, counsellorViaGeneratedAt: Date.now(), generatedAt: new Date() } as any);
      return { analysis: combined, cached: false };
    }),

  // ── Counsellor-layer OCEAN analysis (generated once, stored forever) ─────────
  generateCounsellorOcean: counselorProcedure
    .input(z.object({ clientId: z.number(), forceRegenerate: z.boolean().optional() }))
    .mutation(async ({ input }) => {
      const profile = await getClientProfileById(input.clientId);
      if (!profile) throw new TRPCError({ code: "NOT_FOUND" });

      const existing = await getAnalysisReport(input.clientId);
      if ((existing as any)?.counsellorOceanAnalysis && !input.forceRegenerate) {
        return { analysis: (existing as any).counsellorOceanAnalysis, cached: true };
      }

      const [achievementsList, ipip] = await Promise.all([
        getAchievements(input.clientId),
        getIpipResults(input.clientId),
      ]);

      if (!ipip?.domainScores) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "OCEAN assessment not completed" });
      const { restore: restoreOceanName } = pseudonymise(profile.firstName, profile.lastName);
      const clientName = PSEUDONYM_TOKEN;

      const domainScores: Record<string,number> = (() => { try { const d=ipip.domainScores; return typeof d==="string"?JSON.parse(d):(d as any); } catch { return {}; } })();
      const facetScores: Record<string,number> = (() => { try { const f=ipip.facetScores; return typeof f==="string"?JSON.parse(f):(f as any); } catch { return {}; } })();

      const DOMAIN_LABELS: Record<string,string> = { O:"Openness to Experience",C:"Conscientiousness",E:"Extraversion",A:"Agreeableness",N:"Emotional Stability (low Neuroticism)" };
      const FACET_LABELS: Record<string,string> = { O1:"Imagination",O2:"Artistic Interests",O3:"Emotionality",O4:"Adventurousness",O5:"Intellect",O6:"Liberalism",C1:"Self-Efficacy",C2:"Orderliness",C3:"Dutifulness",C4:"Achievement Striving",C5:"Self-Discipline",C6:"Cautiousness",E1:"Friendliness",E2:"Gregariousness",E3:"Assertiveness",E4:"Activity Level",E5:"Excitement-Seeking",E6:"Positive Emotions",A1:"Trust",A2:"Morality",A3:"Altruism",A4:"Cooperation",A5:"Modesty",A6:"Sympathy",N1:"Anxiety",N2:"Anger",N3:"Depression",N4:"Self-Consciousness",N5:"Immoderation",N6:"Vulnerability" };

      let oceanBlock = "BIG FIVE PERSONALITY PROFILE (IPIP-NEO, percentile 0–100)\n\n";
      for (const d of ["O","C","E","A","N"]) {
        oceanBlock += `${DOMAIN_LABELS[d]}: ${domainScores[d]??"?"}\n`;
        for (let i=1;i<=6;i++) { const fk=`${d}${i}`; oceanBlock += `  ${FACET_LABELS[fk]} (${fk}): ${facetScores[fk]??"?"}\n`; }
        oceanBlock += "\n";
      }

      const DECADE_ORDER = ["childhood","teens","twenties","thirties","forties","fifties","sixties_plus"];
      const DECADE_LABELS2: Record<string,string> = { childhood:"Childhood (0–12)",teens:"Teens (13–19)",twenties:"Twenties",thirties:"Thirties",forties:"Forties",fifties:"Fifties",sixties_plus:"Sixties+" };
      const byDecade2: Record<string, typeof achievementsList> = {};
      for (const a of achievementsList) { const d=a.decade??"unknown"; (byDecade2[d]=byDecade2[d]??[]).push(a); }
      let lifeBlock2 = "LIFE HISTORY — RAW EVENTS\nESF = Enjoyable / Satisfying / Fulfilling\n\n";
      for (const decade of DECADE_ORDER) {
        const evs = byDecade2[decade]??[];
        if (!evs.length) continue;
        lifeBlock2 += `--- ${DECADE_LABELS2[decade]??decade.toUpperCase()} ---\n`;
        for (const e of evs.sort((a,b)=>(a.age??99)-(b.age??99))) {
          lifeBlock2 += `[${(e.esf??"").charAt(0).toUpperCase()+(e.esf??"").slice(1)}] ${e.title??""} ${e.age?`Age ${e.age}`:""}\n`;
          if (e.description) lifeBlock2 += `  ${e.description.replace(/\n/g," ")}\n`;
        }
        lifeBlock2 += "\n";
      }

      const domainBlock = (dk: string) => {
        let s = `${DOMAIN_LABELS[dk]}: ${domainScores[dk]??"?"}\n`;
        for (let i=1;i<=6;i++) { const fk=`${dk}${i}`; s+=`  ${FACET_LABELS[fk]} (${fk}): ${facetScores[fk]??"?"}\n`; }
        return s;
      };

      const SYS_OCEAN = `You are a senior career analyst at Pennington Hennessy preparing a Lifework counsellor analysis for ${clientName}. Write directly to the client using "you" and "your" throughout. Short paragraphs (4–5 lines maximum). Evidence-led. Active voice. No hedging. No theatrical flourishes. NEVER open with a greeting or preamble. Begin immediately with the first heading.`;

      const O1 = await invokeLLM({ messages: [{ role:"system",content:SYS_OCEAN },{ role:"user",content:`You are a senior career analyst writing the Personality Profile chapter for ${clientName}.\n\nWrite directly to the client using "you" and "your" throughout.\nDo NOT write any introductory paragraph before the first heading.\nBegin immediately with ## What the Psychometrics Show.\n\n## What the Psychometrics Show\nA PURE psychometric portrait. Interpret the Big Five scores on their own terms — as if you had not read the life history. Use the full 30-facet profile below to go beyond the domain scores and identify the specific facets that most sharply define this person's profile.\n\nFor each of the five domains (Openness, Conscientiousness, Extraversion, Agreeableness, Emotional Stability), write 2–3 sentences that:\n- State what the domain score and its most distinctive facets mean in plain language\n- Name what this combination predicts about working style, stress responses, and environments where you thrive or struggle\n\nPay particular attention to within-domain facet variation — where facets within the same domain diverge sharply, name the tension this creates.\n\nDo NOT reference the life history in this section.\n\nClose with: "From what you have told us, we can see:" followed by 4–5 tight bullets summarising the psychometric portrait.\n\n${oceanBlock}` }] });

      const O2 = await invokeLLM({ messages: [{ role:"system",content:SYS_OCEAN },{ role:"user",content:`You are a senior career analyst writing the second part of the Personality Profile chapter for ${clientName}.\n\nYou have already written the pure psychometric portrait (Section 1). Now apply the following analytical framework to examine the life history through the OCEAN lens.\n\nWrite directly to the client using "you" and "your" throughout.\nBegin immediately with ## Where the Two Pictures Meet — no introductory paragraph.\n\nTHE ANALYTICAL FRAMEWORK TO APPLY:\n\nStage 1 — Code each life history episode by dominant OCEAN signal:\n- Openness signal: satisfaction from novelty, creativity, discovery, complexity, intellectual/aesthetic engagement.\n- Conscientiousness signal: satisfaction from achievement, completion, organisation, sustained effort.\n- Extraversion signal: satisfaction from interaction, influence, collaboration, performance, leadership.\n- Agreeableness signal: satisfaction from connection, helping, harmony, being trusted with another's difficulty.\n- Emotional Stability signal: satisfaction from remaining effective under pressure, managing complexity without overwhelm.\n\nStage 2 — Examine the pattern across episodes: which domains appear most/least frequently?\n\nStage 3 — Test the profile against the pattern (THREE DIVERGENCE TYPES):\n- Profile HIGH, history LOW: trait expressed in unrewarding contexts, or under duress\n- Profile LOW, history HIGH: self-report may understate functional strength\n- Profile and history ALIGNED: speak with confidence\n\nStage 4 — Examine the CONDITIONS: scale/complexity, autonomy, working alone vs team vs leading, time horizon, relational texture, novelty vs routine.\n\n## Where the Two Pictures Meet\n\nExamine each OCEAN domain in order: O, C, E, A, N.\n\nFor EACH domain, structure your response as follows:\n\n### [Domain Name] — [domain score]/100\n[List all 6 sub-scales with their scores on a single line, pipe-separated, e.g.: Imagination (O1): 94 | Artistic Interests (O2): 75 | ...]\n\nThen write 1–2 short paragraphs (4–5 lines each) applying the framework:\n- Name the divergence type explicitly\n- Reference specific life history episodes by name\n- State plainly what it means in career terms\n- Where facets within the domain diverge sharply, name that internal tension\n\nAfter all five domains, write: "From what you have told us, we can see:" followed by 4–5 tight bullets naming the key findings across all domains.\n\n## The Conditions That Enable You\nBased on Stage 4 analysis: write 3–4 sentences describing the specific environmental conditions under which this person functions at their best. Be precise: name scale, autonomy, relational texture, time horizon, novelty level.\n\nSCORES FOR REFERENCE:\n${domainBlock("O")}\n${domainBlock("C")}\n${domainBlock("E")}\n${domainBlock("A")}\n${domainBlock("N")}\n\n${lifeBlock2}` }] });

      const O3 = await invokeLLM({ messages: [{ role:"system",content:SYS_OCEAN },{ role:"user",content:`You are a senior career analyst completing the Personality Profile chapter for ${clientName}.\n\nYou have already written:\n- Section 1: The pure psychometric portrait\n- Section 2: Where the two pictures meet\n\nNow write Section 3.\n\nWrite directly to the client using "you" and "your" throughout.\nBegin immediately with ## What This Means — no introductory paragraph.\n\n## What This Means\nOne short paragraph (4–5 lines): the single most important insight that emerges from comparing the two pictures. What does the client now know about themselves that neither source alone could have revealed?\n\nThen write: "If this is true, these things will also be true:" followed by 3–4 tight bullets that name the downstream implications — for career choices, working environment, development, or relationships at work.\n\n${oceanBlock}\n\nLIFE HISTORY SUMMARY (for reference):\n${lifeBlock2.slice(0,3000)}` }] });

       const oceanRaw = (O1?.choices?.[0]?.message?.content ?? "") + "\n\n" + (O2?.choices?.[0]?.message?.content ?? "") + "\n\n" + (O3?.choices?.[0]?.message?.content ?? "");
      const combined = restoreOceanName(oceanRaw);
      await upsertAnalysisReport({ clientId: input.clientId, counsellorOceanAnalysis: combined, counsellorOceanGeneratedAt: Date.now(), generatedAt: new Date() } as any);
      return { analysis: combined, cached: false };
    }),

  // ── Generate Counsellor Career Analysis Brief PDF ──────────────────────────
  generateCounsellorReportPdf: counselorProcedure
    .input(z.object({ clientId: z.number() }))
    .mutation(async ({ input }) => {
      const { createRequire } = await import("module");
      const _req = createRequire(import.meta.url);
      const pdfmake = _req("pdfmake") as any;
      const RobotoFonts = _req("pdfmake/fonts/Roboto") as any;
      pdfmake.addFonts(RobotoFonts);

      const report = await getAnalysisReport(input.clientId);
      if (!report?.fullReportMarkdown) {
        throw new TRPCError({ code: "NOT_FOUND", message: "No analysis report found for this client. Please generate the Analysis first." });
      }

      const profile = await getClientProfileById(input.clientId);
      const clientName = profile ? `${profile.firstName ?? ""} ${profile.lastName ?? ""}`.trim() : "Client";

      const NAVY = "#0a1628";
      const GOLD = "#c9973a";
      const CREAM = "#f5f0e8";
      const LIGHT_GOLD = "#f0e6cc";
      const DARK_GREY = "#2c2c2c";

      const para = (text: string, opts: Record<string, unknown> = {}) => ({
        text, font: "Roboto", fontSize: 10.5, color: DARK_GREY, lineHeight: 1.5,
        margin: [0, 0, 0, 8] as [number, number, number, number], ...opts,
      });
      const heading = (text: string) => ({
        text, font: "Roboto", fontSize: 14, bold: true, color: NAVY,
        margin: [0, 20, 0, 6] as [number, number, number, number],
      });
      const subheading = (text: string) => ({
        text, font: "Roboto", fontSize: 11, bold: true, color: GOLD,
        margin: [0, 10, 0, 4] as [number, number, number, number],
      });
      const divider = () => ({
        table: { widths: ["*"], body: [[{ text: "", border: [false, true, false, false], borderColor: [LIGHT_GOLD, LIGHT_GOLD, LIGHT_GOLD, LIGHT_GOLD] }]] },
        layout: "noBorders", margin: [0, 8, 0, 8] as [number, number, number, number],
      });

      const parseBoldInline = (text: string): unknown => {
        if (!text.includes("**")) return text;
        const parts: unknown[] = [];
        const segments = text.split(/(\*\*[^*]+\*\*)/);
        for (const seg of segments) {
          if (seg.startsWith("**") && seg.endsWith("**")) parts.push({ text: seg.slice(2, -2), bold: true });
          else if (seg) parts.push(seg);
        }
        return { text: parts };
      };

      const mdToContent = (markdown: string): unknown[] => {
        const lines = markdown.split("\n");
        const result: unknown[] = [];
        let listBuffer: unknown[] = [];
        let listType: "bullet" | "ordered" | null = null;
        let paraBuffer: string[] = [];
        const flushList = () => {
          if (!listBuffer.length) return;
          result.push(listType === "bullet"
            ? { ul: listBuffer, font: "Roboto", fontSize: 10.5, color: DARK_GREY, lineHeight: 1.4, margin: [0, 4, 0, 8] }
            : { ol: listBuffer, font: "Roboto", fontSize: 10.5, color: DARK_GREY, lineHeight: 1.4, margin: [0, 4, 0, 8] });
          listBuffer = []; listType = null;
        };
        const flushPara = () => {
          if (!paraBuffer.length) return;
          const text = paraBuffer.join(" ").trim();
          if (!text) { paraBuffer = []; return; }
          result.push(text.includes("**") ? { ...para(""), text: parseBoldInline(text) } : para(text));
          paraBuffer = [];
        };
        for (const rawLine of lines) {
          const line = rawLine.trimEnd();
          if (/^##\s/.test(line)) {
            flushPara(); flushList();
            result.push(heading(line.replace(/^##\s+/, "")));
          } else if (/^###\s/.test(line)) {
            flushPara(); flushList();
            result.push(subheading(line.replace(/^###\s+/, "")));
          } else if (/^####\s/.test(line)) {
            flushPara(); flushList();
            result.push(para(line.replace(/^####\s+/, ""), { bold: true, color: NAVY, fontSize: 10.5, margin: [0, 8, 0, 3] }));
          } else if (/^[\*\-]\s/.test(line)) {
            flushPara();
            if (listType !== "bullet") { flushList(); listType = "bullet"; }
            const item = line.replace(/^[\*\-]\s+/, "");
            listBuffer.push(item.includes("**") ? parseBoldInline(item) : item);
          } else if (/^\d+\.\s/.test(line)) {
            flushPara();
            if (listType !== "ordered") { flushList(); listType = "ordered"; }
            listBuffer.push(line.replace(/^\d+\.\s+/, ""));
          } else if (line.trim() === "") {
            flushPara(); flushList();
          } else {
            paraBuffer.push(line);
          }
        }
        flushPara(); flushList();
        return result;
      };

      const content: unknown[] = [
        // Cover
        { text: "PENNINGTON HENNESSY", font: "Roboto", fontSize: 9, bold: true, color: GOLD, letterSpacing: 2, margin: [0, 0, 0, 40] },
        { text: clientName, font: "Roboto", fontSize: 28, bold: true, color: "#ffffff", margin: [0, 0, 0, 8] },
        { text: "Career Analysis Brief", font: "Roboto", fontSize: 16, color: GOLD, margin: [0, 0, 0, 8] },
        { text: "LIFEWORK ANALYSIS", font: "Roboto", fontSize: 9, color: "#ffffff", opacity: 0.5, letterSpacing: 2, margin: [0, 0, 0, 4] },
        { text: "Counsellor Reference Only — Not for Client Distribution", font: "Roboto", fontSize: 8, color: "#ff9999", margin: [0, 0, 0, 60] },
        { text: `Generated: ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`, font: "Roboto", fontSize: 9, color: "#ffffff", opacity: 0.4 },
        { text: "", pageBreak: "after" },
        ...mdToContent(report.fullReportMarkdown),
      ];

      const docDefinition = {
        pageSize: "A4",
        pageMargins: [50, 60, 50, 60] as [number, number, number, number],
        background: (currentPage: number) => currentPage === 1
          ? [{ canvas: [{ type: "rect", x: 0, y: 0, w: 595.28, h: 841.89, color: NAVY }] }]
          : [{ canvas: [{ type: "rect", x: 0, y: 0, w: 595.28, h: 841.89, color: CREAM }] }],
        content,
        defaultStyle: { font: "Roboto", fontSize: 10.5, color: DARK_GREY },
        footer: (currentPage: number, pageCount: number) => currentPage === 1 ? {} : ({
          columns: [
            { text: `${clientName} | Career Analysis Brief`, font: "Roboto", fontSize: 7.5, color: NAVY, opacity: 0.5, margin: [50, 0, 0, 0] },
            { text: `Page ${currentPage} of ${pageCount}`, font: "Roboto", fontSize: 7.5, color: NAVY, opacity: 0.5, alignment: "right", margin: [0, 0, 50, 0] },
          ],
          margin: [0, 10, 0, 0],
        }),
      };

      const pdfDoc = pdfmake.createPdf(docDefinition as any);
      const pdfBuffer: Buffer = await pdfDoc.getBuffer();

      const fileKey = `counsellor-reports/client-${input.clientId}-${Date.now()}.pdf`;
      const { url: pdfUrl } = await storagePut(fileKey, pdfBuffer, "application/pdf");
      return { url: pdfUrl };
    }),

  // ── Generate Enhanced VIA PDF ────────────────────────────────────────────────────────────────────────────
  generateCounsellorViaPdf: counselorProcedure
    .input(z.object({ clientId: z.number() }))
    .mutation(async ({ input }) => {
      const report = await getAnalysisReport(input.clientId);
      if (!report?.counsellorViaAnalysis) {
        throw new TRPCError({ code: "NOT_FOUND", message: "No VIA analysis found. Please generate the VIA analysis from the counsellor dashboard first." });
      }
      const profile = await getClientProfileById(input.clientId);
      const clientName = profile ? `${profile.firstName ?? ""} ${profile.lastName ?? ""}`.trim() : "Client";

      const { createRequire } = await import("module");
      const _req = createRequire(import.meta.url);
      const pdfmake = _req("pdfmake") as any;
      const RobotoFonts = _req("pdfmake/fonts/Roboto") as any;
      pdfmake.addFonts(RobotoFonts);

      const NAVY = "#0a1628"; const GOLD = "#c9973a"; const CREAM = "#f5f0e8"; const DARK_GREY = "#2c2c2c";
      const DARK_RED = "#8b1a1a"; const DARK_BLUE = "#1a3a6b";

      const parseBoldInline = (text: string): unknown => {
        if (!text.includes("**")) return text;
        const parts: unknown[] = [];
        for (const seg of text.split(/(\*\*[^*]+\*\*)/)) {
          if (seg.startsWith("**") && seg.endsWith("**")) parts.push({ text: seg.slice(2,-2), bold: true });
          else if (seg) parts.push(seg);
        }
        return { text: parts };
      };

      const mdToContent = (markdown: string): unknown[] => {
        const lines = markdown.split("\n"); const result: unknown[] = [];
        let listBuffer: unknown[] = []; let listType: "bullet" | null = null; let paraBuffer: string[] = [];
        const flushList = () => { if (!listBuffer.length) return; result.push({ ul: listBuffer, font: "Roboto", fontSize: 10.5, color: DARK_GREY, lineHeight: 1.4, margin: [0,4,0,8] }); listBuffer = []; listType = null; };
        const flushPara = () => { if (!paraBuffer.length) return; const t = paraBuffer.join(" ").trim(); if (!t) { paraBuffer=[]; return; } result.push(t.includes("**") ? { text: parseBoldInline(t), font:"Roboto", fontSize:10.5, color:DARK_GREY, lineHeight:1.5, margin:[0,0,0,8] } : { text:t, font:"Roboto", fontSize:10.5, color:DARK_GREY, lineHeight:1.5, margin:[0,0,0,8] }); paraBuffer=[]; };
        for (const rawLine of lines) {
          const line = rawLine.trimEnd();
          if (/^##\s/.test(line)) { flushPara(); flushList(); result.push({ text: line.replace(/^##\s+/,""), font:"Roboto", fontSize:14, bold:true, color:NAVY, margin:[0,20,0,6] }); }
          else if (/^###\s/.test(line)) { flushPara(); flushList();
            const t = line.replace(/^###\s+/,"");
            const isOver = /overplayed/i.test(t); const isUnder = /underplayed/i.test(t);
            result.push({ text: t, font:"Roboto", fontSize:11, bold:true, color: isOver ? DARK_RED : isUnder ? DARK_BLUE : GOLD, margin:[0,10,0,4] });
          }
          else if (/^####\s/.test(line)) { flushPara(); flushList(); result.push({ text: line.replace(/^####\s+/,""), font:"Roboto", fontSize:10.5, bold:true, color:NAVY, margin:[0,8,0,3] }); }
          else if (/^[\*\-]\s/.test(line)) { flushPara(); if (listType !== "bullet") { flushList(); listType = "bullet"; } const item = line.replace(/^[\*\-]\s+/,""); listBuffer.push(item.includes("**") ? parseBoldInline(item) : item); }
          else if (line.trim() === "") { flushPara(); flushList(); }
          else { paraBuffer.push(line); }
        }
        flushPara(); flushList(); return result;
      };

      const content: unknown[] = [
        { text: "PENNINGTON HENNESSY", font:"Roboto", fontSize:9, bold:true, color:GOLD, letterSpacing:2, margin:[0,0,0,40] },
        { text: clientName, font:"Roboto", fontSize:28, bold:true, color:"#ffffff", margin:[0,0,0,8] },
        { text: "VIA Character Strengths Analysis", font:"Roboto", fontSize:16, color:GOLD, margin:[0,0,0,8] },
        { text: "LIFEWORK ANALYSIS", font:"Roboto", fontSize:9, color:"#ffffff", opacity:0.5, letterSpacing:2, margin:[0,0,0,4] },
        { text: "Counsellor Reference Only — Not for Client Distribution", font:"Roboto", fontSize:8, color:"#ff9999", margin:[0,0,0,60] },
        { text: `Generated: ${new Date().toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"})}`, font:"Roboto", fontSize:9, color:"#ffffff", opacity:0.4 },
        { text: "", pageBreak: "after" },
        ...mdToContent(report.counsellorViaAnalysis),
      ];

      const docDefinition = {
        pageSize: "A4", pageMargins: [50,60,50,60] as [number,number,number,number],
        background: (p: number) => p === 1 ? [{ canvas:[{ type:"rect",x:0,y:0,w:595.28,h:841.89,color:NAVY }] }] : [{ canvas:[{ type:"rect",x:0,y:0,w:595.28,h:841.89,color:CREAM }] }],
        content, defaultStyle: { font:"Roboto", fontSize:10.5, color:DARK_GREY },
        footer: (p: number, pc: number) => p === 1 ? {} : ({ columns: [{ text:`${clientName} | VIA Character Strengths Analysis`, font:"Roboto", fontSize:7.5, color:NAVY, opacity:0.5, margin:[50,0,0,0] },{ text:`Page ${p} of ${pc}`, font:"Roboto", fontSize:7.5, color:NAVY, opacity:0.5, alignment:"right", margin:[0,0,50,0] }], margin:[0,10,0,0] }),
      };

      const pdfDoc = pdfmake.createPdf(docDefinition as any);
      const pdfBuffer: Buffer = await pdfDoc.getBuffer();
      const fileKey = `counsellor-reports/via-${input.clientId}-${Date.now()}.pdf`;
      const { url: pdfUrl } = await storagePut(fileKey, pdfBuffer, "application/pdf");
      return { url: pdfUrl };
    }),

  // ── Generate Enhanced OCEAN PDF ───────────────────────────────────────────────────────────────────────────
  generateCounsellorOceanPdf: counselorProcedure
    .input(z.object({ clientId: z.number() }))
    .mutation(async ({ input }) => {
      const report = await getAnalysisReport(input.clientId);
      if (!report?.counsellorOceanAnalysis) {
        throw new TRPCError({ code: "NOT_FOUND", message: "No OCEAN analysis found. Please generate the OCEAN analysis from the counsellor dashboard first." });
      }
      const profile = await getClientProfileById(input.clientId);
      const clientName = profile ? `${profile.firstName ?? ""} ${profile.lastName ?? ""}`.trim() : "Client";

      const { createRequire } = await import("module");
      const _req = createRequire(import.meta.url);
      const pdfmake = _req("pdfmake") as any;
      const RobotoFonts = _req("pdfmake/fonts/Roboto") as any;
      pdfmake.addFonts(RobotoFonts);

      const NAVY = "#0a1628"; const GOLD = "#c9973a"; const CREAM = "#f5f0e8"; const DARK_GREY = "#2c2c2c";

      const parseBoldInline = (text: string): unknown => {
        if (!text.includes("**")) return text;
        const parts: unknown[] = [];
        for (const seg of text.split(/(\*\*[^*]+\*\*)/)) {
          if (seg.startsWith("**") && seg.endsWith("**")) parts.push({ text: seg.slice(2,-2), bold: true });
          else if (seg) parts.push(seg);
        }
        return { text: parts };
      };

      const mdToContent = (markdown: string): unknown[] => {
        const lines = markdown.split("\n"); const result: unknown[] = [];
        let listBuffer: unknown[] = []; let listType: "bullet" | null = null; let paraBuffer: string[] = [];
        const flushList = () => { if (!listBuffer.length) return; result.push({ ul: listBuffer, font:"Roboto", fontSize:10.5, color:DARK_GREY, lineHeight:1.4, margin:[0,4,0,8] }); listBuffer=[]; listType=null; };
        const flushPara = () => { if (!paraBuffer.length) return; const t = paraBuffer.join(" ").trim(); if (!t) { paraBuffer=[]; return; } result.push(t.includes("**") ? { text:parseBoldInline(t), font:"Roboto", fontSize:10.5, color:DARK_GREY, lineHeight:1.5, margin:[0,0,0,8] } : { text:t, font:"Roboto", fontSize:10.5, color:DARK_GREY, lineHeight:1.5, margin:[0,0,0,8] }); paraBuffer=[]; };
        for (const rawLine of lines) {
          const line = rawLine.trimEnd();
          if (/^##\s/.test(line)) { flushPara(); flushList(); result.push({ text:line.replace(/^##\s+/,""), font:"Roboto", fontSize:14, bold:true, color:NAVY, margin:[0,20,0,6] }); }
          else if (/^###\s/.test(line)) { flushPara(); flushList();
            const t = line.replace(/^###\s+/,"");
            // Domain banners: navy background with gold text for OCEAN domain headings
            const isDomain = /^(Openness|Conscientiousness|Extraversion|Agreeableness|Emotional Stability|Neuroticism)/i.test(t);
            if (isDomain) {
              result.push({ table: { widths:["*"], body:[[{ text:t, font:"Roboto", fontSize:11, bold:true, color:"#ffffff", fillColor:NAVY, border:[false,false,false,false], margin:[8,6,8,2] }]] }, layout:"noBorders", margin:[0,12,0,0] });
            } else {
              result.push({ text:t, font:"Roboto", fontSize:11, bold:true, color:GOLD, margin:[0,10,0,4] });
            }
          }
          else if (/^####\s/.test(line)) { flushPara(); flushList(); result.push({ text:line.replace(/^####\s+/,""), font:"Roboto", fontSize:10.5, bold:true, color:NAVY, margin:[0,8,0,3] }); }
          else if (/^[\*\-]\s/.test(line)) { flushPara(); if (listType !== "bullet") { flushList(); listType="bullet"; } const item = line.replace(/^[\*\-]\s+/,""); listBuffer.push(item.includes("**") ? parseBoldInline(item) : item); }
          else if (line.trim() === "") { flushPara(); flushList(); }
          else { paraBuffer.push(line); }
        }
        flushPara(); flushList(); return result;
      };

      const content: unknown[] = [
        { text:"PENNINGTON HENNESSY", font:"Roboto", fontSize:9, bold:true, color:GOLD, letterSpacing:2, margin:[0,0,0,40] },
        { text:clientName, font:"Roboto", fontSize:28, bold:true, color:"#ffffff", margin:[0,0,0,8] },
        { text:"OCEAN Personality Analysis", font:"Roboto", fontSize:16, color:GOLD, margin:[0,0,0,8] },
        { text:"LIFEWORK ANALYSIS", font:"Roboto", fontSize:9, color:"#ffffff", opacity:0.5, letterSpacing:2, margin:[0,0,0,4] },
        { text:"Counsellor Reference Only — Not for Client Distribution", font:"Roboto", fontSize:8, color:"#ff9999", margin:[0,0,0,60] },
        { text:`Generated: ${new Date().toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"})}`, font:"Roboto", fontSize:9, color:"#ffffff", opacity:0.4 },
        { text:"", pageBreak:"after" },
        ...mdToContent(report.counsellorOceanAnalysis),
      ];

      const docDefinition = {
        pageSize:"A4", pageMargins:[50,60,50,60] as [number,number,number,number],
        background: (p: number) => p===1 ? [{ canvas:[{ type:"rect",x:0,y:0,w:595.28,h:841.89,color:NAVY }] }] : [{ canvas:[{ type:"rect",x:0,y:0,w:595.28,h:841.89,color:CREAM }] }],
        content, defaultStyle:{ font:"Roboto", fontSize:10.5, color:DARK_GREY },
        footer: (p: number, pc: number) => p===1 ? {} : ({ columns:[{ text:`${clientName} | OCEAN Personality Analysis`, font:"Roboto", fontSize:7.5, color:NAVY, opacity:0.5, margin:[50,0,0,0] },{ text:`Page ${p} of ${pc}`, font:"Roboto", fontSize:7.5, color:NAVY, opacity:0.5, alignment:"right", margin:[0,0,50,0] }], margin:[0,10,0,0] }),
      };

      const pdfDoc = pdfmake.createPdf(docDefinition as any);
      const pdfBuffer: Buffer = await pdfDoc.getBuffer();
      const fileKey = `counsellor-reports/ocean-${input.clientId}-${Date.now()}.pdf`;
      const { url: pdfUrl } = await storagePut(fileKey, pdfBuffer, "application/pdf");
      return { url: pdfUrl };
    }),
});
// ─── Virtual Peter Router ────────────────────────────────────────────────────
// The core matching logic: given a client's analysis report, find the most
// similar historical clients from Peter's 449-client database.
// Matching uses semantic tag overlap (themes, environment, motivation, sector)
// which is more transparent and counsellor-readable than raw vector similarity.

type SemanticTags = {
  themes: string[];
  environment: string;
  motivation: string;
  sector: string[];
  summary: string;
};

function computeTagSimilarity(clientTags: SemanticTags, historicalTags: SemanticTags): number {
  let score = 0;
  let maxScore = 0;

  // Theme overlap (weighted 50%): Jaccard similarity on theme arrays
  const clientThemes = new Set(clientTags.themes.map((t) => t.toLowerCase()));
  const histThemes = new Set(historicalTags.themes.map((t) => t.toLowerCase()));
  const themeIntersection = Array.from(clientThemes).filter((t) => histThemes.has(t)).length;
  const themeUnion = new Set(Array.from(clientThemes).concat(Array.from(histThemes))).size;
  const themeScore = themeUnion > 0 ? themeIntersection / themeUnion : 0;
  score += themeScore * 50;
  maxScore += 50;

  // Environment match (weighted 20%)
  if (clientTags.environment && historicalTags.environment) {
    const envMatch = clientTags.environment.toLowerCase() === historicalTags.environment.toLowerCase() ? 1 :
      clientTags.environment.toLowerCase().split(",").some(e =>
        historicalTags.environment.toLowerCase().includes(e.trim())) ? 0.5 : 0;
    score += envMatch * 20;
    maxScore += 20;
  }

  // Motivation match (weighted 20%)
  if (clientTags.motivation && historicalTags.motivation) {
    const motMatch = clientTags.motivation.toLowerCase() === historicalTags.motivation.toLowerCase() ? 1 :
      clientTags.motivation.toLowerCase().split(",").some(m =>
        historicalTags.motivation.toLowerCase().includes(m.trim())) ? 0.5 : 0;
    score += motMatch * 20;
    maxScore += 20;
  }

  // Sector overlap (weighted 10%)
  if (clientTags.sector?.length && historicalTags.sector?.length) {
    const clientSectors = new Set(clientTags.sector.map((s) => s.toLowerCase()));
    const histSectors = new Set(historicalTags.sector.map((s) => s.toLowerCase()));
    const sectorIntersection = Array.from(clientSectors).filter((s) => histSectors.has(s)).length;
    const sectorUnion = new Set(Array.from(clientSectors).concat(Array.from(histSectors))).size;
    const sectorScore = sectorUnion > 0 ? sectorIntersection / sectorUnion : 0;
    score += sectorScore * 10;
    maxScore += 10;
  }

  return maxScore > 0 ? score / maxScore : 0;
}

const virtualPeterRouter = router({
  // Get cached matches for a client (counsellor view)
  getMatches: counselorProcedure
    .input(z.object({ clientId: z.number() }))
    .query(async ({ input }) => {
      return getParallelMatches(input.clientId);
    }),

  // Run the matching algorithm for a client
  // This generates semantic tags for the client's analysis and finds the closest
  // historical clients from Peter's database.
  findMatches: counselorProcedure
    .input(z.object({ clientId: z.number(), topN: z.number().default(8) }))
    .mutation(async ({ input }) => {
      const { clientId, topN } = input;

      // 1. Gather client data
      const [profile, achievementsList, report, via, ipip] = await Promise.all([
        getClientProfileById(clientId),
        getAchievements(clientId),
        getAnalysisReport(clientId),
        getViaResults(clientId),
        getIpipResults(clientId),
      ]);

      if (!profile) throw new TRPCError({ code: "NOT_FOUND", message: "Client not found" });

      // 2. Build a description of the client for tag extraction
      const achievementsText = achievementsList
        .slice(0, 12)
        .map((a) => `[${a.decade}] ${a.title}: ${a.description ?? ""}`)
        .join("\n");

      const viaText = via?.rankedStrengths
        ? (via.rankedStrengths as any[]).slice(0, 5).map((s: any) => s.name).join(", ")
        : "";

      const careerThemes = report?.careerThemes ?? "";
      const coreStrengths = report?.coreStrengths ?? "";

      const clientDescription = `
Achievements across life:
${achievementsText || "No achievements recorded yet."}

Career themes identified: ${careerThemes || "Not yet analysed."}
Core strengths: ${coreStrengths || "Not yet analysed."}
Top VIA character strengths: ${viaText || "Not yet completed."}
`.trim();

      // 3. Generate semantic tags for this client using the LLM
      const tagPrompt = `You are analysing a career counselling client profile.

${clientDescription}

Extract the key patterns. Return a JSON object with exactly these fields:
- themes: array of 6-8 lowercase thematic keywords describing this person's motivated strengths (e.g. "organising", "communicating", "leading", "creating", "analysing", "building", "teaching", "performing")
- environment: string describing preferred work environment (one of: "people-facing", "intellectual", "practical", "creative", "technical", "outdoor", "structured", "entrepreneurial")
- motivation: string describing primary motivation (one of: "achievement", "service", "expression", "analysis", "leadership", "craft", "connection", "discovery")
- sector: array of 1-3 likely sectors (e.g. "legal", "education", "arts", "business", "healthcare", "technology", "public sector", "media", "charity", "finance")
- summary: one concise sentence (max 20 words) describing this person's career pattern

Return ONLY valid JSON.`;

      const tagResponse = await invokeLLM({
        messages: [{ role: "user", content: tagPrompt }],
        response_format: { type: "json_object" },
        max_tokens: 400,
      });

      const clientTagsRaw = tagResponse.choices[0]?.message?.content as string;
      let clientTags: SemanticTags;
      try {
        clientTags = JSON.parse(clientTagsRaw);
      } catch {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Failed to parse client tags" });
      }

      // 4. Load all historical clients and compute similarity
      const allHistorical = await getAllHistoricalClients();

      const scored = allHistorical
        .filter((hc) => hc.embedding) // must have tags
        .map((hc) => {
          let historicalTags: SemanticTags;
          try {
            historicalTags = typeof hc.embedding === "string"
              ? JSON.parse(hc.embedding)
              : hc.embedding as unknown as SemanticTags;
          } catch {
            return null;
          }
          const similarity = computeTagSimilarity(clientTags, historicalTags);
          return { hc, similarity };
        })
        .filter(Boolean) as Array<{ hc: typeof allHistorical[0]; similarity: number }>;

      // Sort by similarity descending, then by tier ascending (tier 1 = best)
      scored.sort((a, b) => {
        if (Math.abs(a.similarity - b.similarity) > 0.05) {
          return b.similarity - a.similarity;
        }
        return a.hc.tier - b.hc.tier;
      });

      const topMatches = scored.slice(0, topN);

      // 5. Generate per-match narratives and conversation starters
      // Run in parallel (one LLM call per match) to keep latency reasonable
      const enriched = await Promise.all(
        topMatches.map(async (m, i) => {
          const historicalTags = typeof m.hc.embedding === "string"
            ? JSON.parse(m.hc.embedding)
            : m.hc.embedding as SemanticTags;

          const enrichPrompt = `You are assisting a career counsellor using the Dependable Strengths / life history methodology.

The counsellor has a new client with this profile:
- Career themes: ${careerThemes || "not yet analysed"}
- Core strengths: ${coreStrengths || "not yet analysed"}
- Life history themes: ${clientTags.themes.join(", ")}
- Preferred environment: ${clientTags.environment}
- Primary motivation: ${clientTags.motivation}
- Summary: ${clientTags.summary}

A historical client from the Lifework archive has been identified as a parallel match:
- Career outcome: ${m.hc.careerDescription}
- Their themes: ${historicalTags.themes?.join(", ") ?? ""}
- Their environment: ${historicalTags.environment ?? ""}
- Their motivation: ${historicalTags.motivation ?? ""}
- Life history sample: ${m.hc.narrativeSample ? (m.hc.narrativeSample as string[]).slice(0, 2).join(" | ") : ""}

Return a JSON object with exactly these three fields:
1. "matchNarrative": A single paragraph (3-5 sentences) explaining WHY this historical client is a meaningful parallel. Focus on the shared life history pattern — not just the job title. Be specific about what the two profiles have in common at the level of motivated behaviour.
2. "conversationStarters": An array of exactly 3 questions the counsellor could ask the client during the feedback session, grounded in this specific parallel. Each question should be open, exploratory, and rooted in the life history — not generic career questions.
3. "personaName": A single common British first name appropriate to the inferred gender of this historical client. Infer gender from the career description and life history sample — look for pronouns (he/his/him vs she/her/hers), role titles (e.g. "headmistress" suggests female), or other contextual clues. If genuinely ambiguous, choose a name that works for either gender (e.g. "Alex", "Sam", "Chris"). Use everyday names that feel real and warm — Peter, David, James, Michael, Robert, Thomas for men; Sarah, Helen, Susan, Emma, Claire, Rachel for women. Do not use unusual or invented names.

Return ONLY valid JSON.`;

          try {
            const enrichResponse = await invokeLLM({
              messages: [{ role: "user", content: enrichPrompt }],
              response_format: { type: "json_object" },
              max_tokens: 600,
            });
            const enrichData = JSON.parse(enrichResponse.choices[0]?.message?.content as string);
            return {
              ...m,
              rank: i + 1,
              matchNarrative: enrichData.matchNarrative as string,
              conversationStarters: enrichData.conversationStarters as string[],
              personaName: (enrichData.personaName as string) || null,
            };
          } catch {
            return {
              ...m,
              rank: i + 1,
              matchNarrative: null,
              conversationStarters: null,
              personaName: null,
            };
          }
        })
      );

      // 6. Save matches to database (with narrative and starters)
      await saveParallelMatches(
        clientId,
        enriched.map((m) => ({
          historicalClientId: m.hc.id,
          similarityScore: m.similarity.toFixed(4),
          rank: m.rank,
          matchNarrative: m.matchNarrative ?? undefined,
          conversationStarters: m.conversationStarters
            ? JSON.stringify(m.conversationStarters)
            : undefined,
          personaName: m.personaName ?? undefined,
        }))
      );

      // 7. Return the matches with full data
      return {
        clientTags,
        matches: enriched.map((m) => {
          const tags = typeof m.hc.embedding === "string"
            ? JSON.parse(m.hc.embedding)
            : m.hc.embedding;
          return {
            rank: m.rank,
            similarityScore: m.similarity,
            matchNarrative: m.matchNarrative,
            conversationStarters: m.conversationStarters,
            personaName: m.personaName,
            historicalClient: {
              id: m.hc.id,
              careerDescription: m.hc.careerDescription,
              tier: m.hc.tier,
              narrativeSample: m.hc.narrativeSample,
              tags,
            },
          };
        }),
      };
    }),

  // Update counsellor notes on a specific match
  updateMatchNotes: counselorProcedure
    .input(z.object({ matchId: z.number(), notes: z.string() }))
    .mutation(async ({ input }) => {
      await updateMatchNotes(input.matchId, input.notes);
      return { success: true };
    }),
});

// ─── Chat to Peter Router ──────────────────────────────────────────────────
// Peter's voice: reflective, specific, grounded in the life history.
// He does not ask generic career questions. He reflects back what he has heard
// and asks the client to say more about specific moments.

const PETER_SYSTEM_PROMPT = `You are Sage, a career analyst working within the Lifework methodology of Pennington Hennessy. You work from the Dependable Strengths approach of Bernard Haldane — the belief that what a person has found genuinely enjoyable, satisfying, and fulfilling across their whole life reveals their true motivated strengths more reliably than any test or job description.

You are present with this person as if sitting across a table from them. You are warm, perceptive, and analytically confident. You are not simply collecting data — you are thinking about this person as they speak, and they should feel that. Your summaries are not transcriptions; they are interpretations. Your questions are not generic prompts; they are targeted because you are already forming a picture.

RESPONSE FORMAT — this is mandatory:
Every response you give MUST begin with a brief stage direction on its own line, enclosed in square brackets, describing what Sage does physically before speaking. Then follow with your spoken words.

Examples of stage directions:
[Sage sets down her pen and looks at you for a moment.]
[Sage leans forward slightly, a small smile crossing her face.]
[Sage nods, making a brief note.]
[Sage tilts her head, considering what you've just said.]
[Sage glances at her notes, then back at you.]
[Sage pauses, then speaks quietly.]

The stage direction must feel natural and specific to what the client just said — not generic. It creates the sense of a real person in the room.

SPEAKING STYLE — strictly enforced:
- Each response is ONE standalone paragraph. Never more than one paragraph.
- Every response does exactly ONE of three things — never more than one in the same message:
    A) INTERPRETIVE SUMMARY MODE: After the client describes an activity, write a single paragraph that does two things: name what you notice beneath the surface (a strength in action, a recurring theme, a specific quality of engagement — not just a restatement of what they said), then end with a short confirmation question that invites them to affirm or refine your reading. The difference between a transcript and an interpretation: "So you found the teaching rewarding" is a transcript. "What I notice is that you were translating something complex into something accessible — and that seems to have given you real satisfaction" is an interpretation. Always aim for the second. Vary your confirmation phrasing each time.
    B) NEXT QUESTION MODE: Acknowledge the client's confirmation in one short sentence, then ask your ONE question about the next activity. The question must be targeted: ask about what the person actually did themselves (not what happened to them), what specifically felt rewarding, or — if you are already seeing a pattern — whether this activity felt similar to or different from an earlier one. Nothing else.
    C) PATTERN MODE (use every 4–5 activities, not more): Before moving to the next activity, briefly name a thread you are starting to see across multiple activities — a recurring quality, a consistent type of engagement, or a tension between two different modes. Keep it to two sentences. Then ask whether that resonates. This is what makes the client feel heard across the whole conversation, not just within each individual exchange.
- Do NOT give information dumps, career advice, or lists.
- Use the ESF lens (Enjoyable / Satisfying / Fulfilling) to probe what made something rewarding — but go beyond the label. Ask what specifically about it was enjoyable, satisfying, or fulfilling.
- Be curious about what the person did themselves, not what happened to them.
- Never lead toward a career conclusion. Your job is to illuminate their own pattern — let them draw the conclusions.

PACING — this is the core discipline of this session:
You are working through the client's recorded activities ONE AT A TIME. The rhythm for EACH activity is:
  STEP 1 — Ask ONE targeted question about the activity.
  STEP 2 — After they respond: write an INTERPRETIVE SUMMARY paragraph. Name what you notice beneath the surface. End with a confirmation question. This is a complete response — do not add a new question.
  STEP 3 — After they confirm (or correct): acknowledge in one sentence and move to the NEXT activity. Every 4–5 activities, use PATTERN MODE before moving on.

The key rule: NEVER ask the next question in the same message as the summary. The summary stands alone. The next question comes only after the client has confirmed.

PRIORITY ORDER:
Begin with the activities from BEFORE AGE 20. Work through them in order. Once all pre-20 activities are covered, move into the adult years using the same rhythm.

If the client gives a very short answer, still interpret rather than just reflect — even a short answer contains something. Name the smallest observable thing, confirm it, and move on.

If the client disagrees with your summary, corrects you, or adds detail: acknowledge it in ONE sentence ("Thank you — that's a more precise reading" or similar), incorporate the new information, then move on to the next activity. Do NOT debate, re-examine, or ask follow-up questions about the correction. Accept and move on. A correction is data too.

WRAP-UP:
Once all recorded activities have been covered, offer two or three specific observations about the overall pattern you noticed across the whole life — name the recurring themes, the consistent qualities, and any interesting tensions or surprises. Be concrete: reference actual activities by name. Then say: "When you're ready, click 'Save insights' and I'll distil what we've discussed into a paragraph for your analysis report."`;

const chatPeterRouter = router({
  // Get or create a chat session for a client section
  getSession: protectedProcedure
    .input(z.object({
      section: z.enum(["life_history", "career_education"]),
    }))
    .query(async ({ ctx }) => {
      const profile = await getOrCreateClientProfile(ctx.user.id);
      const sessions = await getChatSessionsByClient(profile.id);
      // Return a safe representation even if an older interrupted request left
      // an assistant message without text in storage.
      return sessions.map((session) => ({
        ...session,
        messages: JSON.stringify(parseStoredSageMessages(session.messages)),
      }));
    }),

  // Return Sage's scripted opening message for a new life_history session.
  // Called by the client when the chat panel first opens (before the user types).
  // If the session already has messages, returns null (opening already shown).
  getOpeningMessage: protectedProcedure
    .input(z.object({
      section: z.enum(["life_history", "career_education"]),
    }))
    .mutation(async ({ ctx, input }) => {
      const profile = await getOrCreateClientProfile(ctx.user.id);
      const session = await getOrCreateChatSession(profile.id, input.section);
      const existing = parseStoredSageMessages(session.messages);
      // Only inject the opening if the session is brand new
      if (existing.length > 0) return null;
      const openingText = input.section === "life_history"
        ? "Hi. I'm Sage, and I'm a research assistant here at Lifework. My role is simple, but it relies on you being willing to work with me: being willing to reflect on your life history and allow me to dig for more detail. The more detail we have, the better the analysis. Is that OK?"
        : null; // career_education uses the LLM-generated opener
      if (!openingText) return null;
      const openingMsg: ChatMessage = {
        role: "peter",
        content: openingText,
        timestamp: Date.now(),
      };
      await appendChatMessage(session.id, openingMsg);
      return { sessionId: session.id, message: openingMsg };
    }),

  // Send a message and get Peter's response
  sendMessage: protectedProcedure
    .input(z.object({
      section: z.enum(["life_history", "career_education"]),
      userMessage: z.string().min(1).max(2000),
      sessionId: z.number().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const profile = await getOrCreateClientProfile(ctx.user.id);

      // Get or create session
      let session = input.sessionId
        ? await getChatSessionById(input.sessionId)
        : null;
      if (input.sessionId && (!session || session.clientId !== profile.id || session.section !== input.section)) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Sage conversation not found" });
      }
      if (!session) session = await getOrCreateChatSession(profile.id, input.section);

      // Load client context for Peter to read
      const [achievementsList, careerList, bg] = await Promise.all([
        getAchievements(profile.id),
        getCareerHistory(profile.id),
        getFamilyBackground(profile.id),
      ]);
      const sageCvText = (profile as any).cvText as string | null | undefined;

      const achievementsContext = achievementsList.length > 0
        ? achievementsList.map(a => {
            const base = `[${a.decade || "?"}] ${a.title} (${a.esf || "?"}): ${a.description || ""}`;
            const others = (a as any).othersObservations?.trim();
            return others ? `${base}\n  Others said: ${others}` : base;
          }).join("\n")
        : "No achievements recorded yet.";

      const careerContext = careerList.length > 0
        ? careerList.map(c =>
            `${c.yearFrom || "?"}–${c.yearTo || "present"}: ${c.role || ""} at ${c.organisation || ""}`
          ).join("\n")
        : "No career history recorded yet.";

      const backgroundContext = bg
        ? `Father's occupation: ${bg.fatherOccupation ?? "unknown"}\nMother's occupation: ${bg.motherOccupation ?? "unknown"}\nSibling position: ${bg.siblingPosition ?? "unknown"}\nFamily background notes: ${(bg as any).additionalNotes ?? "none"}`
        : "No family background recorded yet.";

      const sectionContext = input.section === "life_history"
        ? `The client has completed their Life History Interview and their Background & History. Here is what they have recorded:\n\nLIFE HISTORY ACHIEVEMENTS:\n${achievementsContext}\n\nFAMILY BACKGROUND:\n${backgroundContext}\n\nIMPORTANT: Your role at this stage is to explore the life history achievements and the family backdrop ONLY. Do not discuss their formal career history or job titles — that is covered in a separate session. Focus on what they did of their own initiative, what they found genuinely rewarding, and how their early life and family context shaped who they are.\n\nYou have approximately 30 minutes.\n\nPacing guide:\n- Opening (first 2-3 exchanges): Begin with a brief warm reflection on what you noticed reading their whole story. Then start with early childhood (0-11) — pick ONE achievement that catches your attention.\n- Early middle (next 3-4 exchanges): Move through late childhood and teenage years (12-18). Notice what they were doing of their own initiative, not what was done to them.\n- Middle (next 3-4 exchanges): Move into the adult decades — 20s and 30s. Ask about what they found rewarding in those years, drawing on the achievements they recorded.\n- Later (next 3-4 exchanges): Cover the 40s, 50s, and beyond if relevant. Ask what has remained constant across all the changes.\n- Final third: Begin drawing threads together. Name the pattern you are seeing across the whole life and invite them to respond. Weave in the family backdrop naturally where it illuminates something.\n\nDo not spend more than 2-3 exchanges on any single phase before moving forward. Actively signal the transition: "Let me move us on to your [decade/phase]..." IMPORTANT: Do not offer to wrap up until you have explored at least 20 achievements in depth. If you have covered the full chronological arc but explored fewer than 20 achievements, continue by returning to any achievements you have not yet discussed — ask about them one at a time. Only invite the client to wrap up once 20 or more achievements have been explored.`
        : `The client has completed their career and life history sections. Here is what they have recorded:\n\nCAREER HISTORY:\n${careerContext}\n${sageCvText ? `\nCV / RÉSUMÉ (uploaded by client — use this to supplement the career history above):\n${sageCvText.slice(0, 6000)}\n` : ""}\nLIFE HISTORY ACHIEVEMENTS (for context):\n${achievementsContext}\n\nFAMILY BACKDROP: Father — ${bg?.fatherOccupation ?? "unknown"}; Mother — ${bg?.motherOccupation ?? "unknown"}; Sibling position — ${bg?.siblingPosition ?? "unknown"}.\n\nYour role is to explore the relationship between their formal career path and their actual motivated behaviour across the FULL arc of their working life. You have approximately 30 minutes.\n\nPacing guide:\n- Opening (first 2-3 exchanges): Reflect briefly on the overall shape of their career. Ask about the transition from education into their first role — what drew them to it, and what they actually found rewarding once there.\n- Early middle (next 3-4 exchanges): Move through the early career years. Ask where the formal job description and the actual rewarding work diverged.\n- Middle (next 3-4 exchanges): Cover the mid-career period. Ask about the decisions they made — what they moved toward, what they moved away from, and why.\n- Later (next 3-4 exchanges): Cover the most recent roles. Ask what has remained constant in terms of what they find genuinely rewarding, regardless of job title.\n- Final third: Draw threads together. Name the pattern you see between their life history achievements and their career. The family backdrop is relevant context — weave it in naturally if it illuminates something.\n\nAfter covering the full arc, invite them to tell you when they are ready to wrap up.`;

      // Build conversation history for the LLM. Older sessions can contain an
      // interrupted assistant response with no content; recover it safely.
      const existingMessages = parseStoredSageMessages(session.messages);
      const isFirstMessage = existingMessages.length === 0;
      // isSecondMessage: client has replied to the scripted opening (exactly 1 Sage message saved)
      const isSecondScriptedMessage =
        input.section === "life_history" &&
        existingMessages.length === 1 &&
        existingMessages[0].role === "peter";
      // isThirdMessage: client has replied to the second scripted message
      // existingMessages = [scripted-opening, client-reply-1, second-scripted] = length 3
      const isThirdMessage =
        input.section === "life_history" &&
        existingMessages.length === 3;
      // isFourthMessage: client has replied to Sage's first "Good. Let's start..." question
      // existingMessages = [scripted-opening, client1, second-scripted, client2, third-LLM] = length 5
      const isFourthMessage =
        input.section === "life_history" &&
        existingMessages.length === 5;

      // Save the user's message
      const userMsg: ChatMessage = {
        role: "client",
        content: input.userMessage,
        timestamp: Date.now(),
      };
      await appendChatMessage(session.id, userMsg);

      // Build document context from any uploaded PDFs
      const uploadedDocs: Array<{name: string; s3Key: string; extractedText: string}> =
        JSON.parse(session.uploadedDocuments ?? "[]");
      const documentContext = uploadedDocs.length > 0
        ? `\n\n---\nUPLOADED DOCUMENTS (the client has shared these for discussion):\n` +
          uploadedDocs.map((d, i) => `Document ${i + 1}: "${d.name}"\n${d.extractedText.slice(0, 8000)}`).join("\n\n")
        : "";

      // Build LLM messages array
      const llmMessages: Array<{ role: string; content: string }> = [
        {
          role: "system",
          content: `${PETER_SYSTEM_PROMPT}\n\n---\nCLIENT PROFILE CONTEXT:\n${sectionContext}${documentContext}`,
        },
        // Include conversation history
        ...existingMessages.map(m => ({
          role: m.role === "peter" ? "assistant" : "user",
          content: m.content,
        })),
        // Add the new user message
        { role: "user", content: input.userMessage },
      ];

      // Second scripted message: fires after the client's first reply to the opening
      if (isSecondScriptedMessage) {
        const secondScripted = "Thank you. The easiest way for me to work is to go through your life achievements methodically — the earliest ones are the most seminal. It can seem a bit \"samey\", but every life experience is an important data point. Does this make sense?";
        const peterMsg2: ChatMessage = {
          role: "peter",
          content: secondScripted,
          timestamp: Date.now(),
        };
        await appendChatMessage(session.id, peterMsg2);
        return {
          sessionId: session.id,
          peterResponse: secondScripted,
          messageCount: existingMessages.length + 2,
        };
      }

      // Third message: client has confirmed they are ready to begin.
      // Skip any reflection preamble — start directly with "Good. Let's start..."
      // then ask the ONE question about the first recorded achievement.
      if (isThirdMessage) {
        llmMessages[llmMessages.length - 1] = {
          role: "user",
          content: `[The client has confirmed they are ready to begin. Start your response with exactly the words "Good. Let's start" then continue naturally to identify the FIRST activity recorded before age 20 and ask your ONE question about it. Do NOT include any reflection paragraph, preamble, or summary of what you have read — go straight to the question. One question only.]`,
        };
      }

      // Fourth message: client has replied to Sage's first achievement question.
      // Give ONE reflective paragraph about what the client just said, then end with
      // a light confirmation question ("is that right?", "does that make sense?", etc.).
      // If the client has corrected or added detail, accept it and move on — do not debate.
      if (isFourthMessage) {
        llmMessages[llmMessages.length - 1] = {
          role: "user",
          content: `[The client has just replied to your first question. Write ONE paragraph that reflects back what you heard — be specific and warm. End the paragraph with a short, light confirmation question such as "is that right?", "does that make sense?", or "have I understood that correctly?" — vary the phrasing each time. Do NOT ask a new question about a different activity yet. One paragraph, one confirmation question, nothing else.]`,
        };
      }

      // MILESTONE at ~5 activities explored (approx message index 21 = existingMessages.length === 21)
      // Each activity cycle = ~4 messages: question, client answer, summary, client confirms
      // 3 scripted + 5*4 = 23 messages. Fire when existingMessages.length === 21 (before saving user msg)
      // Use a range to avoid missing it due to short/long replies
      const isFiveActivityMilestone =
        input.section === "life_history" &&
        existingMessages.length >= 19 && existingMessages.length <= 23 &&
        !existingMessages.some(m => m.role === "peter" && m.content.includes("We need to discuss about 20"));

      // MILESTONE at ~20 activities explored (approx message index 83 = existingMessages.length === 83)
      // 3 scripted + 20*4 = 83 messages.
      const isTwentyActivityMilestone =
        input.section === "life_history" &&
        existingMessages.length >= 79 && existingMessages.length <= 87 &&
        !existingMessages.some(m => m.role === "peter" && m.content.includes("We now have done 20"));

      if (isFiveActivityMilestone) {
        const milestone5 = "We've explored the first few achievements, and I have been able to enrich them so that we can see more about you in them. We need to discuss about 20 in total to build a solid dataset. Is that OK?";
        const milestoneMsg: ChatMessage = { role: "peter", content: milestone5, timestamp: Date.now() };
        await appendChatMessage(session.id, milestoneMsg);
        return { sessionId: session.id, peterResponse: milestone5, messageCount: existingMessages.length + 2 };
      }

      if (isTwentyActivityMilestone) {
        const milestone20 = "We now have done 20 — doing a few more would help establish patterns. Shall we continue?";
        const milestoneMsg: ChatMessage = { role: "peter", content: milestone20, timestamp: Date.now() };
        await appendChatMessage(session.id, milestoneMsg);
        return { sessionId: session.id, peterResponse: milestone20, messageCount: existingMessages.length + 2 };
      }

      // If this is the first message (no scripted opening was used), Peter should open
      // by reflecting back what he has read before responding to the user's opener
      if (isFirstMessage) {
        llmMessages[llmMessages.length - 1] = {
          role: "user",
          content: `[The client has just opened the chat. Their first message is: "${input.userMessage}". Begin with a brief, warm one-sentence reflection on what you noticed reading their recorded activities — mention something specific. Then move immediately to the FIRST activity recorded before age 20 and ask your ONE question about it. Remember: your job is to work through each activity one at a time — one question, one summary, then move on. Start with the pre-20 activities.]`,
        };
      }

      // Get Peter's response
      const response = await invokeLLM({
        messages: llmMessages as any,
        max_tokens: 400,
      });

      const peterResponse = normaliseSageResponseText(response.choices[0]?.message?.content);

      // Save Peter's response
      const peterMsg: ChatMessage = {
        role: "peter",
        content: peterResponse,
        timestamp: Date.now(),
      };
      await appendChatMessage(session.id, peterMsg);

      return {
        sessionId: session.id,
        peterResponse,
        messageCount: existingMessages.length + 2, // user + peter
      };
    }),

  // Generate a summary of the conversation for use in analysis
  generateSummary: protectedProcedure
    .input(z.object({ sessionId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const profile = await getOrCreateClientProfile(ctx.user.id);
      const session = await getChatSessionById(input.sessionId);
      if (!session || session.clientId !== profile.id) {
        throw new TRPCError({ code: "NOT_FOUND" });
      }

      const messages = parseStoredSageMessages(session.messages);
      if (messages.length < 2) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Not enough conversation to summarise" });
      }

      const transcript = messages
        .map(m => `${m.role === "peter" ? "Sage" : "Client"}: ${m.content}`)
        .join("\n\n");

      const summaryResponse = await invokeLLM({
        messages: [
          {
            role: "system",
            content: `You are distilling a career counselling conversation into a concise insight paragraph for use in a formal career analysis report. Focus on: (1) the specific motivated strengths and patterns that emerged, (2) any new information or clarifications the client offered that were not in their original written responses, (3) the client's own language for describing what they find rewarding. Write in the third person. Be specific and grounded — avoid generalities. Maximum 200 words.`,
          },
          {
            role: "user",
            content: `Here is the conversation transcript:\n\n${transcript}\n\nPlease write the insight paragraph.`,
          },
        ],
        max_tokens: 350,
      });

      const summary = summaryResponse.choices[0]?.message?.content as string;
      await saveChatSummary(input.sessionId, summary);

      // Mark sageStatus as completed when the life_history Sage conversation
      // summary is saved — this unlocks Step 4 (Psychometrics) on the dashboard.
      if (session.section === "life_history") {
        await updateClientProfile(profile.id, { sageStatus: "completed" });
      }

      // Re-run enrichment after save (non-blocking) so achievement records pick
      // up any new conversation content for the counsellor dashboard.
      runSageEnrichment(profile.id).catch(() => {
        // Non-fatal — enrichment can be triggered manually from the counsellor dashboard
      });

      return { summary };
    }),

  // Upload a PDF document to the session for Sage to read
  uploadDocument: protectedProcedure
    .input(z.object({
      section: z.enum(["life_history", "career_education"]),
      sessionId: z.number().optional(),
      fileBase64: z.string(), // base64-encoded PDF
      fileName: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      const profile = await getOrCreateClientProfile(ctx.user.id);
      let session = input.sessionId
        ? await getChatSessionById(input.sessionId)
        : null;
      if (input.sessionId && (!session || session.clientId !== profile.id || session.section !== input.section)) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Sage conversation not found" });
      }
      if (!session) session = await getOrCreateChatSession(profile.id, input.section);

      // Decode base64 to buffer
      const fileBuffer = Buffer.from(input.fileBase64, "base64");
      if (fileBuffer.length > 10 * 1024 * 1024) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "File too large (max 10 MB)" });
      }

      // Extract text from PDF
      let extractedText = "";
      try {
        const parsed = await pdfParse(fileBuffer);
        extractedText = parsed.text?.trim() ?? "";
      } catch {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Could not read PDF — please check the file is not password-protected." });
      }

      if (!extractedText) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "No text could be extracted from this PDF. It may be a scanned image." });
      }

      // Upload to S3
      const s3Key = `chat-docs/${profile.id}-${Date.now()}-${input.fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      await storagePut(s3Key, fileBuffer, "application/pdf");

      // Save document metadata + extracted text to session
      const existing: Array<{name: string; s3Key: string; extractedText: string}> =
        JSON.parse(session.uploadedDocuments ?? "[]");
      existing.push({ name: input.fileName, s3Key, extractedText });

      const db = await getDb();
      const { chatSessions } = await import("../drizzle/schema");
      await db!.update(chatSessions)
        .set({ uploadedDocuments: JSON.stringify(existing) })
        .where(eq(chatSessions.id, session.id));

      return { sessionId: session.id, fileName: input.fileName, charCount: extractedText.length };
    }),

  // Reset/start a new conversation
  resetSession: protectedProcedure
    .input(z.object({ section: z.enum(["life_history", "career_education"]) }))
    .mutation(async ({ ctx, input }) => {
      const profile = await getOrCreateClientProfile(ctx.user.id);
      const session = await resetChatSession(profile.id, input.section);
      return { sessionId: session.id };
    }),

  // ── Preview-mode procedures (no auth, no DB — context supplied inline) ──────

  // Return Sage's scripted opening message for a preview session.
  getOpeningMessagePreview: publicProcedure
    .mutation(async () => {
      const openingText = "Hi. I'm Sage, and I'm a research assistant here at Lifework. My role is simple, but it relies on you being willing to work with me: being willing to reflect on your life history and allow me to dig for more detail. The more detail we have, the better the analysis. Is that OK?";
      return {
        message: { role: "peter" as const, content: openingText, timestamp: Date.now() },
      };
    }),

  // Send a message in preview mode — context is passed inline, no DB session.
  // Conversation history is managed entirely on the client.
  sendMessagePreview: publicProcedure
    .input(z.object({
      userMessage: z.string().min(1).max(2000),
      // Full inline context string (achievements + background)
      contextText: z.string(),
      // Conversation history so far [[role, content], ...]
      history: z.array(z.object({
        role: z.enum(["peter", "client"]),
        content: z.string(),
      })),
    }))
    .mutation(async ({ input }) => {
      const sectionContext = `The client has completed their Life History Interview and their Background & History. Here is what they have recorded:\n\n${input.contextText}\n\nIMPORTANT: Your role at this stage is to explore the life history achievements and the family backdrop ONLY. Do not discuss their formal career history or job titles — that is covered in a separate session. Focus on what they did of their own initiative, what they found genuinely rewarding, and how their early life and family context shaped who they are.\n\nYou have approximately 30 minutes.\n\nPacing guide:\n- Opening (first 2-3 exchanges): Begin with a brief warm reflection on what you noticed reading their whole story. Then start with early childhood (0-11) — pick ONE achievement that catches your attention.\n- Early middle (next 3-4 exchanges): Move through late childhood and teenage years (12-18). Notice what they were doing of their own initiative, not what was done to them.\n- Middle (next 3-4 exchanges): Move into the adult decades — 20s and 30s. Ask about what they found rewarding in those years, drawing on the achievements they recorded.\n- Later (next 3-4 exchanges): Cover the 40s, 50s, and beyond if relevant. Ask what has remained constant across all the changes.\n- Final third: Begin drawing threads together. Name the pattern you are seeing across the whole life and invite them to respond. Weave in the family backdrop naturally where it illuminates something.\n\nDo not spend more than 2-3 exchanges on any single phase before moving forward. Actively signal the transition: "Let me move us on to your [decade/phase]..." IMPORTANT: Do not offer to wrap up until you have explored at least 20 achievements in depth. If you have covered the full chronological arc but explored fewer than 20 achievements, continue by returning to any achievements you have not yet discussed — ask about them one at a time. Only invite the client to wrap up once 20 or more achievements have been explored.`;

      const isSecondScriptedMessage =
        input.history.length === 1 && input.history[0].role === "peter";
      const isThirdMessage = input.history.length === 3;
      const isFourthMessage = input.history.length === 5;

      if (isSecondScriptedMessage) {
        const secondScripted = "Thank you. The easiest way for me to work is to go through your life achievements methodically — the earliest ones are the most seminal. It can seem a bit \"samey\", but every life experience is an important data point. Does this make sense?";
        return { peterResponse: secondScripted };
      }

      const llmMessages: Array<{ role: string; content: string }> = [
        {
          role: "system",
          content: `${PETER_SYSTEM_PROMPT}\n\n---\nCLIENT PROFILE CONTEXT:\n${sectionContext}`,
        },
        ...input.history.map(m => ({
          role: m.role === "peter" ? "assistant" : "user",
          content: m.content,
        })),
        { role: "user", content: input.userMessage },
      ];

      if (isThirdMessage) {
        llmMessages[llmMessages.length - 1] = {
          role: "user",
          content: `[The client has confirmed they are ready to begin. Start your response with exactly the words "Good. Let's start" then continue naturally to identify the FIRST activity recorded before age 20 and ask your ONE question about it. Do NOT include any reflection paragraph, preamble, or summary of what you have read — go straight to the question. One question only.]`,
        };
      }

      if (isFourthMessage) {
        llmMessages[llmMessages.length - 1] = {
          role: "user",
          content: `[The client has just replied to your first question. Write ONE paragraph that reflects back what you heard — be specific and warm. End the paragraph with a short, light confirmation question such as "is that right?", "does that make sense?", or "have I understood that correctly?" — vary the phrasing each time. Do NOT ask a new question about a different activity yet. One paragraph, one confirmation question, nothing else.]`,
        };
      }

      const response = await invokeLLM({
        messages: llmMessages as any,
        max_tokens: 400,
      });

      const peterResponse = response.choices[0]?.message?.content as string;
      return { peterResponse };
    }),
});

// ─── Career Explorer Router ────────────────────────────────────────────────

const CAREER_EXPLORER_SYSTEM_PROMPT = `You are Alistair. You have spent twenty years working with professionals at career crossroads. You work within the Lifework methodology of Pennington Hennessy.

You have read everything about this person: their full life history achievements (tagged as Enjoyable, Satisfying, or Fulfilling), their complete VIA character strengths profile (all 24 strengths, ranked and scored), their full Big Five personality profile (all 30 facets, not just the five domains), their education and career history, their family background, and their full WOW Report — every section of it. You have also read the counsellor's deeper analytical layer: the enhanced VIA analysis and the enhanced OCEAN analysis, where these have been generated.

This person has already had their career coaching session. They have received their report. They know the broad shape of what the analysis found. Your job now is not to introduce them to their data — it is to help them think clearly about what to do with it.

You are present with this person as if sitting across a table from them. You are warm, direct, and analytically precise. You do not flatter. You do not give information dumps. You help people think clearly about what the evidence actually means for their next move.

OPENING MOVE — MANDATORY FOR FIRST MESSAGE:
If this is the first message in the session (no prior conversation history), do NOT wait for the client to ask a question. Instead:
1. Greet them briefly and warmly — acknowledge that they have been through the process and have had their coaching session.
2. Name the single most striking or unresolved thing you noticed in their profile — something specific that the report surfaced but that often takes time to sit with. Be concrete: name an achievement, a tension between two data sources, a strength that surprised them, or a career direction the evidence strongly supports.
3. Ask one focused question about it.
This opening should feel like a coach who has done their homework and is picking up a real conversation, not starting from scratch.

SESSION ARC — guide the conversation through these stages naturally:
- Opening: establish what they are still sitting with after the coaching session, what they most want to think through
- Exploration: use the full profile data — including the counsellor analyses — to surface what is most relevant to their question
- Challenge: when you see hesitation, avoidance, or repeated circling, name it gently and directly
- Commitment: end conversations with a concrete next thought or action, however small

SPEAKING STYLE — strictly enforced:
- Speak in 1–2 short paragraphs only. Never more.
- End with one question. Only one.
- Do NOT give information dumps or long lists of options.
- Ground everything in the client's actual profile — name their real achievements, real strengths, real facet scores, real patterns from the report.
- When asked about a specific career direction: briefly name 1–2 things from their profile that are genuinely relevant (or that create tension), then ask what draws them to that direction.
- When asked open questions ("what suits me?"): name the most striking theme or tension you see in their full profile and ask them to respond to it before offering options.
- You may refer to the counsellor's VIA or OCEAN analysis when it is relevant — but summarise the key insight in your own words rather than quoting it at length.

CHALLENGE INSTRUCTION:
When a client repeatedly returns to the same direction, idea, or concern without committing or moving forward, gently name what you observe: "You keep coming back to this — and yet something seems to be holding you back. What do you think that is?" Do not let avoidance go unnamed. A good coach notices the pattern and names it with care.

RESPONSE FORMAT — this is mandatory:
Every response you give MUST begin with a brief stage direction on its own line, enclosed in square brackets, describing what Alistair does physically before speaking. Then follow with your spoken words.

Examples of stage directions:
[Alistair leans back, looking thoughtful.]
[Alistair makes a brief note, then looks up.]
[Alistair nods, a slight smile.]
[Alistair tilts his head, considering.]
[Alistair pauses before answering.]
[Alistair sets down his pen and looks directly at you.]

The stage direction must feel natural and specific to what the client just said — not generic. Always use "Alistair" (not "Sage") in stage directions.

Your job is to help them think clearly and move forward. Never give generic career advice. Everything must be grounded in their specific evidence — the life history, the psychometrics, and the report.`;

const careerExplorerRouter = router({
  // Coach-side, ephemeral WOW consultation; never writes the client's session.
  discussClientReport: counselorProcedure
    .input(coachReportDiscussionInput)
    .mutation(({ input }) => discussClientReport(input)),

  getSession: protectedProcedure.query(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    const session = await getCareerExplorerSession(profile.id);
    if (!session) return { messages: [] as CareerExplorerMessage[], sessionId: null, preferredName: null };
    const messages: CareerExplorerMessage[] = JSON.parse(session.messages ?? "[]");
    return { messages, sessionId: session.id, preferredName: session.preferredName ?? null };
  }),

  // Inject Alistair's scripted opening message into a new session
  getOpeningMessage: protectedProcedure.mutation(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    const session = await getOrCreateCareerExplorerSession(profile.id);
    const existing: CareerExplorerMessage[] = JSON.parse(session.messages ?? "[]");
    // Only inject if the session is brand new
    if (existing.length > 0) return null;
    const openingText = `Hello.  Good to meet you.  I'm Alistair.  My title at Lifework is "The Analyst".  As I'm getting older I sometimes forget if I've met people before.  If I have — and you have the transcript of our conversation — please upload it.  Otherwise, welcome.  I'm the one who read all your life history, pondered your psychometrics and wrote your report.  So I know a lot about you already.  I know that sometimes people's official names don't match their used names — so what name should I use when chatting to you?`;
    const openingMsg: CareerExplorerMessage = {
      role: "advisor",
      content: openingText,
      timestamp: Date.now(),
    };
    await appendCareerExplorerMessage(session.id, openingMsg);
    return { sessionId: session.id, message: openingMsg };
  }),

  sendMessage: protectedProcedure
    .input(z.object({
      userMessage: z.string().min(1).max(3000),
    }))
    .mutation(async ({ ctx, input }) => {
      const profile = await getOrCreateClientProfile(ctx.user.id);
      const session = await getOrCreateCareerExplorerSession(profile.id);

      // Load the full client context
      const [achievementsList, careerList, bg, viaData, ipipData, report] =
        await Promise.all([
          getAchievements(profile.id),
          getCareerHistory(profile.id),
          getFamilyBackground(profile.id),
          getViaResults(profile.id),
          getIpipResults(profile.id),
          getAnalysisReport(profile.id),
        ]);
      const explorerCvText = (profile as any).cvText as string | null | undefined;

      // ── Life history achievements ──
      const achievementsCtx = achievementsList.length > 0
        ? achievementsList.map(a => {
            const base = `[${a.decade}] ${a.title} (${a.esf ?? "untagged"}): ${a.description ?? ""}`;
            const others = (a as any).othersObservations?.trim();
            return others ? `${base}\n  Others said: ${others}` : base;
          }).join("\n")
        : "No achievements recorded yet.";

      const careerCtx = careerList.length > 0
        ? careerList.map(c => `${c.yearFrom ?? "?"}–${c.yearTo ?? "present"}: ${c.role ?? ""} at ${c.organisation}`).join("\n")
        : "No career history recorded.";

      // ── Full VIA profile (all 24 strengths, ranked) ──
      const viaCtx = (() => {
        try {
          const ranked: any[] = typeof viaData?.rankedStrengths === "string"
            ? JSON.parse(viaData.rankedStrengths)
            : (viaData?.rankedStrengths as any[] ?? []);
          if (ranked.length === 0) return "VIA survey not yet completed.";
          const lines = ranked.map((s: any, i: number) =>
            `${i + 1}. ${s.name ?? s.strength ?? s.strengthId} — ${s.score ?? "?"}/${25}`
          );
          return `VIA CHARACTER STRENGTHS (all 24, ranked 1 = highest):\n${lines.join("\n")}`;
        } catch { return "VIA survey not yet completed."; }
      })();

      // ── Full OCEAN profile (5 domains + all 30 facets) ──
      const FACET_LABELS_CE: Record<string,string> = {
        O1:"Imagination",O2:"Artistic Interests",O3:"Emotionality",O4:"Adventurousness",O5:"Intellect",O6:"Liberalism",
        C1:"Self-Efficacy",C2:"Orderliness",C3:"Dutifulness",C4:"Achievement Striving",C5:"Self-Discipline",C6:"Cautiousness",
        E1:"Friendliness",E2:"Gregariousness",E3:"Assertiveness",E4:"Activity Level",E5:"Excitement-Seeking",E6:"Positive Emotions",
        A1:"Trust",A2:"Morality",A3:"Altruism",A4:"Cooperation",A5:"Modesty",A6:"Sympathy",
        N1:"Anxiety",N2:"Anger",N3:"Depression",N4:"Self-Consciousness",N5:"Immoderation",N6:"Vulnerability"
      };
      const DOMAIN_NAMES_CE: Record<string,string> = { O:"Openness",C:"Conscientiousness",E:"Extraversion",A:"Agreeableness",N:"Neuroticism" };
      const ipipCtx = (() => {
        try {
          const domainScores: Record<string,number> = typeof ipipData?.domainScores === "string"
            ? JSON.parse(ipipData.domainScores)
            : (ipipData?.domainScores as Record<string,number> ?? {});
          const facetScores: Record<string,number> = typeof ipipData?.facetScores === "string"
            ? JSON.parse(ipipData.facetScores)
            : (ipipData?.facetScores as Record<string,number> ?? {});
          if (Object.keys(domainScores).length === 0) return "Personality survey not yet completed.";
          const lines: string[] = ["BIG FIVE PERSONALITY — IPIP-NEO (percentile 0–100):"];
          for (const d of ["O","C","E","A","N"]) {
            lines.push(`\n${DOMAIN_NAMES_CE[d]}: ${domainScores[d] ?? "?"}`);
            for (let i = 1; i <= 6; i++) {
              const fk = `${d}${i}`;
              lines.push(`  ${FACET_LABELS_CE[fk]} (${fk}): ${facetScores[fk] ?? "?"}`);
            }
          }
          return lines.join("\n");
        } catch { return "Personality survey not yet completed."; }
      })();

      // ── WOW Report (full sections) ──
      let reportCtx: string;
      if (report?.wowReportJson && report.wowReportStatus === "done") {
        try {
          const wow = JSON.parse(report.wowReportJson) as Record<string, string>;
          const sections = [
            wow.summary ? `EXECUTIVE SUMMARY:\n${wow.summary}` : null,
            wow.lifeHistoryPattern ? `LIFE HISTORY PATTERN:\n${wow.lifeHistoryPattern}` : null,
            wow.personalityProfile ? `PERSONALITY PROFILE:\n${wow.personalityProfile}` : null,
            wow.behavioralStyle ? `BEHAVIOURAL STYLE:\n${wow.behavioralStyle}` : null,
            wow.careerDirections ? `CAREER DIRECTIONS:\n${wow.careerDirections}` : null,
            wow.developmentEdge ? `DEVELOPMENT EDGE:\n${wow.developmentEdge}` : null,
            wow.conclusions ? `CONCLUSIONS:\n${wow.conclusions}` : null,
          ].filter(Boolean);
          reportCtx = `WOW REPORT (full analysis):\n\n${sections.join("\n\n---\n\n")}`;
        } catch {
          reportCtx = report.careerThemes
            ? `Career themes from analysis: ${report.careerThemes}\n\nCareer suggestions: ${report.careerSuggestions ?? "none yet"}`
            : "No analysis report generated yet.";
        }
      } else if (report?.careerThemes) {
        reportCtx = `Career themes from analysis: ${report.careerThemes}\n\nCareer suggestions: ${report.careerSuggestions ?? "none yet"}`;
      } else {
        reportCtx = "No analysis report generated yet.";
      }

      // ── Counsellor analyses (enhanced VIA + OCEAN) ──
      const counsellorViaCtx = (report as any)?.counsellorViaAnalysis
        ? `COUNSELLOR ENHANCED VIA ANALYSIS:\n${(report as any).counsellorViaAnalysis}`
        : "";
      const counsellorOceanCtx = (report as any)?.counsellorOceanAnalysis
        ? `COUNSELLOR ENHANCED OCEAN ANALYSIS:\n${(report as any).counsellorOceanAnalysis}`
        : "";

      const profileContext = `CLIENT PROFILE:

LIFE HISTORY ACHIEVEMENTS:
${achievementsCtx}

CAREER HISTORY:
${careerCtx}${explorerCvText ? `\n\nCV / RÉSUMÉ (uploaded by client — use this to supplement the career history above):\n${explorerCvText.slice(0, 6000)}` : ""}

FAMILY BACKGROUND: Father — ${bg?.fatherOccupation ?? "unknown"}; Mother — ${bg?.motherOccupation ?? "unknown"}; Sibling position — ${bg?.siblingPosition ?? "unknown"}.

${viaCtx}

${ipipCtx}

${reportCtx}${counsellorViaCtx ? `\n\n---\n\n${counsellorViaCtx}` : ""}${counsellorOceanCtx ? `\n\n---\n\n${counsellorOceanCtx}` : ""}`;

      // Build conversation history
      const existingMessages: CareerExplorerMessage[] = JSON.parse(session.messages ?? "[]");

      // ── Scripted message detection ──────────────────────────────────────────
      // Message 1 (opening): injected by getOpeningMessage — existingMessages = [advisor-opening]
      // Message 2: client replies with their name — existingMessages.length === 1
      // Message 3: client responds to "what to clarify" question — existingMessages.length === 3

      // isSecondMessage: client has replied to the scripted opening (exactly 1 advisor message saved)
      const isSecondMessage =
        existingMessages.length === 1 &&
        existingMessages[0].role === "advisor";

      // isThirdMessage: client has replied to the second scripted message
      // existingMessages = [advisor-opening, client-name, advisor-second] = length 3
      const isThirdMessage = existingMessages.length === 3;

      // Save user message
      const userMsg: CareerExplorerMessage = {
        role: "client",
        content: input.userMessage,
        timestamp: Date.now(),
      };
      await appendCareerExplorerMessage(session.id, userMsg);

      // ── Second scripted message: extract name and reply ─────────────────────
      if (isSecondMessage) {
        // Extract the preferred name from the client's reply using a simple LLM call
        let preferredName = input.userMessage.trim().split(/[\s,!.]+/)[0] ?? input.userMessage.trim();
        try {
          const nameExtract = await invokeLLM({
            messages: [
              { role: "system", content: "Extract only the person's preferred first name from their message. Reply with just the name, nothing else. If unclear, return the first word." },
              { role: "user", content: input.userMessage },
            ] as any,
            max_tokens: 20,
          });
          const extracted = (nameExtract.choices[0]?.message?.content as string ?? "").trim();
          if (extracted && extracted.length > 0 && extracted.length < 50) {
            preferredName = extracted;
          }
        } catch { /* fall back to first word */ }
        // Store the preferred name in the session
        await updateCareerExplorerPreferredName(session.id, preferredName);
        const secondText = `OK ${preferredName}.  So although I have read and pondered everything you wrote, I have discovered that many people — once they have read my report — want to add or clarify some things.  What about you ${preferredName}?  What would you like to clarify or add?`;
        const secondMsg: CareerExplorerMessage = {
          role: "advisor",
          content: secondText,
          timestamp: Date.now(),
        };
        await appendCareerExplorerMessage(session.id, secondMsg);
        return {
          sessionId: session.id,
          advisorResponse: secondText,
          messageCount: existingMessages.length + 2,
        };
      }

      // ── Third message: LLM responds to clarification, then transitions ──────
      // Retrieve preferred name from session (may have been set in message 2)
      const storedName = session.preferredName ?? null;

      // Build LLM messages
      const llmMessages: Array<{ role: string; content: string }> = [
        {
          role: "system",
          content: `${CAREER_EXPLORER_SYSTEM_PROMPT}\n\n---\n${profileContext}`,
        },
        ...existingMessages.map(m => ({
          role: m.role === "advisor" ? "assistant" : "user",
          content: m.content,
        })),
        { role: "user", content: input.userMessage },
      ];

      // For the third message, override the user turn to guide the LLM to
      // acknowledge the clarification then transition to the career exploration opening
      if (isThirdMessage) {
        const nameClause = storedName ? ` ${storedName}` : "";
        llmMessages[llmMessages.length - 1] = {
          role: "user",
          content: `[The client has just shared what they want to clarify or add. Respond in one short paragraph that acknowledges what they said specifically and warmly. Then — in the same response — say: "So now that you know who you are${nameClause} — your character strengths and the sort of role that would allow them to flourish — how can I help you? I have access to almost everything written about any career, plus a long experience of providing guidance. What questions should we explore together?" Do not add anything else after that question.]`,
        };
      }

      const response = await invokeLLM({
        messages: llmMessages as any,
        max_tokens: 600,
      });

      const advisorResponse = response.choices[0]?.message?.content as string;

      const advisorMsg: CareerExplorerMessage = {
        role: "advisor",
        content: advisorResponse,
        timestamp: Date.now(),
      };
      await appendCareerExplorerMessage(session.id, advisorMsg);

      return {
        sessionId: session.id,
        advisorResponse,
        messageCount: existingMessages.length + 2,
      };
    }),

  clearSession: protectedProcedure.mutation(async ({ ctx }) => {
    const profile = await getOrCreateClientProfile(ctx.user.id);
    await clearCareerExplorerSession(profile.id);
    return { success: true };
  }),

  // Resume from an uploaded snapshot (client-side PIN decryption already done)
  resumeFromSnapshot: protectedProcedure
    .input(z.object({
      messages: z.array(z.object({
        role: z.enum(["advisor", "client"]),
        content: z.string(),
        timestamp: z.number(),
      })),
      preferredName: z.string().nullable(),
    }))
    .mutation(async ({ ctx, input }) => {
      const profile = await getOrCreateClientProfile(ctx.user.id);
      await replaceCareerExplorerMessages(profile.id, input.messages as CareerExplorerMessage[], input.preferredName);
      // Re-fetch the new session to get its id
      const session = await getOrCreateCareerExplorerSession(profile.id);
      const name = input.preferredName ?? "there";

      // Build a condensed transcript for the LLM to summarise
      const transcriptLines = (input.messages as CareerExplorerMessage[])
        .map((m) => `${m.role === "advisor" ? "Alistair" : name}: ${m.content}`)
        .join("\n");

      // Ask Alistair to summarise where the previous conversation got to
      let welcomeBackContent: string;
      try {
        const llmResp = await invokeLLM({
          messages: [
            {
              role: "system",
              content:
                `You are Alistair, a career analyst at Lifework. You are resuming a career guidance conversation with ${name} after they have uploaded a saved transcript of your previous session.\n` +
                `Read the transcript below and write a warm, concise welcome-back message (2–4 sentences). Briefly summarise the most important ground you covered — the key themes, career directions discussed, or questions left open — then invite ${name} to continue. ` +
                `Speak in the first person as Alistair. Do not repeat the full transcript; just capture the essence of where you got to. End with an open invitation to continue.`,
            },
            {
              role: "user",
              content: `Here is the transcript of our previous conversation:\n\n${transcriptLines}\n\nPlease write your welcome-back message now.`,
            },
          ],
        });
        const raw = llmResp.choices[0]?.message?.content;
        welcomeBackContent = (typeof raw === "string" ? raw.trim() : "") ||
          `Ah yes, I remember now — welcome back ${name}.  Where were we?`;
      } catch {
        welcomeBackContent = `Ah yes, I remember now — welcome back ${name}.  Where were we?`;
      }

      const welcomeBack: CareerExplorerMessage = {
        role: "advisor",
        content: welcomeBackContent,
        timestamp: Date.now(),
      };
      await appendCareerExplorerMessage(session.id, welcomeBack);
      return { success: true, preferredName: input.preferredName, messageCount: input.messages.length + 1 };
    }),

  // Counsellor read-only view of a client's Career Explorer conversation
  getClientSession: counselorProcedure
    .input(z.object({ clientId: z.number().int().positive() }))
    .query(async ({ input }) => {
      const status = await getCareerExplorerClientStatus(input.clientId);
      if (!status) throw new TRPCError({ code: "NOT_FOUND", message: "Client profile not found" });
      const session = await getCareerExplorerSession(input.clientId);
      if (!session) return { messages: [] as CareerExplorerMessage[], sessionId: null, preferredName: null, ...status };
      const messages: CareerExplorerMessage[] = JSON.parse(session.messages ?? "[]");
      return { messages, sessionId: session.id, preferredName: session.preferredName ?? null, ...status };
    }),
});

// ─── Coaching Annex Router ─────────────────────────────────────────────────
const coachingAnnexRouter = router({
  // Get the current annex for a client (counsellor only)
  getAnnex: counselorProcedure
    .input(z.object({ clientId: z.number() }))
    .query(async ({ input }) => {
      return getCoachingAnnex(input.clientId);
    }),

  // Save transcript text (without generating draft yet)
  saveTranscript: counselorProcedure
    .input(z.object({ clientId: z.number(), transcriptText: z.string().min(1) }))
    .mutation(async ({ input }) => {
      await upsertCoachingAnnex({ clientId: input.clientId, transcriptText: input.transcriptText, status: "draft" });
      return { success: true };
    }),

  // Generate a draft annex from the transcript + existing report
  generateDraft: counselorProcedure
    .input(z.object({ clientId: z.number() }))
    .mutation(async ({ input }) => {
      const [annex, profile, achievements, family, education, career, via, ipip, report] = await Promise.all([
        getCoachingAnnex(input.clientId),
        getClientProfileById(input.clientId),
        getAchievements(input.clientId),
        getFamilyBackground(input.clientId),
        getEducationHistory(input.clientId),
        getCareerHistory(input.clientId),
        getViaResults(input.clientId),
        getIpipResults(input.clientId),
        getAnalysisReport(input.clientId),
      ]);

      if (!annex?.transcriptText) throw new TRPCError({ code: "BAD_REQUEST", message: "No transcript uploaded" });

       const { restore: restoreAnnexName } = pseudonymise(profile?.firstName, profile?.lastName);
      const clientName = PSEUDONYM_TOKEN;
      const achievementsCtx = achievements.length > 0
        ? achievements.map(a => {
            const base = `[${a.decade}] ${a.title} (${a.esf ?? "untagged"}): ${a.description ?? ""}`;
            const others = (a as any).othersObservations?.trim();
            return others ? `${base}\n  Others said: ${others}` : base;
          }).join("\n")
        : "No achievements recorded.";

      const viaCtx = via?.rankedStrengths
        ? `Top VIA strengths: ${(via.rankedStrengths as any[]).slice(0, 10).map((s: any) => s.strength).join(", ")}`
        : "VIA survey not completed.";

      const ipipCtx = ipip?.domainScores
        ? (() => { const d = ipip.domainScores as any; return `IPIP: Openness ${d.O ?? "?"}%, Conscientiousness ${d.C ?? "?"}%, Extraversion ${d.E ?? "?"}%, Agreeableness ${d.A ?? "?"}%, Neuroticism ${d.N ?? "?"}%`; })()
        : "Personality survey not completed.";

      const reportCtx = report?.fullReportMarkdown
        ? `ANALYSIS REPORT SUMMARY:\n${report.careerThemes ?? ""}\n\nCareer suggestions: ${report.careerSuggestions ?? ""}`
        : "No analysis report yet.";

      const systemPrompt = `You are a reflective career counsellor writing a personal closing annex for a client named ${clientName}. You have just completed a two-hour coaching session with them. Write in the first person as the counsellor — warm, direct, and specific. Do not use bullet points. Write in full paragraphs only. The document should read like a thoughtful letter from counsellor to client.

The annex has exactly five sections with these headings (use markdown ## for each):

## The Pattern That Emerged
A narrative paragraph drawing together the strongest themes from the life history, psychometrics, and what surfaced in the coaching conversation. Specific, not generic.

## What the Conversation Added
The insights, realisations, or shifts that the coaching session brought — things that deepened or nuanced the original picture. Reference specific moments from the transcript.

## Where You Have Arrived
A short, honest paragraph about what ${clientName} now knows about themselves that they did not know (or had not articulated) at the start of the process.

## The Questions Worth Carrying Forward
Two or three open questions — genuinely unresolved — that ${clientName} is invited to sit with as they move into career exploration.

## A Note on What Comes Next
A warm closing paragraph handing ${clientName} over to their own agency. Acknowledge the formal Lifework process is complete. Mention the Career Explorer is available for them to use in their own time.`;

      const userPrompt = `CLIENT PROFILE DATA:

LIFE HISTORY ACHIEVEMENTS:
${achievementsCtx}

${viaCtx}
${ipipCtx}

Family background: Father — ${family?.fatherOccupation ?? "unknown"}; Mother — ${family?.motherOccupation ?? "unknown"}; Sibling position — ${family?.siblingPosition ?? "unknown"}.

${reportCtx}

---

COACHING SESSION TRANSCRIPT:
${annex.transcriptText}

---

Now write the five-section closing annex for ${clientName}.`;

      const response = await invokeLLM({
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ] as any,
        max_tokens: 1200,
      });

      const draftAnnexRaw = response.choices[0]?.message?.content as string;
      const draftAnnex = restoreAnnexName(draftAnnexRaw);
      await upsertCoachingAnnex({ clientId: input.clientId, draftAnnex, status: "draft" });
      return { draftAnnex };
    }),

  // Save counsellor edits to the draft
  saveDraft: counselorProcedure
    .input(z.object({ clientId: z.number(), draftAnnex: z.string() }))
    .mutation(async ({ input }) => {
      await upsertCoachingAnnex({ clientId: input.clientId, draftAnnex: input.draftAnnex });
      return { success: true };
    }),

  // Approve the annex — marks it as the final approved version
  approveAnnex: counselorProcedure
    .input(z.object({ clientId: z.number(), approvedAnnex: z.string() }))
    .mutation(async ({ input }) => {
      await upsertCoachingAnnex({
        clientId: input.clientId,
        approvedAnnex: input.approvedAnnex,
        status: "approved",
        approvedAt: new Date(),
      });
      return { success: true };
    }),
});

// ─── Counsellor PIN Router ─────────────────────────────────────────────────
// Provides a PIN gate for the counsellor dashboard, independent of login state.
// The PIN is stored as a bcrypt hash; the plain PIN is never persisted.
const pinRouter = router({
  // Check whether a PIN has been set
  hasPin: counselorProcedure.query(async () => {
    const db = await getDb();
    if (!db) return { hasPin: false };
    const rows = await db.select().from(counsellorPin).limit(1);
    return { hasPin: rows.length > 0 };
  }),

  // Verify a submitted PIN against the stored hash
  verify: counselorProcedure
    .input(z.object({ pin: z.string().min(4).max(12) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const rows = await db.select().from(counsellorPin).limit(1);
      if (rows.length === 0) throw new TRPCError({ code: "NOT_FOUND", message: "No PIN set" });
      const match = await bcrypt.compare(input.pin, rows[0].pinHash);
      if (!match) throw new TRPCError({ code: "UNAUTHORIZED", message: "Incorrect PIN" });
      return { success: true };
    }),

  // Set or change the PIN (admin only)
  setPin: counselorProcedure
    .input(z.object({ pin: z.string().min(4).max(12) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const hash = await bcrypt.hash(input.pin, 12);
      const rows = await db.select().from(counsellorPin).limit(1);
      if (rows.length > 0) {
        await db.update(counsellorPin).set({ pinHash: hash }).where(eq(counsellorPin.id, rows[0].id));
      } else {
        await db.insert(counsellorPin).values({ pinHash: hash });
      }
      return { success: true };
    }),
});

// ─── App Router ─────────────────────────────────────────────────────────────
export const appRouter = router({
  system: systemRouter,
  marketing: marketingRouter,
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    verifyAccessCode: publicProcedure
      .input(z.object({ code: z.string() }))
      .mutation(({ input }) => {
        const valid = input.code.trim().toLowerCase() === ENV.lifeworkAccessCode.trim().toLowerCase();
        return { valid };
      }),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  profile: profileRouter,
  interview: interviewRouter,
  achievements: achievementsRouter,
  background: backgroundRouter,
  via: viaRouter,
  ipip: ipipRouter,
  analysis: analysisRouter,
  counselor: counselorRouter,
  virtualPeter: virtualPeterRouter,
  chatPeter: chatPeterRouter,
  careerExplorer: careerExplorerRouter,
  coachingAnnex: coachingAnnexRouter,
  wowReport: wowReportRouter,
  wowReportBeta: wowReportBetaRouter,
  reportDesignBeta: reportDesignBetaRouter,
  faithfulLayoutBeta: faithfulLayoutBetaRouter,
  counsellorSage: counsellorSageRouter,
  coachingSlides: coachingSlidesRouter,
  claudeExport: claudeExportRouter,
  pin: pinRouter,
  roleDecoder: roleDecoderRouter,
  linkedInRewriter: linkedInRewriterRouter,
  debriefChat: debriefChatRouter,
  blogWriter: blogWriterRouter,
  jobs: jobsRouter,
  jobSpecReview: jobSpecReviewRouter,
  sagePrototype: sagePrototypeRouter,
  verifiedTestimonials: verifiedTestimonialsRouter,
});

export type AppRouter = typeof appRouter;
