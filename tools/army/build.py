"""python build.py [jeep technical ...]: build those vehicles (or all of them) into public/models/army."""
import sys, glob, os
from multiprocessing import Pool
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
def one(n):
    import kit
    exec(compile(open(f'{HERE}/{n}.py').read(), f'{HERE}/{n}.py', 'exec'), kit.__dict__)  # (written as if inside the kit)
    kit.make(n.removeprefix('v_'), kit.build)
if __name__ == '__main__':
    names = ['v_' + a for a in sys.argv[1:]] or sorted(os.path.basename(f)[:-3] for f in glob.glob(HERE + '/v_*.py'))
    if len(names) == 1: one(names[0])
    else:
        with Pool(3) as p: p.map(one, names, 1)
