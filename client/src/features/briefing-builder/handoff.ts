import { DEFAULTS, EXAMPLE, buildRequest, parseUrls, sourceNames, validateStep, validateFiles, type RequestData, type SourceFile } from './core.js';
import { makeZip, type ZipEntry } from './zip.js';
import workflow from '../../../../docs/briefing-builder/transfer/LifeWork-Briefing-Builder/docs/production-instructions.md?raw';
import context from '../../../../docs/briefing-builder/transfer/context/LIFEWORK-CONTEXT.md?raw';
import specification from '../../../../docs/briefing-builder/transfer/context/production-spec.json?raw';
import provenance from '../../../../docs/briefing-builder/transfer/context/source-provenance.json?raw';
import phLogo from '../../../../docs/briefing-builder/ph-logo-transparent.b64?raw';

const resourceFiles = import.meta.glob('../../../../docs/briefing-builder/transfer/resources/skills/**/*.md', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
export type Outputs = {
  native_slides_resource: boolean; embedded_speaker_notes: boolean;
  reference_handout_markdown: boolean; reference_handout_pdf: boolean;
  run_sheet_markdown: boolean; pptx_export: boolean;
};
export interface BuilderData extends RequestData { slideCap: number; outputs: Outputs; }
export const OUTPUT_OPTIONS: [keyof Outputs, string][] = [
  ['native_slides_resource', 'Native Slides presentation'],
  ['embedded_speaker_notes', 'Embedded speaker notes'],
  ['reference_handout_markdown', 'Reference handout · Markdown'],
  ['reference_handout_pdf', 'Reference handout · PDF'],
  ['run_sheet_markdown', 'Timed delivery run sheet · Markdown'],
  ['pptx_export', 'Downloadable PowerPoint file (.pptx)'],
];
const defaultOutputs: Outputs = { native_slides_resource: true, embedded_speaker_notes: true, reference_handout_markdown: true, reference_handout_pdf: true, run_sheet_markdown: true, pptx_export: false };
export function initialData(): BuilderData { return { ...DEFAULTS, slideCap: 12, outputs: { ...defaultOutputs } }; }
export function exampleData(): BuilderData {
  return {
    ...EXAMPLE, slideCap: 12, outputs: { ...defaultOutputs },
    sourceText: 'ILLUSTRATIVE SOURCE — NOT APPROVED PUBLIC COPY\n\nLifeWork starts with unbounded memories of enjoyment, satisfaction and fulfilment. Sage enriches those memories through questions before life-history pattern analysis. VIA character strengths and OCEAN personality are run separately and used as lenses alongside the life history, not verdicts. The WOW report integrates the evidence, including recurring patterns, Four Conditions of Fulfilment, Career Directions and Development Edge. A human coach’s feedback conversation embeds insight and explores direction. After the debrief, the coach can unlock Explore with Alistair for ongoing reflection.\n\nThe client can confirm, correct or reject an interpretation. A useful next step may be reshaping the current role, moving roles or finding meaningful activity outside work.\n\nThis illustrative teaching source supplies no approved price, permission-cleared proof, guarantee or privacy terms. A LifeWork-specific exercise requires an actual supplied page and supported offer facts. If these are missing, label the exercise and answer provisional.',
    urls: 'https://lifeworkpath.com/coaches',
  };
}
export function validateBuilder(step: number, data: BuilderData, files: SourceFile[] = []): string[] {
  const errors = validateStep(step, data, files);
  if (step === 3) errors.push(...validateFiles([], files).errors);
  if (step === 2 || step === 3) {
    if (!Number.isInteger(data.slideCap) || data.slideCap < 1 || data.slideCap > 12) errors.push('Choose a slide limit from 1 to 12.');
    if (!['verify', 'supplied'].includes(data.verification)) errors.push('Choose an evidence policy.');
    if (!['Live in a room', 'Live online', 'Hybrid'].includes(data.setting)) errors.push('Choose a delivery setting.');
    if (!['LifeWork editorial', 'Pennington Hennessy editorial', 'Supplied brand guidelines'].includes(data.brand)) errors.push('Choose a presentation style.');
    if (!data.outputs.native_slides_resource || Object.values(data.outputs).some(value => typeof value !== 'boolean')) errors.push('The request must include a native Slides presentation and valid output choices.');
  }
  const limits: [keyof RequestData, number][] = [['title', 180], ['audience', 3000], ['outcome', 3000], ['resistance', 2000], ['scope', 300], ['constraints', 3000]];
  if (step === 3) for (const [key, max] of limits) if (data[key].length > max) errors.push(`${key}: the limit is ${max} characters.`);
  return errors;
}
function outputText(data: BuilderData): string {
  const lines = [`1. One actual native Slides deck with no more than ${data.slideCap} slides. Use the current Slides skill and supported tools. Deliver the real resource link.`];
  if (data.outputs.embedded_speaker_notes) lines.push('Embedded speaker notes on every slide, speakable plain text, fewer than 200 words per slide under the attached contract.');
  if (data.outputs.reference_handout_markdown) lines.push('A cited reference handout in editable Markdown.');
  if (data.outputs.reference_handout_pdf) lines.push('A readable PDF reference handout, checked for legibility and completeness.');
  if (data.outputs.run_sheet_markdown) lines.push(`A delivery run sheet in Markdown whose timings total exactly ${Number(data.duration) * 60} seconds, including the exercise, thinking time, debrief, questions and final action. Include a supported model answer and no-projector fallback.`);
  lines.push(data.outputs.pptx_export ? 'An editable .pptx export is explicitly requested in this brief. Export only after the Slides completion gate.' : 'PPTX export is not requested. Deliver the native Slides resource, without a presentation-file export.');
  lines.push('Produce only the selected outputs. Do not add narration or video. Report any missing tool or output honestly; do not substitute an outline for a deck. All outputs are drafts for review.');
  return lines.join('\n\n');
}
export function buildProductionRequest(data: BuilderData, files: SourceFile[] = [], date = new Date()): string {
  const base = buildRequest(data, files, date);
  const selected = base.replace(/## Production outputs\n\n[\s\S]*?(?=## Constraints and wording)/, `## Production outputs\n\n${outputText(data)}\n\n`);
  return selected + '\n## LifeWork project and working resources\n\nKeep production within the existing LifeWork Project. Attach this bundle here or create a task inside that Project; do not move the Business conversation or create a replacement website. Read request.json for this request’s choices, context/LIFEWORK-CONTEXT.md, context/receiving-project-context.md, context/source-provenance.json and context/production-spec.json. The contract is a handoff requirement, not proof that production ran.\n\nClient Briefing governs source-to-deck and support-material production. Conversion Copywriting governs reader, offer and copy decisions. Nancy designs the audience journey; Garr reduces it. Read the included working copies in resources/skills/ and their relevant references, then use current supported Slides tools for actual deck authoring. These are working resources, not installed account skills.\n\nUse words first. No decorative photos; retain an image only when it advances or explains the message. Use the existing LifeWork site’s real brand treatment.\n\nFor LifeWork exercises, distinguish the coach proposition from the individual-client proposition. Use an actual supplied page and supported offer facts. The Builder does not fetch linked pages. Identify missing price, permission-cleared proof or other necessary offer facts, and label the exercise and model answer provisional. Do not infer approval from a public page.\n\nFor general copywriting teaching, jurisdiction is not applicable; research a specific legal regime only if the brief needs it. Compact copywriting notes are Simon/Manus’s synthesis, not Joanna Wiebe’s original wording. Cite resources/skills/conversion-copywriting/references/source-index.md and its 1-indexed PDF positions. Exact quotations need an original-source check.\n';
}
export function structuredRequest(data: BuilderData, files: SourceFile[], date: Date) {
  const names = sourceNames(files);
  return {
    contract_version: '1.0', prepared_at: date.toISOString(), status: 'manual_request_only', project: 'Existing LifeWork Project; website codebase plum-trees',
    topic: data.title.trim(), audience: data.audience.trim(), intended_change: data.outcome.trim(), resistance: data.resistance.trim(),
    delivery_setting: data.setting, duration_seconds: Number(data.duration) * 60, slide_cap: data.slideCap,
    brand: data.brand, language: 'en-GB', source_policy: data.verification === 'supplied' ? 'supplied_only_no_browsing' : 'authoritative_verification_requested',
    scope: data.scope.trim() || 'Unresolved: establish from the supplied source; general copywriting jurisdiction is not applicable.',
    outputs: { ...data.outputs, narration: false, video: false }, constraints: data.constraints.trim(),
    sources: { pasted_text: data.sourceText, links: parseUrls(data.urls).urls, files: files.map((file, i) => ({ original_name: file.name, bundle_path: `sources/${names[i]}`, bytes: file.size, analysed: false })) },
    visual_direction: { words_first: true, decorative_photos: false, imagery_rule: 'Only when it advances the message or explains it better than words alone.' },
    unresolved_offer_facts: ['Approved price band not supplied by the transfer', 'Permission-cleared proof not supplied by the transfer', 'Exercise offer and actual page must be checked against this request'],
    automation: { connected: false, task_started: false, sources_uploaded: false, outputs_generated: false },
  };
}
const receivingContext = `# Receiving LifeWork project context\n\nIntegration date: 8 December 2026. This handoff remains unpublished and manual.\n\nThe receiving codebase manages lifeworkpath.com. Its current brand uses Cormorant Garamond headings, Inter body, cream #F5F0E8, navy #1A2744 and gold #C9973A. The current text wordmark is Life with italic gold work, as used on the homepage and coach page. Use a darker gold for small text contrast where needed. No replacement logo has been generated.\n\nThe transfer’s original illustrative source places pattern analysis before Sage. That is not the receiving implementation’s sequence: life-history capture comes first, Sage enriches the memories, then life-history pattern analysis. VIA and OCEAN run as separate lenses. The WOW report combines evidence and identifies recurring patterns, Four Conditions of Fulfilment, Career Directions and Development Edge. Coach feedback embeds insight; Explore with Alistair is unlocked by the coach after the debrief.\n\nThe original transferred files remain unchanged for provenance. This receiving context and the edited example correct that stage-order discrepancy. These facts do not establish effectiveness, approved commercial terms or a mandatory career change.\n`;
const integrationSupplement = `\n\n## Receiving integration: request-specific choices and resources\n\nThe production request and request.json control the actual audience, duration, slide limit, evidence policy and selected outputs. They override generic defaults in the working copies. Produce no unselected output. Native Slides is the default; export PPTX only when selected explicitly. Speaker notes, handout formats and the run sheet are selected separately.\n\nKeep support-material production in the existing LifeWork Project. Use resources/skills/client-briefing for source-to-package work, conversion-copywriting for reader/offer/copy decisions, Nancy for the journey and Garr for reduction. They are working references, not installed or enabled skills. The archive supplies no Slides tools; use the current receiving session’s supported Slides tools. Do not enable automation, paid generation, new services or confidential source uploads merely because this request exists.\n\nUse the actual presentation audience, not automatically the core team who use this tool. Use words first with no decorative photos. General copywriting jurisdiction is not applicable. Distinguish source teaching, Simon/Manus synthesis, business observation and hypothetical practice. Preserve source-index.md and exact PDF positions; do not use a filename, ISBN or hash as a claim locator.\n\nFor LifeWork-specific exercises, read context/receiving-project-context.md and verify a real supplied page against supported offer facts. Missing commercial terms or permission-cleared proof must remain gaps. Label a provisional exercise and answer rather than fabricate them. The illustrative 30-minute timing in the original contract is not a global default. Check output count, native notes where selected, timing totals, source locators, exercise consistency and real file/resource delivery.\n`;
export async function prepareHandoff(data: BuilderData, selectedFiles: File[], date = new Date()): Promise<Uint8Array<ArrayBuffer>> {
  // Capture all inputs before the first async file read; edits/removals cannot mix requests.
  const snapshot = { ...data, outputs: { ...data.outputs } }, files = [...selectedFiles];
  const errors = validateBuilder(3, snapshot, files);
  if (errors.length) throw new Error(errors.join('\n'));
  const names = sourceNames(files);
  const entries: ZipEntry[] = [
    ['production-request.md', buildProductionRequest(snapshot, files, date)],
    ['request.json', JSON.stringify(structuredRequest(snapshot, files, date), null, 2)],
    ['production-instructions.md', workflow + integrationSupplement],
    ['README.md', `# ${snapshot.title} — LifeWork handoff\n\nThis is a request, not a completed briefing.\n\n1. Unzip this bundle.\n2. Attach its contents to the existing LifeWork task or a new task inside the LifeWork Project. Keep the context/ and resources/ folders intact.\n3. Ask Manus to read production-request.md and production-instructions.md and execute this request using the included working resources.\n4. Review the selected actual outputs before use.\n\nThe website has not read the documents, uploaded them or started a task. Source files are unchanged; source-manifest.json maps any safe filename changes. Use non-confidential material only in this Preview version. Store downloads under your own policies. Working resources are not installed skills. No publication or automatic production is authorised.\n`],
    ['source-manifest.json', JSON.stringify({ preparedAt: date.toISOString(), status: 'request-only', originalsAnalysed: false, files: files.map((f, i) => ({ originalName: f.name, bundlePath: `sources/${names[i]}`, bytes: f.size })) }, null, 2)],
    ['context/LIFEWORK-CONTEXT.md', context], ['context/receiving-project-context.md', receivingContext],
    ['context/production-spec.json', specification], ['context/source-provenance.json', provenance],
  ];
  for (const [path, content] of Object.entries(resourceFiles)) entries.push([`resources/skills/${path.split('/resources/skills/')[1]}`, content]);
  // Inline transferred template dependency; no form-data or file-upload request.
  const logoBytes = Uint8Array.from(atob(phLogo.trim()), character => character.charCodeAt(0));
  entries.push(['resources/skills/client-briefing/templates/ph-logo-transparent.png', logoBytes]);
  for (let i = 0; i < files.length; i++) entries.push([`sources/${names[i]}`, new Uint8Array(await files[i].arrayBuffer())]);
  return makeZip(entries);
}
