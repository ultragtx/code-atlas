"""Locale catalogs shared by the CLI scaffolder, the tutor server, and the web shell.

Every user-facing string lives in ``code_atlas/locales/<lang>.json``; code only refers
to keys such as ``"tutor.hdr_question"``. A catalog is split into namespaces:

- ``meta``     – language display names and the ``<html lang>`` value
- ``site``     – default site title / brand subtitle
- ``web``      – browser chrome and live visual snapshot labels (sent to the browser)
- ``tutor``    – agy prompt sections and SSE status messages
- ``scaffold`` – starter content written by ``code-atlas init`` / ``add-slice``

Lookup walks from the most specific tag to the English fallback (``zh-Hant-TW`` →
``zh-Hant`` → ``zh`` → ``en``), so a partial catalog only has to translate what differs.
A site can patch any namespace through ``site.json``: ``"i18n": {"web": {...}, "tutor": {...}}``
(the legacy ``"ui": {...}`` map is treated as ``web`` overrides).

Templates use ``{name}`` placeholders, the same syntax the browser-side ``Atlas.t`` expects.
"""

from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

LOCALES_DIR = Path(__file__).resolve().parent / "locales"
DEFAULT_LANG = "zh"  # used when site.json has no "lang" (sites predating i18n were Chinese)
FALLBACK_LANG = "en"  # the one catalog that must define every key

_PLACEHOLDER = re.compile(r"\{(\w+)\}")


def normalize_lang(lang: str | None) -> str:
    code = re.sub(r"[^A-Za-z0-9-]", "", str(lang or "").strip().replace("_", "-"))  # BCP 47 charset only
    return code or DEFAULT_LANG


def available_locales() -> list[str]:
    return sorted(p.stem for p in LOCALES_DIR.glob("*.json"))


@lru_cache(maxsize=None)
def _catalog_files() -> dict[str, Path]:
    return {p.stem.lower(): p for p in LOCALES_DIR.glob("*.json")}


@lru_cache(maxsize=None)
def load_catalog(code: str) -> dict[str, dict[str, Any]] | None:
    path = _catalog_files().get(code.lower())
    if path is None:
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def lookup_chain(lang: str) -> list[str]:
    """Catalog codes to consult, most specific first, always ending with the fallback."""
    parts = normalize_lang(lang).split("-")
    candidates = ["-".join(parts[:i]) for i in range(len(parts), 0, -1)] + [FALLBACK_LANG]
    chain: list[str] = []
    for code in candidates:
        if code.lower() not in (c.lower() for c in chain) and load_catalog(code) is not None:
            chain.append(code)
    return chain


def format_template(template: str, values: dict[str, Any]) -> str:
    """Fill ``{name}`` placeholders; unknown placeholders are left untouched."""
    if not values:
        return template
    return _PLACEHOLDER.sub(lambda m: str(values[m.group(1)]) if m.group(1) in values else m.group(0), template)


def site_overrides(cfg: dict) -> dict[str, dict[str, Any]]:
    """Per-site catalog patches from ``site.json`` (``i18n`` namespaces + legacy ``ui``)."""
    out: dict[str, dict[str, Any]] = {}
    legacy_ui = cfg.get("ui")
    if isinstance(legacy_ui, dict):
        out["web"] = dict(legacy_ui)
    custom = cfg.get("i18n")
    if isinstance(custom, dict):
        for ns, entries in custom.items():
            if isinstance(entries, dict):
                out.setdefault(ns, {}).update(entries)
    return out


