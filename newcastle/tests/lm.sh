#!/usr/bin/env bash
# Pictures of every landmark, four browsers at a time. Needs the preview server running.
cd "$(dirname "$0")/.."; export W=${W:-800} H=${H:-500}; Q="${Q:-q=medium&hour=10}"; s() { timeout 58 node tests/look.mjs "$Q" "$@"; }
(s mon=free:28,-75,47,104,8 thea=free:22,-138,45,18,8 stat=free:-262,-510,40,-125,5 sjp=free:-400,40,118,137,-20 sjp2=free:-400,262,66,203,8 &
s tyne=free:640,-520,22,205,6 swing=free:440,-650,14,212,0 hlb=free:420,-600,16,228,4 mill=free:700,-500,8,-13,8 tyned=go:tynedeck &
s cath=free:30,-455,52,60,8 keep=free:140,-600,40,40,8 black=free:180,-485,28,205,8 civic=free:35,400,90,35,-8 cath2=free:110,-350,50,265,10 &
s grain=free:-82,-187,46,115,4 glass=free:640,-540,25,-60,4 hay=free:-48,455,54,240,3 & wait) 2>&1 | cut -c1-300
python3 tests/grid.py l1.png 3 660 mon thea stat sjp sjp2 tyne swing hlb mill; python3 tests/grid.py l2.png 3 660 cath cath2 keep black civic grain glass hay tyned
