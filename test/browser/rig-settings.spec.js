import { readFileSync } from 'node:fs';
import { expect, test } from './runner.js';
import { installFixture, port } from './fixture.js';

const { $defs } = JSON.parse(readFileSync(new URL('../../contracts/repeater-management.schema.json', import.meta.url), 'utf8'));
const { radio, scanList, memory, memoryOffset, memoryCtcss } = $defs;
const link = href => ({ href });
const object = properties => ({ type: 'object', properties });

async function rigFixture(page, fixedModel = false) {
  const api = '/api/v1/';
  const site = api + 'configuration/site/';
  const openapi = api + 'openapi.json';
  const paths = {};
  const siteLinks = {};
  const portCollection = api + 'configuration/ports/';
  const portPath = portCollection + port + '/';
  const owner = fixedModel ? portPath : site;
  const links = fixedModel ? {} : siteLinks;
  const options = api + 'rig-control/options/';
  const resources = {
    [api]: { _links: { 'rpt:site': link(site), describedby: link(openapi),
      ...(fixedModel && { 'rpt:ports': link(portCollection), 'rpt:rig-control-options': link(options) }),
    } },
    [openapi]: { paths },
    [site]: { configuration: { name: 'Repeater' }, _links: siteLinks },
    ...(fixedModel && {
      [portCollection]: { _links: { item: [link(portPath)] } },
      [portPath]: { id: port, configuration: { name: 'SA818 port' }, _links: links },
      [options]: { backends: { hamlib: { model_capabilities: {
        RIG_MODEL_SA818U: { frequency: true, mode: false, modes: ['FM'], offset: true,
          ctcss_encode: true, ctcss_decode: true, power: false, scan: false, ptt: false },
      } } } },
    }),
  };
  const timing = { status_snapshot_interval_ms: 50, tune_duration_ms: 500,
    scan_fast_ms: 60, scan_medium_ms: 120, scan_slow_ms: 300 };
  const entries = [146.52, 446].map(frequency => ({
    frequency, mode: 'FM', offset: { enabled: false, direction: 'plus', frequency: 0 },
    tx_ctcss: { enabled: false, frequency: 100 }, rx_ctcss: { enabled: false, frequency: 100 },
  }));
  const sections = {
    ...(fixedModel && { control: [radio.properties.control, { enabled: true, backend: 'hamlib',
      hamlib: { model: 'RIG_MODEL_SA818U', device: '/dev/ttyUSB0' },
    }] }),
    limits: [radio.properties.limits, {
      rx_ranges_mhz: [[144, 148]], tx_ranges_mhz: [], ...(fixedModel && { modes: ['FM', 'USB'] }),
    }],
    radio: [radio, { offset_magnitude_mhz: 0.6, startup_memory: 1, timing }],
    power: [radio.properties.power, { max_w: 25 }],
    memories: [object({ entries: radio.properties.memories }), { entries }],
    'scan-lists': [radio.properties.scan_lists, { local: { selector: 1, members: [1] } }],
  };
  for (const [key, [schema, config]] of Object.entries(sections)) {
    const target = owner + key + '/';
    const profile = api + 'profiles/' + key + '/';
    const schemaPath = api + 'schemas/' + key + '/';
    const effectivePath = target.replace('/configuration/', '/effective/');
    const meta = { configuration_revision: 'rig-initial' };
    links['rpt:' + key] = link(target);
    paths[target] = { get: {}, patch: {
      parameters: [{ in: 'header', name: 'If-Match', required: true }],
      requestBody: { content: { 'application/json-patch+json': { schema: { type: 'array' } } } },
    } };
    resources[target] = { configuration: config, meta,
      _links: { self: link(target), profile: link(profile), 'rpt:effective': link(effectivePath) } };
    resources[profile] = { profile: key, _links: { describedby: link(schemaPath) } };
    resources[schemaPath] = { ...object({ configuration: schema }), $defs: { scanList, memory, memoryOffset, memoryCtcss,
      frequencyRangeMHz: $defs.frequencyRangeMHz } };
    resources[effectivePath] = { effective: config, meta };
  }
  await installFixture(page, { resources });
  const calls = [];
  for (const key of ['radio', 'power', 'memories', 'scan-lists']) {
    const target = owner + key + '/';
    await page.route('**' + target, route => {
      if (route.request().method() === 'PATCH') {
        const patch = route.request().postDataJSON();
        calls.push({ key, patch });
        const settings = resources[target].configuration;
        for (const { op, path, value } of patch) {
          const tokens = path.split('/').slice(2);
          const owner = tokens.slice(0, -1).reduce((parent, key) => parent[key], settings);
          const token = tokens.at(-1);
          if (op === 'remove') owner.splice(Number(token), 1);
          else owner[token] = value;
        }
        return route.fulfill({ status: 202, json: { desired_revision: 'rig-initial' } });
      }
      return route.fulfill({ headers: { ETag: '"' + key + '-draft"' }, json: resources[target] });
    });
  }
  return calls;
}

