"""Sunucusuz, botlara karşı tek dosyalık sürümü üretir: python3 build.py"""
import re, pathlib
here = pathlib.Path(__file__).parent
read = lambda n: (here / n).read_text(encoding='utf-8')
html = read('index.html')
app = html.split('<!--APP-->')[1].split('<!--/APP-->')[0]
font = re.search(r'<link rel="stylesheet" href="https://fonts[^>]+>', html).group(0)
out = ('<title>101 Okey</title>\n'
       '<meta name="claude:search" content="Turkish 101 Okey (Yüzbir) tile game. Play against three bots on a phone: arrange tiles on the rack, open with melds or pairs, and lowest penalty score wins.">\n'
       + font + '\n<style>\n' + read('style.css') + '</style>\n' + app
       + '<script>window.OFFLINE_ONLY = true;</script>\n'
       + ''.join(f'<script>\n{read(n)}</script>\n' for n in ['engine.js', 'bot.js', 'room.js', 'profile.js', 'app.js']))
(here / 'okey101-deneme.html').write_text(out, encoding='utf-8')
print(len(out), 'bayt')
