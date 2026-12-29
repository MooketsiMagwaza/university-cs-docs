from fractions import Fraction as F
from functools import cache
import os
from manim import Scene, Text, VGroup, Line, Dot, Polygon, Arrow, config
import numpy as np

# The colours follow app/styles/tokens.css: the surface, three accents, the text, then the axis, grid and rule lines.
BG, B, G, Y, W, AXIS, GRID, RULE = {
    "light": ("#fbf5e9", "#4760a8", "#357a69", "#b4523f", "#273047", "#8d8f9b", "#ddd3bf", "#30364d"),
    "dark": ("#191919", "#9fb6ea", "#8cc2b6", "#f0b49f", "#ebebeb", "#757575", "#343434", "#757575"),
}[os.environ.get("CLIP_THEME", "light")]
config.background_color = BG
array = np.array
I = np.eye(2, dtype=int)
u, v = array([1, 1]), array([1, -1])
P = np.column_stack((u, v))
D = np.diag([3, 1])
A = array([[2, 1], [1, 2]])
b = array([4, 2])
counts = P.T @ b // 2
a, d = array([-2, 1]), array([3, 2])
w = a + d
S = array([[1, 1], [0, 1]])
H = np.diag([2, 1])
J = 2 * I
K = J + array([[0, 1], [0, 0]])
L = array([[2, -1], [1, 1]])
M = array([[2, 1], [1, 3]])
N = np.column_stack((M[:, 0], 2 * M[:, 0]))
q = array([1, 2])
p = u * (u @ b // (u @ u))
r = b - p
rows = np.column_stack((M, [7, 6]))
elim = rows.copy()
elim[1] = 2 * rows[1] - rows[0]
sol = array([3, 1])
zero = array([0, 0])
plane = array([[-1, -1], [1, 0], [0, 1]])


def det(m):
    return m[0, 0]*m[1, 1] - m[1, 0]*m[0, 1]


def check():
    power = array([[5,4],[1,2]])
    for n in range(5):
        assert tuple(np.linalg.matrix_power(power,n) @ [5,0])==tuple(6**n*array([4,1])+v)
    assert tuple(M @ sol)==(7,6) and det(M)==5
    assert tuple(S @ [2,2])==(4,2) and tuple(P @ [3,1])==(4,2)
    assert det(S)==1 and det(P)==-2 and det(I)==1
    assert tuple(H @ S @ u)==(4,1) and tuple(S @ H @ u)==(3,1)
    assert tuple(A @ v)==tuple(v) and tuple(A @ u)==tuple(3*u)
    assert tuple(A @ sol)==(7,5)
    assert tuple(A @ [1,-1])==(1,-1) and tuple(np.outer(u,u) @ v)==(0,0)
    assert (3,2)==tuple(array([2,1])-[-1,-1])==tuple(array([1,3])-[-2,1])
    assert array([3,2]) @ [3,2]==13==array([-2,3]) @ [-2,3]
    assert det(np.column_stack((u,2*u)))==0 and det(np.column_stack((u,v)))==-2
    assert tuple(I[0] @ array([[2,0,-2],[0,2,0]]))==(2,0,-2)
    assert tuple(np.outer(u,u) @ [1,0])==(1,1)
    assert tuple(array([[1,0,1],[0,1,1]]) @ [1,1,-1])==(0,0, )
    for n in range(6):
        assert tuple(np.linalg.matrix_power(A+I,n) @ [5,1])==tuple(3*4**n*u+2*2**n*v)
    assert np.array_equal(counts, [3, 1]) and np.array_equal(P @ counts, b)
    assert tuple(w) == (1, 3) and tuple(-d * F(1, 2)) == (F(-3, 2), -1)
    assert det(np.column_stack((u, 2*u))) == 0 and det(np.column_stack((u, b))) != 0
    assert tuple(np.column_stack((a, d, w)) @ [1, 1, -1]) == (0, 0)
    assert (zero[1] - zero[0]) != 1
    assert list(plane.sum(axis=0)) == [0, 0] and det(plane[1:]) == 1
    assert np.array_equal(np.ones((2, 2), int), np.outer(u, u))
    assert tuple(p) == (3, 3) and tuple(r) == (1, -1) and r @ u == 0
    assert tuple(H @ S @ q) == (6, 2) and tuple(S @ H @ q) == (4, 2)
    assert np.array_equal(A @ P, P @ D) and tuple(A[:, 0]) == (2, 1)
    for m in (J, K):
        assert m.trace() == 4 and det(m) == 4 and det(m - 2*I) == 0
    assert not (J-2*I).any() and (K-2*I).any()
    assert tuple(D @ counts) == (9, 1) and tuple(P @ D @ counts) == tuple(A @ b) == (10, 8)
    assert all(tuple(t[:, :2] @ sol) == tuple(t[:, 2]) for t in (rows, elim))
    assert det(M) == 5 and det(N) == 0
    assert np.array_equal((2*I-S) @ S, I) and tuple(L @ q) == (0, 3)


def fmt(x):
    return str(x).replace("-", "−")


def pair(x):
    return "(" + ", ".join(map(fmt, x)) + ")"


@cache
def label(s, color=W):
    t = Text(s, font="Noto Sans", font_size=43, color=color)
    if t.width > 5.6:
        t.scale_to_fit_width(5.6)
    return t


def matrix(m):
    group = VGroup()
    for i, row in enumerate(m):
        for j, x in enumerate(row):
            t = label(fmt(x), [B, G, Y][j]).copy()
            group.add(t.move_to([1.12*j, -0.78*i, 0]))
    for side in (-1, 1):
        x = -.62 if side < 0 else (len(m[0])-1)*1.12+.62
        top, bottom = .43, -.78*(len(m)-1)-.43
        group.add(Line([x, bottom, 0], [x, top, 0], color=W))
        for y in (top, bottom):
            group.add(Line([x, y, 0], [x-.15*side, y, 0], color=W))
    return group.center()


class Walk(Scene):
    def draw(self, name, stage, t):
        scale = .83
        centre = array([1., 1.])
        basis = I
        arrows = []
        points = []
        lines = []
        panel = []
        area = None
        title = ""
        k = stage
        if name == "ax-b":
            start = min(k, 3)*u
            step = u if k < 3 else v
            end = start + t*step
            arrows = [(i*u, (i+1)*u, B) for i in range(min(k, 3))]
            if k <= 3:
                arrows.append((start, end, B if k < 3 else G))
            else:
                end = P @ counts
                arrows.append((start, end, G))
            title = "Count the moves"
            destination = min(k+1,3)*u + (v if k>=3 else zero)
            panel = [P, (f"{min(k+1,3)} × {pair(u)}", B),
                     (pair(v), G) if k == 3 else ("Right" if k != 5 else "Up") + "  " + fmt(destination[int(k==5)]),
                     (pair(destination), Y)]
            if k >= 4:
                axis = array([b[0], 0])
                lines = [(zero, axis*t, Y)] if k == 4 else [(zero, axis, Y), (axis, axis+t*(b-axis), Y)]
        elif name in ("vector-operations", "homogeneous-loop"):
            centre = array([-.6, .65])
            scale = .62
            arrows = [(zero, a, B)]
            if name == "vector-operations":
                start = a*t if k == 0 else a
                factor = [1, 1-2*t, -1+t/2, -.5+1.5*t, 1][k]
                arrows.append((start, start+factor*d, G))
                title = ["Slide", "Reverse", "Halve", "Restore", "Add"][k]
                part = [d, -d, -d*F(1, 2), d, d][k]
                panel = [(pair(a), B), (pair(part), G), ("Tip " + pair(w if k not in (1,2) else a+part), Y)]
                if k == 4:
                    arrows.append((zero, t*w, Y))
            else:
                title = ["Take 𝑢", "Add 𝑣", "Compare 𝑤", "Reverse 𝑤", "Return"][k]
                arrows[0] = (zero, a*t if not k else a, B)
                if k:
                    arrows.append((a, a+d*(t if k==1 else 1), G))
                if k >= 2:
                    arrows.append((w*([0,0,0,t,1][k]), w*(t if k==2 else 1-t if k==3 else 0), Y))
                panel = [("𝑢 = "+pair(a), B), ("𝑣 = "+pair(d), G), ("𝑤 = "+pair(w), Y), "𝑢 + 𝑣 − 𝑤 = 0" if k==4 else "𝑤 = 𝑢 + 𝑣"]
        elif name in ("coordinates", "consistency-span"):
            centre = array([1.5, 1.5])
            points = [(b, Y)]
            if name == "coordinates":
                title = ["Usual axes", "Turn the axes", "Count along 𝑢", "Add 𝑣"][k]
                basis = I if not k else np.column_stack((u,-v))
                if k == 1:
                    basis = I + t*(basis-I)
                if not k:
                    corner = b * I[0]
                    arrows = [(zero, corner, B), (corner, corner+t*(b-corner), G)]
                else:
                    c = [0, 1, 1+2*t, 3][k]
                    if k == 1:
                        arrows = [(zero,basis[:,0],B),(zero,-basis[:,1],G)]
                    else:
                        arrows = [(i*u, (i+min(1,c-i))*u, B) for i in range(3) if i<c]
                        arrows.append((3*u,3*u+t*v,G) if k==3 else (zero,v,G))
                panel = [("Target "+pair(b), Y), I if not k else P, "Counts "+pair(b if not k else counts) if k!=1 else "New columns"]
            else:
                title = ["Sweep the line", "Same line", "Change column", "Reach the dot"][k]
                col = [u, 2*u, (1-t)*2*u+t*v, v][k]
                lines = [(-6*u, 7*u, B)]
                arrows = [(zero, (-2+6*t)*u if not k else u if k<3 else (1+2*t)*u, B)]
                if k:
                    arrows.append((zero, col, G) if k<3 else ((1+2*t)*u*t, (1+2*t)*u*t+v, G))
                last = np.column_stack((u, 2*u if k<2 else v, b))
                last[1] -= last[0]
                panel = [("Target "+pair(b), Y), "Last row", last[1:], "Miss" if k<2 else "Reach"]
        elif name == "subspaces":
            shift = [0,t,1,1][k]
            point = array([2, 2+shift]) * (1-t if k==2 else 0 if k==3 else 1)
            lines = [(-6*u+[0,shift], 6*u+[0,shift], B)]
            points = [(point,Y)]
            title = ["Through zero","Shift up","Multiply by 0","Off the line"][k]
            panel = [("𝑦 = 𝑥" if not k else "𝑦 = 𝑥 + 1",B), (pair(np.rint(point).astype(int)),Y), "0 ≠ 0 + 1" if k==3 else ""]
        elif name == "projection":
            centre = array([1.7,1.6])
            lines = [(-5*u, 7*u, W)]
            arrows = [(zero,b,B)]
            if k:
                lines.append((b,b-r*(t if k==1 else 1),G))
            if k>=2:
                arrows.append((zero,p*(t if k==2 else 1),Y))
            if k>=3:
                arrows.append((p,p+t*r,G))
                lines.extend([(p-.32*u,p-.32*u+.32*r,W),(p-.32*u+.32*r,p+.32*r,W)])
            title = ["Start","Drop to 𝑦 = 𝑥","Projection","Remainder"][k]
            panel = [(pair(b),B), "𝑦 = 𝑥", ("𝑝 = "+pair(p),Y) if k>=2 else "", (pair(r)+" ⟂ "+pair(u),G) if k>=3 else ""]
        else:
            return self.maps(name,k,t)

        return self.finish(name,k,t,title,panel,centre,scale,basis,arrows,lines,points,area)


    def maps(self,name,k,t):
        centre = array([0.,0.])
        scale = .86
        arrows, lines, points = [], [], []
        basis, area = I, None
        if name == "free-variables":
            # Orthographic view along a direction oblique to the normal.
            view = array([[.8,-.8,0],[-.3,-.3,1.]])
            basis = view @ plane
            yz = [array([0,0]),array([2,0]),array([2,2]),array([0,2]),array([1,1])]
            pos = yz[k]+t*(yz[k+1]-yz[k])
            area = basis @ array([[-3,3,3,-3],[-3,-3,3,3]])
            for axis in view.T:
                lines.append((-4*axis,4*axis,W))
            arrows = [(zero,basis[:,0]*pos[0],B),(basis[:,0]*pos[0],basis@pos,G)]
            points = [(basis@pos,Y)]
            title = ["Vary 𝑦","Vary 𝑧","Return 𝑦","Use both"][k]
            panel = ["𝑥 + 𝑦 + 𝑧 = 0", (plane @ np.rint(pos).astype(int))[:,None],("𝑦  "+pair(plane[:,0]),B),("𝑧  "+pair(plane[:,1]),G)]
            scale = .57
        elif name == "row-reduction":
            centre = sol
            table = [rows,elim, np.vstack((5*elim[0]-elim[1],elim[1])), np.column_stack((I,sol))]
            current = table[k]+t*(table[k+1]-table[k])
            for row,color in zip(current,[B,G]):
                delta = array([-row[1], row[0]])
                delta = 8*delta/np.linalg.norm(delta)
                lines.append((sol-delta,sol+delta,color))
            points = [(sol,Y)]
            title = ["2𝑅₂ − 𝑅₁ → 𝑅₂","5𝑅₁ − 𝑅₂ → 𝑅₁","Divide each row"][k]
            panel = [table[k] if t==0 else table[k+1] if t==1 else "Eliminate",("Crossing",W),(pair(sol),Y)]
        elif name == "kernel-range":
            basis = I+t*(np.outer(u,u)-I) if not k else np.outer(u,u)
            scale = .74
            lines = [(-5*u,5*u,Y)]
            for j in range(-2,3):
                shift = j*u/2
                if k == 0:
                    lines.append((basis@(shift-2*v),basis@(shift+2*v),B))
                points.append((basis@shift,G))
            title = ["Fold the grid","Sum zero","Sum one","Sum two"][k]
            panel = ["𝑠 = 𝑥 + 𝑦","𝑇 = (𝑠, 𝑠)",("𝑠 = "+fmt(k-1),B) if k else np.outer(u,u), (pair((k-1)*u),Y) if k else ""]
            if k:
                offset = (k-1)*u/2
                for h in range(-2,3):
                    points.append(((1-t)*(offset+h*v)+t*(k-1)*u,Y))

        elif name == "diagonalisation":
            path = [b,counts,D@counts,P@D@counts]
            title = ["Diagonal counts","Scale counts","Usual axes","Direct check"][k]
            m = [P/2,D,P,A][k]
            change = I+t*(m-I)
            centre = array([4.5,4])
            scale = .44
            arrows = [(zero,change@path[k if k<3 else 0],Y)]
            if k==3:
                arrows.insert(0,(zero,path[-1],B))
            panel = [["𝑃⁻¹","𝐷","𝑃","𝐴"][k],m if k else P, "÷ 2" if not k else "",pair(path[k if k<3 else 0]),("→ "+pair(path[min(k+1,3)]),Y)]
        elif name in ("repeated-roots","eigenvectors"):
            repeat = name=="repeated-roots"
            m = (J if k<2 else K) if repeat else A
            title = (["Double both","Two directions","Add a shear","One direction"] if repeat else ["Two diagonals","Stretch","Keep length","Watch the tilt"])[k]
            basis = (I+t*(J-I) if k==0 else J if k==1 else J+t*(K-J) if k==2 else K) if repeat else I+(t if k==1 else int(k>1))*(A-I)
            for i,x in enumerate(I if repeat else [u,v,I[0]]):
                change = basis if repeat or i==0 else I+t*(A-I) if i==2 else I
                if not repeat and k == 2 and i == 1:
                    start = zero
                    arrows.append((start,start+x,G))
                    continue
                if i<2 or k==3:
                    arrows.append((zero,change@x,[B,G,Y][i]))
            panel = [m, "λ = "+fmt(m.trace()//2)+" twice" if repeat else (pair(A@u),B),
                     (pair(m[:,0] if repeat else A@v),G if not repeat else B),
                     (pair(m[:,1]),G) if repeat else (pair(A[:,0]),Y)]
        elif name=="determinant-area":
            centre = array([2.5,1.5])
            m = M if k<2 else N
            basis = [I,I+t*(M-I),M+t*(N-M),N][k]
            area = basis @ array([[0,1,1,0],[0,0,1,1]])
            arrows = [(zero,basis[:,1],G),(zero,basis[:,0],B)]
            title = ["Unit square","Stretch","Flatten","One line"][k]
            panel = [I if not k else m, ("Area  "+fmt(abs(det(I if not k else m))),Y)]
        else:
            if name=="composition":
                first = [I,S,H@S,H][k]
                op = [S,H,2*I-S,S][k]
                title = ["Shear","Double 𝑥","Undo the shear","Then shear"][k]
                centre = array([3,1])
                scale = .8
            elif name=="linear-grid":
                first,op = I,L
                title = ["Start at zero","Move the grid","Check the tip"][k]
                amount = [0,t,1][k]
            else:
                first = S if k==1 else I
                op = [S,2*I-S,I][k]
                title = ["Shear","Undo","Back at start"][k]
            basis = (I+(amount if name=="linear-grid" else t)*(op-I))@first
            arrows = [(zero,basis[:,0],B),(zero,basis[:,1],G),(zero,basis@q,Y)]
            panel = [op,pair(first@q),("→ "+pair(op@first@q),Y)]
        return self.finish(name,k,t,title,panel,centre,scale,basis,arrows,lines,points,area)

    def finish(self,name,k,t,title,panel,*geometry):
        self.show_result = t == 1
        if not self.show_result:
            panel = moving_panel(name,k)
        return self.layout(title,panel,*geometry)

    def layout(self,title,panel,centre,scale,basis,arrows,lines,points,area):
        def xy(x):
            return np.r_[2.95+(x[0]-centre[0])*scale,(x[1]-centre[1])*scale,0.]
        items = []
        self.project = xy
        for j in range(-16,17):
            for direction in (1,-1):
                ends = [xy(basis @ [j, s]) for s in (-32,32)]
                if direction < 0:
                    ends = [xy(basis @ [s,j]) for s in (-32,32)]
                if np.linalg.norm(ends[1]-ends[0])>.001:
                    items.append(Line(*ends,color=AXIS if not j else GRID,stroke_width=3 if not j else 1.5))
        if area is not None:
            items.append(Polygon(*(xy(x) for x in area.T),color=Y,fill_opacity=.2))
        for start,end,color in lines:
            if np.linalg.norm(array(end)-start)>.01:
                items.append(Line(xy(start),xy(end),color=color,stroke_width=5))
        for start,end,color in arrows:
            for tip in (start,end):
                assert -1.15 < xy(tip)[0] < 7.1 and abs(xy(tip)[1]) < 4, (title,tip)
            if np.linalg.norm(array(end)-start)>.04:
                items.append(Arrow(xy(start),xy(end),buff=0,color=color,stroke_width=8,tip_length=.24))
        items.append(Dot(xy(zero),color=W,radius=.074))
        for x,color in points:
            items.append(Dot(xy(x),color=color,radius=.12))
        items.append(Polygon(*[[x,y,0] for x,y in [(-8,-5),(-1.15,-5),(-1.15,5),(-8,5)]],fill_color=BG,fill_opacity=1,stroke_width=0))
        items.append(label(title).move_to([-4.12,3,0]))
        items.append(Line([-6.7,2.39,0],[-1.55,2.39,0],color=RULE,stroke_width=2))
        group = VGroup()
        for item in panel:
            if isinstance(item,np.ndarray):
                group.add(matrix(item))
            elif item:
                group.add(label(*(item if isinstance(item,tuple) else (item,))).copy())
        group.arrange([0,-1,0],buff=.44).move_to([-4.12,-.48,0])
        assert group.height<6.1, title
        return items+[group]



def moving_panel(name,k):
    return {
        "row-reduction":["Follow the lines"],
        "ax-b":[P,"Follow the tip"],
        "vector-operations":[(pair(a),B),"Watch the tail" if not k else "Follow the tip"],
        "homogeneous-loop":["Follow the path"],
        "coordinates":[("Target "+pair(b),Y),"Keep the dot still"],
        "consistency-span":[("Target "+pair(b),Y),"Trace the line"],
        "subspaces":["Follow the dot"],
        "projection":[(pair(b),B),"𝑦 = 𝑥"],
        "free-variables":["𝑥 + 𝑦 + 𝑧 = 0"],
        "kernel-range":["𝑠 = 𝑥 + 𝑦","Follow the dots"],
        "diagonalisation":[["𝑃⁻¹","𝐷","𝑃","𝐴"][min(k,3)],"Follow the tip"],
        "eigenvectors":[A,"Watch the line"],
        "repeated-roots":["Watch the axes"],
        "determinant-area":["Track the area"],
        "composition":["Follow the tip"],
        "inverse-undo":["Follow the tip"],
        "linear-grid":["Follow the tip"],
    }[name]

topics = ["Linear systems","Matrix algebra","Inverses","Determinants","Vectors","Vector spaces","Span","Independence","Basis and dimension","Row, column, null spaces","Linear transformations","Kernel and range","Transformation matrices","Eigenvalues","Diagonalisation"]


def extra(scene,name,k,t):
    centre, scale = array([1.,1.]), .8
    arrows, lines, points = [], [], []
    area, basis = None, I
    landed = t==1

    def grow(x,color,start=zero,fraction=t):
        arrows.append((start,start+fraction*x,color))

    def result(*items):
        if landed:
            panel.extend(items)

    if name=="same-vector-moved":
        centre,scale = array([1,1.5]),.68
        starts = [zero,array([-1,-1]),array([-2,1]),zero]
        start = starts[k]+t*(starts[k+1]-starts[k]) if k<3 else zero
        x = array([3,2])
        grow(x,B,start,t if not k else 1)
        title = "Slide the arrow" if k<3 else "Compare lengths" if k==3 else "Same direction"
        panel = [("Change (3, 2)",B)] if k or landed else ["Start at zero"]
        if k<3:
            result("From "+pair(starts[k+1]),"To "+pair(starts[k+1]+x))
        else:
            grow(array([-2,3]) if k==3 else x/2,G,zero if k==3 else v)
            result(("Same length" if k==3 else "Half as long",G),"Different turn" if k==3 else "Parallel")
    elif name in ("opposite-and-parallel","span-grows"):
        centre,scale = zero,1.03
        lines = [(-5*u,5*u,B)]
        if name=="opposite-and-parallel":
            title = ["Start on the line","Double","Reverse","Shrink","Leave the line"][k]
            path = [zero,u,2*u,-u,zero,v]
            grow(path[k]+t*(path[k+1]-path[k]),G,zero,1)
            panel = [("𝑣 = (1, 1)",B)]
            result((["𝑣","2𝑣","−𝑣","0𝑣","(1, −1)"][k],G))
            if k==3 and landed:
                points.append((zero,G))
        else:
            title = ["Sweep a line","Stay on it","Turn away","Sweep the plane"][k]
            panel = [("𝑢 = (1, 1)",B)]
            grow((-3+4*t)*u if not k else u,B,zero,1)
            if k:
                col = 2*u*t if k==1 else 2*u+t*(v-2*u) if k==2 else v
                grow(col,G,zero,1)
                result((pair([2*u,v,v][k-1]),G))
            if k==3:
                for j in range(-6,7):
                    lines.append((j*u/2-7*t*v,j*u/2+7*t*v,G))
                result("Any point")
    elif name=="dot-product-sign":
        centre,scale = zero,1.32
        title = "Read the shadow"
        angle = np.pi*(k+t)/4
        x = 2*np.array([np.cos(angle),np.sin(angle)])
        grow(I[0],B,zero,1)
        grow(x,G,zero,1)
        points = [(x*I[0],Y)]
        lines = [(x,x*I[0],Y)]
        value = x @ I[0]
        panel = [("𝑢 = (1, 0)",B),("Length 2",G),"𝑢 · 𝑣 ≈", (f"{value:.2f}".replace("-0.00","0.00"),Y)]
        assert abs(value-2*np.cos(angle))<1e-10
        result("Positive" if k==0 else "Right angle" if k==1 else "Negative")
    elif name in ("same-span-different-vectors","same-vector-two-bases"):
        centre,scale = array([2,1]),.85
        points = [(b,Y)]
        title = ["Read the axes","Tilt the grid","Count again","Meet the dot"][k]
        panel = [("Target (4, 2)",Y)]
        if name=="same-vector-two-bases":
            grow(b,Y,zero,1)
        change = [0,t,1,1][k]
        basis = I+change*(S-I)
        if k==1:
            grow(basis[:,0],B,zero,1)
            grow(basis[:,1],G,zero,1)
        else:
            x = (4 if not k else 2)*I[0]
            grow(x,B,zero,t if k==2 else 1)
            if k!=2:
                grow(b-x,G,x)
            result(S if k else I,"Counts (2, 2)" if k else "Counts (4, 2)")
    elif name=="row-picture-column-picture":
        centre,scale = array([2,1]),.85
        title = ["Cross the lines","First column","Second column","Same answer"][k]
        panel = ["𝑥 + 𝑦 = 4","𝑥 − 𝑦 = 2"]
        lines = [(sol-6*v,sol+6*v,B),(sol-6*u,sol+6*u,G)]
        points = [(sol,Y)] if k or landed else []
        if k:
            panel.append(P)
            grow(3*u,B,zero,t if k==1 else 1)
            if k>=2:
                grow(v,G,3*u,t if k==2 else 1)
            if k==3:
                points.append((b,Y))
        result(("Counts (3, 1)",Y))
    elif name=="transpose-rank":
        title = ["Read rows","Add columns","Third column","Compare ranks"][k]
        panel = [array([[1,0,1],[0,1,1]])]
        centre,scale = u,1.5
        grow(I[0],B,zero,t if not k else 1)
        if k:
            grow(I[1],G,zero,t if k==1 else 1)
        if k>=2:
            grow(u,Y,zero,t if k==2 else 1)
        result(["First pivot","Two pivots","Sum of both","Row rank = 2"][k])
        if k==3:
            result("Column rank = 2")
    elif name=="noncommuting":
        items = []
        for i,ops in enumerate(((S,H),(H,S))):
            origin = array([-6+7*i,-1.6,0])
            first,second = ops
            m = I+t*(first-I) if not k else (I+(t if k==1 else 1)*(second-I))@first
            corners = [origin+np.r_[1.28*m@x,0] for x in (zero,I[0],u,I[1])]
            color = [B,G][i]
            items.extend([Polygon(*corners,color=color,fill_opacity=.26),Dot(corners[2],color=Y),
                          label(["𝐵 then 𝐴","𝐴 then 𝐵"][i],color).copy().move_to([-3.5+7*i,2.7,0])])
            if landed:
                items.append(label(pair((m@u).astype(int))).copy().move_to([-3.5+7*i,-2.7,0]))
        return items
    elif name=="eigen-search":
        centre,scale = zero,.81
        angle = (k+t)*np.pi/4
        x = np.array([np.cos(angle),np.sin(angle)])
        title = "Find a shared line"
        panel = [A,("Input",B),("Image",G)]
        lines = [(-7*x,7*x,B)]
        grow(A@x,G,zero,1)
        grow(x,B,zero,1)
        if landed and k%2==0:
            result("λ = 3" if k==0 else "λ = 1")
            points.append((A@x,Y))
    elif name=="powers-settle":
        centre,scale = array([2,1]),1.3
        title = "Watch the slope"
        lines = [(-4*array([4,1]),7*array([4,1]),W)]
        x = array([4,1])+6**(-k)*(1-5*t/6)*v
        grow(x,Y,zero,1)
        panel = [array([[5,4],[1,2]]),"Divide by 6","after each step"]
        result(("𝑛 = "+str(k+1),Y))
    else:
        return overview(scene,k,t)
    return scene.layout(title,panel,centre,scale,basis,arrows,lines,points,area)


def overview(scene,k,t):
    if k==15:
        items = []
        for i,topic in enumerate(topics):
            x = [-3.45,3.45][i//8]
            entry = label(f"{i+1}. "+topic,[B,G,Y][i//5]).copy()
            if entry.width>6.55:
                entry.scale_to_fit_width(6.55)
            items.append(entry.move_to([x,3.25-.92*(i%8),0]))
        return items
    lines,points,arrows = [],[],[]
    basis = I
    area = None
    panel = [P]
    if k==0:
        panel = ["𝑥 + 𝑦 = 4","𝑥 − 𝑦 = 2"]
        lines = [(sol-7*t*x,sol+7*t*x,c) for x,c in [(u,B),(v,G)]]
        points = [(sol,Y)]
    elif k==1:
        arrows = [(zero,min(1,2*t)*3*u,B),(3*u,3*u+max(0,2*t-1)*v,G)]
        if t==1:
            panel.append(("3𝑢 + 𝑣 = (4, 2)",Y))
    elif k==2:
        basis = P+t*(I-P)
        arrows = [(zero,basis@sol,Y)]
        panel = ["Undo the move"]+([("(4, 2) → (3, 1)",Y)] if t==1 else [])
    elif k==3:
        basis = I+t*(P-I)
        area = basis@array([[0,1,1,0],[0,0,1,1]])
        panel = ["Track the area"]+([P,("Area 2",Y)] if t==1 else [])
    elif k==4:
        basis = P
        start = t*array([-2,1])
        arrows = [(start,start+b,Y)]
        panel = ["Slide the arrow"]+([("Still (4, 2)",Y)] if t==1 else [])
    elif k<=8:
        basis = P
        lines = [(-8*u,8*u,B)]
        arrows = [(zero,(3-2*t if k==5 else 1)*u,B)]
        if k>=6:
            arrows.append((zero,2*t*u if k==6 else 2*u+t*(v-2*u) if k==7 else v,G))
        panel = [["Stay on the line"],["All multiples"],["Leave the line"],[P,"Two axes"]][k-5]
        if k==8:
            arrows.append((zero,t*b,Y))
    elif k<=12:
        m = np.outer(u,u)
        begin,end = [(P,m),(m,S),(S,m),(m,A)][k-9]
        basis = begin+t*(end-begin)
        arrows = [(zero,basis[:,0],B),(zero,basis[:,1],G)]
        panel = [["Columns meet"],["Lines stay lines"],["Follow the dots"],["Move the axes"]][k-9]
        if k==11:
            points = [(basis@(h*v),B) for h in (-2,-1,1,2)]
        if t==1:
            panel = [end]+[["One direction"],["Zero stays put"],[("Sent to zero",B),("Outputs",G)],[]][k-9]
            if k in (9,11):
                lines = [(-6*u,6*u,G)]
    else:
        basis = A
        arrows = [(zero,(1+2*t)*u,B),(zero,v,G)]
        panel = [A] if k==13 else [P,D,"𝐴𝑃 = 𝑃𝐷"]
        if k==14:
            arrows = [(zero,3*u,B),(zero,v,G)]
            basis = A+t*(P-A)
    return scene.layout(topics[k],panel,array([1,1]),.88,basis,arrows,lines,points,area)
