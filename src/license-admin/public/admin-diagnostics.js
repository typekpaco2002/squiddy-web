let currentDialog;
export function clearDiagnosticHistory() {
  if (!currentDialog) return;
  const old=currentDialog;currentDialog=null;
  old.replaceChildren();old.remove();
}
const label=value=>typeof value==='string'?value:'unavailable';
const date=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<4102444800?new Date(value*1000).toISOString():'unavailable';
function frameLines(frames) {
  return Array.isArray(frames)?frames.slice(0,12).map(frame=>`  ${label(frame.image)} +${Number.isSafeInteger(frame.imageOffset)?frame.imageOffset:0}${typeof frame.symbol==='string'?` ${frame.symbol}`:''}`):[];
}
export function diagnosticHistoryText(data) {
  const reports=Array.isArray(data?.reports)?data.reports.slice(0,20):[];
  if(!reports.length)return 'No retained crash reports for this license. This does not establish that no crash occurred.';
  return reports.map((row,index)=>{
    const event=row.event||{},client=row.client||{};
    return [`Report ${index+1}`,`Received: ${date(row.receivedAt)}`,`App: ${label(event.app)} · Container ${label(event.container)}`,
      `Crash time: ${date(event.dateSeconds)} (${event.dateSource==='os'?'OS report time':'file-time fallback'})`,
      `App version: ${label(event.version)}${event.build?` (${label(event.build)})`:''}`,
      `Squiddy: ${label(client.version)} (${label(client.build)}) · package ${label(client.packageVersion)}`,
      `Exception: ${label(event.exceptionType)}${event.signal?` / ${label(event.signal)}`:''}`,
      `Termination: ${label(event.terminationNamespace)} / ${Number.isSafeInteger(event.terminationCode)?event.terminationCode:'unavailable'}`,
      'Faulting frames:',...frameLines(event.frames),'Last exception frames:',...frameLines(event.exceptionFrames)].join('\n');
  }).join('\n\n');
}
export function presentDiagnosticHistory(record,data,documentObject=document) {
  clearDiagnosticHistory();
  const dialog=documentObject.createElement('dialog'),title=documentObject.createElement('h2'),detail=documentObject.createElement('p'),text=documentObject.createElement('pre'),close=documentObject.createElement('button');
  dialog.className='diagnostic-dialog';dialog.setAttribute('aria-labelledby','diagnostic-title');
  title.id='diagnostic-title';title.textContent=`Crash reports · ${record.note||record.maskedKey||'License'}`;
  detail.className='muted';detail.textContent='Linked by a verified installation license proof. Customer reports are diagnostic signals, not a guaranteed root cause. Last 20 reports, retained up to 30 days.';
  text.textContent=diagnosticHistoryText(data);text.tabIndex=0;
  close.type='button';close.textContent='Close';close.addEventListener('click',clearDiagnosticHistory);
  dialog.addEventListener('cancel',event=>{event.preventDefault();clearDiagnosticHistory();});
  dialog.append(title,detail,text,close);documentObject.body.append(dialog);currentDialog=dialog;dialog.showModal();close.focus();
}
