from PIL import Image, ImageDraw, ImageChops
styles=['gold','chrome','ember','terminal','synthwave','glitch']
sheet=Image.new('RGB',(320*4,130*len(styles)),(15,15,15))
for row,style in enumerate(styles):
    im=Image.open('tests/renderer-mobile-'+style+'.gif')
    assert im.size==(320,106) and im.n_frames==24
    frames=[]
    for i in range(24):
        im.seek(i); frames.append(im.convert('RGB'))
    changed=sum(ImageChops.difference(frames[i],frames[(i+1)%24]).getbbox() is not None for i in range(24))
    assert changed==24
    if style=='terminal':
        # Actual typed reveal, not just a green palette on fully visible text.
        def bright_right(frame):
            return sum(max(frame.getpixel((x,y)))>140 for y in range(20,70) for x in range(160,300))
        assert bright_right(frames[0]) < bright_right(frames[16]) // 4
    for col,i in enumerate((0,6,12,18)):
        sheet.paste(frames[i],(320*col,130*row))
        ImageDraw.Draw(sheet).text((320*col+5,130*row+108),f'{style} frame {i}',fill='white')
    print(style, 'decoded',len(frames),'changed transitions',changed)
sheet.save('tests/renderer-mobile-contact.png')
