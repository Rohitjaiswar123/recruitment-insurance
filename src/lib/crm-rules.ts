import type {
  AudienceCategory,
  CampaignGeo,
  CrmConfig,
  SecondReminderMode,
} from "@prisma/client";

/**
 * Normalize Indian / general phone numbers into a canonical E.164-like string
 * so suppression list checks catch duplicates regardless of formatting.
 */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+${digits}`;
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return `+91${digits.slice(1)}`;
  }
  return `+${digits}`;
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

export function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * 3_600_000);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

/**
 * Compute simulated current time using the demo clock offset.
 */
export function getDemoNow(offsetMinutes: number, baseNow: Date = new Date()): Date {
  return addMinutes(baseNow, offsetMinutes);
}

/**
 * Parse a "YYYY-MM-DD" + "HH:MM" slot in local/IST-friendly format into a Date.
 */
export function slotToDate(slotDate: string, slotTime: string): Date {
  const [year, month, day] = slotDate.split("-").map(Number);
  const [hour, minute] = slotTime.split(":").map(Number);
  return new Date(year, month - 1, day, hour, minute, 0, 0);
}

export function formatDateYYYYMMDD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Compute upcoming valid dates for a branch given its active weekday numbers (0=Sun..6=Sat).
 */
export function getUpcomingBranchDates(
  activeDays: number[],
  fromDate: Date,
  horizonDays = 21
): string[] {
  const dates: string[] = [];
  const start = new Date(
    fromDate.getFullYear(),
    fromDate.getMonth(),
    fromDate.getDate()
  );
  for (let i = 0; i < horizonDays; i++) {
    const candidate = addDays(start, i);
    if (activeDays.includes(candidate.getDay())) {
      dates.push(formatDateYYYYMMDD(candidate));
    }
  }
  return dates;
}

/**
 * Compute the Day-10 and Day-15+ no-response follow-up schedule dates.
 * Explicitly supports both interpretations of the Day-15 rule flagged for client confirmation.
 */
export function computeNoResponseSchedule(
  initialSentAt: Date,
  config: Pick<
    CrmConfig,
    | "noResponseFirstReminderDays"
    | "noResponseSecondReminderDays"
    | "secondReminderMode"
    | "recurringFollowupIntervalDays"
    | "maxRecurringFollowups"
    | "weeklyNurturingEnabled"
    | "weeklyNurturingWeeks"
  >
): {
  firstReminderAt: Date;
  secondReminderAt: Date;
  recurringDates: Date[];
  weeklyNurturingDates: Date[];
} {
  const firstReminderAt = addDays(initialSentAt, config.noResponseFirstReminderDays);

  const secondReminderBase =
    config.secondReminderMode === ("AFTER_FIRST_REMINDER" satisfies SecondReminderMode)
      ? firstReminderAt
      : initialSentAt;
  const secondReminderAt = addDays(
    secondReminderBase,
    config.noResponseSecondReminderDays
  );

  const recurringDates: Date[] = [];
  let cursor = secondReminderAt;
  for (let i = 0; i < config.maxRecurringFollowups; i++) {
    cursor = addDays(cursor, config.recurringFollowupIntervalDays);
    recurringDates.push(cursor);
  }

  const weeklyNurturingDates: Date[] = [];
  if (config.weeklyNurturingEnabled) {
    for (let w = 1; w <= config.weeklyNurturingWeeks; w++) {
      weeklyNurturingDates.push(addDays(initialSentAt, w * 7));
    }
  }

  return {
    firstReminderAt,
    secondReminderAt,
    recurringDates,
    weeklyNurturingDates,
  };
}

/**
 * All copy is strictly generic recruitment copy (part-time, work-from-home, incentive-based)
 * and clearly labeled as [PLACEHOLDER COPY — Awaiting client approval].
 */
export const PLACEHOLDER_TEMPLATES = {
  bookingInvite: (params: {
    leadName: string;
    bookingUrl: string;
    audienceCategory: AudienceCategory;
    campaignGeo: CampaignGeo;
  }) => {
    const audienceNote =
      params.audienceCategory === "HOUSEWIFE_35_PLUS"
        ? "flexible part-time, work-from-home, incentive-based opportunity"
        : "respectable part-time, work-from-home, incentive-based second-income opportunity";
    return `[PLACEHOLDER COPY - SIMULATED WHATSAPP] Namaste ${params.leadName}, thank you for responding to our ${
      params.campaignGeo === "THANE_10KM" ? "Thane region" : "Pan-India"
    } recruitment campaign for a ${audienceNote} (no fixed salary; performance-based incentives). Please select your preferred branch and interview slot here: ${params.bookingUrl} — Reply "Not interested" anytime to stop messages.`;
  },

  bookingConfirmation: (params: {
    leadName: string;
    branchName: string;
    branchAddress: string;
    slotDate: string;
    slotTime: string;
  }) =>
    `[PLACEHOLDER COPY - SIMULATED WHATSAPP] Namaste ${params.leadName}, your recruitment interview is confirmed at ${params.branchName} (${params.branchAddress}) on ${params.slotDate} at ${params.slotTime}. We will send you reminders 1 day and 2 hours before your slot.`,

  reminder24h: (params: {
    leadName: string;
    branchName: string;
    slotDate: string;
    slotTime: string;
  }) =>
    `[PLACEHOLDER COPY - SIMULATED WHATSAPP] Reminder (1 day before): Hi ${params.leadName}, your part-time recruitment interview is tomorrow (${params.slotDate}) at ${params.slotTime} at ${params.branchName}.`,

  reminder2h: (params: {
    leadName: string;
    branchName: string;
    slotTime: string;
  }) =>
    `[PLACEHOLDER COPY - SIMULATED WHATSAPP] Reminder (2 hours before): Hi ${params.leadName}, your recruitment interview starts in 2 hours at ${params.slotTime} at ${params.branchName}.`,

  noResponseDay10: (params: { leadName: string; bookingUrl: string }) =>
    `[PLACEHOLDER COPY - SIMULATED WHATSAPP] Follow-up (Day 10): Namaste ${params.leadName}, you recently inquired about our part-time, work-from-home, incentive-based role. Interview slots are still open — book your convenient branch & time here: ${params.bookingUrl}`,

  noResponseDay15: (params: {
    leadName: string;
    bookingUrl: string;
    modeLabel: string;
  }) =>
    `[PLACEHOLDER COPY - SIMULATED WHATSAPP] Follow-up (${params.modeLabel}): Hi ${params.leadName}, a quick reminder that our recruitment interview slots are available if you'd like to explore this flexible part-time opportunity: ${params.bookingUrl}`,

  noResponseRecurring: (params: {
    leadName: string;
    bookingUrl: string;
    stepNumber: number;
  }) =>
    `[PLACEHOLDER COPY - SIMULATED WHATSAPP] Follow-up #${params.stepNumber}: Hi ${params.leadName}, slots for our work-from-home, incentive-based recruitment interviews are open this week. Pick a time here: ${params.bookingUrl}`,

  weeklyNurturing: (params: { leadName: string; weekNumber: number; bookingUrl: string }) =>
    `[PLACEHOLDER COPY - OPTIONAL DEMO WORKFLOW - Week ${params.weekNumber}/52] Hi ${params.leadName}, building a flexible second income from home can add financial independence without rigid hours. Book an intro interview whenever you're ready: ${params.bookingUrl}`,

  noShowFollowup: (params: { leadName: string; bookingUrl: string }) =>
    `[PLACEHOLDER COPY - SIMULATED WHATSAPP] 1-Month No-Show Follow-up: Namaste ${params.leadName}, we missed you at your earlier recruitment interview slot. If your schedule is clearer now, you can pick a fresh date and branch here: ${params.bookingUrl}`,
};

