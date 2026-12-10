const fs=require('fs');
for(const f of ['src/main.jsx','src/style.css','index.html','README.md','SETUP.md']){
 const s=fs.readFileSync(f,'utf8');
 const m=s.match(/[^\x00-\x7F]/g)||[];
 const counts={};
 // collect sequences of non-ascii of length up to 4
 for(let i=0;i<s.length;i++){ if(s.charCodeAt(i)>127){ let j=i; while(j<s.length && s.charCodeAt(j)>127 && j-i<5) j++; const seq=s.slice(i,j); counts[seq]=(counts[seq]||0)+1; i=j-1; } }
 console.log('FILE',f,'nonascii chars',m.length);
 console.log(JSON.stringify(counts,null,0));
}
