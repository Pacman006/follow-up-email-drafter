const LEADS_HEADERS = ['Name', 'Email', 'Company', 'Interest', 'Last contacted', 'Replied'];
const DRAFT_STATUS_HEADER = 'Follow-up status';
const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

function createFollowUpDrafts() {
  const runTime = new Date();
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = spreadsheet.getSheetByName('Leads');
  if (!sheet) throw new Error('Add a tab named Leads before running this script.');

  const lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    const [headers, ...rows] = sheet.getDataRange().getValues();
    if (!LEADS_HEADERS.every((header, index) => textValue_(headers[index]) === header)) {
      throw new Error('Check that columns A through F match the Leads headers.');
    }

    let statusIndex = headers.findIndex(header => textValue_(header) === DRAFT_STATUS_HEADER);
    if (statusIndex < 0) {
      statusIndex = headers.length;
      if (statusIndex === sheet.getMaxColumns()) sheet.insertColumnAfter(statusIndex);
      sheet.getRange(1, statusIndex + 1).setValue(DRAFT_STATUS_HEADER);
    }

    const timezone = spreadsheet.getSpreadsheetTimeZone();
    const dateLabel = Utilities.formatDate(runTime, timezone, 'yyyy-MM-dd');
    const cutoff = runTime.getTime() - THREE_DAYS_MS;
    const handledEmails = new Set();
    rows.forEach(row => {
      if (textValue_(row[statusIndex])) handledEmails.add(textValue_(row[1]).toLowerCase());
    });

    let created = 0;
    rows.forEach((row, index) => {
      const [name, email, , interest, lastContacted, replied] = row;
      const address = textValue_(email);
      const emailKey = address.toLowerCase();
      if (textValue_(replied).toLowerCase() !== 'no' || handledEmails.has(emailKey)) return;
      if (!textValue_(name) || !textValue_(interest) || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(address)) return;
      if (!(contactTime_(lastContacted, timezone) < cutoff)) return;

      const statusCell = sheet.getRange(index + 2, statusIndex + 1);
      // Record the attempt first so a crash between Gmail and Sheets cannot cause a second draft.
      statusCell.setValue('Check Gmail before retrying (' + dateLabel + ')');
      SpreadsheetApp.flush();
      try {
        saveFollowUpDraft_(address, textValue_(name), textValue_(interest));
        statusCell.setValue('Draft made (' + dateLabel + ')');
        SpreadsheetApp.flush();
      } catch (error) {
        throw new Error('Check Gmail and the follow-up status for row ' + (index + 2) + '. ' + error.message);
      }
      handledEmails.add(emailKey);
      created++;
    });

    SpreadsheetApp.flush();
    console.log('Created ' + created + ' Gmail draft(s).');
    return created;
  } finally {
    lock.releaseLock();
  }
}

function textValue_(value) {
  return String(value ?? '').trim();
}

function contactTime_(value, timezone) {
  if (value instanceof Date) return value.getTime();
  const dateText = textValue_(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) return NaN;
  try {
    const date = Utilities.parseDate(dateText, timezone, 'yyyy-MM-dd');
    return Utilities.formatDate(date, timezone, 'yyyy-MM-dd') === dateText ? date.getTime() : NaN;
  } catch (error) {
    return NaN;
  }
}

function saveFollowUpDraft_(email, name, interest) {
  const body = 'Hi ' + name + ',\n\n'
    + 'I wanted to follow up on your interest in ' + interest + '. '
    + 'Would you like me to send more details or answer any questions?\n\n'
    + 'Thanks!';
  GmailApp.createDraft(email, 'Quick follow-up', body);
}
