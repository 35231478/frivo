/**
 * Situação dos orçamentos (Relatórios › Vendas; Frente E, item 9): os orçamentos criados no período em cada etapa do
 * ciclo (lib/orcamentos/ciclo: Rascunho, Enviado, Visualizado, Aprovado, Recusado, Vencido, Cancelado, Convertido),
 * com a quantidade, o valor e a taxa de aprovação. "Vencido" é o enviado que passou da validade sem resposta.
 *
 * Taxa de aprovação: aprovados e convertidos sobre os que tiveram desfecho (aprovados, convertidos, recusados e
 * vencidos), em quantidade e em valor. Rascunho, enviado, visualizado e cancelado não entram na conta.
 * Regras puras; o servidor em situacao-orcamentos-server.ts.
 */
import { ETAPAS_CICLO, LABELS_ETAPA, type EtapaCiclo } from "@/lib/orcamentos/ciclo";
import type { RelatorioTabela } from "@/lib/relatorios/tabela";

export const TITULO_SITUACAO_ORCAMENTOS = "Situação dos orçamentos";
export const SUB_SITUACAO_ORCAMENTOS = "Os orçamentos criados no período em cada etapa, com o valor e a taxa de aprovação.";
export const URL_SITUACAO_ORCAMENTOS = "/financeiro/relatorios/situacao-orcamentos";
export const API_SITUACAO_ORCAMENTOS = "/api/financeiro/relatorios/situacao-orcamentos";
export const AJUDA_SITUACAO_ORCAMENTOS =
  "Pela data de criação do orçamento. Vencido: enviado e sem resposta depois da validade. Taxa de aprovação: aprovados e convertidos sobre os que tiveram desfecho (aprovados, convertidos, recusados e vencidos). O valor é o total do orçamento.";
/** O cartão soma as duas etapas; o "Total aprovado" dos Relatórios do Operacional usa outra data */
export const AJUDA_ORCAMENTOS_APROVADOS =
  "As etapas Aprovado e Convertido, dos orçamentos criados no período. O Total aprovado dos Relatórios do Operacional conta pelo dia da aprovação.";

const APROVADOS: EtapaCiclo[] = ["APROVADO", "CONVERTIDO"];
const COM_DESFECHO: EtapaCiclo[] = ["APROVADO", "CONVERTIDO", "RECUSADO", "EXPIRADO"];

export const etapaDaUrl = (v: string | null | undefined): EtapaCiclo | null =>
  (ETAPAS_CICLO as readonly string[]).includes(v ?? "") ? (v as EtapaCiclo) : null;

export interface OrcamentoSituacao {
  id: string; codigo: string; nome: string; cliente: string; vendedor: string | null;
  /** AAAA-MM-DD */
  criadoEm: string; validade: string | null;
  etapa: EtapaCiclo; valor: number;
  /** Só no recusado: o que o cliente disse (no link) ou a equipe registrou */
  motivo?: string | null;
}

/** Um motivo dos perdidos: o que o cliente disse na recusa, ou o vencido sem resposta */
export interface MotivoPerdido { motivo: string; quantidade: number; valor: number }
export const MOTIVO_VENCEU = "Venceu sem resposta";
export const MOTIVO_NAO_INFORMADO = "Sem motivo informado";
const MOTIVOS_A_VISTA = 8;

