"""Rooms (the UI brief of 2026-11-17, slice 4): every agent's thread is a room with a drawer of Apps, Automations and
Files; an automation's new run posts its result in the room; a choice in the thread says who chose what; a finished
reply says how long it worked.
"""
import re

from tests.test_world_command_deck import CSS, HARNESS, JS, SECTION, SNAP, _node

ROOMS = SECTION[SECTION.index("  // ---- Rooms (the UI brief of 2026-11-17, slice 4)"):SECTION.index("  function mainDashHtml(obj, d) {")]
API = JS[JS.index("    roomTab(objId, tab) {"):JS.index("    mainMembers(objId, tab) {")]
LIVE = HARNESS.replace("const assimilisApi = () => new Promise(() => {}), ", "let assimilisApi = () => new Promise(() => {}); const ") + """
let saves = 0; const saveWorld = () => { saves += 1; };
const apiRoot = () => '/';
const summarizeObjectForAi = (o) => '[Note Object "' + o.title + '" (' + o.id + ')]:\\n' + (o.text || '');
state.objects.push({ id: 'n1', type: 'note', title: 'Price list', text: 'Loaves  4.50\\nRolls 1.20' },
  { id: 't1', type: 'table', title: evil, rows: [[1], [2], [3]] }, { id: 's1', type: 'sysmap', title: 'Brain' });
"""
DECK = """
mainData.get('m1').deck.push(
  { id: 'e1', name: 'Evening wrap-up', schedule: '0 17 * * 1-5', enabled: true, running: false, last_status: 'ok', last_run: 1800000000, next_run: 1800005400 },
  { id: 'e2', name: 'Paused one', schedule: 'every 2h', enabled: false, running: false, last_status: '', last_run: null });
"""


def test_the_room_bar_counts_its_apps_automations_and_files_and_the_drawer_opens_on_one():
    out = _node(LIVE + SECTION + SNAP + DECK + """
const m = getObject('m1'), b = getObject('b1');
m.mainAgent = 'b1';
m.rooms = { b1: { apps: ['t1', 'b2', 'm1', 'gone'], autos: ['e1'] } };
b.messages.push({ role: 'user', content: 'x', attachments: [{ name: 'a.pdf' }], ts: 1 });
const shut = roomBarHtml(m), drawerShut = roomDrawerHtml(m);
m.roomDrawer = 'apps';
console.log(JSON.stringify({ shut, drawerShut, open: roomBarHtml(m), drawer: roomDrawerHtml(m) }));
process.exit(0);
""")
    assert re.findall(r'aria-pressed="(true|false)"[^>]*>(\w+)(?:<small>(\d+)</small>)?<', out["shut"]) == [
        ("false", "Apps", "1"), ("false", "Automations", "1"), ("false", "Files", "1")]   # the table; a brain isn't an app
    assert out["drawerShut"] == ""
    assert 'aria-pressed="true" onclick="AssimilisWorld.roomTab(\'m1\',\'apps\')">Apps' in out["open"]
    assert "<b>Apps</b><span>Sales brain's room</span>" in out["drawer"]


def test_apps_are_live_tiles_of_canvas_objects_and_never_agents_or_the_main_object():
    out = _node(LIVE + SECTION + SNAP + """
const realUp = getUpstreamObjects;
const m = getObject('m1');
m.rooms = { b1: { apps: ['t1', 'b2', 'm1', 'n1', 'gone'] } };
const html = roomAppsHtml(m, 'b1', getObject('b1'));
const assim = roomAppsHtml(m, 'assimilis', getObject('c1'));
const counts = roomApps(m, 'b1', getObject('b1'));
console.log(JSON.stringify({ html, assim, wired: counts.wired.length, pinned: counts.pinned.map((o) => o.id) }));
process.exit(0);
""")
    h = out["html"]
    assert out["pinned"] == ["t1", "n1"]                                  # no brain, no Main Object, nothing deleted
    assert "<b>Price list</b><span>Loaves 4.50 Rolls 1.20</span>" in h   # a note's tile shows its text
    assert "<span>3 rows</span>" in h                                    # a table's tile counts its rows
    assert "AssimilisWorld.toggleMaximize('t1')" in h and "AssimilisWorld.roomApp('m1','b1','t1',false)" in h
    assert "<img src=x" not in h
    assert "No apps in this room yet" in out["assim"]                     # Assimilis's room has none of b1's
    assert 'value="s1"' not in h and 'value="m1"' not in h                # the system view and Main Object aren't apps


