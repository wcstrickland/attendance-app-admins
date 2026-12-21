// All Drive and Sheets access lives here.
// One spreadsheet per class. Columns: Student | Week 1..8 | Show 1 | Show 2
const SHEET_NAME = 'Attendance';

function folder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FOLDER_ID');
  if (id) return DriveApp.getFolderById(id);
  const folder = DriveApp.createFolder('Class attendance');
  props.setProperty('FOLDER_ID', folder.getId());
  return folder;
}

function listClassFiles_() {
  const files = folder_().getFilesByType(MimeType.GOOGLE_SHEETS);
  const out = [];
  while (files.hasNext()) {
    const f = files.next();
    if (!f.isTrashed()) out.push({ id: f.getId(), name: f.getName() });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// Only opens spreadsheets that are in the class folder.
function sheet_(classId) {
  if (!listClassFiles_().some(c => c.id === classId)) throw new Error('Class not found.');
  return SpreadsheetApp.openById(classId).getSheetByName(SHEET_NAME);
}

function createClassFile_(title, names) {
  const ss = SpreadsheetApp.create(title);
  DriveApp.getFileById(ss.getId()).moveTo(folder_());
  const sheet = ss.getSheets()[0].setName(SHEET_NAME);
  const header = ['Student'];
  for (let w = 1; w <= WEEKS; w++) header.push('Week ' + w);
  header.push('Show 1', 'Show 2');
  sheet.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
  sheet.getRange(2, 1, names.length, 1).setValues(names.map(n => [n]));
  sheet.getRange(2, WEEKS + 2, names.length, 2).insertCheckboxes();
  sheet.setFrozenRows(1);
  sheet.setFrozenColumns(1);
  return { id: ss.getId(), name: title };
}

function readClass_(classId) {
  const rows = sheet_(classId).getDataRange().getValues().slice(1);
  return rows.filter(r => r[0]).map(r => ({
    name: String(r[0]),
    weeks: r.slice(1, WEEKS + 1).map(String),
    shows: [r[WEEKS + 1] === true, r[WEEKS + 2] === true]
  }));
}

// Matches rows by student name, so sorting the sheet is safe.
function writeWeek_(classId, week, records) {
  const sheet = sheet_(classId);
  const names = sheet.getDataRange().getValues().map(r => String(r[0]));
  records.forEach(r => {
    const row = names.indexOf(r.name) + 1;
    if (row < 2) throw new Error('Student not found: ' + r.name);
    sheet.getRange(row, week + 1).setValue(r.status);
    sheet.getRange(row, WEEKS + 2, 1, 2).setValues([[!!r.shows[0], !!r.shows[1]]]);
  });
}
