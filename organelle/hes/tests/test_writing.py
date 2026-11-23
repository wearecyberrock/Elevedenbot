"""Writing quality and vocabulary from the person's own text: Patois is not penalised, agent text is never scored."""
import unittest

from hes.sensors import lexicon, vocabulary, writing
from hes.tests.helpers import DAY, StoreCase, actor, at

CLEAN = 'I went to the gym today and it was really good.'


class WritingTests(unittest.TestCase):
    def test_clean_text_scores_full_marks(self):
        r = writing.analyze(CLEAN)
        self.assertEqual((r['words'], r['score'], r['misspellings'], r['shorthand']), (11, 1.0, [], []))

    def test_patois_is_not_a_misspelling(self):
        for text in ('Wah gwan mi bredda, mi deh yah a yaad.', 'Mi cyaan come, mi a nyam ackee and saltfish.',
                     'Weh yuh a seh? Mi soon come.'):
            r = writing.analyze(text)
            self.assertEqual(r['misspellings'], [], text)
            self.assertEqual(r['spelling'], 1.0, text)

    def test_names_and_acronyms_are_not_misspellings(self):
        r = writing.analyze('I asked Tyreek if COMP2140 and the UWI lab start at nine.')
        self.assertEqual(r['misspellings'], [])
        r = writing.analyze('I went with Xyzzorb to the shop today.')
        self.assertNotIn('xyzzorb', r['misspellings'], 'a capitalised word mid-sentence is treated as a name')

    def test_misspellings_and_shorthand_lower_the_score(self):
        r = writing.analyze('i dont kno wat u mean tbh lol')
        self.assertLess(r['score'], 0.6)
        self.assertIn('kno', r['misspellings'])
        self.assertEqual(r['shorthand'], ['lol', 'tbh', 'u', 'wat'])
        self.assertLess(r['mechanics'], 0.5, 'lower-case i and dropped apostrophes')
        self.assertGreater(writing.analyze(CLEAN)['score'], r['score'])

    def test_personal_dictionary(self):
        text = 'I practised my zouk moves today.'
        self.assertNotIn('zouk', writing.analyze(text, personal=['zouk'])['misspellings'])

    def test_shouting_and_elongation_cost_clarity(self):
        self.assertLess(writing.analyze('THIS IS SO GOOD MAN').get('clarity'), 1.0)
        self.assertLess(writing.analyze('that was soooo goooood today').get('clarity'), 1.0)

    def test_agent_and_short_text_is_not_scored(self):
        for text in ('[HES] Logged: 20 Push-ups', 'Assimilis · reply sent', 'Wha Gwan · hello there friend', 'ok cool',
                     '', None, 42):
            self.assertIsNone(writing.analyze(text), text)

    def test_rollup_is_word_weighted_and_needs_twenty_words(self):
        good, bad = writing.analyze(CLEAN), writing.analyze('i dont kno wat u mean tbh lol')
        self.assertIsNone(writing.rollup([good]))
        score = writing.rollup([good, good, bad])
        expected = 100 * (good['score'] * good['words'] * 2 + bad['score'] * bad['words']) / (good['words'] * 2 + bad['words'])
        self.assertAlmostEqual(score, round(expected, 1))

    def test_suffixes_are_known(self):
        for w in ('studied', 'running', 'quickly', "don't", 'stopped'):
            self.assertTrue(lexicon.known(w), w)


class VocabularyTests(unittest.TestCase):
    def test_mtld_rises_with_variety(self):
        same = 'the cat the cat the cat the cat the cat the cat'.split()
        varied = 'every morning my brother cooks fresh breakfast before school while our neighbour waters bright flowers'.split()
        self.assertGreater(vocabulary.mtld(varied), vocabulary.mtld(same))
        self.assertEqual(vocabulary.mtld([]), 0.0)

    def test_analyze_keeps_counts_not_text(self):
        r = vocabulary.analyze(CLEAN)
        self.assertEqual(set(r), {'tokens', 'factors', 'rare'})
        self.assertIsNone(vocabulary.analyze('[HES] Nightly Report: quests 1/4'))

    def test_rollup_needs_fifty_tokens(self):
        r = vocabulary.analyze(CLEAN)
        self.assertIsNone(vocabulary.rollup([r] * 4))
        score = vocabulary.rollup([r] * 5)
        self.assertGreaterEqual(score, 0)
        self.assertLessEqual(score, 100)


class StoreWritingTests(StoreCase):
    def say(self, when, text, uid='dev', kind='own_message', ref=None):
        self.store.observe(uid, dict(kind=kind, at=when, ref=ref or '%s-%s' % (kind, when), text=text, conversation='chat-1'))

    def writing_rows(self, uid='dev'):
        with self.store._tx() as db:
            return db.execute('SELECT data FROM writing WHERE user_id=?', (uid,)).fetchall()

    def test_yesterdays_writing_rolls_up_into_communication(self):
        self.clock.set(at(2026, 10, 26, 9))
        self.onboard()
        for i in range(3):
            self.say(at(2026, 10, 26, 10 + i), CLEAN)
        self.clock.set(at(2026, 10, 27, 9))
        self.store.tick('dev', self.clock())
        logged = [e for e in self.event_rows() if e['module'] == 'writing']
        self.assertEqual([(e['source'], e['quantity'], e['status']) for e in logged], [('sensor', 100.0, 'applied')])
        self.store.tick('dev', self.clock() + 3600)
        self.assertEqual(len([e for e in self.event_rows() if e['module'] == 'writing']), 1, 'one rollup per day')

    def test_contacts_text_is_never_scored_or_stored(self):
        self.onboard(consent_contacts_meta=True)
        self.say(self.clock(), 'Contact secret sentence about their private business today.', kind='contact_message')
        self.assertEqual(self.writing_rows(), [])
        raw = (self.tmp / 'hes' / 'hes.sqlite3').read_bytes()
        self.assertNotIn(b'private business', raw)

    def test_own_text_is_scored_but_not_stored(self):
        self.onboard()
        self.say(self.clock(), 'My own unusual sentence about purple elephants dancing today.')
        self.assertEqual(len(self.writing_rows()), 1)
        raw = (self.tmp / 'hes' / 'hes.sqlite3').read_bytes()
        self.assertNotIn(b'purple elephants', raw)

    def test_no_scoring_without_consent(self):
        self.onboard(consent_writing=False)
        self.say(self.clock(), CLEAN)
        self.assertEqual(self.writing_rows(), [])

    def test_hes_echoes_and_commands_are_ignored(self):
        self.onboard()
        self.say(self.clock(), '[HES] Logged: 20 Push-ups · Quest complete')
        self.say(self.clock() + 1, 'hes sleep 11:40pm-6:30am please now')
        self.assertEqual(self.writing_rows(), [])
        with self.store._tx() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM activity WHERE user_id='dev'").fetchone()[0], 1,
                             'a [HES] echo is not activity either')


if __name__ == '__main__':
    unittest.main()
