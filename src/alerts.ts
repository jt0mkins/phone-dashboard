// One amber/green line on the main screen for rare, important things (felt quake, aurora).
const current = new Map<string, string>();
let el: HTMLElement | null = null;

export function mountAlerts(target: HTMLElement): void {
  el = target;
  render();
}

export function setAlert(source: string, text: string | null): void {
  if (text) current.set(source, text);
  else current.delete(source);
  render();
}

function render() {
  if (!el) return;
  const parts = [...current.values()];
  el.textContent = parts.join(' · ');
  el.hidden = !parts.length;
}
