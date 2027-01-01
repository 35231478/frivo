/**
 * TERMOS ADITIVOS E APOSTILAS do contrato com órgão público ou Sistema S. Arquivo puro (tela, servidor e testes).
 * O termo é o registro do que foi assinado, com o antes e o depois. Quem muda o contrato continua sendo o Editar, o Renovar
 * e os Reajustes: o termo não mexe em cobrança nenhuma, só avisa enquanto o contrato ainda está como antes dele.
 */
import { z } from "zod";
import { diaCivilDeChave } from "@/lib/fuso";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";

export const TIPOS_ADITIVO = {
  PRAZO: "Prorrogação de prazo", ACRESCIMO: "Acréscimo de valor", SUPRESSAO: "Supressão de valor", PRAZO_E_VALOR: "Prazo e valor", APOSTILA: "Apostila (reajuste)",
} as const;
export type TipoAditivo = keyof typeof TIPOS_ADITIVO;
export const mudaPrazo = (t: string) => t === "PRAZO" || t === "PRAZO_E_VALOR";
export const mudaValor = (t: string) => t !== "PRAZO" && t !== "";

export const MOVIMENTOS = { ENTROU: "Entrou", SAIU: "Saiu" } as const;
export type Movimento = keyof typeof MOVIMENTOS;
/** Como o equipamento se chama no termo: o nome de sempre e o local */
export const nomeNoTermo = (e: Parameters<typeof nomeDoEquipamento>[0] & { unidade?: { nome: string } | null }) => [nomeDoEquipamento(e), e.unidade?.nome].filter(Boolean).join(" · ");
export interface EquipamentoDoTermo { equipamentoId: string; nome: string; movimento: Movimento }

const VALOR_MAX = 999_999_999_999;
const dia = z.preprocess((v) => v || null, z.string().refine((v) => diaCivilDeChave(v)?.toISOString().slice(0, 10) === v, "Data inválida. Confira o dia, o mês e o ano.").nullable());
const valor = z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number({ message: "Informe um valor" }).min(0, "Informe um valor a partir de zero").max(VALOR_MAX, "Valor muito alto").nullable());

/** O formulário chega em multipart (pode ter arquivo): tudo é texto, e a lista de equipamentos vem em JSON */
export const aditivoSchema = z.object({
  numero: z.string({ message: "Informe o número" }).trim().min(1, "Informe o número").max(80, "Use até 80 caracteres"),
  tipo: z.enum(["PRAZO", "ACRESCIMO", "SUPRESSAO", "PRAZO_E_VALOR", "APOSTILA"], { message: "Escolha o tipo" }),
  assinadoEm: dia,
  valeDesde: dia.refine((v) => !!v, "Informe a data").transform((v) => v as string),
  dataFimAnterior: dia, dataFimNova: dia, valorAnterior: valor, valorNovo: valor,
  equipamentos: z.preprocess((v) => { try { return typeof v === "string" && v ? JSON.parse(v) : []; } catch { return null; } },
    z.array(z.object({ equipamentoId: z.string().min(1).max(60), movimento: z.enum(["ENTROU", "SAIU"]) }), { message: "Lista de equipamentos inválida. Atualize a página e escolha de novo." }).max(500, "Use até 500 equipamentos")),
  motivo: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : null), z.string().max(1000, "Use até 1000 caracteres").nullable()),
}).superRefine((a, ctx) => {
  const erro = (campo: string, message: string) => ctx.addIssue({ code: "custom", path: [campo], message });
  if (mudaPrazo(a.tipo)) {
    if (!a.dataFimNova) erro("dataFimNova", "Informe o novo término");
    else if (a.dataFimAnterior && a.dataFimNova <= a.dataFimAnterior) erro("dataFimNova", "Informe um término depois do anterior.");
  }
  if (mudaValor(a.tipo)) {
    if (a.valorNovo == null) erro("valorNovo", "Informe o novo valor");
    else if (a.valorAnterior != null && a.tipo === "ACRESCIMO" && a.valorNovo <= a.valorAnterior) erro("valorNovo", "Informe um valor maior que o anterior.");
    else if (a.valorAnterior != null && a.tipo === "SUPRESSAO" && a.valorNovo >= a.valorAnterior) erro("valorNovo", "Informe um valor menor que o anterior.");
  }
}).transform((a) => ({
  // Só o que o tipo muda fica gravado: trocar o tipo no meio do preenchimento não deixa resto
  ...a, ...(mudaPrazo(a.tipo) ? {} : { dataFimAnterior: null, dataFimNova: null }), ...(mudaValor(a.tipo) ? {} : { valorAnterior: null, valorNovo: null }),
}));
export type AditivoEntrada = z.infer<typeof aditivoSchema>;

