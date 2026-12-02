# Google connection (stage 4)

The dashboard gets calendar, email and the shopping list from **two separate Apps Script
web apps**. Read "Risks" before deploying.

| | Private script | Shopping script |
|---|---|---|
| Gives the dashboard | Today's and tomorrow's events; unread count; sender name + subject of the newest unread important emails | The shopping list |
| Google permissions | `calendar.events.readonly`, `gmail.metadata` (headers and labels, **never message bodies**) | Only the spreadsheet it's attached to (`@OnlyCurrentDoc`) |
| Who has the key | Only the dashboard phone | The dashboard and your household |
| Can it change anything? | No | Only that one sheet |

## Risks, and why it's built this way

**What could leak.** A web app that the kiosk can call without signing in has to be deployed as
"Execute as: Me" and "Who has access: Anyone". That means *anyone who has the URL can send it
requests*, and the script then acts as you. The secret key is the only thing stopping them.

- With the private key, someone could see your event titles and times for today and tomorrow,
  your unread count, and the senders and subjects of a few unread emails. They could **not** read
  email bodies, send mail, see other days, or change anything: the script doesn't have those permissions.
- With the shopping key, someone could read and edit the shopping list. Nothing else.

**How it's limited**
1. **Two scripts, not one.** The shopping script has no calendar or Gmail permission at all, so
   sharing its link with your household can't expose your calendar or email, even by a bug.
2. **Least permission.** Read-only calendar events, and Gmail *metadata* only (Google classes this
   scope as "restricted": the "unverified app" warning when you authorise is expected, because this
   is your own script running on your own account).
3. **Minimum data.** Titles and times only (no locations, attendees, descriptions). Sender
   display name or domain only (never the full address), subjects cut to 140 characters.
4. **A long random key** (64 hex characters) checked on every request. The dashboard sends it in
   the POST body, never in a URL, so it doesn't land in browser history or logs.
5. **Nothing secret in the code or config.** URLs and keys are typed into the phone's Setup screen
   and stored only on the phone. Config is served publicly once hosted.

**What's still on you**
- Anyone holding the phone can see what the dashboard shows. Put it where that's fine.
- Keys only leak if you share them. If one does, change it (below) and re-enter it on the phone.
- The household shopping link contains the shopping key (`?k=…`), so it sits in their browser
  history. That's acceptable for a shopping list, and that link can't reach your calendar or email.

**Other options considered**
- *One script for everything*: simpler, but any shopping user would be one bug away from your email. Rejected.
- *Google sign-in on the dashboard* (OAuth in the browser): no shared key, but kiosks handle
  Google sign-in badly and tokens expire, so the screen goes blank. You can switch later if you prefer.
- *Share the Google Sheet directly with the household*: no shopping key needed, but everyone needs
  a Google account and must edit a spreadsheet on their phone. The shopping page here is easier.

## Deploy the private script (calendar + email)

1. Go to <https://script.google.com> → **New project**. Name it "Dashboard private".
2. **Project Settings** (gear) → tick **Show "appsscript.json" manifest file in editor**.
3. Paste [private/appsscript.json](private/appsscript.json) into `appsscript.json`, and
   [private/Code.gs](private/Code.gs) into `Code.gs`. Save.
4. In the function menu choose **setup** → **Run**. Approve the permissions (Advanced →
   Go to Dashboard private (unsafe) is expected: it's your own script).
   The **Execution log** shows the key. Copy it.
5. **Deploy → New deployment** → type **Web app**. Execute as **Me**, Who has access **Anyone**.
   Deploy, then copy the **Web app URL** (ends in `/exec`).
6. Optional: to include more calendars, **Project Settings → Script properties → Add**
   `CALENDARS` = comma-separated calendar IDs (e.g. `primary,family123@group.calendar.google.com`).

## Deploy the shopping script

1. Create a new Google Sheet, e.g. "Shopping list". **Extensions → Apps Script**.
2. Show the manifest as above. Paste [shopping/appsscript.json](shopping/appsscript.json) and
   [shopping/Code.gs](shopping/Code.gs). Add an HTML file named **Page** (File → + → HTML) and paste
   [shopping/Page.html](shopping/Page.html). Save.
3. Run **setup**, approve (it only asks for *this* spreadsheet), copy the key from the log.
   A "Shopping" tab appears in the sheet.
4. **Deploy → New deployment → Web app**, Execute as **Me**, access **Anyone**. Copy the URL.
5. Household link: `<web app URL>?k=<shopping key>`. Send it to them. They can add it to their
   home screen.

## Connect the dashboard

On the phone, swipe to screen 2 (Today) → **Setup**. Paste both URLs and keys → Save.
The cards show `updated HH:MM` once connected.

## Updating or changing keys

- After editing a script: **Deploy → Manage deployments → Edit (pencil) → Version: New version → Deploy.**
  This keeps the same URL. A *New deployment* gives a new URL instead.
- To change a key: **Project Settings → Script properties**, delete `KEY`, run **setup** again,
  then enter the new key on the phone (and send a new household link for shopping).

## Limits

The dashboard calls the private script every 5 minutes and the shopping script every minute
(about 1,700 calls a day), well inside Apps Script's free quotas.
