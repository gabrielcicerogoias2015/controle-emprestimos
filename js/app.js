import { calcular, hojeISO, somarDias, somarMeses, diasEntre, paraCentavos, paraNumero, emAberto } from './calculo.js';
import { abrir, demonstracao, novoId } from './dados.js';

/* ---------- utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
class Cru { constructor(s) { this.s = s; } }
const escapar = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const juntar = v => v instanceof Cru ? v.s : Array.isArray(v) ? v.map(juntar).join('') : v === false ? '' : escapar(v);
// Todo valor interpolado é escapado, menos trechos feitos com o próprio html``.
const html = (p, ...v) => new Cru(p.reduce((s, x, i) => s + juntar(v[i - 1]) + x));
const pintar = (el, cru) => { el.innerHTML = cru.s; };

const fmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const R$ = c => fmt.format(c / 100);
const paraCampo = c => c ? (c / 100).toFixed(2).replace('.', ',') : '';
const data = iso => iso.split('-').reverse().join('/');
const diaMes = iso => data(iso).slice(0, 5);
const taxaTxt = n => String(n).replace('.', ',') + '%';
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const mesTxt = m => `${MESES[m.slice(5) - 1]}/${m.slice(2, 4)}`;
const soma = (l, f) => l.reduce((s, x) => s + f(x), 0);
const semAcento = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

const desenho = {
  inicio: 'M3 11 12 4l9 7M5 10v10h14V10', clientes: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c0-4 3.5-6 8-6s8 2 8 6',
  emprestimos: 'M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6.5 12h.01M17.5 12h.01', relatorios: 'M5 20v-7M12 20V5M19 20v-10',
  mais: 'M12 5v14M5 12h14', voltar: 'M15 5l-7 7 7 7', conversa: 'M4 20l1.5-4.5A8 8 0 1 1 8.7 18.6L4 20Z', fechar: 'M6 6l12 12M18 6 6 18',
};
const icone = n => new Cru(`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${desenho[n]}"/></svg>`);

let tempoAviso;
function avisar(texto, erro) {
  const el = $('#aviso'); el.textContent = texto; el.className = erro ? 'visivel erro' : 'visivel';
  clearTimeout(tempoAviso); tempoAviso = setTimeout(() => { el.className = ''; }, erro ? 7000 : 3000);
}

/* ---------- estado ---------- */
let loja, usuario = null, base = null, busca = '', filtro = 'abertos';
const cliente = id => base.clientes.find(c => c.id === id);
const pagamentosDe = id => base.pagamentos.filter(p => p.emprestimoId === id);
const conta = e => ({ e, c: cliente(e.clienteId) || { nome: 'Cliente removido' }, r: calcular(e, pagamentosDe(e.id), hojeISO()) });
const contas = () => base.emprestimos.map(conta);

// Sem internet a gravação fica na fila do aparelho, por isso a tela não espera a resposta.
const gravar = (promessa, ok) => { avisar(ok); promessa.catch(falhou); };
function falhou(e) {
  console.error(e);
  avisar(e.code === 'permission-denied' ? 'O banco recusou o acesso. Confira as regras de segurança do Firebase.' : 'Não foi possível salvar. Confira a internet e tente de novo.', true);
}

/* ---------- WhatsApp ---------- */
function linkZap(c, r) {
  let n = (c.telefone || '').replace(/\D/g, '').replace(/^0+/, '');
  if (n.length === 10 || n.length === 11) n = '55' + n;
  if (n.length < 12 || !r?.proximo) return null;
  const ola = `Olá, ${c.nome.split(' ')[0]}! Tudo bem? `, valor = R$(r.valorVencido || r.proximo.valor);
  const venc = diaMes((r.vencidas[0] || r.proximo).venc);
  const texto = r.status === 'atrasado' ? `Passando para lembrar do pagamento de ${valor}, em aberto desde ${venc}. Consegue me dar um retorno?`
    : r.status === 'hoje' ? `Passando para lembrar que o pagamento de ${valor} vence hoje.`
      : `Passando para lembrar que o pagamento de ${valor} vence em ${venc}.`;
  return `https://wa.me/${n}?text=${encodeURIComponent(ola + texto)}`;
}
const botaoZap = (c, r, largo) => {
  const l = linkZap(c, r);
  return l ? html`<a class="${largo ? 'botao' : 'redondo'}" href="${l}" target="_blank" rel="noopener" aria-label="Cobrar ${c.nome} no WhatsApp">${icone('conversa')}${largo ? 'Cobrar no WhatsApp' : ''}</a>` : '';
};

