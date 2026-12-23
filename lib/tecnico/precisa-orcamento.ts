/**
 * "PRECISA DE ORÇAMENTO" (leva campo 05/12, item 23) — puro: aparelho (sem sinal) e servidor. O técnico marca, no menu
 * "⋯" da OS ou ao concluir a atividade, que a OS precisa de orçamento, com uma observação curta opcional; vale para
 * qualquer tipo de OS. Marcada, abre a pendência "Orçamento a fazer" do escritório (R5, lib/orcamentos/pendencia*).
 * Desmarca enquanto a atividade não foi concluída; depois, o servidor recusa com a mensagem clara. Tipo de OS que
 * pede orçamento ao concluir (R5: `pedeOrcamento(tipo)`, ex.: Vistoria): o app não mostra o botão, só o aviso discreto.
 *
 * MEDIDAS DA VISTORIA (lib/tecnico/medidas): a mesma gravação leva os ambientes medidos. No tipo que já pede orçamento,
 * a marca é o conteúdo dela (medida ou observação) para o orçamento; a pendência nasce ao concluir, como sempre.
 */
import { z } from "zod";
import { lerMedidas, medidasSchema, textoDaMedida, type MedidaAmbiente } from "@/lib/tecnico/medidas";
import { OBS_TECNICO_MAX } from "@/lib/orcamentos/pendencia";

/** O mesmo limite do escritório (antes, 280 no app: a observação da vistoria não cabia) */
export const OBS_ORCAMENTO_MAX = OBS_TECNICO_MAX;

/** A gravação na fila do aparelho */
export const precisaOrcamentoSchema = z.object({
  marcado: z.boolean(),
  observacao: z.string().max(OBS_ORCAMENTO_MAX, `Observação de até ${OBS_ORCAMENTO_MAX} caracteres.`).nullable().optional(),
  /** Os ambientes medidos (a lista inteira). Ausente = as medidas gravadas não mudam; desmarcar limpa */
  medidas: medidasSchema.optional(),
}).strict();
export type PrecisaOrcamento = z.infer<typeof precisaOrcamentoSchema>;

/** O que o retrato da atividade leva (e a tela mostra) */
export interface OrcamentoTela {
  /** O técnico (ou outro da equipe) marcou */
  precisa: boolean;
  observacao: string | null;
  /** Os ambientes medidos na vistoria (ausente em retrato antigo = nenhum) */
  medidas?: MedidaAmbiente[];
  /** O tipo da OS pede orçamento ao concluir (R5: pedeOrcamento): sem botão, só o aviso */
  aoConcluir: boolean;
  /** Marcado neste aparelho, ainda na fila */
  pendente?: boolean;
  /**
   * Item 4 (2ª rodada do app): o tipo da OS quer "Precisa de orçamento" já marcado no Concluir quando algum equipamento
   * ficou em Atenção ou Parado (tipos_os.orcamento_pela_situacao; OS sem tipo = ligado). Ausente (retrato antigo) = não
   */
  pelaSituacao?: boolean;
}

/** Item 4: o tipo da OS quer o "Precisa de orçamento" já marcado pela situação dos equipamentos? (sem tipo = sim) */
export const orcamentoPelaSituacaoDoTipo = (tipo: { orcamentoPelaSituacao?: boolean | null } | null | undefined) => tipo?.orcamentoPelaSituacao !== false;

export const ROTULO_PRECISA_ORCAMENTO = "Precisa de orçamento";
export const AVISO_ORCAMENTO_AO_CONCLUIR = "Esta OS gera pedido de orçamento ao concluir";
export const MSG_ORCAMENTO_CONCLUIDA = "A atividade já foi concluída: o pedido de orçamento não muda mais pelo app. Fale com o escritório.";
export const MSG_ORCAMENTO_DO_TIPO = "Esta OS já gera pedido de orçamento ao concluir.";

/** A observação como é gravada: sem espaços nas pontas; vazia = nenhuma */
export const obsOrcamento = (v: string | null | undefined) => (v ?? "").trim().slice(0, OBS_ORCAMENTO_MAX) || null;

/** O retrato corrigido pelo que está na fila deste aparelho (a última marcação vale) */
export function orcamentoNaTela(
  doServidor: OrcamentoTela | null | undefined,
  fila: readonly { tipo: string; dados?: unknown; estado?: string }[],
): OrcamentoTela {
  let o: OrcamentoTela = doServidor ? { ...doServidor } : { precisa: false, observacao: null, aoConcluir: false };
  for (const op of fila) {
    if (op.tipo !== "precisaOrcamento") continue;
    const d = op.dados as PrecisaOrcamento;
    o = { ...o, precisa: d.marcado, observacao: d.marcado ? obsOrcamento(d.observacao) : null,
      ...(!d.marcado ? (o.medidas?.length ? { medidas: [] } : {}) : d.medidas ? { medidas: d.medidas } : {}), pendente: op.estado !== "enviada" };
  }
  return o;
}

/** Como o escritório lê no histórico da OS */
export const acaoHistoricoOrcamento = (marcado: boolean) => (marcado ? "Precisa de orçamento" : "Pedido de orçamento desmarcado");
export const detalheHistoricoOrcamento = (titulo: string, d: { marcado: boolean; observacao: string | null; medidas?: unknown }) =>
  `"${titulo}": ${d.marcado ? "o técnico marcou no app que a OS precisa de orçamento" : "o técnico desmarcou no app o pedido de orçamento"}`
  + `${d.marcado && d.observacao ? `. Observação: ${d.observacao}` : ""}`
  + `${d.marcado && lerMedidas(d.medidas).length ? `. Medidas: ${lerMedidas(d.medidas).map(textoDaMedida).join("; ")}` : ""}`;
