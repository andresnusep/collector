// The web Dashboard. Covers and dots do the counting where they can, and what
// you click opens the records behind it. The phone has its own: MobileStats.

const DASH_SHELF = 12;     // records in "Most used in sets"
const DASH_COVERS = 6;     // covers in an artist's row
const DASH_BPM_STEP = 5;

const DASH_CSS = `
  .dash { container-type: inline-size; }
  .dash-grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 14px; }
  .dash-card { background: var(--panel); border-radius: 18px; padding: 22px; min-width: 0; box-sizing: border-box; }
  .dash h2 { margin: 0 0 16px; font-size: 18px; font-weight: 600; letter-spacing: -0.4px; }
  .dash button { font-family: inherit; color: inherit; border: none; background: transparent; padding: 0; text-align: left; cursor: pointer; }
  .dash-cut { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dash-dot { cursor: pointer; }
  .dash-lift { transition: transform 0.18s; }
  button:hover > .dash-lift { transform: translateY(-4px); }
  .dash-row { border-radius: 10px; }
  .dash-row:hover { background: var(--soft); }
  .dash-badge { position: absolute; right: 8px; bottom: 8px; padding: 4px 9px; border-radius: 999px;
    background: #141414; color: #fff; font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .dash-shelf { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 16px; }
  @container (max-width: 860px) {
    .dash-grid > * { grid-column: 1 / -1 !important; }
    .dash-shelf { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  }
  @media (prefers-reduced-motion: reduce) { .dash-lift { transition: none; } }
`;

// One dot per record: dark ones have been in a set, most used first.
function RecordDots({ records, usedIds, onOpen }) {
  const [over, setOver] = React.useState(null);
  const dots = React.useMemo(() => {
    const byId = new Map(records.map(r => [r.id, r]));
    const used = new Set(usedIds);
    return [...usedIds.map(id => byId.get(id)), ...records.filter(r => !used.has(r.id))];
  }, [records, usedIds]);
  // About twice as wide as tall, at the width that leaves the fewest gaps.
  const wide = Math.max(12, Math.round(Math.sqrt(dots.length * 1.9)));
  const cols = [0, 1, -1, 2, -2].map(d => wide + d)
    .reduce((a, b) => (b - dots.length % b) % b < (a - dots.length % a) % a ? b : a);
  const rows = Math.ceil(dots.length / cols);
  const unused = dots.length - usedIds.length;
  return (
    <div style={{ minWidth: 0 }}>
      <svg viewBox={`0 0 ${cols * 10} ${rows * 10}`} onMouseLeave={() => setOver(null)} role="img"
        aria-label={`${usedIds.length} of ${dots.length} records have been in a set`}
        style={{ width: '100%', maxHeight: 210, display: 'block' }} preserveAspectRatio="xMinYMax meet">
        {dots.map((r, i) => (
          <g key={r.id} className="dash-dot" onMouseEnter={() => setOver(r)} onClick={() => onOpen(r)}
            transform={`translate(${(i % cols) * 10} ${Math.floor(i / cols) * 10})`}>
            <rect width="10" height="10" fill="transparent" />
            <rect x={over === r ? 0 : 1.5} y={over === r ? 0 : 1.5} width={over === r ? 10 : 7}
              height={over === r ? 10 : 7} rx="1.5" fill={over === r ? '#fff' : 'currentColor'}
              opacity={over === r || i < usedIds.length ? 1 : 0.2} />
          </g>
        ))}
      </svg>
      <div className="dash-cut" style={{ fontSize: 13, fontWeight: 600, marginTop: 12 }}>
        {over ? `${over.title} · ${over.artist}`
          : unused ? `${usedIds.length} have been in a set, ${unused} never` : 'Every record has been in a set'}</div>
    </div>
  );
}

function DashBars({ bars, height, label, onPick }) {
  const max = Math.max(...bars.map(b => b.n));
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4 }}>
      {bars.map(b => {
        const Bar = onPick && b.n ? 'button' : 'div';
        return (
          <Bar key={b.key} title={`${b.name}: ${b.n}`} onClick={onPick && b.n ? () => onPick(b) : undefined}
            style={{ flex: 1, minWidth: 0, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 5, height: 16 }}>
              {label === 'all' ? b.n || '' : b.n === max ? b.n : ''}</div>
            <div style={{ height: b.n ? Math.max(3, (b.n / max) * height) : 2, borderRadius: '5px 5px 0 0',
              background: b.n === max ? 'var(--accent)' : b.n ? 'var(--fg)' : 'var(--border)' }} />
            <div style={{ fontSize: 12, color: 'var(--dim)', marginTop: 7, height: 16, whiteSpace: 'nowrap' }}>{b.tick}</div>
          </Bar>
        );
      })}
    </div>
  );
}

