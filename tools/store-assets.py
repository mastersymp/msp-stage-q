"""Makes the Microsoft Store package's icons and tiles (build/appx/) from build/icon.png.
Run after changing the app icon: python3 tools/store-assets.py (needs Pillow)."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'build' / 'appx'
ICON = Image.open(ROOT / 'build' / 'icon.png').convert('RGBA').crop((100, 100, 924, 924))  # without the margin and shadow

def tile(name, w, h, fill):
    """The icon centred on a see-through tile; fill = how much of the tile's height it takes."""
    size = round(h * fill)
    img = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    img.alpha_composite(ICON.resize((size, size), Image.LANCZOS), ((w - size) // 2, (h - size) // 2))
    img.save(OUT / name, optimize=True)

OUT.mkdir(parents=True, exist_ok=True)
for old in OUT.glob('*.png'):
    old.unlink()
for name, w, h, fill in [('StoreLogo', 50, 50, 1), ('Square44x44Logo', 44, 44, 1), ('SmallTile', 71, 71, 0.8),
                         ('Square150x150Logo', 150, 150, 0.7), ('Wide310x150Logo', 310, 150, 0.7), ('LargeTile', 310, 310, 0.7)]:
    tile(f'{name}.png', w, h, fill)
    tile(f'{name}.scale-200.png', w * 2, h * 2, fill)
# Taskbar, Start list and File Explorer. "unplated" = no coloured square behind it.
for s in (16, 24, 32, 48, 256):
    for suffix in ('', '_altform-unplated', '_altform-lightunplated'):
        tile(f'Square44x44Logo.targetsize-{s}{suffix}.png', s, s, 1)
