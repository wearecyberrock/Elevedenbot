"""What kind of writing a dictation is, judged from the app it goes into.

Ported from OpenWhispr's src/helpers/toneAppCategories.js (commit 1611a290440c, MIT, Copyright (c) 2024 OpenWhispr
Team; licence in upstream/LICENSE). The lists and the matching rules are OpenWhispr's, unchanged. The desktop app
runs the original file itself (components/assimilis-desktop/lib/openwhispr/toneAppCategories.js); this port is for
dictation that reaches the server with only an app name, such as the card's "Try it" box.

Upstream's notes, kept:
  What kind of writing a dictation is, judged from the app it goes into, so Tone & Style can apply the tone the user
  picked for it: "personal" messages, "work" messages, "email", or "other" for every app not listed here.

  App identities match by whole token or phrase, never bare substring. The identity per platform:
    macOS:   the app's name + bundle id ("Mail com.apple.mail"); the name is localized (WeChat is 微信 on a Chinese
             system), so apps that translate it are listed by their bundle id's token too
    Windows: the exe name + window class ("OUTLOOK.EXE rctrl_renwnd32")
    Linux:   the WM_CLASS or app id ("org.telegram.desktop")
  A browser is judged by its page instead: the host when macOS accessibility exposes the page URL and it's a listed
  site, otherwise the site name its window title ends with ("Inbox (3) - me@gmail.com - Gmail - Google Chrome").
"""
from __future__ import annotations

import re

APP_SIGNATURES = {
    "personal": [
        "whatsapp", "telegram", "telegramdesktop", "keepcoder", "messages", "mobilesms", "phoneexperiencehost",
        "signal", "messenger", "instagram", "facebook", "wechat", "weixin", "xinwechat", "naver.line", "line.exe",
        "viber", "kakaotalk", "kakaotalkmac", "discord", "beeper", "threema", "zalo",
    ],
    "work": [
        "slack", "teams", "msteams", "teams-for-linux", "google chat", "linkedin", "mattermost", "rocket.chat",
        "rocketchat", "zulip", "webex", "zoom", "zoom.us", "lark", "feishu", "dingtalk", "dingtalkmac", "wxwork",
        "wecom", "weworkmac", "chanty", "flock", "pumble", "ringcentral",
    ],
    "email": [
        "mail", "outlook", "olk", "hxoutlook", "gmail", "superhuman", "spark", "airmail", "thunderbird", "betterbird",
        "mimestream", "hey", "protonmail", "canarymail", "postbox", "em client", "mailclient", "mailspring",
        "evolution", "geary", "kmail", "kmail2", "bluemail", "missive", "shortwave", "tutanota",
    ],
}

BROWSER_SIGNATURES = [
    "chrome", "chromium", "safari", "firefox", "msedge", "microsoft edge", "microsoft-edge", "arc", "brave", "opera",
    "vivaldi", "zen", "orion", "dia", "comet", "librewolf", "waterfox", "floorp", "thorium", "yandex", "duckduckgo",
    "sidekick",
]

# Hosts match exactly or as a parent domain ("app.slack.com" ends in "slack.com").
SITE_HOSTS = {
    "personal": [
        "whatsapp.com", "telegram.org", "instagram.com", "messenger.com", "facebook.com", "x.com", "twitter.com",
        "discord.com", "messages.google.com", "snapchat.com",
    ],
    "work": [
        "slack.com", "teams.microsoft.com", "teams.live.com", "teams.cloud.microsoft", "chat.google.com",
        "linkedin.com", "zoom.us",
    ],
    "email": [
        "mail.google.com", "outlook.live.com", "outlook.office.com", "outlook.office365.com",
        "outlook.cloud.microsoft", "mail.yahoo.com", "mail.proton.me", "app.fastmail.com", "mail.superhuman.com",
        "app.hey.com", "mail.zoho.com", "mail.aol.com", "app.tuta.com",
    ],
}

# The site name a page title ends with, compared whole after normalizing.
SITE_TITLES = {
    "personal": [
        "whatsapp", "whatsapp business", "telegram", "telegram web", "instagram", "messenger", "facebook", "x",
        "discord", "google messages", "messages for web", "phone link",
    ],
    "work": ["slack", "microsoft teams", "google chat", "linkedin", "zoom"],
    "email": [
        "gmail", "outlook", "yahoo mail", "proton mail", "fastmail", "superhuman", "hey", "zoho mail", "icloud mail",
    ],
}

CATEGORIES = ["email", "work", "personal"]


