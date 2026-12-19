import { createClient } from "@supabase/supabase-js";

function clean(v) {
  return String(v ?? "").trim();
}

function norm(s) {
  return clean(s).toLowerCase().replace(/[^a-z0-9]/g, "");
}

function todayIso() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
}

function nowIso() {
  return new Date().toISOString();
}

function genId(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

function parseTimeToMinutes(t) {
  const m = clean(t).match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Accepts "5 PM", "17:00", "5:30 pm" and returns 24-hour "HH:MM" (or the raw text). */
function normalizeTime(value) {
  const s = clean(value);
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*([AaPp][Mm])?$/);
  if (!m) return s;
  let hours = Number(m[1]);
  const minutes = m[2] || "00";
  const suffix = (m[3] || "").toLowerCase();
  if (suffix === "pm" && hours < 12) hours += 12;
  if (suffix === "am" && hours === 12) hours = 0;
  if (hours > 23) return s;
  return `${String(hours).padStart(2, "0")}:${minutes}`;
}

/** Only a real YYYY-MM-DD date is stored; anything else stays empty. */
function normalizeDate(value) {
  const s = clean(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

export function createAcademySync(config, logger = console) {
  const url = clean(config.supabaseUrl);
  const serviceKey = clean(config.supabaseServiceRoleKey);
  const anonKey = clean(config.supabaseAnonKey);
  const email = clean(config.supabaseEmail);
  const password = clean(config.supabasePassword);
  const enabled = Boolean(url && (serviceKey || (anonKey && email && password)));

  let client = null;
  let authed = false;
  let cache = null;
  let cacheAt = 0;
  const CACHE_MS = 60 * 1000;

  async function getClient() {
    if (!enabled) return null;
    if (client && (serviceKey || authed)) return client;
    if (serviceKey) {
      client = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
      return client;
    }
    client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw new Error(`Supabase sign-in failed: ${error.message}`);
    authed = true;
    return client;
  }

  async function loadState() {
    const sb = await getClient();
    if (!sb) return { enabled: false, data: null };
    if (cache && Date.now() - cacheAt < CACHE_MS) return { enabled: true, data: cache };
    const { data: row, error } = await sb.from("academy_state").select("payload").eq("id", "main").maybeSingle();
    if (error) throw new Error(`Could not load academy data: ${error.message}`);
    const data = row?.payload && typeof row.payload === "object" ? row.payload : null;
    cache = data;
    cacheAt = Date.now();
    return { enabled: true, data };
  }

  async function saveState(nextData) {
    const sb = await getClient();
    if (!sb) return { enabled: false, saved: false };
    const payload = { ...nextData, updatedAt: nowIso() };
    const { error } = await sb.from("academy_state").upsert({ id: "main", payload, updated_at: nowIso() });
    if (error) throw new Error(`Could not save academy data: ${error.message}`);
    return { enabled: true, saved: true };
  }

  function ensureArrays(data) {
    const d = data && typeof data === "object" ? { ...data } : {};
    for (const k of ["intake","students","demos","leads","teachers","sessions","slots","zoom","tasks","events","users","agentChats"]) {
      if (!Array.isArray(d[k])) d[k] = [];
    }
    d.version = Math.max(Number(d.version) || 1, 5);
    return d;
  }

  function findLead(data, { name, contact, whatsapp }) {
    const n = norm(name);
    const phone = clean(whatsapp || contact).replace(/[^0-9]/g, "");
    return (data.leads || []).find((l) => {
      if (n && norm(l.name) === n) return true;
      const lp = clean(l.whatsapp || l.contact).replace(/[^0-9]/g, "");
      return Boolean(phone && lp && (lp.endsWith(phone) || phone.endsWith(lp)));
    }) || null;
  }

  function findTeacher(data, teacherName) {
    const n = norm(teacherName);
    if (!n) return null;
    return (data.teachers || []).find((t) => norm(t.name) === n) || null;
  }

  function hasTeacherConflict(data, { teacher, date, time, duration = 30 }) {
    const tNorm = norm(teacher);
    if (!tNorm || !date || !time) return null;
    const start = parseTimeToMinutes(time);
    if (start == null) return null;
    const end = start + Math.max(Number(duration) || 30, 60); // 1-hour buffer rule
    const day = new Date(`${date}T12:00:00`).toLocaleDateString("en", { weekday: "long" });
    const overlap = (s, e) => s != null && start < e && s < end;

    for (const s of data.sessions || []) {
      if (norm(s.teacher) !== tNorm) continue;
      if (s.cancelled) continue;
      if (clean(s.date) !== clean(date)) continue;
      const ss = parseTimeToMinutes(s.time);
      const se = ss == null ? null : ss + Math.max(Number(s.duration) || 30, 60);
      if (overlap(ss, se)) return { kind: "session", name: s.name || "another class/demo", time: s.time, date: s.date };
    }
    for (const sl of data.slots || []) {
      if (norm(sl.teacher) !== tNorm) continue;
      if (String(sl.status || "Active") !== "Active") continue;
      if (clean(sl.weekday) !== day) continue;
      const ss = parseTimeToMinutes(sl.time);
      const se = ss == null ? null : ss + Math.max(Number(sl.duration) || 30, 60);
      if (overlap(ss, se)) return { kind: "weekly class", name: sl.studentName || "a student", time: sl.time, date: day };
    }
    return null;
  }

  async function createLeadAndDemo(input, meta = {}) {
    const { data: raw } = await loadState();
    if (!raw) return { ok: false, reason: "not_configured" };
    const data = ensureArrays(raw);

    const name = clean(input.name);
    const contact = clean(input.contact || input.whatsapp || input.phone);
    const whatsapp = clean(input.whatsapp || input.contact || input.phone);
    const course = clean(input.course || "Quran classes");
    const country = clean(input.country || "");
    const age = clean(input.age || "");
    const notes = clean(input.notes || "");
    const rawDate = clean(input.date || input.demoDate);
    const date = normalizeDate(rawDate);
    const time = normalizeTime(input.time || input.demoTime || "");
    const teacher = clean(input.teacher || "");
    const source = clean(input.source || "WhatsApp Bot");

    if (!name) return { ok: false, reason: "missing_name" };
    if (!date) return { ok: false, reason: rawDate ? "invalid_date" : "missing_date" };

    // No duplicate demo for the same person (same name + number) while their
    // existing demo is still scheduled in the future.
    const digits = clean(whatsapp || contact).replace(/[^0-9]/g, "");
    const existingDemo = (data.demos || []).find(
      (dm) =>
        phoneMatches(dm, digits) &&
        String(dm.status || "Scheduled") === "Scheduled" &&
        clean(dm.date) >= todayIso() &&
        norm(dm.name) === norm(name)
    );
    if (existingDemo) {
      return { ok: false, reason: "duplicate_demo", demo: existingDemo };
    }
    if (date < todayIso()) {
      return { ok: false, reason: "past_date", requestedDate: date };
    }

    const conflict = teacher ? hasTeacherConflict(data, { teacher, date, time, duration: 30 }) : null;
    if (conflict) {
      return { ok: false, reason: "teacher_conflict", conflict };
    }

    let lead = findLead(data, { name, contact, whatsapp });
    const leadId = lead?.id || genId("L");
    if (!lead) {
      lead = {
        id: leadId,
        name,
        gender: clean(input.gender || ""),
        age,
        course,
        contact,
        whatsapp,
        email: clean(input.email || ""),
        source,
        status: "Demo Booked",
        teacher,
        created: todayIso(),
        notes: [notes, meta.note].filter(Boolean).join(" | "),
        demoId: "",
      };
      data.leads.unshift(lead);
    } else {
      Object.assign(lead, {
        name: name || lead.name,
        contact: contact || lead.contact,
        whatsapp: whatsapp || lead.whatsapp,
        course: course || lead.course,
        teacher: teacher || lead.teacher,
        status: "Demo Booked",
        notes: [lead.notes, notes, meta.note].filter(Boolean).join(" | ").slice(0, 1000),
      });
    }

    const demoId = genId("D");
    const demo = {
      id: demoId,
      name,
      date,
      time,
      end: "",
      contact,
      whatsapp,
      age,
      parent: clean(input.parent || ""),
      course,
      teacherPreference: clean(input.teacherPreference || ""),
      teacher,
      backup1: "", response1: "Not called",
      backup2: "", response2: "Not called",
      backup3: "", response3: "Not called",
      status: "Scheduled",
      enrollment: "Pending",
      payment: "Pending",
      fee: "",
      plan: clean(input.plan || ""),
      days: clean(input.days || ""),
      followup: "",
      source,
      relatedTo: "",
      relationType: "",
      studyTogether: false,
      relationNotes: "",
      notes: [notes, country ? `Country: ${country}` : "", meta.note].filter(Boolean).join(" | "),
      leadId,
    };
    data.demos.unshift(demo);
    lead.demoId = demoId;

    // also add a task for admin follow-up visibility
    const task = {
      id: genId("T"),
      title: `New WhatsApp demo: ${name}`,
      category: "Demo Follow-up",
      priority: "High",
      status: "To Do",
      dueDate: date,
      dueTime: time,
      assignee: "",
      linkedTable: "demos",
      linkedId: demoId,
      linkedName: name,
      notes: `Booked via WhatsApp bot.${teacher ? ` Teacher: ${teacher}.` : " Teacher not assigned yet."}${country ? ` Country: ${country}.` : ""}`,
      checklist: [],
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    data.tasks.unshift(task);

    await saveState(data);
    cache = data;
    cacheAt = Date.now();
    logger.info?.(`[SYB] Saved demo ${demoId} / lead ${leadId} for ${name}`);
    return { ok: true, demo, lead, task };
  }

  function phoneMatches(record, digits) {
    if (!digits) return false;
    const candidates = [record?.whatsapp, record?.contact, record?.phone]
      .map((v) => clean(v).replace(/[^0-9]/g, ""))
      .filter(Boolean);
    return candidates.some((c) => c === digits || c.endsWith(digits) || digits.endsWith(c));
  }

  /**
   * Finds ONLY the record belonging to this WhatsApp number (enrolled student,
   * teacher, staff, demo, lead or intake). Returns a small summary with no
   * other person's data, so the assistant can refer to this person's own
   * course/teacher/timing and reply to each kind of person differently.
   */
  async function findPersonByPhone(phone) {
    try {
      const digits = clean(phone).replace(/[^0-9]/g, "");
      if (!digits) return null;
      const { data: raw } = await loadState();
      if (!raw) return null;
      const d = ensureArrays(raw);
      const pools = [
        ["student", d.students],
        ["teacher", d.teachers],
        ["staff", d.users],
        ["demo", d.demos],
        ["lead", d.leads],
        ["intake", d.intake],
      ];
      for (const [kind, rows] of pools) {
        const hit = (rows || []).find((r) => phoneMatches(r, digits));
        if (!hit) continue;
        return {
          kind,
          name: clean(hit.name || hit.studentName || ""),
          course: clean(hit.course || ""),
          teacher: clean(hit.teacher || ""),
          date: clean(hit.date || hit.joined || ""),
          time: clean(hit.time || ""),
          status: clean(hit.status || hit.enrollment || ""),
          plan: clean(hit.plan || ""),
          days: clean(hit.days || ""),
          role: kind === "staff" ? clean(hit.role || "") : "",
        };
      }
      // The academy's own admin numbers are staff even if no directory row
      // carries their phone number.
      const staffDigits = (config.adminNotifyNumbers || [])
        .map((n) => clean(n).replace(/[^0-9]/g, ""))
        .filter(Boolean);
      if (staffDigits.some((s) => s === digits || s.endsWith(digits) || digits.endsWith(s))) {
        return { kind: "staff", name: "Academy staff", role: "Admin" };
      }
      return null;
    } catch (err) {
      logger.warn?.(`[SYB] findPersonByPhone failed: ${err.message}`);
      return null;
    }
  }

  /**
   * Opens a High-priority task in the academy Tasks list when a WhatsApp demo
   * could not be saved (missing name/date, teacher conflict, past date), so the
   * admin sees it even if no WhatsApp alert number is configured.
   */
  async function createBookingReviewTask(input = {}) {
    try {
      const { data: raw } = await loadState();
      if (!raw) return { ok: false };
      const data = ensureArrays(raw);
      const name = clean(input.name);
      const phone = clean(input.phone).replace(/[^0-9]/g, "");
      const reason = clean(input.reason || "Needs review");
      const title = `WhatsApp demo needs review: ${name || (phone ? `+${phone}` : "new lead")}`;
      const existing = (data.tasks || []).find(
        (t) => clean(t.title) === title && !["Done", "Cancelled"].includes(String(t.status || ""))
      );
      if (existing) return { ok: true, task: existing };
      const task = {
        id: genId("T"),
        title,
        category: "Demo Follow-up",
        priority: "High",
        status: "To Do",
        dueDate: todayIso(),
        dueTime: "",
        assignee: "",
        linkedTable: "demos",
        linkedId: "",
        linkedName: name,
        notes: [reason, phone ? `WhatsApp: ${phone}` : "", clean(input.details)]
          .filter(Boolean)
          .join(" | ")
          .slice(0, 1000),
        checklist: [],
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };
      data.tasks.unshift(task);
      await saveState(data);
      cache = data;
      cacheAt = Date.now();
      logger.info?.(`[SYB] Booking review task ${task.id} opened for ${name || phone || "a lead"}`);
      return { ok: true, task };
    } catch (err) {
      logger.warn?.(`[SYB] createBookingReviewTask failed: ${err.message}`);
      return { ok: false };
    }
  }

  /**
   * Public academy facts for the prompt. Deliberately contains NO counts of
   * students/teachers/demos or any other internal number - the bot must never
   * leak how big the academy is or what anyone pays.
   */
  async function getSummaryForPrompt() {
    try {
      return JSON.stringify({
        today: todayIso(),
        feePlans: ["2 days/week = 3000 PKR", "3 days/week = 4000 PKR", "4 days/week = 5000 PKR", "5 days/week = 6000 PKR"],
        firstDemoFree: true,
      });
    } catch (e) {
      logger.warn?.(`[SYB] summary failed: ${e.message}`);
      return "Academy live data unavailable.";
    }
  }

  return {
    enabled,
    loadState,
    saveState,
    createLeadAndDemo,
    createBookingReviewTask,
    findPersonByPhone,
    getSummaryForPrompt,
  };
}
