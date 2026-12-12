"""Render original code-native BeMe vector artwork for launcher and splash."""
from pathlib import Path
import cairosvg

root = Path(__file__).resolve().parent.parent
assets = root / 'app/assets'
face = '''<g stroke="#302E38" stroke-linejoin="round" stroke-linecap="round">
<path d="M300 310 Q275 310 273 340 L255 695 Q254 730 292 730 L704 716 Q743 715 746 676 L757 354 L650 250 Z" fill="#FFF2CE" stroke-width="21"/>
<path d="M650 250 L637 328 Q640 376 757 354 Z" fill="#8792EE" stroke-width="15"/>
<path d="M363 429 Q398 405 430 424 M543 410 Q579 390 610 417" fill="none" stroke-width="16"/>
<ellipse cx="414" cy="498" rx="20" ry="33" fill="#302E38" stroke="none"/>
<ellipse cx="578" cy="484" rx="20" ry="33" fill="#302E38" stroke="none"/>
<path d="M464 571 Q507 623 555 562" fill="none" stroke-width="15"/>
<path d="M337 548 L321 574 M368 544 L350 575 M396 545 L380 572" stroke="#F17B65" stroke-width="13"/>
</g>'''
for name, background, mono in [('icon', '#8792EE', False), ('adaptive-icon', None, False), ('splash-icon', None, False), ('notification-icon', None, True)]:
    artwork = face if not mono else '<path d="M230 200 L660 145 L815 300 L800 790 L200 820 Z" fill="white"/>'
    body = (f'<rect width="1024" height="1024" fill="{background}"/>' if background else '') + artwork
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">{body}</svg>'
    (assets / f'{name}.svg').write_text(svg)
    cairosvg.svg2png(bytestring=svg.encode(), write_to=str(assets / f'{name}.png'), output_width=1024 if not mono else 96, output_height=1024 if not mono else 96)
print('Rendered launcher, adaptive foreground, splash and monochrome notification assets.')
