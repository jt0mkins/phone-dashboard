import { makeCard, guard, esc } from '../card';
import { hm } from '../time';
import { sprite } from '../pixel';
import {
  playback, control, connect, disconnect, handleRedirect, isConnected, connectedAt, clientId, redirectUri,
  NeedsConnect, type Playback,
} from '../spotify';

const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function makeConnectSheet(onChange: () => void): () => void {
  const el = document.createElement('div');
  el.className = 'sheet';
  el.hidden = true;
  el.innerHTML = `
    <form class="sheet-box wide">
      <div class="sheet-hint">1. At developer.spotify.com/dashboard create an app (Web API). Add this exact Redirect URI:</div>
      <input class="ro" readonly />
      <div class="sheet-hint">2. Paste the app's Client ID, then Connect and log in to Spotify.</div>
      <input name="cid" autocomplete="off" placeholder="Client ID (32 characters)" />
      <div class="sheet-err" hidden></div>
      <div class="sheet-btns">
        <button type="submit" class="btn primary">Connect</button>
        <button type="button" class="btn" data-x="off">Disconnect</button>
        <button type="button" class="btn" data-x="cancel">Cancel</button>
      </div>
    </form>`;
  document.body.append(el);
  const ro = el.querySelector<HTMLInputElement>('.ro')!;
  const cid = el.querySelector<HTMLInputElement>('[name=cid]')!;
  const err = el.querySelector<HTMLElement>('.sheet-err')!;
  const off = el.querySelector<HTMLButtonElement>('[data-x=off]')!;
  const close = () => {
    el.hidden = true;
    document.body.classList.remove('editing');
  };
  ro.addEventListener('focus', () => ro.select());
  el.addEventListener('click', (e) => {
    const x = (e.target as HTMLElement).closest<HTMLElement>('[data-x]')?.dataset.x;
    if (x === 'cancel' || e.target === el) close();
    if (x === 'off') {
      disconnect();
      close();
      onChange();
    }
  });
  el.querySelector('form')!.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await connect(cid.value); // navigates away to Spotify
    } catch (x) {
      err.textContent = x instanceof Error ? x.message : String(x);
      err.hidden = false;
    }
  });
  return () => {
    ro.value = redirectUri();
    cid.value = clientId();
    off.hidden = !isConnected();
    err.hidden = true;
    el.hidden = false;
    document.body.classList.add('editing');
  };
}

