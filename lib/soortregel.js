// Gedeelde soortregel voor de gebiedslijst (Ontdek) en de daglijst. Eén bron, zodat ze nooit uit elkaar lopen.
// x = { naam, foto (volledig pad), pos, nieuw, kans, sub, feit }
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const woord = k => k >= 50 ? 'grote kans' : k >= 20 ? 'goede kans' : k >= 5 ? 'met wat geluk' : 'bijzonder';
  function binnen(x) {
    const ft = x.foto ? `background-image:url('${esc(x.foto)}');background-position:${esc(x.pos || '50% 50%')}` : '';
    return `<span class="kft" style="${ft}">${x.foto ? '' : `<span class="letter">${esc(x.naam[0])}</span>`}${x.nieuw ? '<span class="knw"><i></i>Nieuw</span>' : ''}</span>
      <span class="ktx"><span class="kr1"><b>${esc(x.naam)}</b>${x.kans != null ? `<span class="kkans">${x.kans >= 1 ? x.kans + '% · ' + woord(x.kans) : 'bijzonder'}</span>` : ''}</span>
        ${x.sub ? `<span class="ksub">${esc(x.sub)}</span>` : ''}${x.feit ? `<span class="kfeit">${esc(x.feit)}</span>` : ''}</span>`;
  }
  window.SoortRegel = { binnen, woord, esc };
})();
