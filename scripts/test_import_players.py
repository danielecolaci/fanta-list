import copy
import json
from pathlib import Path
import unittest

from import_players import assign_ids, normalize_text, parse_cells, parse_role, parse_value, validate_players


class ImportTests(unittest.TestCase):
    def test_keeps_both_values_and_roles(self):
        row = parse_cells(['#1', 'D(Dc, Do)', '  Nome   À. ', ' Inter ', '14(10)', '3(4)'])
        self.assertEqual(row['roles'], ['Dc', 'Do'])
        self.assertEqual(row['name'], 'Nome À.')
        self.assertEqual(row['fvm'], {'value': 14, 'secondaryValue': 10})
        self.assertEqual(row['quotation'], {'value': 3, 'secondaryValue': 4})
        self.assertEqual(parse_value('1.000(950)'), {'value': 1000, 'secondaryValue': 950})
        self.assertEqual(parse_value('0'), {'value': 0, 'secondaryValue': None})

    def test_rejects_ambiguous_ocr_instead_of_guessing_numbers(self):
        for value in ['101)', '34)', '-3', 'NaN', '5(2', '', 'one']:
            with self.assertRaises(ValueError):
                parse_value(value)
        with self.assertRaises(ValueError):
            parse_role('D(Dc,Dc)')

    def test_ids_handle_collisions_and_role_index_resets(self):
        rows = [parse_cells(['1', 'P(Por)', 'À', 'Inter', '1(1)', '1(1)']),
                parse_cells(['2', 'P(Por)', 'A', 'Inter', '1(1)', '1(1)']),
                parse_cells(['1', 'A(Pc)', 'A', 'Inter', '1(1)', '1(1)'])]
        assign_ids(rows)
        self.assertEqual(len({p['id'] for p in rows}), 3)
        before = [p['id'] for p in rows]
        assign_ids(rows)
        self.assertEqual(before, [p['id'] for p in rows])

    def test_actual_dataset_contains_only_remaining_players(self):
        rows = json.loads(Path('public/data/players.json').read_text(encoding='utf-8'))
        summary = validate_players(rows, require_all_roles=False)
        self.assertEqual(summary['byMacroRole'], {'P': 0, 'D': 113, 'C': 115, 'A': 29})
        self.assertEqual(summary['total'], 257)
        self.assertEqual(summary['teams'], 20)
        duplicate = copy.deepcopy(rows)
        duplicate[1]['id'] = duplicate[0]['id']
        with self.assertRaises(ValueError):
            validate_players(duplicate, require_all_roles=False)
        with self.assertRaises(ValueError):
            validate_players(rows[1:], require_all_roles=False)
        with self.assertRaises(ValueError):
            validate_players(rows)

    def test_values_visually_verified_against_pdf(self):
        """FVM principale = valore del listone 2026/27 raddoppiato; secondario e quotazione invariati."""
        rows = json.loads(Path('public/data/players.json').read_text(encoding='utf-8'))
        keyed = {(p['macroRole'], p['name']): p for p in rows}
        expected = [
            ('D', 'Abankwah', 'Udinese', ['Dd', 'Dc'], (26, 13), (10, 10)),
            ('D', 'Birindelli', 'Monza', ['Dd', 'Ds', 'E'], (24, 15), (9, 8)),
            ('D', 'Provstgaard', 'Lazio', ['Dc'], (64, 32), (12, 12)),
            ('D', 'Zortea', 'Bologna', ['Dd', 'E'], (30, 15), (9, 9)),
            ('C', 'Aboukhlal', 'Torino', ['W', 'A'], (4, 2), (2, 1)),
            ('C', 'Almqvist', 'Parma', ['W', 'A'], (10, 5), (7, 6)),
            ('C', 'Isaksen', 'Lazio', ['W', 'A'], (226, 113), (22, 21)),
            ('C', 'Zhegrova', 'Juventus', ['W'], (40, 20), (14, 14)),
            ('A', 'Enem', 'Bologna', ['Pc'], (14, 7), (2, 2)),
            ('A', 'Noslin', 'Lazio', ['A'], (290, 145), (22, 22)),
            ('A', 'Trepy', 'Cagliari', ['Pc'], (2, 1), (2, 2)),
            # Assenti dal listone PDF: nessun valore disponibile.
            ('D', 'Grandu', 'Cagliari', ['Ds', 'E'], (0, None), (0, None)),
            ('A', 'Skjellerup', 'Sassuolo', ['Pc'], (0, None), (0, None))
        ]
        for macro, name, team, roles, fvm, quotation in expected:
            with self.subTest(player=name):
                row = keyed[(macro, name)]
                self.assertEqual((row['team'], row['roles']), (team, roles))
                self.assertEqual((row['fvm']['value'], row['fvm']['secondaryValue']), fvm)
                self.assertEqual((row['quotation']['value'], row['quotation']['secondaryValue']), quotation)


if __name__ == '__main__':
    unittest.main()
