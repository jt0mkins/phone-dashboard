import { makeCard, guard, esc, type Card } from '../card';
import { dayNumber, isoDayNumber, hm, dayLabel } from '../time';
import { announce } from '../events';
import {
  privateStore, shopStore, shopAction, connection, saveConnection, validScriptUrl,
  type CalEvent, type ShopItem,
} from '../google';

const NOT_SET_UP = 'not set up';

/** Status line for a Google-backed card; true if there's data to show. */
function googleStatus(card: Card, s: { fetchedAt: number | null; error: string | null; data: unknown }, maxAgeMin: number): boolean {
  if (s.error === NOT_SET_UP && !s.data) {
    card.note('not connected · tap Setup');
    return false;
  }
  card.status(s.fetchedAt, s.error, maxAgeMin, 'Google');
  return s.data != null;
}

// ---------------------------------------------------------------- sheets

function makeSheet(html: string): { el: HTMLElement; open: () => void; close: () => void } {
  const el = document.createElement('div');
  el.className = 'sheet';
  el.hidden = true;
  el.innerHTML = html;
  document.body.append(el);
  const close = () => {
    el.hidden = true;
    (document.activeElement as HTMLElement | null)?.blur();
    document.body.classList.remove('editing');
  };
  el.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-x=cancel]') || e.target === el) close();
  });
  return {
    el,
    open: () => {
      el.hidden = false;
      document.body.classList.add('editing');
    },
    close,
  };
}

function makeConnectSheet(): () => void {
  const s = makeSheet(`
    <form class="sheet-box wide connect">
      <div class="connect-grid">
        <label>Private script URL <input name="privateUrl" type="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec" /></label>
        <label>Private key <input name="privateKey" type="password" autocomplete="off" /></label>
        <label>Shopping script URL <input name="shopUrl" type="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec" /></label>
        <label>Shopping key <input name="shopKey" type="password" autocomplete="off" /></label>
      </div>
      <div class="sheet-err" hidden></div>
      <div class="sheet-btns">
        <button type="submit" class="btn primary">Save</button>
        <button type="button" class="btn" data-x="cancel">Cancel</button>
        <span class="sheet-hint">Kept only on this phone. Leave a pair blank to disconnect it.</span>
      </div>
    </form>`);
  const form = s.el.querySelector('form')!;
  const err = s.el.querySelector<HTMLElement>('.sheet-err')!;
  const field = (n: string) => form.elements.namedItem(n) as HTMLInputElement;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const c = {
      privateUrl: field('privateUrl').value.trim(),
      privateKey: field('privateKey').value.trim(),
      shopUrl: field('shopUrl').value.trim(),
      shopKey: field('shopKey').value.trim(),
    };
    const bad =
      (c.privateUrl && !validScriptUrl(c.privateUrl) && 'Private URL should look like https://script.google.com/macros/s/…/exec') ||
      (c.shopUrl && !validScriptUrl(c.shopUrl) && 'Shopping URL should look like https://script.google.com/macros/s/…/exec') ||
      (!!c.privateUrl !== !!c.privateKey && 'Private script needs both a URL and a key') ||
      (!!c.shopUrl !== !!c.shopKey && 'Shopping script needs both a URL and a key') ||
      (c.privateUrl && c.privateUrl === c.shopUrl && 'Use two different scripts, so shopping can never reach calendar or email');
    if (bad) {
      err.textContent = bad;
      err.hidden = false;
      return;
    }
    try {
      saveConnection(c);
      s.close();
    } catch (x) {
      err.textContent = `Couldn't save: ${x instanceof Error ? x.message : x}`;
      err.hidden = false;
    }
  });
  return () => {
    const c = connection();
    for (const k of Object.keys(c) as (keyof typeof c)[]) field(k).value = c[k];
    err.hidden = true;
    s.open();
  };
}

function makeAddSheet(onAdd: (text: string) => void): () => void {
  const s = makeSheet(`
    <form class="sheet-box">
      <input type="text" maxlength="80" enterkeyhint="done" autocomplete="off" placeholder="Add to shopping list" />
      <div class="sheet-btns">
        <button type="submit" class="btn primary">Add</button>
        <button type="button" class="btn" data-x="cancel">Done</button>
      </div>
    </form>`);
  const input = s.el.querySelector('input')!;
  s.el.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = input.value.trim();
    if (v) onAdd(v);
    input.value = ''; // stay open to add several in a row
    input.focus();
  });
  return () => {
    s.open();
    input.focus();
  };
}

