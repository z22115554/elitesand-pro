"""Run with python -B tests/align_worker_test.py (NumPy, no model download)."""
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'ai'))
import align_worker as worker


class AlignmentTests(unittest.TestCase):
    def test_dynamic_band(self):
        units = [dict(line=i, s=t, e=t+1, ids=[i+1]) for i, t in enumerate([1, 4])]
        lp = np.full((3, 2000), -20.0)
        lp[0] = 0
        for token, frame in [(1, 100), (2, 1600)]:
            lp[0, frame] = -20
            lp[token, frame] = 0
        fixed, _ = worker.ctc_align(lp, units, 0, 8)
        self.assertNotEqual(fixed.get(1), 16000)
        dynamic, _ = worker.ctc_align(lp, units, 0, 8, [0, -12000])
        self.assertEqual(dynamic, {0: 1000, 1: 16000})
        self.assertEqual(worker.ctc_align(lp, units, 0, 1, [0, -90000]), ({}, {}))
        with self.assertRaises(ValueError):
            worker.handle(dict(op='lines', lines=[{}], lineBaseOffsets=[]))

    def test_sentencepiece(self):
        sp = Mock()
        sp.is_unknown.return_value = sp.is_control.return_value = False
        sp.encode.return_value = [2, 3]
        with patch.object(worker, 'tokenizer', return_value=sp):
            for lang, text in [('ja', 'はな'), ('ko', '사랑'), ('en', 'singing')]:
                rows = [dict(time=1000, duration=2000, text=text)]
                units = worker.lyric_units(rows, lang)
                sp.encode.assert_called_with(text, out_type=int)
                self.assertEqual([u['ids'] for u in units], [[2], [3]])
                self.assertEqual(units[1]['s'], 2)
            sp.is_unknown.return_value = True
            self.assertEqual(worker.lyric_units(rows, 'en'), [])
            sp.is_unknown.return_value = False
            sp.encode.side_effect = [[2], [0], [3]]
            rows = [dict(text='ab', words=[dict(text=c, duration=500) for c in 'ab']), dict(text='c')]
            self.assertEqual([u['line'] for u in worker.lyric_units(rows, 'ko')], [1])

    def test_mixed_global(self):
        sp = Mock()
        sp.is_unknown.return_value = sp.is_control.return_value = False
        sp.encode.return_value = [4, 0, 7]
        with patch.object(worker, 'tokenizer', return_value=sp):
            for prefix, lang in [('사랑해요', 'en'), ('歌います', 'ja')]:
                lines = [dict(text=prefix * 3 + ' singing in the rain together', time=0, duration=3000)]
                self.assertEqual(worker.sense_language(lines, lang), 'auto')
                units = worker.lyric_units(lines, 'auto', scoring=True)
                self.assertEqual([(u['ids'], u['s']) for u in units], [([4], 0), ([7], 2)])
                self.assertEqual(worker.lyric_units(lines, 'auto'), [])
                self.assertEqual(worker.sense_language(lines, 'zh'), 'zh')

    def test_korean_english_score_keeps_scripts_and_digits(self):
        sp = Mock()
        sp.encode.return_value = [4, 9, 2]
        sp.is_unknown.return_value = sp.is_control.return_value = False
        lines = [dict(text='POWER! 사랑 82')]
        with patch.object(worker, 'tokenizer', return_value=sp):
            worker.lyric_units(lines, 'auto', scoring=True)
            sp.encode.assert_called_with('power  사랑 82', out_type=int)
            worker.lyric_units(lines, 'auto')
            sp.encode.assert_called_with('POWER! 사랑 82', out_type=int)

    def test_cpu_session(self):
        ort = Mock()
        ort.InferenceSession.return_value.get_providers.return_value = ['CPUExecutionProvider']
        with patch.dict(sys.modules, {'onnxruntime': ort}), patch.object(worker, '_session', None), patch.object(worker, 'DEVICE', 'cpu'):
            worker.session()
            opts = ort.SessionOptions.return_value
            self.assertEqual(opts.intra_op_num_threads, 2)
            self.assertEqual(opts.inter_op_num_threads, 1)
            self.assertEqual(ort.InferenceSession.call_args.kwargs['providers'], ['CPUExecutionProvider'])

    def test_independent_twin_peaks(self):
        prob = np.zeros((2, 13000))
        units = [dict(s=60, e=60.03, ids=[1])]
        prob[1, 5000:5003] = 1
        prob[1, 6000:6003] = 0.94
        self.assertEqual(worker.global_offset(prob, units, segment=True)['pairedOffsetMs'], 0)
        self.assertNotIn('pairedOffsetMs', worker.global_offset(prob, units))
        prob[1, 7000:7003] = 0.9
        self.assertNotIn('pairedOffsetMs', worker.global_offset(prob, units, segment=True))

    def test_score_version_chinese(self):
        units = [dict(line=i // 5, s=i / 10, e=(i + 1) / 10, ids=[1]) for i in range(80)]
        with patch.object(worker, 'global_offset', side_effect=lambda p, u, **kw: dict(units=len(u))):
            self.assertEqual([s['units'] for s in worker.score_version(None, units)['segments']], [20]*4)
            self.assertNotIn('segments', worker.score_version(None, units[:79]))

    def test_cached_subset(self):
        cached = (('track', 'auto'), {0: 0, 7: 1, 8: 2}, np.zeros((3, 20)), 120)
        with patch.object(worker, '_sense_cache', cached):
            units = [dict(ids=[8])]
            result, stride = worker.sense_posteriors(dict(cacheKey='track'), units, 'auto')
            self.assertEqual((units[0]['ids'], stride), ([2], 6))
            self.assertIs(result, cached[2])

    def test_sense_export_contract(self):
        model = Mock()
        model.get_modelmeta.return_value.custom_metadata_map = dict(
            model_type='sense_voice_ctc', normalize_samples='0', lfr_window_size='7',
            lfr_window_shift='6', vocab_size='5', neg_mean=','.join(['0']*560),
            inv_stddev=','.join(['1']*560), lang_ja='11', without_itn='15')
        def run(outputs, feeds):
            self.assertEqual(outputs, ['logits'])
            self.assertEqual(feeds['x'].shape[-1], 560)
            self.assertEqual(feeds['language'].item(), 11)
            logits = np.zeros((1, feeds['x'].shape[1]+4, 5))
            logits[:, :, 0] = 8
            logits[0, 4+33+10, 4] = 20
            return [logits]
        model.run.side_effect = run
        units = [dict(line=0, s=0.6, e=1, ids=[4])]
        with tempfile.TemporaryDirectory() as tmp, patch.object(worker, 'session', return_value=model), \
                patch.object(worker, 'tokenizer') as sp, patch.object(worker, 'fbank') as fb:
            fb.return_value = np.zeros((4000, 80), np.float32)
            sp.return_value.get_piece_size.return_value = 5
            pcm = Path(tmp) / 'audio.f32'
            np.zeros(31 * 16000, np.float32).tofile(pcm)
            lp, stride = worker.sense_posteriors(dict(pcm=pcm), units, 'ja')
            self.assertEqual(lp.shape, (2, 517))
            self.assertEqual(units[0]['ids'], [1])
            on, _ = worker.ctc_align(lp, units, 0, 1, native_stride=stride)
            self.assertEqual(on[0], 600)


if __name__ == '__main__':
    unittest.main()
