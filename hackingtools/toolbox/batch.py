#!/opt/toolbox/venv/bin/python
"""Explicit argv-based, bounded per-target fan-out inside the manual toolbox."""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import threading
import time
import uuid

MAX_OUTPUT=100000
STOP=threading.Event()
ACTIVE={}
LOCK=threading.Lock()

def argv_for(template,target,index):
    if target.startswith('-'):raise ValueError('A target cannot begin with a command-option dash')
    if not any('{target}' in s for s in template):raise ValueError('Command arguments must contain {target}')
    if Path(template[0]).name in {'sh','bash','zsh','dash','ksh','fish','python','python3','node','ruby','perl'}:
        for arg in template[1:]:
            if not arg.startswith('-') or arg=='-m':break
            if arg not in {'-I','-u','-B','-s','-E'}:
                raise ValueError('Use a documented tool executable, script file or -m module, not inline interpreter code')
    return [s.replace('{target}',target).replace('{index}',str(index)) for s in template]

def parallel_for(requested,binary,records):
    limit=max(1,min(4,int(requested)))
    for r in records:
        if r.get('executable')==Path(binary).name:limit=min(limit,max(1,int(r.get('defaultParallel',1))))
    return limit

def stop_all(signum=None,frame=None):
    STOP.set()
    with LOCK:
        for p in ACTIVE.values():
            try:os.killpg(p.pid,signal.SIGKILL)
            except ProcessLookupError:pass

def execute(job,folder,timeout,cwd):
    file=folder/(job['id']+'.json')
    def save():
        temp=file.with_suffix('.tmp');temp.write_text(json.dumps(job,indent=2)+'\n');temp.replace(file)
    save()
    if STOP.is_set() or file.with_suffix('.cancel').exists():job['status']='cancelled';save();return job
    job['status']='running';job['startedAt']=time.time();save()
    stdout=folder/(job['id']+'.stdout.txt');stderr=folder/(job['id']+'.stderr.txt')
    job['stdoutFile']=stdout.name;job['stderrFile']=stderr.name
    try:
        with stdout.open('wb') as out,stderr.open('wb') as err:
            p=subprocess.Popen(job['argv'],shell=False,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,cwd=cwd,start_new_session=True)
            def drain(pipe,dest):
                kept=0
                for chunk in iter(lambda:pipe.read(4096),b''):
                    part=chunk[:max(0,MAX_OUTPUT-kept)];dest.write(part);dest.flush();kept+=len(part)
                    if len(part)<len(chunk):job['outputLimited']=True
            readers=[threading.Thread(target=drain,args=(p.stdout,out),daemon=True),threading.Thread(target=drain,args=(p.stderr,err),daemon=True)]
            for reader in readers:reader.start()
            with LOCK:
                ACTIVE[job['id']]=p
                if STOP.is_set():os.killpg(p.pid,signal.SIGKILL)
            job['pid']=p.pid;save()
            try:
                deadline=time.monotonic()+timeout
                while p.poll() is None:
                    if file.with_suffix('.cancel').exists():
                        job['cancelled']=True;os.killpg(p.pid,signal.SIGKILL);break
                    if time.monotonic()>=deadline:raise subprocess.TimeoutExpired(job['argv'],timeout)
                    time.sleep(.15)
                code=p.wait()
            except subprocess.TimeoutExpired:
                os.killpg(p.pid,signal.SIGKILL);p.wait();job['timedOut']=True;code=p.returncode
            finally:
                try:os.killpg(p.pid,signal.SIGKILL)
                except ProcessLookupError:pass
                for reader in readers:reader.join(timeout=5)
        job['exitCode']=code
        job['status']='cancelled' if STOP.is_set() or job.get('cancelled') else 'completed' if code==0 else 'failed'
        job['outputLimited']=stdout.stat().st_size>=MAX_OUTPUT or stderr.stat().st_size>=MAX_OUTPUT
    except OSError as exc:
        job['status']='failed';job['error']=str(exc)[:500];job['exitCode']=None
    finally:
        with LOCK:ACTIVE.pop(job['id'],None)
        job['finishedAt']=time.time();save()
    return job