// ---------------------------------------------------------------- calendar

interface Ev { title: string; allDay: boolean; start: number; end: number; startDay: number; endDay: number }

function normalise(e: CalEvent): Ev {
  if (e.allDay) {
    const sd = isoDayNumber(String(e.start));
    const ed = isoDayNumber(String(e.end)); // exclusive
    return { title: e.title, allDay: true, start: 0, end: 0, startDay: sd, endDay: ed };
  }
  const s = Number(e.start);
  const en = Number(e.end);
  return { title: e.title, allDay: false, start: s, end: en, startDay: dayNumber(new Date(s)), endDay: dayNumber(new Date(en)) };
}

const onDay = (e: Ev, day: number) => (e.allDay ? e.startDay <= day && day < e.endDay : e.startDay <= day && day <= e.endDay);

/** "Next: Standup in 12 min" / "Now: Gym · till 18:30" for the main screen. */
export function nextUpText(events: Ev[], now = Date.now()): string {
  const timed = events.filter((e) => !e.allDay && e.end > now).sort((a, b) => a.start - b.start);
  const today = dayNumber(new Date(now));
  const ongoing = timed.find((e) => e.start <= now);
  const next = timed.find((e) => e.start > now && e.startDay === today);
  const mins = next ? Math.round((next.start - now) / 60000) : Infinity;
  if (next && (mins <= 15 || !ongoing)) {
    const when = mins < 1 ? 'now' : mins < 60 ? `in ${mins} min` : mins < 120 ? `in 1 h ${mins - 60} min` : `at ${hm(new Date(next.start))}`;
    return `Next: ${next.title} ${when}`;
  }
  if (ongoing) return `Now: ${ongoing.title} · till ${hm(new Date(ongoing.end))}`;
  return '';
}

function mountCalendar(el: HTMLElement, nextEl: HTMLElement, openConnect: () => void): () => void {
  const card = makeCard(el);
  el.addEventListener('click', (e) => (e.target as HTMLElement).closest('[data-setup]') && openConnect());

  return () =>
    guard(card, () => {
      const s = privateStore.get();
      const head = '<div class="label-row"><div class="label">Today</div><button class="btn small" data-setup>Setup</button></div>';
      if (!googleStatus(card, s, 20)) {
        card.body.innerHTML = head + (s.error === NOT_SET_UP ? '<div class="sub">Connect your Google calendar and email</div>' : '');
        nextEl.hidden = true;
        return;
      }
      const now = Date.now();
      const today = dayNumber();
      const evs = s.data!.calendar.map(normalise);

      const line = nextUpText(evs, now);
      for (const e of evs) {
        const mins = (e.start - now) / 60000;
        if (!e.allDay && mins > 0 && mins <= 5.5) announce(`ev-${e.title}-${e.start}`, `${e.title} in ${Math.round(mins)} min`);
      }
      nextEl.textContent = line;
      nextEl.hidden = !line;

      const row = (e: Ev) => {
        const live = !e.allDay && e.start <= now && now < e.end;
        const t = e.allDay ? 'All day' : hm(new Date(e.start));
        return `<div class="ev-row${live ? ' live' : ''}"><span class="ev-t">${t}</span><span class="ev-title">${esc(e.title)}</span></div>`;
      };
      const todays = evs.filter((e) => onDay(e, today) && (e.allDay || e.end > now))
        .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start);
      let html = head;
      if (todays.length) html += todays.slice(0, 6).map(row).join('') + (todays.length > 6 ? `<div class="sub">+${todays.length - 6} more</div>` : '');
      else {
        html += '<div class="sub">Nothing else today</div>';
        const tmr = evs.filter((e) => onDay(e, today + 1)).sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start);
        if (tmr.length) html += `<div class="label minor">${dayLabel(today + 1, today)}</div>${tmr.slice(0, 3).map(row).join('')}`;
      }
      card.body.innerHTML = html;
    });
}

// ---------------------------------------------------------------- email