export const DEFAULT_BRANCH_SEED = [
  {
    id: "branch-thane-west",
    name: "Branch 1 — Thane West Hub (Placeholder)",
    address: "Placeholder Address 1, Near Station Road, Thane West (Confirm with client)",
    activeDays: [1, 3, 5], // Mon, Wed, Fri
    timeSlots: ["10:30", "12:00", "15:00", "16:30"],
    slotCapacity: 6,
    isPlaceholder: true,
  },
  {
    id: "branch-thane-east",
    name: "Branch 2 — Ghodbunder / Thane East (Placeholder)",
    address: "Placeholder Address 2, Ghodbunder Road, Thane (Confirm with client)",
    activeDays: [2, 4, 6], // Tue, Thu, Sat
    timeSlots: ["11:00", "12:30", "15:30", "17:00"],
    slotCapacity: 6,
    isPlaceholder: true,
  },
  {
    id: "branch-pan-india-virtual",
    name: "Branch 3 — Regional / Virtual Desk (Placeholder)",
    address: "Placeholder Address 3, Central Coordination Desk / Video Slot (Confirm with client)",
    activeDays: [1, 2, 3, 4, 5], // Mon-Fri
    timeSlots: ["10:00", "11:30", "14:30", "16:00", "17:30"],
    slotCapacity: 10,
    isPlaceholder: true,
  },
];
