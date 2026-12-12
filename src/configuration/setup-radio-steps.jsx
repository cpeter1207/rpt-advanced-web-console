import { useId, useState } from 'react';
import { ctcssTonePresets } from '../generated/mapping.js';
import { dcsCodePresets } from './tone-presets.js';

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const stateLabels = {
  cos: ['carrier-absent', 'carrier-present'], squelch_open: ['closed', 'open'],
  ptt_requested: ['idle', 'requested'], physical_ptt: ['unkeyed', 'keyed'],
};

function Choice({ name, value, change, options, required, empty, disabled }) {
  return <label>{name}{' '}<select value={value ?? ''} required={required} disabled={disabled} onChange={event => change(event.target.value)}>
    {empty && <option value="">{empty}</option>}
    {options.map(([key, label, locked]) => <option key={key} value={key} disabled={locked}>{label}</option>)}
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
      const state = stateLabels[key]?.[Number(value)];
      const numeric = Number.isFinite(value) || unit === 'dbfs' && value === Number.NEGATIVE_INFINITY;
      const displayed = typeof value === 'boolean' ? t(state ? 'config-radio-setup-read-' + state : value ? 'config-on' : 'config-off')
        : numeric ? t('config-radio-setup-reading-' + unit, { value: number.format(value) })
          : t('config-radio-setup-read-unavailable');
      return <div key={key}><dt>{label}</dt><dd>{displayed}</dd></div>;
    })}
  </dl>;
}

function PortCount({ mode, setMode, t }) {
  const name = useId();
  return <fieldset>
    <legend>{t('config-radio-setup-port-count')}</legend>
    {['single', 'multiple'].map(value => <div key={value}>
      <label><input type="radio" name={name} required checked={mode === value} onChange={() => setMode(value)} />
        {t('config-radio-setup-' + value)}</label>
    </div>)}
  </fieldset>;
}

export function PortIdentityStep({ identity, update, radioless, chooseMode, mode, setMode, busy, form, advance, t }) {
  const callsignHelp = useId();
  return <form id={form} onSubmit={event => { event.preventDefault(); advance(); }}>
    <fieldset disabled={busy}>
      <legend>{t('config-port-settings')}</legend>
      <label>{t('config-collection-column-callsign')}{' '}<input required maxLength={16} pattern={String.raw`[A-Za-z0-9\/\-]+`}
        aria-describedby={callsignHelp} autoCapitalize="characters" autoCorrect="off" spellCheck={false}
        value={identity.callsign} onChange={event => update('callsign', event.target.value.toUpperCase())} /></label>
      <p id={callsignHelp} className="setup-field-hint">{t('config-radio-setup-callsign-hint')}</p>
      <label>{t('config-radio-setup-port-name')}{' '}<input required maxLength={63} value={identity.name}
        onChange={event => update('name', event.target.value)} /></label>
      {!radioless && <Choice name={t('config-radio-setup-port-mode')} value={identity.mode} change={value => update('mode', value)}
        options={[
          ['simplex', t('config-port-factory-simplex')], ['repeater', t('config-radio-setup-full-duplex')],
        ]} />}
      {chooseMode && <PortCount {...{ mode, setMode, t }} />}
    </fieldset>
  </form>;
}

const operatorPrompts = new Set(['wait_for_idle', 'key_radio', 'unkey_radio', 'open_squelch', 'close_squelch',
  'measure_noise', 'record_voice', 'send_digits', 'hold_carrier']);
const localPrompts = {
  wait_for_idle: 'release',
  unkey_radio: 'release',
  key_radio: 'press',
  record_voice: 'speak',
  hold_carrier: 'hold',
};

export function measurementPrompt(result, t, spoken = false, radioless = false) {
  const releaseAfterCtcss = result?.kind === 'ctcss' && result.state === 'needs_verification' && result.prompt === 'unkey_radio';
  if (!result || !(['waiting', 'running'].includes(result.state) || releaseAfterCtcss) || !operatorPrompts.has(result.prompt)) return undefined;
  if (radioless) {
    const local = localPrompts[result.prompt];
    return local && t('config-radio-setup-local-prompt-' + local);
  }
  let prompt = result.prompt;
  if (prompt === 'key_radio' && result.kind === 'squelch') prompt = 'key_carrier';
  if (prompt === 'send_digits' && result.kind === 'dtmf_full') prompt = 'send_full_keypad';
  return t('config-radio-setup-' + (spoken ? 'spoken-' : '') + 'prompt-' + prompt.replaceAll('_', '-'));
}

