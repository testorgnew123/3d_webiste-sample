"""Pure geometry helpers used to derive plot attributes.

Frame: local metres. +x = drawing right, +y = drawing up.
North: ``north_angle_deg`` = clockwise angle from drawing +y to true north
(0 when the plan is drawn north-up).
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

from shapely.geometry import LineString, Point, Polygon
from shapely.geometry.base import BaseGeometry
from shapely.geometry.polygon import orient
from shapely.ops import polylabel

FACINGS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]

Pt = tuple[float, float]


def vkey(p: Pt) -> tuple[int, int]:
    """Millimetre key for vertex identity (metres in)."""
    return (round(p[0] * 1000), round(p[1] * 1000))


def bearing_deg(dx: float, dy: float, north_angle_deg: float = 0.0) -> float:
    """Compass bearing (0 = N, 90 = E) of a drawing-space direction."""
    return (math.degrees(math.atan2(dx, dy)) - north_angle_deg) % 360.0


def facing_bin(bearing: float) -> str:
    """8-way compass bin. Each bin spans ±22.5° around its centre."""
    return FACINGS[int(((bearing % 360.0) + 22.5) // 45.0) % 8]


def angle_diff(a: float, b: float) -> float:
    """Smallest absolute difference between two bearings, 0..180."""
    return abs((a - b + 180.0) % 360.0 - 180.0)


@dataclass
class Edge:
    start: int  # index into the ring (not closed)
    end: int  # index into the ring; edge runs start..end going forward, wrapping
    length: float
    straight: bool
    mid: Pt = (0.0, 0.0)
    normal: Pt = (0.0, 0.0)  # outward unit normal at mid
    frontage: bool = False
    road_width: float | None = None
    bearing: float | None = None  # compass bearing of outward normal
    label: str | None = None  # dimension text from the drawing, if matched


@dataclass
class PlotGeometry:
    ring: list[Pt]  # CCW, not closed
    area: float
    edges: list[Edge]
    label_pt: Pt
    label_r: float
    bbox: tuple[float, float, float, float]
    frontages: list[Edge] = field(default_factory=list)
    facing: str | None = None
    facing_bearing: float | None = None
    road_width: float | None = None
    corner: bool = False


def ccw_ring(poly: Polygon, min_gap: float = 0.005) -> list[Pt]:
    """Exterior ring, counter-clockwise, without the closing point or near-duplicate vertices."""
    poly = orient(poly, 1.0)
    ring: list[Pt] = []
    for x, y in list(poly.exterior.coords)[:-1]:
        if not ring or _dist(ring[-1], (x, y)) >= min_gap:
            ring.append((float(x), float(y)))
    while len(ring) > 3 and _dist(ring[-1], ring[0]) < min_gap:
        ring.pop()
    return ring


def _dist(a: Pt, b: Pt) -> float:
    return math.hypot(b[0] - a[0], b[1] - a[1])


def split_edges(ring: list[Pt], soft: set[tuple[int, int]] | None = None, angle_tol_deg: float = 1.0) -> list[Edge]:
    """Split a CCW ring into edges at real corners.

    A vertex is *not* a corner when the turn there is below ``angle_tol_deg``
    (collinear points are merged) or when it is a "soft" vertex produced by
    flattening an arc (so each arc stays one edge).
    """
    n = len(ring)
    if n < 3:
        raise ValueError("ring needs at least 3 vertices")

    def is_corner(i: int) -> bool:
        p0, p1, p2 = ring[i - 1], ring[i], ring[(i + 1) % n]
        if soft and vkey(p1) in soft:
            return False
        a1 = math.atan2(p1[1] - p0[1], p1[0] - p0[0])
        a2 = math.atan2(p2[1] - p1[1], p2[0] - p1[0])
        return angle_diff(math.degrees(a1), math.degrees(a2)) > angle_tol_deg

    corners = [i for i in range(n) if is_corner(i)] or [0]
    edges: list[Edge] = []
    for k, start in enumerate(corners):
        end = corners[(k + 1) % len(corners)]
        idxs = [start]
        i = start
        while True:
            i = (i + 1) % n
            idxs.append(i)
            if i == end:
                break
        pts = [ring[j] for j in idxs]
        length = sum(_dist(pts[j], pts[j + 1]) for j in range(len(pts) - 1))
        chord = LineString([pts[0], pts[-1]])
        straight = len(pts) == 2 or max(chord.distance(Point(p)) for p in pts[1:-1]) < 0.05
        mid, normal = point_along(pts, 0.5)
        edges.append(Edge(start=start, end=end, length=length, straight=straight, mid=mid, normal=normal))
    return edges


def point_along(pts: list[Pt], frac: float) -> tuple[Pt, Pt]:
    """Point at ``frac`` of a polyline's length and the outward normal there
    (CCW ring => outward is the right-hand normal)."""
    length = sum(_dist(a, b) for a, b in zip(pts, pts[1:]))
    target = length * frac
    acc = 0.0
    for a, b in zip(pts, pts[1:]):
        seg = _dist(a, b)
        if seg > 0 and acc + seg >= target:
            t = (target - acc) / seg
            p = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
            dx, dy = (b[0] - a[0]) / seg, (b[1] - a[1]) / seg
            return p, (dy, -dx)
        acc += seg
    a, b = pts[-2], pts[-1]
    seg = _dist(a, b) or 1.0
    return b, ((b[1] - a[1]) / seg, -(b[0] - a[0]) / seg)


MAX_ROAD_WIDTH = 60.0


def _ray_width(road_area: BaseGeometry, origin: Pt, normal: Pt, probe: float) -> float | None:
    ray = LineString([origin, (origin[0] + normal[0] * MAX_ROAD_WIDTH, origin[1] + normal[1] * MAX_ROAD_WIDTH)])
    inter = road_area.intersection(ray)
    start = Point(origin)
    best = None
    for g in getattr(inter, "geoms", [inter]):
        if g.geom_type == "LineString" and not g.is_empty and g.distance(start) <= probe + 0.05:
            best = g if best is None or g.length > best.length else best
    if best is None:
        return None
    width = best.length + start.distance(best)
    return None if width >= MAX_ROAD_WIDTH - 0.01 else width


def road_width(road_area: BaseGeometry, pts: list[Pt], probe: float) -> float | None:
    """Road width in front of an edge.

    Rays are cast along the outward normal from points on the edge's line, including
    points extended past both ends, and the minimum is kept. Plots that sit at the head
    of a T-junction would otherwise measure the length of the side road.
    """
    a, b = pts[0], pts[-1]
    length = _dist(a, b)
    if length == 0:
        return None
    d = ((b[0] - a[0]) / length, (b[1] - a[1]) / length)
    n = (d[1], -d[0])
    widths = []
    for frac in (-0.75, -0.25, 0.25, 0.5, 0.75, 1.25, 1.75):
        p = (a[0] + d[0] * length * frac, a[1] + d[1] * length * frac)
        if not road_area.covers(Point(p[0] + n[0] * probe, p[1] + n[1] * probe)):
            continue
        w = _ray_width(road_area, p, n, probe)
        if w is not None:
            widths.append(w)
    return round(min(widths), 2) if widths else None


def is_splay(edges: list[Edge], i: int) -> bool:
    """Short frontage cut across a corner between two roughly perpendicular frontages."""
    e, prev, nxt = edges[i], edges[i - 1], edges[(i + 1) % len(edges)]
    if not (e.frontage and prev.frontage and nxt.frontage) or e.length >= 6.0:
        return False
    if None in (e.bearing, prev.bearing, nxt.bearing):
        return False
    return 60.0 < angle_diff(prev.bearing, nxt.bearing) < 120.0 and angle_diff(e.bearing, prev.bearing) < 60.0 and angle_diff(e.bearing, nxt.bearing) < 60.0


def edge_points(ring: list[Pt], e: Edge) -> list[Pt]:
    n = len(ring)
    idx, out = e.start, [ring[e.start]]
    while idx != e.end or len(out) == 1:
        idx = (idx + 1) % n
        out.append(ring[idx])
        if idx == e.end:
            break
    return out


def derive_plot(
    poly: Polygon,
    road_area: BaseGeometry | None,
    north_angle_deg: float = 0.0,
    soft: set[tuple[int, int]] | None = None,
    probe: float = 0.5,
) -> PlotGeometry:
    """Area, edges, frontage, facing, corner and label anchor for one plot."""
    ring = ccw_ring(poly)
    clean = Polygon(ring)
    edges = split_edges(ring, soft)
    # Label anchor: centroid when it is (almost) as deep inside as the pole of
    # inaccessibility, which keeps rectangles centred; polylabel for L-shapes etc.
    pl = polylabel(clean, tolerance=0.05)
    r_pl = clean.exterior.distance(pl)
    c = clean.centroid
    use_c = clean.contains(c) and clean.exterior.distance(c) >= 0.9 * r_pl
    anchor = c if use_c else pl
    minx, miny, maxx, maxy = clean.bounds
    g = PlotGeometry(
        ring=ring,
        area=clean.area,
        edges=edges,
        label_pt=(anchor.x, anchor.y),
        label_r=clean.exterior.distance(anchor),
        bbox=(minx, miny, maxx, maxy),
    )
    if road_area is None or road_area.is_empty:
        return g

    for e in edges:
        if e.length < 0.3:
            continue
        probe_pt = Point(e.mid[0] + e.normal[0] * probe, e.mid[1] + e.normal[1] * probe)
        if road_area.covers(probe_pt):
            e.frontage = True
            e.bearing = bearing_deg(e.normal[0], e.normal[1], north_angle_deg)
            e.road_width = road_width(road_area, edge_points(ring, e), probe)
    g.frontages = [e for e in edges if e.frontage]
    if not g.frontages:
        return g

    # Primary frontage: widest road; on a tie the shorter edge (plots front the road with
    # their width, so a corner plot keeps its row's facing). Corner splays never count.
    main = [e for i, e in enumerate(edges) if e.frontage and not is_splay(edges, i)] or g.frontages
    primary = max(main, key=lambda e: (round(e.road_width or 0.0, 0), -e.length))
    g.facing_bearing = primary.bearing
    g.facing = facing_bin(primary.bearing)
    g.road_width = primary.road_width
    # Corner = two frontages roughly perpendicular (front + back roads are not a corner).
    bearings = [e.bearing for e in g.frontages if e.bearing is not None]
    g.corner = any(45.0 < angle_diff(a, b) < 135.0 for i, a in enumerate(bearings) for b in bearings[i + 1 :])
    return g
