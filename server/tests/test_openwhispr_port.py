"""OpenWhispr's original files (webui/api/openwhispr/upstream) against the Python ports next to them.

Each check runs the original in Node and the port in Python on the same inputs and compares the answers, so a port
that drifts from the original fails here. Node runs TypeScript itself (type stripping), so the .ts originals run too.
Skipped when Node isn't installed.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

from api.openwhispr import (cleanup_output, correction_learner, prompts, selection_editing, strip_thinking,
                            tone_app_categories, tone_style, translation_chain)

ROOT = Path(__file__).resolve().parents[2]
UP = ROOT / "server" / "api" / "openwhispr" / "upstream"
NODE = shutil.which("node")
needs_node = pytest.mark.skipif(not NODE, reason="Node isn't installed")


def node(tmp_path: Path, script: str, *files: str):
    """Copies the named upstream files into tmp_path (keeping their folders), runs `script` as an ES module there and
    returns what it printed as JSON."""
    for f in files:
        dest = tmp_path / f
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text((UP / f).read_text(encoding="utf-8"), encoding="utf-8")
    run = tmp_path / "run.mjs"
    run.write_text(script, encoding="utf-8")
    out = subprocess.run([NODE, str(run)], cwd=tmp_path, capture_output=True, text=True, timeout=60)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


APPS = [
    {"appSignature": "Mail com.apple.mail"},
    {"appSignature": "OUTLOOK.EXE rctrl_renwnd32"},
    {"appSignature": "Slack com.tinyspeck.slackmacgap"},
    {"appSignature": "微信 com.tencent.xinWeChat"},
    {"appSignature": "org.telegram.desktop"},
    {"appSignature": "Code.exe Chrome_WidgetWin_1"},
    {"appSignature": "Mailchimp"},
    {"appSignature": "Notes com.apple.Notes"},
    {"appSignature": "Google Chrome com.google.Chrome", "windowTitle": "Inbox (3) - me@gmail.com - Gmail - Google Chrome"},
    {"appSignature": "Google Chrome com.google.Chrome", "windowTitle": "Notion – Hey"},
    {"appSignature": "Google Chrome com.google.Chrome", "windowTitle": "Inbox - iCloud Mail", "urlHost": "www.icloud.com"},
    {"appSignature": "Google Chrome com.google.Chrome", "windowTitle": "Hey - Notion", "urlHost": "www.notion.so"},
    {"appSignature": "Safari com.apple.Safari", "urlHost": "app.slack.com"},
    {"appSignature": "msedge.exe Chrome_WidgetWin_1", "windowTitle": "(2) WhatsApp and 3 more pages - Work - Microsoft Edge"},
    {"appSignature": "firefox", "windowTitle": "Slack | general - Mozilla Firefox"},
    {"appSignature": "ApplicationFrameHost.exe", "windowTitle": "Phone Link"},
    {"appSignature": "Arc company.thebrowser.Browser", "windowTitle": "gmail - Brave Search"},
    {"appSignature": "Google Chrome", "windowTitle": "Google Chrome"},
    {"appSignature": "", "windowTitle": "Gmail"},
    {"appSignature": "Zoom zoom.us"},
    {"appSignature": "Teams"},
    {"appSignature": "hey"},
    None,
]


@needs_node
def test_the_desktop_runs_the_original_classifier_unchanged():
    desk = ROOT / "components" / "assimilis-desktop" / "lib" / "openwhispr" / "toneAppCategories.js"
    assert desk.read_bytes() == (UP / "src/helpers/toneAppCategories.js").read_bytes()


@needs_node
def test_tone_app_categories_matches_the_original(tmp_path):
    got = node(tmp_path, "import { createRequire } from 'node:module';\n"
               "const { classifyToneAppCategory } = createRequire(import.meta.url)('./src/helpers/toneAppCategories.js');\n"
               f"console.log(JSON.stringify({json.dumps(APPS)}.map(classifyToneAppCategory)));",
               "src/helpers/toneAppCategories.js")
    mine = [tone_app_categories.classify_tone_app_category(c) for c in APPS]
    assert mine == got
    assert set(got) == {"personal", "work", "email", "other"}          # the fixtures reach every answer


EDITS = [
    ["I talked to shunade about it", "I talked to Sinead about it", []],
    ["send it to assimilate us today", "send it to Assimilis today", []],
    ["the quick brown fox", "the quick brown fox", []],
    ["meet kubernetes team", "meet Kubernetes team", ["kubernetes"]],
    ["why did you go there", "what did you go there", []],
    ["one two three four", "completely different words entirely here", []],
    ["call jon at noon", "Some text before. call John at noon. And a long tail after it that keeps going on.", []],
    ["the deploy uses terraform", "the deploy uses Terraform and the deploy uses terraform", []],
    ["", "anything", []],
]


@needs_node
def test_correction_learner_matches_the_original(tmp_path):
    got = node(tmp_path, "import { createRequire } from 'node:module';\n"
               "const { extractCorrections } = createRequire(import.meta.url)('./src/utils/correctionLearner.js');\n"
               f"console.log(JSON.stringify({json.dumps(EDITS)}.map(([a, b, d]) => extractCorrections(a, b, d))));",
               "src/utils/correctionLearner.js")
    mine = [correction_learner.extract_corrections(a, b, d) for a, b, d in EDITS]
    assert mine == got
    assert ["Sinead"] in got                                           # a real correction is learned


THINK = ["<think>plan</think>Hello", "<think>a<think>b</think>c</think>Done", "Answer <think>unfinished",
         "orphan </think> tag", "plain", "<THINK>x</THINK> caps"]


@needs_node
def test_strip_thinking_matches_the_original(tmp_path):
    got = node(tmp_path, "import { stripThinkingTags } from './src/helpers/stripThinking.js';\n"
               f"console.log(JSON.stringify({json.dumps(THINK)}.map(stripThinkingTags)));",
               "src/helpers/stripThinking.js")
    assert [strip_thinking.strip_thinking_tags(t) for t in THINK] == got


REPLIES = ['{"replacement":"Thank you."}', ' {"replacement": "a \\"quoted\\" word\\nline"} ',
           '{"replacement":"__OPENWHISPR_SELECTION_QUESTION__"}', "__OPENWHISPR_SELECTION_QUESTION__",
           '{"replacement":"x","extra":1}', '```json\n{"replacement":"x"}\n```', '{"replacement":"   "}', "",
           '{"replacement":"__OPENWHISPR_SELECTION_QUESTION_ damaged"}']


@needs_node
def test_selection_editing_matches_the_original(tmp_path):
    got = node(tmp_path, "import * as s from './src/helpers/selectionEditing.js';\n"
               "const tryIt = (r) => { try { return ['ok', s.extractLocalSelectionEditReplacement(r)]; } catch (e) { return ['err', e.code]; } };\n"
               f"const R = {json.dumps(REPLIES)};\n"
               "console.log(JSON.stringify({\n"
               "  system: s.buildLocalSelectionEditSystemPrompt({ customPrompt: 'Be brief.', dictionary: ['Assimilis', 'Café \"Ø\"'], toneSentence: 'Tone here.' }),\n"
               "  bare: s.buildLocalSelectionEditSystemPrompt(),\n"
               "  user: s.buildLocalSelectionEditUserPrompt('make it formal', 'hey \"you\"\\nthere'),\n"
               "  question: R.map((r) => s.isSelectionQuestionResponse(r)),\n"
               "  extract: R.map(tryIt) }));",
               "src/helpers/selectionEditing.js")
    se = selection_editing

    def try_it(r):
        try:
            return ["ok", se.extract_local_selection_edit_replacement(r)]
        except se.SelectionEditError as e:
            return ["err", e.code]
    assert se.build_local_selection_edit_system_prompt("Be brief.", ["Assimilis", 'Café "Ø"'], "Tone here.") == got["system"]
    assert se.build_local_selection_edit_system_prompt() == got["bare"]
    assert se.build_local_selection_edit_user_prompt("make it formal", 'hey "you"\nthere') == got["user"]
    assert [se.is_selection_question_response(r) for r in REPLIES] == got["question"]
    assert [try_it(r) for r in REPLIES] == got["extract"]


def _ts_copy(tmp_path: Path):
    """The two tone files, with the one import given its .ts extension so Node can load it."""
    (tmp_path / "src/config/prompts").mkdir(parents=True, exist_ok=True)
    (tmp_path / "src/config/toneStyle.ts").write_text((UP / "src/config/toneStyle.ts").read_text(encoding="utf-8"))
    src = (UP / "src/config/prompts/toneStyle.ts").read_text(encoding="utf-8")
    (tmp_path / "src/config/prompts/toneStyle.ts").write_text(src.replace('from "../toneStyle";', 'from "../toneStyle.ts";'))


@needs_node
def test_tone_style_matches_the_original(tmp_path):
    _ts_copy(tmp_path)
    cases = [[c, t] for c in tone_style.TONE_APP_CATEGORIES for t in tone_style.TONE_OPTIONS[c]]
    stored = ['{"personal":"very_casual","work":"excited"}', '{"email":"very_casual"}', "not json", "[]",
              '{"other":"casual","personal":"formal"}']
    got = node(tmp_path, "import * as a from './src/config/toneStyle.ts';\nimport * as b from './src/config/prompts/toneStyle.ts';\n"
               f"const C = {json.dumps(cases)}, S = {json.dumps(stored)};\n"
               "console.log(JSON.stringify({\n"
               "  options: a.TONE_OPTIONS, defaults: a.DEFAULT_TONE_STYLES,\n"
               "  suffix: C.map(([c, t]) => b.appendToneStyleSuffix('BASE', { appCategory: c, tone: t })),\n"
               "  edit: C.map(([c, t]) => b.selectionEditToneSentence({ appCategory: c, tone: t })),\n"
               "  none: b.appendToneStyleSuffix('BASE', null),\n"
               "  normal: S.map(a.normalizeToneStyles),\n"
               "  resolve: [a.resolveDictationToneStyle(a.DEFAULT_TONE_STYLES, 'work'), a.resolveDictationToneStyle(a.DEFAULT_TONE_STYLES, null)] }));")
    ts = tone_style
    assert ts.TONE_OPTIONS == got["options"] and ts.DEFAULT_TONE_STYLES == got["defaults"]
    assert [ts.append_tone_style_suffix("BASE", {"appCategory": c, "tone": t}) for c, t in cases] == got["suffix"]
    assert [ts.selection_edit_tone_sentence({"appCategory": c, "tone": t}) for c, t in cases] == got["edit"]
    assert ts.append_tone_style_suffix("BASE", None) == got["none"]
    assert [ts.normalize_tone_styles(s) for s in stored] == got["normal"]
    assert [ts.resolve_dictation_tone_style(ts.DEFAULT_TONE_STYLES, "work"),
            ts.resolve_dictation_tone_style(ts.DEFAULT_TONE_STYLES, None)] == got["resolve"]


CLEANUPS = [
    ["send the report by friday and call the team about the launch", "Send the report by Friday and call the team about the launch. Send the report by Friday and call the team about the launch."],
    ["we will we will rock you rock you and then go home home now", "We will rock you and then go home now."],
    ["say it twice say it twice say it twice say it twice please now ok", "Say it twice, say it twice. Say it twice, say it twice."],
    ["one two three", "One two three. One two three."],
    ["the plan is simple we ship on monday and we test on tuesday", "Cleaned transcript:\nThe plan is simple: we ship on Monday and we test on Tuesday.\nThe plan is simple: we ship on Monday and we test on Tuesday."],
    ["don't stop believing hold on to that feeling now", "Don't stop believing, hold on to that feeling now."],
]


@needs_node
def test_cleanup_output_matches_the_original(tmp_path):
    (tmp_path / "src/utils").mkdir(parents=True)
    (tmp_path / "src/utils/logger.ts").write_text("export default { logReasoning() {} };\n")
    src = (UP / "src/utils/cleanupOutput.ts").read_text(encoding="utf-8")
    (tmp_path / "src/utils/cleanupOutput.ts").write_text(src.replace('from "./logger";', 'from "./logger.ts";'))
    got = node(tmp_path, "import { assertValidCleanupOutput } from './src/utils/cleanupOutput.ts';\n"
               f"console.log(JSON.stringify({json.dumps(CLEANUPS)}.map(([r, o]) => {{ try {{ assertValidCleanupOutput(r, o); return 'ok'; }} catch (e) {{ return e.code; }} }})));")

    def check(r, o):
        try:
            cleanup_output.assert_valid_cleanup_output(r, o)
            return "ok"
        except cleanup_output.CleanupOutputInvalid as e:
            return e.code
    assert [check(r, o) for r, o in CLEANUPS] == got
    assert "CLEANUP_OUTPUT_INVALID" in got and "ok" in got


@needs_node
def test_translation_chain_matches_the_original(tmp_path):
    got = node(tmp_path, "import * as t from './src/helpers/translationChain.js';\n"
               "const runs = [];\n"
               "const go = async (cleanupReachable, clean, tr, shouldTranslate) => { const ev = []; const r = await t.executeTranslationChain({ text: 'hello  there', cleanupReachable,\n"
               "  runCleanup: async (x) => { if (clean === 'throw') throw new Error('no'); return clean; }, runTranslate: async () => tr, shouldTranslate,\n"
               "  onCleanupError: () => ev.push('cleanup-error'), onEmptyTranslate: () => ev.push('empty'), onUnchangedTranslate: () => ev.push('unchanged') });\n"
               "  return [r.text, r.translated, ev]; };\n"
               "console.log(JSON.stringify([await go(true, 'Hello there.', 'Bonjour.', true), await go(true, 'throw', 'Bonjour', true),\n"
               "  await go(true, '  ', 'Hello there.', true), await go(false, 'x', '   ', true), await go(true, 'Hi.', 'y', false),\n"
               "  [t.shouldRunTranslateStep('', 'fr'), t.shouldRunTranslateStep('fr', 'fr'), t.shouldRunTranslateStep('en', 'fr')]]));",
               "src/helpers/translationChain.js")
    tc = translation_chain

    def go(reach, clean, tr, should):
        ev = []

        def run_cleanup(_x):
            if clean == "throw":
                raise ValueError("no")
            return clean
        r = tc.execute_translation_chain("hello  there", reach, run_cleanup, lambda _x: tr, should,
                                         lambda _e: ev.append("cleanup-error"), lambda: ev.append("empty"),
                                         lambda: ev.append("unchanged"))
        return [r["text"], r["translated"], ev]
    mine = [go(True, "Hello there.", "Bonjour.", True), go(True, "throw", "Bonjour", True),
            go(True, "  ", "Hello there.", True), go(False, "x", "   ", True), go(True, "Hi.", "y", False),
            [tc.should_run_translate_step("", "fr"), tc.should_run_translate_step("fr", "fr"),
             tc.should_run_translate_step("en", "fr")]]
    assert mine == got


def test_the_prompts_are_openwhispr_own():
    bundle = json.loads((UP / "src/locales/en/prompts.json").read_text(encoding="utf-8"))
    p = prompts.resolve_prompt("cleanup", agent_name="Assimilis", custom_dictionary=["Assimilis", " ", "Shakir"])
    assert p == bundle["cleanupPrompt"].replace("{{agentName}}", "Assimilis") + bundle["dictionarySuffix"] + "Assimilis, Shakir"
    assert "{{" not in prompts.resolve_prompt("translate", agent_name="Assimilis", target_language_label="French")
    assert prompts.resolve_prompt("cleanup").count("Assistant") >= 1                  # no name: upstream's default
    # wrapCleanupTranscript, compared with the template in the original index.ts
    src = (UP / "src/config/prompts/index.ts").read_text(encoding="utf-8")
    tpl = re.search(r"return `(<transcript>.*?)`;", src, re.S).group(1)
    assert prompts.wrap_cleanup_transcript("hi") == tpl.replace("\\n", "\n").replace("${text}", "hi")


AGENT_CASES = [
    ["Hey Assimilis, make this shorter", "Assimilis", None],
    ["Assimilis translate this to French", "Assimilis", None],
    ["I showed Assimilis to a friend", "Assimilis", None],
    ["That is done. Assimilis, summarise it", "Assimilis", None],
    ["hey a similis write a haiku", "Assimilis", None],
    ["Okay asimilis reply politely", "Assimilis", None],
    ["the meeting is at five", "Assimilis", None],
    ["please open whispr summarize this", "OpenWhispr", "en"],
    ["we met Aria yesterday", "Aria", "en"],
    ["Hi Aria what time is it", "Aria", "en-US"],
    ["oye Assimilis escribe un correo", "Assimilis", "es"],
    ["oye Assimilis escribe un correo", "Assimilis", "en"],
    ["oye Assimilis escribe un correo", "Assimilis", "auto"],
    ["ねぇ、Assimilis、メールを書いて", "Assimilis", "ja"],
    ["メールをAssimilisに送った", "Assimilis", "ja"],
    ["嘿Assimilis帮我写邮件", "Assimilis", "zh"],
    ["Hey Jo, hello", "Jo", None],
    ["x", "A", None],
    ["", "Assimilis", None],
    ["Assimilis", "Assimilis", None],
    ["She said \"stop.\" Assimilis, continue", "Assimilis", None],
]


@needs_node
def test_agent_detection_matches_the_original(tmp_path):
    """The original runs as it is, with its two imports given small stand-ins: the base language of a code
    (getBaseLanguageCode, as in utils/languageSupport.ts) and no snippets (Assimilis's dictation has none)."""
    from api.openwhispr import agent_detection
    src = (UP / "src/config/agentDetection.ts").read_text(encoding="utf-8")
    src = src.replace('from "../utils/languageSupport"', 'from "./languageSupport.ts"')
    src = re.sub(r'from "\.\./utils/snippets";', 'from "./snippets.ts";', src)
    assert "../utils/" not in src
    (tmp_path / "agentDetection.ts").write_text(src, encoding="utf-8")
    lang = (ROOT.parent if False else UP).parent                                   # the stand-ins are written here, not kept
    (tmp_path / "languageSupport.ts").write_text(
        "export function getBaseLanguageCode(language: string | null | undefined): string | undefined {\n"
        "  if (!language || language === \"auto\") return undefined;\n  return language.split(\"-\")[0];\n}\n", encoding="utf-8")
    (tmp_path / "snippets.ts").write_text(
        "export type Snippet = unknown;\nexport type SnippetTriggerRange = { start: number; end: number };\n"
        "export function findSnippetTriggerRanges(): SnippetTriggerRange[] { return []; }\n", encoding="utf-8")
    got = node(tmp_path, "import { detectAgentName, stripAgentAddress } from './agentDetection.ts';\n"
               f"const C = {json.dumps(AGENT_CASES)};\n"
               "console.log(JSON.stringify(C.map(([t, n, l]) => [detectAgentName(t, n, l ?? undefined), stripAgentAddress(t, n, l ?? undefined)])));\n")
    ours = [[agent_detection.detect_agent_name(t, n, l), agent_detection.strip_agent_address(t, n, l)] for t, n, l in AGENT_CASES]
    assert ours == got
    assert [d for d, _ in ours][:7] == [True, True, False, True, True, True, False]


def test_smart_spacing_and_the_files_not_run_are_kept_as_they_are():
    """smartSpacing.js runs in the desktop as it is (components/assimilis-desktop/test/voicetype.test.js). The edit
    monitor and the agent's provider routing are kept as the record: neither runs here (docs/COPY-LEDGER.md)."""
    for f in ("src/helpers/smartSpacing.js", "src/helpers/textEditMonitor.js", "src/helpers/dictationAgentInference.js",
              "src/config/agentDetection.ts"):
        assert (UP / f).is_file(), f
    desktop = ROOT / "components" / "assimilis-desktop" / "lib" / "openwhispr" / "smartSpacing.js"
    assert desktop.read_text(encoding="utf-8") == (UP / "src/helpers/smartSpacing.js").read_text(encoding="utf-8")
    assert "applySmartSpacing" in (ROOT / "components" / "assimilis-desktop" / "lib" / "voicetype.js").read_text(encoding="utf-8")