const disclosure = (panel, title) => panel.locator('details:has(> summary:text-is("' + title + '"))');

test('Rig Settings, Memories and Scanning group the advertised settings without leaking sibling fields', async ({ page }) => {
  const calls = await rigFixture(page);
  await page.goto('/?view=configuration&task=power');
  const panel = page.getByRole('main').locator('.workspace-page');
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: /Rig Settings$/ })).toBeVisible();
  const groups = panel.locator('details > summary:visible');
  await expect(groups).toHaveText(['Frequency and mode limits', 'Offset and Timing', 'Transmit power']);
  await expect(disclosure(panel, 'Frequency and mode limits')).toHaveJSProperty('open', true);
  for (const title of ['Offset and Timing', 'Transmit power']) {
    const section = disclosure(panel, title);
    await expect(section).toHaveJSProperty('open', false);
    await section.locator('summary').press('Enter');
    await expect(section).toHaveJSProperty('open', true);
  }
  await expect(panel.getByRole('spinbutton', { name: 'Startup memory' })).toHaveCount(0);
  await expect(panel.getByRole('spinbutton', { name: 'Scan fast (ms)' })).toHaveCount(0);
  await panel.getByRole('spinbutton', { name: 'Offset magnitude (MHz)' }).fill('0.7');
  const power = disclosure(panel, 'Transmit power');
  await power.getByRole('spinbutton', { name: 'Max (W)', exact: true }).fill('30');
  const save = panel.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toHaveCount(1);
  await save.click();
  await expect.poll(() => calls).toEqual([
    { key: 'power', patch: [{ op: 'replace', path: '/configuration/max_w', value: 30 }] },
    { key: 'radio', patch: [{ op: 'replace', path: '/configuration/offset_magnitude_mhz', value: 0.7 }] },
  ]);

  await page.goto('/?view=configuration&task=memories');
  await expect(panel.locator('details > summary:visible')).toHaveText(['Memories', 'Memory Settings']);
  const memories = disclosure(panel, 'Memories');
  for (const name of ['Settings', 'Configuration', 'Entries']) {
    await expect(memories.getByRole('group', { name, exact: true })).toHaveCount(0);
  }
  const table = memories.getByRole('table', { name: 'Memories', exact: true });
  await expect(table.getByRole('columnheader')).toHaveText([
    'Memory', 'Frequency (MHz)', 'Operating mode', 'Offset (MHz)', 'Actions',
  ]);
  const frequencies = table.locator('tbody tr td:first-of-type');
  await expect(frequencies).toHaveText(['146.52', '446']);
  const actions = number => table.getByRole('row').nth(number).getByRole('button', { name: /^Actions for/ });
  await actions(2).press('Enter');
  await table.getByRole('menuitem', { name: 'Move up', exact: true }).press('Enter');
  await expect(frequencies).toHaveText(['446', '146.52']);
  await expect(actions(1)).toBeFocused();
  expect(calls.at(-1)).toEqual({ key: 'memories', patch: [
    { op: 'replace', path: '/configuration/entries/0/frequency', value: 446 },
    { op: 'replace', path: '/configuration/entries/1/frequency', value: 146.52 },
  ] });

  const add = memories.getByRole('button', { name: 'Add memory', exact: true });
  await add.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleName('Add memory');
  await dialog.getByRole('spinbutton', { name: 'Memory frequency (MHz)', exact: true }).fill('444.5');
  await dialog.getByRole('button', { name: 'Save', exact: true }).press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(frequencies).toHaveText(['446', '146.52', '444.5']);
  await expect(add).toBeFocused();

  await actions(3).press('Enter');
  await table.getByRole('menuitem', { name: 'Edit', exact: true }).press('Enter');
  await dialog.getByRole('spinbutton', { name: 'Memory frequency (MHz)', exact: true }).fill('445.5');
  await dialog.getByRole('button', { name: 'Discard', exact: true }).press('Enter');
  await expect(frequencies).toHaveText(['446', '146.52', '444.5']);
  await expect(actions(3)).toBeFocused();
  expect(calls).toHaveLength(4);

  await actions(3).press('Enter');
  await table.getByRole('menuitem', { name: 'Remove', exact: true }).press('Enter');
  await dialog.getByRole('button', { name: 'Remove', exact: true }).press('Enter');
  await expect(frequencies).toHaveText(['446', '146.52']);
  expect(calls.at(-1)).toEqual({ key: 'memories', patch: [
    { op: 'remove', path: '/configuration/entries/2' },
  ] });
  await disclosure(panel, 'Memory Settings').locator('summary').press('Enter');
  await expect(panel.getByRole('spinbutton', { name: 'Startup memory' })).toHaveValue('1');
  await expect(panel.getByRole('spinbutton', { name: 'Offset magnitude (MHz)' })).toHaveCount(0);
  await expect(panel.getByRole('spinbutton', { name: 'Scan fast (ms)' })).toHaveCount(0);

  await page.goto('/?view=configuration&task=scanning');
  await expect(panel.locator('details > summary:visible')).toHaveText(['Scan lists', 'Scan Speed']);
  const lists = disclosure(panel, 'Scan lists');
  for (const name of ['Settings', 'Configuration']) {
    await expect(lists.getByRole('group', { name, exact: true })).toHaveCount(0);
  }
  const scanTable = lists.getByRole('table', { name: 'Scan Lists', exact: true });
  await expect(scanTable.getByRole('rowheader', { name: 'local', exact: true })).toBeVisible();
  await expect(lists.getByRole('button', { name: 'Add scan list', exact: true })).toBeVisible();
  const speed = disclosure(panel, 'Scan Speed');
  await expect(speed).toHaveJSProperty('open', false);
  await speed.locator('summary').press('Enter');
  await expect(panel.getByRole('spinbutton', { name: 'Scan fast (ms)' })).toHaveValue('60');
  await expect(panel.getByRole('spinbutton', { name: 'Scan medium (ms)' })).toHaveValue('120');
  await expect(panel.getByRole('spinbutton', { name: 'Scan slow (ms)' })).toHaveValue('300');
  await expect(panel.getByRole('spinbutton', { name: 'Startup memory' })).toHaveCount(0);
});