def main():
    if not Path('/.dockerenv').exists():raise SystemExit('Run toolbox-batch inside the dedicated toolbox, never on the host')
    parser=argparse.ArgumentParser(description='One bounded child process per target, with literal argv substitution and separate logs. No shell evaluation or unattended prompt answering.')
    parser.add_argument('--cancel-job',help='Request cancellation with BATCH_ID/JOB_ID from saved metadata')
    parser.add_argument('--targets',type=Path,help='UTF-8 text file, one target per line; up to 20 distinct targets')
    parser.add_argument('--parallel',type=int,default=4,help='1–4, reduced automatically for known heavy/high-impact/device tools')
    parser.add_argument('--timeout',type=int,default=300,help='Per-target deadline, 1–3600 seconds')
    parser.add_argument('command',nargs=argparse.REMAINDER,help='After --, a real tool argv with {target}; optional {index} for per-job output paths')
    args=parser.parse_args();template=args.command[1:] if args.command[:1]==['--'] else args.command
    if args.cancel_job:
        if not re.fullmatch(r'[0-9a-f]{32}/[0-9a-f]{32}',args.cancel_job):parser.error('Use BATCH_ID/JOB_ID')
        batch_id,job_id=args.cancel_job.split('/')
        jobfile=Path('/workspace/.toolbox-batches')/batch_id/(job_id+'.json')
        job=json.loads(jobfile.read_text())
        if job['status'] in ['queued','running']:jobfile.with_suffix('.cancel').touch()
        print('Cancellation requested; read the job JSON for its confirmed final state.');return 0
    if args.targets is None:parser.error('--targets is required for a new batch')
    if args.targets.stat().st_size>1000000:parser.error('Target file exceeds 1 MB')
    if not template:parser.error('Supply the documented noninteractive tool command after --')
    targets=list(dict.fromkeys(s.strip() for s in args.targets.read_text().splitlines() if s.strip()))
    if not 1<=len(targets)<=20:parser.error('Use 1–20 distinct targets')
    if not 1<=args.timeout<=3600:parser.error('Timeout must be 1–3600 seconds')
    jobs=[{'id':uuid.uuid4().hex,'target':t,'argv':argv_for(template,t,i+1),'status':'queued','exitCode':None} for i,t in enumerate(targets)]
    records=json.loads(Path('/opt/toolbox/catalog.json').read_text());parallel=parallel_for(args.parallel,template[0],records)
    batch=Path('/workspace/.toolbox-batches')/uuid.uuid4().hex;batch.mkdir(mode=0o700,parents=True)
    print(f'Batch {batch.name}: {len(jobs)} separate target processes; parallel cap {parallel}. Ctrl-C cancels this batch.',flush=True)
    print('Logs: '+str(batch),flush=True)
    for job in jobs:
        job['batchId']=batch.name
        (batch/(job['id']+'.json')).write_text(json.dumps(job,indent=2)+'\n')
    signal.signal(signal.SIGINT,stop_all);signal.signal(signal.SIGTERM,stop_all)
    with ThreadPoolExecutor(max_workers=parallel) as pool:
        futures=[pool.submit(execute,j,batch,args.timeout,Path.cwd()) for j in jobs]
        for future in as_completed(futures):
            job=future.result();print(job['target']+': '+job['status']+' (exit '+str(job['exitCode'])+')',flush=True)
    (batch/'summary.json').write_text(json.dumps({'parallel':parallel,'jobs':jobs},indent=2)+'\n')
    return 0 if all(j['status']=='completed' for j in jobs) else 1

if __name__=='__main__':
    try:raise SystemExit(main())
    except ValueError as exc:raise SystemExit(str(exc))
