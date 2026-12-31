/**
 * OS DO QUE JÁ FOI FEITO: o envio do que foi confirmado. A OS entra pela Nova OS e a execução pelo envio de sempre, em
 * lotes que cabem numa requisição. Cada passo é guardado antes do seguinte: se a internet cair no meio, continua de onde
 * parou. A chave da OS e o id de cada gravação não mudam, e o servidor não repete o que já recebeu.
 */
import { LIMITE_TOTAL_FOTOS_BYTES } from "@/lib/imagem-cliente";
import { corpoDaOs, corpoDaOsNoApp, momentos, type OperacaoPronta } from "@/lib/os/ja-feita/cartao";
import type { CampoLido } from "@/lib/os/ja-feita/leitura";
import type { JaFeitaGuardada } from "@/lib/os/ja-feita/guardadas";

/** O envio aceita a hora real até 7 dias atrás (lib/os/conclusao-atividade); depois disso, as horas entram na edição da atividade */
const SETE_DIAS_MS = 7 * 86_400_000;
const MAX_NO_LOTE = 50;
const horaDita = (o: Pick<OperacaoPronta, "tipo">) => o.tipo === "iniciar";
export const MSG_HORA_NAO_GRAVADA = "As horas do serviço não foram gravadas. Acerte em Editar atividade.";
export const MSG_HORA_NAO_GRAVADA_APP = "As horas do serviço não foram gravadas. Fale com o escritório.";

/** Em lotes, na ordem. A foto maior que o limite vai sozinha */
export function emLotes(ops: OperacaoPronta[], limite = LIMITE_TOTAL_FOTOS_BYTES): OperacaoPronta[][] {
  const lotes: OperacaoPronta[][] = [];
  let atual: OperacaoPronta[] = [], soma = 0;
  for (const op of ops) {
    // Depois da hora dita, outro lote: ele leva o relógio do aparelho, e a hora dita não é acertada por ele
    if (atual.some(horaDita)) { lotes.push(atual); atual = []; soma = 0; }
    const n = JSON.stringify(op).length + 80;
    if (atual.length && (soma + n > limite || atual.length >= MAX_NO_LOTE)) { lotes.push(atual); atual = []; soma = 0; }
    atual.push(op); soma += n;
  }
  return atual.length ? [...lotes, atual] : lotes;
}

const CAMPO_DA_ROTA: Record<string, CampoLido> = { clienteId: "cliente", unidadeId: "local", tipoOsId: "tipo", descricao: "servico", dataAgendada: "inicio", feitoEm: "inicio", tecnicoIds: "executor", responsavelId: "executor", equipamentoIds: "equipamentos" };
/** Sem internet, sessão vencida, muitos pedidos ou servidor fora do ar: tenta de novo depois, nada é perdido */
const esperar = (status: number) => status === 401 || status === 408 || status === 429 || status >= 500;

interface Meios { guardar: (g: JaFeitaGuardada) => Promise<unknown>; fazer?: typeof fetch; agora?: () => Date }
type Resposta = { status: number; json: any } | null;
async function pedir(fazer: typeof fetch, url: string, method: string, corpo: unknown): Promise<Resposta> {
  try {
    const r = await fazer(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    return { status: r.status, json: await r.json().catch(() => null) };
  } catch { return null; }
}

/** Devolve o registro como ficou: enviado, com erro para corrigir no cartão, ou esperando a próxima tentativa */
export async function enviar(entrada: JaFeitaGuardada, m: Meios): Promise<JaFeitaGuardada> {
  const fazer = m.fazer ?? ((...a: Parameters<typeof fetch>) => fetch(...a)), agora = m.agora ?? (() => new Date());
  let g = entrada;
  const passo = async (v: Partial<JaFeitaGuardada>) => { g = { ...g, ...v }; await m.guardar(g); };
  const cartao = g.lido?.cartao;
  if (!cartao || !g.confirmadaEm || g.enviada) return g;

  if (!g.os) {
    const r = await pedir(fazer, g.app ? "/api/tecnico/ordens" : "/api/ordens", "POST", (g.app ? corpoDaOsNoApp : corpoDaOs)(cartao, g.chave, g.confirmadaEm, agora()));
    if (!r || esperar(r.status)) return g;
    if (r.status >= 300 || !r.json?.id || !r.json.atividadeId) {
      // Recusada: volta para o cartão, com o motivo no campo dele
      const campos = Object.fromEntries(Object.entries((r.json?.campos ?? {}) as Record<string, string>).flatMap(([k, v]) => (CAMPO_DA_ROTA[k] ? [[CAMPO_DA_ROTA[k], v]] : [])));
      await passo({ erro: r.json?.erro ?? "Não foi possível registrar a OS. Confira os campos e tente de novo.", campos, confirmadaEm: null, operacoes: undefined });
      return g;
    }
    await passo({ os: { id: r.json.id, numero: r.json.numero, atividadeId: r.json.atividadeId }, erro: null, campos: undefined });
  }

  const { id: osId, atividadeId } = g.os!;
  const { inicio, fim } = momentos(cartao);
  const antiga = agora().getTime() - Date.parse(fim) > SETE_DIAS_MS;
  const faltam = (g.operacoes ?? []).filter((o) => !g.respondidas?.includes(o.id));
  // Com mais de 7 dias, o envio recusa a hora do término: a conclusão vai sem ela
  const pronta = (o: OperacaoPronta) => ({ ...o, atividadeId, ...(antiga && o.tipo === "concluir" && { dados: { resumo: cartao.descricao.trim() } }) });
  for (const lote of emLotes(faltam)) {
    const r = await pedir(fazer, "/api/tecnico/sync", "POST", { ...(!lote.some(horaDita) && { agora: agora().toISOString() }), operacoes: lote.map(pronta) });
    if (!r || esperar(r.status)) return g;
    const resultados: { id: string; ok: boolean; status?: number; erro?: string }[] = Array.isArray(r.json?.resultados) ? r.json.resultados : lote.map((o) => ({ id: o.id, ok: false, status: r.status, erro: r.json?.erro }));
    const respondeu = resultados.filter((x) => x.ok || !esperar(x.status ?? 400));
    const concluir = lote.find((o) => o.tipo === "concluir");
    await passo({
      respondidas: [...(g.respondidas ?? []), ...respondeu.map((x) => x.id)],
      avisos: [...new Set([...(g.avisos ?? []), ...respondeu.filter((x) => !x.ok).map((x) => x.erro ?? "Uma gravação não foi aceita.")])],
      ...(concluir && respondeu.some((x) => x.id === concluir.id && x.ok) && { concluida: true }),
    });
    if (respondeu.length < lote.length) return g;
  }
  if (antiga) {
    const r = await pedir(fazer, `/api/ordens/${osId}/atividades/${atividadeId}`, "PUT", { iniciadaEm: inicio, ...(g.concluida && { concluidaEm: fim }) });
    if (!r || esperar(r.status)) return g;
    if (r.status >= 300) g = { ...g, avisos: [...(g.avisos ?? []), g.app ? MSG_HORA_NAO_GRAVADA_APP : MSG_HORA_NAO_GRAVADA] };
  }
  // Está tudo no servidor: do aparelho saem as fotos, o áudio e o relato
  await passo({ enviada: true, fotos: [], audios: [], leituras: [], operacoes: [], checklist: null });
  return g;
}
