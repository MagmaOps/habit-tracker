import { describe, expect, it } from "vitest";
import { parseTime } from "./cells.js";

describe("parseTime", () => {
  it.each([
    ["23:30", "23:30"],
    ["0:45", "00:45"],
    ["00:45", "00:45"],
    ["0045", "00:45"],
    ["2330", "23:30"],
    ["23.30", "23:30"],
    ["130", "01:30"],
    ["1", "01:00"],
    [" 4:10 ", "04:10"],
  ])("reads %j as %s", (typed, expected) => {
    expect(parseTime(typed)).toBe(expected);
  });

  it.each(["", "24:00", "12:60", "11:30 pm", "abc", "1:5"])("rejects %j", (typed) => {
    expect(parseTime(typed)).toBeNull();
  });
});
