import { cfg } from '../config';
import { makeCard, guard, esc } from '../card';
import { dayNumber, hm } from '../time';

// Top-3 list, stored only on this phone. Ticked items drop off the next day.

interface Item { id: string; text: string; done: boolean; doneDay?: number }
interface Saved { items: Item[]; editedAt: number | null }

const KEY = 'dash.todo.v1';

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '') as Saved;
    if (Array.isArray(s.items)) return s;
  } catch {
    /* empty or bad */
  }
  return { items: [], editedAt: null };
}

export function mountTodo(el: HTMLElement): () => void {
  const card = makeCard(el);
  el.classList.add('todo');
  let data = load();
  let shownDay = -1;

  const save = () => {
    data.editedAt = Date.now();
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (e) {
      console.warn('todo save', e);
    }
    render();
  };

  // ---- edit sheet (one, reused) ----
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.hidden = true;
  sheet.innerHTML = `
    <form class="sheet-box">
      <input type="text" maxlength="80" enterkeyhint="done" autocomplete="off" placeholder="What needs doing?" />
      <div class="sheet-btns">
        <button type="submit" class="btn primary">Save</button>
        <button type="button" class="btn" data-x="del">Delete</button>
        <button type="button" class="btn" data-x="cancel">Cancel</button>
      </div>
    </form>`;
  document.body.append(sheet);
  const form = sheet.querySelector('form')!;
  const input = sheet.querySelector('input')!;
  const delBtn = sheet.querySelector<HTMLButtonElement>('[data-x=del]')!;
  let editing: string | null = null; // item id, or '' for a new item

  const open = (id: string) => {
    editing = id;
    input.value = data.items.find((x) => x.id === id)?.text ?? '';
    delBtn.hidden = !id;
    sheet.hidden = false;
    document.body.classList.add('editing');
    input.focus();
  };
  const close = () => {
    editing = null;
    sheet.hidden = true;
    input.blur();
    document.body.classList.remove('editing');
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (editing === '') {
      if (text) data.items.push({ id: String(Date.now()), text, done: false });
    } else if (editing) {
      const it = data.items.find((x) => x.id === editing);
      if (it && text) it.text = text;
      else if (it) data.items = data.items.filter((x) => x !== it);
    }
    close();
    save();
  });
  sheet.addEventListener('click', (e) => {
    const x = (e.target as HTMLElement).closest<HTMLElement>('[data-x]')?.dataset.x;
    if (x === 'cancel' || e.target === sheet) close();
    if (x === 'del') {
      data.items = data.items.filter((i) => i.id !== editing);
      close();
      save();
    }
  });
  input.addEventListener('keydown', (e) => e.key === 'Escape' && close());

  // ---- list ----
  card.body.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!t) return;
    const id = t.dataset.id ?? '';
    if (t.dataset.act === 'tick') {
      const it = data.items.find((x) => x.id === id);
      if (!it) return;
      it.done = !it.done;
      it.doneDay = it.done ? dayNumber() : undefined;
      save();
    } else open(id);
  });

  function render() {
    guard(card, () => {
      const today = dayNumber();
      shownDay = today;
      const before = data.items.length;
      data.items = data.items.filter((x) => !x.done || x.doneDay === today);
      if (data.items.length !== before) {
        try {
          localStorage.setItem(KEY, JSON.stringify(data));
        } catch {
          /* ignore */
        }
      }
      const max = cfg().todo.maxItems;
      const rows = data.items.slice(0, max).map(
        (x) => `<div class="todo-row${x.done ? ' done' : ''}">
          <button class="tick" data-act="tick" data-id="${x.id}" aria-label="Done"></button>
          <div class="todo-text" data-act="edit" data-id="${x.id}">${esc(x.text)}</div>
        </div>`,
      );
      if (data.items.length < max) rows.push(`<div class="todo-row add" data-act="edit" data-id=""><span class="tick plus">+</span><div class="todo-text">Add</div></div>`);
      card.body.innerHTML = `<div class="label">Top ${max}</div>${rows.join('')}`;
      card.note(data.editedAt ? `on this phone · edited ${hm(new Date(data.editedAt))}` : 'on this phone · tap to add');
    });
  }

  render();
  // Call once a minute: clears ticked items after midnight.
  return () => {
    if (dayNumber() !== shownDay && !editing) render();
  };
}
