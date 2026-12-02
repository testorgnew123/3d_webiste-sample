"""Import a township layout plan into the showroom layout JSON.

    uv run python import_layout.py PLAN.dxf --statement area-statement.csv \
        --out ../src/data/layout.json --report out/import-report.html

Inputs
  .dxf      architect drawing (convert .dwg with ODA File Converter first)
  .pdf      vector PDF export (experimental; needs an area statement for scale)
  .geojson  polygons traced in QGIS; properties: role (plot/boundary/road/park/amenity), no, name

Geometry goes to a static layout JSON (metres, local origin, cm precision).
Sales data (status, price) never lives here; it is synced to the DB by plot number.
"""

from __future__ import annotations

import argparse
import csv
import fnmatch
import hashlib
import html
import json
import math
import re
import statistics
import sys
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, shape
from shapely.ops import polygonize, unary_union
from shapely.strtree import STRtree
from shapely.validation import make_valid

from geometry import PlotGeometry, derive_plot, edge_points, vkey

HERE = Path(__file__).parent
ROLES = ("plots", "boundary", "roads", "parks", "amenities")
INSUNITS_TO_M = {1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1.0, 10: 0.9144}
STANDARD_UNITS = {"in": 0.0254, "ft": 0.3048, "mm": 0.001, "cm": 0.01, "m": 1.0, "yd": 0.9144}
AREA_TO_SQM = {"sqm": 1.0, "sqft": 0.09290304, "sqyd": 0.83612736, "acre": 4046.8564224}
CURVE_TYPES = {"LINE", "LWPOLYLINE", "POLYLINE", "ARC", "CIRCLE", "ELLIPSE", "SPLINE"}
TEXT_TYPES = {"TEXT", "MTEXT", "ATTRIB"}
FACING_WORDS = {
    "N": "N", "NORTH": "N", "S": "S", "SOUTH": "S", "E": "E", "EAST": "E", "W": "W", "WEST": "W",
    "NE": "NE", "NORTHEAST": "NE", "NW": "NW", "NORTHWEST": "NW",
    "SE": "SE", "SOUTHEAST": "SE", "SW": "SW", "SOUTHWEST": "SW",
}
AMENITY_KINDS = [
    (r"club", "club"), (r"temple|mandir", "temple"), (r"tank", "water"), (r"gate|entrance", "gate"),
    (r"school", "school"), (r"shop|market|mall", "shop"), (r"gym", "gym"), (r"pool", "pool"),
    (r"community|hall", "hall"), (r"park|garden", "park"),
]


# ----------------------------------------------------------------------------- source model


@dataclass
class RawText:
    text: str
    x: float
    y: float
    rot: float
    height: float
    layer: str
    dim: bool = False


@dataclass
class Source:
    kind: str
    unit_to_m: float | None
    rings: dict[str, list[list[tuple[float, float]]]] = field(default_factory=lambda: {r: [] for r in ROLES})
    lines: dict[str, list[list[tuple[float, float]]]] = field(default_factory=lambda: {r: [] for r in ROLES})
    texts: list[RawText] = field(default_factory=list)
    soft: list[tuple[float, float]] = field(default_factory=list)
    numbered: list[tuple[str, list[tuple[float, float]]]] = field(default_factory=list)
    any_text_layer: bool = False
    layer_stats: dict[str, int] = field(default_factory=dict)


def load_config(path: Path | None) -> dict:
    cfg = json.loads((HERE / "layout.config.json").read_text("utf-8"))
    if path:
        user = json.loads(Path(path).read_text("utf-8"))
        for k, v in user.items():
            if isinstance(v, dict) and isinstance(cfg.get(k), dict):
                cfg[k] = {**cfg[k], **v}
            else:
                cfg[k] = v
    return cfg


def roles_for_layer(layer: str, cfg: dict) -> set[str]:
    up = layer.upper()
    return {role for role, pats in cfg["layers"].items() if any(fnmatch.fnmatchcase(up, p.upper()) for p in pats)}


def _dedupe(pts: list[tuple[float, float]], tol: float) -> list[tuple[float, float]]:
    out: list[tuple[float, float]] = []
    for p in pts:
        if not out or math.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) > tol:
            out.append(p)
    return out


# ----------------------------------------------------------------------------- DXF


