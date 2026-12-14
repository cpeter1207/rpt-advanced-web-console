import { useEffect, useId, useRef, useState } from 'react';
import { courtesyTonePresets, renderCourtesyTone } from './courtesy-tone.js';

function stopPreview(player) {
  const preview = player.current;
  if (!preview) return;
  player.current = null;
  preview.audio.pause();
  URL.revokeObjectURL(preview.url);
}

export function CourtesyToneControls({ sequence, levelDb, update, t, children }) {
  const id = useId();
  const player = useRef(null);
  const [preset, selectPreset] = useState(null);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    setStatus(null);
    return () => stopPreview(player);
  }, [sequence, levelDb]);

  const choose = event => {
    const id = event.currentTarget.value;
    const preset = courtesyTonePresets.flatMap(group => group.presets).find(preset => preset.id === id);
    selectPreset(preset);
    update(preset.sequence);
  };

  const toggle = () => {
    if (player.current) {
      stopPreview(player);
      setStatus(null);
      return;
    }
    const wave = renderCourtesyTone(sequence, levelDb);
    if (!wave) {
      setStatus('invalid');
      return;
    }
    const url = URL.createObjectURL(new Blob([wave], { type: 'audio/wav' }));
    const audio = new Audio(url);
    const preview = { audio, url };
    player.current = preview;
    const finish = kind => {
      if (player.current !== preview) return;
      stopPreview(player);
      setStatus(kind);
    };
    audio.addEventListener('ended', () => finish(null), { once: true });
    audio.addEventListener('error', () => finish('failed'), { once: true });
    setStatus('playing');
    audio.play().catch(() => finish('failed'));
  };

  return <>
    <div>
      <label htmlFor={id}>{t('config-courtesy-preset')}{' '}</label>
      <select id={id} value={preset && preset.sequence === sequence ? preset.id : ''} onChange={choose}
        aria-describedby={id + '-help'}>
        <option value="" disabled>{t('config-choose')}</option>
        {courtesyTonePresets.map(group => <optgroup key={group.id} label={t('config-courtesy-family-' + group.id)}>
          {group.presets.map(preset => <option key={preset.id} value={preset.id}>
            {t('config-courtesy-preset-' + preset.id)}
          </option>)}
        </optgroup>)}
      </select>
      <p id={id + '-help'}>{t('config-courtesy-preset-help')}</p>
    </div>
    {children}
    <button type="button" disabled={!sequence?.trim()} onClick={toggle}>
      {t(status === 'playing' ? 'config-courtesy-stop-preview' : 'config-courtesy-preview')}
    </button>
    {status === 'invalid' && <p role="alert">{t('config-courtesy-preview-invalid')}</p>}
    {status === 'failed' && <p role="alert">{t('config-message-file-preview-error')}</p>}
  </>;
}
