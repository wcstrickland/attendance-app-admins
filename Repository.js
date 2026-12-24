/*
 * Repository layer: all reading and writing of Drive and Google Sheets lives here.
 *
 * Data layout: one spreadsheet per class, stored in one Drive folder.
 * Each spreadsheet has a sheet named "Attendance" with these columns:
 *
 *   A: Student | B-I: Week 1..8 | J: Show 1 | K: Show 2
 *
 * Row 1 is the header. Each following row is one student.
 */

/** Name of the sheet (tab) inside each class spreadsheet. */
const SHEET_NAME = 'Attendance';

/**
 * Gets the Drive folder that holds all class spreadsheets. The folder's ID is
 * remembered in the script properties. If no folder exists yet, one is created.
 *
 * @return {GoogleAppsScript.Drive.Folder} The class folder.
 */
function folder_() {
  const props = PropertiesService.getScriptProperties();
  const savedFolderId = props.getProperty('FOLDER_ID');

  if (savedFolderId) {
    return DriveApp.getFolderById(savedFolderId);
  }

  const newFolder = DriveApp.createFolder('Class attendance');
  props.setProperty('FOLDER_ID', newFolder.getId());
  return newFolder;
}

/**
 * Lists the class spreadsheets in the class folder, skipping trashed ones.
 *
 * @return {{id: string, name: string}[]} Classes sorted alphabetically by name.
 */
function listClassFiles_() {
  const folder = folder_();
  const files = folder.getFilesByType(MimeType.GOOGLE_SHEETS);
  const classes = [];

  // Drive returns an iterator, not an array, so we loop with hasNext()/next().
  while (files.hasNext()) {
    const file = files.next();
    if (!file.isTrashed()) {
      classes.push({ id: file.getId(), name: file.getName() });
    }
  }

  classes.sort(compareClassesByName_);
  return classes;
}

/**
 * Comparison function for sorting classes alphabetically by name.
 *
 * @param {{id: string, name: string}} a The first class.
 * @param {{id: string, name: string}} b The second class.
 * @return {number} Negative if a comes first, positive if b comes first, 0 if equal.
 */
function compareClassesByName_(a, b) {
  return a.name.localeCompare(b.name);
}

/**
 * Opens the Attendance sheet of a class. This only opens spreadsheets that are
 * inside the class folder, so the browser can't use this app to open arbitrary
 * spreadsheets by passing in some other ID.
 *
 * @param {string} classId The spreadsheet ID of the class.
 * @return {GoogleAppsScript.Spreadsheet.Sheet} The Attendance sheet.
 * @throws {Error} If the ID is not a class in the class folder.
 */
function sheet_(classId) {
  const classes = listClassFiles_();

  let isInFolder = false;
  for (let i = 0; i < classes.length; i++) {
    if (classes[i].id === classId) {
      isInFolder = true;
      break; // no need to keep searching
    }
  }
  if (!isInFolder) {
    throw new Error('Class not found.');
  }

  const spreadsheet = SpreadsheetApp.openById(classId);
  return spreadsheet.getSheetByName(SHEET_NAME);
}

/**
 * Creates a new class spreadsheet in the class folder, with the header row,
 * the student names, and checkboxes for the two show columns.
 *
 * @param {string} title The class name, used as the spreadsheet title.
 * @param {string[]} names The student names (already cleaned).
 * @return {{id: string, name: string}} The new class.
 */
