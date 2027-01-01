const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const project = path.join(__dirname, '..');
const script = fs.readFileSync(path.join(project, 'Code.gs'), 'utf8');
const fixedTime = '2027-01-01T00:00:00Z';

function loadSample() {
  // The sample contains no quoted or multiline fields.
  return fs.readFileSync(path.join(project, 'sample-leads.csv'), 'utf8')
    .trim().split(/\r?\n/).map(line => line.split(','));
}

function loadScript(rows, { failOnce = false } = {}) {
  const drafts = [];
  const logs = [];
  const sheet = {
    getDataRange: () => ({ getValues: () => rows.map(row => [...row]) }),
    getMaxColumns: () => 26,
    getRange: (row, column) => ({ setValue: value => { rows[row - 1][column - 1] = value; } }),
  };
  const context = vm.createContext({
    Date: class extends Date {
      constructor(value = fixedTime) { super(value); }
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: name => name === 'Leads' ? sheet : null,
        getSpreadsheetTimeZone: () => 'UTC',
      }),
      flush() {},
    },
    LockService: { getDocumentLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: {
      formatDate: date => date.toISOString().slice(0, 10),
      parseDate: value => new Date(value + 'T00:00:00Z'),
    },
    GmailApp: {
      createDraft(email, subject, body) {
        drafts.push({ email, subject, body });
        if (failOnce) {
          failOnce = false;
          throw new Error('Simulated interruption after draft creation');
        }
      },
    },
    console: { log: message => logs.push(message) },
  });
  vm.runInContext(script, context);
  return { run: () => context.createFollowUpDrafts(), drafts, logs };
}

test('25 sample leads produce 14 personalized drafts, then zero on rerun', () => {
  const rows = loadSample();
  const app = loadScript(rows);
  assert.equal(rows.length - 1, 25);
  assert.ok(rows.slice(1).every(row => row.length === 6 && row[1].endsWith('@example.com')));

  assert.equal(app.run(), 14);
  assert.equal(app.run(), 0);
  assert.deepEqual(app.logs, ['Created 14 Gmail draft(s).', 'Created 0 Gmail draft(s).']);
  assert.equal(rows[0][6], 'Follow-up status');
  const draftedByAddress = new Map(app.drafts.map(draft => [draft.email, draft]));
  assert.equal(draftedByAddress.size, app.drafts.length);
  for (const [name, email, , interest, lastContacted, replied, status] of rows.slice(1)) {
    const draft = draftedByAddress.get(email);
    if (replied === 'No' && lastContacted < '2026-12-29') {
      assert.equal(status, 'Draft made (2027-01-01)');
      assert.ok(draft.body.includes(name));
      assert.ok(draft.body.includes(interest));
    } else {
      assert.equal(draft, undefined);
      assert.equal(status, undefined);
    }
  }
});

test('the same email on multiple rows receives one draft', () => {
  const [headers, lead] = loadSample();
  const duplicate = [...lead];
  duplicate[1] = '  ' + duplicate[1].toUpperCase() + '  ';
  const app = loadScript([headers, lead, duplicate]);
  assert.equal(app.run(), 1);
  assert.equal(app.run(), 0);
  assert.equal(app.drafts.length, 1);
});

test('an interrupted draft is held for review and never duplicated on retry', () => {
  const [headers, firstLead, , secondLead] = loadSample();
  const app = loadScript([headers, firstLead, secondLead], { failOnce: true });
  assert.throws(app.run, /Check Gmail and the follow-up status for row 2/);
  assert.equal(firstLead[6], 'Check Gmail before retrying (2027-01-01)');
  assert.equal(app.run(), 1);
  assert.equal(app.run(), 0);
  assert.equal(app.drafts.length, 2);
});
