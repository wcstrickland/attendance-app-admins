// Public functions are callable from the browser. Inputs are validated here.
const WEEKS = 8;
const STATUSES = ['', 'P', 'A', 'L'];

function listClasses() {
  return listClassFiles_();
}

function getClass(classId) {
  return readClass_(classId);
}

function createClass(name, students) {
  const title = cleanText_(name);
  const names = [...new Set((students || []).map(cleanText_).filter(String))];
  if (!title) throw new Error('Enter a class name.');
  if (!names.length) throw new Error('Add at least one student.');
  return createClassFile_(title, names);
}

function saveWeek(classId, week, records) {
  if (!Number.isInteger(week) || week < 1 || week > WEEKS) throw new Error('Invalid week.');
  records.forEach(r => {
    if (!STATUSES.includes(r.status)) throw new Error('Invalid status.');
  });
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    writeWeek_(classId, week, records);
  } finally {
    lock.releaseLock();
  }
}

// Strips leading characters that Sheets would treat as a formula.
function cleanText_(value) {
  return String(value || '').trim().replace(/^[=+\-@\s]+/, '');
}
