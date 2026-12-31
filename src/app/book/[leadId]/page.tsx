"use client";

import { useEffect, useState, use } from "react";
import Link from "next/link";
import {
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  PhoneOff,
  ArrowLeft,
  AlertCircle,
} from "lucide-react";

interface SlotOption {
  time: string;
  booked: number;
  remaining: number;
}

interface DateOption {
  date: string;
  slots: SlotOption[];
}

interface BranchOption {
  id: string;
  name: string;
  address: string;
  slotCapacity: number;
  isPlaceholder: boolean;
  activeDays: number[];
  dates: DateOption[];
}

interface LeadBookingData {
  lead: {
    id: string;
    name: string;
    phone: string;
    campaignGeo: string;
    audienceCategory: string;
    status: string;
    appointments: Array<{
      id: string;
      slotDate: string;
      slotTime: string;
      status: string;
      branch: { name: string; address: string };
    }>;
  };
  isSuppressed: boolean;
  branches: BranchOption[];
  demoNow: string;
}

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function CandidateBookingPage({
  params,
}: {
  params: Promise<{ leadId: string }>;
}) {
  const { leadId } = use(params);
  const [data, setData] = useState<LeadBookingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedBranchId, setSelectedBranchId] = useState<string>("");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [selectedTime, setSelectedTime] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState<{
    branchName: string;
    branchAddress: string;
    slotDate: string;
    slotTime: string;
  } | null>(null);

  const loadData = async () => {
    try {
      const res = await fetch(`/api/leads/${leadId}`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Unable to load booking page");
      }
      setData(json);
      if (json.branches?.length > 0 && !selectedBranchId) {
        const firstBranch = json.branches[0];
        setSelectedBranchId(firstBranch.id);
        if (firstBranch.dates?.length > 0) {
          setSelectedDate(firstBranch.dates[0].date);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch(`/api/leads/${leadId}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Unable to load booking page");
        return json;
      })
      .then((json) => {
        if (!active) return;
        setData(json);
        if (json.branches?.length > 0) {
          const firstBranch = json.branches[0];
          setSelectedBranchId((prev) => prev || firstBranch.id);
          if (firstBranch.dates?.length > 0) {
            setSelectedDate((prev) => prev || firstBranch.dates[0].date);
          }
        }
      })
      .catch((e) => {
        if (!active) return;
        setError(e instanceof Error ? e.message : "Failed to load");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [leadId]);

  const selectedBranch = data?.branches.find((b) => b.id === selectedBranchId);
  const selectedDateObj = selectedBranch?.dates.find((d) => d.date === selectedDate);

  async function handleBook() {
    if (!selectedBranchId || !selectedDate || !selectedTime) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          branchId: selectedBranchId,
          slotDate: selectedDate,
          slotTime: selectedTime,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Booking failed");
      }
      setConfirmed({
        branchName: json.appointment.branch.name,
        branchAddress: json.appointment.branch.address,
        slotDate: json.appointment.slotDate,
        slotTime: json.appointment.slotTime,
      });
      await loadData();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Booking failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOptOut() {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/leads/${leadId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "NOT_INTERESTED" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to opt out");
      await loadData();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Opt-out failed");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <div className="text-slate-600 text-sm">Loading interview slots...</div>
      </main>
    );
  }

  if (error && !data) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="text-lg font-semibold">Booking Link Unavailable</h1>
          <p className="text-sm text-slate-600">{error}</p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-indigo-600 hover:underline"
          >
            <ArrowLeft className="w-4 h-4" /> Back to CRM Dashboard
          </Link>
        </div>
      </main>
    );
  }

  if (!data) return null;

  const activeBooking = confirmed || (data.lead.appointments[0]
    ? {
        branchName: data.lead.appointments[0].branch.name,
        branchAddress: data.lead.appointments[0].branch.address,
        slotDate: data.lead.appointments[0].slotDate,
        slotTime: data.lead.appointments[0].slotTime,
      }
    : null);

  return (
    <main className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Client CRM
          </Link>
          <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">
            Demo Candidate Booking Page
          </span>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-3">
          <h1 className="text-xl font-bold text-slate-900">
            Schedule Your Recruitment Interview
          </h1>
          <p className="text-sm text-slate-600">
            Hello <span className="font-semibold text-slate-900">{data.lead.name}</span>{" "}
            ({data.lead.phone}). This is a{" "}
            <span className="font-medium text-slate-800">
              part-time, work-from-home, incentive-based opportunity
            </span>{" "}
            (no fixed salary; performance-based incentives). Select an available branch and
            interview slot below.
          </p>
          <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            Note: Branch names, addresses, and schedules below are configurable placeholder
            defaults awaiting final client confirmation.
          </p>
        </div>

        {data.isSuppressed || data.lead.status === "NOT_INTERESTED" ? (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-center space-y-2">
            <PhoneOff className="w-8 h-8 text-rose-600 mx-auto" />
            <h2 className="text-base font-semibold text-rose-900">
              You have opted out of recruitment messages
            </h2>
            <p className="text-sm text-rose-700">
              Your number ({data.lead.phone}) is on our suppression list. No further reminders or
              follow-up messages will be sent.
            </p>
          </div>
        ) : activeBooking ? (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-emerald-950">
                  Interview Slot Confirmed
                </h2>
                <p className="text-sm text-emerald-800">
                  Your appointment has been added to our schedule. Simulated WhatsApp reminders
                  are scheduled <strong>1 day before</strong> and <strong>2 hours before</strong>{" "}
                  your interview.
                </p>
              </div>
            </div>
            <div className="bg-white rounded-xl border border-emerald-200 p-4 grid sm:grid-cols-2 gap-3 text-sm">
              <div>
                <div className="text-xs text-slate-500">Branch</div>
                <div className="font-semibold text-slate-900">{activeBooking.branchName}</div>
                <div className="text-xs text-slate-600 mt-0.5">{activeBooking.branchAddress}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Date & Time</div>
                <div className="font-semibold text-slate-900">
                  {activeBooking.slotDate} at {activeBooking.slotTime}
                </div>
                <div className="text-xs text-emerald-700 mt-0.5">
                  No-response follow-ups automatically stopped
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-6">
            {error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
                {error}
              </div>
            )}

            {/* Step 1: Select Branch */}
            <div className="space-y-2.5">
              <label className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-indigo-600" />
                1. Choose Branch Location
              </label>
              <div className="grid gap-2.5">
                {data.branches.map((branch) => {
                  const active = branch.id === selectedBranchId;
                  return (
                    <button
                      key={branch.id}
                      type="button"
                      onClick={() => {
                        setSelectedBranchId(branch.id);
                        setSelectedDate(branch.dates[0]?.date || "");
                        setSelectedTime("");
                      }}
                      className={`text-left p-3.5 rounded-xl border transition ${
                        active
                          ? "border-indigo-600 bg-indigo-50/60 ring-1 ring-indigo-600"
                          : "border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <div className="font-semibold text-sm text-slate-900">
                        {branch.name}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5">{branch.address}</div>
                      <div className="text-[11px] text-slate-500 mt-1.5">
                        Interview days:{" "}
                        {branch.activeDays.map((d) => WEEKDAY_NAMES[d]).join(", ")} • Capacity{" "}
                        {branch.slotCapacity}/slot
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 2: Select Available Date */}
            {selectedBranch && (
              <div className="space-y-2.5">
                <label className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-indigo-600" />
                  2. Select Available Interview Date
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {selectedBranch.dates.map((d) => {
                    const active = d.date === selectedDate;
                    const dayName = WEEKDAY_NAMES[new Date(`${d.date}T00:00:00`).getDay()];
                    const totalRemaining = d.slots.reduce((acc, s) => acc + s.remaining, 0);
                    return (
                      <button
                        key={d.date}
                        type="button"
                        disabled={totalRemaining === 0}
                        onClick={() => {
                          setSelectedDate(d.date);
                          setSelectedTime("");
                        }}
                        className={`p-2.5 rounded-lg border text-left transition ${
                          totalRemaining === 0
                            ? "opacity-40 cursor-not-allowed border-slate-200 bg-slate-50"
                            : active
                              ? "border-indigo-600 bg-indigo-50 ring-1 ring-indigo-600"
                              : "border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-900">
                          {d.date} ({dayName})
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {totalRemaining} slots open
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Step 3: Select Available Time */}
            {selectedDateObj && (
              <div className="space-y-2.5">
                <label className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-indigo-600" />
                  3. Select Available Time Slot
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {selectedDateObj.slots.map((slot) => {
                    const active = slot.time === selectedTime;
                    const full = slot.remaining === 0;
                    return (
                      <button
                        key={slot.time}
                        type="button"
                        disabled={full}
                        onClick={() => setSelectedTime(slot.time)}
                        className={`p-2.5 rounded-lg border text-center transition ${
                          full
                            ? "opacity-40 cursor-not-allowed border-slate-200 bg-slate-100"
                            : active
                              ? "border-indigo-600 bg-indigo-600 text-white"
                              : "border-slate-200 hover:border-indigo-400"
                        }`}
                      >
                        <div className="text-sm font-semibold">{slot.time}</div>
                        <div
                          className={`text-[11px] ${
                            active ? "text-indigo-100" : "text-slate-500"
                          }`}
                        >
                          {full ? "Full" : `${slot.remaining} left`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="pt-2 flex flex-col sm:flex-row gap-3 items-center justify-between border-t border-slate-100">
              <button
                type="button"
                onClick={handleOptOut}
                disabled={submitting}
                className="text-xs font-medium text-rose-600 hover:text-rose-700 hover:underline"
              >
                Not interested — stop all messages
              </button>
              <button
                type="button"
                onClick={handleBook}
                disabled={submitting || !selectedBranchId || !selectedDate || !selectedTime}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
              >
                {submitting ? "Confirming..." : "Confirm Interview Slot"}
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
