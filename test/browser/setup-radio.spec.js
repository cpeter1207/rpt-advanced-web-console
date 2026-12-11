import { expect, test } from './runner.js';
import { installFixture } from './fixture.js';

const api = '/api/v1';
const commissioning = api + '/commissioning/';
const session = commissioning + 'fixture-session/';
const ports = api + '/configuration/ports/';
const site = api + '/configuration/site/';
const changes = api + '/changes/';
const health = api + '/health/';
const portId = 'b6f44841-6d3c-47a6-9edd-e5d7ac956b2e';
const port = ports + portId + '/';
const protocols = port + 'protocols/';
const phone = protocols + 'phone-patch/';
const link = href => ({ href });
const post = { requestBody: { content: { 'application/json': { schema: { type: 'object' } } } } };

const radio = {
  id: 'usb1', label: 'USB radio interface', serial: '1234', available: true,
  audio: { playback_channels: 2 },
  capabilities: { capture_gain: true, tx_a_gain: true, tx_b_gain: true, cos: true, ptt: true,
    dsp_squelch: true, dsp_ctcss: true, dcs: true }, control_pins: ['gpio1', 'gpio2'],
};

async function installCommissioning(page, { interfaces = () => [radio], multiport = true, siteModeWritable = true, malformedSave = false, phonePatch = false,
  isActive = () => true, refuseStop = () => false, noiseState = () => 'passed', conflict } = {}) {
  const writes = [];
  let state = { save_state: 'idle', settings: { multiport, tone_output: 'shared', capture_gain: 500, tx_a_gain: 500, tx_b_gain: 500 },
    interface: radio, observations: {}, lease_seconds: 60,
    _links: { self: link(session) } };
  let revision = 1;
  const etag = () => '"session-' + revision + '"';
  const phoneSchema = { type: 'object', title: 'phone-patch', required: ['configuration'], properties: {
    configuration: { type: 'object', properties: {
      provider: { type: 'object', properties: { server: { type: 'string' }, username: { type: 'string' },
        port: { type: 'integer', minimum: 1, maximum: 65535 }, protocol: { type: 'string', enum: ['sip'] } } },
      credentials: { type: 'object', properties: { password: { type: 'string', writeOnly: true } } },
    } },
  } };
  await installFixture(page, { resources: {
    [api + '/']: { _links: { 'rpt:site': link(site), 'rpt:ports': link(ports),
      'rpt:commissioning': link(commissioning), describedby: link(api + '/openapi.json'),
      ...(conflict && { 'rpt:health': link(health) }) } },
    [site]: { configuration: { name: 'Radio site', multiport }, _links: {} },
    [ports]: { configuration: { members: [] }, _links: { self: link(ports), item: [] } },
    [api + '/openapi.json']: { servers: [{ url: api }], paths: {
      '/commissioning/': { get: {}, post }, '/commissioning/{session}/': { get: {}, post, delete: {} },
      ...(phonePatch && { '/configuration/ports/{port}/protocols/phone-patch/': { get: {}, post: { requestBody: {
        content: { 'application/hal+json': { schema: phoneSchema } },
      } } } }),
    } },
    ...(phonePatch && { [protocols]: { _links: { 'rpt:phone-patch': link(phone) } } }),
    ...(conflict && { [health]: { status: { historical_activation: conflict.activation } } }),
  } });
  await page.route('**' + ports + '**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === ports) return route.fulfill({ json: {
      configuration: { members: state.saved ? [portId] : [] }, _links: { self: link(ports), item: state.saved ? [link(port)] : [] },
    } });
    if (path === port && state.saved) return route.fulfill({ json: {
      id: portId, key: 'fixture-port', configuration: { name: state.settings.name, callsign: state.settings.callsign, enabled: true },
      _links: { self: link(port), ...(phonePatch && { 'rpt:protocols': link(protocols) }) },
    } });
    return route.fallback();
  });
  if (phonePatch) await page.route('**' + phone, route => {
    const request = route.request();
    const headers = { ETag: '"phone-account-1"' };
    if (request.method() === 'GET') return route.fulfill({ headers, json: { configuration: { members: [] }, _links: { item: [] } } });
    expect(request.headers()['if-match']).toBe(headers.ETag);
    writes.push({ method: request.method(), path: phone, body: request.postDataJSON() });
    return route.fulfill({ status: 201, json: { _links: {} } });
  });
  await page.route('**' + site, route => route.fulfill({ json: {
    configuration: { name: 'Radio site', multiport: state.saved ? state.settings.multiport : multiport }, _links: {},
  } }));
  await page.route('**' + changes, route => route.fulfill({ json: { status: {
    desired_revision: 'test-2', active_revision: isActive() ? 'test-2' : 'test-1',
    historical_activation: isActive() ? 'confirmed' : 'pending', storage: 'ready',
  } } }));
  await page.route('**' + commissioning + '**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    if (method === 'GET') {
      if (state.result?.kind === 'noise') state.result = { ...state.result, state: noiseState() };
      return route.fulfill({ headers: { ETag: etag() },
        json: url.pathname === commissioning ? { interfaces: interfaces(), multiport, site_mode_writable: siteModeWritable,
          _links: { self: link(commissioning) } } : state });
    }
    const body = request.postDataJSON();
    writes.push({ method, body });
    const expected = url.pathname === commissioning ? undefined : etag();
    if (request.headers()['if-match'] !== expected) return route.fulfill({ status: 412, json: { error: 'precondition_failed' } });
    const action = url.pathname === commissioning ? 'acquire' : body?.action;
    if (conflict && conflict.action === action) return route.fulfill({ status: 409, json: { error: 'conflict' } });
    if (body?.action !== 'keepalive') revision++;
    if (method === 'DELETE') return route.fulfill({ status: 204 });
    if (url.pathname === commissioning) {
      state.interface = interfaces().find(device => device.id === body.interface_id) ?? radio;
      return route.fulfill({ status: 201, headers: { Location: session, ETag: etag() }, json: state });
    }
    if (body.action === 'settings') state = { ...state, settings: { ...state.settings, ...body.settings } };
    if (body.action === 'measure') {
      state = { ...state, result: { kind: body.kind, state: body.kind === 'noise' ? noiseState() : 'passed',
        ...(body.kind === 'dtmf' && { received: ['1', 'A', 'D', '*'] }) } };
      if (body.kind === 'squelch') state.settings = { ...state.settings, cos_source: 'dsp', deemphasis: true };
      if (body.kind === 'voice') state.observations = { ...state.observations,
        voice_lufs: -23, voice_rms_dbfs: -24, voice_peak_dbfs: -10.5 };
      if (body.kind === 'ctcss') state.observations = { ...state.observations, ctcss_detected: true, ctcss_decoder_peak_codes: 2400 };
    }
    if (body.action === 'test') state = { ...state, observations: { ...state.observations, ptt_requested: true, physical_ptt: true } };
    if (body.action === 'stop') state = { ...state, observations: { ...state.observations, ptt_requested: false, physical_ptt: refuseStop() } };
    if (body.action === 'save') {
      const saved = { created: portId, location: port, desired_revision: 'test-2',
        _links: { self: link(port), 'rpt:changes': link(changes) } };
      state = { ...state, save_state: 'saved', saved };
      if (malformedSave) return route.fulfill({ status: 201, contentType: 'application/hal+json', body: '{' });
      return route.fulfill({ status: 201, headers: { Location: port }, json: saved });
    }
    return route.fulfill({ headers: { ETag: etag() }, json: state });
  });
  await page.goto('/');
  await page.getByRole('button', { name: multiport ? 'Add Port' : 'Set Up Port', exact: true }).click();
  return { dialog: page.getByRole('dialog'), writes };
}

