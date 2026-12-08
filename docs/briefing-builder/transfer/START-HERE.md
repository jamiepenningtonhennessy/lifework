# Transfer the Briefing Builder into LifeWork

Prepared by Simon for Jamie Pennington, 8 December 2026. This package transfers the existing unpublished prototype and reusable working resources. It does not move Simon's continuing Business conversation, alter a live website, install skills or enable automatic generation.

## What Jamie should do

Open the existing task within the LifeWork Project that actually manages **lifeworkpath.com**. Upload `LifeWork-Transfer-Package.zip` and send:

> Read START-HERE.md and the prototype's INTEGRATION.md. Integrate the Briefing Builder into this existing LifeWork website project, preserving the current site and using its real brand components. Use the included context and working resources for support-material production. Start with the functioning manual request-and-handoff workflow; make the integration available in Preview and keep it unpublished. Preserve the distinction between a request builder and automatic generation. Do not enable paid production, upload confidential material or configure new external services as part of this transfer.

Do not create a replacement LifeWork site. Do not move the whole Simon conversation out of Business. Moving a chat between Manus Projects changes its organisation/context; it does not transplant web code or combine website projects.

## Package contents

- `LifeWork-Briefing-Builder/`: the original portable prototype, source, compiled preview, eleven tests, README and implementation/integration notes.
- `resources/skills/`: unchanged working copies of Client Briefing, Conversion Copywriting, Nancy, Garr and PH editorial slide guidance, including their local references. Copying them here is not account- or Project-level skill installation.
- `context/LIFEWORK-CONTEXT.md`: dated person-first methodological context and explicitly missing offer facts.
- `context/production-spec.json`: explicit requirements to carry into requests and validate against outputs. This is a handoff contract, not implemented app behaviour.
- `context/source-provenance.json`: compiler, date, source type, citation convention and use boundaries for the copywriting synthesis. The portable bibliography and PDF locators are in Conversion Copywriting's `references/source-index.md`.

Original publisher books, personal reports, client records, credentials and the unrelated PH website are not bundled.

## Receiving task: integration sequence

1. Confirm you are working in the existing codebase that manages lifeworkpath.com. Read the prototype README and `briefing-builder/INTEGRATION.md` before changing files. Treat existing live-site components and routes as the baseline.
2. Adapt the four-step flow into that codebase: source selection/text/links, audience and change, production format, then review/download. Scope CSS and reuse the actual site's logo and typography. Preserve existing routes and navigation; do not replace the homepage.
3. Carry the context, provenance and request contract into the source handoff. For LifeWork-specific exercises, use an actual supplied page and supported offer facts. If the real page or necessary commercial fact remains unavailable, identify that exact gap and use a clearly labelled provisional exercise rather than fabricate it.
4. Keep material production in the LifeWork task/project: Client Briefing governs source-to-deck/notes/handout/run-sheet work; Conversion Copywriting governs reader/offer/copy decisions. Nancy designs the audience journey; Garr reduces it. Actual deck creation requires the current Slides skill and supported Slides tools in the receiving session. The archive does not provide those tools.
5. Run the supplied pure tests, the existing site's build and targeted route/flow checks. Check desktop/mobile legibility and the downloaded request ZIP. Save a checkpoint and deliver the actual Preview and remaining integration gaps. Do not publish as part of this handoff.

## Manual production and automatic production are different stages

The prototype selects and packages files; it does not read them, start a Manus task or return generated materials. It has no real team login, private upload storage, history or automatic-generation connection.

The first integrated version should preserve this honest manual workflow. Automatic production requires separately designed team authorisation, private source handling, server-side Manus execution, correct Project/skill configuration, ownership, status/result retrieval, idempotency and cost controls. A Project label or copied skill folder does not supply those facilities. Do not place API keys in browser code.

## Presentation and support-material requirements

Use words first and omit decorative photos. Include an image only if it advances the message or explains it better than words alone. Keep slides concise and legible; move supporting detail into notes and the handout.

Use the request's actual audience, duration and output choices. A 30-minute copywriting workshop is one request-specific case, not a new global Client Briefing default. The JSON contract includes an illustrative allocation totalling 30 minutes and leaves PPTX export unselected. Native Slides resources remain the default unless Jamie explicitly requests export.

For a general copywriting workshop, jurisdiction is **not applicable**; apply general care to advertising claims and only research a particular legal regime if the content calls for it. Do not search for legislative commencement dates in a copywriting book.

Identify the compact notes as Simon/Manus's synthesis of user-supplied sources, not Joanna Wiebe's original text. Cite the portable bibliography and its 1-indexed PDF positions; a filename, hash or ISBN is not a claim locator. Direct quotations require an original source check. Ownership of books does not by itself establish redistribution permission.
