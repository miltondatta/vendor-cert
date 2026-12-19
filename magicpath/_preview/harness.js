// M15 multi-width harness: runs audit.js inside an iframe of each width for each build. Results → localStorage.__res (JSON).
window.__harness = async (builds, widths = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920], wait = 650) => {
  const code = await fetch('/audit.js?' + Date.now()).then((r) => r.text());
  let f = document.getElementById('__hf');
  if (!f) { f = document.createElement('iframe'); f.id = '__hf'; Object.assign(f.style, { position: 'fixed', top: '0', left: '0', height: '900px', border: '2px solid red', background: '#fff', zIndex: 99999 }); document.body.appendChild(f); }
  const res = JSON.parse(localStorage.__res || '{}');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (const b of builds) {
    res[b] = res[b] || {};
    for (const W of widths) {
      if (res[b][W]) continue; // resumable
      localStorage.__prog = `${b} @ ${W} loading`;
      f.style.width = W + 'px';
      await new Promise((r) => { f.onload = r; f.src = `/?b=${b}&w=${W}&t=${Date.now()}`; });
      for (let i = 0; i < 60; i++) { await sleep(250); if (f.contentDocument?.getElementById('root')?.children.length) break; }
      await sleep(900);
      const cw = f.contentWindow; cw.eval(code);
      let out;
      try {
        if (cw.__jl().length) out = await cw.__sw(0, 999, wait);
        else { const iss = cw.__check(); out = { n: 1, bad: iss.length ? { '(single page)': iss } : {} }; }
      } catch (e) { out = { n: 0, bad: { HARNESS: [String(e)] } }; }
      res[b][W] = out; localStorage.__res = JSON.stringify(res);
      localStorage.__prog = `${b} @ ${W} done (${out.n} screens, ${Object.keys(out.bad).length} with issues)`;
    }
  }
  localStorage.__prog = 'ALL DONE ' + builds.join(',');
};
window.__summary = (b) => { const res = JSON.parse(localStorage.__res || '{}'); const r = res[b] || {}; const agg = {}; for (const W of Object.keys(r)) for (const [scr, iss] of Object.entries(r[W].bad)) for (const i of iss) { const k = i.split(' ')[0]; agg[k] = agg[k] || {}; agg[k][W] = (agg[k][W] || 0) + 1; } return { widths: Object.fromEntries(Object.entries(r).map(([W, x]) => [W, x.n])), agg }; };
window.__detail = (b, kind, W) => { const res = JSON.parse(localStorage.__res || '{}'); const out = []; for (const w of W ? [W] : Object.keys(res[b] || {})) for (const [scr, iss] of Object.entries(res[b][w].bad)) for (const i of iss) if (i.startsWith(kind)) out.push(`${w} | ${scr} | ${i.slice(0, 260)}`); return out; };
'harness loaded';
