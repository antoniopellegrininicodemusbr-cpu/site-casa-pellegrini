/* Tablet de Mesa Pellegrini (18/12/2026; ligado ao Colibri em 21/12/2026)
   Sem a CHAVE DO TABLET (aba Equipe) ele roda em DEMONSTRAÇÃO: "enviar pedido" grava só no aparelho.
   Com a chave e a mesa montada pelo garçom (número + senha DELE do Colibri), o pedido vai:
   tablet → servidor do Clube → programa do caixa (PC Pellegrini ou Petrocity) → CIS do Colibri → produção.
   A senha do garçom sai daqui CIFRADA com a chave pública dos PCs do caixa (o servidor não lê) e fica só
   cifrada neste aparelho até a mesa ser encerrada. */
(() => {
'use strict';
const C = window.CATALOGO;
const PROD = Object.fromEntries(C.prods.map(p => [p.id, p]));
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const brl = v => (Math.round(v * 100) / 100).toFixed(2).replace('.', ',');   // sem "R$" (pedido do Antonio, 23/12/2026)
const brlRS = v => brl(v);   // 23/12/2026: sem "R$" também na conta da mesa (teste do Antonio; pra voltar: 'R$ ' + brl(v))
const SERVICO = 0.10;          // igual ao Colibri (R$ 29,90 → R$ 2,99)
const OCIOSO_MS = 120000;      // volta pra tela de descanso depois de 2 min sem toque
// horários em minutos do dia
const CAFE = [6 * 60, 11 * 60];          // café da manhã: até as 11h, todos os dias (a casa só abre cedo em domingo e feriado)
const ALMOCO = [11 * 60, 17 * 60];       // 11h às 17h
const HAPPY = [10 * 60 + 30, 20 * 60];   // happy hour: 10h30 às 20h, todos os dias

/* ---------- estado ---------- */
const KEY = 'pellegrini-tablet-v1';
const S = {mesa: '12', cart: [], conta: [], chamados: [], avaliacoes: [], resgates: [], sim: 'auto', evento: '', nPedido: 0,
  tabletChave: '', equipe: null, contaColibri: null, abertos: [], envio: null, precos: null};
// endereços do servidor do Clube (o 2º é o reserva, igual ao programa do caixa)
const API_BASES = window.TABLET_API ? [window.TABLET_API] : ['https://casapellegrini.com.br/api/clube', 'https://clube-pellegrini.web.app'];   // (TABLET_API: só teste)
const MONTAR_MS = 16 * 3600000;   // a mesa montada vale 16 h; depois o garçom monta de novo
const carregar = d => { if (d && typeof d === 'object') for (const k of Object.keys(S)) if (k in d) S[k] = d[k]; };
try { carregar(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) {}
const salvar = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
const U = {cat: null, busca: '', modal: null, sel: null, cartOpen: false, estrelas: {}, todas5: false, enviando: false, msgErro: '', eq: {}};

/* ---------- Colibri de verdade (21/12/2026) ---------- */
const real = () => !!S.tabletChave;                                            // tem chave → fala com o servidor
const mesaMontada = () => !!(S.equipe && S.equipe.senhas && S.equipe.ate > Date.now() && S.equipe.mesa === S.mesa);
/* MODO LOCAL (22/12/2026): quando o tablet é aberto direto do PC do caixa (http://PC:8723/), o pedido, a conta, a
   conferência da senha e os preços vão pela rede da casa, sem internet. Chamados, Clube e pesquisa seguem pela internet.
   O arquivo local.js vem vazio do site e preenchido do PC do caixa. */
const LOCAL = (window.TABLET_LOCAL && /^http:$/.test(location.protocol)) ? location.origin + '/api/clube' : null;
/* VÁRIOS CAIXAS NA REDE DA CASA (22/12/2026, v3.6): o PC que serve o tablet informa os outros caixas da mesma rede.
   Ordem de tentativa: o PC por onde o tablet abriu → os outros caixas pela rede da casa → internet.
   A lista fica guardada no tablet (vale com o PC dele desligado) e é renovada a cada resposta do /ping. */
const URL_CAIXA = /^http:\/\/\d{1,3}(\.\d{1,3}){3}:\d{2,5}$/;
let LOCAIS = [];
function ajustarLocais(irmaos) {
  if (!LOCAL) return;
  if (Array.isArray(irmaos)) { const l = irmaos.map(i => i && i.url).filter(u => URL_CAIXA.test(u) && u !== location.origin).slice(0, 6);
    if (JSON.stringify(l) !== JSON.stringify(S.caixas || [])) { S.caixas = l; salvar(); } }
  LOCAIS = [location.origin].concat((S.caixas || []).filter(u => URL_CAIXA.test(u) && u !== location.origin));
}
const pingVisto = {};
/* Este caixa está atendendo pela rede da casa agora? (resposta em até 1,5 s, lembrada por 8 s) */
async function caixaVivo(base, fresco) {
  const c = pingVisto[base]; if (!fresco && c && c.ts > Date.now() - 8000) return c.ok;
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 1500); let ok = false;
  try { const r = await fetch(base + '/ping', {signal: ac.signal}); const j = await r.json(); ok = !!(j && j.ok && j.tablet && j.pronto);
    if (ok && base === location.origin) ajustarLocais(j.irmaos); }
  catch (e) {} finally { clearTimeout(t); }
  pingVisto[base] = {ts: Date.now(), ok}; return ok;
}
ajustarLocais(window.TABLET_LOCAL && window.TABLET_LOCAL.irmaos);
const ROTA_LOCAL = r => /^\/tablet\/(chaves|precos|tarefa)(\?|$)/.test(r);
async function pedir(base, metodo, rota, corpo, ms) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms || 12000);
  try {
    const r = await fetch(base + rota, {method: metodo, headers: {'Content-Type': 'application/json', 'X-Tablet-Chave': S.tabletChave},
      body: corpo ? JSON.stringify(corpo) : undefined, signal: ac.signal});
    const j = await r.json().catch(() => ({ok: false, erro: 'resposta estranha do servidor (' + r.status + ')'}));
    return {status: r.status, j};
  } finally { clearTimeout(t); }
}
/* op.via: 'local' (só a rede da casa, e só UM caixa: op.base, ou o PC que serve o tablet) | 'nuvem' (só a internet) |
   nada (leituras: cada caixa vivo da rede da casa, na ordem, e a internet de reserva). op.ms: tempo máximo por caixa. */
async function api(metodo, rota, corpo, op) {
  op = op || {};
  // "semLocal" = o caixa respondeu "não conheço este tablet" (chave nova leva até 5 min) ou "esta mesa não foi montada
  // comigo": nada foi lançado → pode tentar outro caminho
  const semLocalDe = r => (r.status === 401 && r.j.semChave) || r.j.outroPc || r.status === 404 || r.status >= 500;
  if (op.via === 'local') {
    // sem rede da casa (página aberta pelo site) um pedido "local" NÃO vai pela internet: fica sem confirmação
    if (!LOCAL) return {ok: false, rede: true, local: true, erro: 'o caixa não respondeu'};
    const base = op.base || location.origin;
    try { const r = await pedir(base + '/api/clube', metodo, rota, corpo, op.ms || 6000); return Object.assign(r.j, {local: true, base, semLocal: !!semLocalDe(r)}); }
    catch (e) { delete pingVisto[base]; return {ok: false, rede: true, local: true, base, erro: 'o caixa não respondeu'}; }
  }
  if (LOCAL && op.via !== 'nuvem' && ROTA_LOCAL(rota)) {
    for (const base of LOCAIS) {
      if (!(await caixaVivo(base))) continue;
      try { const r = await pedir(base + '/api/clube', metodo, rota, corpo, op.ms || 6000); if (!semLocalDe(r)) return Object.assign(r.j, {local: true, base}); }
      catch (e) { delete pingVisto[base]; }
    }
  }
  let ult = null;
  for (const base of API_BASES) {
    try {
      const r = await pedir(base, metodo, rota, corpo, 15000);
      if (r.status === 401 && r.j.semChave) return r.j;      // chave errada: não adianta o reserva
      if (r.status >= 500) { ult = r.j; continue; }
      return r.j;
    } catch (e) { ult = {ok: false, rede: true, erro: 'sem internet'}; }
  }
  return ult || {ok: false, rede: true, erro: 'sem internet'};
}
/* Qual caixa atende pela rede da casa agora? Devolve o endereço do primeiro vivo, na ordem (o PC que serve o tablet,
   depois os outros), pulando os de `fora`; null = nenhum. "Vivo" = respondeu e já tem cardápio e tablets liberados. */
async function caixaLocalVivo(fora) {
  if (!LOCAL) return null;
  const bases = LOCAIS.filter(b => !(fora || []).includes(b));
  const vivos = await Promise.all(bases.map(b => caixaVivo(b, true)));   // pergunta de novo: é a decisão do caminho do pedido
  const i = vivos.indexOf(true); return i < 0 ? null : bases[i];
}
const b64 = buf => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); };
/* ---- RSA-OAEP (SHA-1) em JavaScript puro ----
   O navegador só oferece crypto.subtle em https. Aberto pela rede da casa (http) o tablet cifra a senha por aqui:
   mesmo resultado, mesma chave pública do PC do caixa. (crypto.getRandomValues existe em http também.) */
