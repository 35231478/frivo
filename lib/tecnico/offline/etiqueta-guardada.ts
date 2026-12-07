/**
 * A23 (item 10) — a foto da ETIQUETA que ficou sem leitura quando o técnico salvou o cadastro (sem sinal, ou a leitura
 * ainda a caminho). Fica no banco do aparelho (`dados`, chave CHAVE_ETIQUETAS_GUARDADAS) — NÃO na fila de envio: a
 * leitura usa a IA e pode demorar, e nada na fila pode esperar por ela. Quando há sinal, o aparelho lê pela MESMA rota
 * da leitura com o cadastro aberto (POST /api/tecnico/atividades/:id/etiqueta) e põe na fila a gravação
 * "etiquetaLida", que o servidor aplica só no que ainda está vazio (lib/execucao/etiqueta-campo).
 *
 * Quem dispara: o app (components/tecnico/contexto) ao abrir, quando o sinal volta, quando o app volta para a frente e
 * a cada minuto. Uma leitura por vez; sem sinal no meio, para e espera a próxima vez.
 */
import { camposPreenchiveis, TENTATIVAS_LEITURA, type OndeEtiqueta } from "@/lib/tecnico/etiqueta-sem-sinal";
import { novoId } from "@/lib/tecnico/offline/motor";
import type { BancoTecnico } from "@/lib/tecnico/offline/banco";
import type { NovaOperacao } from "@/lib/tecnico/offline/tipos";
import type { LadoEtiqueta } from "@/lib/equipamento-externa";

export const CHAVE_ETIQUETAS_GUARDADAS = "etiquetasGuardadas";

export interface EtiquetaGuardada {
  id: string;
  atividadeId: string;
  /** O equipamento cadastrado (o id gerado no aparelho) */
  equipamentoId: string;
  /** Onde o técnico fotografou: nos campos do equipamento ou na seção da unidade externa */
  onde: OndeEtiqueta;
  /** A foto já reduzida para a leitura (data URL, 1600 px) */
  imagem: string;
  criadoEm: string;
  /** Quantas vezes o servidor respondeu com erro (a falta de sinal não conta) */
  tentativas: number;
  osNumero?: string | null;
}

/** O resultado de UMA leitura da etiqueta no servidor */
export type LeituraImagem =
  | { tipo: "lida"; campos: Record<string, unknown>; unidade: LadoEtiqueta | null; duvidosos?: string[] }
  /** A foto chegou, mas não deu para ler (borrada, cortada, não é etiqueta) */
  | { tipo: "naoLeu" }
  /** O servidor respondeu com erro (cadastro desligado, IA fora do ar) */
  | { tipo: "recusada"; status: number }
  /** A rede não respondeu */
  | { tipo: "semSinal" };

/**
 * Lê a imagem (já reduzida) na rota do app. UM caminho para a leitura: o cadastro aberto, o "Ler de novo", o leitor
 * "Ler etiqueta ou QR" e a foto guardada usam esta função.
 */
export async function lerImagemDaEtiqueta(atividadeId: string, imagem: string, f: typeof fetch = (...a) => globalThis.fetch(...a)): Promise<LeituraImagem> {
  let res: Response;
  try {
    res = await f(`/api/tecnico/atividades/${encodeURIComponent(atividadeId)}/etiqueta`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ imagem }) });
  } catch { return { tipo: "semSinal" }; }
  const d = await res.json().catch(() => null);
  if (!res.ok) return { tipo: "recusada", status: res.status };
  if (!d?.legivel) return { tipo: "naoLeu" };
  const unidade = d.unidade === "INTERNA" || d.unidade === "EXTERNA" ? d.unidade : null;
  const duvidosos = Array.isArray(d.duvidosos) ? (d.duvidosos as unknown[]).filter((c): c is string => typeof c === "string") : [];
  return { tipo: "lida", campos: (d.campos ?? {}) as Record<string, unknown>, unidade, ...(duvidosos.length > 0 && { duvidosos }) };
}

/* ── a lista no aparelho: uma gravação por vez (ler, mudar e gravar a lista sem perder o que entrou no meio) ── */
const travas = new WeakMap<BancoTecnico, Promise<unknown>>();
function emOrdem<T>(banco: BancoTecnico, fn: () => Promise<T>): Promise<T> {
  const antes = travas.get(banco) ?? Promise.resolve();
  const agora = antes.catch(() => undefined).then(fn);
  travas.set(banco, agora.catch(() => undefined));
  return agora;
}
const ler = async (banco: BancoTecnico) => (await banco.ler<EtiquetaGuardada[]>(CHAVE_ETIQUETAS_GUARDADAS)) ?? [];

export async function etiquetasGuardadas(banco: BancoTecnico): Promise<EtiquetaGuardada[]> {
  return ler(banco);
}

