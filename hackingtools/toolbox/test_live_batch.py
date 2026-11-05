"""Explicit live batch-helper checks; only synthetic local commands in our toolbox."""
import json
import os
import subprocess
import unittest

NAME='assimilis-hackingtools'
def py(code):return subprocess.check_output(['docker','exec',NAME,'python3','-c',code],text=True)
def make(targets,script):
    py('from pathlib import Path;Path("/workspace/.assimilis-batch-targets").write_text('+repr(targets)+');Path("/workspace/.assimilis-batch-worker.py").write_text('+repr(script)+')')
def command(*extra):return ['docker','exec',NAME,'toolbox-batch','--targets','/workspace/.assimilis-batch-targets',*extra,'--','/usr/bin/python3','/workspace/.assimilis-batch-worker.py','{target}']
def report(batch):return json.loads(py('import json;from pathlib import Path;print((Path("/workspace/.toolbox-batches")/'+repr(batch)+'/"summary.json").read_text())'))

@unittest.skipUnless(os.environ.get('ASSIMILIS_TOOLBOX_LIVE_TEST')=='1','explicit owner opt-in required')
class BatchLive(unittest.TestCase):
    def test_parallel_and_literal_input(self):
        make('alpha; touch INJECTION_MARKER\nbeta\ngamma\ndelta\nepsilon\nzeta\n','import sys,time\ntime.sleep(.3)\nprint(sys.argv[1])\n')
        r=subprocess.run(command('--parallel','4'),capture_output=True,text=True,timeout=15);self.assertEqual(r.returncode,0,r.stderr)
        batch=r.stdout.splitlines()[0].split()[1].rstrip(':');data=report(batch);jobs=data['jobs'];events=[(j['startedAt'],1) for j in jobs]+[(j['finishedAt'],-1) for j in jobs]
        self.assertEqual(max(sum(step for t,step in events if t<=tick) for tick,_ in events),4)
        self.assertEqual(len({j['pid'] for j in jobs}),6)
        self.assertEqual(py('from pathlib import Path;print(Path("/workspace/INJECTION_MARKER").exists())').strip(),'False')
    def test_individual_running_and_queued_cancellation(self):
        make('alpha\nbeta\ngamma\ndelta\nepsilon\nzeta\n','import time,sys\ntime.sleep(3)\nprint(sys.argv[1])\n')
        p=subprocess.Popen(command('--parallel','4'),stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        try:
            assert p.stdout is not None
            batch=p.stdout.readline().split()[1].rstrip(':')
            code='import json,time;from pathlib import Path;time.sleep(.4);d=Path("/workspace/.toolbox-batches")/'+repr(batch)+';print(json.dumps([json.loads(p.read_text()) for p in d.glob("*.json")]))'
            rows=json.loads(py(code));ids=[next(j['id'] for j in rows if j['status']==state) for state in ['running','queued']]
            for ident in ids:subprocess.run(['docker','exec',NAME,'toolbox-batch','--cancel-job',batch+'/'+ident],check=True,capture_output=True)
            p.communicate(timeout=15);self.assertEqual(p.returncode,1)
            jobs=report(batch)['jobs'];self.assertEqual(sum(j['status']=='cancelled' for j in jobs),2);self.assertEqual(sum(j['status']=='completed' for j in jobs),4)
        finally:
            if p.poll() is None:p.terminate();p.wait(timeout=5)
    def test_output_cap_does_not_limit_tool_artifacts(self):
        make('large-output\n','from pathlib import Path\nPath("/workspace/.assimilis-artifact-check").write_bytes(b"x"*200001)\nprint("x"*200001)\n')
        r=subprocess.run(command(),capture_output=True,text=True,timeout=15);self.assertEqual(r.returncode,0,r.stderr)
        batch=r.stdout.splitlines()[0].split()[1].rstrip(':');j=report(batch)['jobs'][0]
        self.assertTrue(j['outputLimited']);self.assertEqual(j['status'],'completed')
        sizes=json.loads(py('import json;from pathlib import Path;d=Path("/workspace/.toolbox-batches")/'+repr(batch)+';print(json.dumps([(d/'+repr(j['stdoutFile'])+').stat().st_size,Path("/workspace/.assimilis-artifact-check").stat().st_size]))'))
        self.assertEqual(sizes,[100000,200001])
    def test_timeout_is_failure_not_success(self):
        make('timeout\n','import time\ntime.sleep(3)\n')
        r=subprocess.run(command('--timeout','1'),capture_output=True,text=True,timeout=10);self.assertEqual(r.returncode,1)
        batch=r.stdout.splitlines()[0].split()[1].rstrip(':');j=report(batch)['jobs'][0];self.assertTrue(j['timedOut']);self.assertEqual(j['status'],'failed')

if __name__=='__main__':unittest.main()