def test_automations_show_their_schedule_last_run_and_next_run_from_the_servers_jobs():
    out = _node(LIVE + SECTION + SNAP + DECK + """
const m = getObject('m1');
m.rooms = { b1: { autos: ['e1', 'e2', 'j1', 'deleted'] } };
const html = roomAutosHtml(m, 'b1');
m.roomNewAuto = true; const form = roomAutosHtml(m, 'b1');
mainData.delete('m1'); const loading = roomAutosHtml(m, 'b1');
console.log(JSON.stringify({ html, form, loading }));
process.exit(0);
""")
    h = out["html"]
    assert "<b>Evening wrap-up</b>" in h and "Every weekday at 17:00 · next " in h and "Last ran " in h and " · ok" in h
    assert "every 2h · paused" in h and "Hasn't run yet" in h
    assert "Running now" in h                                             # j1 is running on the deck
    assert "1 isn't listed: it was deleted, or it isn't among the 5 jobs this view reads." in h
    assert "AssimilisWorld.mainRunJob('m1','e1')" in h and "AssimilisWorld.roomAuto('m1','b1','e1',false)" in h
    assert re.findall(r'<option value="(\w+)">', h) == ["j2", "j0"]       # only jobs not already in the room
    f = out["form"]
    assert re.findall(r'<option value="([^"]+)">([^<]+)</option>', f)[-4:] == [
        ("0 17 * * 1-5", "Every weekday at 17:00"), ("0 9 * * *", "Every day at 9:00"),
        ("0 9 * * 1", "Every Monday at 9:00"), ("0 * * * *", "Every hour")]
    assert 'name="name" required maxlength="80"' in f and 'name="prompt" rows="3" maxlength="2000" required' in f
    assert out["loading"] == '<div class="mdash-empty">Loading…</div>'


def test_a_new_run_posts_its_result_in_the_room_once_and_older_runs_never_do():
    out = _node(LIVE + SECTION + SNAP + DECK + """
(async () => {
  const m = getObject('m1'), b = getObject('b4');
  const asked = [];
  assimilisApi = async (path) => { asked.push(path); return { outputs: [{ content: '# Cron Job: x\\n\\n## Prompt\\n\\nSum up.\\n\\n## Response\\n\\n**3 sales** today.' }] }; };
  m.rooms = { b4: { autos: ['e1'], seen: { e1: 1800000000 } }, __proto__x: { autos: ['e1'] }, nobody: { autos: ['e1'] } };
  const r = { none: await roomsCatchUp(m) };                            // seen already: nothing new
  mainData.get('m1').deck.find((j) => j.id === 'e1').last_run = 1800003600;
  r.one = await roomsCatchUp(m);
  r.again = await roomsCatchUp(m);                                      // the same run never posts twice
  const post = b.messages[b.messages.length - 1];
  r.post = { role: post.role, job: post.job, status: post.status, at: post.at, content: post.content };
  mainData.get('m1').deck.find((j) => j.id === 'e1').last_run = 1800007200;
  mainData.get('m1').deck.find((j) => j.id === 'e1').running = true;
  r.running = await roomsCatchUp(m);                                    // a run still going waits
  r.asked = asked; r.seen = m.rooms.b4.seen.e1; r.saves = saves;
  r.preview = mainAgentPreview(b);
  r.text = [roomRunText('no marker here'), roomRunText('x'.repeat(2000)).length, roomRunText('## Response\\n\\nok\\n')];
  console.log(JSON.stringify(r));
  process.exit(0);
})();
""")
    assert out["none"] == 0 and out["one"] == 1 and out["again"] == 0 and out["running"] == 0
    assert out["post"] == {"role": "automation", "job": "Evening wrap-up", "status": "ok", "at": 1800003600000,
                           "content": "**3 sales** today."}
    assert out["asked"] == ["/api/crons/output?job_id=e1&limit=1"]     # rooms that aren't agents read nothing
    assert out["seen"] == 1800003600 and out["saves"] == 1
    assert out["preview"].startswith("Evening wrap-up: **3 sales** today.")
    assert out["text"] == ["no marker here", 1501, "ok"]