def read_dxf(path: Path, cfg: dict) -> Source:
    import ezdxf
    from ezdxf import bbox as ezbbox
    from ezdxf import path as ezpath
    from ezdxf.math import Bezier3P, Bezier4P, Vec3

    doc = ezdxf.readfile(str(path))
    src = Source(kind="dxf", unit_to_m=INSUNITS_TO_M.get(doc.header.get("$INSUNITS", 0)))
    forced = cfg.get("units")
    guess = STANDARD_UNITS[forced] if forced else (src.unit_to_m or 1.0)
    chord = cfg["arcChord"] / guess
    tiny = 1e-4 / guess

    def flatten(e) -> list[tuple[list[tuple[float, float]], bool, list]]:
        try:
            p = ezpath.make_path(e)
        except Exception:
            return []
        parts, cur, soft = [], [Vec3(p.start)], []
        start, prev_curve = Vec3(p.start), False
        for cmd in p.commands():
            name = cmd.type.name
            if name == "MOVE_TO":
                if len(cur) > 1:
                    parts.append(cur)
                cur, start, prev_curve = [Vec3(cmd.end)], Vec3(cmd.end), False
                continue
            if name == "LINE_TO":
                cur.append(Vec3(cmd.end))
                prev_curve = False
            else:
                if name == "CURVE3_TO":
                    seg = list(Bezier3P([start, Vec3(cmd.ctrl), Vec3(cmd.end)]).flattening(chord))
                else:
                    seg = list(Bezier4P([start, Vec3(cmd.ctrl1), Vec3(cmd.ctrl2), Vec3(cmd.end)]).flattening(chord))
                if prev_curve:
                    soft.append(start)
                soft.extend(seg[1:-1])
                cur.extend(seg[1:])
                prev_curve = True
            start = Vec3(cmd.end)
        if len(cur) > 1:
            parts.append(cur)
        out = []
        for part in parts:
            pts = _dedupe([(v.x, v.y) for v in part], tiny)
            if len(pts) < 2:
                continue
            closed = len(pts) >= 4 and math.hypot(pts[0][0] - pts[-1][0], pts[0][1] - pts[-1][1]) <= tiny * 10
            if closed:
                pts = pts[:-1]
            out.append((pts, closed, [(v.x, v.y) for v in soft]))
        return out

    def read_text(e, etype: str, layer: str, dim: bool) -> RawText | None:
        try:
            if etype == "MTEXT":
                s, rot, h = e.plain_text(), e.get_rotation(), e.dxf.get("char_height", 1.0)
                p = None
            else:
                s = e.plain_text() if hasattr(e, "plain_text") else e.dxf.text
                rot, h = e.dxf.get("rotation", 0.0), e.dxf.get("height", 1.0)
                halign, valign = e.dxf.get("halign", 0), e.dxf.get("valign", 0)
                p = None
                if (halign or valign) and halign not in (3, 5) and e.dxf.hasattr("align_point"):
                    p = e.ocs().to_wcs(e.dxf.align_point)
        except Exception:
            return None
        s = " ".join(str(s).split())
        if not s:
            return None
        if p is None:
            try:
                bb = ezbbox.extents([e], fast=True)
                p = bb.center if bb.has_data else None
            except Exception:
                p = None
        if p is None:
            p = e.ocs().to_wcs(e.dxf.insert) if etype != "MTEXT" else Vec3(e.dxf.insert)
        return RawText(s, float(p.x), float(p.y), float(rot), float(h), layer, dim)

    def walk(entities, parent_layer: str | None = None, depth: int = 0, dim: bool = False):
        for e in entities:
            layer = e.dxf.get("layer", "0")
            if parent_layer is not None and layer == "0":
                layer = parent_layer
            t = e.dxftype()
            if t == "INSERT" and depth < 10:
                inserts = list(e.multi_insert()) if e.mcount > 1 else [e]
                for ins in inserts:
                    for a in ins.attribs:
                        al = a.dxf.get("layer", "0")
                        yield "ATTRIB", a, (layer if al == "0" else al), dim
                    try:
                        children = list(ins.virtual_entities())
                    except Exception:
                        continue
                    yield from walk(children, layer, depth + 1, dim)
            elif t == "DIMENSION" and depth < 10:
                try:
                    yield from walk(list(e.virtual_entities()), layer, depth + 1, True)
                except Exception:
                    continue
            else:
                yield t, e, layer, dim

    for etype, e, layer, dim in walk(doc.modelspace()):
        src.layer_stats[layer] = src.layer_stats.get(layer, 0) + 1
        if etype in TEXT_TYPES:
            t = read_text(e, etype, layer, dim or bool(roles_for_layer(layer, cfg) & {"dimensions"}))
            if t:
                src.texts.append(t)
            continue
        roles = roles_for_layer(layer, cfg) & set(ROLES)
        if dim or not roles or etype not in CURVE_TYPES:
            continue
        for pts, closed, soft in flatten(e):
            for role in roles:
                (src.rings if closed else src.lines)[role].append(pts)
            src.soft.extend(soft)
    return src


# ----------------------------------------------------------------------------- vector PDF (experimental)


def read_pdf(path: Path, cfg: dict) -> Source:
    import pymupdf

    doc = pymupdf.open(str(path))
    page = doc[int(cfg.get("pdfPage", 0))]
    height = page.rect.height
    src = Source(kind="pdf", unit_to_m=None, any_text_layer=True)

    def flip(p) -> tuple[float, float]:
        return (float(p.x), float(height - p.y))

    for d in page.get_drawings():
        layer = d.get("layer") or "PDF"
        roles = (roles_for_layer(layer, cfg) & set(ROLES)) or {"plots"}
        src.layer_stats[layer] = src.layer_stats.get(layer, 0) + 1
        for item in d["items"]:
            op = item[0]
            if op == "l":
                pts, closed = [flip(item[1]), flip(item[2])], False
            elif op == "c":
                a, b, c, e = (flip(p) for p in item[1:5])
                pts = [
                    (
                        (1 - t) ** 3 * a[0] + 3 * (1 - t) ** 2 * t * b[0] + 3 * (1 - t) * t * t * c[0] + t**3 * e[0],
                        (1 - t) ** 3 * a[1] + 3 * (1 - t) ** 2 * t * b[1] + 3 * (1 - t) * t * t * c[1] + t**3 * e[1],
                    )
                    for t in np.linspace(0, 1, 9)
                ]
                closed = False
            elif op == "re":
                r = item[1]
                pts, closed = [flip(r.bl), flip(r.br), flip(r.tr), flip(r.tl)], True
            elif op == "qu":
                q = item[1]
                pts, closed = [flip(q.ll), flip(q.lr), flip(q.ur), flip(q.ul)], True
            else:
                continue
            for role in roles:
                (src.rings if closed else src.lines)[role].append(pts)
    for block in page.get_text("dict")["blocks"]:
        for line in block.get("lines", []):
            s = " ".join("".join(span["text"] for span in line["spans"]).split())
            if s:
                x0, y0, x1, y1 = line["bbox"]
                src.texts.append(RawText(s, (x0 + x1) / 2, height - (y0 + y1) / 2, 0.0, y1 - y0, "PDF_TEXT"))
    return src


