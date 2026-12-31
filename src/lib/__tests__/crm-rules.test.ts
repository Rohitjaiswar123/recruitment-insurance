import { describe, expect, it } from "vitest";
import {
  computeNoResponseSchedule,
  getUpcomingBranchDates,
  normalizePhone,
  PLACEHOLDER_TEMPLATES,
  slotToDate,
} from "../crm-rules";

describe("CRM core recruitment rules", () => {
  it("normalizes Indian phone numbers consistently for suppression checks", () => {
    expect(normalizePhone("9820010150")).toBe("+919820010150");
    expect(normalizePhone("+91 98200-10150")).toBe("+919820010150");
    expect(normalizePhone("09820010150")).toBe("+919820010150");
    expect(normalizePhone("919820010150")).toBe("+919820010150");
  });

  it("generates upcoming dates only on configured branch active weekdays", () => {
    // 2026-01-05 is a Monday (day 1)
    const start = new Date(2026, 0, 5, 9, 0, 0);
    const dates = getUpcomingBranchDates([1, 3, 5], start, 7);
    expect(dates).toEqual(["2026-01-05", "2026-01-07", "2026-01-09"]);
  });

  it("supports both Day-15 interpretations (from initial vs after Day-10 reminder)", () => {
    const initial = new Date("2026-01-01T10:00:00.000Z");

    const fromInitial = computeNoResponseSchedule(initial, {
      noResponseFirstReminderDays: 10,
      noResponseSecondReminderDays: 15,
      secondReminderMode: "FROM_INITIAL",
      recurringFollowupIntervalDays: 15,
      maxRecurringFollowups: 2,
      weeklyNurturingEnabled: false,
      weeklyNurturingWeeks: 52,
    });
    expect(fromInitial.firstReminderAt.toISOString().slice(0, 10)).toBe("2026-01-11");
    expect(fromInitial.secondReminderAt.toISOString().slice(0, 10)).toBe("2026-01-16");
    expect(fromInitial.weeklyNurturingDates).toHaveLength(0);

    const afterFirst = computeNoResponseSchedule(initial, {
      noResponseFirstReminderDays: 10,
      noResponseSecondReminderDays: 15,
      secondReminderMode: "AFTER_FIRST_REMINDER",
      recurringFollowupIntervalDays: 15,
      maxRecurringFollowups: 1,
      weeklyNurturingEnabled: true,
      weeklyNurturingWeeks: 52,
    });
    expect(afterFirst.firstReminderAt.toISOString().slice(0, 10)).toBe("2026-01-11");
    expect(afterFirst.secondReminderAt.toISOString().slice(0, 10)).toBe("2026-01-26");
    expect(afterFirst.weeklyNurturingDates).toHaveLength(52);
  });

  it("parses slot date and time accurately for 24h and 2h reminders", () => {
    const dt = slotToDate("2026-02-10", "15:30");
    expect(dt.getFullYear()).toBe(2026);
    expect(dt.getMonth()).toBe(1);
    expect(dt.getDate()).toBe(10);
    expect(dt.getHours()).toBe(15);
    expect(dt.getMinutes()).toBe(30);
  });

  it("labels all placeholder copy clearly and avoids fixed-salary promises", () => {
    const msg = PLACEHOLDER_TEMPLATES.bookingInvite({
      leadName: "Sunita",
      bookingUrl: "https://example.com/book/123",
      audienceCategory: "HOUSEWIFE_35_PLUS",
      campaignGeo: "THANE_10KM",
    });
    expect(msg).toContain("[PLACEHOLDER COPY - SIMULATED WHATSAPP]");
    expect(msg).toContain("no fixed salary");
  });
});
