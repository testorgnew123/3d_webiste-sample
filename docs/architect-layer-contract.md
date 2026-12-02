# Drawing requirements for the 3D master plan

We build the interactive 3D plan directly from your layout drawing. Following these points means every plot imports exactly, with no manual tracing.

## File

- **Format:** DXF (any AutoCAD version from 2013 onward). DWG is fine if a DXF export isn't possible.
- **Content:**
  - Everything in **model space**.
  - Bind any xrefs.
  - Delete unrelated sheets and title blocks, or put them on a layer named `IGNORE`.
- **Units:** set drawing units (`UNITS`, Insertion scale) to **feet or metres**. Draw at true scale (1:1).
- **North:** draw the plan with north pointing up, *or* tell us the north angle in degrees.

## Layers

| Layer | What goes on it | Must |
|---|---|---|
| `PLOTS` | One **closed polyline** per plot | Closed; no overlaps; neighbouring plots share exactly the same edge points; corner splays drawn as part of the plot outline |
| `PLOT_NO` | The plot number as single-line or multi-line text, e.g. `12`, `A-12`, `SCO-3` | One number per plot, placed inside its plot; never exploded into lines; no duplicates |
| `BOUNDARY` | The site boundary | One closed polyline |
| `ROADS` *(optional)* | Road surfaces as closed polylines | If left out, roads are taken as everything inside the boundary that is not a plot, park or amenity |
| `ROAD_TEXT` | Road names/widths, e.g. `30' WIDE ROAD` | Placed along each road, rotated with it |
| `PARKS` | Parks, green belts and landscape strips as closed polylines | Include every green strip, otherwise it is treated as road; put a name inside each one (e.g. `CENTRAL PARK`) |
| `AMENITIES` | Club house, temple, water tank, school, shops, etc. as closed polylines | Name inside each one (e.g. `CLUB HOUSE`) |
| `DIM` *(optional)* | Plot side dimensions, e.g. `25'-0"` | Shown exactly as written on the plot's measurements |

Different layer names are fine: just tell us which name means which.

## Area statement (Excel or CSV)

One row per plot. Columns:

- Plot No
- Block
- Size (ft), e.g. `25 x 60`
- Area (sq yd) — or sq ft / sq m (say which)
- Type (Residential / Commercial)
- Facing (optional)
- PLC (e.g. `Corner 5% + Park Facing 5%`)

Plot numbers must match the drawing exactly. The statement area is the **official** area shown to buyers. We flag any plot where the drawing differs by more than 2%.

## Also helpful

- DGPS coordinates of **3 or more boundary corners**, from the surveyor or as a KML. These place the plan precisely on the satellite map.
- Layout approval number and RERA registration number.