# ----------------------------------------------------------------------------- GeoJSON (QGIS tracing)


def read_geojson(path: Path, cfg: dict) -> Source:
    data = json.loads(path.read_text("utf-8"))
    feats = data.get("features", [])
    src = Source(kind="geojson", unit_to_m=1.0)
    geoms = [(shape(f["geometry"]), f.get("properties") or {}) for f in feats if f.get("geometry")]
    xs = [c[0] for g, _ in geoms for c in _coords(g)]
    ys = [c[1] for g, _ in geoms for c in _coords(g)]
    degrees = xs and max(map(abs, xs)) <= 180 and max(map(abs, ys)) <= 90 and (max(xs) - min(xs)) < 1
    lat0 = statistics.fmean(ys) if degrees else 0.0
    kx, ky = (111_320.0 * math.cos(math.radians(lat0)), 110_540.0) if degrees else (1.0, 1.0)
    for g, props in geoms:
        if degrees:
            g = shapely.transform(g, lambda a: a * np.array([kx, ky]))
        role = str(props.get("role") or props.get("layer") or "").lower().rstrip("s")
        role = {"plot": "plots", "road": "roads", "park": "parks", "amenitie": "amenities", "amenity": "amenities"}.get(role, role)
        polys = [g] if g.geom_type == "Polygon" else list(getattr(g, "geoms", []))
        for p in polys:
            if p.geom_type != "Polygon":
                continue
            ring = [(float(x), float(y)) for x, y in p.exterior.coords][:-1]
            if role == "plots" and props.get("no") not in (None, ""):
                src.numbered.append((str(props["no"]).strip(), ring))
            elif role in ROLES:
                src.rings[role].append(ring)
            if props.get("name") and role != "plots":
                rp = p.representative_point()
                src.texts.append(RawText(str(props["name"]), rp.x, rp.y, 0.0, 1.0, role.upper() + "_NAME"))
    return src


def _coords(g):
    if g.geom_type == "Polygon":
        return list(g.exterior.coords)
    return [c for sub in getattr(g, "geoms", []) for c in _coords(sub)]


# ----------------------------------------------------------------------------- statement


def norm_key(no: str) -> str:
    s = re.sub(r"^\s*PLOT\s*(NO\.?|NUMBER)?\s*[:.]?\s*", "", str(no).upper())
    return re.sub(r"[\s\-/_.]", "", s)


def norm_facing(s: str | None) -> str | None:
    if not s:
        return None
    return FACING_WORDS.get(re.sub(r"[^A-Z]", "", s.upper()))


def parse_plc(s: str | None) -> list[dict]:
    if not s:
        return []
    out = []
    for label, pct in re.findall(r"([A-Za-z][A-Za-z \-]*?)?\s*(\d+(?:\.\d+)?)\s*%", s):
        if float(pct) > 0:
            out.append({"label": (label or "PLC").strip().title(), "pct": float(pct)})
    if not out and re.fullmatch(r"\s*\d+(\.\d+)?\s*", s) and float(s) > 0:
        out.append({"label": "PLC", "pct": float(s)})
    return out


def norm_type(s: str | None) -> str:
    v = (s or "").strip().lower()
    if v.startswith(("res", "plot")):
        return "residential"
    if v.startswith(("com", "shop", "sco", "retail")):
        return "commercial"
    return v or "residential"


COLUMN_ALIASES = {
    "no": ["plot no", "plot no.", "plot", "plot number", "plot_no", "no", "no.", "unit no"],
    "block": ["block", "sector", "pocket", "block no"],
    "area": ["area", "plot area", "area (sq yd)", "area sq yd", "area_sqyd", "area (sqyd)", "area (sq. yd.)",
             "area in sq yd", "area (sq ft)", "area (sqft)", "area (sq m)", "area (sqm)", "area (gaj)"],
    "dims": ["size", "size (ft)", "dimensions", "dimension", "dims", "plot size"],
    "type": ["type", "plot type", "use", "category"],
    "facing": ["facing", "face", "direction", "orientation"],
    "plc": ["plc", "plc %", "plc (%)", "preferential location charges"],
}


def _area_unit_from_header(h: str) -> str | None:
    h = h.lower().replace(".", "").replace(" ", "")
    for key, unit in (("sqyd", "sqyd"), ("gaj", "sqyd"), ("sqyard", "sqyd"), ("sqft", "sqft"), ("sqm", "sqm"), ("acre", "acre")):
        if key in h:
            return unit
    return None


