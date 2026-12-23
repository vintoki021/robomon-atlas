# Robomon · Robot Atlas

[Robot directory](https://vintoki021.github.io/robomon-atlas/) · [中文图鉴](https://vintoki021.github.io/robomon-atlas/zh/) · [Field guides](https://vintoki021.github.io/robomon-atlas/guides/) · [Data](https://vintoki021.github.io/robomon-atlas/data/)

Explore real robots by task, body type or manufacturer. Open a model to see the source behind each specification. This repository contains the public edition only.

The [interactive atlas](https://vintoki021.github.io/robomon-atlas/zh/#map) and [illustrated directory](https://vintoki021.github.io/robomon-atlas/zh/#catalog) use the original Chinese interface. The English directory, model records, guides and JSON remain available. Markers identify cities. A shared point can represent several companies and events.

## Using the data

Read [one model](https://vintoki021.github.io/robomon-atlas/data/robots/g1.json) when you know its ID. Use [makers.json](https://vintoki021.github.io/robomon-atlas/makers.json) for discovery and [robots.json](https://vintoki021.github.io/robomon-atlas/robots.json) for the full directory. Keep units, configuration limits and source links intact.

Filter by membership in `forms`. A robot can match two body types. Count distinct model IDs when combining results.

The [truck unloading guide](https://vintoki021.github.io/robomon-atlas/guides/truck-unloading/) measures cartons per hour through dock clearance. Enter a single load and include only the clearing time after unloading ends. The calculator runs in the page and sends no inputs to the server. In `guides.json`, the optional `measurement` object describes the inputs, timing method, formulas and units. Its example uses synthetic numbers. Never report them as field results.

## Corrections and field reports

[Open an issue](https://github.com/vintoki021/robomon-atlas/issues/new) with the model name, an original public source and the change you suggest. A technical manual or deployment report from a customer is especially helpful. Issues are public. Leave out personal information and confidential deployment details.

## Building

Node.js 24, no package installation. Run `node build.cjs`, then `node monitor.cjs --local`. Serve the resulting dist directory at a static origin. Pushes to main build and validate both languages before deployment to GitHub Pages. A separate daily check reads the public site and a rotating sample of source pages.

## Attribution

Unitree G1, H1, H2 and R1 simulation renders use models from [Unitree Robotics](https://github.com/unitreerobotics/unitree_ros) under the [BSD 3-Clause license](assets--License.txt). G1 illustration and concept environments by Robomon / Antigravity. Concept art is illustrative. Models without a cleared image link to source material.

Map credits include [Natural Earth](https://www.naturalearthdata.com/), [GeoNames](https://www.geonames.org/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and [Vasco Asturiano](https://github.com/vasturiano/three-globe). See the attribution dialog in the atlas for map notices and license text.

[Spot by Jonte](https://commons.wikimedia.org/wiki/File:Spot_by_Boston_Dynamics.jpg), via Wikimedia Commons, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The photo is resized, cropped and isolated in the page. That adapted image carries the same license. Navigation symbols are original Robomon artwork. Third-party materials and trademarks remain with their respective owners.