// How far along something is, as 100 dots.
function DashProgress({ title, done, total, left, action, onAction }) {
  const pct = total ? Math.floor((done / total) * 100) : 0;
  return (
    <div className="dash-card" style={{ gridColumn: 'span 4', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14 }}>
        <h2 style={{ margin: 0 }}>{title}</h2>
        <span style={{ fontSize: 28, fontWeight: 600, letterSpacing: -1, fontVariantNumeric: 'tabular-nums' }}>{pct}%</span>
      </div>
      <svg viewBox="0 0 250 40" aria-hidden="true" style={{ width: '100%', display: 'block' }}>
        {Array.from({ length: 100 }, (_, i) => (
          // Fills column by column, left to right
          <rect key={i} x={Math.floor(i / 4) * 10 + 1.5} y={(i % 4) * 10 + 1.5} width="7" height="7" rx="1.5"
            fill={i < pct ? 'var(--match)' : 'var(--fg)'} opacity={i < pct ? 1 : 0.12} />
        ))}
      </svg>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14, minHeight: 32, fontSize: 13, color: 'var(--dim)' }}>
        <span style={{ flex: 1 }}>{done === total ? 'All done' : left}</span>
        {done < total && action && (
          <button onClick={onAction} style={{ padding: '8px 12px', borderRadius: 8, background: 'var(--soft)',
            color: 'var(--fg)', fontSize: 13, fontWeight: 600 }}>{action}</button>
        )}
      </div>
    </div>
  );
}

// Two or three choices beside a card's title.
function DashSwitch({ options, value, onChange }) {
  return (
    <div style={{ display: 'flex', gap: 2, padding: 3, borderRadius: 10, background: 'var(--soft)' }}>
      {options.map(o => (
        <button key={o} aria-pressed={o === value} onClick={() => onChange(o)} style={{
          padding: '6px 11px', borderRadius: 8, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap',
          background: o === value ? 'var(--fg)' : 'transparent', color: o === value ? 'var(--bg)' : 'var(--dim)',
        }}>{o}</button>
      ))}
    </div>
  );
}

const DASH_MARKET = {
  'Most expensive': { by: r => recordPrice(r), badge: r => money(recordPrice(r), r.market?.cur) },
  'Rarest': { by: r => r.market?.have ? 1 / r.market.have : 0, badge: r => `${r.market.have.toLocaleString()} have it` },
  'Most wanted': { by: r => r.market?.want || 0, badge: r => `${r.market.want.toLocaleString()} want it` },
};

