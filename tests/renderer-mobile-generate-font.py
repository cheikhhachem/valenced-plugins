"""Regenerate bundled 64px, 4-bit coverage atlas from DejaVu Sans Bold.
Run from repository root; requires Pillow and the system DejaVu font.
"""
import json, re
from PIL import Image, ImageDraw, ImageFont
p='plugins/vermillion.name-animation/js/renderer-mobile-font.js'
s=open(p,encoding='utf-8').read()
old=json.loads(re.search(r'export const glyphs = (.*?);\n',s).group(1))
forms=re.search(r'export const arabicForms = (.*?);',s).group(1)
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',52*4)
out={}
for key,(width,_) in old.items():
    # Preserve the bundled 64px cell widths so regeneration is idempotent.
    im=Image.new('L',(width*4,64*4))
    ImageDraw.Draw(im).text((0,0),chr(int(key)),font=font,fill=255,stroke_width=0)
    im=im.resize((width,64),Image.Resampling.LANCZOS)
    out[key]=[width, ''.join(format((v*15+127)//255,'x') for v in im.getdata())]
with open(p,'w',encoding='utf-8') as f:
    f.write('// DejaVu Sans Bold: 64px raster, 4-bit coverage, 4x supersampled. See renderer-mobile-font-license.txt.\n')
    f.write('export const glyphs = '+json.dumps(out,separators=(',',':'))+';\n')
    f.write('export const arabicForms = '+forms+';\n')
