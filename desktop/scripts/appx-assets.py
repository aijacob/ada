# Makes the Microsoft Store tile and logo images for ADA from build/icon.png
import sys, os
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
icon = Image.open(src).convert("RGBA")
BG = (18, 8, 32, 255)  # the icon's own background, so tiles read as one piece

def glyph(size):
    return icon.resize((size, size), Image.LANCZOS)

def tile(w, h, frac):
    im = Image.new("RGBA", (w, h), BG)
    s = int(min(w, h) * frac)
    # the spiral without its rounded square: crop the inner part so it sits on the tile colour
    g = glyph(s)
    im.alpha_composite(g, ((w - s) // 2, (h - s) // 2))
    return im

def save(im, name):
    im.save(os.path.join(out, name))

for scale in (100, 125, 150, 200):
    k = scale / 100
    save(tile(round(150 * k), round(150 * k), 0.66), f"Square150x150Logo.scale-{scale}.png")
    save(tile(round(310 * k), round(150 * k), 0.66), f"Wide310x150Logo.scale-{scale}.png")
    save(tile(round(71 * k), round(71 * k), 0.8), f"SmallTile.scale-{scale}.png")
    save(tile(round(310 * k), round(310 * k), 0.6), f"LargeTile.scale-{scale}.png")
    save(glyph(round(44 * k)), f"Square44x44Logo.scale-{scale}.png")
    save(glyph(round(50 * k)), f"StoreLogo.scale-{scale}.png")
    save(tile(round(620 * k), round(300 * k), 0.5), f"SplashScreen.scale-{scale}.png")
for t in (16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 256):
    save(glyph(t), f"Square44x44Logo.targetsize-{t}.png")
    save(glyph(t), f"Square44x44Logo.targetsize-{t}_altform-unplated.png")
    save(glyph(t), f"Square44x44Logo.targetsize-{t}_altform-lightunplated.png")
print(len(os.listdir(out)), "images")
