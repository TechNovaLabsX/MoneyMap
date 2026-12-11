"use strict";
const $=id=>document.getElementById(id);
const key="moneymap.v1";
const cats={expense:["Food","Housing","Transport","Education","Health","Bills","Other"],income:["Salary","Freelance","Gift","Other"]};
const money=new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"});
const pretty=c=>money.format(c/100);
const blank=()=>({version:1,transactions:[],budgets:{}});
const localDate=()=>{const d=new Date(),n=x=>String(x).padStart(2,"0");return [d.getFullYear(),n(d.getMonth()+1),n(d.getDate())].join("-");};
const day=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&s.slice(0,4)!=="0000"&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const monthKey=s=>typeof s==="string"&&/^\d{4}-(0[1-9]|1[0-2])$/.test(s)&&!s.startsWith("0000");
const cents=(text,zero=false)=>{const x=Number(text),c=Math.round(x*100);return String(text).trim()!==""&&Number.isSafeInteger(c)&&Math.abs(x*100-c)<0.00001&&c>=(zero?0:1)&&c<=1e9?c:null;};
const mk=(tag,txt)=>{const x=document.createElement(tag);if(txt!==undefined)x.textContent=txt;return x;};
function normalized(payload){
 if(!payload||payload.version!==1||!Array.isArray(payload.transactions)||payload.transactions.length>3000||!payload.budgets||typeof payload.budgets!=="object"||Array.isArray(payload.budgets))throw Error("Unrecognized MoneyMap backup.");
 const clean=blank(),ids=new Set();
 for(const x of payload.transactions){
  if(!x||typeof x.id!=="string"||!/^[a-zA-Z0-9_-]{1,80}$/.test(x.id)||ids.has(x.id)||!day(x.date)||!Object.hasOwn(cats,x.type)||!cats[x.type].includes(x.category)||!Number.isSafeInteger(x.cents)||x.cents<1||x.cents>1e9||typeof x.note!=="string"||x.note.length>100)throw Error("The backup contains an invalid transaction.");
  ids.add(x.id);clean.transactions.push({id:x.id,date:x.date,type:x.type,category:x.category,cents:x.cents,note:x.note});
 }
 for(const [m,row] of Object.entries(payload.budgets)){
  if(!monthKey(m)||!row||typeof row!=="object"||Array.isArray(row))throw Error("The backup contains an invalid budget month.");
  const limits={};for(const [cat,val] of Object.entries(row)){
   if(!cats.expense.includes(cat)||!Number.isSafeInteger(val)||val<1||val>1e9)throw Error("The backup contains an invalid budget amount.");
   limits[cat]=val;
  } if(Object.keys(limits).length)clean.budgets[m]=limits;
 }
 return clean;
}
let state=blank(), edit=null, editBase=null, budgetDraft=null, pending=false;
const rowEqual=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
function readJournal(){
 const raw=localStorage.getItem(key);
 return raw===null?blank():normalized(JSON.parse(raw));
}
try {state=readJournal();$("storage").textContent="Records are stored on this browser only.";}
catch{$("storage").textContent="Could not read browser storage. No records will be overwritten.";}
function message(txt){$("message").textContent=txt;}
async function changeJournal(apply){
 if(pending)return false;
 if(!navigator.locks?.request){
  message("This browser cannot safely save across tabs. Open MoneyMap in a current browser to make changes, or download a backup.");
  return false;
 }
 pending=true;
 try{
  await navigator.locks.request(key+".write", {mode:"exclusive"}, ()=>{
   const latest=readJournal();
   const next=normalized(apply(latest));
   localStorage.setItem(key,JSON.stringify(next));
   state=next;
  });
  $("storage").textContent="Saved on this browser only.";
  render();
  return true;
 }catch(error){
  try{state=readJournal();render();}catch{}
  message(error?.name==="MoneyMapConflict"?error.message:"Not saved. Browser storage is unavailable or invalid; your form is unchanged.");
  return false;
 }finally{pending=false;}
}
function conflict(text){const e=new Error(text);e.name="MoneyMapConflict";throw e;}
window.addEventListener("storage",event=>{
 if(event.storageArea!==localStorage||(event.key!==key&&event.key!==null))return;
 try{state=readJournal();render();$("storage").textContent="Updated from another tab. Your form was kept.";}
 catch{$("storage").textContent="Could not read changes from another tab.";}
});
function select(id,list){$(id).replaceChildren(...list.map(x=>{const e=mk("option",x);e.value=x;return e;}));}
function resetForm(){edit=null;editBase=null;$("transaction").reset();$("date").value=localDate();select("category",cats.expense);$("entry").textContent="Add a transaction";$("save").textContent="Save transaction";$("cancel").hidden=true;}
function prefill(row){
 $("type").value=row.type;select("category",cats[row.type]);$("category").value=row.category;$("date").value=row.date;$("amount").value=(row.cents/100).toFixed(2);$("note").value=row.note;
 $("cancel").hidden=false;$("amount").focus();
}
function startEdit(row){
 edit=row.id;editBase={...row};prefill(row);$("entry").textContent="Edit transaction";$("save").textContent="Save changes";
}
function startCopy(row){
 edit=null;editBase=null;prefill(row);$("entry").textContent="Copy transaction";$("save").textContent="Save as new";
 message("Review the copy before saving. The original will not change.");
}
function dateFilter(){
 const from=$("date-from").value,through=$("date-through").value;
 return {from,through,invalid:!!((from&&!day(from))||(through&&!day(through))||(from&&through&&from>through))};
}
function shownRows(rows){
 const filter=$("filter").value,q=$("search").value.trim().toLocaleLowerCase();
 const range=dateFilter();
 if(range.invalid)return [];
 return rows.filter(r=>(filter==="all"||filter===r.type)&&(!range.from||r.date>=range.from)&&(!range.through||r.date<=range.through)&&
  [r.category,r.note].some(field=>field.toLocaleLowerCase().includes(q)));
}
function csvField(value,guard=false){
 let s=String(value);
 if(guard&&/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;
 return '"'+s.replaceAll('"','""')+'"';
}
function downloadCSV(){
 if(dateFilter().invalid){message("Check the selected date range.");return;}
 const month=$("month").value,rows=shownRows(state.transactions.filter(r=>r.date.startsWith(month+"-")).sort((a,b)=>b.date.localeCompare(a.date)));
 if(!rows.length){message("No matching transactions to export.");return;}
 const values=[["Date","Type","Category","Note","Amount (INR)"].map(v=>csvField(v)).join(",")];
 for(const r of rows)values.push([csvField(r.date),csvField(r.type),csvField(r.category),csvField(r.note,true),csvField((r.cents/100).toFixed(2))].join(","));
 const url=URL.createObjectURL(new Blob(["\uFEFF"+values.join("\r\n")+"\r\n"],{type:"text/csv;charset=utf-8"})),a=mk("a");
 a.href=url;a.download="moneymap-"+month+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 message("CSV downloaded. It contains your matching transaction data.");
}
function previousMonth(key){
 const [year,month]=key.split("-").map(Number);
 if(year===1&&month===1)return null;
 return month===1?String(year-1).padStart(4,"0")+"-12":key.slice(0,5)+String(month-1).padStart(2,"0");
}
const signed=value=>value===0?pretty(0):(value<0?"−":"+")+pretty(Math.abs(value));
const percent=new Intl.NumberFormat("en-IN",{style:"percent",maximumFractionDigits:1});
function summarize(records){
 return records.reduce((s,x)=>{s[x.type]+=x.cents;return s;},{expense:0,income:0});
}
function renderInsights(mon,rows,current){
 const previous=previousMonth(mon);
 const earlier=previous?state.transactions.filter(x=>x.date.startsWith(previous+"-")):[];
 const before=summarize(earlier);
 const label=$("comparison-label"), list=$("comparison");
 label.textContent=!previous?"The selected month has no earlier calendar month in this tracker.":
  earlier.length?"Change from "+previous+" to "+mon+".":"No recorded transactions in "+previous+".";
 list.replaceChildren();
 if(earlier.length){
  for(const [name,delta] of [["Income",current.income-before.income],["Expenses",current.expense-before.expense],
  ["Balance",(current.income-current.expense)-(before.income-before.expense)]]){
   const group=mk("div");group.append(mk("dt",name),mk("dd",signed(delta)));list.append(group);
  }
 }
 const categories=new Map();
 for(const r of rows)if(r.type==="expense")categories.set(r.category,(categories.get(r.category)??0)+r.cents);
 const portions=[...categories].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 $("category-empty").hidden=portions.length>0;
 $("category-share").replaceChildren(...portions.map(([category,amount])=>{
  const item=mk("li"),label=mk("span",category+": "+pretty(amount)+" ("+percent.format(amount/current.expense)+")");
  const bar=mk("meter");bar.min=0;bar.max=current.expense;bar.value=amount;bar.setAttribute("aria-label",label.textContent);
  item.append(label,bar);return item;
 }));
}
function render(){
 const mon=$("month").value, rows=state.transactions.filter(r=>r.date.startsWith(mon+"-")).sort((a,b)=>b.date.localeCompare(a.date));
 const sums=summarize(rows);
 renderInsights(mon,rows,sums);
 $("income").textContent=pretty(sums.income);$("expenses").textContent=pretty(sums.expense);$("balance").textContent=pretty(sums.income-sums.expense);
 const limits=state.budgets[mon]??{};
 $("budgets").replaceChildren(...Object.entries(limits).map(([cat,limit])=>{
  const spent=rows.filter(r=>r.type==="expense"&&r.category===cat).reduce((s,x)=>s+x.cents,0),li=mk("li"),label=mk("span",cat+": "+pretty(spent)+" of "+pretty(limit)+(spent>limit?" (over limit)":""));
  if(spent>limit)label.className="over";const bar=mk("progress");bar.max=limit;bar.value=Math.min(spent,limit);bar.setAttribute("aria-label",label.textContent);li.append(label,bar);return li;
 }));
 if(!$("budgets").children.length)$("budgets").append(mk("li","No monthly limits set."));
 const range=dateFilter();
 $("date-feedback").textContent=range.invalid?"Choose a valid date range: From must be on or before Through.":
  (range.from||range.through)?"Date range applies to the transaction table and CSV for this month.":"";
 $("csv-export").disabled=range.invalid;
 const list=shownRows(rows);$("empty").hidden=range.invalid||!!list.length;$("table").hidden=!list.length;
 $("rows").replaceChildren(...list.map(row=>{
  const tr=mk("tr");tr.setAttribute("role","row");
  for(const [label,value] of [["Date",row.date],["Type",row.type],["Category",row.category],["Note",row.note||"—"],["Amount",pretty(row.cents)]]){
   const part=mk("td"),visual=mk("span",label),data=mk("span",value);
   part.setAttribute("role","cell");visual.className="narrow-label";visual.setAttribute("aria-hidden","true");part.append(visual,data);tr.append(part);
  }
  const cell=mk("td"),change=mk("button","Edit"),copy=mk("button","Copy"),del=mk("button","Delete");
  change.addEventListener("click",()=>startEdit(row));copy.className="secondary";copy.addEventListener("click",()=>startCopy(row));
  del.addEventListener("click",async()=>{
   if(pending||!confirm("Delete this transaction?"))return;
   const saved=await changeJournal(latest=>{
    if(!rowEqual(latest.transactions.find(x=>x.id===row.id),row))
      conflict("Not deleted. This transaction changed in another tab. Review the latest record first.");
    latest.transactions=latest.transactions.filter(x=>x.id!==row.id);
    return latest;
   });
   if(saved){if(edit===row.id)resetForm();message("Transaction deleted.");}
  });
  cell.setAttribute("role","cell");cell.append(change,copy,del);tr.append(cell);return tr;
 }));
}
for(const input of ["date-from","date-through"])$(input).addEventListener("change",render);
$("clear-dates").addEventListener("click",()=>{$("date-from").value="";$("date-through").value="";render();});
$("type").addEventListener("change",()=>select("category",cats[$("type").value]));
$("month").addEventListener("input",()=>{if(!monthKey($("month").value))$("month").value=localDate().slice(0,7);render();});
$("filter").addEventListener("change",render);$("search").addEventListener("input",render);$("csv-export").addEventListener("click",downloadCSV);$("cancel").addEventListener("click",resetForm);
$("transaction").addEventListener("submit",async e=>{
 e.preventDefault();if(pending)return;
 const date=$("date").value, amount=cents($("amount").value),type=$("type").value,category=$("category").value,note=$("note").value.trim();
 if(!day(date)||amount===null||!cats[type]?.includes(category)||note.length>100){message("Check the date, amount, category and note.");return;}
 const previous=editBase, id=edit??(crypto.randomUUID?.()||("record-"+Date.now()+"-"+Math.random().toString(36).slice(2)));
 const row={id,date,type,category,cents:amount,note};
 const saved=await changeJournal(latest=>{
  const current=latest.transactions.find(x=>x.id===id);
  if(previous&&!rowEqual(current,previous))conflict("Not saved. This transaction changed in another tab. Your form was kept; reopen the latest record to edit it.");
  if(!previous&&current)conflict("Not saved. Please retry this new transaction.");
  if(!previous&&latest.transactions.length>=3000)conflict("This browser journal supports up to 3,000 transactions.");
  latest.transactions=previous?latest.transactions.map(x=>x.id===id?row:x):[...latest.transactions,row];
  return latest;
 });
 if(saved){$("month").value=date.slice(0,7);resetForm();render();message(previous?"Transaction updated.":"Transaction added.");}
});
for(const id of ["month","budget-category"])$(id).addEventListener("change",()=>{budgetDraft=null;});
$("limit").addEventListener("input",()=>{
 const mon=$("month").value, category=$("budget-category").value;
 if(budgetDraft?.mon===mon&&budgetDraft?.category===category)return;
 budgetDraft={mon,category,value:state.budgets[mon]?.[category]??0};
});
$("budget").addEventListener("submit",async e=>{
 e.preventDefault();if(pending)return;
 const mon=$("month").value,category=$("budget-category").value,limit=cents($("limit").value,true);
 if(!monthKey(mon)||limit===null||!cats.expense.includes(category)){message("Select a month, category, and valid limit.");return;}
 const original=(budgetDraft?.mon===mon&&budgetDraft?.category===category)?budgetDraft.value:(state.budgets[mon]?.[category]??0);
 const saved=await changeJournal(latest=>{
  if((latest.budgets[mon]?.[category]??0)!==original)conflict("The same budget limit changed in another tab. Your form was kept. Select the month and category again before retrying.");
  const row={...(latest.budgets[mon]??{})};
  if(limit===0)delete row[category];else row[category]=limit;
  if(Object.keys(row).length)latest.budgets[mon]=row;else delete latest.budgets[mon];
  return latest;
 });
 if(saved){budgetDraft=null;message(limit?"Monthly limit saved.":"Monthly limit removed.");}
});
$("export").addEventListener("click",()=>{const link=mk("a");const url=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:"application/json"}));link.href=url;link.download="moneymap-backup.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);message("Backup download started.");});
$("import").addEventListener("change",async e=>{
 const file=e.target.files?.[0];if(!file)return;
 try{
  if(file.size>2*1024*1024)throw Error("Backup exceeds 2 MiB.");
  const incoming=normalized(JSON.parse(await file.text()));let imported=0;
  const saved=await changeJournal(latest=>{
   const byId=new Set(latest.transactions.map(x=>x.id)),newRows=incoming.transactions.filter(x=>!byId.has(x.id));
   if(latest.transactions.length+newRows.length>3000)conflict("Backup not restored. The merged journal would exceed 3,000 transactions.");
   const budgets={...latest.budgets};
   for(const [m,r] of Object.entries(incoming.budgets))budgets[m]={...r,...(budgets[m]??{})};
   imported=newRows.length;
   return {version:1,transactions:[...latest.transactions,...newRows],budgets};
  });
  if(saved)message("Imported "+imported+" new transactions.");
 }catch(err){message("Backup not restored. "+(err instanceof SyntaxError?"Choose a valid JSON backup.":err.message));}finally{e.target.value="";}
});
$("month").value=localDate().slice(0,7);select("budget-category",cats.expense);resetForm();render();
