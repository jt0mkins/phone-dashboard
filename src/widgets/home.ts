import { cfg } from '../config';
import { makeCard, guard, esc } from '../card';
import { dayNumber, dayLabel, hm } from '../time';
import { personal, onPersonal, parsePersonal, savePersonal, nextReminder, nextBirthday } from '../personal';

interface Upcoming { day: number; text: string; note?: string; lead: number; kind: 'reminder' | 'birthday' }

function upcoming(today: number): Upcoming[] {
  const p = personal();
  const out: Upcoming[] = [];
  for (const r of p.reminders) {
    const day = nextReminder(r, today);
    if (day != null) out.push({ day, text: r.name, note: r.note, lead: r.leadDays ?? 1, kind: 'reminder' });
  }
  for (const b of p.birthdays) {
    const n = nextBirthday(b, today);
    out.push({ day: n.day, text: n.age != null ? `${b.name} turns ${n.age}` : `${b.name}'s birthday`, lead: cfg().birthdays.leadDays, kind: 'birthday' });
  }
  return out.sort((a, b) => a.day - b.day || a.text.localeCompare(b.text));
}

const EXAMPLE = `{
  "reminders": [
    { "name": "Rubbish out", "start": "2026-11-30", "every": 1, "unit": "week" },
    { "name": "Recycling out", "start": "2026-12-07", "every": 2, "unit": "week" },
    { "name": "Rent", "start": "2026-12-04", "every": 1, "unit": "week", "note": "$650" },
    { "name": "Power bill", "start": "2026-12-20", "every": 1, "unit": "month", "leadDays": 3 }
  ],
  "birthdays": [
    { "name": "Sam", "date": "1990-03-21" },
    { "name": "Alex", "date": "07-04" }
  ]
}`;

/** Editor for reminders and birthdays: paste or edit JSON, checked before saving. */
function makeEditor(): () => void {
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.hidden = true;
  sheet.innerHTML = `
    <form class="sheet-box wide">
      <textarea spellcheck="false" autocapitalize="off" autocomplete="off"></textarea>
      <div class="sheet-err" hidden></div>
      <div class="sheet-btns">
        <button type="submit" class="btn primary">Save</button>
        <button type="button" class="btn" data-x="cancel">Cancel</button>
        <span class="sheet-hint">Kept only on this phone. Dates YYYY-MM-DD; unit day/week/month/year.</span>
      </div>
    </form>`;
  document.body.append(sheet);
  const ta = sheet.querySelector('textarea')!;
  const err = sheet.querySelector<HTMLElement>('.sheet-err')!;
  const close = () => {
    sheet.hidden = true;
    ta.blur();
    document.body.classList.remove('editing');
  };
  sheet.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    try {
      savePersonal(parsePersonal(ta.value));
      close();
    } catch (x) {
      err.textContent = x instanceof Error ? x.message : String(x);
      err.hidden = false;
    }
  });
  sheet.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-x=cancel]') || e.target === sheet) close();
  });

  return () => {
    const p = personal();
    const empty = !p.reminders.length && !p.birthdays.length;
    ta.value = empty ? EXAMPLE : JSON.stringify({ reminders: p.reminders, birthdays: p.birthdays }, null, 2);
    err.hidden = true;
    sheet.hidden = false;
    document.body.classList.add('editing');
  };
}

/** Reminders and birthdays cards on the Home screen, plus the "due" line on the main screen. */
export function mountHome(remEl: HTMLElement, bdayEl: HTMLElement, dueEl: HTMLElement): () => void {
  const rem = makeCard(remEl);
  const bday = makeCard(bdayEl);
  const openEditor = makeEditor();
  const editBtn = '<button class="btn small" data-edit>Edit</button>';
  for (const el of [remEl, bdayEl]) el.addEventListener('click', (e) => (e.target as HTMLElement).closest('[data-edit]') && openEditor());

  const savedNote = () => {
    const at = personal().savedAt;
    return at ? `on this phone · edited ${hm(new Date(at))}` : 'on this phone · tap Edit to add';
  };

  const row = (u: Upcoming, today: number) => {
    const soon = u.day - today <= u.lead;
    return `<div class="up-row${soon ? ' soon' : ''}">
      <span class="up-when">${dayLabel(u.day, today)}</span>
      <span class="up-what">${esc(u.text)}${u.note ? ` <span class="up-note">${esc(u.note)}</span>` : ''}</span>
    </div>`;
  };

  function render() {
    const today = dayNumber();
    let all: Upcoming[] = [];
    try {
      all = upcoming(today);
    } catch (e) {
      console.error('upcoming', e);
    }

    guard(rem, () => {
      const list = all.filter((u) => u.kind === 'reminder' && u.day - today <= cfg().reminders.showDays).slice(0, 6);
      rem.body.innerHTML = `<div class="label-row"><div class="label">Coming up</div>${editBtn}</div>
        ${list.length ? list.map((u) => row(u, today)).join('') : `<div class="sub">Nothing in the next ${cfg().reminders.showDays} days</div>`}`;
      rem.note(savedNote());
    });

    guard(bday, () => {
      const list = all.filter((u) => u.kind === 'birthday' && u.day - today <= cfg().birthdays.showDays).slice(0, 5);
      bday.body.innerHTML = `<div class="label-row"><div class="label">Birthdays</div>${editBtn}</div>
        ${list.length ? list.map((u) => {
          const d = u.day - today;
          return `<div class="up-row stack${d <= u.lead ? ' soon' : ''}">
            <span class="up-when">${d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : `${d} days`}</span>
            <span class="up-what">${esc(u.text)}</span></div>`;
        }).join('') : `<div class="sub">None in the next ${cfg().birthdays.showDays} days</div>`}`;
      bday.note(savedNote());
    });

    // Main screen: what's due today or soon, in one line.
    try {
      const due = all.filter((u) => u.day - today <= u.lead);
      const groups = new Map<number, string[]>();
      for (const u of due) groups.set(u.day, [...(groups.get(u.day) ?? []), u.text]);
      dueEl.textContent = [...groups].map(([d, xs]) => `${dayLabel(d, today)}: ${xs.join(', ')}`).join(' · ');
      dueEl.hidden = !due.length;
    } catch (e) {
      console.error('due', e);
      dueEl.hidden = true;
    }
  }

  onPersonal(render);
  render();
  return render; // call once a minute (dates roll over at midnight)
}
