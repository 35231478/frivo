/**
 * Reforma tributária (IBS e CBS na NFS-e) — os dados da EMPRESA.
 *
 * Fontes oficiais (nada aqui é inventado; o que não está nelas virou pergunta no PR):
 *  - Nota Técnica SE/CGNFS-e nº 009, v1.02 (NFS-e Nacional), item 2.4: os campos `regApIBSCBSSN`
 *    (prest/regTrib) e `cAtvSN` (serv/cServ), obrigatórios para o optante do Simples Nacional
 *    (opSimpNac = 3 ME/EPP ou 4 Optante pendente). O MEI (opSimpNac = 2) não informa nenhum dos dois.
 *    https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/rtc
 *  - LC 214/2025, art. 41, §§ 1º a 4º: o optante do Simples pode apurar IBS e CBS pelo regime regular.
 *
 * A NFS-e só passa a levar estes campos quando o ambiente nacional os aceitar (Release 4 da Sefin);
 * até lá eles ficam guardados aqui e a emissão de hoje não muda.
 */
import type { Regime } from "@/lib/nfse/regras";

/** A âncora da seção nos Dados fiscais (o aviso do topo abre a tela já nela) */
export const ANCORA_IBSCBS = "ibscbs";

/** Os códigos de `cAtvSN` da NT 009 v1.02 (Código da atividade do Simples Nacional, LC 123/2006), na ordem dela */
export const ATIVIDADES_SN = [
  { id: "7", label: "Serviços com ISS, tributados só pelo Anexo III",
    descricao: "Prestação de serviços, cessão de direitos, de uso ou de espaço com incidência do ISS, tributados exclusivamente pelo Anexo III." },
  { id: "8", label: "Serviços contábeis com ISS fixo (Anexo III)",
    descricao: "Prestação de serviços contábeis autorizados a pagar o ISS em valor fixo em guia do Município - Anexo III." },
  { id: "9", label: "Serviços sujeitos ao Fator R (Anexo III ou V)",
    descricao: "Prestação de serviços - Sujeitos ao Fator “R” – Anexo III ou V." },
  { id: "10", label: "Transporte municipal de passageiros, subitem 16.01 (Anexo III)",
    descricao: "Prestação de serviços de transporte municipal rodoviário, metroviário, ferroviário e aquaviário de passageiros relacionados no subitem 16.01 da lista anexa à LC 116/2003 - Anexo III." },
  { id: "11", label: "Locação de bens móveis e operações sem ISS (Anexo III)",
    descricao: "Locação de bens móveis e operações com serviços, bens imateriais e direitos, inclusive com bens imóveis, sem incidência de ISS - Anexo III." },
  { id: "12", label: "Construção civil, subitens 7.02 e 7.05 (Anexo III)",
    descricao: "Prestação de serviços da área da construção civil relacionados nos subitens 7.02 e 7.05 da lista anexa à LC 116/2003 - Anexo III." },
  { id: "13", label: "Construção civil, subitens 7.02 e 7.05 (Anexo IV)",
    descricao: "Prestação de serviços da área da construção civil relacionados nos subitens 7.02 e 7.05 da lista anexa à LC 116/2003 - Anexo IV." },
  { id: "14", label: "Serviços do Anexo IV",
    descricao: "Prestação de serviços - Anexo IV." },
  { id: "90", label: "Operações não tributadas",
    descricao: "Operações não tributadas." },
] as const;
export type AtividadeSn = (typeof ATIVIDADES_SN)[number]["id"];
export const ehAtividadeSn = (v: unknown): v is AtividadeSn => ATIVIDADES_SN.some((a) => a.id === v);
export const LABEL_ATIVIDADE_SN = Object.fromEntries(ATIVIDADES_SN.map((a) => [a.id, `${a.id} – ${a.label}`])) as Record<AtividadeSn, string>;

/** Os dois dados da empresa que a NT 009 pede ao optante do Simples Nacional (null = ainda não informado) */
export interface DadosIbsCbs {
  /** Sim = IBS e CBS pelo regime regular; Não = pelo Simples Nacional */
  ibscbsRegimeRegular: boolean | null;
  codigoAtividadeSn: string | null;
}

/**
 * A empresa precisa informar os dois dados? Só o Simples Nacional (ME/EPP). O MEI não informa
 * (NT 009: obrigatórios só com opSimpNac 3 ou 4), e Lucro Presumido ou Real já apuram pelo regime regular.
 */
export const pedeDadosIbsCbs = (regime: Regime | null | undefined) => regime === "SIMPLES_NACIONAL";

/** O que falta dos dados do IBS/CBS (vazio = nada a preencher) */
export function pendenciasIbsCbs(regime: Regime | null | undefined, d: Partial<DadosIbsCbs> | null | undefined): string[] {
  if (!pedeDadosIbsCbs(regime)) return [];
  const p: string[] = [];
  if (d?.ibscbsRegimeRegular == null) p.push("Regime regular do IBS/CBS");
  if (!ehAtividadeSn(d?.codigoAtividadeSn)) p.push("Código da atividade do Simples Nacional");
  return p;
}

/**
 * O aviso fino no topo do sistema: a empresa tem NFS-e configurada (já cadastrada no emissor)
 * e ainda falta algum dos dados do IBS/CBS.
 */
export function mostraAvisoIbsCbs(f: { emitenteCnpj?: string | null; regimeTributario?: string | null } & Partial<DadosIbsCbs> | null | undefined): boolean {
  if (!f?.emitenteCnpj) return false;
  return pendenciasIbsCbs(f.regimeTributario as Regime | null, f).length > 0;
}

/**
 * `regApIBSCBSSN` da NT 009 a partir do Sim/Não da tela: Não = 1 (IBS e CBS apurados pelo SN),
 * Sim = 3 (IBS e CBS apurados pelo regime regular). O código 2 (CBS pelo SN e IBS pelo regime regular)
 * não tem opção na tela: é uma das perguntas ao contador. null = não se aplica ou não informado.
 */
export function regimeApuracaoIbsCbsSn(regime: Regime | null | undefined, regular: boolean | null | undefined): 1 | 3 | null {
  if (!pedeDadosIbsCbs(regime) || regular == null) return null;
  return regular ? 3 : 1;
}