function sha1(msg) {
  const ml = msg.length, cheio = ((ml + 8) >> 6 << 6) + 64, m = new Uint8Array(cheio); m.set(msg); m[ml] = 0x80;
  const dv = new DataView(m.buffer); dv.setUint32(cheio - 8, Math.floor(ml / 0x20000000)); dv.setUint32(cheio - 4, (ml << 3) >>> 0);
  let h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0; const w = new Uint32Array(80);
  const rot = (x, n) => (x << n) | (x >>> (32 - n));
  for (let i = 0; i < cheio; i += 64) {
    for (let j = 0; j < 16; j++) w[j] = dv.getUint32(i + j * 4);
    for (let j = 16; j < 80; j++) w[j] = rot(w[j - 3] ^ w[j - 8] ^ w[j - 14] ^ w[j - 16], 1);
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let j = 0; j < 80; j++) {
      const f = j < 20 ? ((b & c) | (~b & d)) : j < 40 ? (b ^ c ^ d) : j < 60 ? ((b & c) | (b & d) | (c & d)) : (b ^ c ^ d);
      const k = j < 20 ? 0x5A827999 : j < 40 ? 0x6ED9EBA1 : j < 60 ? 0x8F1BBCDC : 0xCA62C1D6;
      const t = (rot(a, 5) + f + e + k + w[j]) | 0; e = d; d = c; c = rot(b, 30); b = a; a = t;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
  }
  const out = new Uint8Array(20), o = new DataView(out.buffer); [h0, h1, h2, h3, h4].forEach((h, i) => o.setUint32(i * 4, h >>> 0)); return out;
}
function mgf1(semente, n) {
  const out = new Uint8Array(n), blk = new Uint8Array(semente.length + 4); blk.set(semente);
  for (let c = 0, pos = 0; pos < n; c++) { new DataView(blk.buffer).setUint32(semente.length, c); const h = sha1(blk); out.set(h.subarray(0, Math.min(20, n - pos)), pos); pos += 20; }
  return out;
}
const b64uBytes = t => { const s = atob(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4)); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
const bytesBig = u => { let h = ''; for (let i = 0; i < u.length; i++) h += u[i].toString(16).padStart(2, '0'); return BigInt('0x' + (h || '0')); };
function rsaOaepJs(jwk, msg) {
  const nB = b64uBytes(jwk.n), k = nB[0] === 0 ? nB.length - 1 : nB.length, hLen = 20;
  if (msg.length > k - 2 * hLen - 2) throw new Error('senha comprida demais');
  const db = new Uint8Array(k - hLen - 1); db.set(sha1(new Uint8Array(0))); db[db.length - msg.length - 1] = 1; db.set(msg, db.length - msg.length);
  const semente = new Uint8Array(hLen); crypto.getRandomValues(semente);
  const mDb = mgf1(semente, db.length); for (let i = 0; i < db.length; i++) db[i] ^= mDb[i];
  const mS = mgf1(db, hLen); for (let i = 0; i < hLen; i++) semente[i] ^= mS[i];
  const em = new Uint8Array(k); em.set(semente, 1); em.set(db, 1 + hLen);
  const n = bytesBig(nB); let e = bytesBig(b64uBytes(jwk.e)), base = bytesBig(em) % n, r = 1n;
  while (e > 0n) { if (e & 1n) r = (r * base) % n; base = (base * base) % n; e >>= 1n; }
  const hex = r.toString(16).padStart(k * 2, '0'), out = new Uint8Array(k);
  for (let i = 0; i < k; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}
/* Cifra a senha do garçom pros PCs do caixa (cada PC só abre a dele). Vale só pra esta mesa e por 16 h.
   Junta as chaves públicas da rede da casa (o PC que serve o tablet) e da internet (todos os PCs ligados), pra mesa
   montada funcionar pelos dois caminhos. */
async function cifrarSenha(senha, mesa) {
  const pcs = {}; let erro = '';
  const junta = r => { if (r && r.ok && r.pcs) r.pcs.forEach(p => { if (p && p.pc && p.jwk && !pcs[p.pc]) pcs[p.pc] = p.jwk; }); else if (r && r.erro && !r.rede) erro = r.erro; };
  if (LOCAL) {   // todos os caixas vivos da rede da casa, ao mesmo tempo (a mesa montada vale em qualquer um deles)
    await caixaVivo(location.origin);
    const vivos = await Promise.all(LOCAIS.map(async b => (await caixaVivo(b)) ? b : null));
    (await Promise.all(vivos.filter(Boolean).map(b => api('GET', '/tablet/chaves', null, {via: 'local', base: b, ms: 4000})))).forEach(junta);
  }
  junta(await api('GET', '/tablet/chaves', null, {via: 'nuvem'}));
  if (!Object.keys(pcs).length) throw new Error(erro || 'Nenhum PC do caixa respondeu agora. Confira o programa do Clube no caixa.');
  const ate = Date.now() + MONTAR_MS;
  const pl = new TextEncoder().encode(JSON.stringify({s: senha, m: mesa, ate}));
  const senhas = {};
  for (const pc of Object.keys(pcs)) {
    const j = pcs[pc];
    if (window.crypto && crypto.subtle) {
      const k = await crypto.subtle.importKey('jwk', {kty: 'RSA', n: j.n, e: j.e, alg: 'RSA-OAEP', ext: true}, {name: 'RSA-OAEP', hash: 'SHA-1'}, false, ['encrypt']);
      senhas[pc] = b64(await crypto.subtle.encrypt({name: 'RSA-OAEP'}, k, pl));
    } else senhas[pc] = b64(rsaOaepJs(j, pl));
  }
  return {senhas, ate};
}
const dorme = ms => new Promise(r => setTimeout(r, ms));
const acentos = e => (e || '').replace(/\bnao\b/g, 'não').replace(/garcom/g, 'garçom').replace(/\bha\b/g, 'há').replace(/ilegivel/g, 'ilegível').replace(/\bvarias\b/g, 'várias').replace(/cardapio/g, 'cardápio').replace(/Numero/g, 'Número');   // o programa do caixa escreve sem acento
/* Cria a tarefa e acompanha até o PC do caixa responder.
   Estados finais: feita | erro | vencida (= NÃO foi lançado, com certeza) | incerto (= não deu pra saber: a rede caiu
   ou o caixa pegou o pedido e sumiu). Pedido leva `idem` (número único): reenviar o mesmo idem nunca duplica.
   `via` ('local' | 'nuvem') só vale pra PEDIDO: um pedido que começou num caixa pela rede da casa (`base`) NUNCA é
   reenviado a outro caixa nem pela internet enquanto esse caixa não responder (outro PC poderia lançar de novo); as
   leituras (conta, conferir senha) tentam cada caixa da rede da casa e caem pra internet. */
async function tarefa(corpo, via, base) {
  let c;
  if (corpo.tipo === 'pedido' && via === 'local') {
    c = await api('POST', '/tablet/tarefa', corpo, {via: 'local', base, ms: 30000});
    if (c.rede) return {estado: 'incerto'};
    if (c.semLocal) return {estado: 'semLocal'};                      // o caixa respondeu sem lançar nada (tablet/mesa que ele não conhece)
  } else c = await api('POST', '/tablet/tarefa', corpo, corpo.tipo === 'pedido' ? {via: 'nuvem'} : {ms: 25000});
  if (!c.ok) return c.rede ? {estado: 'incerto'} : {estado: 'erro', erro: acentos(c.erro) || 'não deu pra enviar', travado: !!c.travado};
  if (c.final) { if (c.final.erro) c.final.erro = acentos(c.final.erro); return c.final; }   // a rede da casa já responde na hora
  const limite = (c.venceTs || Date.now() + 60000) + 15000;
  for (;;) {
    await dorme(1200);
    const r = await api('GET', '/tablet/tarefa?id=' + encodeURIComponent(c.id), null, {via: 'nuvem'});
    if (r.ok) {
      if (r.erro) r.erro = acentos(r.erro);
      if (r.estado === 'feita' || r.estado === 'erro' || r.estado === 'vencida') return r;
      if (r.incerto) return {estado: 'incerto'};
    }
    if (Date.now() > limite + (r.ok && r.estado === 'lancando' ? 80000 : 0)) return {estado: 'incerto'};
  }
}
const novoIdem = () => { const a = new Uint8Array(15); crypto.getRandomValues(a); return Array.from(a, x => x.toString(16).padStart(2, '0')).join(''); };

/* ---------- preços do dia (22/12/2026) ----------
   O PC do caixa lê a tabela de preços da mesa no Colibri e publica no servidor; o tablet troca os preços do cardápio
   pelos de hoje (o cardápio em si — nomes, fotos, categorias — continua o do arquivo catalogo.js). */
function aplicarPrecos(mapa) {
  if (!mapa) return 0; let n = 0;
  (function anda(o) {
    if (Array.isArray(o)) return o.forEach(anda);
    if (!o || typeof o !== 'object') return;
    if (typeof o.cod === 'string' && typeof o.preco === 'number') { const v = mapa[C.mids[o.cod]]; if (v > 0 && v !== o.preco) { o.preco = v; n++; } }
    for (const k of Object.keys(o)) if (k !== 'mids') anda(o[k]);
  })(C);
  return n;
}
async function atualizarPrecos() {
  if (!real()) return;
  const r = await api('GET', '/tablet/precos');
  if (!r.ok || !r.ts) return;
  S.precos = {ts: r.ts, mapa: r.precos}; salvar();
  if (aplicarPrecos(r.precos) && !U.modal) { desenharLista(); desenharCarrinho(); }
}
/* Erro que pede o garçom montar a mesa de novo (senha errada, montada pra outra mesa, vencida). */
const erroDeMontagem = e => /senha|monte a mesa|montar de novo|ileg[ií]vel/i.test(e || '');
function itensDoCarrinho() {
  const out = [];
  for (const l of S.cart) {
    const obs = [...(l.obs || []), l.nota].filter(Boolean).join(', ');
    out.push({id: C.mids[l.cod], cod: l.cod, qtd: l.qtd, nome: (l.nome + (l.varNome ? ' ' + l.varNome : '')).slice(0, 60), obs});
    for (const e of (l.extras || [])) out.push({id: C.mids[e.cod], cod: e.cod, qtd: e.qtd * l.qtd, nome: e.nome.slice(0, 60), ...(e.obs ? {obs: e.obs} : {})});
  }
  return out;
}

/* ---------- horário ---------- */
function agora() {
  const sims = {cafe: {t: 9 * 60, d: 0}, almoco: {t: 12 * 60, d: 3}, sabado: {t: 13 * 60, d: 6}, hh: {t: 18 * 60, d: 4}, noite: {t: 21 * 60, d: 4}};
  if (sims[S.sim]) return sims[S.sim];
  try {
    const p = new Intl.DateTimeFormat('en-US', {timeZone: 'America/Sao_Paulo', hour: 'numeric', minute: 'numeric', hourCycle: 'h23', weekday: 'short'}).formatToParts(new Date());
    const t = +p.find(x => x.type === 'hour').value * 60 + +p.find(x => x.type === 'minute').value;
    const d = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(p.find(x => x.type === 'weekday').value);
    return {t, d};
  } catch (e) { const n = new Date(); return {t: n.getHours() * 60 + n.getMinutes(), d: n.getDay()}; }
}
const entre = f => { const {t} = agora(); return t >= f[0] && t < f[1]; };
const cafeOn = () => entre(CAFE), almocoOn = () => entre(ALMOCO), happyOn = () => entre(HAPPY);
const catVisivel = c => c.horario === 'almoco' ? almocoOn() : c.horario === 'cafe' ? cafeOn() : true;
/* eventos (Bauernfest etc.): itens só aparecem nas datas do evento, no topo dos Destaques. Datas em C.eventos (AAAA-MM-DD); o Painel de teste liga na mão. */
const hoje = () => { try { return new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Sao_Paulo'}).format(new Date()); } catch (e) { return new Date().toISOString().slice(0, 10); } };
const eventoOn = id => { const ev = (C.eventos || []).find(e => e.id === id); if (!ev) return false; if (S.evento === id) return true; const h = hoje(); return !!(ev.de && ev.ate && h >= ev.de && h <= ev.ate); };
const catInicial = () => cafeOn() ? 'cafe' : 'destaques';
/* happy hour: no horário, a opção marcada (300ml) troca de código e de preço no Colibri */
const temHH = p => !!(p.vars && p.vars.some(v => v.hh));
const vEf = v => v.hh && happyOn() ? {nome: v.nome, cod: v.hh.cod, preco: v.hh.preco, de: v.preco, hh: true} : {...v, hh: false};
const precoDe = p => p.vars ? Math.min(...p.vars.map(v => vEf(v).preco)) : p.preco;
function visivel(p) {
  const c = C.cats.find(x => x.id === p.cat);
  if (!c || !catVisivel(c)) return false;
  if (p.dias && !p.dias.includes(agora().d)) return false;
  if (p.evento && !eventoOn(p.evento)) return false;
  return true;
}

/* ---------- contas ---------- */
const totalLinha = l => (l.preco + l.extras.reduce((s, e) => s + e.preco * e.qtd, 0)) * l.qtd;
const totalCart = () => S.cart.reduce((s, l) => s + totalLinha(l), 0);
const qtdCart = () => S.cart.reduce((s, l) => s + l.qtd, 0);
const subtotalConta = () => S.conta.reduce((s, l) => s + totalLinha(l), 0);
const ehMeio = l => l.nome === 'Porção meio a meio' && l.extras && l.extras.length === 1;
// corpo de uma linha de pedido: o meio a meio são dois itens no Colibri, então mostra as duas meias, cada uma com o seu valor
function corpoLinha(l, comQtd, semPreco) {
  const vl = v => semPreco ? '' : `<div class="vl">${brl(v)}</div>`;
  const q = comQtd ? l.qtd + '× ' : '';
  if (!ehMeio(l)) return `<div class="nm">${q}${esc(l.nome)}</div>${vl(totalLinha(l))}${detalhe(l) ? `<div class="dt">${esc(detalhe(l))}</div>` : ''}`;
  const e = l.extras[0], obs = [...(l.rotulo || l.obs), l.nota ? '“' + l.nota + '”' : ''].filter(Boolean).join(' · ');
  // sem preço (Seu pedido / confirmar): as duas metades numa linha só, "Meia X com meia Y" (Antonio, 24/12/2026)
  if (semPreco) return `<div class="dt tagm">Porção meio a meio</div>
    <div class="nm" style="grid-column:1/-1">${q}${esc(l.varNome)} com ${esc(e.nome.charAt(0).toLowerCase() + e.nome.slice(1))}</div>${obs ? `<div class="dt">${esc(obs)}</div>` : ''}`;
  return `<div class="dt tagm">Porção meio a meio</div>
    <div class="nm">${q}${esc(l.varNome)}</div>${vl(l.preco * l.qtd)}
    <div class="nm">${q}${esc(e.nome)}</div>${vl(e.preco * e.qtd * l.qtd)}${obs ? `<div class="dt">${esc(obs)}</div>` : ''}`;
}
const detalhe = l => [l.varNome, ...l.extras.map(e => '+ ' + (e.qtd > 1 ? e.qtd + '× ' : '') + e.nome), ...(l.rotulo || l.obs), l.nota ? '“' + l.nota + '”' : ''].filter(Boolean).join(' · ');

/* ---------- desenho: lateral e lista ---------- */
function thumb(p, grande) {
  return p.foto ? `<img src="img/${esc(p.foto)}" alt="" loading="lazy">` : esc(p.nome.trim()[0]);
}
function card(p) {
  const hh = temHH(p) && happyOn();
  if (p.vars) {   // sabores/tamanhos já no card: tocar num deles põe direto no pedido
    const pr = p.vars.map(v => vEf(v).preco), dif = pr.some(x => x !== pr[0]);
    // muitos sabores com um preço "da maioria": o preço comum vai ao lado do nome e só as exceções levam preço no botão
    const cont = {}; pr.forEach(x => cont[x] = (cont[x] || 0) + 1);
    const comum = +Object.keys(cont).sort((a, b) => cont[b] - cont[a])[0];
    const maioria = dif && p.vars.length > 3 && cont[comum] > p.vars.length / 2;
    const chips = p.vars.map((v0, i) => { const v = vEf(v0), mostra = dif && (!maioria || v.preco !== comum);
      return `<button class="sab" data-act="rapidoVar" data-id="${p.id}" data-i="${i}" aria-label="Adicionar ${esc(p.nome)} ${esc(v.nome)}">${esc(v.nome)}${mostra ? `<b>${brl(v.preco)}</b>` : ''}${v.hh ? `<s>${brl(v.de)}</s>` : ''}</button>`; }).join('');
    return `<div class="card comvar" role="button" tabindex="0" data-act="abrir" data-id="${p.id}">
    <div class="th">${thumb(p)}</div>
    <div class="tx">${hh ? '<span class="selo">HAPPY HOUR</span>' : ''}
      <div class="nm">${esc(p.nome)}${dif && !maioria ? '' : `<span class="prl">${brl(maioria ? comum : pr[0])}</span>`}</div>${p.desc ? `<div class="ds">${esc(p.desc)}</div>` : ''}
      <div class="sabs">${chips}</div></div></div>`;
  }
  return `<div class="card" role="button" tabindex="0" data-act="abrir" data-id="${p.id}">
    <div class="th">${thumb(p)}</div>
    <div class="tx">
      <div class="nm">${esc(p.nome)}</div>${p.desc ? `<div class="ds">${esc(p.desc)}</div>` : ''}
      <div class="pr">${brl(p.preco)}</div></div>
    <button class="mais" data-act="rapido" data-id="${p.id}" aria-label="Adicionar ${esc(p.nome)}">+</button></div>`;
}
/* ---------- porções: inteira, meio a meio (duas metades) e meia ---------- */
const MODOS_PORCAO = [
  {m: 'meio', nome: 'Porções meio a meio', desc: 'Escolha duas metades diferentes: sai uma porção com os dois sabores.', v: 'Meia', capa: ['frango-frito.webp', 'batata-frita.webp']},
  {m: 'inteira', nome: 'Porções inteiras', desc: 'Escolha uma porção inteira.', v: 'Inteira', capa: ['alcatra-em-tiras.webp']},
  {m: 'meia', nome: 'Meia porção', desc: 'Escolha uma meia porção.', v: 'Meia', capa: ['aneis-de-cebola.webp']},
];
const MODO = m => MODOS_PORCAO.find(x => x.m === m);
const itensModo = M => porcoes();
const porcoes = () => C.prods.filter(p => p.cat === 'porcoes' && !p.evento && visivel(p) && p.vars && p.vars.some(v => v.nome === 'Meia') && p.vars.some(v => v.nome === 'Inteira'));
const varPorcao = (p, nome) => vEf(p.vars.find(v => v.nome === nome));
function cardPorcao(M) {
  const ps = itensModo(M);
  const chips = ps.map(p => { const v = varPorcao(p, M.v);
    return `<button class="sab" data-act="porcaoChip" data-m="${M.m}" data-id="${p.id}" aria-label="${esc(M.nome)}: ${esc(p.nome)}">${esc(p.nome)}</button>`; }).join('');
  return `<div class="card comvar porc" role="button" tabindex="0" data-act="porcao" data-m="${M.m}">
    <div class="th ${M.capa.length > 1 ? 'duas' : ''}">${M.capa.map(f => `<img src="img/${esc(f)}" alt="" loading="lazy">`).join('')}</div>
    <div class="tx"><div class="nm">${esc(M.nome)}</div><div class="ds">${esc(M.desc)}${M.m === 'meio' ? ' O preço é a soma das duas metades.' : ''}</div>
      <div class="sabs">${chips}</div></div></div>`;
}
function abrirPorcao(m, id) {
  U.sel = {porcao: m, ids: id && PROD[id] ? [id] : [], obs: [], nota: '', qtd: 1};
  abrir('porcao');
}
function precoPorcao() {
  const s = U.sel, M = MODO(s.porcao);
  return s.ids.reduce((t, id) => t + varPorcao(PROD[id], M.v).preco, 0) * s.qtd;
}
function htmlPorcao() {
  const s = U.sel, M = MODO(s.porcao), n = M.m === 'meio' ? 2 : 1, falta = n - s.ids.length;
  let h = `<div class="cab"><h2>${esc(M.nome)}</h2><button class="x" data-act="fechar">Fechar</button></div><div class="corpo">
    <h3 class="sec" style="margin-top:0">${M.m === 'meio' ? 'As duas metades' : M.m === 'meia' ? 'Qual meia porção' : 'Qual porção'}<small>${M.m === 'meio' ? 'escolha 2 diferentes' : 'escolha 1'}</small></h3><div class="opcs">` +
    itensModo(M).map(p => { const v = varPorcao(p, M.v), i = s.ids.indexOf(p.id);
      return `<button class="opc ${i >= 0 ? 'on' : ''}" data-act="porcaoSel" data-id="${p.id}" aria-pressed="${i >= 0}">
        <span class="ft">${thumb(p)}${i >= 0 ? `<i>${M.m === 'meio' ? (i + 1) + 'ª metade' : 'Escolhida'}</i>` : ''}</span>
        <span class="n">${esc(p.nome)}</span>${p.desc ? `<span class="d">${esc(p.desc)}</span>` : ''}<b>${brl(v.preco)}</b></button>`; }).join('') + '</div>';
  const obs = [...new Set(s.ids.flatMap(id => PROD[id].obs || []))].sort((a, b) => (a === 'Para viagem') - (b === 'Para viagem'));
  s.obs = s.obs.filter(o => obs.includes(o));
  if (obs.length) h += `<h3 class="sec">Observações</h3><div class="chips">` +
    obs.map(o => `<button class="chip ${s.obs.includes(o) ? 'on' : ''}" data-act="obs" data-o="${esc(o)}">${esc(o)}</button>`).join('') + '</div>';
  // 27/12/2026 (Antonio): o campo de escrever volta, mas sem convidar a trocar itens ("Quer trocar alguma coisa?" saiu).
  h += campoNota(s, obs.length);
  h += `</div><div class="pe"><div class="peRow">
    <span class="qt"><button data-act="qtd" data-d="-1" aria-label="Diminuir quantidade">−</button><span>${s.qtd}</span><button data-act="qtd" data-d="1" aria-label="Aumentar quantidade">+</button></span>
    <button class="bt verm grande" data-act="porcaoAdd" ${falta ? 'disabled' : ''}>${falta ? (M.m === 'meio' ? (falta === 2 ? 'Escolha as duas metades' : 'Escolha a outra metade') : 'Escolha a porção') : 'Adicionar'}</button></div></div>`;
  return h;
}
function porcaoNoCarrinho() {
  const s = U.sel, M = MODO(s.porcao), nota = (s.nota || '').trim();
  const lado = id => { const p = PROD[id], v = varPorcao(p, M.v); return {p, v, obs: s.obs.filter(o => (p.obs || []).includes(o))}; };
  const a = lado(s.ids[0]);
  let l;
  if (M.m === 'meio') {
    const b = lado(s.ids[1]);
    l = {pid: a.p.id, nome: 'Porção meio a meio', varNome: 'Meia ' + a.p.nome, cod: a.v.cod, preco: a.v.preco, qtd: s.qtd,
      extras: [{nome: 'Meia ' + b.p.nome, cod: b.v.cod, preco: b.v.preco, qtd: 1, obs: [...b.obs, nota].filter(Boolean).join(', ')}], obs: a.obs, nota,
      rotulo: [...new Set([...a.obs, ...b.obs])]};
  } else l = {pid: a.p.id, nome: a.p.nome, varNome: a.v.nome, cod: a.v.cod, preco: a.v.preco, qtd: s.qtd, extras: [], obs: a.obs, nota};
  const chave = x => [x.nome, x.cod, x.varNome, x.extras.map(e => e.cod + 'x' + e.qtd + (e.obs || '')).join(','), x.obs.join(','), x.nota].join('|');
  const igual = S.cart.find(x => chave(x) === chave(l));
  if (igual) igual.qtd += l.qtd; else S.cart.push(l);
  salvar(); desenharTopo(); desenharCarrinho();
}

const ICONES = {"destaques": "<path d=\"M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.6l6.1-.8z\"/>", "cafe": "<path d=\"M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z\"/><path d=\"M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16\"/><path d=\"M8 3.5c-.8 1 .8 1.8 0 3M12 3.5c-.8 1 .8 1.8 0 3\"/>", "belisquetes": "<path d=\"M3 21L21 3\"/><circle cx=\"8.2\" cy=\"15.8\" r=\"2.6\"/><circle cx=\"12.6\" cy=\"11.4\" r=\"2.6\"/><circle cx=\"17\" cy=\"7\" r=\"2.6\"/>", "almoco": "<circle cx=\"12\" cy=\"12\" r=\"5.2\"/><path d=\"M3.5 4v5.5a1.6 1.6 0 0 0 3.2 0V4M5.1 4v16M20.5 20V4c-1.8 1.2-2.6 3.6-2.6 7h2.6\"/>", "porcoes": "<ellipse cx=\"12\" cy=\"13\" rx=\"10\" ry=\"6.6\"/><ellipse cx=\"12\" cy=\"11.5\" rx=\"2.6\" ry=\"1.55\"/><path d=\"M9.4 11.5v1.9c0 .9 1.2 1.6 2.6 1.6s2.6-.7 2.6-1.6v-1.9\"/><path d=\"M10.3 13.95c1.1.45 2.3.45 3.4 0\"/><path stroke-width=\"1.5\" d=\"M10.3 15.3L8.1 17.7M8.9 14.4L5.0 15.8M8.3 13.1L3.7 13.2M8.7 11.8L4.7 10.5M10.0 10.8L7.6 8.5M11.8 9.2L11.5 7.6\"/><ellipse cx=\"15.9\" cy=\"9.5\" rx=\"1.35\" ry=\"0.95\" stroke-width=\"1.3\"/><ellipse cx=\"18.3\" cy=\"11.4\" rx=\"1.35\" ry=\"0.95\" stroke-width=\"1.3\"/><ellipse cx=\"18.4\" cy=\"14.4\" rx=\"1.35\" ry=\"0.95\" stroke-width=\"1.3\"/><ellipse cx=\"15.9\" cy=\"16.5\" rx=\"1.35\" ry=\"0.95\" stroke-width=\"1.3\"/><ellipse cx=\"12.2\" cy=\"17.5\" rx=\"1.35\" ry=\"0.95\" stroke-width=\"1.3\"/>", "sanduiches": "<path d=\"M4 10.5a8 6.5 0 0 1 16 0z\"/><path d=\"M3.5 14h17\"/><path d=\"M4.5 17.2h15v.6a2.7 2.7 0 0 1-2.7 2.7H7.2a2.7 2.7 0 0 1-2.7-2.7z\"/>", "saladas": "<path d=\"M3.5 11.5h17a8.5 8 0 0 1-17 0z\"/><path d=\"M9 20.5h6\"/><path d=\"M9 3.5c-.8 1.2.8 2 0 3.4M13 3.5c-.8 1.2.8 2 0 3.4\"/>", "chopp": "<path d=\"M6 7h10v12.5a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z\"/><path d=\"M16 9.5h2a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-2\"/><path d=\"M6 7a2.4 2.4 0 0 1 2.2-3.4 2.9 2.9 0 0 1 5.3-.3A2.4 2.4 0 0 1 16 7\"/><path d=\"M9.5 11v6M12.5 11v6\"/>", "drinks": "<path d=\"M4 4.5h16L12 13z\"/><path d=\"M12 13v7.5M8 20.5h8\"/><path d=\"M15 8.5l4.5-5\"/>", "vinhos": "<path d=\"M8 3.5h8c.6 4.6-.9 8.5-4 8.5s-4.6-3.9-4-8.5z\"/><path d=\"M12 12v8.5M8.5 20.5h7M8.2 7.5h7.6\"/>", "semalcool": "<path d=\"M6.5 8h11l-1.2 12.5H7.7z\"/><path d=\"M5.5 8h13\"/><path d=\"M12 8l1.6-5 3 .9\"/>", "sobremesas": "<path d=\"M7 11.5l5 9.5 5-9.5z\"/><path d=\"M6.8 11.5a5.2 5.2 0 0 1 10.4 0\"/><path d=\"M9.3 15.8h5.4\"/>"};
const icone = id => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONES[id] || ICONES.destaques}</svg>`;
function desenharLado() {
  $('#mesa').textContent = real() && !mesaMontada() ? 'Mesa não liberada' : 'Mesa ' + S.mesa;
  $('#descansoMesa').textContent = 'Mesa ' + S.mesa;
  const vis = C.cats.filter(c => catVisivel(c) && !c.dentroDe);
  if (!vis.some(c => c.id === U.cat)) U.cat = catInicial();
  $('#cats').style.setProperty('--n', vis.length);
  $('#cats').innerHTML = vis.map(c => {
    const sub = c.id === 'almoco' ? 'até as 17h' : c.id === 'cafe' ? 'até as 11h' : (c.id === 'chopp' && happyOn() ? 'Happy Hour até as 20h' : '');
    return `<button data-act="cat" data-id="${c.id}" class="${!U.busca && c.id === U.cat ? 'on' : ''}">${icone(c.id)}<span class="rt">${esc(c.nome)}${sub ? `<small>${sub}</small>` : ''}</span></button>`;
  }).join('');
}
function desenharLista() {
  const cat = C.cats.find(c => c.id === U.cat);
  let ps, titulo, aviso = ''; const gDest = new Map();
  if (U.busca) {
    const q = U.busca.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const n = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    ps = C.prods.filter(p => visivel(p) && (n(p.nome).includes(q) || n(p.desc || '').includes(q) || (p.vars || []).some(v => n(v.nome).includes(q))));
    titulo = 'Busca'; aviso = ps.length ? ps.length + ' resultado(s) para “' + U.busca + '”' : 'Nada encontrado para “' + U.busca + '”. Tente outra palavra ou chame o garçom.';
  } else if (U.cat === 'destaques') {
    ps = C.destaques.map(id => PROD[id]).filter(p => p && visivel(p));
    if (happyOn()) ps = C.prods.filter(temHH).concat(ps.filter(p => !temHH(p)));
    for (const ev of (C.eventos || []).slice().reverse()) if (eventoOn(ev.id)) {
      const it = C.prods.filter(p => p.evento === ev.id);
      for (const p of it) gDest.set(p.id, 'Destaques ' + ev.nome);
      for (const p of ps) if (!gDest.has(p.id)) gDest.set(p.id, 'Destaques da casa');
      ps = it.concat(ps);
    }
    titulo = 'Destaques'; aviso = 'Seleção de exemplo — você escolhe o que entra aqui (promoções do dia, novidades).';
  } else {
    ps = C.prods.filter(p => (p.cat === U.cat || p.tambem === U.cat) && !p.evento && visivel(p));
    titulo = cat.nome; aviso = cat.aviso || '';
  }
  $('#titulo').textContent = titulo;
  let html = aviso ? `<p class="aviso">${esc(aviso)}</p>` : '';
  if (!U.busca && U.cat === 'porcoes' && porcoes().length) {
    $('#lista').innerHTML = html + '<div class="grade umacol">' + MODOS_PORCAO.map(cardPorcao).join('') + '</div>';
    $('#lista').scrollTop = 0; return;
  }
  const semGrupo = !!U.busca;
  let grupo = null, aberto = false;
  for (const p of ps) {
    const g = semGrupo ? '' : U.cat === 'destaques' ? (gDest.get(p.id) || '') : (p.grupo || '');
    if (g !== grupo) {
      if (aberto) html += '</div>';
      if (g) html += `<h2 class="grupo">${esc(g)}</h2>`;
      html += '<div class="grade">'; aberto = true; grupo = g;
    }
    html += card(p);
  }
  if (aberto) html += '</div>';
  $('#lista').innerHTML = html;
  $('#lista').scrollTop = 0;
}
function desenharTopo() {
  const n = qtdCart();
  $('#btCarrinho').textContent = n ? `Finalizar pedido (${n})` : 'Pedido vazio';
  avisoPendente(n);
}
/* 24/12/2026 (Antonio): evitar que a pessoa ponha o item no pedido e ache que já pediu.
   1) no PRIMEIRO item do pedido, um aviso com "Continuar pedindo" / "Enviar pedido agora";
   2) enquanto houver item não enviado, uma barra vermelha fixa embaixo da lista;
   3) 40 s sem toque com item não enviado: a barra pisca e o aviso volta UMA vez. */
const LEMBRETE_MS = 40000; let tPend;
const descansoOn = () => { const d = document.getElementById('descanso'); return !!d && !d.hidden; };
function avisoPendente(n) {
  const p = $('#pend'); if (!p) return;
  p.hidden = !n;
  document.body.classList.toggle('pendOn', !!n);
  if (n) p.innerHTML = `<span>${n} ${n === 1 ? 'item ainda NÃO enviado' : 'itens ainda NÃO enviados'}</span><b>Enviar pedido ›</b>`;
  if (U.nAnt === undefined) U.nAnt = n;            // ao abrir o app com pedido guardado: só a barra, sem aviso
  if (!n) { U.avisoPrim = false; U.lembrou = false; p.classList.remove('pisca'); }
  else if (!U.nAnt) U.avisoPrim = true;
  U.nAnt = n; armarLembrete(); setTimeout(talvezAviso, 0);
}
function talvezAviso() {
  if (!U.avisoPrim || U.modal || U.cartOpen || descansoOn() || !qtdCart()) return;
  U.avisoPrim = false; $('#toast').hidden = true; U.avisoTipo = 'primeiro'; abrir('aviso');
}
function armarLembrete() {
  clearTimeout(tPend); const p = $('#pend'); if (p) p.classList.remove('pisca');
  if (qtdCart()) tPend = setTimeout(() => {
    if (!qtdCart()) return;
    $('#pend').classList.add('pisca');
    if (!U.lembrou && !U.modal && !U.cartOpen && !descansoOn()) { U.lembrou = true; U.avisoPrim = false; U.avisoTipo = 'lembrete'; abrir('aviso'); }
  }, LEMBRETE_MS);
}
document.addEventListener('pointerdown', armarLembrete, true);
function tudo() { desenharLado(); desenharLista(); desenharTopo(); desenharCarrinho(); desenharTags(); }

/* ---------- produto ---------- */
function abrirProduto(id) {
  const p = PROD[id]; if (!p) return;
  U.sel = {id, v: p.vars ? (p.vars.length === 1 ? 0 : null) : null, ex: {}, obs: [], nota: '', qtd: 1};
  abrir('produto');
}
function precoSel() {
  const p = PROD[U.sel.id], s = U.sel;
  const base = p.vars ? (s.v == null ? precoDe(p) : vEf(p.vars[s.v]).preco) : p.preco;
  let ex = 0;
  for (const g of p.extras || []) for (const e of g.itens) ex += (s.ex[e.cod] || 0) * e.preco;
  return (base + ex) * s.qtd;
}
/* 24/12/2026 (Antonio): "Duas frutas" (caipirinha, caipivodka, suco) escolhe as frutas como o meio a meio: 1ª fruta, 2ª fruta.
   As frutas são observações do produto no Colibri; fora do "Duas frutas" elas não aparecem. */
const semAcento = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const FRUTAS = {abacaxi: 'Abacaxi', kiwi: 'Kiwi', laranja: 'Laranja', limao: 'Limão', manga: 'Manga', maracuja: 'Maracujá', morango: 'Morango'};
const ehFruta = o => semAcento(o) in FRUTAS;
const duasFrutas = (p, i) => !!(p.vars && i != null && p.vars[i] && semAcento(p.vars[i].nome) === 'duas frutas' && (p.obs || []).filter(ehFruta).length >= 2);
// campo de observação escrita: neutro, só "se for necessária"; com observações prontas acima, entra sem título próprio
function campoNota(s, temProntas) {
  return (temProntas ? '' : '<h3 class="sec">Observação<small>só se precisar</small></h3>') +
    `<textarea id="nota" class="${temProntas ? 'colada' : ''}" style="${temProntas ? 'display:block;margin-top:8px' : ''}" maxlength="120" aria-label="Observação" placeholder="${temProntas ? 'Outra observação, se precisar' : 'Escreva aqui, se precisar'}">${esc(s.nota)}</textarea>`;
}
function htmlProduto() {
  const p = PROD[U.sel.id], s = U.sel;
  let h = `<div class="cab"><h2>${esc(p.nome)}</h2><button class="x" data-act="fechar">Fechar</button></div><div class="corpo"><div class="prod">
    <div class="ft">${thumb(p)}</div><div>`;
  if (p.desc) h += `<p class="ds">${esc(p.desc)}</p>`;
  if (p.vars) {
    h += `<h3 class="sec">${esc(p.varTitulo)}<small>escolha 1</small></h3><div class="chips">` +
      (() => {
        // 24/12/2026 (Antonio): quando quase todos os sabores custam igual (caipirinhas), o quadradinho não repete o preço;
        // só o sabor mais caro mostra a diferença ("+ 2,90"). Tamanhos e listas pequenas seguem com o preço cheio.
        const pr = p.vars.map(v => vEf(v).preco), cont = {}; pr.forEach(x => cont[x] = (cont[x] || 0) + 1);
        const comum = +Object.keys(cont).sort((a, b) => cont[b] - cont[a])[0];
        const maioria = pr.some(x => x !== pr[0]) && p.vars.length > 3 && cont[comum] > p.vars.length / 2;
        return p.vars.map((v0, i) => { const v = vEf(v0), d = Math.round((v.preco - comum) * 100) / 100;
          const preco = maioria ? (d ? `<b>${d > 0 ? '+' : '−'} ${brl(Math.abs(d))}</b>` : '') : `<b>${brl(v.preco)}</b>${v.hh ? `<s>${brl(v.de)}</s>` : ''}`;
          return `<button class="chip ${s.v === i ? 'on' : ''}" data-act="var" data-i="${i}">${esc(v.nome)}${v.hh ? '<em>Happy Hour</em>' : ''}${preco}</button>`; }).join('');
      })() + '</div>';
  }
  for (const g of p.extras || []) {
    h += `<h3 class="sec">${esc(g.titulo)}<small>opcional</small></h3>` + g.itens.map(e => {
      const q = s.ex[e.cod] || 0;
      return `<div class="exl"><span class="n">${esc(e.nome)}</span><span class="p">+ ${brl(e.preco)}</span>
        <span class="qt"><button data-act="ex" data-cod="${e.cod}" data-d="-1" aria-label="Menos ${esc(e.nome)}">−</button><span>${q}</span><button data-act="ex" data-cod="${e.cod}" data-d="1" aria-label="Mais ${esc(e.nome)}">+</button></span></div>`;
    }).join('');
  }
  const duas = duasFrutas(p, s.v), temFrutas = (p.obs || []).some(ehFruta) && (p.vars || []).some((_, i) => duasFrutas(p, i));
  if (!duas) s.frutas = [];
  if (duas) h += `<h3 class="sec">Frutas<small>escolha 2</small></h3><div class="chips">` +
    p.obs.filter(ehFruta).map(o => { const i = s.frutas.indexOf(o);
      return `<button class="chip ${i >= 0 ? 'on' : ''}" data-act="fruta" data-o="${esc(o)}">${esc(FRUTAS[semAcento(o)])}${i >= 0 ? `<em>${i + 1}ª fruta</em>` : ''}</button>`; }).join('') + '</div>';
  const obsL = (p.obs || []).filter(o => !(temFrutas && ehFruta(o)));
  s.obs = s.obs.filter(o => obsL.includes(o));
  if (obsL.length) {
    h += `<h3 class="sec">Observações</h3><div class="chips">` +
      obsL.map(o => `<button class="chip ${s.obs.includes(o) ? 'on' : ''}" data-act="obs" data-o="${esc(o)}">${esc(o)}</button>`).join('') + '</div>';
  }
  const faltaF = duas ? 2 - s.frutas.length : 0;
  // 27/12/2026 (Antonio): o campo de escrever volta, sem convidar a trocar itens. Chopp e cervejas seguem sem ele.
  if (p.cat !== 'chopp') h += campoNota(s, obsL.length);
  h += `</div></div></div><div class="pe"><div class="peRow">
    <span class="qt"><button data-act="qtd" data-d="-1" aria-label="Diminuir quantidade">−</button><span>${s.qtd}</span><button data-act="qtd" data-d="1" aria-label="Aumentar quantidade">+</button></span>
    <button class="bt verm grande" data-act="add" ${(p.vars && s.v == null) || faltaF ? 'disabled' : ''}>${p.vars && s.v == null ? 'Escolha ' + esc(p.varTitulo.toLowerCase()) : faltaF ? (faltaF === 2 ? 'Escolha as duas frutas' : 'Escolha a outra fruta') : 'Adicionar · ' + brl(precoSel())}</button></div></div>`;
  return h;
}
function porNoCarrinho(p, s) {
  const v = p.vars ? vEf(p.vars[s.v]) : null;
  const extras = [];
  for (const g of p.extras || []) for (const e of g.itens) if (s.ex[e.cod]) extras.push({nome: e.nome, cod: e.cod, preco: e.preco, qtd: s.ex[e.cod]});
  const l = {pid: p.id, nome: p.nome, varNome: v ? v.nome + (v.hh ? ' (Happy Hour)' : '') : '', cod: v ? v.cod : p.cod, preco: v ? v.preco : p.preco, qtd: s.qtd, extras, obs: [...(s.frutas || []), ...s.obs], nota: (s.nota || '').trim()};
  const chave = x => [x.cod, x.varNome, x.extras.map(e => e.cod + 'x' + e.qtd).join(','), x.obs.join(','), x.nota].join('|');
  const igual = S.cart.find(x => chave(x) === chave(l));
  if (igual) igual.qtd += l.qtd; else S.cart.push(l);
  salvar(); desenharTopo(); desenharCarrinho();
}
function depoisDeAdicionar(p, s) {
  if (p.sugere === 'acomp' && PROD[(C.sugestoes.acomp || [])[0]]) return abrir('sugAcomp');
  if (p.sugere === 'salada' && !(s.ex[C.sugestoes.salada.cod] > 0) && !S.cart.some(l => l.cod === C.sugestoes.salada.cod)) return abrir('sugSalada');
  fechar(); toast('Adicionado ao pedido');
}

/* ---------- carrinho ---------- */
function desenharCarrinho() {
  const el = $('#carrinho');
  el.classList.toggle('on', U.cartOpen);
  $('#fundo').hidden = !U.cartOpen;
  let h = `<div class="cab"><h2>Seu pedido</h2><button class="x" data-act="fechar">Fechar</button></div><div class="corpo">`;
  if (!S.cart.length) h += '<p class="vazio">Seu pedido está vazio.<br>Toque no <b>+</b> de um produto pra começar.</p>';
  h += S.cart.map((l, i) => `<div class="linha">${corpoLinha(l, false, true)}
      <div class="ac"><span class="qt"><button data-act="cq" data-i="${i}" data-d="-1" aria-label="Menos">−</button><span>${l.qtd}</span><button data-act="cq" data-i="${i}" data-d="1" aria-label="Mais">+</button></span>
      <button class="tirar" data-act="tirar" data-i="${i}">Tirar do pedido</button></div></div>`).join('');
  h += `</div><div class="pe">
    <button class="bt" data-act="fechar">Adicionar mais itens</button>
    <button class="bt verm grande" data-act="revisar" ${S.cart.length ? '' : 'disabled'}>Enviar pedido</button></div>`;
  el.innerHTML = h;
}
function enviar() {
  if (real()) return enviarColibri();
  const n = ++S.nPedido, ts = Date.now();
  for (const l of S.cart) S.conta.push({...l, pedido: n, ts, mesa: S.mesa});
  S.cart = []; U.cartOpen = false; salvar(); tudo(); abrir('enviado');
}
async function enviarColibri() {
  if (U.enviando) return;
  if (!mesaMontada()) { U.msgErro = 'Esta mesa ainda não foi liberada. Chame o garçom.'; return abrir('falhou'); }
  const itens = itensDoCarrinho();
  if (itens.some(i => !i.id)) { U.msgErro = 'Um item do pedido não está no Colibri. Chame o garçom.'; return abrir('falhou'); }
  const assin = JSON.stringify(itens);
  U.enviando = true; abrir('enviando');
  let r = null, antigo = false;
  for (let volta = 0; volta < 2; volta++) {
    // S.envio guarda o número único do envio que ainda não teve resposta definitiva. Enviar de novo usa o MESMO número:
    // se o pedido de antes chegou, o servidor devolve o resultado dele em vez de criar outro.
    if (!S.envio) { S.envio = {idem: novoIdem(), assin, ts: Date.now()}; salvar(); }
    antigo = S.envio.assin !== assin;
    // caminho do pedido: decidido UMA vez por envio e guardado. Rede da casa pelo primeiro caixa que responder na hora
    // (o PC que serve o tablet, depois os outros); senão internet.
    if (!S.envio.via) { const b = await caixaLocalVivo(); S.envio.via = b ? 'local' : 'nuvem'; if (b) S.envio.base = b; salvar(); }
    const corpoP = {tipo: 'pedido', mesa: S.mesa, senhas: S.equipe.senhas, itens, idem: S.envio.idem};
    r = await tarefa(corpoP, S.envio.via, S.envio.base);
    // o caixa RESPONDEU que não lançou (não conhece o tablet ou a mesa): aí sim pode ir pro próximo caixa vivo e,
    // sem mais nenhum, pela internet. Caixa que não respondeu NÃO entra aqui (fica "não deu pra confirmar").
    while (r.estado === 'semLocal') {
      S.envio.fora = (S.envio.fora || []).concat(S.envio.base || location.origin);
      const b = await caixaLocalVivo(S.envio.fora);
      if (b) S.envio.base = b; else { S.envio.via = 'nuvem'; delete S.envio.base; }
      salvar(); r = await tarefa(corpoP, S.envio.via, S.envio.base);
    }
    if (r.estado === 'incerto') break;
    S.envio = null; salvar();
    if (r.estado === 'feita' || !antigo) break;   // o envio antigo NÃO foi lançado → manda o carrinho de agora (número novo)
  }
  U.enviando = false;
  if (r.estado === 'incerto') return abrir('incerto');
  if (r.estado === 'feita' && antigo) {
    // o pedido de antes TINHA chegado, e o carrinho mudou depois: não apaga nada sozinho
    if (r.resultado && r.resultado.itens) S.contaColibri = {ts: Date.now(), ...r.resultado};
    salvar(); U.msgErro = 'O pedido que você enviou antes JÁ foi recebido. Confira em "Minha conta" e tire do pedido o que já foi antes de enviar de novo.';
    return abrir('falhou');
  }
  if (r.estado === 'feita') {
    const n = ++S.nPedido, ts = Date.now();
    for (const l of S.cart) S.conta.push({...l, pedido: n, ts, mesa: S.mesa});
    if (r.resultado && r.resultado.itens) S.contaColibri = {ts, ...r.resultado};
    S.cart = []; U.cartOpen = false; salvar(); tudo(); return abrir('enviado');
  }
  if (erroDeMontagem(r.erro)) { S.equipe = null; salvar(); tudo(); }
  U.msgErro = (r.estado === 'vencida' ? 'O caixa não respondeu a tempo, então o pedido NÃO foi enviado.' : (r.erro || 'Não deu pra enviar.')) + ' Seu pedido continua aqui — tente de novo ou chame o garçom.';
  abrir('falhou');
}
async function atualizarConta() {
  if (!real() || !mesaMontada() || U.contaCarregando) return;
  U.contaCarregando = true; U.contaErro = ''; if (U.modal === 'conta') desenharModal();
  const r = await tarefa({tipo: 'conta', mesa: S.mesa, senhas: S.equipe.senhas});
  U.contaCarregando = false;
  if (r.estado === 'feita') S.contaColibri = {ts: Date.now(), ...(r.resultado || {})};
  else { U.contaErro = 'Não deu pra puxar a conta do caixa agora.'; if (erroDeMontagem(r.erro)) { S.equipe = null; tudo(); } }
  salvar(); if (U.modal === 'conta') desenharModal();
}

/* ---------- janelas ---------- */
function abrir(tipo) { U.modal = tipo; desenharModal(); }
function fechar() { pararLeitorQr(); U.modal = null; U.sel = null; $('#modal').hidden = true; $('#modal').innerHTML = ''; setTimeout(talvezAviso, 0); }
function jan(html, estreita) { return `<div class="jan ${estreita ? 'estreita' : ''}" role="dialog" aria-modal="true">${html}</div>`; }
function cardSug(p) {
  return `<div class="card" style="min-height:92px"><div class="th">${thumb(p)}</div><div class="tx"><div class="nm">${esc(p.nome)}</div><div class="pr">+ ${brl(p.preco)}</div></div>
    <button class="mais" data-act="sugAdd" data-id="${p.id}" aria-label="Adicionar ${esc(p.nome)}">+</button></div>`;
}
const PERGUNTAS = ['Atendimento', 'Comida', 'Bebidas', 'Tempo de espera', 'Ambiente'];   // EXEMPLO — o Antonio vai mandar os 5 itens
/* Clube: igual à tela Garçom da maquininha — o cliente digita os 4 números do código PEL- e o tablet manda pro servidor do Clube
   (/validar-codigo com a mesa deste tablet). Na versão real o prêmio sai impresso no setor certo (copa, cozinha, drinks) com a mesa.
   No protótipo não fala com o servidor: só os códigos de DEMONSTRAÇÃO abaixo funcionam. */
const CODIGOS_DEMO = {'1234': '1 Espeto de queijo coalho', '4321': '1 Pastel de Nutella', '2580': '1 Caipirinha de limão'};
/* Regra dos R$ 25: cada R$ 25 consumidos na mesa (pedidos já enviados, sem os 10%) liberam 1 resgate. */
const PISO_CLUBE = 25;
function consumoMesa() { return Math.max(subtotalConta(), real() && S.contaColibri ? (S.contaColibri.total || 0) : 0); }
function clubeSaldo() {
  const sub = consumoMesa(), usados = S.resgates.length;
  const livres = Math.floor(sub / PISO_CLUBE + 1e-9) - usados;
  return {livres, falta: livres > 0 ? 0 : (usados + 1) * PISO_CLUBE - sub};
}
const txtEspera = ms => { const sg = Math.max(1, Math.ceil(ms / 1000)); return sg < 60 ? sg + ' s' : Math.ceil(sg / 60) + ' min'; };
function validarCodigoDemo(cod) {
  if (S.resgates.some(r => r.cod === cod)) return {ok: false, erro: 'Esse código já foi usado.'};
  const p = CODIGOS_DEMO[cod];
  return p ? {ok: true, premio: p} : {ok: false, erro: 'Código não encontrado ou vencido. Confira o código no Site do Clube.'};
}
const porPessoa = total => S.pessoas > 1 && total > 0 ? `<div class="tot menor"><span>Dividindo por ${S.pessoas} pessoas</span><span>${brlRS(total / S.pessoas)} cada</span></div>` : '';
function desenharModal() {
  const m = $('#modal'); let h = '';
  const sub = subtotalConta();
  if (U.modal === 'produto') h = jan(htmlProduto());
  else if (U.modal === 'porcao') h = jan(htmlPorcao());
  else if (U.modal === 'sugAcomp') { const b = PROD[C.sugestoes.acomp[0]];
    h = jan(`<div class="cab"><h2>Vai uma batatinha?</h2><button class="x" data-act="fechar">Agora não</button></div><div class="corpo"><div class="prod">
      <div class="ft">${thumb(b)}</div><div>
      <p class="aviso">Seu sanduíche já está no pedido.</p>
      <h3 class="sec" style="margin-top:6px;font-size:34px;color:var(--azul)">${esc(b.nome)}</h3>
      ${b.desc ? `<p class="ds">${esc(b.desc)}</p>` : ''}
      <p style="font-family:var(--display);font-size:40px;color:var(--preto);margin-top:10px">+ ${brl(b.preco)}</p></div></div></div>
      <div class="pe"><div class="peRow"><button class="bt grande" data-act="fechar">Agora não</button>
      <button class="bt verm grande" data-act="sugBatata" data-id="${b.id}">Quero a batata</button></div></div>`); }
  else if (U.modal === 'sugSobremesa') {
    // 27/12/2026 (Antonio): duas fotos lado a lado — uma sobremesa e o café. Sem foto: fica o espaço com o desenho.
    // Estilo direto aqui (não no index.html) pra chegar junto com o app.js no aparelho.
    const FOTO_SOB = {p221: 'brownie-com-sorvete.webp'};   // foto do Drive do marketing (2021) — confirmar com o Antonio se o prato ainda sai assim
    const tile = (id, nomeReserva) => { const p = PROD[id] || {nome: nomeReserva}, f = p.foto || FOTO_SOB[id];
      return `<button data-act="verSobremesas" style="flex:1 1 0;min-width:0;padding:0;border:2px solid var(--azul);background:var(--branco);text-align:center">
        <span style="display:flex;align-items:center;justify-content:center;aspect-ratio:4/3;background:var(--azul);color:var(--laranja);overflow:hidden">${f
          ? `<img src="img/${esc(f)}" alt="" style="width:100%;height:100%;object-fit:cover;display:block">`
          : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width:34%;height:auto">${ICONES.cafe}</svg>`}</span>
        <span style="display:block;font-family:var(--display);font-size:26px;letter-spacing:.03em;color:var(--azul);padding:10px 8px 8px;line-height:1">${esc(p.nome)}</span></button>`; };
    h = jan(`<div class="cab"><h2>Vai um café ou uma sobremesa?</h2></div><div class="corpo">
      <div style="display:flex;gap:14px">${tile('p221', 'Brownie com sorvete')}${tile('p54', 'Café expresso')}</div></div>
      <div class="pe"><div style="display:flex;align-items:center;gap:10px">
        <span style="flex:1 1 auto;min-width:0;text-align:center;font-family:var(--display);font-size:28px;letter-spacing:.03em;color:var(--verm);line-height:1">Dá tempo de pedir!</span>
        <button class="bt grande" style="flex:0 0 auto" data-act="contaSegue">Pode fechar a conta</button>
        <button class="bt verm grande" style="flex:0 0 auto" data-act="verSobremesas">Ver cafés e sobremesas</button></div></div>`); }
  else if (U.modal === 'sugSalada') { const s = C.sugestoes.salada; h = jan(`<div class="cab"><h2>Que tal uma mini salada?</h2></div><div class="corpo">
      <p class="aviso">Seu prato já está no pedido.</p>
      <div class="sug">${cardSug({id: '_salada', nome: s.nome + ' — ' + s.desc, preco: s.preco})}</div></div>
      <div class="pe"><button class="bt cheio grande" data-act="fechar">Agora não</button></div>`, true); }
  else if (U.modal === 'revisar') { const n = qtdCart(); h = jan(`<div class="cab"><h2>Enviar o pedido?</h2></div><div class="corpo">
      <p><b>Mesa ${esc(S.mesa)}</b> · ${n} ${n === 1 ? 'item' : 'itens'}</p>
      ${S.cart.map(l => `<div class="linha">${corpoLinha(l, true, true)}</div>`).join('')}
      <p class="aviso" style="margin-top:12px">Depois de enviar, o pedido já começa a ser preparado.</p></div>
      <div class="pe"><div class="peRow"><button class="bt grande" data-act="voltarCart">Voltar</button><button class="bt verm grande" data-act="enviar">Enviar agora</button></div></div>`, true); }
  else if (U.modal === 'aviso') { const n = qtdCart(), lem = U.avisoTipo === 'lembrete';
    h = jan(`<div class="corpo"><div class="centro"><div class="ok carr"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4h2.6l2.3 10.2h10.2l2-7.2H6.3"/><circle cx="9" cy="18.6" r="1.5"/><circle cx="16.4" cy="18.6" r="1.5"/></svg></div>
      <h3>${lem ? 'Seu pedido ainda não foi enviado' : 'Está no pedido. Falta enviar!'}</h3>
      <p>${n === 1 ? 'O item só é pedido' : 'Os ' + n + ' itens só são pedidos'} quando você tocar em <b>Enviar pedido</b>.</p></div></div>
      <div class="pe"><div class="peRow"><button class="bt grande" data-act="fechar">Continuar pedindo</button><button class="bt verm grande" data-act="revisar">Enviar pedido agora</button></div></div>`, true); }
  else if (U.modal === 'enviado') h = jan(`<div class="corpo"><div class="centro"><div class="ok">✓</div><h3>Pedido enviado!</h3><p>Em alguns instantes ele chega na sua mesa.</p></div></div>
      <div class="pe"><button class="bt cheio grande" data-act="fechar">Ok, obrigado</button></div>`, true);
  else if (U.modal === 'conta' && real()) {
    const cc = S.contaColibri, its = (cc && cc.itens) || [], subC = cc ? (cc.total || 0) : 0, serv = subC * SERVICO;
    const pago = (cc && cc.pago > 0) ? cc.pago : 0, falta = pago ? (cc.falta != null ? cc.falta : Math.max(0, subC + serv - pago)) : 0;
    h = jan(`<div class="cab"><h2>Conta da mesa ${esc(S.mesa)}</h2><button class="x" data-act="fechar">Fechar</button></div><div class="corpo">
      ${U.contaCarregando ? '<p class="aviso">Buscando a conta no caixa…</p>' : ''}${U.contaErro ? `<p class="erro">${esc(U.contaErro)}</p>` : ''}
      ${!mesaMontada() ? '<p class="erro">Mesa ainda não liberada pelo garçom.</p>' : ''}
      ${its.length ? its.map(i => `<div class="linha"><div class="nm">${esc(i.qtd)}× ${esc(i.nome)}</div><div class="vl">${brl(i.valor || 0)}</div>${i.hora ? `<div class="dt">${esc(i.hora)}</div>` : ''}</div>`).join('')
        : (cc && !U.contaCarregando ? '<p class="vazio">Nenhum pedido na conta ainda.</p>' : '')}
      ${cc ? `<p class="nota">Conta do caixa às ${new Date(cc.ts).toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'})} — inclui o que o garçom lançou.</p>` : ''}
      </div><div class="pe"><div class="tot menor"><span>Consumo</span><span>${brl(subC)}</span></div>
      <div class="tot menor"><span>Serviço (10%)</span><span>${brl(serv)}</span></div>
      <div class="tot${pago ? ' menor' : ''}"><span>Total</span><span>${brlRS(subC + serv)}</span></div>
      ${pago ? `<div class="tot menor"><span>Já pago</span><span>− ${brl(pago)}</span></div><div class="tot"><span>Falta pagar</span><span>${brlRS(falta)}</span></div>` : ''}${porPessoa(pago ? falta : subC + serv)}
      <div class="peRow"><button class="bt" data-act="limpar">Limpar a mesa</button><button class="bt" data-act="garcom">Chamar garçom</button></div>
      <button class="bt verm grande" data-act="pedirConta" ${its.length ? '' : 'disabled'}>Pedir a conta</button></div>`);
  }
  else if (U.modal === 'pessoas') h = jan(`<div class="cab"><h2>Dividir a conta?</h2><button class="x" data-act="fechar">Voltar</button></div><div class="corpo">
      <p class="aviso">Em quantas pessoas vamos dividir? O garçom já traz a conta dividida.</p>
      <div class="npes">${[1, 2, 3, 4, 5, 6, 7, 8].map(n => `<button class="tec" data-act="pessoas" data-n="${n}">${n === 1 ? 'Não dividir' : n}</button>`).join('')}
      <button class="tec" data-act="pessoasMais">Mais de 8</button></div></div>`, true);
  else if (U.modal === 'enviando') h = jan(`<div class="corpo"><div class="centro"><div class="gira" aria-hidden="true"></div><h3>Enviando pedido…</h3><p>Só um instante.</p></div></div>`, true);
  else if (U.modal === 'incerto') h = jan(`<div class="corpo"><div class="centro"><div class="ok erro-x">?</div><h3>Não deu pra confirmar</h3>
      <p>Não conseguimos confirmar se o seu pedido chegou. <b>Ele não será enviado duas vezes</b>: toque em Verificar, ou chame o garçom.</p></div></div>
      <div class="pe"><div class="peRow"><button class="bt grande" data-act="garcom">Chamar garçom</button><button class="bt verm grande" data-act="enviar">Verificar agora</button></div>
      <button class="bt" data-act="fechar">Fechar</button></div>`, true);
  else if (U.modal === 'falhou') h = jan(`<div class="corpo"><div class="centro"><div class="ok erro-x">!</div><h3>Pedido não enviado</h3><p>${esc(U.msgErro)}</p></div></div>
      <div class="pe"><div class="peRow"><button class="bt grande" data-act="fechar">Voltar</button><button class="bt verm grande" data-act="garcom">Chamar garçom</button></div></div>`, true);
  else if (U.modal === 'conta') {
    const serv = sub * SERVICO;
    h = jan(`<div class="cab"><h2>Conta da mesa ${esc(S.mesa)}</h2><button class="x" data-act="fechar">Fechar</button></div><div class="corpo">
      ${S.conta.length ? S.conta.map(l => `<div class="linha">${corpoLinha(l, true)}</div>`).join('') : '<p class="vazio">Nenhum pedido enviado ainda.</p>'}
      </div><div class="pe"><div class="tot menor"><span>Consumo</span><span>${brl(sub)}</span></div>
      <div class="tot menor"><span>Serviço (10%)</span><span>${brl(serv)}</span></div>
      <div class="tot"><span>Total</span><span>${brlRS(sub + serv)}</span></div>${porPessoa(sub + serv)}
      <div class="peRow"><button class="bt" data-act="limpar">Limpar a mesa</button><button class="bt" data-act="garcom">Chamar garçom</button></div>
      <button class="bt verm grande" data-act="pedirConta" ${S.conta.length ? '' : 'disabled'}>Pedir a conta</button></div>`);
  }
  else if (U.modal === 'pesquisa') h = jan(`<div class="cab"><h2>Como foi hoje?</h2></div><div class="corpo">
      <p class="aviso">O garçom já foi avisado e está trazendo a conta. Enquanto isso, conta pra gente:</p>
      <p class="nota">Perguntas de exemplo — entram os 5 itens que você definir.</p>
      ${PERGUNTAS.map((q, i) => `<div class="perg"><span>${q}</span><div class="estrelas" role="group" aria-label="${q}">${[1,2,3,4,5].map(n => `<button data-act="estrela" data-q="${i}" data-n="${n}" class="${(U.estrelas[i] || 0) >= n ? 'on' : ''}" aria-label="${n} estrela${n > 1 ? 's' : ''}">★</button>`).join('')}</div></div>`).join('')}
      </div><div class="pe"><div class="peRow"><button class="bt grande" data-act="fechar">Pular</button>
      <button class="bt verm grande" data-act="avaliar" ${PERGUNTAS.every((_, i) => U.estrelas[i]) ? '' : 'disabled'}>Enviar avaliação</button></div></div>`, true);
  else if (U.modal === 'obrigado') h = jan(`<div class="corpo"><div class="centro"><div class="ok">✓</div><h3>Obrigado!</h3>
      ${U.todas5 ? `<p>Que bom que você gostou! Conta isso no Google também? Ajuda muito a casa.</p>
        <img class="qr" src="img/qr-google.svg" alt="QR code para avaliar a Casa Pellegrini no Google" width="240" height="240"><p class="aviso">Aponte a câmera do celular</p>` : '<p>Sua opinião já chegou pra gente.</p>'}
      </div></div><div class="pe"><button class="bt cheio grande" data-act="fechar">Fechar</button></div>`, true);
  else if (U.modal === 'clube') {
    const d = U.cod || '', ok = U.resgOk, sal = clubeSaldo();
    if (ok) h = jan(`<div class="corpo"><div class="centro"><div class="ok">✓</div><h3>Resgate confirmado!</h3>
        <p class="premio-ok">${esc(ok.premio)}</p><p>${ok.avisar ? 'Chame o garçom e mostre esta tela, por favor.' : `Já pedimos pra equipe — vai sair aqui na mesa ${esc(S.mesa)}.`}</p></div></div>
        <div class="pe"><button class="bt cheio grande" data-act="fechar">Fechar</button></div>`, true);
    else h = jan(`<div class="cab"><h2>Clube Pellegrini</h2><button class="x" data-act="fechar">Fechar</button></div><div class="corpo">
      <p>Tem um prêmio do Clube? Digite os <b>4 números</b> do seu código.</p>
      <div class="piso ${sal.livres > 0 ? 'livre' : ''}">${sal.livres > 0
        ? `<b>${sal.livres === 1 ? '1 resgate liberado' : sal.livres + ' resgates liberados'}</b> nesta mesa`
        : `Faltam <b>${brl(sal.falta)}</b> na conta da mesa pra liberar o resgate`}
        <small>Cada ${brl(PISO_CLUBE)} consumidos liberam 1 resgate.</small></div>
      <div class="codigo" aria-label="Código PEL-${esc(d)}"><span class="pre">PEL-</span>${[0, 1, 2, 3].map(i => `<span class="dig ${i === d.length ? 'atual' : ''}">${esc(d[i] || '')}</span>`).join('')}</div>
      ${U.codErro ? `<p class="erro">${esc(U.codErro)}</p>` : '<p class="aviso">O código aparece no Site do Clube — o link chega no seu WhatsApp.</p>'}
      <div class="teclado">${['1','2','3','4','5','6','7','8','9','⌫','0','OK'].map(k => k === 'OK'
        ? `<button class="tec ok" data-act="codOk" ${d.length === 4 && sal.livres > 0 && !U.codOcupado ? '' : 'disabled'}>${U.codOcupado ? 'Conferindo…' : 'Validar'}</button>`
        : `<button class="tec" data-act="codTecla" data-k="${k}">${k}</button>`).join('')}</div>
      ${real() ? '' : '<p class="nota">Demonstração: não fala com o Clube. Códigos de teste: PEL-1234, PEL-4321 e PEL-2580.</p>'}
      </div>`, true);
  }
  else if (U.modal === 'teste') h = htmlTeste();
  else if (U.modal === 'equipe') h = htmlEquipe();
  else if (U.modal === 'kp') { const k = U.kp, d = (k.ocupado && k.pontos) ? '•'.repeat(k.pontos) : k.val, n = Math.max(1, d.length);
    h = jan(`<div class="cab"><h2>${esc(k.titulo)}</h2><button class="x" data-act="kpVoltar">Voltar</button></div><div class="corpo">
      ${k.texto ? `<p class="aviso">${esc(k.texto)}</p>` : ''}
      <div class="codigo ${n > 6 ? 'longo' : ''}" aria-label="${esc(k.titulo)}">${Array.from({length: n}, (_, i) => `<span class="dig ${i === d.length ? 'atual' : ''}">${d[i] ? (k.oculto ? '•' : esc(d[i])) : ''}</span>`).join('')}</div>
      ${k.erro ? `<p class="erro">${esc(k.erro)}</p>` : (k.ocupado ? `<p class="aviso">${esc(k.ocupado)}</p>` : '')}
      <div class="teclado">${['1','2','3','4','5','6','7','8','9','⌫','0','OK'].map(x => x === 'OK'
        ? `<button class="tec ok" data-act="kpOk" ${d.length >= (k.min || 1) && !k.ocupado ? '' : 'disabled'}>${esc(k.botao || 'Confirmar')}</button>`
        : `<button class="tec" data-act="kpTecla" data-k="${x}">${x}</button>`).join('')}</div></div>`, true); }
  else if (U.modal === 'chave') h = jan(`<div class="cab"><h2>Chave do tablet</h2><button class="x" data-act="verEquipe">Voltar</button></div><div class="corpo">
      ${U.eq.erro ? `<p class="erro">${esc(U.eq.erro)}</p>` : ''}
      <p class="aviso">${S.tabletChave ? 'Este tablet já tem chave. Trocar ou tirar a chave encerra a mesa neste tablet.' : 'Sem chave o tablet fica em demonstração (o pedido não vai pro Colibri).'}</p>
      <button class="bt verm grande" data-act="lerQr">Ler o QR da chave</button>
      <div class="cfg" style="margin-top:14px"><label>Ou digite a chave (TAB-…)<input id="eqChave" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <button class="bt" data-act="eqSalvarChave">Gravar chave</button></div>
      ${S.tabletChave ? '<button class="bt" data-act="eqTirarChave" style="margin-top:14px">Tirar a chave (voltar pra demonstração)</button>' : ''}
      </div>`, true);
  else if (U.modal === 'qr') h = jan(`<div class="cab"><h2>Ler a chave do tablet</h2><button class="x" data-act="pararQr">Cancelar</button></div><div class="corpo">
      <p class="aviso">Aponte a câmera pro QR que apareceu na tela do computador (LIBERAR_TABLET).</p>
      <div class="qrcam"><video id="qrVideo" playsinline muted></video></div>
      <p class="${U.qrErro ? 'erro' : 'aviso'}" id="qrMsg">${esc(U.qrErro || 'Procurando o QR…')}</p></div>`, true);
  m.innerHTML = h; m.hidden = !h;
}
/* ---------- chave do tablet por QR (21/12/2026) ----------
   O LIBERAR_TABLET (no PC) mostra um QR com https://casapellegrini.com.br/tablet/#chave=TAB-...
   Dá pra ler aqui dentro (botão "Ler QR da chave") ou com a câmera do tablet (abre este endereço). */
const chaveDoTexto = s => { const m = /(?:#|[?&])chave=([A-Za-z0-9_-]{24,80})/.exec(s || '') || /^\s*(TAB-[A-Za-z0-9_-]{20,80})\s*$/.exec(s || ''); return m ? m[1] : ''; };
function gravarChave(k) { S.tabletChave = k; S.equipe = null; S.contaColibri = null; salvar(); tudo(); }
let qrStream = null, qrLoop = null;
function pararLeitorQr() { if (qrLoop) cancelAnimationFrame(qrLoop); qrLoop = null; if (qrStream) qrStream.getTracks().forEach(t => t.stop()); qrStream = null; }
function carregarJsQr() {
  return window.jsQR ? Promise.resolve() : new Promise((ok, erro) => { const s = document.createElement('script'); s.src = 'jsQR.min.js'; s.onload = ok; s.onerror = () => erro(new Error('não carregou o leitor')); document.head.appendChild(s); });
}
async function iniciarLeitorQr() {
  U.qrErro = '';
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Este navegador não abre a câmera aqui (precisa de https).');
    qrStream = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'environment'}}, audio: false});
    const v = $('#qrVideo'); if (!v) return pararLeitorQr();
    v.srcObject = qrStream; await v.play();
    let det = null;
    if ('BarcodeDetector' in window) { try { det = new BarcodeDetector({formats: ['qr_code']}); } catch (e) { det = null; } }
    if (!det) await carregarJsQr();
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', {willReadFrequently: true});
    let ocupado = false;
    const volta = async () => {
      if (!qrStream || U.modal !== 'qr') return pararLeitorQr();
      if (!ocupado && v.readyState >= 2) {
        ocupado = true;
        try {
          let txt = '';
          if (det) { const r = await det.detect(v); if (r && r[0]) txt = r[0].rawValue; }
          else { cv.width = v.videoWidth; cv.height = v.videoHeight; cx.drawImage(v, 0, 0); const img = cx.getImageData(0, 0, cv.width, cv.height); const r = window.jsQR(img.data, img.width, img.height, {inversionAttempts: 'dontInvert'}); if (r) txt = r.data; }
          const k = chaveDoTexto(txt);
          if (k) { pararLeitorQr(); gravarChave(k); U.eq = {ok: 'Chave gravada pelo QR. Agora o garçom libera a mesa.'}; return abrir('equipe'); }
          if (txt) { const m = $('#qrMsg'); if (m) m.textContent = 'Esse QR não é a chave do tablet.'; }
        } catch (e) {}
        ocupado = false;
      }
      qrLoop = requestAnimationFrame(volta);
    };
    qrLoop = requestAnimationFrame(volta);
  } catch (e) { pararLeitorQr(); U.qrErro = (e && e.name === 'NotAllowedError') ? 'A câmera foi bloqueada. Libere a câmera pra este site nas configurações do navegador.' : (e.message || 'Não deu pra abrir a câmera.'); if (U.modal === 'qr') desenharModal(); }
}
function htmlEquipe() {
  const e = S.equipe, mont = mesaMontada(), hm = ts => new Date(ts).toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'});
  const msg = U.eq.erro ? `<p class="erro">${esc(U.eq.erro)}</p>` : U.eq.ok ? `<p class="okmsg">${esc(U.eq.ok)}</p>` : '';
  const corpo = !real()
    ? `<div class="piso"><b>Demonstração</b><small>Este tablet não tem chave: os pedidos NÃO vão pro Colibri.</small></div>
       <div class="eqBts"><button class="bt verm grande" data-act="eqChave">Pôr a chave do tablet</button><button class="bt grande" data-act="verTeste">Painel de teste</button></div>`
    : mont
    ? `<div class="piso livre"><b>Mesa ${esc(e.mesa)} liberada</b><small>desde ${hm(e.desde)} · vale até ${hm(e.ate)}</small></div>
       <div class="eqBts"><button class="bt grande" data-act="eqTrocar">Trocar garçom</button><button class="bt verm grande" data-act="eqEncerrar">Encerrar a mesa</button></div>
       <p class="aviso">Trocar garçom: a conta continua e os próximos pedidos saem no nome de quem assumir. Encerrar: quando o cliente for embora (qualquer garçom pode).</p>`
    : `<div class="piso"><b>Mesa não liberada</b><small>${e ? 'A liberação anterior venceu ou a senha não confere mais.' : 'O cliente só consegue pedir depois que o garçom liberar.'}</small></div>
       <div class="eqBts"><button class="bt verm grande" data-act="eqMontar">Liberar a mesa</button></div>`;
  return jan(`<div class="cab"><h2>Equipe</h2><button class="x" data-act="fechar">Fechar</button></div><div class="corpo">
    ${msg}${corpo}
    ${real() ? '<button class="bt" data-act="eqChave" style="margin-top:18px">Chave do tablet (gerente)</button>' : ''}
    </div>`, true);
}
function htmlTeste() {
  const linhas = [];
  for (const l of S.conta) {
    const hora = new Date(l.ts).toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'});
    const obs = [...l.obs, l.nota].filter(Boolean).join(' · ');
    linhas.push([l.pedido, hora, l.mesa, l.cod, l.nome + (l.varNome ? ' — ' + l.varNome : ''), l.qtd, obs]);
    for (const e of l.extras) linhas.push([l.pedido, hora, l.mesa, e.cod, '↳ ' + e.nome, e.qtd * l.qtd, '']);
  }
  const ch = S.chamados.slice().reverse().map(c => `<tr><td>${new Date(c.ts).toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'})}</td><td>Mesa ${esc(c.mesa)}</td><td>${esc(c.tipo)}</td></tr>`).join('');
  const av = S.avaliacoes.slice().reverse().map(a => `<tr><td>${new Date(a.ts).toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'})}</td><td>${a.notas.map((n, i) => PERGUNTAS[i] + ' ' + n + '★').join(' · ')}</td></tr>`).join('');
  return jan(`<div class="cab"><h2>Painel de teste</h2><button class="x" data-act="fechar">Fechar</button></div><div class="corpo">
    <p class="nota">${real() ? 'Tablet LIGADO ao Colibri (tem chave). A tabela abaixo mostra o que este tablet já mandou.' : 'DEMONSTRAÇÃO — o pedido não vai pro Colibri: fica guardado neste aparelho. A tabela mostra o que iria pro Colibri (código e quantidade), do jeito que o garçom lançaria.'}</p>
    <button class="bt" data-act="verEquipe" style="margin-bottom:12px">Equipe / chave do tablet</button>
    <div class="cfg">
      <label>Número da mesa<input id="cfgMesa" value="${esc(S.mesa)}" inputmode="numeric" maxlength="4"></label>
      <label>Simular horário<select id="cfgSim">
        ${[['auto','Automático (hora real)'],['cafe','Café da manhã, domingo 9h'],['almoco','Almoço de quarta, 12h (com happy hour)'],['sabado','Almoço de sábado, 13h (com feijoada)'],['hh','Happy hour sem almoço, quinta 18h'],['noite','Noite, quinta 21h']].map(([v, t]) => `<option value="${v}" ${S.sim === v ? 'selected' : ''}>${t}</option>`).join('')}
      </select></label>
<label>Simular evento<select id="cfgEvento"><option value="">Nenhum</option>${(C.eventos || []).map(e => `<option value="${e.id}" ${S.evento === e.id ? 'selected' : ''}>${esc(e.nome)}</option>`).join('')}</select></label>
      <button class="bt" data-act="descanso">Ver tela de descanso</button>
      <button class="bt" data-act="zerar">Zerar a mesa</button>
    </div>
    <h3 class="sec">O que iria pro Colibri</h3>
    ${linhas.length ? `<div style="overflow-x:auto"><table><tr><th>Pedido</th><th>Hora</th><th>Mesa</th><th>Código</th><th>Item</th><th>Qtd</th><th>Observação</th></tr>
      ${linhas.map(r => '<tr>' + r.map(c => `<td>${esc(c)}</td>`).join('') + '</tr>').join('')}</table></div>` : '<p class="aviso">Nenhum pedido enviado ainda.</p>'}
    <h3 class="sec">Chamados</h3>${ch ? `<table>${ch}</table>` : '<p class="aviso">Nenhum chamado.</p>'}
    <h3 class="sec">Resgates do Clube</h3>${S.resgates.length ? `<table>${S.resgates.slice().reverse().map(r => `<tr><td>${new Date(r.ts).toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'})}</td><td>Mesa ${esc(r.mesa)}</td><td>PEL-${esc(r.cod)}</td><td>${esc(r.premio)}</td></tr>`).join('')}</table>` : '<p class="aviso">Nenhum resgate.</p>'}
    <h3 class="sec">Avaliações</h3>${av ? `<table>${av}</table>` : '<p class="aviso">Nenhuma avaliação.</p>'}
    <h3 class="sec">Cardápio carregado</h3>
    <p class="aviso">${C.prods.length} produtos em ${C.cats.length} categorias. Fonte: ${esc(C.fonte)}.</p>
    </div>`);
}

/* ---------- avisos ---------- */
let tToast;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(tToast); tToast = setTimeout(() => { t.hidden = true; }, 2600); }
/* Chamado (21/12/2026 23h): vira uma TAG no topo do tablet até o garçom confirmar com a senha da maquininha.
   No modo real vai pro servidor e aparece no PAINEL do salão em ordem de chegada, com o tempo correndo. */
const NOME_CHAMADO = {garcom: 'Chamar garçom', limpar: 'Limpar a mesa', conta: 'Pedir a conta'};
async function chamado(tipo, msg, extra) {
  const nome = NOME_CHAMADO[tipo];
  if (real() && !mesaMontada()) return toast('Esta mesa ainda não foi liberada — chame o garçom, por favor.');
  S.chamados.push({tipo: nome, mesa: S.mesa, ts: Date.now()});
  if (S.abertos.some(c => c.tipo === tipo && c.mesa === S.mesa)) { salvar(); return toast('Já avisamos — o garçom está vindo.'); }
  const c = {id: 'local-' + Date.now(), tipo, nome, mesa: S.mesa, ts: Date.now()};
  S.abertos.push(c); salvar(); desenharTags(); if (msg) toast(msg);
  if (!real()) return;
  const r = await api('POST', '/tablet/chamado', {tipo, mesa: S.mesa, ...(extra || {})});
  if (r.ok) { c.id = r.id; c.ts = r.abertoTs || c.ts; salvar(); desenharTags(); }
  else toast('Não deu pra avisar o painel agora — chame o garçom com a mão, por favor.');
}
/* 22/12/2026 17:18 (Antonio): pedir a conta FECHA a conta no Colibri (é o que faz a conferência sair no caixa). Vai junto
   com o chamado; se não fechar (rede, mesa já fechada), o chamado e o aviso impresso continuam valendo. Uma vez por mesa. */
async function fecharNoColibri() {
  if (!real() || !mesaMontada() || S.contaFechadaTs) return;
  const r = await tarefa({tipo: 'fechar', mesa: S.mesa, senhas: S.equipe.senhas});
  if (r && r.estado === 'feita') { S.contaFechadaTs = Date.now(); salvar(); }
}
function desenharTags() {
  const el = $('#tags'); if (!el) return;
  const meus = S.abertos.filter(c => c.mesa === S.mesa);
  // 21/12 23:28 (Antonio): o TEMPO só aparece no painel dos garçons — no tablet do cliente, não (pra não expor a demora)
  document.body.classList.toggle('real', real());
  const av = $('#aviso');
  if (av) av.innerHTML = !real() ? '<b>Demonstração</b> — os pedidos deste aparelho NÃO são enviados de verdade.'
    : !mesaMontada() ? '<b>Mesa ainda não liberada.</b> Olhe o cardápio à vontade — pra pedir, chame o garçom. <button data-act="teste">Garçom: liberar</button>' : '';
  el.innerHTML = meus.map(c => `<div class="tag"><div><b>${esc(c.nome)}</b><br><small>a equipe já foi avisada</small></div>
    <button data-act="confirmarChamado" data-tipo="${esc(c.tipo)}">Garçom: confirmar</button></div>`).join('');
}
async function atualizarChamados() {
  if (!real()) return;
  const r = await api('GET', '/tablet/chamados?mesa=' + encodeURIComponent(S.mesa));
  if (!r.ok) return;
  const locais = S.abertos.filter(c => String(c.id).startsWith('local-'));   // ainda não chegou no servidor
  S.abertos = r.itens.map(i => ({id: i.id, tipo: i.tipo, nome: i.nome, mesa: i.mesa, ts: i.abertoTs})).concat(locais);
  salvar(); desenharTags();
}

/* ---------- teclado numérico (senhas, mesa) ---------- */
function teclado(o) { U.kp = {val: '', erro: '', ocupado: '', ...o}; abrir('kp'); }
function kpErro(m) { if (!U.kp) return; U.kp.ocupado = ''; U.kp.erro = m; U.kp.val = ''; U.kp.pontos = 0; if (U.modal === 'kp') desenharModal(); }
function kpOcupado(m) { if (!U.kp) return; U.kp.erro = ''; U.kp.ocupado = m; if (U.modal === 'kp') desenharModal(); }
function limparMesaLocal() { S.ofSob = false; S.cart = []; S.conta = []; S.chamados = []; S.avaliacoes = []; S.resgates = []; S.abertos = []; S.envio = null; S.nPedido = 0; S.contaFechadaTs = 0; S.pessoas = 0; }
/* Pede a senha do Colibri no teclado, cifra pros PCs do caixa e confere lá. Deu certo → chama depois(cifra, resposta). */
function senhaColibri(titulo, mesa, depois, texto) {
  teclado({titulo, texto: texto || 'Digite a SUA senha do Colibri.', oculto: true, min: 1, max: 12, voltar: A.verEquipe, ok: async senha => {
    kpOcupado('Conferindo a senha no caixa…');
    try {
      const c = await cifrarSenha(senha, mesa);
      const r = await tarefa({tipo: 'conferir', mesa, senhas: c.senhas});
      if (r.estado !== 'feita') return kpErro(r.estado === 'incerto' || r.estado === 'vencida' ? 'O caixa não respondeu. Tente de novo.' : (r.erro || 'Não deu pra conferir.'));
      depois(c, r);
    } catch (e) { kpErro(e.message || 'Não deu pra conferir.'); }
  }});
}

/* ---------- ações ---------- */
const A = {
  cat(b) { U.cat = b.dataset.id; U.busca = ''; $('#busca').value = ''; desenharLado(); desenharLista(); },
  abrir(b) { abrirProduto(b.dataset.id); },
  porcao(b) { abrirPorcao(b.dataset.m); },
  porcaoChip(b) {
    const m = b.dataset.m, p = PROD[b.dataset.id]; if (!p) return;
    // 24/12/2026 (Antonio): os preços saíram dos quadradinhos de fora e ficam só dentro — então o quadradinho sempre
    // abre a tela com o sabor já marcado (lá a pessoa vê o preço e toca em Adicionar), em vez de lançar direto.
    return abrirPorcao(m, p.id);
  },
  porcaoSel(b) {
    const s = U.sel, id = b.dataset.id; if (!s || !s.porcao) return;
    const i = s.ids.indexOf(id);
    if (i >= 0) s.ids.splice(i, 1);
    else if (s.porcao === 'meio') { if (s.ids.length >= 2) s.ids.shift(); s.ids.push(id); }
    else s.ids = [id];
    desenharModal();
  },
  porcaoAdd() { const s = U.sel; if (!s || !s.porcao || s.ids.length !== (s.porcao === 'meio' ? 2 : 1)) return; porcaoNoCarrinho(); fechar(); toast('Adicionado ao pedido'); },
  rapido(b) {
    const p = PROD[b.dataset.id];
    if (p.vars) return abrirProduto(p.id);
    const s = {v: null, ex: {}, obs: [], nota: '', qtd: 1};
    porNoCarrinho(p, s);
    if (p.sugere) depoisDeAdicionar(p, s); else toast(p.nome + ' no pedido');
  },
  rapidoVar(b) {
    const p = PROD[b.dataset.id], s = {v: +b.dataset.i, ex: {}, obs: [], nota: '', qtd: 1};
    if (duasFrutas(p, s.v)) { U.sel = {id: p.id, v: s.v, ex: {}, obs: [], frutas: [], nota: '', qtd: 1}; return abrir('produto'); }   // precisa escolher as duas frutas
    porNoCarrinho(p, s);
    if (p.sugere) depoisDeAdicionar(p, s); else toast(p.nome + ' ' + p.vars[s.v].nome + ' no pedido');
  },
  var(b) { U.sel.v = +b.dataset.i; desenharModal(); },
  fruta(b) { const f = U.sel.frutas || (U.sel.frutas = []), o = b.dataset.o, i = f.indexOf(o);
    if (i >= 0) f.splice(i, 1); else { if (f.length >= 2) f.pop(); f.push(o); } desenharModal(); },
  ex(b) { const c = b.dataset.cod; U.sel.ex[c] = Math.max(0, Math.min(9, (U.sel.ex[c] || 0) + +b.dataset.d)); desenharModal(); },
  obs(b) { const o = b.dataset.o, i = U.sel.obs.indexOf(o); if (i < 0) U.sel.obs.push(o); else U.sel.obs.splice(i, 1); desenharModal(); },
  qtd(b) { U.sel.qtd = Math.max(1, Math.min(20, U.sel.qtd + +b.dataset.d)); desenharModal(); },
  add() { const p = PROD[U.sel.id], s = U.sel; if (p.vars && s.v == null) return; if (duasFrutas(p, s.v) && (s.frutas || []).length < 2) return; porNoCarrinho(p, s); depoisDeAdicionar(p, s); },
  sugBatata(b) { const p = PROD[b.dataset.id]; if (!p) return; porNoCarrinho(p, {v: null, ex: {}, obs: [], nota: '', qtd: 1}); fechar(); toast(p.nome + ' no pedido'); },
  sugAdd(b) {
    if (b.dataset.id === '_salada') { const s = C.sugestoes.salada; S.cart.push({pid: '_salada', nome: s.nome, varNome: '', cod: s.cod, preco: s.preco, qtd: 1, extras: [], obs: [], nota: ''}); salvar(); desenharTopo(); desenharCarrinho(); fechar(); return toast('Mini salada no pedido'); }
    const p = PROD[b.dataset.id]; porNoCarrinho(p, {v: null, ex: {}, obs: [], nota: '', qtd: 1}); toast(p.nome + ' no pedido');
  },
  carrinho() { U.cartOpen = true; U.avisoPrim = false; desenharCarrinho(); },
  fechar() { if (U.modal) fechar(); else { U.cartOpen = false; desenharCarrinho(); } },
  cq(b) { const l = S.cart[+b.dataset.i]; l.qtd += +b.dataset.d; if (l.qtd < 1) S.cart.splice(+b.dataset.i, 1); salvar(); desenharTopo(); desenharCarrinho(); },
  tirar(b) { S.cart.splice(+b.dataset.i, 1); salvar(); desenharTopo(); desenharCarrinho(); },
  revisar() { U.avisoPrim = false; if (S.cart.length) abrir('revisar'); },
  voltarCart() { fechar(); U.cartOpen = true; desenharCarrinho(); },
  enviar() { enviar(); },
  conta() { U.cartOpen = false; desenharCarrinho(); abrir('conta'); atualizarConta(); },
  garcom() { chamado('garcom', 'Garçom chamado — já vem até a mesa'); },
  limpar() { chamado('limpar', 'Avisamos a equipe — já vêm limpar a mesa'); },
  kpTecla(b) { const k = U.kp, x = b.dataset.k; if (!k || k.ocupado) return; k.erro = ''; if (x === '⌫') k.val = k.val.slice(0, -1); else if (k.val.length < k.max) k.val += x; desenharModal(); },
  async kpOk() { const k = U.kp; if (!k || k.ocupado || k.val.length < (k.min || 1)) return; const v = k.val; if (k.oculto) { k.pontos = v.length; k.val = ''; } await k.ok(v); },
  kpVoltar() { const k = U.kp; if (k && k.ocupado) return; if (k && k.voltar) k.voltar(); else fechar(); },
  confirmarChamado(b) {
    const c = S.abertos.find(x => x.tipo === b.dataset.tipo && x.mesa === S.mesa); if (!c) return;
    // uma senha fecha TODOS os chamados abertos desta mesa (22/12/2026 17:47: não pedir a senha uma vez por chamado)
    const daMesa = S.abertos.filter(x => x.mesa === S.mesa);
    teclado({titulo: 'Garçom: confirmar', texto: daMesa.map(x => x.nome).join(' + ') + ' · mesa ' + c.mesa + '. Digite a SUA senha da maquininha.', oculto: true, min: 4, max: 6, ok: async pin => {
      let nome = '';
      if (real() && !String(c.id).startsWith('local-')) {
        kpOcupado('Conferindo…');
        const r = await api('POST', '/tablet/chamado/fechar', {id: c.id, pin});
        if (!r.ok) return kpErro(r.erro || 'Não deu pra confirmar.');
        nome = r.garcom || '';
      } else if (real()) { atualizarChamados(); return kpErro('Ainda avisando o painel — tente de novo em instantes.'); }
      else if (pin !== '1234') return kpErro('Demonstração: a senha de teste é 1234.');
      S.abertos = S.abertos.filter(x => x.mesa !== S.mesa); salvar(); desenharTags(); fechar();
      toast(nome ? 'Confirmado. Obrigado, ' + nome.split(' ')[0] + '!' : 'Confirmado.');
    }});
  },
  // 27/12/2026 (Antonio): ao pedir a conta, oferecer antes a página de Cafés e Sobremesas (uma vez por mesa)
  pedirConta() { if (real() && !mesaMontada()) return toast('Esta mesa ainda não foi liberada — chame o garçom, por favor.');
    if (!S.ofSob && C.prods.some(p => p.cat === 'sobremesas')) { S.ofSob = true; salvar(); return abrir('sugSobremesa'); }
    abrir('pessoas'); },
  contaSegue() { abrir('pessoas'); },
  verSobremesas() { fechar(); U.cartOpen = false; U.cat = 'sobremesas'; U.busca = ''; $('#busca').value = ''; tudo(); },
  pessoas(b) {
    const n = Math.max(1, Math.min(30, +b.dataset.n || 1));
    S.pessoas = n; salvar();
    chamado('conta', '', {pessoas: n}); S.ofSob = false; fecharNoColibri(); U.estrelas = {}; abrir('pesquisa');
  },
  pessoasMais() { teclado({titulo: 'Quantas pessoas?', texto: 'Em quantas pessoas vamos dividir a conta?', min: 1, max: 2, botao: 'Continuar', voltar: () => abrir('pessoas'),
    ok: async v => { const n = +v; if (!n || n > 30) return kpErro('Digite de 1 a 30.'); A.pessoas({dataset: {n}}); }}); },
  estrela(b) { U.estrelas[+b.dataset.q] = +b.dataset.n; desenharModal(); },
  avaliar() { const notas = PERGUNTAS.map((_, i) => U.estrelas[i]); S.avaliacoes.push({notas, mesa: S.mesa, ts: Date.now()}); salvar();
    if (real()) api('POST', '/tablet/avaliacao', {mesa: S.mesa, notas, perguntas: PERGUNTAS, venda: (S.contaColibri && S.contaColibri.venda) || ''}); U.todas5 = notas.every(n => n === 5); abrir('obrigado'); },
  clube() { if (real() && !mesaMontada()) return toast('Esta mesa ainda não foi liberada — chame o garçom, por favor.'); U.cartOpen = false; desenharCarrinho(); U.cod = ''; U.codErro = ''; U.resgOk = null; abrir('clube'); },
  codTecla(b) { const k = b.dataset.k; U.codErro = ''; if (k === '⌫') U.cod = (U.cod || '').slice(0, -1); else if ((U.cod || '').length < 4) U.cod = (U.cod || '') + k; desenharModal(); },
  async codOk() { if ((U.cod || '').length !== 4 || clubeSaldo().livres < 1 || U.codOcupado) return;
    const cod = U.cod; let r;
    if (real()) {                      // servidor do Clube: mesma validação da maquininha, com a mesa (a espera por erro é de lá)
      U.codOcupado = true; U.codErro = ''; desenharModal();
      r = await api('POST', '/tablet/clube/validar', {codigo: cod, mesa: S.mesa});
      U.codOcupado = false;
      if (r.rede) r = {ok: false, erro: 'Sem internet agora. Tente de novo ou chame o garçom.'};
      else if (!r.ok && !r.erro) r.erro = 'Não deu pra validar agora. Chame o garçom.';
    } else {                           // demonstração: mesma espera crescente do servidor (2 erros livres, depois 30 s, 1 min, 2 min… até 10)
      const falta = (U.codAte || 0) - Date.now();
      if (falta > 0) r = {ok: false, erro: 'Código errado várias vezes. Espere ' + txtEspera(falta) + ' ou chame o garçom.'};
      else { r = validarCodigoDemo(cod);
        if (r.ok) U.codFalhas = 0;
        else { U.codFalhas = (U.codFalhas || 0) + 1; const ms = U.codFalhas <= 2 ? 0 : Math.min(600000, 30000 * Math.pow(2, U.codFalhas - 3));
          if (ms) { U.codAte = Date.now() + ms; r.erro += ' Espere ' + txtEspera(ms) + ' pra tentar de novo.'; } } }
    }
    if (U.modal !== 'clube') return;
    if (!r.ok) { U.codErro = r.erro; U.cod = ''; desenharModal(); return; }
    if (!r.repetido || !S.resgates.some(x => x.cod === cod)) S.resgates.push({cod, premio: r.premio, mesa: S.mesa, ts: Date.now()});
    salvar(); U.resgOk = r; desenharModal(); },
  teste() { U.eq = {}; abrir('equipe'); },
  verTeste() { if (!real()) abrir('teste'); },
  verEquipe() { pararLeitorQr(); U.eq = {}; abrir('equipe'); },
  eqMontar() {
    teclado({titulo: 'Número da mesa', texto: 'Qual mesa este tablet vai atender?', min: 1, max: 4, botao: 'Continuar', voltar: A.verEquipe, ok: async mesa => {
      mesa = String(parseInt(mesa, 10) || '');
      if (!mesa) return kpErro('Digite o número da mesa.');
      senhaColibri('Liberar a mesa ' + mesa, mesa, (c, r) => {
        const mudou = S.mesa !== mesa;
        S.mesa = mesa; S.equipe = {mesa, senhas: c.senhas, ate: c.ate, desde: Date.now()};
        S.contaColibri = r.resultado && r.resultado.itens ? {ts: Date.now(), ...r.resultado} : null;
        if (mudou) limparMesaLocal();
        salvar(); tudo(); atualizarChamados(); U.eq = {ok: 'Mesa ' + mesa + ' liberada. Os pedidos saem no seu nome.'}; abrir('equipe');
      });
    }});
  },
  eqTrocar() {
    senhaColibri('Trocar garçom', S.mesa, c => {
      S.equipe = {mesa: S.mesa, senhas: c.senhas, ate: c.ate, desde: Date.now(), trocas: ((S.equipe && S.equipe.trocas) || 0) + 1};
      salvar(); U.eq = {ok: 'Garçom trocado. Os próximos pedidos da mesa ' + S.mesa + ' saem no nome de quem assumiu.'}; abrir('equipe');
    }, 'Quem vai assumir digita a senha do Colibri.');
  },
  eqEncerrar() {
    senhaColibri('Encerrar a mesa ' + S.mesa, S.mesa, () => {
      api('POST', '/tablet/chamados/encerrar', {mesa: S.mesa});   // fecha os chamados abertos da mesa no painel
      S.equipe = null; S.contaColibri = null; limparMesaLocal();
      salvar(); tudo(); U.eq = {ok: 'Mesa encerrada. A senha foi apagada deste tablet.'}; abrir('equipe');
    });
  },
  eqChave() {
    U.eq = {};
    if (!S.tabletChave) return abrir('chave');            // sem chave não há o que proteger
    teclado({titulo: 'Senha do gerente', texto: 'Só o gerente mexe na chave do tablet.', oculto: true, min: 4, max: 8, voltar: A.verEquipe, ok: async senha => {
      kpOcupado('Conferindo…');
      const r = await api('POST', '/tablet/adm', {senha});
      if (r.ok || r.semChave) return abrir('chave');      // chave atual já recusada pelo servidor: pode trocar
      kpErro(r.erro || 'Não deu pra conferir agora.');
    }});
  },
  eqSalvarChave() {
    const k = (($('#eqChave') || {}).value || '').trim();
    if (!chaveDoTexto(k)) { U.eq = {erro: 'Isso não parece uma chave de tablet (TAB-…).'}; return desenharModal(); }
    gravarChave(chaveDoTexto(k)); U.eq = {ok: 'Chave gravada. Agora o garçom libera a mesa.'}; abrir('equipe');
  },
  eqTirarChave() { gravarChave(''); U.eq = {ok: 'Chave tirada. O tablet voltou pra demonstração.'}; abrir('equipe'); },
  lerQr() { abrir('qr'); iniciarLeitorQr(); },
  pararQr() { pararLeitorQr(); U.eq = {}; abrir('chave'); },
  descanso() { fechar(); mostrarDescanso(); },
  zerar() { if (real()) return; S.ofSob = false; S.abertos = []; S.cart = []; S.conta = []; S.chamados = []; S.avaliacoes = []; S.resgates = []; S.nPedido = 0; salvar(); tudo(); desenharModal(); toast('Mesa zerada'); },
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  if (b.id === 'fundo' && e.target !== b) return;
  e.stopPropagation(); A[b.dataset.act] && A[b.dataset.act](b, e);
});
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' && U.modal !== 'enviado') fechar(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') A.fechar();
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.card[role=button]')) { e.preventDefault(); abrirProduto(e.target.dataset.id); }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'nota' && U.sel) U.sel.nota = t.value;
  if (t.id === 'busca') { U.busca = t.value.trim(); desenharLado(); desenharLista(); }
  if (t.id === 'cfgMesa' && !real()) { S.mesa = t.value.replace(/\D/g, '') || '1'; salvar(); desenharLado(); }
});
document.addEventListener('change', e => { const t = e.target; if (t.id === 'cfgSim' || t.id === 'cfgEvento') { if (t.id === 'cfgSim') S.sim = t.value; else S.evento = t.value; salvar(); desenharLado(); desenharLista(); } });

