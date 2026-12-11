import { useId } from 'react';

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

function Choice({ name, value, change, options, required, empty, disabled }) {
  return <label>{name}{' '}<select value={value ?? ''} required={required} disabled={disabled} onChange={event => change(event.target.value)}>
    {empty && <option value="">{empty}</option>}
    {options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
  </select></label>;
}

function Toggle({ label, value, change, disabled }) {
  return <label><input type="checkbox" checked={Boolean(value)} disabled={disabled}
    onChange={event => change(event.target.checked)} />{label}</label>;
}

export function SetupObservations({ fields, observations, t }) {
  return <dl className="setup-observations">
    {fields.map(([key, unit]) => {
      const value = observations?.[key];
      const label = t('config-radio-setup-observation-' + key.replaceAll('_', '-'));
      const displayed = typeof value === 'boolean' ? t(value ? 'config-on' : 'config-off')
        : Number.isFinite(value) ? t('config-radio-setup-reading-' + unit, { value: number.format(value) }) : t('config-not-set');
      return <div key={key}><dt>{label}</dt><dd>{displayed}</dd></div>;
    })}
  </dl>;
}

export function PortCountStep({ mode, setMode, t }) {
  const name = useId();
  return <fieldset>
    <legend>{t('config-radio-setup-port-count')}</legend>
    {['single', 'multiple'].map(value => <div key={value}>
      <label><input type="radio" name={name} checked={mode === value} onChange={() => setMode(value)} />
        {t('config-radio-setup-' + value)}</label>
    </div>)}
  </fieldset>;
}

function deviceNames(devices) {
  return devices.map(device => {
    const duplicate = devices.some(other => other.id !== device.id && other.label === device.label);
    const detail = [device.serial, device.location].filter(Boolean).join(' · ');
    return [device.id, duplicate ? device.label + ' · ' + (detail || device.id) : device.label];
  });
}

const interfaceReadings = [['cos'], ['squelch_open'], ['ptt_requested'], ['physical_ptt'],
  ['raw_peak_dbfs', 'dbfs'], ['deemphasized_peak_dbfs', 'dbfs'], ['tx_peak_dbfs', 'dbfs'], ['adc_clipped']];

export function GainInputs({ keys, draft, update, limits, t }) {
  return keys.map(key => {
    const [min, max, step, initial] = limits[key];
    const value = draft[key] ?? initial;
    return <label key={key} className="setup-gain">
      {t('config-radio-setup-setting-' + key.replaceAll('_', '-'))}{' '}
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={event => update(key, event.target.valueAsNumber)} />{' '}
      <output>{number.format(value)}</output>
    </label>;
  });
}

export function InterfaceStep({ devices, selected, setSelected, manual, setManual, manualOpen, toggleManual, rescan,
  acquire, changeInterface, session, interfaceName, capabilities, pins, draft, update, busy, measure, test, stop, applyLevels, limits, t }) {
  const voiceOutput = draft.tone_output === 'a' ? 'tx_b_gain' : draft.tone_output === 'b' || capabilities.tx_a_gain
    ? 'tx_a_gain' : 'tx_b_gain';
  const inputs = [capabilities.capture_gain && 'capture_gain', capabilities[voiceOutput] && voiceOutput].filter(Boolean);
  const checked = session?.observations;
  const pinChoices = pins.map(pin => [pin, pin]);
  return <>
    {!devices.length && <p>{t('config-radio-setup-no-interfaces')}</p>}
    {devices.length > 0 && <Choice name={t('config-radio-setup-interface')} value={selected} change={setSelected}
      options={deviceNames(devices)} empty={t('config-choose')} disabled={busy || Boolean(session)} />}
    <div className="config-account-actions">
      {session ? <button type="button" disabled={busy} onClick={changeInterface}>{t('config-radio-setup-change-interface')}</button> : <>
        <button type="button" disabled={busy} onClick={rescan}>{t('config-setup-service-retry')}</button>
        <button type="button" disabled={busy} aria-expanded={manualOpen} onClick={toggleManual}>{t('config-radio-setup-manual')}</button>
        {selected && !manualOpen && <button type="button" disabled={busy} onClick={() => acquire({ interface_id: selected })}>
          {t('config-radio-setup-open-interface')}
        </button>}
      </>}
    </div>
    {manualOpen && !session && <fieldset disabled={busy}>
      <legend>{t('config-radio-setup-manual-device')}</legend>
      <Choice name={t('config-radio-setup-device-backend')} value={manual.backend}
        change={backend => setManual({ ...manual, backend })} options={[
          ['alsa', t('config-radio-setup-backend-alsa')], ['usb', t('config-radio-setup-backend-usb')],
        ]} />
      <label>{t('config-radio-setup-device-selector')}{' '}<input value={manual.device_identifier}
        onChange={event => setManual({ ...manual, device_identifier: event.target.value })} /></label>
      <button type="button" disabled={!manual.device_identifier.trim()} onClick={() => acquire({ manual: {
        ...manual, device_identifier: manual.device_identifier.trim(),
      } })}>{t('config-radio-setup-open-interface')}</button>
    </fieldset>}
    {session && <>
      {interfaceName && <p>{t('config-radio-setup-active-interface', { device: interfaceName })}</p>}
      <SetupObservations fields={interfaceReadings} observations={checked} t={t} />
      {checked?.adc_clipped && <p role="status">{t('config-radio-setup-clipping')}</p>}
      <Result result={session.result} t={t} />
      <fieldset disabled={busy}>
        <legend>{t('config-radio-setup-interface-checks')}</legend>
        {capabilities.cos && <p>{t('config-radio-setup-cos-instructions')}</p>}
        {capabilities.dsp_squelch && <p>{t('config-radio-setup-squelch-instructions')}</p>}
        <button type="button" onClick={() => measure('noise')}>{t('config-radio-setup-noise')}</button>{' '}
        {capabilities.cos && <button type="button" onClick={() => measure('cos')}>{t('config-radio-setup-cos')}</button>}{' '}
        {capabilities.dsp_squelch && <button type="button" onClick={() => measure('squelch')}>{t('config-radio-setup-squelch')}</button>}
        {(capabilities.cos || capabilities.dsp_squelch) && <div>
          <Choice name={t('config-radio-setup-cos-source')} value={draft.cos_source} change={value => update('cos_source', value)}
            options={[
              ...(capabilities.dsp_squelch ? [['dsp', t('config-radio-setup-source-dsp')]] : []),
              ...(capabilities.cos ? [['hardware', t('config-radio-setup-source-hardware')],
                ['external_ctcss', t('config-radio-setup-source-external')]] : []),
            ]} empty={t('config-choose')} />
          {pinChoices.length > 0 && <Choice name={t('config-radio-setup-cos-pin')} value={draft.cos_pin}
            change={value => update('cos_pin', value)} options={pinChoices} empty={t('config-choose')} />}
          {capabilities.cos && <Toggle label={t('config-radio-setup-cos-inverted')} value={draft.cos_inverted}
            change={value => update('cos_inverted', value)} />}
        </div>}
        {capabilities.ptt && <div>
          {pinChoices.length > 0 && <Choice name={t('config-radio-setup-ptt-pin')} value={draft.ptt_pin}
            change={value => update('ptt_pin', value)} options={pinChoices} empty={t('config-choose')} />}
          <Toggle label={t('config-radio-setup-ptt-inverted')} value={draft.ptt_inverted} change={value => update('ptt_inverted', value)} />
        </div>}
        <Toggle label={t('config-radio-setup-deemphasis')} value={draft.deemphasis} change={value => update('deemphasis', value)} />
        {session.interface?.audio?.playback_channels >= 2 && <Choice name={t('config-radio-setup-transmit-wiring')}
          value={draft.tone_output ?? 'shared'} change={value => update('tone_output', value)} options={[
            ['shared', t('config-radio-setup-wiring-shared')], ['b', t('config-radio-setup-wiring-tone-b')],
            ['a', t('config-radio-setup-wiring-tone-a')],
          ]} />}
        <GainInputs {...{ draft, update, limits, t }} keys={inputs} />
        <button type="button" onClick={applyLevels}>{t('config-radio-setup-apply-interface')}</button>
      </fieldset>
      {capabilities.ptt && <>
        <p>{t('config-radio-setup-voice-reference-instructions')}</p>
        <div className="config-account-actions">
          <button type="button" disabled={busy} onClick={() => test('carrier')}>{t('config-radio-setup-test-ptt')}</button>
          <button type="button" disabled={busy} onClick={() => test('reference')}>{t('config-radio-setup-test-reference')}</button>
          <button type="button" disabled={busy} onClick={stop}>{t('config-radio-setup-stop')}</button>
        </div>
      </>}
    </>}
  </>;
}

export function Result({ result, t }) {
  if (!result) return <p>{t('config-radio-setup-result-needs_verification')}</p>;
  return <div role="status">
    <p>{t('config-radio-setup-result-' + result.state)}</p>
    {Array.isArray(result.received) && result.received.length > 0 && <p>
      {t('config-radio-setup-dtmf-observed', { keys: result.received.join(' ') })}
    </p>}
  </div>;
}

function ToneSettings({ direction, draft, update, capabilities, t }) {
  const rx = direction === 'rx';
  const enabled = direction + '_tone_enabled';
  const codeKey = direction + '_dcs_code';
  const code = draft[codeKey] ?? '';
  const polarity = code.endsWith('I') ? 'I' : 'N';
  const toneKey = direction + '_ctcss_hz';
  return <fieldset>
    <legend>{t(rx ? 'config-radio-setup-receive-tone' : 'config-radio-setup-transmit-tone')}</legend>
    <Toggle label={t(rx ? 'config-radio-setup-enable-receive-tone' : 'config-radio-setup-enable-transmit-tone')}
      value={draft[enabled]} change={value => update(enabled, value)} />
    {draft[enabled] && (draft.tone_family === 'ctcss' ? <>
      <label>{t('config-radio-setup-ctcss-tone')}{' '}<input type="number" inputMode="decimal" step="0.1" min="50" max="300"
        required value={draft[toneKey] ?? ''} onChange={event => update(toneKey, event.target.value === '' ? undefined
          : event.target.valueAsNumber)} /></label>
      {rx && <Choice name={t('config-radio-setup-ctcss-source')} value={draft.rx_ctcss_source}
        change={value => update('rx_ctcss_source', value)} options={[
          ...(capabilities.dsp_ctcss ? [['dsp', t('config-radio-setup-source-dsp')]] : []),
          ['external', t('config-radio-setup-source-external')],
        ]} />}
    </> : <>
      <label>{t('config-radio-setup-dcs-code')}{' '}<input inputMode="numeric" pattern="[0-7]{3}" maxLength={3} required
        value={code.replace(/[NI]$/, '')} onChange={event => update(codeKey, event.target.value + polarity)} /></label>
      <Choice name={t('config-dcs-polarity')} value={polarity}
        change={value => update(codeKey, code.replace(/[NI]$/, '') + value)}
        options={[
          ['N', t('config-normal-polarity')], ['I', t('config-inverted-polarity')],
        ]} />
    </>)}
  </fieldset>;
}

export function PortSettingsStep({ draft, update, capabilities, busy, form, advance, t }) {
  const chooseFamily = family => {
    update('tone_family', family);
    if (family === 'none') {
      update('rx_tone_enabled', false);
      update('tx_tone_enabled', false);
    }
    if (family === 'ctcss' && draft.tone_family !== 'ctcss') {
      update('rx_ctcss_source', capabilities.dsp_ctcss && draft.cos_source === 'dsp' ? 'dsp' : 'external');
    }
  };
  return <form id={form} onSubmit={event => { event.preventDefault(); advance(); }}>
    <fieldset disabled={busy}>
      <legend>{t('config-port-settings')}</legend>
      <label>{t('config-collection-column-callsign')}{' '}<input required maxLength={16} pattern={String.raw`[A-Za-z0-9\/\-]+`}
        value={draft.callsign ?? ''} onChange={event => update('callsign', event.target.value.toUpperCase())} /></label>
      <label>{t('config-radio-setup-port-name')}{' '}<input required maxLength={63} value={draft.name ?? ''}
        onChange={event => update('name', event.target.value)} /></label>
      <Choice name={t('config-radio-setup-port-mode')} value={draft.mode} change={value => update('mode', value)}
        options={[
          ['simplex', t('config-port-factory-simplex')], ['repeater', t('config-radio-setup-full-duplex')],
        ]} />
      <p>{t('config-radio-setup-manual-frequency')}</p>
      <Choice name={t('config-radio-setup-tone-family')} value={draft.tone_family} change={chooseFamily}
        options={[
          ['none', t('config-rig-none')], ['ctcss', t('config-radio-setup-ctcss')],
          ...(capabilities.dcs ? [['dcs', t('config-radio-setup-dcs')]] : []),
        ]} />
      {draft.tone_family !== 'none' && <>
        <ToneSettings direction="rx" {...{ draft, update, capabilities, t }} />
        <ToneSettings direction="tx" {...{ draft, update, capabilities, t }} />
      </>}
    </fieldset>
  </form>;
}

const calibrationObservations = {
  voice: [['voice_lufs', 'lufs'], ['voice_rms_dbfs', 'dbfs'], ['voice_peak_dbfs', 'dbfs']],
  dtmf: [],
  ctcss: [['ctcss_detected'], ['ctcss_decoder_peak_codes', 'codes']],
};

export function CalibrationStep({ step, result, observations, draft, busy, measure, t }) {
  const kind = step === 'dtmf' && result?.kind === 'dtmf_full' ? 'dtmf_full' : step;
  const matching = result?.kind === kind ? result : undefined;
  return <>
    <p>{t('config-radio-setup-instructions-' + step)}</p>
    {step === 'ctcss' && <p>{t('config-radio-setup-configured-ctcss', { tone: draft.rx_ctcss_hz })}</p>}
    {calibrationObservations[step].length > 0 && <SetupObservations {...{ observations, t }} fields={calibrationObservations[step]} />}
    <Result result={matching} t={t} />
    <div className="config-account-actions">
      <button type="button" disabled={busy} onClick={() => measure(step)}>
        {t(matching ? 'config-radio-setup-retry-check' : 'config-radio-setup-start-check')}
      </button>
      {step === 'dtmf' && <button type="button" disabled={busy} onClick={() => measure('dtmf_full')}>
        {t('config-radio-setup-dtmf-full')}
      </button>}
    </div>
  </>;
}

export function TransmitToneStep({ draft, update, capabilities, busy, observations, test, stop, limits, t }) {
  const split = draft.tone_output === 'a' && capabilities.tx_a_gain ? 'tx_a_gain'
    : draft.tone_output === 'b' && capabilities.tx_b_gain ? 'tx_b_gain' : undefined;
  return <>
    <p>{t('config-radio-setup-instructions-signaling')}</p>
    <SetupObservations fields={[['ptt_requested'], ['physical_ptt'], ['tx_peak_dbfs', 'dbfs']]} {...{ observations, t }} />
    {capabilities.ptt ? <fieldset disabled={busy}>
      <legend>{t('config-radio-setup-signaling-level')}</legend>
      <GainInputs {...{ draft, update, limits, t }} keys={['tx_signaling_level_dbfs', ...(split ? [split] : [])]} />
      <div className="config-account-actions">
        <button type="button" onClick={() => test('signaling')}>{t('config-radio-setup-test-signaling')}</button>
        <button type="button" onClick={stop}>{t('config-radio-setup-stop')}</button>
      </div>
    </fieldset> : <p>{t('config-radio-setup-external-signaling')}</p>}
  </>;
}

export function VerifyPortStep({ draft, update, checks, observations, busy, capabilities, measure, test, stop,
  transmitTested, confirmTransmit, applyLevels, limits, t }) {
  const inputs = [
    'rx_gain_db', 'dtmf_gain_db', ...(draft.rx_ctcss_source === 'dsp' && draft.rx_tone_enabled ? ['ctcss_gain_db'] : []),
    ...(capabilities.tx_a_gain ? ['tx_a_gain'] : []), ...(capabilities.tx_b_gain ? ['tx_b_gain'] : []),
    ...(capabilities.ptt && draft.tx_tone_enabled ? ['tx_signaling_level_dbfs'] : []),
  ];
  return <>
    <p>{t('config-radio-setup-instructions-verify')}</p>
    <SetupObservations fields={[
      ['cos'], ['squelch_open'], ['ptt_requested'], ['physical_ptt'], ['voice_peak_dbfs', 'dbfs'], ['tx_peak_dbfs', 'dbfs'],
    ]} {...{ observations, t }} />
    <ul>
      {['voice', 'dtmf', ...(draft.rx_tone_enabled && draft.tone_family === 'ctcss' && draft.rx_ctcss_source === 'dsp' ? ['ctcss'] : []),
        'receive', ...(capabilities.ptt ? ['verify-transmit'] : []),
      ].map(key => <li key={key}>{t('config-radio-setup-check-' + key)}{' · '}
        {t(checks[key] === 'passed' ? 'config-radio-setup-result-passed' : 'config-radio-setup-result-needs_verification')}</li>)}
    </ul>
    <div className="config-account-actions">
      <button type="button" disabled={busy} onClick={() => measure('receive')}>{t('config-radio-setup-test-receive')}</button>
      {capabilities.ptt && <>
        <button type="button" disabled={busy} onClick={() => test('verify')}>{t('config-radio-setup-test-transmit')}</button>
        <button type="button" disabled={busy} onClick={stop}>{t('config-radio-setup-stop')}</button>
      </>}
    </div>
    {transmitTested && capabilities.ptt && <Toggle label={t('config-radio-setup-confirm-transmit')}
      value={checks['verify-transmit'] === 'passed'} change={confirmTransmit} disabled={busy} />}
    <details>
      <summary>{t('config-radio-setup-refine')}</summary>
      <fieldset disabled={busy}>
        <legend>{t('config-radio-setup-refine-levels')}</legend>
        <GainInputs {...{ draft, update, limits, t }} keys={inputs} />
        <button type="button" onClick={applyLevels}>{t('config-radio-setup-apply-levels')}</button>
      </fieldset>
    </details>
  </>;
}
