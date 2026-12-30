#!/usr/bin/env python3
"""Cuts the two fonts of the clues and lists the character widths: pip install fonttools==4.69.1 brotli==1.2.1 && python3 scripts/fonts/clue_font.py"""
import hashlib
import io
import tarfile
import urllib.request
from pathlib import Path

from fontTools import subset
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

FRONTEND = Path("frontend")
FREDOKA = FRONTEND / "node_modules/@fontsource-variable/fredoka/files/fredoka-latin-standard-normal.woff2"
DONOR = "https://registry.npmjs.org/@fontsource-variable/google-sans-flex/-/google-sans-flex-6.0.1.tgz"
DONOR_SHA512 = "2d2159dfe89f669aa4a3888f92aa3ae537ce5c9036668398899a5bfccdf4bf4982c30bfe0805f77684040e11710eb4cf6e947b0f572dc76be5cc9762eccb7a2a"
DONOR_FILE = "package/files/google-sans-flex-latin-full-normal.woff2"
FONTS = FRONTEND / "src/design-system/fonts"
WIDTHS = FRONTEND / "src/design-system/components/DefCell/clueWidths.ts"
CHARACTERS = [
    *range(0x20, 0x7F),
    *range(0xA0, 0xAD),
    *range(0xAE, 0x100),
    *(ord(c) for c in "Œœ–—‘’‚“”„…‹›€−"),
]
LETTER_A = [ord(c) for c in "aàáâãäåæ"]

NOTICE = (
    "Copyright 2016 The Fredoka Project Authors (https://github.com/hafontia/Fredoka-One). "
    "Letters a and æ: Copyright 2015 The Google Sans Flex Authors (https://github.com/googlefonts/googlesans-flex)."
)
LICENCE = "This Font Software is licensed under the SIL Open Font License, Version 1.1. This license is available with a FAQ at: https://openfontlicense.org"


def main() -> None:
    donor = download_donor()

    narrow = fredoka(wdth=80, wght=560)
    # A little lighter than the other stems: as heavy as them, its bowl fills in and looks like an « o » again.
    open_the_a(narrow, instantiateVariableFont(donor(), {"opsz": 14, "wdth": 50, "wght": 630, "ROND": 100, "slnt": 0}))
    glyphs = narrow.getBestCmap()
    missing = [chr(c) for c in CHARACTERS if c not in glyphs]
    if missing:
        raise SystemExit(f"Characters absent from the font: {missing}")
    write_widths(narrow)
    save(narrow, "WordSparrow Clue", "wordsparrow-clue.woff2", CHARACTERS)

    wide = fredoka(wdth=100, wght=600)
    open_the_a(wide, instantiateVariableFont(donor(), {"opsz": 14, "wdth": 90, "wght": 720, "ROND": 100, "slnt": 0}))
    save(wide, "WordSparrow Clue A", "wordsparrow-clue-a.woff2", LETTER_A)


def download_donor():
    archive = urllib.request.urlopen(DONOR).read()
    if hashlib.sha512(archive).hexdigest() != DONOR_SHA512:
        raise SystemExit("Google Sans Flex is not the version expected")
    with tarfile.open(fileobj=io.BytesIO(archive)) as files:
        font = files.extractfile(DONOR_FILE).read()
    return lambda: TTFont(io.BytesIO(font), recalcTimestamp=False)


def fredoka(**axes: int) -> TTFont:
    return instantiateVariableFont(TTFont(FREDOKA, recalcTimestamp=False), axes)


def bounds(font: TTFont, glyph: str) -> tuple[float, float, float, float]:
    pen = BoundsPen(font.getGlyphSet())
    font.getGlyphSet()[glyph].draw(pen)
    return pen.bounds


def open_the_a(font: TTFont, donor: TTFont) -> None:
    """Replaces the round a, and the æ, by those of the donor, at the height and width of the letters they replace."""
    for code in map(ord, "aæ"):
        glyph, source = font.getBestCmap()[code], donor.getBestCmap()[code]
        left, bottom, right, top = bounds(font, glyph)
        from_left, from_bottom, from_right, from_top = bounds(donor, source)
        scale = (top - bottom) / (from_top - from_bottom)
        width = font["hmtx"][glyph][0]
        spare = right - left - (from_right - from_left) * scale
        x, y = left + spare / 2 - from_left * scale, bottom - from_bottom * scale
        outline = DecomposingRecordingPen(donor.getGlyphSet())
        donor.getGlyphSet()[source].draw(outline)
        pen = TTGlyphPen(None)
        outline.replay(TransformPen(pen, (scale, 0, 0, scale, x, y)))
        drawing = pen.glyph()
        font["glyf"][glyph] = drawing
        drawing.recalcBounds(font["glyf"])
        font["hmtx"][glyph] = (width, drawing.xMin)


def save(font: TTFont, family: str, file: str, characters: list[int]) -> None:
    options = subset.Options()
    options.layout_features = ["kern", "mark", "ccmp"]
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    options.hinting = False
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=characters)
    subsetter.subset(font)
    names = {0: NOTICE, 1: family, 2: "Regular", 3: family, 4: family, 6: family.replace(" ", ""), 13: LICENCE, 14: "https://openfontlicense.org"}
    for number, text in names.items():
        font["name"].setName(text, number, 3, 1, 0x409)
    font.flavor = "woff2"
    font.save(FONTS / file)
    print(f"{file}: {(FONTS / file).stat().st_size} bytes, {len(characters)} characters")


def write_widths(font: TTFont) -> None:
    glyphs = font.getBestCmap()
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


def ts_string(chars: str) -> str:
    escaped = chars.replace("\\", "\\\\").replace("'", "\\'").replace("\xa0", "\\u00a0")
    return f"'{escaped}'"


if __name__ == "__main__":
    main()
