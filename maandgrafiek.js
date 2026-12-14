// Soortpagina: "Wanneer zie je de <soort>?" (wens Jidde 14 dec 2026)
// Staafjes per maand: gemiddeld aantal keer per maand gezien in Nederland (waarnemingen Waarneming.nl + eBird via GBIF.org).
// Data: data/maand-gezien.json {jaren, soorten:{naam:[12 getallen]}}. Zonder data blijft het blok weg.
// Tik op een staafje = dat aantal bovenin. De huidige maand staat standaard geselecteerd.
const Maandgrafiek = (() => {
  const MND = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const LET = ['j', 'f', 'm', 'a', 'm', 'j', 'j', 'a', 's', 'o', 'n', 'd'];
  let data = null;
  const laad = () => data ? Promise.resolve(data) : fetch('data/maand-gezien.json').then(r => r.ok ? r.json() : null).catch(() => null).then(j => (data = j));
  const nl = n => Math.round(n).toLocaleString('nl-NL');
  const nu = () => typeof Maand !== 'undefined' && Maand.index != null ? Maand.index : new Date().getMonth();
  // nette stap voor de hulplijnen: 1, 2 of 5 × 10^n, zodat er 2 à 3 lijnen zijn
  function stap(max) {
    const ruw = max / 2.5, macht = Math.pow(10, Math.floor(Math.log10(ruw)));
    return [1, 2, 2.5, 5, 10].map(f => f * macht).find(s => s >= ruw);
  }
  function teken(sec, rij, kies) {
    const lijn = new URLSearchParams(location.search).get('grafiek') === 'lijn';
    const W = 320, H = 150, L = 40, B = 20, T = 8, max = Math.max(...rij), st = stap(max), top = Math.ceil(max / st) * st;
    const bw = (W - L) / 12, y = v => T + (H - T - B) * (1 - v / top), x = i => L + i * bw + bw / 2;
    let g = '';
    for (let v = 0; v <= top; v += st) g += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="mg-hulp"/><text x="${L - 6}" y="${y(v) + 3.5}" class="mg-as" text-anchor="end">${nl(v)}</text>`;
    let mk = '';
    if (lijn) {
      const p = rij.map((v, i) => [x(i), y(v)]);
      const d = p.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' ');
      mk += `<path d="${d} L${x(11)} ${y(0)} L${x(0)} ${y(0)} Z" class="mg-vlak"/><path d="${d}" class="mg-lijn"/>`;
      mk += rij.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="${i === kies ? 5 : 0}" class="mg-punt"/>`).join('');
    } else {
      mk += rij.map((v, i) => { const h = Math.max(2, y(0) - y(v)); return `<rect x="${(L + i * bw + 3).toFixed(1)}" y="${(y(0) - h).toFixed(1)}" width="${(bw - 6).toFixed(1)}" height="${h.toFixed(1)}" rx="4" class="mg-staaf${i === kies ? ' aan' : ''}"/>`; }).join('');
    }
    const tik = rij.map((v, i) => `<rect x="${L + i * bw}" y="0" width="${bw}" height="${H}" fill="transparent" data-m="${i}"><title>${MND[i]}: ${nl(v)}×</title></rect>`).join('');
    const let_ = LET.map((l, i) => `<text x="${x(i)}" y="${H - 5}" text-anchor="middle" class="mg-mnd${i === kies ? ' aan' : ''}">${l}</text>`).join('');
    sec.querySelector('.mg-kaart').innerHTML = `
      <div class="mg-kop"><span class="mg-maand">${MND[kies].charAt(0).toUpperCase() + MND[kies].slice(1)}${kies === nu() ? ' <small>nu</small>' : ''}</span>${rij[kies] ? `<span class="mg-getal">${nl(rij[kies])}<small>× gezien</small></span>` : '<span class="mg-getal mg-nul">bijna nooit gezien</span>'}</div>
      <svg viewBox="0 0 ${W} ${H}" class="mg-svg" role="img" aria-label="Aantal keer gezien per maand">${g}${mk}${let_}${tik}</svg>`;
    sec.querySelectorAll('[data-m]').forEach(r => r.addEventListener('click', () => teken(sec, rij, +r.dataset.m)));
  }
  function vul() {
    const sec = document.querySelector('[data-maandgrafiek]'); if (!sec) return;
    laad().then(d => {
      const rij = d && d.soorten && d.soorten[sec.dataset.maandgrafiek];
      if (!rij || Math.max(...rij) < 12) { sec.remove(); return; }  // te weinig waarnemingen voor een eerlijk beeld
      sec.hidden = false;
      sec.querySelector('.mg-bron').textContent = `Gemiddeld aantal waarnemingen per maand in Nederland, ${d.jaren}. Bron: waarnemingen die Waarneming.nl en eBird openbaar delen, via GBIF.org. Let op: als er meer vogelaars op pad zijn, komen er ook meer meldingen.`;
      teken(sec, rij, nu());
    });
  }
  return { vul };
})();