def test_the_rooms_controls_check_what_they_are_given():
    assert "if (!o || o.type !== 'main' || !roomKeyOk(key) || (add && (!app || ROOM_APP_SKIP.has(app.type)))) return false;" in API
    assert "room.seen[id] = Number(job.last_run) || 0; }   // only runs from now on post here" in API
    assert "room.seen[id] = 0;                     // its first run posts here" in API
    assert "const when = ROOM_WHEN.find(([v]) => v === form.elements.when.value);" in API      # only a preset schedule
    assert "assimilisApi('/api/crons/create', { name, schedule: when[0], prompt })" in API
    assert "const o = /^[\\w-]{1,80}$/.test(k) && k !== '__proto__' ? getObject(k) : null;" in ROOMS
    assert "Object.prototype.hasOwnProperty.call(all, key)" in ROOMS
    out = _node(LIVE + SECTION + SNAP + """
console.log(JSON.stringify([roomKeyOk('assimilis'), roomKeyOk('b1'), roomKeyOk('c1'), roomKeyOk('m1'), roomKeyOk('__proto__'), roomKeyOk('a b')]));
process.exit(0);
""")
    assert out == [True, True, False, False, False, False]


def test_files_are_the_threads_attachments_and_the_files_the_agent_wrote():
    out = _node(LIVE + SECTION + SNAP + """
const b = getObject('b1'); b.sessionId = 's 1';
b.messages.push({ role: 'user', content: 'x', ts: 1, attachments: [{ name: 'a.pdf' }, { name: 'shop.png', is_image: true }] },
  { role: 'assistant', content: 'y', ts: 2, tools: [{ name: 'write_file', file: 'reports/today.md', done: true }, { name: 'write_file', file: 'bad.md', done: true, error: true },
    { name: 'write_file', file: 'later.md', done: false }] },
  { role: 'user', content: 'z', ts: 3, attachments: [{ name: 'a.pdf' }] });
const html = roomFilesHtml(b);
console.log(JSON.stringify({ files: roomFiles(b), html, none: roomFilesHtml(getObject('b4')) }));
process.exit(0);
""")
    assert [f["name"] for f in out["files"]] == ["a.pdf", "reports/today.md", "shop.png"]   # newest first, once each
    assert 'href="/api/file/raw?session_id=s%201&amp;path=reports%2Ftoday.md" target="_blank" rel="noopener noreferrer"' in out["html"]
    assert "<span title=\"reports/today.md\">today.md</span><small>Written</small>" in out["html"]
    assert "No files in this room yet." in out["none"]
    capture = JS[JS.index("            const wrote = /^(write_file|patch|create_file|edit_file)$/"):][:400]
    assert "typeof d.args.path === 'string' && !/\\.\\.\\.$/.test(d.args.path)" in capture     # a cut-off path isn't kept


