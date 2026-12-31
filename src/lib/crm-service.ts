import {
  AudienceCategory,
  CampaignGeo,
  LeadStatus,
  MessageType,
  Prisma,
} from "@prisma/client";
import { prisma } from "./prisma";
import {
  addDays,
  addHours,
  computeNoResponseSchedule,
  DEFAULT_BRANCH_SEED,
  formatDateYYYYMMDD,
  getDemoNow,
  getUpcomingBranchDates,
  normalizePhone,
  PLACEHOLDER_TEMPLATES,
  slotToDate,
} from "./crm-rules";

function getBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured && !configured.includes("localhost")) {
    return configured.replace(/\/+$/, "");
  }
  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  if (vercelHost) {
    return `https://${vercelHost.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  return configured || "http://localhost:3000";
}

export async function ensureDefaults() {
  const config = await prisma.crmConfig.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" },
  });

  const branchCount = await prisma.branch.count();
  if (branchCount === 0) {
    await prisma.branch.createMany({
      data: DEFAULT_BRANCH_SEED.map((b) => ({
        id: b.id,
        name: b.name,
        address: b.address,
        activeDays: b.activeDays,
        timeSlots: b.timeSlots,
        slotCapacity: b.slotCapacity,
        isPlaceholder: b.isPlaceholder,
        isActive: true,
      })),
      skipDuplicates: true,
    });
  }

  return config;
}

export async function ingestLead(input: {
  name: string;
  phone: string;
  campaignGeo: CampaignGeo;
  audienceCategory: AudienceCategory;
  source?: string;
  notes?: string;
}) {
  const config = await ensureDefaults();
  const demoNow = getDemoNow(config.demoClockOffsetMinutes);
  const phone = normalizePhone(input.phone);

  // Check suppression list BEFORE sending or queuing ANY message
  const suppressed = await prisma.suppressionEntry.findUnique({
    where: { phone },
  });

  if (suppressed) {
    const lead = await prisma.lead.create({
      data: {
        name: input.name.trim(),
        phone,
        campaignGeo: input.campaignGeo,
        audienceCategory: input.audienceCategory,
        source: input.source || "MOCK_META_AD",
        status: "NOT_INTERESTED",
        notes:
          input.notes ||
          "Re-imported phone matched suppression list — messaging blocked.",
        createdAt: demoNow,
      },
    });

    await prisma.messageLog.create({
      data: {
        leadId: lead.id,
        channel: "WHATSAPP_SIMULATED",
        messageType: "BOOKING_INVITE",
        status: "SUPPRESSED",
        scheduledFor: demoNow,
        reason: `Blocked on intake: phone ${phone} is on the suppression list (opted out on ${suppressed.suppressedAt.toISOString().slice(0, 10)}).`,
        body: "[SUPPRESSED - NOT SENT] Opted-out phone number detected on re-import.",
        isSimulated: true,
      },
    });

    return {
      lead,
      suppressed: true,
      message: "Lead saved as suppressed; no messages queued or sent.",
    };
  }

  const lead = await prisma.lead.create({
    data: {
      name: input.name.trim(),
      phone,
      campaignGeo: input.campaignGeo,
      audienceCategory: input.audienceCategory,
      source: input.source || "MOCK_META_AD",
      status: "NEW",
      notes: input.notes,
      createdAt: demoNow,
    },
  });

  const bookingUrl = `${getBaseUrl()}/book/${lead.id}`;

  // Queue & immediately simulate initial WhatsApp booking invite
  const inviteBody = PLACEHOLDER_TEMPLATES.bookingInvite({
    leadName: lead.name,
    bookingUrl,
    audienceCategory: lead.audienceCategory,
    campaignGeo: lead.campaignGeo,
  });

  const schedule = computeNoResponseSchedule(demoNow, config);
  const modeLabel =
    config.secondReminderMode === "AFTER_FIRST_REMINDER"
      ? `Day ${config.noResponseFirstReminderDays} + ${config.noResponseSecondReminderDays} (after 1st reminder)`
      : `Day ${config.noResponseSecondReminderDays} (from initial message)`;

  const messagesToCreate: Prisma.MessageLogCreateManyInput[] = [
    {
      leadId: lead.id,
      channel: "WHATSAPP_SIMULATED",
      messageType: "BOOKING_INVITE",
      status: "SENT_SIMULATED",
      scheduledFor: demoNow,
      sentAt: demoNow,
      reason: "Initial interview-booking invite triggered automatically on lead intake.",
      body: inviteBody,
      isSimulated: true,
    },
    {
      leadId: lead.id,
      channel: "WHATSAPP_SIMULATED",
      messageType: "NO_RESPONSE_DAY_10",
      status: "QUEUED",
      scheduledFor: schedule.firstReminderAt,
      reason: `No-response reminder #1 (${config.noResponseFirstReminderDays} days after intake if not booked).`,
      body: PLACEHOLDER_TEMPLATES.noResponseDay10({
        leadName: lead.name,
        bookingUrl,
      }),
      isSimulated: true,
    },
    {
      leadId: lead.id,
      channel: "WHATSAPP_SIMULATED",
      messageType: "NO_RESPONSE_DAY_15",
      status: "QUEUED",
      scheduledFor: schedule.secondReminderAt,
      reason: `No-response reminder #2 (${modeLabel} — flag for client confirmation).`,
      body: PLACEHOLDER_TEMPLATES.noResponseDay15({
        leadName: lead.name,
        bookingUrl,
        modeLabel,
      }),
      isSimulated: true,
    },
  ];

  schedule.recurringDates.forEach((dt, idx) => {
    messagesToCreate.push({
      leadId: lead.id,
      channel: "WHATSAPP_SIMULATED",
      messageType: "NO_RESPONSE_RECURRING",
      status: "QUEUED",
      scheduledFor: dt,
      reason: `Recurring ~${config.recurringFollowupIntervalDays}-day no-response follow-up #${idx + 1}.`,
      body: PLACEHOLDER_TEMPLATES.noResponseRecurring({
        leadName: lead.name,
        bookingUrl,
        stepNumber: idx + 1,
      }),
      isSimulated: true,
    });
  });

  if (config.weeklyNurturingEnabled) {
    // Queue up to first 4 weeks in demo to keep DB light while demonstrating 52-week capability
    const previewWeeks = Math.min(config.weeklyNurturingWeeks, 12);
    for (let w = 0; w < previewWeeks; w++) {
      messagesToCreate.push({
        leadId: lead.id,
        channel: "WHATSAPP_SIMULATED",
        messageType: "WEEKLY_NURTURING",
        status: "QUEUED",
        scheduledFor: schedule.weeklyNurturingDates[w],
        reason: `Optional 52-week second-income nurturing demo (Week ${w + 1}).`,
        body: PLACEHOLDER_TEMPLATES.weeklyNurturing({
          leadName: lead.name,
          weekNumber: w + 1,
          bookingUrl,
        }),
        isSimulated: true,
      });
    }
  }

  await prisma.messageLog.createMany({ data: messagesToCreate });

  return {
    lead,
    suppressed: false,
    message: "Lead ingested and simulated WhatsApp booking invite queued/sent.",
  };
}

