"""Draws the invented shop names into assets/tex/shopnames.png.
Needs fonttools and brotli, and a folder holding the @fontsource packages named below, unpacked: python signs.py FOLDER"""
import os, sys
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont
F=sys.argv[1].rstrip('/')+'/'; fonts={}
for f,w in (('playfair-display',700),('lobster',400),('montserrat',700),('abril-fatface',400),('pacifico',400),('oswald',500),('cinzel',700),('josefin-sans',700)):
    p=f'{F}{f}/package/files/{f}-latin-{w}-normal.woff2'
    t=TTFont(p); t.flavor=None; o=f'{F}{f}.ttf'; t.save(o); fonts[f]=o
names="""Riverhouse|Tyne & Thread|The Copper Pan|Marlowe|NORTHBANK|Finch & Daughters|Blackbird Coffee|HALCYON|Juniper Lane|Bramble|ORIN|The Paper Mill|Saltmarsh|Willow & Pine|KESTREL|Little Lanterns|Harbour Books|Vesper|The Green Fig|COALHOUSE|Ada's Bakery|Lindqvist|Moss|Rook & Raven|THREE SPIRES|Pepperpot|Otterburn Optical|The Corner Table|Solstice|Wren|MASON STREET|Honeycomb|Quill|Ember Kitchen|Fable Toys|STAITHES|Clementine|The Tide Room|Larkspur Flowers|Oak & Anvil|MERIDIAN|Pocket Records|Sable|The Tailor's Son|Inkwell|Fernway Travel|GRANARY|Cobbler's Yard|Nightjar|Peony|The Lantern Bar|Birch & Co|ELEMENT|Dovecote|Sundial Watches|Tansy|Pudding Row|Forge Fitness|LUMEN|The Reading Room|Magpie Vintage|Barley|Coppergate|Stitch & Bobbin""".split('|')
assert len(names)==64
im=Image.new('L',(2048,1024),0); d=ImageDraw.Draw(im); L=list(fonts)
for i,n in enumerate(names):
    f=L[2] if n.isupper() and i%2 else L[5] if n.isupper() else L[(i*5+i//7)%8]; s=52
    while True:
        ft=ImageFont.truetype(fonts[f],s); b=d.textbbox((0,0),n,font=ft)
        if b[2]-b[0]<480 and b[3]-b[1]<50: break
        s-=1
    x,y=(i%4)*512,(i//4)*64; d.text((x+256-(b[0]+b[2])/2,y+32-(b[1]+b[3])/2),n,font=ft,fill=255)
im.save(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../assets/tex/shopnames.png'))
