"""Fixed, bounded adapter to pinned Sherlock. No arbitrary commands, sites, proxies or updates."""
from __future__ import annotations
import copy,json,re,sys
from pathlib import Path
from urllib.parse import urlsplit
RUNTIME=Path('/opt/assimilis/components/chappa-tools/current')
SITES=('GitHub','GitLab','Reddit','Pinterest')
def validate_username(value):
    if not isinstance(value,str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,63}',value):
        raise ValueError('Sherlock accepts a username of 1–64 letters, digits, dots, dashes or underscores; not a path, URL or command.')
    return value

def production_sites(runtime=RUNTIME):
    data=json.loads((Path(runtime)/'vendor/sherlock_project/resources/data.json').read_text())
    sites={name:copy.deepcopy(data[name]) for name in SITES}
    # Pinned GitHub entry uses www, which redirects to the canonical public host.
    # Select that canonical host up front; do not follow arbitrary redirects.
    for key in ('url','urlMain'):
        sites['GitHub'][key]=sites['GitHub'][key].replace('https://www.github.com/','https://github.com/')
    return sites

def collect(value,*,runtime=RUNTIME,site_data=None):
    validate_username(value)
    runtime=Path(runtime)
    sys.path.insert(0,str(runtime/'vendor'))
    import requests
    from sherlock_project.sherlock import sherlock
    from sherlock_project.notify import QueryNotify
    from sherlock_project.result import QueryStatus
    sites=copy.deepcopy(site_data) if site_data is not None else production_sites(runtime)
    allowed={urlsplit(d[k]).hostname for d in sites.values() for k in ('url','urlMain','urlProbe') if k in d}
    class LimitedSession(requests.Session):
        def __init__(self):
            super().__init__();self.trust_env=False
        def send(self,request,**kwargs):
            u=urlsplit(request.url)
            if u.scheme not in ('http','https') or u.hostname not in allowed or request.method not in ('GET','HEAD'):
                raise ValueError('Request is outside the pinned read-only Sherlock sources.')
            kwargs.update(stream=True,allow_redirects=False)
            response=super().send(request,**kwargs)
            try:
                parts=[];size=0
                for part in response.iter_content(16384):
                    size+=len(part)
                    if size>1_000_000:raise ValueError('Profile response exceeds the 1 MB source limit.')
                    parts.append(part)
                response._content=b''.join(parts);response._content_consumed=True
                return response
            finally:response.close()
    previous=requests.session
    requests.session=LimitedSession
    try:rows=sherlock(value,sites,QueryNotify(),timeout=8)
    finally:requests.session=previous
    output={'target':value,'type':'person','profiles_found':[],'sources':[],'partial':False,'tool':{'id':'sherlock','version':'0.16.2'},'limitations':['Username matches are candidates, not proof of identity or ownership.','Four pinned public sources; redirects, login, CAPTCHA and rate limits are not bypassed.']}
    for name,row in rows.items():
        status=row['status'].status;http=row.get('http_status');url=row.get('url_user') or sites[name]['url'].format(value)
        failed=not isinstance(http,int) or http in (401,403,429) or http>=500 or 300<=http<400 or status in (QueryStatus.UNKNOWN,QueryStatus.WAF)
        source={'module':'profiles','name':name,'url':url,'status':'failed' if failed else 'completed'}
        if failed:source['error']='Source unavailable, redirected or blocked (HTTP '+str(http)+'); no absence or identity is inferred.';output['partial']=True
        elif status==QueryStatus.CLAIMED:output['profiles_found'].append({'platform':name,'url':url})
        output['sources'].append(source)
    if output['partial']:output['error']='One or more Sherlock sources could not be verified; inspect source statuses.'
    return output

def main():
    value=validate_username(sys.argv[1] if len(sys.argv)==2 else '')
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    from safe_scanner import install_network_guard
    install_network_guard()
    result=collect(value)
    print(json.dumps(result))
if __name__=='__main__':main()
