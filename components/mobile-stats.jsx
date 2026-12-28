// Stats on the phone. Covers do the counting where they can: an artist's row
// is their actual records, one cover each.

const STATS_MAX_COVERS = 6;

// [[style, records]], most common first.
function collectionStyles(records) {
  const n = new Map();
  for (const s of records.flatMap(r => r.styles || [])) n.set(s, (n.get(s) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// The numbers behind both the phone's Stats and the web Dashboard.
function collectionStats(records, savedSets) {
  const tracks = records.flatMap(r => r.tracks);
  const bpms = tracks.map(t => t.bpm).filter(b => b != null);
  const rated = records.filter(r => r.rating > 0);
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const count = (keyOf) => {
    const out = new Map();
    for (const r of records) { const k = keyOf(r); if (k) out.set(k, (out.get(k) || 0) + 1); }
    return out;
  };
  const byDecade = count(r => r.year && Math.floor(r.year / 10) * 10);
  const decades = [];
  if (byDecade.size) {
    const last = Math.max(...byDecade.keys());
    for (let d = Math.min(...byDecade.keys()); d <= last; d += 10) decades.push([d, byDecade.get(d) || 0]);
  }
  const byId = new Map(records.map(r => [r.id, r]));
  const used = mostUsedRecords(records, savedSets);
  return {
    tracks: tracks.length,
    bpms,
    noBpm: tracks.length - bpms.length,
    noKey: tracks.filter(t => !t.key).length,
    avgBpm: bpms.length ? Math.round(mean(bpms)) : null,
    rated: rated.length,
    avgRating: rated.length ? mean(rated.map(r => r.rating)).toFixed(1) : null,
    artists: topArtists(records),
    genres: [...count(r => r.genre || 'Unknown')].sort((a, b) => b[1] - a[1]),
    styles: collectionStyles(records),
    decades,
    used: used.slice(0, 12).map(u => ({ record: byId.get(u.key), sets: u.value })),
    usedIds: used.map(u => u.key),
    unused: records.length - used.length,
  };
}

function StatsCover({ record, style }) {
  return (
    <RecordCover hue={record.cover.hue} shape={record.cover.shape} imageUrl={record.cover.image}
      title={record.title} artist={record.artist} size={60}
      style={{ aspectRatio: '1', borderRadius: 4, ...style }} />
  );
}

function StatsSection({ title, children }) {
  return (
    <section style={{ marginTop: 36 }}>
      <h2 style={{ margin: '0 0 14px', fontSize: 22, fontWeight: 600, letterSpacing: -0.6 }}>{title}</h2>
      {children}
    </section>
  );
}

function StatsMore({ open, setOpen, count }) {
  return (
    <button onClick={() => setOpen(o => !o)} style={{ ...phoneButton, width: '100%', marginTop: 14 }}>
      {open ? 'Show less' : `Show ${count} more`}</button>
  );
}

function MobileStats({ records, savedSets, onOpenArtist }) {
  const [allArtists, setAllArtists] = React.useState(false);
  const [allGenres, setAllGenres] = React.useState(false);
  const stats = React.useMemo(() => collectionStats(records, savedSets), [records, savedSets]);

  if (!records.length) {
    return <div style={{ fontSize: 14, color: 'var(--dim)' }}>Add some records and your stats show up here.</div>;
  }
  const { artists, genres, decades, used } = stats;
  const topCount = Math.min(STATS_MAX_COVERS, artists[0]?.value || 1);
  const topDecade = Math.max(...decades.map(([, n]) => n));
  const shownArtists = artists.slice(0, allArtists ? 25 : 5);
  const shownGenres = allGenres ? genres : genres.slice(0, 6);
  const todo = [
    [stats.unused, 'record', 'never used in a set'],
    [records.length - stats.rated, 'record', 'without a rating'],
    [stats.noBpm, 'track', 'without a BPM'],
    [stats.noKey, 'track', 'without a key'],
  ].filter(([n]) => n > 0);
  const number = { fontVariantNumeric: 'tabular-nums' };
  const ellipsis = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

  return (
    <div>
      <div style={{ background: 'var(--accent)', color: 'var(--on-accent)', borderRadius: 14, padding: '20px 16px 16px' }}>
        <div style={{ ...number, fontSize: 'min(112px, 28vw)', fontWeight: 700, lineHeight: 0.8,
          letterSpacing: '-0.05em', marginLeft: '-0.03em' }}>{records.length}</div>
        <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: -0.4, marginTop: 16 }}>
          {records.length === 1 ? 'record' : 'records'}</div>
        <div style={{ display: 'flex', gap: 24, marginTop: 18, fontSize: 13, fontWeight: 600 }}>
          {[[stats.tracks.toLocaleString(), 'tracks'], [stats.avgBpm, 'average BPM'], [stats.avgRating, 'average rating']]
            .filter(([value]) => value).map(([value, label]) => (
              <div key={label}>
                <div style={{ ...number, fontSize: 24, fontWeight: 700, lineHeight: 1.1 }}>{value}</div>{label}
              </div>
            ))}
        </div>
      </div>

      {artists.length > 0 && (
        <StatsSection title="Most collected artists">
          {shownArtists.map(a => (
            <button key={a.key} onClick={() => onOpenArtist(a.label)}
              aria-label={`${a.label}, ${plural(a.value, 'record')}. Show in Library`} style={{
                display: 'block', width: '100%', padding: '0 0 18px', border: 'none', background: 'transparent',
                color: 'var(--fg)', fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer',
              }}>
              <span style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 8 }}>
                <span style={{ ...ellipsis, flex: 1, fontSize: 16, fontWeight: 600 }}>{a.label}</span>
                <span style={{ ...number, fontSize: 20, fontWeight: 700 }}>{a.value}</span>
              </span>
              <span style={{ display: 'grid', gap: 5, alignItems: 'center',
                gridTemplateColumns: `repeat(${Math.max(topCount, 4)}, minmax(0, 1fr))` }}>
                {a.records.slice(0, STATS_MAX_COVERS).map((r, i) => (
                  <span key={r.id} style={{ position: 'relative' }}>
                    <StatsCover record={r} style={{ width: '100%', height: 'auto', display: 'block' }} />
                    {i === STATS_MAX_COVERS - 1 && a.value > STATS_MAX_COVERS && (
                      <span style={{ position: 'absolute', inset: 0, borderRadius: 4, background: 'rgba(34,34,34,0.7)',
                        color: '#F1F1F1', display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: 16, fontWeight: 700 }}>+{a.value - STATS_MAX_COVERS + 1}</span>
                    )}
                  </span>
                ))}
              </span>
            </button>
          ))}
          {artists.length > 5 && <StatsMore open={allArtists} setOpen={setAllArtists}
            count={Math.min(25, artists.length) - 5} />}
        </StatsSection>
      )}

      <StatsSection title="Biggest genres">
        {shownGenres.map(([genre, n], i) => (
          <div key={genre} style={{ position: 'relative', height: 46, marginBottom: 4, display: 'flex',
            alignItems: 'center', padding: '0 12px', gap: 12, fontSize: 16, fontWeight: 600,
            color: i ? 'var(--fg)' : 'var(--on-accent)' }}>
            <div style={{ position: 'absolute', inset: 0, right: 'auto', width: `${(n / genres[0][1]) * 100}%`,
              borderRadius: 6, background: i ? 'color-mix(in srgb, var(--fg) 13%, transparent)' : 'var(--accent)' }} />
            <span style={{ ...ellipsis, position: 'relative', flex: 1 }}>{genre}</span>
            <span style={{ ...number, position: 'relative', fontWeight: 700 }}>{n}</span>
          </div>
        ))}
        {genres.length > 6 && <StatsMore open={allGenres} setOpen={setAllGenres} count={genres.length - 6} />}
      </StatsSection>

      <StatsSection title="Most used in sets">
        {used.length === 0 ? (
          <div style={{ fontSize: 14, color: 'var(--dim)' }}>Records you put in sets show up here.</div>
        ) : (
          <div style={{ display: 'flex', gap: 10, overflowX: 'auto', scrollbarWidth: 'none',
            margin: '0 -18px', padding: '0 18px' }}>
            {used.map(({ record, sets }) => (
              <div key={record.id} style={{ width: 132, flexShrink: 0 }}>
                <StatsCover record={record} style={{ width: 132, height: 132 }} />
                <div style={{ ...ellipsis, fontSize: 14, fontWeight: 600, marginTop: 8 }}>{record.title}</div>
                <div style={{ ...ellipsis, fontSize: 12, color: 'var(--dim)' }}>{record.artist}</div>
                <div style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}>{plural(sets, 'set')}</div>
              </div>
            ))}
          </div>
        )}
      </StatsSection>

      {decades.length > 0 && (
        <StatsSection title="Decades">
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4 }}>
            {decades.map(([decade, n]) => (
              <div key={decade} style={{ flex: 1, minWidth: 0, maxWidth: 72, textAlign: 'center' }}>
                <div style={{ ...number, fontSize: 14, fontWeight: 700, marginBottom: 4 }}>{n || ''}</div>
                <div style={{ height: Math.max(2, (n / topDecade) * 150), borderRadius: '4px 4px 0 0',
                  background: n === topDecade ? 'var(--accent)' : 'var(--fg)' }} />
                <div style={{ fontSize: 12, color: 'var(--dim)', marginTop: 6 }}
                  aria-label={`${decade}s`}>{String(decade % 100).padStart(2, '0')}s</div>
              </div>
            ))}
          </div>
        </StatsSection>
      )}

      {todo.length > 0 && (
        <StatsSection title="Still to do">
          {todo.map(([n, word, label]) => (
            <div key={label} style={{ display: 'flex', alignItems: 'baseline', gap: 12, padding: '10px 0',
              borderTop: '1px solid var(--border)' }}>
              <span style={{ ...number, minWidth: 64, fontSize: 20, fontWeight: 700 }}>{n.toLocaleString()}</span>
              <span style={{ fontSize: 14, color: 'var(--dim)' }}>{word}{n === 1 ? '' : 's'} {label}</span>
            </div>
          ))}
        </StatsSection>
      )}
    </div>
  );
}
