import csv
import math

import ezdxf
import pytest
from ezdxf.enums import TextEntityAlignment

from import_layout import build, load_config, norm_facing, norm_key, parse_length_m, parse_plc, read_dxf, read_statement


def new_doc(units: int = 6):
    doc = ezdxf.new(setup=True)
    doc.header["$INSUNITS"] = units
    for layer in ("BOUNDARY", "PLOTS", "PLOT_NO"):
        doc.layers.add(layer)
    return doc


def num(msp, no, x, y, layer="PLOT_NO"):
    msp.add_text(no, dxfattribs={"layer": layer, "height": 1}).set_placement((x, y), align=TextEntityAlignment.MIDDLE_CENTER)


def rect(msp, x0, y0, x1, y1, layer="PLOTS", **attrs):
    return msp.add_lwpolyline([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], close=True, dxfattribs={"layer": layer, **attrs})


def run(doc, tmp_path, statement_rows=None, cfg_over=None):
    path = tmp_path / "t.dxf"
    doc.saveas(path)
    cfg = load_config(None)
    cfg.update(cfg_over or {})
    statement = None
    if statement_rows:
        sp = tmp_path / "s.csv"
        with sp.open("w", newline="", encoding="utf-8") as fh:
            w = csv.writer(fh)
            w.writerow(["Plot No", "Area (Sq Yd)", "Facing", "PLC"])
            w.writerows(statement_rows)
        statement = read_statement(sp, cfg)
    return build(read_dxf(path, cfg), cfg, statement, "t.dxf", "hash")


def by_no(res):
    return {p["no"]: p for p in res.layout["plots"]}


def test_clean_closed_polylines(tmp_path):
    doc = new_doc()
    msp = doc.modelspace()
    rect(msp, 0, -10, 40, 30, layer="BOUNDARY")
    for i in range(4):
        rect(msp, i * 10, 0, i * 10 + 10, 20)
        num(msp, str(i + 1), i * 10 + 5, 10)
    res = run(doc, tmp_path)
    plots = by_no(res)
    assert set(plots) == {"1", "2", "3", "4"}
    assert all(p["match"] == "exact" and p["areaSqm"] == pytest.approx(200) for p in plots.values())
    assert {p["facing"] for p in plots.values()} <= {"N", "S"}  # roads derived above and below
    assert res.stats["unmatchedTexts"] == 0


def test_loose_lines_with_gaps_and_arc(tmp_path):
    doc = new_doc()
    msp = doc.modelspace()
    rect(msp, -5, -10, 50, 30, layer="BOUNDARY")
    a = {"layer": "PLOTS"}
    msp.add_line((0, 0), (30, 0), dxfattribs=a)
    msp.add_line((0, 20), (30, 20), dxfattribs=a)
    msp.add_line((0, 0), (0, 20), dxfattribs=a)
    msp.add_line((10, 0.02), (10, 20), dxfattribs=a)  # 2 cm short of the bottom line: T-gap
    msp.add_line((20, 0), (20, 19.98), dxfattribs=a)  # 2 cm short of the top line
    msp.add_arc((30, 10), 10, -90, 90, dxfattribs=a)  # plot 3's far side bulges out
    num(msp, "1", 5, 10)
    num(msp, "2", 15, 10)
    num(msp, "3", 27, 10)
    res = run(doc, tmp_path)
    plots = by_no(res)
    assert set(plots) == {"1", "2", "3"}
    assert plots["1"]["areaSqm"] == pytest.approx(200, rel=0.005)
    assert plots["2"]["areaSqm"] == pytest.approx(200, rel=0.005)
    assert plots["3"]["areaSqm"] == pytest.approx(200 + math.pi * 50, rel=0.005)
    assert len(plots["3"]["edges"]) == 4  # the arc is one edge
    assert res.stats["unmatchedTexts"] == 0


