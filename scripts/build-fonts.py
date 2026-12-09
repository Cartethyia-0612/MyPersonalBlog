#!/usr/bin/env python3
"""Build the self-hosted woff2 font subsets used by the site.

Source TTFs are intentionally kept outside Git in `.fontsrc/` because the
original families are large. The generated files are committed so a normal
install/deploy does not need font tooling.

Requires:
    python -m pip install fonttools brotli

Usage:
    python scripts/build-fonts.py
"""

from __future__ import annotations

import pathlib
import subprocess
import sys

from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parents[1]
FONT_SRC = ROOT / ".fontsrc"
FONT_OUT = ROOT / "client" / "public" / "fonts"
WENKAI_CHARSET_FILE = FONT_SRC / "subset-chars-wenkai.txt"
MAPLE_CHARSET_FILE = FONT_SRC / "subset-chars-maple.txt"

# Explicit coverage requests from real article and music metadata. These are
# kept separate from source scanning so future builds cannot silently drop
# characters that only appear in user-generated content.
REQUIRED_ARTICLE_CHARS = "喵嫖彳亍忐忑绫噩踵黯懵荃侃の蒟蒻馨哔"
REQUIRED_SONG_CHARS = "亞瞰簪ル実響けみきと細曠モイミ妍橘"
REQUIRED_JAPANESE_HAN_CHARS = (
    "響愛夢願鳥島風雲桜葉楽読語話変涙唄姫黒"
    "陳蘇綠張學鄧楊傑孫蕭騰羅鄭黃吳謝馮蔣韓鍾賴龍萬"
)
KANA_CHARS = (
    "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん"
    "がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ"
    "ぁぃぅぇぉゃゅょっゎゐゑゔゝゞ"
    "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン"
    "ガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポ"
    "ァィゥェォャュョッヮヰヱヵヶヴヽヾー・゛゜"
)
REQUIRED_CHARS = set(
    REQUIRED_ARTICLE_CHARS + REQUIRED_SONG_CHARS + REQUIRED_JAPANESE_HAN_CHARS + KANA_CHARS
)


def is_han(character: str) -> bool:
    codepoint = ord(character)
    return (
        0x3400 <= codepoint <= 0x4DBF
        or 0x4E00 <= codepoint <= 0x9FFF
        or 0xF900 <= codepoint <= 0xFAFF
        or 0x20000 <= codepoint <= 0x2FA1F
    )


SOURCE_FONTS = [
    (
        "lxgw-wenkai-gb-subset.woff2",
        FONT_SRC / "LXGWWenKaiGB" / "LXGWWenKaiGB-Regular.ttf",
        "ESRS WenKai",
        WENKAI_CHARSET_FILE,
    ),
    (
        "lxgw-wenkai-gb-subset-medium.woff2",
        FONT_SRC / "LXGWWenKaiGB" / "LXGWWenKaiGB-Medium.ttf",
        "ESRS WenKai",
        WENKAI_CHARSET_FILE,
    ),
    (
        "maple-mono-subset.woff2",
        FONT_SRC / "MapleMono" / "MapleMonoNormal-NF-CN-Regular.ttf",
        "ESRS Maple Mono",
        MAPLE_CHARSET_FILE,
    ),
    (
        "maple-mono-subset-medium.woff2",
        FONT_SRC / "MapleMono" / "MapleMonoNormal-NF-CN-Medium.ttf",
        "ESRS Maple Mono",
        MAPLE_CHARSET_FILE,
    ),
    (
        "maple-mono-subset-semibold.woff2",
        FONT_SRC / "MapleMono" / "MapleMonoNormal-NF-CN-SemiBold.ttf",
        "ESRS Maple Mono",
        MAPLE_CHARSET_FILE,
    ),
    (
        "maple-mono-subset-bold.woff2",
        FONT_SRC / "MapleMono" / "MapleMonoNormal-NF-CN-Bold.ttf",
        "ESRS Maple Mono",
        MAPLE_CHARSET_FILE,
    ),
]

