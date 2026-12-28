// Dig, in the phone's Library and on the web: the collection as a stack of records seen from the side. Each
// lies flat with its spine to you, and its cover opens up as it moves away from
// the middle of the screen.

const DIG = { spine: 28, step: 92, padTop: 20, spare: 2 };

function DigRecord({ record: r, size, onOpen, itemRef }) {
  const { hue = 30, shape, image } = r.cover || {};
  const src = image && String(image).replace(/^http:\/\//i, 'https://');
  return (
    <div ref={itemRef} style={{ position: 'absolute', top: 0, left: 0, width: size,
      transformStyle: 'preserve-3d', willChange: 'transform' }}>
      <div data-face="" onClick={onOpen} style={{ position: 'absolute', top: 0, left: 0, width: size, height: size,
        overflow: 'hidden', background: '#2C2C2C', cursor: 'pointer' }}>
        {src ? <img src={src} alt="" decoding="async" referrerPolicy="no-referrer"
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
          : <RecordCover hue={hue} shape={shape} title={r.title} artist={r.artist} size={size} />}
        <div data-shade="" style={{ position: 'absolute', inset: 0 }} />
      </div>
      <button onClick={onOpen} aria-label={`${r.title}, ${r.artist}`} style={{
        position: 'absolute', inset: '0 0 auto', width: '100%', height: DIG.spine, padding: '0 12px',
        overflow: 'hidden', border: 'none', background: `oklch(0.4 0.1 ${hue})`, color: '#fff',
        fontFamily: 'inherit', fontSize: 14, lineHeight: `${DIG.spine}px`, cursor: 'pointer',
      }}>
        {/* The spine takes its colors from the cover */}
        {src && <img src={src} alt="" decoding="async" referrerPolicy="no-referrer" style={{ position: 'absolute',
          left: '-15%', top: -60, width: '130%', height: DIG.spine + 120, objectFit: 'cover', filter: 'blur(28px)' }} />}
        <span style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)' }} />
        <span style={{ position: 'relative', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis',
          whiteSpace: 'nowrap' }}><b>{r.title}</b> {r.artist}</span>
      </button>
    </div>
  );
}

// Tapping a record calls `onOpen`, or without it shows `renderOpen` on top.
function MobileDig({ records, renderOpen, onOpen }) {
  const scroller = React.useRef(null);
  const items = React.useRef(new Map());
  const [box, setBox] = React.useState(null); // { w, h }
  const [first, setFirst] = React.useState(0);
  const [openId, setOpenId] = React.useState(null);
  const open = records.find(r => r.id === openId);

  React.useLayoutEffect(() => {
    const el = scroller.current;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  // A new search or filter starts from the top.
  const order = records.map(r => r.id).join();
  React.useLayoutEffect(() => { scroller.current.scrollTop = 0; }, [order]);

  const size = box ? Math.min(Math.round(box.w * 0.84), 420) : 0;
  const shown = box ? Math.ceil(box.h / DIG.step) + DIG.spare * 2 : 0;
  const start = Math.max(0, Math.min(first, records.length - shown));

  // Only the records on screen exist, and scrolling moves those directly.
  const place = () => {
    const el = scroller.current;
    if (!el || !box) return;
    setFirst(Math.max(0, Math.floor((el.scrollTop - DIG.padTop) / DIG.step) - DIG.spare));
    const x = (box.w - size) / 2, middle = box.h / 2;
    for (const [i, node] of items.current) {
      const top = DIG.padTop + i * DIG.step - el.scrollTop;
      const above = top + DIG.spine / 2 < middle;
      // How far the edge the cover hangs on is from eye level.
      const away = above ? middle - top - DIG.spine : top - middle;
      node.style.transform = `translate3d(${x}px, ${top}px, 0)`;
      node.style.zIndex = 1000 - Math.round(Math.abs(top + DIG.spine / 2 - middle));
      const face = node.querySelector('[data-face]');
      face.style.visibility = away > 0 ? 'visible' : 'hidden';
      face.style.transformOrigin = above ? '50% 0' : '50% 100%';
      face.style.transform = above ? `translateY(${DIG.spine}px) rotateX(-90deg)` : `translateY(${-size}px) rotateX(90deg)`;
      node.querySelector('[data-shade]').style.background =
        `linear-gradient(${above ? 180 : 0}deg, transparent 20%, rgba(0,0,0,0.35))`;
    }
  };
  React.useLayoutEffect(place);
  const frame = React.useRef(0);
  React.useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const onScroll = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(place);
  };

  return (
    <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
      <div ref={scroller} onScroll={onScroll} data-dig="" style={{ position: 'absolute', inset: 0, overflowY: 'auto',
        overflowX: 'hidden', overscrollBehavior: 'contain' }}>
        {box && (
          <>
            <div style={{ position: 'sticky', top: 0, height: box.h, marginBottom: -box.h, overflow: 'hidden',
              perspective: size * 1.06, zIndex: 1 }}>
              {records.slice(start, start + shown).map((r, k) => (
                <DigRecord key={r.id} record={r} size={size} onOpen={() => onOpen ? onOpen(r) : setOpenId(r.id)}
                  itemRef={(node) => { if (node) items.current.set(start + k, node); else items.current.delete(start + k); }} />
              ))}
            </div>
            <div style={{ height: `calc(${DIG.padTop + records.length * DIG.step}px + var(--bar-room, 40px))` }} />
          </>
        )}
      </div>
      {!records.length && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: 'var(--dim)', fontSize: 14 }}>No records here</div>
      )}
      {open && (
        <div role="dialog" aria-label={open.title} style={{ position: 'absolute', inset: 0, zIndex: 2, overflowY: 'auto',
          padding: '12px 18px var(--bar-room)', background: 'var(--bg)' }}>
          <button onClick={() => setOpenId(null)} style={{ ...phoneButton, marginBottom: 12 }}>‹ Back to digging</button>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
            <RecordCover {...open.cover} imageUrl={open.cover?.image} title={open.title} artist={open.artist} size={240}
              style={{ borderRadius: 6 }} />
          </div>
          {renderOpen(open, () => setOpenId(null))}
        </div>
      )}
    </div>
  );
}
