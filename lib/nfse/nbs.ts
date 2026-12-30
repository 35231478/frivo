/**
 * NBS (Nomenclatura Brasileira de Serviços) na NFS-e do Padrão Nacional — regras puras (tela, emissão e testes).
 *
 * De onde vem cada regra (Anexo I v1.02 da NFS-e Nacional, de 10/12/2026, em produção; docs/ibscbs/nbs.md):
 *  - E0322: a nota que leva o grupo do IBS e da CBS precisa da NBS do serviço;
 *  - E0316: o código precisa estar na tabela oficial (Anexo B, NBS 2.0; lib/nfse/tabela-nbs, só no servidor);
 *  - E0318 e E0320: exportação e importação de serviço também pedem a NBS (o Frivo não emite essas notas).
 * A correlação oficial entre o item da LC 116 e a NBS (Anexo VIII) é referência: lista vários códigos por item, e o portal
 * diz que não há regra baseada nela. Aqui ela só vira SUGESTÃO; quem escolhe e confirma é uma pessoa.
 *
 * Qual NBS vale: a do cadastro do serviço; sem ela, o padrão do item da LC 116 (Dados fiscais › NBS por item).
 * Envio: desligado pela chave NFSE_NBS (lib/nfse/nbs-server). Desligada, a nota sai igual à de antes.
 */
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { normalizarLc116 } from "@/lib/nfse/servico";

/** NBS: 9 dígitos, com ou sem pontos (1.2001.60.00 → 120016000). O resto = null */
export function normalizarNbs(v: unknown): string | null {
  const t = typeof v === "string" ? v.trim() : "";
  const d = t.replace(/[.\s]/g, "");
  return /^\d{9}$/.test(d) ? d : null;
}

/** "120016000" → "1.2001.60.00" (só para mostrar; o que não tem 9 dígitos volta como está) */
export const formatarNbs = (v: string | null | undefined) =>
  v && /^\d{9}$/.test(v) ? `${v[0]}.${v.slice(1, 5)}.${v.slice(5, 7)}.${v.slice(7)}` : v ?? "";

export const ERRO_FORMATO_NBS = "NBS inválida. Use os 9 dígitos, no formato 1.2001.60.00.";
export const ERRO_FORA_DA_TABELA = "NBS fora da tabela oficial (Anexo B da NFS-e Nacional). Escolha um código da lista.";

/** O padrão de cada item da lista de serviços: "14.01" → "120016000" */
export type NbsPorItem = Readonly<Record<string, string>>;

export interface NbsDoServico {
  codigo: string;
  /** de onde veio: o cadastro do serviço ou o padrão do item */
  origem: "servico" | "item";
}

/** A NBS que vale para o serviço: a dele; sem ela, a do item da LC 116. Nenhuma das duas = null (falta definir) */
export function nbsDoServico(servico: { codigoNbs?: string | null; codigoLc116?: string | null } | null | undefined, porItem: NbsPorItem | null | undefined): NbsDoServico | null {
  const propria = normalizarNbs(servico?.codigoNbs);
  if (propria) return { codigo: propria, origem: "servico" };
  const item = normalizarLc116(servico?.codigoLc116).codigo;
  const doItem = item ? normalizarNbs(porItem?.[item]) : null;
  return doItem ? { codigo: doItem, origem: "item" } : null;
}

/** Com o envio ligado, a NBS que acompanha o grupo do IBS e da CBS na nota (codigo null = falta) */
export interface NbsNaNota { codigo: string | null; origem: NbsDoServico["origem"] | null; naTabela: boolean }
/** O que a montagem das notas recebe com o envio LIGADO (null/ausente = desligado: nada muda) */
export interface EnvioNbs { porItem: NbsPorItem; naTabela: (codigo: string) => boolean }

export function nbsNaNota(servico: Parameters<typeof nbsDoServico>[0], envio: EnvioNbs): NbsNaNota {
  const n = nbsDoServico(servico, envio.porItem);
  return n ? { ...n, naTabela: envio.naTabela(n.codigo) } : { codigo: null, origem: null, naTabela: false };
}

/** Dados fiscais já na seção "NBS por item da lista de serviços" */
export const ANCORA_NBS_ITENS = "nbs-por-item";
export const hrefNbsPorItem = () => `${hrefSecaoConfig("dados-fiscais")}#${ANCORA_NBS_ITENS}`;

/** O que falta na NBS de uma nota (null = pronta ou envio desligado). `noServico`: corrige-se no cadastro do serviço */
export function pendenciaNbs(n: NbsNaNota | null | undefined): { texto: string; noServico: boolean } | null {
  if (!n || (n.codigo && n.naTabela)) return null;
  if (!n.codigo) return { texto: "falta a NBS do serviço, obrigatória na nota com IBS e CBS", noServico: false };
  return { texto: `a NBS ${formatarNbs(n.codigo)} não está na tabela oficial`, noServico: n.origem === "servico" };
}

/* ───────── A tabela na tela ───────── */
export interface TabelaNbsTela {
  versao: string; data: string; versaoCorrelacao: string; dataCorrelacao: string;
  /** [código com 9 dígitos, descrição] */
  tabela: [string, string][];
  /** Item da LC 116 → códigos da correlação oficial */
  correlacao: Record<string, string[]>;
}

export const grupoSugestoes = (item: string) => `Sugestões para o item ${item} (correlação oficial)`;
export const GRUPO_TABELA = "Tabela NBS completa";

/** As opções da busca: primeiro as que a correlação oficial lista para o item, depois a tabela inteira (sem repetir) */
export function opcoesNbs(t: TabelaNbsTela | null, itemLc116: string | null | undefined) {
  if (!t) return [];
  const item = normalizarLc116(itemLc116).codigo;
  const sugeridas = new Set(item ? t.correlacao[item] ?? [] : []);
  const opcao = (grupo: string) => ([codigo, descricao]: [string, string]) => ({ codigo: formatarNbs(codigo), descricao, grupo });
  return [
    ...t.tabela.filter(([c]) => sugeridas.has(c)).map(opcao(grupoSugestoes(item ?? ""))),
    ...t.tabela.filter(([c]) => !sugeridas.has(c)).map(opcao(GRUPO_TABELA)),
  ];
}

/** O código escolhido não está entre os que a correlação oficial lista para o item (aviso, não trava) */
export function foraDaCorrelacao(t: TabelaNbsTela | null, itemLc116: string | null | undefined, codigo: string | null | undefined): boolean {
  const item = normalizarLc116(itemLc116).codigo, nbs = normalizarNbs(codigo);
  const lista = item ? t?.correlacao[item] : null;
  return !!nbs && !!lista && t!.tabela.some(([c]) => c === nbs) && !lista.includes(nbs);
}
export const descricaoNbs = (t: TabelaNbsTela | null, codigo: string | null | undefined) => {
  const nbs = normalizarNbs(codigo);
  return nbs ? t?.tabela.find(([c]) => c === nbs)?.[1] ?? null : null;
};
