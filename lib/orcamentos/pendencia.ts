/**
 * R5 (teste de campo 05/12): a pendência "ORÇAMENTO A FAZER" — as regras puras (servidor, telas e testes).
 *
 *  - Quem pede: o TIPO da atividade ("Ao concluir, pedir orçamento", TipoOs.pedirOrcamento). Vazio = o padrão do
 *    tipo: pede quando ele NÃO exige equipamento, que é como o sistema já reconhece o serviço sem equipamento
 *    (vistoria, visita técnica, orçamento: TipoOs.exigeEquipamento = false). Nunca pelo nome do tipo.
 *  - Ou o TÉCNICO: "Precisa de orçamento" na atividade (AtividadeOs.precisaOrcamento), em qualquer OS.
 *  - Uma pendência por OS; prazo em dias úteis (Configuracao.orcamentoPendenciaDias, padrão 2).
 *  - Fecha sozinha quando o orçamento nasce da OS (ORCADA) ou é dispensada com motivo (DISPENSADA).
 *  - Não trava a OS nem o faturamento: é só um aviso (Pendências, sino e e-mail a quem faz orçamento).
 */
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { formatarData } from "@/lib/utils";

export const ORIGENS_PENDENCIA = ["CONCLUSAO", "TECNICO"] as const;
export type OrigemPendencia = (typeof ORIGENS_PENDENCIA)[number];
export const SITUACOES_PENDENCIA = ["ABERTA", "ORCADA", "DISPENSADA"] as const;
export type SituacaoPendencia = (typeof SITUACOES_PENDENCIA)[number];
/** A situação vista agora: a aberta que passou do prazo está VENCIDA */
export type EstadoPendencia = SituacaoPendencia | "VENCIDA";

export const DIAS_PENDENCIA_PADRAO = 2;
export const DIAS_PENDENCIA_MAX = 30;
/** O filtro da lista de OS (?orcamento=a-fazer): as OS com a pendência aberta (o sino e o painel levam para cá) */
export const FILTRO_ORCAMENTO_A_FAZER = "a-fazer";
export const ROTULO_FILTRO_ORCAMENTO = "Orçamento a fazer";
export const DICA_FILTRO_ORCAMENTO = "OS que pedem orçamento e ainda não têm. Saem daqui quando o orçamento é criado ou dispensado.";

/* ───────── quem pede ───────── */

export interface TipoQuePede { pedirOrcamento?: boolean | null; exigeEquipamento?: boolean | null }

/** O tipo pede orçamento ao concluir? A escolha da empresa; sem escolha, o padrão (o tipo sem equipamento pede) */
export function pedeOrcamento(tipo: TipoQuePede | null | undefined): boolean {
  if (!tipo) return false;
  if (typeof tipo.pedirOrcamento === "boolean") return tipo.pedirOrcamento;
  return tipo.exigeEquipamento === false;
}

/** O mesmo, no banco: as atividades (não canceladas) cujo tipo pede orçamento ou em que o técnico marcou */
export function whereAtividadePedeOrcamento(): Prisma.AtividadeOsWhereInput {
  return {
    status: { not: "CANCELADA" },
    OR: [
      { precisaOrcamento: true },
      { tipoOs: { pedirOrcamento: true } },
      { tipoOs: { pedirOrcamento: null, exigeEquipamento: false } },
    ],
  };
}

/** A lista de OS com a pendência aberta (OS cancelada não conta) */
export const WHERE_OS_ORCAMENTO_A_FAZER: Prisma.OrdemServicoWhereInput = {
  status: { not: "CANCELADA" }, pendenciaOrcamento: { is: { situacao: "ABERTA" } },
};

/** O texto da coluna do cadastro de tipos de OS e do formulário */
export function textoPedeOrcamento(tipo: TipoQuePede): string {
  const pede = pedeOrcamento(tipo);
  if (typeof tipo.pedirOrcamento === "boolean") return pede ? "Pede" : "Não pede";
  return pede ? "Pede (padrão)" : "Não pede (padrão)";
}

/** Opções do campo no cadastro do tipo (vazio = o padrão) */
export const OPCOES_PEDIR_ORCAMENTO = [
  { value: "", label: "Padrão: pede quando o tipo não exige equipamento" },
  { value: "true", label: "Sim, pedir orçamento" },
  { value: "false", label: "Não pedir" },
];

