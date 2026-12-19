const MPEG2_LAYER3_BITRATE_INDEX: Record<number, number> = { 32: 4, 64: 8 }
const SAMPLE_RATE = 24_000
const SAMPLES_PER_FRAME = 576

export function silentMp3(kbps: 32 | 64, seconds: number): Buffer {
  const frameBytes = (72 * kbps * 1000) / SAMPLE_RATE
  const frames = Math.round((seconds * SAMPLE_RATE) / SAMPLES_PER_FRAME)
  const frame = Buffer.alloc(frameBytes)
  frame[0] = 0xff
  frame[1] = 0xf3
  frame[2] = (MPEG2_LAYER3_BITRATE_INDEX[kbps] << 4) | (1 << 2)
  frame[3] = 0xc4
  return Buffer.concat(Array.from({ length: frames }, () => frame))
}