/** Returns a per-second tick. `line` is the small now-playing readout on the main screen. */
export function mountMusic(el: HTMLElement, line: HTMLElement): () => void {
  const card = makeCard(el);
  el.classList.add('music');
  let pb: Playback | null = null;
  let fetchedAt: number | null = null;
  let error: string | null = null;
  let timer: number | undefined;
  let busy = false;

  const openConnect = makeConnectSheet(() => {
    pb = null;
    render();
  });

  function schedule(sec: number) {
    clearTimeout(timer);
    timer = window.setTimeout(poll, sec * 1000);
  }

  async function poll() {
    if (!isConnected()) {
      render();
      return;
    }
    // Poll gently: faster while music plays, slow when idle or when the screen is just a night clock.
    const sleepy = document.visibilityState !== 'visible' || (document.body.classList.contains('night') && !document.body.classList.contains('peek'));
    try {
      pb = await playback();
      fetchedAt = Date.now();
      error = null;
      schedule(sleepy ? 120 : pb?.playing ? 10 : 45);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      if (e instanceof NeedsConnect) pb = null;
      schedule(/rate limit/.test(error) ? 120 : 30);
    }
    render();
  }

  async function act(a: 'play' | 'pause' | 'next' | 'previous') {
    if (busy) return;
    busy = true;
    if (pb && (a === 'play' || a === 'pause')) {
      pb = { ...pb, playing: a === 'play', progressMs: progress(), at: Date.now() };
      render();
    }
    try {
      await control(a);
      error = null;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
      setTimeout(poll, 700); // let Spotify catch up, then show the real state
    }
  }

  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-m]')?.dataset.m;
    if (b === 'setup') openConnect();
    else if (b === 'toggle') void act(pb?.playing ? 'pause' : 'play');
    else if (b === 'next' || b === 'previous') void act(b);
  });

  const progress = () => (pb ? Math.min(pb.durationMs, pb.progressMs + (pb.playing ? Date.now() - pb.at : 0)) : 0);

  let barEl: HTMLElement | null = null;
  let timeEl: HTMLElement | null = null;

  function render() {
    guard(card, () => {
      const head = `<div class="label-row"><div class="label">Music</div><button class="btn small" data-m="setup">${isConnected() ? 'Spotify' : clientId() ? 'Reconnect' : 'Connect'}</button></div>`;
      barEl = timeEl = null;
      if (!isConnected()) {
        card.body.innerHTML = head + '<div class="sub">Connect Spotify (Premium)</div>';
        card.note(error ? error : 'not connected');
        card.body.closest('.card')?.querySelector('.card-meta')?.classList.toggle('warn', !!error);
        line.hidden = true;
        return;
      }
      if (!pb) {
        card.body.innerHTML = head + '<div class="sub">Nothing playing</div><div class="music-ctrl">'
          + `<button class="btn" data-m="toggle" aria-label="Play">${sprite('play', 'sprite btn-ic')}</button></div>`;
      } else {
        card.body.innerHTML = `${head}
          <div class="music-now">
            ${pb.art ? `<img class="music-art" src="${esc(pb.art)}" alt="" referrerpolicy="no-referrer" />` : '<div class="music-art"></div>'}
            <div class="music-text">
              <div class="music-title">${esc(pb.title)}</div>
              <div class="music-artist">${esc(pb.artist)}</div>
              ${pb.device ? `<div class="music-dev">on ${esc(pb.device)}</div>` : ''}
            </div>
          </div>
          <div class="pomo-bar music-bar"><i></i></div>
          <div class="music-ctrl">
            <button class="btn" data-m="previous" aria-label="Previous">${sprite('prev', 'sprite btn-ic')}</button>
            <button class="btn primary" data-m="toggle" aria-label="${pb.playing ? 'Pause' : 'Play'}">${sprite(pb.playing ? 'pause' : 'play', 'sprite btn-ic')}</button>
            <button class="btn" data-m="next" aria-label="Next">${sprite('next', 'sprite btn-ic')}</button>
            <span class="music-time"></span>
          </div>`;
        barEl = card.body.querySelector('.music-bar i');
        timeEl = card.body.querySelector('.music-time');
      }
      const since = connectedAt();
      const renew = since ? ` · re-login by ${new Date(since + 182 * 864e5).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short' })}` : '';
      if (error) card.status(fetchedAt, error, 1, error);
      else if (fetchedAt) card.note(`updated ${hm(new Date(fetchedAt))}${renew}`);

      line.hidden = !pb?.playing;
      if (pb?.playing) line.innerHTML = `${sprite('note', 'sprite note-ic')}<span>${esc(pb.title)}${pb.artist ? ` · ${esc(pb.artist)}` : ''}</span>`;
      tick();
    });
  }

  function tick() {
    if (!pb || !barEl || !timeEl) return;
    const p = progress();
    barEl.style.transform = `scaleX(${pb.durationMs ? p / pb.durationMs : 0})`;
    timeEl.textContent = pb.durationMs ? `${mmss(p)} / ${mmss(pb.durationMs)}` : '';
    // Track ended: look sooner than the regular poll.
    if (pb.playing && pb.durationMs && p >= pb.durationMs) {
      pb = { ...pb, playing: false };
      setTimeout(poll, 1500);
    }
  }

  void handleRedirect().then((msg) => {
    if (msg) error = msg;
    void poll();
  });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void poll());
  render();
  return tick;
}