class Translator:
    def __init__(self, lang: str | None = None, overrides: dict[str, dict[str, Any]] | None = None):
        self.lang = normalize_lang(lang)
        self.chain = lookup_chain(self.lang)
        self._overrides = overrides or {}
        merged: dict[str, dict[str, Any]] = {}
        layers = [load_catalog(code) or {} for code in reversed(self.chain)] + [self._overrides]
        for layer in layers:
            for ns, entries in layer.items():
                if isinstance(entries, dict):
                    merged.setdefault(ns, {}).update(entries)
        self.catalog = merged

    @classmethod
    def for_site(cls, cfg: dict) -> "Translator":
        return cls(cfg.get("lang"), site_overrides(cfg))

    def _native_meta(self) -> dict[str, Any] | None:
        """``meta`` of the bundled catalog for this language, if any (ignores the English fallback)."""
        base = self.lang.split("-")[0].lower()
        for code in self.chain:
            if code.split("-")[0].lower() == base:
                return (load_catalog(code) or {}).get("meta", {})
        return None

    @property
    def has_builtin_catalog(self) -> bool:
        return self._native_meta() is not None

    @property
    def html_lang(self) -> str:
        return self._exact_meta().get("html_lang") or self.lang

    @property
    def language_name(self) -> str:
        """English name of the site language, for prompts (the raw code unless a catalog matches exactly)."""
        return self._exact_meta().get("english_name") or self.lang

    def _exact_meta(self) -> dict[str, Any]:
        return (load_catalog(self.lang) or {}).get("meta", {})

    def t(self, key: str, **values: Any) -> str:
        ns, _, name = key.partition(".")
        template = self.catalog.get(ns, {}).get(name)
        if not isinstance(template, str):
            return key
        return format_template(template, values)

    def namespace(self, ns: str) -> dict[str, Any]:
        return dict(self.catalog.get(ns, {}))

    def web_payload(self) -> dict[str, Any]:
        """What the browser needs: ``window.ATLAS_I18N`` / ``Atlas.setLocale(...)``."""
        return {"lang": self.lang, "html_lang": self.html_lang, "messages": self.namespace("web")}

    def missing_keys(self, ns: str) -> list[str]:
        """Keys this language still takes from the English fallback (i.e. untranslated)."""
        if self.lang.split("-")[0].lower() == FALLBACK_LANG:
            return []
        translated = set(self._overrides.get(ns, {}))
        for code in self.chain:
            if code.lower() != FALLBACK_LANG:
                translated |= set((load_catalog(code) or {}).get(ns, {}))
        return sorted(set((load_catalog(FALLBACK_LANG) or {}).get(ns, {})) - translated)


def inject_web_i18n(index_html: str, tr: Translator) -> str:
    """Render the shell's locale into ``index.html`` so labels are correct on first paint."""
    payload = json.dumps(tr.web_payload(), ensure_ascii=False).replace("</", "<\\/")
    html = index_html.replace("<!-- atlas:i18n -->", f"<script>window.ATLAS_I18N = {payload};</script>", 1)
    html = re.sub(r'<html lang="[^"]*"', f'<html lang="{tr.html_lang}"', html, count=1)
    return html


def placeholders(template: str) -> set[str]:
    return set(_PLACEHOLDER.findall(template))


def audit_site_locale(cfg: dict) -> list[str]:
    """Human-readable warnings about a site's language setup (untranslated strings, bad overrides)."""
    tr = Translator.for_site(cfg)
    reference = load_catalog(FALLBACK_LANG) or {}
    notes: list[str] = []
    for ns, entries in site_overrides(cfg).items():
        known = reference.get(ns)
        if known is None:
            notes.append(f'unknown i18n namespace "{ns}" (expected one of: {", ".join(sorted(reference))})')
            continue
        unknown = sorted(set(entries) - set(known))
        if unknown:
            notes.append(f"{ns}: unknown override keys (typo?): {', '.join(unknown[:8])}")
        for key, value in entries.items():
            if key in known and isinstance(value, str):
                extra = placeholders(value) - placeholders(known[key])
                if extra:
                    notes.append(f"{ns}.{key}: placeholders {sorted(extra)} are never filled")
    for ns in ("web", "tutor"):
        missing = tr.missing_keys(ns)
        if missing:
            notes.append(
                f'{ns}: {len(missing)}/{len(reference.get(ns, {}))} strings fall back to English for lang "{tr.lang}" '
                f"(e.g. {', '.join(missing[:5])}); add them under site.json \"i18n\".\"{ns}\""
            )
    return notes
