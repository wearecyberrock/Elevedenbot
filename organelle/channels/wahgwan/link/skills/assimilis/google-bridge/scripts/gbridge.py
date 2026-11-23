"""Call the user's Assimilis Google Bridge (their own Apps Script): gbridge.py ACTION ['{json args}']."""
import json
import os
import sys
import urllib.error
import urllib.request


def main():
    url, token = os.environ.get('GOOGLE_BRIDGE_URL', ''), os.environ.get('GOOGLE_BRIDGE_TOKEN', '')
    if not url.startswith('https://script.google.com/') or not token:
        print(json.dumps(dict(ok=False, error='Google Bridge is not set up: Assimilis dashboard -> Connect -> Google Bridge')))
        return 2
    if len(sys.argv) < 2:
        print(json.dumps(dict(ok=False, error='usage: gbridge.py ACTION [JSON]')))
        return 2
    args = json.loads(sys.argv[2]) if len(sys.argv) > 2 else {}
    body = json.dumps(dict(token=token, action=sys.argv[1], args=args)).encode()
    # Apps Script answers a POST with a redirect to the result; urllib follows it with a GET.
    request = urllib.request.Request(url, data=body, headers={'Content-Type': 'application/json'}, method='POST')
    try:
        with urllib.request.urlopen(request, timeout=90) as response:
            text = response.read(5_000_000).decode('utf-8', 'replace')
    except urllib.error.HTTPError as error:
        text = json.dumps(dict(ok=False, error='Google answered HTTP %d' % error.code))
    except urllib.error.URLError as error:
        text = json.dumps(dict(ok=False, error='Google Bridge unreachable: %s' % error.reason))
    try:
        print(json.dumps(json.loads(text), ensure_ascii=False))
    except ValueError:
        print(json.dumps(dict(ok=False, error='The bridge did not answer with JSON; is the web app deployed with access "Anyone"?')))
    return 0


if __name__ == '__main__':
    sys.exit(main())
