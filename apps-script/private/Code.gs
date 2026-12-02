/**
 * Dashboard PRIVATE endpoint: today's calendar and unread email headers.
 *
 * Read-only by design. Its only permissions (see appsscript.json):
 *   - calendar.events.readonly : see events, cannot change anything
 *   - gmail.metadata           : labels and headers only, NEVER message bodies
 * It returns event titles/times and email sender NAME + subject. Nothing else.
 *
 * Every request must carry the secret key (in the POST body, never the URL).
 * Run setup() once from the editor to create the key.
 */

const MAX_EMAILS = 6;

/** Run once from the editor. Creates the key if there isn't one, and logs it. */
function setup() {
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('KEY');
  if (!key) {
    key = newKey_();
    props.setProperty('KEY', key);
  }
  // Touch both services so the editor asks for permission now, not on the first request.
  Calendar.Events.list('primary', { maxResults: 1 });
  Gmail.Users.Labels.get('me', 'INBOX');
  console.log('Private key (paste into the dashboard Setup, keep it secret):\n' + key);
  console.log('To change the key: Project Settings > Script properties > delete KEY, then run setup() again.');
}

function doGet() {
  return json_({ ok: false, error: 'POST only' });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (x) {
    return json_({ ok: false, error: 'bad request' });
  }
  if (!keyOk_(req.key)) return json_({ ok: false, error: 'unauthorised' });
  try {
    if (req.action === 'dash') {
      return json_({ ok: true, calendar: calendar_(), email: email_() });
    }
    return json_({ ok: false, error: 'unknown action' });
  } catch (x) {
    console.error(x);
    return json_({ ok: false, error: String((x && x.message) || x) });
  }
}

// ---------------------------------------------------------------- calendar

/**
 * Events from the start of today to the end of tomorrow, from the calendars in the
 * CALENDARS script property (comma-separated IDs), or just your main calendar.
 * Times are epoch ms; all-day events use "YYYY-MM-DD" dates.
 */
function calendar_() {
  const ids = (PropertiesService.getScriptProperties().getProperty('CALENDARS') || 'primary')
    .split(',').map(function (s) { return s.trim(); }).filter(String);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 2);

  const out = [];
  ids.forEach(function (id) {
    let pageToken;
    do {
      const res = Calendar.Events.list(id, {
        timeMin: start.toISOString(),
        timeMax: end.toISOString(),
        singleEvents: true,
        orderBy: 'startTime',
        maxResults: 100,
        pageToken: pageToken,
        fields: 'items(summary,start,end,status,eventType,attendees(self,responseStatus)),nextPageToken',
      });
      (res.items || []).forEach(function (ev) {
        if (ev.status === 'cancelled') return;
        if (ev.eventType === 'workingLocation') return;
        const me = (ev.attendees || []).filter(function (a) { return a.self; })[0];
        if (me && me.responseStatus === 'declined') return;
        const allDay = !!ev.start.date;
        out.push({
          title: String(ev.summary || '(busy)').slice(0, 120),
          allDay: allDay,
          start: allDay ? ev.start.date : Date.parse(ev.start.dateTime),
          end: allDay ? ev.end.date : Date.parse(ev.end.dateTime),
        });
      });
      pageToken = res.nextPageToken;
    } while (pageToken);
  });
  return out;
}

// ---------------------------------------------------------------- email

/**
 * Unread count, plus the newest unread IMPORTANT messages in the inbox
 * (or the newest unread ones if none are marked important).
 * Sender is reduced to a display name (or the domain), never the full address.
 */
function email_() {
  const inbox = Gmail.Users.Labels.get('me', 'INBOX');
  let important = true;
  let msgs = Gmail.Users.Messages.list('me', { labelIds: ['INBOX', 'UNREAD', 'IMPORTANT'], maxResults: MAX_EMAILS }).messages || [];
  if (!msgs.length) {
    important = false;
    msgs = Gmail.Users.Messages.list('me', { labelIds: ['INBOX', 'UNREAD'], maxResults: MAX_EMAILS }).messages || [];
  }
  const items = msgs.map(function (m) {
    const full = Gmail.Users.Messages.get('me', m.id, { format: 'metadata', metadataHeaders: ['From', 'Subject'] });
    const h = {};
    ((full.payload && full.payload.headers) || []).forEach(function (x) { h[x.name.toLowerCase()] = x.value; });
    return {
      from: senderName_(h.from || ''),
      subject: String(h.subject || '(no subject)').slice(0, 140),
      at: Number(full.internalDate),
    };
  });
  return { unread: inbox.messagesUnread || 0, important: important, items: items };
}

/** 'Jo Bloggs <jo@example.com>' -> 'Jo Bloggs'; 'noreply@bank.co.nz' -> 'bank.co.nz' */
function senderName_(from) {
  const m = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]*)>/);
  if (m && m[1].trim()) return m[1].trim().slice(0, 60);
  const addr = (m ? m[2] : from).trim();
  const at = addr.lastIndexOf('@');
  return (at >= 0 ? addr.slice(at + 1) : addr).slice(0, 60);
}

// ---------------------------------------------------------------- helpers

function keyOk_(given) {
  const key = PropertiesService.getScriptProperties().getProperty('KEY');
  if (!key || typeof given !== 'string' || given.length !== key.length) return false;
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

function newKey_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
