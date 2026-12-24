/**
 * Impostos por nota (Relatórios › Fiscal; Frente E, item 8): cada NFS-e autorizada no período com o ISS e as retenções
 * federais (PIS, COFINS, IRRF, CSLL e INSS) que ela levou, como o Conta Azul mostra.
 *
 *  - ISS: a alíquota da nota sobre a base (serviços − desconto), a mesma conta do painel "Totais da nota fiscal"
 *    (lib/nfse/totais-nota.ts). Retido pelo tomador ou a recolher pela empresa;
 *  - Federais: a nota não guarda os valores; eles saem das alíquotas da fatura (medição), repartidos pelos itens de
 *    serviço com a parte do desconto, em centavos exatos: as MESMAS funções da emissão (lib/nfse/nota.ts e
 *    lib/nfse/retencoes-nota.ts), então o valor é o que foi na nota. A nota soma a parte dos itens dela;
 *  - Líquido: a base menos o que subtrai na nota (as federais e o ISS quando retido).
 * Só as notas autorizadas (a cancelada e a rejeitada não geram imposto). Regras puras; o servidor em
 * impostos-notas-server.ts.
 */
import { ratearDesconto } from "@/lib/nfse/nota";
import { retencoesPorItem, somarRetencoes, type ChaveFederal } from "@/lib/nfse/retencoes-nota";
import { totaisDaNota } from "@/lib/nfse/totais-nota";
import { detalharRetencoes, type FaturaComRetencao, type ItemComRetencao } from "@/lib/financeiro/retencao-por-servico";
import type { RelatorioTabela } from "@/lib/relatorios/tabela";

export const TITULO_IMPOSTOS_NOTAS = "Impostos por nota fiscal";
export const SUB_IMPOSTOS_NOTAS = "O ISS e as retenções federais de cada NFS-e autorizada no período.";
export const URL_IMPOSTOS_NOTAS = "/financeiro/relatorios/impostos-notas";
export const API_IMPOSTOS_NOTAS = "/api/financeiro/relatorios/impostos-notas";
export const AJUDA_IMPOSTOS_NOTAS =
  "ISS: a alíquota da nota sobre os serviços menos o desconto. PIS, COFINS, IRRF, CSLL e INSS: as alíquotas da fatura, repartidas pelos itens da nota como na emissão. Só notas autorizadas.";

/** A ordem das colunas (a do pedido: ISS, PIS, Cofins, IRRF, CSLL, INSS) */
export const FEDERAIS: readonly { chave: ChaveFederal; rotulo: string }[] = [
  { chave: "pis", rotulo: "PIS" },
  { chave: "cofins", rotulo: "COFINS" },
  { chave: "ir", rotulo: "IRRF" },
  { chave: "csll", rotulo: "CSLL" },
  { chave: "inss", rotulo: "INSS" },
];

export const FILTROS_ISS = ["retido", "recolher"] as const;
export type FiltroIss = (typeof FILTROS_ISS)[number];
export const ROTULO_FILTRO_ISS: Record<FiltroIss, string> = { retido: "ISS retido pelo tomador", recolher: "ISS a recolher" };
export const filtroIssDaUrl = (v: string | null | undefined): FiltroIss | null => ((FILTROS_ISS as readonly string[]).includes(v ?? "") ? (v as FiltroIss) : null);

export type Federais = Record<ChaveFederal, number>;
const zeradas = (): Federais => ({ pis: 0, cofins: 0, ir: 0, csll: 0, inss: 0 });
const cent = (v: number) => Math.round(v * 100);

/** A fatura como a emissão a lê: os itens na ordem, o valor e o líquido, as alíquotas das retenções */
export interface FaturaDaNota {
  valorTotal: number;
  valorLiquido: number;
  itens: (ItemComRetencao & { id: string; tipo: string | null; valorTotal: number })[];
  /** A soma do que a fatura retém: diz se cada serviço retém o seu (retencao-por-servico) */
  valorRetencoes?: unknown;
  retencoes: Partial<Record<string, number | null>>;
}

/**
 * As retenções federais de cada item da fatura, como a emissão calcula (agruparNotas): o desconto da fatura rateado
 * por todos os itens; a base de cada item de serviço com a parte dele; as retenções da fatura repartidas pelas bases.
 */