def read_statement(path: Path, cfg: dict) -> dict[str, dict]:
    scfg = cfg.get("statement", {})
    with path.open(newline="", encoding="utf-8-sig") as fh:
        rows = list(csv.DictReader(fh))
    if not rows:
        return {}
    headers = {" ".join(h.strip().lower().split()): h for h in rows[0].keys() if h}
    cols: dict[str, str] = {}
    for field_, aliases in COLUMN_ALIASES.items():
        override = (scfg.get("columns") or {}).get(field_)
        if override:
            cols[field_] = override
            continue
        for a in aliases:
            if a in headers:
                cols[field_] = headers[a]
                break
    if "no" not in cols or "area" not in cols:
        raise SystemExit(f"statement: need plot number and area columns, found headers {list(rows[0].keys())}")
    unit = scfg.get("areaUnit") or _area_unit_from_header(cols["area"]) or "sqyd"
    out: dict[str, dict] = {}
    for r in rows:
        no = (r.get(cols["no"]) or "").strip()
        if not no:
            continue
        area_raw = re.sub(r"[^\d.]", "", r.get(cols["area"]) or "")
        out[norm_key(no)] = {
            "no": no,
            "area_sqm": float(area_raw) * AREA_TO_SQM[unit] if area_raw else None,
            "block": (r.get(cols["block"]) or "").strip() if "block" in cols else "",
            "dims": (r.get(cols["dims"]) or "").strip() if "dims" in cols else "",
            "type": norm_type(r.get(cols["type"])) if "type" in cols else None,
            "facing": norm_facing(r.get(cols["facing"])) if "facing" in cols else None,
            "plc": parse_plc(r.get(cols["plc"])) if "plc" in cols else [],
        }
    return out


# ----------------------------------------------------------------------------- polygons + matching


@dataclass
class NumText:
    no: str
    key: str
    t: RawText


@dataclass
class Match:
    no: str
    key: str
    poly: Polygon
    how: str
    text: RawText | None = None


def to_poly(ring: list[tuple[float, float]]) -> Polygon | None:
    if len(ring) < 3:
        return None
    p = Polygon(ring)
    if not p.is_valid:
        fixed = make_valid(p)
        cands = [g for g in getattr(fixed, "geoms", [fixed]) if g.geom_type == "Polygon"]
        if not cands:
            return None
        p = max(cands, key=lambda g: g.area)
    return p if p.area > 0 else None


def number_texts(src: Source, cfg: dict, statement_keys: set[str]) -> list[NumText]:
    pat = re.compile(cfg["plotNumberPattern"], re.I)

    def collect(any_layer: bool) -> list[NumText]:
        out = []
        for t in src.texts:
            if t.dim:
                continue
            if not any_layer and "plotNumbers" not in roles_for_layer(t.layer, cfg):
                continue
            m = pat.match(t.text.strip())
            if not m:
                continue
            no = " ".join(m.group(1).upper().split())
            key = norm_key(no)
            if statement_keys and key not in statement_keys:
                continue
            out.append(NumText(no, key, t))
        return out

    found = collect(src.any_text_layer)
    return found or collect(True)


def match_numbers(polys: list[Polygon], texts: list[NumText], max_dist: float, how: str) -> tuple[list[Match], list[NumText], list[str]]:
    """Give each polygon at most one plot number. Exact containment first, then nearest free polygon."""
    issues: list[str] = []
    if not polys:
        return [], texts, issues
    tree = STRtree(polys)
    by_poly: dict[int, list[tuple[NumText, float]]] = {}
    left: list[NumText] = []
    for nt in texts:
        pt = Point(nt.t.x, nt.t.y)
        hits = [int(i) for i in tree.query(pt, predicate="intersects")]
        if hits:
            i = min(hits, key=lambda j: polys[j].area)
            by_poly.setdefault(i, []).append((nt, 0.0))
        else:
            left.append(nt)
    taken: set[str] = set()
    matches: list[Match] = []
    deferred: list[NumText] = []  # numbers inside a polygon that holds several numbers (missing divider)
    for i, cands in by_poly.items():
        if len({c.key for c, _ in cands}) > 1:
            deferred.extend(c for c, _ in cands)
            continue
        nt = cands[0][0]
        if nt.key in taken:
            issues.append(f"duplicate plot number {nt.no}")
            continue
        taken.add(nt.key)
        matches.append(Match(nt.no, nt.key, polys[i], how, nt.t))
    free = [i for i in range(len(polys)) if i not in by_poly]
    still: list[NumText] = list(deferred)
    if free and left:
        ftree = STRtree([polys[i] for i in free])
        used: set[int] = set()
        for nt in left:
            if nt.key in taken:
                continue
            pt = Point(nt.t.x, nt.t.y)
            j = int(ftree.nearest(pt))
            poly = polys[free[j]]
            if free[j] not in used and poly.distance(pt) <= max_dist:
                used.add(free[j])
                taken.add(nt.key)
                matches.append(Match(nt.no, nt.key, poly, "nearest", nt.t))
            else:
                still.append(nt)
    else:
        still += [nt for nt in left if nt.key not in taken]
    return matches, still, issues


def faces_from_linework(lines: list[list[tuple[float, float]]], snap_tol: float, min_area: float) -> list[Polygon]:
    geoms = [LineString(l) for l in lines if len(l) >= 2]
    if not geoms:
        return []
    net = unary_union(geoms)
    net = unary_union(shapely.snap(net, net, snap_tol))
    return [f for f in polygonize(net) if f.area > min_area]


def gapfill_faces(lines: list[list[tuple[float, float]]], eps: float, min_area: float) -> list[Polygon]:
    """Close small gaps: buffer the linework, take the holes, grow them back."""
    geoms = [LineString(l) for l in lines if len(l) >= 2]
    if not geoms:
        return []
    fat = unary_union(geoms).buffer(eps, join_style="mitre")
    faces = []
    for poly in getattr(fat, "geoms", [fat]):
        for interior in getattr(poly, "interiors", []):
            f = Polygon(interior).buffer(eps, join_style="mitre")
            if f.area > min_area:
                faces.append(f)
    return faces