/* ---------- pedaços de tela ---------- */
const situacao = r => {
  if (r.status === 'quitado') return html`<span class="selo quitado">Quitado</span>`;
  if (r.status === 'atrasado') return html`<span class="selo atrasado">Atrasado ${plural(r.diasAtraso, 'dia', 'dias')}</span>`;
  if (r.status === 'hoje') return html`<span class="selo hoje">Vence hoje</span>`;
  return html`<span class="selo">Vence ${diaMes(r.proximo.venc)}</span>`;
};
const resumoTipo = e => e.tipo === 'mensal' ? `${taxaTxt(e.taxa)} ao mês` : `${e.parcelas}x, juros de ${taxaTxt(e.taxa)}`;
const linhaConta = ({ e, c, r }, semNome) => html`<li class="linha">
  <a href="#/emprestimo/${e.id}">
    <span class="nome">${semNome ? R$(e.valor) + ' em ' + data(e.data) : c.nome}</span>
    <span class="valor">${R$(r.status === 'quitado' ? e.valor : r.valorVencido || r.proximo.valor)}</span>
    <span class="detalhe">${situacao(r)}<span>${resumoTipo(e)}</span></span>
  </a>${botaoZap(c, r)}</li>`;
const vazio = (t, acao, rotulo) => html`<div class="vazio"><p>${t}</p>${acao && html`<button class="botao principal" data-acao="${acao}">${rotulo}</button>`}</div>`;
const titulo = (t, volta, ...acoes) => html`<header class="topo">${volta ? html`<a class="redondo" href="${volta}" aria-label="Voltar">${icone('voltar')}</a>` : ''}<h1>${t}</h1><div class="acoes">${acoes}</div></header>`;
const numero = (rotulo, valor, nota) => html`<div class="numero"><dt>${rotulo}</dt><dd>${valor}</dd>${nota ? html`<small>${nota}</small>` : ''}</div>`;

/* ---------- lucro por mês ---------- */
function meses(todas) {
  const m = {};
  for (const { e, r } of todas) for (const p of pagamentosDe(e.id)) {
    const x = r.recibos[p.id]; if (!x) continue;
    const l = m[p.data.slice(0, 7)] ||= { lucro: 0, recebido: 0 };
    l.lucro += x.juros + x.multa - x.perda; l.recebido += x.juros + x.multa + x.principal;
  }
  return m;
}

/* ---------- telas ---------- */
function telaInicio() {
  const t = contas(), abertas = t.filter(x => x.r.status !== 'quitado'), h = hojeISO(), limite = somarDias(h, 7);
  if (!base.emprestimos.length) return html`${titulo('Início')}${vazio('Nenhum empréstimo ainda. Registre o primeiro para acompanhar vencimentos e lucro.', 'novo-emprestimo', 'Registrar empréstimo')}`;
  const por = (a, b) => a.r.proximo.venc.localeCompare(b.r.proximo.venc);
  const atrasados = abertas.filter(x => x.r.status === 'atrasado').sort((a, b) => b.r.diasAtraso - a.r.diasAtraso);
  const hoje = abertas.filter(x => x.r.status === 'hoje').sort(por);
  const semana = abertas.filter(x => x.r.status === 'emdia' && x.r.proximo.venc <= limite).sort(por);
  const mes = meses(t)[h.slice(0, 7)]?.lucro || 0;
  const bloco = (nome, l, classe) => l.length ? html`<section class="${classe}"><h2>${nome}<span>${R$(soma(l, x => x.r.valorVencido || x.r.proximo.valor))}</span></h2><ul class="lista">${l.map(x => linhaConta(x))}</ul></section>` : '';
  return html`${titulo('Início')}
  <section class="destaque">
    <p>Dinheiro na rua</p><strong>${R$(soma(abertas, x => x.r.saldo))}</strong>
    <p>com ${plural(new Set(abertas.map(x => x.e.clienteId)).size, 'pessoa', 'pessoas')}</p>
  </section>
  <dl class="numeros">
    ${numero('Lucro deste mês', R$(mes))}${numero('Lucro total', R$(soma(t, x => x.r.lucro)))}
    ${numero('Juros a receber', R$(soma(abertas, x => x.r.jurosAberto + x.r.multaAberta)))}${numero('Em atraso', R$(soma(atrasados, x => x.r.valorVencido)), atrasados.length ? plural(atrasados.length, 'empréstimo', 'empréstimos') : '')}
  </dl>
  <div class="colunas">${bloco('Atrasados', atrasados, 'urgente')}${bloco('Vencem hoje', hoje, '')}${bloco('Próximos 7 dias', semana, '')}
  ${!atrasados.length && !hoje.length && !semana.length && html`<p class="calmo">Ninguém atrasado e nada vencendo nos próximos 7 dias.</p>`}</div>`;
}

