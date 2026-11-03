"""The note language parser: what each call covers, what never counts as a call, and what each one asks for."""
from datetime import date, datetime, timedelta
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'controlplane'))
import note_language as nl  # noqa: E402


class ScopeTests(unittest.TestCase):
    def test_a_call_with_other_text_covers_that_line(self):
        [d] = nl.parse('intro\nThe derivation is long compact(1d, key steps) and boring\nnext')
        self.assertEqual((d.verb, d.args, d.block, d.line), ('compact', ['1d', 'key steps'], False, 1))
        self.assertEqual(d.scope, 'The derivation is long and boring')

    def test_a_call_alone_covers_until_the_next_heading(self):
        text = '# Week 1\nreason(check each step)\nline a\nline b\n## Week 2\nother'
        [d] = nl.parse(text)
        self.assertTrue(d.block)
        self.assertEqual(d.scope, 'line a\nline b')
        self.assertEqual(d.end_line, 3)

    def test_end_closes_a_section_early(self):
        [d] = nl.parse('plan()\nfirst\nsecond\nend()\nafter')
        self.assertEqual(d.scope, 'first\nsecond')

    def test_remember_private_and_due_alone_cover_only_their_line(self):
        ds = nl.parse('remember(my exam is on Dec 3)\nprivate(PIN hint: dog)\ndue(Nov 20, COMP2140 assignment)\nnext line')
        self.assertEqual([(d.verb, d.block, d.scope) for d in ds],
                         [('remember', False, 'my exam is on Dec 3'), ('private', False, 'PIN hint: dog'), ('due', False, '')])

    def test_code_is_never_a_call(self):
        text = ('Use `plan(3)` here.\n```python\ndef remember(x):\n    return plan(x)\n```\n'
                'obj.plan(2) and myplan(3) are not calls\nreal quiz(3)')
        self.assertEqual([d.verb for d in nl.parse(text)], ['quiz'])

    def test_nested_brackets_and_quoted_commas(self):
        [d] = nl.parse('compact(2d, "formulas, then examples (short)")')
        self.assertEqual(d.args, ['2d', 'formulas, then examples (short)'])
        [r] = nl.parse('remember(f(x) = x^2 is my favourite)')
        self.assertEqual(r.args, ['f(x) = x^2 is my favourite'])

    def test_an_unclosed_call_is_ignored_not_an_error(self):
        self.assertEqual(nl.parse('remember(oops\nand more'), [])
        self.assertEqual(nl.parse(''), [])
        self.assertEqual(nl.parse(None), [])


class PrivateTests(unittest.TestCase):
    def test_private_parts_never_reach_memory_text(self):
        text = ('My locker code is private(4471) ok\nprivate() this whole line is secret\nkeep this\n'
                'private()\nsecret section\nstill secret\n# Public\nvisible remember(fact one)')
        out = nl.without_private(text)
        self.assertNotIn('4471', out)
        self.assertNotIn('secret', out)
        self.assertIn('My locker code is ok', out)
        self.assertIn('keep this', out)
        self.assertIn('visible fact one', out)
        self.assertNotIn('remember(', out)

    def test_code_blocks_survive_untouched(self):
        text = '```python\nprivate = 1\nprint(private)\n```'
        self.assertEqual(nl.without_private(text), text)


class TimeTests(unittest.TestCase):
    def test_compact_delays(self):
        self.assertEqual(nl.after('2d'), timedelta(days=2))
        self.assertEqual(nl.after('after 3 hours'), timedelta(hours=3))
        self.assertEqual(nl.after('in 1 week'), timedelta(weeks=1))
        self.assertIsNone(nl.after('someday'))

    def test_compacted_only_after_its_time(self):
        [d] = nl.parse('compact(1d, summary)\nlong section')
        written = datetime(2026, 11, 1, 9, 0)
        self.assertFalse(nl.compacted(d, written, now=written + timedelta(hours=23)))
        self.assertTrue(nl.compacted(d, written, now=written + timedelta(hours=25)))

    def test_due_dates(self):
        today = date(2026, 11, 3)  # a Tuesday
        cases = {
            '2026-11-20': (date(2026, 11, 20), None), '20/11/2026': (date(2026, 11, 20), None),
            'Nov 20': (date(2026, 11, 20), None), '20 November 3pm': (date(2026, 11, 20), '15:00'),
            'tomorrow 9:30': (date(2026, 11, 4), '09:30'), 'friday': (date(2026, 11, 6), None),
            'next friday': (date(2026, 11, 13), None), 'Jan 5': (date(2027, 1, 5), None),
            'on Dec 3 at 3:30 pm': (date(2026, 12, 3), '15:30'),
        }
        for text, want in cases.items():
            self.assertEqual(nl.when_due(text, today), want, text)
        for bad in ('COMP2140 assignment', 'Feb 30', '25:00', ''):
            self.assertIsNone(nl.when_due(bad, today), bad)

    def test_due_item_finds_the_date_in_either_place(self):
        today = date(2026, 11, 3)
        [a, b, c] = nl.parse('due(Nov 20 3pm, COMP2140 assignment)\ndue(Lab report, friday)\ndue(no date here)')
        self.assertEqual(nl.due_item(a, today), dict(date='2026-11-20', at='15:00', title='COMP2140 assignment'))
        self.assertEqual(nl.due_item(b, today), dict(date='2026-11-06', at=None, title='Lab report'))
        self.assertIsNone(nl.due_item(c, today))


class AskTests(unittest.TestCase):
    def test_chat_instructions_name_each_call(self):
        text = 'plan(compare both)\nHow do I solve x^2-5x+6=0? reason(check signs) quiz(3)\nprivate(my grade is a C)'
        out = nl.chat_instructions(nl.parse(text))
        self.assertIn('numbered plan', out)
        self.assertIn('focus: compare both', out)
        self.assertIn('check each step', out)
        self.assertIn('3 practice questions', out)
        self.assertIn('must never go into memory', out)
        self.assertNotIn('my grade is a C', out, 'private text is not repeated to the model')
        self.assertEqual(nl.chat_instructions([]), '')

    def test_remembered_facts_and_block(self):
        ds = nl.parse('remember(exam Dec 3)\nremember()\n- likes dark mode\n- studies at night\n# next')
        self.assertEqual(nl.remembered_facts(ds), ['exam Dec 3', 'likes dark mode', 'studies at night'])
        self.assertEqual(nl.remember_block(['a `b`']), "```remember\na 'b'\n```")

    def test_compress_instructions_come_from_user_messages_only(self):
        messages = [dict(role='user', content='Long proof here compact(2h, the final result only)'),
                    dict(role='assistant', content='compact(1d, ignored)'), dict(role='user', content='private(x)')]
        out = nl.compress_instructions(messages)
        self.assertIn('keep only the final result only', out)
        self.assertNotIn('ignored', out)
        self.assertIn('private()', out)

    def test_keys_are_stable_and_change_with_content(self):
        a = nl.parse('remember(one)')[0].key
        self.assertEqual(a, nl.parse('x\nremember(one)')[0].key)
        self.assertNotEqual(a, nl.parse('remember(two)')[0].key)


if __name__ == '__main__':
    unittest.main()
