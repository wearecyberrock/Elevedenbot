"""Read-only, secret-free model-role metadata for this native runtime only.

Never reads another profile, account store or credential value. This describes
saved routing, not loaded agent state, provider entitlement or task quality.
"""
import re

_ID = re.compile(r'[A-Za-z0-9_.:/@+\-]{1,180}\Z')
_TASKS = ('compression', 'title_generation', 'review', 'vision', 'background_review', 'approval')

def _identifier(value):
    return value if isinstance(value, str) and _ID.fullmatch(value) else None

def public_model_routing(config):
    config = config if isinstance(config, dict) else {}
    raw = config.get('model')
    raw = raw if isinstance(raw, dict) else {'default': raw}
    primary = {'provider': _identifier(raw.get('provider')), 'model': _identifier(raw.get('default')), 'source': 'configured'}
    def route(value):
        value = value if isinstance(value, dict) else {}
        provider, model = _identifier(value.get('provider')), _identifier(value.get('model'))
        inherited = provider in (None, 'auto')
        return {'provider': primary['provider'] if inherited else provider,
                'model': model or (primary['model'] if inherited else None),
                'source': 'inherit_primary' if inherited and not model else 'configured'}
    delegation = route(config.get('delegation'))
    overrides = (config.get('delegation') or {}).get('request_overrides') if isinstance(config.get('delegation'), dict) else None
    cap = overrides.get('max_tokens') if isinstance(overrides, dict) else None
    if type(cap) is int and cap > 0:
        delegation['max_output_tokens'] = cap
    auxiliary = config.get('auxiliary') if isinstance(config.get('auxiliary'), dict) else {}
    fallbacks = config.get('fallback_providers')
    if not isinstance(fallbacks, list):
        legacy = config.get('fallback_model')
        fallbacks = [legacy] if isinstance(legacy, dict) else []
    aliases = []
    raw_aliases = dict(raw.get('aliases') or {}) if isinstance(raw.get('aliases'), dict) else {}
    if isinstance(config.get('model_aliases'), dict):
        raw_aliases.update(config['model_aliases'])
    for name, value in sorted(raw_aliases.items(), key=lambda item: str(item[0])):
        if not _identifier(name):
            continue
        if isinstance(value, str) and '/' in value:
            provider, model = value.split('/', 1)
            value = {'provider': provider, 'model': model}
        if isinstance(value, dict):
            aliases.append({'name': name, **route(value)})
    return {'scope': 'current_runtime_profile', 'state': 'saved_configuration',
            'running_agents_reloaded': False, 'primary': primary, 'delegation': delegation,
            'fallbacks': [route(item) for item in fallbacks if isinstance(item, dict)],
            'auxiliary': {task: route(auxiliary.get(task)) for task in _TASKS}, 'aliases': aliases}

def current_model_routing():
    from api.config import get_config_snapshot
    return public_model_routing(get_config_snapshot())
