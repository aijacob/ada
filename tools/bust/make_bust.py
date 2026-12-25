"""Build ADA's bust mesh from the MakeHuman base mesh (CC0).

The base mesh and its targets are released under CC0 by the MakeHuman project
(https://github.com/makehumancommunity/makehuman). This script:
  1. applies the young female / young male macro targets (ideal proportions),
  2. lowers the arms from the A-pose to hang naturally,
  3. smooths the eyes, nose and mouth away into a mannequin face,
  4. moves it into figure space and keeps the upper body,
  5. writes web/src/figure/bust-data.ts (positions for both builds plus triangles).

Usage:
  git clone --depth 1 --filter=blob:none --sparse https://github.com/makehumancommunity/makehuman.git mh
  (cd mh && git sparse-checkout set makehuman/data/3dobjs makehuman/data/targets/macrodetails makehuman/data/targets/breast)
  MH_DATA=mh/makehuman/data python3 tools/bust/make_bust.py
Requires numpy and scipy.
"""
import numpy as np, os, sys, json, base64
MH=os.environ.get('MH_DATA') or sys.exit('Set MH_DATA to the makehuman/data folder of a MakeHuman checkout')
def load_obj():
    V=[];F=[];G=[];g=None;groups={}
    for line in open(MH+'/3dobjs/base.obj'):
        if line.startswith('v '): V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('g '): g=line.split()[1]
        elif line.startswith('f '):
            idx=[int(t.split('/')[0])-1 for t in line.split()[1:]]
            groups.setdefault(g,[]).append(idx)
    return np.array(V),groups
def target(name):
    d={}
    for line in open(MH+'/targets/'+name):
        if line[0]=='#' or not line.strip(): continue
        a=line.split(); d[int(a[0])]=[float(x) for x in a[1:4]]
    return d
def apply(V,name,w):
    for i,dv in target(name).items(): V[i]+=w*np.array(dv)
def build(gender):
    V,groups=load_obj(); V=V.copy()
    g=gender
    apply(V,f'macrodetails/universal-{g}-young-averagemuscle-averageweight.target',1.0)
    for e in ['african','asian','caucasian']: apply(V,f'macrodetails/{e}-{g}-young.target',1/3)
    apply(V,f'macrodetails/proportions/{g}-young-averagemuscle-averageweight-idealproportions.target',1.0)
    if g=='female': apply(V,'breast/female-young-averagemuscle-averageweight-maxcup-averagefirmness.target',0.3)
    return V,groups
def joint(V,groups,name):
    idx=sorted({i for f in groups['joint-'+name] for i in f}); return V[idx].mean(0)
import numpy as np
from collections import defaultdict

def tris(F):
    T=[]
    for f in F:
        T.append([f[0],f[1],f[2]])
        if len(f)==4: T.append([f[0],f[2],f[3]])
    return np.array(T)

def neighbors(F,n):
    nb=[set() for _ in range(n)]
    for f in F:
        for i in range(len(f)):
            a,b=f[i],f[(i+1)%len(f)]; nb[a].add(b); nb[b].add(a)
    return [np.array(sorted(s)) for s in nb]

def smoothstep(a,b,x):
    t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)

def rot_z(p, piv, ang):
    c,s=np.cos(ang),np.sin(ang); q=p-piv
    return piv+np.stack([q[:,0]*c-q[:,1]*s, q[:,0]*s+q[:,1]*c, q[:,2]],1)

def lower_arms(V,G,angle_deg):
    V=V.copy()
    for side,sg in (('l',1),('r',-1)):
        S=joint(V,G,f'{side}-shoulder'); E=joint(V,G,f'{side}-elbow')
        a=(E-S); L=np.linalg.norm(a); a/=L
        q=V-S; t=q@a; perp=np.linalg.norm(q-np.outer(t,a),axis=1)
        lim=0.95+0.3*np.maximum(0,t-1.4)
        w=smoothstep(-0.32,0.42,t)*(1-smoothstep(lim-0.33,lim,perp))*(V[:,0]*sg>0.6)
        ang=-sg*np.radians(angle_deg)
        R=rot_z(V,S,ang)
        V=V+(R-V)*w[:,None]
    return V