export function federaisPorItem(f: FaturaDaNota): Map<string, Federais> {
  const valores = f.itens.map((i) => i.valorTotal);
  const descontos = ratearDesconto(valores, f.valorTotal - f.valorLiquido);
  const bases = f.itens.map((i, k) => ((i.tipo ?? "SERVICO") === "SERVICO" && i.valorTotal > 0 ? Math.max(cent(i.valorTotal - descontos[k]), 0) / 100 : 0));
  const fatura = detalharRetencoes({ valorTotal: f.valorTotal, valorLiquido: f.valorLiquido, itens: f.itens, valorRetencoes: f.valorRetencoes, ...f.retencoes } as FaturaComRetencao);
  const porItem = retencoesPorItem(bases, fatura);
  return new Map(f.itens.map((it, k) => {
    const v = zeradas();
    for (const r of porItem[k]) v[r.chave] = r.valor;
    return [it.id, v];
  }));
}

/** As federais da nota: a soma das partes dos itens da fatura que estão nela (sem item ligado, nada) */
export function federaisDaNota(itensDaNota: readonly (string | null)[], porItem: ReadonlyMap<string, Federais>): Federais {
  const listas = itensDaNota.flatMap((id) => {
    const f = id ? porItem.get(id) : undefined;
    return f ? [FEDERAIS.map((d) => ({ chave: d.chave, rotulo: d.rotulo, aliquota: 0, valor: f[d.chave] }))] : [];
  });
  const v = zeradas();
  for (const r of somarRetencoes(listas)) v[r.chave] = r.valor;
  return v;
}

export interface NotaImpostosEntrada {
  id: string;
  numero: string | null;
  /** AAAA-MM-DD (a autorização) */
  dia: string;
  clienteId: string;
  cliente: string;
  fatura: { id: string; rotulo: string } | null;
  valorServicos: number;
  valorDesconto: number;
  aliquotaIss: number | null;
  issRetido: boolean;
  federais: Federais;
}

export interface LinhaImpostos extends NotaImpostosEntrada {
  base: number;
  iss: number;
  totalRetido: number;
  liquido: number;
}

export interface TotaisImpostos {
  notas: number;
  valorServicos: number;
  desconto: number;
  base: number;
  iss: number;
  issRetido: number;
  issRecolher: number;
  federais: Federais;
  totalFederais: number;
  totalRetido: number;
  liquido: number;
}

export function montarImpostosNotas(notas: readonly NotaImpostosEntrada[], filtro: FiltroIss | null = null): { linhas: LinhaImpostos[]; total: TotaisImpostos } {
  const linhas = notas
    .map((n) => {
      const retencoes = FEDERAIS.map((d) => ({ chave: d.chave, rotulo: d.rotulo, aliquota: 0, valor: n.federais[d.chave] })).filter((r) => r.valor > 0);
      const t = totaisDaNota({ valorServicos: n.valorServicos, valorDesconto: n.valorDesconto, aliquotaIss: n.aliquotaIss, issRetido: n.issRetido, retencoes });
      return { ...n, base: t.base, iss: t.iss, totalRetido: t.subtraem, liquido: t.liquido };
    })
    .filter((l) => !filtro || (filtro === "retido") === l.issRetido)
    .sort((a, b) => a.dia.localeCompare(b.dia) || (a.numero ?? "").localeCompare(b.numero ?? "", "pt-BR", { numeric: true }) || a.id.localeCompare(b.id));
  const s = (f: (l: LinhaImpostos) => number) => linhas.reduce((t, l) => t + cent(f(l)), 0) / 100;
  const federais = zeradas();
  for (const d of FEDERAIS) federais[d.chave] = s((l) => l.federais[d.chave]);
  return {
    linhas,
    total: {
      notas: linhas.length, valorServicos: s((l) => l.valorServicos), desconto: s((l) => l.valorDesconto), base: s((l) => l.base), iss: s((l) => l.iss),
      issRetido: s((l) => (l.issRetido ? l.iss : 0)), issRecolher: s((l) => (l.issRetido ? 0 : l.iss)),
      federais, totalFederais: s((l) => FEDERAIS.reduce((t, d) => t + l.federais[d.chave], 0)), totalRetido: s((l) => l.totalRetido), liquido: s((l) => l.liquido),
    },
  };
}

/* ── Endereços e arquivos ── */

/** "Situação da nota fiscal" (como no Conta Azul): as autorizadas (o padrão) ou as canceladas, com o que levavam */
export const SITUACOES_NOTA = ["autorizadas", "canceladas"] as const;
export type SituacaoNota = (typeof SITUACOES_NOTA)[number];
export const ROTULO_SITUACAO_NOTA: Record<SituacaoNota, string> = { autorizadas: "Autorizadas", canceladas: "Canceladas" };
export const situacaoNotaDaUrl = (v: string | null | undefined): SituacaoNota => (v === "canceladas" ? "canceladas" : "autorizadas");

