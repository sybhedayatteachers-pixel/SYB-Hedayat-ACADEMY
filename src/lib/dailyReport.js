import { TASK_CATEGORIES, prettyDate } from './constants.js';

const PLATFORMS = {
  discord: (text) => `**${text}**`,
  whatsapp: (text) => `*${text}*`,
  plain: (text) => text,
};

// A task counts as done on a day when it is Done and its completion date matches.
// Older records without a completion stamp fall back to the due date.
function isDoneOn(task, date) {
  if (!task || task.status !== 'Done') return false;
  if (task.completedAt) return task.completedAt === date;
  return task.dueDate === date;
}

function categoryOrder(a, b) {
  const ai = TASK_CATEGORIES.indexOf(a);
  const bi = TASK_CATEGORIES.indexOf(b);
  if (ai === -1 && bi === -1) return a.localeCompare(b);
  if (ai === -1) return 1;
  if (bi === -1) return -1;
  return ai - bi;
}

export function getDoneTasksOn(tasks, date) {
  return (tasks || []).filter((t) => isDoneOn(t, date));
}

export function buildDailyTaskReport(tasks, { date, platform = 'discord' } = {}) {
  const bold = PLATFORMS[platform] || PLATFORMS.plain;
  const all = tasks || [];
  const done = getDoneTasksOn(all, date);
  const open = all.filter((t) => t.status !== 'Done');
  const urgentHigh = open.filter((t) => t.priority === 'Urgent' || t.priority === 'High');
  const overdue = open.filter((t) => t.dueDate && t.dueDate < date);

  const lines = ['📋 Daily Task Report', `📅 ${prettyDate(date)}`, ''];

  if (!done.length) {
    lines.push('✅ No tasks completed on this day.');
  } else {
    lines.push(`✅ ${bold(`Completed: ${done.length}`)}`, '');

    const groups = new Map();
    for (const task of done) {
      const category = task.category || 'General';
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category).push(task);
    }

    const sortedGroups = Array.from(groups.entries()).sort(([a], [b]) => categoryOrder(a, b));
    for (const [category, items] of sortedGroups) {
      lines.push(bold(category));
      for (const task of items) {
        const who = task.assignee && task.assignee !== 'Admin' ? ` – ${task.assignee}` : '';
        lines.push(`• ${task.title}${who}`);
      }
      lines.push('');
    }
  }

  lines.push(`⏳ Still open: ${open.length}`);
  if (urgentHigh.length) lines.push(`🚨 Urgent / High: ${urgentHigh.length}`);
  if (overdue.length) lines.push(`⚠️ Overdue: ${overdue.length}`);

  return lines.join('\n').trim();
}
