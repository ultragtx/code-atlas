"""Locale catalog consistency checks.  Run: python -m unittest discover tests"""

from __future__ import annotations

import re
import unittest
from pathlib import Path

from code_atlas.i18n import (
    FALLBACK_LANG,
    Translator,
    audit_site_locale,
    available_locales,
    inject_web_i18n,
    load_catalog,
    lookup_chain,
    placeholders,
)

PKG = Path(__file__).resolve().parent.parent / "code_atlas"
WEB = PKG / "web"


class CatalogTests(unittest.TestCase):
    def test_bundled_catalogs_are_complete_and_consistent(self):
        reference = load_catalog(FALLBACK_LANG)
        for code in available_locales():
            catalog = load_catalog(code)
            with self.subTest(locale=code):
                self.assertEqual(set(catalog), set(reference), "namespaces differ")
                for ns, entries in reference.items():
                    self.assertEqual(set(catalog[ns]), set(entries), f"keys differ in {ns}")
                    for key, value in entries.items():
                        if ns != "meta":  # a translation may drop a placeholder, never invent one
                            extra = placeholders(catalog[ns][key]) - placeholders(value)
                            self.assertFalse(extra, f"unknown placeholders {extra} in {ns}.{key}")

    def test_every_key_used_by_the_web_shell_exists(self):
        web_keys = set(load_catalog(FALLBACK_LANG)["web"])
        html = (WEB / "index.html").read_text(encoding="utf-8")
        js = (WEB / "app.js").read_text(encoding="utf-8") + (WEB / "atlas-sdk.js").read_text(encoding="utf-8")
        used = set(re.findall(r'data-i18n(?:-title|-placeholder)?="(\w+)"', html))
        used |= set(re.findall(r"\b[Tt]\('(\w+)'", js))
        self.assertFalse(used - web_keys, f"undefined web keys: {sorted(used - web_keys)}")

    def test_every_key_used_by_python_exists(self):
        catalog = load_catalog(FALLBACK_LANG)
        src = "".join(p.read_text(encoding="utf-8") for p in PKG.glob("*.py"))
        for key in set(re.findall(r"""\bt\(\s*["']((?:site|tutor|scaffold|web)\.\w+)["']""", src)):
            ns, name = key.split(".")
            self.assertIn(name, catalog[ns], key)

    def test_no_cjk_left_in_code(self):
        cjk = re.compile(r"[぀-ヿ一-鿿]")
        for path in [*PKG.glob("*.py"), WEB / "app.js", WEB / "atlas-sdk.js", WEB / "index.html"]:
            for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                stripped = line.strip()
                if stripped.startswith(("/*", "//", "#", "*")):
                    continue  # comments may stay in any language
                self.assertIsNone(cjk.search(line), f"{path.name}:{n}: user-facing text belongs in locales/: {stripped[:80]}")


class TranslatorTests(unittest.TestCase):
    def test_lookup_chain_walks_to_fallback(self):
        self.assertEqual(lookup_chain("zh-CN"), ["zh", "en"])
        self.assertEqual(lookup_chain("ja_JP"), ["ja", "en"])
        self.assertEqual(lookup_chain("ko"), ["en"])

    def test_formatting_and_unknown_keys(self):
        tr = Translator("en")
        self.assertEqual(tr.t("tutor.hdr_focus", loc="a.py:3"), "[Focus Location] a.py:3")
        self.assertEqual(tr.t("tutor.nope"), "tutor.nope")
        self.assertIn("{n}", tr.t("web.turns_cnt"))  # unfilled placeholders survive for the browser

    def test_site_overrides_and_legacy_ui(self):
        tr = Translator.for_site({"lang": "ko", "ui": {"tutor_btn": "💬 튜터"}, "i18n": {"tutor": {"hdr_question": "[질문]"}}})
        self.assertEqual(tr.t("web.tutor_btn"), "💬 튜터")
        self.assertEqual(tr.t("tutor.hdr_question"), "[질문]")
        self.assertEqual(tr.t("web.send_ask"), "Ask Tutor")  # untranslated → English
        self.assertFalse(tr.has_builtin_catalog)
        self.assertNotIn("tutor_btn", tr.missing_keys("web"))

    def test_audit_flags_typos_and_untranslated(self):
        notes = audit_site_locale({"lang": "ko", "ui": {"tutr_btn": "x", "turns_cnt": "{count}"}})
        text = "\n".join(notes)
        self.assertIn("tutr_btn", text)
        self.assertIn("never filled", text)
        self.assertIn("fall back to English", text)
        self.assertEqual(audit_site_locale({"lang": "ja"}), [])

    def test_inject_escapes_script_breakout(self):
        tr = Translator.for_site({"lang": "en", "ui": {"tutor_btn": "</script><b>"}})
        html = inject_web_i18n('<html lang="en"><head><!-- atlas:i18n --></head>', tr)
        self.assertNotIn("</script><b>", html)
        self.assertIn("window.ATLAS_I18N", html)


if __name__ == "__main__":
    unittest.main()
