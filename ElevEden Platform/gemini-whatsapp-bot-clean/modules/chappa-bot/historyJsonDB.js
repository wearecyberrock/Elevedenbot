const fs = require('fs');
const path = require('path');
// Persistent fallback when the optional native SQLite driver is unavailable.
class JsonHistoryDB {
  constructor(file) {
    this.file = file ? file + '.history.json' : path.join(__dirname, '..', '..', 'data', 'chappa_history.json');
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    this.data = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : { runs: [], actions: [], chains: [] };
  }
  persist() { fs.writeFileSync(this.file+'.tmp',JSON.stringify(this.data,null,2),{mode:0o600});fs.renameSync(this.file+'.tmp',this.file); }
  insertRun(run) { this.data.runs.push({...run});this.data.runs=this.data.runs.slice(-2000);this.persist(); }
  updateRun(id, update) { const run=this.data.runs.find(r=>r.id===id);if(run){Object.assign(run,update);this.persist();} }
  getRecentRuns(limit=50) { return [...this.data.runs].sort((a,b)=>b.start_time-a.start_time).slice(0,Math.min(200,Math.max(1,Number(limit)||50))); }
  getAuditLogs(filter={}) { return this.getRecentRuns(200).filter(r=>(!filter.tool_id||r.tool_id===filter.tool_id)&&(!filter.user_account||r.user_account===filter.user_account)&&(!filter.since||r.start_time>=filter.since)); }
  saveAction(action) { this.data.actions=this.data.actions.filter(a=>a.id!==action.id);this.data.actions.push({...action,created_at:action.created_at||Date.now()});this.persist(); }
  getSavedActions() { return [...this.data.actions].sort((a,b)=>b.created_at-a.created_at); }
  deleteSavedAction(id) { this.data.actions=this.data.actions.filter(a=>a.id!==id);this.persist(); }
  saveChain(chain) { this.data.chains=this.data.chains.filter(a=>a.id!==chain.id);this.data.chains.push({...chain,created_at:chain.created_at||Date.now()});this.persist(); }
  getChains() { return [...this.data.chains].sort((a,b)=>b.created_at-a.created_at); }
  deleteChain(id) { this.data.chains=this.data.chains.filter(a=>a.id!==id);this.persist(); }
}
module.exports={JsonHistoryDB};
