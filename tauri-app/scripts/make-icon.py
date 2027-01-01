"""生成应用图标源图 app-icon.png（1024×1024，粉白渐变 + 白色六边形 + 星芒）。"""
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'app-icon.png'

S = 2048  # 超采样 2 倍，缩到 1024 后边缘更顺滑
SIZE = 1024
SS = S // SIZE


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def build_background():
    c1 = (244, 114, 182)  # #f472b6
    c2 = (236, 72, 153)   # #ec4899
    c3 = (219, 39, 119)   # #db2777
    grad = Image.new('RGB', (256, 256))
    px = grad.load()
    for y in range(256):
        for x in range(256):
            t = min(1.0, max(0.0, (x + y) / 510))
            if t < 0.5:
                px[x, y] = lerp(c1, c2, t * 2)
            else:
                px[x, y] = lerp(c2, c3, (t - 0.5) * 2)
    return grad.resize((S, S), Image.BICUBIC)


def rounded_mask():
    mask = Image.new('L', (S, S), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([0, 0, S - 1, S - 1], radius=232 * SS, fill=255)
    return mask


def hex_points(cx, cy, radius):
    pts = []
    for i in range(6):
        ang = math.radians(-90 + i * 60)
        pts.append((cx + radius * math.cos(ang), cy + radius * math.sin(ang)))
    return pts


def star_points(cx, cy, outer, inner):
    pts = []
    for i in range(8):
        ang = math.radians(-90 + i * 45)
        r = outer if i % 2 == 0 else inner
        pts.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
    return pts


def main():
    bg = build_background().convert('RGBA')

    # 左上柔光
    glow = Image.new('L', (S, S), 0)
    gd = ImageDraw.Draw(glow)
    gd.ellipse([-520, -640, 1180, 820], fill=64)
    glow = glow.filter(ImageFilter.GaussianBlur(220))
    white = Image.new('RGBA', (S, S), (255, 255, 255, 255))
    bg = Image.composite(white, bg, glow.point(lambda v: int(v * 0.42)))

    layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx = cy = S // 2

    # 六边形描边（白色，圆角连接）
    line_w = 108 * SS
    hex_r = 468 * SS
    pts = hex_points(cx, cy, hex_r)
    d.line(pts + [pts[0]], fill=(255, 255, 255, 255), width=line_w, joint='curve')
    for p in pts:
        r = line_w / 2
        d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=(255, 255, 255, 255))

    # 中心四角星芒
    star = star_points(cx, cy, 232 * SS, 62 * SS)
    d.polygon(star, fill=(255, 255, 255, 255))

    # 右下角小星点
    sx, sy = cx + 196 * SS, cy + 196 * SS
    d.ellipse([sx - 30 * SS, sy - 30 * SS, sx + 30 * SS, sy + 30 * SS], fill=(255, 255, 255, 235))

    # 投影让图形有层次
    shadow = layer.filter(ImageFilter.GaussianBlur(18 * SS))
    shadow_alpha = shadow.split()[3].point(lambda v: int(v * 0.35))
    shadow = Image.merge('RGBA', (
        Image.new('L', (S, S), 120),
        Image.new('L', (S, S), 20),
        Image.new('L', (S, S), 70),
        shadow_alpha,
    ))
    bg = Image.alpha_composite(bg, shadow)
    bg = Image.alpha_composite(bg, layer)

    # 内侧细高光描边
    rim = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rim)
    inset = 10 * SS
    rd.rounded_rectangle(
        [inset, inset, S - 1 - inset, S - 1 - inset],
        radius=(232 - 10) * SS,
        outline=(255, 255, 255, 70),
        width=10 * SS,
    )
    bg = Image.alpha_composite(bg, rim)

    bg.putalpha(rounded_mask())
    icon = bg.resize((SIZE, SIZE), Image.LANCZOS)
    icon.save(OUT)
    print('saved', OUT, icon.size)


if __name__ == '__main__':
    main()
