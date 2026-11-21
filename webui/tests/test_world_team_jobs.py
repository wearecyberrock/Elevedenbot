"""DAOP phase 4, slice 3: several business agents working together on one job.

A team job runs the chosen agents in turn (up to 5, in the agents' order). Each sees the goal and the work so far
and adds its part. Then the Project Manager, or the first agent, writes the answer for the owner. A team turn never
changes the canvas: the agent isn't told how, and any change it writes isn't applied. A job left running by a reload
shows as stopped with Resume, which carries on from the first unfinished step.

The job runner runs in node with a fake brain; the rest checks the wiring."""
from tests.test_world_business_agents import CSS, JS, run_node

FAKE = """
const fail = new Set();
sendAiBrainMessage = async (id, text) => {
  const b = getObject(id); b.messages = b.messages || [];
  calls.sent.push([b.agentId, text, teamTurns.has(id)]);
  b.messages.push({ role: 'user', content: text });
  b.messages.push(fail.has(b.agentId) ? { role: 'assistant', content: '', error: true }
    : { role: 'assistant', content: 'ANSWER ' + b.agentId + (b.agentId === 'marketing' ? ' <canvas_mutate>{"action":"spawn"}</canvas_mutate>' : '') });
};
const settle = async (crew) => { for (let i = 0; i < 200 && (crew.jobs || []).some((j) => j.status === 'working'); i += 1) await new Promise((r) => setTimeout(r, 5)); };
state.objects.push({ id: 'crew', type: 'crew', x: 0, y: 0 });
"""


def test_the_team_works_in_turn_and_the_lead_answers():
    out = run_node(FAKE + """
    (async () => {
      const crew = getObject('crew');
      const job = startTeamJob('crew', 'Plan a lunch promotion for next week', ['projects', 'marketing', 'sales', 'nobody']);
      await settle(crew);
      console.log(JSON.stringify({ job: crew.jobs[0], sent: calls.sent, audit: calls.audit, turns: teamTurns.size, team: job.team }));
    })();
    """)
    job = out["job"]
    assert out["team"] == ["sales", "marketing", "projects"]                    # the agents' order; unknown ids dropped
    assert job["status"] == "done" and job["final"] == "ANSWER projects"
    assert [s["text"] for s in job["steps"]] == ["ANSWER sales", "ANSWER marketing", "ANSWER projects"]   # change block cut
    who = [s[0] for s in out["sent"]]
    assert who == ["sales", "marketing", "projects", "projects"]                # the Project Manager leads the answer
    first, second, summary = out["sent"][0][1], out["sent"][1][1], out["sent"][3][1]
    assert "Team job from the owner: Plan a lunch promotion for next week" in first and "You go first." in first
    assert "You are the Salesperson, step 1 of 3" in first and "canvas changes are not applied" in first
    assert "Work so far:\n[Salesperson]: ANSWER sales" in second and "step 2 of 3" in second
    assert "[Marketer]: ANSWER marketing" in summary and "the one decision the owner needs to make" in summary
    assert all(s[2] for s in out["sent"]) and out["turns"] == 0                  # in a team turn while sent, then cleared
    assert out["audit"][0] == "job.start:Plan a lunch promotion for next week" and out["audit"][-1] == "job.done:Plan a lunch promotion for next week"


def test_a_step_that_fails_stops_the_job_and_resume_carries_on():
    out = run_node(FAKE + """
    (async () => {
      const crew = getObject('crew');
      fail.add('marketing');
      startTeamJob('crew', 'Write a price list', ['sales', 'marketing']);
      await settle(crew);
      const failed = JSON.parse(JSON.stringify(crew.jobs[0]));
      fail.clear(); calls.sent.length = 0;
      crew.jobs[0].steps.forEach((s) => { if (s.status !== 'done') { s.status = 'waiting'; s.text = ''; } });
      crew.jobs[0].status = 'working'; runTeamJob('crew', crew.jobs[0].id);
      await settle(crew);
      console.log(JSON.stringify({ failed, done: crew.jobs[0], resent: calls.sent.map((s) => s[0]) }));
    })();
    """)
    f = out["failed"]
    assert f["status"] == "failed" and f["steps"][0]["status"] == "done"
    assert f["steps"][1] == {"agent": "marketing", "status": "failed", "text": "The Marketer gave no answer.", "brainId": f["steps"][1]["brainId"]}
    assert "final" not in f
    assert out["resent"] == ["marketing", "sales"]                               # the Salesperson's step is kept; it leads
    assert out["done"]["status"] == "done" and out["done"]["final"] == "ANSWER sales"


def test_jobs_have_limits_and_a_reload_leaves_them_stopped_with_resume():
    out = run_node(FAKE + """
    const crew = getObject('crew');
    const errs = [startTeamJob('crew', 'hi', ['sales']), startTeamJob('crew', 'A real job here', []), startTeamJob('nope', 'A real job', ['sales'])];
    crew.jobs = [{ id: 'j1', goal: 'Old job', team: ['sales', 'hr'], status: 'working', steps: [{ agent: 'sales', status: 'done', text: 'x' }, { agent: 'hr', status: 'working', text: '' }] }];
    const running = startTeamJob('crew', 'Another job', ['sales']);
    crewJobsRunning.clear();
    crew.crewTeam = ['sales', 'marketing', 'accountant', 'it', 'soc'];
    const html = buildCrewBodyHtml(crew);
    console.log(JSON.stringify({ errs, running, j: crew.jobs[0], html, five: teamOrder(bizAgents.agents.map((a) => a.id)) }));
    """)
    assert out["errs"] == ["Write the job first, such as: plan a lunch promotion for next week", "Pick at least one agent for the job",
                           "No Business agents object"]
    assert out["running"] == "A team job is already running here"
    assert out["five"] == ["sales", "marketing", "accountant", "it", "soc"]
    j = out["j"]
    assert j["status"] == "stopped" and j["steps"][1]["status"] == "waiting" and "Resume carries on" in j["error"]
    html = out["html"]
    assert "AssimilisWorld.crewResumeJob('crew','j1')" in html and "Start the job</button>" in html
    assert html.count("disabled onchange=\"AssimilisWorld.crewTeam") == 5                # five picked: the rest wait
    assert 'id="crew-goal-crew"' in html and "nothing on the canvas changes" in html


def test_team_turns_never_change_the_canvas_and_the_job_is_wired_in():
    loop = JS[JS.index("  function processAiStreamMutations(aiObj, assistantMsg) {"):]
    loop = loop[:loop.index("pushHistorySnapshot('AI Mutation")]
    assert "if (teamTurns.has(aiObj.id)) { appliedList.push('Not applied: canvas changes wait until the team job is done'); continue; }" in loop
    assert "const mutationInstructions = (aiObj.readOnly || teamTurns.has(aiObj.id)) ? READ_ONLY_NOTE" in JS
    local = JS[JS.index("  function runLocalCommand(text) {"):JS.index("    const kitM = /^(?:set ?up|start")]
    assert "/^(?:team(?: job)?|agents)\\s*:\\s*(.{5,600})$/i" in local and "startTeamJob(crew.id, teamM[1], hired)" in local
    assert "Hire agents first: open Business agents and press Hire" in local
    for name in ("crewTeam(id, agentId, on)", "crewGoal(id, text)", "crewStartJob(id)", "crewStopJob(id, jobId)", "crewResumeJob(id, jobId)"):
        assert "    " + name + " {" in JS, name
    assert "'agent.job.start': 'started a team job:'" in JS
    for cls in ("crew-jobs", "crew-team", "crew-job", "crew-step", "crew-final"):
        assert "." + cls in CSS, cls