function telaClientes() {
  const t = contas(), q = semAcento(busca);
  const l = base.clientes.filter(c => semAcento(c.nome).includes(q)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return html`${titulo('Clientes', null, html`<button class="botao" data-acao="novo-cliente">Novo cliente</button>`)}
  ${base.clientes.length ? html`<input type="search" id="busca" value="${busca}" placeholder="Procurar pelo nome" aria-label="Procurar cliente">` : ''}
  ${l.length ? html`<ul class="lista grade">${l.map(c => {
    const s = t.filter(x => x.e.clienteId === c.id && x.r.status !== 'quitado'), atraso = s.some(x => x.r.status === 'atrasado');
    return html`<li class="linha"><a href="#/cliente/${c.id}"><span class="nome">${c.nome}</span><span class="valor">${s.length ? R$(soma(s, x => x.r.saldo)) : ''}</span>
      <span class="detalhe">${atraso ? html`<span class="selo atrasado">Atrasado</span>` : ''}<span>${s.length ? plural(s.length, 'empréstimo aberto', 'empréstimos abertos') : 'Nada em aberto'}</span></span></a></li>`;
  })}</ul>` : base.clientes.length ? html`<p class="calmo">Nenhum cliente com esse nome.</p>` : vazio('Nenhum cliente cadastrado.', 'novo-cliente', 'Cadastrar cliente')}`;
}

function telaCliente(id) {
  const c = cliente(id); if (!c) return naoAchou('#/clientes');
  const t = contas().filter(x => x.e.clienteId === id).sort((a, b) => b.e.data.localeCompare(a.e.data));
  return html`${titulo(c.nome, '#/clientes', html`<button class="botao" data-acao="editar-cliente" data-id="${id}">Editar</button>`)}
  ${c.telefone ? html`<p><a href="tel:${c.telefone.replace(/[^\d+]/g, '')}">${c.telefone}</a></p>` : ''}${c.obs ? html`<p class="obs">${c.obs}</p>` : ''}
  <dl class="numeros">${numero('Deve do emprestado', R$(soma(t, x => x.r.saldo)))}${numero('Lucro com este cliente', R$(soma(t, x => x.r.lucro)))}</dl>
  <section><h2>Empréstimos</h2>${t.length ? html`<ul class="lista">${t.map(x => linhaConta(x, true))}</ul>` : html`<p class="calmo">Nenhum empréstimo para este cliente.</p>`}
  <button class="botao principal" data-acao="novo-emprestimo" data-cliente="${id}">Novo empréstimo</button></section>`;
}

const FILTROS = { abertos: 'Abertos', atrasados: 'Atrasados', quitados: 'Quitados' };
function telaEmprestimos() {
  const l = contas().filter(({ r }) => filtro === 'quitados' ? r.status === 'quitado' : filtro === 'atrasados' ? r.status === 'atrasado' : r.status !== 'quitado')
    .sort((a, b) => (a.r.proximo?.venc || '').localeCompare(b.r.proximo?.venc || ''));
  return html`${titulo('Empréstimos', null, html`<button class="botao" data-acao="novo-emprestimo">Novo empréstimo</button>`)}
  <div class="filtros" role="group" aria-label="Filtrar">${Object.entries(FILTROS).map(([k, v]) => html`<button data-filtro="${k}" aria-pressed="${k === filtro}">${v}</button>`)}</div>
  ${l.length ? html`<ul class="lista grade">${l.map(x => linhaConta(x))}</ul>` : html`<p class="calmo">Nenhum empréstimo ${filtro === 'abertos' ? 'em aberto' : filtro === 'atrasados' ? 'atrasado' : 'quitado'}.</p>`}`;
}

function telaEmprestimo(id) {
  const e = base.emprestimos.find(x => x.id === id); if (!e) return naoAchou('#/emprestimos');
  const { c, r } = conta(e), h = hojeISO();
  const ps = pagamentosDe(id).sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm - a.criadoEm);
  const estado = k => !emAberto(k) ? 'Pago' : k.venc < h ? 'Atrasado' : k.venc === h ? 'Hoje' : 'A vencer';
  return html`${titulo(c.nome, '#/emprestimos', html`<button class="botao" data-acao="editar-emprestimo" data-id="${id}">Editar</button>`)}
  <section class="destaque ${r.status}"><p>${r.status === 'quitado' ? 'Empréstimo quitado' : r.status === 'atrasado' ? 'Valor em atraso' : 'Próximo pagamento'}</p>
    <strong>${R$(r.status === 'quitado' ? r.recebido : r.valorVencido || r.proximo.valor)}</strong>
    <p>${r.status === 'quitado' ? 'recebidos no total' : r.status === 'atrasado' ? `desde ${data(r.vencidas[0].venc)} (${plural(r.diasAtraso, 'dia', 'dias')})` : r.status === 'hoje' ? 'vence hoje' : `vence em ${data(r.proximo.venc)}`}</p></section>
  ${r.status !== 'quitado' ? html`<div class="par"><button class="botao principal" data-acao="pagar" data-id="${id}">Registrar pagamento</button>${botaoZap(c, r, true)}</div>` : ''}
  <dl class="numeros">${numero('Emprestado', R$(e.valor), `em ${data(e.data)}`)}${numero('Ainda deve do emprestado', R$(r.saldo))}${numero('Lucro até agora', R$(r.lucro))}
  ${numero(r.status === 'quitado' ? 'Juros' : 'Para quitar hoje', r.status === 'quitado' ? resumoTipo(e) : R$(r.quitacao), r.status === 'quitado' ? '' : r.quitacaoComMes !== r.quitacao ? `${R$(r.quitacaoComMes)} com os juros do mês atual` : resumoTipo(e))}</dl>
  ${e.obs ? html`<p class="obs">${e.obs}</p>` : ''}
  <div class="colunas">
  <section><h2>${e.tipo === 'mensal' ? 'Juros de cada mês' : 'Parcelas'}</h2><div class="rolar"><table><thead><tr><th>Vencimento</th><th class="n">Valor</th><th class="n">Falta</th><th>Situação</th></tr></thead><tbody>
  ${(e.tipo === 'mensal' ? r.cobrancas.toReversed() : r.cobrancas).map(k => html`<tr><td>${data(k.venc)}</td><td class="n">${R$(k.juros + k.principal + k.multa)}</td><td class="n">${R$(emAberto(k))}</td><td class="s-${estado(k)[0]}">${estado(k)}</td></tr>`)}</tbody></table></div></section>
  <section><h2>Pagamentos recebidos</h2>${ps.length ? html`<ul class="lista">${ps.map(p => {
    const x = r.recibos[p.id] || { juros: 0, multa: 0, principal: 0 };
    return html`<li class="linha pagamento"><div><span class="nome">${data(p.data)}</span><span class="valor">${R$(p.valor)}</span><span class="detalhe"><span>${R$(x.juros + x.multa)} de lucro, ${R$(x.principal)} do emprestado${p.desconto ? `, ${R$(p.desconto)} de desconto` : ''}</span></span></div>
    <button class="redondo" data-acao="apagar-pagamento" data-id="${p.id}" aria-label="Apagar pagamento de ${data(p.data)}">${icone('fechar')}</button></li>`;
  })}</ul>` : html`<p class="calmo">Nenhum pagamento registrado.</p>`}</section></div>`;
}

