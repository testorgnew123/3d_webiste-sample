import math

import pytest
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

from geometry import bearing_deg, derive_plot, facing_bin, split_edges, vkey

FT = 0.3048


@pytest.mark.parametrize(
    "bearing,expected",
    [(0, "N"), (22.4, "N"), (22.5, "NE"), (67.6, "E"), (180, "S"), (202.5, "SW"), (337.4, "NW"), (337.5, "N"), (359.9, "N"), (360, "N"), (-10, "N")],
)
def test_facing_bins_and_wrap(bearing, expected):
    assert facing_bin(bearing) == expected


def test_bearing_respects_north_angle():
    assert bearing_deg(1, 0) == pytest.approx(90)  # +x is east on a north-up plan
    assert bearing_deg(1, 0, north_angle_deg=90) == pytest.approx(0)  # north arrow points right
    assert facing_bin(bearing_deg(0, -1, north_angle_deg=10)) == "S"


def test_area_of_25x60_ft_plot():
    g = derive_plot(box(0, 0, 25 * FT, 60 * FT), None)
    assert g.area / 0.83612736 == pytest.approx(166.6667, rel=1e-4)  # sq yd


def test_collinear_points_merge_into_one_edge():
    edges = split_edges([(0, 0), (5, 0), (10, 0), (10, 10), (0, 10)])
    assert [round(e.length, 6) for e in edges] == [10, 10, 10, 10]


def test_arc_stays_one_edge():
    arc = [(5 + 5 * math.cos(t), 5 * math.sin(t)) for t in (i * math.pi / 32 for i in range(1, 32))]
    edges = split_edges([(0, 0), (10, 0), *arc], {vkey(p) for p in arc})
    assert len(edges) == 2
    curved = max(edges, key=lambda e: e.length)
    assert not curved.straight
    assert curved.length == pytest.approx(math.pi * 5, rel=1e-2)


def roads(plot: Polygon, sides: str, width: float = 9.0):
    minx, miny, maxx, maxy = plot.bounds
    parts = {
        "S": box(minx - 30, miny - width, maxx + 30, miny),
        "N": box(minx - 30, maxy, maxx + 30, maxy + width),
        "E": box(maxx, miny - 30, maxx + width, maxy + 30),
        "W": box(minx - width, miny - 30, minx, maxy + 30),
    }
    cut = box(*plot.bounds).difference(plot)  # splayed corners belong to the road
    return unary_union([parts[s] for s in sides] + [cut])


PLOT = box(0, 0, 7.62, 18.29)


def test_single_frontage():
    g = derive_plot(PLOT, roads(PLOT, "S"))
    assert (g.facing, g.corner, g.road_width) == ("S", False, 9.0)


def test_corner_keeps_row_facing_on_equal_roads():
    g = derive_plot(PLOT, roads(PLOT, "SE"))
    assert g.corner is True
    assert g.facing == "S"  # the shorter (width) side fronts the road


def test_wider_road_wins_facing():
    r = unary_union([roads(PLOT, "S", 9.0), roads(PLOT, "E", 12.0)])
    assert derive_plot(PLOT, r).facing == "E"


def test_splayed_corner_is_corner_and_splay_is_not_facing():
    s = 2.44
    splayed = Polygon([(0, 0), (7.62 - s, 0), (7.62, s), (7.62, 18.29), (0, 18.29)])
    g = derive_plot(splayed, roads(splayed, "SE"))
    assert g.corner is True
    assert g.facing == "S"
    assert len(g.frontages) == 3


def test_front_and_back_roads_are_not_a_corner():
    g = derive_plot(PLOT, roads(PLOT, "NS"))
    assert g.corner is False
    assert len(g.frontages) == 2


def test_road_width_at_t_junction_head():
    # Plot sits at the head of a side road that runs away from its front edge.
    r = unary_union([box(-30, -9, 37.62, 0), box(0, -60, 7.62, -9)])
    assert derive_plot(PLOT, r).road_width == pytest.approx(9.0)


def test_label_point_inside_l_shape():
    ell = Polygon([(0, 0), (20, 0), (20, 2), (2, 2), (2, 20), (0, 20)])
    g = derive_plot(ell, None)
    assert ell.contains(Point(g.label_pt))
    assert not ell.contains(ell.centroid)
    assert g.label_r > 0.5
