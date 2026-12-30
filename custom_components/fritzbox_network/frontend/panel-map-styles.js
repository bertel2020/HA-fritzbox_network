/* The look of the network map. Every rule stays inside the card of the map: its short names are common ones. */

export const MAP_CSS = `
  /* network map: the head, below it the map on the ground of the page */
  .mapcard { --lift: 0 1px 2px color-mix(in srgb, var(--shadow-c) 40%, transparent), 0 14px 32px -18px var(--shadow-c); margin-top: var(--gap); border-radius: 20px; }
  .maphead { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 12px; padding: 14px 20px 14px 24px; }
  .maphead h2 { flex: 1 1 auto; font-size: 20px; line-height: 1.2; font-weight: 600; letter-spacing: -.01em; }
  .mapcard .maphead .seg { flex: none; }
  .mapcard .maphead .seg button:disabled { opacity: .45; cursor: default; }
  .mapcard .maphead .seg button:disabled:hover { background: var(--surface); }
  .mapcard svg.i { width: 20px; height: 20px; stroke-width: 1.7; display: block; }
  .mapbox { container: map / inline-size; min-width: 0; border-top: 1px solid var(--line); border-radius: 0 0 19px 19px; background: var(--bg); }
  .mapcard .canvas { position: relative; isolation: isolate; padding: 24px 28px 20px; }
  .mapcard svg.links { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 1; pointer-events: none; overflow: visible; }
  .mapcard .lk path { fill: none; stroke: var(--c); stroke-width: 2; stroke-linecap: round; opacity: .7; }
  .mapcard .lk.wlan path { stroke-dasharray: 5 6; }
  .mapcard .lk.unknown path { stroke-dasharray: .1 6; }
  .mapcard .lk { transition: opacity .15s; }
  .mapcard .lk path.flow { display: none; }
  /* the way from the internet to what is pointed at */
  .mapcard .canvas[data-lit] .lk:not([data-lit]) { opacity: .3; }
  .mapcard .lk[data-lit] path { opacity: 1; stroke-width: 3; }
  .mapcard .lk[data-lit] path.flow { display: block; stroke-width: 7; stroke-dasharray: .1 34; animation: mapflow 1.5s linear infinite; }
  @keyframes mapflow { to { stroke-dashoffset: -34; } }
  .mapcard .lk circle { fill: var(--surface); stroke: var(--c); stroke-width: 2; }
  .mapcard span.disc { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; flex: none; background: var(--accent-soft); color: var(--accent); }
  .mapcard span.disc svg.i { width: 24px; height: 24px; }

  /* first layer: the internet, a strip with the course of its rates */
  .mapcard .inet { position: relative; display: grid; grid-template-columns: auto minmax(80px, 1fr) auto; align-items: center; gap: 24px; width: 100%; min-height: 72px; padding: 12px 22px 12px 18px; border-radius: 16px; text-align: left; background: var(--surface); border: 1px solid var(--line); box-shadow: var(--lift); }
  .mapcard button.inet:hover { border-color: var(--input-line); }
  .mapcard .inet .id { display: flex; align-items: center; gap: 14px; }
  .mapcard .inet b { display: block; font-size: 16px; font-weight: 600; line-height: 1.3; }
  .mapcard .inet small, .mapcard .hh small { display: block; font-size: 12.5px; color: var(--muted); }
  .mapcard .inet.down .disc { background: var(--bad-soft); color: var(--bad); }
  .mapcard .inet.down small { color: var(--bad); }
  .mapcard .graph { display: block; height: 46px; min-width: 0; }
  .mapcard .graph svg { display: block; width: 100%; height: 100%; overflow: visible; }
  .mapcard .graph .dn, .mapcard .graph .up { fill: none; stroke: var(--accent); stroke-width: 1.8; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
  .mapcard .graph .up { stroke: var(--muted); stroke-width: 1.5; stroke-dasharray: 1.5 3; }
  .mapcard .rates { grid-column: 3; display: grid; grid-template-columns: auto auto; gap: 0 10px; font-size: 15px; line-height: 1.45; font-variant-numeric: tabular-nums; }
  .mapcard .rates span:nth-child(odd) { color: var(--muted); font-size: 12.5px; line-height: 1.75; }
  .mapcard .rates span:nth-child(even) { text-align: right; font-weight: 600; white-space: nowrap; }
  .mapcard .rates em { font-style: normal; }
  .mapcard .rates i { display: inline-block; width: 12px; margin-right: 7px; vertical-align: middle; border-top: 2px solid var(--accent); }
  .mapcard .rates i.up { border-top: 2px dotted var(--muted); }

  /* second and third layer: the box and the repeaters */
  .mapcard .hub { position: relative; min-width: 0; border-radius: 20px; background: color-mix(in srgb, var(--surface) 62%, var(--bg)); border: 1px solid var(--line); }
  .mapcard .hub.root { margin-top: 44px; box-shadow: var(--lift); }
  .mapcard .hub.lost { border-style: dashed; border-color: var(--input-line); }
  .mapcard .hh { display: flex; align-items: center; gap: 14px; padding: 14px 22px 14px 18px; border-radius: 19px 19px 0 0; background: var(--surface); border-bottom: 1px solid var(--line); }
  .mapcard .hh h3 { margin: 0; font-size: 16px; line-height: 1.3; font-weight: 600; overflow-wrap: anywhere; }
  .mapcard .ht { flex: 1; min-width: 0; }
  .mapcard .sum { flex: none; text-align: right; font-size: 12.5px; color: var(--muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .mapcard .sum b { display: block; font-size: 22px; line-height: 1.1; font-weight: 600; color: var(--text); }
  .mapcard .root > .hh { padding-top: 18px; padding-bottom: 18px; background: var(--deep); border-color: var(--deep); color: var(--on-deep); }
  .mapcard .root > .hh h3 { font-size: 21px; letter-spacing: -.01em; }
  .mapcard .root > .hh small, .mapcard .root > .hh .sum { color: color-mix(in srgb, var(--on-deep) 76%, transparent); }
  .mapcard .root > .hh .sum b { color: var(--on-deep); font-size: 26px; }
  .mapcard .root > .hh .disc { background: color-mix(in srgb, var(--on-deep) 13%, transparent); color: var(--on-deep); }
  .mapcard .reps { display: flex; flex-wrap: wrap; gap: 60px 20px; margin-top: 60px; align-items: flex-start; }
  .mapcard .inet + .reps { margin-top: 24px; }
  .mapcard .reps .hub { flex: var(--n) 1 min(100%, var(--w)); }
  .mapcard .via { position: absolute; left: 58px; right: 8px; top: -37px; font-size: 12.5px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mapcard .via b { font-weight: 600; color: var(--c); }
  .mapcard .hubnote { margin: 0; padding: 14px 20px; font-size: 13px; color: var(--muted); }
  .mapcard .run + .hubnote { padding-top: 0; }

  /* the devices: a band per kind of link, the tiles hang on it like beads */
  .mapcard .run { display: grid; grid-template-columns: repeat(auto-fill, minmax(204px, 1fr)); gap: 10px 18px; padding: 18px 18px 20px; }
  .mapcard .grp { display: contents; }
  .mapcard .grp > * { position: relative; }
  .mapcard .plate, .mapcard .nd { min-width: 0; min-height: 58px; border-radius: 12px; }
  .mapcard .plate { display: grid; grid-template-columns: auto 1fr auto auto; align-items: center; gap: 0 10px; width: 100%; padding: 8px 12px 9px; border: 0; text-align: left; color: var(--c); background: color-mix(in srgb, var(--c) 13%, var(--surface)); }
  .mapcard button.plate:hover { background: color-mix(in srgb, var(--c) 19%, var(--surface)); }
  .mapcard .chev { display: grid; flex: none; opacity: .75; transition: transform .15s; }
  .mapcard .chev svg.i { width: 16px; height: 16px; }
  .mapcard .plate[aria-expanded="false"] .chev { transform: rotate(-90deg); }
  .mapcard .pt { min-width: 0; }
  .mapcard .plate b { display: block; font-size: 14px; font-weight: 600; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mapcard .plate small { display: block; font-size: 12px; color: color-mix(in srgb, var(--c) 62%, var(--text)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mapcard .plate .n { font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .mapcard .plate .load { position: absolute; left: 12px; right: 12px; bottom: 4px; height: 3px; border-radius: 2px; background: color-mix(in srgb, var(--c) 20%, transparent); }
  .mapcard .plate .load i { display: block; height: 100%; min-width: 3px; border-radius: 2px; background: var(--c); }
  .mapcard .plate.busy small { color: var(--warn); font-weight: 600; }
  .mapcard .plate.busy .load i { background: var(--warn); }
  /* the band: half pieces left and right of each tile, so it visibly goes on at the end of a row */
  .mapcard .grp > *::before, .mapcard .grp > *::after { content: ""; position: absolute; top: calc(50% - 1px); width: 10px; height: 2px; background: var(--c); opacity: .6; }
  .mapcard .grp > *::before { right: 100%; }
  .mapcard .grp > *::after { left: 100%; }
  .mapcard .grp > .plate::before, .mapcard .grp > :last-child::after { display: none; }
  /* the button of a long line follows the last tile, shown or not: the band ends at that tile */
  .mapcard .grp > :has(+ .showmore)::after { display: none; }
  .mapcard .grp.wl > *::before, .mapcard .grp.wl > *::after { background: linear-gradient(90deg, var(--c) 60%, transparent 0) 0 0 / 5px 2px; }
  .mapcard .grp.no > *::before, .mapcard .grp.no > *::after { background: linear-gradient(90deg, var(--c) 40%, transparent 0) 0 0 / 5px 2px; }

  .mapcard .grp > [data-lit]::before, .mapcard .grp > [data-lit=""]::after { height: 4px; top: calc(50% - 2px); opacity: 1; background-size: 5px 4px; }

  .mapcard .nd { display: flex; align-items: center; gap: 11px; width: 100%; padding: 7px 10px 7px 11px; text-align: left; background: var(--surface); border: 1px solid var(--line); transition: border-color .12s, box-shadow .12s; }
  .mapcard .nd.off { --c: var(--muted); }
  .mapcard .nd .ki { position: relative; flex: none; color: var(--c); }
  .mapcard .nd .ki svg.i { width: 24px; height: 24px; stroke-width: 1.6; }
  .mapcard .nd .tx { min-width: 0; flex: 1; }
  .mapcard .nd .nm { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; font-size: 13.5px; font-weight: 500; line-height: 1.3; }
  .mapcard .nd .sb { display: flex; align-items: center; gap: 7px; font-size: 12px; line-height: 1.4; color: var(--muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .mapcard .nd .stx { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .mapcard .nd:hover { border-color: var(--c); box-shadow: var(--lift); }
  .mapcard .sig { display: inline-flex; gap: 2px; align-items: flex-end; height: 11px; flex: none; }
  .mapcard .sig i { width: 3px; height: 4px; border-radius: 1px; background: color-mix(in srgb, var(--muted) 30%, transparent); }
  .mapcard .sig i:nth-child(2) { height: 6px; }
  .mapcard .sig i:nth-child(3) { height: 8.5px; }
  .mapcard .sig i:nth-child(4) { height: 11px; }
  .mapcard .sig i.on { background: var(--muted); }
  .mapcard .nd.weak { background: var(--warn-soft); border-color: var(--warn-line); }
  .mapcard .nd.weak .sb { color: var(--warn); }
  .mapcard .nd.weak .sig i.on { background: var(--warn); }
  .mapcard .nd.blk { border-color: var(--bad-line); }
  .mapcard .nd.blk .sb { color: var(--bad); }
  .mapcard .nd.blk:not(.weak) { background: var(--bad-soft); }
  .mapcard .nd.weak:hover { border-color: var(--warn); }
  .mapcard .nd.blk:hover { border-color: var(--bad); }
  .mapcard .ban { position: absolute; right: -6px; bottom: -5px; width: 15px; height: 15px; border-radius: 50%; background: linear-gradient(45deg, transparent calc(50% - 1px), var(--surface) 0 calc(50% + 1px), transparent 0) center / 9px 9px no-repeat, var(--bad); box-shadow: 0 0 0 2px var(--bad-soft); }
  .mapcard .nd.weak .ban { box-shadow: 0 0 0 2px var(--warn-soft); }
  .mapcard .nd.hl { border-color: var(--focus); box-shadow: 0 0 0 3px color-mix(in srgb, var(--focus) 45%, transparent); }

  /* a long line is only cut on the phone */
  .mapcard .showmore { display: none; align-items: center; width: 100%; min-height: 44px; padding: 0 12px 0 47px; border: 0; border-radius: 10px; background: none; text-align: left; font-size: 13px; font-weight: 500; color: var(--c); }

  /* compact: one line per device */
  .mapcard .dense .run { grid-template-columns: repeat(auto-fill, minmax(184px, 1fr)); gap: 6px 14px; padding: 14px 14px 16px; }
  .mapcard .dense .grp > *::before, .mapcard .dense .grp > *::after { width: 8px; }
  .mapcard .dense .run .nd, .mapcard .dense .plate { min-height: 36px; padding-top: 3px; padding-bottom: 3px; border-radius: 9px; }
  .mapcard .dense .run .nd { gap: 8px; padding-left: 9px; }
  .mapcard .dense .run .nd .ki svg.i { width: 19px; height: 19px; }
  .mapcard .dense .run .nd .tx { display: flex; align-items: center; gap: 8px; }
  .mapcard .dense .run .nd .nm { flex: 1; font-size: 12.5px; line-height: 1.2; }
  .mapcard .dense .run .nd .stx { display: none; }
  .mapcard .dense .plate { gap: 0 7px; padding-left: 10px; padding-right: 10px; }
  .mapcard .dense .plate small { display: none; }
  .mapcard .dense .plate .n { font-size: 15px; }
  .mapcard .dense .plate .load { bottom: 2px; }
  .mapcard .dense .hh { padding-top: 10px; padding-bottom: 10px; }
  .mapcard .dense .root > .hh { padding-top: 12px; padding-bottom: 12px; }
  @media (pointer: coarse) { .mapcard .dense .run .nd, .mapcard .dense button.plate, .mapcard .maphead .seg button { min-height: 44px; } }

  /* the offline devices, folded away below the map */
  .mapcard .drawer { margin-top: 24px; border: 1px solid var(--line); border-radius: 16px; background: color-mix(in srgb, var(--surface) 45%, var(--bg)); }
  .mapcard .dhead { display: flex; align-items: center; gap: 14px; width: 100%; min-height: 60px; padding: 10px 20px 10px 18px; border: 0; border-radius: 15px; background: none; text-align: left; color: var(--text); }
  .mapcard .dhead:disabled { cursor: default; }
  .mapcard .dhead .disc { width: 40px; height: 40px; background: color-mix(in srgb, var(--muted) 14%, transparent); color: var(--muted); }
  .mapcard .dhead .disc svg.i { width: 21px; height: 21px; }
  .mapcard .dt { flex: 1; min-width: 0; }
  .mapcard .dt b { display: block; font-size: 15px; font-weight: 600; }
  .mapcard .dt small { display: block; font-size: 12.5px; color: var(--muted); }
  .mapcard .dhead > svg.i { flex: none; color: var(--muted); transition: transform .15s; }
  .mapcard .dhead:disabled > svg.i { visibility: hidden; }
  .mapcard .dhead[aria-expanded="true"] > svg.i { transform: rotate(180deg); }
  .mapcard .drawer .in { padding: 0 18px 18px; }
  .mapcard .drawer h3 { margin: 12px 0 6px; font-size: 13px; font-weight: 600; }
  .mapcard .drawer h3 span { font-weight: 400; color: var(--muted); }
  .mapcard .offs { display: grid; grid-template-columns: repeat(auto-fill, minmax(212px, 1fr)); gap: 2px 14px; }
  .mapcard .drawer .nd { min-height: 44px; padding: 4px 8px; border-color: transparent; background: none; }
  .mapcard .drawer .nd.blk { background: var(--bad-soft); }
  .mapcard .drawer .nd:hover { border-color: var(--input-line); background: var(--surface); }
  .mapcard .drawer .nd.hl { border-color: var(--focus); }
  .mapcard .drawer .nd .ki svg.i { width: 20px; height: 20px; }
  .mapcard .drawer .nd .nm { font-size: 13px; font-weight: 400; }
  /* a block and what else there is to say must not be cut off */
  .mapcard .nd.blk .sb, .mapcard .drawer .nd .sb { white-space: normal; }

  .mapcard .legend { display: flex; flex-wrap: wrap; gap: 6px 22px; margin-top: 20px; font-size: 12.5px; color: var(--muted); }
  .mapcard .legend span { display: inline-flex; align-items: center; gap: 8px; }
  .mapcard .legend i { flex: none; width: 22px; border-top: 2px solid var(--c); }
  .mapcard .legend i.wl { border-top-style: dashed; }
  .mapcard .legend i.no { border-top-style: dotted; }
  .mapcard .legend i.weak, .mapcard .legend i.blk { width: 14px; height: 14px; border: 1px solid var(--warn-line); border-radius: 4px; background: var(--warn-soft); }
  .mapcard .legend i.blk { border-color: var(--bad-line); background: var(--bad-soft); }

  /* a narrow map: the trunk runs down the left, the devices are the stops on their line */
  @container map (max-width: 640px) {
    .mapcard .canvas { padding: 14px 10px 16px 26px; }
    .mapcard .inet { grid-template-columns: 1fr auto; gap: 8px 12px; padding: 12px 14px; }
    .mapcard .graph { grid-column: 1 / -1; grid-row: 2; height: 34px; }
    .mapcard .rates { grid-column: 2; font-size: 14px; }
    .mapcard .rates em { display: none; }
    .mapcard .hub.root { margin-top: 30px; }
    .mapcard .hh, .mapcard .root > .hh { padding: 13px 14px; gap: 12px; }
    .mapcard .root > .hh h3 { font-size: 18px; }
    .mapcard .reps { gap: 20px; margin-top: 20px; }
    .mapcard .reps .hub { flex: 1 1 100%; }
    .mapcard .via { position: static; display: block; white-space: normal; }
    .mapcard .run { grid-template-columns: minmax(0, 1fr); gap: 0; padding: 12px 12px 14px; }
    .mapcard .grp { display: block; }
    .mapcard .grp + .grp { margin-top: 14px; }
    .mapcard .plate { min-height: 52px; padding-left: 14px; }
    .mapcard .run .nd { --s: color-mix(in srgb, var(--surface) 62%, var(--bg)); min-height: 50px; padding: 4px 10px 4px 12px; border-color: transparent; border-radius: 10px; background: var(--s); }
    .mapcard .run .nd.weak { --s: var(--warn-soft); }
    .mapcard .run .nd.blk:not(.weak) { --s: var(--bad-soft); }
    .mapcard .run .nd.hl { border-color: var(--focus); }
    .mapcard .run .nd .ki { display: grid; place-items: center; width: 24px; padding: 1px 0; border-radius: 8px; background: var(--s); z-index: 1; }
    .mapcard .run .nd .ki svg.i { width: 22px; height: 22px; }
    .mapcard .grp > *::before, .mapcard .dense .grp > *::before { top: -1px; left: 23px; right: auto; width: 2px; height: calc(100% + 2px); }
    .mapcard .grp > *::after { display: none; }
    .mapcard .grp > [data-lit]::before, .mapcard .grp > [data-lit]::after { top: -1px; left: 22px; width: 4px; height: calc(100% + 2px); }
    /* down to the device, not past it: the piece above it lies on the trunk */
    .mapcard .grp > [data-lit="end"]::before { left: 23px; width: 2px; height: calc(100% + 2px); opacity: .6; }
    .mapcard .grp > [data-lit="end"]::after { display: block; height: 50%; }
    .mapcard .grp.wl > *::before, .mapcard .grp.wl > *::after { background: linear-gradient(var(--c) 60%, transparent 0) 0 0 / 100% 6px; }
    .mapcard .grp.no > *::before, .mapcard .grp.no > *::after { background: linear-gradient(var(--c) 35%, transparent 0) 0 0 / 100% 6px; }
    .mapcard .grp > .nd:last-child::before, .mapcard .grp > .showmore::before { height: 50%; }
    /* only on the phone is the button there for the trunk to run on to */
    @container app not (max-width: 600px) {
      .mapcard .grp > .nd:has(+ .showmore)::before { height: 50%; }
    }
    .mapcard .dense .plate { min-height: 44px; padding-left: 14px; }
    .mapcard .dense .run { grid-template-columns: minmax(0, 1fr); gap: 0; padding: 12px 12px 14px; }
    .mapcard .dense .run .nd { min-height: 44px; padding-left: 12px; }
    .mapcard .dense .run .nd .ki svg.i { width: 19px; height: 19px; }
    .mapcard .dhead { padding: 10px 14px; }
    .mapcard .drawer .in { padding: 0 8px 12px; }
    .mapcard .drawer h3 { margin-left: 8px; }
    .mapcard .offs { grid-template-columns: minmax(0, 1fr); }
  }
  @container app (max-width: 600px) {
    .mapcard .maphead { padding: 14px; }
    .mapcard .maphead .seg { grid-auto-flow: column; width: auto; }
    .mapcard .maphead .seg button { min-height: 44px; border-top: 0; text-align: center; }
    .mapcard .maphead .seg button + button { border-left: 0; }
    .mapcard .nd.surplus { display: none; }
    .mapcard .grp > .showmore { display: flex; }
  }
  @media (prefers-reduced-motion: reduce) { .mapcard .nd, .mapcard .chev, .mapcard .dhead > svg.i, .mapcard .lk { transition: none; } .mapcard .lk[data-lit] path.flow { display: none; } }

  /* the orbit: a stage from edge to edge, below it the drawer and the legend */
  .mapcard .canvas.orbit { padding: 0 0 20px; }
  .mapcard .canvas.orbit > .drawer, .mapcard .canvas.orbit > .legend { margin-left: 28px; margin-right: 28px; }
  .mapcard :is(.stage, .sky) {
    --sky-1: light-dark(color-mix(in srgb, var(--surface) 55%, var(--bg)), color-mix(in srgb, var(--accent) 4%, color-mix(in srgb, var(--surface) 80%, var(--bg))));
    --sky-2: light-dark(color-mix(in srgb, var(--input-line) 27%, var(--bg)), color-mix(in srgb, #000 10%, var(--bg)));
    --disk-1: light-dark(var(--surface), color-mix(in srgb, var(--accent) 7%, var(--surface)));
    --disk-2: light-dark(color-mix(in srgb, var(--surface) 20%, var(--bg)), color-mix(in srgb, var(--accent) 3%, color-mix(in srgb, var(--surface) 60%, var(--bg))));
    --disk-edge: light-dark(color-mix(in srgb, var(--input-line) 40%, var(--line)), color-mix(in srgb, var(--accent) 10%, var(--line)));
    --disk-shadow: light-dark(#31475f, #000);
    --disk-shadow-o: .2;
    --ring: light-dark(color-mix(in srgb, var(--input-line) 45%, var(--line)), color-mix(in srgb, var(--accent) 5%, var(--line)));
    --core-1: light-dark(var(--surface), color-mix(in srgb, var(--accent) 22%, var(--surface)));
    --core-2: light-dark(color-mix(in srgb, var(--accent) 11%, var(--surface)), color-mix(in srgb, var(--accent) 8%, var(--bg)));
    --halo-o: .2;
    --tint: .14;
    --node: light-dark(var(--surface), color-mix(in srgb, var(--accent) 3%, var(--surface)));
    --node-shadow: light-dark(rgb(28 48 72 / 20%), rgb(0 0 0 / 50%));
    position: relative; overflow: clip; background: radial-gradient(120% 130% at 50% 0, var(--sky-1), var(--sky-2)); border-bottom: 1px solid var(--line);
  }
  .mapcard #orbit { display: block; width: 100%; height: 100%; cursor: grab; user-select: none; -webkit-user-select: none; touch-action: pan-y; }
  .mapcard #orbit.zoomed { touch-action: none; }
  .mapcard #orbit[data-drag] { cursor: grabbing; }
  .mapcard :is(#orbit, #pmap) text { fill: var(--text); font-family: inherit; }
  .mapcard :is(#orbit, #pmap) :focus-visible { outline: none; }
  .mapcard .fr { fill: none; stroke: var(--focus); stroke-width: 3; opacity: 0; }
  .mapcard :is(#orbit, #pmap) :focus-visible > .fr, .mapcard :is(#orbit, #pmap) :focus-visible > .in > .fr, .mapcard .nd.hl > .fr { opacity: 1; }
  .mapcard .disk { stroke: var(--disk-edge); stroke-width: 1; }
  .mapcard .orb { fill: none; stroke: var(--ring); stroke-width: 1; }
  .mapcard .rim { fill: none; }
  .mapcard .arc { fill: none; stroke: var(--c); stroke-width: 3; stroke-linecap: round; opacity: .75; }
  .mapcard #orbit .sect { font-size: 12.5px; font-weight: 600; fill: var(--c); text-anchor: middle; }
  .mapcard #orbit .sect tspan { fill: var(--muted); font-weight: 400; }
  .mapcard .spoke { stroke: var(--c); stroke-width: 1.2; stroke-opacity: .19; }
  .mapcard .tk path { fill: none; stroke: var(--c); stroke-linecap: round; }
  .mapcard .tk .under { stroke-width: 9; opacity: .13; }
  .mapcard .tk .line { stroke-width: 2.5; opacity: .8; }
  .mapcard .tk.wlan .line { stroke-width: 3; stroke-dasharray: 1 7; }
  .mapcard .tk.unknown .line { stroke-width: 3; stroke-dasharray: .1 12; }
  .mapcard .tk .pulse { stroke-width: 5.5; stroke-dasharray: .1 119.9; animation: orbitpulse 3.4s linear infinite; }
  .mapcard .tk:is(.unknown, .cut) .pulse, .mapcard .lk.cut[data-lit] path.flow { display: none; }
  .mapcard .live path { fill: none; stroke: var(--c); stroke-width: 3; stroke-linecap: round; }
  .mapcard .live path.flow { stroke: var(--node); stroke-width: 2; stroke-dasharray: 4 26; animation: orbitflow .9s linear infinite; }
  @keyframes orbitpulse { to { stroke-dashoffset: -120; } }
  @keyframes orbitflow { to { stroke-dashoffset: -30; } }

  .mapcard .gl { fill: none; stroke: var(--gc, var(--accent)); stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  .mapcard :is(#orbit, #pmap) .nd { --gc: var(--c); cursor: pointer; }
  .mapcard :is(#orbit, #pmap) .nd.weak { --c: var(--warn) !important; }
  .mapcard :is(#orbit, #pmap) .nd.blk { --c: var(--bad) !important; }
  .mapcard .hit { fill: transparent; }
  .mapcard :is(#orbit, #pmap) .nd .disc { fill: var(--node); stroke: color-mix(in srgb, var(--c) 28%, var(--node)); stroke-width: 2.5; filter: drop-shadow(0 2px 3px var(--node-shadow)); }
  .mapcard :is(#orbit, #pmap) .nd.lan .disc { stroke: color-mix(in srgb, var(--c) 72%, var(--node)); stroke-width: 2; }
  .mapcard .nd .fill { fill: color-mix(in srgb, var(--c) 9%, transparent); }
  .mapcard .nd.weak .fill { fill: var(--warn-soft); }
  .mapcard .nd.blk .fill { fill: var(--bad-soft); }
  .mapcard .seg4 { fill: none; stroke: var(--c); stroke-width: 2.5; stroke-linecap: round; }
  .mapcard .mark circle { fill: var(--c); stroke: var(--disk-1); stroke-width: 2; }
  .mapcard .mark path { fill: none; stroke: var(--node); stroke-width: 1.8; stroke-linecap: round; }
  .mapcard .nd .body { transition: transform .16s; }
  .mapcard .nd:hover .body, .mapcard .nd[data-lit] .body { transform: scale(1.12); }
  .mapcard .lb { font-size: 12px; font-weight: 500; text-anchor: middle; paint-order: stroke; stroke: var(--disk-1); stroke-width: 3px; stroke-linejoin: round; }
  .mapcard #orbit .ex { font-size: 11.5px; font-weight: 600; fill: var(--c); }
  .mapcard #orbit .ex.calm { font-weight: 400; fill: var(--muted); }

  .mapcard .core { stroke: var(--accent); stroke-width: 1.6; }
  .mapcard .g-track, .mapcard .g-val { fill: none; stroke: var(--ring); stroke-width: 4; stroke-linecap: round; }
  .mapcard .g-val { stroke: var(--c); }
  .mapcard .hb .cn { font-size: 12.5px; font-weight: 600; text-anchor: middle; }
  .mapcard #orbit .hb .cs { font-size: 11px; fill: var(--muted); text-anchor: middle; }
  .mapcard g.net { display: inline; }
  .mapcard g.net[role="button"] { cursor: pointer; }
  .mapcard .capsule { fill: var(--node); stroke: var(--disk-edge); filter: drop-shadow(0 6px 12px var(--node-shadow)); }
  .mapcard g.net[role="button"]:hover .capsule { stroke: var(--accent); }
  .mapcard .net .st { fill: var(--ok); stroke: var(--node); stroke-width: 2; }
  .mapcard .net .st.bad { fill: var(--bad); }
  .mapcard .net .ti { font-size: 13px; font-weight: 600; }
  .mapcard .net .ra { font-size: 12px; font-variant-numeric: tabular-nums; }
  .mapcard #orbit .net .ra tspan { fill: var(--muted); }
  .mapcard #orbit .net .ra.bad { fill: var(--bad); }
  .mapcard .net .sa { fill: var(--accent); opacity: .13; }
  .mapcard .net .sl { fill: none; stroke: var(--accent); stroke-width: 1.6; stroke-linejoin: round; }

  /* the orbit of a phone: the access points as tabs, one circle without names, below it the list */
  .mapcard .sky { border-bottom: 0; padding: 12px 12px 6px; }
  .mapcard .plines { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .mapcard .pnet { position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: 2px 10px; width: 100%; min-height: 50px; padding: 6px 14px; border: 1px solid var(--disk-edge); border-radius: 14px; background: var(--node); color: var(--accent); box-shadow: 0 4px 12px -4px var(--node-shadow); text-align: left; }
  .mapcard .pnet b { margin-right: auto; font-weight: 600; color: var(--text); }
  .mapcard .pnet span { font-size: 13px; color: var(--text); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .mapcard .pnet span i { font-style: normal; color: var(--muted); }
  .mapcard .pnet span.bad { color: var(--bad); }
  .mapcard .otabs { position: relative; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(98px, 1fr); gap: 6px; margin-top: 34px; overflow-x: auto; scrollbar-width: none; }
  .mapcard .otabs button { display: flex; flex-direction: column; align-items: center; gap: 5px; min-width: 0; padding: 4px 2px 8px; border: 0; border-radius: 12px; background: none; font-size: 12.5px; line-height: 1.25; color: var(--muted); }
  .mapcard .otabs button:focus-visible { outline-offset: -3px; }
  .mapcard .otabs i { display: grid; place-items: center; width: 46px; height: 46px; border: 1.5px solid var(--disk-edge); border-radius: 50%; background: var(--node); }
  .mapcard .otabs span { max-width: 100%; text-align: center; overflow-wrap: anywhere; }
  .mapcard .otabs [aria-selected="true"] { color: var(--text); font-weight: 600; }
  .mapcard .otabs [aria-selected="true"] i { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 16%, transparent); }
  .mapcard #pmap { position: relative; display: block; width: 100%; margin: 26px auto 0; overflow: visible; }
  .mapcard #pmap .hb:focus { outline: none; }
  .mapcard #pmap .nd { cursor: pointer; }
  .mapcard #pmap .cm { font-size: 15px; font-weight: 600; text-anchor: middle; }
  .mapcard .sky .dim { opacity: .12; }
  .mapcard .cap { margin: 6px 0 8px; text-align: center; font-size: 12.5px; color: var(--muted); }
  .mapcard .olist { padding: 4px 8px 12px; border-top: 1px solid var(--line); }
  .mapcard .olist h3 { margin: 12px 8px 4px; font-size: 13.5px; font-weight: 600; color: var(--c); }
  .mapcard .olist h3 span { font-weight: 400; color: var(--muted); }
  .mapcard .olist .nd { min-height: 48px; padding: 4px 8px; border-color: transparent; background: none; }
  .mapcard .olist .nd.weak { background: var(--warn-soft); }
  .mapcard .olist .nd.blk:not(.weak) { background: var(--bad-soft); }
  .mapcard .olist .nd.weak { --c: var(--warn); }
  .mapcard .olist .nd.blk { --c: var(--bad); }
  /* the kind of a device in the shape it has in the circle: square on the cable, dashed when it is offline */
  .mapcard .ophone .nd .ki, .mapcard .ophone ~ .drawer .nd .ki { display: grid; place-items: center; width: 34px; height: 34px; border: 1.5px solid color-mix(in srgb, var(--c) 45%, transparent); border-radius: 50%; background: color-mix(in srgb, var(--c) 12%, transparent); }
  .mapcard .ophone .nd.lan .ki, .mapcard .ophone ~ .drawer .nd.lan .ki { border-radius: 10px; }
  .mapcard .ophone ~ .drawer .nd .ki { border-style: dashed; background: none; }
  .mapcard .ophone .nd .ki svg.i, .mapcard .ophone ~ .drawer .nd .ki svg.i { width: 18px; height: 18px; }
  .mapcard .olist:empty { display: none; }
  .mapcard .olist .nd.hl { border-color: var(--focus); }
  .mapcard .olist .nd .nm { display: block; }
  .mapcard .olist .nd .sb { white-space: normal; }
  .mapcard .olist .none { margin: 0; padding: 20px 12px; text-align: center; color: var(--muted); }

  /* far away the names go and the symbols grow */
  .mapcard .far .lb { opacity: 0; pointer-events: none; }
  .mapcard .far .nd .body { transform: scale(1.32); }
  .mapcard .far .nd:hover .body, .mapcard .far .nd[data-lit] .body { transform: scale(1.5); }
  .mapcard .far .hb .in { transform: scale(1.4); }
  .mapcard #orbit.far .sect:not(.snug) { font-size: 20px; }

  /* what the filter leaves out, and what is not on the way pointed at */
  .mapcard .fade { transition: opacity .16s; }
  .mapcard .canvas:not([data-lit]) .stage .dim { opacity: .12; }
  .mapcard .canvas:not([data-lit]) .stage .dim:focus-visible { opacity: 1; }
  .mapcard .canvas[data-lit] .stage .fade:not([data-lit]) { opacity: .13; }
  .mapcard .canvas[data-lit] .stage .disks { opacity: .8; }
  .mapcard .canvas[data-lit] .stage .nd[data-lit] .lb { stroke-width: 8px; }
  .mapcard [data-intro] .nd { animation: orbitout .7s cubic-bezier(.2, .8, .2, 1) both; animation-delay: var(--d); }
  @keyframes orbitout { from { translate: var(--dx) var(--dy); opacity: 0; } }

  .mapcard .zoom { position: absolute; left: 16px; bottom: 16px; display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--input-line); border-radius: 11px; background: var(--surface); box-shadow: var(--lift); }
  .mapcard .zoom button { display: grid; place-items: center; width: 40px; height: 40px; }
  .mapcard .zoom button + button { border-top: 1px solid var(--line); }
  .mapcard .zoom button:hover { background: var(--soft); }
  .mapcard .zoom button:focus-visible { outline-offset: -4px; }
  @media (pointer: coarse) { .mapcard .zoom button { width: 44px; height: 44px; } }
  .mapcard .zhint { position: absolute; left: 50%; bottom: 20px; translate: -50% 0; padding: 8px 14px; border-radius: 18px; background: var(--text); color: var(--surface); font-size: 13px; white-space: nowrap; opacity: 0; transition: opacity .2s; pointer-events: none; }
  .mapcard .zhint[data-show] { opacity: .94; }
  .mapcard .legend svg { flex: none; width: 18px; height: 18px; fill: none; stroke-width: 2; stroke-linecap: round; }
  @container map (max-width: 640px) { .mapcard .canvas.orbit > .drawer, .mapcard .canvas.orbit > .legend { margin-left: 10px; margin-right: 10px; } .mapcard .canvas.orbit > .drawer { margin-top: 12px; } }
  @media (prefers-reduced-motion: reduce) {
    .mapcard .tk .pulse, .mapcard .live path.flow { display: none; }
    .mapcard [data-intro] .nd { animation: none; }
    .mapcard .fade, .mapcard .nd .body, .mapcard .zhint { transition: none; }
  }

  /* the short info: outside the card, over everything */
  .maptip { position: fixed; z-index: 15; pointer-events: none; width: max-content; min-width: 200px; max-width: min(300px, calc(100vw - 16px)); padding: 12px 15px; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); color: var(--text); box-shadow: 0 10px 30px var(--shadow-c); font-size: 12.5px; line-height: 1.4; }
  .maptip b { display: block; font-size: 14.5px; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
  .maptip div { display: grid; grid-template-columns: auto 1fr; gap: 4px 14px; margin-top: 8px; color: var(--muted); }
  .maptip .v { text-align: right; overflow-wrap: anywhere; color: var(--text); font-variant-numeric: tabular-nums; }
  .maptip .all { grid-column: 1 / -1; }
  .maptip .warn { color: var(--warn); }
  .maptip .bad { color: var(--bad); }
`;
