/**
 * OS DO QUE JÁ FOI FEITO, no aparelho: o relato, as fotos e o cartão ficam guardados até a OS estar registrada. Sem
 * internet nada se perde: o que foi confirmado sobe sozinho quando o sinal volta; o que não foi espera a conferência.
 *
 * IndexedDB (as fotos passam do limite do localStorage), com o usuário em cada registro. Sem IndexedDB, a memória da aba.
 */
import type { ErrosDoCartao, FotoDoCartao, Lido, OperacaoPronta } from "@/lib/os/ja-feita/cartao";
import type { CampoLido } from "@/lib/os/ja-feita/leitura";
import type { NovaOperacao } from "@/lib/tecnico/offline/tipos";
import type { EquipamentoContado } from "@/lib/ia/contar";
import type { Conferencia } from "@/lib/tecnico/contar-gravar";

/** O que foi lido no equipamento: o QR (valor), o nº de série ou a foto da etiqueta que ainda não foi lida */
export interface LeituraDoEquipamento { id: string; tipo: "qr" | "serie" | "etiqueta"; valor: string }
export type Escolhivel = "cliente" | "local" | "equipamentos" | "tipo" | "executor";
/** `conferencia`: o que foi confirmado, para reabrir do jeito que ficou (ausente em registros antigos) */
export interface Conferida { operacoes: NovaOperacao[]; texto: string; conferencia?: Conferencia }
export interface JaFeitaGuardada {
  /** Pelo app do técnico: a OS entra pela Nova OS do app */
  app?: boolean;
  chave: string; usuarioId: string; criadaEm: string;
  fala: string; audios: string[]; fotos: FotoDoCartao[]; leituras: LeituraDoEquipamento[];
  /** O cartão montado, como a pessoa o deixou */
  lido?: Lido | null;
  /** De qual relato o cartão saiu, o que a pessoa mudou à mão e as opções tocadas */
  lidoDe?: string; editados?: CampoLido[]; escolhas?: Partial<Record<Escolhivel, string>>;
  /** O que a fala respondeu do checklist (com que tipo e equipamentos) e o que foi conferido em cada equipamento */
  checklist?: { de: string; equipamentos: EquipamentoContado[] } | null;
  conferidas?: Record<string, Conferida>;
  confirmadaEm?: string | null;
  operacoes?: OperacaoPronta[];
  /** As operações que o servidor já respondeu */
  respondidas?: string[];
  os?: { id: string; numero: string; atividadeId: string } | null;
  concluida?: boolean;
  /** O que o servidor não aceitou, com o motivo dele */
  avisos?: string[];
  erro?: string | null; campos?: ErrosDoCartao;
  /** Tudo foi enviado: fica só o resumo, até a pessoa ver */
  enviada?: boolean;
}

/** Qual registro a tela abre (vale enquanto o app está aberto) */
export const ABERTO = "frivo:ja-feita-aberta";
const BANCO = "frivo-ja-feitas", LOJA = "registros";
/** O aviso barato de que há algo confirmado por enviar: a tela do painel só carrega o envio quando ele existe */
export const MARCA_PENDENTE = "frivo:ja-feita-por-enviar";
const memoria = new Map<string, JaFeitaGuardada>();
const ouvintes = new Set<() => void>();

function abrir(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((ok) => {
    try {
      const req = indexedDB.open(BANCO, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(LOJA)) req.result.createObjectStore(LOJA, { keyPath: "chave" }); };
      req.onsuccess = () => ok(req.result);
      req.onerror = () => ok(null);
    } catch { ok(null); }
  });
}
async function naLoja<T>(modo: IDBTransactionMode, fazer: (s: IDBObjectStore) => IDBRequest<T>): Promise<{ valor: T } | null> {
  const db = await abrir();
  if (!db) return null;
  return new Promise((ok) => {
    try {
      const t = db.transaction(LOJA, modo), req = fazer(t.objectStore(LOJA));
      // Gravado é quando a transação fecha: sem espaço no aparelho, o pedido passa e a transação cai
      t.oncomplete = () => { db.close(); ok({ valor: req.result }); };
      t.onabort = t.onerror = () => { db.close(); ok(null); };
    } catch { db.close(); ok(null); }
  });
}
const avisar = () => ouvintes.forEach((f) => f());
export function aoMudar(f: () => void): () => void { ouvintes.add(f); return () => { ouvintes.delete(f); }; }

const porEnviar = (g: JaFeitaGuardada) => !!g.confirmadaEm && !g.enviada && !g.erro;
function marcar(todas: JaFeitaGuardada[]) {
  try { if (todas.some(porEnviar)) localStorage.setItem(MARCA_PENDENTE, "1"); else localStorage.removeItem(MARCA_PENDENTE); } catch { /* sem armazenamento */ }
}
export function temPorEnviar(): boolean { try { return localStorage.getItem(MARCA_PENDENTE) === "1"; } catch { return false; } }

async function todas(): Promise<JaFeitaGuardada[]> {
  const r = await naLoja("readonly", (s) => s.getAll() as IDBRequest<JaFeitaGuardada[]>);
  const noBanco = r?.valor ?? [];
  return [...noBanco.filter((g) => !memoria.has(g.chave)), ...memoria.values()];
}
/** false = o aparelho não guardou (sem espaço ou navegação privada): vale só enquanto a página está aberta */
export async function guardar(g: JaFeitaGuardada): Promise<boolean> {
  const ok = !!(await naLoja("readwrite", (s) => s.put(g)));
  if (ok) memoria.delete(g.chave); else memoria.set(g.chave, g);
  marcar(await todas());
  avisar();
  return ok;
}
export async function apagar(chave: string): Promise<void> {
  await naLoja("readwrite", (s) => s.delete(chave));
  memoria.delete(chave);
  marcar(await todas());
  avisar();
}
/** Só as de quem está conectado: num aparelho dividido, as de outra pessoa esperam a entrada dela */
export async function guardadasDe(usuarioId: string): Promise<JaFeitaGuardada[]> {
  return (await todas()).filter((g) => g.usuarioId === usuarioId).sort((a, b) => a.criadaEm.localeCompare(b.criadaEm));
}
export const temConteudo = (g: JaFeitaGuardada) => !!(g.fala.trim() || g.audios.length || g.fotos.length || g.leituras.length || g.lido);