/** Guarda a foto para ler quando houver sinal (a mesma foto do mesmo lugar do mesmo equipamento entra uma vez só) */
export function guardarEtiqueta(banco: BancoTecnico, e: Omit<EtiquetaGuardada, "id" | "criadoEm" | "tentativas">, agora = new Date()): Promise<EtiquetaGuardada> {
  return emOrdem(banco, async () => {
    const lista = (await ler(banco)).filter((x) => !(x.equipamentoId === e.equipamentoId && x.onde === e.onde));
    const nova: EtiquetaGuardada = { ...e, id: novoId(), criadoEm: agora.toISOString(), tentativas: 0 };
    await banco.gravar(CHAVE_ETIQUETAS_GUARDADAS, [...lista, nova]);
    return nova;
  });
}

/** O equipamento ainda existe para o aparelho? (o cadastro na fila, ou na cópia da OS; e não foi desfeito) */
async function equipamentoExiste(banco: BancoTecnico, e: EtiquetaGuardada): Promise<boolean> {
  const fila = await banco.filaDaAtividade(e.atividadeId);
  if (fila.some((o) => o.tipo === "desfazerCadastroEquipamento" && o.dados.equipamentoId === e.equipamentoId)) return false;
  if (fila.some((o) => o.tipo === "cadastrarEquipamento" && o.dados.id === e.equipamentoId)) return true;
  const r = await banco.retrato(e.atividadeId);
  return !!r?.retrato.execucao.equipamentos.some((q) => q.equipamento.id === e.equipamentoId);
}

/** A gravação que leva o que a leitura trouxe (o servidor preenche só o vazio) */
export function opEtiquetaLida(e: Pick<EtiquetaGuardada, "atividadeId" | "equipamentoId" | "onde" | "osNumero">, l: Extract<LeituraImagem, { tipo: "lida" }>): NovaOperacao | null {
  const campos = camposPreenchiveis(l.campos);
  if (!Object.keys(campos).length) return null;
  return { tipo: "etiquetaLida", atividadeId: e.atividadeId, equipamentoId: e.equipamentoId, dados: { campos, unidade: l.unidade, onde: e.onde }, ...(e.osNumero && { osNumero: e.osNumero }) };
}

export interface DepsLeitura {
  banco: BancoTecnico;
  registrar: (ops: NovaOperacao[]) => Promise<unknown>;
  ler?: (atividadeId: string, imagem: string) => Promise<LeituraImagem>;
  online?: () => boolean;
}

const rodando = new WeakMap<BancoTecnico, Promise<{ lidas: number; restam: number }>>();

/**
 * Lê as fotos guardadas, uma por vez. Leu: a gravação "etiquetaLida" vai para a fila e a foto sai daqui. A foto não
 * deu para ler, o servidor recusou (cadastro desligado, sem permissão) ou o equipamento saiu: sai daqui sem gravar
 * nada. Erro do servidor: tenta de novo depois, até TENTATIVAS_LEITURA vezes. Sem sinal (ou a sessão acabou): para e
 * espera a próxima vez.
 */
export function lerGuardadas(d: DepsLeitura): Promise<{ lidas: number; restam: number }> {
  const ja = rodando.get(d.banco);
  if (ja) return ja;
  const online = d.online ?? (() => typeof navigator === "undefined" || navigator.onLine !== false);
  const lerImagem = d.ler ?? ((a: string, i: string) => lerImagemDaEtiqueta(a, i));
  const p = (async () => {
    const lista = await ler(d.banco);
    if (!lista.length || !online()) return { lidas: 0, restam: lista.length };
    const sai = new Set<string>();
    const tentou = new Map<string, number>();
    let lidas = 0;
    for (const e of lista) {
      if (!online()) break;
      if (!(await equipamentoExiste(d.banco, e))) { sai.add(e.id); continue; }
      const r = await lerImagem(e.atividadeId, e.imagem);
      if (r.tipo === "semSinal") break;
      if (r.tipo === "recusada" && r.status === 401) break;
      if (r.tipo === "recusada" && (r.status >= 500 || r.status === 408 || r.status === 429)) {
        const n = e.tentativas + 1;
        if (n >= TENTATIVAS_LEITURA) sai.add(e.id); else tentou.set(e.id, n);
        continue;
      }
      if (r.tipo === "lida") {
        const op = opEtiquetaLida(e, r);
        if (op) { await d.registrar([op]); lidas++; }
      }
      sai.add(e.id);
    }
    const restam = await emOrdem(d.banco, async () => {
      const agora = (await ler(d.banco)).filter((x) => !sai.has(x.id)).map((x) => (tentou.has(x.id) ? { ...x, tentativas: tentou.get(x.id)! } : x));
      await d.banco.gravar(CHAVE_ETIQUETAS_GUARDADAS, agora);
      return agora.length;
    });
    return { lidas, restam };
  })().finally(() => rodando.delete(d.banco));
  rodando.set(d.banco, p);
  return p;
}
