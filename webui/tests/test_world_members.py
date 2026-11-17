"""Members, the agent page and hiring (the UI brief of 2026-11-17, slice 3).

One members list with All, People and Agents tabs; an agent's avatar has a ring for its state and a badge for its
engine. An agent's page has three plain fields the owner writes (who it is, how it thinks, its voice), sent with each
of its turns. Hiring asks where the agent runs, and offers the owner's own plan only where the provider's terms allow
a plan to power another tool: never a Claude plan (Anthropic's terms keep it to its own apps).
"""
import re

from tests.test_world_command_deck import CSS, HARNESS, JS, SECTION, SNAP, _node

MEMBERS = SECTION[SECTION.index("  // ---- Members, the agent page and hiring"):SECTION.index("  function mainDashLogHtml(obj)")]


def test_the_engine_badge_names_the_model_family_and_says_default_when_there_is_none():
    out = _node(HARNESS + SECTION + """
const e = (o) => engineOf(o).word;
console.log(JSON.stringify([e({}), e({ modelLabel: 'Assimilis Default Agent' }), e({ modelOverride: 'anthropic/claude-sonnet-4.6' }),
  e({ modelOverride: 'openai/gpt-5.4' }), e({ modelOverride: 'openai/o3' }), e({ modelOverride: 'google/gemini-3-pro' }),
  e({ modelOverride: 'deepseek/deepseek-chat' }), e({ modelOverride: 'meta/llama-4' }), engineOf({}).key]));
""")
    assert out == ["Default", "Default", "Claude", "GPT", "GPT", "Gemini", "DeepSeek", "Llama", "default"]


def test_the_three_fields_go_with_each_turn_and_nothing_is_sent_when_they_are_empty():
    out = _node(HARNESS + SECTION + """
console.log(JSON.stringify({ none: personaPrompt({}), blank: personaPrompt({ persona: { who: '  ' } }),
  full: personaPrompt({ agentRole: 'Wholesale', persona: { who: 'A sales lead.', think: 'Checks records.', voice: 'Warm.' } }),
  long: personaPrompt({ persona: { who: 'x'.repeat(900) } }).length }));
""")
    assert out["none"] == "" and out["blank"] == ""
    assert out["full"] == ("[Who you are, how you think and your voice, set by the owner]: Specialty: Wholesale\n"
                           "Who it is: A sales lead.\nHow it thinks: Checks records.\nVoice: Warm.")
    assert out["long"] < 700                                                    # each field is capped at 600
    send = JS[JS.index("    if (aiObj.rolePrompt) contextSummaries.unshift("):][:400]
    assert "const persona = personaPrompt(aiObj);" in send and "if (persona) contextSummaries.unshift(persona);" in send


def test_hiring_offers_the_owners_own_plan_only_where_the_providers_terms_allow_it():
    out = _node(HARNESS + SECTION + """
const providers = [
  { id: 'openai-codex', display_name: 'ChatGPT', has_key: true, is_oauth: true },
  { id: 'anthropic', display_name: 'Claude', has_key: true, is_oauth: true },
  { id: 'xai-oauth', display_name: 'Grok', has_key: true, is_oauth: true },
  { id: 'deepseek', display_name: 'DeepSeek', has_key: true, is_oauth: false, key_source: 'user' },
  { id: 'openrouter', display_name: 'OpenRouter', has_key: true, is_oauth: false, key_source: 'env' },
  { id: 'groq', display_name: 'Groq', has_key: false }];
const groups = ['openai-codex', 'anthropic', 'xai-oauth', 'deepseek', 'openrouter', 'groq'].map((p) => ({ provider_id: p, models: [{ id: p + '/m', label: p + ' model' }] }));
const runs = hireRunOptions(providers, groups);
console.log(JSON.stringify({ runs: runs.map((r) => [r.value, r.how, r.group || '']), html: hireOptionsHtml(runs),
  form: memberHireHtml({ id: 'm1' }) }));
""")
    assert out["runs"] == [["", "default", ""],
                           ["openai-codex/m", "plan", "ChatGPT: your own plan, signed in on this server"],
                           ["deepseek/m", "key", "DeepSeek: your API key, paid per use"],
                           ["openrouter/m", "key", "OpenRouter: the server's API key, paid per use"]]
    assert "anthropic" not in out["html"] and "xai" not in out["html"] and "groq" not in out["html"]
    assert '<optgroup label="ChatGPT: your own plan, signed in on this server">' in out["html"]
    form = out["form"]
    assert 'name="name" required' in form and 'name="role"' in form and 'name="run"' in form
    assert "A Claude plan isn't offered: Anthropic's terms keep it to its own apps." in form
    assert "const PLAN_OK = new Set(['openai-codex']);" in JS


