#!/usr/bin/env python3
"""Builds the clue font of the grid, a narrow fixed cut of Fredoka, and the width of each of its characters.

Run from the repository root: pip install fonttools brotli && python3 scripts/fonts/clue_font.py
"""
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

FRONTEND = Path("frontend")
SOURCE = FRONTEND / "node_modules/@fontsource-variable/fredoka/files/fredoka-latin-standard-normal.woff2"
FONT = FRONTEND / "src/design-system/fonts/fredoka-clue.woff2"
WIDTHS = FRONTEND / "src/design-system/components/DefCell/clueWidths.ts"
CHARACTERS = [
    *range(0x20, 0x7F),
    *range(0xA0, 0xAD),
    *range(0xAE, 0x100),
    *(ord(c) for c in "Œœ–—‘’‚“”„…‹›€−"),
]


def main() -> None:
    font = instantiateVariableFont(TTFont(SOURCE), {"wdth": 80, "wght": 500})
    options = subset.Options()
    options.layout_features = ["kern", "mark", "ccmp"]
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    options.hinting = False
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=CHARACTERS)
    subsetter.subset(font)
    glyphs = font.getBestCmap()
    missing = [chr(c) for c in CHARACTERS if c not in glyphs]
    if missing:
        raise SystemExit(f"Characters absent from the font: {missing}")
    font.flavor = "woff2"
    font.save(FONT)

    by_width: dict[int, str] = {}
    for code in CHARACTERS:
        width = round(font["hmtx"][glyphs[code]][0] * 1000 / font["head"].unitsPerEm)
        by_width[width] = by_width.get(width, "") + chr(code)
    rows = "".join(f"  {width}: {ts_string(chars)},\n" for width, chars in sorted(by_width.items()))
    WIDTHS.write_text(
        "// Written by scripts/fonts/clue_font.py: width of each character of the clue font, in thousandths of its size.\n"
        f"export const CLUE_WIDTHS: Readonly<Record<number, string>> = {{\n{rows}}};\n",
        encoding="utf-8",
    )
    print(f"{FONT}: {FONT.stat().st_size} bytes, {len(CHARACTERS)} characters")


def ts_string(chars: str) -> str:
    escaped = chars.replace("\\", "\\\\").replace("'", "\\'").replace("\xa0", "\\u00a0")
    return f"'{escaped}'"


if __name__ == "__main__":
    main()
