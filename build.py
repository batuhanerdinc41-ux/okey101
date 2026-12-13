import pathlib

root = pathlib.Path(__file__).parent
html = (root / 'index.html').read_text(encoding='utf-8')
css = (root / 'style.css').read_text(encoding='utf-8')
parts = []
for js in ['engine.js', 'bot.js', 'room.js', 'app.js']:
    parts.append((root / js).read_text(encoding='utf-8'))

out = html.replace('<link rel="stylesheet" href="style.css">', f'<style>{css}</style>')
script_block = '<script>window.OFFLINE_ONLY = true;</script>\n' + '\n'.join(f'<script>{p}</script>' for p in parts)
out = out.replace('<script src="engine.js"></script>\n<script src="bot.js"></script>\n<script src="room.js"></script>\n<script src="app.js"></script>', script_block)
(root / 'okey101-offline.html').write_text(out, encoding='utf-8')
print('okey101-offline.html olusturuldu.')