export function transmitProgress(observations, testStarted, t, spoken = false, radioless = false) {
  const requested = observations?.ptt_requested;
  if (radioless) {
    if (requested === true) return t('config-radio-setup-local-speaker-playing');
    if (testStarted && requested === false) return t('config-radio-setup-local-speaker-stopped');
    return undefined;
  }
  const physical = observations?.physical_ptt;
  let state;
  if (requested === true) state = physical === true ? 'keyed' : physical === false ? 'awaiting-key' : 'no-feedback';
  else if (requested === false && physical === true) state = 'still-keyed';
  else if (testStarted && requested === false) state = physical === false ? 'released' : 'release-unconfirmed';
  return state ? t('config-radio-setup-' + (spoken ? 'spoken-' : '') + 'ptt-' + state) : undefined;
}

function deviceNames(devices) {
  return devices.map(device => {
    const duplicate = devices.some(other => other.id !== device.id && other.label === device.label);
    const detail = [device.serial, device.location].filter(Boolean).join(' · ');
    return [device.id, duplicate ? device.label + ' · ' + (detail || device.id) : device.label];
  });
}

function usbDescription(identity) {
  if (!identity) return undefined;
  const { manufacturer, product, vendor_id: vendor, product_id: productId } = identity;
  const showId = value => typeof value === 'number' ? value.toString(16).padStart(4, '0') : value;
  return [manufacturer, product, vendor && productId && showId(vendor) + ':' + showId(productId)].filter(Boolean).join(' · ');
}

const receiverReadings = [['cos'], ['squelch_open'], ['raw_peak_dbfs', 'dbfs'], ['deemphasized_peak_dbfs', 'dbfs'], ['adc_clipped']];
const transmitReadings = [['ptt_requested'], ['physical_ptt'], ['tx_peak_dbfs', 'dbfs']];
const receiveQualifiers = {
  dsp: 'config-radio-setup-source-dsp-squelch', hardware: 'config-radio-setup-source-hardware',
  external_ctcss: 'config-radio-setup-source-external',
};

function ReceiveQualification({ session, draft, sa818Cos, hardwareCheck, t }) {
  const settings = session.settings;
  const source = settings?.cos_source;
  const qualifier = sa818Cos && source === 'hardware' && settings.cos_pin == null ? 'config-radio-setup-source-sa818'
    : Object.hasOwn(receiveQualifiers, source) ? receiveQualifiers[source] : undefined;
  const polarity = typeof settings?.cos_inverted === 'boolean' ? t(settings.cos_inverted
    ? 'config-radio-setup-polarity-low' : 'config-radio-setup-polarity-high') : undefined;
  const adjusted = ['cos_source', 'cos_pin', 'cos_inverted'].some(key => draft[key] !== settings?.[key]);
  const result = session.result;
  const activeCheck = ['waiting', 'running'].includes(result?.state) &&
    (result.kind === 'cos' && source !== 'hardware' ? 'config-radio-setup-temp-cos'
      : result.kind === 'squelch' && source !== 'dsp' ? 'config-radio-setup-temp-dsp' : undefined);
  return <fieldset>
    <legend>{t('config-radio-setup-live-receive')}</legend>
    <p>{t('config-radio-setup-applied-receive', { source: t(qualifier ?? 'config-not-set') })}</p>
    {source !== 'dsp' && qualifier && polarity && <p>{polarity}</p>}
    {adjusted && <p>{t('config-radio-setup-receive-pending')}</p>}
    {activeCheck && <p>{t(activeCheck)}</p>}
    {hardwareCheck && source === 'dsp' && polarity && <p>{t('config-radio-setup-temp-cos-polarity', { polarity })}</p>}
    <SetupObservations fields={receiverReadings} observations={session.observations} t={t} />
  </fieldset>;
}

