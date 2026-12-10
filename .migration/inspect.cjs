const fs=require('fs');
const O=fs.readFileSync('.migration/main.baseline.jsx','utf8').split(/\r?\n/)[145];
const N=fs.readFileSync('src/main.jsx','utf8').split(/\r?\n/)[145];
const iO=O.indexOf('placeholder={type==');
const iN=N.indexOf('placeholder={type==');
console.log('O raw:',JSON.stringify(O.slice(iO-300,iO+260)));
console.log('N raw:',JSON.stringify(N.slice(iN-300,iN+260)));
