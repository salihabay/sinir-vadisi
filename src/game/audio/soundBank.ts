export type NoiseColor = 'white' | 'pink'
type Sweep = readonly [from: number, to: number]

interface Envelope {
  frequencies: Sweep
  length: number
  level: number
  delay: number
  attack: number
}

export type Layer = Envelope & (
  | { color: NoiseColor; filter: BiquadFilterType; resonance: number }
  | { wave: OscillatorType }
)

function noise(
  color: NoiseColor, filter: BiquadFilterType, frequencies: Sweep, length: number, level: number,
  delay = 0, attack = 0.004, resonance = 0.85,
): Layer {
  return { color, filter, frequencies, length, level, delay, attack, resonance }
}

function tone(
  wave: OscillatorType, frequencies: Sweep, length: number, level: number, delay = 0, attack = 0.008,
): Layer {
  return { wave, frequencies, length, level, delay, attack }
}

export const soundBank = {
  wood: [
    noise('pink', 'lowpass', [930, 310], 0.17, 0.52),
    noise('white', 'bandpass', [1940, 1080], 0.048, 0.26),
    tone('sine', [135, 72], 0.11, 0.27),
  ],
  ore: [
    noise('white', 'bandpass', [2720, 1250], 0.105, 0.48),
    tone('sine', [1230, 1110], 0.18, 0.11),
    noise('pink', 'lowpass', [840, 310], 0.17, 0.33, 0.014),
  ],
  forage: [
    noise('pink', 'bandpass', [2050, 1020], 0.14, 0.35, 0, 0.018),
    noise('white', 'highpass', [2600, 1850], 0.075, 0.13, 0.045),
  ],
  hammer: [
    noise('pink', 'lowpass', [940, 220], 0.21, 0.55),
    tone('triangle', [190, 92], 0.11, 0.16),
    noise('white', 'bandpass', [2200, 840], 0.072, 0.25, 0.017),
  ],
  'worker-hit': [
    noise('pink', 'lowpass', [1180, 340], 0.14, 0.50),
    tone('sine', [162, 85], 0.11, 0.24),
    noise('white', 'bandpass', [1750, 830], 0.072, 0.22),
  ],
  sword: [
    noise('white', 'bandpass', [980, 3900], 0.095, 0.48, 0, 0.035, 1.1),
    noise('white', 'highpass', [3600, 2000], 0.083, 0.31, 0.06),
    tone('sine', [1580, 1490], 0.19, 0.16, 0.058),
    tone('sine', [2250, 2130], 0.12, 0.082, 0.064),
    noise('pink', 'bandpass', [660, 260], 0.21, 0.57, 0.048),
    tone('triangle', [191, 106], 0.15, 0.21, 0.052, 0.003),
  ],
  bow: [
    noise('pink', 'bandpass', [340, 1520], 0.13, 0.32, 0, 0.043, 2),
    tone('triangle', [478, 177], 0.12, 0.20, 0.055, 0.004),
    noise('white', 'bandpass', [3120, 1790], 0.10, 0.37, 0.052, 0.01),
    tone('sine', [325, 133], 0.18, 0.26, 0.048, 0.003),
    noise('pink', 'highpass', [2050, 710], 0.17, 0.22, 0.07, 0.017),
  ],
  'tower-shot': [
    noise('pink', 'bandpass', [730, 246], 0.24, 0.62),
    tone('triangle', [290, 95], 0.22, 0.35, 0.015, 0.003),
    noise('white', 'bandpass', [3550, 1170], 0.18, 0.45, 0.034, 0.014),
    noise('pink', 'lowpass', [440, 105], 0.31, 0.24, 0.08),
  ],
  'arrow-hit': [
    noise('pink', 'lowpass', [1050, 290], 0.12, 0.58),
    noise('white', 'bandpass', [2380, 1540], 0.046, 0.26),
    tone('sine', [220, 99], 0.075, 0.24),
    noise('pink', 'bandpass', [420, 175], 0.16, 0.39, 0.012),
  ],
  shield: [
    noise('pink', 'lowpass', [760, 155], 0.29, 0.66),
    tone('sine', [112, 49], 0.29, 0.36),
    noise('white', 'bandpass', [1140, 525], 0.10, 0.27),
    noise('pink', 'bandpass', [420, 190], 0.29, 0.24, 0.12, 0.018),
    tone('triangle', [391, 211], 0.26, 0.21, 0.035),
  ],
  blade: [
    noise('white', 'bandpass', [1810, 5780], 0.084, 0.47, 0, 0.015),
    noise('white', 'bandpass', [3200, 1770], 0.052, 0.36, 0.041),
    tone('triangle', [835, 420], 0.072, 0.10, 0.045),
    noise('pink', 'bandpass', [720, 244], 0.14, 0.44, 0.036),
  ],
  cavalry: [
    noise('pink', 'bandpass', [950, 430], 0.12, 0.46),
    tone('sine', [135, 61], 0.12, 0.25, 0.045),
    noise('pink', 'lowpass', [765, 267], 0.13, 0.39, 0.072),
    noise('white', 'bandpass', [1080, 4520], 0.13, 0.47, 0.055, 0.036),
    tone('sine', [1810, 1390], 0.14, 0.13, 0.14),
    tone('sine', [102, 52], 0.19, 0.31, 0.14, 0.004),
  ],
  'structure-hit': [
    noise('pink', 'lowpass', [1180, 165], 0.33, 0.65, 0, 0.012),
    tone('sine', [126, 47], 0.26, 0.46, 0, 0.007),
    noise('white', 'bandpass', [2750, 510], 0.18, 0.42, 0.02),
    noise('pink', 'bandpass', [430, 189], 0.32, 0.29, 0.10, 0.02),
  ],
  ram: [
    noise('pink', 'lowpass', [760, 106], 0.42, 0.68, 0, 0.012),
    tone('sine', [117, 40], 0.43, 0.56, 0, 0.008),
    tone('triangle', [278, 111], 0.24, 0.28, 0.013, 0.006),
    noise('white', 'bandpass', [1950, 465], 0.23, 0.49, 0.025),
    noise('pink', 'bandpass', [461, 237], 0.29, 0.37, 0.13, 0.013),
    noise('pink', 'lowpass', [300, 119], 0.41, 0.22, 0.22, 0.025),
  ],
  fall: [
    noise('pink', 'lowpass', [800, 225], 0.22, 0.49),
    tone('sine', [104, 52], 0.16, 0.23),
    noise('white', 'bandpass', [1290, 680], 0.12, 0.14, 0.04),
  ],
  collapse: [
    noise('pink', 'lowpass', [1150, 85], 1.19, 0.75, 0, 0.065),
    tone('sine', [112, 32], 0.95, 0.57, 0.02, 0.047),
    tone('triangle', [208, 57], 0.6, 0.30, 0.08, 0.045),
    noise('white', 'bandpass', [2240, 550], 0.35, 0.55, 0.12),
    noise('pink', 'bandpass', [830, 240], 0.32, 0.55, 0.26, 0.014),
    noise('white', 'bandpass', [1810, 525], 0.31, 0.43, 0.43, 0.015),
    tone('sine', [80, 41], 0.55, 0.32, 0.39, 0.04),
    noise('pink', 'lowpass', [740, 170], 1.08, 0.52, 0.46, 0.12),
    noise('white', 'lowpass', [2080, 250], 1.24, 0.27, 0.53, 0.13),
  ],
  raid: [
    tone('triangle', [113, 105], 0.86, 0.38, 0, 0.09),
    tone('sine', [226, 211], 0.79, 0.23, 0.05, 0.10),
    tone('sine', [336, 317], 0.57, 0.12, 0.09, 0.12),
    noise('pink', 'lowpass', [680, 340], 0.80, 0.20, 0.04, 0.08),
    tone('sine', [92, 42], 0.33, 0.37, 0.33, 0.012),
    noise('pink', 'bandpass', [485, 200], 0.29, 0.33, 0.34),
    tone('triangle', [168, 146], 0.67, 0.31, 0.36, 0.10),
    tone('sine', [102, 44], 0.45, 0.46, 0.73, 0.016),
    noise('pink', 'lowpass', [542, 128], 0.54, 0.46, 0.73, 0.012),
  ],
  complete: [
    noise('pink', 'bandpass', [1050, 440], 0.14, 0.18),
    tone('triangle', [310, 306], 0.23, 0.14, 0.015),
    tone('sine', [464, 455], 0.25, 0.13, 0.085),
  ],
  command: [
    noise('white', 'bandpass', [1330, 810], 0.058, 0.30),
    tone('sine', [270, 130], 0.075, 0.11),
  ],
} satisfies Record<string, readonly Layer[]>

export type Cue = keyof typeof soundBank
