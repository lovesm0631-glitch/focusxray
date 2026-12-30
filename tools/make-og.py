"""Generates src/og.png (KO, 1200x630), src/og-en.png (EN), @2x variants and src/favicon.ico
in the Focus X-Ray palette. Needs Pillow + a CJK font.
"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "src")
FONT = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"
FONT_B = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Bold.ttf"
if not os.path.exists(FONT_B):
    FONT_B = FONT

BG = "#F5F6F8"
SURFACE = "#FFFFFF"
SURFACE2 = "#F2F1F7"
LINE = "#E2E0E8"
INK = "#17161A"
INK2 = "#4B4A52"
MUTED = "#6C6B75"
BRAND = "#4338CA"
BRAND_SOFT = "#EEF2FF"
BRAND_SOFT2 = "#C7D2FE"
BAD = "#B42318"
BAD_SOFT = "#FDECEA"
WARN = "#8A5300"
WARN_SOFT = "#FFF4CE"
OK = "#0E700E"
OK_SOFT = "#E8F5E8"

TEXT = {
    "ko": {
        "kicker": "Before you ship, X-ray.",
        "title1": "axe가 0건이라고요?",
        "title2": "이제 Tab을 눌러보세요.",
        "sub1": "실제 Chromium으로 Tab을 한 칸씩 누르며 포커스 전/후 픽셀을 비교해",
        "sub2": "2.4.7 · 2.4.11 · 2.4.13 · 1.4.11을 증거와 함께 판정합니다.",
        "chips": ["실제 Tab 이동", "픽셀 차이 증거", "무료 MIT CLI"],
        "proof": "내장 샘플 실행 · Northwind",
        "score": "88",
        "score_l": "포커스 점수",
        "kpis": [("13", "탭 스톱"), ("5", "위반"), ("2", "주의"), ("9", "통과 스톱")],
        "rows": [("2.4.7 포커스 표시", "1 fail"), ("2.4.11 가려짐", "1 fail · 1 warn"), ("2.4.13 포커스 표현", "2 fail"), ("1.4.11 명도 대비", "1 fail")],
        "bottom": "focusxray.vercel.app · GitHub: lovesm0631-glitch/focusxray",
    },
    "en": {
        "kicker": "Before you ship, X-ray.",
        "title1": "axe says 0 violations.",
        "title2": "Now press Tab.",
        "sub1": "Real Chromium presses Tab one stop at a time and diffs the pixels",
        "sub2": "before and after focus — 2.4.7 · 2.4.11 · 2.4.13 · 1.4.11 with evidence.",
        "chips": ["Real Tab traversal", "Pixel diff evidence", "Free MIT CLI"],
        "proof": "Built-in sample · Northwind",
        "score": "88",
        "score_l": "Focus score",
        "kpis": [("13", "Tab stops"), ("5", "Violations"), ("2", "Warnings"), ("9", "Passing")],
        "rows": [("2.4.7 Focus Visible", "1 fail"), ("2.4.11 Not Obscured", "1 fail · 1 warn"), ("2.4.13 Appearance", "2 fail"), ("1.4.11 Contrast", "1 fail")],
        "bottom": "focusxray.vercel.app · GitHub: lovesm0631-glitch/focusxray",
    },
}


def font(size, bold=False):
    return ImageFont.truetype(FONT_B if bold else FONT, size)


def rounded(draw, box, r, fill=None, outline=None, width=1):
    draw.rounded_rectangle(box, radius=r, fill=fill, outline=outline, width=width)


def draw_text_wrap(draw, x, y, text, f, fill, max_w, line_h):
    # simple word/character wrap
    words = text.split(" ")
    line = ""
    lines = []
    for w in words:
        test = (line + " " + w).strip()
        if draw.textlength(test, font=f) <= max_w:
            line = test
        else:
            if line:
                lines.append(line)
            line = w
    if line:
        lines.append(line)
    for i, l in enumerate(lines):
        draw.text((x, y + i * line_h), l, font=f, fill=fill)
    return y + len(lines) * line_h


def make(lang, scale=1):
    W, H = 1200 * scale, 630 * scale
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    t = TEXT[lang]

    # soft top glow blocks
    d.rectangle([0, 0, W, 190 * scale], fill="#F0EFFA")
    d.ellipse([-160 * scale, -220 * scale, 520 * scale, 260 * scale], fill="#E8E6FA")
    d.ellipse([900 * scale, -260 * scale, 1400 * scale, 220 * scale], fill="#E3F3F6")

    # left column
    x = 70 * scale
    y = 58 * scale
    kicker = t["kicker"]
    kw = d.textlength(kicker, font=font(15 * scale, True)) + 26 * scale
    rounded(d, [x, y, x + kw, y + 32 * scale], 16 * scale, fill=BRAND_SOFT, outline=BRAND_SOFT2, width=max(1, scale))
    d.text((x + 13 * scale, y + 7 * scale), kicker, font=font(15 * scale, True), fill=BRAND)

    y = 112 * scale
    d.text((x, y), t["title1"], font=font(46 * scale, True), fill=INK)
    y += 56 * scale
    d.text((x, y), t["title2"], font=font(46 * scale, True), fill=BRAND)
    y += 74 * scale
    d.text((x, y), t["sub1"], font=font(18 * scale), fill=INK2)
    y += 27 * scale
    d.text((x, y), t["sub2"], font=font(18 * scale), fill=INK2)

    # chips
    y += 48 * scale
    cx = x
    for c in t["chips"]:
        w = d.textlength(c, font=font(14 * scale, True)) + 26 * scale
        rounded(d, [cx, y, cx + w, y + 34 * scale], 17 * scale, fill=SURFACE, outline=LINE, width=max(1, scale))
        d.text((cx + 13 * scale, y + 8 * scale), c, font=font(14 * scale, True), fill=INK2)
        cx += w + 10 * scale

    # mini visual strip on left bottom (before/diff/focus blocks)
    y = 410 * scale
    panels = [("before", "#FFFFFF", INK2), ("diff", "#FFFFFF", "#E600C8"), ("focus", "#FFFFFF", BRAND)]
    px = x
    pw, ph = 128 * scale, 72 * scale
    for name, bg, col in panels:
        rounded(d, [px, y, px + pw, y + ph], 10 * scale, fill=bg, outline=LINE, width=max(1, scale))
        if name == "diff":
            d.rectangle([px + 18 * scale, y + 12 * scale, px + pw - 18 * scale, y + 18 * scale], fill=col)
            d.rectangle([px + 18 * scale, y + 12 * scale, px + 24 * scale, y + ph - 12 * scale], fill=col)
            d.rectangle([px + pw - 24 * scale, y + 12 * scale, px + pw - 18 * scale, y + ph - 12 * scale], fill=col)
            d.rectangle([px + 18 * scale, y + ph - 18 * scale, px + pw - 18 * scale, y + ph - 12 * scale], fill=col)
        elif name == "focus":
            d.rounded_rectangle([px + 18 * scale, y + 12 * scale, px + pw - 18 * scale, y + ph - 12 * scale], radius=7 * scale, outline=col, width=4 * scale)
            d.text((px + 38 * scale, y + 26 * scale), "Save", font=font(15 * scale, True), fill=INK)
        else:
            d.text((px + 32 * scale, y + 26 * scale), "Save", font=font(15 * scale), fill=MUTED)
        px += pw + 10 * scale
    d.text((x, y + ph + 14 * scale), t["bottom"], font=font(13 * scale), fill=MUTED)

    # right proof card
    cx1, cy1, cx2, cy2 = 700 * scale, 64 * scale, 1140 * scale, 566 * scale
    rounded(d, [cx1, cy1, cx2, cy2], 22 * scale, fill=SURFACE, outline=LINE, width=max(1, 2 * scale))
    d.text((cx1 + 24 * scale, cy1 + 20 * scale), t["proof"], font=font(14 * scale, True), fill=INK2)
    d.text((cx1 + 24 * scale, cy1 + 48 * scale), t["score"], font=font(76 * scale, True), fill=BRAND)
    sw = d.textlength(t["score"], font=font(76 * scale, True))
    d.text((cx1 + 32 * scale + sw, cy1 + 88 * scale), "/ 100 · " + t["score_l"], font=font(15 * scale, True), fill=MUTED)

    # KPI row
    ky = cy1 + 148 * scale
    kw = (cx2 - cx1 - 48 * scale - 24 * scale) / 4
    for i, (num, lab) in enumerate(t["kpis"]):
        bx = cx1 + 24 * scale + i * (kw + 8 * scale)
        rounded(d, [bx, ky, bx + kw, ky + 62 * scale], 10 * scale, fill=SURFACE2, outline=LINE, width=max(1, scale))
        color = BAD if i == 1 else WARN if i == 2 else OK if i == 3 else INK
        d.text((bx + kw / 2 - d.textlength(num, font=font(24 * scale, True)) / 2, ky + 6 * scale), num, font=font(24 * scale, True), fill=color)
        d.text((bx + kw / 2 - d.textlength(lab, font=font(11 * scale)) / 2, ky + 38 * scale), lab, font=font(11 * scale), fill=MUTED)

    # criteria rows
    ry = ky + 84 * scale
    for i, (name, val) in enumerate(t["rows"]):
        yy = ry + i * 48 * scale
        rounded(d, [cx1 + 24 * scale, yy, cx2 - 24 * scale, yy + 38 * scale], 9 * scale, fill="#FAF9FD", outline=LINE, width=max(1, scale))
        d.text((cx1 + 38 * scale, yy + 9 * scale), name, font=font(14 * scale, True), fill=INK)
        vw = d.textlength(val, font=font(12 * scale, True))
        d.text((cx2 - 38 * scale - vw, yy + 11 * scale), val, font=font(12 * scale, True), fill=BAD if "fail" in val else MUTED)

    # small colophon
    d.text((cx1 + 24 * scale, cy2 - 40 * scale), "Real Chromium · real Tab · real pixels", font=font(12 * scale), fill=MUTED)

    return img


def main():
    for lang, name in (("ko", "og.png"), ("en", "og-en.png")):
        img = make(lang, 1)
        img.save(os.path.join(SRC, name))
        img2 = make(lang, 2)
        img2.save(os.path.join(SRC, name.replace(".png", "@2x.png")))
    # favicon.ico from a 256px square
    icon = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    dd = ImageDraw.Draw(icon)
    rounded(dd, [10, 10, 246, 246], 56, fill=BRAND)
    dd.ellipse([74, 74, 182, 182], outline="#FFFFFF", width=16)
    dd.ellipse([112, 112, 144, 144], fill="#FFFFFF")
    dd.line([128, 28, 128, 62], fill="#FFFFFF", width=14)
    dd.line([128, 194, 128, 228], fill="#FFFFFF", width=14)
    dd.line([28, 128, 62, 128], fill="#FFFFFF", width=14)
    dd.line([194, 128, 228, 128], fill="#FFFFFF", width=14)
    icon.save(os.path.join(SRC, "favicon.ico"), sizes=[(48, 48), (32, 32), (16, 16)])
    print("wrote og.png, og-en.png, @2x variants and favicon.ico")


if __name__ == "__main__":
    main()