def _token_pattern(entry: str) -> re.Pattern:
    return re.compile(r"(?:^|[^a-z0-9])" + re.escape(entry) + r"(?:$|[^a-z0-9])")


APP_PATTERNS = {c: [_token_pattern(e) for e in APP_SIGNATURES[c]] for c in CATEGORIES}
# Apps judged by their window title rather than their own identity: browsers, and on Windows the frame host every UWP
# app (WhatsApp, Phone Link) runs in, whose title is the app's name.
TITLE_JUDGED_PATTERNS = [_token_pattern(e) for e in BROWSER_SIGNATURES + ["applicationframehost"]]

# Every Chromium and Electron window on Windows has this class, so "chrome" inside it says nothing about the app.
CHROMIUM_WINDOW_CLASS = re.compile(r"chrome_widgetwin_[0-9]+")

# A title segment that is the browser's own name, as a whole segment, so a page such as "gmail - Brave Search" keeps
# its words.
BROWSER_TITLE_NAME = re.compile(
    r"(?:google chrome|chromium|microsoft edge|mozilla firefox|firefox|librewolf|waterfox|floorp|zen browser|brave|"
    r"opera|vivaldi|thorium|yandex)(?: private browsing| \(.*\))?")
TITLE_SEPARATOR = re.compile("\\s[-\u2013\u2014|\u00b7\u2022/]\\s")
ZERO_WIDTH = re.compile("[\u200b-\u200d\ufeff]")


def _normalize_signature(app_signature) -> str:
    return CHROMIUM_WINDOW_CLASS.sub(" ", str(app_signature or "").lower())


def _match_app(signature: str):
    return next((c for c in CATEGORIES if any(p.search(signature) for p in APP_PATTERNS[c])), None)


def _is_browser_title_name(segment: str) -> bool:
    return BROWSER_TITLE_NAME.fullmatch(segment) is not None


# The browser's name ends the title, or comes just before the profile Chrome on macOS appends after it.
def _without_browser_name(segments: list) -> list:
    last = len(segments) - 1
    if _is_browser_title_name(segments[last]):
        return segments[:last]
    if last > 0 and _is_browser_title_name(segments[last - 1]):
        return segments[:last - 1]
    return segments


def _match_host(url_host: str):
    host = re.sub(r"^www\.", "", url_host.lower())
    return next((c for c in CATEGORIES if any(host == s or host.endswith("." + s) for s in SITE_HOSTS[c])), None)


# Whether a host carries a site name's brand, its first word, as a label: "icloud mail" on www.icloud.com,
# "yahoo mail" on mail.yahoo.co.uk.
def _host_carries_site(url_host: str, site_name: str) -> bool:
    return site_name.split(" ")[0] in re.split(r"[.-]", url_host.lower())


# The site name is the last segment of the page title; Edge may put a profile name after it, so there the segment
# before counts too. Whole-segment equality keeps a page that merely mentions a site name out.
def _match_title(window_title: str, accepts=lambda _s: True) -> str:
    title = ZERO_WIDTH.sub("", window_title.lower())
    segments = _without_browser_name([s.strip() for s in TITLE_SEPARATOR.split(title)])
    segments = segments[-2:] if title.endswith("microsoft edge") else segments[-1:]
    candidates = [re.sub(r"\sand [0-9]+ more (?:pages?|tabs?)\Z", "", re.sub(r"^\([0-9]+\+?\)\s*", "", s)).strip()
                  for s in segments]
    return next((c for c in CATEGORIES if any(s in SITE_TITLES[c] and accepts(s) for s in candidates)), "other")


def classify_tone_app_category(context) -> str:
    """context: {appSignature?, windowTitle?, urlHost?} or None. Returns "personal", "work", "email" or "other"."""
    if not context:
        return "other"
    signature = _normalize_signature(context.get("appSignature"))
    app = _match_app(signature)
    if app:
        return app
    if not any(p.search(signature) for p in TITLE_JUDGED_PATTERNS):
        return "other"
    url_host = context.get("urlHost") or ""
    by_host = url_host and _match_host(url_host)
    if by_host:
        return by_host
    if not context.get("windowTitle"):
        return "other"
    # A host not listed here (iCloud Mail is www.icloud.com) leaves it to the title, but only to a site name the host
    # itself carries: a Notion page titled "Hey" or "Outlook" stays other.
    return _match_title(context["windowTitle"],
                        lambda site_name: not url_host or _host_carries_site(url_host, site_name))
