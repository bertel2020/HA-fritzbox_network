/* The look of the panel: the tokens and shapes of the other panels of the same author. */

export const PANEL_CSS = `
  :host {
    --bg: light-dark(#f4f6f9, #0f1216);
    --surface: light-dark(#fff, #1b1f24);
    --soft: light-dark(#f5f7f9, #22272e);
    --line: light-dark(#e1e5ea, #2d333b);
    --line-2: light-dark(#eef0f3, #262c33);
    --input-line: light-dark(#c3cbd5, #3a424c);
    --text: light-dark(#1b1f24, #e6e9ed);
    --muted: light-dark(#5b6270, #9aa4b1);
    --accent: light-dark(#0a6aa8, #5bb2ea);
    --accent-hover: light-dark(#07507f, #8ccaf2);
    --accent-soft: light-dark(#eaf3fa, #16324a);
    --on-accent: light-dark(#fff, #0b1a26);
    --focus: light-dark(#0a6aa8, #7db8e0);
    --up: light-dark(#7a4bc2, #b79af0);
    --sig-good: light-dark(#0ca30c, #3ccf5c);
    --sig-mid: light-dark(#e0a000, #fab219);
    --sig-weak: light-dark(#e2672f, #ec835a);
    --sig-bad: light-dark(#d03b3b, #f2706e);
    --ok: light-dark(#1e6b34, #7fd49a);
    --ok-soft: light-dark(#e6f4ea, #173a24);
    --warn: light-dark(#8a4b00, #f2c27a);
    --warn-soft: light-dark(#fff1de, #3a2a12);
    --bad: light-dark(#a1261b, #f2a29a);
    --bad-soft: light-dark(#fdecea, #3d1c19);
    --neutral-soft: light-dark(#eef1f4, #2a3038);
    --neutral-text: light-dark(#3a414c, #c5ccd5);
    --warn-line: light-dark(#f3d19e, #6b4a1c);
    --bad-line: light-dark(#f2b8b5, #6e2f2a);
    --code-bg: light-dark(#14181d, #0b0e11);
    --code-text: #d7dee6;
    --scale: 1;
    --radius: 16px;
    --gap: 12px; /* between cards and sections */
    /* buttons, fields and switches of a group share one corner; round chips and tags stay pills */
    --control-radius: 10px;
    --shadow-c: light-dark(rgb(16 24 40 / 14%), rgb(0 0 0 / 40%));
    --shadow: 0 1px 2px color-mix(in srgb, var(--shadow-c) 45%, transparent), 0 8px 24px -16px var(--shadow-c);
    --link: light-dark(#8e98a6, #6b7684);
    --fixed: var(--up);
    --fixed-soft: light-dark(#f0e9fb, #2c2342);
    --on-fixed: light-dark(#fff, #1d1233);
    --free: var(--neutral-soft);
    /* the DHCP range on the address map, and the marks on its tiles */
    --range: color-mix(in srgb, var(--accent) 11%, var(--surface));
    --range-line: color-mix(in srgb, var(--accent) 48%, var(--surface));
    --mark: light-dark(#b45309, #f5b04c);
    --on-mark: light-dark(#fff, #2a1a02);
    --note-mark: light-dark(#f0b429, #ffd166);
    --b1: light-dark(#0f8b8d, #5fd0d2);
    --b2: light-dark(#d9730d, #f5a560);
    --b3: light-dark(#c2417c, #f08cbb);
    --b4: light-dark(#4f8a10, #a5d96a);
    --b5: light-dark(#6b5b95, #b3a6d9);
  }
  * { box-sizing: border-box; }
  :host { display: block; min-height: 100%; background: var(--bg); color: var(--text); font: 14px/1.45 Roboto, "Noto Sans", system-ui, sans-serif; }
  .app { container: app / inline-size; min-height: 100%; }
  button, input, select { font: inherit; color: inherit; }
  button { cursor: pointer; background: none; border: 0; padding: 0; }
  :focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
  svg.i { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex: none; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

  /* header: logo and title on the left, the pages as pills and the gear of Manage on the right */
  .header { position: sticky; top: 0; z-index: 5; background: color-mix(in srgb, var(--surface) 92%, transparent); backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--line); display: flex; flex-wrap: wrap; align-items: center; gap: 0 24px;
    padding: 0 24px; }
  /* with the line below it as high as the header of Home Assistant, so that both lines meet */
  .brand { display: flex; align-items: center; gap: 12px; padding: 4px 0; min-height: calc(var(--header-height, 56px) - 1px); min-width: 0; flex: 1 1 auto; }
  .brand > div { min-width: 0; }
  /* HA's menu button is empty while the sidebar is docked; it must not leave its gap before the logo (the logo lines up with the content) */
  .brand ha-menu-button { flex: none; margin-right: -12px; }
  .menu { display: none; width: 40px; height: 40px; margin-left: -10px; place-items: center; border-radius: 50%; color: var(--text); }
  .menu:hover { background: var(--neutral-soft); }
  .logo { width: 36px; height: 36px; border-radius: 10px; object-fit: cover; flex: none; }
  .brand b { display: block; font-size: 18px; font-weight: 500; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .brand small { display: block; font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  nav { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; padding: 0; align-self: stretch; }
  nav button { display: inline-flex; align-items: center; gap: 8px; min-height: calc(var(--header-height, 56px) - 1px); padding: 0 14px; font-weight: 500; color: var(--muted); white-space: nowrap; border-bottom: 2px solid transparent; margin-bottom: -1px; transition: color .15s, border-color .15s; }
  nav button:hover { color: var(--text); }
  nav button[aria-selected="true"] { color: var(--accent-hover); border-bottom-color: var(--accent); }
  #nav .ni { position: relative; display: inline-grid; place-items: center; }
  #nav .ni svg.i { width: 16px; height: 16px; opacity: .85; }
  #nav .ni .dot, #nav .ni em { position: absolute; top: -4px; right: -4px; }
  #nav .ni .dot { width: 7px; height: 7px; box-shadow: 0 0 0 2px var(--surface); }
  #nav .ni em { top: -8px; right: -12px; min-width: 16px; height: 16px; padding: 0 4px; font-size: 10px; }
  /* the number reaches past the icon: the name of the tab makes room for it */
  #nav .ni:has(em) { margin-right: 6px; }
  nav em { font-style: normal; font-size: 11px; font-weight: 600; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 10px; display: inline-grid; place-items: center; background: var(--warn-soft); color: var(--warn); }
  .header-end { display: flex; align-items: center; gap: 6px; flex: none; }
  /* in one row the paddings of the last tab and of the search are spacing enough, without the gap of the header */
  @container app (min-width: 1181px) { .header-end { margin-left: -24px; } }
  .intlink { text-decoration: none; }
  .intlink[hidden] { display: none; }
  /* The settings: a sidebar with groups beside the page; on a narrow screen a list of the
     pages with what each is set to, then one page with the way back */
  .side { display: flex; flex-direction: column; gap: 14px; }
  .sidetabs { display: contents; }
  .sidegroup { display: flex; flex-direction: column; gap: 2px; }
  .sidegroup.side-panel { order: 1; }
  .sidegroup > span { padding: 4px 12px; font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
  .side button, .side .intout { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 40px; padding: 0 12px; border-radius: 10px; color: var(--neutral-text); text-align: left; text-decoration: none; }
  .side button:hover, .side .intout:hover { color: var(--text); background: var(--line); }
  .side button[aria-selected="true"] { color: var(--on-accent); background: var(--accent); font-weight: 500; }
  .side .sname { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .side .ssum, .side .go, .backlist { display: none; }
  .sidetabs + .sidegroup { margin-top: -2px; }
  .side .intout .t { flex: 1; }
  @container app (min-width: 700px) {
    .layout.manage { display: grid; grid-template-columns: 210px minmax(0, 1fr); gap: 24px; align-items: start; }
    /* stays in view beside a long page; below 1180 px the header has two rows */
    .side { position: sticky; top: 112px; max-height: calc(100vh - 128px); overflow-y: auto; }
    .sidegroup + .sidegroup, .sidetabs + .sidegroup { border-top: 1px solid var(--line); padding-top: 12px; }
  }
  @container app (min-width: 1181px) { .side { top: 72px; max-height: calc(100vh - 88px); } }
  @container app (max-width: 699.98px) {
    .layout.manage:not(.index) .side { display: none; }
    .layout.manage.index .content { display: none; }
    .backlist { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; margin-top: -8px; color: var(--accent); }
    .sidegroup { gap: 0; background: var(--surface); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
    .sidegroup > span { padding: 10px 14px 4px; }
    .side button, .side .intout { min-height: 56px; padding: 6px 14px; border-radius: 0; color: var(--text); border-top: 1px solid var(--line-2); }
    .side button[aria-selected="true"] { color: var(--text); background: none; font-weight: 400; }
    .sidetabs + .sidegroup { margin-top: 0; }
    .side .ssum { display: block; font-size: 13px; color: var(--muted); }
    .side .go { display: flex; color: var(--muted); }
  }
  .ptitle h1 { margin: 0; font-size: 20px; font-weight: 500; }
  .ptitle h1:focus:not(:focus-visible) { outline: none; }
  .ptitle p { margin: 4px 0 0; color: var(--muted); font-size: 13px; }
  .col > .ptitle, #migrate-view > .ptitle { margin-bottom: var(--gap); }
  .shead { display: flex; align-items: center; gap: 12px; padding-bottom: 12px; margin-bottom: 14px; border-bottom: 1px solid var(--line); }
  .shead .sign { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 11px; background: var(--accent-soft); color: var(--accent); flex: none; }
  .shead h2 { margin: 0; font-size: 16px; font-weight: 500; }
  .shead + .action { border-top: 0; padding-top: 0; }
  .brand small.subline { display: flex; align-items: center; flex-wrap: wrap; gap: 0 10px; }
  .subline #sub:empty { display: none; }
  .fresh { display: inline-flex; align-items: center; gap: 7px; color: var(--muted); font-size: 13px; white-space: nowrap; }
  .fresh .dot { width: 8px; height: 8px; box-shadow: 0 0 0 3px var(--ok-soft); }
  .fresh .dot.warn { box-shadow: 0 0 0 3px var(--warn-soft); }
  .fresh.stale { color: var(--warn); white-space: normal; }
  nav .dot { width: 7px; height: 7px; }
  /* six pages need about 1180 px next to the title and the link; below that they get a row of their own */
  @container app (max-width: 1180px) { nav { order: 3; flex: 1 1 100%; } nav button { min-height: 44px; } }
  @container app (max-width: 760px) { .menu { display: grid; } }
  @container app (max-width: 600px) { .header-end .managebtn { display: none; } }
  .aboutcols { display: grid; gap: 12px; }
  .aboutcols > section.card { margin: 0; }
  @container app (min-width: 860px) { .aboutcols { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .abouthead { display: flex; align-items: center; gap: 16px; }
  .abouthead img { flex: none; border-radius: 12px; }
  .abouthead h2 { margin: 0; }
  .abouthead p { margin: 4px 0 0; color: var(--muted); }
  .abouthead .source { display: inline-block; margin-top: 4px; color: var(--accent); }
  .aboutlinks a, .aboutlinks button { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 44px; padding: 0; text-align: left; color: var(--text); text-decoration: none; }
  .aboutlinks > a + a, .aboutlinks > a + button { border-top: 1px solid var(--line); }
  section.aboutlinks > a:not(.btn), section.aboutlinks > a:visited { color: var(--text); }
  .aboutlinks a:hover, section.aboutlinks > a:hover, .aboutlinks button:hover { color: var(--accent-hover); }
  .aboutlinks svg { flex: none; width: 18px; height: 18px; }
  .aboutlinks > p, .aboutgive > p { margin: 0 0 12px; color: var(--muted); }
  .aboutlinks > p { margin: 4px 0 0; font-size: 13px; }
  /* as wide as the widest of them, all of them alike */
  .gives { display: inline-flex; flex-direction: column; align-items: stretch; align-self: flex-start; gap: 10px; }
  .gives .btn { display: inline-flex; align-items: center; justify-content: flex-start; gap: 8px; min-width: 186px; min-height: 44px; padding: 4px 20px; border: 1px solid var(--input-line); white-space: nowrap; text-decoration: none; }
  .gives svg { width: 18px; height: 18px; }
  @container app (max-width: 600px) { .gives { display: flex; align-self: stretch; } .gives .btn { justify-content: center; } }
  .col > p.aboutfine { font-size: 12px; color: var(--muted); }
  .lookrow { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 24px; padding: 10px 0; border-top: 1px solid var(--line-2); }
  .shead + .lookrow { border-top: 0; padding-top: 0; }
  .lookrow > span { font-size: 13px; font-weight: 500; color: var(--muted); }
  .looks .seg { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); width: min(100%, 480px); }
  .looks .seg button { min-width: 0; white-space: normal; display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
  .looks .seg button[aria-checked="true"] .swatch { border: 1px solid var(--on-accent); }
  .looks .swatch { width: 12px; height: 12px; cursor: inherit; flex: none; }
  @container app (max-width: 520px) { .header-end { gap: 0; } .header { gap: 0 8px; flex-wrap: nowrap; } .brand { flex: 1 1 0; } .brand small.subline { white-space: nowrap; overflow: hidden; } .subline #sub { display: none; } .header-end .iconbtn { width: 40px; height: 44px; } }

  .callbar { padding: 12px 24px 0; }
  @container app (max-width: 600px) { .callbar { padding: 12px 16px 0; } }

  /* on a phone the pages are a bar at the bottom of the screen; it sits outside .app, which contains fixed boxes */
  #bnav { display: none; }
  /* narrow means the width of the panel, not of the window: Home Assistant's sidebar takes a share of it */
  :host([compact]) #nav { display: none; }
  :host([compact]) #bnav { display: flex; position: fixed; left: 0; right: 0; bottom: 0; z-index: 10; background: var(--surface); border-top: 1px solid var(--line);
    padding: 0 0 env(safe-area-inset-bottom); gap: 0; }
  /* an open page: its icon in a soft pill, its label below, and a line under the whole tab */
  :host([compact]) #bnav button { flex: 1 1 0; min-width: 0; flex-direction: column; justify-content: center; gap: 4px; min-height: 64px; padding: 6px 2px 4px; border-radius: 0; font-size: 12px; font-weight: 500; color: var(--muted); display: flex; align-items: center; background: none; border-bottom: 2px solid transparent; margin-bottom: 0; }
  :host([compact]) #bnav button[aria-selected="true"] { color: var(--accent-hover); border-bottom-color: var(--accent); font-weight: 600; }
  :host([compact]) #bnav .ni { position: relative; display: inline-grid; place-items: center; width: 56px; height: 32px; border-radius: 16px; transition: background .15s; }
  :host([compact]) #bnav button[aria-selected="true"] .ni { background: var(--accent-soft); }
  :host([compact]) #bnav .ni svg.i { width: 22px; height: 22px; }
  :host([compact]) #bnav .ni .dot, :host([compact]) #bnav .ni em { position: absolute; top: 2px; right: 10px; }
  :host([compact]) #bnav .ni em { top: -2px; right: 4px; min-width: 16px; height: 16px; padding: 0 4px; font-size: 10px; }
  /* six entries: the label follows the width of the phone, not the chosen size, so that it stays whole */
  :host([compact]) #bnav:has(> button:nth-child(6)) button { font-size: clamp(10px, 2.9vw, 12px); padding-left: 0; padding-right: 0; }
  /* "Einstellungen" is the longest word down there: its place is a little wider than the others */
  :host([compact]) #bnav button[data-tab="devices"] { flex-grow: 1.25; padding-left: 0; padding-right: 0; }
  :host([compact]) #bnav .nl { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  :host([compact]) main { padding-bottom: 96px !important; }

  main { padding: 12px 24px 64px; }
  @container app (max-width: 600px) { main { padding: 12px 16px 56px; } .header { padding-left: 16px; padding-right: 16px; } }

  /* shared bits */
  .chip { display: inline-flex; align-items: center; gap: 6px; min-height: 26px; padding: 0 11px; border-radius: 13px; background: var(--neutral-soft); color: var(--neutral-text); font-size: 12px; font-weight: 500; white-space: nowrap; }
  .chip.ok { background: var(--ok-soft); color: var(--ok); }
  .chip.warn { background: var(--warn-soft); color: var(--warn); }
  .chip.bad { background: var(--bad-soft); color: var(--bad); }
  .chip.info { background: var(--accent-soft); color: var(--accent-hover); }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--input-line); flex: none; }
  .dot.on { background: var(--ok); }
  .card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); box-shadow: var(--shadow); }
  .card + .card { margin-top: var(--gap); }
  h2 { font-size: 16px; font-weight: 500; margin: 0; }
  .label { font-size: 11px; font-weight: 500; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
  .muted { color: var(--muted); }
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 40px; padding: 0 18px; border-radius: var(--control-radius); font-weight: 500; white-space: nowrap; border: 1px solid var(--input-line); background: var(--surface); }
  .btn:hover { background: var(--soft); }
  .btn.p { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  /* a link inside a sentence takes the theme's link colour, not the browser's blue (unreadable on dark) */
  a:not([class]), a:not([class]):visited { color: var(--accent-hover); }
  a.btn { text-decoration: none; }
  a.btn:not(.p) { color: var(--text); }
  .btn.p:hover { background: var(--accent-hover); }
  .btn.d { color: var(--bad); border-color: transparent; background: none; }
  .btn.d:hover { background: var(--bad-soft); }
  .btn.dp { background: var(--bad); border-color: var(--bad); color: var(--surface); }
  .btn[disabled] { opacity: .55; cursor: default; }
  .btn.p[disabled] { opacity: 1; background: var(--soft); border-color: var(--line); color: var(--muted); }
  .bars { display: inline-flex; gap: 2px; align-items: flex-end; height: 14px; width: 20px; flex: none; }
  .bars i { width: 3px; background: var(--line); border-radius: 1px; }
  .bars i.on { background: var(--ok); }
  .bars.mid i.on { background: var(--warn); }
  .bars.low i.on { background: var(--bad); }

  /* network tab */
  .toolbar { padding: 16px; display: grid; gap: 12px; }
  /* search, sort, group and view on one row; narrower, the search keeps a row and the rest wraps below it */
  .tools { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .tools .search { flex: 1 1 200px; min-width: 0; }
  .tools > label:not(.search) { flex: 0 1 170px; min-width: 120px; }
  .tools .viewsw { flex: 0 0 auto; }
  .tools > label.nodesw { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; min-height: 44px; cursor: pointer; }
  @container app (max-width: 700px) {
    .tools .search { flex-basis: 100%; }
    .tools > label:not(.search) { flex: 1 1 110px; }
  }
  .search { position: relative; }
  .search svg { position: absolute; left: 12px; top: 12px; color: var(--muted); }
  .search kbd { position: absolute; right: 10px; top: 9px; font: 12px monospace; color: var(--muted); border: 1px solid var(--line); border-radius: 6px; padding: 1px 6px; }
  .search:focus-within kbd, .search input:not(:placeholder-shown) ~ kbd { display: none; }
  @container app (max-width: 700px) { .search kbd { display: none; } }
  input[type="search"], select { width: 100%; height: 42px; border-radius: var(--control-radius); border: 1px solid var(--input-line); background: var(--surface); padding: 0 12px; min-width: 0; }
  input[type="search"] { padding-left: 38px; }
  .seg.viewsw { display: flex; }
  .seg.viewsw button { flex: 1; justify-content: center; display: inline-flex; align-items: center; gap: 6px; }
  @container app (max-width: 600px) {
    .seg.viewsw button { border-top: 0; border-left: 0; }
    .seg.viewsw button:first-child { border-left: 0; }
  }
  .chips .shown { color: var(--muted); font-size: 12px; padding: 0 4px; }

  /* the filters: three fixed chips, the chosen other one, and "More". Wraps, never scrolls sideways. */
  .chipwrap { position: relative; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .fchip { flex: none; display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 12px; border-radius: 16px; border: 1px solid var(--line); color: var(--muted); font-weight: 500; white-space: nowrap; background: var(--surface); }
  .fchip b { font-weight: 600; font-size: 12px; }
  .fchip:hover { color: var(--text); background: var(--soft); }
  .fchip[aria-pressed="true"] { color: var(--accent-hover); border-color: var(--accent); background: var(--accent-soft); }
  .fchip.more[aria-expanded="true"] { border-color: var(--accent); }
  .fchip .x { margin-right: -4px; display: inline-grid; }
  @container app (max-width: 600px) {
    .chips { gap: 6px; }
    .fchip { padding: 0 9px; min-height: 44px; }
    .tlink { padding: 12px 0; margin: -8px 0; }
    .fchip.more > svg.i:first-child, .fchip.more b { display: none; }
    .maphead .aslist { display: none; }
  }
  .fmenu { position: absolute; z-index: 12; top: calc(100% + 6px); left: 0; width: 300px; max-width: 100%; max-height: 420px; overflow: auto; padding: 8px;
    background: var(--surface); border: 1px solid var(--line); border-radius: 14px; box-shadow: 0 10px 30px var(--shadow-c); }
  svg.i.fill { fill: currentColor; stroke: none; }
  .iconbtn { display: inline-grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; color: var(--muted); }
  .iconbtn svg.i { width: 24px; height: 24px; }
  .iconbtn:hover, .iconbtn[aria-expanded="true"], .iconbtn[aria-current="page"] { background: var(--accent-soft); color: var(--accent-hover); }
  .managebtn { position: relative; }
  .managebtn em { position: absolute; top: 2px; right: 0; font-style: normal; font-size: 10px; font-weight: 600; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; display: inline-grid; place-items: center; background: var(--warn-soft); color: var(--warn); box-shadow: 0 0 0 2px var(--surface); }
  /* outside the header, which holds fixed boxes inside itself because of its blur */
  .swatch { width: 14px; height: 14px; border-radius: 50%; border: 1px solid var(--muted); }
  .swatch.ocean { background: #0a6aa8; }
  .swatch.forest { background: #0f7a6b; }
  .swatch.graphite { background: #2f3a48; }
  .fmenu .label { display: block; padding: 8px 10px 4px; }
  .fmenu .fhint { display: block; padding: 0 10px 6px 40px; color: var(--muted); font-size: 12px; }
  .fmenu [role="menuitemradio"] { display: flex; width: 100%; align-items: center; gap: 10px; min-height: 40px; padding: 0 10px; border-radius: 8px; text-align: left; }
  .fmenu [role="menuitemradio"]:hover, .fmenu [role="menuitemradio"]:focus-visible { background: var(--soft); }
  .fmenu [role="menuitemradio"] .t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fmenu [role="menuitemradio"] b { font-size: 12px; color: var(--muted); font-weight: 600; }
  .fmenu [aria-checked="true"] { color: var(--accent-hover); background: var(--accent-soft); }
  .fmenu .ck { width: 18px; display: inline-grid; flex: none; }
  /* the columns of the device table: hangs from its button, whose width must not cap it */
  .colwrap { position: relative; flex: none; }
  #colbtn { min-height: 42px; padding: 0 14px; }
  #colbtn[aria-expanded="true"] { border-color: var(--accent); }
  #colmenu { width: 320px; max-width: none; max-height: min(500px, 75vh); }
  #colmenu ul { list-style: none; margin: 0; padding: 0; }
  #colmenu li { display: flex; align-items: center; border-radius: 8px; }
  #colmenu li:hover { background: var(--soft); }
  #colmenu label { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; min-height: 40px; cursor: pointer; }
  #colmenu label.colname { padding-left: 32px; }
  #colmenu label.colfixed { cursor: default; }
  #colmenu small { color: var(--muted); font-size: 12px; }
  #colmenu .grip { flex: none; width: 32px; min-height: 40px; display: inline-grid; place-items: center; color: var(--muted); cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  #colmenu li.dragging { background: var(--accent-soft); }
  #colmenu li.dragging .grip { cursor: grabbing; color: var(--accent-hover); }
  /* where the dragged column goes: a line between the rows, which stay where they are */
  #colmenu li.dropbefore { border-radius: 0; box-shadow: 0 -2px 0 var(--accent); }
  #colmenu li.dropafter { border-radius: 0; box-shadow: 0 2px 0 var(--accent); }
  #colmenu .iconbtn { flex: none; }
  #colmenu .iconbtn svg.i { width: 20px; height: 20px; }
  #colmenu .iconbtn[disabled] { opacity: .35; background: none; color: var(--muted); cursor: default; }
  #colmenu > .btn { width: 100%; margin-top: 8px; }
  .sheet-scrim { position: fixed; inset: 0; z-index: 11; background: transparent; }
  @container app (max-width: 600px) {
    .sheet-scrim { background: rgb(0 0 0 / 35%); }
    .fmenu { position: fixed; left: 0; right: 0; bottom: 0; top: auto; width: auto; max-width: none; max-height: 75vh; border-radius: 20px 20px 0 0; padding: 8px 12px 20px; }
    .fmenu::before { content: ""; display: block; width: 40px; height: 4px; border-radius: 2px; background: var(--input-line); margin: 4px auto 8px; }
    .fmenu [role="menuitemradio"] { min-height: 48px; }
    #colbtn { min-height: 44px; }
    #colmenu { width: auto; max-height: 75vh; }
    #colmenu label, #colmenu .grip, #colmenu > .btn { min-height: 44px; }
    #colmenu .grip, #colmenu .iconbtn { width: 44px; }
    #colmenu .iconbtn { height: 44px; }
    #colmenu label.colname { padding-left: 44px; }
    .app .mitem, .app .moremenu > summary, .app .back { min-height: 44px; }
  }
  /* the dialog stands beside the page, not in its container: the width of the window decides */
  @media (max-width: 600px) { #dlg-time, #dlg-field, #dlg-pw1, #dlg-pw2 { min-height: 44px; } }

  .ap { margin-top: var(--gap); overflow: hidden; }
  .ap-head { display: flex; align-items: center; gap: 12px; width: 100%; padding: 14px 16px; text-align: left; min-width: 0; }
  .ico { width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent-hover); flex: none; }
  .who { flex: 1; min-width: 0; }
  .who b { display: block; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .who small { display: block; font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ap-head .count { color: var(--muted); font-size: 12px; white-space: nowrap; }
  .ap-head .chev { color: var(--muted); transition: transform .15s; display: inline-grid; }
  .ap.closed .chev { transform: rotate(-90deg); }
  .ap.closed .ap-body { display: none; }
  .radios { display: flex; flex-wrap: wrap; gap: 8px; padding: 0 16px 12px; }
  .radio { flex: 1 1 150px; max-width: 260px; background: var(--soft); border-radius: 12px; padding: 8px 12px; min-width: 0; }
  .radio .top { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; }
  .radio .top b { font-weight: 500; }
  .meter { height: 6px; border-radius: 3px; background: var(--line); overflow: hidden; margin-top: 6px; }
  .meter i { display: block; height: 100%; background: var(--ok); }
  .meter i.busy { background: var(--warn); }
  .devrow { display: flex; align-items: stretch; border-top: 1px solid var(--line); }
  .devrow:hover { background: color-mix(in srgb, var(--soft) 60%, transparent); }
  .dev { display: flex; align-items: center; gap: 12px; flex: 1; padding: 10px 16px; text-align: left; min-width: 0; min-height: 56px; }
  .dev .end { display: flex; align-items: center; gap: 10px; flex: none; color: var(--muted); font-size: 12px; }
  .dev .link { color: var(--muted); display: inline-grid; }
  .devrow .acts { display: flex; align-items: center; gap: 2px; padding-right: 12px; }
  /* the tick for a new device: in the list, above it for all, and on the device page */
  .btn.known { min-height: 32px; padding: 0 12px; gap: 6px; font-size: 13px; flex: none; }
  .devrow .acts .btn.known { margin-right: 6px; }
  /* in the table it stands below the name, which keeps the width of the column */
  .devtable .who .btn.known { display: flex; margin-top: 6px; }
  .chips-row { align-items: center; }
  @container app (max-width: 600px) { .btn.known { min-height: 44px; padding: 0 10px; } }
  @media (pointer: coarse) { .app .btn.known { min-height: 44px; } }
  /* narrow, the button in a row is the check alone, so the name keeps its room; its label names the device */
  @container app (max-width: 600px) {
    .devrow .btn.known, .devtable .btn.known { width: 44px; padding: 0; }
    .devrow .btn.known .kt, .devtable .btn.known .kt { display: none; }
    .devtable .who:has(.btn.known) .tlink { white-space: normal; overflow-wrap: anywhere; }
    /* chips, rate and signal of a new device take a line of their own, below the name */
    .devrow.isnew .dev { flex-wrap: wrap; row-gap: 6px; }
    .devrow.isnew .who { flex: 1 1 calc(100% - 60px); }
    .devrow.isnew .end { flex-wrap: wrap; margin-left: 20px; }
  }
  .devrow .rn { display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: 8px; color: var(--muted); opacity: 0; cursor: pointer; }
  .devrow:hover .rn, .devrow:focus-within .rn, .devrow .rn:focus-visible { opacity: 1; }
  .devrow .rn:hover { background: var(--soft); color: inherit; }
  @media (hover: none) { .devrow .rn { opacity: 1; } }
  .dev.off .who b { color: var(--muted); }
  @container app (max-width: 480px) { .dev .rate, .dev .link { display: none; } }
  /* marks as long as that of a profile for a while get a line of their own rather than hide the name */
  @container app (max-width: 480px) { .dev { flex-wrap: wrap; row-gap: 6px; } .dev .who { flex: 1 1 130px; } .dev .end { flex-wrap: wrap; justify-content: flex-end; margin-left: auto; max-width: 100%; } }
  .empty { display: grid; justify-items: center; gap: 6px; padding: 48px 16px; text-align: center; color: var(--muted); }
  .empty b { color: var(--text); font-weight: 500; }
  /* the one card of every page while its data is read */
  .card.skel { display: grid; gap: 12px; padding: 20px; }
  .skel i { display: block; height: 12px; border-radius: 6px; background: var(--neutral-soft); }
  .skel i:nth-of-type(1) { width: 28%; }
  .skel i:nth-of-type(2) { width: 82%; }
  .skel i:nth-of-type(3) { width: 64%; }

  /* network map: islands per access point, devices as buttons on their lines */
  .mapcard { margin-top: var(--gap); padding: 14px; }
  .maphead { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 12px; }
  .maphead h2 { flex: 1 1 auto; }
  .btn.sm { min-height: 34px; padding: 0 14px; font-size: 13px; }
  .legend { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; color: var(--muted); margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--line-2); }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .lg-line { width: 26px; height: 0; border-top: 2px solid var(--link); display: inline-block; flex: none; }
  .lg-line.wlan { border-top-style: dashed; }
  .lg-line.unknown { border-top-style: dotted; }
  .lg-dot { width: 14px; height: 14px; border-radius: 50%; display: inline-block; border: 2px solid var(--ok); background: var(--ok-soft); }
  .lg-dot.off { border: 2px dashed var(--input-line); background: var(--surface); }
  .lg-dot.blk { border-color: var(--bad); background: var(--bad-soft); }
  .lg-dot.weak { border-color: var(--warn); background: var(--warn-soft); }
  .lg-dot.sq { border-radius: 4px; }
  .isl { position: relative; }
  .isl svg.links { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
  .isl svg.links path { fill: none; stroke: var(--link); stroke-width: 2; }
  .isl svg.links path.wlan { stroke-dasharray: 6 5; }
  .isl svg.links path.unknown { stroke-dasharray: 2 4; }
  .inet { display: flex; justify-content: center; margin-bottom: 22px; }
  .inet .pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px; border-radius: 14px; background: var(--neutral-soft); color: var(--text); font: inherit; font-size: 12px; font-weight: 500; position: relative; border: 1px solid transparent; }
  button.pill { cursor: pointer; }
  button.pill:hover { border-color: var(--accent); }
  .inet .pill .dot { width: 8px; height: 8px; }
  .inet .rates { display: flex; flex-direction: column; line-height: 1.15; }
  .inet .rates small { font-weight: 400; color: var(--muted); font-size: 11px; white-space: nowrap; }
  .isles { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 28px 16px; position: relative; }
  .isle { position: relative; border: 1px solid var(--line); border-radius: 16px; background: var(--soft); padding: 12px; min-width: 0; }
  .isle.root { grid-column: 1 / -1; background: color-mix(in srgb, var(--accent-soft) 45%, var(--soft)); }
  .isle.root .buses { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px 16px; }
  .isle.lost { border-style: dashed; }
  .isle-h { display: flex; align-items: center; gap: 10px; min-width: 0; margin-bottom: 10px; }
  .isle-h .ico { width: 34px; height: 34px; }
  .isle-up { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); margin: -4px 0 8px; min-width: 0; }
  .loads { display: flex; flex-wrap: wrap; gap: 6px; margin: -2px 0 10px; }
  .load { font-size: 11px; padding: 2px 8px; border-radius: 10px; background: var(--surface); color: var(--muted); border: 1px solid var(--line); white-space: nowrap; }
  .load.busy { color: var(--warn); border-color: color-mix(in srgb, var(--warn) 40%, var(--line)); }
  .bus { border-left: 2px solid var(--link); padding: 0 0 4px 10px; margin: 0 0 10px 6px; min-width: 0; }
  .bus.wlan { border-left-style: dashed; }
  .bus.none { border-left-style: dotted; }
  .bus-h { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); margin: 0 0 6px; }
  .nodes { display: grid; grid-template-columns: repeat(auto-fill, minmax(68px, 1fr)); gap: 6px 4px; }
  .isl.compact .nodes { grid-template-columns: repeat(auto-fill, 44px); gap: 4px; }
  .nd { display: grid; justify-items: center; align-content: start; gap: 3px; padding: 4px 2px; border-radius: 10px; min-width: 0; text-align: center; }
  .nd:hover { background: var(--surface); }
  .nd .c { position: relative; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 600;
    border: 2px solid var(--ok); background: var(--ok-soft); color: var(--ok); }
  .nd.lan .c { border-radius: 9px; }
  .nd.off .c { border: 2px dashed var(--input-line); background: var(--surface); color: var(--muted); }
  .nd.weak .c { border-color: var(--warn); background: var(--warn-soft); color: var(--warn); }
  .nd.blk .c { border-color: var(--bad); background: var(--bad-soft); color: var(--bad); }
  .nd .bd { position: absolute; top: -5px; right: -6px; width: 16px; height: 16px; border-radius: 50%; display: grid; place-items: center; font-size: 10px; font-weight: 700; border: 2px solid var(--soft); }
  .nd.weak .bd { background: var(--warn); color: var(--surface); }
  .nd.blk .bd { background: var(--bad); color: var(--surface); }
  .nd .sg { position: absolute; bottom: -4px; right: -6px; display: inline-flex; gap: 1px; align-items: flex-end; height: 10px; padding: 1px 2px; border-radius: 3px; background: var(--surface); }
  .nd .sg i { width: 2px; background: var(--line); }
  .nd .sg i.on { background: var(--ok); }
  .nd .sg.mid i.on { background: var(--warn); }
  .nd .sg.low i.on { background: var(--bad); }
  .nd .nm { font-size: 11px; line-height: 1.25; color: var(--text); max-width: 100%; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; hyphens: auto; }
  .nd.off .nm { color: var(--muted); }
  .isl.compact .nd .nm { display: none; }
  .nd.hl .c { box-shadow: 0 0 0 4px var(--focus); }
  .hidden-note { font-size: 12px; color: var(--muted); margin: 0 0 4px 18px; }
  @container app (max-width: 600px) {
    .mapcard, .toolbar { padding: 12px; }
    .isles { grid-template-columns: minmax(0, 1fr); gap: var(--gap); }
    .isle:not(.root) { margin-left: 26px; }
    .isle { padding: 10px; }
    .nodes { grid-template-columns: repeat(auto-fill, minmax(62px, 1fr)); }
    .inet { justify-content: flex-start; margin-bottom: 14px; }
  }

  /* the device as a page of its own */
  .dhead { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; }
  .dhead h1 { flex-basis: 100%; order: 3; min-width: 0; font-size: 24px; font-weight: 500; margin: 4px 0 0; letter-spacing: -.01em; overflow-wrap: anywhere; line-height: 1.25; }
  .dhead h1:focus { outline: none; }
  .dhead h1:focus-visible { outline: 3px solid var(--focus); }
  .back { display: inline-flex; align-items: center; gap: 6px; color: var(--accent-hover); font-weight: 500; min-height: 40px; padding: 0 10px 0 6px; border-radius: 20px; flex: none; margin-left: -6px; }
  .back:hover { background: var(--accent-soft); }
  .pager { display: inline-flex; align-items: center; gap: 2px; color: var(--muted); font-size: 12px; flex: none; margin-left: auto; }
  .icon-btn { width: 40px; height: 40px; border-radius: 50%; display: inline-grid; place-items: center; color: var(--muted); flex: none; }
  .icon-btn:hover { background: var(--neutral-soft); color: var(--text); }
  .icon-btn[disabled] { opacity: .4; cursor: default; }
  .chips-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  /* the name of the device with its actions; narrow, the actions go under the name */
  .dtitlerow { flex-basis: 100%; order: 3; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; min-width: 0; }
  .dtitlerow h1 { flex: 1 1 240px; order: 0; }
  .dacts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .dacts .btn svg.i { width: 16px; height: 16px; }
  .moremenu { position: relative; }
  .moremenu > summary { list-style: none; cursor: pointer; }
  .moremenu > summary::-webkit-details-marker { display: none; }
  .moremenu[open] > summary { background: var(--accent-soft); color: var(--accent-hover); }
  /* the menu hangs from the right end of the row; .fmenu caps its width at 100% of its anchor, which here is the 40 px button, so the cap is lifted */
  .moremenu .fmenu { left: auto; right: 0; width: 240px; max-width: min(240px, calc(100vw - 32px)); }
  .blockmenu > summary { display: inline-flex; align-items: center; gap: 6px; }
  .blockmenu > summary svg.i { width: 16px; height: 16px; }
  /* the durations are a sheet over the whole width on a phone */
  @container app (max-width: 600px) { .blockmenu .fmenu { left: 0; width: auto; max-width: none; } }
  .mitem { display: flex; width: 100%; align-items: center; gap: 10px; min-height: 40px; padding: 0 10px; border-radius: 8px; text-align: left; }
  .mitem:hover:not([disabled]), .mitem:focus-visible { background: var(--soft); }
  .mitem[disabled] { opacity: .45; cursor: default; }
  .mitem .t { flex: 1; min-width: 0; }
  .dsecs { display: grid; gap: 12px; margin-top: 14px; }
  .dsecs .card + .card { margin-top: 0; }
  @container app (min-width: 900px) { .dsecs { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--gap); align-items: start; } .dsecs .wide { grid-column: 1 / -1; } }
  .sec { padding: 14px; min-width: 0; }
  .sec > .label { display: block; margin-bottom: 10px; }
  .path { display: flex; align-items: center; min-width: 0; padding-bottom: 22px; }
  .path .pn { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 0 1 auto; padding: 6px 10px; border-radius: 12px; background: var(--soft); }
  .path .pn b { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .path .pn.me { background: var(--accent-soft); color: var(--accent-hover); }
  /* the line sits on the middle of the nodes whatever the label is; the label hangs below it */
  .path .pl { flex: 1 1 40px; min-width: 36px; position: relative; font-size: 11px; color: var(--muted); padding: 0 4px; text-align: center; }
  .path .pl i { display: block; width: 100%; border-top: 2px solid var(--link); margin: 0; }
  .path .pl span { position: absolute; left: 0; right: 0; top: 8px; }
  .path .pl.wlan i { border-top-style: dashed; }
  .path .pl.unknown i { border-top-style: dotted; }
  .path .pl.weak i { border-color: var(--warn); }
  .path .pl.weak { color: var(--warn); }
  @container app (max-width: 700px) {
    .path { flex-direction: column; align-items: stretch; padding-bottom: 0; }
    .path .pl span { position: static; }
    .path .pl { min-height: 34px; display: grid; grid-template-columns: auto 1fr; align-items: center; justify-items: start; gap: 10px; padding: 0 0 0 18px; text-align: left; }
    .path .pl i { width: 0; height: 30px; border-top: 0; border-left: 2px solid var(--link); margin: 0; }
    .path .pl.wlan i { border-left-style: dashed; }
    .path .pl.unknown i { border-left-style: dotted; }
    .path .pl.weak i { border-color: var(--warn); }
  }
  /* one tile for every figure of the panel: the label above, the value, a small line below */
  .tiles, .checktiles, .pftiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 16px 28px; }
  .tiles { margin-top: 12px; }
  .tile { min-width: 0; }
  .tile.txt { background: var(--soft); border-radius: 12px; padding: 10px 14px; }
  .tile.txt b { font-size: 15px; font-weight: 500; letter-spacing: 0; }
  .tile .label { display: block; font-size: 12px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); margin-bottom: 2px; }
  .tiles .tile.ok b, .tile.ok b { color: var(--ok); }
  .tiles .tile.bad b, .tile.bad b { color: var(--bad); }
  .tile b { display: block; font-size: 26px; font-weight: 300; letter-spacing: -.02em; font-variant-numeric: tabular-nums; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tile small { display: block; font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .section { margin-top: var(--gap); }
  .section > .label { display: block; margin-bottom: 8px; }
  dl { margin: 0; display: grid; grid-template-columns: 110px minmax(0, 1fr); gap: 6px 12px; }
  dt { color: var(--muted); }
  dd { margin: 0; overflow-wrap: anywhere; }
  .mono { font-family: var(--code-font-family, ui-monospace, monospace); font-size: 13px; }
  .action { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line-2); min-height: 56px; flex-wrap: wrap; }
  .sec > .label + .action, .note + .action { border-top: 0; padding-top: 0; }
  .action > div:first-child { flex: 1 1 160px; min-width: 0; }
  .action small { display: block; color: var(--muted); font-size: 12px; }
  .action .ctl { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; margin-left: auto; max-width: 100%; }
  .action select { width: auto; min-width: 150px; max-width: 100%; }
  .val { font-weight: 500; }
  .val-line { display: block; font-weight: 500; font-size: 15px; }
  .switch { position: relative; width: 52px; height: 32px; border-radius: 16px; background: #aeb6c1; flex: none; transition: background .15s; }
  .switch::after { content: ""; position: absolute; top: 4px; left: 4px; width: 24px; height: 24px; border-radius: 50%; background: #fff; transition: transform .15s; }
  .switch[aria-checked="true"] { background: var(--accent); }
  .switch[aria-checked="true"]::after { transform: translateX(20px); }
  .switch[disabled] { opacity: .55; cursor: default; }
  .inet-status { display: flex; align-items: center; gap: 10px; border-radius: 8px; padding: 10px 12px; margin-bottom: 4px; font-weight: 500; }
  .inet-status .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: currentColor; }
  .inet-status .switch { margin-left: auto; }
  .inet-status.ok { background: color-mix(in srgb, var(--ok) 14%, transparent); color: var(--ok); }
  .inet-status.bad { background: color-mix(in srgb, var(--bad) 14%, transparent); color: var(--bad); }
  .sec > .inet-status + .action { border-top: 0; }
  .entcard .chead { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .entcard .chead .grow { flex: 1; min-width: 0; }
  .entcard .chead small { display: block; color: var(--muted); }
  .entcard .entlist > summary { cursor: pointer; color: var(--accent-hover); font-size: 13px; padding: 6px 0; }
  .entcard .ents { list-style: none; margin: 0; padding: 0; }
  .entcard .ents { max-width: 900px; }
  /* wide: one line per entity, fixed columns */
  .entcard .ent { display: grid; grid-template-columns: minmax(150px, 230px) minmax(0, 1fr) 120px 40px; gap: 2px 14px; align-items: center; padding: 8px 0; border-top: 1px solid var(--line-2); }
  .entcard .ent b { font-weight: 500; display: block; } .entcard .ent small { color: var(--muted); display: block; font-size: 11px; }
  .entcard .id { display: flex; align-items: center; gap: 4px; min-width: 0; } .entcard .id .mono { overflow-wrap: anywhere; font-size: 12px; }
  .entcard .icon-btn.sm { width: 28px; height: 28px; } .entcard .icon-btn.sm svg.i { width: 16px; height: 16px; }
  .entcard .stat { white-space: nowrap; min-height: 0; padding: 0; background: none; color: var(--muted); font-weight: 400; }
  .entcard .stat::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--muted); flex: none; }
  .entcard .stat.ok::before { background: var(--ok); }
  .entcard .entmore { display: grid; grid-template-columns: 130px 1fr; gap: 6px 14px; margin: 10px 0 0; padding-top: 10px; border-top: 1px solid var(--line-2); }
  .entcard .entmore dt { color: var(--muted); } .entcard .entmore dd { margin: 0; display: flex; gap: 6px; flex-wrap: wrap; align-items: flex-start; }
  .entcard .used { list-style: none; margin: 0; padding: 0; } .entcard .used li { padding: 1px 0; }
  .entcard .muted { color: var(--muted); }
  .entcard .note.warn { background: var(--warn-soft); border-left: 4px solid var(--warn); border-radius: 12px; padding: 10px 14px; margin: 6px 0 10px; }
  .entcard .note b { display: block; font-weight: 500; } .entcard .note p { margin: 2px 0 0; color: var(--muted); }
  .entcard .hint { margin: 10px 0 0; } .entcard .foot { display: flex; gap: 8px; margin-top: 10px; }
  @container app (max-width: 600px) {
    /* the status goes: the switch says the same */
    .entcard .ent { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: "en sw" "id id"; padding: 10px 0; }
    .entcard .ent .en { grid-area: en; } .entcard .ent .id { grid-area: id; } .entcard .ent .switch { grid-area: sw; }
    .entcard .ent .stat { display: none; }
    .entcard .icon-btn.sm { width: 40px; height: 40px; margin: -6px -6px -6px 0; }
    .entcard .entlist > summary { padding: 12px 0; }
    .entcard .entmore { grid-template-columns: 1fr; gap: 0; } .entcard .entmore dd { margin-bottom: 8px; }
  }
  .btn-row { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 12px; }
  .sec .note { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin: 0 0 12px; font-size: 13px; }
  .sec .note span { flex: 1 1 180px; }
  .spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--line); border-top-color: var(--accent); animation: spin .8s linear infinite; display: inline-block; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }

  /* cleanup + filter */
  .pad { padding: 20px; }
  .lead { color: var(--muted); margin: 4px 0 16px; max-width: 70ch; }
  .range { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin-bottom: 8px; }
  .range > span { flex: 1 1 100%; font-weight: 500; }
  #days-seg .seg { grid-auto-flow: column; width: auto; flex-wrap: wrap; }
  @container app (max-width: 600px) { #days-seg .seg { grid-template-columns: repeat(3, 1fr); grid-auto-flow: row; } #days-seg .seg button { text-align: center; border-top: 0; } #days-seg .seg button:nth-child(3n+1) { border-left: 0; } #days-seg .seg button:nth-child(-n+3) { border-top: 0; } }
  .row { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line-2); min-width: 0; }
  .row .who { flex: 1; min-width: 0; }
  .row .who b { display: block; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row .who small { display: block; color: var(--muted); font-size: 12px; }
  /* the lists where a name is picked (devices to include, stale devices): the whole name, wrapped, is what tells two apart */
  .picker .row .who b, #stale .row .who b, #stale .row .who small { white-space: normal; overflow-wrap: anywhere; }
  input[type="checkbox"] { width: 20px; height: 20px; accent-color: var(--accent); flex: none; }
  .selbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-top: 12px; padding: 12px 16px; border-radius: 12px; background: var(--accent-soft); }
  /* a choice of a few: one outlined box, the gap shows its background as the dividing lines, the chosen field is filled */
  .seg { display: inline-grid; grid-auto-flow: column; gap: 1px; background: var(--input-line); border: 1px solid var(--input-line); border-radius: var(--control-radius); overflow: hidden; max-width: 100%; }
  .seg button { padding: 0 14px; min-height: 38px; border: 0; border-radius: 0; font-size: 13px; font-weight: 500; background: var(--surface); color: var(--text); white-space: nowrap; transition: color .15s, background .15s; }
  .seg button:hover { background: var(--soft); }
  .seg button[aria-pressed="true"], .seg button[aria-selected="true"], .seg button[aria-checked="true"] { background: var(--accent); color: var(--on-accent); }
  .seg button:focus-visible { outline-offset: -3px; }
  .seg button[aria-pressed="true"]:focus-visible, .seg button[aria-checked="true"]:focus-visible { outline-color: var(--on-accent); }
  @container app (max-width: 600px) { .seg { grid-auto-flow: row; width: 100%; } .seg button { border-left: 0; border-top: 0; text-align: left; } .seg button:first-child { border-top: 0; }
    .seg.subtabs { display: flex; grid-auto-flow: column; overflow-x: auto; scrollbar-width: none; }
    .seg.subtabs button { flex: 1 0 auto; border-top: 0; border-left: 0; text-align: center; }
    .seg.subtabs button:first-child { border-left: 0; } }
  /* the pages of a tab: a flat row of words with a line under the open one, no box */
  .seg.subtabs { display: flex; gap: 4px; padding: 0; background: none; border: 0; border-bottom: 1px solid var(--line); border-radius: 0; overflow-x: auto; scrollbar-width: none; }
  .seg.subtabs button { min-height: 36px; padding: 0 12px; background: none; color: var(--muted); border-radius: 0; border-bottom: 2px solid transparent; margin-bottom: -1px; }
  .seg.subtabs button:hover { color: var(--text); }
  .seg.subtabs button[aria-selected="true"] { background: none; box-shadow: none; color: var(--accent-hover); border-bottom-color: var(--accent); }
  .pheadrow > .subtabs { margin-bottom: 0; }
  @container app (max-width: 600px) { .seg.subtabs button { min-height: 44px; } }
  @container app (max-width: 400px) { .seg.subtabs { gap: 0; } .seg.subtabs button { padding: 0 6px; } }
  .pheadrow:has(> .subtabs) { margin-bottom: var(--gap); }
  /* wide: the line runs under the whole row, the buttons of the page stand on it beside the pages */
  @container app (min-width: 601px) {
    .pheadrow:has(> .subtabs) { flex-wrap: nowrap; align-items: flex-end; border-bottom: 1px solid var(--line); }
    .pheadrow > .subtabs { border-bottom: 0; flex: 0 1 auto; min-width: 0; }
    .pheadrow:has(> .subtabs) > .btn-row, .pheadrow:has(> .subtabs) > .btn { padding-bottom: 6px; }
  }
  @container app (max-width: 600px) { .pheadrow > .btn-row, .pheadrow > .btn { margin-top: 12px; } }
  .opts { margin: 16px 0; }
  .stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .stat { border-radius: 12px; padding: 12px; background: var(--soft); }
  .stat b { display: block; font-size: 22px; font-weight: 500; }
  .stat.bad { background: var(--bad-soft); color: var(--bad); }
  .stat.ok { background: var(--ok-soft); color: var(--ok); }
  .note { border-radius: 12px; padding: 12px 14px; margin-top: 12px; background: var(--warn-soft); color: var(--warn); }
  .two { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--gap); align-items: start; }
  @container app (min-width: 900px) { .two { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .two .card + .card { margin-top: 0; } }

  /* dialog + toast */
  .col > * + *, #f-controls > * + * { margin-top: var(--gap); }
  /* the head of every page: the title (for the screen reader only on Internet, Box, Phone and Diagnosis), with its main action
     at the right in a .pheadrow, and the lead below; no box of its own, so a hidden title leaves no empty row (and no gap) */
  .phead { display: contents; }
  .phead h1 { font-size: 24px; font-weight: 500; margin: 4px 0 0; letter-spacing: -.01em; }
  .phead .lead { margin: 6px 0 0; }
  .pheadrow { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; }
  .pheadrow > .btn-row, .pheadrow > .btn { margin-left: auto; }
  .col h2 { font-size: 16px; font-weight: 500; margin: 0 0 8px; }
  .col label.search { margin: 12px 0 4px; }
  .count { color: var(--muted); font-size: 13px; margin: 12px 0 4px; }
  .crows { margin-top: 4px; }
  .crow { cursor: pointer; }
  .crow .since { flex: none; color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; }
  .crow:has(input:checked) { background: var(--accent-soft); margin: 0 -12px; padding-left: 12px; padding-right: 12px; border-radius: 8px; }
  .sticky { position: sticky; bottom: 12px; z-index: 2; box-shadow: var(--shadow); }
  /* the bar of the pages sits above the bar at the bottom of the phone, not under it, and its buttons share the width */
  :host([compact]) .sticky { bottom: calc(76px + env(safe-area-inset-bottom)); }
  :host([compact]) .selbar { gap: 8px; padding: 10px 12px; }
  :host([compact]) .selbar .btn-row, :host([compact]) .applybar .btn-row { width: 100%; margin: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  :host([compact]) .selbar .btn-row .btn.p { grid-column: 1 / -1; }
  :host([compact]) .selbar .btn, :host([compact]) .applybar .btn { padding: 0 10px; }
  /* the wrapper must not be the box the bar sticks in: it is no higher than the bar itself */
  #f-preview { display: contents; }
  #hidden:empty { display: none; }
  .btn.danger, .btn.p.danger:not([disabled]) { background: var(--bad); border-color: var(--bad); color: var(--bg); }
  .btn.p.danger:not([disabled]):hover { filter: brightness(1.08); }
  .foldhead { display: flex; align-items: center; gap: 10px; width: 100%; padding: 0; font: inherit; font-size: 16px; font-weight: 500; color: var(--text); text-align: left; }
  .foldhead em { font-style: normal; font-size: 12px; color: var(--muted); background: var(--neutral-soft); border-radius: 10px; padding: 1px 8px; }
  .foldhead .chev { margin-left: auto; color: var(--muted); }
  button.foldhead { cursor: pointer; }
  @container app (max-width: 600px) { button.foldhead { min-height: 44px; } }
  #hidden .hint { margin: 8px 0 0; }
  #hidden .lead { margin: 10px 0 4px; }
  .modecards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
  @container app (max-width: 920px) { .modecards { grid-template-columns: minmax(0, 1fr); } }
  .modecard { text-align: left; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--input-line); background: var(--surface); cursor: pointer; font: inherit; color: var(--text); display: flex; flex-direction: column; gap: 4px; }
  .modecard small { color: var(--muted); font-size: 12px; line-height: 1.4; }
  .modecard:hover { border-color: var(--accent); }
  .modecard[aria-pressed="true"] { border-color: var(--accent); background: var(--accent-soft); box-shadow: 0 0 0 1px var(--accent); }
  .selhead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; margin: 8px 0; }
  .selhead .count { margin: 0; }
  .applybar { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 14px 16px; }
  .applybar .sum { display: flex; flex-wrap: wrap; gap: 8px 10px; }
  .applybar .note, .applybar .muted { margin: 10px 0 0; font-size: 13px; }
  .applybar .btn-row { margin-top: 12px; }
  :host([compact]) .dialog > .btn-row:has(#dlg-alt) { display: grid; }
  .pill2 { border-radius: 14px; padding: 4px 12px; background: var(--neutral-soft); color: var(--muted); font-size: 13px; }
  .pill2 b { color: var(--text); font-size: 15px; font-weight: 600; margin-right: 2px; }
  .pill2.ok { background: var(--ok-soft); color: var(--ok); }
  .pill2.bad { background: var(--bad-soft); color: var(--bad); }
  #internet-view .card + .card, #internet-view .card + .two, #internet-view .two + .card { margin-top: var(--gap); }
  #internet-view .two > .card { margin-top: 0; }
  .icols { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--gap); align-items: start; }
  @container app (min-width: 900px) { .icols { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
  @container app (min-width: 900px) { .icols.single { grid-template-columns: minmax(0, 1fr); } }
  .icol { display: flex; flex-direction: column; gap: var(--gap); min-width: 0; }
  #internet-view .icol > .card { margin-top: 0; }
  #internet-view .hero + .card, #internet-view .card + .icols, #internet-view .icols + .card, #internet-view .icols + section { margin-top: var(--gap); }
  .hero { background: linear-gradient(135deg, var(--accent-soft), transparent 70%), var(--surface); }
  .strip { display: grid; grid-template-columns: minmax(250px, 1.2fr) minmax(0, 1.4fr) minmax(0, 1.4fr); gap: 16px 24px; align-items: center; }
  .strip .ihead .who small { white-space: normal; overflow: visible; text-overflow: clip; }
  @container app (max-width: 899px) { .strip { grid-template-columns: 1fr 1fr; } .strip .ihead { grid-column: 1 / -1; } }
  .strip .ihead .stat { margin-left: auto; }
  .rate b { display: block; font-size: 30px; font-weight: 300; line-height: 1.2; font-variant-numeric: tabular-nums; letter-spacing: -.01em; }
  .rate b { white-space: nowrap; }
  @container app (max-width: 480px) { .rate b { font-size: 22px; } }
  .rate.dn b { color: var(--accent); } .rate.upl b { color: var(--up); }
  .rate .gl, .rate small { color: var(--muted); font-size: 12px; }
  .rbar { display: block; height: 6px; border-radius: 3px; background: var(--soft); overflow: hidden; margin: 4px 0 2px; }
  .rbar i { display: block; height: 100%; border-radius: 3px; background: var(--accent); }
  .rate.upl .rbar i { background: var(--up); }
  .hero-foot { display: flex; justify-content: flex-end; margin-top: 12px; }
  .addr { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 24px; border-top: 1px solid var(--line); margin-top: 14px; padding-top: 12px; }
  .kv { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .kv .k { font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  .kv code { font-size: 13px; overflow-wrap: anywhere; }
  .kv .ok { color: var(--ok); } .kv .bad { color: var(--bad); }
  .dnsbox { width: 100%; }
  .dnsbox summary { cursor: pointer; font-size: 13px; color: var(--accent-hover); list-style: none; }
  .dnsbox summary::-webkit-details-marker { display: none; }
  .dnsbox summary::after { content: " ▾"; }
  .dnsbox[open] summary::after { content: " ▴"; }
  .dnsbox summary small { color: var(--muted); font-size: 12px; }
  .dnsbox .dnscols { margin-top: 8px; }
  .vtiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 16px 28px; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--line); }
  .vtile { min-width: 0; display: flex; flex-direction: column; gap: 6px; }
  .vtile .vlabel { font-size: 12px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  .vtile .vtot { font-size: 26px; font-weight: 300; letter-spacing: -.02em; line-height: 1.2; color: var(--tone); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .vtile .cmp { display: flex; flex-wrap: wrap; gap: 2px 6px; align-items: center; font-size: 12px; color: var(--muted); }
  .vtile .chip { white-space: nowrap; border-radius: 8px; padding: 0 6px; font-size: 11px; font-weight: 500; background: var(--neutral-soft, var(--soft)); color: var(--text); }
  .vtile .chip.hi { background: color-mix(in srgb, var(--warn) 18%, transparent); color: var(--warn); }
  .vtile .chip.lo { background: color-mix(in srgb, var(--ok) 18%, transparent); color: var(--ok); }
  .vtile .since { color: var(--warn); font-size: 11px; text-transform: none; letter-spacing: 0; }
  .vtile .vpair { display: flex; justify-content: space-between; gap: 8px; font-size: 13px; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .vtile .vsplit { display: flex; height: 6px; border-radius: 3px; overflow: hidden; background: color-mix(in srgb, var(--tone) 10%, var(--soft)); }
  .vtile .vsplit i { display: block; height: 100%; }
  .vtile .vsplit i.vd { background: var(--accent); }
  .vtile .vsplit i.vu { background: var(--up); margin-left: 2px; }
  .vtile .vdu { flex-wrap: wrap; gap: 2px 12px; color: var(--muted); }
  .vtile .vdu b { font-weight: 500; color: var(--text); }
  .vtile .vdu .dot { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 5px; vertical-align: -1px; }
  .vtile .vdn .dot { background: var(--accent); } .vtile .vup .dot { background: var(--up); }
  .vtile small { color: var(--muted); font-size: 11px; }
  .tile .since { color: var(--warn); font-size: 11px; text-transform: none; letter-spacing: 0; }
  .tile .cmp { display: flex; flex-wrap: wrap; gap: 2px 6px; align-items: center; margin-top: 2px; font-size: 12px; color: var(--muted); }
  .tile .chip { white-space: nowrap; border-radius: 8px; padding: 0 6px; font-size: 11px; font-weight: 500; background: var(--neutral-soft, var(--soft)); color: var(--text); }
  .tile .chip.hi { background: color-mix(in srgb, var(--warn) 18%, transparent); color: var(--warn); }
  .tile .chip.lo { background: color-mix(in srgb, var(--ok) 18%, transparent); color: var(--ok); }
  .tile .peak { margin-top: 6px; font-size: 12px; color: var(--muted); }
  .plot { position: relative; touch-action: pan-y; }
  .plot:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 8px; }
  .plot .cursor { position: absolute; top: 0; bottom: 0; width: 0; border-left: 1px dashed var(--muted); pointer-events: none; }
  .plot .tip { position: absolute; top: 4px; transform: translateX(-50%); padding: 3px 8px; border-radius: 8px; background: var(--text); color: var(--bg); font-size: 12px; font-weight: 500; white-space: nowrap; pointer-events: none; z-index: 1; }
  #internet-view svg.spark, #volume-view svg.spark { width: 100%; height: 72px; }
  #volume-view svg.spark.days { height: 180px; }
  .spark.days rect.bd { fill: var(--accent); }
  .spark.days rect.bu { fill: var(--up); }
  .topdev .rank { display: none; }
  .topdev .bar { display: flex; }
  .topdev .bar i.bd { background: var(--accent); }
  .topdev .bar i.bu { background: var(--up); }
  .spectrum { margin-top: var(--gap); }
  figure.spec { margin: 14px 0 0; }
  figure.spec figcaption { font-size: 13px; margin-bottom: 4px; }
  figure.spec figcaption small { color: var(--muted); font-size: 12px; margin-left: 6px; }
  .specbox { position: relative; padding-left: 26px; }
  .specbox .yax { position: absolute; left: 0; top: 0; bottom: 0; width: 22px; }
  .specbox .yax span { position: absolute; right: 0; transform: translateY(50%); font-size: 11px; color: var(--muted); }
  .specbox .plot svg { width: 100%; height: 150px; display: block; background: var(--soft); border-radius: 8px; }
  .specbox .plot .tip { top: -4px; transform: translate(-50%, -100%); }
  .specbox rect { fill: var(--accent); }
  figure.spec.su rect { fill: var(--up); }
  .specbox rect.dip { fill: var(--warn); }
  .sgrid line { stroke: var(--line); stroke-width: 1; vector-effect: non-scaling-stroke; }
  .savg { stroke: var(--text); stroke-width: 1; stroke-dasharray: 4 3; opacity: .55; vector-effect: non-scaling-stroke; }
  .xax { position: relative; height: 16px; margin-left: 26px; }
  .xax span { position: absolute; transform: translateX(-50%); font-size: 11px; color: var(--muted); }
  .xax em { position: absolute; right: 0; font-style: normal; font-size: 11px; color: var(--muted); }
  /* narrow, the last figure would run into the unit */
  @container app (max-width: 520px) { .xax span:last-of-type { display: none; } }
  .specverdict { margin: 12px 0 0; padding: 8px 12px; border-radius: 10px; background: var(--soft); }
  .specverdict.bad { background: var(--warn-soft); color: var(--warn); }
  ul.ports { list-style: none; margin: 0; padding: 0; font-size: 13px; }
  ul.ports li { display: grid; grid-template-columns: 1fr auto; gap: 0 12px; padding: 8px 0; border-top: 1px solid var(--line); }
  ul.ports li:first-child { border-top: 0; }
  /* the one grid of both capture forms: twelve columns, short fields for short values */
  .capform { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 12px; align-items: start; margin: 8px 0 0; }
  .capform > .field { display: grid; gap: 4px; align-content: start; min-width: 0; margin: 0; }
  .capform > .field > .label, .capform .capbpf > .label, .trigrow .label { display: block; margin: 0; line-height: 16px; }
  .capform > .c2 { grid-column: span 2; } .capform > .c3 { grid-column: span 3; } .capform > .c4 { grid-column: span 4; } .capform > .c5 { grid-column: span 5; } .capform > .c7 { grid-column: span 7; }
  .capform > .c8 { grid-column: span 8; min-width: 0; }
  .capform select { width: 100%; height: 42px; min-width: 0; }
  .capform small, .trigrow small { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
  .unit { display: flex; align-items: center; height: 42px; border: 1px solid var(--input-line); border-radius: var(--control-radius); background: var(--surface); }
  .unit:focus-within { outline: 2px solid var(--accent); outline-offset: 1px; }
  .unit:has([aria-invalid="true"]) { border-color: var(--bad); }
  .unit:has(:disabled) { opacity: .55; }
  .capform .unit input[type], .trigrow .unit input[type] { flex: 1; width: 100%; min-width: 0; height: 40px; border: 0; border-radius: 0; background: transparent; color: inherit; padding: 0 8px 0 12px; outline: 0; }
  .unit i { font-style: normal; color: var(--muted); font-size: 13px; padding-right: 12px; }
  .linkbtn { justify-self: start; border: 0; background: none; padding: 2px 0; color: var(--accent-hover); font: inherit; font-size: 12px; cursor: pointer; }
  .linkbtn:disabled { opacity: .5; cursor: default; }
  .capbtns.capfoot, .ringset .capbtns.capfoot { margin-top: 14px; gap: 8px; }
  .capfoot .btn { min-height: 42px; justify-content: center; }
  .capfoot .btn.p { min-width: 200px; }
  .caprun { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 6px 12px; align-items: center; margin: 8px 0; }
  .caprun > .label { grid-column: 1 / -1; }
  .caprun .meter { display: block; margin: 0; }
  .caprun small { color: var(--muted); }
  .caprun .capfilter { grid-column: 1 / -1; }
  @container app (max-width: 600px) { .caprun { grid-template-columns: minmax(0, 1fr) auto; } .caprun .meter { grid-column: 1 / -1; } }
  .capfilter code, .capbpf code { overflow-wrap: anywhere; }
  .capfilter { display: block; color: var(--muted); }
  .ringset { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--line); }
  .rghead { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 2px 12px; }
  .rghead small { color: var(--muted); font-size: 12px; }
  .ringset > .capform { margin-top: 12px; }
  .trigrow { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 4fr) minmax(0, 3fr); gap: 12px; align-items: start; margin-top: 10px; }
  .trigrow.custom { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .trigrow > * { display: grid; gap: 4px; align-content: start; min-width: 0; margin: 0; }
  .trigrow > .field { margin: 0; } /* the general .field has a margin above, the entity column has none */
  .trigrow select, .rgentity input { width: 100%; height: 42px; min-width: 0; }
  .rgrow { display: flex; gap: 6px; align-items: center; }
  .rgrow input { flex: 1; border-radius: var(--control-radius); border: 1px solid var(--input-line); background: var(--surface); color: inherit; padding: 0 12px; }
  .rgclear { min-width: 42px; height: 42px; font-size: 18px; }
  .ringset .rgsentence { margin: 8px 0 0; }
  /* ends a ring buffer without a save: quiet beside the buttons that keep something, a little apart */
  .btn.rgdrop { margin-left: 12px; background: transparent; border-color: transparent; color: var(--bad); }
  .ringset .bad, .trigrow small.bad { color: var(--bad); }
  .ringset small.rgwrong { display: block; font-size: 12px; margin-top: 6px; }
  .rghelp { margin-top: 14px; }
  .rghelp summary { cursor: pointer; color: var(--muted); }
  .ringset > small { display: block; color: var(--muted); font-size: 12px; margin-top: 6px; }
  .ringset .capbtns { margin-top: 10px; }
  /* a field that picks a device by typing, with the list below it */
  .combo { position: relative; min-width: 0; }
  .bpfrow .combo { flex: 0 0 300px; }
  .combo .cbox { display: flex; align-items: center; gap: 8px; height: 42px; padding: 0 6px 0 12px; border: 1px solid var(--input-line); border-radius: var(--control-radius); background: var(--surface); }
  .combo .cbox:focus-within { outline: 3px solid var(--focus); outline-offset: 2px; }
  .combo .cbox:has(input:disabled) { opacity: .55; }
  .combo .cbox > svg { color: var(--muted); flex: none; }
  .combo .cbox input.cin { flex: 1; width: 100%; min-width: 0; height: 40px; border: 0; border-radius: 0; background: transparent; color: inherit; padding: 0; outline: 0; font: inherit; text-overflow: ellipsis; }
  .combo .cx { width: 34px; height: 34px; border: 0; border-radius: 8px; background: none; color: var(--muted); font-size: 18px; flex: none; cursor: pointer; }
  .combo .clist { position: absolute; z-index: 30; top: calc(100% + 4px); right: 0; width: max(100%, min(360px, calc(100vw - 64px))); max-height: 340px; overflow: auto; margin: 0; padding: 6px; list-style: none; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; box-shadow: var(--shadow); }
  .combo .clist li { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto; gap: 10px; align-items: center; min-height: 44px; padding: 4px 10px; border-radius: 8px; cursor: pointer; font-size: 14px; }
  .combo .clist li .nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .combo .clist li small { color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .combo .clist li i { width: 8px; height: 8px; border-radius: 50%; background: var(--line); }
  .combo .clist li i.on { background: var(--sig-good); }
  .combo .clist li.all i { visibility: hidden; }
  .combo .clist li.off .nm { color: var(--muted); }
  .combo .clist li[aria-selected="true"], .combo .clist li:hover { background: var(--accent-soft); }
  .combo .clist li.none { display: block; padding: 12px 10px; cursor: default; background: none; color: var(--muted); }
  .combo mark { background: none; color: var(--accent-hover); font-weight: 600; }
  .combo .in { color: var(--ok); font-weight: 600; }
  :host([compact]) .bpfrow { flex-wrap: wrap; }
  :host([compact]) .bpfrow .combo { flex: 1 1 100%; }
  :host([compact]) .combo .clist { width: 100%; max-height: min(340px, 40vh); }
  .rgpicks { display: grid; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; margin-top: 4px; }
  .rgpick { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; padding: 9px 12px; border: 0; border-top: 1px solid var(--line); background: var(--surface); color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .rgpick:first-child { border-top: 0; }
  .rgpick:hover, .rgpick:focus-visible { background: var(--soft); }
  .rgpick code { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
  .ringset small .bad { color: var(--bad); }
  .rgcheck { display: flex; gap: 10px; align-items: center; cursor: pointer; }
  .capform input[type="text"] { width: 100%; height: 42px; border-radius: var(--control-radius); border: 1px solid var(--input-line); background: var(--surface); color: inherit; padding: 0 12px; min-width: 0; }
  .capbpf { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; margin-top: 10px; }
  .capbpf small { color: var(--muted); font-size: 12px; }
  .capbpf small.bad { color: var(--bad); }
  .bpfrow { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .bpfrow input { flex: 1 1 280px; min-width: 0; height: 42px; border-radius: var(--control-radius); border: 1px solid var(--input-line); background: var(--surface); color: inherit; padding: 0 12px; font-family: var(--code-font-family, ui-monospace, monospace); font-size: 13px; }
  .bpfrow input[aria-invalid="true"] { border-color: var(--bad); }
  .bpfrow input:disabled { opacity: .55; }
  .bpfrow select { flex: 0 1 220px; width: auto; min-width: 0; height: 42px; }
  .capform .capbpf { margin: 0; }
  /* the name of a trigger entity is long: its chip wraps */
  .capmain .chip { max-width: 100%; white-space: normal; overflow-wrap: anywhere; padding-top: 3px; padding-bottom: 3px; }
  .capmain .chip.proto { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  ul.checksteps li.bad .pdesc { color: var(--bad); }
  .apblock + .apblock { margin-top: 14px; }
  .aphead { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin-top: 12px; }
  .aphead small { color: var(--muted); }
  ul.radios { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 12px; }
  .vbars { display: grid; gap: 14px; margin-top: 12px; }
  .vhead { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; margin-bottom: 6px; }
  .vhead b { font-weight: 500; }
  .vhead .vshare { margin-left: auto; font-size: 12px; color: var(--muted); }
  .vbar { position: relative; height: 26px; border-radius: 6px; background: var(--neutral-soft, var(--soft)); touch-action: pan-y; }
  .vbar i { position: absolute; top: 0; bottom: 0; }
  .vbar i.up { background: var(--accent); min-width: 2px; }
  .vbar i.off { background: repeating-linear-gradient(45deg, transparent 0 3px, var(--line) 3px 4px), var(--soft); }
  .vbar i.none { background: var(--surface); opacity: .7; }
  .vbar .cursor { top: -2px; bottom: -2px; width: 0; border-left: 1px dashed var(--muted); pointer-events: none; }
  .vbar .tip { position: absolute; bottom: 32px; transform: translateX(-50%); padding: 5px 10px; border-radius: 8px; background: var(--text); color: var(--bg, #fff); font-size: 12px; font-weight: 400; line-height: 1.5; white-space: nowrap; pointer-events: none; z-index: 2; }
  .vbar .tip b { font-weight: 500; }
  .vaxis { display: flex; justify-content: space-between; font-size: 11px; color: var(--muted); margin-top: 6px; }
  .vlegend { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 12px; color: var(--muted); margin-top: 10px; }
  .vlegend span { display: inline-flex; align-items: center; gap: 6px; }
  .vlegend .vl { width: 14px; height: 10px; border-radius: 2px; display: inline-block; background: var(--neutral-soft, var(--soft)); }
  .vlegend .vl.up { background: var(--accent); }
  .vlegend .vl.off { background: repeating-linear-gradient(45deg, transparent 0 3px, var(--line) 3px 4px), var(--soft); }
  .tablewrap { overflow-x: auto; }
  .vpnlist { list-style: none; margin: 8px 0 0; padding: 0; }
  .vpnrow { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line); }
  .vpnrow:first-child { border-top: 0; }
  .vpnrow .i { width: 20px; height: 20px; color: var(--muted); }
  .vpnrow.up .i { color: var(--ok); }
  .routerow { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line); }
  .routerow:first-child { border-top: 0; }
  .rico { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent-hover); flex: none; }
  .routerow.off .rico { background: var(--soft); color: var(--muted); }
  .routerow.down .rico { background: var(--bad-soft); color: var(--bad); }
  .rvia { display: inline; }
  .rvia .gdot { display: inline-block; margin-right: 6px; }
  .rvia em, .rvia .chip { margin-left: 6px; }
  .rvia em { font-style: normal; color: var(--muted); opacity: .85; }
  .gdot { width: 8px; height: 8px; border-radius: 50%; background: var(--muted); flex: none; }
  .gdot.on { background: var(--ok); }
  .gdot.down { background: var(--bad); }
  .iconbtn.del:hover { background: var(--bad-soft); color: var(--bad); }
  .routetiles, .vpntiles { margin: 16px 0; }
  .routetiles .tile.ok b::before { content: "✓ "; }
  .routerow.off .routenet { color: var(--muted); }
  .routerow .switch[aria-checked="true"] { background: var(--ok); }
  .routenet { flex: 1; min-width: 0; }
  .routepick { background: none; border: 0; padding: 0; font: inherit; color: inherit; text-align: left; cursor: pointer; border-radius: 8px; }
  .routepick:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .routerow { border-radius: 10px; padding-left: 8px; padding-right: 8px; }
  .routerow:hover { background: var(--soft); }
  .routerow[aria-current="true"] { background: var(--accent-soft); }
  .routelayout { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: var(--gap); align-items: start; margin-top: var(--gap); }
  @container app (max-width: 900px) { .routelayout { grid-template-columns: minmax(0, 1fr); } }
  .routelayout > .card + .card { margin-top: 0; }
  .routedetail dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; margin: 12px 0 0; }
  .routedetail dt { color: var(--muted); }
  .routedetail dd { margin: 0; text-align: right; overflow-wrap: anywhere; }
  .routedetail .ahint { margin: 8px 0 0; }
  .rschema { display: grid; justify-items: center; margin: 10px 0 12px; }
  .rnode { border: 1px solid var(--line); background: var(--soft); border-radius: 10px; padding: 5px 12px; text-align: center; min-width: 190px; max-width: 100%; line-height: 1.3; }
  .rnode b { display: block; font-weight: 500; overflow-wrap: anywhere; }
  .rnode small { color: var(--muted); font-size: 12px; }
  .rnode.gw { border-color: var(--ok); }
  .rnode.gw.down { border-color: var(--bad); background: var(--bad-soft); }
  .rnode.gw.off { border-style: dashed; opacity: .65; }
  .rnode.dst { background: transparent; border-style: dashed; }
  .rlink { width: 2px; height: 14px; background: var(--ok); position: relative; }
  .rlink.off { background: var(--line); }
  .rlink span { position: absolute; left: 10px; top: 0; font-size: 11px; color: var(--muted); white-space: nowrap; line-height: 14px; }
  #routes-view > * + * { margin-top: var(--gap); }
  .routenet b { display: block; font-weight: 500; }
  .routenet small { color: var(--muted); }
  .btn.del { color: var(--bad); }
  @container app (max-width: 520px) {
    .routerow { flex-wrap: wrap; row-gap: 4px; }
    .routerow .routenet { flex: 1 1 calc(100% - 60px); }
    .routerow > .switch { margin-left: auto; }
  }
  .routemsg { min-height: 20px; margin: 12px 0 0; font-size: 13px; }
  .routemsg.bad { color: var(--bad); }
  .routemsg.warn { color: var(--warn); }
  .routemsg.ok { color: var(--ok); }
  .routeform .afield small { font-size: 12px; }
  .vpnswitch { flex: none; }
  .vpnname { flex: 1; min-width: 0; }
  .vpnname b { display: block; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .vpnname small { color: var(--muted); }
  /* narrow, the state goes under the name, which keeps the width */
  @container app (max-width: 520px) {
    .vpnrow { display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; gap: 4px 12px; }
    .vpnrow > :first-child { grid-column: 1; grid-row: 1 / span 2; }
    .vpnrow > .vpnname { grid-column: 2; grid-row: 1; }
    .vpnrow > .vpnname b { white-space: normal; overflow-wrap: anywhere; }
    .vpnrow > .chip { grid-column: 2; grid-row: 2; justify-self: start; }
    .vpnrow > :nth-child(4) { grid-column: 3; grid-row: 1 / span 2; }
  }
  #vpn-view .card, #vpn-view .hint { margin-top: var(--gap); }
  .radiorow .rtop { display: flex; justify-content: space-between; align-items: baseline; }
  .radiorow .rpct { font-variant-numeric: tabular-nums; font-weight: 500; }
  .radiorow.warn .rpct { color: var(--warn); }
  .radiorow.bad .rpct { color: var(--bad); }
  .radiorow .meter { display: block; margin-top: 4px; }
  .radiorow .meter i.warn { background: var(--warn); }
  .radiorow .meter i.bad { background: var(--bad); }
  .radiorow small { display: block; color: var(--muted); margin-top: 4px; }
  .checktiles { margin: 14px 0 4px; }
  .checktile { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 14px; background: var(--neutral-soft); }
  .checktile .ico { display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--surface); flex: none; }
  .checktile .ico svg { width: 16px; height: 16px; }
  .checktile.ok .ico { color: var(--ok); }
  .checktile.bad { background: var(--bad-soft); }
  .checktile.bad .ico { color: var(--bad); }
  .checktile.off { opacity: .75; }
  .checktile .who { display: grid; min-width: 0; }
  .checktile small { color: var(--muted); font-size: 12px; }
  .checktile b { font-weight: 500; white-space: normal; overflow-wrap: anywhere; } /* the reason of a failed step is the point: all of it */
  details.explain { margin-top: 14px; }
  details.explain summary { cursor: pointer; color: var(--muted); font-size: 13px; width: fit-content; }
  details.explain summary:hover { color: var(--text); }
  details.explain .hint { margin: 6px 0 0; }
  .logkinds { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 2px; }
  button.chip { cursor: pointer; border: 1px solid transparent; }
  button.chip[aria-pressed="true"] { border-color: currentColor; }
  ul.logrows li.mark .pdesc { font-weight: 500; }
  .course { margin-top: var(--gap); padding-top: 14px; border-top: 1px solid var(--line); }
  .course .chead { margin-bottom: 4px; }
  .course .sub { font-size: 14px; font-weight: 500; }
  .course > summary { cursor: pointer; list-style: none; }
  .course > summary::-webkit-details-marker { display: none; }
  .course > summary::after { content: "▴"; color: var(--muted); font-size: 12px; margin-left: auto; }
  .course:not([open]) > summary::after { content: "▾"; }
  .course:not([open]) > summary { margin-bottom: 0; }
  .course > .coursectl { margin: 4px 0 10px; }
  .coursectl { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .coursectl .seg { grid-auto-flow: column; width: auto; }
  .coursectl .seg button { min-height: 32px; text-align: center; border-top: 0; border-left: 0; }
  .swstate { color: var(--muted); font-size: 13px; }
  .tiles.tiles3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  @container app (max-width: 560px) { .tiles.tiles3 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .bhist { display: grid; gap: 12px; }
  .bhist .vhead { display: flex; justify-content: space-between; align-items: end; gap: 10px 16px; flex-wrap: wrap; }
  .bhist .vhead small { display: block; margin-top: 2px; }
  .bhgrid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
  @container app (max-width: 720px) { .bhgrid { grid-template-columns: minmax(0, 1fr); } }
  .bhm .bhhead { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
  .bhm .bhnow { font-size: 26px; font-weight: 300; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .bhm.hm-cpu .bhnow { color: var(--accent); }
  .bhm.hm-temp .bhnow { color: var(--warn); } .bhm.hm-ram .bhnow { color: var(--up); }
  .bhplot { display: grid; grid-template-columns: 26px minmax(0, 1fr); gap: 6px; margin-top: 10px; }
  .bhplot .bhy { display: flex; flex-direction: column; justify-content: space-between; font-size: 10px; color: var(--muted); text-align: right; font-variant-numeric: tabular-nums; }
  .bhplot .plot { background: var(--soft); border-radius: 10px; cursor: crosshair; }
  .hspark { display: block; width: 100%; height: 100px; border-radius: 10px; }
  .hspark .hgrid line { stroke: var(--line); stroke-width: 1; vector-effect: non-scaling-stroke; stroke-dasharray: 3 3; }
  .hspark .harea { opacity: .14; stroke: none; }
  .hspark .hline { fill: none; stroke-width: 1.6; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
  .hm-cpu .harea { fill: var(--accent); } .hm-cpu .hline { stroke: var(--accent); }
  .hm-temp .harea { fill: var(--warn); } .hm-temp .hline { stroke: var(--warn); }
  .hm-ram .harea { fill: var(--up); } .hm-ram .hline { stroke: var(--up); }
  .bhm .bhx { display: flex; justify-content: space-between; font-size: 10px; color: var(--muted); margin: 3px 0 0 32px; }
  .bhm .bhstats { display: flex; justify-content: space-between; gap: 8px; margin-top: 10px; font-size: 12px; color: var(--muted); }
  .bhm .bhstats b { color: var(--text); font-weight: 500; font-variant-numeric: tabular-nums; }
  .bhist .coursectl .seg { grid-auto-flow: column; grid-template-columns: none; }
  .bhist .coursectl .seg button { border-top: 0; text-align: center; }
  .bhgrid > .card { margin: 0; align-self: stretch; }
  .bhist .bhnote { background: var(--accent-soft); border-radius: 12px; padding: 10px 14px; font-size: 13px; margin: 0; }
  .swstate.on { color: var(--text); }
  .latrow.ghost { opacity: .55; }
  .latcta { margin-top: 14px; padding: 12px 14px; border-radius: 12px; background: var(--accent-soft); font-size: 13px; }
  .latcta .hint { margin: 6px 0 0; }
  .chead .btn-row { margin-top: 0; }
  .latrow { margin-top: 14px; }
  .latrow:first-child { margin-top: 0; }
  .lathead { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 12px; }
  .lathead small { color: var(--muted); }
  svg.latstrip { display: block; width: 100%; height: 14px; margin-top: 6px; }
  .lat.ok { fill: var(--ok); background: var(--ok); opacity: .8; }
  .lat.slow { fill: var(--warn); background: var(--warn); }
  .lat.fail { fill: var(--bad); background: var(--bad); }
  .lat.none { fill: var(--line); background: var(--line); }
  i.lat { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 6px; }
  .seg.logseg { display: inline-flex; max-width: 100%; overflow-x: auto; scrollbar-width: none; }
  .seg.logseg button { flex: none; }
  @container app (max-width: 600px) { .seg.logseg { display: flex; } .seg.logseg button { flex: 1 0 auto; text-align: center; border-top: 0; border-left: 0; } .seg.logseg button:first-child { border-left: 0; } }
  @container app (max-width: 600px) {
    ul.logrows li { grid-template-columns: 1fr; gap: 2px; }
    ul.logrows .pmap { text-align: left; font-size: 12px; }
  }
  ul.logrows { margin-top: 10px; max-height: 420px; overflow: auto; }
  ul.logrows .pmap { white-space: nowrap; }
  .capbtns { display: flex; gap: 6px; flex-wrap: wrap; }
  /* the ring buffers by recorder, the box first: a soft panel like the form of a single capture */
  .rgdevs { list-style: none; margin: 12px 0 0; padding: 4px 16px; background: var(--soft); border-radius: 14px; }
  div.rgdevs { padding: 12px 16px; }
  div.rgdevs .ringrun { margin: 0; }
  .rgdev { padding: 10px 0; border-top: 1px solid var(--line); }
  .rgdev:first-child { border-top: 0; }
  .rgdevhead { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; min-width: 0; }
  /* the name keeps room for a few words; a long state then moves below it instead of squeezing it */
  .rgdevhead b { font-weight: 500; flex: 1 1 8em; min-width: 0; overflow-wrap: anywhere; }
  .rgdevhead .ico { width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent-hover); flex: none; }
  .rgdevhead .ico svg.i { width: 18px; height: 18px; }
  .rgdev .ringrun { margin: 10px 0 2px 42px; }
  .rgdev p.bad.rgnote { margin: 8px 0 2px 42px; }
  @container app (max-width: 600px) { .rgdev .ringrun, .rgdev p.bad.rgnote { margin-left: 0; } }
  .rgtitle { font-size: 15px; font-weight: 500; margin: 0; color: var(--text); }
  .rgauto > summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 12px; padding: 4px 0; border-radius: 8px; }
  .rgauto > summary::-webkit-details-marker { display: none; }
  .rgsum { flex: 1; min-width: 0; display: grid; gap: 2px; }
  .rgsum small { color: var(--muted); font-size: 13px; overflow-wrap: anywhere; }
  .rgauto .chev { color: var(--muted); display: inline-grid; transition: transform .15s; transform: rotate(-90deg); }
  .rgauto[open] .chev { transform: none; }
  .rgauto[open] .rgsum small { display: none; }
  .rgscope { margin: 10px 0 0; font-size: 13px; }
  .rgend { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--line); }
  .rgend > small { display: block; color: var(--muted); font-size: 12px; margin-top: 6px; }
  .ringset .capbtns .btn { white-space: normal; text-align: center; }
  .capbtns .btn.sm svg.i { width: 16px; height: 16px; }
  .ringrun { margin: 12px 0; }
  .ringrun + .ringrun { border-top: 1px solid var(--line); padding-top: 12px; }
  .ringrun p { margin: 0 0 8px; }
  .ringrun .meter { display: block; margin: 0 0 6px; }
  .ringrun .capbtns { margin-top: 8px; }
  .subtabs { margin-bottom: var(--gap); }
  .capsum { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--line); }
  .sumtiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin: 10px 0 14px; }
  .protobar { display: flex; gap: 2px; height: 10px; border-radius: 6px; overflow: hidden; }
  .protobar i { min-width: 3px; }
  .capsum .s0 { background: var(--accent); } .capsum .s1 { background: light-dark(#7c5cc4, #b7a0ee); } .capsum .s2 { background: var(--warn); } .capsum .s3 { background: var(--ok); } .capsum .s4 { background: var(--muted); }
  .protoleg { list-style: none; display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 8px 0 0; padding: 0; font-size: 13px; }
  .protoleg i { display: inline-block; width: 9px; height: 9px; border-radius: 3px; margin-right: 6px; }
  .protoleg b { font-weight: 500; } .protoleg small { color: var(--muted); }
  .sumh { font-size: 15px; font-weight: 500; margin: 20px 0 6px; }
  .fhead, ul.flows li { display: grid; grid-template-columns: minmax(0, 4fr) 18px minmax(0, 5fr) 120px 90px; gap: 2px 12px; align-items: center; padding-inline: 12px; }
  .fhead { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); padding-bottom: 4px; }
  .fhead span:last-child { text-align: right; }
  ul.flows, ul.dnsgrid { list-style: none; margin: 0; padding: 0; }
  ul.flows li { padding-block: 9px 8px; border-radius: 10px; }
  ul.flows li:nth-child(odd) { background: var(--soft); }
  .fend { display: grid; min-width: 0; overflow-wrap: anywhere; }
  .fend b { font-weight: 500; font-size: 14px; }
  .fend code, .fsvc small, .fsize small { color: var(--muted); font-size: 11.5px; }
  .farrow { color: var(--muted); }
  .fsvc { display: grid; justify-items: start; gap: 2px; min-width: 0; }
  .fsize { display: grid; justify-items: end; font-variant-numeric: tabular-nums; font-weight: 500; }
  .fbar { grid-column: 1 / -1; height: 3px; border-radius: 2px; background: var(--line); }
  .fbar i { display: block; height: 100%; border-radius: 2px; background: var(--accent); }
  ul.dnsgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr)); gap: 0 28px; }
  ul.dnsgrid li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 3px 12px; align-content: start; padding: 7px 0; font-size: 13px; }
  .dname { overflow-wrap: anywhere; } .dn { color: var(--muted); font-variant-numeric: tabular-nums; }
  @container app (max-width: 700px) {
    .fhead, ul.flows .farrow { display: none; }
    ul.flows li { grid-template-columns: minmax(0, 1fr) auto; }
    ul.flows .fend { grid-column: 1; }
    ul.flows .farrow + .fend::before { content: "↔"; color: var(--muted); font-size: 12px; }
    ul.flows .fsize { grid-column: 2; grid-row: 1; } ul.flows .fsvc { grid-column: 2; grid-row: 2; justify-items: end; }
    .sumtiles { gap: 6px; } .sumtiles .pftile { padding: 8px 10px; } .sumtiles .pftile b { font-size: 16px; }
  }
  .capstart { background: var(--soft); border-radius: 14px; padding: 14px 16px; margin: 10px 0 6px; }
  .capstart > .capform { margin: 0; }
  .capex summary { cursor: pointer; color: var(--muted); font-size: 12px; padding: 4px 0; }
  .capex small { display: block; }
  .capstart p.bad a, .ringset p.bad a { color: inherit; }
  .capstart p.bad { color: var(--bad); margin: 8px 0 0; }
  p.bad.rgnote { color: var(--bad); margin: 8px 0; }
  /* the column may not grow with a long filter, which would widen the whole page on a phone */
  ul.capfiles { list-style: none; margin: 8px 0 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
  li.capfile { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px 16px; padding: 12px 14px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); }
  li.capfile:hover { background: var(--soft); }
  /* narrow: two fields beside each other where they are short, and the buttons of a file below it */
  @container app (max-width: 900px) {
    .capform > .c3, .capform > .c5, .capform > .c7 { grid-column: span 6; }
    .capform > .c4, .capform > .c8 { grid-column: 1 / -1; }
    .capform > .num { grid-column: span 6; }
    .trigrow { grid-template-columns: repeat(2, minmax(0, 1fr)); } .trigrow > .rgentity { grid-column: 1 / -1; }
    li.capfile { grid-template-columns: minmax(0, 1fr); }
  }
  @container app (max-width: 600px) {
    .capform > .c3, .capform > .c5, .capform > .c7 { grid-column: 1 / -1; }
    .trigrow, .trigrow.custom { grid-template-columns: minmax(0, 1fr); }
    .bpfrow select { flex: 1 1 100%; }
    .capfoot .btn.p { flex: 1 1 100%; }
    li.capfile .capbtns .btn { flex: 1 1 auto; justify-content: center; min-width: max-content; padding-inline: 8px; }
    li.capfile .capbtns .btn svg.i { display: none; }
  }
  .capmain { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; min-width: 0; }
  .capmain b { font-size: 14px; font-weight: 500; }
  .capmain code { font-size: 12px; color: var(--muted); }
  .capmeta { flex-basis: 100%; display: flex; flex-wrap: wrap; gap: 2px 14px; color: var(--muted); font-size: 12px; }
  ul.ports li.off { opacity: .6; }
  ul.ports .pdesc { font-weight: 500; }
  ul.ports .pmap { color: var(--muted); text-align: right; }
  ul.ports small { grid-column: 1 / -1; color: var(--muted); }
  .dot.on { background: var(--ok); }
  .dot.warn { background: var(--warn); }
  .chip.open { background: var(--warn-soft); color: var(--warn); }
  .chip.part { background: var(--accent-soft); color: var(--accent-hover); }
  .chip.dim { opacity: .55; }
  .chip.proto { background: transparent; border: 1px solid var(--line); color: var(--text); font-family: var(--code-font-family, ui-monospace, monospace); font-size: 11.5px; }
  .pftiles { margin: 4px 0 14px; }
  .pftile { background: var(--soft); border-radius: 14px; padding: 10px 14px; }
  .pftile b { display: block; font-size: 22px; font-weight: 500; line-height: 1.25; }
  .pftile.open b { color: var(--warn); }
  .pftile small { color: var(--muted); font-size: 12px; }
  .pffilters { display: flex; flex-wrap: wrap; gap: 8px; }
  .pffilters .fchip { min-height: 32px; font-size: 13px; }
  .pffilters .fchip em { font-style: normal; color: var(--muted); }
  .pfdev { padding-bottom: 6px; }
  .pfhead { display: flex; align-items: center; gap: 10px; padding-bottom: 10px; }
  .pfhead b { font-weight: 500; }
  .pfhead .sp { flex: 1; }
  .pfrule { display: grid; grid-template-columns: 84px minmax(0, 1fr) auto; gap: 4px 16px; align-items: center; padding: 10px 0; border-top: 1px solid var(--line); }
  .pfstate { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--muted); }
  .pfstate.open { color: var(--warn); }
  .pfstate.part { color: var(--accent-hover); }
  .pfrule.closed .pfname, .pfrule.closed .pfports { color: var(--muted); }
  .pfname { display: grid; min-width: 0; }
  .pfname b { font-weight: 500; }
  .pfname small { color: var(--muted); font-size: 12px; }
  .pfname small .dim { text-decoration: line-through; }
  .pfports { text-align: right; white-space: nowrap; font-size: 15px; }
  .pfports .arrow { color: var(--muted); padding: 0 4px; }
  .pfports small { display: block; color: var(--muted); font-size: 11.5px; }
  .pfnote { margin: 14px 0 0; padding: 10px 12px; border-radius: 12px; font-size: 13px; background: var(--soft); color: var(--muted); }
  .pfnote.warn { background: var(--warn-soft); color: var(--warn); margin: 12px 0 0; }
  @container app (max-width: 720px) {
    .pfrule { grid-template-columns: auto minmax(0, 1fr); }
    .pfrule .pfports { grid-column: 1 / -1; text-align: left; }
  }
  button.linklike { background: none; border: 0; padding: 0; font: inherit; color: var(--accent-hover); cursor: pointer; text-decoration: underline; }
  .hints { padding: 8px 16px; }
  .hintline { display: flex; align-items: center; gap: 10px; margin: 6px 0; font-size: 14px; }
  .hintline.bad { color: var(--bad); }
  .hintline.warn { color: var(--warn); }
  .hintline.info { color: var(--muted); }
  #internet-view .card.hints + .card, #net-view > #hints > .card.hints { margin-bottom: 16px; }
  /* the hints of the network folded to one line: the first one, how many more; open, all of them */
  .hintsum summary { list-style: none; cursor: pointer; min-width: 0; }
  .hintsum summary::-webkit-details-marker { display: none; }
  .hintsum summary .one { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .hintsum summary .all { display: none; flex: 1; color: var(--muted); }
  .hintsum summary .chev { color: var(--muted); display: inline-grid; transition: transform .15s; transform: rotate(-90deg); }
  .hintsum[open] summary .chev { transform: none; }
  .hintsum[open] summary .one, .hintsum[open] summary .chip { display: none; }
  .hintsum[open] summary .all { display: block; }
  .hintsum .hintall .hintline { align-items: flex-start; }
  .hintsum .hintall .hintline > span:first-child { margin-top: 2px; }
  .ihead { display: flex; align-items: center; gap: 12px; }
  .ihead .ico { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent-hover); flex: none; }
  .ihead .who { flex: 1; min-width: 0; }
  .ihead .ico { border-radius: 12px; }
  .chead .stat, .ihead .stat { display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px; border-radius: 14px; font-size: 13px; }
  .chead .stat .sdot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
  .copybtn { display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; color: var(--muted); flex: none; }
  .copybtn svg.i { width: 16px; height: 16px; }
  dd .copybtn { vertical-align: middle; margin-left: 4px; }
  .weblink { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; color: var(--accent); }
  .weblink svg.i { width: 14px; height: 14px; }
  .copybtn:hover { background: var(--accent-soft); color: var(--accent-hover); }
  .label.lq { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .label.lq .chip { text-transform: none; letter-spacing: 0; }
  .ltable { display: grid; grid-template-columns: minmax(110px, 1.2fr) 1fr 1fr; align-items: center; background: var(--soft); border-radius: 12px; padding: 4px 14px; margin-top: 8px; }
  .ltable > * { padding: 9px 0; border-top: 1px solid var(--line-2); min-width: 0; }
  .ltable > .h { border-top: 0; font-size: 12px; color: var(--muted); }
  .ltable > .n { color: var(--muted); }
  .ltable > .n small { display: block; font-size: 12px; }
  .ltable > .v { font-size: 18px; font-weight: 500; font-variant-numeric: tabular-nums; }
  .ltable > .v small { font-size: 12px; font-weight: 400; color: var(--muted); margin-left: 3px; }
  .ltable > .v .s { font-size: 12px; font-weight: 400; color: var(--muted); }
  .ldot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 7px; background: var(--muted); }
  .ldot.ok { background: var(--ok); }
  .ldot.warn { background: var(--warn); }
  .ldot.bad { background: var(--bad); }
  .tile.err small { white-space: normal; }
  .tile.err.warn b { color: var(--warn); }
  @container app (max-width: 420px) { .ltable { grid-template-columns: 1fr 1fr; } .ltable > .n { grid-column: 1 / -1; padding-bottom: 0; } .ltable > .v { border-top: 0; } .ltable > .h:first-child { display: none; } }
  .ihead .who b { display: block; font-size: 18px; font-weight: 500; }
  /* the box: a soft green-teal that reads as "running", next to the blue of the internet card; both fade out to the surface */
  .boxhero { --tone: light-dark(#14806f, #4cc9b0); background: linear-gradient(135deg, color-mix(in srgb, var(--ok-soft) 70%, var(--accent-soft)), transparent 72%), var(--surface); }
  .boxhero .ihead .ico { background: color-mix(in srgb, var(--ok-soft) 60%, var(--accent-soft)); color: var(--ok); }
  .boxhero .ihead .ico { width: 48px; height: 48px; border-radius: 14px; }
  .boxhero .ihead .who b { font-size: 20px; }
  .boxhero .ihead .chip { margin-left: auto; flex: none; }
  .boxhero .tiles { margin-top: 14px; }
  .tile .gauge { display: block; height: 4px; margin-top: 6px; border-radius: 2px; background: var(--line); overflow: hidden; }
  .tile .gauge i { display: block; height: 100%; border-radius: 2px; background: var(--accent); }
  .tile.gv.warn .gauge i { background: var(--warn); }
  .tile.gv.bad .gauge i { background: var(--bad); }
  .tile.gv.warn b { color: var(--warn); }
  .tile.gv.bad b { color: var(--bad); }
  .ihead .who small { color: var(--muted); }
  .stat.warn { background: var(--warn-soft); color: var(--warn); }
  .spark { width: 100%; height: 72px; display: block; margin-top: 8px; }
  .spark line { stroke: var(--line); stroke-width: 1; vector-effect: non-scaling-stroke; }
  .spark path { fill: none; stroke-width: 1.6; vector-effect: non-scaling-stroke; }
  .spark .dn { stroke: var(--accent); }
  .spark .dn-area { stroke: none; fill: color-mix(in srgb, var(--accent) 16%, transparent); }
  .spark .upl { stroke: var(--up); }
  .legend2 { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; color: var(--muted); margin-top: 4px; }
  .legend2 i { display: inline-block; width: 10px; height: 3px; border-radius: 2px; margin-right: 4px; vertical-align: middle; background: var(--accent); }
  .legend2 i.upl { background: var(--up); }
  .legend2 .grow { margin-left: auto; }
  .addrs { list-style: none; margin: 0; padding: 0; font-size: 13px; }
  .addrs li { display: flex; justify-content: space-between; gap: 12px; padding: 6px 0; border-top: 1px solid var(--line); }
  .addrs li:first-child { border-top: 0; }
  .addrs code { overflow-wrap: anywhere; }
  .addrs small { color: var(--muted); text-align: right; flex: none; }
  .dnstile { margin-top: 8px; }
  .dnstile .tlabel { display: block; font-size: 12px; color: var(--muted); margin-bottom: 6px; }
  .dnstile .tlabel small { display: inline; font-size: 12px; }
  .dnscols { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 8px 24px; }
  .dnscol { min-width: 0; }
  .dnsh { display: block; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  .dnsrow { display: flex; align-items: center; gap: 6px; padding: 4px 0; border-top: 1px solid var(--line-2); font-size: 13px; }
  .dnsrow code { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .addrtable { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 13px; margin-top: 8px; }
  .addrtable th { text-align: left; font-weight: 400; font-size: 12px; color: var(--muted); padding: 0 8px 8px 0; }
  .addrtable td { padding: 10px 8px 10px 0; border-top: 1px solid var(--line); vertical-align: top; overflow-wrap: anywhere; }
  .addrtable .when small { display: block; color: var(--muted); }
  .addrtable .badge { margin-left: 6px; font-size: 11px; padding: 1px 6px; border-radius: 4px; background: var(--accent-soft, var(--soft)); color: var(--accent, inherit); }
  .addrtable tr.now td { background: var(--soft); }
  @media (max-width: 640px) {
    .addrtable thead { display: none; }
    .addrtable, .addrtable tbody, .addrtable tr, .addrtable td { display: block; }
    .addrtable tr { border-top: 1px solid var(--line); padding: 8px 0; }
    .addrtable td { border: 0; padding: 2px 8px; background: none !important; }
    .addrtable td[data-label]::before { content: attr(data-label); display: block; font-size: 11px; color: var(--muted); }
  }
  .events { list-style: none; margin: 0; padding: 0; font-size: 13px; }
  .events li { display: flex; gap: 12px; padding: 6px 0; border-top: 1px solid var(--line); }
  .events li:first-child { border-top: 0; }
  .events time { color: var(--muted); width: 18ch; flex: none; font-variant-numeric: tabular-nums; }
  .backdrop { position: fixed; inset: 0; background: rgb(0 0 0 / 40%); display: none; place-items: center; z-index: 20; padding: 16px; }
  .backdrop.open { display: grid; }
  .dialog { width: min(440px, 100%); background: var(--surface); border-radius: 16px; padding: 24px; box-shadow: 0 6px 24px rgb(0 0 0 / 28%); max-height: 90vh; overflow: auto; }
  .dialog h2 { margin-bottom: 8px; }
  /* a field that gets the focus is scrolled above the buttons that stay at the lower edge, not under them */
  .dialog { scroll-padding-bottom: 96px; }
  .dialog ul { margin: 8px 0; padding-left: 20px; max-height: min(40vh, 280px); overflow: auto; }
  .dialog .btn-row { justify-content: flex-end; margin-top: 20px; }
  /* in a long dialog (a short, wide screen) the buttons stay at the lower edge instead of below the fold */
  .dialog.groups .groupform > .btn-row,
  .dialog:not(.adlg) > .btn-row { position: sticky; bottom: -24px; z-index: 3; background: var(--surface); padding: 12px 24px 24px; margin: 8px -24px -24px; }
  .dialog .opt { display: flex; gap: 10px; align-items: flex-start; border: 1px solid var(--line); border-radius: var(--control-radius); padding: 10px 12px; margin-top: 12px; cursor: pointer; }
  .dialog .opt input { margin: 3px 0 0; flex: none; width: 16px; height: 16px; accent-color: var(--bad); }
  .dialog .opt small { display: block; font-size: 12px; color: var(--muted); }
  .dialog .opt:has(input:checked) { border-color: var(--bad); }
  .dialog .opt:has(input:disabled) { cursor: default; color: var(--muted); }
  .toast { position: fixed; left: 50%; bottom: 24px; transform: translate(-50%, 20px); opacity: 0; transition: .2s; background: var(--text); color: var(--surface); padding: 10px 18px; border-radius: 12px; max-width: min(560px, calc(100vw - 32px)); z-index: 30; pointer-events: none; }
  .toast.show { opacity: 1; transform: translate(-50%, 0); }
  :host([compact]) .toast { bottom: 84px; }

  /* the flat list as a table */
  .tablecard { margin-top: var(--gap); overflow: hidden; }
  .listempty { margin-top: var(--gap); }
  .tablewrap { overflow-x: auto; }
  .devtable { width: 100%; border-collapse: collapse; }
  .devtable th { text-align: left; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); font-weight: 600; padding: 0; border-bottom: 1px solid var(--line); white-space: nowrap; background: var(--surface); }
  .devtable th.num, .devtable td.num { text-align: right; }
  .devtable td.vol .vl { display: block; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .devtable td.vol i { font-style: normal; font-weight: 600; }
  .devtable td.vol .vdn { color: var(--accent); }
  .devtable td.vol .vup { color: var(--up); }
  .devtable th > button { font: inherit; letter-spacing: inherit; text-transform: inherit; color: inherit; width: 100%; padding: 10px 12px; display: inline-flex; align-items: center; gap: 6px; text-align: inherit; }
  .devtable th.num > button { justify-content: flex-end; }
  /* before the text, or the room of the unseen arrow sets the head apart from its values */
  .devtable th.num .arrow { order: -1; }
  .devtable th > button:hover, .devtable th[aria-sort="ascending"] > button, .devtable th[aria-sort="descending"] > button { color: var(--accent-hover); }
  .devtable .arrow { width: 0; height: 0; border: 4px solid transparent; opacity: 0; }
  .devtable .arrow.up { border-bottom-color: currentColor; border-top-width: 0; opacity: 1; }
  .devtable .arrow.down { border-top-color: currentColor; border-bottom-width: 0; opacity: 1; }
  .devtable td { padding: 8px 12px; border-bottom: 1px solid var(--line); vertical-align: middle; font-size: 13px; }
  .devtable tbody tr { cursor: pointer; }
  .devtable tbody tr:hover td { background: var(--soft); }
  .devtable tbody tr[aria-current="true"] td { background: var(--accent-soft); }
  .devtable tr.off td { color: var(--muted); }
  .who2 { display: flex; align-items: center; gap: 12px; min-width: 0; }
  .who2 .link { color: var(--muted); display: inline-grid; }
  .who2 .who { min-width: 0; }
  .tlink { font-size: 14px; font-weight: 500; text-align: left; color: var(--text); display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .devtable tr.off .tlink { color: var(--muted); }
  /* a link that is a sentence of its own (under a card, in a note) wraps; only a name in a table or list is cut */
  p .tlink, .issue .tlink { white-space: normal; overflow: visible; text-overflow: clip; }
  .devtable .who small { display: block; color: var(--muted); font-size: 12px; }
  .chips2 { display: inline-flex; gap: 6px; margin-left: 8px; vertical-align: middle; }
  .chips2:empty { display: none; }
  /* narrow, the marks leave the column of the rate and go under the name */
  .chips1 { display: none; }
  /* a chosen table without the column of the rate keeps them there at every width */
  .devtable .chips1.keep:not(:empty) { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 3px; }
  .chip.warn { background: var(--warn-soft); color: var(--warn); }
  .devtable .bars { margin-left: 8px; vertical-align: middle; }
  .hist { width: 112px; }
  svg.spark { width: 96px; height: 26px; display: block; }
  .devtable .spark path { fill: none; stroke: var(--accent); stroke-width: 1.6; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
  .devtable .spark .area { fill: var(--accent); opacity: .12; stroke: none; }
  .devtable .spark.off path { stroke: var(--link); }
  .devtable .spark.off .area { fill: var(--link); }
  .tpager { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px 14px; padding: 10px 16px; color: var(--muted); font-size: 13px; }
  .tpager label { display: flex; align-items: center; gap: 8px; white-space: nowrap; }
  .tpager select { width: auto; min-height: 32px; border: 1px solid var(--input-line); border-radius: 8px; background: var(--surface); padding: 0 8px; }
  .tpager .btn { min-height: 32px; padding: 0 10px; }
  /* the columns go from the right as the room shrinks: volume and last seen first, then address and link, then the sparkline */
  @container app (max-width: 1000px) { .devtable:not(.custom) .wide.num { display: none; } }
  @container app (max-width: 760px) { .devtable:not(.custom) .wide { display: none; } }
  @container app (max-width: 520px) { .devtable:not(.custom) .hist, .devtable:not(.custom) .chips2 { display: none; }
    .devtable:not(.custom) .chips1:not(:empty) { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 3px; }
    .devtable:not(.custom) .chips1 .chip { white-space: normal; line-height: 1.3; padding-top: 2px; padding-bottom: 2px; }
    .devtable:not(.custom) { table-layout: fixed; } .devtable:not(.custom) th:nth-child(4), .devtable:not(.custom) td.num { width: 134px; } .devtable td { padding-left: 8px; padding-right: 8px; } .devtable:not(.custom) td:first-child { overflow: hidden; } .devtable .who2 { min-width: 0; } .devtable .who { min-width: 0; } .devtable .who small { white-space: normal; overflow-wrap: anywhere; } .devtable td.num { white-space: nowrap; font-size: 12px; } }

  /* chosen columns all stay: nothing wraps, the table scrolls sideways when it must; only the line under the name may wrap */
  .devtable.custom td { white-space: nowrap; }
  .devtable.custom td:first-child, .devtable.custom th:first-child { min-width: 160px; }
  .devtable.custom th:not(:has(> button)) { padding: 10px 12px; }
  .devtable.custom .who { max-width: 280px; }
  /* on a phone the name leaves room for the next column */
  @container app (max-width: 520px) { .devtable.custom .who { max-width: 150px; } }
  .devtable.custom .who small { white-space: normal; overflow-wrap: anywhere; }
  .devtable.custom td:has(> .spark) { width: 120px; }

  /* compact: one line per device, so what stands under each other stands side by side */
  .devtable.dense td { padding-top: 4px; padding-bottom: 4px; white-space: nowrap; }
  .devtable.dense .who { display: flex; align-items: center; gap: 6px; overflow: hidden; }
  .devtable.dense .who .tlink, .devtable.dense .who > b { min-width: 4em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .devtable.dense .who small { flex: none; white-space: nowrap; }
  .devtable.dense .who .chips1:not(:empty) { flex: none; flex-wrap: nowrap; margin-top: 0; }
  .devtable.dense .who .btn.known { flex: none; margin-top: 0; }
  .devtable.dense td.vol .vl { display: inline; }
  .devtable.dense td.vol .vl + .vl { margin-left: 8px; }
  .devtable.dense svg.spark { height: 18px; margin-top: 0; }
  .devtable.dense .chip { min-height: 0; line-height: 18px; padding: 0 8px; }
  /* on a phone a mark that finds no room goes to a second line: better than cut off */
  @container app (max-width: 520px) { .devtable.dense .who { flex-wrap: wrap; row-gap: 2px; } .devtable.dense .who .chips1:not(:empty) { flex: 0 1 auto; flex-wrap: wrap; } }
  /* the line is cut off at its edges, so the ring of a focused name is drawn inside */
  .devtable.dense .tlink:focus-visible { outline-offset: -3px; }

  /* the head of every card: the label left, what belongs to the whole card (range, chip, button) right */
  .chead { display: flex; align-items: center; justify-content: space-between; gap: 8px 12px; flex-wrap: wrap; min-height: 34px; margin-bottom: 10px; }
  .chead > .label { flex: 1 1 auto; }
  .chead .seg { grid-auto-flow: column; width: auto; }
  .chead .seg button { min-height: 32px; text-align: center; border-top: 0; }
  /* on a phone a finger needs about 44 px: the look stays, the area to hit grows */
  @container app (max-width: 600px) {
    .chead .seg button { min-height: 44px; }
    .tpager select, .tpager .btn { min-height: 44px; }
    .tpager { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; justify-content: stretch; }
    .tpager label { grid-column: 1 / -1; display: flex; align-items: center; }
    .tpager label select { margin-left: 8px; }
    .switch::before { content: ""; position: absolute; inset: -6px -4px; }
    .hint a, .ahint a, dd a { display: inline-block; padding: 12px 0; margin: -12px 0; }
    .devtable th > button { padding-top: 14px; padding-bottom: 14px; }
    .coursectl .seg button { min-height: 44px; }
    details:not(.moremenu) > summary { padding-block: 12px; margin-block: -12px; }
    .chead > .btn { flex: none; white-space: nowrap; }
    /* the values of the tiles and the name of the box may take a second line instead of ending in dots */
    .tile b, .tile small, .boxhero .ihead .who b { white-space: normal; overflow-wrap: anywhere; }
    .facts .tile b { font-size: 22px; }
    .ph-bar .ph-src { margin: 0; justify-content: flex-start; text-align: left; }
    .stile .s { align-items: flex-start; } .stile .s > .dot { margin-top: 5px; flex: none; }
    /* a row of pages that goes on beyond the edge shows it with a shade at that edge, which goes when it is scrolled to the end */
    .seg.logseg, .ph-seg { background: linear-gradient(to right, var(--surface) 30%, transparent) 0 0 / 28px 100% no-repeat local, linear-gradient(to left, var(--surface) 30%, transparent) 100% 0 / 28px 100% no-repeat local, radial-gradient(farthest-side at 0 50%, var(--shadow-c), transparent) 0 0 / 10px 100% no-repeat scroll, radial-gradient(farthest-side at 100% 50%, var(--shadow-c), transparent) 100% 0 / 10px 100% no-repeat scroll, var(--surface); }
    .seg.logseg, .seg.ph-seg { gap: 0; }
    .seg.logseg button:not([aria-pressed="true"], [aria-checked="true"]), .seg.ph-seg button:not([aria-pressed="true"]) { background: none; }
    .seg.logseg button + button, .seg.ph-seg button + button { box-shadow: -1px 0 var(--input-line); }
    .seg.subtabs { background: linear-gradient(to right, var(--bg) 30%, transparent) 0 0 / 28px 100% no-repeat local, linear-gradient(to left, var(--bg) 30%, transparent) 100% 0 / 28px 100% no-repeat local, radial-gradient(farthest-side at 0 50%, color-mix(in srgb, var(--muted) 45%, transparent), transparent) 0 0 / 10px 100% no-repeat scroll, radial-gradient(farthest-side at 100% 50%, color-mix(in srgb, var(--muted) 45%, transparent), transparent) 100% 0 / 10px 100% no-repeat scroll, var(--bg); }
  }
  .sec > .label { display: flex; align-items: center; min-height: 34px; }
  .trends { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px 24px; margin-top: 8px; }
  .topdev { list-style: none; margin: 8px 0 0; padding: 0; }
  .topdev li { display: grid; grid-template-columns: minmax(90px, 200px) 1fr auto; align-items: center; gap: 12px; padding: 6px 0; border-top: 1px solid var(--line); }
  .topdev li:first-child { border-top: 0; }
  .topdev .tlink { text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .topdev .bar { height: 8px; border-radius: 4px; background: var(--soft); overflow: hidden; }
  .topdev .bar i { display: block; height: 100%; background: var(--accent); }
  .topdev .amount { text-align: right; white-space: nowrap; }
  .topdev small, .vol small { color: var(--muted); font-size: 12px; }
  @media (max-width: 560px) { .topdev li { grid-template-columns: 1fr auto; } .topdev .bar { grid-column: 1 / -1; order: 3; } }
  .volume { margin-top: var(--gap); }
  .vols { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; margin-top: 8px; }
  .vols .vol { display: flex; flex-direction: column; gap: 4px; background: var(--soft); border-radius: 12px; padding: 10px 14px; min-width: 0; }
  .vols b { font-size: 18px; font-weight: 500; line-height: 1.3; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .vols .vpair { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
  .vols .vpair > div { display: flex; flex-direction: column; }
  .vols .vr { text-align: right; }
  .vols .vname { font-size: 14px; font-weight: 500; }
  .vols .vsum { font-size: 16px; }
  .vols .vdu { align-items: baseline; flex-wrap: wrap; font-size: 13px; color: var(--muted); }
  .vols .vdu b { font-size: 14px; color: var(--text); }
  .vols .vdu small { font-size: 11px; color: var(--muted); }
  .vols .vdu .dot { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 5px; vertical-align: -1px; }
  .vols .vdn .dot { background: var(--accent); } .vols .vup .dot { background: var(--up); }
  .vols .vdn, .vols .vup { color: var(--muted); }
  .vols .vsplit { display: flex; height: 10px; border-radius: 5px; overflow: hidden; background: var(--surface); }
  .vols .vsplit i { display: block; height: 100%; }
  .vols .vsplit i.vd { background: var(--accent); }
  .vols .vsplit i.vu { background: var(--up); margin-left: 2px; }
  .vols .vdn { color: var(--accent); }
  .vols .vup { color: var(--up); }
  .vols b i { font-style: normal; font-weight: 600; }
  .vols small { color: var(--muted); font-size: 11px; font-variant-numeric: tabular-nums; }
  .trend .plot { position: relative; touch-action: pan-y; }
  .trend .plot svg { margin: 6px 0 2px; }
  .trend .cursor { position: absolute; top: 6px; height: 90px; width: 0; border-left: 1px dashed var(--muted); pointer-events: none; }
  .trend .tip { position: absolute; top: 10px; transform: translateX(-50%); padding: 3px 8px; border-radius: 8px; background: var(--text); color: var(--bg, #fff); font-size: 12px; font-weight: 500; white-space: nowrap; pointer-events: none; }
  .trend svg { width: 100%; height: 90px; display: block; margin: 6px 0 2px; background: var(--soft); border-radius: 10px; }
  .trend path { fill: none; stroke: var(--accent); stroke-width: 1.8; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
  .trend path.area { fill: var(--accent); opacity: .12; stroke: none; }

  /* address page */
  #addresses-view > * + *, #addresses-view .nlay + * { margin-top: var(--gap); }
  #volume-view > * + *, #ports-view > * + *, #check-view > * + *, #log-view > * + *, #capture-view > * + * { margin-top: var(--gap); }
  .diagrow { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(440px, 100%), 1fr)); gap: var(--gap); align-items: start; }
  .diagrow > .card { margin-top: 0; }
  /* the head: the network like the head of the box page, below it the zones; --z is their number */
  .nhead { --tone: var(--accent); padding: 14px; background: linear-gradient(135deg, color-mix(in srgb, var(--tone) 9%, var(--surface)), var(--surface) 72%); }
  .nhead .ihead .ico { width: 48px; height: 48px; border-radius: 14px; background: color-mix(in srgb, var(--tone) 14%, var(--surface)); color: var(--tone); }
  .nhead .ihead .who b { font-size: 20px; font-variant-numeric: tabular-nums; }
  .nhead .ihead .who small { white-space: normal; }
  .nhead .ihead .who small strong { color: var(--text); font-weight: 600; }
  .nhead .ihead .chip { margin-left: auto; flex: none; }
  .nzones { display: grid; grid-template-columns: repeat(var(--z), minmax(0, 1fr)); gap: 16px 28px; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--line); }
  .nz { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
  .nhead .label { display: flex; align-items: center; gap: 7px; min-height: 28px; font-size: 12px; }
  .nlink, .nfree { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; min-height: 28px; color: var(--accent-hover); font-size: 13px; font-weight: 500; letter-spacing: 0; text-transform: none; }
  .nlink { margin-left: auto; }
  .nfree { align-self: flex-start; }
  .nlink svg.i, .nfree svg.i { width: 14px; height: 14px; }
  .nlink:hover, .nfree:hover { text-decoration: underline; }
  .nz > b { font-size: 26px; font-weight: 300; letter-spacing: -.02em; color: var(--tone); font-variant-numeric: tabular-nums; line-height: 1.25; overflow-wrap: anywhere; }
  .nz > b.long { font-size: 15px; font-weight: 400; letter-spacing: 0; }
  .nz small { display: flex; align-items: center; flex-wrap: wrap; gap: 0 5px; font-size: 12px; color: var(--muted); }
  .nz small strong { color: var(--text); font-weight: 600; }
  .nz small svg.i { width: 14px; height: 14px; }
  .nmeter { display: flex; gap: 1px; height: 6px; border-radius: 3px; overflow: hidden; background: var(--free); }
  .nmeter i { display: block; height: 100%; min-width: 2px; }
  .nmeter .f { background: var(--fixed); }
  .nmeter .d { background: var(--accent); }
  .nmeter .o { background: color-mix(in srgb, var(--accent) 40%, var(--free)); }
  .nmeter .e { background: repeating-linear-gradient(45deg, var(--muted) 0 2px, transparent 2px 4px); }
  .nz .nmeter { margin: 3px 0; }
  .nhead .sw { width: 12px; height: 12px; border-radius: 4px; background: var(--range); border: 1.5px solid var(--range-line); }
  .npool .chead .iconbtn { margin: -6px; }
  .nblocks { padding: 12px 14px; display: flex; align-items: center; gap: 10px 16px; flex-wrap: wrap; }
  .nblocks > div { display: flex; flex-wrap: wrap; gap: 8px; flex: 1; }
  .nblocks button { display: grid; gap: 3px; flex: 1 1 150px; text-align: left; border: 1px solid var(--line); border-radius: 10px; padding: 7px 10px; background: none; }
  .nblocks button:hover { background: var(--soft); }
  .nblocks button[aria-pressed="true"] { border-color: var(--accent); background: var(--accent-soft); }
  .nblocks small { font-size: 12px; color: var(--muted); }
  .nblocks .nmeter { height: 4px; }
  /* side by side under the label: one below the other, eight blocks would fill the screen */
  @container app (max-width: 600px) { .nblocks > div { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); flex-basis: 100%; } .nblocks button { align-content: start; min-width: 0; } }
  /* on a phone a zone is two columns: name, counts and the next free address left, its range right */
  @container app (max-width: 600px) {
    .nhead .ihead { flex-wrap: wrap; row-gap: 8px; }
    .nhead .ihead .who { flex-basis: calc(100% - 60px); }
    .nhead .ihead .chip { margin-left: 60px; }
    .nzones { grid-template-columns: minmax(0, 1fr); gap: 0; margin-top: 10px; padding-top: 0; }
    .nz { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 3px 12px; padding: 10px 0; border-top: 1px solid var(--line); }
    .nz:first-child { border-top: 0; }
    .nz:last-child { padding-bottom: 0; }
    .nz .why, .nz .full, .nz .nmeter { display: none; }
    .nz > * { grid-column: 1; }
    .nz > b { grid-column: 2; grid-row: 1; align-self: center; text-align: right; font-size: 16px; font-weight: 400; letter-spacing: 0; }
    .nz .label { grid-row: 1; }
    .nz .nfree, .nz .nlink { min-height: 44px; margin-block: -8px; }
    .nz > .nfree { grid-column: 2; justify-self: end; }
  }
  .ahint { display: flex; align-items: stretch; border-radius: 12px; font-size: 13px; }
  .ahint.bad { background: var(--bad-soft); color: var(--bad); }
  .ahint.warn { background: var(--warn-soft); color: var(--warn); }
  .ahint.info { background: var(--accent-soft); color: var(--accent-hover); }
  .ahint .hbody { flex: 1; display: flex; gap: 10px; padding: 10px 12px; text-align: left; border-radius: 12px; color: inherit; font: inherit; min-width: 0; }
  .ahints { display: grid; gap: 8px; }
  .ahint.flat { margin-top: 14px; }
  .muted-row { font-size: 12px; color: var(--muted); margin-top: 8px; }
  .muted-row button { color: var(--accent-hover); font-weight: 500; }
  /* the map with the hints and groups, or the chosen address, beside it; narrower, the hints stand above the map */
  .nlay { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--gap); align-items: start; }
  .nlay .card + .card { margin-top: 0; }
  .nmain { padding: 14px; min-width: 0; }
  .nside { display: contents; }
  .nside > .card { min-width: 0; }
  .nhints { order: -1; }
  @container app (min-width: 1000px) {
    .nlay { grid-template-columns: minmax(0, 1fr) 340px; }
    /* below 1181 px the header has two rows, as beside the settings list */
    .nside { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--gap); position: sticky; top: 112px; max-height: calc(100vh - 176px); overflow: auto; border-radius: var(--radius); }
    .nhints { order: 0; }
  }
  @container app (min-width: 1181px) { .nside { top: 72px; max-height: calc(100vh - 136px); } }
  .nhh { display: flex; align-items: center; gap: 10px; width: 100%; padding: 12px 16px; text-align: left; min-height: 48px; }
  .nhh h2 { flex: 1; }
  .nhh > svg.i { color: var(--muted); transition: transform .15s; }
  .nhints.open .nhh > svg.i { transform: rotate(180deg); }
  .nhints .cnt { min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px; display: grid; place-items: center; font-size: 12px; font-weight: 600; background: var(--ok-soft); color: var(--ok); }
  .nhints .cnt.warn { background: var(--warn-soft); color: var(--warn); }
  .nhints .cnt.bad { background: var(--bad-soft); color: var(--bad); }
  .nhints .cnt.info { background: var(--accent-soft); color: var(--accent-hover); }
  .nhb { display: none; padding: 0 16px 12px; }
  .nhints.open .nhb { display: block; }
  .nhints ul, .ngroups ul { list-style: none; margin: 0; padding: 0; }
  .nh { display: flex; gap: 10px; padding: 10px 0; border-top: 1px solid var(--line-2); font-size: 13px; }
  .nh > svg.i { width: 17px; height: 17px; margin-top: 1px; }
  .nh.bad > svg.i { color: var(--bad); }
  .nh.warn > svg.i { color: var(--warn); }
  .nh.info > svg.i { color: var(--accent); }
  .nh > div { flex: 1; min-width: 0; }
  .nh p { margin: 0; overflow-wrap: anywhere; }
  .nh b { font-weight: 500; }
  .njumps { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 7px; }
  .njump { display: inline-flex; align-items: center; gap: 5px; min-width: 0; max-width: 100%; min-height: 28px; padding: 0 9px; border-radius: 8px; font-size: 12px; color: var(--text); background: var(--soft); border: 1px solid var(--line); }
  .njump:hover { border-color: var(--accent); }
  .njump .mono { color: var(--accent-hover); font-size: 12px; }
  .njump .nn { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nx { align-self: flex-start; flex: none; width: 28px; height: 28px; margin: -4px -6px 0 0; border-radius: 8px; display: grid; place-items: center; color: var(--muted); }
  .nx svg.i { width: 15px; height: 15px; }
  .nx:hover { background: var(--soft); color: var(--text); }
  .ngroups, .ndetail { padding: 14px 16px; }
  .nch { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .ngroups p { margin: 6px 0 0; font-size: 13px; }
  .ngroups li { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-top: 1px solid var(--line-2); }
  .ngroups li:first-child { border-top: 0; }
  .ngroups li > i { flex: none; width: 4px; height: 28px; border-radius: 2px; background: var(--bc); }
  .ngroups .gn { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .ngroups .gn b { display: block; font-weight: 500; }
  .ngroups small { font-size: 12px; color: var(--muted); }
  .ngroups .gm { flex: none; width: 84px; display: grid; gap: 4px; text-align: right; }
  .ngroups .nmeter i { background: var(--bc); }
  .ngroups .nmeter i.held { background: color-mix(in srgb, var(--bc) 35%, transparent); }
  .ngroups .nmeter i[style="width:0.00%"] { display: none; }
  @container app (max-width: 600px) {
    .nmain { padding: 12px; }
    .njump { min-height: 36px; }
    .ngroups .nlink { min-height: 44px; margin-block: -8px; }
    .nx { width: 40px; height: 40px; }
  }
  .ntools { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 10px; }
  .ntools .search { flex: 1 1 200px; min-width: 0; }
  .nview { display: flex; flex: none; width: auto; }
  .nview button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 34px; }
  .nview svg.i { width: 16px; height: 16px; }
  .achips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .nsep { width: 1px; height: 20px; background: var(--line); margin: 0 4px; }
  .achip .nb.mini[data-s="free"] { background: var(--free); border-color: var(--input-line); }
  .nhits { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 10px; font-size: 12px; color: var(--muted); }
  .nhits .br { flex-basis: 100%; }
  .pheadrow .btn .xs { display: none; }
  .achip { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 12px; border-radius: 16px; border: 1px solid var(--line); background: var(--surface); font-size: 13px; color: var(--text); }
  .achip[aria-pressed="true"] { border-color: var(--accent); background: var(--accent-soft); }
  .achip em { font-style: normal; color: var(--muted); }
  /* the tile of an address: filled online, an outline offline, dashed for what the user or the box holds back */
  .nb { display: flex; flex-direction: column; align-items: center; justify-content: center; width: 100%; height: 34px; border-radius: 8px; border: 1.5px solid transparent; font-size: 11.5px; line-height: 1.15; font-variant-numeric: tabular-nums; color: var(--muted); min-width: 0; overflow: hidden; }
  .nb b { font-weight: 500; }
  .nb svg.i { width: 11px; height: 11px; stroke-width: 2.4; }
  .nb[data-s="box"] svg.i { width: 17px; height: 17px; stroke-width: 2; }
  .nb[data-s="free"] b { font-weight: 400; }
  .nb[data-s="fix"], .nb[data-s="box"], .nb[data-s="vpn"] { background: var(--fixed); color: var(--on-fixed); }
  .nb[data-s="dyn"] { background: var(--accent); color: var(--on-accent); }
  .nb[data-s="offfix"], .nb[data-s="offvpn"] { background: var(--surface); border-color: var(--fixed); color: var(--fixed); }
  .nb[data-s="off"] { background: var(--surface); border-color: var(--accent); color: var(--accent-hover); }
  .nb[data-s="plan"], .nb[data-s="hold"], .nb[data-s="ext"] { background: var(--surface); border: 1.5px dashed var(--muted); color: var(--neutral-text); }
  .nb[data-s="res"] { background: var(--surface); border: 1.5px dashed var(--fixed); color: var(--fixed); }
  .nb[data-s="na"] { opacity: .35; }
  .nb.mini { display: inline-flex; width: 16px; height: 16px; border-radius: 4px; flex: none; }
  .nb.mini svg.i { width: 9px; height: 9px; }
  .nmap { margin-top: 12px; }
  .nr { display: grid; grid-template-columns: 30px repeat(10, minmax(0, 1fr)) 10px repeat(10, minmax(0, 1fr)); }
  .nmap[style*="--c:10"] .nr { grid-template-columns: 30px repeat(10, minmax(0, 1fr)); }
  .rl { font-size: 11px; color: var(--muted); align-self: center; font-variant-numeric: tabular-nums; margin-top: -4px; }
  .nc { position: relative; padding: 2px 2px 7px; min-width: 0; z-index: 0; }
  .gap { position: relative; }
  .nc.in, .gap.in { background: var(--range); }
  .nc.in::before, .gap.in::before { content: ""; position: absolute; inset: 0; border: 0 solid var(--range-line); pointer-events: none; border-radius: inherit; }
  .nc.t::before, .gap.t::before { border-top-width: 1.5px; }
  .nc.b::before, .gap.b::before { border-bottom-width: 1.5px; }
  .nc.l::before { border-left-width: 1.5px; }
  .nc.r::before { border-right-width: 1.5px; }
  .nc.t.l { border-top-left-radius: 10px; }
  .nc.t.r { border-top-right-radius: 10px; }
  .nc.b.l { border-bottom-left-radius: 10px; }
  .nc.b.r { border-bottom-right-radius: 10px; }
  .nmap.draft .in::before { border-style: dashed; border-color: var(--accent); }
  .nc:hover { z-index: 2; }
  .nc:hover .nb { box-shadow: 0 0 0 2px var(--accent); }
  .nc:hover .nb[data-s="free"] { background: var(--surface); }
  .nc.sel { z-index: 3; }
  .nc.sel .nb { box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--text); }
  .nc:focus-visible { outline: 0; z-index: 4; }
  .nc:focus-visible .nb { outline: 3px solid var(--focus); outline-offset: 1px; }
  .nc.dim .nb, .nc.dim .mw, .nc.dim .mo, .nc.dim .mn, .nc.away .nb, .nc.away .mw, .nc.away .mo, .nc.away .mn { opacity: .16; }
  .nmap .gl { position: absolute; left: 0; right: 0; bottom: 2px; height: 3px; background: var(--bc); }
  .nmap .gl.s { left: 3px; border-radius: 2px 0 0 2px; }
  .nmap .gl.e { right: 3px; border-radius: 0 2px 2px 0; }
  .nmap .gl.s.e { border-radius: 2px; }
  /* the names view: who has the address under its number, the rows with nothing in them folded into a line */
  .nmap.names .nb { height: 42px; align-items: flex-start; padding: 0 6px; }
  .nmap.names .nb b { font-size: 11px; opacity: .85; }
  .nmap.names .nm { width: 100%; font-size: 11.5px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: left; }
  .nmap.names .nb > svg.i { position: absolute; right: 8px; top: 8px; }
  .nmap.names .nb[data-s="box"] > svg.i { width: 13px; height: 13px; }
  .nfold { display: flex; align-items: center; gap: 8px; width: calc(100% - 30px); margin-left: 30px; min-height: 30px; padding: 0 10px; font-size: 12px; color: var(--muted); text-align: left; }
  .nfold svg.i { width: 14px; height: 14px; }
  .nfold:hover { color: var(--text); }
  .nfold.in { background: var(--range); border: 0 solid var(--range-line); border-width: 0 1.5px; }
  .nfold.in.t { border-top-width: 1.5px; border-radius: 10px 10px 0 0; }
  .nfold.in.b { border-bottom-width: 1.5px; border-radius: 0 0 10px 10px; }
  .nfold.in.t.b { border-radius: 10px; }
  .nfold.in { position: relative; }
  .nfold.tp::before, .nfold.bp::after { content: ""; position: absolute; border-top: 1.5px solid var(--range-line); pointer-events: none; }
  .nfold.tp::before { top: 0; left: 0; width: calc(var(--t) * 10%); }
  .nfold.bp::after { bottom: 0; right: 0; left: calc(var(--b) * 10%); }
  .nmap.draft .nfold.tp::before, .nmap.draft .nfold.bp::after { border-top: 1.5px dashed var(--accent); }
  .ntip { position: fixed; z-index: 15; pointer-events: none; display: grid; max-width: min(280px, calc(100vw - 16px)); padding: 7px 11px; border-radius: 9px; background: var(--text); color: var(--surface); font-size: 13px; overflow-wrap: anywhere; }
  .ntip[hidden] { display: none; }
  .ntip b { font-weight: 500; }
  .ntip small, .ntip .mono { font-size: 12px; opacity: .8; }
  .mw { position: absolute; top: -2px; right: -1px; width: 14px; height: 14px; border-radius: 50%; background: var(--mark); color: var(--on-mark); font-size: 10px; line-height: 14px; font-weight: 700; font-style: normal; text-align: center; box-shadow: 0 0 0 1.5px var(--surface); }
  .mo { position: absolute; top: 2px; right: 2px; width: 9px; height: 9px; border-radius: 50%; border: 2px solid var(--mark); background: var(--surface); }
  .mn { position: absolute; top: 2px; left: 2px; border: 5px solid; border-color: var(--note-mark) transparent transparent var(--note-mark); border-top-left-radius: 7px; }
  .nlegend { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-top: 12px; font-size: 12px; color: var(--muted); }
  .nlegend span { display: inline-flex; align-items: center; gap: 6px; }
  .nlegend i:not(.nb) { position: static; flex: none; }
  .lp { width: 18px; height: 13px; border-radius: 4px; background: var(--range); border: 1.5px solid var(--range-line); }
  .draft + .nlegend .lp { border: 1.5px dashed var(--accent); }
  .lg { width: 18px; height: 3px; border-radius: 2px; background: var(--b2); }
  /* on a phone the ten addresses of a row take the whole width: no numbers in front, tiles a finger can hit */
  @container app (max-width: 600px) {
    .achip { min-height: 40px; padding: 0 10px; }
    .ntools .search { flex-basis: 100%; }
    .nview { flex: 1; }
    .nview button { flex: 1; min-height: 40px; }
    .nsep { display: none; }
    .pheadrow .btn .xl { display: none; }
    .pheadrow .btn .xs { display: inline; }
    .rl { display: none; }
    .nmap[style*="--c:10"] .nr { grid-template-columns: repeat(10, minmax(0, 1fr)); }
    .nmap .nb { height: 37px; font-size: 12px; }
    .nlegend { gap: 6px 12px; }
  }
  .dialog.adlg { width: min(460px, 100%); padding: 14px 22px 20px; }
  .adnav { display: flex; align-items: center; gap: 4px; margin: 0 -8px 8px; }
  .adnav .sp { flex: 1; }
  .adetail .dupw { margin: 0 0 10px; }
  .adnav .iconbtn svg.i { width: 20px; height: 20px; }
  .ndetail .adnav { margin: -6px -8px 4px; }
  @container app (max-width: 600px) { #a-detail { align-items: end; padding: 0; } .dialog.adlg { width: 100%; border-radius: 20px 20px 0 0; max-height: 88vh; } }
  .adetail h2 { display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 500; margin: 0 0 10px; }
  .adetail .big { font-size: 18px; font-weight: 500; overflow-wrap: anywhere; }
  .adetail dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; margin: 12px 0 0; }
  .adetail dt { color: var(--muted); }
  .adetail dd { margin: 0; text-align: right; overflow-wrap: anywhere; }
  .adetail .small { font-size: 12px; margin-top: 10px; }
  .adetail .spaced { display: block; margin-top: 14px; }
  .adetail .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
  .adetail .soon { font-size: 12px; color: var(--muted); margin: 8px 0 0; }
  .badge { display: inline-block; padding: 1px 9px; border-radius: 10px; font-size: 12px; font-weight: 500; background: var(--soft); color: var(--muted); }
  .badge.dyn { background: var(--accent-soft); color: var(--accent-hover); }
  .badge.fix { background: var(--fixed-soft); color: var(--fixed); }
  .badge.ok { background: var(--ok-soft); color: var(--ok); }
  .badge.warn { background: var(--warn-soft); color: var(--warn); }
  .badge.bad { background: var(--bad-soft); color: var(--bad); }
  .afield { display: grid; gap: 4px; margin-top: 14px; }
  .afield label { font-size: 12px; color: var(--muted); }
  .afield input, .afield textarea, .afield select { font: inherit; color: var(--text); background: var(--surface); border: 1px solid var(--input-line); border-radius: var(--control-radius); padding: 8px 10px; width: 100%; }
  .afield textarea { min-height: 64px; resize: vertical; }
  .sortb { font: inherit; color: inherit; letter-spacing: inherit; text-transform: inherit; cursor: pointer; }
  @container app (max-width: 600px) { .sortb { padding-block: 14px; margin-block: -14px; } }
  .sortb i { font-style: normal; margin-left: 4px; color: var(--accent); }
  th[aria-sort="ascending"] .sortb, th[aria-sort="descending"] .sortb { color: var(--text); }
  .st { display: inline-flex; flex-wrap: wrap; align-items: center; color: var(--muted); }
  .st.on { color: var(--ok); }
  .st .dot { width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; background: transparent; box-shadow: inset 0 0 0 1.5px var(--muted); }
  .st .dot.on { background: var(--ok); box-shadow: none; }
  .st small { flex-basis: 100%; margin: 1px 0 0 14px; font-size: 12px; color: var(--muted); }
  .nlistbox { container: nlist / inline-size; }
  .nlist { width: 100%; border-collapse: collapse; margin-top: 10px; table-layout: fixed; }
  .nlist th { text-align: left; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); font-weight: 500; padding: 8px; border-bottom: 1px solid var(--line); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nlist th.ad { width: 190px; }
  .nlist th.vend { width: 15%; }
  .nlist th.grp { width: 13%; }
  .nlist th.kd { width: 112px; }
  .nlist th.stt { width: 140px; }
  .nlist td { padding: 6px 8px; border-top: 1px solid var(--line-2); height: 52px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nlist td.kd { white-space: normal; }
  .nlist small { display: block; font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; }
  .nrow { cursor: pointer; }
  .nrow:hover td { background: var(--soft); }
  .nrow[aria-current="true"] td { background: var(--accent-soft); }
  .nrow:focus-visible { outline: 3px solid var(--focus); outline-offset: -3px; }
  .nrow .nb { display: inline-flex; width: 38px; height: 30px; vertical-align: middle; margin-right: 10px; }
  .nlist .name b { font-weight: 500; }
  .nline { display: flex; align-items: center; }
  .nline b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nrow.off .name b, .nlist td.vend { color: var(--muted); }
  .nlist .only-n, .nlist .only-m, .nlist .og { display: none; }
  .nlist .nzr td { height: 30px; padding: 4px 8px; font-size: 12px; color: var(--muted); background: var(--soft); }
  .nlist .nzr.pool td { background: var(--range); }
  .nzr b { color: var(--text); font-weight: 500; }
  .ng { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; }
  .ng i { width: 4px; height: 16px; border-radius: 2px; flex: none; }
  .ng span { overflow: hidden; text-overflow: ellipsis; }
  .nflag { flex: none; cursor: help; }
  .nflag svg.i { width: 15px; height: 15px; margin-left: 6px; vertical-align: -3px; }
  .nflag.warn { color: var(--warn); }
  .nflag.bad { color: var(--bad); }
  .nnote svg.i { width: 11px; height: 11px; margin-right: 4px; }
  .nsort { display: none; }
  /* beside the side column the list has less room than the panel: columns go before the name does */
  /* a hidden column keeps its cells at no width: rows that span columns would else open a column of their own */
  @container nlist (max-width: 820px) {
    .nlist th.vend { width: 0; }
    .nlist .vend { padding-inline: 0; }
    .nlist .vend > * { display: none; }
    .nlist td.vend { font-size: 0; }
    .nlist .only-m { display: block; }
    /* a dropped column is still sorted by: the choice stands in for its head */
    .nsort { display: flex; align-items: center; gap: 10px; margin-top: 12px; font-size: 13px; color: var(--muted); }
    .nsort select { flex: 1; min-width: 0; min-height: 44px; font: inherit; color: var(--text); background: var(--surface); border: 1px solid var(--input-line); border-radius: var(--control-radius); padding: 0 10px; }
  }
  @container nlist (max-width: 660px) {
    .nlist th.grp { width: 0; }
    .nlist .grp { padding-inline: 0; font-size: 0; }
    .nlist .grp > * { display: none; }
    .nlist .og { display: inline; }
    .nlist .ov + .og::before { content: " · "; }
  }
  @container app (max-width: 700px) {
    .nlist, .nlist tbody { display: block; }
    .nlist thead { display: none; }
    .nlist tr { display: flex; align-items: center; border-top: 1px solid var(--line-2); padding: 7px 0; }
    .nlist td { display: block; border: 0; height: auto; padding: 0; }
    .nlist .vend, .nlist .grp, .nlist .kd, .nlist .ipt { display: none; }
    .nlist td.name { flex: 1; min-width: 0; }
    .nlist .only-n { display: block; }
    .nlist .only-m { display: none; }
    .nlist td.stt { flex: none; max-width: 45%; text-align: right; font-size: 13px; padding-left: 8px; white-space: normal; }
    .nlist .stt .st { justify-content: flex-end; }
    .nlist .stt small { margin: 0; }
    .nlist .nzr { padding: 0; border: 0; }
    .nlist .nzr td { width: 100%; padding: 6px 10px; height: auto; border-radius: 6px; }
  }
  .btn .count { display: inline-grid; place-items: center; min-width: 18px; height: 18px; padding: 0 5px; margin: 0; border-radius: 9px; background: var(--accent-soft); color: var(--accent-hover); font-size: 11px; font-weight: 500; }
  .dialog.groups { width: min(540px, 100%); }
  .groups .ghead { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
  .groups .ghead .hint { margin: 4px 0 0; }
  .groups .x { color: var(--muted); padding: 4px 8px; border-radius: 8px; flex: none; }
  .groups .x:hover { background: var(--bad-soft); color: var(--bad); }
  /* on a phone a finger needs about 44 px: the look stays, the area to hit grows */
  @container app (max-width: 600px) {
    .routeform input:not([type="checkbox"]):not([type="radio"]), .routeform select { min-height: 44px; }
    .groups .x { position: relative; }
    .groups .x::after { content: ""; position: absolute; inset: -8px -4px; }
    .groups .afield input:not([type="checkbox"]):not([type="radio"]):not([type="color"]), .adlg .afield input:not([type="checkbox"]):not([type="radio"]) { min-height: 44px; }
    .swatch input { inset: -9px; width: calc(100% + 18px); height: calc(100% + 18px); }
  }
  .groups .ghead .x:hover { background: var(--neutral-soft); color: var(--text); }
  .agroups { list-style: none; margin: 14px 0 4px; padding: 0; max-height: 240px; overflow: auto; }
  .agroup { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line); }
  .agroup:first-child { border-top: 0; }
  .agroup > i { width: 10px; height: 28px; border-radius: 5px; flex: none; }
  .agroup .gname { flex: 1; min-width: 0; }
  .agroup .gname b { display: block; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .agroup .gname small { display: block; color: var(--muted); font-size: 12px; }
  .agroup .mono { white-space: nowrap; font-size: 13px; }
  .kinds { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 6px 0 14px; }
  .kind { position: relative; display: flex; gap: 10px; align-items: flex-start; padding: 10px; border: 1px solid var(--input-line); border-radius: 12px; cursor: pointer; background: var(--surface); }
  .kind input { position: absolute; opacity: 0; inset: 0; margin: 0; cursor: pointer; }
  .kind:has(input:checked) { border-color: var(--accent); background: var(--accent-soft); box-shadow: 0 0 0 1px var(--accent); }
  .kind:has(input:focus-visible) { outline: 3px solid var(--focus); outline-offset: 2px; }
  .kind b { display: block; font-weight: 500; font-size: 13px; }
  .kind small { display: block; color: var(--muted); font-size: 12px; }
  .ks { width: 16px; height: 16px; border-radius: 4px; flex: none; margin-top: 2px; }
  .ks.plan { border: 2px dashed var(--ok); }
  .ks.hold { background: repeating-linear-gradient(45deg, var(--warn) 0 3px, transparent 3px 6px); border: 1px solid var(--warn); }
  .ks.ext { border: 2px solid var(--muted); background: radial-gradient(circle, var(--muted) 2px, transparent 2.5px); }
  .entryform { border-top: 0; margin-top: 12px; padding-top: 0; }
  .entryinfo { margin: 12px 0; padding: 10px 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); display: grid; gap: 6px; }
  @media (max-width: 520px) { .kinds { grid-template-columns: 1fr; } }
  .nexp .hint { margin-top: 6px; }
  .nexp .aopts { flex-direction: column; margin-top: 14px; }
  .groups .x svg.i { display: block; width: 16px; height: 16px; }
  .gnone { margin: 14px 0 4px; }
  .groupform { border-top: 1px solid var(--line); margin-top: 8px; padding-top: 14px; }
  .groupform h3 { font-size: 15px; font-weight: 500; margin: 0 0 10px; }
  .gfields { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
  .gprev { margin: 6px 0 12px; font-size: 12px; color: var(--muted); min-height: 1.4em; }
  .gprev.ok { color: var(--ok); }
  .swatches { display: flex; gap: 10px; margin-top: 4px; }
  .swatch { position: relative; width: 26px; height: 26px; cursor: pointer; }
  .swatch input { position: absolute; inset: 0; opacity: 0; margin: 0; cursor: pointer; }
  .swatch i { display: block; width: 100%; height: 100%; border-radius: 50%; }
  .swatch input:checked + i { box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--text); }
  .swatch input:focus-visible + i { outline: 3px solid var(--focus); outline-offset: 4px; }
  .groupform .btn-row { justify-content: flex-end; margin-top: 12px; }
  @media (max-width: 520px) { .gfields { grid-template-columns: 1fr; } }
  .formmsg { font-size: 12px; min-height: 16px; margin-top: 8px; color: var(--bad); }
  .poolform { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; margin-top: 12px; }
  .poolform .afield { margin-top: 0; width: 90px; }
  .poolform .btn.p { margin-left: auto; }
  .poolform .poolbase { padding-bottom: 10px; color: var(--muted); }
  .poolform.wide .afield { width: 150px; }
  .ablock .afield { margin-top: 0; max-width: 360px; }
  .ablock .hint { margin-bottom: 0; }
  .aopts { display: flex; flex-wrap: wrap; gap: 8px 20px; margin: 4px 0 12px; }
  .acheck { display: inline-flex; align-items: center; gap: 8px; cursor: pointer; }
  /* box, Wi-Fi and switching over */
  .dot.warn { background: var(--warn); }
  .dot.bad { background: var(--bad); }
  #migbanner .banner { margin-bottom: 12px; }
  #box-view > * + *, #wlan-view > * + *, #migrate-view > * + * { margin-top: var(--gap); }
  #box-view .two > .card { margin-top: 0; }
  .bad-ico { color: var(--bad); display: inline-flex; }
  .tile .na { color: var(--muted); font-weight: 400; font-size: 14px; }
  .tiles.counter b { font-variant-numeric: tabular-nums; }
  dl.kv { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px 14px; align-items: baseline; font-size: 13px; }
  dl.kv dd { text-align: right; }
  .act { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 12px 0; border-top: 1px solid var(--line); }
  .sec > .label + .act { border-top: 0; padding-top: 0; }
  .act .ico { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: var(--soft); color: var(--muted); }
  .act b { font-weight: 500; display: block; }
  .act small { color: var(--muted); font-size: 12px; display: block; }
  @container app (max-width: 520px) { .act { grid-template-columns: 40px minmax(0, 1fr); } .act .btn { grid-column: 1 / -1; } }
  .progress { display: grid; gap: 10px; padding: 14px; border-radius: 14px; background: var(--accent-soft); color: var(--accent-hover); margin-top: 12px; }
  .progress.ok { background: var(--ok-soft); color: var(--ok); }
  .progress.bad { background: var(--bad-soft); color: var(--bad); }
  .progress small, .progress dl { color: var(--text); }
  .progress ol { margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; font-size: 13px; }
  .progress li { display: flex; gap: 8px; align-items: center; color: var(--text); }
  .progress li.done .dot { background: var(--ok); }
  .progress li.now .dot { background: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 30%, transparent); }
  .progress .bar { height: 6px; border-radius: 3px; background: color-mix(in srgb, currentColor 18%, transparent); overflow: hidden; }
  .progress .bar i { display: block; height: 100%; background: currentColor; border-radius: 3px; }
  .switch.busy::after { animation: pulse 1s infinite; }
  @keyframes pulse { 50% { opacity: .4; } }
  @media (prefers-reduced-motion: reduce) { .switch.busy::after { animation: none; } }
  .net { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; gap: 4px 14px; align-items: center; padding: 12px 0; border-top: 1px solid var(--line); }
  .sec > .label + .net, .sec > .hintline + .net, .net.first { border-top: 0; padding-top: 0; }
  .net .ico { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent-hover); }
  .net.off .ico { background: var(--soft); color: var(--muted); }
  .net.off .n { color: var(--muted); }
  .net .n b { font-weight: 500; display: block; overflow-wrap: anywhere; }
  .net .n b .muted { font-weight: 400; }
  .net .n small { color: var(--muted); font-size: 12px; display: flex; flex-wrap: wrap; gap: 2px 10px; }
  .net .end { display: flex; align-items: center; gap: 10px; }
  .net .end .chip { display: none; }
  @container app (min-width: 640px) { .net .end .chip { display: inline-flex; } }
  .guest { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; align-items: start; }
  .guest.withqr { grid-template-columns: minmax(0, 1fr) 232px; }
  .guest > div:first-child { display: flex; flex-direction: column; gap: 16px; align-items: flex-start; min-width: 0; }
  .guest > div:first-child .btn-row { margin: 0; width: 100%; }
  .guest .net { grid-template-columns: 40px minmax(0, 1fr) auto; width: 100%; gap: 4px 14px; }
  .guest .net small span + span::before { content: "·"; margin-right: 10px; }
  .gdev { display: grid; gap: 8px; width: 100%; padding-top: 14px; border-top: 1px solid var(--line); }
  .gchips { display: flex; flex-wrap: wrap; gap: 6px; }
  .gchip { display: inline-flex; align-items: center; gap: 7px; min-height: 30px; padding: 0 12px; border-radius: 15px; border: 1px solid var(--line); background: var(--surface); color: inherit; font: inherit; font-size: 13px; white-space: nowrap; cursor: pointer; }
  .gchip:hover { background: var(--soft); }
  .gmore { align-self: center; color: var(--muted); font-size: 12px; }
  .gfoot { margin: 16px 0 0; display: flex; gap: 6px; align-items: flex-start; max-width: none; font-size: 12px; }
  .gfoot svg { flex: none; width: 14px; height: 14px; margin-top: 1px; }
  .guest .btn.on { background: var(--accent-soft); color: var(--accent-hover); border-color: transparent; }
  @container app (max-width: 720px) { .guest.withqr { grid-template-columns: minmax(0, 1fr); } }
  .qrbox { border: 1px solid var(--line); border-radius: 14px; padding: 14px; display: grid; justify-items: center; align-content: center; gap: 12px; background: var(--soft); text-align: center; }
  .qr { width: 180px; height: 180px; background: #fff; border-radius: 10px; padding: 8px; box-sizing: border-box; }
  .qr img { width: 100%; height: 100%; display: block; image-rendering: pixelated; }
  /* a short screen (a phone in landscape): the code smaller, so that the password under it is in view too */
  @media (max-height: 480px) { .qr { width: 140px; height: 140px; } }
  .qrveil { width: 180px; min-height: 132px; box-sizing: border-box; border-radius: 10px; display: grid; place-items: center; gap: 6px; background: repeating-linear-gradient(45deg, var(--neutral-soft) 0 8px, var(--soft) 8px 16px); color: var(--muted); font-size: 13px; padding: 12px; }
  .secret { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: center; }
  .secret .mono { font-size: 15px; letter-spacing: .04em; padding: 4px 10px; border-radius: 8px; background: var(--surface); border: 1px solid var(--line); overflow-wrap: anywhere; }
  .iconbtn[aria-pressed="true"] { color: var(--accent-hover); background: var(--accent-soft); }
  .dialog .field { display: grid; gap: 4px; margin-top: 12px; }
  .pw { display: flex; align-items: center; border: 1px solid var(--input-line); border-radius: var(--control-radius); background: var(--surface); padding-right: 2px; }
  .pwgap { flex: none; width: 40px; } /* the repeat field is as wide as the first, which carries the eye button */
  .pw:focus-within { outline: 3px solid var(--focus); outline-offset: 1px; }
  .pw input { flex: 1; min-width: 0; height: 40px; border: 0; background: transparent; padding: 0 10px; outline: none; font: inherit; color: inherit; font-family: var(--code-font-family, ui-monospace, monospace); }
  .rules { list-style: none; margin: 10px 0 0; padding: 0; display: grid; gap: 4px; font-size: 13px; }
  .dialog ul.rules { padding-left: 0; max-height: none; }
  .rules li { display: flex; gap: 8px; align-items: center; color: var(--muted); }
  .rules li::before { content: "○"; width: 14px; text-align: center; }
  .rules li.ok { color: var(--ok); }
  .rules li.ok::before { content: "✓"; }
  .rules li.bad { color: var(--bad); }
  .rules li.bad::before { content: "✕"; }
  .dialog .msg { color: var(--bad); font-size: 13px; min-height: 18px; margin: 10px 0 0; }
  .banner { display: flex; flex-wrap: wrap; gap: 10px 14px; align-items: center; padding: 14px 16px; border-radius: var(--radius); background: var(--warn-soft); color: var(--warn); border: 1px solid color-mix(in srgb, var(--warn) 30%, transparent); }
  .mfailed { margin: 6px 0 0; padding: 0; list-style: none; font-size: 13px; color: var(--text); }
  .mfailed li { margin: 6px 0; overflow-wrap: anywhere; }
  .mfailed .mono { display: block; font-size: 12px; }
  .mfailed li > span:not(.mono) { display: block; color: var(--muted); font-size: 12px; }
  .banner + .banner { margin-top: 12px; }
  .banner > svg { flex: none; }
  .banner > div:not(.btn-row) { flex: 1 1 220px; min-width: 0; }
  .banner.info { background: var(--accent-soft); color: var(--accent-hover); border-color: color-mix(in srgb, var(--accent) 30%, transparent); }
  .banner b { display: block; color: var(--text); font-weight: 500; }
  .banner span.t { color: var(--text); font-size: 13px; }
  .banner .btn-row { margin: 0; justify-content: flex-start; }
  @container app (max-width: 700px) { .banner .btn-row { flex: 1 1 100%; } }
  /* on a phone the note is the title and the buttons: the explanation is on the page it leads to */
  @container app (max-width: 520px) { .banner { padding: 10px 14px; gap: 6px 12px; } .banner span.t { display: none; } #migbanner .banner { margin-bottom: 12px; } }
  .filters { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 10px; }
  .mtable { container: mtable / inline-size; border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
  .mtable .grp { padding: 8px 14px; background: var(--soft); font-size: 11px; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); display: flex; justify-content: space-between; gap: 8px; }
  .mlist { list-style: none; margin: 0; padding: 0; }
  .mrow { display: grid; grid-template-columns: minmax(0, 1fr) 20px minmax(0, 1fr) 150px; gap: 4px 12px; align-items: center; padding: 10px 14px; border-top: 1px solid var(--line); }
  .mhead { font-size: 11px; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); border-top: 0; padding-top: 8px; padding-bottom: 8px; }
  .mrow .ent { min-width: 0; }
  .mrow .ent b { display: block; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mrow .ent .mono { display: block; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }
  .mrow .ent b.mono { color: var(--text); font-size: 13px; }
  .mrow .arrow { color: var(--muted); text-align: center; }
  .mrow .why { grid-column: 1 / -1; font-size: 12px; color: var(--muted); min-width: 0; overflow-wrap: anywhere; }
  .mrow .why.warn { color: var(--warn); }
  .mrow .why.bad { color: var(--bad); }
  .mrow.dim .ent b, .mrow.dim .ent b.mono { color: var(--muted); font-weight: 400; }
  @container mtable (max-width: 620px) {
    .mhead { display: none; }
    .mrow { grid-template-columns: minmax(0, 1fr); }
    .mrow .arrow { display: none; }
    .mrow .ent b { white-space: normal; overflow-wrap: anywhere; }
  }

  /* the phone page (Box › Phone, from FRITZ!Box Telefon); series colours checked for light and dark apart */
  #phone-view {
    --s-in: light-dark(#1baf7a, #199e70); --s-out: light-dark(#2a78d6, #3987e5); --s-miss: light-dark(#eb6834, #d95926); --s-spam: light-dark(#6250d6, #9085e9);
    --h0: light-dark(#eef1f4, #22272e); --h1: light-dark(#cde2fb, #163a63); --h2: light-dark(#9ec5f4, #184f95); --h3: light-dark(#6da7ec, #256abf); --h4: light-dark(#3987e5, #5598e7); --h5: light-dark(#1c5cab, #9ec5f4);
    --h-ink-lo: light-dark(#1b1f24, #e6e9ed); --h-ink-hi: light-dark(#fff, #0b1a26);
    display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--gap); min-width: 0;
  }
  #phone-view[hidden] { display: none; }
  #phone-view .card + .card, #phone-view .two > .card, #phone-view .ph-col > .card { margin-top: 0; }
  /* "act" is also the class of a row of actions: take back its padding and line */
  .toast.act { padding: 10px 18px; border: 0; width: max-content; pointer-events: auto; display: flex; gap: 14px; align-items: center; }
  .toast-act { color: var(--accent-soft); font-weight: 600; text-decoration: underline; }
  .ph-hint .ihead .ico { background: var(--accent-soft); color: var(--accent-hover); }
  .ph-hintro { margin: 8px 0 0; color: var(--muted); max-width: 66ch; }
  .ph-hstate { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
  .ph-hbtns { justify-content: flex-start; align-items: center; margin-top: 14px; }
  .ph-hbtns .btn.text { background: none; border-color: transparent; color: var(--muted); font-weight: 400; }
  .ph-hint .tiles { margin-top: 14px; }
  /* today on the phone page: the gold of the phone tile on the overview, a soft gradient like the box and internet cards */
  .phtoday { --tone: light-dark(#a56a00, #f2c27a); background: linear-gradient(135deg, color-mix(in srgb, var(--tone) 9%, var(--surface)), var(--surface) 72%); }
  .phtoday .chead { align-items: center; gap: 10px; }
  .phtoday .chead .ph-src, .phtoday .chead .seg { margin-left: auto; }
  .phtoday .phico { width: 30px; height: 30px; border-radius: 10px; display: grid; place-items: center; flex: none; background: color-mix(in srgb, var(--tone) 16%, var(--surface)); color: var(--tone); }
  .phtoday .phico svg { width: 17px; height: 17px; }
  /* the facts of a card: no boxes, the value free on the gradient like on the internet card; the tone comes from --tone of the card */
  .facts.t-inet { --tone: var(--accent); }
  .facts.t-wlan { --tone: light-dark(#0b7f95, #55c2d6); }
  .facts.t-net { --tone: var(--up); }
  .facts.t-net, .facts.t-inet, .facts.t-wlan { background: linear-gradient(135deg, color-mix(in srgb, var(--tone) 9%, var(--surface)), var(--surface) 72%); }
  .facts .tiles, .facts .pftiles, .facts .checktiles { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--line); gap: 16px 28px; }
  .facts.bare .tiles { margin: 0; padding-top: 0; border-top: 0; }
  .facts .tile { background: none; border-radius: 0; padding: 0; }
  .facts .tile b { font-size: 26px; font-weight: 300; letter-spacing: -.02em; color: var(--tone); }
  .facts .tile.neutral b { color: var(--text); }
  .facts .tile.bad b { color: var(--bad); }
  .facts .tile.ok b { color: var(--ok); }
  .facts .tile .gauge i { background-color: var(--tone); }
  .facts .tile b.na { font-size: 15px; font-weight: 400; color: var(--muted); letter-spacing: 0; }
  #phone-view .tile small, .ph-hint .tile small { white-space: normal; overflow: visible; text-overflow: clip; }
  .ph-hint .ihead .who b { white-space: normal; overflow: visible; text-overflow: clip; }
  .ph-hint .tile b { white-space: normal; overflow: visible; text-overflow: clip; font-size: 17px; font-weight: 500; letter-spacing: 0; overflow-wrap: anywhere; hyphens: auto; }
  .ph-hprev { margin-top: var(--gap); opacity: .6; pointer-events: none; }
  .ph-hrow { display: grid; grid-template-columns: 22px minmax(0, 1.2fr) minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 8px 0; border-top: 1px solid var(--line); font-size: 13px; }
  .ph-hrow small { color: var(--muted); font-size: 13px; }
  .ph-hrow .k.in { color: var(--ok); } .ph-hrow .k.out { color: var(--accent); }
  @container app (max-width: 600px) { .ph-hrow { grid-template-columns: 22px minmax(0, 1fr) auto; } .ph-hrow small:nth-of-type(1) { display: none; } }
  /* paler by its icon only: the name stays readable */
  button[role="tab"].quiet:not([aria-selected="true"]) .ni, button[role="tab"].quiet:not([aria-selected="true"]) svg { opacity: .5; }
  .ph-src { font-size: 12px; color: var(--muted); margin: 8px 0 0; display: flex; flex-wrap: wrap; gap: 4px 6px; align-items: center; }
  .ph-src a { color: var(--accent); }
  .ph-src select.ph-entry { width: auto; max-width: 100%; height: 32px; font-size: 13px; }
  .chead .ph-src { margin: 0; }
  .ph-view { justify-self: start; }
  .ph-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; }
  .ph-bar .ph-src { margin: 0 0 0 auto; justify-content: flex-end; text-align: right; }
  .ph-seg { display: flex; flex-wrap: nowrap; max-width: 100%; overflow-x: auto; scrollbar-width: none; }
  .ph-seg button { flex: none; min-height: 32px; padding: 0 12px; border-top: 0; border-left: 0; text-align: center; }
  .ph-seg button:first-child { border-left: 0; }
  .ph-seg button .n { font-size: 12px; opacity: .8; margin-left: 5px; font-variant-numeric: tabular-nums; }
  .ph-col { display: grid; gap: var(--gap); min-width: 0; }
  .ph-notes .hintline { align-items: flex-start; }
  .ph-notes .hintline:has(.btn) { flex-wrap: wrap; align-items: center; }
  .ph-notes .hintline:has(.btn) > span:nth-child(2) { flex: 1 1 240px; min-width: 0; }
  .ph-notes .hintline .btn { flex: none; margin-left: auto; }
  .ph-tools { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 8px; }
  .ph-search { flex: 1 1 200px; min-width: 0; }
  .ph-fold { display: inline-flex; align-items: center; gap: 8px; flex: 1 1 auto; padding: 4px 6px; margin: -4px -6px; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; border-radius: 8px; }
  .ph-fold:hover { background: var(--soft); }
  .ph-fold .ph-chev { display: inline-grid; transition: transform .15s; }
  .ph-fold[aria-expanded="true"] .ph-chev { transform: rotate(180deg); }
  .ph-folded .chead { margin-bottom: 4px; }
  .ph-folded .hint { margin: 0; }
  /* on a phone the figures of today sit two by two, and the link and the fold head are as tall as a finger */
  @container app (max-width: 600px) {
    #phone-view .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    #phone-view .tile small { white-space: normal; overflow: visible; text-overflow: clip; }
    .ph-fold { min-height: 44px; }
    .ph-name { flex-wrap: wrap; row-gap: 2px; }
    .ph-name > span:first-child { max-width: 100%; }
    .ph-src a { display: inline-block; padding: 12px 0; margin: -12px 0; }
  }
  .ph-group { padding: 12px 0 4px; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  .ph-cstat { display: block; margin-top: 4px; color: var(--muted); font-size: 12px; }
  .ph-live { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 14px 16px; border-radius: var(--radius); background: var(--accent-soft); color: var(--accent-hover); border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent); }
  .ph-live.spam { background: var(--bad-soft); color: var(--bad); border-color: color-mix(in srgb, var(--bad) 30%, transparent); }
  .ph-live.talk { background: var(--ok-soft); color: var(--ok); border-color: color-mix(in srgb, var(--ok) 30%, transparent); }
  .ph-live .ico { width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; background: var(--surface); }
  .ph-live .ring svg { animation: ph-ring 1.2s infinite; }
  @keyframes ph-ring { 0%, 100% { transform: rotate(0); } 20% { transform: rotate(-14deg); } 40% { transform: rotate(14deg); } 60% { transform: rotate(-8deg); } }
  .ph-live b { display: block; font-size: 16px; font-weight: 500; color: var(--text); }
  .ph-live b svg.i { width: 16px; height: 16px; color: var(--warn); vertical-align: -2px; }
  .ph-live small { display: block; color: var(--text); opacity: .8; overflow-wrap: anywhere; }
  @container app (max-width: 520px) { .ph-live { grid-template-columns: 44px minmax(0, 1fr); } .ph-live > .btn, .ph-live > .chip { grid-column: 1 / -1; justify-self: start; } }
  .ph-now { padding: 0; overflow: hidden; --tone: var(--accent); --tone-soft: var(--accent-soft); border-color: color-mix(in srgb, var(--tone) 40%, transparent); }
  .ph-now.talk { --tone: var(--ok); --tone-soft: var(--ok-soft); }
  .ph-now.spam { --tone: var(--bad); --tone-soft: var(--bad-soft); }
  .ph-now-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 16px; background: var(--tone-soft); color: var(--tone); font-size: 12px; font-weight: 500; letter-spacing: .02em; text-transform: uppercase; }
  .ph-now-head > span:first-child { display: inline-flex; align-items: center; gap: 7px; }
  .ph-now .dot.pulse { animation: ph-blink 1.2s infinite; }
  @keyframes ph-blink { 50% { opacity: .25; } }
  .ph-now-body { display: grid; grid-template-columns: 64px minmax(0, 1fr) auto; gap: 14px 16px; align-items: center; padding: 16px; }
  .ph-av { width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; background: var(--tone-soft); color: var(--tone); font-size: 22px; font-weight: 500; }
  .ph-av svg.i { width: 28px; height: 28px; }
  .ph-av.ring svg { animation: ph-ring 1.2s infinite; }
  .ph-who b { display: block; font-size: 20px; font-weight: 500; line-height: 1.25; overflow-wrap: anywhere; }
  .ph-who b svg.i { width: 16px; height: 16px; color: var(--warn); vertical-align: -2px; }
  .ph-whonum { color: var(--muted); }
  .ph-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
  .ph-timer { text-align: right; }
  .ph-timer b { display: block; font-size: 30px; font-weight: 300; font-variant-numeric: tabular-nums; line-height: 1.1; color: var(--tone); }
  .ph-timer small { color: var(--muted); }
  .ph-steps { display: flex; align-items: center; padding: 0 16px 14px; margin: 0; list-style: none; font-size: 12px; color: var(--muted); }
  .ph-steps li { display: inline-flex; align-items: center; gap: 6px; }
  .ph-steps li + li::before { content: ""; width: 28px; height: 2px; margin: 0 8px; background: var(--line); }
  .ph-steps .dn { color: var(--text); }
  .ph-steps .dn + li::before { background: var(--tone); }
  .ph-steps .cur { color: var(--tone); font-weight: 500; }
  .ph-steps i { width: 10px; height: 10px; border-radius: 50%; border: 2px solid var(--line); }
  .ph-steps .dn i { background: var(--tone); border-color: var(--tone); }
  .ph-steps .cur i { border-color: var(--tone); background: var(--surface); }
  .ph-now-info { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px 16px; padding: 12px 16px; margin: 0; border-top: 1px solid var(--line); font-size: 13px; }
  .ph-now-info div { min-width: 0; }
  .ph-now-info dt { color: var(--muted); font-size: 12px; }
  .ph-now-info dd { margin: 0; overflow-wrap: anywhere; }
  .ph-now-act { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 16px 14px; border-top: 1px solid var(--line); }
  @container app (max-width: 560px) {
    .ph-now-body { grid-template-columns: 52px minmax(0, 1fr); }
    .ph-av { width: 52px; height: 52px; }
    .ph-timer { grid-column: 1 / -1; text-align: left; display: flex; align-items: baseline; gap: 10px; }
    .ph-steps { flex-wrap: wrap; row-gap: 6px; }
    .ph-steps li + li::before { width: 14px; }
  }
  .ph-livrow { margin: 6px -8px 0; padding: 0 8px; border-radius: 12px; background: var(--accent-soft); border-bottom: 0; }
  .ph-livrow.talk { background: var(--ok-soft); }
  .ph-livtime, .ph-bartime { font-weight: 500; font-variant-numeric: tabular-nums; }
  .ph-livrow.talk .ph-livtime, .ph-bartime { color: var(--ok); }
  @media (prefers-reduced-motion: reduce) { .ph-now .dot.pulse, .ph-av.ring svg { animation: none; } }
  .ph-stale { display: flex; gap: 10px; align-items: center; padding: 10px 12px; border-radius: 12px; background: var(--warn-soft); color: var(--warn); font-size: 13px; margin-bottom: 8px; }
  .ph-day { font-size: 12px; font-weight: 500; color: var(--muted); padding: 14px 0 4px; border-bottom: 1px solid var(--line); }
  .ph-row { border-bottom: 1px solid var(--line); min-width: 0; }
  .ph-row:last-child { border-bottom: 0; }
  .ph-line { display: grid; grid-template-columns: 36px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 6px 0; }
  .ph-line.two { grid-template-columns: 36px minmax(0, 1fr); }
  .ph-ico { width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; background: var(--soft); color: var(--muted); font-weight: 500; }
  .ph-ico.sm { width: 20px; height: 20px; }
  .ph-ico.sm svg.i { width: 12px; height: 12px; }
  .ph-ico.in { color: var(--ok); background: var(--ok-soft); }
  .ph-ico.bad { color: var(--bad); background: var(--bad-soft); }
  .ph-ico.out { color: var(--accent-hover); background: var(--accent-soft); }
  .ph-ico.miss, .ph-ico.spam { color: var(--bad); background: var(--bad-soft); }
  .ph-ico.tam { color: var(--up); background: color-mix(in srgb, var(--up) 14%, transparent); }
  .ph-ico svg.i.fill { color: var(--warn); }
  .ph-main { min-width: 0; text-align: left; display: grid; gap: 1px; padding: 4px 6px; border-radius: 8px; width: 100%; }
  .ph-main:hover { background: var(--soft); }
  .ph-name { display: flex; align-items: center; gap: 6px; min-width: 0; }
  .ph-name > span:first-child { font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .ph-name .chip { min-height: 20px; padding: 0 7px; font-size: 11px; }
  .ph-name svg.i.fill { width: 15px; height: 15px; color: var(--warn); }
  .ph-tamchip { color: var(--up); }
  .ph-meta { font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ph-row.miss .ph-name > span:first-child { color: var(--bad); }
  @container app (max-width: 520px) {
    .ph-line .ph-meta { white-space: normal; overflow-wrap: anywhere; }
    .sec > .chead.ph-tamhead { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 4px 8px; }
    .ph-tamhead .label { grid-column: 1; grid-row: 1; }
    .ph-tamhead .chip { grid-column: 1; grid-row: 2; justify-self: start; }
    .ph-tamhead .icon-btn { grid-column: 2; grid-row: 1 / span 2; }
    .ph-tamhead .switch { grid-column: 3; grid-row: 1 / span 2; }
  }
  .ph-msg.new .ph-name > span:first-child { font-weight: 700; }
  /* a message has no detail under it: name and date show whole */
  .ph-msg .ph-name > span:first-child, .ph-msg .ph-meta { white-space: normal; overflow: visible; text-overflow: clip; overflow-wrap: anywhere; }
  /* an open row shows the whole name and the line under it: the detail does not repeat them */
  .ph-main[aria-expanded="true"] .ph-name > span:first-child, .ph-main[aria-expanded="true"] .ph-meta { white-space: normal; overflow: visible; text-overflow: clip; overflow-wrap: anywhere; }
  .ph-masked { letter-spacing: .1em; color: var(--muted); }
  .ph-act { display: flex; gap: 2px; align-items: center; }
  .ph-act .icon-btn, .ph-num .icon-btn { color: var(--accent); }
  .ph-act .icon-btn:hover, .ph-num .icon-btn:hover { background: var(--accent-soft); color: var(--accent-hover); }
  .ph-chev { color: var(--muted); display: inline-grid; transition: transform .15s; }
  .ph-main[aria-expanded="true"] ~ .ph-act .ph-chev { transform: rotate(180deg); }
  .ph-chevbtn { width: 36px; height: 36px; place-items: center; border-radius: 8px; }
  .ph-chevbtn:hover { background: var(--soft); }
  .ph-norec { font-size: 12px; color: var(--muted); white-space: nowrap; }
  .ph-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
  .ph-chips .label { margin-right: 4px; }
  .ph-lines { min-width: 0; }
  .ph-lines .hintline { margin: 8px 0 0; }
  .ph-check { display: flex; align-items: center; gap: 8px; margin-top: 12px; font-size: 14px; }
  .ph-timer-note { display: flex; align-items: center; gap: 6px; margin: 6px 0 0; font-size: 12px; color: var(--accent-hover); }
  .ph-timer-note svg { width: 14px; height: 14px; flex: none; }
  .ph-tamkv { margin-top: 4px; }
  .consumers + .more, .hint + .more { margin: 10px 0 0; text-align: right; }
  .ph-num-row { display: flex; gap: 8px 12px; align-items: center; padding: 10px 0; border-top: 1px solid var(--line); }
  .ph-num-row .ph-main { display: grid; gap: 2px; min-width: 0; flex: 1; text-align: left; padding: 0; }
  .ph-num-row .ph-main:hover { background: none; }
  .ph-num-row .ph-main small { color: var(--muted); font-size: 12px; }
  .ph-num-row.bad .ph-main b { color: var(--bad); }
  .ph-num-row .ph-ico { flex: none; }
  .ph-phone { display: flex; gap: 8px 12px; align-items: center; padding: 10px 0; border-top: 1px solid var(--line); }
  .ph-phone .ph-main { display: grid; gap: 2px; min-width: 0; flex: 1; text-align: left; padding: 0; }
  .ph-phone .ph-main:hover { background: none; }
  .ph-phone .ph-ico { flex: none; }
  .ph-phone .ph-main b { font-weight: 500; overflow-wrap: anywhere; }
  .ph-phone .ph-main small { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
  .ph-phone.off .ph-main b { color: var(--muted); }
  .ph-dialsel { margin-bottom: 8px; }
  .ph-fwd { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto auto; gap: 8px 12px; align-items: center; padding: 10px 0; border-top: 1px solid var(--line); }
  .ph-fwd:first-of-type { border-top: 0; }
  .ph-fwd .ph-main { display: grid; gap: 2px; min-width: 0; text-align: left; }
  .ph-fwd .ph-main b { font-weight: 500; overflow-wrap: anywhere; }
  .ph-fwd .ph-main small { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
  .ph-new { background: var(--accent); }
  .ph-detail { padding: 0 0 12px 46px; min-width: 0; }
  .ph-detail dl.kv { display: grid; }
  .ph-detail .btn-row { display: flex; flex-wrap: wrap; justify-content: flex-start; gap: 8px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line-2); }
  .ph-detail .btn-row .btn { justify-content: center; white-space: nowrap; min-height: 38px; }
  .ph-detail .btn-row .btn.d { margin-left: auto; }
  /* the delete button of a message is a square with the bin; the text shows where the buttons sit in a grid */
  .ph-detail .btn-row .ph-del { width: 38px; padding: 0; }
  .ph-detail .btn-row .ph-del .ph-del-t { display: none; }
  @container app (max-width: 520px) {
    .ph-detail .btn-row { display: grid; grid-template-columns: 1fr 1fr; }
    .ph-detail .btn-row .btn { min-height: 44px; padding-left: 8px; padding-right: 8px; }
    .ph-detail .btn-row .btn.d { grid-column: 1 / -1; margin-left: 0; }
    .ph-detail .btn-row .ph-del { width: auto; padding-left: 8px; padding-right: 8px; }
    .ph-detail .btn-row .ph-del .ph-del-t { display: inline; }
  }
  .ph-detail .btn-row .btn.pri { background: var(--accent-soft); color: var(--accent-hover); border-color: var(--accent); }
  .ph-detail .btn-row .btn.d { border-color: var(--bad); }
  .ph-detail dl.kv dd { text-align: left; margin: 0; overflow-wrap: anywhere; }
  .ph-detail dl.kv dt { color: var(--muted); }
  @container app (max-width: 520px) { .ph-detail { padding-left: 0; } }
  .ph-player { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 10px; align-items: center; margin-top: 4px; padding: 8px 10px; border-radius: 12px; background: var(--soft); }
  .ph-player input[type=range] { width: 100%; accent-color: var(--accent); }
  .ph-player .t { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
  .ph-cbody { min-width: 0; padding: 4px 0; }
  /* an access profile for a while: the fields of its dialog, the lengths in one field and the end it gives */
  .dialog .pfield { display: flex; flex-direction: column; gap: 6px; margin: 0 0 14px; }
  .dialog .pl2 { font-size: 13px; font-weight: 500; color: var(--muted); }
  .dialog .ptwho { margin: 0 0 16px; }
  .dialog .seg.dur { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); width: 100%; }
  .dialog .seg.dur button { min-width: 0; padding: 0 4px; text-align: center; white-space: normal; line-height: 1.2; }
  /* five lengths side by side need a little more room than other dialogs, more so with large type */
  .dialog:has(.ptbox) { width: min(480px, 100%); }
  .dialog .pfield select { height: 44px; }
  /* the dialog is not in the container of the panel: the width of the window decides; three lengths, then two */
  @media (max-width: 600px) {
    .dialog .seg.dur { grid-auto-flow: row; grid-template-columns: repeat(6, 1fr); }
    .dialog .seg.dur button { grid-column: span 2; min-height: 44px; }
    .dialog .seg.dur button:nth-child(n+4) { grid-column: span 3; }
  }
  .dialog input[type="time"].until-in { width: 140px; min-height: 44px; box-sizing: border-box; padding: 0 14px; border: 1px solid var(--input-line); border-radius: var(--control-radius); background: var(--surface); color: var(--text); font: inherit; }
  .dialog input[type="time"].until-in:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; border-color: var(--accent); }
  .ptresult { display: flex; gap: 12px; align-items: center; padding: 12px 14px; border-radius: 12px; background: var(--accent-soft); }
  .ptresult svg.i { width: 22px; height: 22px; color: var(--accent); flex: none; }
  .ptresult b { display: block; font-size: 15px; }
  .ptresult small { display: block; color: var(--muted); }
  .dialog input[type="text"], .dialog input[type="tel"], .dialog input[type="email"], .dialog input[type="date"], .dialog select { width: 100%; height: 42px; box-sizing: border-box; border-radius: var(--control-radius); border: 1px solid var(--input-line); background: var(--surface); color: var(--text); padding: 0 12px; min-width: 0; font: inherit; }
  .dialog input[type="text"]:focus-visible, .dialog input[type="tel"]:focus-visible, .dialog input[type="email"]:focus-visible, .dialog input[type="date"]:focus-visible, .dialog select:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; border-color: var(--accent); }
  .ph-ct-row { display: grid; grid-template-columns: 132px minmax(0, 1fr) 36px; gap: 8px; align-items: center; margin-bottom: 8px; }
  .ph-ct-row .icon-btn { width: 36px; height: 36px; }
  .ph-ct-row[data-kind="email"] { grid-template-columns: minmax(0, 1fr) 36px; }
  .ph-ct-vip { margin-top: 14px; }
  .ph-ct-sec { margin-top: 20px; display: grid; gap: 8px; justify-items: start; }
  .ph-ct-sec > div { display: grid; gap: 6px; width: 100%; }
  .ph-ct-sec .ph-ct-row { margin-bottom: 0; }
  .ph-ct-add { border-color: transparent; background: none; color: var(--accent); padding: 0 8px; margin-left: -8px; }
  .ph-ct-add:hover { background: var(--accent-soft); }
  .dialog .ph-ct-sec ~ .hint { margin-top: 18px; }
  .dialog .ph-ct-sec ~ .field { margin-top: 18px; }
  .ph-nums { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
  .ph-num { display: inline-flex; align-items: center; gap: 6px; min-height: 34px; padding: 0 4px 0 12px; border-radius: 17px; border: 1px solid var(--line); font-size: 13px; max-width: 100%; }
  .ph-num small { color: var(--muted); }
  .ph-num .icon-btn { width: 30px; height: 30px; }
  .ph-legend { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; color: var(--muted); margin-top: 10px; }
  .ph-legend > span { display: inline-flex; gap: 6px; align-items: center; }
  .ph-vleg { margin: 0 0 8px; }
  .ph-vleg .sw { width: 12px; height: 12px; border-radius: 3px; display: inline-block; }
  .ph-vleg b { color: var(--text); font-weight: 500; font-variant-numeric: tabular-nums; }
  .empty.ph-small { padding: 20px 8px; }
  .ph-limit { display: flex; gap: 10px; align-items: flex-start; margin: 4px 0 0; padding: 10px 12px; border-radius: 12px; background: var(--soft); font-size: 13px; color: var(--muted); }
  .ph-limit b { color: var(--text); font-weight: 500; }
  .ph-limit svg { flex: none; margin-top: 1px; }
  .ph-delta { font-variant-numeric: tabular-nums; color: var(--text); }
  .ph-vsec { margin-top: var(--gap); min-width: 0; }
  .ph-vwrap { position: relative; overflow-x: auto; }
  .ph-chart { display: block; max-width: none; }
  .ph-chart .grid { stroke: var(--line); stroke-width: 1; }
  .ph-chart .base { stroke: var(--input-line); stroke-width: 1; }
  .ph-chart .ax { fill: var(--muted); font-size: 11px; font-variant-numeric: tabular-nums; }
  .ph-chart .hit { fill: transparent; }
  .ph-chart .bar:hover .hit, .ph-chart .bar:focus .hit { fill: var(--neutral-soft); }
  .ph-chart .bar:focus, .ph-chart .ph-cell:focus { outline: none; }
  .ph-chart .bar:focus-visible .hit { stroke: var(--focus); stroke-width: 2; }
  .ph-chart .ph-cell:focus-visible rect { stroke: var(--focus); stroke-width: 3; }
  .ph-chart .hv { font-size: 11px; font-weight: 500; font-variant-numeric: tabular-nums; pointer-events: none; }
  #phone-view .s-in { fill: var(--s-in); background: var(--s-in); }
  #phone-view .s-out { fill: var(--s-out); background: var(--s-out); }
  #phone-view .s-miss { fill: var(--s-miss); background: var(--s-miss); }
  #phone-view .s-spam { fill: var(--s-spam); background: var(--s-spam); }
  .ph-chart .h0 { fill: var(--h0); } .ph-chart .h1 { fill: var(--h1); } .ph-chart .h2 { fill: var(--h2); } .ph-chart .h3 { fill: var(--h3); } .ph-chart .h4 { fill: var(--h4); } .ph-chart .h5 { fill: var(--h5); }
  .ph-chart .h0t, .ph-chart .h1t, .ph-chart .h2t, .ph-chart .h3t { fill: var(--h-ink-lo); }
  .ph-chart .h4t, .ph-chart .h5t { fill: var(--h-ink-hi); }
  .ph-tip { position: absolute; z-index: 3; pointer-events: none; background: var(--text); color: var(--surface); font-size: 12px; padding: 6px 10px; border-radius: 8px; max-width: 260px; }
  .ph-table { border-collapse: collapse; width: 100%; font-size: 13px; font-variant-numeric: tabular-nums; }
  .ph-table th, .ph-table td { padding: 6px 8px; border-bottom: 1px solid var(--line); text-align: right; white-space: nowrap; }
  .ph-table th:first-child { text-align: left; }
  .ph-table th:first-child { position: sticky; left: 0; background: var(--surface); }
  @container app (max-width: 480px) { .ph-table { font-size: 12px; } .ph-table thead th { font-size: 11px; } .ph-table th, .ph-table td { padding: 6px 1px; } .ph-table th:first-child { padding-right: 5px; } .ph-table th:not(:first-child), .ph-table td { text-align: center; } .ph-table thead th:not(:first-child) { font-size: 10.5px; } }
  .ph-table thead th { color: var(--muted); font-weight: 500; font-size: 12px; }
  .ph-rank { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
  .ph-rank .rk { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; gap: 8px; align-items: center; width: 100%; text-align: left; padding: 6px 4px; border-radius: 10px; }
  .ph-rank button.rk:hover { background: var(--soft); }
  .ph-rank .rn { color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; }
  .ph-rank .rw { min-width: 0; display: grid; gap: 2px; }
  .ph-rank .rt { display: block; font-weight: 500; overflow-wrap: anywhere; }
  .ph-rank .rt svg.i { display: inline-block; vertical-align: -2px; margin-left: 6px; }
  .ph-rank .rt svg.i { width: 14px; height: 14px; color: var(--warn); }
  .ph-rank .rspam { color: var(--bad); font-weight: 500; }
  .ph-rank .rw small { color: var(--muted); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ph-rank .rb { height: 6px; border-radius: 3px; background: var(--neutral-soft); overflow: hidden; }
  .ph-rank .rb i { display: block; height: 100%; background: var(--accent); border-radius: 3px; }
  .ph-rank .rv { text-align: right; font-weight: 500; font-variant-numeric: tabular-nums; }
  .ph-rank .rv small { display: block; color: var(--muted); font-weight: 400; font-size: 12px; }
  .ph-skel { background: linear-gradient(90deg, var(--soft), var(--neutral-soft), var(--soft)); background-size: 200% 100%; animation: ph-sk 1.4s infinite; border-radius: 8px; color: transparent !important; display: block; }
  .ph-w60 { width: 60%; } .ph-w40 { width: 40%; margin-top: 4px; }
  @keyframes ph-sk { to { background-position: -200% 0; } }
  .ph-sugg { list-style: none; margin: 6px 0 0; padding: 0; border: 1px solid var(--line); border-radius: 10px; max-height: 180px; overflow: auto; }
  .dialog ul.ph-sugg { padding-left: 0; }
  .ph-sugg li button { width: 100%; text-align: left; padding: 8px 12px; display: flex; justify-content: space-between; gap: 10px; }
  .ph-sugg li button:hover, .ph-sugg li button:focus-visible { background: var(--accent-soft); }
  .dlg-body p { margin: 0 0 8px; }
  .ph-kv { display: grid; }
  .ph-kv dd { margin: 0; text-align: left; overflow-wrap: anywhere; }
  .ph-kv dt { color: var(--muted); }
  @media (prefers-reduced-motion: reduce) { .ph-live .ring svg, .ph-skel { animation: none; } }

  /* a finger needs more room than a pointer: the small controls grow on touch screens */
  @media (pointer: coarse) {
    .btn, .btn.sm, .ph-num, .gchip, .seg button { min-height: 44px; }
    .iconbtn, .copybtn { min-width: 44px; min-height: 44px; width: 44px; height: 44px; }
    .copybtn svg.i, .iconbtn svg.i { width: 20px; height: 20px; }
    /* prefixed with .app so that they beat the rules of the single pages, which come with two classes */
    .app .fchip, .app .achip, .app .pffilters .fchip, .app .seg button, .app .coursectl .seg button, .app .chead .seg button,
    .app .ph-seg button, .app .ph-detail .btn-row .btn, .app .tpager .btn, .app .tpager select, .app .back, .app .mitem,
    .app .fmenu [role="menuitemradio"], .app #colbtn, .app #colmenu label, .app #colmenu .grip, .app .nhits .njump, .app .sec > .label { min-height: 44px; }
    .app .devtable.dense td { height: 44px; }
    .app .ph-msg .icon-btn { min-width: 44px; min-height: 44px; }
  }
  /* the overview: a tile per area that leads to its page, what stands out on all pages, quick actions */
  #overview-view > * + * { margin-top: var(--gap); }
  #overview-view > .sr + * { margin-top: 0; }
  .tiles5 { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
  @container app (max-width: 600px) { .tiles5 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .stile { --tone: var(--accent); position: relative; display: block; min-width: 0; padding: 14px 16px; background: linear-gradient(135deg, color-mix(in srgb, var(--tone) 9%, var(--surface)), var(--surface) 72%); border: 1px solid var(--line); border-radius: var(--radius); box-shadow: var(--shadow); color: var(--text); text-decoration: none; transition: border-color .15s, box-shadow .15s, transform .15s; }
  .stile.t-internet { --tone: var(--accent); }
  .stile.t-net { --tone: var(--up); }
  .stile.t-box { --tone: light-dark(#14806f, #4cc9b0); }
  .stile.t-wlan { --tone: light-dark(#0b7f95, #55c2d6); }
  .stile.t-phone { --tone: light-dark(#a56a00, #f2c27a); }
  .stile:hover { border-color: color-mix(in srgb, var(--tone) 45%, var(--line)); }
  @media (prefers-reduced-motion: no-preference) { .stile:hover { transform: translateY(-2px); } }
  .stile .sico { position: absolute; top: 12px; right: 14px; width: 30px; height: 30px; border-radius: 10px; display: grid; place-items: center; background: color-mix(in srgb, var(--tone) 16%, var(--surface)); color: var(--tone); }
  .stile .sico svg { width: 17px; height: 17px; }
  .stile .sgo { position: absolute; right: 12px; bottom: 10px; opacity: 0; color: var(--tone); transition: opacity .15s; }
  .stile .sgo svg { width: 14px; height: 14px; transform: rotate(-90deg); }
  .stile:hover .sgo, .stile:focus-visible .sgo { opacity: 1; }
  .stile .sbar { display: block; height: 4px; margin-top: 8px; border-radius: 2px; background: color-mix(in srgb, var(--tone) 14%, var(--line)); overflow: hidden; }
  .stile .sbar i { display: block; height: 100%; border-radius: 2px; background: var(--tone); }
  .stile .tspark { display: block; width: 100%; height: 38px; margin-top: 10px; overflow: visible; }
  .stile .tspark .ta { fill: color-mix(in srgb, var(--tone) 16%, transparent); stroke: none; }
  .stile .tspark .tl { fill: none; stroke: var(--tone); stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
  .stile .tplot { display: block; cursor: crosshair; }
  .stile .tplot .tip { top: 0; left: 50% !important; transform: translate(-50%, -100%); font-size: 11px; padding: 2px 7px; }
  .stile .tplot .tspark { margin-top: 10px; }
  .evsec { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--line-2); }
  .evsec > .label { display: block; margin: 0 0 8px; }
  .evsec .hint { margin: 4px 0 0; }
  .timeline { list-style: none; margin: 0; padding: 0; }
  .timeline .tev { display: grid; grid-template-columns: 64px 28px minmax(0, 1fr); gap: 12px; align-items: center; padding: 7px 0; color: var(--text); text-decoration: none; }
  .timeline .tev:hover .tx { color: var(--accent-hover); }
  .timeline .tev time { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
  .timeline .tev .ic { position: relative; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--accent-soft); color: var(--accent-hover); }
  .timeline .tev.device .ic { background: color-mix(in srgb, var(--up) 16%, var(--surface)); color: var(--up); }
  .timeline .tev.phone .ic { background: color-mix(in srgb, var(--warn) 16%, var(--surface)); color: var(--warn); }
  .timeline .tev.phone.bad .ic { background: var(--bad-soft); color: var(--bad); }
  .timeline .tev.box .ic { background: color-mix(in srgb, var(--ok) 16%, var(--surface)); color: var(--ok); }
  .timeline .tev.ring.bad .ic { background: var(--warn-soft); color: var(--warn); }
  .timeline .tev .ic svg { width: 14px; height: 14px; }
  .timeline li:not(:last-child) .tev .ic::after { content: ""; position: absolute; top: 100%; left: 50%; width: 1px; height: 14px; background: var(--line); }
  .timeline .tev .tx { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; }
  @container app (max-width: 520px) {
    .timeline .tev .tx { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  }
  .sec > .chead { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
  .consumers { list-style: none; margin: 0; padding: 0; }
  .consumer { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 12px; padding: 7px 0; }
  .consumer + .consumer { border-top: 1px solid var(--line-2); }
  .consumer .cn { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; }
  .consumer .cn .tlink { color: var(--text); text-decoration: none; }
  .consumer .cn .tlink:hover { color: var(--accent-hover); }
  .consumer .cv { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .consumer .cv i { font-style: normal; }
  .consumer .cv .vdn { color: var(--accent); }
  .consumer .cv .vup { color: var(--up); }
  .consumer .cbar { grid-column: 1 / -1; display: flex; gap: 2px; height: 4px; }
  .consumer .cbar i { display: block; height: 100%; border-radius: 2px; min-width: 2px; }
  .consumer .cbar .d { background: var(--accent); }
  .consumer .cbar .u { background: var(--up); }
  .stile .tseg { display: flex; gap: 2px; height: 8px; margin-top: 16px; margin-bottom: 14px; }
  .stile .tseg i { display: block; min-width: 4px; border-radius: 4px; background: var(--tone); }
  .stile .tseg.none i { flex: 1; background: color-mix(in srgb, var(--tone) 14%, var(--line)); }
  .stile .tseg i.in { background: var(--up); }
  .stile .tseg i.out { background: var(--tone); opacity: .55; }
  .stile .tseg i.miss { background: var(--warn); }
  .stile .label { display: block; padding-right: 36px; }
  .stile .v { display: block; margin-top: 6px; font-size: 26px; font-weight: 300; letter-spacing: -.02em; line-height: 1.15; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .stile .v small { margin-left: 4px; font-size: 13px; font-weight: 400; letter-spacing: 0; color: var(--muted); }
  .stile .s { display: flex; align-items: center; gap: 6px; margin-top: 4px; min-width: 0; font-size: 12px; color: var(--muted); }
  .stile .s > span:not(.dot) { overflow: hidden; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  @container app (max-width: 600px) { .tiles5 > :nth-child(5):last-child { grid-column: 1 / -1; } }
  /* five tiles fit one row from 946 px on; below that three stand over two */
  @container app (min-width: 601px) and (max-width: 945.98px) {
    .tiles5:has(> :nth-child(5)) { grid-template-columns: repeat(6, minmax(0, 1fr)); }
    .tiles5:has(> :nth-child(5)) > * { grid-column: span 2; }
    .tiles5 > :nth-child(n+4):nth-last-child(-n+2) { grid-column: span 3; }
  }
  .ovcols { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--gap); align-items: stretch; }
  /* the columns and the gap of the tiles above, so that the edges meet: three and two of five tiles.
     Below 950 px the five tiles no longer fit side by side. Without the phone there are four: two and two */
  @container app (min-width: 950px) {
    .ovcols { grid-template-columns: repeat(5, minmax(0, 1fr)); column-gap: 12px; }
    .ovcols > :first-child { grid-column: span 3; } .ovcols > :last-child { grid-column: span 2; }
    .tiles5:has(> :last-child:nth-child(4)) + .ovcols { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .tiles5:has(> :last-child:nth-child(4)) + .ovcols > :first-child { grid-column: span 2; }
  }
  .ovcols > .card + .card { margin-top: 0; }
  .ovside { display: grid; gap: var(--gap); align-content: start; min-width: 0; }
  .ovside > .card { margin-top: 0; }
  .ovcols h2.label .chip { margin-left: 8px; text-transform: none; letter-spacing: 0; }
  .issues { list-style: none; margin: 0; padding: 0; }
  .issue { display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 12px 0; border-top: 1px solid var(--line); }
  .issue:first-child { border-top: 0; padding-top: 2px; }
  .issue:last-child { padding-bottom: 0; }
  .issue .ic { width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; }
  .issue .ic svg.i { width: 16px; height: 16px; }
  .issue .ic.bad { background: var(--bad-soft); color: var(--bad); }
  .issue .ic.warn { background: var(--warn-soft); color: var(--warn); }
  .issue .ic.info { background: var(--accent-soft); color: var(--accent-hover); }
  /* a capture that runs: red as a recording, not the orange of something wrong */
  .issue .ic.rec { background: var(--bad-soft); color: var(--bad); }
  .recline { display: block; height: 4px; max-width: 320px; margin-top: 6px; border-radius: 2px; background: var(--line); overflow: hidden; }
  .recline i { display: block; height: 100%; background: var(--bad); }
  nav .dot.rec { background: var(--bad); animation: recpulse 1.6s ease-in-out infinite; }
  /* a ring rather than a dot, so it differs without its colour too */
  nav .dot.buf { background: var(--surface); border: 2px solid var(--accent); width: 9px; height: 9px; }
  #nav .ni .dot.buf { width: 9px; height: 9px; }
  @keyframes recpulse { 50% { opacity: .25; } }
  @media (prefers-reduced-motion: reduce) { nav .dot.rec { animation: none; } }
  .issue .what { min-width: 0; }
  .issue b { display: block; font-weight: 500; }
  .issue small { display: block; margin-top: 2px; font-size: 12px; color: var(--muted); }
  .issue .tlink { color: var(--accent-hover); text-decoration: none; }
  .allgood { margin: 0; }
  .quick { list-style: none; margin: 4px 0 0; padding: 0; }
  .quick li + li { border-top: 1px solid var(--line); }
  .qrow { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 48px; padding: 8px 0; background: none; border: 0; color: var(--text); font: inherit; text-align: left; cursor: pointer; }
  .qrow.qswitch { cursor: default; }
  .qrow .ic { display: grid; place-items: center; flex: none; width: 32px; height: 32px; border-radius: 10px; background: var(--accent-soft); color: var(--accent-hover); }
  .qrow .ic svg { width: 18px; height: 18px; }
  .qrow .qt { flex: 1; min-width: 0; }
  .qrow .qt small { display: block; margin-top: 1px; font-size: 12px; color: var(--muted); }
  .qrow .qgo { color: var(--muted); }
  .qrow .qgo svg { width: 16px; height: 16px; transform: rotate(-90deg); }
  button.qrow:hover .qt { color: var(--accent-hover); }

  /* the command palette: a dialog over the page, a sheet over the whole screen on a phone */
  .palscrim { position: fixed; inset: 0; z-index: 25; padding: 10vh 16px 16px; background: rgb(0 0 0 / 40%); }
  .pal { display: flex; flex-direction: column; max-width: 560px; max-height: 80vh; margin: 0 auto; overflow: hidden; background: var(--surface); border-radius: var(--radius); box-shadow: 0 6px 24px rgb(0 0 0 / 28%); }
  .palin { display: flex; align-items: center; gap: 10px; padding: 10px 16px; border-bottom: 1px solid var(--line); color: var(--muted); }
  .palin:focus-within { box-shadow: inset 0 -2px 0 var(--accent); }
  .palin svg.i { width: 20px; height: 20px; flex: none; }
  .palin input { flex: 1; min-width: 0; height: 36px; border: 0; background: none; font: inherit; font-size: 16px; color: var(--text); outline: none; text-overflow: ellipsis; }
  .pallist { overflow: auto; padding: 0 0 8px; }
  .palgrp { display: block; padding: 12px 16px 4px; }
  .palopt { display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 6px 16px; cursor: pointer; }
  .palopt:hover { background: var(--soft); }
  .palopt[aria-selected="true"] { background: var(--accent-soft); color: var(--accent-hover); }
  .palopt .ic { width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; flex: none; background: var(--soft); color: var(--muted); }
  .palopt .ic svg.i { width: 16px; height: 16px; }
  .palopt[aria-selected="true"] .ic { background: var(--surface); color: var(--accent); }
  .palopt b { flex: 0 1 auto; min-width: 0; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .palopt small { flex: 0 1 auto; min-width: 0; margin-left: auto; padding-left: 8px; font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .palnone { margin: 0; padding: 20px 16px 12px; color: var(--muted); }
  .palfoot { display: flex; flex-wrap: wrap; gap: 6px 16px; padding: 10px 16px; border-top: 1px solid var(--line); font-size: 12px; color: var(--muted); }
  .pal kbd { font: 11px ui-monospace, Menlo, monospace; padding: 0 5px; border: 1px solid var(--line); border-radius: 5px; background: var(--soft); color: var(--muted); }
  :host([compact]) .palscrim { padding: 0; }
  :host([compact]) .pal { max-width: none; height: 100%; max-height: none; border-radius: 0; }
  .palclose { display: none; flex: none; margin-right: -8px; }
  :host([compact]) .palfoot, :host([compact]) .palin kbd { display: none; }
  :host([compact]) .palclose { display: inline-grid; }
  /* ports and the connection test on the same footing: label above the value, no boxes */
  .facts .pftile { background: none; border-radius: 0; padding: 0; display: grid; }
  .facts .pftile small { order: -1; display: block; font-size: 12px; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); margin-bottom: 2px; }
  .facts .pftile b { font-size: 26px; font-weight: 300; letter-spacing: -.02em; color: var(--tone); }
  .facts .pftile.open b { color: var(--warn); }
  .facts .checktile { background: none; padding: 0; border-radius: 0; }
  .facts .checktile .ico { background: color-mix(in srgb, var(--tone) 14%, var(--surface)); }
  .facts .checktile.bad .ico { background: var(--bad-soft); }
  .facts .checktile.bad b { color: var(--bad); }
  /* the card "radio channel and environment": a row per band, one of them open. Its own names (cn-):
     .plot, .bars, .badge and .list mean something else on other pages. The width of the card decides,
     not that of the page: the charts are drawn for it (NARROW in panel-channel.js) */
  .chan { container: chan / inline-size; overflow: hidden; }
  #chan, .cn-band > button { scroll-margin-top: 120px; }
  .card + #chan:not(.card) { margin-top: var(--gap); }
  .cn-head { display: flex; align-items: center; gap: 14px; padding: 16px 18px; }
  .cn-head .ico { width: 40px; height: 40px; border-radius: 12px; }
  .cn-head { flex-wrap: wrap; }
  .cn-head > div { flex: 1 1 180px; min-width: 0; }
  .cn-head h2:focus { outline: none; }
  .cn-head small { display: block; font-size: 13px; color: var(--muted); }
  .cn-wait { display: grid; gap: 12px; padding: 4px 18px 20px; }
  .cn-band { border-top: 1px solid var(--line); }
  .cn-band > button { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; gap: 8px 16px; align-items: center; width: 100%; padding: 14px 18px; text-align: left; }
  .cn-band > button:hover { background: var(--soft); }
  .cn-band > button:focus-visible { outline-offset: -3px; }
  .cn-badge { width: 52px; height: 52px; border-radius: 14px; display: grid; place-content: center; text-align: center; background: var(--neutral-soft); line-height: 1.05; }
  .cn-badge b { font-size: 17px; font-weight: 600; }
  .cn-badge span { font-size: 11px; color: var(--muted); }
  [aria-expanded="true"] > .cn-badge { background: var(--accent); color: var(--on-accent); }
  [aria-expanded="true"] > .cn-badge span { color: inherit; }
  .cn-t { min-width: 0; }
  .cn-t b { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-size: 16px; font-weight: 500; }
  .cn-t small { display: block; margin-top: 2px; font-size: 13px; color: var(--muted); }
  .cn-t small.warn { color: var(--warn); }
  .cn-tag { font-size: 11px; font-weight: 500; padding: 2px 8px; border-radius: 9px; background: var(--neutral-soft); color: var(--neutral-text); }
  .cn-chev { grid-column: 4; grid-row: 1; display: inline-grid; color: var(--muted); transition: transform .15s; }
  [aria-expanded="true"] > .cn-chev { transform: rotate(90deg); }
  .cn-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 22px; padding: 4px 18px 18px; }
  .cn-body h3 { margin: 0 0 8px; font-size: 13px; font-weight: 600; }
  .cn-body h3 span { margin-left: 6px; font-weight: 400; color: var(--muted); }
  .cn-split { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 22px; align-items: start; }
  .cn-plot { padding: 8px 8px 6px; border-radius: 14px; background: var(--soft); }
  .chan .chart { display: block; width: 100%; height: auto; }
  .chan .chart text { fill: var(--muted); font-size: 11px; font-family: inherit; font-variant-numeric: tabular-nums; }
  .chan .chart .axis { stroke: var(--input-line); }
  .chan .chart .grid { stroke: var(--line); stroke-dasharray: 2 4; }
  .chan .chart .own { fill: url(#chan-own); stroke: var(--accent); stroke-width: 2.5; }
  .chan .chart .og1 { stop-color: var(--accent); stop-opacity: .28; }
  .chan .chart .og2 { stop-color: var(--accent); stop-opacity: .05; }
  .chan .chart .ownt { fill: var(--accent-hover); font-size: 12px; font-weight: 600; }
  .chan .chart .nb { fill: var(--muted); fill-opacity: .07; stroke: var(--muted); stroke-opacity: .7; stroke-width: 1.2; stroke-dasharray: 4 3; }
  .chan .chart .pill { fill: var(--accent); }
  .chan .chart .pillt { fill: var(--on-accent); font-weight: 600; }
  .chan .chart .ifz { fill: var(--warn); fill-opacity: .08; }
  .chan .chart .ifb { fill: var(--warn); fill-opacity: .85; }
  .chan .chart .ift { fill: var(--warn); font-weight: 500; }
  .chan .chart .tx { fill: var(--ok); }
  .chan .chart .rx { fill: var(--accent); }
  .cn-key { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-top: 10px; font-size: 12px; color: var(--muted); }
  .cn-key i { display: inline-block; width: 10px; height: 10px; margin-right: 5px; border-radius: 3px; }
  .cn-key .tx { background: var(--ok); }
  .cn-key .rx { background: var(--accent); }
  .cn-list { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
  .cn-list li { display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 9px 12px; border-top: 1px solid var(--line); }
  .cn-list li:first-child { border-top: 0; }
  .cn-list b { flex: 1; min-width: 0; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cn-bars { display: inline-flex; align-items: flex-end; gap: 2px; height: 16px; flex: none; }
  .cn-bars i { width: 4px; border-radius: 1px; background: var(--input-line); }
  .cn-bars i.on { background: var(--text); }
  .cn-ch { position: relative; flex: none; display: grid; place-items: center; min-width: 34px; height: 28px; padding: 0 6px; border-radius: 8px; background: var(--neutral-soft); font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .cn-ch.same { background: var(--warn-soft); color: var(--warn); }
  .cn-more { min-height: 44px; font-size: 13px; font-weight: 500; color: var(--accent); }
  .cn-more:hover { color: var(--accent-hover); }
  .cn-quiet { padding: 18px; border: 1px dashed var(--line); border-radius: 14px; text-align: center; font-size: 13px; color: var(--muted); }
  .cn-quiet a { color: var(--accent); text-underline-offset: 2px; }
  .cn-quiet p { margin: 0 0 8px; }
  .cn-head .spin { flex: none; }
  .cn-set { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px 16px; margin-bottom: 10px; }
  .cn-body .cn-set h3 { margin: 0; }
  .cn-auto { display: flex; align-items: center; gap: 10px; font-weight: 500; }
  .cn-picker { display: grid; grid-template-columns: repeat(auto-fill, minmax(50px, 1fr)); gap: 6px; }
  .cn-picker button { position: relative; display: grid; justify-items: center; align-content: center; gap: 4px; min-height: 48px; padding: 7px 4px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); font-weight: 500; font-variant-numeric: tabular-nums; }
  .cn-picker button:hover:not([disabled]) { border-color: var(--accent); }
  .cn-picker button.now { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
  .cn-picker button.bad { border-color: var(--warn); background: var(--warn-soft); }
  .cn-picker button[aria-pressed="true"] { border-color: var(--accent); background: var(--accent); color: var(--on-accent); }
  .cn-picker button[disabled] { opacity: .55; cursor: default; }
  .cn-picker button small { font-size: 11px; line-height: 1; color: var(--muted); }
  .cn-picker button small.hi { font-weight: 600; color: var(--warn); }
  .cn-picker button[aria-pressed="true"] small { color: inherit; }
  .cn-picker .dfs::before { content: ""; position: absolute; top: 5px; left: 5px; width: 5px; height: 5px; border: 1px solid currentColor; border-radius: 50%; opacity: .6; }
  .cn-apply { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin: -4px -18px -18px; padding: 12px 18px; background: var(--accent-soft); }
  .cn-apply b { font-weight: 600; }
  .cn-actions { display: flex; gap: 8px; margin-left: auto; }
  @container chan (max-width: 600px) {
    .cn-head { padding: 14px; }
    .cn-wait { padding: 4px 14px 18px; }
    .cn-band > button { grid-template-columns: auto minmax(0, 1fr) auto; gap: 8px 12px; padding: 12px 14px; }
    .cn-over { grid-column: 2 / -1; grid-row: 2; }
    .cn-chev { grid-column: 3; }
    .cn-body { padding: 4px 14px 14px; }
    .cn-apply { margin: -4px -14px -14px; padding: 12px 14px; }
    .cn-split { grid-template-columns: minmax(0, 1fr); }
  }
  @media (prefers-reduced-motion: reduce) { .cn-chev { transition: none; } }
`;
