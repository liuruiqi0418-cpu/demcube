# User Interface Flow

## Screen 1: Country Overview

Display:

- European country boundaries
- one cube above each country that has high-resolution DEM data
- country name on hover
- DEM availability information on selection

Action:

Selecting Germany opens the German state level.

Important rule:

Country-level cubes must not show ALS1, ALS2, ALS3, acquisition count,
time, partial coverage, or actual DEM values.

## Screen 2: German States

Display:

- German federal-state boundaries
- flat state polygons for boundaries, hover, labels, click interaction,
  and camera fitting
- one small independent symbolic square cube above Baden-Wuerttemberg,
  divided into three contiguous campaign layers
- one small independent symbolic square cube above Bayern, divided into
  two contiguous campaign layers
- one small independent symbolic square cube above Berlin, with one
  campaign layer
- back button to return to Europe

The state polygons remain flat. ALS cube footprints do not follow
administrative boundaries.

Action:

Selecting Baden-Wuerttemberg opens its sub-region level.

## Screen 3: Baden-Wuerttemberg Sub-Regions

Display:

- six mock sub-region polygons in a conceptual 2-row by 3-column layout
- ALS availability signature for each sub-region
- a compact layered state graph where each sub-region appears once
- solid graph edges for same-state spatial adjacency
- dashed graph edges for cross-state spatial adjacency
- synchronized map and graph selection
- back button to German states

Action:

Selecting one sub-region highlights the same node in the relationship
graph. The detailed cube view is not implemented yet.

## Screen 4: Detailed Sub-Region Cube

Display:

- selected sub-region name
- available campaign layers
- mock DTM, DSM, or nDSM layers
- metadata panel
- back button to the sub-region overview
