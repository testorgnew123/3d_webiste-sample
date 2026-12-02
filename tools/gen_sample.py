"""Generate a synthetic township drawing (DXF, feet) + area statement CSV.

Stand-in until the client's real layout arrives. Exercises the same importer path:
closed plot polylines, TEXT/MTEXT numbers, derived roads, splayed corners,
plots clipped by an angled boundary, parks, amenities, one planted area mismatch.

    uv run python gen_sample.py            # writes sample/sample.dxf + sample/area-statement.csv
"""

from __future__ import annotations

import csv
from pathlib import Path

import ezdxf
from ezdxf.enums import MTextEntityAlignment, TextEntityAlignment
from shapely.geometry import Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import polylabel

OUT = Path(__file__).parent / "sample"
BOUNDARY = Polygon([(0, 0), (840, 0), (840, 495), (760, 560), (0, 560)])
ROAD_SIDES_X = {260, 290, 560, 590}  # x coordinates where a block touches a vertical road
SPLAY = 8.0
PLOT_DEPTH = 60.0


def split_widths(total: float, nominal: float) -> list[float]:
    n = int(total // nominal)
    rem = total - n * nominal
    widths = [nominal] * n
    if rem > 0:
        widths[0] += rem / 2
        widths[-1] += rem / 2
    return widths


LEFTOVERS: list[Polygon] = []  # clipped scraps too small to sell -> landscaped


def strip(x0: float, x1: float, y0: float, y1: float, front: str, nominal: float) -> list[Polygon]:
    """Plots side by side in [x0,x1] x [y0,y1]; front road is below ('S') or above ('N')."""
    out, x = [], x0
    widths = split_widths(x1 - x0, nominal)
    for i, w in enumerate(widths):
        a, b = x, x + w
        fy, by = (y0, y1) if front == "S" else (y1, y0)
        pts = [(a, fy), (b, fy), (b, by), (a, by)]
        # splay the corner that meets a vertical road and the front road
        if i == 0 and a in ROAD_SIDES_X:
            pts = [(a, fy + (SPLAY if front == "S" else -SPLAY)), (a + SPLAY, fy), (b, fy), (b, by), (a, by)]
        if i == len(widths) - 1 and b in ROAD_SIDES_X:
            pts = [p for p in pts if p != (b, fy)]
            j = next(k for k, p in enumerate(pts) if p == (b, by))
            pts[j:j] = [(b - SPLAY, fy), (b, fy + (SPLAY if front == "S" else -SPLAY))]
        poly = orient(Polygon(pts), 1.0).intersection(BOUNDARY)
        if poly.geom_type == "Polygon" and poly.area > 600:
            out.append(orient(poly, 1.0))
        elif poly.geom_type == "Polygon" and poly.area > 1:
            LEFTOVERS.append(poly)
        x = b
    return out


def build() -> tuple[list[dict], dict]:
    plots: list[dict] = []
    n = 1
    sco = 1
    blocks = {
        "A": (0, 260, 40, 160), "B": (290, 560, 40, 160), "C": (590, 840, 40, 160),
        "D": (0, 260, 190, 310), "E": (590, 840, 190, 310),
        "F": (0, 260, 340, 460), "G": (290, 560, 340, 460), "H": (590, 840, 340, 460),
    }
    for name, (x0, x1, y0, y1) in blocks.items():
        ym = y0 + PLOT_DEPTH
        lower_commercial = name == "C"
        for polys, front, kind in (
            (strip(x0, x1, y0, ym, "S", 30 if lower_commercial else 25), "S", "Commercial" if lower_commercial else "Residential"),
            (strip(x0, x1, ym, y1, "N", 25), "N", "Residential"),
        ):
            for p in polys:
                if kind == "Commercial":
                    no, sco = f"SCO-{sco}", sco + 1
                else:
                    no, n = str(n), n + 1
                plots.append({"no": no, "block": name, "poly": p, "type": kind, "front": front, "y0": y0})
    for p in strip(75, 840, 490, 550, "S", 25):
        plots.append({"no": str(n), "block": "J", "poly": p, "type": "Residential", "front": "S", "y0": 490})
        n += 1
    features = {
        "parks": [("CENTRAL PARK", box(290, 190, 470, 310)), ("GREEN BELT", box(0, 550, 840, 560).intersection(BOUNDARY))]
        + [("LANDSCAPE", p) for p in LEFTOVERS],
        "amenities": [("CLUB HOUSE", box(470, 190, 560, 250)), ("WATER TANK", box(470, 250, 560, 310)), ("TEMPLE", box(0, 490, 75, 550))],
    }
    return plots, features


def plc_for(p: dict) -> str:
    tags = []
    xs = [x for x, _ in p["poly"].exterior.coords]
    is_corner = len(p["poly"].exterior.coords) - 1 >= 5 and (min(xs) in ROAD_SIDES_X or max(xs) in ROAD_SIDES_X)
    if is_corner:
        tags.append("Corner 5%")
    if p["front"] == "S" and p["y0"] == 40:
        tags.append("Main Road 5%")
    minx, miny, maxx, maxy = p["poly"].bounds
    faces_park = 290 <= (minx + maxx) / 2 <= 470 and ((p["front"] == "N" and maxy == 160) or (p["front"] == "S" and miny == 340))
    if faces_park:
        tags.append("Park Facing 5%")
    return " + ".join(tags)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    plots, features = build()
    doc = ezdxf.new("R2018", setup=True)
    doc.header["$INSUNITS"] = 2  # feet
    for layer in ("BOUNDARY", "PLOTS", "PLOT_NO", "PARKS", "AMENITIES", "ROAD_TEXT", "LABELS"):
        doc.layers.add(layer)
    msp = doc.modelspace()
    msp.add_lwpolyline(list(BOUNDARY.exterior.coords)[:-1], close=True, dxfattribs={"layer": "BOUNDARY"})
    for i, p in enumerate(plots):
        msp.add_lwpolyline(list(p["poly"].exterior.coords)[:-1], close=True, dxfattribs={"layer": "PLOTS"})
        c = polylabel(p["poly"], 0.5)
        if i % 9 == 4:
            msp.add_mtext(p["no"], dxfattribs={"layer": "PLOT_NO", "char_height": 5}).set_location(
                (c.x, c.y), attachment_point=MTextEntityAlignment.MIDDLE_CENTER
            )
        else:
            msp.add_text(p["no"], dxfattribs={"layer": "PLOT_NO", "height": 5}).set_placement(
                (c.x, c.y), align=TextEntityAlignment.MIDDLE_CENTER
            )
    for role, items in features.items():
        for name, poly in items:
            msp.add_lwpolyline(list(poly.exterior.coords)[:-1], close=True, dxfattribs={"layer": role.upper()})
            c = poly.representative_point() if name == "GREEN BELT" else poly.centroid
            msp.add_text(name, dxfattribs={"layer": "LABELS", "height": 4 if name != "GREEN BELT" else 3}).set_placement(
                (c.x, c.y), align=TextEntityAlignment.MIDDLE_CENTER
            )
    for text, x, y, rot in (
        ("40' WIDE ROAD", 420, 20, 0), ("30' WIDE ROAD", 130, 175, 0), ("30' WIDE ROAD", 715, 175, 0),
        ("30' WIDE ROAD", 130, 325, 0), ("30' WIDE ROAD", 425, 325, 0), ("30' WIDE ROAD", 715, 325, 0),
        ("30' WIDE ROAD", 300, 475, 0), ("30' WIDE ROAD", 275, 250, 90), ("30' WIDE ROAD", 575, 250, 90),
    ):
        msp.add_text(text, dxfattribs={"layer": "ROAD_TEXT", "height": 6, "rotation": rot}).set_placement(
            (x, y), align=TextEntityAlignment.MIDDLE_CENTER
        )
    doc.saveas(OUT / "sample.dxf")

    with (OUT / "area-statement.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["Plot No", "Block", "Size (ft)", "Area (Sq Yd)", "Type", "Facing", "PLC"])
        for p in plots:
            poly = p["poly"]
            minx, miny, maxx, maxy = poly.bounds
            rect = abs(poly.area - (maxx - minx) * (maxy - miny)) < 1e-6
            size = f"{maxx - minx:g} x {maxy - miny:g}" if rect else "Irregular"
            area = poly.area / 9.0
            if p["no"] == "7":
                area *= 1.03  # planted mismatch: the report must flag it
            facing = "South" if p["block"] == "J" else ""
            w.writerow([p["no"], p["block"], size, f"{area:.2f}", p["type"], facing, plc_for(p)])
    print(f"{len(plots)} plots -> {OUT / 'sample.dxf'}, {OUT / 'area-statement.csv'}")


if __name__ == "__main__":
    main()
