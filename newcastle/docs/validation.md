# Validation report

Made by `pipeline/validate.py`. Area: 2.2 × 2.2 km round Grey's Monument, British National Grid with a local origin at (424861, 564425).

| Check | Result | Wanted | |
|---|---|---|---|
| Road centrelines against OSM, worst of 66,356 points | 2.58 m | under 2 m | **FAIL** |
| Road centrelines, typical (median) | 0.00 m |  | pass |
| Grey's Monument from the map origin | 2.3 m | under 5 m | pass |
| Road height against LIDAR, median | 0.019 m | under 0.1 m | pass |
| Road height against LIDAR, 95% within | 0.19 m |  | pass |
| Smallest clearance designed under a bridge | 5.79 m | at least 5 m | pass |
| Landmark: civic | 0.02 m | under 5 m | pass |
| Landmark: haymarket | 0.04 m | under 5 m | pass |
| Landmark: grainger | 0.01 m | under 5 m | pass |
| Landmark: cathedral | 0.00 m | under 5 m | pass |
| Landmark: blackgate | 0.00 m | under 5 m | pass |
| Landmark: keep | 0.00 m | under 5 m | pass |
| Landmark: glasshouse | 0.00 m | under 5 m | pass |
| Landmark: station | 0.01 m | under 5 m | pass |
| Landmark: stadium | 0.00 m | under 5 m | pass |
| Landmark: spire | 0.00 m | under 5 m | pass |
| Landmark: theatre | 0.00 m | under 5 m | pass |

## What's in the city

- 2,495 roads and paths, 130 km
- 1,570 buildings, plus 11 landmark footprints built by hand and five bridges and monuments
- 166 places where a restricted street meets an open one

## Where building heights came from

| Source | Buildings | Share |
|---|---|---|
| typical for its street and era (a guess) | 824 | 52% |
| Microsoft building heights, scaled | 470 | 30% |
| storeys in OSM | 230 | 15% |
| published figure | 40 | 3% |
| height in OSM | 6 | 0% |

There is no surface model (DSM) in these heights: the Environment Agency's download service couldn't be reached, so most heights are estimates. See DECISIONS.md.

The driving surface itself (steps, gaps and headroom, measured on the finished collision meshes) is checked by `npm test`.
