// @vitest-environment jsdom
import React from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BriefingBuilder from '@/pages/BriefingBuilder';
const state = vi.hoisted(() => ({ prepare: vi.fn(), clipboard: vi.fn() }));
vi.mock('@/features/briefing-builder/handoff', async importOriginal => {
  const original = await importOriginal<typeof import('@/features/briefing-builder/handoff')>();
  return { ...original, prepareHandoff: state.prepare };
});
function next() { fireEvent.click(screen.getByRole('button', { name: /Next:|Review my request/ })); }
function example() { fireEvent.click(screen.getByRole('button', { name: 'Try the LifeWork example' })); }
function review() { example(); next(); next(); next(); }
function acknowledge() { fireEvent.click(screen.getByRole('checkbox', { name: /I am using non-confidential/ })); }
beforeEach(() => {
  state.prepare.mockReset().mockResolvedValue(new Uint8Array([1,2,3])); state.clipboard.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: state.clipboard } });
  URL.createObjectURL = vi.fn(() => 'blob:synthetic'); URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('No network expected'); }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('Briefing Builder Preview UI', () => {
  it('opens with real LifeWork wordmark, source step and honest Preview/manual status', () => {
    render(<BriefingBuilder />);
    expect(screen.getByRole('link', { name: 'Lifework home' })).toHaveAttribute('href', '/');
    expect(screen.getByText('Unpublished Preview.')).toBeInTheDocument();
    expect(screen.getByText(/No team access control is connected/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Your source/ })).toHaveAttribute('aria-current', 'step');
    expect(screen.queryByText(/Generating your presentation/)).not.toBeInTheDocument();
  });
  it('blocks missing sources and missing audience information rather than producing a false ready request', () => {
    render(<BriefingBuilder />); next(); expect(screen.getByRole('alert')).toHaveTextContent('Add a document');
    fireEvent.click(screen.getByRole('tab', { name: 'Paste text' }));
    fireEvent.change(screen.getByLabelText('Source text'), { target: { value: 'Some supplied source.' } }); next(); next();
    expect(screen.getByRole('alert')).toHaveTextContent('working title');
    expect(screen.queryByText('Production request ready')).not.toBeInTheDocument();
  });
  it('walks the complete example flow and keeps actual audience distinct from toolkit users', () => {
    render(<BriefingBuilder />); review();
    expect(screen.getByText('Production request ready')).toBeInTheDocument();
    expect((screen.getByRole('textbox', { name: 'Production request preview' }) as HTMLTextAreaElement).value).toContain('Potential LifeWork coaches');
    expect(screen.getByText('Automatic generation is not connected.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download handoff ZIP' })).toBeDisabled();
    expect(state.prepare).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();
  });
  it('carries changed duration, slide limit and export selection into review', () => {
    render(<BriefingBuilder />); example(); next(); next();
    fireEvent.click(screen.getByRole('radio', { name: '30 minutes' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Maximum slides' }), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Downloadable PowerPoint file (.pptx)' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Reference handout · PDF' })); next();
    const preview = screen.getByRole('textbox', { name: 'Production request preview' }) as HTMLTextAreaElement;
    expect(preview.value).toContain('no more than 8 slides');
    expect(preview.value).toContain('editable .pptx export is explicitly requested');
    expect(preview.value).toContain('1800 seconds');
    expect(screen.getByText(/30 minutes · Live in a room/)).toBeInTheDocument();
  });
  it('blocks links-only sources when supplied-only checking is selected', () => {
    render(<BriefingBuilder />);
    fireEvent.change(screen.getByLabelText(/Source links/), { target: { value: 'https://example.com/page' } }); next();
    fireEvent.change(screen.getByLabelText(/Working title/), { target: { value: 'Workshop' } });
    fireEvent.change(screen.getByLabelText(/Who will be/), { target: { value: 'Coaches' } });
    fireEvent.change(screen.getByLabelText(/What should/), { target: { value: 'Ask a better question' } }); next();
    fireEvent.click(screen.getByRole('radio', { name: /Use only the material/ })); next();
    expect(screen.getByRole('alert')).toHaveTextContent('Links alone');
  });
  it('selects and removes files locally, reports rejected types and keeps long names readable', () => {
    render(<BriefingBuilder />);
    const input = document.getElementById('bb-source-input')!;
    const filename = `${'long'.repeat(30)}.pdf`;
    fireEvent.change(input, { target: { files: [new File(['source'], filename), new File(['bad'], 'run.exe')] } });
    expect(screen.getByRole('list', { name: 'Selected files' })).toHaveTextContent(filename);
    expect(screen.getByRole('alert')).toHaveTextContent('run.exe');
    fireEvent.click(screen.getByRole('button', { name: `Remove ${filename}` }));
    expect(screen.getByRole('list', { name: 'Selected files' })).not.toHaveTextContent(filename);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('offers keyboard source tabs and retains pasted evidence between stages', () => {
    render(<BriefingBuilder />);
    const filesTab = screen.getByRole('tab', { name: 'Add documents' }); filesTab.focus();
    fireEvent.keyDown(filesTab, { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Paste text' })).toHaveFocus();
    fireEvent.change(screen.getByLabelText('Source text'), { target: { value: '<script>literal evidence</script>' } }); next();
    fireEvent.click(screen.getByRole('button', { name: '← Back' }));
    expect(screen.getByLabelText('Source text')).toHaveValue('<script>literal evidence</script>');
    expect(document.querySelectorAll('.briefing-builder script')).toHaveLength(0);
  });
  it('requires confirmation before clearing or replacing existing work', () => {
    render(<BriefingBuilder />); example();
    fireEvent.click(screen.getByRole('button', { name: 'Clear this request' }));
    const dialog = screen.getByRole('dialog', { name: 'Start afresh?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep working' }));
    expect(screen.getByLabelText('Source text')).not.toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'Clear this request' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Start afresh?' })).getByRole('button', { name: 'Clear request' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Paste text' }));
    expect(screen.getByLabelText('Source text')).toHaveValue('');
  });
  it('downloads locally once, without automatic task creation', async () => {
    render(<BriefingBuilder />); review(); acknowledge();
    const button = screen.getByRole('button', { name: 'Download handoff ZIP' });
    fireEvent.click(button); fireEvent.click(button);
    await waitFor(() => expect(state.prepare).toHaveBeenCalledTimes(1));
    await screen.findByText(/Handoff ZIP downloaded/);
    expect(URL.createObjectURL).toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();
  });
  it('shows failed ZIP preparation and permits retry without losing the request', async () => {
    state.prepare.mockRejectedValueOnce(new Error('read failed'));
    render(<BriefingBuilder />); review(); acknowledge();
    fireEvent.click(screen.getByRole('button', { name: 'Download handoff ZIP' }));
    await screen.findByRole('alert'); expect(screen.getByRole('alert')).toHaveTextContent('remain in this tab');
    fireEvent.click(screen.getByRole('button', { name: 'Download handoff ZIP' }));
    await screen.findByText(/Handoff ZIP downloaded/); expect(state.prepare).toHaveBeenCalledTimes(2);
  });
  it('provides clipboard fallback by selecting the actual request for manual copying', async () => {
    state.clipboard.mockRejectedValue(new Error('blocked')); render(<BriefingBuilder />); review(); acknowledge();
    fireEvent.click(screen.getByRole('button', { name: 'Copy request' }));
    await screen.findByText(/selected for manual copying/);
    const preview = screen.getByRole('textbox', { name: 'Production request preview' }) as HTMLTextAreaElement;
    expect(preview.closest('details')).toHaveAttribute('open'); expect(preview.selectionEnd).toBe(preview.value.length);
  });
  it('opens a labelled help dialog and restores document metadata on unmount', () => {
    document.title = 'Original title'; const { unmount } = render(<BriefingBuilder />);
    fireEvent.click(screen.getByRole('button', { name: 'How this works' }));
    expect(screen.getByRole('dialog', { name: 'How this works.' })).toBeInTheDocument();
    expect(document.querySelector('meta[name=robots]')).toHaveAttribute('content', 'noindex,nofollow,noarchive');
    unmount(); expect(document.title).toBe('Original title'); expect(document.querySelector('meta[name=robots]')).toBeNull();
  });
});
