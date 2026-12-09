import unittest
import torch

from app import expected_consonants, final_phone, score_word, short_vowel_score, tail_vowel_decision


class SpeechDecisionTests(unittest.TestCase):
    def test_last_phone_is_heard_not_derived_from_written_word(self):
        word = "الطَّالِبُ"
        self.assertEqual(expected_consonants(word), "ltlb")
        self.assertEqual(final_phone(["l", "t", "a", "l", "i", "b", "i"])[0], "i")
        self.assertEqual(final_phone(["l", "t", "a", "l", "i", "b"])[0], "none")
        self.assertIsNone(final_phone(["l", "t", "a", "l", "i", "b", "uu"])[0])
        self.assertIsNone(final_phone(["l", "t", "a", "l", "i", "b", "[UNK]"])[0])
        self.assertEqual(final_phone(["b", "I", "$", "sil"])[0], "i")

    def test_emphatic_vowels_do_not_inflate_confidence(self):
        posterior = {v: 0.0 for v in ("a", "i", "u", "A", "I", "U")}
        posterior.update(a=0.1, I=0.4)
        self.assertLess(short_vowel_score(posterior, "I"), 0.6)
        lower = dict(posterior, I=0.0, i=0.4)
        self.assertEqual(short_vowel_score(posterior, "I"), short_vowel_score(lower, "i"))

    def test_unrelated_word_cannot_supply_a_vowel_verdict(self):
        word = "بِالْقَلَمِ"
        self.assertGreaterEqual(score_word(word, ["b", "l", "q", "l", "m", "i"]), 0.7)
        self.assertLess(score_word(word, ["s", "f", "r", "i"]), 0.7)

    def test_tail_window_recovers_soft_vowel_when_pad_wins_argmax(self):
        vocab = {"[PAD]": 0, "b": 1, "a": 2, "i": 3, "u": 4, "A": 5, "I": 6, "U": 7, "h": 8}
        probs = torch.zeros((8, len(vocab)), dtype=torch.float32)
        probs[:, 0] = 0.60  # [PAD] wins argmax in tail frames
        probs[1, 1] = 0.90  # final consonant 'b' at frame 1
        probs[2:5, 4] = 0.34  # soft 'u' across 3 frames
        probs[2:5, 2] = 0.02
        probs[2:5, 3] = 0.02
        ending, conf = tail_vowel_decision(probs, [(1, 1)], ["b"], vocab, 0.95)
        self.assertEqual(ending, "u")
        self.assertGreaterEqual(conf, 0.6)

    def test_tail_window_detects_clean_waqf_and_rejects_ambiguous_tie(self):
        vocab = {"[PAD]": 0, "b": 1, "a": 2, "i": 3, "u": 4}
        waqf_probs = torch.zeros((6, len(vocab)), dtype=torch.float32)
        waqf_probs[:, 0] = 0.95
        waqf_probs[1, 1] = 0.90
        ending, conf = tail_vowel_decision(waqf_probs, [(1, 1)], ["b"], vocab, 0.9)
        self.assertEqual(ending, "none")
        self.assertGreaterEqual(conf, 0.6)

        tie_probs = torch.zeros((6, len(vocab)), dtype=torch.float32)
        tie_probs[1, 1] = 0.90
        tie_probs[2:4, 2] = 0.30  # 'a'
        tie_probs[2:4, 3] = 0.28  # 'i'
        tie_ending, _ = tail_vowel_decision(tie_probs, [(1, 1)], ["b"], vocab, 0.9)
        self.assertIsNone(tie_ending)


if __name__ == "__main__":
    unittest.main()
