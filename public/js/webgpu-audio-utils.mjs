// Song-sized CPU buffers have a fixed admission budget. This is not a free
// VRAM estimate: model/GPU admission still uses the existing canary.
export const AUDIO_SAMPLE_RATE = 44100;
export const MAX_AUDIO_SECONDS = 600;
export const MAX_ENCODED_AUDIO_BYTES = 96 * 1024 * 1024;

function audioError(code, message) { return Object.assign(new Error(message), { code }); }

export function assertAudioSeconds(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) throw audioError('invalid_audio', '無法確認音檔長度，改用 CPU 處理');
  if (seconds > MAX_AUDIO_SECONDS) throw audioError('input_too_large', '音檔超過 WebGPU 長度上限，改用 CPU 處理');
  return seconds;
}

export function assertEncodedAudioBytes(bytes) {
  if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > MAX_ENCODED_AUDIO_BYTES) {
    throw audioError('input_too_large', '音檔超過 WebGPU 大小上限，改用 CPU 處理');
  }
}

export async function readBoundedAudio(response) {
  const advertised = response.headers?.get('content-length');
  const advertisedSize = advertised == null ? 0 : Number(advertised);
  if (advertised != null) {
    try { assertEncodedAudioBytes(advertisedSize); }
    catch (error) { try { await response.body?.cancel?.(); } catch (_) {} throw error; }
  }
  // An arrayBuffer() fallback would remove the body-size boundary.
  const reader = response.body?.getReader?.();
  if (!reader) throw audioError('invalid_audio', '無法安全讀取音檔，改用 CPU 處理');
  const chunks = [];
  const coding = response.headers?.get('content-encoding');
  const hasKnownBodySize = advertisedSize > 0 && (!coding || coding.toLowerCase() === 'identity');
  let direct = null;
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const nextSize = size + value.byteLength;
      assertEncodedAudioBytes(nextSize);
      // Local audio responses normally know their exact size. Write directly into
      // the output instead of retaining a song's worth of chunks for a second copy.
      if (!size && hasKnownBodySize && nextSize > 0 && nextSize <= advertisedSize) {
        direct = new Uint8Array(advertisedSize);
      }
      if (direct && nextSize <= direct.length) {
        direct.set(value, size);
      } else {
        // A length hint never decides how much to read or how many bytes to return.
        if (direct) {
          chunks.push(direct.subarray(0, size));
          direct = null;
        }
        chunks.push(value);
      }
      size = nextSize;
    }
  } catch (error) {
    try { await reader.cancel(); } catch (_) {}
    throw error;
  } finally { reader.releaseLock(); }
  if (direct) return size === direct.length ? direct.buffer : direct.slice(0, size).buffer;
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes.buffer;
}

export function normalizePeakInPlace(input, maxPeak = 0.9, minPeak) {
  let peak = 0;
  for (let i = 0; i < input.length; i++) peak = Math.max(peak, Math.abs(input[i]));
  let scale = 1;
  if (peak > maxPeak) scale = maxPeak / peak;
  else if (peak > 0 && minPeak !== undefined && peak < minPeak) scale = minPeak / peak;
  if (scale !== 1) for (let i = 0; i < input.length; i++) input[i] *= scale;
  return input;
}

export function subtractInPlace(mixture, rawVocals) {
  for (let i = 0; i < mixture.length; i++) mixture[i] -= rawVocals[i];
  return mixture;
}

export function finalizeStereoOverlapInPlace(target, monoCounter) {
  for (let channel = 0; channel < 2; channel++) {
    const offset = channel * monoCounter.length;
    for (let i = 0; i < monoCounter.length; i++) target[offset + i] /= Math.max(monoCounter[i], 1e-10);
  }
  return target;
}
