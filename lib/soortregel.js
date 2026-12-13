// Gedeelde soortregel voor de gebiedslijst (Ontdek) en de daglijst. Eén bron, zodat ze nooit uit elkaar lopen.
// x = { naam, foto (volledig pad), pos, nieuw, kans, sub, feit }
// nieuw = oranje sterretje rechtsboven in de foto (Jidde 13 dec 20:46); de aanroeper zet het alleen bij een Waarneming-import
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const woord = k => k >= 50 ? 'grote kans' : k >= 20 ? 'goede kans' : k >= 5 ? 'met wat geluk' : 'bijzonder';
  // Onderregel: status · '12× gezien'. Is x.waar gezet, dan is '× gezien' klikbaar (kaartje waar en wanneer).
  function ksub(x) {
    if (x.sub) return `<span class="ksub">${esc(x.sub)}</span>`;
    const g = x.gezien ? (x.waar ? `<span class="wnklik" data-waar="${esc(x.naam)}" role="button" tabindex="0">${x.gezien}× gezien in 30 dagen</span>` : `${x.gezien}× gezien in 30 dagen`) : '';
    const d = [x.status ? esc(x.status) : '', g].filter(Boolean).join(' · ');
    return d ? `<span class="ksub">${d}</span>` : '';
  }
  function binnen(x) {
    const ft = x.foto ? `background-image:url('${esc(x.foto)}');background-position:${esc(x.pos || '50% 50%')}` : '';
    return `<span class="kft" style="${ft}">${x.foto ? '' : `<span class="letter">${esc(x.naam[0])}</span>`}${x.nieuw ? '<span class="nwster" role="img" aria-label="Nieuw voor jou" title="Nieuw voor jou"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 16.9l-5.6 2.9 1.1-6.2L3 9.2l6.2-.9z"/></svg></span>' : ''}</span>
      <span class="ktx"><span class="kr1"><b>${esc(x.naam)}</b>${x.kans != null ? `<span class="kkans">${x.kans >= 1 ? x.kans + '% · ' + woord(x.kans) : 'bijzonder'}</span>` : ''}</span>
        ${ksub(x)}${x.feit ? `<span class="kfeit">${esc(x.feit)}</span>` : ''}</span>`;
  }
  window.SoortRegel = { binnen, woord, esc };
})();
