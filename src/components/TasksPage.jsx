import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CalendarPlus,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  Clock3,
  Copy,
  ExternalLink,
  Kanban,
  LayoutList,
  Plus,
  Search,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  TABLES,
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  prettyDate,
  todayISO,
} from '../lib/constants.js';
import { sortItems } from '../lib/sorting.js';
import { getAutoOperationalTasks, getDayActivity } from '../lib/syncEngine.js';
import { buildDailyTaskReport } from '../lib/dailyReport.js';
import { usePermissions } from '../lib/permissions.js';
import { Badge, Button, Card, EmptyState, ModalShell, PageHeader, SlideOverDrawer, SortControl, StatCard, TimeTag } from './ui.jsx';
import { EntityHover } from './EntityHover.jsx';

const TASK_SORTS = [
  {
    key: 'priority',
    label: 'Priority',
    type: 'priority',
    getValue: (t) => t.priority,
    tieBreakers: [
      { type: 'date', getValue: (t) => t.dueDate, dir: 'asc' },
      { type: 'text', getValue: (t) => t.title, dir: 'asc' },
    ],
  },
  {
    key: 'dueDate',
    label: 'Due Date',
    type: 'date',
    getValue: (t) => t.dueDate,
    tieBreakers: [
      { type: 'time', getValue: (t) => t.dueTime, dir: 'asc' },
      { type: 'priority', getValue: (t) => t.priority, dir: 'asc' },
    ],
  },
  { key: 'title', label: 'Title', type: 'text', getValue: (t) => t.title },
  {
    key: 'category',
    label: 'Category',
    type: 'text',
    getValue: (t) => t.category,
    tieBreakers: [{ type: 'priority', getValue: (t) => t.priority, dir: 'asc' }],
  },
  {
    key: 'assignee',
    label: 'Assignee',
    type: 'text',
    getValue: (t) => t.assignee,
    tieBreakers: [{ type: 'priority', getValue: (t) => t.priority, dir: 'asc' }],
  },
  {
    key: 'status',
    label: 'Status',
    type: 'taskStatus',
    getValue: (t) => t.status,
    tieBreakers: [{ type: 'priority', getValue: (t) => t.priority, dir: 'asc' }],
  },
];

const ALERT_SORTS = [
  {
    key: 'priority',
    label: 'Priority',
    type: 'priority',
    getValue: (a) => a.priority,
    tieBreakers: [{ type: 'text', getValue: (a) => a.title, dir: 'asc' }],
  },
  { key: 'title', label: 'Title', type: 'text', getValue: (a) => a.title },
  {
    key: 'category',
    label: 'Category',
    type: 'text',
    getValue: (a) => a.category,
    tieBreakers: [{ type: 'priority', getValue: (a) => a.priority, dir: 'asc' }],
  },
  { key: 'linkedName', label: 'Related Person', type: 'text', getValue: (a) => a.linkedName },
];

const PRIORITY_RANK = { Urgent: 0, High: 1, Medium: 2, Low: 3 };

function priorityBarColor(priority) {
  if (priority === 'Urgent') return 'bg-danger';
  if (priority === 'High') return 'bg-gold';
  if (priority === 'Medium') return 'bg-brand-2';
  return 'bg-muted/50';
}

