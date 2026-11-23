"""Stat tree, rank ladder, XP curve, AP grants, Total Power and class assignment."""
import unittest

from hes import engine


class TreeTests(unittest.TestCase):
    def test_tree_ids_are_unique_and_prefixed_by_branch(self):
        index = engine.stats_index()
        self.assertEqual(len(index), 23)
        for sid, s in index.items():
            self.assertTrue(sid.startswith(s['branch'] + '.'), sid)
        self.assertEqual({s['branch'] for s in index.values()}, {'flesh', 'mind', 'spirit', 'skills', 'materials'})

    def test_unassessed_stats_start_locked(self):
        assessed = set(engine.default_assessed())
        for sid in ('flesh.combat', 'mind.memory', 'skills.coding', 'skills.combat_technique', 'materials.wealth'):
            self.assertNotIn(sid, assessed)
        self.assertIn('flesh.strength', assessed)
        self.assertIn('spirit.faith', assessed)


class RankTests(unittest.TestCase):
    def test_rank_boundaries(self):
        cases = [(0, 'E'), (9.99, 'E'), (10, 'D'), (24.99, 'D'), (25, 'C'), (39.99, 'C'), (40, 'B'), (54.99, 'B'),
                 (55, 'A'), (69.99, 'A'), (70, 'S'), (84.99, 'S'), (85, 'SS'), (94.99, 'SS'), (95, 'SSS'), (100, 'SSS'),
                 (100.01, 'EX'), (115, 'EX'), (115.01, 'National'), (130, 'National'), (130.01, 'Monarch')]
        for value, want in cases:
            self.assertEqual(engine.rank(value), want, value)

    def test_ranks_are_ordered(self):
        self.assertEqual(engine.RANKS[:8], ('E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'))
        self.assertEqual(engine.RANKS[-1], 'Monarch')


class LevelTests(unittest.TestCase):
    def test_xp_curve(self):
        self.assertEqual(engine.xp_to_next(1), 100)
        self.assertEqual(engine.xp_to_next(2), 283)
        self.assertEqual(engine.xp_to_next(4), 800)

    def test_level_from_total_xp(self):
        self.assertEqual(engine.level_from(0), (1, 0, 100))
        self.assertEqual(engine.level_from(99), (1, 99, 100))
        self.assertEqual(engine.level_from(100), (2, 0, 283))
        self.assertEqual(engine.level_from(382), (2, 282, 283))
        self.assertEqual(engine.level_from(383), (3, 0, 520))
        self.assertEqual(engine.level_from(-50), (1, 0, 100))

    def test_ap_grants(self):
        self.assertEqual(engine.ap_for_level(1), 0)
        self.assertEqual(engine.ap_for_level(2), 1)
        self.assertEqual(engine.ap_for_level(4), 3)
        self.assertEqual(engine.ap_for_level(5), 5, 'every fifth level grants a bonus AP')
        self.assertEqual(engine.ap_for_level(10), 11)


class PowerAndClassTests(unittest.TestCase):
    def test_power_counts_only_assessed_stats(self):
        stats = {'flesh.strength': 10.0, 'mind.intellect': 5.5, 'flesh.combat': 50.0}
        self.assertEqual(engine.power(stats, ['flesh.strength', 'mind.intellect']), 15.5)

    def test_overall_rank_is_rank_of_the_average(self):
        stats = {'flesh.strength': 30.0, 'mind.intellect': 10.0, 'flesh.combat': 100.0}
        self.assertEqual(engine.overall_rank(stats, ['flesh.strength', 'mind.intellect']), 'D')
        self.assertEqual(engine.overall_rank(stats, []), 'E')

    def test_class_from_named_pair(self):
        stats = {k: 1.0 for k in engine.stats_index()}
        stats.update({'flesh.strength': 15, 'mind.intellect': 14})
        self.assertEqual(engine.classify(stats, list(stats)), 'Scholar-Warrior')

    def test_class_from_branch_pair(self):
        stats = {k: 1.0 for k in engine.stats_index()}
        stats.update({'flesh.agility': 15, 'flesh.flexibility': 14})
        self.assertEqual(engine.classify(stats, list(stats)), 'Warrior')
        stats.update({'flesh.agility': 1, 'flesh.flexibility': 1, 'spirit.growth': 15, 'skills.art': 14})
        self.assertEqual(engine.classify(stats, list(stats)), 'Pilgrim')

    def test_class_ignores_wealth_and_falls_back_at_zero(self):
        stats = {k: 0.0 for k in engine.stats_index()}
        self.assertEqual(engine.classify(stats, list(stats)), 'Awakened')
        stats.update({'materials.wealth': 90, 'mind.intellect': 12, 'mind.memory': 11})
        self.assertEqual(engine.classify(stats, list(stats)), 'Sage')

    def test_class_uses_assessed_stats_only(self):
        stats = {k: 1.0 for k in engine.stats_index()}
        stats.update({'flesh.combat': 20, 'flesh.agility': 19, 'spirit.willpower': 10, 'spirit.faith': 9})
        assessed = [k for k in stats if k != 'flesh.combat']
        self.assertEqual(engine.classify(stats, assessed), 'Paladin')
        self.assertEqual(engine.classify(stats, list(stats)), 'Shadow Duelist')


if __name__ == '__main__':
    unittest.main()
