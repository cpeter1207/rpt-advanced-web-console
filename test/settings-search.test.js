import { test } from 'node:test';
import assert from 'node:assert/strict';
import { schemaSettings, searchSettings } from '../src/configuration/settings-search.js';

test('search matches setting names and their paths without accents or case', () => {
  const input = { title: 'Input gain', trail: ['Radio', 'Receive Audio'], aliases: ['input_gain_db'] };
  const output = { title: 'Output gain', trail: ['Radio', 'Transmit Audio'], aliases: ['output_gain_db'] };
  const general = { title: 'Réglage', trail: ['General Settings'], aliases: [] };
  assert.deepEqual(searchSettings([input, output, general], 'receive gain'), [input]);
  assert.deepEqual(searchSettings([input, output, general], 'REGLAGE'), [general]);
  assert.deepEqual(searchSettings([output, input], 'input_gain_db'), [input]);
  assert.deepEqual(searchSettings([input, output], 'DCS'), []);
});

test('search resolves profile references and indexes only labelled writable settings in the editor', () => {
  const schema = {
    properties: { configuration: { $ref: '#/$defs/signaling' }, internal_id: { type: 'string' } },
    $defs: {
      signaling: { properties: {
        ptt: { $ref: '#/$defs/ptt' }, metrics: { readOnly: true, type: 'number' },
        generated: { type: 'string' },
      } },
      ptt: { properties: {
        inverted: { type: 'boolean' },
        timing: { properties: { hang_ms: { type: 'integer' }, settle_ms: { type: 'integer' } } },
      } },
    },
  };
  const labels = { ptt: 'PTT', timing: 'Timing', hang_ms: 'Hang time (ms)', settle_ms: 'TX Settle (ms)', metrics: 'Meters' };
  const results = schemaSettings(schema, 'tx-signaling', ({ key }) => labels[key], path =>
    path.length < 4 || path.at(-1) !== 'hang_ms');
  assert.deepEqual(results.map(({ title }) => title), ['PTT', 'Timing', 'TX Settle (ms)']);
  assert.deepEqual(results.at(-1).trail, ['PTT', 'Timing']);
});
