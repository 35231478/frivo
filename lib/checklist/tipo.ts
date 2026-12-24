/**
 * Checklist do tipo de equipamento — regras de edição (puras, testáveis).
 * A tela manda a LISTA inteira, na ordem: o servidor atualiza os itens que já existem, cria os
 * novos e INATIVA os que saíram (nunca apaga: as respostas antigas continuam apontando para eles).
 * Item de MEDIÇÃO: o técnico captura número + unidade (a unidade padrão vem daqui). Mudar o TIPO de
 * resposta de um item existente = item novo (o antigo é inativado com as respostas dele intactas).
 */
import { z } from "zod";
import { GRANDEZAS, type Grandeza } from "@/lib/checklist/faixas";

export const MAX_ITENS_CHECKLIST = 100;

/**
 * Os tipos de resposta da tela. Leva de campo 05/12 (T2, item 12): + TEXTO_LONGO (o técnico responde com um texto). No
 * banco, o enum não muda: o texto longo é "tipo_resposta" OK_ATENCAO_NA com "formato_resposta" = 'TEXTO_LONGO'
 * (paraBanco / tipoDoItem); a resposta vai na observação.
 */
export const TIPOS_RESPOSTA = ["OK_ATENCAO_NA", "MEDICAO", "TEXTO_LONGO"] as const;
export type TipoRespostaItem = (typeof TIPOS_RESPOSTA)[number];
export const FORMATO_TEXTO_LONGO = "TEXTO_LONGO";
/** O tipo de resposta do item como o app, o escritório e as regras o usam (lido do banco) */
export function tipoDoItem(i: { tipoResposta: string; formatoResposta?: string | null }): TipoRespostaItem {
  if (i.formatoResposta === FORMATO_TEXTO_LONGO) return "TEXTO_LONGO";
  return i.tipoResposta === "MEDICAO" ? "MEDICAO" : "OK_ATENCAO_NA";
}
/** O tipo de resposta da tela gravado no banco (o enum de sempre + o formato em texto) */
export function paraBanco(t: TipoRespostaItem): { tipoResposta: "OK_ATENCAO_NA" | "MEDICAO"; formatoResposta: string | null } {
  return t === "TEXTO_LONGO" ? { tipoResposta: "OK_ATENCAO_NA", formatoResposta: FORMATO_TEXTO_LONGO } : { tipoResposta: t, formatoResposta: null };
}
export const ROTULO_TIPO_RESPOSTA: Record<TipoRespostaItem, string> = {
  OK_ATENCAO_NA: "OK / Atenção / Não se aplica",
  MEDICAO: "Medição (número + unidade)",
  TEXTO_LONGO: "Texto longo",
};
/** Texto longo: até quanto o técnico escreve (o mesmo limite da observação) */
export const MAX_TEXTO_LONGO = 2000;
export const MSG_TEXTO_LONGO = "Item de texto: escreva a resposta (ou “Não se aplica”).";
/** Unidades sugeridas na tela (a empresa pode escrever outra) */
export const UNIDADES_SUGERIDAS = ["psi", "bar", "kgf/cm²", "°C", "K", "A", "V", "Hz", "%", "m³/h", "Pa", "mm", "kW", "µmHg", "kg", "g", "m", "mm²", "MΩ"];
/** Limite do número da faixa (o mesmo da medição) */
export const FAIXA_MAX = 1_000_000;
/**
 * Limites do que o técnico grava (o servidor recusa acima deles). Aqui, puros, para o app conferir ANTES de pôr na
 * fila (A27: a recusa só ao subir travava a OS).
 */
export const VALOR_MAX_MEDICAO = 999_999_999;
export const MSG_MEDICAO_GRANDE = "Número grande demais para uma medição.";
export const MAX_FOTOS_EQUIPAMENTO_ATIVIDADE = 40;
export const MSG_LIMITE_FOTOS_EQUIPAMENTO = `Limite de ${MAX_FOTOS_EQUIPAMENTO_ATIVIDADE} fotos por equipamento nesta atividade.`;
const numFaixa = z.number({ invalid_type_error: "Faixa: informe um número." }).finite().refine((n) => Math.abs(n) <= FAIXA_MAX, "Faixa: número grande demais.");

export const itemChecklistSchema = z.object({
  id: z.string().min(1).optional(),
  texto: z.string().trim().min(2, "Escreva o texto do item.").max(300, "Texto do item com no máximo 300 caracteres."),
  tipoResposta: z.enum(TIPOS_RESPOSTA).default("OK_ATENCAO_NA"),
  unidade: z.string().trim().max(20, "Unidade com no máximo 20 caracteres.").nullable().optional(),
  pedirFoto: z.boolean().default(false),
  pedirObservacao: z.boolean().default(false),
  /** Medição: o que ela mede (liga a faixa sugerida e o cálculo do ΔT) */
  grandeza: z.enum(GRANDEZAS).nullable().optional(),
  /** Medição: faixa esperada, na unidade do item (fora dela o app só alerta) */
  valorMin: numFaixa.nullable().optional(),
  valorMax: numFaixa.nullable().optional(),
}).strict()
  .refine((i) => i.tipoResposta !== "MEDICAO" || !!i.unidade?.trim(), { message: "Informe a unidade da medição (ex.: psi, °C, A).", path: ["unidade"] })
  .refine((i) => i.valorMin == null || i.valorMax == null || i.valorMin <= i.valorMax, { message: "Faixa: o mínimo não pode passar do máximo.", path: ["valorMax"] });

