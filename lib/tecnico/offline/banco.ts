/**
 * Banco do APARELHO (IndexedDB) do app do técnico — um por usuário (dois técnicos no mesmo celular
 * não se misturam). Guarda:
 *  - `retratos`: o último retrato de cada atividade (para abrir sem sinal);
 *  - `fila`: as operações (respostas, fotos comprimidas, áudios, adicionais…) até o servidor confirmar;
 *  - `dados`: Meu dia, Agenda, marcas de sincronização e a guarda da câmera rápida (fotos ainda sem equipamento).
 * Nada sai da fila sem confirmação do servidor E um retrato mais novo que já reflita a operação.
 *
 * Aparelho fraco (22/12): a fila e os retratos ficam também na MEMÓRIA, e o IndexedDB só é lido de novo quando algo
 * muda. Antes, cada tela (Meu dia, chegada pelo GPS, próxima parada…) relia tudo a cada mudança e a cada 30 s: com
 * 60 fotos esperando sinal, eram 21 MB lidos a cada 30 s com o app parado e 72 MB de memória ao voltar de uma OS.
 *  - Uma gravação POR ESTE objeto acerta a cópia na hora (a fila sem reler as fotos já guardadas).
 *  - Outro objeto do mesmo banco (outra aba, o aviso do app desligado) grava e avisa pelo BroadcastChannel: aqui a
 *    cópia é descartada e a próxima leitura vai ao IndexedDB.
 *  - Uma leitura que começou antes de uma gravação não vira cópia (ela pode trazer o estado de antes).
 * O que sai daqui é compartilhado entre as telas: quem recebe não altera (nos testes, vem congelado para acusar).
 */
import type { OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

const VERSAO = 1;

const req = <T>(r: IDBRequest<T>) => new Promise<T>((ok, falha) => { r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); });
/**
 * Condições ruins (24/12): a bateria acaba e o celular desliga. Por padrão o navegador diz "gravado" antes de o sistema
 * passar para o disco (pode levar segundos): a foto e a resposta que a tela já mostrava sumiam. O que o TÉCNICO fez
 * espera o disco; a cópia do que está no servidor (retratos, listas) não precisa. O navegador que não conhece a opção a ignora.
 */
const NO_DISCO: IDBTransactionOptions = { durability: "strict" };
const fim = (t: IDBTransaction) => new Promise<void>((ok, falha) => { t.oncomplete = () => ok(); t.onerror = () => falha(t.error); t.onabort = () => falha(t.error); });

/** As chaves de `dados` que são cópia do servidor (ChaveLista do motor, a imagem das conversas, o "saiu do dia" e as respostas da Frivo IA) */
const COPIA_DO_SERVIDOR = /^(meuDia|agenda|catalogo|despesas|perfil|saiuDoDia|conversas|conversa-imagem|perguntas-ia)(:|$)/;

export interface RetratoGuardado { atividadeId: string; retrato: RetratoAtividade; salvoEm: number }

/** Nos testes, o que sai da memória vem congelado: quem tentar alterar quebra (e não suja a cópia das outras telas) */
const CONGELAR = typeof process !== "undefined" && process.env?.NODE_ENV === "test";
function congelar<T>(v: T): T {
  if (!CONGELAR || v === null || typeof v !== "object" || Object.isFrozen(v)) return v;
  for (const k of Object.keys(v as object)) congelar((v as Record<string, unknown>)[k]);
  return Object.freeze(v);
}

export class BancoTecnico {
  /** A fila inteira, em ordem de `seq` (null = ler do IndexedDB) */
  private filaMem: OperacaoFila[] | null = null;
  /** Os retratos já lidos (ausente = ler do IndexedDB; null = não existe) */
  private retratosMem = new Map<string, RetratoGuardado | null>();
  /** `retratosMem` tem TODOS os retratos do banco, menos os de `retratosVelhos` (gravados depois: reler só estes) */
  private retratosTodos = false;
  private retratosVelhos = new Set<string>();
  /** Sobem a cada gravação: a leitura que começou antes não vira cópia */
  private versaoFila = 0;
  private versaoRetratos = 0;
  private canal: BroadcastChannel | null = null;

  private constructor(private db: IDBDatabase, nome = "") {
    if (typeof BroadcastChannel === "function" && nome) {
      try {
        this.canal = new BroadcastChannel(nome);
        this.canal.onmessage = () => this.esquecer();
      } catch { this.canal = null; }
    }
  }

  /** Descarta as cópias da memória (outro objeto gravou no mesmo banco) */
  private esquecer() {
    this.filaMem = null; this.versaoFila += 1;
    this.retratosMem.clear(); this.retratosTodos = false; this.retratosVelhos.clear(); this.versaoRetratos += 1;
  }
  private avisarOutros() {
    try { this.canal?.postMessage(1); } catch { /* canal fechado: sem outra aba a avisar */ }
  }
  /** Mudou a fila: acerta a cópia com `mudar` (ou a descarta, sem cópia) */
  private mudouFila(mudar: (f: OperacaoFila[]) => OperacaoFila[]) {
    this.versaoFila += 1;
    if (this.filaMem) this.filaMem = mudar(this.filaMem);
    this.avisarOutros();
  }