def test_the_members_list_has_tabs_rings_and_engine_badges():
    out = _node(HARNESS + SECTION + SNAP + """
const m = getObject('m1');
state.objects.find((o) => o.id === 'b1').modelOverride = 'anthropic/claude-sonnet-4.6';
state.objects.find((o) => o.id === 'b1').agentRole = 'Wholesale <leads>';
const html = {};
for (const t of ['all', 'people', 'agents', 'nonsense']) { m.memberTab = t; html[t] = mainDashListHtml(m); }
m.mainHiring = true; m.memberTab = 'all'; html.hiring = mainDashListHtml(m);
console.log(JSON.stringify(html));
""")
    a = out["all"]
    assert re.findall(r'role="tab" aria-selected="(true|false)"[^>]*>(\w+)<', a) == [
        ("true", "All"), ("false", "People"), ("false", "Agents")]
    assert '<div class="mdash-sec">Agents</div>' in a and '<div class="mdash-sec">People</div>' in a
    assert 'class="mdash-av ring-working"' in a and 'class="mdash-av ring-needs"' in a          # b1 busy, b2 waiting
    assert 'mdash-eng eng-claude' in a and 'Wholesale &lt;leads&gt; · ' in a
    assert "Just you. People join through a business account" in a                           # no business account
    assert "<img src=x" not in a                                                               # names escaped
    p, ag = out["people"], out["agents"]
    assert "mainPick(" not in p and "AssimilisWorld.mainOpenPeople()" in p                    # no agents on People
    assert "Just you." not in ag and "mdash-sec" not in ag and "AssimilisWorld.mainNewAgent('m1')" in ag
    assert out["nonsense"] == a                                                                # unknown tab = All
    assert 'class="mdash-hire"' in out["hiring"] and "mainNewAgent(" not in out["hiring"]


def test_an_agents_page_has_the_three_fields_and_its_access_but_assimilis_has_none():
    out = _node(HARNESS + SECTION + SNAP + """
const m = getObject('m1'); const b = getObject('b1');
b.persona = { who: evil, voice: 'Warm.' }; b.readOnly = true; b.toolsets = ['web', 'memory']; b.skillDocs = ['no-ai-slop'];
b.runsOn = { how: 'key', label: 'DeepSeek model (DeepSeek: your API key, paid per use)' };
m.mainAgent = 'b1'; const brain = mainDashSideHtml(m, mainData.get('m1'));
m.mainAgent = 'assimilis'; const pinned = mainDashSideHtml(m, mainData.get('m1'));
console.log(JSON.stringify({ brain, pinned }));
""")
    b = out["brain"]
    assert re.findall(r'<label>([A-Za-z ]+)<textarea class="o-input" name="(\w+)" rows="2" maxlength="600"', b) == [
        ("Who it is", "who"), ("How it thinks", "think"), ("Voice", "voice")]
    assert "AssimilisWorld.mainPersona(this,'b1')" in b and ">Warm.</textarea>" in b
    assert "<img src=x" not in b
    for want in ("Read-only: it never changes the canvas", "Narrow toolset (2 tools)", "no-ai-slop",
                 "DeepSeek model (DeepSeek: your API key, paid per use)", "<h5>Runs on</h5>", "<h5>Access</h5>",
                 "<h5>Skills</h5>"):
        assert want in b, want
    assert "mainPersona" not in out["pinned"] and "<h5>Profile</h5>" not in out["pinned"]


def test_hiring_saving_and_typing_are_kept_safe():
    api = JS[JS.index("    mainNewAgent(objId) {"):JS.index("    mainShowAgent(agentId) {")]
    assert "o.mainHiring = true;" in api and "spawnObject" not in api[:api.index("mainHireCancel")]   # asks first
    hire = api[api.index("    mainHire(form, objId) {"):api.index("    mainMembers(objId, tab) {")]
    for want in ("extra = { title: name, agentRole: role,", "if (run.value) extra.modelOverride = run.value;",
                 "(mainHireRuns || []).find((r) => r.value === runValue)"):
        assert want in hire, want                                   # only a choice the form offered is used
    persona = api[api.index("    mainPersona(form, agentId) {"):api.index("    mainOpenPeople() {")]
    assert ".slice(0, 600)" in persona and "b.type !== 'ai'" in persona
    assert "if (!list.contains(document.activeElement) || !list.querySelector('.mdash-hire'))" in JS
    assert "sel.innerHTML = hireOptionsHtml(mainHireRuns); sel.disabled = false;" in MEMBERS     # name kept


def test_the_styles_are_tokens_only_and_the_needs_ring_pulses_once():
    block = CSS[CSS.index("/* Members, the agent page and hiring (the UI brief, slice 3)."):CSS.index(".mdash-empty { padding: 14px 10px;")]
    assert "#" not in re.sub(r"#maximizedHost", "", block)
    assert "animation: mdash-ring-once var(--as-dur-slow) var(--as-ease-out) 1;" in block
    assert "box-shadow: 0 0 0 2px var(--as-brand-magenta);" in block and "var(--as-ok)" in block
    assert "@media (prefers-reduced-motion: reduce) { .mdash-av.ring-needs { animation: none; } }" in block
    assert "#maximizedHost .mdash-side { padding-bottom: 56px; }" in block                    # clear of the depth rail
    for cls in ("mdash-tabs", "mdash-sec", "mdash-eng", "mdash-hire", "mdash-persona"):
        assert "." + cls in block, cls
