const fs=require('fs');
const file='src/main.jsx';
let s=fs.readFileSync(file,'utf8');
const re=/\{new Date\(todayISO\(\)\+'T12:00:00'\)\.toLocaleDateString\('en',\{weekday:'long'\}\)\.toUpperCase\(\)\} \u00B7 /;
if(!re.test(s)){console.log('NOT FOUND');process.exit(1);}
s=s.replace(re,'');
fs.writeFileSync(file,s);
console.log('duplicate weekday removed');
