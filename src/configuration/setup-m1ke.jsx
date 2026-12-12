import { useLayoutEffect, useRef, useState } from 'react';

const manual = 'https://manuals.sharkrf.com/m1ke/';

export function M1keSetup({ t, onBack, onDone }) {
  const [audio, setAudio] = useState(false);
  const heading = useRef(null);
  useLayoutEffect(() => { heading.current?.focus(); }, [audio]);

  return <section className="radio-setup">
    <h3 ref={heading} tabIndex={-1}>{t(audio ? 'config-radio-setup-m1ke-audio' : 'config-radio-setup-m1ke-connect')}</h3>
    {audio ? <ol>
      <li>{t('config-radio-setup-m1ke-mic')}{' '}
        <a href={manual + 'web/mic.html#audio-settings'} target="_blank" rel="noopener">{t('config-radio-setup-m1ke-mic-link')}</a>
      </li>
      <li>{t('config-radio-setup-m1ke-speaker')}{' '}
        <a href={manual + 'web/settings/vol.html'} target="_blank" rel="noopener">{t('config-radio-setup-m1ke-speaker-link')}</a>
      </li>
    </ol> : <>
      <p>{t('config-radio-setup-m1ke-requirements')}</p>
      <ol>
        <li>{t('config-radio-setup-m1ke-register')}</li>
        <li>{t('config-radio-setup-m1ke-join')}</li>
      </ol>
      <p><a href={manual + 'web/connectors/iax2.html#allstarlink-node-mode'} target="_blank" rel="noopener">
        {t('config-radio-setup-m1ke-connect-link')}
      </a></p>
    </>}
    <div className="config-account-actions">
      <button type="button" onClick={audio ? () => setAudio(false) : onBack}>{t('config-setup-service-back')}</button>
      <button type="button" onClick={audio ? onDone : () => setAudio(true)}>
        {t(audio ? 'config-radio-setup-m1ke-done' : 'config-setup-service-next')}
      </button>
    </div>
  </section>;
}