  static async abrir(usuarioId: string, fabrica: IDBFactory = indexedDB): Promise<BancoTecnico> {
    const pedido = fabrica.open(`frivo-tecnico-${usuarioId}`, VERSAO);
    pedido.onupgradeneeded = () => {
      const db = pedido.result;
      if (!db.objectStoreNames.contains("retratos")) db.createObjectStore("retratos", { keyPath: "atividadeId" });
      if (!db.objectStoreNames.contains("fila")) {
        const fila = db.createObjectStore("fila", { keyPath: "seq", autoIncrement: true });
        fila.createIndex("id", "id", { unique: true });
        fila.createIndex("atividadeId", "atividadeId");
      }
      if (!db.objectStoreNames.contains("dados")) db.createObjectStore("dados");
    };
    return new BancoTecnico(await req(pedido), `frivo-tecnico-${usuarioId}`);
  }

  fechar() {
    try { this.canal?.close(); } catch { /* já fechado */ }
    this.canal = null;
    this.db.close();
  }

  /* ── retratos ── */
  async retrato(atividadeId: string): Promise<RetratoGuardado | null> {
    if (this.retratosMem.has(atividadeId)) return this.retratosMem.get(atividadeId) ?? null;
    const versao = this.versaoRetratos;
    const g = congelar((await req(this.db.transaction("retratos").objectStore("retratos").get(atividadeId))) ?? null);
    if (versao === this.versaoRetratos) this.retratosMem.set(atividadeId, g);
    return g;
  }
  async retratos(): Promise<RetratoGuardado[]> {
    if (this.retratosTodos) {
      // Depois de uma sincronização, só o retrato gravado é relido (não os outros 2 MB do dia)
      for (const id of [...this.retratosVelhos]) {
        await this.retrato(id);
        if (this.retratosMem.has(id)) this.retratosVelhos.delete(id);
      }
      if (this.retratosTodos && !this.retratosVelhos.size) return [...this.retratosMem.values()].filter((g): g is RetratoGuardado => !!g);
    }
    const versao = this.versaoRetratos;
    const todos = congelar(await req(this.db.transaction("retratos").objectStore("retratos").getAll()));
    if (versao === this.versaoRetratos) {
      this.retratosMem = new Map(todos.map((g) => [g.atividadeId, g]));
      this.retratosTodos = true;
      this.retratosVelhos.clear();
    }
    return [...todos];
  }
  /** Mudou o retrato desta atividade: a próxima leitura dele vai ao IndexedDB */
  private mudouRetrato(atividadeId: string) {
    this.versaoRetratos += 1;
    this.retratosMem.delete(atividadeId);
    if (this.retratosTodos) this.retratosVelhos.add(atividadeId);
  }
  /**
   * Guarda um retrato novo e, na MESMA transação, tira da fila as operações desta atividade já
   * confirmadas antes de o retrato ser pedido (`pedidoEm`) — elas já estão nele.
   */
  async guardarRetrato(retrato: RetratoAtividade, pedidoEm: number): Promise<void> {
    const t = this.db.transaction(["retratos", "fila"], "readwrite");
    const atividadeId = retrato.execucao.atividade.id;
    t.objectStore("retratos").put({ atividadeId, retrato, salvoEm: Date.now() } satisfies RetratoGuardado);
    const fila = t.objectStore("fila");
    const ops: OperacaoFila[] = await req(fila.index("atividadeId").getAll(atividadeId));
    const saem = new Set<number>();
    for (const op of ops) if (op.estado === "enviada" && (op.enviadaEm ?? Infinity) <= pedidoEm) { fila.delete(op.seq!); saem.add(op.seq!); }
    try { await fim(t); } catch (e) { this.mudouRetrato(atividadeId); this.descartarFila(); throw e; }
    this.mudouRetrato(atividadeId);
    this.mudouFila((f) => (saem.size ? f.filter((o) => !saem.has(o.seq!)) : f));
  }
  async apagarRetrato(atividadeId: string) {
    const t = this.db.transaction("retratos", "readwrite");
    t.objectStore("retratos").delete(atividadeId);
    try { await fim(t); } finally { this.mudouRetrato(atividadeId); this.avisarOutros(); }
  }