/** Recusados e vencidos por motivo, o de maior quantidade primeiro. Textos iguais (sem diferença de maiúscula e ponto final) somam juntos */
export function motivosDosPerdidos(orcamentos: readonly Pick<OrcamentoSituacao, "etapa" | "valor" | "motivo">[]): MotivoPerdido[] {
  const soma = new Map<string, { motivo: string; q: number; v: number }>();
  for (const x of orcamentos) {
    if (x.etapa !== "RECUSADO" && x.etapa !== "EXPIRADO") continue;
    const motivo = x.etapa === "EXPIRADO" ? MOTIVO_VENCEU : (x.motivo ?? "").replace(/\s+/g, " ").trim().replace(/\.+$/, "") || MOTIVO_NAO_INFORMADO;
    const s = soma.get(motivo.toLocaleLowerCase("pt-BR")) ?? { motivo, q: 0, v: 0 };
    s.q += 1; s.v += cent(x.valor);
    soma.set(motivo.toLocaleLowerCase("pt-BR"), s);
  }
  const lista = [...soma.values()].sort((a, b) => b.q - a.q || b.v - a.v || a.motivo.localeCompare(b.motivo, "pt-BR"));
  const resto = lista.length > MOTIVOS_A_VISTA + 1 ? lista.splice(MOTIVOS_A_VISTA) : [];
  if (resto.length) lista.push({ motivo: `Outros ${resto.length} motivos`, q: resto.reduce((t, x) => t + x.q, 0), v: resto.reduce((t, x) => t + x.v, 0) });
  return lista.map((x) => ({ motivo: x.motivo, quantidade: x.q, valor: x.v / 100 }));
}

export interface EtapaResumo { etapa: EtapaCiclo; rotulo: string; quantidade: number; valor: number; percentual: number }

export interface SituacaoOrcamentos {
  /** As etapas com orçamento, na ordem do ciclo (antes do filtro) */
  etapas: EtapaResumo[];
  total: { quantidade: number; valor: number };
  /** Aprovados e convertidos sobre os que tiveram desfecho (null = nenhum desfecho) */
  aprovacao: { quantidade: number | null; valor: number | null };
  /** Por que os recusados e os vencidos do período não fecharam (antes do filtro) */
  motivos: MotivoPerdido[];
  /** Os orçamentos (da etapa escolhida, ou todos), o mais novo primeiro */
  orcamentos: OrcamentoSituacao[];
  etapa: EtapaCiclo | null;
}

const cent = (v: number) => Math.round(v * 100);
const um = (v: number) => Math.round(v * 10) / 10;

export function montarSituacaoOrcamentos(o: { orcamentos: readonly OrcamentoSituacao[]; etapa?: EtapaCiclo | null }): SituacaoOrcamentos {
  const soma = new Map<EtapaCiclo, { q: number; v: number }>();
  let q = 0, v = 0;
  for (const x of o.orcamentos) {
    const s = soma.get(x.etapa) ?? { q: 0, v: 0 };
    s.q += 1; s.v += cent(x.valor);
    soma.set(x.etapa, s);
    q += 1; v += cent(x.valor);
  }
  const etapas = ETAPAS_CICLO.filter((e) => soma.has(e)).map((e) => ({
    etapa: e, rotulo: LABELS_ETAPA[e], quantidade: soma.get(e)!.q, valor: soma.get(e)!.v / 100,
    percentual: q ? um((soma.get(e)!.q / q) * 100) : 0,
  }));
  const somar = (lista: EtapaCiclo[]) => lista.reduce((t, e) => ({ q: t.q + (soma.get(e)?.q ?? 0), v: t.v + (soma.get(e)?.v ?? 0) }), { q: 0, v: 0 });
  const aprov = somar(APROVADOS), desfecho = somar(COM_DESFECHO);
  const orcamentos = (o.etapa ? o.orcamentos.filter((x) => x.etapa === o.etapa) : [...o.orcamentos])
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm) || b.codigo.localeCompare(a.codigo, "pt-BR", { numeric: true }));
  return {
    etapas, total: { quantidade: q, valor: v / 100 },
    aprovacao: {
      quantidade: desfecho.q ? um((aprov.q / desfecho.q) * 100) : null,
      valor: desfecho.v ? um((aprov.v / desfecho.v) * 100) : null,
    },
    motivos: motivosDosPerdidos(o.orcamentos),
    orcamentos, etapa: o.etapa ?? null,
  };
}

export interface ParamsSituacaoOrcamentos { etapa?: string | null; mes?: string | null; de?: string | null; ate?: string | null; periodo?: string | null; ref?: string | null }

