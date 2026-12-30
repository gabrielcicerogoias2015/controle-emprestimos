// Guarda os dados. Firebase quando configurado; senão, demonstração no próprio aparelho.
import { firebaseConfig } from './config.js';
import { hojeISO, somarDias, somarMeses } from './calculo.js';

export const COLECOES = ['clientes', 'emprestimos', 'pagamentos'];
export const demonstracao = !firebaseConfig;
export const novoId = () => crypto.randomUUID();

export const abrir = opcoes => (demonstracao ? abrirDemo : abrirFirebase)(opcoes);

function abrirDemo({ aoUsuario, aoDados }) {
  const CHAVE = 'emprestimos-demo';
  let base = null;
  try { base = JSON.parse(localStorage.getItem(CHAVE)); } catch { /* dados corrompidos: recomeça */ }
  base ||= exemplos();
  const gravar = () => { localStorage.setItem(CHAVE, JSON.stringify(base)); avisar(); };
  const avisar = () => aoDados(structuredClone(base));
  aoUsuario({ email: 'Demonstração' });
  avisar();
  return {
    salvar: async (col, obj) => { base[col] = [...base[col].filter(x => x.id !== obj.id), obj]; gravar(); },
    apagar: async itens => { for (const { col, id } of itens) base[col] = base[col].filter(x => x.id !== id); gravar(); },
    sair: async () => { base = exemplos(); gravar(); },
  };
}

async function abrirFirebase({ aoUsuario, aoDados, aoErro }) {
  const cdn = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-';
  const [A, U, F] = await Promise.all(['app', 'auth', 'firestore'].map(m => import(`${cdn}${m}.js`)));
  const app = A.initializeApp(firebaseConfig);
  const auth = U.initializeAuth(app, { persistence: [U.indexedDBLocalPersistence, U.browserLocalPersistence] });
  const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  let uid = null, parar = [];
  const ref = (col, id) => F.doc(db, 'users', uid, col, id);

  U.onAuthStateChanged(auth, u => {
    parar.forEach(f => f()); parar = [];
    uid = u?.uid ?? null;
    aoUsuario(u && { email: u.email });
    if (!u) return;
    const base = {};
    parar = COLECOES.map(col => F.onSnapshot(F.collection(db, 'users', uid, col), s => {
      base[col] = s.docs.map(d => ({ ...d.data(), id: d.id }));
      if (COLECOES.every(c => base[c])) aoDados({ ...base });
    }, aoErro));
  });
  return {
    salvar: (col, obj) => F.setDoc(ref(col, obj.id), obj),
    apagar: itens => { const b = F.writeBatch(db); itens.forEach(i => b.delete(ref(i.col, i.id))); return b.commit(); },
    entrar: (email, senha) => U.signInWithEmailAndPassword(auth, email, senha),
    esqueci: email => U.sendPasswordResetEmail(auth, email),
    sair: () => U.signOut(auth),
  };
}

function exemplos() {
  const h = hojeISO(), c = (id, nome) => ({ id, nome, telefone: '', obs: 'Pessoa fictícia, só para demonstração', criadoEm: 1 });
  const e = (id, clienteId, x) => ({ id, clienteId, multa: 0, obs: '', criadoEm: 1, ...x });
  const p = (id, emprestimoId, data, valor) => ({ id, emprestimoId, data, valor, desconto: 0, incluirMes: false, criadoEm: 1 });
  const v1 = somarDias(h, -4), v2 = h, v3 = somarDias(h, 5), v4 = somarDias(h, 18);
  return {
    clientes: [c('c1', 'Ana Exemplo'), c('c2', 'Bruno Exemplo'), c('c3', 'Carla Exemplo'), c('c4', 'Davi Exemplo')],
    emprestimos: [
      e('e1', 'c1', { tipo: 'mensal', valor: 200000, taxa: 5, data: somarMeses(v1, -3), vencimento: somarMeses(v1, -2) }),
      e('e2', 'c2', { tipo: 'parcelado', valor: 100000, taxa: 30, parcelas: 5, data: somarMeses(v2, -3), vencimento: somarMeses(v2, -2) }),
      e('e3', 'c3', { tipo: 'mensal', valor: 80000, taxa: 5, data: somarMeses(v3, -1), vencimento: v3 }),
      e('e4', 'c4', { tipo: 'parcelado', valor: 150000, taxa: 20, parcelas: 6, multa: 2, data: somarMeses(v4, -2), vencimento: somarMeses(v4, -1) }),
    ],
    pagamentos: [
      p('p1', 'e1', somarMeses(v1, -2), 10000), p('p2', 'e1', somarMeses(v1, -1), 10000),
      p('p3', 'e2', somarMeses(v2, -2), 26000), p('p4', 'e2', somarMeses(v2, -1), 26000),
      p('p5', 'e4', somarMeses(v4, -1), 30000),
    ],
  };
}
