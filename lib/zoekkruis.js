// Regel I24 (Jidde 15 dec): elk zoekveld (en het toetsenbord gaat dicht bij scrollen) in de app krijgt een klein kruisje rechts zodra er iets in staat; tik = leegmaken.
// Werkt vanzelf voor elk <input type="search">, ook als een scherm opnieuw wordt opgebouwd. Het eigen kruisje van de browser
// verbergen we, zodat het er op elke telefoon hetzelfde uitziet.
(() => {
  const css = document.createElement('style');
  css.textContent = `input[type=search]::-webkit-search-cancel-button{-webkit-appearance:none;appearance:none;display:none}
input[type=search].zk-in{padding-right:44px!important}
.zk-x{position:absolute;z-index:3;width:30px;height:30px;margin:0;padding:0;border:0;border-radius:50%;background:#E9ECF4;color:#565B7A;display:grid;place-items:center;cursor:pointer;-webkit-tap-highlight-color:transparent;transform:translateY(-50%)}
.zk-x[hidden]{display:none}
.zk-x svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round}`;
  document.head.appendChild(css);
  const KRUIS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  function zet(inp) {
    if (!inp.isConnected) return;
    const ouder = inp.parentElement; if (!ouder) return;
    let x = inp.__zk;
    if (!x || !x.isConnected || x.parentElement !== ouder) {
      if (getComputedStyle(ouder).position === 'static') ouder.style.position = 'relative';
      x = document.createElement('button'); x.type = 'button'; x.className = 'zk-x'; x.setAttribute('aria-label', 'Zoekveld leegmaken'); x.innerHTML = KRUIS;
      // pointerdown voorkomt dat het veld de focus verliest (en het toetsenbord dichtklapt) vóór de tik binnenkomt
      x.addEventListener('pointerdown', e => e.preventDefault());
      x.addEventListener('click', e => {
        e.preventDefault(); e.stopPropagation();
        inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('search', { bubbles: true }));
        x.hidden = true; inp.focus();
      });
      inp.insertAdjacentElement('afterend', x); inp.__zk = x; inp.classList.add('zk-in');
    }
    x.hidden = !inp.value;
    if (!x.hidden) { x.style.top = (inp.offsetTop + inp.offsetHeight / 2) + 'px'; x.style.left = (inp.offsetLeft + inp.offsetWidth - 38) + 'px'; }
  }
  const alle = () => document.querySelectorAll('input[type=search]').forEach(zet);
  document.addEventListener('input', e => { if (e.target.matches && e.target.matches('input[type=search]')) zet(e.target); }, true);
  document.addEventListener('focusin', e => { if (e.target.matches && e.target.matches('input[type=search]')) zet(e.target); });
  let wacht = false;
  new MutationObserver(() => { if (wacht) return; wacht = true; requestAnimationFrame(() => { wacht = false; alle(); }); })
    .observe(document.documentElement, { childList: true, subtree: true });
  addEventListener('resize', alle);
  // Toetsenbord (Jidde 15 dec, hele app): dicht zodra je gaat scrollen buiten het zoekveld, en bij Enter.
  // Bewust bij scrollen en niet bij een losse tik, zodat een tik op een zoekresultaat altijd gewoon werkt.
  let startY = null;
  document.addEventListener('touchstart', e => { startY = e.touches[0] ? e.touches[0].clientY : null; }, { passive: true });
  document.addEventListener('touchmove', e => {
    const a = document.activeElement; if (!a || !a.matches || !a.matches('input[type=search]') || startY == null) return;
    if (e.target === a) return;
    if (Math.abs((e.touches[0] ? e.touches[0].clientY : startY) - startY) > 8) a.blur();
  }, { passive: true });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches && e.target.matches('input[type=search]')) e.target.blur(); });
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', alle); else alle();
})();