def test_a_choice_says_who_chose_what_and_a_reply_says_how_long_it_worked():
    chat = JS[JS.index("  // Who made a decision: \"You\" for the person looking"):JS.index("  function chatApprovalHtml(aiObj) {")]
    worked = JS[JS.index("  function workedFor(ms) {"):JS.index("  function fmtMs(ms) {")]
    out = _node(HARNESS.replace("const localStorage = { getItem: () => null };", "const localStorage = { getItem: () => 'Darnell' };") + chat + worked + """
const m = { decisions: [
  { kind: 'clarify', question: 'Which location?', answer: 'Confirm update location', by: 'Darnell' },
  { kind: 'clarify', answer: evil, by: 'Priya' },
  { kind: 'approval', choice: 'always', what: 'ls', by: 'Priya' },
  { kind: 'approval', choice: 'deny', what: 'rm -rf /', by: '' }] };
console.log(JSON.stringify({ html: chatDecisionsHtml(m), worked: [0, 400, 1000, 36000, 252000, 3900000, 'x'].map(workedFor) }));
""")
    h = out["html"]
    assert '<span class="ai-decision-q">Which location?</span>You chose <strong>Confirm update location</strong>' in h
    assert "Priya chose <strong>&quot;&gt;&lt;img" in h and "<img src=x" not in h
    assert "Priya always allows: <code>ls</code>" in h and "You said no to: <code>rm -rf /</code>" in h
    assert out["worked"] == ["", "", "1s", "36s", "4m 12s", "1h 5m", ""]
    assert "Object.assign({ at: Date.now(), by: meName() }, decision)" in JS
    assert "question: String(c.question || c.description || '').slice(0, 200) });" in JS
    assert "${workedFor(m.ms) ? `<span class=\"ai-worked\">Worked for ${workedFor(m.ms)}</span>` : ''}" in JS
    post = JS[JS.index("        } else if (m.role === 'automation') {"):][:700]
    assert "escHtml(m.job || 'Automation')" in post and "renderChatMarkdown(m.content, ctx)" in post


def test_the_room_is_drawn_in_place_and_reads_its_jobs_quietly():
    room = JS[JS.index("  function mainDashHtml(obj, d) {"):JS.index("  // ---- The command deck (the UI brief of 2026-11-17)")]
    assert '<div class="mdash-room" id="mdash-room-${escHtml(obj.id)}" role="toolbar" aria-label="This room">' in room
    assert "${obj.roomDrawer ? '' : ' hidden'}>${roomDrawerHtml(obj)}</div>" in room
    assert "roomDrawSync(m, true);" in room                                # never while it's being used
    assert "if (!keepFocus || !el.contains(document.activeElement)) el.innerHTML = roomDrawerHtml(obj);" in ROOMS
    poll = ROOMS[ROOMS.index("  function roomPoll() {"):]
    assert "refreshObjectBody" not in poll and "ROOM_POLL_MS" in poll  # no redraw of the object, so typing is kept
    assert "if (!open.length) return;" in poll and "document.hidden" in poll
    assert "requestAnimationFrame" not in ROOMS
    assert "if (obj.mainView === 'agents') { roomsCatchUp(obj); roomPoll(); }" in JS


def test_the_drawer_is_the_one_glass_layer_and_the_room_fits_a_phone():
    block = CSS[CSS.index("/* Rooms (the UI brief, slice 4)"):CSS.index("@media (prefers-reduced-motion: reduce) { .mdash-drawer {")]
    assert "#" not in block
    assert len(re.findall(r"(?<!-webkit-)backdrop-filter", block)) == 1 and ".mdash-drawer { position: absolute;" in block
    assert "animation: mdash-drawer-in var(--as-dur-base) var(--as-ease-out);" in block
    assert "@media (prefers-reduced-motion: reduce) { .mdash-drawer { animation: mdash-drawer-fade 150ms linear; } }" in CSS
    assert ".mdash-room button.on { border-color: var(--line2); background: var(--panel2); color: var(--as-helper); }" in block
    narrow = CSS[CSS.index("@container (max-width: 760px) {\n  /* One column that scrolls"):][:900]
    assert "grid-template-rows: auto minmax(380px, 1fr) auto; overflow-y: auto;" in narrow
    assert ".mdash-list .mdash-sec { display: none; }" in narrow and ".mdash-list .mdash-tabs { flex: none;" in narrow
