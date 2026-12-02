import { describe, expect, it } from "vitest";

import { parseCsv, plcToText, textToPlc, toCsv } from "./csv";

describe("csv", () => {
  it("round-trips quotes, commas and newlines", () => {
    const rows = [{ a: 'He said "hi"', b: "x,y", c: "line1\nline2" }];
    const text = toCsv(rows, ["a", "b", "c"]);
    expect(parseCsv(text)).toEqual(rows);
  });

  it("neutralises spreadsheet formulas but keeps negative numbers", () => {
    expect(toCsv([{ a: "=HYPERLINK(1)" }, { a: "-5" }], ["a"])).toBe("a\r\n'=HYPERLINK(1)\r\n-5");
  });

  it("normalises headers and strips a BOM", () => {
    expect(parseCsv("﻿Plot No,Status\r\n12,sold\r\n")).toEqual([{ plot_no: "12", status: "sold" }]);
  });

  it("parses PLC text", () => {
    expect(textToPlc("Corner 5%; Park Facing 2.5%")).toEqual([
      { label: "Corner", pct: 5 },
      { label: "Park Facing", pct: 2.5 },
    ]);
    expect(textToPlc("5")).toEqual([{ label: "PLC", pct: 5 }]);
    expect(plcToText([{ label: "Corner", pct: 5 }])).toBe("Corner 5%");
  });
});