export async function bookAppointment(input: {
  leadId: string;
  branchId: string;
  slotDate: string;
  slotTime: string;
}) {
  const config = await ensureDefaults();
  const demoNow = getDemoNow(config.demoClockOffsetMinutes);

  const lead = await prisma.lead.findUnique({ where: { id: input.leadId } });
  if (!lead) {
    throw new Error("Lead not found.");
  }

  const suppressed = await prisma.suppressionEntry.findUnique({
    where: { phone: lead.phone },
  });
  if (suppressed || lead.status === "NOT_INTERESTED") {
    throw new Error("This phone number is opted out and cannot book an appointment.");
  }

  const branch = await prisma.branch.findUnique({ where: { id: input.branchId } });
  if (!branch || !branch.isActive) {
    throw new Error("Selected branch is not available.");
  }

  const activeDays = branch.activeDays as number[];
  const timeSlots = branch.timeSlots as string[];
  const slotDateTime = slotToDate(input.slotDate, input.slotTime);

  if (!activeDays.includes(slotDateTime.getDay())) {
    throw new Error("Selected date is not an active interview day for this branch.");
  }
  if (!timeSlots.includes(input.slotTime)) {
    throw new Error("Selected time is not an allowed slot for this branch.");
  }

  const existingBookingsCount = await prisma.appointment.count({
    where: {
      branchId: branch.id,
      slotDate: input.slotDate,
      slotTime: input.slotTime,
      status: { in: ["BOOKED", "ATTENDED"] },
    },
  });

  if (existingBookingsCount >= branch.slotCapacity) {
    throw new Error("This branch slot is already at full capacity. Please pick another slot.");
  }

  // Cancel any prior active booked appointment for this lead if rescheduling
  await prisma.appointment.updateMany({
    where: { leadId: lead.id, status: "BOOKED" },
    data: { status: "CANCELLED" },
  });

  const appointment = await prisma.appointment.create({
    data: {
      leadId: lead.id,
      branchId: branch.id,
      slotDate: input.slotDate,
      slotTime: input.slotTime,
      status: "BOOKED",
      bookedAt: demoNow,
    },
    include: { branch: true },
  });

  await prisma.lead.update({
    where: { id: lead.id },
    data: { status: "BOOKED" },
  });

  // Cancel all pending no-response and weekly nurturing follow-ups
  await prisma.messageLog.updateMany({
    where: {
      leadId: lead.id,
      status: "QUEUED",
      messageType: {
        in: [
          "NO_RESPONSE_DAY_10",
          "NO_RESPONSE_DAY_15",
          "NO_RESPONSE_RECURRING",
          "WEEKLY_NURTURING",
          "NO_SHOW_FOLLOWUP",
        ],
      },
    },
    data: {
      status: "CANCELLED",
      reason: "Cancelled automatically because candidate booked an interview slot.",
    },
  });

  const reminder24hAt = addHours(slotDateTime, -24);
  const reminder2hAt = addHours(slotDateTime, -2);

  await prisma.messageLog.createMany({
    data: [
      {
        leadId: lead.id,
        appointmentId: appointment.id,
        channel: "WHATSAPP_SIMULATED",
        messageType: "BOOKING_CONFIRMATION",
        status: "SENT_SIMULATED",
        scheduledFor: demoNow,
        sentAt: demoNow,
        reason: "Instant booking confirmation after candidate selected branch & slot.",
        body: PLACEHOLDER_TEMPLATES.bookingConfirmation({
          leadName: lead.name,
          branchName: branch.name,
          branchAddress: branch.address,
          slotDate: input.slotDate,
          slotTime: input.slotTime,
        }),
        isSimulated: true,
      },
      {
        leadId: lead.id,
        appointmentId: appointment.id,
        channel: "WHATSAPP_SIMULATED",
        messageType: "REMINDER_24H",
        status: "QUEUED",
        scheduledFor: reminder24hAt,
        reason: "Pre-interview reminder scheduled 1 day (24 hours) before appointment.",
        body: PLACEHOLDER_TEMPLATES.reminder24h({
          leadName: lead.name,
          branchName: branch.name,
          slotDate: input.slotDate,
          slotTime: input.slotTime,
        }),
        isSimulated: true,
      },
      {
        leadId: lead.id,
        appointmentId: appointment.id,
        channel: "WHATSAPP_SIMULATED",
        messageType: "REMINDER_2H",
        status: "QUEUED",
        scheduledFor: reminder2hAt,
        reason: "Pre-interview reminder scheduled 2 hours before appointment.",
        body: PLACEHOLDER_TEMPLATES.reminder2h({
          leadName: lead.name,
          branchName: branch.name,
          slotTime: input.slotTime,
        }),
        isSimulated: true,
      },
    ],
  });

  return appointment;
}

