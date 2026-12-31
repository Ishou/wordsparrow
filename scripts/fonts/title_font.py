#!/usr/bin/env python3
"""Cuts the font of the titles and measures its stand-in: pip install fonttools==4.69.1 brotli==1.2.1 && python3 scripts/fonts/title_font.py"""
import base64
import hashlib
import io
import tarfile
import urllib.request
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

FRONTEND = Path("frontend")
SOURCE = "https://registry.npmjs.org/@fontsource/rowdies/-/rowdies-6.0.2.tgz"
SOURCE_SHA512 = "E0L3KKpEWRK5OKtiBhtLvF9TmVyO5LCLH6d8olbhNhSMWujztnWqwxTY55FDytxNAUN2+ew4+zdUUOpn4Rzxhg=="
FONTS = FRONTEND / "src/design-system/fonts/rowdies"
NUNITO = FRONTEND / "node_modules/@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2"
CHARACTERS = [*range(0x20, 0x7F), *range(0xA0, 0xAD), *range(0xAE, 0x100), *(ord(c) for c in "ŒœŸ–—‘’‚“”„…‹›€−")]
SAMPLE = "Joue toutes les grilles, la partie à plusieurs, le calendrier de décembre et les mentions légales. Mercredi 30, reçu vérifié"


def main() -> None:
    archive = urllib.request.urlopen(SOURCE).read()
    if base64.b64encode(hashlib.sha512(archive).digest()).decode() != SOURCE_SHA512:
        raise SystemExit("Rowdies is not the version expected")
    with tarfile.open(fileobj=io.BytesIO(archive)) as files:
        read = lambda name: files.extractfile(f"package/{name}").read()
        FONTS.mkdir(parents=True, exist_ok=True)
        (FONTS / "OFL.txt").write_bytes(read("LICENSE"))
        for weight in (400, 700):
            cut(read(f"files/rowdies-latin-{weight}-normal.woff2"), weight)


def cut(source: bytes, weight: int) -> None:
    font = TTFont(io.BytesIO(source), recalcTimestamp=False)
    missing = [chr(c) for c in CHARACTERS if c not in font.getBestCmap()]
    print(f"{weight}: absent from the font, drawn by the next one: {missing}")
    options = subset.Options()
    options.layout_features = ["kern", "mark", "ccmp", "tnum"]
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    options.hinting = False
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=CHARACTERS)
    subsetter.subset(font)
    font.flavor = "woff2"
    file = FONTS / f"rowdies-{weight}.woff2"
    font.save(file)

    nunito = instantiateVariableFont(TTFont(NUNITO), {"wght": weight})
    size = length(font) / length(nunito)
    em, hhea = font["head"].unitsPerEm, font["hhea"]
    print(f"{file.name}: {file.stat().st_size} bytes; stand-in: size-adjust {size:.1%}, ascent-override {hhea.ascent / em / size:.1%}, descent-override {-hhea.descent / em / size:.1%}, line-gap-override {hhea.lineGap / em / size:.1%}")
    print(f"  a capital stands {(hhea.ascent + hhea.descent) / 2 / em - font['OS/2'].sCapHeight / 2 / em:.3f} em under the middle of its line")


def length(font: TTFont) -> float:
    glyphs = font.getBestCmap()
    return sum(font["hmtx"][glyphs[ord(c)]][0] for c in SAMPLE) / font["head"].unitsPerEm


if __name__ == "__main__":
    main()
