import './styles.css';
import { DEFAULTS, EXAMPLE, validateFiles, validateStep, parseUrls, buildRequest, slug, sourceNames, handoffReadme } from './core.js';
import { makeZip } from './zip.js';
import workflow from './workflow.txt?raw';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const form = $('#builder-form');
const state = { step: 0, files: [], data: { ...DEFAULTS }, dirty: false };
const fields = { title: 'brief-title', audience: 'audience', outcome: 'outcome', resistance: 'resistance', sourceText: 'source-content', urls: 'source-urls', setting: 'setting', brand: 'brand', scope: 'scope', constraints: 'constraints' };
const headings = [
  ['01 / YOUR SOURCE', 'Start with what<br />you <em>already have.</em>', 'A document, a piece of research or an idea worth sharing. We’ll turn it into a clear brief for a presentation your audience can use.'],
  ['02 / YOUR AUDIENCE', 'Give your audience<br /><em>a reason to care.</em>', 'The best briefings begin with people, not pages. Tell us who they are and the change that would make their time worthwhile.'],
  ['03 / THE DELIVERY', 'Make space for<br /><em>something to happen.</em>', 'Set the occasion. Leave room for reflection, a realistic exercise and a next step your audience can actually take.'],
  ['04 / REVIEW & HAND OFF', 'A clear brief.<br /><em>A better starting point.</em>', 'Your production request is ready to review. The next step happens in Manus, where the actual briefing package is made.']
];
let toastTimer, resetAction = 'clear';
function readData() {
  for (const [key, id] of Object.entries(fields)) state.data[key] = $(`#${id}`).value;
  state.data.duration = $('input[name="duration"]:checked').value;
  state.data.verification = $('input[name="verification"]:checked').value;
  return state.data;
}
function writeData(data) {
  state.data = { ...data };
  for (const [key, id] of Object.entries(fields)) $(`#${id}`).value = data[key];
  $(`input[name="duration"][value="${data.duration}"]`).checked = true;
  $(`input[name="verification"][value="${data.verification}"]`).checked = true;
  $('#source-count').textContent = `${data.sourceText.length.toLocaleString('en-GB')} / 80,000`;
}
function toast(text) { $('#toast').textContent = text; $('#toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 6500); }
function showErrors(errors) { $('#error-box').textContent = errors.join('\n'); $('#error-box').hidden = !errors.length; }
function showStep(step, focus = true) {
  state.step = step;
  $$('[data-panel]').forEach((p) => { p.hidden = Number(p.dataset.panel) !== step; });
  $$('[data-step]').forEach((b) => {
    const current = Number(b.dataset.step);
    b.classList.toggle('active', current === step);
    b.classList.toggle('complete', current < step);
    if (current === step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  });
  $('#section-kicker').textContent = headings[step][0];
  $('#page-title').innerHTML = headings[step][1];
  $('#page-intro').textContent = headings[step][2];
  $('#step-counter').textContent = `Step ${step + 1} of 4`;
  $('#back').hidden = step === 0;
  $('#next').hidden = step === 3;
  $('#next').innerHTML = ['Next: your audience <span aria-hidden="true">→</span>', 'Next: the delivery <span aria-hidden="true">→</span>', 'Review my request <span aria-hidden="true">→</span>'][step] || '';
  showErrors([]);
  if (step === 3) renderReview();
  if (focus) { $('#page-title').setAttribute('tabindex', '-1'); $('#page-title').focus({ preventScroll: true }); $('#workspace').scrollIntoView({ block: 'start', behavior: 'auto' }); }
}
function goTo(step) {
  readData();
  if (step > state.step) {
    for (let i = 0; i < step; i++) {
      const errors = validateStep(i, state.data, state.files);
      if (errors.length) { showStep(i); showErrors(errors); return; }
    }
  }
  showStep(step);
}
function renderFiles() {
  const list = $('#file-list'); list.replaceChildren();
  state.files.forEach((file, index) => {
    const li = document.createElement('li'), icon = document.createElement('b'), text = document.createElement('span'), small = document.createElement('small'), remove = document.createElement('button');
    icon.textContent = '↳'; icon.setAttribute('aria-hidden', 'true');
    text.textContent = file.name; small.textContent = `${file.size < 1048576 ? `${Math.ceil(file.size / 1024)} KB` : `${(file.size / 1048576).toFixed(1)} MB`} · selected, not analysed`; text.append(small);
    remove.type = 'button'; remove.textContent = '×'; remove.setAttribute('aria-label', `Remove ${file.name}`);
    remove.addEventListener('click', () => { state.files.splice(index, 1); state.dirty = true; renderFiles(); toast('File removed from this request.'); });
    li.append(icon, text, remove); list.append(li);
  });
}
function addFiles(files) { const result = validateFiles(state.files, files); state.files.push(...result.accepted); state.dirty ||= result.accepted.length > 0; renderFiles(); showErrors(result.errors); $('#source-input').value = ''; }
function setTab(name, focus = false) {
  $$('[data-tab]').forEach((b) => { const active = b.dataset.tab === name; b.setAttribute('aria-selected', String(active)); b.tabIndex = active ? 0 : -1; if (focus && active) b.focus(); });
  $('#source-files').hidden = name !== 'files'; $('#source-text').hidden = name !== 'text';
}
function renderReview() {
  readData();
  const values = [
    ['Briefing', state.data.title], ['Audience', state.data.audience], ['Intended change', state.data.outcome],
    ['Occasion', `${state.data.duration} minutes · ${state.data.setting}\n${state.data.brand}`],
    ['Sources', `${state.files.length} document${state.files.length === 1 ? '' : 's'}${state.data.sourceText.trim() ? ' · pasted text' : ''}${parseUrls(state.data.urls).urls.length ? ` · ${parseUrls(state.data.urls).urls.length} link(s)` : ''}\n${state.data.verification === 'supplied' ? 'Supplied sources only' : 'Authoritative verification requested'}`]
  ];
  const dl = $('#review-summary'); dl.replaceChildren();
  for (const [key, value] of values) { const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = key; dd.textContent = value; row.append(dt, dd); dl.append(row); }
  $('#request-preview').textContent = buildRequest(state.data, state.files);
}
function download(name, value, type) {
  const blob = new Blob([value], { type }); const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function request() { return buildRequest(readData(), state.files); }
form.addEventListener('submit', (event) => { event.preventDefault(); if (state.step < 3) goTo(state.step + 1); });
form.addEventListener('input', () => { state.dirty = true; readData(); $('#source-count').textContent = `${state.data.sourceText.length.toLocaleString('en-GB')} / 80,000`; showErrors([]); });
$('#back').addEventListener('click', () => goTo(state.step - 1));
$$('[data-step]').forEach((b) => b.addEventListener('click', () => goTo(Number(b.dataset.step))));
$$('[data-tab]').forEach((b) => {
  b.addEventListener('click', () => setTab(b.dataset.tab));
  b.addEventListener('keydown', (e) => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) { e.preventDefault(); setTab(e.key === 'Home' ? 'files' : e.key === 'End' ? 'text' : b.dataset.tab === 'files' ? 'text' : 'files', true); } });
});
$('#source-input').addEventListener('change', (e) => addFiles([...e.target.files]));
const dropzone = $('#dropzone');
for (const type of ['dragenter', 'dragover']) dropzone.addEventListener(type, (e) => { e.preventDefault(); dropzone.classList.add('dragging'); });
for (const type of ['dragleave', 'drop']) dropzone.addEventListener(type, (e) => { e.preventDefault(); dropzone.classList.remove('dragging'); });
dropzone.addEventListener('drop', (e) => addFiles([...e.dataTransfer.files]));
$('#edit-details').addEventListener('click', () => goTo(1));
$('#help-open').addEventListener('click', () => $('#help-dialog').showModal());
$$('[data-close]').forEach((b) => b.addEventListener('click', () => document.getElementById(b.dataset.close).close()));
function confirmReset(action) {
  resetAction = action; const d = $('#reset-dialog');
  d.querySelector('h2').innerHTML = action === 'example' ? 'Try the <em>example?</em>' : 'Start <em>afresh?</em>';
  d.querySelector('p').textContent = action === 'example' ? 'This replaces your current text and selected files with an illustrative, non-confidential LifeWork example. Nothing has been automatically saved.' : 'This removes the form content and selected files from this tab. Nothing has been automatically saved.';
  $('#reset-confirm').textContent = action === 'example' ? 'Load example' : 'Clear request'; d.showModal();
}
function loadExample() {
  state.files = []; renderFiles(); writeData(EXAMPLE); state.dirty = true; setTab('text'); showStep(0);
  $('#notice').textContent = 'Illustrative example loaded. This is a short sample, not a complete or verified account of the LifeWork method. You can edit every field.'; $('#notice').hidden = false;
}
$('#load-example').addEventListener('click', () => { if (state.dirty || state.files.length) confirmReset('example'); else loadExample(); });
$('#reset-open').addEventListener('click', () => confirmReset('clear'));
$('#reset-confirm').addEventListener('click', () => { $('#reset-dialog').close(); if (resetAction === 'example') loadExample(); else { state.files = []; writeData(DEFAULTS); state.dirty = false; renderFiles(); setTab('files'); $('#notice').hidden = true; form.reset(); showStep(0); toast('Request cleared.'); } });
$('#copy-request').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(request()); toast('Production request copied. Attach the instructions and source files in Manus too.'); }
  catch { $('#request-preview').closest('details').open = true; const r = document.createRange(); r.selectNodeContents($('#request-preview')); const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(r); toast('Clipboard access was blocked. The request is selected for manual copying.'); }
});
$('#download-request').addEventListener('click', () => { download(`${slug(state.data.title)}-request.md`, request(), 'text/markdown;charset=utf-8'); toast('Request downloaded. For the workflow instructions and sources, use the handoff ZIP.'); });
$('#download-bundle').addEventListener('click', async () => {
  const button = $('#download-bundle');
  const data = { ...readData() }, files = [...state.files];
  const errors = validateStep(3, data, files); if (errors.length) { showErrors(errors); return; }
  button.disabled = true; button.textContent = 'Preparing local download…';
  try {
    const names = sourceNames(files), entries = [
      ['production-request.md', buildRequest(data, files)], ['production-instructions.md', workflow], ['README.md', handoffReadme(data.title, names)],
      ['source-manifest.json', JSON.stringify({ preparedAt: new Date().toISOString(), status: 'request-only', originalsAnalysed: false, files: files.map((f, i) => ({ originalName: f.name, bundlePath: `sources/${names[i]}`, bytes: f.size })) }, null, 2)]
    ];
    for (let i = 0; i < files.length; i++) entries.push([`sources/${names[i]}`, new Uint8Array(await files[i].arrayBuffer())]);
    download(`${slug(data.title)}-handoff.zip`, makeZip(entries), 'application/zip');
    toast('Handoff downloaded. Unzip it, attach the contents in Manus, then run the production request.');
  } catch { showErrors(['The download could not be prepared. Your form and files are still in this tab. Try again or download the request separately.']); }
  finally { button.disabled = false; button.innerHTML = 'Download handoff ZIP <span aria-hidden="true">↓</span>'; }
});
window.addEventListener('beforeunload', (event) => { if (state.dirty) { event.preventDefault(); event.returnValue = ''; } });
showStep(0, false);