export async function applyManualLeadAction(input: {
  leadId: string;
  action: "ATTENDED" | "NO_SHOW" | "NOT_INTERESTED";
}) {
  const config = await ensureDefaults();
  const demoNow = getDemoNow(config.demoClockOffsetMinutes);

  const lead = await prisma.lead.findUnique({ where: { id: input.leadId } });
  if (!lead) {
    throw new Error("Lead not found.");
  }

  if (input.action === "NOT_INTERESTED") {
    await prisma.suppressionEntry.upsert({
      where: { phone: lead.phone },
      update: { reason: "NOT_INTERESTED", sourceLeadId: lead.id },
      create: {
        phone: lead.phone,
        reason: "NOT_INTERESTED",
        sourceLeadId: lead.id,
        suppressedAt: demoNow,
      },
    });

    await prisma.lead.updateMany({
      where: { phone: lead.phone },
      data: { status: "NOT_INTERESTED" },
    });

    await prisma.appointment.updateMany({
      where: { leadId: lead.id, status: "BOOKED" },
      data: { status: "CANCELLED" },
    });

    await prisma.messageLog.updateMany({
      where: {
        lead: { phone: lead.phone },
        status: "QUEUED",
      },
      data: {
        status: "SUPPRESSED",
        reason: "Suppressed immediately: candidate marked Not Interested.",
      },
    });

    return { status: "NOT_INTERESTED" as LeadStatus };
  }

  if (input.action === "ATTENDED") {
    await prisma.lead.update({
      where: { id: lead.id },
      data: { status: "ATTENDED" },
    });

    await prisma.appointment.updateMany({
      where: { leadId: lead.id, status: "BOOKED" },
      data: { status: "ATTENDED" },
    });

    await prisma.messageLog.updateMany({
      where: { leadId: lead.id, status: "QUEUED" },
      data: {
        status: "CANCELLED",
        reason: "Stopped automated recruitment workflow: candidate attended interview (manual follow-up only).",
      },
    });

    return { status: "ATTENDED" as LeadStatus };
  }

  // NO_SHOW
  await prisma.lead.update({
    where: { id: lead.id },
    data: { status: "NO_SHOW" },
  });

  await prisma.appointment.updateMany({
    where: { leadId: lead.id, status: "BOOKED" },
    data: { status: "NO_SHOW" },
  });

  await prisma.messageLog.updateMany({
    where: {
      leadId: lead.id,
      status: "QUEUED",
      messageType: { in: ["REMINDER_24H", "REMINDER_2H"] },
    },
    data: {
      status: "CANCELLED",
      reason: "Cancelled pre-interview reminder after staff marked No-Show.",
    },
  });

  const followupDate = addDays(demoNow, config.noShowFollowupDays);
  const bookingUrl = `${getBaseUrl()}/book/${lead.id}`;

  await prisma.messageLog.create({
    data: {
      leadId: lead.id,
      channel: "WHATSAPP_SIMULATED",
      messageType: "NO_SHOW_FOLLOWUP",
      status: "QUEUED",
      scheduledFor: followupDate,
      reason: `No-show re-engagement scheduled ${config.noShowFollowupDays} days (1 month) after missed slot.`,
      body: PLACEHOLDER_TEMPLATES.noShowFollowup({
        leadName: lead.name,
        bookingUrl,
      }),
      isSimulated: true,
    },
  });

  return { status: "NO_SHOW" as LeadStatus };
}