function telaRelatorios() {
  const t = contas(), m = meses(t), atual = hojeISO().slice(0, 7) + '-01';
  const l = Array.from({ length: 12 }, (_, i) => { const k = somarMeses(atual, i - 11).slice(0, 7); return { k, ...(m[k] || { lucro: 0, recebido: 0 }) }; });
  const max = Math.max(0, ...l.map(x => x.lucro)), min = Math.min(0, ...l.map(x => x.lucro)), faixa = max - min || 1;
  const topo = 24, alt = 150, y = v => topo + (max - v) / faixa * alt, zero = y(0), maior = l.reduce((a, b) => b.lucro > a.lucro ? b : a);
  return html`${titulo('Relatórios')}
  <dl class="numeros">${numero('Total já emprestado', R$(soma(t, x => x.e.valor)))}${numero('Total já recebido', R$(soma(t, x => x.r.recebido)))}${numero('Lucro total', R$(soma(t, x => x.r.lucro)))}${numero('Valor perdoado', R$(soma(t, x => x.r.perda)), 'já descontado do lucro')}</dl>
  <section><h2>Lucro por mês<span>últimos 12 meses</span></h2>
  <figure class="grafico"><svg viewBox="0 0 600 206" role="img" aria-label="Lucro por mês, valores na tabela abaixo"><line x1="0" x2="600" y1="${zero}" y2="${zero}"/>
  ${l.map((x, i) => {
    const a = Math.abs(y(x.lucro) - zero), px = i * 50 + 13, r = Math.min(4, a), s = x.lucro < 0 ? 1 : -1;
    return html`<g data-dica="${mesTxt(x.k)}: ${R$(x.lucro)} de lucro" tabindex="0"><rect class="alvo" x="${i * 50}" y="0" width="50" height="206"/>
    ${a ? html`<path class="${x.lucro < 0 ? 'neg' : ''}" d="M${px} ${zero}v${s * (a - r)}q0 ${s * r} ${r} ${s * r}h${24 - 2 * r}q${r} 0 ${r} ${-s * r}V${zero}z"/>` : ''}
    <text x="${i * 50 + 25}" y="200">${MESES[x.k.slice(5) - 1]}</text>${x === maior && max > 0 ? html`<text class="forte" x="${Math.min(545, Math.max(55, i * 50 + 25))}" y="${y(x.lucro) - 8}">${R$(x.lucro)}</text>` : ''}</g>`;
  })}</svg><figcaption id="dica">Toque em um mês para ver o valor.</figcaption></figure>
  <div class="rolar"><table><thead><tr><th>Mês</th><th class="n">Recebido</th><th class="n">Lucro</th></tr></thead><tbody>${l.toReversed().filter(x => x.recebido || x.lucro).map(x => html`<tr><td>${mesTxt(x.k)}</td><td class="n">${R$(x.recebido)}</td><td class="n">${R$(x.lucro)}</td></tr>`)}</tbody></table></div></section>
  <section><h2>Baixar planilhas</h2><p class="calmo">Abrem no Excel e no Google Planilhas. Baixe de vez em quando para ter uma cópia.</p>
  <div class="par"><button class="botao" data-acao="csv-emprestimos">Empréstimos</button><button class="botao" data-acao="csv-pagamentos">Pagamentos</button></div></section>
  <section class="rodape"><p>${usuario.email}</p><button class="botao" data-acao="sair">${demonstracao ? 'Restaurar exemplos' : 'Sair da conta'}</button></section>`;
}
const naoAchou = volta => html`${titulo('Não encontrado', volta)}<p class="calmo">Este registro foi apagado ou não existe.</p>`;

function telaLogin() {
  return html`<main class="login"><img src="icones/icone-192.png" alt="" width="64" height="64"><h1>Controle de Empréstimos</h1>
  <form id="login"><label>E-mail<input name="email" type="email" autocomplete="username" required></label><label>Senha<input name="senha" type="password" autocomplete="current-password" required></label>
  <p class="erro" role="alert"></p><button class="botao principal">Entrar</button><button type="button" class="simples" data-acao="esqueci">Esqueci a senha</button></form></main>`;
}

