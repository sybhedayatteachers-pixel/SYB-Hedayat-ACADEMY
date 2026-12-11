import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ChevronLeft,
  ChevronRight,
  FileUp,
  MoreHorizontal,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { TABLES, fmtFee, normalize, prettyDate } from '../lib/constants.js';
import { checkTeacherAvailability } from '../lib/syncEngine.js';
import { RecordDetail } from './RecordDetail.jsx';
import { Badge, Button, Card, CopyChip, EmptyState, PageHeader, TimeTag } from './ui.jsx';

const PAGE_SIZE = 25;

export function RecordsPage({
  table,
  data,
  rows,
  query,
  setQuery,
  filter,
  setFilter,
  selected,
  setSelected,
  setModal,
  exportTable,
  exportRows,
  fileRef,
  onDelete,
  onBulkDelete,
  onEnrollFromDemo,
  onConvertLeadToDemo,
  onQuickSessionMark,
  askPrompt,
}) {
  const cfg = TABLES[table];
  const Icon = cfg.icon;
  const [secondaryFilter, setSecondaryFilter] = useState('All');
  const [pageIndex, setPageIndex] = useState(1);
  const [selectedIds, setSelectedIds] = useState([]);

  useEffect(() => {
    setSecondaryFilter('All');
    setPageIndex(1);
    setSelectedIds([]);
  }, [table]);

  useEffect(() => {
    setPageIndex(1);
  }, [query, filter, secondaryFilter]);

  const filters = useMemo(
    () => [
      'All',
      ...(table === 'intake'
        ? ['Enrolled', 'Lead', 'Needs Attention']
        : table === 'students'
          ? ['Enrolled', 'Paused', 'Withdrawn']
          : table === 'demos'
            ? ['Pending', 'Past', 'Enrolled', 'Cancelled']
            : table === 'leads'
              ? ['New', 'Contacted', 'Demo Booked', 'Converted']
              : table === 'teachers'
                ? ['Active', 'Inactive']
                : table === 'sessions'
                  ? ['Pending', 'Recorded', 'Present', 'Absent']
                  : table === 'zoom'
                    ? ['Assigned', 'Available', 'Active', 'Inactive']
                    : table === 'users'
                      ? ['Active', 'Disabled', 'Invited']
                      : []),
    ],
    [table]
  );

  const secondaryOptions = useMemo(() => {
    if (table === 'students' || table === 'intake') {
      return ['All', 'Paid', 'Pending', 'Due', 'Free'];
    }
    if (table === 'demos' || table === 'leads' || table === 'sessions') {
      const teachers = [...new Set(rows.map((r) => r.teacher).filter(Boolean))].sort();
      return ['All', ...teachers];
    }
    if (table === 'zoom') {
      return ['All', 'Admin', 'Teacher', 'Student', 'Test'];
    }
    return [];
  }, [table, rows]);

  const visible = useMemo(() => {
    return rows
      .filter(
        (r) =>
          !query.trim() ||
          Object.values(r).some((v) =>
            String(v || '').toLowerCase().includes(query.toLowerCase())
          )
      )
      .filter((r) => {
        if (filter === 'All') return true;
        if (table === 'intake') {
          if (filter === 'Needs Attention') return Boolean(r.needsAttention);
          return String(r.rosterStatus || '').toLowerCase() === filter.toLowerCase();
        }
        if (table === 'demos') {
          const cat =
            r.viewCategory ||
            (r.status === 'Cancelled'
              ? 'Cancelled'
              : r.enrollment === 'Enrolled'
                ? 'Enrolled'
                : r.status === 'Scheduled'
                  ? 'Pending'
                  : 'Past');
          return cat.toLowerCase() === filter.toLowerCase();
        }
        const st = String(r.status || r.outcome || r.studentMark || '').toLowerCase();
        return st === filter.toLowerCase() || st.includes(filter.toLowerCase());
      })
      .filter((r) => {
        if (secondaryFilter === 'All') return true;
        if (table === 'students' || table === 'intake') {
          return normalize(r.payment) === normalize(secondaryFilter);
        }
        if (table === 'zoom') return normalize(r.type) === normalize(secondaryFilter);
        return normalize(r.teacher) === normalize(secondaryFilter);
      });
  }, [rows, query, filter, secondaryFilter, table]);

  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(pageIndex, totalPages);
  const pagedRows = useMemo(
    () => visible.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [visible, safePage]
  );

  const selectedRow = selected ? rows.find((r) => r.id === selected.id) : null;

  const allOnPageSelected =
    pagedRows.length > 0 && pagedRows.every((r) => selectedIds.includes(r.id));

  const toggleAllOnPage = () => {
    if (allOnPageSelected) {
      const onPage = new Set(pagedRows.map((r) => r.id));
      setSelectedIds((prev) => prev.filter((x) => !onPage.has(x)));
    } else {
      const merged = new Set([...selectedIds, ...pagedRows.map((r) => r.id)]);
      setSelectedIds(Array.from(merged));
    }
  };

  const toggleOne = (rowId) => {
    setSelectedIds((prev) =>
      prev.includes(rowId) ? prev.filter((x) => x !== rowId) : [...prev, rowId]
    );
  };

  const columns =
    table === 'intake'
      ? ['ROUTE', 'COURSE', 'PHONE / WHATSAPP', 'TEACHER', 'PAYMENT', 'STAGE / FOLLOW-UP']
      : table === 'students'
        ? ['COURSE', 'TEACHER', 'PHONE', 'JOINED', 'PAYMENT', 'STATUS']
        : table === 'demos'
          ? ['DATE & TIME', 'PHONE / WHATSAPP', 'PREFERENCE', 'TEACHER 1 / RESPONSE', 'TEACHER 2', 'STATUS']
          : table === 'leads'
            ? ['COURSE', 'PHONE / WHATSAPP', 'SOURCE', 'STATUS']
            : table === 'teachers'
              ? ['STAFF ID', 'SUBJECTS', 'ZOOM ACCOUNT', 'STATUS']
              : table === 'sessions'
                ? ['DATE', 'TIME', 'TEACHER', 'STUDENT', 'TEACHER']
                : table === 'zoom'
                  ? ['TYPE', 'ACCOUNT EMAIL', 'MEETING LINK', 'STATUS']
                  : ['EMAIL', 'ROLE', 'STATUS'];

  const renderCells = (row) => {
    if (table === 'intake') {
      return [
        <Badge key="rt" status={row.route === 'Demo' ? 'Scheduled' : 'Pending'}>
          {row.route || 'Demo'}
        </Badge>,
        <span key="crs" className="block max-w-[160px] truncate">
          {row.course || '—'}
        </span>,
        <CopyChip key="ph" value={row.whatsapp || row.contact} />,
        row.teacher || <span key="t" className="text-muted">Unassigned</span>,
        <Badge key="pay" status={row.payment || 'Pending'}>
          {row.payment || 'Pending'}
        </Badge>,
        <div key="ros" className="flex flex-wrap items-center gap-1.5">
          <Badge status={row.rosterStatus === 'Enrolled' ? 'Enrolled' : 'Contacted'}>
            {row.rosterStatus || 'Lead'}
          </Badge>
          {row.needsAttention && (
            <Badge status="Pending" className="max-w-[160px] truncate" title={row.needsAttention}>
              {row.needsAttention}
            </Badge>
          )}
        </div>,
      ];
    }
    if (table === 'students') {
      return [
        row.course || '—',
        row.teacher || 'Unassigned',
        <CopyChip key="ph" value={row.whatsapp || row.contact} />,
        prettyDate(row.joined),
        <div key="pay" className="flex items-center gap-2">
          <Badge status={row.payment || 'Pending'}>
            {row.payment || '—'}
          </Badge>
          {row.fee ? <span className="text-xs font-medium text-muted">{fmtFee(row.fee)}</span> : null}
        </div>,
        <Badge key="st" status={row.status}>
          {row.status || '—'}
        </Badge>,
      ];
    }
    if (table === 'demos') {
      const avail =
        row.teacher && row.date && row.time && row.status === 'Scheduled'
          ? checkTeacherAvailability(data, row.teacher, row.date, row.time, row.end, row.id)
          : null;
      const t1 = row.backup1 || row.teacher;
      return [
        <div key="dt" className="space-y-0.5">
          <div className="font-medium text-ink">{prettyDate(row.date)}</div>
          <TimeTag t={row.time} compact />
        </div>,
        <CopyChip key="ph" value={row.whatsapp || row.contact} />,
        <span key="pref" className="block max-w-[150px] truncate text-muted" title={row.teacherPreference || ''}>
          {row.teacherPreference || '—'}
        </span>,
        <div key="t1" className="space-y-0.5">
          <div className="flex items-center gap-1.5">
            <span>{t1 || '—'}</span>
            {avail && !avail.available && (
              <Badge status="Conflict" className="px-1.5 py-0 text-[10px]">
                Conflict
              </Badge>
            )}
          </div>
          {row.response1 && (
            <span className="block text-[10px] text-muted">{row.response1}</span>
          )}
        </div>,
        row.backup2 || '—',
        <div key="st" className="flex flex-wrap items-center gap-1">
          <Badge status={row.status}>{row.status || 'Scheduled'}</Badge>
          {row.enrollment === 'Enrolled' && <Badge status="Enrolled">Enrolled</Badge>}
        </div>,
      ];
    }
    if (table === 'leads') {
      return [
        <span key="crs" className="block max-w-[180px] truncate">
          {row.course || '—'}
        </span>,
        <CopyChip key="ph" value={row.whatsapp || row.contact} />,
        row.source || '—',
        <Badge key="st" status={row.status}>
          {row.status || 'New'}
        </Badge>,
      ];
    }
    if (table === 'teachers') {
      return [
        row.id,
        row.subjects || '—',
        row.zoom || '—',
        <Badge key="st" status={row.status}>
          {row.status || 'Active'}
        </Badge>,
      ];
    }
    if (table === 'sessions') {
      return [
        prettyDate(row.date),
        <TimeTag key="tm" t={row.time} />,
        row.teacher || '—',
        <Badge key="sm" status={row.studentMark || 'Pending'}>
          {row.studentMark || 'Pending'}
        </Badge>,
        <Badge key="tm2" status={row.teacherMark || 'Pending'}>
          {row.teacherMark || 'Pending'}
        </Badge>,
      ];
    }
    if (table === 'zoom') {
      return [
        row.type || '—',
        row.id || '—',
        row.meeting || '—',
        <Badge key="st" status={row.status}>
          {row.status || '—'}
        </Badge>,
      ];
    }
    return [
      row.email || '—',
      row.role || '—',
      <Badge key="st" status={row.status}>
        {row.status || 'Active'}
      </Badge>,
    ];
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="ACADEMY RECORDS"
        title={cfg.title}
        sub={
          table === 'intake'
            ? 'Track prospective students from inquiry and demo through payment and enrollment.'
            : table === 'demos'
              ? 'Manage demo bookings, teacher confirmations, outcomes, and one-click enrollment.'
              : table === 'students'
                ? 'Manage enrolled students, class days, timings, teachers, and monthly fees.'
                : `Manage ${cfg.title.toLowerCase()} across the academy.`
        }
        action={
          <>
            <Button
              variant="soft"
              onClick={() =>
                askPrompt(
                  `Review ${cfg.title.toLowerCase()} and highlight pending admin tasks such as fees due, follow-ups, or missing timings.`
                )
              }
            >
              <Sparkles size={14} /> Ask Assistant
            </Button>
            {table !== 'users' && (
              <>
                <Button variant="secondary" onClick={() => fileRef.current?.click()}>
                  <FileUp size={14} /> Import
                </Button>
                <Button variant="secondary" onClick={() => exportTable(table)}>
                  <ArrowDownToLine size={14} /> Export
                </Button>
              </>
            )}
            <Button
              variant="primary"
              onClick={() =>
                setModal(table === 'users' ? { type: 'invite' } : { type: 'record', table })
              }
            >
              <Plus size={15} />{' '}
              {table === 'users'
                ? 'Invite user'
                : table === 'demos'
                  ? 'Book Demo'
                  : `Add ${cfg.singular}`}
            </Button>
          </>
        }
      />

      <div
        className={`grid items-start gap-4 ${
          selectedRow ? 'grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px]' : 'grid-cols-1'
        }`}
      >
        <Card className="min-w-0 overflow-hidden">
          {/* Filter + Search Bar */}
          <div className="flex flex-col gap-3 border-b border-line px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1">
              {filters.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    filter === f
                      ? 'bg-mint text-brand'
                      : 'text-muted hover:bg-pale hover:text-ink'
                  }`}
                >
                  {f}
                  {f === 'All' && <span className="ml-1.5 text-muted">({rows.length})</span>}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {secondaryOptions.length > 0 && (
                <select
                  value={secondaryFilter}
                  onChange={(e) => setSecondaryFilter(e.target.value)}
                  className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0 focus:border-brand-2"
                >
                  {secondaryOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt === 'All'
                        ? table === 'students' || table === 'intake'
                          ? 'All payments'
                          : table === 'zoom'
                            ? 'All types'
                            : 'All teachers'
                        : opt}
                    </option>
                  ))}
                </select>
              )}

              <div className="flex h-8 flex-1 items-center gap-1.5 rounded-lg border border-line bg-pale px-2.5 sm:flex-none">
                <Search size={14} className="text-muted" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search ${cfg.title.toLowerCase()}…`}
                  className="w-full border-0 bg-transparent text-xs text-ink outline-0 placeholder:text-muted sm:w-44"
                />
              </div>
            </div>
          </div>

          {/* Bulk Action Bar */}
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-mint/60 px-4 py-2 text-xs text-brand">
              <span className="font-semibold">{selectedIds.length} selected</span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    exportRows(
                      table,
                      rows.filter((r) => selectedIds.includes(r.id))
                    )
                  }
                >
                  <ArrowDownToLine size={13} /> Export selected
                </Button>
                {table !== 'users' && (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      onBulkDelete(table, selectedIds);
                      setSelectedIds([]);
                    }}
                  >
                    <Trash2 size={13} /> Delete selected
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-xs font-semibold text-muted hover:text-ink"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {/* Empty State */}
          {pagedRows.length === 0 ? (
            <EmptyState
              icon={Icon}
              title={`No ${cfg.title.toLowerCase()} found`}
              sub={
                rows.length
                  ? 'Try adjusting your search or filters.'
                  : 'Add your first item or import a spreadsheet.'
              }
              action={
                !rows.length ? (
                  <Button
                    variant="primary"
                    onClick={() =>
                      setModal(table === 'users' ? { type: 'invite' } : { type: 'record', table })
                    }
                  >
                    <Plus size={14} /> Add {cfg.singular}
                  </Button>
                ) : null
              }
            />
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="divide-y divide-line md:hidden">
                {pagedRows.map((row) => {
                  const name = row.name || row.person || row.id;
                  const active = selectedRow?.id === row.id;
                  return (
                    <div
                      key={row.id}
                      onClick={() => setSelected(row)}
                      className={`cursor-pointer space-y-2 p-4 transition ${
                        active ? 'bg-mint/40' : 'hover:bg-pale/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="grid size-8 shrink-0 place-items-center rounded-full bg-mint text-xs font-bold text-brand">
                            {String(name)[0]?.toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <b className="block truncate text-sm font-bold text-ink">{name}</b>
                            <small className="text-[11px] text-muted">{row.id}</small>
                          </div>
                        </div>
                        <Badge status={row.status || row.studentMark || 'Active'}>
                          {row.status || row.studentMark || 'Active'}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                        {row.course && <span>{row.course}</span>}
                        {row.teacher && <span>Teacher: {row.teacher}</span>}
                        {table === 'students' && (row.payment || row.fee) && (
                          <span>
                            {row.payment || '—'}
                            {row.fee ? ` · ${fmtFee(row.fee)}` : ''}
                          </span>
                        )}
                        {row.date && <span>{prettyDate(row.date)}</span>}
                        {row.time && <TimeTag t={row.time} compact />}
                        {row.contact && <span>{row.contact}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                      <th className="w-10 px-4 py-3">
                        <input
                          type="checkbox"
                          checked={allOnPageSelected}
                          onChange={toggleAllOnPage}
                          className="size-3.5 accent-brand"
                        />
                      </th>
                      <th className="px-3 py-3">
                        {table === 'demos' || table === 'sessions'
                          ? 'STUDENT'
                          : cfg.singular.toUpperCase()}
                      </th>
                      {columns.map((col) => (
                        <th key={col} className="whitespace-nowrap px-3 py-3">
                          {col}
                        </th>
                      ))}
                      <th className="w-10 px-3 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {pagedRows.map((row) => {
                      const name = row.name || row.person || row.id;
                      const active = selectedRow?.id === row.id;
                      return (
                        <tr
                          key={row.id}
                          onClick={() => setSelected(row)}
                          className={`cursor-pointer transition ${
                            active ? 'bg-mint/45' : 'hover:bg-pale/60'
                          }`}
                        >
                          <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(row.id)}
                              onChange={() => toggleOne(row.id)}
                              className="size-3.5 accent-brand"
                            />
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2.5">
                              <div className="grid size-7 shrink-0 place-items-center rounded-full bg-mint text-xs font-bold text-brand">
                                {String(name)[0]?.toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <b className="block max-w-[165px] truncate font-semibold text-ink">
                                  {name}
                                </b>
                                <small className="block text-[10px] text-muted">
                                  {row.id}
                                  {row.roll ? ` · ${row.roll}` : ''}
                                  {table === 'students' && row.status === 'Enrolled' && (row.payment === 'Due' || !row.teacher || !row.time) ? ' · Needs check' : ''}
                                </small>
                              </div>
                            </div>
                          </td>
                          {renderCells(row).map((cell, ci) => (
                            <td key={ci} className="whitespace-nowrap px-3 py-3 text-ink/85">
                              {cell}
                            </td>
                          ))}
                          <td className="px-3 py-3 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelected(row);
                              }}
                              className="grid size-7 place-items-center rounded-lg border-0 bg-transparent text-muted hover:bg-pale hover:text-ink"
                              aria-label="View details"
                            >
                              <MoreHorizontal size={16} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-xs text-muted">
            <span>
              Showing <b className="text-ink">{pagedRows.length}</b> of{' '}
              <b className="text-ink">{visible.length}</b> matching ({rows.length} total)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPageIndex((p) => Math.max(1, p - 1))}
                className="grid size-7 place-items-center rounded-lg border border-line bg-white text-ink hover:bg-pale disabled:opacity-40"
                aria-label="Previous page"
              >
                <ChevronLeft size={14} />
              </button>
              <span className="rounded-lg border border-brand/20 bg-mint px-2.5 py-1 text-[11px] font-bold text-brand">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPageIndex((p) => Math.min(totalPages, p + 1))}
                className="grid size-7 place-items-center rounded-lg border border-line bg-white text-ink hover:bg-pale disabled:opacity-40"
                aria-label="Next page"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </Card>

        {selectedRow && (
          <RecordDetail
            table={table}
            row={selectedRow}
            data={data}
            setModal={setModal}
            onDelete={onDelete}
            onEnrollFromDemo={onEnrollFromDemo}
            onConvertLeadToDemo={onConvertLeadToDemo}
            onQuickSessionMark={onQuickSessionMark}
            askPrompt={askPrompt}
            onClose={() => setSelected(null)}
          />
        )}
      </div>
    </div>
  );
}
