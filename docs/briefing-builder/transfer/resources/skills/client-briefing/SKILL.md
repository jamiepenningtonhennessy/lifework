---
name: client-briefing
description: "Turn legislation, regulatory guidance, policy changes or other dense information into a done-for-you client briefing. Use when asked for a client update, legislative briefing, regulatory webinar or presentation package: verify the source and audience implications, apply Nancy then Garr, and produce one Pennington Hennessy-style Slides deck with embedded speaker notes, a cited reference handout and a practical delivery run sheet."
---

# Client Briefing

Turn information into decisions the audience can make and actions they can take. Produce the complete materials, not just an outline or a critique.

Use this sequence: **source and scope → Nancy → Garr → Slides → speaker notes → reference handout and delivery run sheet → consistency check and delivery**.

## Inputs and working defaults

Read the supplied document, links, existing deck and relevant project context before designing. Extract the topic, intended audience, jurisdiction, purpose, delivery setting, duration, source version and brand requirements.

Proceed without routine clarification. Recover missing information from the material where possible; state remaining working assumptions briefly. Do not invent the firm's clients, audience behaviour, systems, delivery promises or approval status.

Unless specified otherwise:

- Assume a live client briefing, not a read-alone slide document.
- Target about 20 minutes including one practice exercise, a short Q&A and a deliberate final close. Keep to no more than 12 slides; allocate time rather than promising an arbitrary duration.
- Use British English and the established Pennington Hennessy editorial look. Honour a different audience, language, brand or duration when supplied.
- Produce one integrated deck, not separate Nancy and Garr alternatives.
- Treat use of this skill as a request for the full package, including speaker notes, a handout in editable Markdown and PDF, and a concise delivery run sheet. Do not require a second request for notes.
- Deliver the Slides resource, not an automatic PPTX/PDF export of the deck. Export the deck only when the user explicitly requests a downloadable presentation file, following the current Slides rules.

Do not assume the jurisdiction from the user's location, the law firm's location or British spelling. If the source does not establish it, avoid jurisdiction-specific assertions and identify what remains unresolved.

## Read the dependencies

Read the current installed skills before their respective stages:

1. `deep-research` before any search/fetch needed for verification.
2. `nancy-slide-designer` and its source synthesis for audience transformation and narrative design.
3. `garr-slide-designer` and its source synthesis for reduction, presence and participation.
4. `slides` before creating or editing the deck; read its mode-specific syntax before authoring page files.
5. `pennington-editorial-slides` and its Option 2 style reference when using the PH brand.

Resolve these from the session's readable skill paths; normally `/home/ubuntu/skills/<name>/SKILL.md`. Use current tool schemas and delivery requirements rather than assuming older API arguments. Do not impersonate Nancy Duarte or Garr Reynolds, or imply either reviewed the work.

If a design dependency is unavailable, use the condensed principles below and disclose the substitution once. If Slides is unavailable, prepare the non-deck materials and report the missing deck honestly; do not claim a complete package or silently hand-build a presentation.

Read [production patterns](references/production-patterns.md) for the lightweight source register, output structures, illustrative journey and acceptance tests. Do not turn these internal aids into extra reports unless they serve delivery.

## 1. Establish the source, scope and timing

Read the whole supplied source, including footnotes, exclusions, dates and appendices. Separate its intended audience from the actual briefing audience. Translate relevance, not legal meaning.

For legislation or regulation, verify material claims using authoritative sources: the legislation, commencement/transitional provisions, regulator or government guidance as appropriate. Read the relevant source pages, not just search snippets. Reuse verified evidence already available in the task; do not research again merely for reassurance.

Establish:

- What is proposed, enacted, commenced or still awaiting implementation; distinguish different phases.
- Publication/update dates, verification date, future deadlines and deadlines already passed.
- Who and what is in scope, jurisdiction, exemptions, thresholds and transitional cases.
- What is mandatory, discretionary, recommended practice or an illustrative teaching example.
- The practical consequences, material exceptions and specific decisions the audience faces.

Save a compact claim/source register in the working folder. Record original URL or supplied filename/page, supported claim, scope/qualification and effective date. Carry citations into the handout and short source cues onto the relevant slides. Do not cite an AI draft as evidence.

If the user asks to use only supplied sources, respect that restriction. Label the package source-limited, state its date and avoid claiming live verification. If a material point cannot be verified, qualify or omit it; do not fill the gap with confident prose.

For non-legal information, apply the same discipline to the relevant policy version, applicability, evidence and dates. Do not invent a regulatory framing.

## 2. Apply Nancy first: design the audience's journey

Write a compact internal transformation map: audience; current reality; desired capability; resistance; observable outcome; smallest credible next action; evidence of learning.

Form a central proposition answering: **What will clients be able to decide or do differently because they attended?** Organise around their decisions, lifecycle or risks rather than the source document's headings. Do not force every topic into start/manage/end.

Design arrival and relevance, exploration, rehearsal, feedback and commitment. Contrast current assumptions with the new position where the contrast is accurate and useful. Do not manufacture drama or caricature earlier law or practice.

Prepare a slide blueprint covering each page's audience move, one message, visual purpose, presenter action and participant output. Keep this internal unless requested.