export const checklistSchema = z.object({
  itens: z.array(itemChecklistSchema).max(MAX_ITENS_CHECKLIST, `No máximo ${MAX_ITENS_CHECKLIST} itens por checklist.`),
}).strict();

export type ItemChecklistEntrada = z.infer<typeof itemChecklistSchema>;
export interface ItemChecklistAtual {
  id: string; texto: string; pedirFoto: boolean; pedirObservacao: boolean; ordem: number; tipoResposta: TipoRespostaItem; unidade: string | null;
  grandeza?: string | null; valorMin?: number | null; valorMax?: number | null;
}

type ValoresItem = {
  texto: string; pedirFoto: boolean; pedirObservacao: boolean; ordem: number; unidade: string | null;
  /** No banco: o enum de sempre + o formato em texto (paraBanco) */
  tipoResposta: "OK_ATENCAO_NA" | "MEDICAO"; formatoResposta?: string;
  /** Só nos itens de medição */
  grandeza?: Grandeza | null; valorMin?: number | null; valorMax?: number | null;
};
export interface PlanoChecklist {
  atualizar: ({ id: string } & ValoresItem)[];
  criar: ValoresItem[];
  inativar: string[];
}

const chaveTexto = (t: string) => t.trim().toLocaleLowerCase("pt-BR").replace(/\s+/g, " ");

/**
 * Plano de gravação. `atuais` = itens ATIVOS do tipo. Item com `id` que não é dele (de outro tipo,
 * inativo ou inexistente) é recusado; texto repetido na lista também.
 * Só entra em `atualizar` o item que mudou (texto, foto, observação, unidade, grandeza, faixa ou posição).
 */
export function planejarChecklist(atuais: ItemChecklistAtual[], itens: ItemChecklistEntrada[]):
  { ok: true; plano: PlanoChecklist } | { ok: false; erro: string } {
  const porId = new Map(atuais.map((a) => [a.id, a]));
  const vistos = new Set<string>();
  const usados = new Set<string>();
  const plano: PlanoChecklist = { atualizar: [], criar: [], inativar: [] };
  for (const [i, it] of itens.entries()) {
    const texto = it.texto.trim().replace(/\s+/g, " ");
    const chave = chaveTexto(texto);
    if (vistos.has(chave)) return { ok: false, erro: `Item repetido no checklist: “${texto}”.` };
    vistos.add(chave);
    const ordem = i + 1;
    const medicao = it.tipoResposta === "MEDICAO";
    const unidade = medicao ? it.unidade?.trim() || null : null;
    // Grandeza e faixa só valem para medição
    // Texto longo: a resposta já é um texto (não pede a observação à parte); o formato só vai quando há (o tipo não
    // muda num item que já existe: mudar o tipo é item novo)
    const banco = paraBanco(it.tipoResposta);
    const valores: ValoresItem = {
      texto, pedirFoto: it.pedirFoto, pedirObservacao: it.tipoResposta === "TEXTO_LONGO" ? false : it.pedirObservacao, ordem,
      tipoResposta: banco.tipoResposta, ...(banco.formatoResposta && { formatoResposta: banco.formatoResposta }), unidade,
      ...(medicao && { grandeza: it.grandeza ?? null, valorMin: it.valorMin ?? null, valorMax: it.valorMax ?? null }),
    };
    if (it.id) {
      const atual = porId.get(it.id);
      if (!atual || usados.has(it.id)) return { ok: false, erro: "Item do checklist não encontrado neste tipo: recarregue a tela." };
      // Mudou o tipo de resposta: vira item novo; o antigo sai (inativado) com as respostas dele
      if (atual.tipoResposta !== it.tipoResposta) { plano.criar.push(valores); continue; }
      usados.add(it.id);
      const mudou = atual.texto !== texto || atual.pedirFoto !== it.pedirFoto || atual.pedirObservacao !== valores.pedirObservacao || atual.ordem !== ordem
        || (atual.unidade ?? null) !== unidade || (atual.grandeza ?? null) !== (valores.grandeza ?? null)
        || (atual.valorMin ?? null) !== (valores.valorMin ?? null) || (atual.valorMax ?? null) !== (valores.valorMax ?? null);
      if (mudou) plano.atualizar.push({ id: it.id, ...valores });
    } else {
      plano.criar.push(valores);
    }
  }
  plano.inativar = atuais.filter((a) => !usados.has(a.id)).map((a) => a.id);
  return { ok: true, plano };
}