/* ───────── a situação ───────── */

export interface PendenciaLida { situacao: string; prazoEm: Date | string }

export function estadoDaPendencia(p: PendenciaLida, agora: Date = new Date()): EstadoPendencia {
  if (p.situacao === "ORCADA" || p.situacao === "DISPENSADA") return p.situacao;
  return new Date(p.prazoEm).getTime() < agora.getTime() ? "VENCIDA" : "ABERTA";
}

export const ROTULO_ESTADO_PENDENCIA: Record<EstadoPendencia, string> = {
  ABERTA: "Orçamento a fazer",
  VENCIDA: "Orçamento a fazer: prazo vencido",
  ORCADA: "Orçamento feito",
  DISPENSADA: "Orçamento dispensado",
};

/** "até 09/12 às 18:00" (o prazo dito por inteiro, no relógio de Brasília) */
export const textoDoPrazo = (prazoEm: Date | string) => `até ${formatarData(prazoEm, "dd/MM 'às' HH:mm")}`;

/** De onde veio: o tipo da OS ou o pedido do técnico */
export function textoDaOrigem(o: { origem: string; tecnico?: string | null; tipos?: string[] }): string {
  if (o.origem === "TECNICO") return o.tecnico ? `Pedido pelo técnico ${o.tecnico} no app.` : "Pedido pelo técnico no app.";
  const tipos = (o.tipos ?? []).filter(Boolean);
  return tipos.length ? `A OS de ${tipos.join(", ")} foi concluída e pede orçamento.` : "A OS foi concluída e pede orçamento.";
}

/** A descrição com que o orçamento da vistoria já nasce: os equipamentos da OS, um por linha (pode editar) */
export function descricaoDosEquipamentos(numeroOs: string, equipamentos: { titulo: string; detalhe: string | null }[]): string | null {
  if (!equipamentos.length) return null;
  return [`Equipamentos da OS ${numeroOs}:`, ...equipamentos.map((e) => `- ${e.titulo}${e.detalhe ? ` (${e.detalhe})` : ""}`)].join("\n");
}

/* ───────── dispensar ───────── */

export const MOTIVO_MIN = 3;
export const MOTIVO_MAX = 500;
export const MSG_MOTIVO = `Escreva o motivo da dispensa (de ${MOTIVO_MIN} a ${MOTIVO_MAX} caracteres).`;
export const dispensaSchema = z.object({
  acao: z.literal("dispensar"),
  motivo: z.string({ required_error: MSG_MOTIVO, invalid_type_error: MSG_MOTIVO }).trim().min(MOTIVO_MIN, MSG_MOTIVO).max(MOTIVO_MAX, MSG_MOTIVO),
}).strict();

/* ───────── o pedido do técnico (o contrato com a sessão do App) ───────── */

export const OBS_TECNICO_MAX = 2000;
/**
 * O que o app grava ao marcar "Precisa de orçamento" (o botão é da sessão do App): ligado, o texto do técnico
 * (opcional, até OBS_TECNICO_MAX) e o instante. Desmarcar limpa os três; a pendência que já nasceu fica (o escritório
 * dispensa com motivo).
 */
export const pedidoDoTecnicoSchema = z.object({
  precisaOrcamento: z.boolean(),
  precisaOrcamentoObs: z.string().trim().max(OBS_TECNICO_MAX).nullable().optional(),
});
export function camposDoPedidoDoTecnico(p: z.infer<typeof pedidoDoTecnicoSchema>, agora: Date = new Date()) {
  return p.precisaOrcamento
    ? { precisaOrcamento: true, precisaOrcamentoObs: p.precisaOrcamentoObs?.trim() || null, precisaOrcamentoEm: agora }
    : { precisaOrcamento: false, precisaOrcamentoObs: null, precisaOrcamentoEm: null };
}

/* ───────── o indicador ───────── */

export interface IndicadorVistorias { concluidas: number; enviados: number; aprovados: number }
/** "67%" (sem base: nada) */
export const percentual = (parte: number, base: number) => (base > 0 ? `${Math.round((parte / base) * 100)}%` : null);