test('a fixed FM rig keeps programmable frequency and tones and hides unsupported settings', async ({ page }) => {
  const calls = await rigFixture(page, true);
  const query = task => '/?view=configuration&task=' + task + '&port=' + port;
  const panel = page.getByRole('main').locator('.workspace-page');
  await page.goto(query('rig-settings'));
  const frequency = disclosure(panel, 'Frequency limits');
  await expect(frequency.getByText('RX ranges (MHz)', { exact: true })).toBeVisible();
  await expect(panel.getByText('Modes', { exact: true })).toHaveCount(0);
  await expect(disclosure(panel, 'Transmit power')).toHaveCount(0);
  await disclosure(panel, 'Offset and Timing').locator('summary').press('Enter');
  await expect(panel.getByRole('spinbutton', { name: 'Offset magnitude (MHz)' })).toHaveValue('0.6');

  await page.goto(query('memories'));
  await panel.getByRole('button', { name: 'Add memory', exact: true }).press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Add memory', exact: true });
  await expect(dialog.getByRole('combobox', { name: 'Operating mode', exact: true })).toHaveCount(0);
  await expect(dialog.getByRole('group', { name: 'Transmit CTCSS', exact: true })).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'Receive CTCSS', exact: true })).toBeVisible();
  await dialog.getByRole('spinbutton', { name: 'Memory frequency (MHz)', exact: true }).fill('445.975');
  await dialog.getByRole('button', { name: 'Save', exact: true }).press('Enter');
  await expect(dialog).toHaveCount(0);
  expect(calls.at(-1)).toEqual({
    key: 'memories',
    patch: [{ op: 'add', path: '/configuration/entries/2', value: {
      frequency: 445.975, mode: 'FM', offset: { enabled: false, direction: 'plus', frequency: 0 },
      tx_ctcss: { enabled: false, frequency: 100 }, rx_ctcss: { enabled: false, frequency: 100 },
    } }],
  });

  await page.goto(query('scanning'));
  await expect(panel.getByText('This rig does not support scanning.', { exact: true })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Add scan list', exact: true })).toHaveCount(0);
  await expect(disclosure(panel, 'Scan Speed')).toHaveCount(0);
});
