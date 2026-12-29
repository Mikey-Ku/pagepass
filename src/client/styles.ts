// The fonts are served by pagepass itself. @font-face has to live in the page, not the shadow root, so
// the family names are prefixed to stay out of the app's way.
export const FONT_FACES = `
@font-face{font-family:"pagepass-sans";src:url("/__pagepass/fonts/sans.woff2") format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:"pagepass-mono";src:url("/__pagepass/fonts/mono.woff2") format("woff2");font-weight:100 900;font-display:swap}
`;

export const CSS_TEXT = `
:host{all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483600;
  --ink:#0d0e10;--ink-2:#202124;--text:#3c4043;--mute:#5f6368;--faint:#6f747a;--hair:#9aa0a6;
  --bg:#fff;--soft:#f6f7f8;--soft-2:#eef0f2;--line:#e6e8eb;--line-2:#d5d9de;
  --blue:#2f6bff;--blue-ink:#1b4fd6;--blue-soft:#edf2ff;--ok:#0f9d77;--ok-ink:#08684e;--ok-soft:#e6f6f1;--warn:#9c4307;--warn-soft:#fff3e6;--bad:#d1293d;--bad-ink:#b01c30;--bad-soft:#fdecee;
  --sans:"pagepass-sans",Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;
  --mono:"pagepass-mono","Geist Mono",ui-monospace,"SF Mono",Menlo,monospace;
  --shadow:0 1px 2px rgba(16,24,40,.05),0 6px 20px rgba(16,24,40,.07);
  --shadow-lg:0 2px 8px rgba(16,24,40,.08),0 24px 60px rgba(16,24,40,.18);
  /* scales taken from StackWise's mk-ui and its Apple theme: spacing, type, radius, motion, focus ring, glass */
  --s1:4px;--s2:8px;--s3:12px;--s4:16px;--t-xs:11px;--t-sm:13px;--t-base:15px;
  --r-sm:6px;--r:10px;--r-lg:14px;--r-xl:20px;--r-full:999px;
  --ease:cubic-bezier(.25,.1,.25,1);--dur-fast:.15s;--dur:.22s;--dur-slow:.35s;
  --ring:0 0 0 3px color-mix(in srgb,var(--blue) 35%,transparent);
  --glass:rgba(255,255,255,.97);--glass-line:rgba(0,0,0,.08);--blur:saturate(180%) blur(24px);--fill:rgba(118,118,128,.12);
  font:13px/1.5 var(--sans);letter-spacing:-.006em;color:var(--text);-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
*{box-sizing:border-box}
button,input,textarea,select{font:inherit;letter-spacing:inherit;color:inherit}
.ico{flex:none;display:block}
.mono{font-family:var(--mono);font-size:12px;letter-spacing:-.01em}

/* ---------- controls ---------- */
button{white-space:nowrap;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 13px;
  border:1px solid var(--line-2);background:var(--bg);color:var(--ink-2);border-radius:999px;font-weight:500;line-height:1;
  transition:background var(--dur-fast) var(--ease),border-color var(--dur-fast) var(--ease),color var(--dur-fast) var(--ease),transform var(--dur-fast) var(--ease),box-shadow var(--dur-fast) var(--ease)}
button:hover{background:var(--soft);border-color:var(--hair)}
button:active{transform:scale(.97)}
button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible,summary:focus-visible{outline:2px solid var(--blue);outline-offset:2px;box-shadow:var(--ring)}
button>.ico:last-child:not(:first-child){transition:transform var(--dur-fast) var(--ease)}
button:hover:not(:disabled)>.ico:last-child:not(:first-child){transform:translateX(2px)}
button.primary{background:var(--ink);border-color:var(--ink);color:#fff}
button.primary:hover{background:#2a2c31;border-color:#2a2c31}
button.ghost{border-color:transparent;background:none;color:var(--mute)}
button.ghost:hover{background:var(--soft-2);color:var(--ink)}
button.icon{width:32px;padding:0}
button.sm{height:28px;padding:0 11px;font-size:12px}
button.sm.icon{width:28px;padding:0}
button:disabled{opacity:.4;cursor:default;transform:none}
button.link{height:auto;padding:0;border:0;background:none;color:var(--blue-ink);border-radius:4px;font-weight:500}
button.link:hover{text-decoration:underline;background:none}
textarea,input[type=text],select{width:100%;border:1px solid var(--line-2);border-radius:12px;padding:8px 11px;background:var(--bg);color:var(--ink);
  transition:border-color var(--dur-fast) var(--ease),box-shadow var(--dur-fast) var(--ease)}
textarea:hover,input[type=text]:hover,select:hover{border-color:var(--hair)}
textarea:focus,input[type=text]:focus,select:focus{outline:none;border-color:var(--blue);box-shadow:var(--ring)}
textarea{resize:vertical;min-height:68px;line-height:1.45;display:block}
textarea::placeholder,input::placeholder{color:var(--faint)}
select{height:32px;padding:0 28px 0 11px;border-radius:999px;appearance:none;cursor:pointer;
  background:var(--bg) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%235f6368' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7 10l5 5 5-5'/%3E%3C/svg%3E") no-repeat right 8px center}
input[type=checkbox]{width:15px;height:15px;margin:0;accent-color:var(--ink);cursor:pointer;flex:none}
kbd{font:500 10.5px/16px var(--mono);min-width:18px;height:18px;text-align:center;border:1px solid var(--line-2);border-radius:5px;padding:0 4px;color:var(--mute);background:var(--bg);display:inline-block}
label.check{display:flex;align-items:center;gap:8px;cursor:pointer;color:var(--text)}
.seg{display:flex;gap:2px;padding:3px;background:var(--fill);border-radius:999px}
.seg button{flex:1;min-width:0;height:26px;padding:0 7px;border:0;background:none;color:var(--mute);font-size:12px;gap:5px}
.seg button:hover{color:var(--ink);background:none}
.seg button.on{background:var(--bg);color:var(--ink);box-shadow:0 1px 2px rgba(16,24,40,.12)}
.seg .ct{color:var(--faint);font-weight:400;font-variant-numeric:tabular-nums}

/* tooltips: plain text from data-tip, shown after a short pause */
[data-tip]{position:relative}
[data-tip]:hover::after,[data-tip]:focus-visible::after{content:attr(data-tip);position:absolute;left:50%;bottom:calc(100% + 10px);transform:translateX(-50%);
  background:var(--ink);color:#fff;font:500 11.5px/1.3 var(--sans);padding:5px 9px;border-radius:8px;white-space:nowrap;pointer-events:none;z-index:5;
  box-shadow:var(--shadow);animation:tip .12s var(--ease) .45s both}
[data-tip].tip-down:hover::after{bottom:auto;top:calc(100% + 8px)}
@keyframes tip{from{opacity:0;transform:translate(-50%,3px)}}

/* ---------- the bar ---------- */
.bar,.dock,.composer,.toast,.lightbox{pointer-events:auto}
.bar{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);display:flex;align-items:center;gap:2px;max-width:calc(100vw - 16px);
  background:var(--ink);color:#fff;border-radius:999px;padding:6px;box-shadow:var(--shadow-lg),inset 0 0 0 1px rgba(255,255,255,.08)}
.bar>*{flex:none}
.bar .b{height:38px;padding:0 13px;border:0;background:none;color:#d9dce1;gap:8px}
.bar .b:hover{background:rgba(255,255,255,.1);color:#fff}
.bar .b.on{background:rgba(255,255,255,.16);color:#fff}
.bar .b.picking{background:var(--blue);color:#fff}
.bar .b.next{background:#fff;color:var(--ink);padding:0 14px 0 16px}
.bar .b.next:hover{background:#e8eaed}
.bar .b:focus-visible{outline-color:#fff}
.bar kbd{background:rgba(255,255,255,.1);border-color:transparent;color:#aeb3bb}
.bar .b.next kbd{background:var(--soft-2);color:var(--mute)}
.bar .sep{width:1px;height:20px;background:rgba(255,255,255,.16);margin:0 5px}
.bar .cov{font-variant-numeric:tabular-nums;color:#aeb3bb;font-weight:400}
.bar .cov b{color:#fff;font-weight:600}
.bar .where{max-width:250px;min-width:0;flex-shrink:1;padding:0 9px 0 12px}
.bar .where .mono{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#fff;min-width:0}
.bar .where .ico{opacity:.6}
.bar .count{min-width:19px;height:19px;padding:0 5px;border-radius:999px;background:var(--blue);color:#fff;font-size:11px;font-weight:600;display:inline-grid;place-items:center;font-variant-numeric:tabular-nums}
.bar .count.check{background:#f59f00;color:#1a1300}
.bar .dot{border-color:#7d838c}
.ring{flex:none;display:block}

.dot{width:9px;height:9px;border-radius:50%;flex:none;border:1.5px solid #b6bbc3;background:transparent;display:inline-block}
.dot.reviewed{background:#7d838c;border-color:#7d838c}.dot.approved{background:var(--ok);border-color:var(--ok)}
.dot.changes{background:#f08c00;border-color:#f08c00}.dot.blocked{background:var(--bad);border-color:var(--bad)}
.dot.out_of_scope{border-style:dashed}
.dot.stale{background:conic-gradient(#f08c00 0 50%,transparent 0);border-color:#f08c00}
.dot.partial{background:conic-gradient(var(--ok) 0 50%,transparent 0);border-color:var(--ok)}

/* ---------- menus ---------- */
.menu{position:relative;display:flex;min-width:0;flex-shrink:1}
.pop{position:absolute;bottom:calc(100% + 14px);left:50%;transform:translateX(-50%);width:288px;background:var(--bg);color:var(--text);border:1px solid var(--line);
  border-radius:18px;padding:6px;display:grid;gap:1px;box-shadow:var(--shadow-lg);animation:rise var(--dur) var(--ease)}
.pop .item{height:auto;justify-content:flex-start;text-align:left;border:0;border-radius:12px;padding:8px 10px;gap:10px;white-space:normal;background:none;font-weight:400}
.pop .item:hover{background:var(--soft)}
.pop .item b{display:block;font-weight:500;color:var(--ink)}
.pop .item small{display:block;font-size:11.5px;color:var(--mute);line-height:1.35;margin-top:1px}
.pop .item .dot{margin-top:5px;align-self:flex-start}
.pop .item.cur{background:var(--soft)}
.pop form{padding:8px 10px 6px;display:grid;gap:8px}
.pop .rule{height:1px;background:var(--line);margin:4px 6px}

/* ---------- panels ---------- */
.dock{position:fixed;top:12px;bottom:84px;width:324px;background:var(--glass);-webkit-backdrop-filter:var(--blur);backdrop-filter:var(--blur);border:1px solid var(--glass-line);border-radius:var(--r-xl);
  box-shadow:var(--shadow-lg);display:flex;flex-direction:column;overflow:hidden}
.dock.left{left:12px}.dock.right{right:12px;width:384px}
.dock{transition:opacity var(--dur) var(--ease),transform var(--dur) var(--ease)}
.picking .dock{opacity:0;pointer-events:none}
.picking .dock.left{transform:translateX(-12px)}.picking .dock.right{transform:translateX(12px)}
.dock>header{display:flex;align-items:center;gap:8px;padding:12px 12px 12px 16px}
.dock>header h2{margin:0;font-size:14px;font-weight:600;letter-spacing:-.015em;color:var(--ink);flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dock>header .seg{flex:1}
.scroll{overflow:auto;flex:1;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--line-2) transparent}
.label{font-size:11px;font-weight:500;letter-spacing:.05em;text-transform:uppercase;color:var(--faint);margin:0 0 6px}
.chip{font-size:11px;font-weight:500;border-radius:999px;padding:2px 8px;background:var(--soft-2);color:var(--mute);white-space:nowrap;display:inline-flex;align-items:center;gap:4px;line-height:1.4}
.chip.mono{font-family:var(--mono);font-size:10.5px;max-width:120px;overflow:hidden;text-overflow:ellipsis;display:block}
.chip.implemented,.chip.needs_reply{background:var(--warn-soft);color:var(--warn)}.chip.verified,.chip.done{background:var(--ok-soft);color:var(--ok-ink)}
.chip.queued,.chip.running{background:var(--blue-soft);color:var(--blue-ink)}.chip.failed,.chip.rejected{background:var(--bad-soft);color:var(--bad-ink)}
.chip.reopened{background:var(--warn-soft);color:var(--warn)}
.chip.running::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor;animation:pulse 1.2s ease-in-out infinite}
@keyframes pulse{50%{opacity:.25}}

.goal{margin:0 12px 10px;padding:14px;border-radius:16px;background:var(--soft)}
.goal p{margin:0}
.goal .text{color:var(--ink);font-weight:500;line-height:1.4}
.goal form{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
.goal .rowf{display:flex;gap:6px}
.big{display:flex;align-items:baseline;gap:6px;margin-top:12px;color:var(--mute)}
.big b{font-size:26px;font-weight:600;letter-spacing:-.03em;color:var(--ink);line-height:1;font-variant-numeric:tabular-nums}
.meter{height:8px;border-radius:999px;background:var(--line);display:flex;gap:2px;overflow:hidden;margin:10px 0}
.meter i{display:block;height:100%;border-radius:999px;transition:width var(--dur-slow) var(--ease)}
.nums{display:grid;grid-template-columns:1fr 1fr;gap:3px 12px;color:var(--mute);font-size:12px}
.nums span{display:flex;align-items:center;gap:6px}.nums b{color:var(--ink);font-weight:600;font-variant-numeric:tabular-nums}
.nums i{width:7px;height:7px;border-radius:50%;flex:none}
.goal{padding:12px 14px}
.sum{display:flex;align-items:center;justify-content:space-between}
.sum .big{margin-top:0}
.nums:empty{display:none}
.goalline{width:100%;height:auto;min-height:28px;margin-top:8px;padding:5px 8px;border:0;border-radius:10px;background:none;justify-content:flex-start;gap:7px;text-align:left;white-space:normal;font-weight:400;color:var(--mute);line-height:1.35}
.goalline:hover{background:var(--soft-2);color:var(--ink)}
.goalline:active{transform:none}
.goalline b{font-weight:500;color:var(--ink)}
.goalline .ico{align-self:flex-start;margin-top:2px}
.scroll>section{padding-bottom:6px}
.fold{width:calc(100% - 16px);margin:0 8px;height:32px;padding:0 9px 0 5px;border:0;border-radius:10px;background:none;justify-content:flex-start;gap:5px;text-align:left;font-weight:500;color:var(--ink);position:sticky;top:0;z-index:1;background:#fff}
.fold:hover{background:var(--soft)}
.fold:active{transform:none}
.fold .tw{display:grid;place-items:center;color:var(--hair);transform:rotate(-90deg);transition:transform var(--dur-fast) var(--ease)}
.fold .tw.open{transform:none}
.fold .name{flex:1;overflow:hidden;text-overflow:ellipsis}
.fold .n{font-size:11px;font-weight:400;color:var(--mute)}
.fold .prog{font-size:11px;font-weight:500;color:var(--mute);background:var(--soft-2);border-radius:999px;padding:1px 7px;font-variant-numeric:tabular-nums}
.fold .prog.all{background:var(--ok-soft);color:var(--ok-ink)}
.fold.here .name{color:var(--blue-ink)}
.row.in{width:calc(100% - 34px);margin-left:26px}
.acts{display:flex;gap:6px;margin-top:10px;flex-wrap:wrap;align-items:center}
.tools{padding:0 12px 10px;display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
.search{position:relative}
.search .ico{position:absolute;left:11px;top:8px;color:var(--hair)}
.search input{padding-left:33px;border-radius:999px;height:32px}
.group{padding:12px 16px 4px;font-size:11px;font-weight:500;letter-spacing:.05em;text-transform:uppercase;color:var(--faint);display:flex;justify-content:space-between;position:sticky;top:0;background:#fff;z-index:1}
.row{display:flex;align-items:center;justify-content:flex-start;gap:9px;width:calc(100% - 16px);margin:0 8px;height:32px;text-align:left;border:0;border-radius:10px;padding:0 9px;background:none;font-weight:400}
.row:hover{background:var(--soft)}
.row:active{transform:none}
.row.cur{background:var(--blue-soft)}
.row.cur .r{color:var(--blue-ink)}
.row .r{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink-2);font-family:var(--mono);font-size:12px}
.row .n{font-size:11px;color:var(--mute);white-space:nowrap}
.row .n.hot{color:var(--warn);font-weight:500}
.row .sz{display:flex;gap:1px;color:var(--line-2)}
.row .sz .got{color:var(--ok)}
.row.cur .sz{color:#b9c6ea}

/* ---------- comments ---------- */
.list{padding:2px 12px 12px;display:grid;gap:8px;align-content:start}
.card{border:1px solid var(--line);border-radius:16px;padding:12px;background:var(--bg);transition:border-color var(--dur-fast) var(--ease),box-shadow var(--dur-fast) var(--ease)}
.card:hover{border-color:var(--line-2);box-shadow:var(--shadow)}
.card .top{display:flex;align-items:center;gap:6px;margin-bottom:6px}
.card .top .sp{flex:1}
.card p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--ink);line-height:1.45}
.card.flash{animation:flash 1var(--dur) var(--ease)}
@keyframes flash{0%,40%{border-color:var(--blue);box-shadow:0 0 0 3px rgba(47,107,255,.18)}}
.num{width:20px;height:20px;border-radius:50%;background:var(--blue);color:#fff;font-size:11px;font-weight:600;display:grid;place-items:center;flex:none}
.swap{margin-top:8px;border-radius:10px;background:var(--soft);padding:8px 10px;font-size:12px;display:grid;gap:3px}
.swap del{color:var(--mute);text-decoration-color:var(--hair)}.swap ins{color:var(--ink);text-decoration:none;font-weight:500}
.meta{font-size:11.5px;color:var(--mute);margin-top:6px;overflow-wrap:anywhere}
.reply{margin-top:8px;padding:8px 10px;border-radius:10px;background:var(--soft);font-size:12px;overflow-wrap:anywhere;white-space:pre-wrap}
.reply b{color:var(--ink);font-weight:600;margin-right:4px}
.inline{display:grid;gap:6px;margin-top:8px}
.inline .rowf{display:flex;gap:6px;justify-content:flex-end}
.shots{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px}
.shots.one{grid-template-columns:1fr}
.shots button{height:auto;padding:0;border-radius:10px;overflow:hidden;position:relative;display:block;background:var(--soft);border-color:var(--line)}
.shots img{display:block;width:100%;height:auto;max-height:190px;object-fit:cover;object-position:center}
.shots span{position:absolute;left:6px;top:6px;background:rgba(13,14,16,.78);color:#fff;font-size:10.5px;font-weight:500;border-radius:999px;padding:1px 7px}
.foot{border-top:1px solid var(--glass-line);padding:12px;display:flex;gap:6px;align-items:center}
.foot select{width:auto;flex:none}
.empty{padding:36px 22px;color:var(--mute);text-align:center;display:grid;gap:8px;justify-items:center}
.empty .badge{width:40px;height:40px;border-radius:50%;background:var(--soft-2);display:grid;place-items:center;color:var(--mute)}
.empty b{color:var(--ink);font-weight:600;font-size:14px;letter-spacing:-.01em}
.pagehead{padding:10px 16px 2px;display:flex;align-items:center;gap:8px;font-size:12px}
.feed{background:var(--ink);color:#d6dae3;border-radius:12px;padding:10px 12px;margin-top:10px;max-height:240px;overflow:auto;font:11.5px/1.55 var(--mono);scrollbar-width:thin;scrollbar-color:#3a3d44 transparent}
.feed div{white-space:pre-wrap;overflow-wrap:anywhere}
.feed .tool{color:#8b93a5}.feed .error{color:#ff9aa5}.feed .you{color:#8fb3ff}
.note{display:flex;gap:8px;border-radius:12px;padding:9px 11px;margin:0 12px 10px;font-size:12px;line-height:1.4;background:var(--warn-soft);color:#7a3a06;overflow-wrap:anywhere}
.note .ico{margin-top:1px}
.note.plain{background:var(--soft);color:var(--mute)}
.card .note{margin:8px 0 0}

/* ---------- page states and proposed changes ---------- */
.states{margin:2px 12px 10px;padding:12px;border-radius:var(--r-lg);background:var(--soft);display:grid;gap:var(--s1)}
.states .label{margin:0 0 2px}
.state{display:flex;align-items:center;gap:var(--s2)}
.state label{flex:1;min-width:0;color:var(--ink)}
.state label span{overflow-wrap:anywhere}
.state input:checked+span{color:var(--mute);text-decoration:line-through;text-decoration-color:var(--hair)}
.states form{display:flex;gap:6px;margin-top:var(--s1)}
.states form input{height:28px;padding:0 11px;border-radius:var(--r-full);font-size:12px}
.diff{margin:10px 0 0;background:var(--soft);border:1px solid var(--line);border-radius:var(--r);padding:8px 10px;max-height:220px;overflow:auto;font:11.5px/1.55 var(--mono);color:var(--text);white-space:pre-wrap;overflow-wrap:anywhere}
.diff .add{background:var(--ok-soft);color:var(--ok-ink);display:block}.diff .del{background:var(--bad-soft);color:var(--bad-ink);display:block}.diff .hunk{color:var(--mute);display:block}
.chip.ready{background:var(--warn-soft);color:var(--warn)}

/* ---------- on the page ---------- */
.hl{position:fixed;outline:2px solid var(--blue);background:rgba(47,107,255,.08);border-radius:4px;pointer-events:none;transition:all .06s linear}
.hltag{position:fixed;background:var(--blue);color:#fff;font:500 11px/1 var(--mono);padding:4px 7px;border-radius:6px;pointer-events:none;white-space:nowrap}
.pin{position:fixed;width:24px;height:24px;border-radius:50% 50% 50% 4px;background:var(--blue);color:#fff;border:2px solid #fff;font-size:11px;font-weight:600;
  display:grid;place-items:center;pointer-events:auto;cursor:pointer;box-shadow:0 2px 8px rgba(16,24,40,.3);padding:0;height:24px}
.pin:hover{transform:scale(1.14);background:var(--blue);border-color:#fff}
.pin.implemented{background:#f08c00}.pin.queued{background:#7b5cff}
.hint{position:fixed;left:50%;top:16px;transform:translateX(-50%);background:var(--blue);color:#fff;border-radius:999px;padding:5px 5px 5px 16px;font-weight:500;box-shadow:var(--shadow-lg);animation:drop var(--dur) var(--ease);
  display:flex;align-items:center;gap:8px;pointer-events:auto;white-space:nowrap;max-width:calc(100vw - 16px)}
.hint button{background:rgba(255,255,255,.16);border-color:transparent;color:#fff}
.hint button:hover{background:rgba(255,255,255,.28);border-color:transparent}
.hint button.done{background:#fff;color:var(--blue-ink)}
.hint button:focus-visible{outline-color:#fff}
.hint .ct{font-weight:400;opacity:.85;font-variant-numeric:tabular-nums}
.hint kbd{background:var(--blue-soft);border-color:transparent;color:var(--blue-ink)}
.hl.area{border-radius:6px;outline-style:dashed;transition:none}
.hl.held{background:rgba(47,107,255,.05)}
.spot{position:fixed;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;background:var(--blue);border:2px solid #fff;box-shadow:0 0 0 4px rgba(47,107,255,.25);pointer-events:none}
.areabox{position:fixed;border:1.5px dashed var(--blue);border-radius:6px;background:rgba(47,107,255,.04);pointer-events:none}
.areabox.implemented{border-color:#f08c00;background:rgba(240,140,0,.05)}.areabox.queued{border-color:#7b5cff}
.areabox.lit{background:rgba(47,107,255,.14)}
.dock{z-index:2}.bar,.hint,.toast{z-index:3}.lightbox{z-index:5}
.composer kbd{background:rgba(255,255,255,.16);border-color:transparent;color:#fff}
.pagehead input{margin-right:2px}
.composer{position:fixed;width:348px;z-index:4;background:var(--bg);border:1px solid var(--line);border-radius:20px;padding:12px;box-shadow:var(--shadow-lg);display:grid;gap:10px;animation:rise var(--dur) var(--ease)}
.composer .on-el .chip{flex:none}
.composer .on-el{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--mute);min-width:0}
.composer .on-el span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.composer .cats{display:flex;gap:4px}
.composer .cats button{flex:1;height:26px;padding:0 4px;font-size:11.5px;text-transform:capitalize;font-weight:400;color:var(--mute)}
.composer .cats button.on{background:var(--ink);border-color:var(--ink);color:#fff;font-weight:500}
.composer .rowf{display:flex;gap:6px;align-items:center}
.composer .rowf .sp{flex:1}
.toast{position:fixed;left:50%;bottom:82px;transform:translateX(-50%);background:var(--ink);color:#fff;border-radius:999px;padding:9px 16px;font-weight:500;
  max-width:min(560px,calc(100vw - 24px));box-shadow:var(--shadow-lg);animation:rise var(--dur) var(--ease);text-align:center}
.lightbox{position:fixed;inset:0;background:rgba(13,14,16,.72);display:grid;place-items:center;padding:28px;animation:fade .16s ease-out;cursor:zoom-out}
.lightbox .pair{display:flex;gap:14px;max-width:100%;max-height:100%;align-items:flex-start;justify-content:center}
.lightbox figure{margin:0;min-width:0;display:grid;gap:8px;justify-items:start}
.lightbox figcaption{color:#fff;font-weight:500;font-size:12px;background:rgba(255,255,255,.14);border-radius:999px;padding:2px 10px}
.lightbox img{display:block;max-width:100%;max-height:calc(100vh - 110px);border-radius:14px;box-shadow:var(--shadow-lg);background:#fff}

@keyframes rise{from{opacity:0;transform:translateY(6px)}}
@keyframes drop{from{opacity:0;transform:translate(-50%,-6px)}}
@keyframes fade{from{opacity:0}}
.pop{animation-name:poprise}.toast{animation-name:toastrise}
@keyframes poprise{from{opacity:0;transform:translate(-50%,6px)}}
@keyframes toastrise{from{opacity:0;transform:translate(-50%,6px)}}
.dock.left{animation:inl var(--dur) var(--ease)}.dock.right{animation:inr var(--dur) var(--ease)}
@keyframes inl{from{opacity:0;transform:translateX(-10px)}}
@keyframes inr{from{opacity:0;transform:translateX(10px)}}

@media (max-width:820px){
  .dock{width:auto!important;left:8px!important;right:8px!important;top:8px;bottom:70px}
  .bar{bottom:10px}
  .bar .lbl,.bar kbd,.bar .where .mono,.bar .where .ico,.bar .sep{display:none}
  .bar .b{padding:0 11px}
  .lightbox .pair{flex-direction:column;overflow:auto}
}
@media (prefers-reduced-motion:reduce){*,*::after{animation:none!important;transition:none!important}}
`;
