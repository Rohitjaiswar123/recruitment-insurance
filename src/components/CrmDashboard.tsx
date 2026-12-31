"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Database,
  ExternalLink,
  FastForward,
  MessageSquare,
  PhoneOff,
  RefreshCw,
  RotateCcw,
  Settings,
  UserCheck,
  UserPlus,
  UserX,
  AlertTriangle,
  HelpCircle,
  X,
} from "lucide-react";

interface BranchItem {
  id: string;
  name: string;
  address: string;
  activeDays: number[];
  timeSlots: string[];
  slotCapacity: number;
  isPlaceholder: boolean;
}

interface CrmConfigItem {
  noResponseFirstReminderDays: number;
  noResponseSecondReminderDays: number;
  secondReminderMode: "FROM_INITIAL" | "AFTER_FIRST_REMINDER";
  recurringFollowupIntervalDays: number;
  maxRecurringFollowups: number;
  weeklyNurturingEnabled: boolean;
  weeklyNurturingWeeks: number;
  noShowFollowupDays: number;
  demoClockOffsetMinutes: number;
  metaDailyBudgetInr: number;
  metaMonthlyBudgetInr: number;
}

interface LeadItem {
  id: string;
  name: string;
  phone: string;
  campaignGeo: "THANE_10KM" | "PAN_INDIA";
  audienceCategory: "HOUSEWIFE_35_PLUS" | "RETIRED";
  source: string;
  status: string;
  notes: string | null;
  createdAt: string;
  appointments: Array<{
    id: string;
    slotDate: string;
    slotTime: string;
    status: string;
    branch: { name: string; address: string };
  }>;
  _count: { messages: number };
}

interface AppointmentItem {
  id: string;
  slotDate: string;
  slotTime: string;
  status: string;
  lead: {
    id: string;
    name: string;
    phone: string;
    campaignGeo: string;
    audienceCategory: string;
    status: string;
  };
  branch: {
    id: string;
    name: string;
    address: string;
  };
}

interface MessageLogItem {
  id: string;
  messageType: string;
  status: string;
  scheduledFor: string;
  sentAt: string | null;
  reason: string;
  body: string;
  isSimulated: boolean;
  lead: {
    id: string;
    name: string;
    phone: string;
    status: string;
  };
}

interface DashboardResponse {
  demoNow: string;
  config: CrmConfigItem;
  counts: Record<string, number>;
  totalLeads: number;
  suppressionCount: number;
  branches: BranchItem[];
  leads: LeadItem[];
  appointments: AppointmentItem[];
  messages: MessageLogItem[];
}

const STATUS_BADGES: Record<string, string> = {
  NEW: "bg-sky-100 text-sky-800",
  BOOKED: "bg-indigo-100 text-indigo-800",
  ATTENDED: "bg-emerald-100 text-emerald-800",
  NO_SHOW: "bg-amber-100 text-amber-800",
  NOT_INTERESTED: "bg-rose-100 text-rose-800",
  NO_RESPONSE: "bg-slate-200 text-slate-800",
};

const MSG_STATUS_BADGES: Record<string, string> = {
  SENT_SIMULATED: "bg-emerald-100 text-emerald-800",
  QUEUED: "bg-indigo-100 text-indigo-800",
  CANCELLED: "bg-slate-200 text-slate-700",
  SUPPRESSED: "bg-rose-100 text-rose-800",
};

