// The RC-85 and RC-96 manuals give the same preset names and numbers.
// https://www.repeater-builder.com/acc/pdfs/acc-rc-85-manual.pdf#page=79
// https://www.rigpix.com/repcntrl/acc_rc96_manual_v3-v5.pdf#page=85
// Timings are reconstructions from the Link Communications and Repeater-Builder tables:
// https://www.qsl.net/k/kk7vn/pdx_ham/manuals/club_177.pdf#page=92
// https://www.repeater-builder.com/tech-info/courtesy-tones.html
// RC-850 values are from ACC Notes, November 1985:
// https://www.repeater-builder.com/acc/pdfs/acc-rc-850-courtesy-tones-factory.pdf
// The original notes and v3.42 EEPROM give a shared fallback for sets 4–8.
// https://www.repeater-builder.com/acc/acc-notes/ACC-Notes-1985-November.pdf#page=5
// Its 640 ms wait after unkey belongs to the separate courtesy delay setting.
export const courtesyTonePresets = [
  { id: '8596', presets: [
    { id: '8596-1', sequence: '330/100, 500/100, 660/100' },
    { id: '8596-2', sequence: '330/50, 500/50, 660/50' },
    { id: '8596-3', sequence: '800/100, 800/100, 540/100' },
    { id: '8596-4', sequence: '500/100, 500/100, 750/100' },
    { id: '8596-5', sequence: '750/120, 880/80, 880+1200/80' },
    { id: '8596-6', sequence: '440+500/200, 440+350/200' },
    { id: '8596-7', sequence: '660+880/100' },
    { id: '8596-8', sequence: '440/100' },
    { id: '8596-9', sequence: '880/100' },
  ] },
  { id: '850', presets: [
    { id: '850-1', sequence: '330/100, 495/100, 660/100' },
    { id: '850-2', sequence: '330/75, 495/75, 660/75' },
    { id: '850-3', sequence: '660+880/100' },
    // K, N and B use the RC-850's adjustable Morse settings. Render at 660 Hz, 25 WPM.
    { id: '850-6', sequence: '660/144, silence/48, 660/48, silence/48, 660/144' },
    { id: '850-7', sequence: '660/144, silence/48, 660/48' },
    { id: '850-8', sequence: '660/144, silence/48, 660/48, silence/48, 660/48, silence/48, 660/48' },
    { id: '850-cleared', sequence: '660/580' },
    { id: '850-9', sequence: '660/120' },
    { id: '850-10', sequence: '660+250/100' },
  ] },
];

const sampleRate = 48000;

function frequency(text) {
  text = text.trim();
  if (text.toLowerCase() === 'silence') return 0;
  const digits = text.replace(/\s*hz$/i, '').trim();
  if (digits.length > 64 || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(digits)) return NaN;
  return Math.fround(Number(digits));
}

function parseSegments(sequence, levelDb) {
  const parts = sequence.split(',');
  if (parts.length > 256 || !Number.isInteger(levelDb) || levelDb < -60 || levelDb > 0) return null;
  const segments = [];
  let milliseconds = 0;
  for (const part of parts) {
    const fields = part.split('/').map(field => field.trim());
    if (fields.length < 2 || fields.length > 3) return null;
    const frequenciesAndLevel = fields[0].split('@');
    if (frequenciesAndLevel.length > 2 || frequenciesAndLevel.length === 2 && fields.length === 3) return null;
    const frequencies = frequenciesAndLevel[0].split('+').map(frequency);
    if (frequencies.length > 2 || frequencies.some(hz => !(hz < sampleRate / 2)) ||
        frequencies.length === 2 && frequencies.includes(0)) return null;
    const durationText = fields[1].replace(/\s*ms$/i, '');
    const duration = Number(durationText);
    if (!/^\d+$/.test(durationText) || duration < 1 || duration > 60000) return null;
    const explicitLevel = frequenciesAndLevel[1] ?? fields[2];
    let level = levelDb;
    if (explicitLevel !== undefined) {
      const levelText = explicitLevel.trim().replace(/\s*db(?:fs)?$/i, '');
      level = Number(levelText);
      if (!/^[+-]?\d+$/.test(levelText) || level < -60 || level > 0) return null;
    }
    milliseconds += duration;
    if (milliseconds > 120000) return null;
    const [first, second = 0] = frequencies;
    segments.push({ first, second, samples: duration * 48, amplitude: 10 ** (level / 20) / frequencies.length });
  }
  return { samples: milliseconds * 48, segments };
}

/** Render the controller's tone-sequence grammar into a mono PCM WAV for local playback. */
export function renderCourtesyTone(sequence, levelDb = -20) {
  const parsed = parseSegments(sequence, levelDb);
  if (!parsed) return null;
  const bytes = new Uint8Array(44 + parsed.samples * 2);
  const wav = new DataView(bytes.buffer);
  const encoder = new TextEncoder();
  bytes.set(encoder.encode('RIFF'), 0);
  bytes.set(encoder.encode('WAVEfmt '), 8);
  bytes.set(encoder.encode('data'), 36);
  wav.setUint32(4, bytes.length - 8, true);
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true);
  wav.setUint16(22, 1, true);
  wav.setUint32(24, sampleRate, true);
  wav.setUint32(28, sampleRate * 2, true);
  wav.setUint16(32, 2, true);
  wav.setUint16(34, 16, true);
  wav.setUint32(40, bytes.length - 44, true);

  let offset = 44;
  let firstPhase = 0;
  let secondPhase = 0;
  for (const { first, second, samples, amplitude } of parsed.segments) {
    if (first === 0) {
      offset += samples * 2;
      continue;
    }
    const firstStep = first / sampleRate;
    const secondStep = second / sampleRate;
    for (let sample = 0; sample < samples; sample += 1) {
      let sum = Math.sin(2 * Math.PI * firstPhase);
      firstPhase = (firstPhase + firstStep) % 1;
      if (second) {
        sum += Math.sin(2 * Math.PI * secondPhase);
        secondPhase = (secondPhase + secondStep) % 1;
      }
      wav.setInt16(offset, Math.round(32767 * amplitude * sum), true);
      offset += 2;
    }
  }
  return bytes.buffer;
}
