# LifeWork Briefing Builder integration

Integrated into the existing `plum-trees` website codebase on 8 December 2026. The Builder prepares a manual production request and source handoff. It does not generate a presentation or start a Manus task.

## Open it in Preview

Visit `/briefing-builder` or `/briefing-builder/` on the running development Preview. The route is registered only when Vite's `import.meta.env.DEV` is true. Production builds remove the route, feature module and embedded working resources. There is no link added to the existing site's navigation.

The Builder is not a private team workspace. Use non-confidential examples only. The page warns about this and requires acknowledgement before request copying or downloading. Existing hosting analytics, runtime logging and font requests still operate; the page is not entirely offline.

## Build a request and hand it over

1. Select source documents, paste source text or add public HTTP(S) links. Linked pages are not fetched. In supplied-only mode, include at least one file or pasted source.
2. Describe the presentation's audience, intended change and any resistance. This audience need not be the team using the tool.
3. Select the duration, delivery setting, slide cap, evidence policy, presentation style and outputs. Native Slides is required. Speaker notes, handout formats and the run sheet can be selected separately. PPTX export is off unless explicitly selected.
4. Review the actual production request and download its ZIP. Unzip and attach the contents inside the existing LifeWork task or another task in the LifeWork Project. Ask Manus to read and execute `production-request.md` and `production-instructions.md`. Review the actual outputs before use.

The source limits are five files, 20 MB per file and 40 MB total. Supported extensions are PDF, DOCX, TXT, MD and MARKDOWN. Pasted source has an 80,000-character limit. Up to ten public HTTP(S) links are accepted; credentials in URLs are rejected. The slide cap is 1–12. Standard durations are 20, 30, 45 and 60 minutes.

Inputs and file objects remain in browser memory. There is no draft persistence or localStorage. Refreshing or leaving the page clears the request. Clear/example replacement asks for confirmation. The ZIP contains the selected documents unchanged; it may therefore contain sensitive material if the warning is ignored. Store and share downloads under the appropriate data-handling policy.

## What the ZIP contains

Each handoff includes the readable request, structured `request.json`, production instructions and a source manifest. It also includes selected original documents, the dated LifeWork context, source provenance, the original production contract, and a receiving-project correction note.

The Client Briefing, Conversion Copywriting, Nancy, Garr and PH editorial working resources travel with the request, including their references and the retained PH template logo dependency. That logo is not displayed as LifeWork branding. These copies are references, not installed or enabled account skills. Actual presentation production requires the current receiving session's Slides skill and supported Slides tools.

Client Briefing governs the package; Conversion Copywriting governs reader and offer decisions. Nancy shapes the audience journey and Garr reduces it. The request's actual audience, timing and selected outputs override generic defaults in the transferred references. Words come first; decorative photographs are excluded.

The compact copywriting notes are Simon/Manus synthesis, not Joanna Wiebe's original text. Preserve the bibliography and 1-indexed PDF positions in `resources/skills/conversion-copywriting/references/source-index.md`. Exact quotations require checking the original source. Publisher books, personal reports and client records are not supplied by this transfer.

LifeWork exercises require a real supplied page and supported offer facts. Missing price, proof or other necessary facts remain explicit gaps; exercises and model answers must be labelled provisional where those gaps prevent validation. General copywriting jurisdiction is not applicable unless a particular request calls for legal research.

## Site preservation and source provenance

The only pre-existing tracked file changed by this integration is `client/src/App.tsx`, which adds lazy, development-only routes. The homepage, existing routes/navigation, global styles, backend, database, client records and report engines are unchanged. Styling is scoped to `.briefing-builder` and follows the site's current wordmark treatment, Cormorant Garamond/Inter typography and paper/navy/gold palette.

All 43 transferred files are retained byte-for-byte under `transfer/`. The copied pure `core.js` and `zip.js` remain unchanged. The React integration and typed wrapper live under `client/src/features/briefing-builder/` and `client/src/pages/BriefingBuilder.tsx`.

The transferred illustrative example had Sage after pattern analysis. The integrated example corrects this to life-history capture → Sage enrichment → life-history pattern analysis. The receiving-project context explains that correction; original transfer files remain unchanged.

## Verification

The supplied eleven Node tests pass. The combined targeted Vitest run passes 42 tests: request/resource/ZIP handling, mounted Builder UI, existing client testimonial UI and existing domain routing.

```sh
node --test docs/briefing-builder/transfer/LifeWork-Briefing-Builder/tests/briefing-builder.test.mjs
pnpm exec vitest run server/briefingBuilder.test.ts server/briefingBuilderUi.test.tsx server/clientTestimonialsUi.test.tsx server/lifeworkDomain.test.ts
node scripts/briefing-builder-browser-check.mjs
pnpm build
pnpm check
```

Real Chromium walkthroughs pass on desktop and mobile, including validation, editing, the four-step flow and local ZIP download. They check for browser errors, horizontal overflow, source-link fetching and source disclosure. Existing analytics/logging requests are distinguished from source or business uploads. All tRPC responses are intercepted with fictional/null data; the walkthrough accesses no real client or testimonial records.

Both browser-downloaded ZIPs pass CRC checks. Their original synthetic document and retained logo bytes match exactly. Structured duration, slide cap and unselected PPTX export agree with the request. Desktop/mobile screenshots have been inspected for legibility.

The production build passes and generated production files contain no Builder route or working-resource payload. `pnpm check` retains the five established unrelated TypeScript diagnostics in `server/scripts/composeNavyFrame.ts` and `server/scripts/rebuildAmanda.ts`; no new diagnostics were introduced. This is targeted verification, not a claim that the entire historical test suite was run.

## Features not connected

Team authorisation, private uploads, document parsing, source fetching, saved history, Manus API execution, paid generation and result retrieval are not connected. No new external service, account skill installation or database migration was configured. No client records were read or changed.

Any later automatic-production stage needs its own access control, private data handling, ownership, retention, status/retry design, idempotency and cost controls. It is a separate implementation, not activated by the downloaded request. Keep this integration unpublished for Preview review.
