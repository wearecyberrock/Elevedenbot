"""Businesses: shared records with positions, people, the directory, export/import.

Security first: a business never sees another business's records, staff get only
what their position allows, and a member with no position sees nothing.
"""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from storage import Store  # noqa: E402
from business import BusinessService  # noqa: E402

PASSWORD = 'Disposable-business-password-123'
# The two record kinds these tests use (business kits now ship outside this repo, AGENTS.md rule 1).
KITS = {'templates': {
    'parts_catalog': {'fields': [
        {'key': 'part_no', 'label': 'Part no.', 'type': 'text', 'required': True},
        {'key': 'name', 'label': 'Part', 'type': 'text', 'required': True},
        {'key': 'make', 'label': 'Make', 'type': 'text'},
        {'key': 'model', 'label': 'Model', 'type': 'text'},
        {'key': 'years', 'label': 'Years', 'type': 'text'},
        {'key': 'condition', 'label': 'Condition', 'type': 'choice', 'options': ['New', 'Used', 'Refurbished']},
        {'key': 'qty', 'label': 'In stock', 'type': 'number'},
        {'key': 'cost', 'label': 'Cost', 'type': 'money'},
        {'key': 'price', 'label': 'Price', 'type': 'money'},
        {'key': 'bin', 'label': 'Shelf / bin', 'type': 'text'},
        {'key': 'reorder_at', 'label': 'Reorder at', 'type': 'number'},
        {'key': 'parts', 'label': 'Kit contains', 'type': 'parts'}]},
    'sales': {'fields': [
        {'key': 'date', 'label': 'Date', 'type': 'date'},
        {'key': 'items', 'label': 'Items', 'type': 'longtext'},
        {'key': 'customer', 'label': 'Customer', 'type': 'text'},
        {'key': 'total', 'label': 'Total', 'type': 'money'},
        {'key': 'status', 'label': 'Status', 'type': 'choice', 'options': ['paid', 'unpaid', 'refunded']},
        {'key': 'note', 'label': 'Note', 'type': 'text'}]},
}}


class BusinessTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.s = Store(Path(self.tmp.name) / 'accounts', 'SHAKIRCREATOR')
        self.creator = self.s.developer()
        self.b = BusinessService(self.s, Path(self.tmp.name) / 'business')
        self.alice = self.owner('alice', 'parts-a')          # car parts shop A
        self.carol = self.owner('carol', 'parts-b')          # car parts shop B
        # Alice sets up her parts catalogue and sales, with a part in stock.
        self.call(self.alice, 'POST', 'records', {'op': 'create', 'collection': 'parts', 'name': 'Parts', 'kind': 'parts_catalog',
                                                  'schema': KITS['templates']['parts_catalog']['fields']})
        self.call(self.alice, 'POST', 'records', {'op': 'create', 'collection': 'sales', 'name': 'Sales', 'kind': 'sales',
                                                  'schema': KITS['templates']['sales']['fields']})
        self.call(self.alice, 'POST', 'records', {'op': 'add', 'collection': 'parts', 'values': {
            'part_no': 'BP-1123', 'name': 'Front brake pads', 'make': 'Toyota', 'model': 'Corolla', 'qty': 4, 'cost': 18, 'price': 35}})

    def owner(self, username, business):
        inv = self.s.issue_invite(self.creator, 'client', business)
        return self.s.redeem_invite(inv['token'], username, PASSWORD)

    def staff(self, owner, username, position=None):
        inv = self.call(owner, 'POST', 'invite', {'position': position} if position else {})[1]['invite']
        return self.s.redeem_invite(inv['token'], username, PASSWORD)

    def call(self, actor, method, resource, body=None, q=None):
        return self.b.response(actor, method, resource, {'q': [q]} if q else {}, body or {})

    def test_owner_runs_the_business_and_others_cannot_see_it(self):
        st, sale = self.call(self.alice, 'POST', 'records', {'op': 'sell', 'collection': 'parts', 'items': [{'ref': 'bp-1123', 'qty': 1}], 'sales': 'sales'})
        self.assertEqual((st, sale['total']), (200, 35.0))
        self.assertEqual(self.call(self.alice, 'POST', 'records', {'op': 'get', 'collection': 'sales'})[1]['rows'][0]['total'], 35.0)
        # Carol's business has its own, empty records: same collection id, different business.
        st, got = self.call(self.carol, 'POST', 'records', {'op': 'get', 'collection': 'parts'})
        self.assertEqual(st, 400)
        self.assertEqual(self.call(self.carol, 'POST', 'records', {'op': 'list'})[1]['collections'], [])
        carol_people = self.call(self.carol, 'GET', 'people')[1]
        self.assertEqual([p['username'] for p in carol_people['people']], ['carol'])   # her own people only
        self.assertEqual(self.call(self.alice, 'GET', 'me')[1]['business'], 'parts-a')

    def test_staff_get_exactly_what_their_position_allows(self):
        self.call(self.alice, 'POST', 'positions/Cashier', {'access': {'kind:parts_catalog': 'add', 'sales': 'add'}})
        self.call(self.alice, 'POST', 'positions/Viewer', {'access': {'parts': 'read'}})
        bob = self.staff(self.alice, 'bob', 'Cashier')
        st, sale = self.call(bob, 'POST', 'records', {'op': 'sell', 'collection': 'parts', 'items': [{'ref': 'BP-1123', 'qty': 1}], 'sales': 'sales'})
        self.assertEqual(st, 200)
        self.assertEqual(self.call(bob, 'POST', 'records', {'op': 'get', 'collection': 'sales'})[1]['rows'][0]['items'][:1], '1')
        for bad in ({'op': 'update', 'collection': 'parts', 'id': 'x', 'values': {}}, {'op': 'delete', 'collection': 'parts', 'id': 'x'},
                    {'op': 'create', 'collection': 'secret', 'name': 'x', 'schema': [{'key': 'a'}]}):
            with self.assertRaises(PermissionError):
                self.call(bob, 'POST', 'records', bad)
        with self.assertRaises(PermissionError):
            self.call(bob, 'GET', 'people')                        # staff do not manage people
        # The owner moves Bob to Viewer: he can look but not sell.
        self.call(self.alice, 'POST', f"people/{bob['id']}", {'position': 'Viewer'})
        self.assertEqual(self.call(bob, 'POST', 'records', {'op': 'get', 'collection': 'parts'})[0], 200)
        with self.assertRaises(PermissionError):
            self.call(bob, 'POST', 'records', {'op': 'sell', 'collection': 'parts', 'items': [{'ref': 'BP-1123'}], 'sales': 'sales'})
        # No position: nothing at all.
        self.call(self.alice, 'POST', f"people/{bob['id']}", {'position': 'none'})
        self.assertEqual(self.call(bob, 'POST', 'records', {'op': 'list'})[1]['collections'], [])
        with self.assertRaises(PermissionError):
            self.call(bob, 'POST', 'records', {'op': 'get', 'collection': 'parts'})

    def test_staff_of_one_business_cannot_be_assigned_by_another(self):
        self.call(self.alice, 'POST', 'positions/Cashier', {'access': {'*': 'add'}})
        bob = self.staff(self.alice, 'bob2', 'Cashier')
        self.call(self.carol, 'POST', 'positions/Boss', {'access': {'*': 'edit'}})
        with self.assertRaises(PermissionError):
            self.call(self.carol, 'POST', f"people/{bob['id']}", {'position': 'Boss'})
        people = self.call(self.alice, 'GET', 'people')[1]
        self.assertEqual({p['username']: p['position'] for p in people['people']}, {'alice': 'Owner', 'bob2': 'Cashier'})

    def test_directory_suggests_another_business_that_has_it(self):
        # Carol has no brake pads; Alice lists her parts in the directory.
        self.assertEqual(self.call(self.carol, 'GET', 'directory', q='brake pads corolla')[1]['results'], [])
        with self.assertRaises(ValueError):
            self.b.set_directory(self.b.membership(self.alice), {'listed': True, 'collections': ['sales']})   # only stock lists
        self.call(self.alice, 'POST', 'directory', {'listed': True, 'name': "Alice's Auto Parts", 'area': 'Half Way Tree', 'phone': '876-555-0101', 'collections': ['parts']})
        res = self.call(self.carol, 'GET', 'directory', q='brake pads corolla')[1]['results']
        self.assertEqual(len(res), 1)
        self.assertEqual({k: res[0][k] for k in ('business', 'item', 'part_no', 'price', 'in_stock')},
                         {'business': "Alice's Auto Parts", 'item': 'Front brake pads', 'part_no': 'BP-1123', 'price': 35.0, 'in_stock': True})
        self.assertNotIn('qty', res[0]); self.assertNotIn('cost', res[0])          # never quantities or costs
        self.assertEqual(self.call(self.alice, 'GET', 'directory', q='brake pads')[1]['results'], [])   # not your own

    def test_export_and_import_move_a_business(self):
        self.call(self.alice, 'POST', 'positions/Cashier', {'access': {'*': 'add'}})
        data = self.call(self.alice, 'GET', 'export')[1]
        self.assertEqual({c['collection'] for c in data['collections']}, {'parts', 'sales'})
        dave = self.owner('dave', 'parts-c')
        st, res = self.call(dave, 'POST', 'import', data)
        self.assertEqual(st, 200)
        self.assertEqual(self.call(dave, 'POST', 'records', {'op': 'get', 'collection': 'parts'})[1]['rows'][0]['part_no'], 'BP-1123')
        self.assertIn('Cashier', self.call(dave, 'GET', 'people')[1]['positions'])
        self.call(self.alice, 'POST', 'import', data)               # importing over live records changes nothing
        self.assertEqual(len(self.call(self.alice, 'POST', 'records', {'op': 'get', 'collection': 'parts'})[1]['rows']), 1)
        with self.assertRaises(PermissionError):
            self.call(self.staff(self.alice, 'erin', 'Cashier'), 'GET', 'export')

    def test_prime_has_a_business_and_strangers_have_none(self):
        self.assertEqual(self.call(self.creator, 'GET', 'me')[1], {'business': 'prime', 'owner': True, 'position': 'Owner', 'access': None, 'tier': 'owner', 'role': None,
                                                                    'directory': {'listed': False}})
        admin = self.s.redeem_invite(self.s.issue_invite(self.creator, 'admin')['token'], 'adam', PASSWORD)
        with self.assertRaises(PermissionError):
            self.call(admin, 'GET', 'me')
        with self.assertRaises(PermissionError):
            self.call({'id': 'nobody'}, 'GET', 'me')
        self.assertEqual(self.call(self.alice, 'POST', 'positions/Owner', {'access': {}})[0], 400)


if __name__ == '__main__':
    unittest.main()