export async function processDueMessages() {
  const config = await ensureDefaults();
  const demoNow = getDemoNow(config.demoClockOffsetMinutes);

  const dueMessages = await prisma.messageLog.findMany({
    where: {
      status: "QUEUED",
      scheduledFor: { lte: demoNow },
    },
    include: {
      lead: true,
    },
    orderBy: { scheduledFor: "asc" },
  });

  if (dueMessages.length === 0) {
    return { processed: 0, sent: 0, suppressed: 0, cancelled: 0, demoNow };
  }

  const suppressedPhones = new Set(
    (await prisma.suppressionEntry.findMany({ select: { phone: true } })).map(
      (s) => s.phone
    )
  );

  let sent = 0;
  let suppressed = 0;
  let cancelled = 0;

  for (const msg of dueMessages) {
    if (
      suppressedPhones.has(msg.lead.phone) ||
      msg.lead.status === "NOT_INTERESTED"
    ) {
      await prisma.messageLog.update({
        where: { id: msg.id },
        data: {
          status: "SUPPRESSED",
          reason: `${msg.reason} [Blocked at send-time by suppression check]`,
        },
      });
      suppressed++;
      continue;
    }

    if (msg.lead.status === "ATTENDED") {
      await prisma.messageLog.update({
        where: { id: msg.id },
        data: {
          status: "CANCELLED",
          reason: "Cancelled: lead already marked Attended.",
        },
      });
      cancelled++;
      continue;
    }

    const isNoResponseType: MessageType[] = [
      "NO_RESPONSE_DAY_10",
      "NO_RESPONSE_DAY_15",
      "NO_RESPONSE_RECURRING",
      "WEEKLY_NURTURING",
    ];
    if (
      isNoResponseType.includes(msg.messageType) &&
      msg.lead.status === "BOOKED"
    ) {
      await prisma.messageLog.update({
        where: { id: msg.id },
        data: {
          status: "CANCELLED",
          reason: "Cancelled: lead is already booked.",
        },
      });
      cancelled++;
      continue;
    }

    await prisma.messageLog.update({
      where: { id: msg.id },
      data: {
        status: "SENT_SIMULATED",
        sentAt: demoNow,
      },
    });

    if (isNoResponseType.includes(msg.messageType) && msg.lead.status === "NEW") {
      await prisma.lead.update({
        where: { id: msg.lead.id },
        data: { status: "NO_RESPONSE" },
      });
    }

    sent++;
  }

  return {
    processed: dueMessages.length,
    sent,
    suppressed,
    cancelled,
    demoNow,
  };
}

