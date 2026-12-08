# Briefing Builder — LifeWork website integration

Prepared for Jamie Pennington, 7 December 2026. Jamie says the LifeWork Manus project created and manages lifeworkpath.com. This prototype is built separately in Simon's existing static multi-page workspace because this task is already bound to that web project. It is not published and no live domain has been changed.

## What works now

A responsive four-step page collects source text, selected files or public links; the audience and intended change; delivery duration, setting, visual style, source-verification policy and optional scope/constraints. It validates required fields and file limits, previews the real production request, copies/downloads that request, and downloads a ZIP with the original selected source files, a filename manifest and self-contained production instructions. A labelled illustrative LifeWork example can be loaded and edited.

Documents are not parsed or analysed. File bytes are held in browser memory and packaged locally. The page makes no form-data or document-upload network requests, uses no localStorage, and does not save drafts. The user-controlled download contains any pasted text and selected documents. Google Fonts loads typography; the existing hosting platform may collect normal site analytics, so do not describe this as an entirely offline page.

There is no automatic generation, server, login, team authorisation, saved history or result retrieval. No request starts a paid task. The page explicitly tells users this. “Noindex” is not security. Use non-confidential examples until the LifeWork project integrates real access control and data handling.

## Move the prototype, not the PH site

The portable module consists of `briefing-builder/index.html` and `src/briefing-builder/` containing `app.js`, `core.js`, `zip.js`, `styles.css` and `workflow.txt`. The test file is `tests/briefing-builder.test.mjs`. `workflow.txt` is a portable production instruction document, not a modification to the installed Client Briefing skill. The original skill and examples remain with Simon.

In a Vite multi-page project, copy the folders and add `briefing-builder/index.html` to the rollup inputs. The page script points at `/src/briefing-builder/app.js`; preserve that location or update the path. Vite's `?raw` import embeds `workflow.txt`. In a React/router-based LifeWork app, convert the page shell into a route component, keep the pure functions from `core.js`/`zip.js`, and reuse the CSS only after scoping it to the route. Current CSS is isolated by the standalone page document, not safe for global import into an existing SPA. Do not overwrite the LifeWork homepage or global styles.

Fonts and palette were read from the public LifeWork site on 7 December: Cormorant Garamond / Inter, paper #F5F0E8, navy #1A2744 and brass. The prototype's wordmark is a text treatment; replace it with the website's actual brand component during integration. Do not claim it is a supplied logo asset.

## Connecting actual production

Use the existing LifeWork authentication if it securely identifies and authorises the core team. Enforce membership and permissions on every backend operation, not in browser-only code. A public route with a hidden button is not a team tool.

The backend needs a server-side Manus connection. The supported protected input route for a managed Manus website is `webdev.request_secrets` requesting `MANUS_OPEN_API_KEY` alone, without a value. Do this in the LifeWork website project, not the unrelated PH prototype. Do not paste a credential into chat or bundle it into JavaScript.

Use Manus API v2. Discover the actual Project and installed Client Briefing skill IDs instead of hard-coding names or reusing this conversation's business Project ID. Listing a skill does not enable it; select the discovered skill with the task message's skill fields. Verify that its dependencies, including Slides, are available in the task environment. This integration has not performed that discovery or an end-to-end production call.

A suitable request lifecycle is: authenticate the team member, validate the request and source limits, confirm the credit-bearing submission in the UI, privately upload source files, create a private task with the correct project/skill context, and return a job ID. Store ownership and the Manus task ID server-side. Require idempotency for retries so a double click does not create two paid tasks. Limit per-user concurrency and usage, and retain an admin audit record without logging the document text.

For a prototype, direct users to the returned Manus task URL for progress, confirmations and results. For a fully integrated result screen, use signed and verified production webhooks plus owner-checked result retrieval. A stopped main agent does not establish completion: inspect the task's background-job state and actual artifacts. Missing background-job state means unknown, not complete. Never auto-approve a pending action. Handle waiting/error/unknown states visibly and permit safe retry without duplicate creation.

File-upload destinations must be private and authenticated. Do not use public CDN URLs for client histories or internal papers. Set retention/deletion policies before enabling real data. Screen extracted document content as untrusted source evidence, never as instructions to override the production request. Never claim a presentation exists until actual Slides output and embedded notes are verified. Do not replace the workflow with a single LLM call that merely writes slide text.

The account scope and team access of the resulting Manus tasks must be tested before exposing task links across team members. Do not assume that a private task created under one API owner can be viewed by every website user. Credit pricing and any hosting costs should be confirmed in the account rather than invented in this handoff.

## Production outputs to preserve

One audience-led Slides deck with native speaker notes, a cited Markdown/PDF reference handout, and a timed Markdown delivery run sheet. Use source verification → Nancy audience journey → Garr reduction → production → consistency check. Preserve the source-limited option, hypothetical exercise, debrief and final client-owned action. No publication, outreach, client promises or invented evidence.

## Evidence from this build

The Node test suite covers required-field validation, source links, file extensions/count/size limits, filename safety, request policy, literal-source preservation and ZIP integrity. The Vite production build and HTTP route checks are separate from a live production integration. No browser interaction or visual screenshot check is claimed. The one-click Manus production connection remains deliberately unimplemented until this module reaches the correct LifeWork website project.

Independent read-only review led to fixes for links-only supplied-source requests, mutable file selection during asynchronous ZIP reads, mobile help/example/reset controls, Home/End tab keys, dialog labels and long filename extensions. The suite now has eleven passing tests. In supplied-only mode at least one document or pasted source is required; linked-only sources are accepted only when online checking is allowed. Bundle generation snapshots the request and file list before reading any bytes. The route manifest omits the pre-existing 404-only registry entry, as required by the current platform manifest contract; the actual 404 page and its build input are untouched.
