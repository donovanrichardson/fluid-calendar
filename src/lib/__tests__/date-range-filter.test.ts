import { parseDateRangeParams } from "../date-utils";

describe("parseDateRangeParams", () => {
  it("returns undefined for both when neither param is provided", () => {
    const result = parseDateRangeParams(null, null);
    expect(result.from).toBeUndefined();
    expect(result.to).toBeUndefined();
  });

  it("parses a UTC Z string", () => {
    const result = parseDateRangeParams("2026-05-23T00:00:00.000Z", null);
    expect(result.from).toEqual(new Date("2026-05-23T00:00:00.000Z"));
    expect(result.to).toBeUndefined();
  });

  it("parses an offset string", () => {
    const result = parseDateRangeParams("2026-05-23T00:00:00-04:00", null);
    expect(result.from).toEqual(new Date("2026-05-23T04:00:00.000Z"));
  });

  it("parses both from and to", () => {
    const result = parseDateRangeParams(
      "2026-05-23T00:00:00-04:00",
      "2026-05-23T23:59:59-04:00"
    );
    expect(result.from).toEqual(new Date("2026-05-23T04:00:00.000Z"));
    expect(result.to).toEqual(new Date("2026-05-24T03:59:59.000Z"));
  });

  it("returns undefined for an invalid date string", () => {
    const result = parseDateRangeParams("not-a-date", null);
    expect(result.from).toBeUndefined();
  });

  it("handles only 'to' being provided", () => {
    const result = parseDateRangeParams(null, "2026-05-23T23:59:59-04:00");
    expect(result.from).toBeUndefined();
    expect(result.to).toEqual(new Date("2026-05-24T03:59:59.000Z"));
  });
});
