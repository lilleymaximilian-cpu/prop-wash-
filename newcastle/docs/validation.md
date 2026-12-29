# Validation report

Made by `pipeline/validate.py`. Area: 2.2 × 2.2 km round Grey's Monument, British National Grid with a local origin at (424861, 564425).

| Check | Result | Wanted | |
|---|---|---|---|
| Road centrelines against OSM, worst of 66,614 points | 0.10 m | under 2 m | pass |
| Road centrelines, typical (median) | 0.00 m |  | pass |
| Grey's Monument from the map origin | 2.3 m | under 5 m | pass |
| Road height against LIDAR, median | 0.023 m | under 0.1 m | pass |
| Road height against LIDAR, 95% within | 0.19 m |  | pass |
| Smallest clearance designed under a bridge | 6.29 m | at least 5 m | pass |
| Landmark: civic | 0.02 m | under 5 m | pass |
| Landmark: haymarket | 0.01 m | under 5 m | pass |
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

- 2,495 roads and paths, 131 km
- 1,787 buildings, plus 11 landmark footprints built by hand and five bridges and monuments
- 166 places where a restricted street meets an open one

## Where building heights came from

| Source | Buildings | Share |
|---|---|---|
| Measured: 1 m LIDAR surface minus ground | 1683 | 94% |
| typical for its street and era (a guess) | 57 | 3% |
| Microsoft building heights, scaled | 29 | 2% |
| storeys in OSM | 16 | 1% |
| height in OSM | 1 | 0% |
| published figure | 1 | 0% |

There is no surface model (DSM) in these heights: the Environment Agency's download service couldn't be reached, so most heights are estimates. See DECISIONS.md.

The driving surface itself (steps, gaps and headroom, measured on the finished collision meshes) is checked by `npm test`.
