import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const root = process.env.PREVIEW_ROOT || 'http://127.0.0.1:3000';
const out = '/home/ubuntu/briefing-checks'; await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
const checks = [];
try {
  for (const [name, width, height] of [['desktop', 1280, 900], ['mobile', 390, 844]]) {
    const context = await browser.newContext({ viewport: { width, height }, acceptDownloads: true });
    const page = await context.newPage(), failures = [], sourcesRequested = [];
    page.on('pageerror', error => failures.push(error.message));
    page.on('request', request => {
      const body = request.postData() || '';
      const existingTelemetry = request.url().includes('manus-analytics.com/api/send') || request.url().includes('/__manus__/logs');
      const containsSource = body.includes('Original bytes: ABC') || body.includes('LifeWork starts with unbounded memories');
      if (request.url().includes('example.org/must-not-be-fetched') || containsSource || (request.method() === 'POST' && !existingTelemetry)) sourcesRequested.push(request.url());
    });
    // Fictional/null API responses: no real client/testimonial data is accessed.
    await page.route('**/api/trpc/**', route => {
      const methods = new URL(route.request().url()).pathname.split('/api/trpc/')[1].split(',');
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(methods.map(method => ({ result: { data: { json: method.includes('auth') ? null : [] } } }))) });
    });
    await page.goto(`${root}/briefing-builder`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: /Start with what/ }).waitFor();
    assert.equal(await page.locator('html').evaluate(el => el.scrollWidth <= innerWidth), true, `${name}: source horizontal overflow`);
    assert.match(await page.title(), /Briefing Builder/);
    await page.screenshot({ path: `${out}/${name}-source.png`, fullPage: true });
    await page.getByRole('button', { name: 'Next: your audience' }).click();
    assert.match(await page.getByRole('alert').innerText(), /Add a document/);
    await page.getByRole('button', { name: 'Try the LifeWork example' }).click();
    await page.getByRole('tab', { name: 'Add documents' }).click();
    await page.locator('#bb-source-input').setInputFiles({ name: 'résumé.md', mimeType: 'text/markdown', buffer: Buffer.from('Synthetic non-confidential source\nOriginal bytes: ABC\n') });
    await page.getByLabel('Source links').fill('https://example.org/must-not-be-fetched');
    await page.getByRole('button', { name: 'Next: your audience' }).click();
    await page.getByRole('button', { name: 'Next: the delivery' }).click();
    await page.getByRole('radio', { name: '30 minutes' }).check();
    await page.getByRole('spinbutton', { name: 'Maximum slides' }).fill('9');
    assert.equal(await page.getByRole('checkbox', { name: 'Downloadable PowerPoint file (.pptx)' }).isChecked(), false);
    await page.getByRole('button', { name: 'Review my request' }).click();
    await page.getByText('Read the actual production request', { exact: true }).click();
    const preview = await page.getByRole('textbox', { name: 'Production request preview' }).inputValue();
    assert.match(preview, /no more than 9 slides/); assert.match(preview, /1800 seconds/); assert.match(preview, /before life-history pattern analysis/);
    assert.equal(await page.getByRole('button', { name: 'Download handoff ZIP' }).isDisabled(), true);
    await page.getByRole('checkbox', { name: /I am using non-confidential/ }).check();
    assert.equal(await page.locator('html').evaluate(el => el.scrollWidth <= innerWidth), true, `${name}: review horizontal overflow`);
    await page.screenshot({ path: `${out}/${name}-review.png`, fullPage: true });
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download handoff ZIP' }).click();
    const download = await downloadPromise; await download.saveAs(`${out}/${name}-handoff.zip`);
    await page.getByRole('status').filter({ hasText: 'Handoff ZIP downloaded' }).waitFor();
    assert.deepEqual(failures, [], `${name}: browser errors`); assert.deepEqual(sourcesRequested, [], `${name}: source upload or link fetch`);
    checks.push({ viewport: name, width, sourceAndReviewNoOverflow: true, validation: true, realZipDownloaded: true, sourceNetworkRequests: sourcesRequested.length, browserErrors: failures });
    await context.close(); console.log(`${name}: four-step flow, validation and local ZIP download passed`);
  }
  // Check the trailing-slash route and unchanged route response handling.
  const page = await browser.newPage();
  for (const path of ['/briefing-builder/', '/', '/coaches', '/webinar', '/share-your-experience', '/preview/interview']) {
    const response = await page.request.get(`${root}${path}`); assert.equal(response.status(), 200, path);
  }
  await writeFile(`${out}/browser-results.json`, JSON.stringify({ checks, routesResponded: true }, null, 2));
} finally { await browser.close(); }
