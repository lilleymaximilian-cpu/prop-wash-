"""Put test pictures side by side: grid.py out.png columns width name name..."""
import sys; from PIL import Image, ImageDraw
o,c,w,l=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4:]; im=[Image.open(f'test-results/{n}.png').convert('RGB') for n in l]; h=int(im[0].height*w/im[0].width); s=Image.new('RGB',(w*c,h*-(-len(l)//c)))
for i,m in enumerate(im): s.paste(m.resize((w,h)),(i%c*w,i//c*h)); ImageDraw.Draw(s).text((i%c*w+8,i//c*h+4),l[i],fill='red')
s.save('test-results/'+o)
