import assert from 'node:assert/strict';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

test('server-rendered component contracts', async context => {
  const directory = await mkdtemp(join(tmpdir(), 'rpt-console-component-'));
  const fixture = join(directory, 'render.cjs');
  try {
    await build({
      stdin: {
        contents: `
          import { renderToStaticMarkup } from 'react-dom/server';
          import { ActionMenu } from './src/configuration/action-menu.jsx';
          import { CodecOrder } from './src/configuration/codec-order.jsx';
          import { Fields } from './src/status/display.jsx';
          import { Meters } from './src/status/meters.jsx';
          import { SiteResources } from './src/status/site-overview.jsx';
          const display = {
            t: (key, { chain, stage, signal, name, value } = {}) =>
              [key, chain, stage, signal, name, value].filter(Boolean).join(' '),
            field: key => key,
            text: (key, value) => value ?? 'Unavailable',
            number: new Intl.NumberFormat('en-US'),
          };
          export const renderActions = items => renderToStaticMarkup(
            <ActionMenu title="Actions" items={items} t={key => key} />
          );
          export const renderCodecs = value => renderToStaticMarkup(
            <CodecOrder schema={{ type: 'array', items: { enum: ['opus', 'ulaw'] } }}
              value={value} context={{ root: {}, label: ({ value }) => value,
                t: (key, { name } = {}) => name ? key + ' ' + name : key }} />
          );
          export const renderFields = record => renderToStaticMarkup(
            <Fields caption="Linked receiver" record={record} visibleCaption display={display}
              headers={['status-column-indicator']} />
          );
          export const renderMeters = graph => {
            const port = '79985449-47db-4b33-afb8-80dd5beee5cf';
            const status = { ports: { [port]: { graphs: { [graph.chain_id]: graph } } } };
            return renderToStaticMarkup(<Meters cut={{ status }} portId={port} display={display} />);
          };
          export const renderSiteResources = interfaces => renderToStaticMarkup(
            <SiteResources resources={{ network: { interfaces } }} display={display} locale="en-US" />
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
    const { renderActions, renderCodecs, renderFields, renderMeters, renderSiteResources } = createRequire(import.meta.url)(fixture);
    await context.test('an empty action menu renders nothing and one immediate action renders a button', () => {
      assert.equal(renderActions([]), '');
      const button = renderActions([{ key: 'refresh', label: 'Refresh' }]);
      assert.match(button, /^<button type="button".*>Refresh<\/button>$/s);
      assert.doesNotMatch(button, /aria-haspopup=|role="menuitem"/);
    });
    await context.test('the last codec is protected when the advertised schema omits its minimum', () => {
      const single = renderCodecs(['opus']);
      assert.match(single, /<button type="button" disabled="">config-asl-codec-remove opus<\/button>/);
      const pair = renderCodecs(['opus', 'ulaw']);
      for (const codec of ['opus', 'ulaw']) {
        assert.match(pair, new RegExp('<button type="button">config-asl-codec-remove ' + codec + '</button>'));
      }
    });
    await context.test('a caption survives when diagnostics has only hidden metadata', () => {
      const metadata = { quality: 'warming', age_ms: 250, rms_window_ms: 100 };
      assert.equal(renderFields(metadata), '<strong>Linked receiver</strong>');
      const withState = renderFields({ ...metadata, state: 'listening' });
      assert.match(withState, /<caption>Linked receiver<\/caption>/);
      assert.match(withState, /<th scope="row">state<\/th><td>listening<\/td>/);
      assert.doesNotMatch(withState, />[^<]*(quality|age_ms|window_ms)/);
    });
    await context.test('meters label individual channels without exposing the internal stage identifier', () => {
      const internal = '25d5813b-610c-46e9-9a28-3793292f2b4c';
      const meter = renderMeters({ chain_id: 'local_rx', stages: [{ id: internal, signals: ['left', 'right'] }] });
      for (const channel of ['left', 'right']) {
        assert.match(meter, new RegExp('>status-stage-channel-name status-chain-local-rx status-stage ' + channel + '</option>'));
      }
      assert.doesNotMatch(meter, new RegExp('>[^<]*' + internal));
    });
    await context.test('site bandwidth keeps readable rates when an interface has no public name', () => {
      const internal = 'a403831a-5de2-4807-9db5-607ad4d19f66';
      const network = renderSiteResources({ [internal]: { quality: 'valid', rx_bps: '400000', tx_bps: '2000000' } });
      assert.match(network, /status-site-network-rx status-unnamed-interface<\/th><td>status-bandwidth-kbps 400<\/td>/);
      assert.match(network, /status-site-network-tx status-unnamed-interface<\/th><td>status-bandwidth-mbps 2<\/td>/);
      assert.doesNotMatch(network, new RegExp(internal));
    });
  } finally {
    await rm(fixture, { force: true });
    await rmdir(directory);
  }
});