// What the collection goes for on Discogs, and getting that in the first place.
function DashMarket({ records, info, cover, onOpenRecord }) {
  const [view, setView] = React.useState('Most expensive');
  const { by, badge } = DASH_MARKET[view];
  const top = records.filter(by).sort((a, b) => by(b) - by(a)).slice(0, 6);
  const priced = records.filter(recordPrice);
  const total = priced.reduce((n, r) => n + recordPrice(r), 0);
  const cur = records.find(r => r.market)?.market.cur;
  const canGet = info.connected && (info.busy || info.stale > 0);
  if (!canGet && !priced.length) return null;
  const button = { padding: '10px 16px', borderRadius: 10, fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap' };
  return (
    <div className="dash-card" style={{ gridColumn: '1 / -1' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 20, flexWrap: 'wrap', marginBottom: top.length ? 20 : 0 }}>
        <div style={{ flex: '1 1 300px' }}>
          <h2 style={{ marginBottom: total ? 10 : 6 }}>{total ? 'To buy it all again' : 'Styles and prices'}</h2>
          {total > 0 && <div style={{ fontSize: 56, fontWeight: 600, letterSpacing: -2.5, lineHeight: 1,
            fontVariantNumeric: 'tabular-nums' }}>{money(Math.round(total), cur)}</div>}
          <div style={{ fontSize: 13, color: 'var(--dim)', marginTop: total ? 10 : 0, maxWidth: 560, lineHeight: 1.5 }}>
            {total ? `The cheapest copy of each on Discogs, any condition. ${plural(priced.length, 'record')} with a price.`
              : 'Salsa or Boogaloo instead of just Latin, what each record goes for, and how rare it is.'}</div>
        </div>
        {top.length > 0 && <DashSwitch options={Object.keys(DASH_MARKET)} value={view} onChange={setView} />}
      </div>
      {top.length > 0 && (
        <div className="dash-shelf">
          {top.map(r => (
            <button key={r.id} onClick={() => onOpenRecord(r)} style={{ minWidth: 0 }}>
              <div className="dash-lift" style={{ position: 'relative' }}>
                {cover(r)}
                <span className="dash-badge">{badge(r)}</span>
              </div>
              <div className="dash-cut" style={{ fontSize: 14, fontWeight: 600, marginTop: 10 }}>{r.title}</div>
              <div className="dash-cut" style={{ fontSize: 13, color: 'var(--dim)', marginTop: 1 }}>{r.artist}</div>
            </button>
          ))}
        </div>
      )}
      {canGet && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginTop: 20 }}>
          <button onClick={info.busy ? info.stop : info.run} style={{ ...button,
            background: info.busy ? 'var(--soft)' : 'var(--accent)', color: info.busy ? 'var(--fg)' : 'var(--on-accent)' }}>
            {info.busy ? 'Stop' : !info.missing ? 'Update prices' : info.missing < records.length / 2 ? 'Get the rest'
              : 'Get them from Discogs'}</button>
          <span role="status" style={{ fontSize: 13, color: 'var(--dim)', fontVariantNumeric: 'tabular-nums' }}>
            {info.message || `${plural(info.stale, 'record')}, about ${plural(Math.ceil(info.stale * 1.4 / 60), 'minute')}`}
            {info.busy && '. Keep Kollector open, you can use the other pages'}</span>
        </div>
      )}
    </div>
  );
}