function createClassFile_(title, names) {
  const spreadsheet = SpreadsheetApp.create(title);
  const spreadsheetId = spreadsheet.getId();

  // New spreadsheets start in the root of My Drive; move it into the class folder.
  const file = DriveApp.getFileById(spreadsheetId);
  file.moveTo(folder_());

  const sheet = spreadsheet.getSheets()[0];
  sheet.setName(SHEET_NAME);

  // Header row: Student, Week 1 ... Week 8, Show 1, Show 2
  const header = ['Student'];
  for (let week = 1; week <= WEEKS; week++) {
    header.push('Week ' + week);
  }
  header.push('Show 1', 'Show 2');

  const headerRange = sheet.getRange(1, 1, 1, header.length);
  headerRange.setValues([header]); // setValues expects a 2D array: a list of rows
  headerRange.setFontWeight('bold');

  // Student names go down column A starting at row 2. Each name is wrapped
  // in its own array because each one is a one-cell row.
  const nameRows = [];
  for (let i = 0; i < names.length; i++) {
    nameRows.push([names[i]]);
  }
  const nameRange = sheet.getRange(2, 1, names.length, 1);
  nameRange.setValues(nameRows);

  // The two show columns come right after the 8 week columns (1 name + 8 weeks).
  const firstShowColumn = WEEKS + 2;
  const showRange = sheet.getRange(2, firstShowColumn, names.length, 2);
  showRange.insertCheckboxes();

  sheet.setFrozenRows(1);
  sheet.setFrozenColumns(1);

  return { id: spreadsheetId, name: title };
}

/**
 * Reads every student of a class from its Attendance sheet.
 *
 * @param {string} classId The spreadsheet ID of the class.
 * @return {{name: string, weeks: string[], shows: boolean[]}[]} One entry per student:
 *     the weekly statuses ('P', 'A', 'L' or '') and whether each show was seen.
 */
function readClass_(classId) {
  const sheet = sheet_(classId);
  const dataRange = sheet.getDataRange();
  const rows = dataRange.getValues(); // a 2D array: rows[rowIndex][columnIndex]

  // Position (0-based) of the first show column within a row.
  const firstShowIndex = WEEKS + 1;

  const students = [];
  for (let rowIndex = 1; rowIndex < rows.length; rowIndex++) { // start at 1 to skip the header
    const row = rows[rowIndex];

    if (!row[0]) {
      continue; // skip rows with no student name
    }

    // Columns 1..WEEKS hold the weekly statuses. Never read past the row's end.
    const weeks = [];
    for (let column = 1; column <= WEEKS && column < row.length; column++) {
      weeks.push(String(row[column]));
    }

    students.push({
      name: String(row[0]),
      weeks: weeks,
      // Checkbox cells are true/false. Anything else counts as "not seen".
      shows: [row[firstShowIndex] === true, row[firstShowIndex + 1] === true],
    });
  }

  return students;
}

/**
 * Writes one week of attendance and the show checkboxes for each student.
 * Students are found by name (not by row number), so it is safe if someone
 * has sorted the sheet.
 *
 * @param {string} classId The spreadsheet ID of the class.
 * @param {number} week The week number, from 1 to WEEKS.
 * @param {{name: string, status: string, shows: boolean[]}[]} records One entry per student.
 * @throws {Error} If a student name isn't found in the sheet.
 */
function writeWeek_(classId, week, records) {
  const sheet = sheet_(classId);
  const dataRange = sheet.getDataRange();
  const allRows = dataRange.getValues();

  // Build a list of the names in column A. The position of a name in this list
  // matches its row in the sheet (list position 0 is row 1, the header).
  const names = [];
  for (let i = 0; i < allRows.length; i++) {
    names.push(String(allRows[i][0]));
  }

  const firstShowColumn = WEEKS + 2;

  for (let i = 0; i < records.length; i++) {
    const record = records[i];

    // indexOf returns -1 when not found. Adding 1 converts the list position
    // into a sheet row number (rows start at 1), so "not found" becomes 0.
    const row = names.indexOf(record.name) + 1;
    if (row < 2) {
      // Row 1 is the header, so a valid student is always on row 2 or later.
      throw new Error('Student not found: ' + record.name);
    }

    // Week 1 is in column 2 (column 1 is the name), so week N is in column N + 1.
    const statusCell = sheet.getRange(row, week + 1);
    statusCell.setValue(record.status);

    // !! converts a value to a strict true/false.
    const showCells = sheet.getRange(row, firstShowColumn, 1, 2);
    showCells.setValues([[!!record.shows[0], !!record.shows[1]]]);
  }
}