# ----------------------------------------------------------------------------- dimension text


FT_IN = re.compile(r"^(\d+(?:\.\d+)?)\s*'\s*-?\s*(?:(\d+(?:\.\d+)?)\s*\"?)?$")
DECIMAL = re.compile(r"^(\d+(?:\.\d+)?)\s*(M|MTR|MTRS|FT|FEET)?\.?$", re.I)


def parse_length_m(text: str, drawing_unit_m: float) -> float | None:
    s = text.strip().upper()
    if m := FT_IN.match(s):
        return (float(m.group(1)) + float(m.group(2) or 0) / 12.0) * 0.3048
    if m := DECIMAL.match(s):
        unit = (m.group(2) or "").upper()
        factor = 1.0 if unit.startswith("M") else 0.3048 if unit.startswith("F") else drawing_unit_m
        return float(m.group(1)) * factor
    return None


# ----------------------------------------------------------------------------- pipeline


@dataclass
class Result:
    layout: dict
    issues: list[str]
    report_rows: list[dict]
    unmatched_texts: list[RawText]
    unnumbered: list[Polygon]
    stats: dict


def build(src: Source, cfg: dict, statement: dict[str, dict] | None, source_name: str, source_hash: str) -> Result:
    issues: list[str] = []
    statement = statement or {}
    forced = cfg.get("units")
    s = STANDARD_UNITS[forced] if forced else (src.unit_to_m or 1.0)
    unit_source = "config" if forced else ("header" if src.unit_to_m else "assumed-metres")
    tol = cfg["snapTolerance"] / s
    min_area = 4.0 / (s * s)  # ignore faces under 4 m²

    # --- plot polygons
    matches: list[Match] = []
    if src.numbered:
        for no, ring in src.numbered:
            if (p := to_poly(ring)) is not None:
                matches.append(Match(no, norm_key(no), p, "geojson"))
        rest: list[NumText] = []
    else:
        ring_polys = [p for r in src.rings["plots"] if (p := to_poly(r)) is not None and p.area > min_area]
        nums = number_texts(src, cfg, set(statement))
        found, rest, iss = match_numbers(ring_polys, nums, cfg["nearestTextMaxDist"] / s, "exact")
        matches += found
        issues += iss
        line_roles = ("plots", "roads", "boundary")
        lines = [l for r in line_roles for l in src.lines[r]] + [ring + ring[:1] for r in line_roles for ring in src.rings[r]]
        if rest:
            used = unary_union([m.poly for m in matches]) if matches else Polygon()
            faces = [f for f in faces_from_linework(lines, tol, min_area) if not used.contains(f.representative_point())]
            found, rest, iss = match_numbers(faces, rest, cfg["nearestTextMaxDist"] / s, "linework")
            matches += found
            issues += iss
        if rest:
            used = unary_union([m.poly for m in matches]) if matches else Polygon()
            eps = cfg["gapTolerance"] / s
            faces = [f for f in gapfill_faces(lines, eps, min_area) if not used.contains(f.representative_point())]
            found, rest, iss = match_numbers(faces, rest, cfg["nearestTextMaxDist"] / s, "gapfill")
            matches += found
            issues += iss
        numbered_area = unary_union([m.poly for m in matches]) if matches else Polygon()
        unnumbered_raw = [p for p in ring_polys if not numbered_area.contains(p.representative_point())]
    unmatched_texts = [nt.t for nt in rest]
    for nt in rest:
        issues.append(f"plot number {nt.no} has no polygon (text at {nt.t.x:.2f}, {nt.t.y:.2f})")

    # --- unit calibration against the statement
    ratios = [statement[m.key]["area_sqm"] / m.poly.area for m in matches if m.key in statement and statement[m.key]["area_sqm"]]
    if len(ratios) >= 3:
        fitted = math.sqrt(statistics.median(ratios))
        snapped = next((f for f in STANDARD_UNITS.values() if abs(f / fitted - 1) < 0.005), None)
        if forced and abs(s / fitted - 1) >= 0.005:
            issues.append(f"units: config says {forced} but statement areas imply {fitted:.5f} m per drawing unit")
        elif not forced:
            if snapped:
                if abs(snapped / s - 1) > 1e-9:
                    issues.append(f"units: header implied {s} m/unit, statement implies {snapped} — using statement")
                s, unit_source = snapped, "statement"
            else:
                s, unit_source = fitted, "statement-fit"
                issues.append(f"units: drawing scale is non-standard ({fitted:.5f} m per unit); using fitted scale")
        med = statistics.median(r / (s * s) for r in ratios)
        if abs(med - 1) > 0.005:
            issues.append(f"units: median statement/computed area ratio is {med:.4f} (expected 1 ± 0.5%)")
    elif statement:
        issues.append("units: fewer than 3 plots matched the statement; scale not verified")

    # --- other features (drawing units)
    def polys_of(role: str) -> list[Polygon]:
        out = [p for r in src.rings[role] if (p := to_poly(r)) is not None and p.area > min_area]
        if not out and src.lines[role]:
            out = faces_from_linework(src.lines[role], tol, min_area)
        return out

    boundary_polys = polys_of("boundary")
    parks = polys_of("parks")
    amenities = polys_of("amenities")
    plot_union = unary_union([m.poly for m in matches]) if matches else Polygon()
    if boundary_polys:
        boundary = max(boundary_polys, key=lambda p: p.area)
    else:
        boundary = unary_union([plot_union, *parks, *amenities]).convex_hull.buffer(10.0 / s, join_style="mitre")
        issues.append("boundary: no BOUNDARY polygon; using convex hull of plots + 10 m")
    road_polys = polys_of("roads")
    if road_polys:
        road_area = unary_union(road_polys)
        roads_source = "drawing"
    else:
        road_area = boundary.difference(unary_union([plot_union, *parks, *amenities]))
        roads_source = "derived"
    opening = 0.05 / s
    road_area = road_area.buffer(-opening, join_style="mitre").buffer(opening, join_style="mitre")

    # --- transform to local metres (same arithmetic for every coordinate)
    minx, miny, maxx, maxy = boundary.bounds
    origin = np.array([(minx + maxx) / 2.0, (miny + maxy) / 2.0])

    def tf_arr(a: np.ndarray) -> np.ndarray:
        return np.round((a - origin) * s, 2)

    def tf(g):
        return shapely.transform(g, tf_arr)

    def tf_pt(x: float, y: float) -> tuple[float, float]:
        r = tf_arr(np.array([[x, y]]))[0]
        return (float(r[0]), float(r[1]))

    soft_keys = {vkey((float(a), float(b))) for a, b in tf_arr(np.array(src.soft))} if src.soft else set()
    boundary_m = tf(boundary)
    road_m = tf(road_area)
    north = float(cfg.get("northAngleDeg") or 0.0)

    texts_m = [(t, tf_pt(t.x, t.y)) for t in src.texts]
    dim_texts = [(t, p) for t, p in texts_m if t.dim or "dimensions" in roles_for_layer(t.layer, cfg)]

    # --- plots
    plot_entries = []
    report_rows = []
    blocks_from_statement = any(st.get("block") for st in statement.values())
    for m in matches:
        poly_m = shapely.make_valid(tf(m.poly)) if not tf(m.poly).is_valid else tf(m.poly)
        if poly_m.geom_type != "Polygon":
            poly_m = max(getattr(poly_m, "geoms", []), key=lambda g: g.area, default=None)
            if poly_m is None:
                continue
        geo: PlotGeometry = derive_plot(poly_m, road_m, north, soft_keys)
        st = statement.get(m.key, {})
        official = st.get("area_sqm")
        mismatch = None
        if official:
            mismatch = (geo.area - official) / official
            if abs(mismatch) > cfg["areaMismatchTolerance"]:
                issues.append(f"plot {st.get('no', m.no)}: drawing area {geo.area:.2f} m² vs statement {official:.2f} m² ({mismatch:+.1%})")
        edges_json = []
        for e in geo.edges:
            label = None
            if e.straight and e.length > 1.0 and dim_texts:
                near = min(dim_texts, key=lambda tp: math.hypot(tp[1][0] - e.mid[0], tp[1][1] - e.mid[1]))
                if math.hypot(near[1][0] - e.mid[0], near[1][1] - e.mid[1]) <= 1.5:
                    val = parse_length_m(near[0].text, s)
                    if val and abs(val - e.length) / e.length <= 0.03:
                        label = near[0].text
            edges_json.append({
                "from": e.start, "to": e.end, "len": round(e.length, 2), "label": label,
                "front": e.frontage, "road": round(e.road_width, 2) if e.road_width else None,
            })
        facing, facing_src = (st.get("facing"), "statement") if st.get("facing") else (geo.facing, "computed" if geo.facing else None)
        entry = {
            "no": st.get("no") or m.no,
            "block": st.get("block") or None,
            "polygon": [[round(x, 2), round(y, 2)] for x, y in geo.ring],
            "areaSqm": round(official if official else geo.area, 2),
            "areaComputedSqm": round(geo.area, 2),
            "areaSource": "statement" if official else "computed",
            "dims": st.get("dims") or None,
            "edges": edges_json,
            "facing": facing,
            "facingSource": facing_src,
            "roadWidthM": round(geo.road_width, 2) if geo.road_width else None,
            "corner": geo.corner,
            "type": st.get("type") or "residential",
            "plc": st.get("plc") or [],
            "label": [round(geo.label_pt[0], 2), round(geo.label_pt[1], 2), round(geo.label_r, 2)],
            "bbox": [round(v, 2) for v in geo.bbox],
            "match": m.how,
        }
        plot_entries.append((entry, poly_m))
        report_rows.append({"no": entry["no"], "how": m.how, "area": geo.area, "official": official, "mismatch": mismatch, "poly": poly_m})

    # --- blocks: statement, else touching clusters
    if not blocks_from_statement and plot_entries:
        merged = unary_union([p.buffer(0.2, join_style="mitre") for _, p in plot_entries])
        comps = sorted(getattr(merged, "geoms", [merged]), key=lambda c: (-round(c.centroid.y / 20.0), c.centroid.x))
        for entry, poly in plot_entries:
            rp = poly.representative_point()
            idx = next((i for i, c in enumerate(comps, 1) if c.contains(rp)), 0)
            entry["block"] = f"Block {idx:02d}"
    block_counts: dict[str, int] = {}
    for entry, _ in plot_entries:
        block_counts[entry["block"] or "—"] = block_counts.get(entry["block"] or "—", 0) + 1

    # --- statement coverage
    drawn = {norm_key(e["no"]) for e, _ in plot_entries}
    for key, st in statement.items():
        if key not in drawn:
            issues.append(f"plot {st['no']} is in the statement but not found in the drawing")
    if statement:
        for e, _ in plot_entries:
            if norm_key(e["no"]) not in statement:
                issues.append(f"plot {e['no']} is in the drawing but not in the statement")

    # --- named features
    def name_inside(poly_m: Polygon, default: str) -> str:
        names = [t.text for t, p in texts_m if not t.dim and poly_m.contains(Point(p))
                 and not re.fullmatch(cfg["plotNumberPattern"], t.text.strip(), re.I)]
        return names[0].title() if names else default

    def ring_json(p: Polygon) -> dict:
        p = shapely.geometry.polygon.orient(p, 1.0)
        return {
            "outer": [[round(x, 2), round(y, 2)] for x, y in list(p.exterior.coords)[:-1]],
            "holes": [[[round(x, 2), round(y, 2)] for x, y in list(h.coords)[:-1]] for h in p.interiors],
        }

    parks_json = []
    for i, p in enumerate(parks, 1):
        pm = tf(p)
        parks_json.append({"id": f"park-{i}", "name": name_inside(pm, "Park"), **ring_json(pm)})
    amenities_json = []
    for i, p in enumerate(amenities, 1):
        pm = tf(p)
        nm = name_inside(pm, "Amenity")
        kind = next((k for rx, k in AMENITY_KINDS if re.search(rx, nm, re.I)), "amenity")
        amenities_json.append({"id": f"amenity-{i}", "name": nm, "kind": kind, **ring_json(pm)})
    roads_json = [ring_json(p) for p in getattr(road_m, "geoms", [road_m]) if p.geom_type == "Polygon" and p.area > 1]
    road_labels = []
    for t, p in texts_m:
        if not t.dim and "roadLabels" in roles_for_layer(t.layer, cfg) and not re.fullmatch(cfg["plotNumberPattern"], t.text.strip(), re.I):
            road_labels.append({"text": t.text.upper(), "x": p[0], "y": p[1], "rot": round(t.rot % 360.0, 1)})

    bminx, bminy, bmaxx, bmaxy = boundary_m.bounds
    b_ring = shapely.geometry.polygon.orient(boundary_m, 1.0)
    plots_sorted = sorted(plot_entries, key=lambda ep: (ep[0]["block"] or "", _natural(ep[0]["no"])))
    layout = {
        "schemaVersion": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": {
            "file": source_name, "sha256": source_hash, "kind": src.kind, "unitToM": s, "unitSource": unit_source,
            "origin": [round(float(origin[0]), 4), round(float(origin[1]), 4)], "roads": roads_source,
        },
        "northAngleDeg": north,
        "bounds": [round(v, 2) for v in (bminx, bminy, bmaxx, bmaxy)],
        "boundary": [[round(x, 2), round(y, 2)] for x, y in list(b_ring.exterior.coords)[:-1]],
        "roads": roads_json,
        "roadLabels": road_labels,
        "parks": parks_json,
        "amenities": amenities_json,
        "blocks": [{"name": b, "plots": n} for b, n in sorted(block_counts.items(), key=lambda kv: _natural(kv[0]))],
        "plots": [e for e, _ in plots_sorted],
    }
    unnumbered = [tf(p) for p in (unnumbered_raw if not src.numbered else [])]
    stats = {
        "plots": len(plot_entries),
        "statement": len(statement),
        "unmatchedTexts": len(unmatched_texts),
        "unnumbered": len(unnumbered),
        "byMatch": {h: sum(1 for e, _ in plot_entries if e["match"] == h) for h in ("exact", "nearest", "linework", "gapfill", "geojson")},
        "unitToM": s,
        "unitSource": unit_source,
        "layers": src.layer_stats,
    }
    return Result(layout, issues, report_rows, unmatched_texts, unnumbered, stats)


