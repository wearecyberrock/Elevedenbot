const fs = require('fs');
const path = require('path');

const SOLUTIONS_FILE = path.join(__dirname, 'error_solutions.json');
const LOG_FILE = path.join(__dirname, 'error_log.json');

let solutionsData = null;

function loadSolutions() {
  if (fs.existsSync(SOLUTIONS_FILE)) {
    try {
      solutionsData = JSON.parse(fs.readFileSync(SOLUTIONS_FILE, 'utf8'));
    } catch (e) {
      console.error("Error loading error_solutions.json:", e);
    }
  }
}

function logErrorEvent(type, message, context = {}) {
  loadSolutions();
  const timestamp = new Date().toISOString();
  
  let matchedError = null;
  if (solutionsData && solutionsData.errorTaxonomy) {
    for (const cat of solutionsData.errorTaxonomy) {
      for (const errDef of cat.errors) {
        if (errDef.triggerPattern) {
          const regex = new RegExp(errDef.triggerPattern, 'i');
          if (regex.test(message)) {
            matchedError = errDef;
            break;
          }
        }
      }
      if (matchedError) break;
    }
  }

  const logEntry = {
    timestamp,
    type,
    message,
    context,
    diagnosis: matchedError ? matchedError.rootCause : "Unclassified issue",
    solutionStrategy: matchedError ? matchedError.solutionStrategy : "Standard retry & log",
    aiTemplate: matchedError ? matchedError.aiResponseTemplate : null
  };

  let logs = [];
  if (fs.existsSync(LOG_FILE)) {
    try {
      logs = JSON.parse(fs.readFileSync(LOG_FILE, 'utf8'));
    } catch (e) {
      logs = [];
    }
  }

  logs.push(logEntry);
  if (logs.length > 200) logs = logs.slice(-200); // keep last 200 log entries
  fs.writeFileSync(LOG_FILE, JSON.stringify(logs, null, 2));

  return logEntry;
}

module.exports = {
  loadSolutions,
  logErrorEvent
};
