// What Discogs knows beyond the tracklist: styles, country, and what copies
// go for. Kept on the record as styles, country and
// market: { low, cur, forSale, have, want, at }.

const MARKET_FRESH_MS = 30 * 24 * 60 * 60 * 1000;
const MARKET_SAVE_EVERY = 20;
const DISCOGS_WAITS = [15, 30, 60, 60]; // seconds, when it stops answering

// Prices come in one currency, the one set on the user's Discogs account.
async function discogsCurrency(username, headers) {
  const known = localStorage.getItem('cs-discogs-currency');
  if (known) return known;
  try {
    const res = await fetchWithRetry(`https://api.discogs.com/users/${encodeURIComponent(username)}`, { headers });
    const cur = res.ok && (await res.json()).curr_abbr;
    if (cur) localStorage.setItem('cs-discogs-currency', cur);
    return cur || 'EUR';
  } catch { return 'EUR'; }
}

const releaseUrl = (id, cur) => `https://api.discogs.com/releases/${id}?curr_abbr=${cur}`;

// The part of a release that goes on the record, whatever else is imported.
function releaseInfo(full, cur) {
  return {
    styles: full.styles || [],
    country: full.country || '',
    market: { low: full.lowest_price ?? null, cur, forSale: full.num_for_sale || 0,
      have: full.community?.have || 0, want: full.community?.want || 0, at: Date.now() },
  };
}

// A value typed in by hand wins over the cheapest copy on Discogs.
const recordPrice = (r) => r.value || r.market?.low || 0;
const money = (n, cur) => {
  const digits = n < 100 && n % 1 ? 2 : 0;
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur || 'USD',
    minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
};

// "From €24, 3 for sale. 812 have it, 340 want it"
function marketLine({ market }) {
  if (!market) return '';
  const n = (x) => x.toLocaleString();
  const sale = market.low ? `From ${money(market.low, market.cur)}, ${n(market.forSale)} for sale` : 'None for sale now';
  return `${sale}. ${n(market.have)} have it, ${n(market.want)} want it`;
}

// Gets styles and prices for the whole collection. Discogs allows about one
// record a second, so it saves as it goes and a later run does what's left.
function useDiscogsInfo({ records, onInfo }) {
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState('');
  const latest = React.useRef({});
  latest.current = { records, onInfo };
  const running = React.useRef(false);
  const stopped = React.useRef(false);

  const listed = records.filter(r => r.discogsId != null);
  const stale = (r) => !r.market || Date.now() - r.market.at > MARKET_FRESH_MS;
  const missing = listed.filter(r => !r.market).length;

  const run = async () => {
    if (running.current) return;
    const { username, token } = localDiscogsLogin();
    if (!username || !token) return;
    running.current = true; stopped.current = false;
    setBusy(true); setMessage('Getting styles…');
    const headers = { 'Authorization': `Discogs token=${token}` };
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    let gap = 1100;
    // Over its speed limit Discogs says so, or in a browser just fails. Either
    // way: wait, go slower from then on, and ask again.
    const ask = async (url) => {
      for (let tries = 0; ; tries++) {
        await sleep(gap);
        const res = await fetch(url, { headers }).catch(() => null);
        if (res && res.status !== 429 && res.status < 500) return res;
        if (tries === DISCOGS_WAITS.length) throw new Error('Discogs not answering');
        gap = 2200;
        for (let s = DISCOGS_WAITS[tries]; s > 0; s--) {
          if (stopped.current) return null;
          setMessage(`Discogs needs a break, going on in ${s} seconds`);
          await sleep(1000);
        }
      }
    };
    let found = new Map(), done = 0, total = 0;
    const save = () => {
      if (found.size) latest.current.onInfo(found);
      found = new Map();
    };
    try {
      const cur = await discogsCurrency(username, headers);
      // Styles come with the collection list, a hundred records at a time.
      const noStyles = new Set(latest.current.records.filter(r => !r.styles).map(r => r.discogsId));
      for (let page = 1, pages = 1; noStyles.size && page <= pages; page++) {
        const res = await ask(`https://api.discogs.com/users/${encodeURIComponent(username)
          }/collection/folders/0/releases?per_page=100&page=${page}`);
        if (!res) break;
        if (!res.ok) throw new Error(`Discogs error: ${res.status}`);
        const data = await res.json();
        pages = data.pagination?.pages || 1;
        for (const { basic_information: info } of data.releases || []) {
          if (info && noStyles.has(info.id)) found.set(`d${info.id}`, { styles: info.styles || [] });
        }
      }
      save();

      const todo = latest.current.records.filter(r => r.discogsId != null && stale(r));
      total = todo.length;
      for (const rec of todo) {
        if (stopped.current) break;
        setMessage(`Getting prices, ${done + 1} of ${total}`);
        const res = await ask(releaseUrl(rec.discogsId, cur));
        if (!res) break;
        if (res.ok) found.set(rec.id, releaseInfo(await res.json(), cur));
        // Gone from Discogs: note that, so it isn't asked for again each time.
        else if (res.status === 404) found.set(rec.id, { market: releaseInfo({}, cur).market });
        else throw new Error(`Discogs error: ${res.status}`);
        done++;
        if (found.size >= MARKET_SAVE_EVERY) save();
      }
      setMessage(stopped.current && done < total ? `Stopped, ${total - done} to go` : '');
    } catch (e) {
      console.warn('[discogs] info', e?.message);
      setMessage(/40[13]/.test(e?.message) ? 'Discogs token not accepted'
        : total ? `Discogs stopped answering, ${total - done} to go` : "Couldn't reach Discogs");
    } finally {
      save();
      running.current = false;
      setBusy(false);
    }
  };

  const login = localDiscogsLogin();
  return { busy, message, missing, stale: listed.filter(stale).length, run,
    stop: () => { stopped.current = true; }, connected: !!(login.username && login.token) };
}

Object.assign(window, { useDiscogsInfo, releaseInfo, recordPrice, money, marketLine });
