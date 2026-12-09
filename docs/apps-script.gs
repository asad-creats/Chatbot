/**
 * Triangle Homes — chatbot lead webhook (Google Apps Script)
 *
 * Receives finished leads from the Vercel function (/api/chat, action "lead")
 * and writes them to a Google Sheet. Re-sending the same lead id UPDATES its
 * row instead of adding a duplicate (e.g. a visitor qualifies, then later asks
 * for an agent call).
 *
 * Setup (5 minutes) — see README "Google Sheets setup":
 *   1. Create a Google Sheet. Extensions → Apps Script. Paste this file.
 *   2. (Optional) Project Settings → Script properties → add WEBHOOK_SECRET
 *      with a random string; put the same value in SHEET_WEBHOOK_SECRET on Vercel.
 *   3. Deploy → New deployment → type "Web app":
 *        Execute as: Me      Who has access: Anyone
 *   4. Copy the web app URL (ends in /exec) into SHEET_WEBHOOK_URL on Vercel.
 *   5. Run `testDoPost` once from the editor to authorise and create the sheet.
 */

const SHEET_NAME = 'Leads';

/**
 * Leave empty when the script is bound to the Sheet (Extensions → Apps Script).
 * For a standalone script (script.google.com → New project), paste the Sheet's
 * ID here — the long string between /d/ and /edit in the Sheet's URL.
 */
const SPREADSHEET_ID = '';

/** Column order in the sheet → field name in the lead JSON. */
const COLUMNS = [
  ['Timestamp', 'timestamp'],
  ['Name', 'name'],
  ['Phone', 'phone'],
  ['Email', 'email'],
  ['Intent', 'intent'],
  ['Area', 'area'],
  ['Budget', 'budget'],
  ['Beds', 'beds'],
  ['Timeline', 'timeline'],
  ['Pre-approved', 'preApproved'],
  ['Score', 'score'],
  ['Source', 'source'],
  ['Handoff requested', 'handoffRequested'],
  ['AI summary', 'summary'],
  ['Transcript', 'transcript'],
  // Extra context
  ['Property address', 'propertyAddress'],
  ['Property type', 'propertyType'],
  ['Had valuation', 'hadValuation'],
  ['Viewing request', 'viewingRequest'],
  ['Brand voice', 'voice'],
  ['Lead ID', 'id'],
];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    const secret = PropertiesService.getScriptProperties().getProperty('WEBHOOK_SECRET');
    if (secret && body.secret !== secret) return json_({ ok: false, error: 'unauthorized' });

    const lead = body.lead;
    if (!lead || !lead.id || !lead.name || !lead.phone) return json_({ ok: false, error: 'missing fields' });

    const sheet = getSheet_();
    const row = COLUMNS.map(([, key]) => clean_(lead[key]));

    // Upsert by Lead ID (last column).
    const idCol = COLUMNS.length;
    const lastRow = sheet.getLastRow();
    let target = -1;
    if (lastRow > 1) {
      const ids = sheet.getRange(2, idCol, lastRow - 1, 1).getValues();
      const i = ids.findIndex((r) => r[0] === lead.id);
      if (i !== -1) target = i + 2;
    }

    if (target === -1) {
      sheet.appendRow(row);
      target = sheet.getLastRow();
    } else {
      sheet.getRange(target, 1, 1, row.length).setValues([row]);
    }

    colourScore_(sheet, target, lead.score);
    return json_({ ok: true, row: target });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/** Health check: open the web app URL in a browser. */
function doGet() {
  return json_({ ok: true, service: 'Triangle Homes lead webhook' });
}

function getSheet_() {
  const ss = SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(COLUMNS.map(([header]) => header));
    sheet.getRange(1, 1, 1, COLUMNS.length).setFontWeight('bold').setBackground('#0F2A44').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(14, 360); // AI summary
    sheet.setColumnWidth(15, 420); // Transcript
  }
  return sheet;
}

/**
 * Cell hygiene: Sheets treats strings starting with = + - @ as formulas, which
 * would let a visitor inject one through the chat. Prefix those with '.
 * Also respects the 50,000-character cell limit.
 */
function clean_(value) {
  if (value === undefined || value === null) return '';
  let s = String(value).slice(0, 49000);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function colourScore_(sheet, row, score) {
  const colours = { HOT: '#FDE2E1', WARM: '#FDF1D6', COLD: '#E0F0FB' };
  sheet.getRange(row, 11).setBackground(colours[score] || null).setFontWeight('bold');
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Run once from the editor to authorise the script and see a sample row. */
function testDoPost() {
  const res = doPost({
    postData: {
      contents: JSON.stringify({
        secret: PropertiesService.getScriptProperties().getProperty('WEBHOOK_SECRET'),
        lead: {
          id: 'c_test_' + Date.now(),
          timestamp: new Date().toISOString(),
          name: 'Test Lead',
          phone: '(919) 555-0100',
          email: 'test@example.com',
          intent: 'buyer',
          area: 'Cary',
          budget: '$300–500k',
          beds: '3+',
          timeline: '0–3 months',
          preApproved: 'yes',
          score: 'HOT',
          source: 'Website Chatbot',
          handoffRequested: 'no',
          summary: 'Test lead from the Apps Script editor.',
          transcript: '[10:00 AM] Bot: Hello!\n[10:00 AM] Visitor: Buying',
          voice: 'friendly',
        },
      }),
    },
  });
  Logger.log(res.getContent());
}
