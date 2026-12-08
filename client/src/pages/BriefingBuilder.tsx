import React, { useEffect, useRef, useState } from 'react';
import { buildProductionRequest, exampleData, initialData, OUTPUT_OPTIONS, prepareHandoff, validateBuilder, type BuilderData } from '@/features/briefing-builder/handoff';
import { parseUrls, slug, validateFiles } from '@/features/briefing-builder/core.js';
import '@/features/briefing-builder/styles.css';

const stages = [
  ['Your source', 'What are we working with?', 'Start with what', 'you already have.', 'Choose documents, paste text or add public links. The Builder packages your material into a request; it does not read or analyse it.'],
  ['Your audience', 'Who needs something different?', 'Give your audience', 'a reason to care.', 'Tell us who the briefing is for and what they should be able to decide, try or do afterwards.'],
  ['The delivery', 'Make it fit the occasion.', 'Make space for', 'something to happen.', 'Choose the setting, time and outputs. Allow for an exercise, discussion and a practical next step.'],
  ['Review & hand off', 'Ready for production in Manus.', 'A clear brief.', 'A better starting point.', 'Review the actual request, then download it with the source files and working resources. Production happens separately in your LifeWork Manus Project.'],
];
function download(name: string, content: string | Uint8Array<ArrayBuffer>, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name;
  document.body.append(anchor); anchor.click(); anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export default function BriefingBuilder() {
  const [data, setData] = useState<BuilderData>(initialData);
  const [files, setFiles] = useState<File[]>([]);
  const [step, setStep] = useState(0), [tab, setTab] = useState<'files' | 'text'>('files');
  const [errors, setErrors] = useState<string[]>([]), [notice, setNotice] = useState('');
  const [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false), [acknowledged, setAcknowledged] = useState(false);
  const [resetAction, setResetAction] = useState<'clear' | 'example'>('clear');
  const [toast, setToast] = useState('');
  const busyRef = useRef(false), titleRef = useRef<HTMLHeadingElement>(null), previewRef = useRef<HTMLTextAreaElement>(null);
  const helpRef = useRef<HTMLDialogElement>(null), resetRef = useRef<HTMLDialogElement>(null), lastStep = useRef(0);
  useEffect(() => {
    const oldTitle = document.title; document.title = 'Briefing Builder · LifeWork Preview';
    const meta = document.createElement('meta'); meta.name = 'robots'; meta.content = 'noindex,nofollow,noarchive'; document.head.append(meta);
    return () => { document.title = oldTitle; meta.remove(); };
  }, []);
  useEffect(() => {
    if (lastStep.current !== step) { titleRef.current?.focus({ preventScroll: true }); titleRef.current?.scrollIntoView?.({ block: 'start', behavior: 'auto' }); }
    lastStep.current = step;
  }, [step]);
  useEffect(() => {
    const onLeave = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', onLeave); return () => window.removeEventListener('beforeunload', onLeave);
  }, [dirty]);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(''), 6500); return () => window.clearTimeout(timer); }, [toast]);
  function update<K extends keyof BuilderData>(key: K, value: BuilderData[K]) { setData(previous => ({ ...previous, [key]: value })); setDirty(true); setErrors([]); }
  function goTo(target: number) {
    if (target > step) for (let i = 0; i < target; i++) {
      const messages = validateBuilder(i, data, files);
      if (messages.length) { setStep(i); setErrors(messages); return; }
    }
    setStep(target); setErrors([]);
  }
  function addFiles(incoming: File[]) {
    const result = validateFiles(files, incoming); setFiles(previous => [...previous, ...result.accepted]);
    if (result.accepted.length) setDirty(true); setErrors(result.errors);
  }
  function loadExample() { setData(exampleData()); setFiles([]); setStep(0); setTab('text'); setDirty(true); setErrors([]); setAcknowledged(false); setNotice('Illustrative example loaded. The stage order follows this LifeWork project. Commercial facts and a supported exercise answer still need your actual brief.'); }
  function askReset(action: 'clear' | 'example') {
    if (action === 'example' && !dirty && !files.length) { loadExample(); return; }
    setResetAction(action); resetRef.current?.showModal();
  }
  function confirmReset() {
    resetRef.current?.close();
    if (resetAction === 'example') loadExample();
    else { setData(initialData()); setFiles([]); setStep(0); setTab('files'); setErrors([]); setNotice(''); setDirty(false); setAcknowledged(false); setToast('Request cleared. Nothing was saved.'); }
  }
  async function copyRequest() {
    try { await navigator.clipboard.writeText(buildProductionRequest(data, files)); setToast('Request copied. Use the handoff ZIP for its instructions, context and resources.'); }
    catch { previewRef.current?.closest('details')?.setAttribute('open', ''); previewRef.current?.focus(); previewRef.current?.select(); setToast('Clipboard access was blocked. The request is selected for manual copying.'); }
  }
  async function downloadBundle() {
    if (busyRef.current) return;
    const messages = validateBuilder(3, data, files); if (messages.length) { setErrors(messages); return; }
    if (!acknowledged) { setErrors(['Confirm that you are using non-confidential examples before downloading.']); return; }
    busyRef.current = true; setBusy(true);
    const snapshot = { ...data, outputs: { ...data.outputs } }, selected = [...files];
    try { const zip = await prepareHandoff(snapshot, selected); download(`${slug(snapshot.title)}-handoff.zip`, zip, 'application/zip'); setToast('Handoff ZIP downloaded. Attach it in your LifeWork Manus Project to start production manually.'); }
    catch { setErrors(['The handoff could not be prepared. Your form and files remain in this tab. Try again or download the request text.']); }
    finally { busyRef.current = false; setBusy(false); }
  }
  const request = step === 3 ? buildProductionRequest(data, files) : '';
  const textField = (key: 'audience' | 'outcome' | 'resistance' | 'constraints', label: string, maxLength: number, placeholder: string, required = false) => <div className="bb-field"><label htmlFor={`bb-${key}`}>{label}{required && <span>required</span>}</label><textarea id={`bb-${key}`} value={data[key]} maxLength={maxLength} rows={3} placeholder={placeholder} onChange={event => update(key, event.target.value)} /></div>;
  const outputNames = OUTPUT_OPTIONS.filter(([key]) => data.outputs[key]).map(([, label]) => label);
  return <div className="briefing-builder">
    <a className="bb-skip" href="#bb-workspace">Skip to the builder</a>
    <header className="bb-masthead">
      <a href="/" className="bb-wordmark" aria-label="Lifework home">Life<em>work</em></a>
      <span className="bb-toolkit">THE TEAM TOOLKIT</span>
      <div className="bb-header-actions"><span className="bb-mode">Preview · manual handoff</span><button type="button" onClick={() => helpRef.current?.showModal()}>How this works</button></div>
    </header>
    <div className="bb-preview-note"><strong>Unpublished Preview.</strong> No team access control is connected. Use non-confidential examples only.</div>
    <main id="bb-workspace" className="bb-workspace">
      <aside className="bb-rail" aria-label="Builder progress">
        <div className="bb-rail-title">BRIEFING BUILDER<span>01 / THE TOOLKIT</span></div>
        <nav className="bb-steps" aria-label="Briefing steps">{stages.map(([name, hint], index) => <button type="button" key={name} onClick={() => goTo(index)} className={`bb-step ${step === index ? 'active' : ''}`} aria-current={step === index ? 'step' : undefined}><span className="bb-step-number">0{index + 1}</span><span><b>{name}</b><small>{hint}</small></span></button>)}</nav>
        <div className="bb-rail-bottom"><p>Not just information.<br /><em>A useful conversation.</em></p><button type="button" onClick={() => askReset('example')}>Try the LifeWork example</button><button type="button" onClick={() => askReset('clear')}>Clear this request</button><a href="/">Back to LifeWork</a></div>
      </aside>
      <div className="bb-editor">
        <span className="bb-eyebrow">0{step + 1} / {stages[step][0].toUpperCase()}</span>
        <h1 ref={titleRef} tabIndex={-1}>{stages[step][2]}<br /><em>{stages[step][3]}</em></h1>
        <p className="bb-intro">{stages[step][4]}</p>
        {notice && <div className="bb-notice" role="status">{notice}</div>}
        <form noValidate onSubmit={event => { event.preventDefault(); if (step < 3) goTo(step + 1); }}>
          {step === 0 && <section aria-label="Your source">
            <div className="bb-tabs" role="tablist" aria-label="Source entry method">{(['files', 'text'] as const).map(name => <button type="button" key={name} role="tab" id={`bb-tab-${name}`} aria-controls={`bb-source-${name}`} aria-selected={tab === name} tabIndex={tab === name ? 0 : -1} onClick={() => setTab(name)} onKeyDown={event => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) { event.preventDefault(); const target = event.key === 'Home' ? 'files' : event.key === 'End' ? 'text' : name === 'files' ? 'text' : 'files'; setTab(target); document.getElementById(`bb-tab-${target}`)?.focus(); } }}>{name === 'files' ? 'Add documents' : 'Paste text'}</button>)}</div>
            <div role="tabpanel" id="bb-source-files" aria-labelledby="bb-tab-files" hidden={tab !== 'files'}>
              <label className="bb-dropzone" htmlFor="bb-source-input" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); addFiles(Array.from(event.dataTransfer.files)); }}><span aria-hidden="true">↑</span><strong>Drop your source material here</strong><span>or choose files</span><small>PDF, DOCX, text or Markdown · up to 5 files<br />20 MB per file · 40 MB total</small><input id="bb-source-input" type="file" multiple accept=".pdf,.docx,.txt,.md,.markdown" onChange={event => { addFiles(Array.from(event.target.files || [])); event.target.value = ''; }} /></label>
              <ul className="bb-files" aria-label="Selected files">{files.map((file, index) => <li key={`${file.name}-${file.size}-${file.lastModified}`}><span>{file.name}<small>{file.size < 1048576 ? `${Math.ceil(file.size / 1024)} KB` : `${(file.size / 1048576).toFixed(1)} MB`} · selected, not analysed</small></span><button type="button" aria-label={`Remove ${file.name}`} onClick={() => { setFiles(previous => previous.filter((_, i) => i !== index)); setDirty(true); setErrors([]); }}>×</button></li>)}</ul>
              <p className="bb-hint">Selected files stay in this tab and are packaged unchanged when you download the ZIP. No document is uploaded or read by the Builder.</p>
            </div>
            <div role="tabpanel" id="bb-source-text" aria-labelledby="bb-tab-text" hidden={tab !== 'text'}><label htmlFor="bb-source-content">Source text</label><textarea id="bb-source-content" rows={9} maxLength={80000} value={data.sourceText} placeholder="Paste the information you want to turn into a useful briefing…" onChange={event => update('sourceText', event.target.value)} /><div className="bb-field-meta"><span>Keep source evidence separate from instructions.</span><span>{data.sourceText.length.toLocaleString('en-GB')} / 80,000</span></div></div>
            <div className="bb-field"><label htmlFor="bb-urls">Source links <span>optional</span></label><textarea id="bb-urls" rows={2} value={data.urls} placeholder="https://… (one public source per line)" onChange={event => update('urls', event.target.value)} /><p className="bb-hint">Links are included in the request, not fetched here. A links-only request requires online checking in the production task.</p></div>
            <div className="bb-local-note"><strong>Your material stays in this tab.</strong><p>No automatic saving or document upload. Refreshing loses unsaved work. Downloads contain your pasted text and selected documents.</p></div>
          </section>}
          {step === 1 && <section aria-label="Your audience">
            <div className="bb-field"><label htmlFor="bb-title">Working title <span>required</span></label><input id="bb-title" maxLength={180} value={data.title} placeholder="e.g. LifeWork: a different starting point for coaching" onChange={event => update('title', event.target.value)} /></div>
            {textField('audience', 'Who will be in the room?', 3000, 'Their roles, what brings them here and what they already know…', true)}
            {textField('outcome', 'What should they be able to do afterwards?', 3000, 'What could they decide, try or do differently?', true)}
            {textField('resistance', 'What might get in the way?', 2000, 'Questions, doubts, competing priorities or an assumption to challenge…')}
            <div className="bb-editorial-note"><span className="bb-eyebrow">THE NANCY PRINCIPLE</span><p>Start with the audience’s journey.<br /><em>Not the document’s headings.</em></p></div>
          </section>}
          {step === 2 && <section aria-label="Delivery format">
            <fieldset className="bb-field"><legend>How long have you got?</legend><div className="bb-duration">{['20', '30', '45', '60'].map(value => <label key={value}><input type="radio" name="duration" value={value} checked={data.duration === value} onChange={() => update('duration', value)} /><span><b>{value}</b> minutes</span></label>)}</div><p className="bb-hint">Includes the exercise, debrief, questions and final action.</p></fieldset>
            <div className="bb-field-row"><div className="bb-field"><label htmlFor="bb-setting">Delivery setting</label><select id="bb-setting" value={data.setting} onChange={event => update('setting', event.target.value)}>{['Live in a room', 'Live online', 'Hybrid'].map(value => <option key={value}>{value}</option>)}</select></div><div className="bb-field"><label htmlFor="bb-brand">Presentation style</label><select id="bb-brand" value={data.brand} onChange={event => update('brand', event.target.value)}>{['LifeWork editorial', 'Pennington Hennessy editorial', 'Supplied brand guidelines'].map(value => <option key={value}>{value}</option>)}</select></div></div>
            <div className="bb-field"><label htmlFor="bb-slide-cap">Maximum slides</label><input id="bb-slide-cap" type="number" min={1} max={12} value={data.slideCap} onChange={event => update('slideCap', Number(event.target.value))} /><p className="bb-hint">One primary message per slide. Words first; no decorative photographs.</p></div>
            <fieldset className="bb-field bb-checks"><legend>Requested outputs</legend>{OUTPUT_OPTIONS.map(([key, label]) => <label key={key}><input type="checkbox" checked={data.outputs[key]} disabled={key === 'native_slides_resource'} onChange={event => update('outputs', { ...data.outputs, [key]: event.target.checked })} /><span>{label}</span></label>)}<p className="bb-hint">PowerPoint export is off by default. These choices ask for outputs in Manus; they do not generate them here.</p></fieldset>
            <fieldset className="bb-field bb-checks"><legend>How should sources be checked?</legend><label><input type="radio" name="verification" checked={data.verification === 'verify'} onChange={() => update('verification', 'verify')} /><span><b>Check against authoritative sources</b><small>Research where needed and cite original sources.</small></span></label><label><input type="radio" name="verification" checked={data.verification === 'supplied'} onChange={() => update('verification', 'supplied')} /><span><b>Use only the material I supply</b><small>No browsing; label the production package source-limited.</small></span></label></fieldset>
            <div className="bb-field"><label htmlFor="bb-scope">Jurisdiction or scope <span>optional</span></label><input id="bb-scope" maxLength={300} value={data.scope} placeholder="e.g. internal policy version 3 · general copywriting: not applicable" onChange={event => update('scope', event.target.value)} /><p className="bb-hint">Legal scope must come from the source. General copywriting teaching does not need a legal jurisdiction.</p></div>
            {textField('constraints', 'Anything to keep, avoid or qualify?', 3000, 'Key wording, exclusions, brand guidance or claims needing care…')}
          </section>}
          {step === 3 && <section aria-label="Review and handoff">
            <div className="bb-review-header"><strong>Production request ready</strong><button type="button" onClick={() => goTo(1)}>Edit details</button></div>
            <dl className="bb-summary">{[['Briefing', data.title], ['Audience', data.audience], ['Intended change', data.outcome], ['Occasion', `${data.duration} minutes · ${data.setting}\n${data.brand} · maximum ${data.slideCap} slides`], ['Sources', `${files.length} document(s) · ${parseUrls(data.urls).urls.length} link(s)${data.sourceText.trim() ? ' · pasted text' : ''}\n${data.verification === 'supplied' ? 'Supplied sources only' : 'Authoritative checking requested'}`], ['Outputs', outputNames.join('\n')]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            <details className="bb-request"><summary>Read the actual production request</summary><textarea ref={previewRef} readOnly aria-label="Production request preview" value={request} rows={15} /></details>
            <label className="bb-ack"><input type="checkbox" checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} /><span>I am using non-confidential examples. I understand this page prepares a request, not finished materials.</span></label>
            <div className="bb-handoff"><span className="bb-eyebrow">NEXT: RUN THE WORKFLOW IN MANUS</span><h2>One request.<br /><em>The whole package.</em></h2><p>The ZIP contains your request, selected originals, LifeWork context, source provenance and the Client Briefing / Copywriting / Nancy / Garr working resources.</p><p>Unzip it and attach its contents to this task or a new task inside your LifeWork Manus Project. Ask Manus to run the request. Review the outputs before use.</p><button type="button" className="bb-button bb-light" disabled={!acknowledged || busy} onClick={() => void downloadBundle()}>{busy ? 'Preparing local download…' : 'Download handoff ZIP'}<span aria-hidden="true">↓</span></button><div className="bb-secondary-actions"><button type="button" disabled={!acknowledged || busy} onClick={() => void copyRequest()}>Copy request</button><button type="button" disabled={!acknowledged || busy} onClick={() => { download(`${slug(data.title)}-request.md`, request, 'text/markdown;charset=utf-8'); setToast('Request text downloaded. Use the ZIP for the supporting context and resources.'); }}>Download request .md</button><a href="https://manus.im/app" target="_blank" rel="noopener noreferrer">Open Manus</a></div></div>
            <div className="bb-connection"><strong>Automatic generation is not connected.</strong><p>No task has been started. No presentation has been generated by this page. Team authorisation, private uploads, saved history and paid production are not part of this integration.</p></div>
          </section>}
          {errors.length > 0 && <div role="alert" className="bb-errors">{errors.map((error, index) => <p key={index}>{error}</p>)}</div>}
          <div className="bb-form-footer">{step > 0 && <button type="button" className="bb-button bb-back" onClick={() => goTo(step - 1)}>← Back</button>}<span>Step {step + 1} of 4</span>{step < 3 && <button type="submit" className="bb-button bb-primary">{['Next: your audience', 'Next: the delivery', 'Review my request'][step]} →</button>}</div>
        </form>
      </div>
      <aside className="bb-package" aria-label="Expected production package"><span className="bb-eyebrow">THE PRODUCTION WORKFLOW</span><h2>More than<br /><em>a slide deck.</em></h2><p>Ask for the support materials you need. The complete package is selected by default.</p><ol>{[['The presentation', 'An actual native Slides deck, concise and audience-led.'], ['Speaker notes', 'Embedded on each slide, when selected.'], ['A reference handout', 'Cited detail in your selected Markdown/PDF formats.'], ['A delivery run sheet', 'Timings, exercise, debrief and a no-projector fallback.']].map(([label, detail], index) => <li key={label}><span>0{index + 1}</span><div><b>{label}</b><p>{detail}</p></div></li>)}</ol><div className="bb-method"><span className="bb-eyebrow">THE APPROACH</span><p>Source → Nancy → Garr<br />→ Production → Review</p></div><p className="bb-hint">Copywriting resources support reader and offer decisions. All outputs are drafts for review; preparation is not approval to publish.</p></aside>
    </main>
    <footer className="bb-footer"><span>LifeWork · tools for thoughtful practice</span><span>No automatic saving · no background generation</span></footer>
    <dialog ref={helpRef} aria-labelledby="bb-help-title"><button type="button" className="bb-dialog-close" aria-label="Close guide" onClick={() => helpRef.current?.close()}>×</button><span className="bb-eyebrow">FROM SOURCE TO BRIEFING</span><h2 id="bb-help-title">How this <em>works.</em></h2><p>This Preview builds a complete request. Production happens manually in the existing LifeWork Manus Project.</p><ol><li>Add your source. Files are selected and packaged, not analysed.</li><li>Name the actual presentation audience and intended change.</li><li>Set the time, outputs, style and evidence policy.</li><li>Download the ZIP, keep its folders intact, and ask Manus to run the request.</li></ol><p>Client Briefing governs the deck and support materials. Copywriting resources guide reader/offer decisions. Nancy shapes the journey; Garr simplifies it. Actual deck creation uses the receiving task’s current Slides tools.</p><p>The working resources are not installed skills. No team login, confidential storage, automatic task creation or paid generation is connected. Use non-confidential examples only.</p></dialog>
    <dialog ref={resetRef} aria-labelledby="bb-reset-title"><h2 id="bb-reset-title">{resetAction === 'example' ? 'Load the example?' : 'Start afresh?'}</h2><p>This replaces your current form and selected files. Nothing has been automatically saved.</p><div className="bb-dialog-actions"><button type="button" className="bb-button bb-back" onClick={() => resetRef.current?.close()}>Keep working</button><button type="button" className="bb-button bb-primary" onClick={confirmReset}>{resetAction === 'example' ? 'Load example' : 'Clear request'}</button></div></dialog>
    {toast && <div className="bb-toast" role="status" aria-live="polite">{toast}</div>}
  </div>;
}