  /* ── fila ── */
  async fila(): Promise<OperacaoFila[]> {
    if (this.filaMem) return [...this.filaMem];
    const versao = this.versaoFila;
    const todas = congelar(await req(this.db.transaction("fila").objectStore("fila").getAll()));
    if (versao === this.versaoFila) this.filaMem = todas;
    return [...todas];
  }
  async filaDaAtividade(atividadeId: string): Promise<OperacaoFila[]> {
    if (this.filaMem) return this.filaMem.filter((o) => o.atividadeId === atividadeId);
    // Sem cópia: lê a fila inteira uma vez (as telas pedem a de cada OS do dia, uma atrás da outra)
    return (await this.fila()).filter((o) => o.atividadeId === atividadeId);
  }
  async enfileirar(op: OperacaoFila): Promise<OperacaoFila> {
    const t = this.db.transaction("fila", "readwrite", NO_DISCO);
    const seq = await req(t.objectStore("fila").add(op));
    const gravada = congelar({ ...op, seq: seq as number });
    try { await fim(t); } catch (e) { this.descartarFila(); throw e; }
    this.mudouFila((f) => [...f, gravada]);
    return gravada;
  }
  /** Atualiza várias operações (estado, erro, tentativas) de uma vez. */
  async atualizar(ops: OperacaoFila[]): Promise<void> {
    if (!ops.length) return;
    const t = this.db.transaction("fila", "readwrite");
    for (const op of ops) t.objectStore("fila").put(op);
    try { await fim(t); } catch (e) { this.descartarFila(); throw e; }
    const novas = new Map(ops.map((o) => [o.seq, congelar({ ...o })]));
    // `put` sem seq conhecido (não devia acontecer) cria outra linha: a cópia não sabe a chave, então é descartada
    if (ops.some((o) => o.seq === undefined || !this.filaMem?.some((x) => x.seq === o.seq))) { this.descartarFila(); return; }
    this.mudouFila((f) => f.map((o) => novas.get(o.seq) ?? o));
  }
  /** Tira operações da fila (só por decisão explícita do técnico — "descartar" — ou depois de refletidas). */
  async remover(seqs: number[]): Promise<void> {
    if (!seqs.length) return;
    const t = this.db.transaction("fila", "readwrite");
    for (const s of seqs) t.objectStore("fila").delete(s);
    try { await fim(t); } catch (e) { this.descartarFila(); throw e; }
    const saem = new Set(seqs);
    this.mudouFila((f) => f.filter((o) => !saem.has(o.seq!)));
  }
  /** A gravação falhou no meio (ou não dá para acertar a cópia): a próxima leitura vai ao IndexedDB */
  private descartarFila() {
    this.versaoFila += 1;
    this.filaMem = null;
    this.avisarOutros();
  }

  /** Tira da fila as operações de um grupo SEM retrato (ex.: despesa fora de OS) já confirmadas até `ate`. */
  async limparEnviadas(atividadeId: string, ate: number, tipo?: OperacaoFila["tipo"]): Promise<void> {
    const t = this.db.transaction("fila", "readwrite");
    const fila = t.objectStore("fila");
    const ops: OperacaoFila[] = await req(fila.index("atividadeId").getAll(atividadeId));
    const saem = new Set<number>();
    for (const op of ops) if (op.estado === "enviada" && (op.enviadaEm ?? Infinity) <= ate && (!tipo || op.tipo === tipo)) { fila.delete(op.seq!); saem.add(op.seq!); }
    try { await fim(t); } catch (e) { this.descartarFila(); throw e; }
    if (saem.size) this.mudouFila((f) => f.filter((o) => !saem.has(o.seq!)));
  }

  /**
   * Apaga as CÓPIAS do que está no servidor (atividades, Meu dia, Agenda, conversas, catálogo) e as gravações que ele já
   * confirmou. O que ainda não subiu fica: a fila, as fotos da câmera rápida e as etiquetas guardadas.
   */
  async esquecerCopias(): Promise<void> {
    const t = this.db.transaction(["retratos", "fila", "dados"], "readwrite");
    t.objectStore("retratos").clear();
    const fila = t.objectStore("fila"), dados = t.objectStore("dados");
    for (const op of (await req(fila.getAll())) as OperacaoFila[]) if (op.estado === "enviada") fila.delete(op.seq!);
    for (const c of await req(dados.getAllKeys())) if (COPIA_DO_SERVIDOR.test(String(c))) dados.delete(c);
    // As cópias saem também da memória, mesmo se a gravação falhar (a próxima leitura vai ao IndexedDB)
    try { await fim(t); } finally { this.esquecer(); this.avisarOutros(); }
  }

  /* ── dados soltos (Meu dia, Agenda, marcas) ── */
  async ler<T>(chave: string): Promise<T | null> {
    return (await req(this.db.transaction("dados").objectStore("dados").get(chave))) ?? null;
  }
  async gravar(chave: string, valor: unknown): Promise<void> {
    const t = this.db.transaction("dados", "readwrite", COPIA_DO_SERVIDOR.test(chave) ? undefined : NO_DISCO);
    t.objectStore("dados").put(valor, chave);
    await fim(t);
  }
  async apagar(chaves: string[]): Promise<void> {
    if (!chaves.length) return;
    const t = this.db.transaction("dados", "readwrite");
    for (const c of chaves) t.objectStore("dados").delete(c);
    await fim(t);
  }
}