Include one realistic, clearly hypothetical decision exercise. Give enough facts for a supported answer, a bounded task, thinking time, a way to respond and a debrief. Do not introduce an exception that makes the intended answer indeterminate. Use audience-provided examples only with appropriate confidentiality.

Place Q&A before the final action close so discussion does not become the ending. Ask for one practical change, an owner and a date or evidence of completion. Never imply a follow-up review has been booked or promised.

## 3. Apply Garr second: simplify the live experience

Preserve Nancy's journey while removing content that does not help the audience notice, understand, practise or act. Give every page one primary job; use assertion headlines where useful. Move dense detail into the handout, but retain any qualification essential to a slide's truth on that slide.

Avoid statute readouts, exhaustive lists, repeated recaps and decorative imagery. Use purposeful visuals and restrained text, not minimalism at the expense of accuracy. Follow the current Slides visual/asset requirements; do not eliminate an asset required by its design brief without changing the layout appropriately.

Vary explanation with reflection, a pause, the exercise and discussion. Keep the presenter in contact with people, not reading a screen. Make the activity instructions and debrief operational in the notes. Do not add a participation activity to every page just to appear interactive.

## 4. Build the actual deck through Slides

Use the Slides skill and tools for all presentation creation and editing. Initialise one complete outline, retain the returned project ID, author the registered pages through the supported native file workflow, and fix reported issues. Attach an existing resource rather than duplicating it when continuing a deck.

Use the PH style as visual continuity, not a ban on rewriting: invoking this skill explicitly requests audience-led restructuring and simplification while preserving factual meaning. Use warm paper, navy serif-led hierarchy, restrained gold, generous margins and thin rules. Use right-hand banding selectively, not mechanically.

The supplied PH logo is bundled at `templates/ph-logo-transparent.png`; use the real asset, never a generated imitation. If a client brand is specified, use its supplied assets instead. For fallback PH styling only: paper `#F7F3E8`, navy `#1A2B4C`, gold `#C5A467`, secondary text `#4A5568`, darker gold text `#7F6330`; Source Serif 4 headings and Source Sans 3 body. Prioritise legibility and contrast over brand saturation.

Do not bake generated narration, video or unsupported animation into the package. Those are separate requests. Do not modify websites, publish, send materials or contact clients as part of making the briefing.

## 5. Add embedded speaker notes to every slide

After authoring the pages, read their actual content and use `slides/write_notes` for every page. Never substitute a separate script document for embedded notes.

Follow the current Slides notes format: natural speech, plain text, no Markdown or headings, no more than 200 words per slide unless the tool rules change. Use short, speakable sentences in connected paragraphs, not a stream of slogans.

Open with the message or a relevant hook; add two or three interpretive points and, where helpful, a transition. Explain implications rather than describing the visible slide. Avoid meta-commentary about the design process in a client-facing delivery script.

Include concise delivery cues in plain sentences where needed: pause, allow thinking time, invite a response, collect an answer. Put fuller timings and operational details in the run sheet.

For the exercise, specify the task, time, response method and what to listen for. For the debrief, explain the supported answer and invite reasons before correcting. Do not assume the room's response, shame a wrong answer, or claim an observed misconception is prevalent without evidence.

Keep notes within the slide's actual subject, source evidence and scope. Do not amplify a simplified headline into a false absolute. Distinguish rent from deposits, notice from court orders, enactment from commencement, and practical advice from legal duties where relevant.

## 6. Finish the handout and delivery run sheet

Produce a polished reference handout, not raw source notes. Include the scope and date, audience implications, accurate detail removed from the slides, material exceptions/transitions, practical next steps and clickable authoritative references. Separate mandatory rules from proposed good practice. Provide editable Markdown and a legible PDF; use the appropriate document tools and verify both files.

Produce a concise run sheet in editable Markdown. Include the assumed duration, per-slide or section timings, exercise instructions and model answer, Q&A boundaries, closing action and a no-projector fallback. Make timings add up, including reading/thinking time and discussion. Do not promise an impossible 20-minute session with 20 minutes of script plus ten minutes of activities.

Keep a clearly labelled scope/review note proportionate to the material. For legal or regulated subjects, describe the package as prepared for the user's/firm's substantive review unless actual approval is recorded. A disclaimer does not excuse inaccuracies. Do not label all subsequent work a design demonstration merely because the original example was one.

## 7. Check and deliver the complete package

Do one targeted consistency pass across deck, notes, handout and run sheet:

- Check dates, jurisdiction, scope, numerical examples, source support and material qualifications agree.
- Check historical and current positions are accurate; avoid an invented simple past to make a compelling contrast.
- Check procedural requirements are not converted into automatic outcomes; avoid unsupported frequency claims, guaranteed delays or absolute assertions.
- Check the exercise is answerable, its answer matches the notes and it supports the call to action.
- Check all slides have native notes, all pages are authored, no placeholders remain and the timetable is credible.
- Check the materials make no unapproved commitment, client claim or distribution claim.

Correct concrete errors; do not create an endless review loop. Use `slides/present` for completion and deliver its exact resource link. Verify the handout and run sheet exist and are complete, then link them by absolute path.

Keep the final reply brief: link the deck, handout and run sheet; state material assumptions or unresolved review points. Mention embedded notes, not a lengthy account of the design process. A 'done-for-you' production package is complete materials, not automatic legal approval or permission to publish.