export interface ParamsImpostos { iss?: string | null; situacao?: string | null; cliente?: string | null; mes?: string | null; de?: string | null; ate?: string | null; periodo?: string | null; ref?: string | null }

export function hrefImpostosNotas(p: ParamsImpostos = {}, formato?: string) {
  const q = new URLSearchParams();
  if (formato) q.set("formato", formato);
  for (const k of ["iss", "cliente", "mes", "de", "ate", "periodo", "ref"] as const) { const v = p[k]; if (v) q.set(k, v); }
  if (p.situacao === "canceladas") q.set("situacao", "canceladas");
  const s = q.toString();
  return `${formato ? API_IMPOSTOS_NOTAS : URL_IMPOSTOS_NOTAS}${s ? `?${s}` : ""}`;
}

/** "impostos-por-nota-2026-03", "impostos-por-nota-2026", "impostos-por-nota-2026-01-01-a-2026-03-31" */
export function arquivoImpostosNotas(dias: { de: string | null; ate: string | null } | null | undefined, mes?: string | null): string {
  const base = "impostos-por-nota";
  if (mes) return `${base}-${mes}`;
  if (dias?.de && dias?.ate) {
    if (dias.de.endsWith("-01-01") && dias.ate === `${dias.de.slice(0, 4)}-12-31`) return `${base}-${dias.de.slice(0, 4)}`;
    return `${base}-${dias.de}-a-${dias.ate}`;
  }
  return base;
}

export const dataBr = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
export const rotuloNota = (numero: string | null) => (numero ? `NFS-e ${numero}` : "NFS-e sem número");

/* ── O Exportar ── */

export function tabelaImpostosNotas(
  r: ReturnType<typeof montarImpostosNotas>,
  o: { rotuloPeriodo: string; filtro: FiltroIss | null; arquivo: string; situacao?: SituacaoNota; cliente?: string | null },
): RelatorioTabela {
  const t = r.total;
  return {
    titulo: TITULO_IMPOSTOS_NOTAS,
    filtros: [
      `Autorização: ${o.rotuloPeriodo}`, ...(o.filtro ? [ROTULO_FILTRO_ISS[o.filtro]] : []),
      ...(o.situacao === "canceladas" ? ["Situação da nota fiscal: Canceladas"] : []), ...(o.cliente ? [`Cliente: ${o.cliente}`] : []),
    ],
    secoes: [
      {
        titulo: "Notas",
        colunas: [
          { titulo: "Nota", largura: 14 }, { titulo: "Emissão", largura: 11 }, { titulo: "Cliente", largura: 28 },
          { titulo: "Serviços", tipo: "valor" }, { titulo: "Desconto", tipo: "valor" }, { titulo: "Base", tipo: "valor" },
          { titulo: "Alíq. ISS", tipo: "percentual" }, { titulo: "ISS", tipo: "valor" }, { titulo: "ISS retido", largura: 9 },
          ...FEDERAIS.map((d) => ({ titulo: d.rotulo, tipo: "valor" as const })),
          { titulo: "Total retido", tipo: "valor" }, { titulo: "Líquido", tipo: "valor" },
        ],
        linhas: [
          ...r.linhas.map((l) => ({
            celulas: [
              rotuloNota(l.numero), dataBr(l.dia), l.cliente, l.valorServicos, l.valorDesconto, l.base, l.aliquotaIss, l.iss, l.issRetido ? "Sim" : "Não",
              ...FEDERAIS.map((d) => l.federais[d.chave]), l.totalRetido, l.liquido,
            ],
          })),
          ...(r.linhas.length ? [{
            celulas: [`Total (${t.notas} ${t.notas === 1 ? "nota" : "notas"})`, null, null, t.valorServicos, t.desconto, t.base, null, t.iss, null, ...FEDERAIS.map((d) => t.federais[d.chave]), t.totalRetido, t.liquido],
            estilo: "total" as const,
          }] : []),
        ],
        vazio: "Nenhuma nota autorizada no período.",
      },
      {
        titulo: "Resumo dos impostos",
        colunas: [{ titulo: "Imposto", largura: 30 }, { titulo: "Valor", tipo: "valor" }],
        linhas: [
          { celulas: ["ISS a recolher", t.issRecolher] },
          { celulas: ["ISS retido pelo tomador", t.issRetido] },
          ...FEDERAIS.map((d) => ({ celulas: [`${d.rotulo} retido`, t.federais[d.chave]] })),
          { celulas: ["Total retido na fonte", t.totalRetido], estilo: "total" as const },
        ],
      },
    ],
    arquivo: o.arquivo,
  };
}
