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
- separate ALS layers above selected example states
- Baden-Wuerttemberg with three layers
- Bayern with two layers
- Berlin with one layer
- back button to return to Europe

Action:

Selecting Baden-Wuerttemberg opens its sub-region level.

## Screen 3: Baden-Wuerttemberg Sub-Regions

Display:

- mock sub-region polygons
- ALS availability signature for each sub-region
- spatial-graph and temporal-graph switch
- synchronized map and graph selection
- back button to German states

Action:

Selecting one sub-region opens its detailed cube view.

## Screen 4: Detailed Sub-Region Cube

Display:

- selected sub-region name
- available campaign layers
- mock DTM, DSM, or nDSM layers
- metadata panel
- back button to the sub-region overview
