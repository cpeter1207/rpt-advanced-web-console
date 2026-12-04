import { expect, test } from './runner.js';
import { installFixture, openNavigationPage, port } from './fixture.js';

test('site AllStarLink codecs preserve the advertised priority and only save codec settings', async ({ page }) => {
  const site = '/api/v1/configuration/site/';
  const resource = site + 'protocol-defaults/allstarlink/';
  const profile = '/api/v1/profiles/allstarlink/';
  const schema = '/api/v1/schemas/allstarlink/';
  const configuration = { iax: { registration_url: 'https://example.org/register/' }, callsign: 'N0CALL' };
  const link = href => ({ href });
  const writes = [];
  await page.setViewportSize({ width: 360, height: 760 });
  await installFixture(page, { resources: {
    ['/api/v1/']: { _links: { 'rpt:site': link(site), 'rpt:ports': link('/api/v1/configuration/ports/'),
      describedby: link('/api/v1/openapi.json') } },
    [site]: { configuration: { name: 'Radio site' }, _links: { 'rpt:allstarlink-codecs': link(resource) } },
    ['/api/v1/openapi.json']: { servers: [{ url: '/api/v1' }], paths: {
      ['/configuration/site/protocol-defaults/allstarlink/']: { get: {}, patch: { requestBody: { content: {
        'application/json-patch+json': { schema: {} },
      } } } },
    } },
    [profile]: { profile: 'allstarlink', _links: { describedby: link(schema) } },
    [schema]: { title: 'allstarlink', type: 'object', $defs: { allstarlinkCodecList: {
      type: 'array', minItems: 1, uniqueItems: true, items: { type: 'string', enum: ['opus', 'g722', 'slin', 'gsm'] },
    } }, properties: { configuration: { type: 'object', properties: {
      callsign: { type: 'string' },
      credentials: { type: 'object', properties: { password: { type: 'string', writeOnly: true } } },
      iax: { type: 'object', properties: { registration_url: { type: 'string' },
        codecs: { $ref: '#/$defs/allstarlinkCodecList', default: ['opus', 'g722', 'slin'] } } },
    } } } },
  } });
  await page.route('**' + resource, async route => {
    if (route.request().method() === 'PATCH') {
      writes.push(route.request().postDataJSON());
      configuration.iax.codecs = ['g722', 'gsm'];
      return route.fulfill({ status: 202, json: {} });
    }
    return route.fulfill({ headers: { ETag: '"codecs-1"' }, json: { configuration, _links: {
      self: link(resource), profile: link(profile), 'rpt:credentials': link(resource + 'credentials/'),
    } } });
  });
  await page.goto('/');
  const settings = await openNavigationPage(page, 'Settings', 'AllStarLink Codecs');
  const save = settings.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  await expect(settings.getByLabel('Callsign', { exact: true })).toHaveCount(0);
  await expect(settings.getByLabel('Registration URL', { exact: true })).toHaveCount(0);
  await expect(settings.getByLabel('Password', { exact: true })).toHaveCount(0);
  await expect(settings.getByRole('button', { name: 'Credentials', exact: true })).toHaveCount(0);

  const rows = settings.locator('ol > li');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0).getByText('Opus', { exact: true })).toBeVisible();
  await expect(rows.nth(1).getByText('G.722', { exact: true })).toBeVisible();
  await expect(rows.nth(2).getByText('Signed linear PCM (8 kHz)', { exact: true })).toBeVisible();
  const pick = settings.getByRole('combobox', { name: 'Codec to add', exact: true });
  await expect(pick.getByRole('option', { name: 'Opus', exact: true })).toHaveCount(0);
  await expect(pick.getByRole('option', { name: /custom rate/ })).toHaveCount(0);
  const move = direction => settings.getByRole('button', { name: new RegExp(`Move.*G\\.722.*${direction}`) });
  await move('up').press('Enter');
  await expect(rows.first().getByText('G.722', { exact: true })).toBeVisible();
  await expect(move('down')).toBeFocused();
  await move('down').press('Enter');
  await expect(rows.nth(1).getByText('G.722', { exact: true })).toBeVisible();
  await expect(move('down')).toBeFocused();
  await pick.focus();
  await move('up').dispatchEvent('click');
  await expect(rows.first().getByText('G.722', { exact: true })).toBeVisible();
  await expect(pick).toBeFocused();
  await settings.getByRole('button', { name: /Remove.*Opus/ }).press('Enter');
  await settings.getByRole('button', { name: /Remove.*Signed linear/ }).press('Enter');
  await expect(settings.getByRole('button', { name: /Remove.*G\.722/ })).toBeDisabled();
  await pick.selectOption({ label: 'GSM' });
  await settings.getByRole('button', { name: 'Add codec', exact: true }).press('Enter');
  await expect(rows.nth(1).getByText('GSM', { exact: true })).toBeVisible();
  expect(writes).toHaveLength(0);
  await save.press('Enter');
  await expect.poll(() => writes).toEqual([[
    { op: 'add', path: '/configuration/iax/codecs', value: ['g722', 'gsm'] },
  ]]);
});

test('single-port Site Settings shows site codecs and the port accounts in one category', async ({ page }) => {
  const site = '/api/v1/configuration/site/';
  const owner = '/api/v1/configuration/ports/' + port + '/';
  await installFixture(page, { resources: {
    [site]: { configuration: { name: 'Radio site', multiport: false }, _links: {
      'rpt:allstarlink-codecs': { href: site + 'protocol-defaults/allstarlink/' },
    } },
    [owner]: { id: port, configuration: { name: '2 m repeater' }, _links: {
      'rpt:protocols': { href: owner + 'protocols/' },
    } },
  } });
  await page.goto('/');
  await openNavigationPage(page, 'Settings');
  const categories = page.getByRole('navigation', { name: 'Settings categories', exact: true });
  await expect(categories.getByRole('heading', { name: 'Links and Phone Patch', exact: true })).toHaveCount(1);
  await expect(categories.getByRole('button', { name: 'AllStarLink Codecs', exact: true })).toBeVisible();
  await expect(categories.getByRole('button', { name: 'Accounts', exact: true })).toBeVisible();
});
