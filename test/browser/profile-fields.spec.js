import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { expect, test } from './runner.js';

const fixture = '/test/components/profile-fields/';
const component = '/test/components/profile-fields.js';

test('an optional pin can be selected and cleared from a new draft', async ({ page }) => {
  const { outputFiles } = await build({
    stdin: {
      loader: 'jsx',
      resolveDir: fileURLToPath(new URL('../../', import.meta.url)),
      contents: `
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { setField } from './src/configuration/authoring.js';
import { ProfileFields } from './src/configuration/fields.jsx';

const pin = { oneOf: [{ type: 'object', properties: {
  domain: { const: 'parallel' }, pin: { type: 'integer', minimum: 2 },
}, required: ['domain', 'pin'] }] };
const schema = { type: 'object', properties: {
  configuration: { type: 'object', properties: { pin } },
} };
const labels = { configuration: 'Configuration', domain: 'Pin domain', pin: 'Output pin' };
const label = ({ key, value }) => value === 'parallel' ? 'Parallel' : labels[key];
const t = key => key === 'config-choose' ? 'Choose an option' : key;
function Editor() {
  const [draft, setDraft] = useState({ configuration: {} });
  return <>
    <ProfileFields schema={schema} draft={draft} label={label} t={t} creating editableAll
      update={(path, value) => setDraft(current => setField(current, path, value))} />
    <output aria-label="Draft request">{JSON.stringify(draft)}</output>
  </>;
}
createRoot(document.getElementById('fixture')).render(<Editor />);
`,
    },
    bundle: true, format: 'esm', jsx: 'automatic', write: false, loader: { '.css': 'empty' },
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  await page.route('**' + component, route => route.fulfill({ contentType: 'text/javascript', body: outputFiles[0].text }));
  await page.route('**' + fixture, route => route.fulfill({ contentType: 'text/html', body:
    '<!doctype html><html lang="en"><title>Optional pin test</title><div id="fixture"></div>' +
    '<script type="module" src="' + component + '"></script>',
  }));
  await page.goto(fixture);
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
