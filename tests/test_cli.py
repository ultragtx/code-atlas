"""CLI scaffolding checks.  Run: python -m unittest discover tests"""

from __future__ import annotations

import contextlib
import io
import tempfile
import unittest
from pathlib import Path

from code_atlas.cli import SITE_GITIGNORE, ensure_site_gitignore, main


class SiteGitignoreTests(unittest.TestCase):
    def test_init_ignores_runtime_state(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo, site = Path(tmp, "repo"), Path(tmp, "site")
            repo.mkdir()
            (repo / "a.py").write_text("x = 1\n")
            with contextlib.redirect_stdout(io.StringIO()), self.assertRaises(SystemExit):
                main(["init", "--repo", str(repo), "--out", str(site)])
            lines = (site / ".gitignore").read_text().splitlines()
            self.assertIn("data/qa_history.jsonl", lines)
            self.assertIn("data/tutor_state.json", lines)

    def test_existing_gitignore_is_topped_up_not_overwritten(self):
        with tempfile.TemporaryDirectory() as tmp:
            gi = Path(tmp, ".gitignore")
            gi.write_text("data/tutor_state.json\nmy-notes/")  # legacy file, no trailing newline
            ensure_site_gitignore(Path(tmp))
            ensure_site_gitignore(Path(tmp))  # idempotent
            lines = gi.read_text().splitlines()
            self.assertEqual(lines[:2], ["data/tutor_state.json", "my-notes/"])
            for entry in SITE_GITIGNORE:
                self.assertEqual(lines.count(entry), 1, entry)


if __name__ == "__main__":
    unittest.main()
