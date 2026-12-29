export const CSS_TEXT = `
:host{all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483600;
  --ink:#15171c;--mute:#6b7280;--line:#e5e7eb;--bg:#fff;--soft:#f6f7f9;--accent:#3b5bdb;--ok:#15803d;--warn:#b45309;--bad:#b91c1c;
  font:13px/1.45 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink)}
*{box-sizing:border-box}
button,input,textarea,select{font:inherit;color:inherit}
button{white-space:nowrap;cursor:pointer;border:1px solid var(--line);background:var(--bg);border-radius:7px;padding:5px 10px;line-height:1.2}
button:hover{background:var(--soft)}
button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
button.primary{background:var(--ink);border-color:var(--ink);color:#fff}
button.primary:hover{background:#2a2e37}
button.ghost{border-color:transparent;background:none;padding:4px 6px;color:var(--mute)}
button.ghost:hover{background:var(--soft);color:var(--ink)}
button.on{background:var(--ink);border-color:var(--ink);color:#fff}
button:disabled{opacity:.45;cursor:default}
textarea,input[type=text],select{width:100%;border:1px solid var(--line);border-radius:7px;padding:7px 9px;background:var(--bg)}
textarea{resize:vertical;min-height:62px}
kbd{font:11px ui-monospace,monospace;border:1px solid var(--line);border-radius:4px;padding:0 4px;color:var(--mute);background:var(--bg)}
.bar,.dock,.composer,.toast{pointer-events:auto}
.bar>*{flex:none}.bar{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);display:flex;align-items:center;gap:6px;max-width:calc(100vw - 20px);
  background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:6px;box-shadow:0 6px 24px rgba(15,23,42,.14)}
.bar .route{font:12px ui-monospace,monospace;max-width:220px;min-width:40px;flex-shrink:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 6px}
.bar .sep{width:1px;align-self:stretch;background:var(--line);margin:2px}
.cov{padding:0 6px;color:var(--mute);white-space:nowrap}
.cov b{color:var(--ink);font-weight:600}
.dock{position:fixed;top:10px;bottom:10px;width:300px;background:var(--bg);border:1px solid var(--line);border-radius:12px;
  box-shadow:0 10px 30px rgba(15,23,42,.14);display:flex;flex-direction:column;overflow:hidden}
.dock.left{left:10px}.dock.right{right:10px;width:340px}
.dock header{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--line)}
.dock header h2{margin:0;font-size:13px;font-weight:600;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.scroll{overflow:auto;flex:1;overscroll-behavior:contain}
.pad{padding:10px 12px}
.goal{padding:10px 12px;border-bottom:1px solid var(--line);background:var(--soft)}
.goal p{margin:0 0 6px}
.label{font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--mute);margin:0 0 4px}
.meter{height:6px;border-radius:3px;background:var(--line);display:flex;overflow:hidden;margin:6px 0}
.meter i{display:block;height:100%}
.nums{display:grid;grid-template-columns:1fr 1fr;gap:2px 10px;color:var(--mute);font-size:12px}
.nums b{color:var(--ink);font-weight:600}
.filters{display:flex;gap:4px;padding:8px 12px;flex-wrap:wrap;border-bottom:1px solid var(--line)}
.filters button{padding:3px 8px;border-radius:999px;font-size:12px}
.group{padding:10px 12px 2px;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--mute);display:flex;justify-content:space-between}
.row{display:flex;align-items:center;gap:8px;width:100%;text-align:left;border:0;border-radius:0;padding:6px 12px;background:none}
.row:hover{background:var(--soft)}
.row.cur{background:#eef2ff}
.row .r{flex:1;font:12px ui-monospace,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row .n{font-size:11px;color:var(--mute);white-space:nowrap}
.dot{width:9px;height:9px;border-radius:50%;flex:none;border:1.5px solid #c4c8d0;background:transparent}
.dot.reviewed{background:#94a3b8;border-color:#94a3b8}.dot.approved{background:var(--ok);border-color:var(--ok)}
.dot.changes{background:var(--warn);border-color:var(--warn)}.dot.blocked{background:var(--bad);border-color:var(--bad)}
.dot.out_of_scope{border-style:dashed}.dot.stale{background:repeating-linear-gradient(45deg,var(--warn) 0 2px,#fff 2px 4px);border-color:var(--warn)}
.tabs{display:flex;border-bottom:1px solid var(--line)}
.tabs button{flex:1;border:0;border-radius:0;border-bottom:2px solid transparent;padding:8px;color:var(--mute);background:none}
.tabs button.on{color:var(--ink);border-bottom-color:var(--ink);background:none}
.card{border-bottom:1px solid var(--line);padding:10px 12px}
.card .top{display:flex;align-items:center;gap:6px;margin-bottom:4px}
.card p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
.num{width:18px;height:18px;border-radius:50%;background:var(--accent);color:#fff;font-size:11px;display:grid;place-items:center;flex:none}
.chip{font-size:11px;border-radius:999px;padding:1px 7px;background:var(--soft);color:var(--mute);white-space:nowrap}
.chip.implemented,.chip.needs_reply{background:#fef3c7;color:var(--warn)}.chip.verified,.chip.done{background:#dcfce7;color:var(--ok)}
.chip.queued,.chip.running{background:#e0e7ff;color:var(--accent)}.chip.failed,.chip.rejected{background:#fee2e2;color:var(--bad)}
.meta{font-size:11px;color:var(--mute);margin-top:4px;overflow-wrap:anywhere}
.acts{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}
.acts button{font-size:12px;padding:3px 8px}
.reply{margin-top:6px;padding-left:8px;border-left:2px solid var(--line);font-size:12px}
.foot{border-top:1px solid var(--line);padding:10px 12px;display:flex;gap:6px;align-items:center}
.foot select{width:auto;flex:none;padding:5px 6px}
.empty{padding:22px 14px;color:var(--mute);text-align:center}
.feed{background:#0f1218;color:#d6dae3;border-radius:8px;padding:8px 10px;margin-top:8px;max-height:230px;overflow:auto;font:11.5px/1.5 ui-monospace,monospace}
.feed div{white-space:pre-wrap;overflow-wrap:anywhere}
.feed .tool{color:#8b93a5}.feed .error{color:#fca5a5}.feed .you{color:#93c5fd}
.warnbox{background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:8px 10px;margin:8px 12px;font-size:12px;color:#78350f;overflow-wrap:anywhere}
.hl{position:fixed;border:2px solid var(--accent);background:rgba(59,91,219,.08);border-radius:3px;pointer-events:none}
.hltag{position:fixed;background:var(--accent);color:#fff;font:11px ui-monospace,monospace;padding:1px 6px;border-radius:3px;pointer-events:none;white-space:nowrap}
.pin{position:fixed;width:22px;height:22px;border-radius:50% 50% 50% 2px;background:var(--accent);color:#fff;border:2px solid #fff;font-size:11px;
  display:grid;place-items:center;pointer-events:auto;cursor:pointer;box-shadow:0 2px 6px rgba(15,23,42,.3);padding:0}
.pin.verified{background:var(--ok)}.pin.implemented{background:var(--warn)}
.composer{position:fixed;width:320px;background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:10px;box-shadow:0 12px 34px rgba(15,23,42,.2);display:grid;gap:8px}
.composer .cats{display:flex;gap:4px;flex-wrap:wrap}
.composer .cats button{font-size:12px;padding:3px 8px;border-radius:999px}
.toast{position:fixed;left:50%;bottom:66px;transform:translateX(-50%);background:var(--ink);color:#fff;border-radius:8px;padding:7px 12px;max-width:min(520px,calc(100vw - 24px))}
.menu{position:relative}
.menu .pop{position:absolute;bottom:calc(100% + 8px);right:0;background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:4px;display:grid;min-width:190px;box-shadow:0 10px 30px rgba(15,23,42,.16)}
.menu .pop button{border:0;text-align:left;border-radius:6px}
@media (max-width:760px){.dock{width:auto!important;left:8px!important;right:8px!important;top:8px;bottom:64px}.bar .route,.cov{display:none}}
@media (prefers-reduced-motion:no-preference){.dock{animation:in .12s ease-out}@keyframes in{from{opacity:0;transform:translateY(4px)}}}
`;
