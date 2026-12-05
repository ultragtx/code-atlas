"""Tutor backend command lines and stream parsing.  Run: python -m unittest discover tests"""

from __future__ import annotations

import json
import unittest
from pathlib import Path

from code_atlas.tutor_backends import get_backend, valid_model


def run(backend, events):
    out = []
    for ev in events:
        out.extend(backend.parse(json.dumps(ev)))
    return out


class ClaudeBackendTests(unittest.TestCase):
    def test_command_is_read_only_and_resumable(self):
        cmd, stdin = get_backend("claude").command(prompt="hi", cid="abc", model="opus", effort="high", site_dir=Path("/s"))
        self.assertEqual(stdin, "hi")  # prompt goes through stdin, not argv
        joined = " ".join(cmd)
        for flag in ("-p", "--permission-mode dontAsk", "--allowedTools Read,Grep,Glob", "--resume abc", "--model opus", "--effort high", "--add-dir /s"):
            self.assertIn(flag, joined)
        self.assertIn("Bash", cmd[cmd.index("--disallowedTools") + 1])

    def test_stream_parsing(self):
        sid = "s-1"
        evs = run(get_backend("claude"), [
            {"type": "system", "subtype": "init", "session_id": sid, "model": "claude-opus-5-5"},
            {"type": "stream_event", "event": {"type": "content_block_start", "content_block": {"type": "text"}}},
            {"type": "stream_event", "event": {"type": "content_block_delta", "delta": {"type": "text_delta", "text": "Let me look."}}},
            {"type": "stream_event", "event": {"type": "content_block_start", "content_block": {"type": "tool_use", "name": "Read"}}},
            {"type": "stream_event", "event": {"type": "content_block_delta", "delta": {"type": "input_json_delta", "partial_json": "{}"}}},
            {"type": "stream_event", "event": {"type": "content_block_start", "content_block": {"type": "text"}}},
            {"type": "stream_event", "event": {"type": "content_block_delta", "delta": {"type": "text_delta", "text": "Answer"}}},
            {"type": "result", "subtype": "success", "is_error": False, "result": "Answer", "session_id": sid},
        ])
        self.assertEqual(evs, [
            ("session", sid), ("model", "claude-opus-5-5"),
            ("delta", "Let me look."), ("tool", "Read"), ("break", None), ("delta", "Answer"),
            ("session", sid), ("final", "Answer", True, "success"),
        ])

    def test_error_result(self):
        evs = run(get_backend("claude"), [{"type": "result", "subtype": "error_max_turns", "is_error": True}])
        self.assertEqual(evs, [("final", None, False, "error_max_turns")])


class AgyBackendTests(unittest.TestCase):
    def test_stream_parsing(self):
        evs = run(get_backend("agy"), [
            {"event": "init", "conversation_id": "c1"},
            {"event": "step_update", "step_update": {"step_type": "agent_response", "text_delta": "A"}},
            {"event": "step_update", "step_update": {"step_type": "view_file", "state": "ACTIVE"}},
            {"event": "step_update", "step_update": {"step_type": "agent_response", "text_delta": "B"}},
            {"event": "result", "result": {"conversation_id": "c1", "response": "AB", "status": "SUCCESS"}},
        ])
        self.assertEqual(evs, [
            ("session", "c1"), ("delta", "A"), ("tool", "view_file"), ("break", None), ("delta", "B"),
            ("session", "c1"), ("final", "AB", True, "SUCCESS"),
        ])

    def test_prompt_in_argv(self):
        cmd, stdin = get_backend("agy").command(prompt="hi", cid=None, model=None, effort=None, site_dir=Path("/s"))
        self.assertIsNone(stdin)
        self.assertEqual(cmd[-1], "-p=hi")


class MiscTests(unittest.TestCase):
    def test_unknown_backend_falls_back_to_default(self):
        self.assertEqual(get_backend("nope").id, "claude")

    def test_model_validation(self):
        self.assertEqual(valid_model("claude-opus-5-5[1m]"), "claude-opus-5-5[1m]")
        self.assertIsNone(valid_model("opus; rm -rf /"))


if __name__ == "__main__":
    unittest.main()
