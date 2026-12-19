# 使い方: python sheet.py 出力 幅 列数 画像...  縮小して並べる
import sys
from PIL import Image
out,w,cols=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); fs=sys.argv[4:]
ims=[Image.open(f).convert('RGB') for f in fs]; h=int(w*max(i.height/i.width for i in ims))
sh=Image.new('RGB',(w*cols,h*((len(ims)+cols-1)//cols)),(60,60,60))
for k,i in enumerate(ims):
    i.thumbnail((w,h)); sh.paste(i,((k%cols)*w,(k//cols)*h))
sh.save(out)