TEXT_SUFFIXES = {
    ".css",
    ".html",
    ".js",
    ".json",
    ".md",
    ".mjs",
    ".service",
    ".ts",
    ".txt",
    ".vue",
    ".yml",
}
SKIP_DIRS = {
    ".git",
    ".fontsrc",
    ".pnpm-store",
    "backups",
    "coverage",
    "data",
    "dist",
    "docs",
    "node_modules",
    "uploads",
}
SKIP_FILES = {"client/public/fonts/lxgw-wenkai-gb-subset.woff2", "client/public/fonts/maple-mono-subset.woff2"}
EXTRA_RANGES = [
    (0x0020, 0x007E),  # basic Latin
    (0x00A0, 0x00FF),  # Latin-1 supplement
    (0x2000, 0x206F),  # general punctuation
    (0x20A0, 0x20CF),  # currency symbols
    (0x2100, 0x214F),  # letterlike symbols
    (0x2190, 0x21FF),  # arrows
    (0x2200, 0x22FF),  # mathematical operators
    (0x2500, 0x257F),  # box drawing
    (0x25A0, 0x25FF),  # geometric shapes
    (0x2600, 0x26FF),  # miscellaneous symbols
    (0x3000, 0x303F),  # CJK punctuation
    (0xFF00, 0xFFEF),  # full-width forms
]


def add_range(target: set[str], start: int, end: int) -> None:
    for code in range(start, end + 1):
        target.add(chr(code))


def is_skipped(relative: str) -> bool:
    if relative in SKIP_FILES:
        return True
    return any(part in SKIP_DIRS for part in relative.split("/"))


def collect_text_chars() -> set[str]:
    chars: set[str] = set()
    for path in ROOT.rglob("*"):
        if not path.is_file():
            continue
        relative = path.relative_to(ROOT).as_posix()
        if is_skipped(relative):
            continue
        if path.suffix.lower() not in TEXT_SUFFIXES:
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        chars.update(ch for ch in text if ch.isprintable() or ch == " ")

    for start, end in EXTRA_RANGES:
        add_range(chars, start, end)
    return chars


def gb2312_level1_chars() -> set[str]:
    chars: set[str] = set()
    for high in range(0xB0, 0xD8):
        for low in range(0xA1, 0xFF):
            try:
                chars.add(bytes((high, low)).decode("gb2312"))
            except UnicodeDecodeError:
                continue
    return chars


def collect_charsets() -> tuple[set[str], set[str]]:
    text_chars = collect_text_chars()
    required = set(REQUIRED_CHARS)

    # WenKai is the Chinese body face: keep the existing GB2312 level-1
    # coverage plus every explicit article/song character.
    wenkai = text_chars | gb2312_level1_chars() | required

    # Maple Mono stays a code face. Remove CJK ideographs entirely and let the
    # CSS fallback chain route Chinese/Japanese Han to the system default
    # monospace face. Kana and punctuation stay so Japanese titles still render
    # in the same rhythm.
    maple = {ch for ch in (text_chars | required) if not is_han(ch)}

    for chars in (wenkai, maple):
        chars.discard("\n")
        chars.discard("\r")
        chars.discard("\t")
    return wenkai, maple


def write_charset(chars: set[str], target: pathlib.Path) -> None:
    FONT_SRC.mkdir(parents=True, exist_ok=True)
    target.write_text("".join(sorted(chars)), encoding="utf-8")


def run_subset(source: pathlib.Path, target: pathlib.Path, charset_file: pathlib.Path) -> None:
    if not source.exists():
        raise SystemExit(f"Missing source font: {source}")
    target.parent.mkdir(parents=True, exist_ok=True)
    command = [
        sys.executable,
        "-m",
        "fontTools.subset",
        str(source),
        f"--text-file={charset_file}",
        f"--output-file={target}",
        "--flavor=woff2",
        "--layout-features=*",
        "--name-IDs=*",
        "--name-legacy",
        "--name-languages=*",
        "--no-hinting",
        "--symbol-cmap",
        "--legacy-cmap",
        "--notdef-glyph",
        "--notdef-outline",
        "--recommended-glyphs",
    ]
    print(" ".join(command))
    subprocess.run(command, check=True)