/* ---------- navegação ---------- */
const ABAS = [['', 'Início', 'inicio'], ['clientes', 'Clientes', 'clientes'], ['emprestimos', 'Empréstimos', 'emprestimos'], ['relatorios', 'Relatórios', 'relatorios']];
function mostrar() {
  const app = $('#app');
  if (!usuario) return pintar(app, telaLogin());
  if (!base) return pintar(app, html`<p class="carregando">Carregando seus dados…</p>`);
  const [rota = '', id] = location.hash.replace(/^#\/?/, '').split('/');
  const aba = { cliente: 'clientes', emprestimo: 'emprestimos' }[rota] || rota;
  const tela = ({ clientes: telaClientes, cliente: telaCliente, emprestimos: telaEmprestimos, emprestimo: telaEmprestimo, relatorios: telaRelatorios }[rota] || telaInicio)(id);
  const link = ([r, n, i]) => html`<a href="#/${r}" ${aba === r ? new Cru('aria-current="page"') : ''}>${icone(i)}<span>${n}</span></a>`;
  pintar(app, html`<nav>${ABAS.slice(0, 2).map(link)}<button class="mais" data-acao="novo-emprestimo" aria-label="Novo empréstimo">${icone('mais')}<span>Novo empréstimo</span></button>${ABAS.slice(2).map(link)}</nav>
  <main>${demonstracao && html`<p class="demo">Demonstração com pessoas fictícias. Não use para valer: os dados ficam só neste aparelho.</p>`}${tela}</main>`);
}

/* ---------- formulários ---------- */
const janela = $('#janela');
function abrirJanela(nome, corpo, { rotulo = 'Salvar', perigo, aoMudar, aoSalvar }) {
  pintar(janela, html`<form novalidate><header><h2 id="janela-titulo">${nome}</h2><button type="button" class="redondo" data-fechar aria-label="Fechar">${icone('fechar')}</button></header>
  <div class="corpo">${corpo}<p class="erro" role="alert"></p></div><footer>${perigo ? html`<button type="button" class="botao perigo" data-perigo>${perigo.rotulo}</button>` : ''}<button class="botao principal">${rotulo}</button></footer></form>`);
  const f = $('form', janela), erro = t => { $('.erro', f).textContent = t; };
  $('[data-fechar]', f).onclick = () => janela.close();
  if (perigo) $('[data-perigo]', f).onclick = perigo.acao;
  f.oninput = ev => { erro(''); aoMudar?.(f, ev.target); };
  f.onsubmit = ev => { ev.preventDefault(); const e = aoSalvar(f.elements); if (e) erro(e); else janela.close(); };
  if (!janela.open) janela.showModal();
  aoMudar?.(f);
}
janela.addEventListener('click', e => { if (e.target === janela) janela.close(); });
const confirmar = (nome, texto, rotulo, acao) => abrirJanela(nome, html`<p>${texto}</p>`, { rotulo, aoSalvar: () => { acao(); } });

function formCliente(c, depois) {
  abrirJanela(c ? 'Editar cliente' : 'Novo cliente', html`
  <label>Nome<input name="nome" value="${c?.nome}" autocomplete="off" maxlength="120"></label>
  <label>WhatsApp com DDD<input name="telefone" type="tel" inputmode="tel" value="${c?.telefone}" placeholder="(11) 90000-0000" maxlength="30"></label>
  <label>Observações<textarea name="obs" rows="3" maxlength="2000">${c?.obs}</textarea></label>`, {
    perigo: c && { rotulo: 'Apagar', acao: () => {
      if (base.emprestimos.some(e => e.clienteId === c.id)) return $('.erro', janela).textContent = 'Este cliente tem empréstimos. Apague os empréstimos antes.';
      confirmar('Apagar cliente', `Apagar ${c.nome}? Não dá para desfazer.`, 'Apagar cliente', () => { gravar(loja.apagar([{ col: 'clientes', id: c.id }]), 'Cliente apagado'); location.hash = '#/clientes'; });
    } },
    aoSalvar: el => {
      const nome = el.nome.value.trim(), telefone = el.telefone.value.trim(), dig = telefone.replace(/\D/g, '');
      if (!nome) return 'Digite o nome.';
      if (telefone && dig.length < 10) return 'Digite o WhatsApp com DDD ou deixe em branco.';
      const novo = { ...(c || { id: novoId(), criadoEm: Date.now() }), nome, telefone, obs: el.obs.value.trim() };
      gravar(loja.salvar('clientes', novo), 'Cliente salvo');
      if (depois) setTimeout(() => depois(novo)); else if (!c) location.hash = '#/cliente/' + novo.id;
    },
  });
}

function formEmprestimo(e, clienteId) {
  if (!base.clientes.length) return formCliente(null, c => formEmprestimo(null, c.id));
  const h = hojeISO(), v = e || { tipo: 'mensal', clienteId, data: h, vencimento: somarMeses(h, 1), parcelas: 5 };
  let mexeuVenc = !!e;
  const ler = el => ({ ...(e || { id: novoId(), criadoEm: Date.now() }), clienteId: el.clienteId.value, tipo: el.tipo.value, valor: paraCentavos(el.valor.value), taxa: paraNumero(el.taxa.value),
    parcelas: el.tipo.value === 'parcelado' ? Number(el.parcelas.value) : null, data: el.data.value, vencimento: el.vencimento.value, multa: el.multa.value.trim() ? paraNumero(el.multa.value) : 0, obs: el.obs.value.trim() });
  const problema = x => {
    if (!x.clienteId) return 'Escolha o cliente.';
    if (!x.valor) return 'Digite o valor emprestado.';
    if (x.valor > 1e11) return 'Valor alto demais. Confira os zeros.';
    if (x.taxa === null || x.taxa > 1000) return 'Digite os juros em %.';
    if (x.tipo === 'parcelado' && !(Number.isInteger(x.parcelas) && x.parcelas >= 1 && x.parcelas <= 360)) return 'Digite de 1 a 360 parcelas.';
    if (!x.data || !x.vencimento) return 'Preencha as datas.';
    if (x.data > h) return 'A data do empréstimo não pode ser no futuro.';
    if (x.data < '2000-01-01') return 'Confira o ano da data do empréstimo.';
    if (x.vencimento < x.data) return 'O vencimento precisa ser depois do empréstimo.';
    if (x.multa === null || x.multa > 100) return 'A multa deve ser de 0 a 100%.';
    const ps = e ? pagamentosDe(e.id) : [];
    if (ps.some(p => p.data < x.data)) return 'Já existe pagamento antes dessa data de empréstimo.';
    if (Object.values(calcular(x, ps, h).recibos).some(r => r.sobra)) return 'Com esses valores, os pagamentos já registrados passariam da dívida.';
  };
  abrirJanela(e ? 'Editar empréstimo' : 'Novo empréstimo', html`
  <div class="com-botao"><label>Cliente<select name="clienteId"><option value="">Escolha</option>${base.clientes.toSorted((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(c => html`<option value="${c.id}" ${c.id === v.clienteId ? new Cru('selected') : ''}>${c.nome}</option>`)}</select></label>${e ? '' : html`<button type="button" class="botao" id="outro">Novo</button>`}</div>
  <fieldset class="opcoes"><legend>Forma de cobrança</legend>${[['mensal', 'Juros por mês', 'Paga os juros e continua devendo'], ['parcelado', 'Parcelado', 'Parcelas fixas até acabar']].map(([k, n, d]) => html`<label><input type="radio" name="tipo" value="${k}" ${k === v.tipo ? new Cru('checked') : ''}><span><b>${n}</b>${d}</span></label>`)}</fieldset>
  <div class="dupla"><label>Valor emprestado (R$)<input name="valor" inputmode="decimal" autocomplete="off" value="${paraCampo(v.valor)}" placeholder="1.000,00"></label>
  <label><span id="r-taxa"></span><input name="taxa" inputmode="decimal" autocomplete="off" value="${v.taxa === undefined ? '' : String(v.taxa).replace('.', ',')}"></label></div>
  <label id="l-parc">Número de parcelas<input name="parcelas" type="number" inputmode="numeric" min="1" max="360" value="${v.parcelas || 5}"></label>
  <div class="dupla"><label>Data do empréstimo<input name="data" type="date" max="${h}" value="${v.data}"></label><label>Primeiro vencimento<input name="vencimento" type="date" value="${v.vencimento}"></label></div>
  <p class="previa" aria-live="polite"></p>
  <details ${v.multa || v.obs ? new Cru('open') : ''}><summary>Multa e observações</summary><label>Multa por atraso (%), uma vez por cobrança<input name="multa" inputmode="decimal" value="${v.multa ? String(v.multa).replace('.', ',') : ''}" placeholder="0"></label><label>Observações<textarea name="obs" rows="2" maxlength="2000">${v.obs}</textarea></label></details>`, {
    perigo: e && { rotulo: 'Apagar', acao: () => confirmar('Apagar empréstimo', 'Apagar este empréstimo e todos os pagamentos dele? O lucro registrado aqui também some. Não dá para desfazer.', 'Apagar tudo', () => {
      gravar(loja.apagar([{ col: 'emprestimos', id: e.id }, ...pagamentosDe(e.id).map(p => ({ col: 'pagamentos', id: p.id }))]), 'Empréstimo apagado'); location.hash = '#/emprestimos';
    }) },
    aoMudar: (f, alvo) => {
      const el = f.elements;
      if (alvo === el.vencimento) mexeuVenc = true;
      if (alvo === el.data && el.data.value && !mexeuVenc) el.vencimento.value = somarMeses(el.data.value, 1);
      const x = ler(el), m = x.tipo === 'mensal';
      $('#r-taxa', f).textContent = m ? 'Juros por mês (%)' : 'Juros sobre o total (%)';
      $('#l-parc', f).hidden = m;
      let t = '';
      if (x.valor && x.taxa !== null && x.vencimento) {
        if (m) t = `Paga ${R$(Math.round(x.valor * x.taxa / 100))} de juros por mês e continua devendo ${R$(x.valor)}.`;
        else if (x.parcelas >= 1 && x.parcelas <= 360) { const r = calcular(x, [], x.data), c = r.cobrancas[0]; t = `${x.parcelas}x de ${R$(c.juros + c.principal)}. Total de ${R$(r.quitacao)}, com ${R$(r.quitacao - x.valor)} de lucro.`; }
      }
      $('.previa', f).textContent = t;
    },
    aoSalvar: el => {
      const x = ler(el), p = problema(x); if (p) return p;
      gravar(loja.salvar('emprestimos', x), 'Empréstimo salvo'); location.hash = '#/emprestimo/' + x.id;
    },
  });
  const outro = $('#outro', janela);
  if (outro) outro.onclick = () => formCliente(null, c => formEmprestimo(null, c.id));
}

function formPagamento(id) {
  const e = base.emprestimos.find(x => x.id === id), h = hojeISO(), ps = pagamentosDe(id), pid = novoId();
  const noDia = d => calcular(e, ps.filter(p => p.data <= d), d);
  const ler = el => ({ id: pid, emprestimoId: id, data: el.data.value, valor: el.valor.value.trim() ? paraCentavos(el.valor.value) : 0, desconto: el.desconto.value.trim() ? paraCentavos(el.desconto.value) : 0, incluirMes: el.incluirMes.checked, criadoEm: Date.now() });
  const dataOk = d => d && d >= e.data && d <= h;
  const testar = p => calcular(e, [...ps, p], h);
  abrirJanela('Registrar pagamento', html`
  <label>Data do pagamento<input name="data" type="date" min="${e.data}" max="${h}" value="${h}"></label>
  <div class="atalhos"></div>
  <label>Valor recebido (R$)<input name="valor" inputmode="decimal" autocomplete="off"></label>
  <label class="marcar"><input type="checkbox" name="incluirMes"><span>Cobrar também os juros do mês em andamento</span></label>
  <p class="previa" aria-live="polite"></p>
  <details><summary>Dar desconto</summary><label>Valor perdoado (R$)<input name="desconto" inputmode="decimal" autocomplete="off" placeholder="0,00"></label><p class="calmo">Sai primeiro da multa, depois dos juros e por último do valor emprestado.</p></details>`, {
    rotulo: 'Registrar',
    aoMudar: (f, alvo) => {
      const el = f.elements, p = ler(el);
      if (!dataOk(p.data)) { $('.previa', f).textContent = ''; $('.atalhos', f).textContent = ''; return; }
      const r = noDia(p.data), temMes = e.tipo === 'mensal' && r.vencidas.length > 0;
      el.incluirMes.closest('label').hidden = !temMes;
      if (!alvo || alvo === el.data || alvo === el.incluirMes) {
        const quitar = temMes && !p.incluirMes ? r.quitacao : r.quitacaoComMes;
        const op = r.abertas.length ? [[r.vencidas.length ? 'Atrasado' : e.tipo === 'mensal' ? 'Só os juros' : 'Parcela', r.valorVencido || r.proximo.valor]] : [];
        if (r.status !== 'quitado') op.push(['Quitar tudo', quitar]);
        pintar($('.atalhos', f), html`${op.map(([n, c]) => html`<button type="button" data-valor="${paraCampo(c)}"><b>${n}</b>${R$(c)}</button>`)}`);
        f.querySelectorAll('[data-valor]').forEach(b => { b.onclick = () => { el.valor.value = b.dataset.valor; el.valor.dispatchEvent(new Event('input', { bubbles: true })); }; });
      }
      let t = '';
      if (p.valor || p.desconto) {
        const n = testar(p), x = n.recibos[pid];
        t = Object.values(n.recibos).some(q => q.sobra) ? 'Esse valor passa do que a pessoa deve.' : `${R$(x.juros + x.multa)} de lucro e ${R$(x.principal)} do emprestado. ${n.status === 'quitado' ? 'O empréstimo fica quitado.' : `Ainda deve ${R$(n.saldo)} do emprestado.`}`;
      }
      $('.previa', f).textContent = t;
    },
    aoSalvar: el => {
      const p = ler(el);
      if (p.valor === null || p.desconto === null) return 'Confira os valores digitados.';
      if (!p.valor && !p.desconto) return 'Digite o valor recebido.';
      if (!dataOk(p.data)) return 'A data deve ficar entre o dia do empréstimo e hoje.';
      if (Object.values(testar(p).recibos).some(x => x.sobra)) return 'Esse valor passa do que a pessoa deve. Use "Quitar tudo" para o valor certo.';
      gravar(loja.salvar('pagamentos', p), 'Pagamento registrado');
    },
  });
}

/* ---------- planilhas ---------- */
function baixar(nome, linhas) {
  // Texto que começa com = + - @ viraria fórmula ao abrir a planilha.
  const cel = v => { let s = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const url = URL.createObjectURL(new Blob(['\ufeff' + linhas.map(l => l.map(cel).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `${nome}-${hojeISO()}.csv` });
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 1e4);
}
const dec = c => ({ toString: () => (c / 100).toFixed(2).replace('.', ',') });
const STATUS = { quitado: 'Quitado', atrasado: 'Atrasado', hoje: 'Vence hoje', emdia: 'Em dia' };

/* ---------- ações ---------- */
const acoes = {
  'novo-cliente': () => formCliente(),
  'editar-cliente': d => formCliente(cliente(d.id)),
  'novo-emprestimo': d => formEmprestimo(null, d.cliente),
  'editar-emprestimo': d => formEmprestimo(base.emprestimos.find(e => e.id === d.id)),
  pagar: d => formPagamento(d.id),
  'apagar-pagamento': d => {
    const p = base.pagamentos.find(x => x.id === d.id);
    confirmar('Apagar pagamento', `Apagar o pagamento de ${R$(p.valor)} do dia ${data(p.data)}? A dívida será recalculada.`, 'Apagar pagamento', () => gravar(loja.apagar([{ col: 'pagamentos', id: d.id }]), 'Pagamento apagado'));
  },
  'csv-emprestimos': () => baixar('emprestimos', [['Cliente', 'Telefone', 'Tipo', 'Data', 'Emprestado', 'Juros %', 'Parcelas', 'Situação', 'Próximo vencimento', 'Deve do emprestado', 'Juros e multa em aberto', 'Lucro', 'Observações'],
    ...contas().map(({ e, c, r }) => [c.nome, c.telefone, e.tipo === 'mensal' ? 'Juros por mês' : 'Parcelado', data(e.data), dec(e.valor), { toString: () => String(e.taxa).replace('.', ',') }, e.parcelas, STATUS[r.status], r.proximo ? data(r.proximo.venc) : '', dec(r.saldo), dec(r.jurosAberto + r.multaAberta), dec(r.lucro), e.obs])]),
  'csv-pagamentos': () => baixar('pagamentos', [['Data', 'Cliente', 'Recebido', 'Juros', 'Multa', 'Do emprestado', 'Desconto'],
    ...contas().flatMap(({ e, c, r }) => pagamentosDe(e.id).filter(p => r.recibos[p.id]).map(p => ({ p, l: [data(p.data), c.nome, dec(p.valor), dec(r.recibos[p.id].juros), dec(r.recibos[p.id].multa), dec(r.recibos[p.id].principal), dec(p.desconto || 0)] }))).sort((a, b) => a.p.data.localeCompare(b.p.data)).map(x => x.l)]),
  sair: () => { base = demonstracao ? base : null; loja.sair().catch(falhou); },
  esqueci: async () => {
    const email = $('#login').elements.email.value.trim();
    if (!email) return $('.erro').textContent = 'Digite o e-mail e toque de novo em "Esqueci a senha".';
    try { await loja.esqueci(email); avisar('Se o e-mail tiver conta, chegará uma mensagem para trocar a senha.'); } catch { avisar('Não foi possível enviar agora. Tente de novo.', true); }
  },
};
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-acao]'); if (b) return acoes[b.dataset.acao](b.dataset);
  const f = ev.target.closest('[data-filtro]'); if (f) { filtro = f.dataset.filtro; mostrar(); }
});
const dica = ev => { const g = ev.target.closest?.('[data-dica]'); if (g) $('#dica').textContent = g.dataset.dica; };
for (const t of ['pointerover', 'focusin', 'click']) document.addEventListener(t, dica);
document.addEventListener('input', ev => {
  if (ev.target.id !== 'busca') return;
  busca = ev.target.value; const pos = ev.target.selectionStart; mostrar();
  const n = $('#busca'); n.focus(); n.setSelectionRange(pos, pos);
});
document.addEventListener('submit', async ev => {
  if (ev.target.id !== 'login') return;
  ev.preventDefault();
  const f = ev.target, b = $('.principal', f); b.disabled = true; $('.erro', f).textContent = '';
  try { await loja.entrar(f.elements.email.value.trim(), f.elements.senha.value); } catch (e) {
    $('.erro', f).textContent = e.code === 'auth/network-request-failed' ? 'Sem internet. Tente de novo.' : e.code === 'auth/too-many-requests' ? 'Muitas tentativas. Espere alguns minutos.' : ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'].includes(e.code) ? 'E-mail ou senha incorretos.' : `Não foi possível entrar. Confira a configuração do Firebase (${e.code || e.message}).`;
    b.disabled = false;
  }
});
window.addEventListener('hashchange', () => { mostrar(); scrollTo(0, 0); });
// Ao voltar para o app em outro dia, atrasos e vencimentos são recalculados.
let diaMostrado = hojeISO();
document.addEventListener('visibilitychange', () => { if (!document.hidden && base && diaMostrado !== hojeISO()) { diaMostrado = hojeISO(); mostrar(); } });

try {
  const pronto = abrir({
    aoUsuario: u => { usuario = u; if (!u) base = null; mostrar(); },
    aoDados: d => { base = d; mostrar(); },
    aoErro: falhou,
  });
  loja = await pronto;
} catch (e) {
  console.error(e);
  pintar($('#app'), html`<p class="carregando">Não foi possível abrir. Confira a internet e recarregue a página.</p>`);
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