/**
 * Seeds the full 500-lead test scenario:
 * - 150 booked/responded (including a 9-interviews-in-one-day test case, attended, and no-show)
 * - 50 marked Not Interested (with suppression list + re-import suppression example)
 * - 300 No Response (with Day-10, Day-15, and optional weekly nurturing messages)
 */
export async function seedDemoScenario() {
  await prisma.messageLog.deleteMany();
  await prisma.appointment.deleteMany();
  await prisma.lead.deleteMany();
  await prisma.suppressionEntry.deleteMany();
  await prisma.branch.deleteMany();
  await prisma.crmConfig.deleteMany();

  const config = await ensureDefaults();
  const branches = await prisma.branch.findMany({ orderBy: { name: "asc" } });
  const now = new Date();
  const baseUrl = getBaseUrl();

  const firstNames = [
    "Sunita", "Kavita", "Meena", "Rekha", "Anjali", "Prakash", "Ramesh",
    "Suresh", "Vandana", "Seema", "Rajesh", "Usha", "Neha", "Pooja", "Mohan",
    "Lata", "Ashok", "Geeta", "Deepa", "Vijay",
  ];
  const lastNames = [
    "Patil", "Kulkarni", "Sharma", "Deshmukh", "Joshi", "Naik", "Verma",
    "Sawant", "Chavan", "Kadam", "Gupta", "Rao", "Iyer", "More", "Shinde",
  ];

  // Collect upcoming dates per branch
  const branchDates = branches.map((b) => ({
    branch: b,
    dates: getUpcomingBranchDates(b.activeDays as number[], addDays(now, 1), 28),
    slots: b.timeSlots as string[],
  }));

  // Guarantee a specific target date with 9 interviews booked in a single day
  const nineBookingsDate = branchDates[0].dates[0] || formatDateYYYYMMDD(addDays(now, 2));

  // 1. Create 500 leads in bulk for speed
  const leadRows: Prisma.LeadCreateManyInput[] = [];
  for (let i = 0; i < 500; i++) {
    const fn = firstNames[i % firstNames.length];
    const ln = lastNames[(i * 3) % lastNames.length];
    const phone = `+9198200${String(10000 + i).slice(-5)}`;
    const campaignGeo: CampaignGeo = i % 2 === 0 ? "THANE_10KM" : "PAN_INDIA";
    const audienceCategory: AudienceCategory =
      i % 3 === 0 ? "RETIRED" : "HOUSEWIFE_35_PLUS";

    let status: LeadStatus = "NO_RESPONSE";
    let notes: string | null = null;
    let createdAt = addDays(now, -(i % 14) - 1);

    if (i < 150) {
      if (i === 148) {
        status = "ATTENDED";
        notes = "Showcase: Attended interview — automated follow-ups stopped.";
      } else if (i === 149) {
        status = "NO_SHOW";
        notes = "Showcase: No-show — 1-month follow-up scheduled.";
      } else {
        status = "BOOKED";
        if (i < 9) {
          notes = `Showcase: Part of 9 interviews booked on ${nineBookingsDate}.`;
        }
      }
    } else if (i < 200) {
      status = "NOT_INTERESTED";
      if (i === 150) {
        notes = "Showcase: Opted out & re-imported — blocked by suppression list.";
      }
    } else {
      status = "NO_RESPONSE";
      createdAt = addDays(now, -16);
      if (i === 200) {
        notes = "Showcase: No-response lead with Day-10, Day-15 & optional weekly nurturing.";
      }
    }

    leadRows.push({
      id: `seed-lead-${String(i + 1).padStart(3, "0")}`,
      name: `${fn} ${ln}`,
      phone,
      campaignGeo,
      audienceCategory,
      source: i % 5 === 0 ? "GOOGLE_FORM_SIMULATED" : "META_AD_SIMULATED",
      status,
      notes,
      createdAt,
    });
  }

  await prisma.lead.createMany({ data: leadRows });

  // 2. Suppression list for the 50 Not Interested leads (indices 150..199)
  const suppressionRows: Prisma.SuppressionEntryCreateManyInput[] = [];
  for (let i = 150; i < 200; i++) {
    suppressionRows.push({
      phone: leadRows[i].phone,
      reason: "NOT_INTERESTED",
      sourceLeadId: leadRows[i].id,
      suppressedAt: addDays(now, -5),
    });
  }
  await prisma.suppressionEntry.createMany({ data: suppressionRows });

  // 3. Appointments for the 150 booked/attended/no-show leads
  const appointmentRows: Prisma.AppointmentCreateManyInput[] = [];
  for (let i = 0; i < 150; i++) {
    const leadId = leadRows[i].id!;
    let bIdx = i % branches.length;
    let slotDate: string;
    let slotTime: string;

    if (i < 9) {
      // 9 interviews booked on the same day across branches (schedule test case)
      bIdx = i % branches.length;
      slotDate = nineBookingsDate;
      const slots = branchDates[bIdx].slots;
      slotTime = slots[Math.floor(i / branches.length) % slots.length];
    } else {
      const bd = branchDates[bIdx];
      slotDate = bd.dates[(i >> 1) % bd.dates.length];
      slotTime = bd.slots[i % bd.slots.length];
    }

    appointmentRows.push({
      id: `seed-appt-${String(i + 1).padStart(3, "0")}`,
      leadId,
      branchId: branches[bIdx].id,
      slotDate,
      slotTime,
      status:
        i === 148 ? "ATTENDED" : i === 149 ? "NO_SHOW" : "BOOKED",
      bookedAt: addDays(now, -1),
    });
  }
  await prisma.appointment.createMany({ data: appointmentRows });

  // 4. Showcase message logs (reminders, no-response, no-show, weekly nurturing, suppression)
  const msgRows: Prisma.MessageLogCreateManyInput[] = [];

  // Booked lead #1 (with 24h & 2h reminders)
  const appt0 = appointmentRows[0];
  const appt0Date = slotToDate(appt0.slotDate, appt0.slotTime);
  msgRows.push(
    {
      leadId: leadRows[0].id!,
      appointmentId: appt0.id,
      messageType: "BOOKING_INVITE",
      status: "SENT_SIMULATED",
      scheduledFor: addDays(now, -2),
      sentAt: addDays(now, -2),
      reason: "Initial WhatsApp booking invite on Meta lead intake.",
      body: PLACEHOLDER_TEMPLATES.bookingInvite({
        leadName: leadRows[0].name,
        bookingUrl: `${baseUrl}/book/${leadRows[0].id}`,
        audienceCategory: leadRows[0].audienceCategory,
        campaignGeo: leadRows[0].campaignGeo,
      }),
    },
    {
      leadId: leadRows[0].id!,
      appointmentId: appt0.id,
      messageType: "BOOKING_CONFIRMATION",
      status: "SENT_SIMULATED",
      scheduledFor: addDays(now, -1),
      sentAt: addDays(now, -1),
      reason: "Instant booking confirmation.",
      body: PLACEHOLDER_TEMPLATES.bookingConfirmation({
        leadName: leadRows[0].name,
        branchName: branches[0].name,
        branchAddress: branches[0].address,
        slotDate: appt0.slotDate,
        slotTime: appt0.slotTime,
      }),
    },
    {
      leadId: leadRows[0].id!,
      appointmentId: appt0.id,
      messageType: "REMINDER_24H",
      status: "QUEUED",
      scheduledFor: addHours(appt0Date, -24),
      reason: "Pre-interview reminder scheduled 1 day before appointment.",
      body: PLACEHOLDER_TEMPLATES.reminder24h({
        leadName: leadRows[0].name,
        branchName: branches[0].name,
        slotDate: appt0.slotDate,
        slotTime: appt0.slotTime,
      }),
    },
    {
      leadId: leadRows[0].id!,
      appointmentId: appt0.id,
      messageType: "REMINDER_2H",
      status: "QUEUED",
      scheduledFor: addHours(appt0Date, -2),
      reason: "Pre-interview reminder scheduled 2 hours before appointment.",
      body: PLACEHOLDER_TEMPLATES.reminder2h({
        leadName: leadRows[0].name,
        branchName: branches[0].name,
        slotTime: appt0.slotTime,
      }),
    }
  );

  // Attended lead #149 (index 148)
  msgRows.push({
    leadId: leadRows[148].id!,
    appointmentId: appointmentRows[148].id,
    messageType: "NO_RESPONSE_DAY_10",
    status: "CANCELLED",
    scheduledFor: addDays(now, 5),
    reason: "Automated recruitment workflow stopped after staff marked Attended.",
    body: "[CANCELLED] Lead attended interview.",
  });

  // No-Show lead #150 (index 149) -> 1 month follow-up
  msgRows.push({
    leadId: leadRows[149].id!,
    appointmentId: appointmentRows[149].id,
    messageType: "NO_SHOW_FOLLOWUP",
    status: "QUEUED",
    scheduledFor: addDays(now, config.noShowFollowupDays),
    reason: "No-show follow-up scheduled 1 month (30 days) after missed interview.",
    body: PLACEHOLDER_TEMPLATES.noShowFollowup({
      leadName: leadRows[149].name,
      bookingUrl: `${baseUrl}/book/${leadRows[149].id}`,
    }),
  });

  // Suppressed lead re-import showcase (index 150)
  msgRows.push({
    leadId: leadRows[150].id!,
    messageType: "BOOKING_INVITE",
    status: "SUPPRESSED",
    scheduledFor: addDays(now, -1),
    reason: "Re-import blocked by suppression list — zero messages sent.",
    body: "[SUPPRESSED - NOT SENT] Phone number opted out earlier.",
  });

  // No-response showcase (index 200..210)
  for (let i = 200; i < 210; i++) {
    const l = leadRows[i];
    const url = `${baseUrl}/book/${l.id}`;
    msgRows.push(
      {
        leadId: l.id!,
        messageType: "BOOKING_INVITE",
        status: "SENT_SIMULATED",
        scheduledFor: addDays(now, -16),
        sentAt: addDays(now, -16),
        reason: "Initial WhatsApp booking invite.",
        body: PLACEHOLDER_TEMPLATES.bookingInvite({
          leadName: l.name,
          bookingUrl: url,
          audienceCategory: l.audienceCategory,
          campaignGeo: l.campaignGeo,
        }),
      },
      {
        leadId: l.id!,
        messageType: "NO_RESPONSE_DAY_10",
        status: "SENT_SIMULATED",
        scheduledFor: addDays(now, -6),
        sentAt: addDays(now, -6),
        reason: "Day-10 no-response reminder.",
        body: PLACEHOLDER_TEMPLATES.noResponseDay10({
          leadName: l.name,
          bookingUrl: url,
        }),
      },
      {
        leadId: l.id!,
        messageType: "NO_RESPONSE_DAY_15",
        status: "SENT_SIMULATED",
        scheduledFor: addDays(now, -1),
        sentAt: addDays(now, -1),
        reason: "Day-15 no-response reminder (from initial message).",
        body: PLACEHOLDER_TEMPLATES.noResponseDay15({
          leadName: l.name,
          bookingUrl: url,
          modeLabel: "Day 15 (from initial)",
        }),
      },
      {
        leadId: l.id!,
        messageType: "WEEKLY_NURTURING",
        status: "QUEUED",
        scheduledFor: addDays(now, 5),
        reason: "Optional 52-week second-income nurturing demo (requires client approval).",
        body: PLACEHOLDER_TEMPLATES.weeklyNurturing({
          leadName: l.name,
          weekNumber: 3,
          bookingUrl: url,
        }),
      }
    );
  }

  await prisma.messageLog.createMany({ data: msgRows });

  return {
    totalLeads: 500,
    bookedOrAttendedOrNoShow: 150,
    notInterestedSuppressed: 50,
    noResponse: 300,
    nineBookingsDate,
  };
}