function TransmitReadback({ observations, txProgress, t }) {
  return <>
    <SetupObservations fields={transmitReadings} {...{ observations, t }} />
    {txProgress && <p role="status">{txProgress}</p>}
  </>;
}

export function GainInputs({ keys, draft, update, limits, disabled, label, t }) {
  return keys.map(key => {
    const [min, max, step, initial] = limits[key];
    const value = draft[key] ?? initial;
    return <label key={key} className="setup-gain">
      {label ?? t('config-radio-setup-setting-' + key.replaceAll('_', '-'))}{' '}
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled}
        onChange={event => update(key, event.target.valueAsNumber)} />{' '}
      <span aria-hidden="true">{number.format(value)}</span>
    </label>;
  });
}

function ReferenceToggle({ label, requested, transmitting, busy, start, stop }) {
  return <button type="button" aria-disabled={busy && !transmitting} aria-pressed={requested}
    onClick={() => {
      if (transmitting) stop();
      else if (!busy) start();
    }}>{label}</button>;
}

function LocalAudioSetup({ session, capabilities, draft, update, busy, transmitting, requested, stop, test,
  applyLevels, voiceOutput, liveGain, limits, txProgress, t }) {
  const talkButton = session.observations?.cos;
  return <>
    {capabilities.cos && <fieldset disabled={busy || transmitting}>
      <legend>{t('config-radio-setup-local-talk-button')}</legend>
      <p>{t('config-radio-setup-local-check-talk-button')}</p>
      <dl className="setup-observations">
        <div><dt>{t('config-radio-setup-local-talk-state')}</dt><dd>{t(talkButton === true
          ? 'config-radio-setup-local-talk-down' : talkButton === false
            ? 'config-radio-setup-local-talk-up' : 'config-radio-setup-read-unavailable')}</dd></div>
      </dl>
      <Toggle label={t('config-radio-setup-local-invert-talk')} value={draft.cos_inverted}
        change={value => update('cos_inverted', value)} />
      <button type="button" onClick={applyLevels}>{t('config-radio-setup-apply-interface')}</button>
    </fieldset>}
    <fieldset>
      <legend>{t('config-radio-setup-local-speaker')}</legend>
      <p>{t('config-radio-setup-local-speaker-help')}
        {capabilities[voiceOutput] && ' ' + t('config-radio-setup-local-speaker-adjust')}</p>
      {capabilities[voiceOutput] && <GainInputs {...{ draft, limits, t }} keys={[voiceOutput]}
        label={t('config-radio-setup-local-speaker-gain')} update={liveGain ?? update}
        disabled={!liveGain && (busy || transmitting)} />}
      {txProgress && <p role="status">{txProgress}</p>}
      <ReferenceToggle {...{ busy, requested, transmitting, stop }} label={t('config-radio-setup-local-test-speaker')}
        start={() => test('reference')} />
    </fieldset>
  </>;
}

