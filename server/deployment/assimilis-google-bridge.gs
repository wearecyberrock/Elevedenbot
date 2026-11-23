/**
 * Assimilis Google Bridge: lets your own Assimilis use your Gmail, Sheets, Docs, Slides, Drive and
 * Calendar. It runs in YOUR Google account with YOUR permission, and answers only requests that
 * carry the secret below. Setup: Assimilis dashboard -> Connect -> Google Bridge.
 */
const SECRET = 'PASTE-YOUR-SECRET-HERE';

function doPost(e) {
  let request;
  try { request = JSON.parse(e.postData.contents); } catch (err) { return reply({ ok: false, error: 'bad request' }); }
  if (!request || typeof request.token !== 'string' || SECRET.length < 24 || request.token !== SECRET) {
    return reply({ ok: false, error: 'not allowed' });
  }
  const action = ACTIONS[request.action];
  if (!action) return reply({ ok: false, error: 'unknown action', actions: Object.keys(ACTIONS) });
  try { return reply({ ok: true, result: action(request.args || {}) }); }
  catch (err) { return reply({ ok: false, error: String(err && err.message || err).slice(0, 500) }); }
}

function doGet() { return reply({ ok: true, bridge: 'assimilis', actions: Object.keys(ACTIONS) }); }

function reply(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function limit(n, max) { n = Number(n) || 10; return Math.max(1, Math.min(n, max)); }

const ACTIONS = {
  ping: () => ({ email: Session.getActiveUser().getEmail(), time: new Date().toISOString() }),

  'gmail.search': (a) => GmailApp.search(a.query || 'in:inbox', 0, limit(a.max, 50)).map((t) => {
    const m = t.getMessages()[t.getMessageCount() - 1];
    return { thread: t.getId(), id: m.getId(), from: m.getFrom(), to: m.getTo(), subject: m.getSubject(),
             date: m.getDate().toISOString(), snippet: m.getPlainBody().slice(0, 300), unread: t.isUnread() };
  }),
  // Every message in the matching threads since `after` (bank alerts share one thread), newest first. Read only.
  'gmail.messages': (a) => {
    const after = a.after ? new Date(a.after) : new Date(0), out = [];
    for (const t of GmailApp.search(a.query || 'in:inbox', 0, limit(a.max, 50))) {
      for (const m of t.getMessages()) {
        if (m.getDate() < after) continue;
        out.push({ thread: t.getId(), id: m.getId(), from: m.getFrom(), subject: m.getSubject(),
                   date: m.getDate().toISOString(), body: m.getPlainBody().slice(0, 4000) });
      }
      if (out.length >= 200) break;
    }
    return out.sort((x, y) => (x.date < y.date ? 1 : -1)).slice(0, 200);
  },
  'gmail.get': (a) => {
    const m = GmailApp.getMessageById(a.id);
    return { from: m.getFrom(), to: m.getTo(), subject: m.getSubject(), date: m.getDate().toISOString(),
             body: m.getPlainBody().slice(0, 20000), attachments: m.getAttachments().map((x) => x.getName()) };
  },
  'gmail.send': (a) => {
    if (!a.to || !a.subject) throw new Error('to and subject are required');
    // Optional files (World reports send a PDF): [{ filename, mimetype, data (base64) }].
    const files = (a.attachments || []).slice(0, 3).map((f) =>
      Utilities.newBlob(Utilities.base64Decode(f.data), f.mimetype, f.filename));
    GmailApp.sendEmail(a.to, a.subject, a.body || '', { cc: a.cc || '', htmlBody: a.html || undefined, attachments: files });
    return { sent: true, attached: files.length };
  },
  'gmail.reply': (a) => { GmailApp.getMessageById(a.id).reply(a.body || ''); return { sent: true }; },
  'gmail.draft': (a) => ({ draft: GmailApp.createDraft(a.to, a.subject || '', a.body || '').getId() }),

  'sheets.create': (a) => {
    const book = SpreadsheetApp.create(a.title || 'Assimilis sheet');
    if (Array.isArray(a.rows) && a.rows.length) book.getActiveSheet().getRange(1, 1, a.rows.length, a.rows[0].length).setValues(a.rows);
    return { id: book.getId(), url: book.getUrl() };
  },
  'sheets.read': (a) => {
    const book = SpreadsheetApp.openById(a.id);
    const sheet = a.sheet ? book.getSheetByName(a.sheet) : book.getSheets()[0];
    return { values: (a.range ? sheet.getRange(a.range) : sheet.getDataRange()).getValues().slice(0, 2000) };
  },
  'sheets.append': (a) => {
    const book = SpreadsheetApp.openById(a.id);
    const sheet = a.sheet ? book.getSheetByName(a.sheet) : book.getSheets()[0];
    (a.rows || []).forEach((row) => sheet.appendRow(row));
    return { appended: (a.rows || []).length };
  },
  'sheets.write': (a) => {
    const book = SpreadsheetApp.openById(a.id);
    const sheet = a.sheet ? book.getSheetByName(a.sheet) : book.getSheets()[0];
    sheet.getRange(a.range).setValues(a.values);
    return { written: true };
  },

  'docs.create': (a) => {
    const doc = DocumentApp.create(a.title || 'Assimilis document');
    if (a.text) doc.getBody().setText(a.text);
    return { id: doc.getId(), url: doc.getUrl() };
  },
  'docs.read': (a) => ({ title: DocumentApp.openById(a.id).getName(), text: DocumentApp.openById(a.id).getBody().getText().slice(0, 50000) }),
  'docs.append': (a) => { DocumentApp.openById(a.id).getBody().appendParagraph(a.text || ''); return { appended: true }; },

  'slides.create': (a) => {
    const deck = SlidesApp.create(a.title || 'Assimilis presentation');
    (a.slides || []).forEach((s) => {
      const slide = deck.appendSlide(SlidesApp.PredefinedLayout.TITLE_AND_BODY);
      const shapes = slide.getPlaceholders();
      if (shapes[0]) shapes[0].asShape().getText().setText(s.title || '');
      if (shapes[1]) shapes[1].asShape().getText().setText(s.body || '');
    });
    if ((a.slides || []).length) deck.getSlides()[0].remove();
    return { id: deck.getId(), url: deck.getUrl() };
  },

  'drive.search': (a) => {
    const files = DriveApp.searchFiles(a.query || 'trashed = false');
    const out = [];
    while (files.hasNext() && out.length < limit(a.max, 50)) {
      const f = files.next();
      out.push({ id: f.getId(), name: f.getName(), type: f.getMimeType(), url: f.getUrl(), updated: f.getLastUpdated().toISOString() });
    }
    return out;
  },

  'calendar.list': (a) => {
    const start = new Date(), end = new Date(Date.now() + limit(a.days || 7, 60) * 864e5);
    return CalendarApp.getDefaultCalendar().getEvents(start, end).slice(0, 100).map((ev) => ({
      title: ev.getTitle(), start: ev.getStartTime().toISOString(), end: ev.getEndTime().toISOString(),
      location: ev.getLocation(), description: ev.getDescription().slice(0, 500) }));
  },
  'calendar.create': (a) => {
    const ev = CalendarApp.getDefaultCalendar().createEvent(a.title || 'Event', new Date(a.start), new Date(a.end),
                                                            { description: a.description || '', location: a.location || '' });
    return { id: ev.getId() };
  },
};