def test_mirrored_block_and_ocs_polyline(tmp_path):
    doc = new_doc()
    msp = doc.modelspace()
    rect(msp, -5, -10, 45, 30, layer="BOUNDARY")
    blk = doc.blocks.new("PB")
    blk.add_lwpolyline([(0, 0), (10, 0), (10, 20), (0, 20)], close=True)  # layer 0 -> inherits INSERT layer
    blk.add_attdef("NO", (0, 0), dxfattribs={"height": 1}).set_placement((5, 10), align=TextEntityAlignment.MIDDLE_CENTER)
    msp.add_blockref("PB", (0, 0), dxfattribs={"layer": "PLOTS"}).add_auto_attribs({"NO": "1"})
    msp.add_blockref("PB", (40, 0), dxfattribs={"layer": "PLOTS", "xscale": -1}).add_auto_attribs({"NO": "2"})
    # OCS with extrusion -Z: OCS x is mirrored, so this lands at WCS x 10..20
    msp.add_lwpolyline([(-20, 0), (-10, 0), (-10, 20), (-20, 20)], close=True, dxfattribs={"layer": "PLOTS", "extrusion": (0, 0, -1)})
    num(msp, "3", 15, 10)
    res = run(doc, tmp_path)
    plots = by_no(res)
    assert set(plots) == {"1", "2", "3"}
    origin_x = res.layout["source"]["origin"][0]
    x_of = {k: v["bbox"][0] + origin_x for k, v in plots.items()}
    assert x_of == pytest.approx({"1": 0, "3": 10, "2": 30}, abs=0.01)
    assert all(p["match"] == "exact" for p in plots.values())


def test_text_outside_mtext_and_attrib_only(tmp_path):
    doc = new_doc()
    msp = doc.modelspace()
    rect(msp, -5, -10, 35, 30, layer="BOUNDARY")
    for i in range(3):
        rect(msp, i * 10, 0, i * 10 + 10, 20)
    num(msp, "5", 5, -0.5)  # just outside its plot
    msp.add_mtext("6", dxfattribs={"layer": "PLOT_NO", "char_height": 1}).set_location((15, 10))
    tag = doc.blocks.new("TAG")
    tag.add_attdef("NO", (0, 0), dxfattribs={"height": 1})
    msp.add_blockref("TAG", (25, 10), dxfattribs={"layer": "PLOT_NO"}).add_auto_attribs({"NO": "7"})
    res = run(doc, tmp_path)
    plots = by_no(res)
    assert set(plots) == {"5", "6", "7"}
    assert plots["5"]["match"] == "nearest"
    assert plots["5"]["bbox"][0] + res.layout["source"]["origin"][0] == pytest.approx(0, abs=0.01)


def test_unitless_drawing_calibrated_from_statement(tmp_path):
    doc = new_doc(units=0)
    msp = doc.modelspace()
    rect(msp, 0, -30, 100, 90, layer="BOUNDARY")
    for i in range(4):
        rect(msp, i * 25, 0, i * 25 + 25, 60)  # feet
        num(msp, str(i + 1), i * 25 + 12.5, 30)
    rows = [[str(i + 1), "166.67", "", ""] for i in range(4)]
    rows[1][1] = "172.00"  # +3.2%: must be flagged
    res = run(doc, tmp_path, rows)
    assert res.stats["unitToM"] == 0.3048
    assert res.stats["unitSource"] == "statement"
    assert any(i.startswith("plot 2:") for i in res.issues)
    assert by_no(res)["1"]["areaSource"] == "statement"


def test_statement_parsers():
    assert norm_key("Plot No. A-12") == "A12"
    assert norm_facing("North-East") == "NE"
    assert norm_facing("e") == "E"
    assert parse_plc("Corner 5% + Park Facing 2.5%") == [{"label": "Corner", "pct": 5.0}, {"label": "Park Facing", "pct": 2.5}]
    assert parse_plc("0") == []
    assert parse_length_m("25'-6\"", 1.0) == pytest.approx(25.5 * 0.3048)
    assert parse_length_m("9.14 M", 0.3048) == pytest.approx(9.14)
    assert parse_length_m("60.00", 0.3048) == pytest.approx(60 * 0.3048)
