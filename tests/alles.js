// Testronde van Kim (technisch tester). Gebruik: BASE=<url> node tests/alles.js
// Schrijft controle/rapport.md. Faalt nooit hard in de nacht (geen mails); vóór een push: exitcode 1 bij fouten.
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const TESTS = ['data.js', 'top5.js', 'start.js', 'terug.js', 'klik.js', 'controle.js', 'tegels.js', 'regels.js', 'snelheid.js', 'herken.js', 'geluid.js', 'foto.js', 'fotofocus.js', 'teller.js', 'zoekkruis.js', 'menubalk.js', 'haperend.js', 'offline.js', 'soortkaart.js', 'terugkaart.js', 'schuifvast.js', 'zoekvolgorde.js', 'daglijstvolgorde.js', 'legenda.js', 'ibron.js', 'geenloos.js', 'groepvolgorde.js', 'chevron.js', 'soortknop.js', 'heropen.js', 'logo.js', 'namen.js', 'schermen.js'];
const res = [];
for (const t of TESTS) {
  let out = '';
  try { out = execFileSync('node', [path.join(__dirname, t)], { encoding: 'utf8', maxBuffer: 64e6, timeout: 30 * 60e3, env: process.env }); }
  catch (e) { out = (e.stdout || '') + ''; if (!/RESULT /.test(out)) res.push({ naam: t, fouten: ['test liep vast: ' + String(e.message).slice(0, 200)] }); }
  const r = out.split('\n').filter(l => l.startsWith('RESULT ')).map(l => JSON.parse(l.slice(7)));
  res.push(...r); const x = r[0]; console.log((x && !x.fouten.length ? 'GROEN ' : 'ROOD  ') + t + (x ? ' ' + x.fouten.length + ' fouten' : ''));
}
const rood = res.filter(r => r.fouten.length);
const tijd = new Date().toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam' });
const md = `# Controle van Kim\n\n${tijd} · ${process.env.BASE || 'lokaal'}\n\n${rood.length ? `**${rood.length} van ${res.length} controles rood.**` : `**Alles groen (${res.length} controles).**`}\n\n` +
  res.map(r => `## ${r.fouten.length ? '🔴' : '🟢'} ${r.naam}\n` + r.fouten.slice(0, 30).map(x => `- ${x}`).join('\n')).join('\n\n') + '\n';
fs.mkdirSync(path.join(ROOT, 'controle'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'controle', 'rapport.md'), md);
console.log(rood.length ? 'ROOD' : 'GROEN');
if (rood.length && !process.env.NACHT) process.exit(1);
