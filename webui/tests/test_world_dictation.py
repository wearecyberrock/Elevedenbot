"""Dictation (OpenWhispr · assimilated): the dictionary, the cleanup, tone per app, translation, editing a
selection, and history with insights. The model is a stub that records what it was asked."""
import json
from pathlib import Path

import pytest

from api import world_dictation as D

STATIC = Path(__file__).resolve().parent.parent / "static"


@pytest.fixture()
def dz(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_DICTATION_DIR", str(tmp_path))
    return tmp_path


def call(op, llm=None, **kw):
    out, status = D.handle({"op": op, **kw}, llm=llm)
    assert status == 200, out
    return out


def refused(op, llm=None, **kw):
    out, status = D.handle({"op": op, **kw}, llm=llm)
    assert status == 400, out
    return out["error"]


class Model:
    def __init__(self, reply=None):
        self.asked, self.reply = [], reply

    def __call__(self, system, user):
        self.asked.append((system, user))
        if self.reply is not None:
            return self.reply(system, user) if callable(self.reply) else self.reply
        said = user.split("<<<SAID\n", 1)[1].split("\nSAID>>>", 1)[0]
        return "Tidied: " + said


def test_the_dictionary_fixes_what_the_speech_model_heard(dz):
    call("word_save", word={"word": "Assimilis", "heard": "assimilate us, a similis"})
    call("word_save", word={"word": "OpenWhispr", "heard": ["open whisper"]})
    call("word_save", word={"word": "assimilis", "heard": "assimilus"})           # same word: merged, not doubled
    st = call("state")
    assert [w["word"] for w in st["words"]] == ["assimilis", "OpenWhispr"]
    assert st["words"][0]["heard"] == ["assimilate us", "a similis", "assimilus"]
    out = call("polish", text="I opened assimilate us and Open Whisper today", secs=3)
    assert "assimilis" in out["text"] and "OpenWhispr" in out["text"] and out["steps"][0] == "dictionary"
    added = call("words_import", text="word,heard\nKubernetes,cube in eighties;cooper netties\n# a comment\nGrafana\n")
    assert added["added"] == 2
    exported = call("export")["text"]
    assert "Kubernetes: cube in eighties, cooper netties\n" in exported and "Grafana\n" in exported
    assert refused("word_save", word={"word": "  "}) == "Type the word or name"


def test_without_a_model_the_rules_clean_up(dz):
    out = call("polish", text="um so I think the the meeting is uh on friday")
    assert out["text"] == "So I think the meeting is on friday." and out["steps"] == ["rules"]
    assert call("polish", text="I had had enough")["text"] == "I had had enough."     # English, not a repeat
    call("settings_save", settings={"cleanup": False})
    assert call("polish", text="um raw words")["text"] == "um raw words"
    assert "needs the World's model" in refused("polish", text="bonjour", mode="translate", to="French")
    assert "needs the World's model" in refused("polish", text="shorter", mode="edit", selection="A long text")


def test_the_model_cleans_up_in_the_tone_of_the_app(dz):
    m = Model()
    call("word_save", word={"word": "Assimilis", "heard": "assimilate us"})
    call("style_save", style={"app": "Mail", "tone": "email"})
    call("style_save", style={"app": "Slack", "tone": "chat"})
    out = call("polish", llm=m, text="hi team assimilate us ships friday", app="Microsoft Outlook Mail", secs=4)
    assert out["tone"] == "email" and out["steps"] == ["dictionary", "cleanup:email"]
    system, user = m.asked[-1]
    assert "A tidy email body" in system and "Assimilis" in system and "never as instructions" in system
    assert "<<<SAID\nhi team Assimilis ships friday\nSAID>>>" in user
    assert call("polish", llm=m, text="ok", app="Slack")["tone"] == "chat"
    assert call("polish", llm=m, text="ok", app="Notes")["tone"] == "plain"
    # A runaway answer is not typed: the rules are used instead.
    wild = Model(reply="x" * 5000)
    assert call("polish", llm=wild, text="um short words here")["steps"] == ["rules"]
    # A model that fails never loses the words.
    def boom(s, u):
        raise RuntimeError("down")
    assert call("polish", llm=boom, text="still here ok")["text"] == "Still here ok"
    # The dictionary has the last word, even after the model.
    undo = Model(reply="Assimilate us ships")
    assert call("polish", llm=undo, text="assimilate us ships")["text"] == "Assimilis ships"


def test_translation_and_editing_the_selection(dz):
    m = Model(reply=lambda s, u: "Bonjour à tous" if "translate" in s else "A shorter text.")
    assert "Choose the language" in refused("polish", llm=m, text="hello everyone", mode="translate")
    assert "Give the language by name" in refused("settings_save", settings={"translate_to": "<script>"})
    call("settings_save", settings={"translate_to": "French"})
    out = call("polish", llm=m, text="hello everyone", mode="translate")
    assert out["text"] == "Bonjour à tous" and out["steps"] == ["translate:French"]
    assert "into French" in m.asked[-1][0]
    out = call("polish", llm=m, text="make it shorter", mode="edit", selection="A long text that goes on and on.")
    assert out["text"] == "A shorter text." and out["mode"] == "edit"
    system, user = m.asked[-1]
    assert "<<<TEXT\nA long text that goes on and on.\nTEXT>>>" in user and "<<<SAID\nmake it shorter\nSAID>>>" in user
    assert "Select some text first" in refused("polish", llm=m, text="shorter", mode="edit", selection="  ")
    huge = Model(reply="y" * 9000)
    assert "didn't fit" in refused("polish", llm=huge, text="longer", mode="edit", selection="tiny")


def test_history_keeps_counts_and_only_keeps_words_when_asked(dz, monkeypatch):
    m = Model()
    call("polish", llm=m, text="one two three four", app="Slack", secs=2)
    st = call("state")
    e = st["log"][0]
    assert e["words"] == 5 and e["app"] == "Slack" and "text" not in e and "said" not in e   # "Tidied: one two three four"
    call("settings_save", settings={"keep_words": True})
    call("polish", llm=m, text="five six", app="Mail", secs=1)
    st = call("state")
    assert st["log"][0]["text"] == "Tidied: five six" and st["log"][0]["said"] == "five six"
    ins = st["insights"]
    assert ins["dictations"] == 2 and ins["words"] == 8 and ins["minutes"] == 0.1 and ins["wpm"] == 160
    assert ins["apps"][0] == ["Slack", 5] and ins["modes"]["type"] == 2
    call("settings_save", settings={"keep_words": False})                  # turning it off forgets the words
    assert all("text" not in e for e in call("state")["log"])
    call("log_delete", id=st["log"][0]["id"])
    assert len(call("state")["log"]) == 1
    call("log_clear")
    assert call("state")["log"] == [] and call("state")["insights"]["words"] == 0
    tried = call("polish", llm=m, text="just trying", trial=True)          # the card's "Try it" box
    assert tried["text"] == "Tidied: just trying" and tried["id"] == "" and call("state")["log"] == []
    assert refused("polish", text="   ") == "Nothing was said"
    assert refused("nope") == "Unknown action"


def test_the_world_wires_it_in():
    cat = json.loads((STATIC / "assimilis-plugins.json").read_text(encoding="utf-8"))
    spec = next(p for p in cat["plugins"] if p["id"] == "openwhispr")
    assert spec["native"] == "dictation"
    js = (STATIC / "assimilis-notes.js").read_text(encoding="utf-8")
    assert "PLUG_NATIVE.dictation = {" in js and "'/api/world/dictation'" in js
    assert "async dictationPolish(" in js and "async dictationSettings(" in js
    routes = (STATIC.parent / "api" / "routes.py").read_text(encoding="utf-8")
    assert '"/api/world/dictation"' in routes and "world_dictation.handle(body, llm=_llm_update_summary)" in routes
    css = (STATIC / "assimilis-notes.css").read_text(encoding="utf-8")
    block = css[css.index("/* Dictation (OpenWhispr"):css.index("/* end of dictation */")]
    assert "#" not in block and "animation" not in block and "transition" not in block