def faceless(V,body,G):
    """Mannequin face: in a head-centred spherical frame, the radius over the eyes, nose and
    mouth is re-interpolated (thin-plate spline) from the cheeks, forehead and chin around it."""
    from scipy.interpolate import RBFInterpolator
    h=joint(V,G,'head')
    c=np.array([0.0,h[1]+0.05,h[2]-0.1])
    q=V-c
    th=np.degrees(np.arctan2(q[:,0],q[:,2])); ph=np.degrees(np.arctan2(q[:,1],np.hypot(q[:,0],q[:,2])))
    r=np.linalg.norm(q,axis=1)
    inhead=(V[:,1]>h[1]-0.75)&(q[:,2]>-0.2)
    d=np.hypot(th/42.0,(ph+1.0)/37.0)
    used=np.zeros(len(V),bool); used[np.unique(np.concatenate([np.array(f) for f in body]))]=True
    ring=inhead&used&(d>1.02)&(d<1.8)&(np.abs(th)<75)
    # only the outer skin: drop anything well inside the local maximum radius (mouth, throat)
    from scipy.spatial import cKDTree
    idx=np.where(ring)[0]; pts=np.stack([th[idx],ph[idx]],1); tree=cKDTree(pts)
    keep=np.array([r[i]>=0.94*r[idx[tree.query_ball_point(p,6.0)]].max() for i,p in zip(idx,pts)])
    ring=np.zeros(len(V),bool); ring[idx[keep]]=True
    rbf=RBFInterpolator(np.stack([th[ring],ph[ring]],1),r[ring],kernel='thin_plate_spline',smoothing=6.0)
    target=inhead&used&(d<1.02)
    rt=rbf(np.stack([th[target],ph[target]],1))
    w=np.zeros(len(V)); w[target]=1-smoothstep(0.86,1.02,d[target])
    # then model a mannequin's face back on: quiet from the front, a real profile from the side
    t,p=th[target],ph[target]
    g=lambda x,s: np.exp(-(x/s)**2)
    rise=smoothstep(0.0,1.0,(11.0-p)/13.0)                 # bridge to tip
    under=1-smoothstep(1.0,13.0,-p)                     # and back in below it
    rt=(rt
        -0.050*g(t,34)*g(p+20,13)                       # the lower face is flatter than the filled-in dome
        +0.074*rise*under*g(t,7.5+2.5*np.clip((8.0-p)/14.0,0,1))
        -0.016*g(t,11)*g(p-11,4)                        # the dip at the top of the nose
        -0.022*(g(t-18,10)+g(t+18,10))*g(p-6,8)          # eye sockets
        +0.016*g(t,27)*g(p-16,5)                        # brow
        +0.020*g(t,13)*(g(p+17.5,3.2)+0.9*g(p+23.5,3.2))  # lips
        -0.012*g(t,15)*g(p+29,3.5))
    newr=r.copy(); newr[target]=rt
    blend=r+(newr-r)*w
    X=V.copy()
    X[target]=c+q[target]/r[target,None]*blend[target,None]
    return X,w


ARM_ANGLE = 28.0      # degrees the arms are lowered from the A-pose
HEAD_H = 0.8          # crown-to-chin height in figure units
CHIN_Y = 0.12         # where the chin sits in figure units
CUT_Y = -1.5          # keep everything above this (figure units): the hands stay out of frame

def outer_chin(V, G):
    h = joint(V, G, 'head')
    sel = (np.abs(V[:, 0]) < 0.06) & (V[:, 2] > h[2] + 0.2) & (V[:, 1] < h[1]) & (V[:, 1] > h[1] - 0.9)
    return V[sel, 1].min()

def prepared(gender):
    V, G = build(gender)
    body = G['body']
    V = lower_arms(V, G, ARM_ANGLE)
    V, _ = faceless(V, body, G)
    crown = V[np.unique(np.concatenate([np.array(f) for f in body])), 1].max()
    chin = outer_chin(V, G)
    neck = joint(V, G, 'neck')
    s = HEAD_H / (crown - chin)
    X = (V - np.array([0.0, chin, neck[2]])) * s + np.array([0.0, CHIN_Y, 0.0])
    marks = {k: ((joint(V, G, k) - np.array([0.0, chin, neck[2]])) * s + np.array([0.0, CHIN_Y, 0.0])).round(4).tolist()
             for k in ['head', 'neck', 'l-clavicle', 'l-shoulder', 'l-elbow', 'spine-1', 'spine-2', 'spine-3']}
    return X, body, marks

def main():
    F, body, mf = prepared('female')
    M, _, mm = prepared('male')
    T = tris(body)
    # drop the inside of the mouth and eyes that the faceless step folded onto the skin,
    # and everything below the cut
    keep = (np.minimum(F[T, 1].min(1), M[T, 1].min(1)) > CUT_Y)
    # faces whose normal points into the head after smoothing are inner folds
    h = np.array(mf['head'])
    P = F[T]; n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); cen = P.mean(1)
    inhead = (cen[:, 1] > mf['neck'][1] + 0.05) & (cen[:, 2] > 0.02)
    inward = inhead & ((n * (cen - (h + np.array([0, 0.02, -0.04])))).sum(1) <= 0)
    keep &= ~inward
    T = T[keep]
    used = np.unique(T)
    remap = -np.ones(len(F), int); remap[used] = np.arange(len(used))
    T = remap[T]
    F = F[used].astype(np.float32); M = M[used].astype(np.float32)
    idx = T.astype(np.uint16 if len(used) < 65536 else np.uint32)
    b64 = lambda a: base64.b64encode(a.tobytes()).decode()
    out = os.path.join(os.path.dirname(__file__), '..', '..', 'web', 'src', 'figure', 'bust-data.ts')
    with open(out, 'w') as f:
        f.write('/* Generated by tools/bust/make_bust.py from the MakeHuman base mesh (CC0). Do not edit. */\n')
        f.write(f'export const BUST_VERTS = {len(used)};\n')
        f.write(f'export const BUST_TRIS = {len(T)};\n')
        f.write(f'export const BUST_MARKS = {json.dumps({"female": mf, "male": mm})};\n')
        f.write(f'export const BUST_FEMALE = "{b64(F)}";\n')
        f.write(f'export const BUST_MALE = "{b64(M)}";\n')
        f.write(f'export const BUST_INDEX = "{b64(idx)}";\n')
    print(len(used), 'vertices,', len(T), 'triangles ->', os.path.normpath(out))
    print(json.dumps(mf))

if __name__ == '__main__':
    main()
