#!/usr/bin/python3
"""Provision only the dedicated owner toolbox; preserve existing services/state."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess

NAME='assimilis-hackingtools'
NETWORK='assimilis-hackingtools'
BRIDGE='as-hackbox0'
LABEL='tech.assimilis.owner-toolbox'
FORWARD='AS_HACK_FWD'
INPUT='AS_HACK_IN'
BLOCKED=['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16','172.16.0.0/12','192.168.0.0/16','198.18.0.0/15','224.0.0.0/4','240.0.0.0/4']

def run(args,check=True):
    return subprocess.run(args,check=check,capture_output=True,text=True)

def owned(info):return info.get('Config',{}).get('Labels',{}).get(LABEL)=='1'

def forward_rules():
    return [['-i',BRIDGE,'-d',subnet,'-j','REJECT'] for subnet in BLOCKED]

def container_args(image):
    if not re.fullmatch(r'sha256:[0-9a-f]{64}',image):raise ValueError('Pin the actual image digest')
    args=['docker','create','--name',NAME,'--label',LABEL+'=1','--network',NETWORK,
          '--restart=no','--cap-drop=ALL','--security-opt=no-new-privileges:true',
          '--memory=1536m','--memory-swap=2g','--cpus=1.5','--pids-limit=256',
          '--ulimit=nofile=4096:4096','--sysctl=net.ipv6.conf.all.disable_ipv6=1',
          '--mount','type=volume,src=assimilis-hackingtools-home,dst=/root',
          '--mount','type=volume,src=assimilis-hackingtools-workspace,dst=/workspace']
    for cap in ['CHOWN','DAC_OVERRIDE','FOWNER','FSETID','SETGID','SETUID']:
        args+=['--cap-add='+cap]
    return args+[image]

def firewall():
    for chain in [FORWARD,INPUT]:
        if run(['iptables','-w','5','-S',chain],check=False).returncode:
            run(['iptables','-w','5','-N',chain])
    for rule in forward_rules():
        if run(['iptables','-w','5','-C',FORWARD,*rule],check=False).returncode:
            run(['iptables','-w','5','-A',FORWARD,*rule])
    if run(['iptables','-w','5','-C',INPUT,'-j','REJECT'],check=False).returncode:
        run(['iptables','-w','5','-A',INPUT,'-j','REJECT'])
    for parent,chain in [('DOCKER-USER',FORWARD),('INPUT',INPUT)]:
        rule=['-i',BRIDGE,'-j',chain]
        if run(['iptables','-w','5','-C',parent,*rule],check=False).returncode:
            run(['iptables','-w','5','-I',parent,'1',*rule])

def provision(image,start=True):
    if os.geteuid()!=0:raise PermissionError('Owner-root provisioning only')
    inspected=run(['docker','network','inspect',NETWORK],check=False)
    if inspected.returncode:
        run(['docker','network','create','--label',LABEL+'=1','--opt','com.docker.network.bridge.name='+BRIDGE,NETWORK])
    else:
        net=json.loads(inspected.stdout)[0]
        if net.get('Labels',{}).get(LABEL)!='1' or net.get('Options',{}).get('com.docker.network.bridge.name')!=BRIDGE:
            raise RuntimeError('Refusing to reuse an unowned network')
    firewall()
    for volume in ['assimilis-hackingtools-home','assimilis-hackingtools-workspace']:
        data=run(['docker','volume','inspect',volume],check=False)
        if data.returncode:run(['docker','volume','create','--label',LABEL+'=1',volume])
        elif json.loads(data.stdout)[0].get('Labels',{}).get(LABEL)!='1':raise RuntimeError('Refusing unowned volume')
    data=run(['docker','container','inspect',NAME],check=False)
    if data.returncode:run(container_args(image))
    else:
        info=json.loads(data.stdout)[0]
        if not owned(info) or info['Image']!=image:raise RuntimeError('Container exists with unapproved owner/image; preserve it for review')
    if start:run(['docker','start',NAME])
    print(json.dumps({'container':NAME,'image':image,'network':NETWORK,'started':start,'hostMounts':False}))

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--image',required=True);p.add_argument('--no-start',action='store_true');a=p.parse_args();provision(a.image,not a.no_start)