export function InterfaceStep({ devices, selected, setSelected, manual, setManual, manualOpen, toggleManual, rescan,
  acquire, changeInterface, session, interfaceName, capabilities, pins, draft, update, busy, measure, test, stop, applyLevels,
  limits, prompt, txProgress, transmitting, transmitRequested, sa818Cos, selectReceiveQualifier, confirmedPreset,
  checks = {}, adjustTransmitGain, radioFrequencyPanel, frequencyReady = true, checkingReceiver, radioOwnsTone, radioless, t }) {
  const [wiringChoice, setWiringChoice] = useState();
  const device = devices.find(item => item.id === selected);
  const presets = device?.presets;
  const typedWiring = Array.isArray(presets);
  const recommendation = typedWiring ? presets.find(item => item.id === device.recommended_preset) : undefined;
  const chosen = wiringChoice?.device === selected ? wiringChoice.preset : recommendation?.id;
  const preset = typedWiring ? presets.find(item => item.id === chosen) : undefined;
  const usb = usbDescription(device?.usb_identity);
  const controlNote = typeof device?.control_note === 'string' ? device.control_note : undefined;
  const testAvailable = Boolean(preset) || !typedWiring && !controlNote;
  const voiceOutput = draft.tone_output === 'a' ? 'tx_b_gain' : draft.tone_output === 'b' || capabilities.tx_a_gain
    ? 'tx_a_gain' : 'tx_b_gain';
  const checked = session?.observations;
  const requested = transmitRequested ?? (checked?.ptt_requested === true);
  const liveGain = requested ? adjustTransmitGain : undefined;
  const pinChoices = pins.map(pin => [pin, pin]);
  const hardwareControls = capabilities.cos && draft.cos_source !== 'dsp';
  const sa818Selected = sa818Cos && draft.cos_source === 'hardware';
  const result = session?.result;
  const passed = kind => checks[kind] === 'passed' || (result?.kind === kind && result.state === 'passed');
  const check = result?.kind;
  const hardwareCheck = check === 'cos' && ['waiting', 'running'].includes(result.state);
  const noiseLocked = passed('noise');
  const dspLocked = passed('squelch') && session?.settings?.cos_source === 'dsp';
  const dspFiltered = checks.squelch === 'not_applicable' || check === 'squelch' && result.state === 'not_applicable';
  const carrierLocked = passed('cos') || dspLocked;
  const qualifierLocked = dspLocked || (carrierLocked && session?.settings?.cos_source === 'hardware');
  const shownResult = result ?? (dspLocked ? { kind: 'squelch', state: 'passed' } : undefined);
  const dspVerified = dspLocked && Number.isFinite(session.settings?.squelch_level);
  return <>
    {!session && <p>{t('config-radio-setup-interface-start')}</p>}
    {!devices.length && <p>{t('config-radio-setup-no-interfaces')}</p>}
    {devices.length > 0 && <Choice name={t('config-radio-setup-interface')} value={selected} change={setSelected}
      options={deviceNames(devices)} empty={t('config-choose')} disabled={busy || Boolean(session)} />}
    {!session && !manualOpen && <>
      {usb && <p>{t('config-radio-setup-usb-identity', { identity: usb })}</p>}
      {controlNote && <p>{controlNote}</p>}
      {typedWiring && (presets.length ? <>
        <Choice name={t('config-radio-setup-wiring-profile')} value={preset?.id}
          change={id => setWiringChoice({ device: selected, preset: id })}
          options={presets.map(item => [item.id, item.name])} empty={t('config-choose')} disabled={busy} />
        {recommendation
          ? <p>{t('config-radio-setup-wiring-suggested', { profile: recommendation.name })}</p>
          : <p>{t('config-radio-setup-wiring-match')}</p>}
        {preset?.description && <p>{preset.description}</p>}
      </> : <p>{t('config-radio-setup-wiring-unavailable')}</p>)}
    </>}
    <div className="config-account-actions">
      {session ? <button type="button" disabled={busy} onClick={changeInterface}>{t('config-radio-setup-change-interface')}</button> : <>
        <button type="button" disabled={busy} onClick={rescan}>{t('config-setup-service-retry')}</button>
        <button type="button" disabled={busy} aria-expanded={manualOpen} onClick={toggleManual}>{t('config-radio-setup-manual')}</button>
        {selected && !manualOpen && <button type="button" disabled={busy || !testAvailable}
          onClick={() => acquire({ interface_id: selected, ...(preset && { preset: preset.id }) })}>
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
      {confirmedPreset && <p>{t('config-radio-setup-wiring-confirmed', { profile: confirmedPreset.name })}</p>}
      {radioFrequencyPanel}
    </>}
    {session && frequencyReady && (radioless ? <LocalAudioSetup {...{ session, capabilities, draft, update, busy, transmitting,
      requested, stop, test, applyLevels, voiceOutput, liveGain, limits, txProgress, t }} /> : <>
      {confirmedPreset?.prefer_hardware_cos && <p>{t('config-radio-setup-wiring-check-carrier')}</p>}
      <ReceiveQualification {...{ session, draft, sa818Cos, hardwareCheck, t }} />
      {checked?.adc_clipped && <p role="status">{t('config-radio-setup-clipping')}</p>}
      {['noise', 'cos', 'squelch'].includes(check) && <p>{t('config-radio-setup-latest-receive-check', {
        check: t('config-radio-setup-measurement-' + check),
      })}</p>}
      {dspVerified && shownResult?.kind !== 'squelch' && <p role="status">{t('config-radio-setup-squelch-verified')}</p>}
      {dspFiltered && shownResult?.kind !== 'squelch' && <p role="status">{t('config-radio-setup-result-not_applicable')}</p>}
      <Result result={shownResult} {...{ prompt, t }}
        status={dspVerified && shownResult?.kind === 'squelch' ? 'config-radio-setup-squelch-verified' : undefined} />
      <fieldset disabled={busy || transmitting}>
        <legend>{t('config-radio-setup-interface-checks')}</legend>
        <ol>
          <li>{t('config-radio-setup-noise-instructions')}</li>
          {capabilities.dsp_squelch && <li>{t('config-radio-setup-squelch-instructions')}</li>}
          {capabilities.cos && <li>{t('config-radio-setup-cos-instructions')}</li>}
        </ol>
        {radioOwnsTone && <p>{t('config-radio-setup-match-radio-tone')}</p>}
        <button type="button" disabled={noiseLocked} onClick={() => measure('noise')}>{t('config-radio-setup-noise')}</button>{' '}
        {capabilities.dsp_squelch && <button type="button" disabled={dspLocked || dspFiltered}
          onClick={() => measure('squelch')}>{t('config-radio-setup-squelch')}</button>}{' '}
        {capabilities.cos && <button type="button" disabled={carrierLocked}
          onClick={() => measure('cos')}>{t('config-radio-setup-cos')}</button>}
        {(capabilities.cos || capabilities.dsp_squelch) && <div>
          <Choice name={t('config-radio-setup-cos-source')} value={sa818Selected ? 'sa818_audio_on' : draft.cos_source}
            change={selectReceiveQualifier} disabled={qualifierLocked}
            options={[
              ...(capabilities.dsp_squelch ? [['dsp', t(receiveQualifiers.dsp)]] : []),
              ...(capabilities.cos ? [['hardware', t(receiveQualifiers.hardware), dspLocked],
                ...(!session.interface?.selected_preset ? [['sa818_audio_on', t('config-radio-setup-source-sa818'), dspLocked]] : []),
                ['external_ctcss', t(receiveQualifiers.external_ctcss), dspLocked]] : []),
            ]} empty={t('config-choose')} />
          {sa818Selected && <p>{t('config-radio-setup-sa818-cos-help')}</p>}
          {hardwareControls && !sa818Selected && pinChoices.length > 0 && <Choice name={t('config-radio-setup-cos-pin')} value={draft.cos_pin}
            change={value => update('cos_pin', value || null)} options={pinChoices} empty={t('config-radio-setup-default-cos')}
            disabled={carrierLocked} />}
          {(hardwareControls || hardwareCheck) && <Toggle label={t('config-radio-setup-cos-inverted')} value={draft.cos_inverted}
            change={value => update('cos_inverted', value)} disabled={carrierLocked} />}
        </div>}
        {capabilities.ptt && <p>{t('config-radio-setup-default-ptt')}</p>}
        <Toggle label={t('config-radio-setup-deemphasis')} value={draft.deemphasis}
          change={value => update('deemphasis', value)} disabled={dspLocked} />
        {typeof session.settings?.tx_preemphasis === 'boolean' && <Toggle label={t('config-radio-setup-preemphasis')}
          value={draft.tx_preemphasis} change={value => update('tx_preemphasis', value)} />}
        {session.interface?.audio?.playback_channels >= 2 && <Choice name={t('config-radio-setup-transmit-wiring')}
          value={draft.tone_output ?? 'shared'} change={value => update('tone_output', value)} options={[
            ['shared', t('config-radio-setup-wiring-shared')], ['b', t('config-radio-setup-wiring-tone-b')],
            ['a', t('config-radio-setup-wiring-tone-a')],
          ]} />}
        {capabilities.capture_gain && <GainInputs {...{ draft, update, limits, t }} keys={['capture_gain']} disabled={noiseLocked} />}
        <button type="button" onClick={applyLevels}>{t('config-radio-setup-apply-interface')}</button>
      </fieldset>
      {!checkingReceiver && <>
        {capabilities.ptt && <p>{t('config-radio-setup-voice-reference-instructions')}</p>}
        {capabilities[voiceOutput] && <GainInputs {...{ draft, limits, t }} keys={[voiceOutput]}
          update={liveGain ?? update} disabled={!liveGain && (busy || transmitting)} />}
        {capabilities.ptt && <>
          <TransmitReadback observations={checked} {...{ txProgress, t }} />
          <ReferenceToggle {...{ busy, requested, transmitting, stop }} label={t('config-radio-setup-test-reference')}
            start={() => test('reference')} />
        </>}
      </>}
    </>)}
  </>;
}

function Result({ result, prompt, status, t }) {
  if (!result) return <p>{t('config-radio-setup-result-needs_verification')}</p>;
  return <div role="status">
    <p>{t(status ?? 'config-radio-setup-result-' + result.state)}</p>
    {prompt && <p>{prompt}</p>}
    {Array.isArray(result.received) && result.received.length > 0 && <p>
      {t('config-radio-setup-dtmf-observed', { keys: result.received.join(' ') })}
    </p>}
  </div>;
}

function presetOptions(presets, current) {
  const choices = current != null && current !== '' && !presets.includes(current) ? [...presets, current] : presets;
  return choices.map(value => [value, String(value)]);
}

function ToneSettings({ direction, draft, update, capabilities, t }) {
  const rx = direction === 'rx';
  const enabled = direction + '_tone_enabled';
  const codeKey = direction + '_dcs_code';
  const dcs = draft[codeKey] ?? '';
  const code = dcs.replace(/[NI]$/, '');
  const polarity = dcs.endsWith('I') ? 'I' : 'N';
  const toneKey = direction + '_ctcss_hz';
  const tone = draft[toneKey];
  const empty = t('config-choose');
  return <fieldset>
    <legend>{t(rx ? 'config-radio-setup-receive-tone' : 'config-radio-setup-transmit-tone')}</legend>
    <Toggle label={t(rx ? 'config-radio-setup-enable-receive-tone' : 'config-radio-setup-enable-transmit-tone')}
      value={draft[enabled]} change={value => update(enabled, value)} />
    {draft[enabled] && (draft.tone_family === 'ctcss' ? <>
      <Choice name={t('config-radio-setup-ctcss-tone')} value={tone} required empty={empty}
        change={value => update(toneKey, value === '' ? undefined : Number(value))} options={presetOptions(ctcssTonePresets, tone)} />
      {rx && <>
        <Choice name={t('config-radio-setup-ctcss-source')} value={draft.rx_ctcss_source}
          change={value => update('rx_ctcss_source', value)} options={[
            ...(capabilities.dsp_ctcss ? [['dsp', t('config-radio-setup-source-dsp')]] : []),
            ...(capabilities.external_ctcss !== false ? [['external', t('config-radio-setup-source-external')]] : []),
          ]} />
        {draft.rx_ctcss_source === 'external' && Object.hasOwn(draft, 'rx_ctcss_inverted') && <>
          <p>{t('config-radio-setup-ctcss-dedicated-input')}</p>
          <Toggle label={t('config-radio-setup-ctcss-inverted')} value={draft.rx_ctcss_inverted}
            change={value => update('rx_ctcss_inverted', value)} />
        </>}
      </>}
    </> : <>
      <Choice name={t('config-radio-setup-dcs-code')} value={code} required empty={empty}
        change={value => update(codeKey, value ? value + polarity : undefined)} options={presetOptions(dcsCodePresets, code)} />
      <Choice name={t('config-dcs-polarity')} value={polarity} disabled={!code}
        change={value => update(codeKey, code + value)}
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
      const dedicated = capabilities.external_ctcss;
      const preferDsp = dedicated === undefined ? draft.cos_source === 'dsp' : draft.rx_ctcss_source !== 'external' || !dedicated;
      update('rx_ctcss_source', capabilities.dsp_ctcss && preferDsp ? 'dsp' : 'external');
    }
  };
  return <form id={form} onSubmit={event => { event.preventDefault(); advance(); }}>
    <fieldset disabled={busy}>
      <legend>{t('config-port-settings')}</legend>
      <p>{t('config-radio-setup-manual-frequency')}</p>
      <Choice name={t('config-radio-setup-tone-family')} value={draft.tone_family} change={chooseFamily}
        options={[
          ['none', t('config-radio-setup-squelch-carrier')], ['ctcss', t('config-radio-setup-ctcss')],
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
  ctcss: [['ctcss_detected'], ['ctcss_decoder_peak_dbfs', 'dbfs']],
};

export function CalibrationStep({ step, result, observations, draft, update, limits, busy, measure, prompt, capabilities,
  checks = {}, radioOwnsTone, radioless, t }) {
  const kind = step === 'dtmf' && result?.kind === 'dtmf_full' ? 'dtmf_full' : step;
  const matching = result?.kind === kind ? result : undefined;
  const verified = matching?.state === 'passed' || checks[step] === 'passed';
  const fullKeypadVerified = checks.dtmf_full === 'passed' || (kind === 'dtmf_full' && matching?.state === 'passed');
  const localVoice = radioless && step === 'voice';
  const decoderPeak = observations?.ctcss_decoder_peak_codes;
  const readings = step === 'ctcss' && Number.isFinite(decoderPeak) && decoderPeak >= 0
    ? { ...observations, ctcss_decoder_peak_dbfs: 20 * Math.log10(decoderPeak / 32768) } : observations;
  const deemphasis = observations?.dtmf_deemphasis;
  const showDeemphasis = step === 'dtmf' && ['enabled', 'already_deemphasized', 'inconclusive'].includes(deemphasis);
  let voiceFeedback;
  if (step === 'voice' && matching?.state === 'needs_verification') {
    if (observations?.adc_clipped) voiceFeedback = localVoice ? 'config-radio-setup-local-clipping' : 'config-radio-setup-clipping';
    else if (!Number.isFinite(observations?.voice_lufs)) {
      voiceFeedback = localVoice ? 'config-radio-setup-local-voice-not-measured' : 'config-radio-setup-voice-not-measured';
    } else voiceFeedback = 'config-radio-setup-voice-outside-targets';
  }
  return <>
    <p>{t(localVoice ? 'config-radio-setup-local-voice-help' : step === 'voice' && radioOwnsTone
      ? 'config-radio-setup-instructions-voice-radio-tone' : 'config-radio-setup-instructions-' + step)}</p>
    {step === 'ctcss' && <p>{t('config-radio-setup-configured-ctcss', { tone: draft.rx_ctcss_hz })}</p>}
    {calibrationObservations[step].length > 0 && <SetupObservations observations={readings} t={t} fields={calibrationObservations[step]} />}
    {voiceFeedback && <p>{t(voiceFeedback)}</p>}
    {localVoice && capabilities.capture_gain && <GainInputs {...{ draft, update, limits, t }} keys={['capture_gain']}
      label={t('config-radio-setup-local-microphone-input')} disabled={busy || verified} />}
    {localVoice && <GainInputs {...{ draft, update, limits, t }} keys={['rx_gain_db']}
      label={t('config-radio-setup-local-microphone-gain')} disabled={busy || verified} />}
    <Result result={matching ?? (verified ? { state: 'passed' } : undefined)} {...{ prompt, t }} />
    {showDeemphasis && <p role="status">{t('config-radio-setup-dtmf-deemphasis-' + deemphasis.replaceAll('_', '-'))}</p>}
    {showDeemphasis && observations.dtmf_deemphasis_changed && checks.voice === 'needs_verification' &&
      <p>{t('config-radio-setup-dtmf-deemphasis-recheck-voice')}</p>}
    <div className="config-account-actions">
      <button type="button" disabled={busy || verified} onClick={() => measure(step)}>
        {t(matching ? 'config-radio-setup-retry-check' : 'config-radio-setup-start-check')}
      </button>
      {step === 'dtmf' && <button type="button" disabled={busy || fullKeypadVerified} onClick={() => measure('dtmf_full')}>
        {t('config-radio-setup-dtmf-full')}
      </button>}
    </div>
  </>;
}

export function TransmitToneStep({ draft, capabilities, busy, observations, test, stop, limits, txProgress, transmitting,
  adjustTransmitGain, t }) {
  const split = draft.tone_output === 'a' && capabilities.tx_a_gain ? 'tx_a_gain'
    : draft.tone_output === 'b' && capabilities.tx_b_gain ? 'tx_b_gain' : undefined;
  const requested = observations?.ptt_requested === true;
  const ctcss = draft.tone_family === 'ctcss';
  const levelDraft = ctcss && draft.tx_signaling_level_dbfs == null ? { ...draft, tx_signaling_level_dbfs: -24.5 } : draft;
  const sharedPreviewCapped = ctcss && requested && draft.tone_output === 'shared' && levelDraft.tx_signaling_level_dbfs > -3.1;
  return <>
    <p>{t(ctcss ? 'config-radio-setup-instructions-ctcss-transmit' : 'config-radio-setup-instructions-signaling')}</p>
    <TransmitReadback {...{ observations, txProgress, t }} />
    {capabilities.ptt ? <fieldset>
      <legend>{t('config-radio-setup-signaling-level')}</legend>
      <GainInputs draft={levelDraft} {...{ limits, t }} keys={[...(split ? [split] : []), 'tx_signaling_level_dbfs']}
        update={adjustTransmitGain} />
      {sharedPreviewCapped && <p role="status">{t('config-radio-setup-ctcss-shared-preview-cap')}</p>}
      <div className="config-account-actions">
        <ReferenceToggle {...{ busy, requested, transmitting, stop }} label={t('config-radio-setup-test-signaling')}
          start={() => test('signaling')} />
      </div>
    </fieldset> : <p>{t('config-radio-setup-external-signaling')}</p>}
  </>;
}

function summaryStatus(key, state) {
  if (state === 'passed') {
    return key === 'reference' || key === 'signaling' ? 'run' : 'passed';
  }
  if (state === 'not_applicable') return state;
  return state ? 'needs_verification' : 'not-run';
}

function reviewTone(draft, direction, t) {
  if (!draft[direction + '_tone_enabled']) return t('config-rig-none');
  if (draft.tone_family === 'ctcss' && Number.isFinite(draft[direction + '_ctcss_hz'])) {
    return t('config-radio-setup-review-ctcss', { tone: draft[direction + '_ctcss_hz'] });
  }
  if (draft.tone_family === 'dcs' && draft[direction + '_dcs_code']) {
    return t('config-radio-setup-review-dcs', { code: draft[direction + '_dcs_code'] });
  }
  return t('config-not-set');
}

export function VerifyPortStep({ identity, operation, interfaceName, draft, checks, capabilities, radioless, t }) {
  const settingsHeading = useId();
  const settings = [
    ['config-collection-column-callsign', identity.callsign],
    ['config-radio-setup-port-name', identity.name],
    ...(interfaceName ? [['config-radio-setup-interface', interfaceName]] : []),
    ...(!radioless ? [
      ['config-radio-setup-port-mode', t(operation === 'repeater' ? 'config-radio-setup-full-duplex' : 'config-port-factory-simplex')],
      ['config-radio-setup-receive-tone', reviewTone(draft, 'rx', t)],
      ['config-radio-setup-transmit-tone', reviewTone(draft, 'tx', t)],
    ] : []),
  ];
  const stages = radioless ? ['voice', 'reference'] : [
    'noise',
    ...(capabilities.dsp_squelch ? ['squelch'] : []),
    ...(capabilities.cos && checks.squelch !== 'passed' ? ['cos'] : []),
    ...(capabilities.ptt ? ['reference'] : []),
    'voice', 'dtmf',
    ...(draft.rx_tone_enabled && draft.tone_family === 'ctcss' && draft.rx_ctcss_source === 'dsp' ? ['ctcss'] : []),
    ...(capabilities.ptt && draft.tone_family !== 'none' && draft.tx_tone_enabled ? ['signaling'] : []),
  ];
  return <>
    <p>{t('config-radio-setup-instructions-verify')}</p>
    <section aria-labelledby={settingsHeading}>
      <h4 id={settingsHeading}>{t('config-radio-setup-review-settings')}</h4>
      <dl className="setup-observations">
        {settings.map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd><bdi>{value}</bdi></dd></div>)}
      </dl>
    </section>
    <h4>{t('config-radio-setup-review-checks')}</h4>
    <ul>
      {stages.map(key => <li key={key}>{t('config-radio-setup-check-' + (radioless ? 'local-' : '') + key)}{' · '}
        {t('config-radio-setup-result-' + summaryStatus(key, checks[key]))}</li>)}
    </ul>
  </>;
}
