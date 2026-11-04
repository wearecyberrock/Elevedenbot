"""Restricted adapter around the pinned owner Nose scanner; no active probes or private-network HTTP."""
import importlib.util
import ipaddress
import json
import re
import socket
import sys
from pathlib import Path
spec = importlib.util.spec_from_file_location('nose_original', Path(__file__).parent / 'chappa-bot/scripts/super_osint.py')
original = importlib.util.module_from_spec(spec)
spec.loader.exec_module(original)

def public_ip(value):
    ip = ipaddress.ip_address(str(value).split('%')[0])
    if not ip.is_global or ip.is_multicast or ip.is_unspecified:
        raise ValueError('Private, local, reserved and multicast network targets are refused.')
    return ip

def install_network_guard():
    lookup = socket.getaddrinfo
    connect = socket.socket.connect
    def guarded_lookup(host, *args, **kwargs):
        result = lookup(host, *args, **kwargs)
        for entry in result:
            public_ip(entry[4][0])
        return result
    def guarded_connect(self, address):
        if self.family in (socket.AF_INET, socket.AF_INET6):
            public_ip(address[0])  # create_connection supplies the checked numeric address, not a re-resolved name
        return connect(self, address)
    socket.getaddrinfo = guarded_lookup
    socket.socket.connect = guarded_connect

def phone(value):
    if not re.fullmatch(r'\+[1-9][0-9]{6,14}', value):
        raise ValueError('Use international phone syntax, e.g. +1876 followed by the number.')
    original.source_event('phone', 'International phone syntax', 'completed')
    return {'target': value, 'type': 'phone', 'normalized': value, 'country': '', 'search_references': [
        'https://www.google.com/search?q=' + original.urllib.parse.quote('"'+value+'"')],
        'limitations': ['Syntax and search references only. No carrier, subscriber identity, account registration or location is verified.']}

def ip_scan(value):
    public_ip(value)
    result = {'target': value, 'type': 'ip', 'geo': {}, 'reverse_dns': None,
              'limitations': ['No commercially licensed IP-geolocation or reputation provider is configured.']}
    try:
        result['reverse_dns'] = socket.gethostbyaddr(value)[0]
        original.source_event('ptr', 'Reverse DNS', 'completed')
    except Exception as error:
        original.source_event('ptr', 'Reverse DNS', 'failed', error=error)
    original.source_event('geo', 'IP geolocation', 'unavailable', error='Provider not configured; free non-commercial endpoint excluded')
    original.source_event('threat', 'Threat reputation', 'unavailable', error='Provider not configured')
    return result

def main():
    install_network_guard()
    original.scan_phone = phone
    original.scan_ip = ip_scan
    # The worker's fixed argv never adds this option; refuse it here too.
    if '--active-probes' in sys.argv:
        raise ValueError('Active probes are disabled.')
    return original.main()

if __name__ == '__main__':
    raise SystemExit(main())
