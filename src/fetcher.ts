// A cached, self-refreshing JSON source. Survives reloads with no Wi-Fi (localStorage),
// retries quickly after a failure, and refreshes when the network or screen comes back.

export interface FetchState<T> {
  data: T | null;
  fetchedAt: number | null;
  error: string | null;
}

interface Options<T> {
  cacheKey: string;
  /** GET this URL, or use `load` for anything else (e.g. a POST with a key). */
  url?: () => string;
  load?: (signal: AbortSignal) => Promise<T>;
  /** Throw if the response is unusable. */
  check: (d: T) => void;
  refreshMinutes: () => number;
}

const RETRY_MIN = 2;

export function createFetcher<T>(o: Options<T>) {
  let state: FetchState<T> = { data: null, fetchedAt: null, error: null };
  let inFlight = false;
  let again = false; // a refresh was asked for mid-fetch (e.g. the location changed)
  let timer: number | undefined;
  const listeners: (() => void)[] = [];
  const emit = () => listeners.forEach((fn) => fn());

  const schedule = (minutes: number) => {
    clearTimeout(timer);
    timer = window.setTimeout(refresh, minutes * 60000);
  };

  async function refresh(): Promise<void> {
    if (inFlight) {
      again = true;
      return;
    }
    inFlight = true;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15000);
    try {
      let data: T;
      if (o.load) data = await o.load(ctrl.signal);
      else {
        const res = await fetch(o.url!(), { signal: ctrl.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        data = (await res.json()) as T;
      }
      o.check(data);
      state = { data, fetchedAt: Date.now(), error: null };
      try {
        localStorage.setItem(o.cacheKey, JSON.stringify(state));
      } catch {
        /* storage full or blocked: fine */
      }
      schedule(o.refreshMinutes());
    } catch (e) {
      state = { ...state, error: e instanceof Error ? e.message : String(e) };
      schedule(Math.min(RETRY_MIN, o.refreshMinutes()));
    } finally {
      clearTimeout(t);
      inFlight = false;
      emit();
      if (again) {
        again = false;
        void refresh();
      }
    }
  }

  function start(): void {
    try {
      const cached = localStorage.getItem(o.cacheKey);
      if (cached) state = { ...(JSON.parse(cached) as FetchState<T>), error: null };
    } catch {
      /* ignore bad cache */
    }
    emit();
    void refresh();
    const maybe = () => {
      const age = state.fetchedAt ? (Date.now() - state.fetchedAt) / 60000 : Infinity;
      if (age >= o.refreshMinutes() || state.error) void refresh();
    };
    window.addEventListener('online', maybe);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && maybe());
  }

  return {
    get: () => state,
    /** Replace the data directly (e.g. with the list an edit returned). */
    set(data: T) {
      state = { data, fetchedAt: Date.now(), error: null };
      try {
        localStorage.setItem(o.cacheKey, JSON.stringify(state));
      } catch {
        /* ignore */
      }
      emit();
    },
    /** Forget cached data (e.g. after disconnecting). */
    clear() {
      state = { data: null, fetchedAt: null, error: null };
      try {
        localStorage.removeItem(o.cacheKey);
      } catch {
        /* ignore */
      }
      emit();
    },
    refresh,
    start,
    subscribe(fn: () => void) {
      listeners.push(fn);
    },
  };
}
