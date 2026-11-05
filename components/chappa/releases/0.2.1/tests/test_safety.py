import sys, unittest, importlib.util
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'lib'))
import safe_scanner
class Safety(unittest.TestCase):
 def test_non_public_addresses_are_refused(self):
  for value in ['127.0.0.1','10.0.0.1','169.254.169.254','::1','::ffff:127.0.0.1','0.0.0.0']:
   with self.assertRaises(ValueError):safe_scanner.public_ip(value)
 def test_phone_has_no_invented_city_carrier_or_location(self):
  result=safe_scanner.phone('+18765550123')
  self.assertNotIn('geo',result);self.assertNotIn('carrier_hint',result)
  self.assertTrue(result['normalized'].startswith('+'))
 def test_free_noncommercial_geolocation_is_not_queried(self):
  safe_scanner.original.socket.gethostbyaddr=lambda ip:('test.example',[],[])
  result=safe_scanner.ip_scan('8.8.8.8')
  self.assertEqual(result['geo'],{})
  self.assertTrue(any(s['status']=='unavailable' for s in safe_scanner.original.SOURCE_EVENTS))
if __name__=='__main__':unittest.main()