def _natural(s: str) -> list:
    return [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", s or "")]


# ----------------------------------------------------------------------------- report


def write_report(res: Result, path: Path, title: str) -> None:
    lay = res.layout
    minx, miny, maxx, maxy = lay["bounds"]
    pad = 5
    w, h = maxx - minx + 2 * pad, maxy - miny + 2 * pad

    def pts(ring) -> str:
        return " ".join(f"{x - minx + pad:.2f},{maxy - y + pad:.2f}" for x, y in ring)

    colours = {"exact": "#22c55e", "geojson": "#22c55e", "nearest": "#f59e0b", "linework": "#3b82f6", "gapfill": "#a855f7"}
    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.1f} {h:.1f}" style="width:100%;height:auto;background:#111">']
    svg.append(f'<polygon points="{pts(lay["boundary"])}" fill="#1f2937" stroke="#9ca3af" stroke-width="0.4"/>')
    for r in lay["roads"]:
        svg.append(f'<polygon points="{pts(r["outer"])}" fill="#374151"/>')
    for p in lay["parks"]:
        svg.append(f'<polygon points="{pts(p["outer"])}" fill="#166534"/>')
    for a in lay["amenities"]:
        svg.append(f'<polygon points="{pts(a["outer"])}" fill="#7c3aed" fill-opacity="0.6"/>')
    for p in res.unnumbered:
        svg.append(f'<polygon points="{pts(list(p.exterior.coords))}" fill="#6b7280" fill-opacity="0.5" stroke="#d1d5db" stroke-width="0.2"/>')
    by_no = {row["no"]: row for row in res.report_rows}
    for e in lay["plots"]:
        row = by_no.get(e["no"], {})
        bad = row.get("mismatch") is not None and abs(row["mismatch"]) > 0.02
        stroke = "#ef4444" if bad else "#0b0b0b"
        svg.append(
            f'<polygon points="{pts(e["polygon"])}" fill="{colours.get(e["match"], "#22c55e")}" fill-opacity="0.75" '
            f'stroke="{stroke}" stroke-width="{0.8 if bad else 0.2}"><title>{html.escape(e["no"])} · {e["match"]}</title></polygon>'
        )
        lx, ly, lr = e["label"]
        fs = max(min(lr * 0.9, 4), 0.8)
        svg.append(f'<text x="{lx - minx + pad:.2f}" y="{maxy - ly + pad:.2f}" font-size="{fs:.2f}" text-anchor="middle" dominant-baseline="middle" fill="#000">{html.escape(e["no"])}</text>')
    for t in res.unmatched_texts:
        x, y = (t.x - lay["source"]["origin"][0]) * lay["source"]["unitToM"], (t.y - lay["source"]["origin"][1]) * lay["source"]["unitToM"]
        svg.append(f'<circle cx="{x - minx + pad:.2f}" cy="{maxy - y + pad:.2f}" r="1.2" fill="#ef4444"><title>unmatched {html.escape(t.text)}</title></circle>')
    svg.append("</svg>")
    st = res.stats
    issues = "".join(f"<li>{html.escape(i)}</li>" for i in res.issues) or "<li>None</li>"
    layers = "".join(f"<tr><td>{html.escape(k)}</td><td>{v}</td></tr>" for k, v in sorted(st["layers"].items(), key=lambda kv: -kv[1]))
    doc = f"""<!doctype html><html><head><meta charset="utf-8"><title>Import report · {html.escape(title)}</title>
<style>body{{font:14px system-ui,sans-serif;margin:24px;background:#0b0b0b;color:#e5e7eb}}td,th{{padding:2px 10px;text-align:left}}
.k{{display:inline-block;width:12px;height:12px;margin:0 4px 0 12px;vertical-align:middle}}</style></head><body>
<h1>Layout import report</h1><p>{html.escape(title)} · {lay['generatedAt']}</p>
<p><b>{st['plots']}</b> plots · statement rows {st['statement']} · unmatched numbers {st['unmatchedTexts']} · unnumbered polygons {st['unnumbered']}
 · scale {st['unitToM']} m/unit ({st['unitSource']}) · roads {lay['source']['roads']}</p>
<p>Match: <span class="k" style="background:#22c55e"></span>exact <span class="k" style="background:#f59e0b"></span>nearest text
<span class="k" style="background:#3b82f6"></span>rebuilt from lines <span class="k" style="background:#a855f7"></span>gap-filled
<span class="k" style="background:#6b7280"></span>no number · red outline = area mismatch · red dot = number without polygon</p>
{''.join(svg)}
<h2>Issues ({len(res.issues)})</h2><ul>{issues}</ul>
<h2>Layers</h2><table><tr><th>Layer</th><th>Entities</th></tr>{layers}</table></body></html>"""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(doc, "utf-8")


