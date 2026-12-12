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

export function createAcademySync(config, logger = console) {
  const url = clean(config.supabaseUrl);
  const serviceKey = clean(config.supabaseServiceRoleKey);
  const anonKey = clean(config.supabaseAnonKey);
  const email = clean(config.supabaseEmail);
  const password = clean(config.supabasePassword);
  const enabled = Boolean(url && (serviceKey || (anonKey && email && password)));

  let client = null;
  let authed = false;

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
    const { data: row, error } = await sb.from("academy_state").select("payload").eq("id", "main").maybeSingle();
    if (error) throw new Error(`Could not load academy data: ${error.message}`);
    const data = row?.payload && typeof row.payload === "object" ? row.payload : null;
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
    const date = clean(input.date || input.demoDate || todayIso());
    const time = clean(input.time || input.demoTime || "");
    const teacher = clean(input.teacher || "");
    const source = clean(input.source || "WhatsApp Bot");

    if (!name) return { ok: false, reason: "missing_name" };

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
    logger.info?.(`[SYB] Saved demo ${demoId} / lead ${leadId} for ${name}`);
    return { ok: true, demo, lead, task };
  }

  async function getSummaryForPrompt() {
    try {
      const { data } = await loadState();
      if (!data) return "Academy live data is not connected.";
      const d = ensureArrays(data);
      const today = todayIso();
      const scheduledDemos = (d.demos || []).filter((x) => x.status === "Scheduled" && x.date >= today).slice(0, 10);
      const teachers = (d.teachers || []).filter((t) => String(t.status || "Active") === "Active").slice(0, 30);
      return JSON.stringify({
        today,
        activeTeachers: teachers.map((t) => ({ name: t.name, subjects: t.subjects, availability: t.availability })),
        upcomingDemos: scheduledDemos.map((x) => ({ name: x.name, date: x.date, time: x.time, teacher: x.teacher, course: x.course, status: x.status })),
        feePlans: ["2 days/week = 3000 PKR", "3 days/week = 4000 PKR", "4 days/week = 5000 PKR", "5 days/week = 6000 PKR"],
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
    getSummaryForPrompt,
  };
}
