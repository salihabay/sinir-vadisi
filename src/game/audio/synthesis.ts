import { soundBank, type Cue, type NoiseColor } from './soundBank'

export function createNoise(context: BaseAudioContext): Record<NoiseColor, AudioBuffer> {
  const length = Math.ceil(context.sampleRate * 2.5)
  const white = context.createBuffer(1, length, context.sampleRate)
  const pink = context.createBuffer(1, length, context.sampleRate)
  const whiteSamples = white.getChannelData(0)
  const pinkSamples = pink.getChannelData(0)
  let slow = 0, mid = 0, fast = 0
  for (let i = 0; i < length; i++) {
    const sample = Math.random() * 2 - 1
    whiteSamples[i] = sample
    // Approximate pink noise with three overlapping low-pass responses.
    slow = 0.99765 * slow + sample * 0.099046
    mid = 0.963 * mid + sample * 0.296516
    fast = 0.57 * fast + sample * 1.052691
    pinkSamples[i] = (slow + mid + fast + sample * 0.1848) * 0.21
  }
  return { white, pink }
}

export function makeMaster(context: BaseAudioContext): GainNode {
  const master = context.createGain()
  const compressor = context.createDynamicsCompressor()
  compressor.threshold.value = -20
  compressor.knee.value = 13
  compressor.ratio.value = 10
  compressor.attack.value = 0.003
  compressor.release.value = 0.14
  // The final ceiling also catches transients during the compressor's attack.
  const ceiling = context.createWaveShaper()
  ceiling.curve = Float32Array.from({ length: 4097 }, (_, i) => 0.84 * Math.tanh((i / 2048 - 1) * 1.35))
  ceiling.oversample = '2x'
  master.connect(compressor).connect(ceiling).connect(context.destination)
  return master
}

export function synthesize(
  context: BaseAudioContext, destination: AudioNode, bank: Record<NoiseColor, AudioBuffer>,
  cue: Cue, startTime: number, level: number, stereo: number, onEnded: () => void,
): () => void {
  const bus = context.createGain()
  const pan = context.createStereoPanner()
  pan.pan.value = stereo
  bus.gain.value = level
  bus.connect(pan).connect(destination)
  const sources: AudioScheduledSourceNode[] = []
  const pitch = 0.91 + Math.random() * 0.18
  let remaining = soundBank[cue].length

  for (const layer of soundBank[cue]) {
    const start = startTime + layer.delay
    const end = start + layer.length
    const envelope = context.createGain()
    const [from, to] = layer.frequencies
    const setSweep = (frequency: AudioParam) => {
      frequency.setValueAtTime(from * pitch, start)
      frequency.exponentialRampToValueAtTime(to * pitch, end)
    }
    let source: AudioScheduledSourceNode
    let filter: BiquadFilterNode | undefined
    if ('color' in layer) {
      const noise = context.createBufferSource()
      noise.buffer = bank[layer.color]
      noise.playbackRate.value = pitch
      filter = context.createBiquadFilter()
      filter.type = layer.filter
      filter.Q.value = layer.resonance
      setSweep(filter.frequency)
      noise.connect(filter).connect(envelope)
      source = noise
    } else {
      const oscillator = context.createOscillator()
      oscillator.type = layer.wave
      setSweep(oscillator.frequency)
      oscillator.connect(envelope)
      source = oscillator
    }
    envelope.gain.setValueAtTime(0.0001, start)
    envelope.gain.exponentialRampToValueAtTime(layer.level, start + layer.attack)
    envelope.gain.exponentialRampToValueAtTime(0.0001, end)
    envelope.connect(bus)
    source.onended = () => {
      source.onended = null
      source.disconnect()
      filter?.disconnect()
      envelope.disconnect()
      if (--remaining === 0) {
        bus.disconnect()
        pan.disconnect()
        onEnded()
      }
    }
    if (source instanceof AudioBufferSourceNode) source.start(start, Math.random() * 0.34)
    else source.start(start)
    source.stop(end + 0.007)
    sources.push(source)
  }

  return () => {
    const now = context.currentTime
    bus.gain.setTargetAtTime(0, now, 0.008)
    for (const source of sources) {
      if (source.onended) source.stop(now + 0.028)
    }
  }
}
