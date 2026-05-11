/**
 * TDD tests for EXDATE filtering in CalDAV sync.
 *
 * Covers the bug where single-occurrence deletion writes EXDATE to Radicale
 * correctly but the local DB sync re-expands the series ignoring those EXDATEs.
 */

jest.mock("@/lib/logger", () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
}));
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
jest.mock("tsdav", () => ({ createDAVClient: jest.fn() }));

import ICAL from "ical.js";

import { CalDAVCalendarService } from "@/lib/caldav-calendar";
import { extractExdatesFromVEvent } from "@/lib/caldav-helpers";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildRecurringIcal(uid: string, exdates: string[] = []): string {
  const exdateLines = exdates
    .map((d) => `EXDATE;VALUE=DATE-TIME:${d}`)
    .join("\r\n");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    "DTSTART:20260511T130000Z",
    "DTEND:20260511T220000Z",
    "SUMMARY:Work",
    "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
    ...(exdates.length ? [exdateLines] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

function parseFirstVEvent(icalStr: string): ICAL.Component {
  const jcal = ICAL.parse(icalStr);
  const vcal = new ICAL.Component(jcal);
  const vevent = vcal.getFirstSubcomponent("vevent");
  if (!vevent) throw new Error("No VEVENT found");
  return vevent;
}

function makeMockAccount() {
  return {
    id: "acc-test",
    caldavUsername: "admin",
    accessToken: "admin",
  } as never;
}

function makeMasterEvent() {
  return {
    id: "master-1",
    feedId: "feed-1",
    title: "Work",
    start: new Date("2026-05-11T13:00:00.000Z"),
    end: new Date("2026-05-11T22:00:00.000Z"),
    isRecurring: true,
    isMaster: true,
    recurrenceRule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
    masterEventId: null,
    recurringEventId: null,
    description: null,
    location: null,
    allDay: false,
    status: null,
    sequence: null,
    created: null,
    lastModified: null,
    organizer: null,
    attendees: null,
    externalEventId: "work-series",
    createdAt: new Date(),
    updatedAt: new Date(),
  } as never;
}

// ---------------------------------------------------------------------------
// 1. extractExdatesFromVEvent — pure helper
// ---------------------------------------------------------------------------

describe("extractExdatesFromVEvent", () => {
  it("returns empty array when no EXDATE properties are present", () => {
    const vevent = parseFirstVEvent(buildRecurringIcal("uid-no-exdate"));
    const result = extractExdatesFromVEvent(vevent);
    expect(result).toEqual([]);
  });

  it("returns one Date for a single EXDATE", () => {
    const vevent = parseFirstVEvent(
      buildRecurringIcal("uid-one-exdate", ["20260511T130000Z"])
    );
    const result = extractExdatesFromVEvent(vevent);
    expect(result).toHaveLength(1);
    expect(result[0]).toBeInstanceOf(Date);
    expect(result[0].getTime()).toBe(
      new Date("2026-05-11T13:00:00.000Z").getTime()
    );
  });

  it("returns multiple Dates for multiple EXDATEs", () => {
    const vevent = parseFirstVEvent(
      buildRecurringIcal("uid-multi-exdate", [
        "20260511T130000Z",
        "20260512T130000Z",
      ])
    );
    const result = extractExdatesFromVEvent(vevent);
    expect(result).toHaveLength(2);
    expect(result.map((d: Date) => d.toISOString())).toContain(
      "2026-05-11T13:00:00.000Z"
    );
    expect(result.map((d: Date) => d.toISOString())).toContain(
      "2026-05-12T13:00:00.000Z"
    );
  });
});

// ---------------------------------------------------------------------------
// 2 & 3. expandMasterEvent — baseline + EXDATE filtering
// ---------------------------------------------------------------------------

describe("expandMasterEvent", () => {
  let service: CalDAVCalendarService;

  beforeEach(() => {
    service = new CalDAVCalendarService(makeMockAccount());
  });

  it("returns all occurrences in range when no EXDATEs given", async () => {
    type Svc = { expandMasterEvent(e: never, ex: Date[]): Promise<{ start: Date }[]> };
    const result = await (service as never as Svc).expandMasterEvent(makeMasterEvent(), []);
    const isos = result.map((e) => e.start.toISOString());
    expect(isos).toContain("2026-05-11T13:00:00.000Z");
    expect(isos).toContain("2026-05-12T13:00:00.000Z");
    expect(isos).toContain("2026-05-13T13:00:00.000Z");
  });

  it("excludes occurrences whose start matches an EXDATE", async () => {
    type Svc = { expandMasterEvent(e: never, ex: Date[]): Promise<{ start: Date }[]> };
    const exdates = [new Date("2026-05-11T13:00:00.000Z")];
    const result = await (service as never as Svc).expandMasterEvent(
      makeMasterEvent(),
      exdates
    );
    const isos = result.map((e: { start: Date }) => e.start.toISOString());
    expect(isos).not.toContain("2026-05-11T13:00:00.000Z");
    expect(isos).toContain("2026-05-12T13:00:00.000Z");
    expect(isos).toContain("2026-05-13T13:00:00.000Z");
  });
});

// ---------------------------------------------------------------------------
// 4. processCalendarObjects — returns { events, exdates } map
// ---------------------------------------------------------------------------

describe("processCalendarObjects", () => {
  let service: CalDAVCalendarService;

  beforeEach(() => {
    service = new CalDAVCalendarService(makeMockAccount());
  });

  function mockDavResponse(icalStr: string) {
    return [
      {
        href: "/cal/work.ics",
        props: { getetag: '"etag"', "calendar-data": icalStr },
      },
    ];
  }

  type PcoResult = { events: never[]; exdates: Map<string, Date[]> };
  type PcoSvc = { processCalendarObjects(objs: never[]): Promise<PcoResult> };

  it("returns an exdates map with no entries when iCal has no EXDATEs", async () => {
    const ical = buildRecurringIcal("work-series");
    const result = await (service as never as PcoSvc).processCalendarObjects(
      mockDavResponse(ical) as never[]
    );
    expect(result).toHaveProperty("events");
    expect(result).toHaveProperty("exdates");
    expect(result.exdates).toBeInstanceOf(Map);
    expect(result.exdates.size).toBe(0);
  });

  it("populates exdates map when iCal master event has EXDATE", async () => {
    const ical = buildRecurringIcal("work-series", ["20260511T130000Z"]);
    const result = await (service as never as PcoSvc).processCalendarObjects(
      mockDavResponse(ical) as never[]
    );
    expect(result.exdates).toBeInstanceOf(Map);
    const dates = result.exdates.get("work-series") ?? [];
    expect(dates).toHaveLength(1);
    expect(dates[0].getTime()).toBe(
      new Date("2026-05-11T13:00:00.000Z").getTime()
    );
  });
});