function Dashboard({ records, savedSets = [], info, onOpenRecord, onShow }) {
  const stats = React.useMemo(() => collectionStats(records, savedSets), [records, savedSets]);
  const [allArtists, setAllArtists] = React.useState(false);
  const [allGenres, setAllGenres] = React.useState(false);
  const [kind, setKind] = React.useState('Genres');
  const daily = React.useMemo(() => dailyRecords(records, savedSets)[0], [records, savedSets]);
  const hero = React.useRef(null);
  React.useEffect(() => {
    if (hero.current) dotWave(hero.current.querySelector('[data-count]'),
      { over: hero.current, colors: ['#F5B400'], strongest: 0.8 });
  }, []);

  if (!records.length) {
    return <div style={{ fontSize: 14, color: 'var(--dim)' }}>Add some records and your stats show up here.</div>;
  }
  const { artists, decades, used, bpms } = stats;
  const genres = kind === 'Styles' ? stats.styles.slice(0, 25) : stats.genres;
  const number = { fontVariantNumeric: 'tabular-nums' };
  const cover = (r, style) => (
    <RecordCover hue={r.cover.hue} shape={r.cover.shape} imageUrl={r.cover.image} title={r.title} artist={r.artist}
      size={160} style={{ width: '100%', height: 'auto', aspectRatio: '1', display: 'block', borderRadius: 8, ...style }} />
  );

  // Tempo: tracks per 5 BPM. The few outside the usual range join the ends.
  const tempo = [];
  if (bpms.length) {
    const sorted = [...bpms].sort((a, b) => a - b);
    const at = (p) => Math.floor(sorted[Math.floor((sorted.length - 1) * p)] / DASH_BPM_STEP) * DASH_BPM_STEP;
    const from = at(0.02), to = at(0.98);
    for (let b = from; b <= to; b += DASH_BPM_STEP) {
      const n = bpms.filter(x => (b === from || x >= b) && (b === to || x < b + DASH_BPM_STEP)).length;
      tempo.push({ key: b, n, tick: b % 20 === 0 || from === to ? b : '',
        name: `${b === from && b !== to ? 'Up to' : b === to && b !== from ? 'From' : ''} ${b === from && b !== to
          ? b + DASH_BPM_STEP - 1 : b}${b !== from && b !== to ? `–${b + DASH_BPM_STEP - 1}` : ''} BPM`.trim() });
    }
  }

  return (
    <div className="dash">
      <style>{DASH_CSS}</style>
      <div className="dash-grid">
        <div ref={hero} style={{ gridColumn: 'span 8', position: 'relative', overflow: 'hidden', borderRadius: 18,
          background: 'var(--accent)', color: 'var(--on-accent)', padding: '30px 28px 24px', boxSizing: 'border-box',
          display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: 40, alignItems: 'end' }}>
          <div>
            <div data-count="" style={{ ...number, fontSize: 'clamp(90px, 13cqw, 168px)', fontWeight: 600, lineHeight: 0.8,
              letterSpacing: '-0.05em', marginLeft: '-0.03em' }}>{records.length.toLocaleString()}</div>
            <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: -0.5, marginTop: 22 }}>
              {records.length === 1 ? 'record' : 'records'}</div>
            <div style={{ display: 'flex', gap: 24, marginTop: 26, fontSize: 13, fontWeight: 500 }}>
              {[[stats.tracks.toLocaleString(), 'tracks'], [stats.avgBpm, 'average BPM'], [stats.avgRating, 'average rating']]
                .filter(([v]) => v).map(([v, label]) => (
                  <div key={label} style={{ whiteSpace: 'nowrap' }}>
                    <div style={{ ...number, fontSize: 24, fontWeight: 600, lineHeight: 1.15 }}>{v}</div>{label}
                  </div>
                ))}
            </div>
          </div>
          <RecordDots records={records} usedIds={stats.usedIds} onOpen={onOpenRecord} />
        </div>

        <button onClick={() => onOpenRecord(daily)} aria-label={`Record of the day: ${daily.title}, ${daily.artist}`}
          style={{ gridColumn: 'span 4', position: 'relative', overflow: 'hidden', borderRadius: 18, minHeight: 320,
            background: '#222', color: '#fff' }}>
          {cover(daily, { position: 'absolute', inset: 0, height: '100%', aspectRatio: 'auto', borderRadius: 0 })}
          <span style={{ position: 'absolute', inset: 0,
            background: 'linear-gradient(rgba(0,0,0,0.45), transparent 35%, transparent 45%, rgba(0,0,0,0.8))' }} />
          <span style={{ position: 'absolute', left: 22, top: 20, fontSize: 14, fontWeight: 600 }}>Record of the day</span>
          <span style={{ position: 'absolute', left: 22, right: 22, bottom: 20 }}>
            <span className="dash-cut" style={{ display: 'block', fontSize: 24, fontWeight: 600, letterSpacing: -0.6 }}>{daily.title}</span>
            <span className="dash-cut" style={{ display: 'block', fontSize: 14, marginTop: 3 }}>
              {[daily.artist, daily.year].filter(Boolean).join(', ')}</span>
          </span>
        </button>

        {used.length > 0 && (
          <div className="dash-card" style={{ gridColumn: '1 / -1' }}>
            <h2>Most used in sets</h2>
            <div className="dash-shelf">
              {used.slice(0, used.length >= DASH_SHELF ? DASH_SHELF : 6).map(({ record, sets }) => (
                <button key={record.id} onClick={() => onOpenRecord(record)} style={{ minWidth: 0 }}>
                  <div className="dash-lift" style={{ position: 'relative' }}>
                    {cover(record)}
                    <span className="dash-badge">{plural(sets, 'set')}</span>
                  </div>
                  <div className="dash-cut" style={{ fontSize: 14, fontWeight: 600, marginTop: 10 }}>{record.title}</div>
                  <div className="dash-cut" style={{ fontSize: 13, color: 'var(--dim)', marginTop: 1 }}>{record.artist}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {artists.length > 0 && (
          <div className="dash-card" style={{ gridColumn: 'span 7' }}>
            <h2>Most collected artists</h2>
            {artists.slice(0, allArtists ? 25 : 5).map(a => (
              <button key={a.key} className="dash-row" onClick={() => onShow({ search: a.label })}
                aria-label={`${a.label}, ${plural(a.value, 'record')}. Show in Kollection`} style={{
                  width: 'calc(100% + 16px)', margin: '0 -8px', padding: 8, display: 'flex', alignItems: 'center', gap: 14 }}>
                <span style={{ ...number, width: 34, fontSize: 26, fontWeight: 600, letterSpacing: -1 }}>{a.value}</span>
                <span className="dash-cut" style={{ flex: 1, fontSize: 16, fontWeight: 600 }}>{a.label}</span>
                <span style={{ display: 'flex', gap: 5 }}>
                  {a.records.slice(0, DASH_COVERS).map(r => (
                    <span key={r.id} style={{ width: 48 }}>{cover(r, { borderRadius: 6 })}</span>
                  ))}
                </span>
              </button>
            ))}
            {artists.length > 5 && (
              <button onClick={() => setAllArtists(v => !v)} style={{ marginTop: 10, padding: '9px 14px', borderRadius: 10,
                background: 'var(--soft)', fontSize: 13, fontWeight: 600 }}>
                {allArtists ? 'Show less' : `Show ${Math.min(25, artists.length) - 5} more`}</button>
            )}
          </div>
        )}

        <div className="dash-card" style={{ gridColumn: artists.length ? 'span 5' : '1 / -1' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 16, minHeight: 34 }}>
            <h2 style={{ margin: 0 }}>{kind === 'Styles' ? 'Biggest styles' : 'Biggest genres'}</h2>
            {stats.styles.length > 0 && <DashSwitch options={['Genres', 'Styles']} value={kind} onChange={setKind} />}
          </div>
          {genres.slice(0, allGenres ? genres.length : 7).map(([genre, n], i) => (
            <button key={genre} onClick={() => onShow(kind === 'Styles' ? { style: genre } : { genre })} aria-label={`${genre}, ${plural(n, 'record')}. Show in Kollection`}
              style={{ position: 'relative', width: '100%', height: 42, marginBottom: 5, display: 'flex', alignItems: 'center',
                gap: 12, padding: '0 14px', boxSizing: 'border-box', fontSize: 15, fontWeight: 600 }}>
              <span style={{ position: 'absolute', inset: 0, right: 'auto', width: `${(n / genres[0][1]) * 100}%`, borderRadius: 9,
                background: i ? 'color-mix(in srgb, var(--fg) 11%, transparent)' : 'var(--accent)' }} />
              <span className="dash-cut" style={{ position: 'relative', flex: 1, color: i ? 'inherit' : 'var(--on-accent)' }}>{genre}</span>
              <span style={{ ...number, position: 'relative', color: i ? 'inherit' : 'var(--on-accent)' }}>{n}</span>
            </button>
          ))}
          {genres.length > 7 && (
            <button onClick={() => setAllGenres(v => !v)} style={{ marginTop: 10, padding: '9px 14px', borderRadius: 10,
              background: 'var(--soft)', fontSize: 13, fontWeight: 600 }}>
              {allGenres ? 'Show less' : `Show ${genres.length - 7} more`}</button>
          )}
        </div>

        <DashMarket records={records} info={info} cover={cover} onOpenRecord={onOpenRecord} />

        {tempo.length > 0 && (
          <div className="dash-card" style={{ gridColumn: decades.length ? 'span 7' : '1 / -1' }}>
            <h2>Your tempo <span style={{ fontWeight: 400, color: 'var(--dim)' }}>tracks by BPM</span></h2>
            <DashBars bars={tempo} height={170} label="top" />
          </div>
        )}
        {decades.length > 0 && (
          <div className="dash-card" style={{ gridColumn: tempo.length ? 'span 5' : '1 / -1' }}>
            <h2>Decades</h2>
            <DashBars height={170} label="all" onPick={(b) => onShow({ yearMin: b.key, yearMax: b.key + 9 })}
              bars={decades.map(([d, n]) => ({ key: d, n, name: `${d}s`, tick: `${String(d % 100).padStart(2, '0')}s` }))} />
          </div>
        )}

        <DashProgress title="BPM" done={stats.tracks - stats.noBpm} total={stats.tracks}
          left={`${plural(stats.noBpm, 'track')} to go`} action="Show them" onAction={() => onShow({ noBpm: true })} />
        <DashProgress title="Key" done={stats.tracks - stats.noKey} total={stats.tracks} left={`${plural(stats.noKey, 'track')} to go`} />
        <DashProgress title="Rated" done={stats.rated} total={records.length}
          left={`${plural(records.length - stats.rated, 'record')} to go`} />
      </div>
    </div>
  );
}
