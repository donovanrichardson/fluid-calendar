import { applyTimezone } from "../date-utils";

const EDT_DATE = new Date("2026-05-19T21:00:00.000Z"); // 5 PM NYC (EDT = -4)
const EST_DATE = new Date("2026-12-01T22:00:00.000Z"); // 5 PM NYC (EST = -5)

describe("applyTimezone", () => {
  it("formats Date fields to ISO string with NYC EDT offset", () => {
    const result = applyTimezone(
      { start: EDT_DATE, title: "Test" },
      "America/New_York",
      ["start"]
    );
    expect(result.start).toBe("2026-05-19T17:00:00-04:00");
    expect(result.title).toBe("Test");
  });

  it("formats Date fields to ISO string with NYC EST offset", () => {
    const result = applyTimezone(
      { start: EST_DATE },
      "America/New_York",
      ["start"]
    );
    expect(result.start).toBe("2026-12-01T17:00:00-05:00");
  });

  it("leaves null fields as null", () => {
    const result = applyTimezone(
      { dueDate: null },
      "America/New_York",
      ["dueDate"]
    );
    expect(result.dueDate).toBeNull();
  });

  it("leaves non-Date string values unchanged", () => {
    const result = applyTimezone(
      { start: "already-a-string" },
      "America/New_York",
      ["start"]
    );
    expect(result.start).toBe("already-a-string");
  });

  it("ignores fields not present in the object", () => {
    const obj = { title: "Test" };
    const result = applyTimezone(obj, "America/New_York", ["missingField"]);
    expect(result).toEqual({ title: "Test" });
  });

  it("converts multiple timestamp fields in one call", () => {
    const result = applyTimezone(
      { start: EDT_DATE, end: EDT_DATE, title: "Test" },
      "America/New_York",
      ["start", "end"]
    );
    expect(result.start).toBe("2026-05-19T17:00:00-04:00");
    expect(result.end).toBe("2026-05-19T17:00:00-04:00");
    expect(result.title).toBe("Test");
  });

  it("does not mutate the original object", () => {
    const obj = { start: EDT_DATE };
    applyTimezone(obj, "America/New_York", ["start"]);
    expect(obj.start).toBe(EDT_DATE);
  });

  it("works with UTC timezone", () => {
    const result = applyTimezone(
      { start: EDT_DATE },
      "UTC",
      ["start"]
    );
    expect(result.start).toBe("2026-05-19T21:00:00+00:00");
  });
});