def rename_subset(target: pathlib.Path, family: str) -> None:
    """Use a non-reserved family name for the modified OFL font."""
    font = TTFont(target)
    try:
        for record in font["name"].names:
            if record.nameID not in {1, 3, 4, 6, 16, 18, 21}:
                continue
            if record.nameID == 3:
                value = f"{family}; subset"
            elif record.nameID == 6:
                value = family.replace(" ", "")
            else:
                value = family
            record.string = value
        font.flavor = "woff2"
        font.save(target)
    finally:
        font.close()


def write_licenses() -> None:
    maple_license = FONT_SRC / "MapleMono" / "LICENSE.txt"
    if not maple_license.exists():
        raise SystemExit(f"Missing license file: {maple_license}")
    license_text = maple_license.read_text(encoding="utf-8")
    (FONT_OUT / "LICENSE-MapleMono.txt").write_text(license_text, encoding="utf-8")

    separator = "-----------------------------------------------------------"
    ofl_start = license_text.find(separator)
    if ofl_start == -1:
        raise SystemExit("Could not find the OFL body in the Maple Mono license")
    ofl = license_text[ofl_start:]

    lxgw = TTFont(FONT_SRC / "LXGWWenKaiGB" / "LXGWWenKaiGB-Regular.ttf", lazy=True)
    try:
        copyright_notice = next(
            record.toUnicode()
            for record in lxgw["name"].names
            if record.nameID == 0
        )
    finally:
        lxgw.close()

    # Some original name records use a legacy encoding; keep the notice
    # readable instead of copying mojibake from the source font.
    copyright_notice = "\n".join(
        line.split(", with Reserved Font Name")[0]
        for line in copyright_notice.splitlines()
    )
    copyright_notice += (
        "\nReserved Font Names are as declared in the original font.\n"
    )

    (FONT_OUT / "LICENSE-LXGW-WenKai-GB.txt").write_text(
        f"{copyright_notice}\n\n{ofl}", encoding="utf-8"
    )

    (FONT_OUT / "README.md").write_text(
        """# Self-hosted site fonts

These files are woff2 subsets generated from the original TTFs in `.fontsrc/`.

- `ESRS WenKai`: subsets of LXGW WenKai GB Regular and Medium
  (<https://github.com/lxgw/LxgwWenKaiGB>), SIL Open Font License 1.1.
  Medium is registered for weights 500, 600 and 700 because the family has no
  separate Bold face; this avoids browser-synthesized faux bold.
- `ESRS Maple Mono`: subsets of Maple Mono Normal NF CN Regular, Medium,
  SemiBold and Bold (<https://github.com/subframe7536/maple-font>), SIL Open
  Font License 1.1.

The subsets are generated from the project's UI/article character set,
GB2312 level-1 characters and an explicit coverage list for Japanese titles.
`ESRS WenKai` contains CJK ideographs; `ESRS Maple Mono` intentionally omits
CJK ideographs so Chinese/Japanese Han characters fall back to the system
default monospace stack, then the system sans-serif stack. Characters outside
the subset fall back to the system font. Because these are modified fonts, the internal family names are
renamed to `ESRS WenKai` and `ESRS Maple Mono` in accordance with the OFL
reserved-name clause. The original copyright and license notices are preserved
in the adjacent license files.

Rebuild with:

```bash
python -m pip install fonttools brotli
python scripts/build-fonts.py
```

The original TTF source folders are not committed to Git; place them back in
`.fontsrc/` before rebuilding.
""",
        encoding="utf-8",
    )


def main() -> None:
    wenkai, maple = collect_charsets()
    write_charset(wenkai, WENKAI_CHARSET_FILE)
    write_charset(maple, MAPLE_CHARSET_FILE)
    print(f"WenKai subset charset: {len(wenkai)} characters")
    print(f"Maple subset charset: {len(maple)} characters")

    for target_name, source, family, charset_file in SOURCE_FONTS:
        target = FONT_OUT / target_name
        run_subset(source, target, charset_file)
        rename_subset(target, family)
        print(f"Wrote {target} ({target.stat().st_size / 1024 / 1024:.2f} MiB)")

    write_licenses()
    print(f"Wrote font licenses to {FONT_OUT}")


if __name__ == "__main__":
    main()
