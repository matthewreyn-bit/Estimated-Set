import json, re, math, random
root="/home/user/ghost-setlist/"
names=[]
for y in (1977,1978):
    for sh in json.load(open(f"{root}public/data/era-{y}.json"))["shows"]:
        v=(sh.get("venue") or "").strip()
        if v and v.upper() not in names: names.append(v.upper())
for v in ["Fillmore West","Fillmore East","Avalon Ballroom","Carousel Ballroom","Capitol Theatre","Academy of Music",
          "Hollywood Palladium","Frost Amphitheatre","Greek Theatre","Kezar Stadium","Shoreline","Oakland Auditorium",
          "Spectrum","Nassau Coliseum","Hampton Coliseum","Alpine Valley","Buckeye Lake","Watkins Glen",
          "Veneta","Englishtown","Sphinx Theatre","Lyceum","Olympia","Tivoli","Bickershaw","Laugardalshöll"]:
    if v.upper() not in names: names.append(v.upper())
random.seed(77)
random.shuffle(names)
cx, cy = 512, 470   # centre of the glow around the flame
out=[]; i=0
# rings of names radiating outward, warm and bright near the fire, dim at the edges
rings=[(300,19,28),(360,17,34),(420,16,40),(485,15,46),(550,14,52),(620,13,58),(690,12,64),(760,11,70)]
for r,size,count in rings:
    t=(r-300)/(750-300)
    op=0.85-0.75*t
    col=["#ffd98a","#ffe2a8","#fbe3c8","#f0dcd8","#d9d8ea","#c2cfe8","#a9bde0","#93abd6"][rings.index((r,size,count))]
    off=random.random()*360
    for k in range(count):
        a=off+k*360/count
        rad=math.radians(a)
        x=cx+r*math.cos(rad); y=cy+r*math.sin(rad)
        if y>690 or x<-40 or x>1064 or y<-30: continue
        n=names[i%len(names)]; i+=1
        d=min(1,max(abs(x-512)/540, (470-y)/470 if y<470 else abs(x-512)/540))
        op=0.95-0.85*d**1.3
        c0=(0xff,0xd9,0x8a); c1=(0x8a,0xa3,0xd0)
        col='#%02x%02x%02x'%tuple(round(a+(b-a)*min(1,d*1.1)) for a,b in zip(c0,c1))
        rot=a if -90<=((a+180)%360-180)<=90 else a+180   # keep text upright-ish
        anchor="start" if rot==a else "end"
        out.append(f'      <text x="{x:.0f}" y="{y:.0f}" font-size="{size}" fill="{col}" opacity="{op:.2f}" text-anchor="{anchor}" transform="rotate({rot:.1f} {x:.0f} {y:.0f})">{n}</text>')
print(len(names), len(out))
p=root+"design/icon.svg"; s=open(p).read()
s=re.sub(r'(    <g id="venues"[^\n]*\n).*?(    </g>\n)',lambda m:m[1].replace(' fill="#fff"','')+"\n".join(out)+"\n"+m[2],s,count=1,flags=re.S)
s=s.replace('<use href="#venues" opacity="0.22"/>','<use href="#venues"/>')
# --- stylized rippled reflection: mirror venues + fire in bands, each nudged sideways
s=re.sub(r'  <!-- reflection of the fire on the water -->\n  <g mask="url\(#refl\)".*?</g>\n','',s,count=1,flags=re.S)
s=re.sub(r'  <!-- and reflected in the water -->\n  <g mask.*?</g>\n','',s,count=1,flags=re.S)
bands=[]; clips=[]; y=716; h=8; j=0
while y<1024:
    clips.append(f'    <clipPath id="b{j}"><rect x="0" y="{y}" width="1024" height="{h+1}"/></clipPath>')
    dx=(6+j*0.9)*(1 if j%2 else -1)
    bands.append(f'    <g clip-path="url(#b{j})" transform="translate({dx:.1f} 0)"><use href="#mirror"/></g>')
    y+=h; h=h*1.12+1; j+=1
s=s.replace('  </defs>','\n'.join(clips)+'\n    <g id="mirror" transform="translate(0 1432) scale(1 -1)"><use href="#venues"/><use href="#fire"/></g>\n  </defs>',1)
ripples=[]
for k in range(6):
    rx=70+k*52; ry=9+k*7; yy=736+k*30
    ripples.append(f'    <ellipse cx="512" cy="{yy}" rx="{rx}" ry="{ry}" opacity="{0.45-0.07*k:.2f}"/>')
refl=('  <!-- the sky, venues and fire reflected in stylized ripples -->\n  <g mask="url(#refl)" opacity="0.8">\n'+'\n'.join(bands)+'\n  </g>\n'
      '  <g fill="none" stroke="#ffd98a" stroke-width="3">\n'+'\n'.join(ripples)+'\n  </g>\n')
s=s.replace('  <!-- star reflections',refl+'  <!-- star reflections',1)
open(p,"w").write(s)