function mountEmail(el: HTMLElement): () => void {
  const card = makeCard(el);
  return () =>
    guard(card, () => {
      const s = privateStore.get();
      if (!googleStatus(card, s, 20)) {
        card.body.innerHTML = '<div class="label-row"><div class="label">Inbox</div></div>';
        return;
      }
      const m = s.data!.email;
      const items = m.items.slice(0, 4).map(
        (x) => `<div class="mail-row"><div class="mail-from">${esc(x.from)}</div><div class="mail-subj">${esc(x.subject)}</div></div>`,
      ).join('');
      card.body.innerHTML = `
        <div class="label-row"><div class="label">Inbox</div></div>
        <div class="big">${m.unread}<span class="unit">unread</span></div>
        ${m.items.length ? `<div class="label minor">${m.important ? 'Important' : 'Latest unread'}</div>${items}` : '<div class="sub">All caught up</div>'}`;
    });
}

// ---------------------------------------------------------------- shopping

function mountShopping(el: HTMLElement): () => void {
  const card = makeCard(el);
  let problem = '';
  let busy = 0;

  const act = async (body: Parameters<typeof shopAction>[0], optimistic: (items: ShopItem[]) => ShopItem[]) => {
    const cur = shopStore.get().data ?? [];
    shopStore.set(optimistic(cur.map((x) => ({ ...x }))));
    busy++;
    try {
      await shopAction(body);
      problem = '';
    } catch (e) {
      problem = `not saved: ${e instanceof Error ? e.message : e}`;
      void shopStore.refresh(); // put back what's really on the list
    } finally {
      busy--;
      render();
    }
  };

  const openAdd = makeAddSheet((text) =>
    void act({ action: 'add', item: text }, (xs) => [...xs, { id: `tmp${Date.now()}`, item: text, done: false, added: Date.now() }]),
  );

  el.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-shop]');
    if (!t) return;
    const what = t.dataset.shop;
    if (what === 'add') openAdd();
    else if (what === 'clear') void act({ action: 'clear' }, (xs) => xs.filter((x) => !x.done));
    else if (what === 'tick') {
      const id = t.dataset.id!;
      if (id.startsWith('tmp')) return;
      const it = (shopStore.get().data ?? []).find((x) => x.id === id);
      if (it) void act({ action: 'tick', id, done: !it.done }, (xs) => xs.map((x) => (x.id === id ? { ...x, done: !x.done } : x)));
    }
  });

  function render() {
    guard(card, () => {
      const s = shopStore.get();
      const head = `<div class="label-row"><div class="label">Shopping</div>${s.data ? '<button class="btn small" data-shop="add">+ Add</button>' : ''}</div>`;
      if (!googleStatus(card, s, 5)) {
        card.body.innerHTML = head;
        return;
      }
      if (problem) card.note(problem);
      else if (busy) card.note('saving…');
      const items = [...s.data!].sort((a, b) => Number(a.done) - Number(b.done) || (a.added ?? 0) - (b.added ?? 0));
      const shown = items.slice(0, 7);
      card.body.innerHTML = head + (items.length
        ? shown.map((x) => `<div class="shop-row${x.done ? ' done' : ''}" data-shop="tick" data-id="${esc(x.id)}"><span class="tick"></span><span class="shop-item">${esc(x.item)}</span></div>`).join('')
          + (items.length > shown.length ? `<div class="sub">+${items.length - shown.length} more</div>` : '')
          + (items.some((x) => x.done) ? '<button class="btn small clear" data-shop="clear">Clear ticked</button>' : '')
        : '<div class="sub">List is empty</div>');
    });
  }
  return render;
}

// ---------------------------------------------------------------- mount

export function mountToday(calEl: HTMLElement, mailEl: HTMLElement, shopEl: HTMLElement, nextEl: HTMLElement): () => void {
  const openConnect = makeConnectSheet();
  const cal = mountCalendar(calEl, nextEl, openConnect);
  const mail = mountEmail(mailEl);
  const shop = mountShopping(shopEl);
  shopEl.addEventListener('click', (e) => (e.target as HTMLElement).closest('[data-setup]') && openConnect());

  const renderPrivate = () => {
    cal();
    mail();
  };
  privateStore.subscribe(renderPrivate);
  shopStore.subscribe(shop);
  privateStore.start();
  shopStore.start();
  // Once a minute: "in 12 min" counts down and finished events drop off.
  return renderPrivate;
}
