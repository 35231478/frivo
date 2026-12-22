/**
 * "Contar o que foi feito" sem sinal: o relato (texto e/ou áudio) fica guardado NO APARELHO até o sinal voltar. Nada
 * trava a OS: o checklist continua no toque, e o relato guardado espera a conferência. Com sinal, o texto guardado é
 * processado sozinho (o resultado fica junto, pronto para conferir); o áudio sem texto espera o técnico ouvir e contar
 * de novo (o app transcreve pelo reconhecimento de voz do aparelho, que precisa de sinal; não há transcrição de áudio
 * no servidor). Apagar só quando ele confere ou descarta.
 *
 * IndexedDB (o áudio passa do limite do localStorage); sem IndexedDB (teste, navegador antigo), a memória da sessão.
 */
import type { ResultadoContar } from "@/lib/ia/contar";

export interface RelatoGuardado {
  id: string;
  atividadeId: string;
  /** O equipamento aberto quando ele contou (null = o fim da OS) */
  equipamentoId: string | null;
  texto: string;
  /** O áudio gravado (data URL), quando não deu para transcrever */
  audio: string | null;
  em: string;
  /** O resultado do processamento, quando o sinal voltou */
  resultado?: ResultadoContar | null;
}

const BANCO = "frivo-contar";
const LOJA = "relatos";
const memoria = new Map<string, RelatoGuardado>();
const ouvintes = new Set<() => void>();

function abrir(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((ok) => {
    try {
      const req = indexedDB.open(BANCO, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(LOJA)) req.result.createObjectStore(LOJA, { keyPath: "id" }); };
      req.onsuccess = () => ok(req.result);
      req.onerror = () => ok(null);
    } catch { ok(null); }
  });
}

async function naLoja<T>(modo: IDBTransactionMode, fazer: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const db = await abrir();
  if (!db) return undefined;
  return new Promise((ok) => {
    try {
      const req = fazer(db.transaction(LOJA, modo).objectStore(LOJA));
      req.onsuccess = () => ok(req.result);
      req.onerror = () => ok(undefined);
    } catch { ok(undefined); }
  });
}

const avisar = () => ouvintes.forEach((f) => f());
/** Muda a lista (guardou, processou, apagou): a tela relê */
export function aoMudarGuardados(f: () => void): () => void { ouvintes.add(f); return () => { ouvintes.delete(f); }; }

export async function guardarRelato(r: RelatoGuardado): Promise<void> {
  const ok = await naLoja("readwrite", (s) => s.put(r));
  if (ok === undefined) memoria.set(r.id, r);
  avisar();
}

export async function relatosDaAtividade(atividadeId: string): Promise<RelatoGuardado[]> {
  const todos = (await naLoja<RelatoGuardado[]>("readonly", (s) => s.getAll() as IDBRequest<RelatoGuardado[]>)) ?? [...memoria.values()];
  return todos.filter((r) => r.atividadeId === atividadeId).sort((a, b) => a.em.localeCompare(b.em));
}

export async function apagarRelato(id: string): Promise<void> {
  const ok = await naLoja("readwrite", (s) => s.delete(id));
  if (ok === undefined) memoria.delete(id);
  avisar();
}

/** O texto da linha do relato guardado ("Relato das 14:05, pronto para conferir") */
export function estadoDoRelato(r: Pick<RelatoGuardado, "texto" | "audio" | "resultado">): "pronto" | "aguardando" | "ouvir" {
  if (r.resultado) return "pronto";
  return r.texto.trim().length >= 3 ? "aguardando" : "ouvir";
}
export const TEXTO_ESTADO_RELATO: Record<ReturnType<typeof estadoDoRelato>, string> = {
  pronto: "Processado. Falta conferir.",
  aguardando: "Guardado no aparelho. Processa quando o sinal voltar.",
  ouvir: "Áudio guardado. Com sinal, ouça e conte de novo.",
};
