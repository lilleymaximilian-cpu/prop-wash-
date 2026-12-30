exec(compile(open(__file__.replace('kit.py', 'humvee.py')).read(), 'humvee.py', 'exec'), globals())


def build(): humvee('armour')
