import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react"

// Apply receive volume to the samples while retaining the element's sink selection.
export function useSpeakerPlayback(input, gain) {
  const active = useRef(null)
  const [output, setOutput] = useState(null)
  const supported = typeof globalThis.AudioContext === "function"
  const initializeGain = useEffectEvent(level => { level.gain.value = gain })

  const resume = useCallback(() => {
    const context = active.current?.context
    if (context && context.state !== "running") void context.resume().catch(() => {})
  }, [])

  const stop = useCallback(() => {
    const bridge = active.current
    if (!bridge) return
    active.current = null
    const { input, receiver, context, source, level, stream, update } = bridge
    receiver.pause()
    receiver.srcObject = null
    context.removeEventListener("statechange", update)
    source.disconnect()
    level.disconnect()
    for (const track of stream.getTracks()) track.stop()
    void context.close().catch(() => {})
    setOutput({ input })
  }, [])

  useEffect(() => {
    if (!input || !supported) return
    let receiver, context, source, level, destination
    try {
      // Some browsers only deliver remote PCM while an element plays that track.
      receiver = new Audio()
      receiver.muted = true
      receiver.srcObject = input
      context = new AudioContext()
      source = context.createMediaStreamSource(input)
      level = context.createGain()
      initializeGain(level)
      destination = context.createMediaStreamDestination()
      destination.channelCount = 1
      source.connect(level).connect(destination)
    } catch {
      if (receiver) receiver.srcObject = null
      for (const track of destination?.stream.getTracks() ?? []) track.stop()
      if (context) void context.close().catch(() => {})
      setOutput({ input })
      return
    }

    const bridge = { input, receiver, context, source, level, stream: destination.stream, update }
    function update() {
      if (active.current !== bridge) return
      const running = context.state === "running"
      setOutput({ input, bridge: running ? bridge : null, waiting: !running && context.state !== "closed" })
    }
    active.current = bridge
    void receiver.play().then(() => {
      if (active.current !== bridge) return
      context.addEventListener("statechange", update)
      update()
      resume()
    }, () => {
      if (active.current === bridge) stop()
    })
    return stop
  }, [input, resume, stop, supported])

  useEffect(() => {
    if (active.current) active.current.level.gain.value = gain
  }, [gain])

  const current = output?.input === input ? output : null
  return { bridge: current?.bridge, waiting: current?.waiting, resume, stop,
    pending: Boolean(input && supported && !current) }
}
