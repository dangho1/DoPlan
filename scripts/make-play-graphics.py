"""Compose Google Play listing graphics for DoPlan.

Usage: python make_play.py <raw_dir> <out_dir> <icon_png>
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

RAW, OUT, ICON = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
OUT.mkdir(parents=True, exist_ok=True)

SPRUCE = (46, 107, 85)
SPRUCE_DARK = (31, 77, 61)
PAPER = (244, 246, 243)
WHITE = (255, 255, 255)
FONT = "/System/Library/Fonts/SFNS.ttf"


def font(size, weight="Bold"):
    f = ImageFont.truetype(FONT, size)
    try:
        f.set_variation_by_name(weight)
    except Exception:
        pass
    return f


def crop_device(img):
    """Drop the iOS status bar / Dynamic Island and the home indicator strip."""
    w, h = img.size
    top = int(h * 0.062)
    bottom = int(h * 0.978)
    return img.crop((0, top, w, bottom))


def rounded(img, radius):
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, *img.size), radius, fill=255)
    out = img.convert("RGBA")
    out.putalpha(mask)
    return out


def wrap(draw, text, fnt, max_w):
    words, lines, cur = text.split(), [], ""
    for word in words:
        trial = f"{cur} {word}".strip()
        if draw.textlength(trial, font=fnt) <= max_w:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    lines.append(cur)
    return lines


def phone_shot(src, caption, dest, size=(1080, 1920)):
    W, H = size
    canvas = Image.new("RGB", size, SPRUCE)
    d = ImageDraw.Draw(canvas)


    f = font(68)
    lines = wrap(d, caption, f, W - 160)
    y = 110
    for line in lines:
        tw = d.textlength(line, font=f)
        d.text(((W - tw) / 2, y), line, font=f, fill=WHITE)
        y += 84

    shot = crop_device(Image.open(src).convert("RGB"))
    sw = 790
    sh = int(shot.height * sw / shot.width)
    shot = shot.resize((sw, sh), Image.LANCZOS)
    top = max(y + 50, H - sh - 40)
    if top + sh > H - 20:
        # Let it bleed off the bottom edge rather than shrinking the UI.
        pass
    x = (W - sw) // 2

    shadow = Image.new("RGBA", size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((x, top + 18, x + sw, top + sh + 18), 52, fill=(0, 0, 0, 90))
    shadow = shadow.filter(ImageFilter.GaussianBlur(28))
    canvas.paste(shadow, (0, 0), shadow)

    frame = Image.new("RGBA", (sw + 20, sh + 20), (0, 0, 0, 0))
    ImageDraw.Draw(frame).rounded_rectangle((0, 0, sw + 19, sh + 19), 58, fill=(22, 32, 27))
    canvas.paste(frame, (x - 10, top - 10), frame)
    r = rounded(shot, 48)
    canvas.paste(r, (x, top), r)
    canvas.save(dest, optimize=True)


def feature_graphic(src, tagline, dest):
    W, H = 1024, 500
    canvas = Image.new("RGB", (W, H), SPRUCE_DARK)
    d = ImageDraw.Draw(canvas)
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((560, -260, 1300, 700), fill=(255, 255, 255, 26))
    canvas.paste(glow, (0, 0), glow)

    icon = Image.open(ICON).convert("RGB").resize((112, 112), Image.LANCZOS)
    icon = rounded(icon, 26)
    ring = Image.new("RGBA", (120, 120), (0, 0, 0, 0))
    ImageDraw.Draw(ring).rounded_rectangle((0, 0, 119, 119), 30, fill=(255, 255, 255, 60))
    canvas.paste(ring, (60, 88), ring)
    canvas.paste(icon, (64, 92), icon)
    d.text((64, 232), "DoPlan", font=font(80), fill=WHITE)
    fy = 336
    for line in wrap(d, tagline, font(36, "Medium"), 470):
        d.text((66, fy), line, font=font(36, "Medium"), fill=(214, 230, 222))
        fy += 46

    shot = crop_device(Image.open(src).convert("RGB"))
    sw = 330
    sh = int(shot.height * sw / shot.width)
    shot = shot.resize((sw, sh), Image.LANCZOS)
    x, top = 620, 70
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((x, top + 14, x + sw, top + sh + 14), 34, fill=(0, 0, 0, 100))
    shadow = shadow.filter(ImageFilter.GaussianBlur(20))
    canvas.paste(shadow, (0, 0), shadow)
    frame = Image.new("RGBA", (sw + 14, sh + 14), (0, 0, 0, 0))
    ImageDraw.Draw(frame).rounded_rectangle((0, 0, sw + 13, sh + 13), 38, fill=(22, 32, 27))
    canvas.paste(frame, (x - 7, top - 7), frame)
    r = rounded(shot, 32)
    canvas.paste(r, (x, top), r)
    canvas.save(dest, optimize=True)


SETS = {
    "en": [
        ("01-home.png", "Everyone's day at a glance"),
        ("02-family-calendar.png", "One calendar for both homes"),
        ("05-week.png", "Plan the week together"),
        ("03-child.png", "Everything about each child in one place"),
        ("04-expenses.png", "Keep track of shared costs"),
        ("06-contacts.png", "School, doctor and coach – always at hand"),
    ],
    "sv": [
        ("01-home.png", "Hela familjens dag i en blick"),
        ("02-family-calendar.png", "En kalender för båda hemmen"),
        ("03-child.png", "Allt om varje barn på ett ställe"),
    ],
}

for lang, shots in SETS.items():
    out = OUT / lang / "phone"
    out.mkdir(parents=True, exist_ok=True)
    for i, (name, caption) in enumerate(shots, 1):
        phone_shot(RAW / lang / name, caption, out / f"{i:02d}-{Path(name).stem.split('-', 1)[1]}.png")

feature_graphic(RAW / "en" / "02-family-calendar.png", "Shared calendar, custody and costs for co-parents", OUT / "en" / "feature-graphic.png")
feature_graphic(RAW / "sv" / "02-family-calendar.png", "Delad kalender, vårdnad och kostnader för föräldrar", OUT / "sv" / "feature-graphic.png")

icon = Image.open(ICON).convert("RGB").resize((512, 512), Image.LANCZOS)
icon.save(OUT / "icon-512.png", optimize=True)
print("done")