export interface AditivoParaVer {
  id: string; numero: string; tipo: TipoAditivo; assinadoEm: string | null; valeDesde: string; dataFimAnterior: string | null; dataFimNova: string | null;
  valorAnterior: number | null; valorNovo: number | null; equipamentos: EquipamentoDoTermo[]; motivo: string | null; arquivoNome: string | null;
}

/** O número sugerido: os termos e as apostilas têm contagem separada, como no órgão */
export function numeroSugerido(tipo: string, l: readonly Pick<AditivoParaVer, "tipo">[]): string {
  const apostila = tipo === "APOSTILA";
  const n = l.filter((a) => (a.tipo === "APOSTILA") === apostila).length + 1;
  return apostila ? `${n}ª Apostila` : `${n}º Termo Aditivo`;
}

/** Quanto o valor mudou, em % (com o sinal). null = sem o antes ou sem o depois */
export const variacao = (a: Pick<AditivoParaVer, "valorAnterior" | "valorNovo">): number | null =>
  a.valorAnterior && a.valorNovo != null ? Math.round(((a.valorNovo - a.valorAnterior) / a.valorAnterior) * 10_000) / 100 : null;

/**
 * O que o último termo mudou e o contrato ainda não acompanhou. Só quando o contrato está exatamente como antes do termo:
 * se já mudou para outra coisa (um reajuste depois, por exemplo), não há o que cobrar da pessoa.
 * O valor só é cobrado do dia em que o termo vale: avisar antes levaria a cobrar o valor novo adiantado. O prazo pode ser
 * renovado antes, então avisa desde o registro. Os equipamentos do termo são conferidos com os planos ativos (`noPlano`;
 * null = contrato sem plano), também do dia em que o termo vale.
 */
export function oQueFaltaNoContrato(l: readonly AditivoParaVer[], contrato: { dataFim: string | null; valorMensal: number | null }, hoje: string, noPlano: readonly string[] | null = null): { termo: string; falta: "PRAZO" | "VALOR" | "EQUIPAMENTOS" }[] {
  const ultimo = (f: (a: AditivoParaVer) => boolean) => l.filter(f).reduce<AditivoParaVer | null>((m, a) => (!m || a.valeDesde >= m.valeDesde ? a : m), null);
  const prazo = ultimo((a) => !!a.dataFimNova), valor = ultimo((a) => a.valorNovo != null && a.valeDesde <= hoje);
  const comEquip = ultimo((a) => a.equipamentos.length > 0 && a.valeDesde <= hoje);
  const faltaEquip = !!comEquip && !!noPlano && comEquip.equipamentos.some((e) => noPlano.includes(e.equipamentoId) !== (e.movimento === "ENTROU"));
  const centavos = (n: number | null) => (n == null ? null : Math.round(n * 100));
  return [
    ...(prazo && prazo.dataFimAnterior && prazo.dataFimAnterior === contrato.dataFim ? [{ termo: prazo.numero, falta: "PRAZO" as const }] : []),
    ...(valor && valor.valorAnterior != null && centavos(valor.valorAnterior) === centavos(contrato.valorMensal) && centavos(valor.valorNovo) !== centavos(contrato.valorMensal) ? [{ termo: valor.numero, falta: "VALOR" as const }] : []),
    ...(faltaEquip ? [{ termo: comEquip!.numero, falta: "EQUIPAMENTOS" as const }] : []),
  ];
}
