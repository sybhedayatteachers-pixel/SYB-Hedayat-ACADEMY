const fs=require('fs');
const src=fs.readFileSync('src/main.jsx','utf8');
const re=/className=(?:"([^"]*)"|\{`([^`]*)`\}|\{([^}]*)\})/g;
const semantic=/^(modal|panel|badge|sidebar|nav-item|nav-caption|nav-group|nav-count|sidebar-bottom|attend|chat-|record-|detail-|stat-|quick-|empty-|form-|import-|login-|settings-|table-|page-|topbar|breadcrumbs?|icon-btn|primary-btn|outline-btn|row-more|dots|brand|avatar|profile|sync-|week-|day-|mark-|seg-|filter-|data-|cell-|mini-|backup-|danger|enroll|title-|toolbar-|date-picker|share-hint|count-pill|attention-|assistant-|ai-launch|toast|spin|eyebrow|welcome-|overview-|schedule-|workspace-|scrim|menu-toggle|top-|search-|result-|time-|today-|radio-|preview-|invite-|team-|backup-|small-copy|connection-|muted-cell|row-selected|selected|active|online)/;
let m; const left=new Map();
while((m=re.exec(src))){
  const v=m[1]??m[2]??m[3]??'';
  const tokens=v.split(/[\s{}()?:'"`+$]+/).filter(t=>t&&semantic.test(t));
  for(const t of tokens) left.set(t,(left.get(t)||0)+1);
}
console.log('possible semantic leftovers:');
for(const [k,c] of [...left.entries()].sort((a,b)=>b[1]-a[1])) console.log(c+'x  '+k);
