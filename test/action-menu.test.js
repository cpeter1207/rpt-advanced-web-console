import assert from 'node:assert/strict';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

test('an empty action menu renders nothing and one immediate action renders a button', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'rpt-console-action-menu-'));
  const fixture = join(directory, 'render.cjs');
  try {
    await build({
      stdin: {
        contents: `
          import { renderToStaticMarkup } from 'react-dom/server';
          import { ActionMenu } from './src/configuration/action-menu.jsx';
          export const render = items => renderToStaticMarkup(
            <ActionMenu title="Actions" items={items} t={key => key} />
          );
        `,
        loader: 'jsx',
        resolveDir: fileURLToPath(new URL('../', import.meta.url)),
      },
      bundle: true,
      jsx: 'automatic',
      platform: 'node',
      format: 'cjs',
      loader: { '.css': 'empty' },
      outfile: fixture,
    });
    const { render } = createRequire(import.meta.url)(fixture);
    assert.equal(render([]), '');
    const button = render([{ key: 'refresh', label: 'Refresh' }]);
    assert.match(button, /^<button type="button".*>Refresh<\/button>$/s);
    assert.doesNotMatch(button, /aria-haspopup=|role="menuitem"/);
  } finally {
    await rm(fixture, { force: true });
    await rmdir(directory);
  }
});
