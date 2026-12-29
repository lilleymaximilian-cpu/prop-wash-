"""Group the faults that `FULL=1 npm test` writes out, so each place is listed once."""
import json,re,math
for f,k in (('surface','holes'),('surface','steps'),('head',None)):
    l=json.load(open(f'test-results/{f}.json')); l=l[k] if k else l; G=[]
    for s in l:
        p=[float(v) for v in re.search(r'(-?[\d.]+),(-?[\d.]+)',s).groups()]
        for g in G:
            if math.dist(g[0],p)<35: g[1].append(s); break
        else: G.append((p,[s]))
    print(k or 'headroom',len(G)); [print('  ',len(g),g[0],'|',g[-1]) for _,g in sorted(G,key=lambda g:-len(g[1]))[:50]]
