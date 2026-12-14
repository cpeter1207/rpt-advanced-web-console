import assert from 'node:assert/strict';
import test from 'node:test';
import { courtesyTonePresets, renderCourtesyTone } from '../src/configuration/courtesy-tone.js';

test('ACC courtesy presets include the shared names and documented RC-850 values', () => {
  const [rc8596, rc850] = courtesyTonePresets;
  assert.equal(rc8596.presets.length, 9);
  assert.equal(rc8596.presets.find(({ id }) => id === '8596-2').sequence, '330/50, 500/50, 660/50');
  assert.equal(rc850.presets.find(({ id }) => id === '850-2').sequence, '330/75, 495/75, 660/75');
  assert.equal(rc850.presets.find(({ id }) => id === '850-9').sequence, '660/120');
  assert.equal(rc850.presets.find(({ id }) => id === '850-cleared').sequence, '660/580');
  for (const { presets } of courtesyTonePresets) {
    for (const { sequence } of presets) assert.ok(renderCourtesyTone(sequence), sequence);
  }
});

test('tone preview renders 48 kHz PCM from the current sequence, with pauses and level overrides', () => {
  const wav = renderCourtesyTone('1000 Hz + 1000 Hz / 2 ms / -6 dBFS, silence / 1 ms, 1000@-12/2, 1000/1', -20);
  const data = new DataView(wav);
  const sample = index => data.getInt16(44 + index * 2, true);
  assert.equal(new TextDecoder().decode(wav.slice(0, 4)), 'RIFF');
  assert.equal(data.getUint32(24, true), 48000);
  assert.equal(data.getUint32(40, true), 6 * 48 * 2);
  assert.equal(wav.byteLength, 44 + 6 * 48 * 2);
  assert.equal(sample(12), Math.round(32767 * 10 ** (-6 / 20)));
  assert.ok(Array.from({ length: 48 }, (_, index) => sample(96 + index)).every(value => value === 0));
  assert.equal(sample(144 + 12), Math.round(32767 * 10 ** (-12 / 20)));
  assert.equal(sample(240 + 12), Math.round(32767 * 10 ** (-20 / 20)));
  assert.equal(renderCourtesyTone('0/1, SiLeNcE/1').byteLength, 44 + 96 * 2);
  assert.ok(renderCourtesyTone('.5hZ/1/+0dB'));
});

test('tone preview rejects malformed, nonfinite or out-of-bounds sequences', () => {
  for (const sequence of ['', '1000', '1000//-20', '1000/0', '1000/-1', '1000/60001', '1000/ms',
    '1000e3/1', '24000/1', '0+1000/1', '1000+silence/1', '1000+1000+1000/1', '1000+/1',
    '1000@-6/1/-5', '1000@-6@0/1', '1000/1/NaN', '1000/1/-61', '1000/1/1', '1000/1,',
    '1.2.3/1', '1000/1/-1.5', '0/60000,0/60000,0/1', Array(257).fill('0/1').join(','),
    '1'.repeat(65) + '/1']) {
    assert.equal(renderCourtesyTone(sequence), null, sequence);
  }
  assert.equal(renderCourtesyTone('1000/1', -61), null);
  assert.ok(renderCourtesyTone(Array(256).fill('0/1').join(',')));
});
