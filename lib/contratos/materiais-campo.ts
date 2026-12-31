/**
 * PJ4.2 (item 17) — MATERIAL DE CAMPO NAS OS DE CONTRATO (regra pura; o banco está em ./materiais-campo-server).
 *
 * Cada contrato diz como o material que o técnico usa nas OS dele é cobrado (decisão do Zé: há clientes que recebem
 * UMA fatura com os materiais do mês somados e clientes em que a cobrança é à parte):
 *  - JUNTO_FATURA "Junto na fatura do mês": o material conferido entra na medição/fatura mensal do contrato, em
 *    linhas próprias (produto, quantidade, valor unitário da tabela de preço do cliente, total), somado à mensalidade;
 *  - A_PARTE "Cobrança à parte": vira uma cobrança avulsa separada (a fatura dos materiais da OS);
 *  - INCLUSO "Incluso no contrato": não se cobra.
 * Em todos, o material só entra DEPOIS de conferido pelo escritório (o mesmo "a conferir" da Leva I.2) e nada fatura
 * sozinho. Contrato sem a opção (nulo) = o comportamento de antes: a regra da OS/empresa (os que já existiam).
 */
import type { CobrancaMateriais } from "@/lib/orcamentos/materiais";
import { rotuloDaOs } from "@/lib/os/aceite";

export type ModoMateriaisCampo = "JUNTO_FATURA" | "A_PARTE" | "INCLUSO";
export const MODOS_MATERIAIS_CAMPO: readonly ModoMateriaisCampo[] = ["JUNTO_FATURA", "A_PARTE", "INCLUSO"];

export const ROTULO_CAMPO_CONTRATO = "Materiais usados nas OS deste contrato";
export const ROTULO_MODO: Record<ModoMateriaisCampo, string> = {
  JUNTO_FATURA: "Junto na fatura do mês",
  A_PARTE: "Cobrança à parte",
  INCLUSO: "Incluso no contrato",
};
export const DICA_MODO: Record<ModoMateriaisCampo, string> = {
  JUNTO_FATURA: "O material conferido entra na fatura mensal do contrato, em linhas próprias, somado à mensalidade.",
  A_PARTE: "O material conferido vira uma cobrança separada, feita na OS.",
  INCLUSO: "O material usado não é cobrado.",
};
/** O contrato que ainda não escolheu (os que já existiam): segue a regra de antes */
export const ROTULO_SEM_MODO = "Como antes (regra da empresa)";
export const DICA_SEM_MODO = "O contrato segue a regra de cobrança de materiais da empresa, como sempre foi. Escolha uma opção para definir só para este contrato.";

/** O filtro da lista de OS: as que têm material de campo esperando a conferência (`/ordens?material=conferir`) */
export const FILTRO_MATERIAL_CONFERIR = "conferir";
export const ROTULO_FILTRO_MATERIAL = "Material de campo a conferir";
export const DICA_FILTRO_MATERIAL = "OS com material lançado pelo técnico esperando a conferência do escritório: só entra na cobrança depois de conferido.";

export const ehModoMateriaisCampo = (v: unknown): v is ModoMateriaisCampo => typeof v === "string" && (MODOS_MATERIAIS_CAMPO as readonly string[]).includes(v);

/**
 * A opção que o contrato NOVO já traz marcada: a regra da empresa ("Cobrado à parte" ou "Incluso") e, no cobrado,
 * o jeito de faturar do cliente — fatura única do mês → junto na fatura; senão, à parte. Sempre dá para trocar.
 */
export function modoPadraoDoContrato(regraEmpresa: CobrancaMateriais | null | undefined, tipoFaturamentoCliente: string | null | undefined): ModoMateriaisCampo {
  if (regraEmpresa !== "A_PARTE") return "INCLUSO";
  return tipoFaturamentoCliente === "FATURA_UNICA" ? "JUNTO_FATURA" : "A_PARTE";
}

/**
 * A regra de cobrança que a OS do contrato usa para o material de campo: cobrado (vira item "a conferir") nos dois
 * modos que cobram; INCLUSO não cobra. null = o contrato não escolheu: vale a regra da OS/empresa (como antes).
 */
export function regraDoContrato(modo: ModoMateriaisCampo | null | undefined): CobrancaMateriais | null {
  if (!modo) return null;
  return modo === "INCLUSO" ? "INCLUSO" : "A_PARTE";
}

/** O material de campo desta OS vai pela fatura do mês do contrato (e não pela OS) */
export const vaiNaFaturaDoMes = (modo: ModoMateriaisCampo | null | undefined) => modo === "JUNTO_FATURA";
/** O material de campo desta OS é cobrado à parte, numa fatura própria feita na OS */
export const cobraAParte = (modo: ModoMateriaisCampo | null | undefined) => modo === "A_PARTE";
/**
 * O material de campo sai das contas do faturamento "normal" da OS (a consolidação do contrato puxa os serviços,
 * nunca estes materiais): ele tem caminho próprio quando o contrato escolheu como cobrá-lo.
 */
export const materialTemCaminhoProprio = (modo: ModoMateriaisCampo | null | undefined) => modo === "JUNTO_FATURA" || modo === "A_PARTE";

