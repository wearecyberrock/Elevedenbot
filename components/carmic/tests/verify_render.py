#!/usr/bin/env python3
"""Verify actual decoded video frames before allowing publication."""
import hashlib,json,subprocess
from pathlib import Path
P=Path('/opt/assimilis/components/carmic');O=P/'render-out'
def sandbox(cmd):
 return subprocess.check_output(['systemd-run','--wait','--pipe','--quiet','-p','User=nobody','-p','Group=nogroup','-p','PrivateNetwork=yes','-p','ProtectSystem=strict','-p',f'ReadWritePaths={O}','-p','RuntimeMaxSec=40','-p','MemoryMax=512M','-p','CPUQuota=100%',*map(str,cmd)],stderr=subprocess.STDOUT)
meta=json.loads(sandbox([P/'ffprobe','-v','error','-count_frames','-show_entries','stream=codec_name,width,height,r_frame_rate,nb_read_frames,duration','-of','json',O/'export.mp4']))
v=next(s for s in meta['streams'] if s['codec_name']=='h264');assert (v['width'],v['height'],v['nb_read_frames'],v['duration'],v['r_frame_rate'])==(640,360,'24','2.000000','12/1'),v
sandbox([P/'ffmpeg','-v','error','-y','-i',O/'export.mp4','-an','-f','framemd5',O/'frames.md5'])
rows=[x.split(',') for x in (O/'frames.md5').read_text().splitlines() if x and not x.startswith('#')];hashes=[r[-1].strip() for r in rows];assert len(rows)==24 and len(set(hashes))==24
png=json.loads(sandbox([P/'ffprobe','-v','error','-show_entries','stream=codec_name,width,height','-of','json',O/'proof.png']));assert png['streams'][0]['codec_name']=='png';assert png['streams'][0]['width']==1200
result={'video':v,'decoded_frames':len(rows),'distinct_frames':len(set(hashes)),'proof':png['streams'][0],'files':{n:hashlib.sha256((O/n).read_bytes()).hexdigest() for n in ['proof.png','export.mp4']},'browser':json.loads((O/'browser-results.json').read_text())}
(O/'verification.json').write_text(json.dumps(result,indent=2));print(json.dumps(result,indent=2))
