# Uygulama simgeleri, açılış ekranı ve Play Store görselleri logo.webp'den üretilir.
import os
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
RES = os.path.join(HERE, '..', 'android', 'app', 'src', 'main', 'res')
STORE = os.path.join(HERE, '..', 'store')
BG = (11, 29, 58, 255)  # #0b1d3a

logo = Image.open(os.path.join(ROOT, 'logo.webp')).convert('RGBA')
bbox = logo.getbbox()
logo = logo.crop(bbox)

def fit(img, size):
    return img.resize((size, size), Image.LANCZOS)

def rounded_mask(size, r):
    m = Image.new('L', (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size - 1, size - 1], r, fill=255)
    return m

def legacy(size, round_=False):
    im = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    base = Image.new('RGBA', (size, size), BG)
    inner = fit(logo, int(size * 0.92))
    o = (size - inner.size[0]) // 2
    base.alpha_composite(inner, (o, o))
    mask = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(mask)
    if round_:
        d.ellipse([0, 0, size - 1, size - 1], fill=255)
    else:
        d.rounded_rectangle([0, 0, size - 1, size - 1], int(size * 0.2), fill=255)
    im.paste(base, (0, 0), mask)
    return im

def foreground(size):  # uyarlanabilir simge: 108 birimin ortadaki 72 birimlik daire her telefonda görünür;
    # yuvarlak köşeli logo bu dairenin içine tam sığsın (köşeleri kesilmesin)
    im = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    inner = fit(logo, int(size * 0.52))
    o = (size - inner.size[0]) // 2
    im.alpha_composite(inner, (o, o))
    return im

def splash_icon():  # Android açılış logosu: 288 birimlik alanın ortadaki 192 birimlik dairesine sığar
    im = Image.new('RGBA', (800, 800), (0, 0, 0, 0))
    im.alpha_composite(fit(logo, 400), (200, 200))
    return im

dens = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
for d, k in dens.items():
    folder = os.path.join(RES, 'mipmap-' + d)
    os.makedirs(folder, exist_ok=True)
    legacy(int(48 * k)).save(os.path.join(folder, 'ic_launcher.png'))
    legacy(int(48 * k), True).save(os.path.join(folder, 'ic_launcher_round.png'))
    foreground(int(108 * k)).save(os.path.join(folder, 'ic_launcher_foreground.png'))

os.makedirs(os.path.join(RES, 'drawable-nodpi'), exist_ok=True)
splash_icon().save(os.path.join(RES, 'drawable-nodpi', 'splash_icon.png'), optimize=True)

os.makedirs(STORE, exist_ok=True)
legacy(512).save(os.path.join(STORE, 'play-ikon-512.png'))
# Play Store öne çıkan görsel 1024x500
fg = Image.new('RGBA', (1024, 500), BG)
glow = Image.new('RGBA', (1024, 500), (0, 0, 0, 0))
ImageDraw.Draw(glow).ellipse([262, -80, 762, 580], fill=(255, 110, 20, 80))
fg.alpha_composite(glow.filter(ImageFilter.GaussianBlur(70)))
fg.alpha_composite(fit(logo, 440), (292, 30))
fg.convert('RGB').save(os.path.join(STORE, 'play-one-cikan-1024x500.png'))
print('simgeler, açılış ekranları ve Play görselleri hazır')
