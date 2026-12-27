"""Все значки Tish из одного рендера зуба (tooth.webp рядом): сайт и CRM, вкладка, установка на экран, Android, iPhone.

    python3 scripts/logo/icons.py        — нужен Pillow; картинки со словами (превью ссылки, бот) — cards.mjs

Плитка — бирюзовый градиент кнопок программы; на ней зуб с мягкой тенью. Меняется логотип — только этот файл и tooth.webp.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / 'public'
ANDROID = ROOT / 'android/app/src/main/res'
IOS = ROOT / 'ios/App/App/Assets.xcassets'
BRAND = ROOT.parent / 'dental/docs/brand'
LIGHT, DEEP, SHADOW = (24, 178, 164), (8, 96, 122), (3, 46, 58)

TOOTH = Image.open(Path(__file__).with_name('tooth.webp')).convert('RGBA')
TOOTH = TOOTH.crop(TOOTH.getbbox())


def background(w, h):
    """Градиент 135° и мягкий свет сверху."""
    small = Image.new('RGB', (128, 128))
    px = small.load()
    for y in range(128):
        for x in range(128):
            t = (x + y) / 254
            px[x, y] = tuple(round(a + (b - a) * t) for a, b in zip(LIGHT, DEEP))
    out = small.resize((w, h), Image.BICUBIC).convert('RGBA')
    s = min(w, h)
    glow = Image.new('L', (w, h), 0)
    ImageDraw.Draw(glow).ellipse([w / 2 - s * .38, h / 2 - s * .60, w / 2 + s * .38, h / 2 + s * .16], fill=70)
    out.paste((255, 255, 255, 255), (0, 0, w, h), glow.filter(ImageFilter.GaussianBlur(s * .13)))
    return out


def tooth(canvas, height, shadow=.42):
    """Зуб по центру: height — его высота в пикселях. Тень — чуть ниже, мягкая."""
    w, h = canvas.size
    t = TOOTH.resize((round(TOOTH.width * height / TOOTH.height), round(height)), Image.LANCZOS)
    x, y = (w - t.width) // 2, (h - t.height) // 2
    if shadow:
        mask = Image.new('L', (w, h), 0)
        mask.paste(t.getchannel('A'), (x, round(y + height * .035)))
        mask = mask.filter(ImageFilter.GaussianBlur(height * .038)).point(lambda v: int(v * shadow))
        canvas.paste((*SHADOW, 255), (0, 0, w, h), mask)
    canvas.alpha_composite(t, (x, y))
    return canvas


def tile(size, part, corner=0.0, margin=0.0):
    """Плитка size×size; part — доля высоты под зуб; corner — скругление (0,5 — круг); margin — прозрачный край."""
    k = 4 if size < 256 else 2 if size < 1024 else 1
    full = size * k
    pad = round(full * margin)
    side = full - 2 * pad
    body = tooth(background(side, side), side * part)
    if corner:
        mask = Image.new('L', (side, side), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, side - 1, side - 1], radius=side * corner, fill=255)
        body.putalpha(mask)
    out = Image.new('RGBA', (full, full), (0, 0, 0, 0))
    out.paste(body, (pad, pad))
    return out.resize((size, size), Image.LANCZOS) if k > 1 else out


def save(image, path):
    if image.mode == 'RGBA' and image.getchannel('A').getextrema()[0] == 255:
        image = image.convert('RGB')
    if path.suffix == '.webp':
        image.save(path, quality=90, method=6)
    else:
        image.save(path, optimize=True)
    print(f'{path.relative_to(ROOT.parent)}: {image.size[0]}×{image.size[1]}, {path.stat().st_size // 1024} КБ')


def main():
    # Сайт, CRM, вкладка браузера (src/lib/logo.ts). В assets кэш на год: поменялась картинка — новый номер в имени
    save(tile(144, .80, .225), PUBLIC / 'logo.png')
    save(tile(400, .80, .225), PUBLIC / 'assets/logo-tile-1.webp')
    save(TOOTH.resize((round(TOOTH.width * 480 / TOOTH.height), 480), Image.LANCZOS), PUBLIC / 'assets/logo-tooth-1.webp')
    # Установка на экран (PWA) и магазины: края обрезает система, поэтому без скругления
    save(tile(192, .76), PUBLIC / 'icon-192.png')
    save(tile(512, .76), PUBLIC / 'icon-512.png')
    save(tile(512, .60), PUBLIC / 'icon-maskable-512.png')
    save(tile(180, .76), PUBLIC / 'apple-touch-icon.png')
    # Уведомление Android: в строке состояния видна только форма — белый силуэт на прозрачном
    shape = Image.new('RGBA', (96, 96), (255, 255, 255, 0))
    small = TOOTH.resize((round(TOOTH.width * 88 / TOOTH.height), 88), Image.LANCZOS).getchannel('A')
    shape.paste((255, 255, 255, 255), ((96 - small.width) // 2, 4), small)
    save(shape, PUBLIC / 'badge-96.png')
    # Приложение Android
    for name, size in {'ldpi': 36, 'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}.items():
        folder = ANDROID / f'mipmap-{name}'
        save(tile(size, .78, .20, .04), folder / 'ic_launcher.png')
        save(tile(size, .68, .5), folder / 'ic_launcher_round.png')
        save(background(size, size), folder / 'ic_launcher_background.png')
        save(tooth(Image.new('RGBA', (size * 4, size * 4), (0, 0, 0, 0)), size * 4 * .66).resize((size, size), Image.LANCZOS),
             folder / 'ic_launcher_foreground.png')
    for path in sorted(ANDROID.glob('drawable*/splash.png')):
        w, h = Image.open(path).size
        save(tooth(background(w, h), min(w, h) * .42), path)
    # iPhone: значок без прозрачности — иначе App Store не примет
    save(tile(1024, .76), IOS / 'AppIcon.appiconset/AppIcon-512@2x.png')
    for path in sorted((IOS / 'Splash.imageset').glob('*.png')):
        w, h = Image.open(path).size
        save(tooth(background(w, h), min(w, h) * .20), path)
    # Telegram-бот, Instagram, WhatsApp: квадрат, приложение само обрежет в круг (docs/brand бэкенда, лежит рядом)
    if BRAND.exists():
        save(tile(512, .66), BRAND / 'bot-photo-512.png')
        save(tile(1024, .66), BRAND / 'logo-1024.png')


if __name__ == '__main__':
    main()