# ----------------------------------------------------------------------------- CLI


def read_source(path: Path, cfg: dict) -> Source:
    ext = path.suffix.lower()
    if ext == ".dxf":
        return read_dxf(path, cfg)
    if ext == ".pdf":
        return read_pdf(path, cfg)
    if ext in (".geojson", ".json"):
        return read_geojson(path, cfg)
    if ext == ".dwg":
        raise SystemExit("DWG: convert to DXF first (ODA File Converter, free) or ask the architect for a DXF export")
    raise SystemExit(f"unsupported input {ext}")


def run(input_path: Path, cfg: dict, statement_path: Path | None) -> Result:
    src = read_source(input_path, cfg)
    statement = read_statement(statement_path, cfg) if statement_path else None
    digest = hashlib.sha256(input_path.read_bytes()).hexdigest()
    return build(src, cfg, statement, input_path.name, digest)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("input", type=Path)
    ap.add_argument("--statement", type=Path, help="area statement CSV (plot no, area, dims, type, facing, plc, block)")
    ap.add_argument("--config", type=Path, help="JSON overriding tools/layout.config.json")
    ap.add_argument("--out", type=Path, default=HERE.parent / "src" / "data" / "layout.json")
    ap.add_argument("--report", type=Path, default=HERE / "out" / "import-report.html")
    ap.add_argument("--north", type=float, help="north angle: degrees clockwise from drawing up to true north")
    ap.add_argument("--units", choices=sorted(STANDARD_UNITS), help="force drawing units")
    ap.add_argument("--strict", action="store_true", help="exit 1 when any issue is found")
    a = ap.parse_args(argv)
    cfg = load_config(a.config)
    if a.north is not None:
        cfg["northAngleDeg"] = a.north
    if a.units:
        cfg["units"] = a.units
    res = run(a.input, cfg, a.statement)
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps(res.layout, separators=(",", ":")), "utf-8")
    write_report(res, a.report, a.input.name)
    st = res.stats
    print(f"plots: {st['plots']}  by match: {st['byMatch']}  scale: {st['unitToM']} m/unit ({st['unitSource']})")
    print(f"wrote {a.out} ({a.out.stat().st_size // 1024} KB) and {a.report}")
    for i in res.issues:
        print(f"  ! {i}")
    return 1 if (a.strict and res.issues) else 0


if __name__ == "__main__":
    sys.exit(main())
