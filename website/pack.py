"""Make a portable single-file presentation with locally licensed fonts."""
from pathlib import Path
from base64 import b64encode
root = Path(__file__).resolve().parent
page = (root/'index.html').read_text(encoding='utf8')
css = (root/'style.css').read_text()
js = (root/'story.js').read_text(encoding='utf8')
page = page.replace('<link rel="stylesheet" href="style.css" />', '<style>'+css+'</style>')
page = page.replace('<script defer src="story.js"></script>', '')
page = page.replace('</body>', '<script>'+js+'</script></body>')
for asset in (root/'assets').iterdir():
    if asset.suffix in ('.ttf', '.svg'):
        mime = 'font/ttf' if asset.suffix == '.ttf' else 'image/svg+xml'
        page = page.replace('assets/'+asset.name, 'data:'+mime+';base64,'+b64encode(asset.read_bytes()).decode())
license_text = (root/'assets/LICENSE_FONT').read_text()
page = page.replace('</head>', '<!-- '+license_text+' -->\n</head>')
assert 'assets/' not in page
(root/'BeMe.html').write_text(page, encoding='utf8')
