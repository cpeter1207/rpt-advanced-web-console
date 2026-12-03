import { expect, test } from './runner.js';
import { chooseAccountAction } from './fixture.js';
import { allStarLinkFixture } from './allstarlink-fixture.js';

test('Directory edits and clears static nodes while preserving exact node numbers and independent source addresses', async ({ page }) => {
  const original = { host: 'first.example.org', port: 4569, source: '192.0.2.8' };
  const { editor, writes } = await allStarLinkFixture(page, {
    configuration: { callsign: 'N0CALL', node_number: 123457, static_nodes: { '0741': original } },
  });
  const open = editor.locator('summary').filter({ hasText: /^Directory$/ });
  const directory = open.locator('..');
  const nodes = directory.getByRole('group', { name: 'Static nodes', exact: true });
  const add = nodes.getByRole('button', { name: 'Add static node' });
  const save = editor.getByRole('button', { name: 'Save', exact: true });

  await open.click();
  const first = nodes.getByRole('group', { name: /Static node.*0741/ });
  await expect(first.getByLabel('Host', { exact: true })).toHaveValue(original.host);
  await first.getByLabel('Host', { exact: true }).fill('renamed.example.org');
  await add.click();
  const number = nodes.getByRole('textbox', { name: 'Node number', exact: true }).last();
  await expect(number).toBeFocused();
  await number.fill('0741');
  expect(await number.evaluate(input => input.validity.customError)).toBe(true);
  await number.fill('741');
  const second = nodes.getByRole('group', { name: /Static node[^0-9]*741[^0-9]*$/ });
  await second.getByLabel('Host', { exact: true }).fill('second.example.org');
  await second.getByLabel('Port', { exact: true }).fill('65536');
  await second.getByLabel('Source IP address').fill('source.example.org');
  await open.click();
  await save.click();
  await expect(directory).toHaveAttribute('open', '');
  await editor.getByRole('alert').getByRole('button', { name: 'Port', exact: true }).click();
  await expect(second.getByLabel('Port', { exact: true })).toBeFocused();
  await second.getByLabel('Port', { exact: true }).fill('4570');
  await open.click();
  await save.click();
  await editor.getByRole('alert').getByRole('button', { name: 'Source IP address', exact: true }).click();
  await expect(second.getByLabel('Source IP address')).toBeFocused();
  await second.getByLabel('Source IP address').fill('2001:db8::7');
  await open.click();
  await expect(open).toBeFocused();
  expect(writes).toHaveLength(0);
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toEqual({ method: 'PATCH', patch: [
    { op: 'replace', path: '/configuration/static_nodes/0741/host', value: 'renamed.example.org' },
    { op: 'add', path: '/configuration/static_nodes/741', value: { host: 'second.example.org', port: 4570, source: '2001:db8::7' } },
  ] });

  // Reopen the saved account and remove both rows. The empty table masks an inherited table.
  if (!(await editor.isVisible())) await chooseAccountAction(page, 'AllStarLink', 'Edit');
  await open.click();
  await first.getByRole('button', { name: /Remove/ }).click();
  await expect(second.getByLabel('Node number', { exact: true })).toBeFocused();
  await second.getByRole('button', { name: /Remove/ }).click();
  await expect(add).toBeFocused();
  await open.click();
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => writes.length).toBe(2);
  expect(writes[1]).toEqual({ method: 'PATCH', patch: [
    { op: 'remove', path: '/configuration/static_nodes/0741' },
    { op: 'remove', path: '/configuration/static_nodes/741' },
  ] });
});

test('removing the only inherited static node writes an explicit empty table', async ({ page }) => {
  const { editor, writes } = await allStarLinkFixture(page, { configuration: { node_number: 123457, callsign: 'N0CALL' },
    inheritedStaticNodes: { '0052': { host: 'node.example.org', port: 4569, source: '198.51.100.20' } } });
  const open = editor.locator('summary').filter({ hasText: /^Directory$/ });
  const directory = open.locator('..');
  await open.click();
  await directory.getByRole('button', { name: /Remove.*0052/ }).click();
  await open.click();
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toEqual({ method: 'PATCH', patch: [
    { op: 'add', path: '/configuration/static_nodes', value: {} },
  ] });
});
