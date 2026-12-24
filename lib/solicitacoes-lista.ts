/**
 * OPERAÇÕES › SOLICITAÇÕES, como no Field: a lista à esquerda e a solicitação aberta à direita — a regra pura (sem banco
 * nem React). A solicitação é a própria OS (lib/solicitacoes): Pendente até alguém aceitar ou recusar; Recusada quando foi
 * cancelada ainda pendente; Aceita no resto, mesmo que a OS seja cancelada depois.
 *
 * Os parâmetros do endereço: `situacao` (sem ele, as pendentes; `todas`), `numero`, `clienteId`, `tipoOsId` (um ou vários),
 * `responsavelId`, `de` e `ate` (o dia em que chegou), `id` (a aberta), `pagina` e `por`.
 */
import type { OrigemOS, Prisma } from "@prisma/client";
import { ORIGENS_SOLICITACAO, SOLICITACAO_PENDENTE } from "@/lib/solicitacoes";
import { diaCivilDeChave, inicioDiaBR } from "@/lib/fuso";
import { um, type ParamsUrl } from "@/lib/listagem";

export const SITUACOES_SOLICITACAO = ["PENDENTE", "ACEITA", "RECUSADA"] as const;
export type SituacaoSolicitacao = (typeof SITUACOES_SOLICITACAO)[number];
export const ROTULO_SITUACAO_SOLICITACAO: Record<SituacaoSolicitacao, string> = { PENDENTE: "Pendente", ACEITA: "Aceita", RECUSADA: "Recusada" };

/** Os parâmetros da gaveta Filtros (a situação fica nas abas) */
export const PARAMS_FILTROS_SOLICITACOES = ["numero", "clienteId", "tipoOsId", "responsavelId", "de", "ate"] as const;

/** Sem situação no endereço: as pendentes, que são as que esperam alguém */
export function lerSituacaoSolicitacao(v: unknown): SituacaoSolicitacao | "todas" {
  return v === "todas" ? "todas" : (SITUACOES_SOLICITACAO as readonly unknown[]).includes(v) ? (v as SituacaoSolicitacao) : "PENDENTE";
}

/** O começo do registro do histórico de quem cancelou a OS ainda pendente (lib/acoes-massa/regras › cancelarOs) */
export const HISTORICO_RECUSA = "AGUARDANDO_ATENDIMENTO → CANCELADA";
const FOI_RECUSADA: Prisma.OrdemServicoWhereInput = { status: "CANCELADA", historico: { some: { detalhes: { startsWith: HISTORICO_RECUSA } } } };
const DE_CLIENTE = { origem: { in: [...ORIGENS_SOLICITACAO] as OrigemOS[] } };

export function whereSituacao(s: SituacaoSolicitacao | "todas"): Prisma.OrdemServicoWhereInput {
  if (s === "PENDENTE") return { ...SOLICITACAO_PENDENTE };
  if (s === "RECUSADA") return { ...DE_CLIENTE, ...FOI_RECUSADA };
  if (s === "ACEITA") return { ...DE_CLIENTE, status: { not: "AGUARDANDO_ATENDIMENTO" }, NOT: FOI_RECUSADA };
  return DE_CLIENTE;
}

/** "2026-12-24" → o começo desse dia em Brasília (mais `dias`); inválido = null */
function comecoDoDia(chave: string, dias = 0): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(chave) || diaCivilDeChave(chave)?.toISOString().slice(0, 10) !== chave) return null;
  const [a, m, d] = chave.split("-").map(Number);
  return inicioDiaBR(a, m - 1, d + dias);
}

/** Os filtros da gaveta, sem a situação */
export function whereFiltrosSolicitacoes(sp: ParamsUrl): Prisma.OrdemServicoWhereInput {
  const ands: Prisma.OrdemServicoWhereInput[] = [];
  const numero = um(sp.numero).trim();
  if (numero) ands.push({ OR: [{ numero: { contains: numero, mode: "insensitive" } }, { chamadoNumero: { contains: numero, mode: "insensitive" } }] });
  const clienteId = um(sp.clienteId);
  if (clienteId) ands.push({ clienteId });
  const tipos = um(sp.tipoOsId).split(",").filter(Boolean);
  if (tipos.length) ands.push({ OR: [{ tipoOsId: { in: tipos } }, { tipoOsId: null, atividades: { some: { tipoOsId: { in: tipos } } } }] });
  const responsavelId = um(sp.responsavelId);
  if (responsavelId) ands.push({ responsavelId });
  const de = comecoDoDia(um(sp.de));
  const ate = comecoDoDia(um(sp.ate), 1);
  if (de || ate) ands.push({ criadoEm: { ...(de && { gte: de }), ...(ate && { lt: ate }) } });
  return ands.length ? { AND: ands } : {};
}

/** O motivo que a pessoa escreveu ao recusar ("… — Motivo: fora da área"); sem motivo, null */
export const motivoDaRecusa = (detalhes: string | null | undefined): string | null => /— Motivo: ([\s\S]+)$/.exec(detalhes ?? "")?.[1]?.trim() || null;

/** Uma solicitação, como a gaveta da Agenda e a tela mostram */
export interface Solicitacao {
  id: string; numero: string; canal: string; conversaId: string | null; prioridade: string;
  /** "Urgente — Equipamento parado"; null nos chamados antigos */
  urgenciaCliente: string | null;
  descricao: string; criadoEm: string;
  cliente: string; endereco: string | null; equipamento: string | null; contato: string | null; fotos: number;
}

/** A linha da tela: também a situação e no que deu */
export interface SolicitacaoDaLista extends Solicitacao {
  clienteId: string;
  situacao: SituacaoSolicitacao;
  tipoOs: string | null;
  responsavel: string | null;
  /** Aceita: a primeira visita marcada (ISO) */
  agendadaPara: string | null;
  /** Recusada: quem recusou, quando e por quê */
  recusa: { por: string; em: string; motivo: string | null } | null;
}
