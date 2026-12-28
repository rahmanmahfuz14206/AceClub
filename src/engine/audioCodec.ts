// Lightweight G.711 mu-law speech codec & resampler for cross-network voice relay fallback.
// Encodes 16 kHz mono speech at 16 KB/s (2x smaller than 16-bit PCM) with zero dependencies.

const MULAW_BIAS = 0x84;
const MULAW_CLIP = 32635;

export const RELAY_SAMPLE_RATE = 16000;

export function floatToMuLaw(sample: number): number {
  const clamped = Math.max(-1, Math.min(1, sample));
  let pcm = Math.round(clamped * 32767);
  let sign = 0;

  if (pcm < 0) {
    sign = 0x80;
    pcm = -pcm;
  }
  if (pcm > MULAW_CLIP) {
    pcm = MULAW_CLIP;
  }
  pcm += MULAW_BIAS;

  let exponent = 7;
  for (let expMask = 0x4000; (pcm & expMask) === 0 && exponent > 0; exponent--, expMask >>= 1) {
    // find highest set bit
  }

  const mantissa = (pcm >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

export function muLawToFloat(muLawByte: number): number {
  const inverted = ~muLawByte & 0xff;
  const sign = inverted & 0x80;
  const exponent = (inverted >> 4) & 0x07;
  const mantissa = inverted & 0x0f;

  let sample = ((mantissa << 3) + MULAW_BIAS) << exponent;
  sample -= MULAW_BIAS;
  if (sign !== 0) {
    sample = -sample;
  }
  return sample / 32768;
}

/**
 * Downsamples a Float32 mono audio buffer from inputRate to RELAY_SAMPLE_RATE (16 kHz)
 * and encodes directly into a compact Uint8Array of G.711 mu-law bytes.
 */
export function encodePcmToMuLaw(input: Float32Array, inputRate: number): Uint8Array {
  if (input.length === 0) return new Uint8Array(0);
  if (inputRate <= RELAY_SAMPLE_RATE) {
    const out = new Uint8Array(input.length);
    for (let i = 0; i < input.length; i++) {
      out[i] = floatToMuLaw(input[i]);
    }
    return out;
  }

  const ratio = inputRate / RELAY_SAMPLE_RATE;
  const outLength = Math.floor(input.length / ratio);
  const out = new Uint8Array(outLength);

  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    out[i] = floatToMuLaw(count > 0 ? sum / count : input[start]);
  }

  return out;
}

/**
 * Decodes a G.711 mu-law Uint8Array into Float32 PCM samples at RELAY_SAMPLE_RATE (16 kHz).
 */
export function decodeMuLawToFloat32(bytes: Uint8Array): Float32Array {
  const out = new Float32Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    out[i] = muLawToFloat(bytes[i]);
  }
  return out;
}