export async function getDashboardData(filters?: {
  status?: string;
  search?: string;
  date?: string;
}) {
  const config = await ensureDefaults();
  const demoNow = getDemoNow(config.demoClockOffsetMinutes);

  const statusParam = filters?.status;
  const searchParam = filters?.search?.trim() || "";
  const dateParam = filters?.date?.trim() || "";

  const [
    statusCountsRaw,
    suppressionCount,
    branches,
    leads,
    appointments,
    messages,
  ] = await Promise.all([
    prisma.lead.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.suppressionEntry.count(),
    prisma.branch.findMany({ orderBy: { name: "asc" } }),
    prisma.lead.findMany({
      where: {
        ...(statusParam && statusParam !== "ALL"
          ? { status: statusParam as LeadStatus }
          : {}),
        ...(searchParam
          ? {
              OR: [
                { name: { contains: searchParam, mode: "insensitive" } },
                { phone: { contains: searchParam } },
              ],
            }
          : {}),
      },
      include: {
        appointments: {
          include: { branch: true },
          orderBy: { bookedAt: "desc" },
          take: 1,
        },
        _count: { select: { messages: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.appointment.findMany({
      where: {
        status: { in: ["BOOKED", "ATTENDED", "NO_SHOW"] },
        ...(dateParam ? { slotDate: dateParam } : {}),
      },
      include: {
        lead: true,
        branch: true,
      },
      orderBy: [{ slotDate: "asc" }, { slotTime: "asc" }],
      take: 200,
    }),
    prisma.messageLog.findMany({
      include: {
        lead: { select: { id: true, name: true, phone: true, status: true } },
      },
      orderBy: { scheduledFor: "desc" },
      take: 100,
    }),
  ]);

  const counts: Record<string, number> = {
    NEW: 0,
    BOOKED: 0,
    ATTENDED: 0,
    NO_SHOW: 0,
    NOT_INTERESTED: 0,
    NO_RESPONSE: 0,
  };
  let totalLeads = 0;
  for (const row of statusCountsRaw) {
    counts[row.status] = row._count._all;
    totalLeads += row._count._all;
  }

  // Ensure all Prisma Date objects are serialized to ISO strings for SSG/RSC & JSON parity
  return JSON.parse(
    JSON.stringify({
      demoNow: demoNow.toISOString(),
      config,
      counts,
      totalLeads,
      suppressionCount,
      branches,
      leads,
      appointments,
      messages,
    })
  );
}
