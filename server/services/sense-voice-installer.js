'use strict';

// SenseVoice-Small © Alibaba Group / FunAudioLLM, sherpa-onnx export by k2-fsa.
// https://github.com/modelscope/FunASR/blob/main/MODEL_LICENSE
const fs = require('fs');
const path = require('path');
const { fetchToFile } = require('./ai-runtime-provider');
const { inspectDiskSpace } = require('./disk-space');
const { assertAiStorageWritable } = require('../utils/app-paths');

const assets = [
  {
    name: 'model.int8.onnx',
    url: 'https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/2365baeacb507f821a0c8120fcee3d484dba7a07/model.int8.onnx',
    size: 239233841,
    sha256: 'c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51',
  },
  {
    name: 'chn_jpn_yue_eng_ko_spectok.bpe.model',
    url: 'https://huggingface.co/FunAudioLLM/SenseVoiceSmall/resolve/4fc3c8672be577c524b60dc91b119a70f164ded1/chn_jpn_yue_eng_ko_spectok.bpe.model',
    size: 377341,
    sha256: 'aa87f86064c3730d799ddf7af3c04659151102cba548bce325cf06ba4da4e6a8',
  },
];
const bytes = assets.reduce((sum, asset) => sum + asset.size, 0);
const revision = assets.map(a => a.sha256.slice(0, 12)).join('-');
const directory = root => path.join(root, 'sensevoice-' + revision);

function installed(root) {
  const dir = directory(root);
  try {
    if (!assets.every(a => fs.statSync(path.join(dir, a.name)).size === a.size)) return null;
    return { model: path.join(dir, assets[0].name), bpe: path.join(dir, assets[1].name), device: 'cpu' };
  } catch (_) { return null; }
}

// Called under the align pack's single-flight guard. Only a verified pair becomes visible.
async function install(root, { abortSignal, onProgress, fetchFileImpl = fetchToFile, inspect = inspectDiskSpace } = {}) {
  if (installed(root)) return;
  assertAiStorageWritable();
  if (inspect(root, { thresholdBytes: bytes }).low) {
    throw Object.assign(new Error('DISK_FULL'), { code: 'DISK_FULL' });
  }
  const dest = directory(root);
  const staging = dest + '.download';
  const remove = dir => fs.promises.rm(dir, { force: true, recursive: true });
  await remove(staging);
  await fs.promises.mkdir(staging, { recursive: true });
  let complete = 0;
  try {
    for (const asset of assets) {
      abortSignal?.throwIfAborted();
      const file = path.join(staging, asset.name);
      const result = await fetchFileImpl(asset.url, file, {
        maxBytes: asset.size, abortSignal,
        onProgress: p => onProgress?.({ downloadedBytes: complete + p.downloadedBytes, totalBytes: bytes }),
      });
      if (result.sha256 !== asset.sha256 || (await fs.promises.stat(file)).size !== asset.size) {
        throw new Error('SenseVoice SHA-256 / size mismatch');
      }
      complete += asset.size;
    }
    abortSignal?.throwIfAborted();
    if (installed(root)) return;
    await fs.promises.writeFile(path.join(staging, 'NOTICE.txt'), [
      'SenseVoice-Small by FunAudioLLM, sherpa-onnx export by k2-fsa',
      'https://github.com/modelscope/FunASR/blob/main/MODEL_LICENSE',
      ...assets.map(a => a.url),
    ].join('\n'));
    await remove(dest);
    await fs.promises.rename(staging, dest);
  } finally {
    await remove(staging);
  }
}

module.exports = { installed, install, bytes };
