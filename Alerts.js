/*
 * Absence alerts: emails ALERT_TO once per student per class when the student
 * reaches ABSENCE_LIMIT absences.
 *
 * The check runs on a timer under the account that installed the trigger, so
 * the emails are sent from that account.
 */

/** Who receives the alert emails. */
const ALERT_TO = 'admin@farawaybham.com';

/** Number of absences that triggers an alert. */
const ABSENCE_LIMIT = 2;

/**
 * Installs the timer that runs checkAbsences every 6 hours. Run this once from
 * the Apps Script editor while signed in as the owner of the script. Running it
 * again replaces the existing timer instead of adding a second one.
 *
 * @throws {Error} If the person running it is not the script owner.
 */
function installAbsenceTrigger() {
  requireOwner_();

  // Remove any existing check timers so we never end up with duplicates.
  const triggers = ScriptApp.getProjectTriggers();
  for (let i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'checkAbsences') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  const triggerBuilder = ScriptApp.newTrigger('checkAbsences');
  const clockBuilder = triggerBuilder.timeBased();
  const everySixHours = clockBuilder.everyHours(6);
  everySixHours.create();
}

/**
 * Checks every class and emails an alert for each student who has reached the
 * absence limit and has not been alerted about yet. Called by the timer.
 *
 * @throws {Error} If it is not run by the script owner.
 */
function checkAbsences() {
  requireOwner_();

  const props = PropertiesService.getScriptProperties();
  const classes = listClassFiles_();

  for (let i = 0; i < classes.length; i++) {
    const classInfo = classes[i];

    // One broken class (for example a stray spreadsheet in the folder) should
    // not stop the other classes from being checked.
    try {
      sendAbsenceAlertsForClass_(classInfo, props);
    } catch (err) {
      console.error(classInfo.name + ': ' + err.message);
    }
  }
}

/**
 * Sends the alert emails for one class. Remembers who has already been alerted
 * (in the script properties) so nobody is emailed about twice.
 *
 * @param {{id: string, name: string}} classInfo The class to check.
 * @param {GoogleAppsScript.Properties.Properties} props The script properties store.
 */
function sendAbsenceAlertsForClass_(classInfo, props) {
  // Each class remembers its already-alerted student names as a JSON list.
  const key = 'ALERTED_' + classInfo.id;
  const alerted = JSON.parse(props.getProperty(key) || '[]');

  // Step 1: decide who needs an alert (before sending anything).
  const students = readClass_(classInfo.id);
  const alertsToSend = [];
  for (let i = 0; i < students.length; i++) {
    const student = students[i];

    if (alerted.includes(student.name)) {
      continue; // already alerted earlier
    }

    const absentWeeks = absentWeeks_(student);
    if (absentWeeks.length >= ABSENCE_LIMIT) {
      alertsToSend.push({ student: student, absentWeeks: absentWeeks });
    }
  }

  // Step 2: send the emails, saving progress after each one.
  for (let i = 0; i < alertsToSend.length; i++) {
    const student = alertsToSend[i].student;
    const absentWeeks = alertsToSend[i].absentWeeks;

    const subject = student.name + ' has ' + absentWeeks.length + ' absences in ' + classInfo.name;
    const body =
      student.name + ' was marked absent in ' + classInfo.name +
      ' for week(s) ' + absentWeeks.join(', ') + '.\n\n' +
      'https://docs.google.com/spreadsheets/d/' + classInfo.id;
    MailApp.sendEmail(ALERT_TO, subject, body);

    // Saved after every email, so if a later email fails, the ones already
    // sent are not sent again on the next run.
    alerted.push(student.name);
    props.setProperty(key, JSON.stringify(alerted));
  }
}

/**
 * Finds the weeks in which a student was marked absent.
 *
 * @param {{weeks: string[]}} student A student as returned by readClass_.
 * @return {number[]} Week numbers (starting at 1) marked 'A', for example [2, 5].
 */
function absentWeeks_(student) {
  const absentWeeks = [];

  for (let i = 0; i < student.weeks.length; i++) {
    if (student.weeks[i] === 'A') {
      absentWeeks.push(i + 1); // list position 0 is week 1
    }
  }

  return absentWeeks;
}

/**
 * Stops anyone but the script owner from continuing. Public functions can be
 * called from the browser by any user, so this protects the functions that
 * send email or install timers.
 *
 * @throws {Error} If the current user is not the owner of this script.
 */
function requireOwner_() {
  let isOwner = false;

  try {
    const currentEmail = Session.getEffectiveUser().getEmail();
    const scriptFile = DriveApp.getFileById(ScriptApp.getScriptId());
    const ownerEmail = scriptFile.getOwner().getEmail();
    isOwner = currentEmail === ownerEmail;
  } catch (err) {
    // Users who can't open the script file will land here: not the owner.
  }

  if (!isOwner) {
    throw new Error('Owner only.');
  }
}
