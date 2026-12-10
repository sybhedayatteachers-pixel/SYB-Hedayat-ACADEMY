import pkg from 'xlsx';
const XLSX = pkg.default ?? pkg;

const files = process.argv.slice(2);
for (const f of files) {
  console.log('\n===== FILE:', f);
  const wb = XLSX.readFile(f, { cellDates: true });
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' });
    console.log(`\n--- SHEET: ${name} (rows: ${rows.length})`);
    const limit = Math.min(8, rows.length);
    for (let i = 0; i < limit; i++) {
      console.log(i, JSON.stringify(rows[i]).slice(0, 700));
    }
  }
}
