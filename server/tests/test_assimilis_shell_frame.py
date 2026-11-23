"""Assimilis floating chat: only the app shell may be framed, and only by this site."""

from __future__ import annotations

from api.helpers import _security_headers


class _HeaderCapture:
    def __init__(self):
        self.sent_headers = []

    def send_header(self, key, value):
        self.sent_headers.append((key, value))


def _headers(handler):
    handler.sent_headers.clear()
    _security_headers(handler)
    return dict(handler.sent_headers)


def test_default_responses_stay_unframeable():
    headers = _headers(_HeaderCapture())
    assert headers["X-Frame-Options"] == "DENY"
    assert "frame-ancestors 'none'" in headers["Content-Security-Policy"]


def test_app_shell_is_frameable_by_this_site_only_and_flag_is_consumed():
    handler = _HeaderCapture()
    handler._frame_same_origin_preset = True
    shell = _headers(handler)
    assert shell["X-Frame-Options"] == "SAMEORIGIN"
    assert "frame-ancestors 'self'" in shell["Content-Security-Policy"]
    assert "frame-ancestors 'none'" not in shell["Content-Security-Policy"]
    # Keep-alive reuses the handler: the next response (an API call) is DENY again.
    after = _headers(handler)
    assert after["X-Frame-Options"] == "DENY"
    assert "frame-ancestors 'none'" in after["Content-Security-Policy"]


def test_only_a_literal_true_flag_relaxes_framing():
    handler = _HeaderCapture()
    handler._frame_same_origin_preset = "yes"
    assert _headers(handler)["X-Frame-Options"] == "DENY"


def test_report_only_twin_matches_the_enforced_frame_rule():
    from server import Handler

    class _Probe(Handler):
        def __init__(self):
            self.sent_headers = []

        def send_header(self, key, value):
            self.sent_headers.append((key, value))

    for preset, want in ((True, "'self'"), (None, "'none'")):
        probe = _Probe()
        if preset:
            probe._frame_same_origin_preset = True
        _security_headers(probe)
        policy = probe.csp_report_only_policy(frame_ancestors=probe._csp_frame_ancestors)
        assert f"frame-ancestors {want}" in policy
