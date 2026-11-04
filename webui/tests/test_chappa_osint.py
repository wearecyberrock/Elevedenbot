from api import chappa_osint
import pytest

@pytest.fixture(scope='session', autouse=True)
def test_server():
    # These are bridge-unit contracts; the real Unix worker is tested separately.
    yield


def test_only_fixed_owner_worker_actions_are_forwarded(monkeypatch):
    calls=[]
    monkeypatch.setattr(chappa_osint,'_request',lambda method,path,body=None:(calls.append((method,path,body)) or {'ok':True}))
    assert chappa_osint.post('case',{'title':'owner fixture'})['ok']
    assert chappa_osint.post('scan',{'caseId':'fixture','target':'example.test'})['ok']
    assert not chappa_osint.post('http://169.254.169.254/',{})['ok']
    assert calls==[('POST','/case',{'title':'owner fixture'}),('POST','/scan',{'caseId':'fixture','target':'example.test'})]


def test_missing_worker_is_unavailable_not_empty_success(monkeypatch):
    monkeypatch.setattr(chappa_osint,'SOCKET','/does/not/exist')
    out=chappa_osint.overview()
    assert out['ok'] is False and out['available'] is False


def test_pinned_globe_wasm_is_allowed_without_arbitrary_javascript_eval():
    from api.helpers import _CSP_SHARED_POLICY_TEMPLATE as policy
    scripts=policy.split('script-src ',1)[1].split(';',1)[0].split()
    assert "'wasm-unsafe-eval'" in scripts
    assert "'unsafe-eval'" not in scripts
