"""DAOP2 step 4 (owner, 2026-11-20): real wiring.

"The wiring only works if the agent they are connected to knows what it is and how to use it."
Browser check: tests/browser_wiring_e2e.mjs.
"""
import re
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")


def block(start, end):
    return JS[JS.index(start):JS.index(end, JS.index(start))]


def test_every_kind_an_agent_uses_says_what_it_is_and_how_to_use_it():
    tools = block("  const WIRE_TOOLS = {", "  // Layout and views")
    for key in ("note", "table", "graph", "math", "code", "api", "mcp", "ppu", "doc", "image", "fanout", "ai", "crew",
                "'app:opencode'", "'app:all-agents-in-one'", "'app:opendesign'"):
        assert re.search(r"^\s+%s:\s+\{ what: '" % key, tools, re.M), key
    # Each entry: what it is, what it gives an agent, what it does with an agent's reply, and its calls.
    for entry in re.findall(r"\{ what: .*?calls:", tools, re.S):
        assert "gives:" in entry and "takes:" in entry, entry
    # Calls are real interact_object actions on the object's own id.
    assert "const CALL = (id, fields) => `<CANVAS_MUTATE>${JSON.stringify(Object.assign({ action: 'interact_object', id }, fields))}</CANVAS_MUTATE>`;" in JS
    # Anything else falls back to its type's name and, if it can run, a run call.
    assert "return { what: String(meta.label || obj.type), gives: 'its current state', takes: 'your reply as its input'," in JS


def test_agents_are_told_about_everything_wired_to_them_both_ways():
    entries = block("  function wiredEntries(aiObj) {", "  // The owner sees what the agent is told")
    assert "getUpstreamObjects(aiObj.id).forEach(" in entries and "getDownstreamObjects(aiObj.id).forEach(" in entries
    w = block("  function wiredToolsBlock(aiObj, opts) {", "  function wiredIds(aiObj) {")
    assert "const seen = new Map(wiredEntries(aiObj).map((e) => [e.o.id, e]));" in w
    assert "'wired both ways' : (up ? 'wired into you' : 'your replies flow into it')" in w
    assert "Use only these ids." in w
    send = block("  async function sendAiBrainMessage(objId, rawText, opts) {", "    const fullOutgoingPrompt = aiObj.isCore")
    assert "const tools = wiredToolsBlock(aiObj);\n      if (tools) contextSummaries.push(tools);" in send
    # Bot HQ and OpenCode do not run canvas actions: they get what each wired object is, and its data.
    assert "const toolsCtx = wiredToolsBlock(obj);" in JS            # Bot HQ: with calls (it runs them since 2026-11-21)
    assert "const wired = ups.length ? [wiredToolsBlock(o, { calls: false })].concat(ups.map(summarizeObjectForAi))" in JS
    assert "text: wired ? `${wired}\\n\\nTask:\\n${text}` : text" in JS


def test_the_result_of_a_wired_tool_comes_back_to_the_agent():
    assert "        noteToolCall(sourceAiObj, tObj);" in JS                       # every interact/run/delegate
    assert "!wiredIds(sourceAiObj).has(tObj.id)) return;" in JS                    # only tools wired to it
    loop = block("  async function wiredToolFollowUp(aiObj) {", "  function summarizeObjectForAi(obj) {")
    assert "if ((aiObj._toolDepth || 0) >= MAX_TOOL_ROUNDS) return;" in loop      # never loops forever
    assert "const MAX_TOOL_ROUNDS = 3;" in JS
    assert "await waitToolsIdle(ids);" in loop
    assert "Date.now() - started < 120000" in block("  async function waitToolsIdle(ids) {", "  // Bot HQ uses its wired tools")   # not forever
    assert "{ toolResults: true }" in loop
    assert "if (!assistantMsg.cancelled && toolCallsByAgent.has(aiObj.id)) setTimeout(() => wiredToolFollowUp(aiObj), 0);" in JS
    # A results message never touches the owner's draft, staged files or companion commands; it counts a round.
    assert "const inputEl = toolResults ? null : document.getElementById('ai-input-' + objId);" in JS
    assert "aiObj._toolDepth = toolResults ? (aiObj._toolDepth || 0) + 1 : 0;" in JS
    assert "if (!toolResults && !aiObj.readOnly" in JS


def test_a_wire_an_agent_can_do_nothing_with_is_refused_with_the_reason():
    assert "const NOT_FOR_AGENTS = new Set(['frame', 'setup', 'sysmap']);" in JS
    compat = block("  function wireCompatibility(fromObj, fromPort, toObj, toPort, isBidi = false) {", "  function portLabel(")
    assert "if (other && !wireToolFor(other)) {" in compat
    assert "holds nothing an agent can read or use." in compat
    assert "toast(`Not connected: ${fit.reason}`);" in JS                          # the owner sees why


def test_the_owner_sees_what_each_agent_knows_and_which_wires_it_cannot_use():
    # The Wired panel on every AI Brain lists, in plain words, what the agent is told about each wire.
    assert "Wired (${wiredEntries(obj).length})" in JS and "AssimilisWorld.toggleWired(" in JS
    assert "${obj.showWired ? `<div class=\"wired-panel\" id=\"ai-wired-${obj.id}\">${wiredPanelHtml(obj)}</div>` : ''}" in JS
    assert "The agent can do nothing with this (" in JS
    # The prompt block and the panel come from the same entries, so they never disagree.
    assert JS.count("wiredEntries(aiObj)") >= 2
    # A saved wire an agent cannot use is drawn marked, with the reason in its tooltip.
    assert "unusable ? 'unusable' : ''" in JS and "the agent can do nothing with this, remove it" in JS


def test_bot_hq_teams_use_their_wired_tools_safely():
    run = block("  async function aaioRunBotTools(obj, bot, text, task) {", "  async function wiredToolFollowUp(aiObj) {")
    # Only interact/run calls, only on objects wired to this team, at most AAIO_MAX_TOOL_CALLS a task.
    assert "!['interact_object', 'run_object', 'trigger_object'].includes(act) || !ids.has(id)" in run
    assert "if ((task.toolCalls || 0) >= AAIO_MAX_TOOL_CALLS)" in run and "const AAIO_MAX_TOOL_CALLS = 6;" in JS
    assert "await waitToolsIdle(ran);" in run
    team = block("  async function aaioRunTeamTask(objId, rawGoal, opts) {", "  function aaioSpeakBotText(")
    # Every bot gets the ready calls; results go into the room for the next bot and the Manager's final answer.
    assert "const toolsCtx = wiredToolsBlock(obj);" in team
    assert "task.roomLog.push({ botId: 'tools', from: 'Wired tools'" in team
    assert "if (text) await recordTools(bot, text);" in team
    assert "for (const r of results) { if (rt.runId === runId && r.text) await recordTools(r.bot, r.text); }" in team
    # The owner's transcript shows that a tool was used, not raw calls.
    assert "text.replace(TOOL_CALL_RE, '[used a wired tool]')" in team