export function hrefSituacaoOrcamentos(p: ParamsSituacaoOrcamentos = {}, formato?: string): string {
  const q = new URLSearchParams();
  if (formato) q.set("formato", formato);
  for (const k of ["etapa", "mes", "de", "ate", "periodo", "ref"] as const) { const v = p[k]; if (v) q.set(k, v); }
  const s = q.toString();
  return `${formato ? API_SITUACAO_ORCAMENTOS : URL_SITUACAO_ORCAMENTOS}${s ? `?${s}` : ""}`;
}

export function arquivoSituacaoOrcamentos(dias: { de: string | null; ate: string | null } | null | undefined, mes?: string | null): string {
  const base = "situacao-orcamentos";
  if (mes) return `${base}-${mes}`;
  if (dias?.de && dias?.ate) {
    if (dias.de.endsWith("-01-01") && dias.ate === `${dias.de.slice(0, 4)}-12-31`) return `${base}-${dias.de.slice(0, 4)}`;
    return `${base}-${dias.de}-a-${dias.ate}`;
  }
  return base;
}

export const dataBr = (dia: string | null) => (dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}` : "");

/** O Exportar: o resumo por etapa (com a taxa de aprovação) e os orçamentos */
export function tabelaSituacaoOrcamentos(s: SituacaoOrcamentos, o: { rotuloPeriodo: string; arquivo: string }): RelatorioTabela {
  return {
    titulo: TITULO_SITUACAO_ORCAMENTOS,
    filtros: [
      `Criação: ${o.rotuloPeriodo}`,
      ...(s.etapa ? [`Etapa: ${LABELS_ETAPA[s.etapa]}`] : []),
    ],
    secoes: [
      {
        titulo: "Por etapa",
        colunas: [{ titulo: "Etapa", largura: 18 }, { titulo: "Orçamentos", tipo: "numero" }, { titulo: "% dos orçamentos", tipo: "percentual" }, { titulo: "Valor", tipo: "valor" }],
        linhas: [
          ...s.etapas.map((e) => ({ celulas: [e.rotulo, e.quantidade, e.percentual, e.valor] })),
          ...(s.etapas.length ? [{ celulas: ["Total", s.total.quantidade, 100, s.total.valor], estilo: "total" as const }] : []),
        ],
        vazio: "Nenhum orçamento criado no período.",
      },
      {
        titulo: "Taxa de aprovação",
        colunas: [{ titulo: "Taxa de aprovação", largura: 24 }, { titulo: "Aprovados e convertidos", largura: 24, tipo: "percentual" }],
        linhas: [
          { celulas: ["Em quantidade", s.aprovacao.quantidade] },
          { celulas: ["Em valor", s.aprovacao.valor] },
        ],
      },
      ...(s.motivos.length ? [{
        titulo: "Motivos dos perdidos",
        colunas: [{ titulo: "Motivo", largura: 40 }, { titulo: "Orçamentos", tipo: "numero" as const }, { titulo: "Valor", tipo: "valor" as const }],
        linhas: s.motivos.map((m) => ({ celulas: [m.motivo, m.quantidade, m.valor] })),
      }] : []),
      {
        titulo: "Orçamentos",
        larguraPrimeiraPdf: 60,
        colunas: [
          { titulo: "Código", largura: 10 }, { titulo: "Orçamento", largura: 30 }, { titulo: "Cliente", largura: 28 }, { titulo: "Vendedor", largura: 18 },
          { titulo: "Criado em", largura: 11 }, { titulo: "Validade", largura: 11 }, { titulo: "Etapa", largura: 12 }, { titulo: "Valor", tipo: "valor" },
        ],
        linhas: s.orcamentos.map((x) => ({ celulas: [x.codigo, x.nome, x.cliente, x.vendedor ?? "", dataBr(x.criadoEm), dataBr(x.validade), LABELS_ETAPA[x.etapa], x.valor] })),
        vazio: "Nenhum orçamento nesta etapa.",
      },
    ],
    arquivo: o.arquivo,
  };
}
