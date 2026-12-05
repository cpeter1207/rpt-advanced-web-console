import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { expect, test } from './runner.js';

const fixture = '/test/components/editor/';
const component = '/test/components/editor.js';

async function mountEditor(page, editor) {
  const { outputFiles } = await build({
    stdin: {
      loader: 'jsx',
      resolveDir: fileURLToPath(new URL('../../', import.meta.url)),
      contents: `
import { createRoot } from 'react-dom/client';
${editor}
createRoot(document.getElementById('fixture')).render(<Editor />);
`,
    },
    bundle: true, format: 'esm', jsx: 'automatic', write: false, loader: { '.css': 'empty' },
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  await page.route('**' + component, route => route.fulfill({ contentType: 'text/javascript', body: outputFiles[0].text }));
  await page.route('**' + fixture, route => route.fulfill({ contentType: 'text/html', body:
    '<!doctype html><html lang="en"><title>Configuration editor test</title><div id="fixture"></div>' +
    '<script type="module" src="' + component + '"></script>',
  }));
  await page.goto(fixture);
}

function mountDraft(page, properties, labels) {
  const schema = { type: 'object', properties: { configuration: { type: 'object', properties } } };
  return mountEditor(page, `
import { useState } from 'react';
import { setField } from './src/configuration/authoring.js';
import { ProfileFields } from './src/configuration/fields.jsx';

const schema = ${JSON.stringify(schema)};
const labels = ${JSON.stringify(labels)};
const label = ({ key, value }) => labels[value ?? key];
const t = key => labels[key] ?? key;
function Editor() {
  const [draft, setDraft] = useState({ configuration: {} });
  return <>
    <ProfileFields schema={schema} draft={draft} label={label} t={t} creating editableAll
      update={(path, value) => setDraft(current => setField(current, path, value))} />
    <output aria-label="Draft request">{JSON.stringify(draft)}</output>
  </>;
}
`);
}

test('an optional pin can be selected and cleared from a new draft', async ({ page }) => {
  const pinSchema = { oneOf: [{ type: 'object', properties: {
    domain: { const: 'parallel' }, pin: { type: 'integer', minimum: 2 },
  }, required: ['domain', 'pin'] }] };
  await mountDraft(page, { pin: pinSchema }, {
    configuration: 'Configuration', domain: 'Pin domain', pin: 'Output pin',
    parallel: 'Parallel', 'config-choose': 'Choose an option',
  });
  const domain = page.getByRole('combobox', { name: 'Pin domain', exact: true });
  const pin = page.getByRole('spinbutton', { name: 'Output pin', exact: true });
  const draft = page.getByLabel('Draft request', { exact: true });
  await expect(domain).toHaveValue('');
  await domain.press('End');
  await expect(domain).toHaveValue('parallel');
  await pin.fill('3');
  await expect(draft).toHaveText('{"configuration":{"pin":{"domain":"parallel","pin":3}}}');
  await domain.press('Home');
  await expect(domain).toHaveValue('');
  await expect(pin).toHaveCount(0);
  await expect(draft).toHaveText('{"configuration":{}}');
});

test('clearing an optional operation action leaves an unsubmitted draft empty', async ({ page }) => {
  const action = { oneOf: [{ type: 'object', properties: { action: {
    enum: ['apply_configuration', 'reload_configuration', 'restore_configuration'],
  } }, required: ['action'], additionalProperties: false }] };
  const writes = [];
  page.on('request', request => { if (request.method() !== 'GET') writes.push(request.method()); });
  await mountDraft(page, { action }, {
    configuration: 'Configuration', action: 'Requested action', 'config-action': 'Action',
    'config-choose': 'Choose an option',
  });
  const choice = page.getByRole('combobox', { name: 'Action', exact: true });
  const draft = page.getByLabel('Draft request', { exact: true });
  await expect(choice).toHaveValue('');
  await choice.press('ArrowDown');
  await choice.press('ArrowDown');
  await expect(choice).toHaveValue('reload_configuration');
  await expect(draft).toHaveText('{"configuration":{"action":{"action":"reload_configuration"}}}');
  await choice.press('Home');
  await expect(choice).toHaveValue('');
  await expect(draft).toHaveText('{"configuration":{}}');
  expect(writes).toEqual([]);
});

test('reopening a proxy password replacement starts without the discarded text', async ({ page }) => {
  await mountEditor(page, `
import { Editor as ResourceEditor } from './src/configuration/resource.jsx';

const initial = {
  url: '/api/v1/configuration/site/protocols/echolink/proxy/credentials/',
  etag: '"revision"', body: { meta: { credentials: { password_configured: true } } },
};
const schema = { type: 'object', properties: { configuration: { type: 'object', properties: {
  credentials: { type: 'object', properties: { password: { type: 'string', writeOnly: true } } },
} } } };
const info = { profile: 'proxy-credentials', schema, methods: new Set(['PATCH']) };
const label = () => undefined;
const t = (key, args) => key === 'config-credential-choice' ? 'Change ' + args.name
  : key === 'config-credential' ? 'Credential' : key;
function Editor() {
  return <ResourceEditor {...{ initial, info, t, label }} DetailHeading="h3" />;
}
`);
  const group = page.getByRole('group', { name: 'Credential', exact: true });
  const choice = group.getByRole('combobox', { name: 'Change Credential', exact: true });
  const password = group.getByLabel('Credential', { exact: true });
  await expect(choice).toHaveValue('omit');
  await expect(password).toHaveCount(0);
  await choice.press('ArrowDown');
  await expect(choice).toHaveValue('replace');
  await expect(password).toHaveAttribute('type', 'password');
  await expect(password).toHaveAttribute('autocomplete', 'new-password');
  await password.fill('discard this fixture value');
  await choice.press('Home');
  await expect(choice).toHaveValue('omit');
  await expect(password).toHaveCount(0);
  await choice.press('ArrowDown');
  await expect(password).toHaveValue('');
});
