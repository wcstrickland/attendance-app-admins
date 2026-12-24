// Emails ALERT_TO once per student per class when they reach ABSENCE_LIMIT absences.
// Runs on a timer under the account that installed the trigger, so mail comes from that account.
const ALERT_TO = 'admin@farawaybham.com';
const ABSENCE_LIMIT = 2;

// Run this once from the editor, signed in as the owner of the script.
function installAbsenceTrigger() {
  requireOwner_();
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'checkAbsences')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('checkAbsences').timeBased().everyHours(6).create();
}

function checkAbsences() {
  requireOwner_();
  const props = PropertiesService.getScriptProperties();
  listClassFiles_().forEach(c => {
    try {
      const key = 'ALERTED_' + c.id;
      const alerted = JSON.parse(props.getProperty(key) || '[]');
      const hits = readClass_(c.id).filter(s =>
        !alerted.includes(s.name) && absentWeeks_(s).length >= ABSENCE_LIMIT);
      hits.forEach(s => {
        const weeks = absentWeeks_(s).join(', ');
        MailApp.sendEmail(ALERT_TO,
          s.name + ' has ' + absentWeeks_(s).length + ' absences in ' + c.name,
          s.name + ' was marked absent in ' + c.name + ' for week(s) ' + weeks + '.\n\n' +
          'https://docs.google.com/spreadsheets/d/' + c.id);
        alerted.push(s.name);
        props.setProperty(key, JSON.stringify(alerted)); // saved per email so a failure can't cause repeats
      });
    } catch (err) {
      console.error(c.name + ': ' + err.message);
    }
  });
}

function absentWeeks_(student) {
  return student.weeks.map((w, i) => w === 'A' ? i + 1 : 0).filter(Boolean);
}

// Browser users can call public functions, so only the script owner may run these.
function requireOwner_() {
  let owner = false;
  try {
    owner = Session.getEffectiveUser().getEmail() ===
      DriveApp.getFileById(ScriptApp.getScriptId()).getOwner().getEmail();
  } catch (err) { /* no access to the script file: not the owner */ }
  if (!owner) throw new Error('Owner only.');
}
