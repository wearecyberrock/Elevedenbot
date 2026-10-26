"""The deterministic quick parser for short self-reports, and the `hes ...` commands."""
import unittest

from hes import library, parse
from hes.tests.helpers import JM, T0, at

MODS = dict(library.builtin(), **{'abstain-soda': library.abstain_module('soda')})


def one(text, now=T0):
    return [(e['module'], e['quantity'], e['unit']) for e in parse.parse(text, MODS, now, JM)]


class ParseTests(unittest.TestCase):
    def test_counts(self):
        for text in ('did 20 pushups', 'I did 20 push-ups', '20 push ups', 'just knocked out 20 pushups', 'Did 20 pushups.',
                     'pushups 20', 'push-ups: 20', 'twenty pushups'):
            self.assertEqual(one(text), [('pushups', 20.0, None)], text)

    def test_units_and_aliases(self):
        self.assertEqual(one('ran 3km'), [('run', 3.0, 'km')])
        self.assertEqual(one('ran 2 miles'), [('run', 2.0, 'mi')])
        self.assertEqual(one('studied 2h for COMP2140'), [('study', 2.0, 'h')])
        self.assertEqual(one('read 30 pages'), [('reading', 30.0, 'pages')])
        self.assertEqual(one('plank 90s'), [('plank', 90.0, 's')])

    def test_note_keeps_the_original_case(self):
        e = parse.parse('studied 2h for COMP2140', MODS, T0, JM)[0]
        self.assertEqual(e['note'], 'COMP2140')

    def test_a_unit_that_does_not_fit_is_not_parsed(self):
        self.assertEqual(one('did 20 km pushups'), [])

    def test_time_of_day(self):
        e = parse.parse('did 20 pushups at 6am', MODS, T0, JM)[0]
        self.assertEqual(e['at'], at(2026, 10, 27, 6))
        e = parse.parse('ran 3km at 9pm', MODS, T0, JM)[0]
        self.assertEqual(e['at'], at(2026, 10, 26, 21), 'a time later than now means yesterday')

    def test_sleep_ranges(self):
        e = parse.parse('slept 11:40pm-6:30am', MODS, T0, JM)[0]
        self.assertEqual((e['module'], e['quantity']), ('sleep', 6.83))
        self.assertEqual((e['data']['bed'], e['data']['wake']), (at(2026, 10, 26, 23, 40), at(2026, 10, 27, 6, 30)))
        e = parse.parse('slept 11:30 woke 6', MODS, T0, JM)[0]
        self.assertEqual(e['quantity'], 6.5)
        self.assertEqual(one('slept 7 hours'), [('sleep', 7.0, 'h')])
        self.assertEqual(one('went to bed 10 woke up at 5:30'), [('sleep', 7.5, 'h')])

    def test_wake(self):
        e = parse.parse('woke up at 5:30', MODS, T0, JM)[0]
        self.assertEqual((e['module'], e['at']), ('wake', at(2026, 10, 27, 5, 30)))

    def test_mood_and_attendance(self):
        self.assertEqual(one('mood 4'), [('mood', 4, None)])
        self.assertEqual(one('mood: 4/5'), [('mood', 4, None)])
        self.assertEqual(one('skipped class today'), [('class_attendance', 0, None)])
        self.assertEqual(one('mood 7'), [])

    def test_abstain(self):
        self.assertEqual(one('no soda today'), [('abstain-soda', 1, None)])
        self.assertEqual(one('stayed off coke'), [('abstain-soda', 1, None)])
        self.assertEqual(one('had a soda'), [('abstain-soda', 0, None)])
        self.assertEqual(one('drank some bigga'), [('abstain-soda', 0, None)])

    def test_booleans_allow_only_filler_words(self):
        self.assertEqual(one('prayed this morning'), [('devotion', 1, None)])
        self.assertEqual(one('prayed for my exam'), [], 'anything but filler goes to the agent')

    def test_combat_option(self):
        e = parse.parse('shadowboxed 6 min', MODS, T0, JM)[0]
        self.assertEqual((e['module'], e['quantity'], e['option']), ('combat_training', 6.0, 'shadowbox'))

    def test_compound_reports(self):
        self.assertEqual(one('did 20 pushups and 30 squats'), [('pushups', 20.0, None), ('squats', 30.0, None)])
        self.assertEqual(one('20 pushups, ran 2km, no soda'), [('pushups', 20.0, None), ('run', 2.0, 'km'), ('abstain-soda', 1, None)])
        self.assertEqual(one('did 20 pushups and called my mom'), [], 'all parts must parse')

    def test_everything_else_goes_to_the_agent(self):
        for text in ('hey what is up', 'did I do pushups today?', 'hes status', 'I want to stop drinking soda',
                     'can you just write my COMP2140 report', 'did ' + '20 pushups ' * 20, '', '   ', None):
            self.assertEqual(one(text), [], text)

    def test_disabled_and_sensor_modules_are_skipped(self):
        mods = dict(MODS, pushups=dict(MODS['pushups'], status='disabled'))
        self.assertEqual(parse.parse('did 20 pushups', mods, T0, JM), [])

    def test_sleep_range_helper(self):
        self.assertEqual(parse.sleep_range('11pm-6am', T0, JM)[2], 7.0)
        self.assertEqual(parse.sleep_range('10:30pm to 6am', T0, JM)[2], 7.5)
        self.assertIsNone(parse.sleep_range('whenever', T0, JM))
        self.assertIsNone(parse.sleep_range('6am-6am', T0, JM))
        self.assertIsNone(parse.sleep_range('25:00-6am', T0, JM))


class CommandTests(unittest.TestCase):
    def test_commands(self):
        self.assertEqual(parse.command('hes'), ('help', ''))
        self.assertEqual(parse.command('hes status'), ('status', ''))
        self.assertEqual(parse.command('HES Stats'), ('status', ''))
        self.assertEqual(parse.command('hes profile'), ('status', ''))
        self.assertEqual(parse.command('hes missions'), ('quests', ''))
        self.assertEqual(parse.command('hes redeem gaming'), ('redeem', 'gaming'))
        self.assertEqual(parse.command('hes sleep 11:40pm-6:30am'), ('sleep', '11:40pm-6:30am'))
        self.assertEqual(parse.command('  hes   disable   No Soda  '), ('disable', 'No Soda'))

    def test_not_commands(self):
        for text in ('hes going to the gym', 'hello', 'heshe status', 'the hes status', None):
            self.assertIsNone(parse.command(text), text)


if __name__ == '__main__':
    unittest.main()
