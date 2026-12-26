"""Regenerate the local Undertow WOFF2 subsets from Libertinus and IBM Plex."""
import argparse
from pathlib import Path
from shutil import copyfile

from fontTools import subset
from fontTools.ttLib import TTFont


SUBSETS = {
    "Display": "libertinus/LibertinusSerifDisplay-Regular.otf",
    "Italic": "libertinus/LibertinusSerif-Italic.otf",
    "Text": "TTF/IBMPlexSans-Medium.ttf",
    "Mono": "TTF/IBMPlexMono-Regular.ttf",
}
CODEPOINTS = [
    *range(32, 256),
    *range(0x2000, 0x2050),
    0x2190, 0x2191, 0x2192, 0x2193, 0x2212, 0x00D7,
    0x2640, 0x266D, 0x266F, 0x266A,
]


def subset_one(source, destination, name):
    font = TTFont(source, recalcTimestamp=False)
    options = subset.Options()
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    options.name_legacy = True
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=CODEPOINTS)
    subsetter.subset(font)
    # The original fonts carry OFL reserved names. Rename the subsets and
    # preserve copyright and licensing metadata in addition to the OFL files.
    family = "Undertow" + name
    for record in font["name"].names:
        if record.nameID in [1, 3, 4, 6, 16]:
            record.string = family.encode(record.getEncoding())
    if "CFF " in font:
        cff = font["CFF "].cff
        cff.fontNames = [family]
        cff.topDictIndex[0].FullName = family
        cff.topDictIndex[0].FamilyName = family
    font.flavor = "woff2"
    font.save(destination)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Path to the type directory")
    parser.add_argument("--fonts", type=Path, default=Path("/usr/share/fonts"))
    parser.add_argument("--licenses", type=Path, default=Path("/usr/share/licenses"))
    args = parser.parse_args()
    args.output.mkdir(exist_ok=True, parents=True)
    copyfile(args.licenses/"otf-libertinus/OFL.txt", args.output/"Libertinus-OFL.txt")
    copyfile(args.licenses/"ttf-ibm-plex/license.txt", args.output/"IBM-OFL.txt")
    for name, relative in SUBSETS.items():
        subset_one(args.fonts/relative, args.output/(name.lower()+".woff2"), name)
