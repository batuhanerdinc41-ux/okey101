# iPhone uygulama simgesi (1024, saydamlıksız) ve açılış görseli logo.webp'den üretilir.
# Çalıştırma: python3 scripts/make-ios-icons.py
import os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
ASSETS = os.path.join(HERE, '..', 'ios', 'App', 'App', 'Assets.xcassets')
BG = (11, 29, 58)  # #0b1d3a, Android ile aynı

logo = Image.open(os.path.join(ROOT, 'logo.webp')).convert('RGBA')
logo = logo.crop(logo.getbbox())

def on_bg(size, frac):
    base = Image.new('RGBA', (size, size), BG + (255,))
    w = int(size * frac)
    h = int(logo.size[1] * w / logo.size[0])
    if h > w:
        h = int(size * frac); w = int(logo.size[0] * h / logo.size[1])
    inner = logo.resize((w, h), Image.LANCZOS)
    base.alpha_composite(inner, ((size - w) // 2, (size - h) // 2))
    return base.convert('RGB')  # App Store simgesinde saydamlık olmamalı

on_bg(1024, 0.92).save(os.path.join(ASSETS, 'AppIcon.appiconset', 'AppIcon-512@2x.png'))
splash = on_bg(2732, 0.22)
for n in ('splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'):
    splash.save(os.path.join(ASSETS, 'Splash.imageset', n))
print('iOS simgesi ve açılış görseli hazır')