export function CrmDashboard({
  initialData = null,
}: {
  initialData?: DashboardResponse | null;
}) {
  const [data, setData] = useState<DashboardResponse | null>(initialData);
  const [loading, setLoading] = useState(!initialData);
  const skipInitialFetch = useRef(Boolean(initialData));
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [activeTab, setActiveTab] = useState<
    "schedule" | "leads" | "messages" | "config"
  >("schedule");

  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedDateFilter, setSelectedDateFilter] = useState("");
  const [showHowToTest, setShowHowToTest] = useState(false);
  const [startupCountdown, setStartupCountdown] = useState(5);

  useEffect(() => {
    if (!(loading && !data)) return;
    const timer = setInterval(() => {
      setStartupCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [loading, data]);

  useEffect(() => {
    if (!showHowToTest) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowHowToTest(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showHowToTest]);

  // Mock Lead Intake Form state
  const [intakeName, setIntakeName] = useState("");
  const [intakePhone, setIntakePhone] = useState("");
  const [intakeGeo, setIntakeGeo] = useState<"THANE_10KM" | "PAN_INDIA">("THANE_10KM");
  const [intakeAudience, setIntakeAudience] = useState<
    "HOUSEWIFE_35_PLUS" | "RETIRED"
  >("HOUSEWIFE_35_PLUS");
  const [intakeSource, setIntakeSource] = useState("MOCK_META_AD");

  const fetchDashboard = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      if (selectedDateFilter) params.set("date", selectedDateFilter);

      const res = await fetch(`/api/dashboard?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load dashboard");
      setData(json);
    } catch (e) {
      setBanner({
        type: "err",
        text: e instanceof Error ? e.message : "Failed to load dashboard",
      });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery, selectedDateFilter]);

  useEffect(() => {
    if (
      skipInitialFetch.current &&
      statusFilter === "ALL" &&
      !searchQuery.trim() &&
      !selectedDateFilter
    ) {
      skipInitialFetch.current = false;
      return;
    }
    skipInitialFetch.current = false;

    let active = true;
    const params = new URLSearchParams();
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (searchQuery.trim()) params.set("search", searchQuery.trim());
    if (selectedDateFilter) params.set("date", selectedDateFilter);

    fetch(`/api/dashboard?${params.toString()}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load dashboard");
        return json;
      })
      .then((json) => {
        if (active) setData(json);
      })
      .catch((e) => {
        if (active) {
          setBanner({
            type: "err",
            text: e instanceof Error ? e.message : "Failed to load dashboard",
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [statusFilter, searchQuery, selectedDateFilter]);

  // Group appointment counts by date for quick date-wise selector
  const dateSummary = useMemo(() => {
    if (!data) return [];
    const map = new Map<string, number>();
    for (const appt of data.appointments) {
      map.set(appt.slotDate, (map.get(appt.slotDate) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [data]);

  async function handleSeed500() {
    setBusyAction("seed");
    setBanner(null);
    try {
      const res = await fetch("/api/seed", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Seed failed");
      setSelectedDateFilter("");
      setBanner({
        type: "ok",
        text: `Seeded ${json.totalLeads} leads (${json.bookedOrAttendedOrNoShow} booked/attended/no-show, ${json.notInterestedSuppressed} opted-out/suppressed, ${json.noResponse} no-response). 9-interview test date: ${json.nineBookingsDate}.`,
      });
      await fetchDashboard();
    } catch (e) {
      setBanner({
        type: "err",
        text: e instanceof Error ? e.message : "Seed failed",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDemoClock(
    action: "advance" | "reset" | "run_due",
    minutes?: number
  ) {
    setBusyAction(`clock-${action}-${minutes || 0}`);
    setBanner(null);
    try {
      const res = await fetch("/api/demo-clock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, minutes }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Demo clock failed");
      setBanner({
        type: "ok",
        text: `Demo clock updated (${new Date(json.demoNow).toLocaleString()}). Processed ${json.processed} due messages: ${json.sent} simulated sent, ${json.suppressed} suppressed, ${json.cancelled} cancelled.`,
      });
      await fetchDashboard();
    } catch (e) {
      setBanner({
        type: "err",
        text: e instanceof Error ? e.message : "Demo clock failed",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleIntakeSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusyAction("intake");
    setBanner(null);
    try {
      const res = await fetch("/api/leads/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: intakeName,
          phone: intakePhone,
          campaignGeo: intakeGeo,
          audienceCategory: intakeAudience,
          source: intakeSource,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Intake failed");
      setIntakeName("");
      setIntakePhone("");
      setBanner({
        type: json.suppressed ? "err" : "ok",
        text: json.suppressed
          ? `Suppression Check Triggered: ${json.message}`
          : `Lead ingested! Simulated WhatsApp booking link ready at /book/${json.lead.id}`,
      });
      await fetchDashboard();
    } catch (e) {
      setBanner({
        type: "err",
        text: e instanceof Error ? e.message : "Intake failed",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleLeadAction(
    leadId: string,
    action: "ATTENDED" | "NO_SHOW" | "NOT_INTERESTED"
  ) {
    setBusyAction(`lead-${leadId}-${action}`);
    setBanner(null);
    try {
      const res = await fetch(`/api/leads/${leadId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Action failed");
      setBanner({
        type: "ok",
        text: `Lead updated to ${json.status}. Automated messages updated accordingly.`,
      });
      await fetchDashboard();
    } catch (e) {
      setBanner({
        type: "err",
        text: e instanceof Error ? e.message : "Action failed",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveConfig(patch: Partial<CrmConfigItem>) {
    setBusyAction("config");
    setBanner(null);
    try {
      const res = await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: patch }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Config update failed");
      setBanner({
        type: "ok",
        text: "Automation rules saved.",
      });
      await fetchDashboard();
    } catch (e) {
      setBanner({
        type: "err",
        text: e instanceof Error ? e.message : "Config update failed",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveBranch(branch: BranchItem) {
    setBusyAction(`branch-${branch.id}`);
    setBanner(null);
    try {
      const res = await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branch: {
            id: branch.id,
            name: branch.name,
            address: branch.address,
            activeDays: branch.activeDays,
            timeSlots: branch.timeSlots,
            slotCapacity: Number(branch.slotCapacity),
            isPlaceholder: false,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Branch update failed");
      setBanner({
        type: "ok",
        text: `Saved branch "${branch.name}".`,
      });
      await fetchDashboard();
    } catch (e) {
      setBanner({
        type: "err",
        text: e instanceof Error ? e.message : "Branch update failed",
      });
    } finally {
      setBusyAction(null);
    }
  }

  if (loading && !data) {
    const progressPct = Math.min(95, Math.max(15, ((5 - startupCountdown) / 5) * 90));
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6 max-w-sm w-full text-center space-y-4">
          <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
            <RefreshCw className="w-5 h-5 animate-spin" />
          </div>
          <div className="space-y-1">
            <h1 className="text-sm font-semibold text-slate-900">
              Loading Recruitment Lead-to-Interview CRM...
            </h1>
            <p className="text-xs text-slate-500">
              Connecting to database &amp; preparing demo schedule
            </p>
          </div>
          <div className="space-y-2">
            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-600 rounded-full transition-all duration-700 ease-out"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-xs font-medium text-slate-700 tabular-nums">
              <Clock className="w-3.5 h-3.5 text-indigo-600" />
              {startupCountdown > 0
                ? `Starting in ${startupCountdown}s...`
                : "Almost ready..."}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900">
                Recruitment Lead-to-Interview CRM
              </h1>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                SIMULATED DEMO
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Part-time, work-from-home, incentive-based recruitment workflow • Target:
              Housewives 35+ &amp; Retired • Thane (~10 km) &amp; Pan-India
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs bg-slate-100 border border-slate-200 px-2.5 py-1.5 rounded-lg text-slate-700">
              Meta Ads Context: ₹{data?.config.metaDailyBudgetInr ?? 300}/day (~₹
              {data?.config.metaMonthlyBudgetInr ?? 9000}/mo + agency fees)
            </span>
            <button
              type="button"
              onClick={() => setShowHowToTest(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              How to test this complete flow
            </button>
            <button
              type="button"
              onClick={handleSeed500}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
            >
              <Database className="w-3.5 h-3.5" />
              {busyAction === "seed" ? "Seeding 500..." : "Seed 500-Lead Scenario"}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Demo Disclaimer */}
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong>Demo Mode Notice:</strong> Meta Lead Ads, Google Forms intake, and
            WhatsApp messages are <strong>SIMULATED</strong>. All message copy and the 3
            branch schedules are <strong>placeholder defaults</strong> awaiting client
            confirmation (real templates, branch addresses/days, WhatsApp provider, Day-15
            timing rule, and 52-week nurturing approval).
          </div>
        </div>

        {banner && (
          <div
            className={`rounded-xl p-3.5 text-sm border ${
              banner.type === "ok"
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-rose-50 border-rose-200 text-rose-900"
            }`}
          >
            {banner.text}
          </div>
        )}

        {/* Demo Clock Bar */}
        <section className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Clock className="w-4 h-4 text-indigo-600" />
            <div className="text-xs">
              <span className="text-slate-500">Demo Clock: </span>
              <span className="font-semibold text-slate-900" suppressHydrationWarning>
                {data ? new Date(data.demoNow).toLocaleString() : "—"}
              </span>
              {data && data.config.demoClockOffsetMinutes > 0 && (
                <span className="ml-2 text-indigo-600 font-medium">
                  (+{Math.round(data.config.demoClockOffsetMinutes / 60)}h offset)
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: "+2 Hours", mins: 120 },
              { label: "+1 Day", mins: 60 * 24 },
              { label: "+10 Days", mins: 60 * 24 * 10 },
              { label: "+15 Days", mins: 60 * 24 * 15 },
              { label: "+30 Days (1 Mo)", mins: 60 * 24 * 30 },
            ].map((btn) => (
              <button
                key={btn.label}
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleDemoClock("advance", btn.mins)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <FastForward className="w-3 h-3 text-indigo-600" />
                {btn.label}
              </button>
            ))}
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleDemoClock("run_due")}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className="w-3 h-3" /> Run Due Messages
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleDemoClock("reset")}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3" /> Reset Clock
            </button>
          </div>
        </section>

        {/* KPI Cards */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            {
              label: "Total Leads",
              value: data?.totalLeads ?? 0,
              tone: "text-slate-900",
              status: "ALL",
            },
            {
              label: "Booked",
              value: data?.counts.BOOKED ?? 0,
              tone: "text-indigo-700",
              status: "BOOKED",
            },
            {
              label: "Attended",
              value: data?.counts.ATTENDED ?? 0,
              tone: "text-emerald-700",
              status: "ATTENDED",
            },
            {
              label: "No-Show",
              value: data?.counts.NO_SHOW ?? 0,
              tone: "text-amber-700",
              status: "NO_SHOW",
            },
            {
              label: "No Response",
              value: data?.counts.NO_RESPONSE ?? 0,
              tone: "text-slate-700",
              status: "NO_RESPONSE",
            },
            {
              label: "Suppressed / Opt-Out",
              value: data?.suppressionCount ?? 0,
              tone: "text-rose-700",
              status: "NOT_INTERESTED",
            },
          ].map((kpi) => {
            const isSelected = activeTab === "leads" && statusFilter === kpi.status;
            return (
              <button
                key={kpi.label}
                type="button"
                onClick={() => {
                  setStatusFilter(kpi.status);
                  setActiveTab("leads");
                }}
                className={`text-left bg-white rounded-xl p-3.5 transition cursor-pointer hover:border-indigo-300 hover:shadow-sm ${
                  isSelected
                    ? "border-2 border-indigo-500 ring-2 ring-indigo-100"
                    : "border border-slate-200"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-medium text-slate-500">
                    {kpi.label}
                  </span>
                  <span className="text-[10px] font-medium text-indigo-600">
                    View →
                  </span>
                </div>
                <div className={`text-2xl font-bold mt-1 ${kpi.tone}`}>
                  {kpi.value}
                </div>
              </button>
            );
          })}
        </section>

        {/* Navigation Tabs */}
        <nav className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
          {[
            { id: "schedule", label: "Date-Wise Schedule", icon: Calendar },
            { id: "leads", label: "Leads & Intake Simulator", icon: UserPlus },
            { id: "messages", label: "Simulated Message History", icon: MessageSquare },
            { id: "config", label: "Branches & Automation Rules", icon: Settings },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
                  active
                    ? "bg-indigo-600 text-white"
                    : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Tab 1: Date-Wise Schedule */}
        {activeTab === "schedule" && (
          <section className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  Date-Wise Interview Schedule
                </h2>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={selectedDateFilter}
                    onChange={(e) => setSelectedDateFilter(e.target.value)}
                    className="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5"
                  />
                  {selectedDateFilter && (
                    <button
                      type="button"
                      onClick={() => setSelectedDateFilter("")}
                      className="text-xs text-indigo-600 hover:underline"
                    >
                      Show all dates
                    </button>
                  )}
                </div>
              </div>

              {dateSummary.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {dateSummary.slice(0, 10).map(([dt, count]) => (
                    <button
                      key={dt}
                      type="button"
                      onClick={() =>
                        setSelectedDateFilter(selectedDateFilter === dt ? "" : dt)
                      }
                      className={`text-[11px] px-2.5 py-1 rounded-full border transition ${
                        selectedDateFilter === dt
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {dt}: <strong>{count}</strong> booked
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Date &amp; Time</th>
                      <th className="px-4 py-3 font-semibold">Candidate</th>
                      <th className="px-4 py-3 font-semibold">Branch &amp; Location</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold text-right">
                        Staff Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data?.appointments.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                          No appointments found. Seed the 500-lead scenario or book a lead slot.
                        </td>
                      </tr>
                    ) : (
                      data?.appointments.map((appt) => (
                        <tr key={appt.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-semibold text-slate-900">{appt.slotDate}</div>
                            <div className="text-slate-500">{appt.slotTime}</div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">
                              {appt.lead.name}
                            </div>
                            <div className="text-slate-500">{appt.lead.phone}</div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-800">
                              {appt.branch.name}
                            </div>
                            <div className="text-slate-500 text-[11px]">
                              {appt.branch.address}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                STATUS_BADGES[appt.status] || "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {appt.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                            <button
                              type="button"
                              onClick={() => handleLeadAction(appt.lead.id, "ATTENDED")}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-medium"
                            >
                              <UserCheck className="w-3 h-3" /> Attended
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLeadAction(appt.lead.id, "NO_SHOW")}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-50 text-amber-700 hover:bg-amber-100 font-medium"
                            >
                              <UserX className="w-3 h-3" /> No-Show
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleLeadAction(appt.lead.id, "NOT_INTERESTED")
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 font-medium"
                            >
                              <PhoneOff className="w-3 h-3" /> Not Interested
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* Tab 2: Leads & Intake Simulator */}
        {activeTab === "leads" && (
          <section className="grid lg:grid-cols-3 gap-6">
            {/* Simulator Form */}
            <form
              onSubmit={handleIntakeSubmit}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit"
            >
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Simulated Meta Ad / Lead Form Intake
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automatically checks suppression list, saves lead, and queues simulated
                  WhatsApp booking link.
                </p>
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Candidate Name
                  </label>
                  <input
                    required
                    value={intakeName}
                    onChange={(e) => setIntakeName(e.target.value)}
                    placeholder="e.g. Sunita Deshmukh"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Phone Number (try an opted-out number to test suppression)
                  </label>
                  <input
                    required
                    value={intakePhone}
                    onChange={(e) => setIntakePhone(e.target.value)}
                    placeholder="e.g. 9820010150"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Campaign Geography
                  </label>
                  <select
                    value={intakeGeo}
                    onChange={(e) =>
                      setIntakeGeo(e.target.value as "THANE_10KM" | "PAN_INDIA")
                    }
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  >
                    <option value="THANE_10KM">Thane &amp; ~10 km radius</option>
                    <option value="PAN_INDIA">Pan-India</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Audience Category
                  </label>
                  <select
                    value={intakeAudience}
                    onChange={(e) =>
                      setIntakeAudience(
                        e.target.value as "HOUSEWIFE_35_PLUS" | "RETIRED"
                      )
                    }
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  >
                    <option value="HOUSEWIFE_35_PLUS">Housewife (35+)</option>
                    <option value="RETIRED">Retired</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Simulated Source
                  </label>
                  <select
                    value={intakeSource}
                    onChange={(e) => setIntakeSource(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  >
                    <option value="MOCK_META_AD">Meta Lead Ad (Simulated)</option>
                    <option value="GOOGLE_FORM_SIMULATED">
                      Google Form Import (Simulated)
                    </option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={busyAction !== null}
                className="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
              >
                {busyAction === "intake"
                  ? "Ingesting..."
                  : "Simulate Lead Intake & Send Invite"}
              </button>
            </form>

            {/* Lead List */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name or phone..."
                  className="text-xs border border-slate-300 rounded-lg px-3 py-1.5 w-56"
                />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="text-xs border border-slate-300 rounded-lg px-3 py-1.5"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="NEW">New</option>
                  <option value="BOOKED">Booked</option>
                  <option value="ATTENDED">Attended</option>
                  <option value="NO_SHOW">No-Show</option>
                  <option value="NO_RESPONSE">No Response</option>
                  <option value="NOT_INTERESTED">Not Interested</option>
                </select>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Lead</th>
                      <th className="px-4 py-2.5 font-semibold">Campaign</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data?.leads.map((lead) => (
                      <tr key={lead.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{lead.name}</div>
                          <div className="text-slate-500">{lead.phone}</div>
                          {lead.notes && (
                            <div className="text-[11px] text-indigo-700 mt-0.5">
                              {lead.notes}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div>
                            {lead.campaignGeo === "THANE_10KM" ? "Thane ~10km" : "Pan-India"}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {lead.audienceCategory === "HOUSEWIFE_35_PLUS"
                              ? "Housewife 35+"
                              : "Retired"}{" "}
                            • {lead.source}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              STATUS_BADGES[lead.status] || "bg-slate-100"
                            }`}
                          >
                            {lead.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                          <Link
                            href={`/book/${lead.id}`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-medium"
                          >
                            <ExternalLink className="w-3 h-3" /> Booking Link
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleLeadAction(lead.id, "ATTENDED")}
                            className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          >
                            Attended
                          </button>
                          <button
                            type="button"
                            onClick={() => handleLeadAction(lead.id, "NO_SHOW")}
                            className="px-2 py-1 rounded bg-amber-50 text-amber-700 hover:bg-amber-100"
                          >
                            No-Show
                          </button>
                          <button
                            type="button"
                            onClick={() => handleLeadAction(lead.id, "NOT_INTERESTED")}
                            className="px-2 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100"
                          >
                            Opt-Out
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* Tab 3: Simulated Message History */}
        {activeTab === "messages" && (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Simulated WhatsApp Message Queue &amp; Audit History
              </h2>
              <span className="text-xs text-slate-500">
                Showing latest 100 entries (all messages marked SIMULATED)
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {data?.messages.map((msg) => (
                <div key={msg.id} className="p-4 space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          MSG_STATUS_BADGES[msg.status] || "bg-slate-100"
                        }`}
                      >
                        {msg.status}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {msg.messageType}
                      </span>
                      <span className="text-slate-500">
                        → {msg.lead.name} ({msg.lead.phone})
                      </span>
                    </div>
                    <div className="text-slate-500" suppressHydrationWarning>
                      Scheduled: {new Date(msg.scheduledFor).toLocaleString()}
                      {msg.sentAt && (
                        <span className="ml-2 text-emerald-700" suppressHydrationWarning>
                          • Sent (Sim): {new Date(msg.sentAt).toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-slate-600">
                    <strong>Why:</strong> {msg.reason}
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-800 font-mono text-[11px]">
                    {msg.body}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Tab 4: Branches & Automation Config */}
        {activeTab === "config" && data && (
          <section className="grid lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-bold text-slate-900">
                Automation Timing &amp; Client Sign-Off Settings
              </h2>
              <div className="space-y-4 text-xs">
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
                  <strong>Client Confirmation Needed (Day-15 Rule):</strong> Choose whether
                  the second no-response follow-up fires 15 days from initial message OR 15
                  days after the Day-10 reminder.
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Second No-Response Follow-Up Timing
                  </label>
                  <select
                    value={data.config.secondReminderMode}
                    onChange={(e) =>
                      handleSaveConfig({
                        secondReminderMode: e.target.value as
                          | "FROM_INITIAL"
                          | "AFTER_FIRST_REMINDER",
                      })
                    }
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  >
                    <option value="FROM_INITIAL">
                      Day 15 from initial message (5 days after Day-10 reminder)
                    </option>
                    <option value="AFTER_FIRST_REMINDER">
                      15 days AFTER the Day-10 reminder (Day 25 total)
                    </option>
                  </select>
                </div>

                <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200">
                  <div>
                    <div className="font-semibold text-slate-900">
                      Optional 52-Week Second-Income Nurturing Demo
                    </div>
                    <div className="text-slate-500">
                      Not an assumed approved campaign; enable only if client approves
                      weekly messages to non-responders.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveConfig({
                        weeklyNurturingEnabled: !data.config.weeklyNurturingEnabled,
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg font-semibold ${
                      data.config.weeklyNurturingEnabled
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {data.config.weeklyNurturingEnabled ? "Enabled" : "Disabled"}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 text-slate-600">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="font-semibold text-slate-800">
                      Pre-Interview Reminders
                    </div>
                    <div>24 hours before &amp; 2 hours before slot</div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="font-semibold text-slate-800">
                      No-Show Re-Engagement
                    </div>
                    <div>{data.config.noShowFollowupDays} days (1 month) later</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              {data.branches.map((branch) => (
                <BranchEditorCard
                  key={branch.id}
                  branch={branch}
                  onSave={handleSaveBranch}
                />
              ))}
            </div>
          </section>
        )}
      </main>

      {showHowToTest && (
        <HowToTestModal
          onClose={() => setShowHowToTest(false)}
          onNavigateTab={(tab) => {
            setActiveTab(tab);
            setShowHowToTest(false);
          }}
        />
      )}
    </div>
  );
}

function HowToTestModal({
  onClose,
  onNavigateTab,
}: {
  onClose: () => void;
  onNavigateTab: (tab: "schedule" | "leads" | "messages" | "config") => void;
}) {
  const steps: Array<{
    number: string;
    title: string;
    description: string;
    actionLabel?: string;
    tab?: "schedule" | "leads" | "messages" | "config";
  }> = [
    {
      number: "1",
      title: "Simulate a New Lead (Meta Ad / Google Form Intake)",
      description:
        "Open the Leads & Intake Simulator tab, enter a candidate name and 10-digit phone number (e.g. 9820099999), pick Geography and Audience, and click Simulate Lead Intake. The system normalizes the number, checks the suppression list, and logs an initial WhatsApp booking invite.",
      actionLabel: "Go to Leads & Intake",
      tab: "leads",
    },
    {
      number: "2",
      title: "Open the Candidate-Facing Booking Link",
      description:
        "In the Leads table (or in Simulated Message History), click the /book/... link for your lead. Switch between the 3 branches to see active weekdays, time windows, and live remaining slot capacities, then select a slot and click Confirm Interview Slot.",
    },
    {
      number: "3",
      title: "Check Date-Wise Schedule & Staff Controls",
      description:
        "Open Date-Wise Schedule to see the booked interview under its date. Test the staff action buttons: Attended (stops automated reminders), No-Show (schedules a 30-day re-engagement message), or Not Interested (adds the phone to the suppression list).",
      actionLabel: "Go to Date-Wise Schedule",
      tab: "schedule",
    },
    {
      number: "4",
      title: "Fast-Forward the Demo Clock & Run Due Messages",
      description:
        "Use the Demo Clock bar (+2h, +1d, +10d, +15d, +30d) and click Run Due Messages. Then open Simulated Message History to inspect 24h/2h pre-interview reminders, Day-10/Day-15 no-response follow-ups, and 30-day no-show follow-ups.",
      actionLabel: "Go to Message History",
      tab: "messages",
    },
    {
      number: "5",
      title: "Verify Opt-Out & Re-Import Blocking",
      description:
        "Click Not Interested on a booking page or in the dashboard, then try re-importing that same phone number in Leads & Intake Simulator. The CRM blocks future automated messages and logs a SUPPRESSED entry.",
      actionLabel: "Test Re-Import",
      tab: "leads",
    },
    {
      number: "6",
      title: "Customize Branches & Automation Rules",
      description:
        "Open Branches & Automation Rules to edit branch names, addresses, active days, time slots, and capacities, or toggle Day-15 timing (from initial message vs. after Day-10 reminder) and optional 52-week nurturing.",
      actionLabel: "Go to Branches & Rules",
      tab: "config",
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-to-test-title"
    >
      <div
        className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 id="how-to-test-title" className="text-base font-bold text-slate-900">
              How to Test This Complete Flow
            </h2>
            <p className="text-xs text-slate-500">
              Step-by-step walkthrough of the recruitment lead-to-interview CRM demo
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label="Close guide"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {steps.map((step) => (
            <div
              key={step.number}
              className="flex gap-3.5 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70"
            >
              <div className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                {step.number}
              </div>
              <div className="space-y-1.5 flex-1">
                <div className="text-sm font-semibold text-slate-900">
                  {step.title}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {step.description}
                </p>
                {step.tab && step.actionLabel && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab(step.tab!)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800 pt-0.5"
                  >
                    {step.actionLabel} →
                  </button>
                )}
              </div>
            </div>
          ))}

          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
            <strong>Tip:</strong> You can click{" "}
            <strong>Seed 500-Lead Scenario</strong> in the top-right at any time to
            reset and populate the database with 500 realistic sample leads (including
            a 9-interviews-in-one-day schedule test case).
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}

function BranchEditorCard({
  branch,
  onSave,
}: {
  branch: BranchItem;
  onSave: (b: BranchItem) => void;
}) {
  const [name, setName] = useState(branch.name);
  const [address, setAddress] = useState(branch.address);
  const [capacity, setCapacity] = useState(branch.slotCapacity);
  const [slotsText, setSlotsText] = useState(branch.timeSlots.join(", "));

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-bold text-slate-900">Configurable Branch</span>
        {branch.isPlaceholder && (
          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
            Placeholder Default
          </span>
        )}
      </div>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 font-medium"
      />
      <input
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
      />
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-[11px] text-slate-500">Time Slots (HH:MM)</label>
          <input
            value={slotsText}
            onChange={(e) => setSlotsText(e.target.value)}
            className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
          />
        </div>
        <div>
          <label className="text-[11px] text-slate-500">Slot Capacity</label>
          <input
            type="number"
            min={1}
            max={100}
            value={capacity}
            onChange={(e) => setCapacity(Number(e.target.value))}
            className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
          />
        </div>
      </div>
      <button
        type="button"
        onClick={() =>
          onSave({
            ...branch,
            name,
            address,
            slotCapacity: capacity,
            timeSlots: slotsText
              .split(",")
              .map((s) => s.trim())
              .filter((s) => /^\d{2}:\d{2}$/.test(s)),
          })
        }
        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800"
      >
        <CheckCircle2 className="w-3.5 h-3.5" /> Save Branch
      </button>
    </div>
  );
}
