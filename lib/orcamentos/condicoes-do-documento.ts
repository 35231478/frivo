/** As linhas de "Condições" do documento do orçamento: o texto de cada uma, a partir dos campos. Regra pura, sem conta. */
import type { LinhaBanco } from "@/lib/orcamentos/dados-bancarios";

const t = (v: string | null | undefined) => (v ?? "").trim();
/** "Alvenaria" → "alvenaria"; a sigla fica ("ART", "NBR 16401") */
const comMinuscula = (v: string) => (/^\p{Lu}[\p{Lu}\d]/u.test(v) ? v : v.charAt(0).toLocaleLowerCase("pt-BR") + v.slice(1));
const comMaiuscula = (v: string) => v.charAt(0).toLocaleUpperCase("pt-BR") + v.slice(1);

/** Entrada e Saldo; com mais de uma parcela depois dela, "Parcela 1 de 3". Uma cobrança só: "Vencimento" */
export function nomeDaParcela(i: number, total: number, comEntrada: boolean): string {
  if (comEntrada && i === 0) return "Entrada";
  const posicao = comEntrada ? i : i + 1, quantas = comEntrada ? total - 1 : total;
  return quantas > 1 ? `Parcela ${posicao} de ${quantas}` : comEntrada ? "Saldo" : "Vencimento";
}

/** "Serviços, 90 dias; peças, 12 meses" */
export const textoDaGarantia = (servico: string | null | undefined, pecas: string | null | undefined): string =>
  comMaiuscula([t(servico) && `serviços, ${comMinuscula(t(servico))}`, t(pecas) && `peças, ${comMinuscula(t(pecas))}`].filter(Boolean).join("; "));

/** Os itens do "Não incluso" numa frase. Com vírgula solta dentro de algum, o separador vira ponto e vírgula */
export function textoDoNaoIncluso(linhas: readonly string[]): string {
  const itens = linhas.map((l) => t(l).replace(/[.;,]+$/, "")).filter(Boolean);
  const separador = itens.some((i) => i.replace(/\([^)]*\)/g, "").includes(",")) ? "; " : ", ";
  return itens.map((i, k) => (k ? comMinuscula(i) : comMaiuscula(i))).join(separador);
}

/** "Emergencial em até 4 horas, normal em até 48 horas, segunda a sexta, 8h às 18h" */
export function textoDoAtendimento(a: { prazoEmergencial?: number | null; prazoNormal?: number | null; horarioAtendimento?: string | null }): string {
  const ate = (h: number) => `em até ${h} ${h === 1 ? "hora" : "horas"}`;
  return comMaiuscula([
    a.prazoEmergencial != null && `emergencial ${ate(a.prazoEmergencial)}`, a.prazoNormal != null && `normal ${ate(a.prazoNormal)}`, t(a.horarioAtendimento),
  ].filter(Boolean).join(", "));
}

/** O documento separa por vírgula o que o resto do sistema separa por "·" ou "—" */
export const emVirgulas = (v: string): string => v.replace(/\s+[·—]\s+/g, ", ");

/** A conta e o favorecido, uma frase para cada. O banco que já se chama "Banco ..." não repete a palavra */
export const textosDoBanco = (linhas: readonly LinhaBanco[] | null): string[] =>
  (["conta", "favorecido"] as const).map((c) => (linhas ?? []).filter((l) => l.coluna === c).map((l) => (l.rotulo === "Banco" && /^(banco|bco)\b/i.test(l.valor) ? l.valor : `${l.rotulo} ${l.valor}`)).join(", ")).filter(Boolean);

/** O detalhe do item: cada texto termina em ponto, para um não emendar no outro */
export const comPonto = (v: string) => (/[.!?:;…]$/.test(v.trim()) ? v.trim() : `${v.trim()}.`);

/** A unidade como o cliente lê: "m2" → "m²" */
export const unidadeNoDocumento = (u: string | null | undefined) => (t(u) || "un").replace(/^(m|cm)2$/i, "$1²").replace(/^(m|cm)3$/i, "$1³");

/** "Mensais, no dia 5", "Trimestrais, 2 por período", "A cada 4 meses" */
export const textoDasVisitas = (periodicidade: string | null | undefined, dia?: number | null, porPeriodo?: number | null): string =>
  comMaiuscula([t(periodicidade).replace(/al$/, "ais"), dia && `no dia ${dia}`, porPeriodo && `${porPeriodo} por período`].filter(Boolean).join(", "));
