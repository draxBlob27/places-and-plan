"""Convert the same local OFL web fonts to compact static instances for Android.
Run after npm ci with fonttools[woff] installed when updating the fonts.
"""

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from pathlib import Path

for name, file, weight in [
    ("body", "dm-sans/files/dm-sans-latin-wght-normal", 490),
    ("medium", "dm-sans/files/dm-sans-latin-wght-normal", 680),
    ("serif", "fraunces/files/fraunces-latin-standard-normal", 600),
    ("italic", "fraunces/files/fraunces-latin-standard-italic", 540),
    ("brand", "fraunces/files/fraunces-latin-standard-normal", 780),
]:
    path = Path("node_modules/@fontsource-variable") / (file + ".woff2")
    font = TTFont(path, recalcTimestamp=False)
    axes = {tag.axisTag: tag.defaultValue for tag in font["fvar"].axes}
    axes["wght"] = weight
    if "opsz" in axes:
        axes["opsz"] = 78
    new = instantiateVariableFont(font, axes, optimize=True)
    new.flavor = None
    new.save(Path("android/fonts") / (name + ".ttf"))
