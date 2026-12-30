// Regras de dinheiro. Tudo em centavos inteiros; datas em 'AAAA-MM-DD'.
const dois = n => String(n).padStart(2, '0');
export const hojeISO = (d = new Date()) => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;

export function somarMeses(iso, n) {
  const [a, m, d] = iso.split('-').map(Number);
  const total = a * 12 + (m - 1) + n, ano = Math.floor(total / 12), mes = total % 12;
  const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  return `${ano}-${dois(mes + 1)}-${dois(Math.min(d, ultimo))}`;
}
export const diasEntre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export const somarDias = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);

export function paraNumero(texto) {
  let s = String(texto ?? '').replace(/[R$%\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return /^\d+(\.\d*)?$|^\.\d+$/.test(s) ? Number(s) : null;
}
export const paraCentavos = texto => { const n = paraNumero(texto); return n === null ? null : Math.round(n * 100); };
const pct = (centavos, taxa) => Math.round(centavos * (taxa || 0) / 100);
const soma = (lista, f) => lista.reduce((s, x) => s + f(x), 0);

const nova = (n, venc, juros, principal) => ({ n, venc, juros, principal, multa: 0, multaAplicada: false, jurosPago: 0, principalPago: 0, multaPaga: 0 });
const falta = (c, campo) => c[campo] - c[campo + 'Pag' + (campo === 'multa' ? 'a' : 'o')];
export const emAberto = c => falta(c, 'multa') + falta(c, 'juros') + falta(c, 'principal');

export function calcular(emp, pagamentos, hoje) {
  const ehMensal = emp.tipo === 'mensal';
  const cobrancas = [], recibos = {};
  let saldo = emp.valor;

  if (!ehMensal) {
    const jurosTotal = pct(emp.valor, emp.taxa), total = emp.valor + jurosTotal, q = emp.parcelas;
    const ate = (v, i) => Math.round(v * i / q);
    for (let i = 0; i < q; i++) {
      const juros = ate(jurosTotal, i + 1) - ate(jurosTotal, i);
      cobrancas.push(nova(i, somarMeses(emp.vencimento, i), juros, ate(total, i + 1) - ate(total, i) - juros));
    }
  }

  const avancar = data => {
    while (ehMensal && saldo > 0 && (!cobrancas.length || cobrancas.at(-1).venc < data))
      cobrancas.push(nova(cobrancas.length, somarMeses(emp.vencimento, cobrancas.length), pct(saldo, emp.taxa), 0));
    for (const c of cobrancas) if (c.venc < data && !c.multaAplicada) {
      c.multaAplicada = true;
      c.multa = pct(emAberto(c), emp.multa);
    }
  };

  const ordenados = pagamentos.filter(p => p.data <= hoje)
    .sort((a, b) => a.data.localeCompare(b.data) || (a.criadoEm || 0) - (b.criadoEm || 0));
  for (const p of ordenados) {
    avancar(p.data);
    const vencidas = cobrancas.filter(c => c.venc < p.data && emAberto(c) > 0);
    const pularMes = ehMensal && vencidas.length > 0 && !p.incluirMes;
    const alvo = pularMes ? vencidas : cobrancas.filter(c => emAberto(c) > 0);
    const r = { multa: 0, juros: 0, principal: 0, perdoado: 0, perda: 0, sobra: 0 };
    let resto;
    const tirar = (c, campo) => {
      const v = Math.min(resto, falta(c, campo));
      c[campo + 'Pag' + (campo === 'multa' ? 'a' : 'o')] += v; resto -= v;
      if (campo === 'principal') saldo -= v;
      return v;
    };
    const tirarSaldo = () => { if (!ehMensal) return 0; const v = Math.min(resto, saldo); saldo -= v; resto -= v; return v; };

    resto = p.desconto || 0; // desconto: primeiro multas, depois juros, por ultimo o emprestado
    for (const campo of ['multa', 'juros']) for (const c of alvo) r.perdoado += tirar(c, campo);
    for (const c of alvo) r.perda += tirar(c, 'principal');
    r.perda += tirarSaldo();
    r.sobra = resto;

    resto = p.valor;
    for (const c of alvo) for (const campo of ['multa', 'juros', 'principal']) r[campo] += tirar(c, campo);
    r.principal += tirarSaldo();
    r.sobra += resto;

    // Quem regulariza um atraso abatendo o saldo paga o mes atual sobre o que restou.
    if (pularMes) for (const c of cobrancas) if (c.venc >= p.data) c.juros = Math.max(c.jurosPago, pct(saldo, emp.taxa));
    recibos[p.id] = r;
  }
  avancar(hoje);

  const abertas = cobrancas.filter(c => emAberto(c) > 0);
  const vencidas = abertas.filter(c => c.venc < hoje);
  const lista = Object.values(recibos);
  const quitado = saldo === 0 && !abertas.length;
  let proximo = null;
  if (abertas.length) proximo = { venc: abertas[0].venc, valor: emAberto(abertas[0]) };
  else if (!quitado) proximo = { venc: somarMeses(emp.vencimento, cobrancas.length), valor: pct(saldo, emp.taxa) };
  const valorVencido = soma(vencidas, emAberto);
  const quitacaoComMes = soma(abertas, c => falta(c, 'multa') + falta(c, 'juros')) + saldo;
  const perda = soma(lista, r => r.perda);
  return {
    cobrancas, abertas, vencidas, recibos, saldo, proximo, valorVencido, perda, quitacaoComMes,
    quitacao: ehMensal && vencidas.length ? valorVencido + saldo : quitacaoComMes,
    jurosAberto: soma(abertas, c => falta(c, 'juros')),
    multaAberta: soma(abertas, c => falta(c, 'multa')),
    lucro: soma(lista, r => r.juros + r.multa) - perda,
    recebido: soma(lista, r => r.juros + r.multa + r.principal),
    diasAtraso: vencidas.length ? diasEntre(vencidas[0].venc, hoje) : 0,
    status: quitado ? 'quitado' : vencidas.length ? 'atrasado' : proximo.venc === hoje ? 'hoje' : 'emdia',
  };
}
