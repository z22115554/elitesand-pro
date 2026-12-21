'use strict';

// node tools/measure-vocal-presets.js <es-dsp-offline> <source.wav> [more.wav ...]
// 以引擎附的離線工具套用實際面板預設，並由 FFmpeg 量測 LUFS、真峰值。
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const presets = require('../public/js/vocal-presets');

const [executable, ...inputs] = process.argv.slice(2);
if (!executable || !inputs.length) throw Error('Specify es-dsp-offline and one or more WAV files.');
const dsp = path.resolve(executable);
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'vocal-presets-'));
function run(cmd, args) {
  const result = spawnSync(cmd, args, { cwd, encoding: 'utf8', windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(result.stderr || result.stdout);
  return result;
}

function measure(file) {
  const { stderr } = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af',
    'loudnorm=I=-18:TP=-1:LRA=11:print_format=json', '-f', 'null', '-']);
  const { input_i, input_tp } = JSON.parse(stderr.slice(stderr.lastIndexOf('{'), stderr.lastIndexOf('}') + 1));
  if (![input_i, input_tp].every(v => Number.isFinite(Number(v)))) throw Error('No measurable audio.');
  return { lufs: Number(input_i), peak: Number(input_tp) };
}

try {
  const results = [];
  for (const input of inputs) {
    // 使用短相對檔名，以支援 Windows 原生離線工具的窄字元路徑。
    // 現場引擎把輸入的單聲道複製到左右兩路，殘響與加倍會處理立體聲。
    run('ffmpeg', ['-y', '-v', 'error', '-i', path.resolve(input), '-af',
      'aformat=channel_layouts=mono,pan=stereo|c0=c0|c1=c0', '-ar', '48000', '-c:a', 'pcm_s24le', 'reference.wav']);
    const baseline = measure('reference.wav');
    for (const { id } of presets.list) {
      fs.writeFileSync(path.join(cwd, 'preset.json'), JSON.stringify(presets.build(id)));
      const render = run(dsp, ['process', '--preset', 'preset.json', 'reference.wav', 'out.wav']);
      if (render.stderr.trim()) throw Error(render.stderr);
      const metrics = measure('out.wav');
      results.push({ file: path.basename(input), inputLufs: baseline.lufs, id, ...metrics });
    }
  }
  console.log(JSON.stringify(results, null, 2));
} finally {
  fs.rmSync(cwd, { recursive: true, force: true });
}
