"""Offline holdouts exercising the real pinned Sherlock engine, not invented output."""
import importlib.util,json,threading,unittest
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('sherlock_adapter',ROOT/'lib/sherlock_adapter.py')
adapter=importlib.util.module_from_spec(spec);spec.loader.exec_module(adapter)
RUNTIME=Path('/opt/assimilis-intake/chappa-tools/runtime-candidate')
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_HEAD(self):
        status=200 if '/present/' in self.path else 429 if '/blocked/' in self.path else 404
        self.send_response(status);self.end_headers()
class SherlockHoldout(unittest.TestCase):
    def test_real_engine_finds_fixture_candidate_and_does_not_mislabel_blocked_or_absent(self):
        server=ThreadingHTTPServer(('127.0.0.1',0),Handler);t=threading.Thread(target=server.serve_forever,daemon=True);t.start()
        base='http://127.0.0.1:'+str(server.server_port)
        sites={k:{'errorType':'status_code','url':base+'/'+k+'/{}','urlMain':base} for k in ['present','absent','blocked']}
        try:
            result=adapter.collect('fixture_subject',runtime=RUNTIME,site_data=sites)
            self.assertEqual([r['platform']for r in result['profiles_found']],['present'])
            self.assertEqual({r['name']:r['status']for r in result['sources']},{'present':'completed','absent':'completed','blocked':'failed'})
            self.assertTrue(result['partial'])
        finally:server.shutdown();server.server_close();t.join()
    def test_target_syntax_rejects_flags_paths_and_shell_payloads_before_import_or_network(self):
        for value in ['--help','/etc/passwd','user;id','$(id)','name/../../root','x'*65]:
            with self.subTest(value=value),self.assertRaises(ValueError):adapter.validate_username(value)
    def test_production_site_set_is_pinned_and_read_only_public_queries(self):
        sites=adapter.production_sites(RUNTIME)
        self.assertEqual(set(sites),{'GitHub','GitLab','Reddit','Pinterest'})
        for d in sites.values():
            self.assertTrue(d['url'].startswith('https://'))
            self.assertIn(d.get('request_method','GET'),('GET','HEAD'))
if __name__=='__main__':unittest.main()