/** O contrato, no que decide o caminho do material de campo */
export interface ContratoDoMaterial { materiaisCampo?: string | null; materiaisCampoDesde?: Date | null }
/**
 * Este item da OS é cobrado pelo caminho próprio do contrato (fatura do mês ou fatura dos materiais), e por isso não
 * entra na medição da OS nem na consolidação. O material conferido antes de o contrato escolher a opção fica como sempre
 * foi (o caminho próprio não o leva: é o mesmo corte de `whereConferido`), e o que não é material de campo nunca sai.
 */
export function materialPeloContrato(
  item: { materialCampoId?: string | null; conferirCampo?: boolean; conferidoCampoEm?: Date | null }, contrato: ContratoDoMaterial | null | undefined,
): boolean {
  if (!item.materialCampoId || !contrato || !materialTemCaminhoProprio(contrato.materiaisCampo as ModoMateriaisCampo | null)) return false;
  if (item.conferirCampo || !contrato.materiaisCampoDesde) return true;
  return !!item.conferidoCampoEm && item.conferidoCampoEm >= contrato.materiaisCampoDesde;
}

export interface MaterialConferido {
  itemId: string; osId: string; osNumero: string; descricao: string; produtoId: string | null;
  quantidade: number; valorUnitario: number; valorTotal: number;
}

/** A linha da fatura de um material de campo: produto, quantidade, valor unitário e total (o que foi conferido) */
export function linhaDoMaterial(m: MaterialConferido) {
  return {
    tipo: "PRODUTO" as const, descricao: `${rotuloDaOs(m.osNumero)} — ${m.descricao}`.slice(0, 500), produtoId: m.produtoId,
    quantidade: m.quantidade, valorUnitario: m.valorUnitario, valorTotal: m.valorTotal, osItemId: m.itemId,
  };
}

export interface GrupoDaOs { osId: string; osNumero: string; itens: MaterialConferido[]; total: number }

/** A prévia: os materiais agrupados por OS (na ordem em que aparecem), com o total de cada OS */
export function agruparPorOs(materiais: MaterialConferido[]): GrupoDaOs[] {
  const grupos = new Map<string, GrupoDaOs>();
  for (const m of materiais) {
    const g = grupos.get(m.osId) ?? { osId: m.osId, osNumero: m.osNumero, itens: [], total: 0 };
    g.itens.push(m);
    g.total = Math.round((g.total + m.valorTotal) * 100) / 100;
    grupos.set(m.osId, g);
  }
  return [...grupos.values()];
}

export const totalDosMateriais = (materiais: { valorTotal: number }[]) =>
  Math.round(materiais.reduce((s, m) => s + m.valorTotal, 0) * 100) / 100;

/**
 * A rotina automática do contrato não aprova nem envia sozinha a medição que leva material de campo: alguém confere
 * a prévia e envia (ou aprova). A pendência fica no painel do faturamento automático.
 */
export const MSG_ROTINA_MATERIAIS = "A medição leva material de campo: confira os materiais na medição e envie (ou aprove) para a rotina seguir.";
/**
 * O texto acima fica gravado na execução e a rotina compara por ele (as pendências abertas dependem disso): não muda.
 * Na tela, a pendência sai com o termo do glossário.
 */
export const textoDaPendencia = <T extends string | null | undefined>(erro: T): T | string =>
  erro === MSG_ROTINA_MATERIAIS ? "A fatura leva material de campo: confira os materiais nela e envie (ou aprove) para a rotina seguir." : erro;

export const MSG_FATURAR_MATERIAIS_SEM_MODO = "O contrato desta OS não cobra o material de campo à parte.";
export const MSG_NADA_A_FATURAR_MATERIAIS = "Nada a faturar: não há material de campo conferido ainda não cobrado nesta OS.";
export const MSG_MATERIAIS_A_CONFERIR = "Há material de campo a conferir nesta OS: confirme ou exclua da cobrança cada item antes de faturar os materiais.";

/** O aviso da OS de contrato, junto do material de campo: onde o material conferido vai ser cobrado */
export function avisoDoModoNaOs(modo: ModoMateriaisCampo | null | undefined): string | null {
  if (modo === "JUNTO_FATURA") return "Contrato com materiais junto na fatura do mês: o material conferido entra na próxima fatura do contrato.";
  if (modo === "A_PARTE") return "Contrato com cobrança à parte: o material conferido é faturado aqui, numa fatura só dos materiais.";
  if (modo === "INCLUSO") return "Contrato com material incluso: o uso em campo não é cobrado.";
  return null;
}

/**
 * A data a partir da qual a opção vale, ao salvar o contrato. Ausente: não mexe. Sair de "como antes" para uma opção:
 * agora. Trocar de uma opção para outra: a data fica. Voltar a "como antes": limpa (escolher de novo recomeça dali).
 */
export function materiaisCampoDesde(novo: ModoMateriaisCampo | null | undefined, atual: { materiaisCampo?: string | null; materiaisCampoDesde?: Date | null }, agora = new Date()): { materiaisCampoDesde?: Date | null } {
  if (novo === undefined) return {};
  if (novo === null) return { materiaisCampoDesde: null };
  if (atual.materiaisCampo && atual.materiaisCampoDesde) return {};
  return { materiaisCampoDesde: agora };
}
