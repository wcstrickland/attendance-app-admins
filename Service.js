/*
 * Service layer: the functions the browser is allowed to call.
 *
 * IMPORTANT: In Apps Script, every top-level function whose name does NOT end
 * in an underscore can be called from the browser through google.script.run.
 * Functions ending in "_" are private helpers. Because the browser is not
 * trusted, the public functions in this file validate their inputs before
 * handing the work to Repository.js, which does the actual Sheets and Drive work.
 */

/** Number of weekly classes in one session. */
const WEEKS = 8;

/** Allowed attendance values: '' = not recorded, P = present, A = absent, L = late. */
const STATUSES = ['', 'P', 'A', 'L'];

/**
 * Lists every class (one spreadsheet per class) in the class folder.
 *
 * @return {{id: string, name: string}[]} Classes sorted by name.
 */
function listClasses() {
  return listClassFiles_();
}

/**
 * Loads one class's roster with each student's attendance and show status.
 *
 * @param {string} classId The spreadsheet ID of the class.
 * @return {{name: string, weeks: string[], shows: boolean[]}[]} One entry per student.
 */
function getClass(classId) {
  return readClass_(classId);
}

/**
 * Creates a new class spreadsheet containing the given students.
 *
 * @param {string} name The class name (becomes the spreadsheet title).
 * @param {string[]} students Student names, one per entry.
 * @return {{id: string, name: string}} The new class.
 * @throws {Error} If the name is empty or there are no valid student names.
 */
function createClass(name, students) {
  const title = cleanText_(name);
  const names = cleanStudentNames_(students);

  if (!title) {
    throw new Error('Enter a class name.');
  }
  if (!names.length) {
    throw new Error('Add at least one student.');
  }

  return createClassFile_(title, names);
}

/**
 * Saves one week of attendance, plus each student's show checkboxes.
 *
 * @param {string} classId The spreadsheet ID of the class.
 * @param {number} week The week number, from 1 to WEEKS.
 * @param {{name: string, status: string, shows: boolean[]}[]} records One entry per student.
 * @throws {Error} If the week or any status is invalid, or the save lock times out.
 */
function saveWeek(classId, week, records) {
  if (!Number.isInteger(week) || week < 1 || week > WEEKS) {
    throw new Error('Invalid week.');
  }

  for (let i = 0; i < records.length; i++) {
    if (!STATUSES.includes(records[i].status)) {
      throw new Error('Invalid status.');
    }
  }

  // The lock makes sure two people saving at the same moment don't mix up
  // their writes. It waits up to 10 seconds for its turn.
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    writeWeek_(classId, week, records);
  } finally {
    // "finally" runs even if writeWeek_ throws, so the lock is never left held.
    lock.releaseLock();
  }
}

/**
 * Cleans a list of student names: trims and sanitizes each one, drops blanks,
 * and removes duplicates (keeping the first occurrence and the original order).
 *
 * @param {string[]} students The raw names typed by the user.
 * @return {string[]} The cleaned, unique names.
 * @throws {Error} If students is provided but is not a list.
 */
function cleanStudentNames_(students) {
  const rawNames = students || [];
  if (!Array.isArray(rawNames)) {
    throw new Error('Students must be a list.');
  }

  const seen = new Set(); // a Set gives fast "have we seen this name?" checks
  const uniqueNames = [];

  for (let i = 0; i < rawNames.length; i++) {
    const cleaned = cleanText_(rawNames[i]);

    if (cleaned === '') {
      continue; // skip blank lines
    }
    if (seen.has(cleaned)) {
      continue; // skip duplicate names
    }

    seen.add(cleaned);
    uniqueNames.push(cleaned);
  }

  return uniqueNames;
}

/**
 * Trims text and strips leading characters that Google Sheets would treat as
 * the start of a formula (= + - @), which prevents formula injection.
 *
 * @param {*} value Any value; empty values become ''.
 * @return {string} The cleaned text.
 */
function cleanText_(value) {
  const text = String(value || '').trim();
  return text.replace(/^[=+\-@\s]+/, '');
}