export function TasksPage({
  data,
  selected,
  setSelected,
  setModal,
  go,
  onQuickAddTask,
  onToggleTaskStatus,
  onToggleChecklist,
  onAddChecklist,
  onDeleteTask,
  onOpenQuickView,
  askPrompt,
}) {
  const { canEdit, can } = usePermissions();
  const canTasks = can ? can('messaging') : canEdit;
  const today = todayISO();
  const [view, setView] = useState('Board');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [assigneeFilter, setAssigneeFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [showDone, setShowDone] = useState(true);
  const [taskSort, setTaskSort] = useState({ key: 'priority', dir: 'asc' });
  const [alertSort, setAlertSort] = useState({ key: 'priority', dir: 'asc' });

  // Quick-add inline state
  const [quickTitle, setQuickTitle] = useState('');
  const [quickCat, setQuickCat] = useState('Operations');
  const [quickPriority, setQuickPriority] = useState('High');
  const [quickDue, setQuickDue] = useState(today);

  // Detail panel subtask input & delete confirmation
  const [newStep, setNewStep] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const detailScrollRef = useRef(null);

  // Shareable daily report
  const [reportOpen, setReportOpen] = useState(false);
  const [reportDate, setReportDate] = useState(today);
  const [reportPlatform, setReportPlatform] = useState('discord');
  const [reportCopied, setReportCopied] = useState(false);

  const tasks = data.tasks || [];
  const autoAlerts = useMemo(() => getAutoOperationalTasks(data, today), [data, today]);
  const todayEventsCount = useMemo(() => getDayActivity(today, data).total, [data, today]);

  const assignees = useMemo(() => {
    const set = new Set(['Admin']);
    for (const t of tasks) if (t.assignee) set.add(t.assignee);
    for (const tea of data.teachers || []) if (tea.status === 'Active' && tea.name) set.add(tea.name);
    return ['All', ...Array.from(set).sort()];
  }, [tasks, data.teachers]);

  const stats = useMemo(() => {
    const open = tasks.filter((t) => t.status !== 'Done');
    const urgentHigh = open.filter((t) => t.priority === 'Urgent' || t.priority === 'High');
    const overdue = open.filter((t) => t.dueDate && t.dueDate < today);
    const done = tasks.filter((t) => t.status === 'Done');
    return {
      open: open.length,
      urgentHigh: urgentHigh.length,
      overdue: overdue.length,
      alerts: autoAlerts.length,
      done: done.length,
    };
  }, [tasks, autoAlerts, today]);

  const filteredTasks = useMemo(() => {
    const filtered = tasks
      .filter((t) => showDone || t.status !== 'Done')
      .filter((t) => categoryFilter === 'All' || t.category === categoryFilter)
      .filter((t) => priorityFilter === 'All' || t.priority === priorityFilter)
      .filter((t) => assigneeFilter === 'All' || t.assignee === assigneeFilter)
      .filter(
        (t) =>
          !search.trim() ||
          [t.title, t.category, t.assignee, t.linkedName, t.notes].some((v) =>
            String(v || '').toLowerCase().includes(search.toLowerCase())
          )
      );

    return sortItems(filtered, taskSort, TASK_SORTS);
  }, [tasks, showDone, categoryFilter, priorityFilter, assigneeFilter, search, taskSort]);

  const filteredAlerts = useMemo(() => {
    const filtered = autoAlerts
      .filter((a) => categoryFilter === 'All' || a.category === categoryFilter)
      .filter((a) => priorityFilter === 'All' || a.priority === priorityFilter)
      .filter(
        (a) =>
          !search.trim() ||
          [a.title, a.detail, a.category, a.linkedName].some((v) =>
            String(v || '').toLowerCase().includes(search.toLowerCase())
          )
      );

    return sortItems(filtered, alertSort, ALERT_SORTS);
  }, [autoAlerts, categoryFilter, priorityFilter, search, alertSort]);

  const hasTaskFilters = Boolean(
    search.trim() || categoryFilter !== 'All' || priorityFilter !== 'All' ||
    assigneeFilter !== 'All' || !showDone
  );
  const clearTaskFilters = () => {
    setSearch('');
    setCategoryFilter('All');
    setPriorityFilter('All');
    setAssigneeFilter('All');
    setShowDone(true);
  };

  const activeTask = useMemo(
    () => (selected?.id ? tasks.find((t) => t.id === selected.id) || null : null),
    [selected, tasks]
  );

  const reportText = useMemo(
    () => buildDailyTaskReport(tasks, { date: reportDate, platform: reportPlatform }),
    [tasks, reportDate, reportPlatform]
  );

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(reportText);
      setReportCopied(true);
      setTimeout(() => setReportCopied(false), 1600);
    } catch {
      // Clipboard may be blocked by the browser; the text stays selectable below.
    }
  };

  useEffect(() => {
    setConfirmDelete(false);
    setNewStep('');
    if (detailScrollRef.current) detailScrollRef.current.scrollTop = 0;
  }, [activeTask?.id]);

  const handleQuickSubmit = (e) => {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    onQuickAddTask({
      title: quickTitle.trim(),
      category: quickCat,
      priority: quickPriority,
      dueDate: quickDue || today,
      status: 'To Do',
      assignee: 'Admin',
    });
    setQuickTitle('');
  };

  const jumpToLinked = (table, id, fallbackPage) => {
    if (table && TABLES[table] && table !== 'tasks' && table !== 'slots' && table !== 'sessions') {
      const row = (data[table] || []).find((r) => r.id === id);
      go(TABLES[table].title, row ? { selected: row } : {});
      return;
    }
    if (table === 'slots') {
      go('Schedule', { scheduleTab: 'Slots' });
      return;
    }
    if (table === 'sessions') {
      go('Attendance');
      return;
    }
    if (fallbackPage) go(fallbackPage);
  };

  const promoteAlertToTask = (alert) => {
    onQuickAddTask({
      title: alert.title,
      category: alert.category,
      priority: alert.priority,
      status: 'To Do',
      dueDate: today,
      assignee: 'Admin',
      linkedTable: alert.linkedTable,
      linkedId: alert.linkedId,
      linkedName: alert.linkedName,
      notes: alert.detail,
    });
  };

  const detailBody = activeTask && (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-white">
      <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
        <span className="text-[11px] font-bold uppercase tracking-widest text-muted">
          Task Details
        </span>
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="grid size-8 place-items-center rounded-lg text-muted hover:bg-pale hover:text-ink"
          aria-label="Close task panel"
        >
          <X size={17} />
        </button>
      </div>

      <div
        ref={detailScrollRef}
        className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-5 pb-8"
      >
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge status={activeTask.priority}>{activeTask.priority}</Badge>
            <Badge status={activeTask.status}>{activeTask.status}</Badge>
            <Badge status={activeTask.category}>{activeTask.category}</Badge>
          </div>
          <h2 className="mt-2.5 font-display text-base font-bold leading-snug text-ink">
            {activeTask.title}
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1">
              <User size={13} />{' '}
              {activeTask.assignee && activeTask.assignee !== 'Admin' ? (
                <EntityHover kind="teacher" name={activeTask.assignee} data={data} onOpen={onOpenQuickView}>
                  {activeTask.assignee}
                </EntityHover>
              ) : (
                activeTask.assignee || 'Unassigned'
              )}
            </span>
            {activeTask.dueDate && (
              <span
                className={`inline-flex items-center gap-1 ${
                  activeTask.status !== 'Done' && activeTask.dueDate < today
                    ? 'font-semibold text-danger'
                    : ''
                }`}
              >
                <Clock3 size={13} /> Due {prettyDate(activeTask.dueDate)}
                {activeTask.dueTime ? ` · ` : ''}
                {activeTask.dueTime && <TimeTag t={activeTask.dueTime} compact />}
              </span>
            )}
          </div>
        </div>

        {/* Status Quick Switcher */}
        <div className="rounded-xl border border-line bg-pale/60 p-3">
          <span className="mb-2 block text-[10px] font-bold uppercase tracking-wider text-muted">
            Status
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {TASK_STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => onToggleTaskStatus(activeTask.id, st)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  activeTask.status === st
                    ? 'border-brand bg-mint text-brand'
                    : 'border-line bg-white text-muted hover:text-ink'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {/* Linked Academy Item */}
        {(activeTask.linkedName || activeTask.linkedTable) && (
          <div className="rounded-xl border border-brand/15 bg-mint/40 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-brand">
                  Related {TABLES[activeTask.linkedTable]?.singular || activeTask.linkedTable || 'item'}
                </span>
                <b className="mt-0.5 block break-words text-xs font-semibold text-ink">
                  {activeTask.linkedTable === 'students' ? (
                    <EntityHover kind="student" name={activeTask.linkedName} studentId={activeTask.linkedId} data={data} onOpen={onOpenQuickView}>
                      {activeTask.linkedName || activeTask.linkedId}
                    </EntityHover>
                  ) : activeTask.linkedTable === 'demos' ? (
                    <EntityHover kind="demo" name={activeTask.linkedName} demoId={activeTask.linkedId} data={data} onOpen={onOpenQuickView}>
                      {activeTask.linkedName || activeTask.linkedId}
                    </EntityHover>
                  ) : activeTask.linkedTable === 'teachers' ? (
                    <EntityHover kind="teacher" name={activeTask.linkedName} teacherId={activeTask.linkedId} data={data} onOpen={onOpenQuickView}>
                      {activeTask.linkedName || activeTask.linkedId}
                    </EntityHover>
                  ) : (
                    activeTask.linkedName || activeTask.linkedId
                  )}
                </b>
              </div>
              {activeTask.linkedTable && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => jumpToLinked(activeTask.linkedTable, activeTask.linkedId)}
                >
                  Open <ExternalLink size={12} />
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Interactive Checklist */}
        <div className="rounded-xl border border-line bg-pale/50 p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <b className="text-xs font-bold text-ink">
              Checklist ({(activeTask.checklist || []).filter((c) => c.done).length}/
              {(activeTask.checklist || []).length})
            </b>
          </div>

          {(activeTask.checklist || []).length > 0 && (
            <div className="mb-3 space-y-1.5">
              {activeTask.checklist.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onToggleChecklist(activeTask.id, item.id)}
                  className="flex w-full items-start gap-2.5 rounded-lg border border-line bg-white px-2.5 py-2 text-left text-xs transition hover:border-brand/30"
                >
                  <span
                    className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded border transition ${
                      item.done
                        ? 'border-brand bg-brand text-white'
                        : 'border-muted/50 bg-white'
                    }`}
                  >
                    {item.done && <Check size={11} />}
                  </span>
                  <span className={item.done ? 'text-muted line-through' : 'text-ink'}>
                    {item.text}
                  </span>
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newStep.trim()) return;
              onAddChecklist(activeTask.id, newStep.trim());
              setNewStep('');
            }}
            className="flex gap-1.5"
          >
            <input
              value={newStep}
              onChange={(e) => setNewStep(e.target.value)}
              placeholder="Add checklist step…"
              className="h-8 flex-1 rounded-lg border border-line bg-white px-2.5 text-xs text-ink outline-0 focus:border-brand-2"
            />
            <Button type="submit" size="sm" variant="secondary" disabled={!newStep.trim()}>
              <Plus size={13} />
            </Button>
          </form>
        </div>

        {/* Notes */}
        {activeTask.notes && (
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Notes</span>
            <p className="mt-1.5 rounded-xl border border-line bg-pale/50 p-3 text-xs leading-relaxed text-ink/90">
              {activeTask.notes}
            </p>
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            className="flex-1"
            onClick={() => setModal({ type: 'record', table: 'tasks', record: activeTask })}
          >
            Edit task
          </Button>
          <Button
            size="sm"
            variant="soft"
            className="flex-1"
            onClick={() =>
              setModal({
                type: 'record',
                table: 'events',
                record: {
                  title: activeTask.title,
                  category: 'Follow-up',
                  date: activeTask.dueDate || today,
                  time: activeTask.dueTime || '16:00',
                  status: 'Scheduled',
                  teacher: activeTask.assignee !== 'Admin' ? activeTask.assignee : '',
                  student: activeTask.linkedTable === 'students' ? activeTask.linkedName : '',
                  notes: activeTask.notes || '',
                },
              })
            }
          >
            <CalendarPlus size={13} /> Schedule event
          </Button>
        </div>

        <div className="border-t border-line pt-4">
          {canTasks && (!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="mx-auto flex items-center gap-1.5 text-xs font-semibold text-danger hover:underline"
            >
              <Trash2 size={14} /> Delete task
            </button>
          ) : (
            <div className="rounded-xl border border-danger/25 bg-danger/5 p-3 text-center">
              <p className="text-xs font-bold text-danger">Delete this task permanently?</p>
              <div className="mt-2.5 flex justify-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    onDeleteTask(activeTask);
                    setConfirmDelete(false);
                  }}
                >
                  Yes, delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="DAILY WORK · TASKS & EVENTS"
        title="Tasks"
        sub="Track follow-ups, fee reminders, and daily academy tasks."
        primaryAction={
          <>
            <Button variant="soft" onClick={() => askPrompt('Prioritize my open tasks and pending follow-ups for today and suggest what to handle first.')}>
              <Sparkles size={14} /> Prioritize Tasks
            </Button>
            {canTasks && <Button variant="primary" onClick={() => setModal({ type: 'record', table: 'tasks', record: { dueDate: today, priority: 'High', status: 'To Do', category: 'Operations', assignee: 'Admin' } })}>
              <Plus size={15} /> Add task
            </Button>}
          </>
        }
        action={
          <>
            <div className="mr-auto inline-flex rounded-lg border border-line bg-pale p-0.5">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-brand shadow-xs"
              >
                <CheckSquare size={13} /> Tasks ({stats.open})
              </button>
              <button
                type="button"
                onClick={() => go('Events')}
                className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-muted hover:text-ink"
              >
                <CalendarPlus size={13} /> Events ({todayEventsCount})
              </button>
            </div>
            <Button variant="soft" onClick={() => setReportOpen(true)}>
              <Copy size={14} /> Daily Report
            </Button>
          </>
        }
      />

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard
          label="Open tasks"
          value={stats.open}
          delta={`${stats.urgentHigh} urgent or high`}
          icon={CheckSquare}
          tint="mint"
          onClick={() => {
            setView('List');
            setShowDone(false);
          }}
        />
        <StatCard
          label="Urgent / High"
          value={stats.urgentHigh}
          delta="Priority queue"
          icon={AlertTriangle}
          tint="gold"
          onClick={() => {
            setView('List');
            setPriorityFilter('Urgent');
          }}
        />
        <StatCard
          label="Overdue"
          value={stats.overdue}
          delta={stats.overdue ? 'Past due date' : 'All on schedule'}
          icon={AlertCircle}
          tint="rose"
          onClick={() => setView('List')}
        />
        <StatCard
          label="Pending reminders"
          value={stats.alerts}
          delta="Needs follow-up"
          icon={Sparkles}
          tint="blue"
          onClick={() => setView('Alerts')}
        />
        <StatCard
          label="Completed"
          value={stats.done}
          delta="Resolved tasks"
          icon={CheckCircle2}
          tint="emerald"
          onClick={() => {
            setView('Board');
            setShowDone(true);
          }}
        />
      </div>

      {/* Inline Quick Add Bar */}
      {canTasks && (
      <Card className="p-3 sm:p-3.5">
        <form onSubmit={handleQuickSubmit} className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex flex-1 items-center gap-2 rounded-lg border border-line bg-pale/60 px-3 py-2 focus-within:border-brand-2 focus-within:bg-white">
            <Plus size={15} className="shrink-0 text-brand" />
            <input
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="Quick-add a task… (e.g. Call Ali Raza for Month-1 payment proof)"
              className="w-full border-0 bg-transparent text-xs text-ink outline-0 placeholder:text-muted"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={quickCat}
              onChange={(e) => setQuickCat(e.target.value)}
              className="h-9 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0"
            >
              {TASK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={quickPriority}
              onChange={(e) => setQuickPriority(e.target.value)}
              className="h-9 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0"
            >
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={quickDue}
              onChange={(e) => setQuickDue(e.target.value)}
              className="h-9 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0"
            />
            <Button type="submit" variant="primary" size="md" disabled={!quickTitle.trim()}>
              Add task
            </Button>
          </div>
        </form>
      </Card>
      )}

      <div
        className={`grid items-start gap-4 ${
          activeTask ? 'grid-cols-1 xl:grid-cols-[minmax(0,1fr)_350px]' : 'grid-cols-1'
        }`}
      >
        <Card className="min-w-0 overflow-hidden">
          {/* Toolbar */}
          <div className="space-y-3 border-b border-line px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="inline-flex flex-wrap rounded-lg border border-line bg-pale p-0.5">
                {[
                  ['Board', 'Board View', Kanban],
                  ['List', `List View (${filteredTasks.length})`, LayoutList],
                  ['Alerts', `Reminders (${filteredAlerts.length})`, AlertTriangle],
                ].map(([key, label, Icon]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setView(key)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                      view === key ? 'bg-white text-brand shadow-xs' : 'text-muted hover:text-ink'
                    }`}
                  >
                    <Icon size={13} />
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="order-last ml-auto flex h-8 items-center gap-1.5 rounded-lg border border-line bg-pale px-2.5 max-sm:ml-0 max-sm:w-full">
                  <Search size={14} className="text-muted" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search tasks…"
                    className="w-32 border-0 bg-transparent text-xs text-ink outline-0 placeholder:text-muted sm:w-44"
                  />
                </div>

                <select
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                  className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0"
                >
                  <option value="All">All priorities</option>
                  {TASK_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>

                {view !== 'Alerts' && (
                  <select
                    value={assigneeFilter}
                    onChange={(e) => setAssigneeFilter(e.target.value)}
                    className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0"
                  >
                    {assignees.map((a) => (
                      <option key={a} value={a}>
                        {a === 'All' ? 'Everyone' : a}
                      </option>
                    ))}
                  </select>
                )}

                {view !== 'Alerts' && (
                  <button
                    type="button"
                    onClick={() => setShowDone((s) => !s)}
                    className={`h-8 rounded-lg border px-2.5 text-xs font-semibold transition ${
                      showDone
                        ? 'border-brand/25 bg-mint/60 text-brand'
                        : 'border-line bg-white text-muted'
                    }`}
                  >
                    {showDone ? 'Hide completed' : 'Show completed'}
                  </button>
                )}

                <SortControl
                  options={view === 'Alerts' ? ALERT_SORTS : TASK_SORTS}
                  sort={view === 'Alerts' ? alertSort : taskSort}
                  onChange={view === 'Alerts' ? setAlertSort : setTaskSort}
                />
                {hasTaskFilters && (
                  <Button size="sm" variant="secondary" onClick={clearTaskFilters}>
                    <X size={13} /> Clear filters
                  </Button>
                )}
              </div>
            </div>

            {/* Category filter strip */}
            <div className="flex flex-wrap items-center gap-1">
              {['All', ...TASK_CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    categoryFilter === cat
                      ? 'bg-mint text-brand'
                      : 'text-muted hover:bg-pale hover:text-ink'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* KANBAN BOARD VIEW */}
          {view === 'Board' && (
            <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-2 xl:grid-cols-4">
              {TASK_STATUSES.map((colStatus) => {
                const colTasks = filteredTasks.filter((t) => t.status === colStatus);
                return (
                  <div
                    key={colStatus}
                    className="flex min-h-[260px] flex-col rounded-xl border border-line bg-pale/45 p-2.5"
                  >
                    <div className="mb-2.5 flex items-center justify-between px-1">
                      <div className="flex items-center gap-2">
                        <Badge status={colStatus}>{colStatus}</Badge>
                        <span className="text-xs font-bold text-muted">{colTasks.length}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setModal({
                            type: 'record',
                            table: 'tasks',
                            record: { status: colStatus, priority: 'Medium', dueDate: today, assignee: 'Admin' },
                          })
                        }
                        className="grid size-6 place-items-center rounded-md text-muted hover:bg-white hover:text-brand"
                        title={`Add task in ${colStatus}`}
                      >
                        <Plus size={14} />
                      </button>
                    </div>

                    <div className="space-y-2">
                      {colTasks.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-line py-8 text-center text-[11px] text-muted">
                          No {colStatus.toLowerCase()} tasks
                        </div>
                      ) : (
                        colTasks.map((t) => {
                          const isSelected = activeTask?.id === t.id;
                          const isOverdue = t.status !== 'Done' && t.dueDate && t.dueDate < today;
                          const doneSteps = (t.checklist || []).filter((c) => c.done).length;
                          const totalSteps = (t.checklist || []).length;
                          return (
                            <div
                              key={t.id}
                              onClick={() => setSelected(t)}
                              className={`cursor-pointer overflow-hidden rounded-xl border bg-white p-3 transition hover:border-brand/30 hover:shadow-xs ${
                                isSelected ? 'border-brand ring-2 ring-mint' : 'border-line'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`size-2 shrink-0 rounded-full ${priorityBarColor(
                                      t.priority
                                    )}`}
                                  />
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                                    {t.category}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  title={t.status === 'Done' ? 'Reopen task' : 'Mark done'}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleTaskStatus(t.id);
                                  }}
                                  className={`grid size-5 shrink-0 place-items-center rounded border transition ${
                                    t.status === 'Done'
                                      ? 'border-brand bg-brand text-white'
                                      : 'border-line bg-pale text-transparent hover:border-brand hover:text-brand'
                                  }`}
                                >
                                  <Check size={12} />
                                </button>
                              </div>

                              <b
                                className={`mt-1.5 block text-xs font-semibold leading-snug ${
                                  t.status === 'Done' ? 'text-muted line-through' : 'text-ink'
                                }`}
                              >
                                {t.title}
                              </b>

                              {t.linkedName && (
                                <div className="mt-1.5 break-words text-[11px] font-medium text-brand-2" onClick={(e) => e.stopPropagation()}>
                                  {t.linkedTable === 'students' ? (
                                    <EntityHover kind="student" name={t.linkedName} studentId={t.linkedId} data={data} onOpen={onOpenQuickView}>
                                      {t.linkedName}
                                    </EntityHover>
                                  ) : t.linkedTable === 'demos' ? (
                                    <EntityHover kind="demo" name={t.linkedName} demoId={t.linkedId} data={data} onOpen={onOpenQuickView}>
                                      {t.linkedName}
                                    </EntityHover>
                                  ) : t.linkedTable === 'teachers' ? (
                                    <EntityHover kind="teacher" name={t.linkedName} teacherId={t.linkedId} data={data} onOpen={onOpenQuickView}>
                                      {t.linkedName}
                                    </EntityHover>
                                  ) : (
                                    t.linkedName
                                  )}
                                </div>
                              )}

                              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-line/70 pt-2 text-[10px] text-muted">
                                <span className={isOverdue ? 'font-bold text-danger' : ''}>
                                  {t.dueDate ? prettyDate(t.dueDate) : 'No due date'}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  {totalSteps > 0 && (
                                    <span className="rounded bg-pale px-1.5 py-0.5 font-semibold text-ink">
                                      {doneSteps}/{totalSteps}
                                    </span>
                                  )}
                                  <Badge status={t.priority} className="px-1.5 py-0 text-[10px]">
                                    {t.priority}
                                  </Badge>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* LIST VIEW */}
          {view === 'List' && (
            <>
              {filteredTasks.length === 0 ? (
                <EmptyState
                  icon={CheckSquare}
                  title="No matching tasks"
                  sub="Add a new task above or clear your filters."
                />
              ) : (
                <div className="divide-y divide-line">
                  {filteredTasks.map((t) => {
                    const isSelected = activeTask?.id === t.id;
                    const isOverdue = t.status !== 'Done' && t.dueDate && t.dueDate < today;
                    const doneSteps = (t.checklist || []).filter((c) => c.done).length;
                    const totalSteps = (t.checklist || []).length;
                    return (
                      <div
                        key={t.id}
                        onClick={() => setSelected(t)}
                        className={`flex cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition ${
                          isSelected ? 'bg-mint/45' : 'hover:bg-pale/60'
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleTaskStatus(t.id);
                            }}
                            className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded border transition ${
                              t.status === 'Done'
                                ? 'border-brand bg-brand text-white'
                                : 'border-muted/50 bg-white text-transparent hover:border-brand'
                            }`}
                            aria-label="Toggle task completion"
                          >
                            <Check size={12} />
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <b
                                className={`text-xs font-semibold sm:text-[13px] ${
                                  t.status === 'Done' ? 'text-muted line-through' : 'text-ink'
                                }`}
                              >
                                {t.title}
                              </b>
                              {totalSteps > 0 && (
                                <span className="rounded-md bg-pale px-1.5 py-0.5 text-[10px] font-semibold text-ink">
                                  {doneSteps}/{totalSteps} steps
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted">
                              <span>{t.category}</span>
                              {t.assignee && (
                                <span>
                                  Assignee:{' '}
                                  {t.assignee !== 'Admin' ? (
                                    <EntityHover kind="teacher" name={t.assignee} data={data} onOpen={onOpenQuickView}>
                                      {t.assignee}
                                    </EntityHover>
                                  ) : (
                                    t.assignee
                                  )}
                                </span>
                              )}
                              {t.linkedName && (
                                <span className="text-brand-2" onClick={(e) => e.stopPropagation()}>
                                  {t.linkedTable === 'students' ? (
                                    <EntityHover kind="student" name={t.linkedName} studentId={t.linkedId} data={data} onOpen={onOpenQuickView}>
                                      {t.linkedName}
                                    </EntityHover>
                                  ) : t.linkedTable === 'demos' ? (
                                    <EntityHover kind="demo" name={t.linkedName} demoId={t.linkedId} data={data} onOpen={onOpenQuickView}>
                                      {t.linkedName}
                                    </EntityHover>
                                  ) : t.linkedTable === 'teachers' ? (
                                    <EntityHover kind="teacher" name={t.linkedName} teacherId={t.linkedId} data={data} onOpen={onOpenQuickView}>
                                      {t.linkedName}
                                    </EntityHover>
                                  ) : (
                                    t.linkedName
                                  )}
                                </span>
                              )}
                              {t.dueDate && (
                                <span className={isOverdue ? 'font-bold text-danger' : ''}>
                                  Due {prettyDate(t.dueDate)}
                                  {isOverdue ? ' (Overdue)' : ''}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <Badge status={t.priority}>{t.priority}</Badge>
                          <Badge status={t.status}>{t.status}</Badge>
                          <ChevronRight size={15} className="text-muted" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* LIVE AUTO-SYNCED OPS ALERTS VIEW */}
          {view === 'Alerts' && (
            <>
              {filteredAlerts.length === 0 ? (
                <EmptyState
                  icon={CheckCircle2}
                  title="All caught up"
                  sub="No pending fee checks, missing teachers, unconfirmed classes, or unmarked attendance."
                />
              ) : (
                <div className="divide-y divide-line">
                  {filteredAlerts.map((alert) => {
                    const alreadyTracked = tasks.some(
                      (t) =>
                        t.status !== 'Done' &&
                        ((t.linkedId && t.linkedId === alert.linkedId && t.category === alert.category) ||
                          t.title.toLowerCase() === alert.title.toLowerCase())
                    );
                    return (
                      <div
                        key={alert.id}
                        className="flex flex-col justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center"
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <div
                            className={`mt-1 size-2.5 shrink-0 rounded-full ${priorityBarColor(
                              alert.priority
                            )}`}
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <b className="text-xs font-semibold text-ink sm:text-[13px]">
                                {alert.title}
                              </b>
                              <Badge status={alert.priority}>{alert.priority}</Badge>
                              <Badge status={alert.category}>{alert.category}</Badge>
                            </div>
                            <p className="mt-1 text-xs text-muted">{alert.detail}</p>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {!alreadyTracked && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => promoteAlertToTask(alert)}
                            >
                              <Plus size={13} /> Track as task
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() =>
                              jumpToLinked(alert.linkedTable, alert.linkedId, alert.targetPage)
                            }
                          >
                            {alert.actionLabel} <ArrowRight size={13} />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </Card>

        {/* Desktop Sticky Task Panel */}
        {activeTask && (
          <aside className="sticky top-20 hidden h-[calc(100dvh-156px)] min-h-[320px] flex-col overflow-hidden rounded-xl border border-line bg-white shadow-[0_2px_12px_rgba(23,77,63,0.05)] xl:flex">
            {detailBody}
          </aside>
        )}
      </div>

      {/* Mobile Task Slide-Over */}
      {activeTask && (
        <SlideOverDrawer
          open
          onClose={() => setSelected(null)}
          breakpointClass="xl:hidden"
          lockOnlyBelowXl
        >
          {detailBody}
        </SlideOverDrawer>
      )}

      {/* Shareable Daily Report */}
      {reportOpen && (
        <ModalShell
          eyebrow="DAILY WORK · SHAREABLE SUMMARY"
          title="Daily Task Report"
          sub="A ready-to-paste summary of the tasks completed on the selected day."
          onClose={() => setReportOpen(false)}
          maxWidth="max-w-[620px]"
          footer={
            <>
              <Button variant="secondary" onClick={() => setReportOpen(false)}>
                Close
              </Button>
              <Button variant="primary" onClick={copyReport}>
                {reportCopied ? <Check size={14} /> : <Copy size={14} />}
                {reportCopied ? 'Copied' : 'Copy Report'}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-muted">
                Day
                <input
                  type="date"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value || today)}
                  className="border-0 bg-transparent text-xs font-semibold text-ink outline-0"
                />
              </label>
              <div className="inline-flex rounded-lg border border-line bg-pale p-0.5">
                {[
                  ['discord', 'Discord'],
                  ['whatsapp', 'WhatsApp'],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setReportPlatform(key)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                      reportPlatform === key ? 'bg-white text-brand shadow-xs' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <pre className="max-h-[46dvh] overflow-y-auto overscroll-contain whitespace-pre-wrap break-words rounded-xl border border-line bg-pale/50 p-3.5 font-sans text-xs leading-relaxed text-ink">
              {reportText}
            </pre>

            <p className="text-[11px] text-muted">
              Tip: pick Discord or WhatsApp to match the bold style of that app, then paste the copied report
              directly into the chat.
            </p>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
