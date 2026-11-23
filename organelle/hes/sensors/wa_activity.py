"""Own-message activity: timestamps only. Agent and System sends are excluded."""
AGENT_PREFIXES = ('Assimilis · ', 'Assimilis error: ', 'Wha Gwan · ', '[HES]')
BUCKET = 600


def is_agent_text(text):
    return isinstance(text, str) and text.lstrip().startswith(AGENT_PREFIXES)


def bucket(at):
    return int(at // BUCKET)


def first_after(times, start, end=None):
    for t in sorted(times):
        if t >= start and (end is None or t <= end):
            return t
    return None