/* ---------- tela de descanso ---------- */
const D = $('#descanso'); let tOcioso, iSlide = 0;
function mostrarDescanso() { fechar(); U.cartOpen = false; desenharCarrinho(); U.cat = catInicial(); U.busca = ''; $('#busca').value = ''; desenharLado(); desenharLista(); D.hidden = false; }
function acordar() { clearTimeout(tOcioso); tOcioso = setTimeout(mostrarDescanso, OCIOSO_MS); }
D.addEventListener('click', () => { D.hidden = true; acordar(); });
D.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { D.hidden = true; acordar(); } });
for (const ev of ['pointerdown', 'keydown', 'input']) document.addEventListener(ev, acordar, true);
setInterval(() => { if (D.hidden) return; const s = [...document.querySelectorAll('#slides img')]; s[iSlide].classList.remove('on'); iSlide = (iSlide + 1) % s.length; s[iSlide].classList.add('on'); }, 5000);
setInterval(() => { if (!U.modal && !U.busca) { desenharLado(); desenharLista(); } }, 60000);
setInterval(() => { if (real() && S.abertos.length) atualizarChamados(); }, 30000);   // vira a chave do almoço / happy hour sozinho

/* ---------- início ---------- */
const hot = window.claude && window.claude.hot;
/* Chave pelo link do QR (#chave=TAB-…): só grava se o tablet ainda NÃO tem chave; a chave sai da barra de endereço. */
function chaveDoLink() {
  const k = chaveDoTexto(location.hash); if (!k) return;
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  if (!S.tabletChave) { gravarChave(k); atualizarPrecos(); setTimeout(() => toast('Tablet liberado. Falta o garçom liberar a mesa.'), 300); }
  else if (S.tabletChave !== k) setTimeout(() => toast('Este tablet já tem chave. Pra trocar: Equipe › Chave do tablet.'), 300);
}
window.addEventListener('hashchange', chaveDoLink);
function iniciar(d) {
  carregar(d);
  chaveDoLink();
  if (real() && S.precos) aplicarPrecos(S.precos.mapa);
  tudo(); acordar(); atualizarChamados(); atualizarPrecos();
  if (hot && hot.snapshot) hot.snapshot(() => JSON.parse(JSON.stringify(S)));
}
setInterval(atualizarPrecos, 3 * 3600000);
/* Equipe: toque longo (1 s) no logo — o link "Equipe" só aparece em demonstração. */
{ let tL; const lg = $('#lado .logo'); if (lg) { const solta = () => clearTimeout(tL);
  lg.addEventListener('pointerdown', () => { tL = setTimeout(() => A.teste(), 1000); }); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) lg.addEventListener(ev, solta);
  lg.addEventListener('contextmenu', e => e.preventDefault()); } }
/* Tela sempre acesa e app guardado no aparelho (funciona se o Wi-Fi piscar). Só no site de verdade. */
async function telaAcesa() { try { if ('wakeLock' in navigator && document.visibilityState === 'visible') await navigator.wakeLock.request('screen'); } catch (e) {} }
document.addEventListener('visibilitychange', telaAcesa); document.addEventListener('pointerdown', telaAcesa, {once: true});
if (!LOCAL && 'serviceWorker' in navigator && /casapellegrini\.com\.br$|^localhost$|^127\.0\.0\.1$/.test(location.hostname)) navigator.serviceWorker.register('sw.js').catch(() => {});
if (hot && hot.ready) hot.ready(iniciar); else iniciar(hot && hot.data);
})();
