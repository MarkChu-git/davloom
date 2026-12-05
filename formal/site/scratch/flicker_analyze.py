import sys,glob
from PIL import Image
mode=sys.argv[1]
red=blank=0
for f in sorted(glob.glob(f"frames-{mode}/*.png")):
    im=Image.open(f).convert("RGB"); px=im.getpixel((100,100))
    if px[0]>200 and px[1]<60: red+=1
    elif px[0]>240 and px[1]>240 and px[2]>240: blank+=1
print(mode,"red frames",red,"blank(white) frames",blank)
