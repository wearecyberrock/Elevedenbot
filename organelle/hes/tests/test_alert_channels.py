"""Persisted notification choices are per person and also control foreground browser alerts."""
from hes.tests.helpers import StoreCase, actor


class ChannelSettingsTests(StoreCase):
    def test_defaults_partial_updates_reopen_and_foreign_account_are_independent(self):
        self.onboard('dev')
        self.onboard('client')
        all_on = dict(popup=True, whatsapp=True, email=True)
        self.assertEqual(self.store.alert_channels('dev'), all_on)
        self.store.save_settings(actor('dev'), {'alert_channels': {'email': False}})
        expected = dict(popup=True, whatsapp=True, email=False)
        self.assertEqual(self.open().alert_channels('dev'), expected)
        self.assertEqual(self.store.alert_channels('client'), all_on)
        self.assertEqual(self.store.alerts(actor('dev'))['channels'], expected)
        self.store.save_settings(actor('dev'), {'alert_channels': {'popup': False}})
        self.assertEqual(self.store.alert_channels('dev'), dict(popup=False, whatsapp=True, email=False))

    def test_choices_reject_unknown_keys_and_non_boolean_values_without_writing(self):
        self.onboard('dev')
        before = self.store.settings(actor('dev'))
        for bad in ({'sms': True}, {'email': 1}, {'email': 'false'}, [], None):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                self.store.save_settings(actor('dev'), {'alert_channels': bad})
            self.assertEqual(self.store.settings(actor('dev')), before)

    def test_disabled_and_staff_accounts_have_no_notification_channels(self):
        self.assertEqual(self.store.alert_channels('off'), dict(popup=False, whatsapp=False, email=False))
        self.assertEqual(self.store.alert_channels('staff'), dict(popup=False, whatsapp=False, email=False))