test('commissioning chooses single port for one available interface and stops the test before moving on', async ({ page }) => {
  const { dialog, writes } = await installCommissioning(page, { interfaces: () => [radio,
    { ...radio, id: 'claimed', label: 'Already assigned', available: false }] });
  await expect(dialog.getByRole('heading', { name: 'Choose and test a radio interface' })).toBeFocused();
  await expect(dialog.getByRole('option', { name: 'Already assigned' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Test interface', exact: true }).click();
  await expect.poll(() => writes.filter(({ method }) => method === 'POST').map(({ body }) => body)).toContainEqual({ interface_id: 'usb1' });
  await dialog.getByRole('button', { name: 'Test transmit reference', exact: true }).click();
  await expect(dialog.getByText('PTT requested')).toBeVisible();
  await expect(dialog.getByText('Physical PTT feedback')).toBeVisible();
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Configure the port' })).toBeFocused();
  const actions = writes.map(({ body }) => body?.action);
  expect(actions.indexOf('test')).toBeGreaterThan(-1);
  expect(actions.indexOf('stop')).toBeGreaterThan(actions.indexOf('test'));
});

test('commissioning rescans a new site with no discovered radio and shows separate port count choices', async ({ page }) => {
  let discovered = [];
  const { dialog } = await installCommissioning(page, { interfaces: () => discovered });
  await expect(dialog.getByRole('heading', { name: 'Port setup', exact: true })).toBeFocused();
  await dialog.getByRole('radio', { name: 'Multiple ports', exact: true }).check();
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Choose and test a radio interface' })).toBeFocused();
  await expect(dialog.getByRole('button', { name: 'Choose a device manually' })).toBeVisible();
  discovered = [radio, { ...radio, id: 'usb2', serial: '5678' }];
  await dialog.getByRole('button', { name: 'Check again', exact: true }).click();
  await expect(dialog.getByRole('option', { name: /USB radio interface.*1234/i })).toBeAttached();
  await expect(dialog.getByRole('option', { name: /USB radio interface.*5678/i })).toBeAttached();
  await dialog.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(dialog.getByRole('radio', { name: 'Multiple ports', exact: true })).toBeChecked();
});

test('commissioning preserves the site mode when the operator cannot change it', async ({ page }) => {
  const { dialog, writes } = await installCommissioning(page, { siteModeWritable: false });
  await expect(dialog.getByRole('heading', { name: 'Choose and test a radio interface' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Test interface', exact: true }).click();
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Configure the port' })).toBeFocused();
  expect(writes.some(({ body }) => body?.settings?.multiport !== undefined)).toBe(false);
});

test('commissioning automatically probes DSP squelch once after usable receive noise', async ({ page }) => {
  const { dialog, writes } = await installCommissioning(page);
  await dialog.getByRole('button', { name: 'Test interface', exact: true }).click();
  await expect(dialog.getByText(/key a test radio without voice or tones/i)).toBeVisible();
  await expect(dialog.getByLabel('Apply receive de-emphasis')).toBeChecked();
  expect(writes.filter(({ body }) => body?.action === 'measure').map(({ body }) => body.kind)).toEqual(['noise', 'squelch']);
});

test('commissioning leaves DSP squelch available for a manual check when automatic noise is inconclusive', async ({ page }) => {
  const { dialog, writes } = await installCommissioning(page, { noiseState: () => 'needs_verification' });
  await dialog.getByRole('button', { name: 'Test interface', exact: true }).click();
  await expect(dialog.getByText('Needs verification', { exact: true })).toBeVisible();
  const probes = () => writes.filter(({ body }) => body?.action === 'measure').map(({ body }) => body.kind);
  await expect.poll(probes).toEqual(['noise']);
  await dialog.getByRole('button', { name: 'Check DSP squelch', exact: true }).click();
  await expect(dialog.getByLabel('Apply receive de-emphasis')).toBeChecked();
  expect(probes()).toEqual(['noise', 'squelch']);
});

test('commissioning does not replace a manually selected carrier source after automatic noise', async ({ page }) => {
  let noise = 'running';
  const { dialog, writes } = await installCommissioning(page, { noiseState: () => noise });
  await dialog.getByRole('button', { name: 'Test interface', exact: true }).click();
  await expect(dialog.getByText('Measurement in progress.', { exact: true })).toBeVisible();
  const source = dialog.getByRole('combobox', { name: 'Receive qualifier', exact: true });
  await source.selectOption('hardware');
  await dialog.getByRole('button', { name: 'Apply interface adjustments', exact: true }).click();
  noise = 'passed';
  await expect(dialog.getByText('Verified', { exact: true })).toBeVisible();
  await expect(source).toHaveValue('hardware');
  expect(writes.some(({ body }) => body?.kind === 'squelch')).toBe(false);
});

test('commissioning does not launch automatic DSP squelch over an explicit transmit test', async ({ page }) => {
  let noise = 'running';
  const { dialog, writes } = await installCommissioning(page, { noiseState: () => noise });
  await dialog.getByRole('button', { name: 'Test interface', exact: true }).click();
  await expect(dialog.getByText('Measurement in progress.', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Test transmit reference', exact: true }).click();
  await expect.poll(() => writes.some(({ body }) => body?.signal === 'reference')).toBe(true);
  noise = 'passed';
  await expect(dialog.getByText('Verified', { exact: true })).toBeVisible();
  expect(writes.some(({ body }) => body?.kind === 'squelch')).toBe(false);
});

test('commissioning stages separate tone wiring and tests the other voice DAC', async ({ page }) => {
  const { dialog, writes } = await installCommissioning(page);
  await dialog.getByRole('button', { name: 'Test interface', exact: true }).click();
  const wiring = dialog.getByRole('combobox', { name: 'Transmit audio wiring', exact: true });
  await expect(wiring).toHaveValue('shared');
  await wiring.selectOption('a');
  await expect(dialog.getByRole('slider', { name: /^DAC B output level/ })).toBeVisible();
  await expect(dialog.getByRole('slider', { name: /^DAC A output level/ })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Test transmit reference', exact: true }).click();
  await expect.poll(() => writes.some(({ body }) => body?.signal === 'reference')).toBe(true);
  expect(writes.findIndex(({ body }) => body?.settings?.tone_output === 'a')).toBeGreaterThan(-1);
  expect(writes.findIndex(({ body }) => body?.signal === 'reference'))
    .toBeGreaterThan(writes.findIndex(({ body }) => body?.settings?.tone_output === 'a'));
});

test('commissioning calibrates independent CTCSS and recovers the exact saved port before activation', async ({ page }) => {
  let active = false;
  const { dialog, writes } = await installCommissioning(page, { malformedSave: true, isActive: () => active });
  const next = dialog.getByRole('button', { name: 'Next', exact: true });
  await dialog.getByRole('button', { name: 'Test interface', exact: true }).click();
  await expect(dialog.getByLabel('Apply receive de-emphasis')).toBeChecked();
  await dialog.getByRole('combobox', { name: 'Transmit audio wiring', exact: true }).selectOption('b');
  await expect(dialog.getByRole('slider', { name: /^DAC A output level/ })).toBeVisible();
  await expect(dialog.getByRole('slider', { name: /^DAC B output level/ })).toHaveCount(0);
  await next.click();
  await dialog.getByLabel('Callsign', { exact: true }).fill('N0CALL/R');
  await expect(dialog.getByLabel('Port display name', { exact: true })).toHaveValue('N0CALL/R');
  await dialog.getByLabel('Port display name', { exact: true }).fill('North repeater');
  await dialog.getByLabel('Signaling type').selectOption('ctcss');
  const receive = dialog.getByRole('group', { name: 'Receive signaling', exact: true });
  const transmit = dialog.getByRole('group', { name: 'Transmit signaling', exact: true });
  await receive.getByLabel('Require signaling on receive').check();
  await transmit.getByLabel('Send signaling on transmit').check();
  await receive.getByLabel('CTCSS frequency (Hz)', { exact: true }).fill('100');
  await transmit.getByLabel('CTCSS frequency (Hz)', { exact: true }).fill('123');
  await expect(receive.getByLabel('Receive CTCSS source')).toHaveValue('dsp');
  await next.click();
  const check = dialog.getByRole('button', { name: 'Start check', exact: true });
  await expect(dialog.getByRole('heading', { name: 'Receive voice calibration' })).toBeFocused();
  await check.click();
  await expect(dialog.locator('dd').filter({ hasText: /-23.*LUFS/ })).toBeVisible();
  await next.click();
  await expect(dialog.getByRole('heading', { name: 'DTMF calibration', exact: true })).toBeFocused();
  await check.click();
  await expect(dialog.getByText(/Decoded keys.*1 A D \*/)).toBeVisible();
  await next.click();
  await expect(dialog.getByRole('heading', { name: 'Receive CTCSS calibration' })).toBeFocused();
  await check.click();
  await expect(dialog.getByText('Verified', { exact: true })).toBeVisible();
  await next.click();
  await expect(dialog.getByRole('heading', { name: 'Set transmit signaling level' })).toBeFocused();
  await expect(dialog.getByRole('slider', { name: /^DAC B output level/ })).toBeVisible();
  await expect(dialog.getByRole('slider', { name: /^DAC A output level/ })).toHaveCount(0);
  await expect(dialog.getByRole('spinbutton')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Apply levels', exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Test transmit signaling' }).click();
  await next.click();
  await dialog.getByRole('button', { name: 'Verify transmit', exact: true }).click();
  await dialog.getByRole('checkbox', { name: 'I heard the transmission on the monitoring radio', exact: true }).check();
  await expect(dialog.getByRole('listitem').filter({ hasText: /Controlled transmit.*Verified/ })).toBeVisible();
  await dialog.getByRole('button', { name: 'Verify receive', exact: true }).click();
  await dialog.getByRole('button', { name: 'Save port', exact: true }).click();
  await expect(dialog.getByText('Activation pending.', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Save port', exact: true })).toHaveCount(0);
  active = true;
  await expect(dialog.getByText('Port settings are active.', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Finish', exact: true }).click();
  expect(writes.filter(({ body }) => body?.action === 'save')).toHaveLength(1);
  expect(writes.find(({ body }) => body?.settings?.callsign)?.body.settings).toMatchObject({
    callsign: 'N0CALL/R', name: 'North repeater', rx_ctcss_hz: 100, tx_ctcss_hz: 123, rx_ctcss_source: 'dsp',
  });
});

test('commissioning stays on the current screen until physical PTT is released', async ({ page }) => {
  let held = true;
  const { dialog, writes } = await installCommissioning(page, { refuseStop: () => held });
  await dialog.getByRole('button', { name: 'Test interface', exact: true }).click();
  await dialog.getByRole('button', { name: 'Test push-to-talk', exact: true }).click();
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(dialog.getByText(/controller has not confirmed that PTT released/i)).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Configure the port', exact: true })).toHaveCount(0);
  held = false;
  await dialog.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Configure the port', exact: true })).toBeFocused();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes.at(-1).method).toBe('DELETE');
});

test('commissioning distinguishes a manual device selection from the discovered interface', async ({ page }) => {
  const { dialog, writes } = await installCommissioning(page);
  await dialog.getByRole('button', { name: 'Choose a device manually' }).click();
  await dialog.getByLabel('Controller device identifier', { exact: true }).fill('hw:1,0');
  await dialog.getByRole('button', { name: 'Test interface', exact: true }).click();
  await expect(dialog.getByText(/Active interface.*hw:1,0/)).toBeVisible();
  await expect(dialog.getByRole('combobox', { name: 'Radio interface', exact: true })).toHaveValue('');
  await dialog.getByRole('button', { name: 'Change interface', exact: true }).click();
  await expect(dialog.getByRole('group', { name: 'Manual device selection' })).toBeVisible();
  expect(writes[0]).toEqual({ method: 'POST', body: { manual: { backend: 'alsa', device_identifier: 'hw:1,0' } } });
  expect(writes.some(({ method }) => method === 'DELETE')).toBe(true);
});

test('commissioning skips receive CTCSS calibration for transmit-only DCS', async ({ page }) => {
  const { dialog, writes } = await installCommissioning(page);
  const next = dialog.getByRole('button', { name: 'Next', exact: true });
  await dialog.getByRole('button', { name: 'Test interface', exact: true }).click();
  await next.click();
  await dialog.getByLabel('Callsign', { exact: true }).fill('N0CALL');
  await dialog.getByRole('combobox', { name: 'Radio operation', exact: true }).selectOption('repeater');
  await dialog.getByLabel('Signaling type').selectOption('dcs');
  const transmit = dialog.getByRole('group', { name: 'Transmit signaling', exact: true });
  await transmit.getByLabel('Send signaling on transmit').check();
  await transmit.getByLabel('DCS code', { exact: true }).fill('023');
  await transmit.getByRole('combobox', { name: 'DCS polarity', exact: true }).selectOption('I');
  await next.click();
  await expect(dialog.getByRole('heading', { name: 'Receive voice calibration' })).toBeFocused();
  await next.click();
  await expect(dialog.getByRole('heading', { name: 'DTMF calibration', exact: true })).toBeFocused();
  await next.click();
  await expect(dialog.getByRole('heading', { name: 'Set transmit signaling level' })).toBeFocused();
  expect(writes.find(({ body }) => body?.settings?.tone_family)?.body.settings).toMatchObject({
    mode: 'repeater', tone_family: 'dcs', tx_tone_enabled: true, tx_dcs_code: '023I',
  });
});

test('commissioning opens optional PhonePatch only after the exact new port is active', async ({ page }) => {
  let active = false;
  const { dialog, writes } = await installCommissioning(page, { phonePatch: true, isActive: () => active });
  const next = dialog.getByRole('button', { name: 'Next', exact: true });
  await dialog.getByRole('button', { name: 'Test interface', exact: true }).click();
  await next.click();
  await dialog.getByLabel('Callsign', { exact: true }).fill('N0CALL');
  await next.click();
  await expect(dialog.getByRole('heading', { name: 'Receive voice calibration' })).toBeFocused();
  await next.click();
  await expect(dialog.getByRole('heading', { name: 'DTMF calibration', exact: true })).toBeFocused();
  await next.click();
  await dialog.getByRole('button', { name: 'Save port', exact: true }).click();
  await expect(dialog.getByText('Activation pending.', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'PhonePatch', exact: true })).toHaveCount(0);
  active = true;
  await expect(dialog.getByRole('heading', { name: 'PhonePatch', exact: true })).toBeFocused();
  await dialog.getByLabel('Server', { exact: true }).fill('sip.example.invalid');
  await dialog.getByLabel('Username', { exact: true }).fill('fixture-operator');
  await dialog.getByLabel('Password', { exact: true }).fill('fixture-password');
  await next.click();
  await dialog.getByRole('button', { name: 'Finish', exact: true }).click();
  expect(writes.filter(({ path }) => path === phone)).toHaveLength(1);
  expect(writes.find(({ path }) => path === phone).body.configuration.provider).toMatchObject({
    server: 'sip.example.invalid', username: 'fixture-operator', protocol: 'sip', port: 5060,
  });
});

test('commissioning reports safe recovery when an idle save conflict follows a failed activation', async ({ page }) => {
  const { dialog, writes } = await installCommissioning(page, { conflict: { action: 'save', activation: 'failed' } });
  const next = dialog.getByRole('button', { name: 'Next', exact: true });
  await dialog.getByRole('button', { name: 'Test interface', exact: true }).click();
  await next.click();
  await dialog.getByLabel('Callsign', { exact: true }).fill('N0CALL');
  await next.click();
  await expect(dialog.getByRole('heading', { name: 'Receive voice calibration' })).toBeFocused();
  await next.click();
  await expect(dialog.getByRole('heading', { name: 'DTMF calibration', exact: true })).toBeFocused();
  await next.click();
  const save = dialog.getByRole('button', { name: 'Save port', exact: true });
  await save.click();
  await expect(dialog.getByRole('alert').getByText(/Restore the last working configuration/)).toBeVisible();
  await expect(save).toBeEnabled();
  expect(writes.filter(({ body }) => body?.action === 'save')).toHaveLength(1);
});

for (const { activation, message } of [
  { activation: 'recovery_required', message: /Restore the last working configuration/ },
  { activation: 'confirmed', message: /The controller is busy or the active configuration changed/ },
]) {
  test(`commissioning retains the right initial conflict message with ${activation} activation`, async ({ page }) => {
    const { dialog } = await installCommissioning(page, { conflict: { action: 'acquire', activation } });
    await dialog.getByRole('button', { name: 'Test interface', exact: true }).click();
    await expect(dialog.getByRole('alert').getByText(message)).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Choose and test a radio interface' })).toBeVisible();
  });
}
