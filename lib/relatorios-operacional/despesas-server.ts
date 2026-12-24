/**
 * RELATÓRIOS DO OPERACIONAL › DESPESAS: as despesas de campo do período, em reais, e as listas.
 *
 * São as da tela Despesas de campo (lib/execucao/despesas), pelo dia da despesa, menos as recusadas. A paga pelo
 * colaborador está reembolsada quando a conta a pagar do reembolso está paga (lib/tecnico/despesas › situacaoDespesa);
 * antes disso, está pendente. Total = reembolsado + pendente + pago pela empresa.
 *
 * Só para quem vê o Financeiro (./acesso), como a tela Despesas de campo.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { categoriaNoSql } from "@/lib/execucao/categoria-despesa";
import { CATEGORIAS_DESPESA, NOME_CATEGORIA, situacaoDespesa, type CategoriaDespesa } from "@/lib/tecnico/despesas";
import type { RecorteLista, SituacaoDespesa } from "./abas";
import type { ContextoRelatorio } from "./contexto";
import { despesasDosOrcamentos } from "./orcamentos-server";

export interface SomaDespesas { quantas: number; valor: number }
export interface GrupoDespesas extends SomaDespesas { id: string; nome: string }
export interface PainelDespesas {
  total: SomaDespesas; reembolsadas: SomaDespesas; pendentes: SomaDespesas; empresa: SomaDespesas;
  /** Das pendentes, as que ainda esperam a aprovação */
  aguardando: number;
  porTipo: GrupoDespesas[]; porColaborador: GrupoDespesas[];
}

/** Os valores em centavos, para a soma fechar */
interface DespesaLida { id: string; tecnicoId: string; tecnico: string; categoria: string; centavos: number; situacao: SituacaoDespesa; aguardando: boolean }

const nomeDoTipo = (c: string) => NOME_CATEGORIA[c as CategoriaDespesa] ?? c;
/** As opções do filtro Tipo de despesa */
export const TIPOS_DE_DESPESA = CATEGORIAS_DESPESA.map((c) => ({ value: c.id as string, label: c.nome as string }));

async function lerDespesas(ctx: ContextoRelatorio): Promise<DespesaLida[]> {
  const { empresaId, filtros: { clienteId, tecnicoIds, categoria, periodo: { dias } } } = ctx;
  const lidas = await prisma.$queryRaw<{ id: string; tecnicoId: string; tecnico: string; categoria: string; centavos: number; pagamento: string; status: string; conta: string | null }[]>`
    SELECT d.id, d.tecnico_id AS "tecnicoId", t.nome AS tecnico, d.categoria, (d.valor * 100)::float8 AS centavos, d.pagamento, d.status, coalesce(r.status, c.status)::text AS conta
    FROM (SELECT id, empresa_id, tecnico_id, ${categoriaNoSql(Prisma.sql`categoria`)} AS categoria, valor, pagamento, status, data, ordem_servico_id, reembolso_conta_id, conta_pagar_id FROM despesas_campo) d JOIN tecnicos t ON t.id = d.tecnico_id
      LEFT JOIN contas_pagar r ON r.id = d.reembolso_conta_id LEFT JOIN contas_pagar c ON c.id = d.conta_pagar_id
    WHERE d.empresa_id = ${empresaId} AND d.status <> 'RECUSADA'
      ${dias?.de ? Prisma.sql`AND d.data >= ${dias.de}::date` : Prisma.empty} ${dias?.ate ? Prisma.sql`AND d.data <= ${dias.ate}::date` : Prisma.empty}
      ${tecnicoIds.length ? Prisma.sql`AND d.tecnico_id = ANY(${tecnicoIds}::text[])` : Prisma.empty} ${categoria ? Prisma.sql`AND d.categoria = ${categoria}` : Prisma.empty}
      ${clienteId ? Prisma.sql`AND EXISTS (SELECT 1 FROM ordens_servico o WHERE o.id = d.ordem_servico_id AND o.cliente_id = ${clienteId})` : Prisma.empty}
    ORDER BY d.data DESC, d.id DESC`;
  return lidas.map((d) => {
    const situacao = situacaoDespesa({ status: d.status, pagamento: d.pagamento, contaPaga: d.conta === "PAGO_TOTAL" });
    return {
      id: d.id, tecnicoId: d.tecnicoId, tecnico: d.tecnico, categoria: d.categoria, centavos: Math.round(d.centavos), aguardando: situacao === "PENDENTE",
      situacao: d.pagamento === "EMPRESA" ? "des-empresa" : situacao === "REEMBOLSADA" ? "des-reembolsadas" : "des-pendentes",
    };
  });
}

const somar = (l: readonly DespesaLida[]): SomaDespesas => ({ quantas: l.length, valor: l.reduce((s, d) => s + d.centavos, 0) / 100 });

function agrupar(l: readonly DespesaLida[], chave: (d: DespesaLida) => string, nome: (d: DespesaLida) => string): GrupoDespesas[] {
  const g = new Map<string, DespesaLida[]>();
  for (const d of l) { const k = chave(d); const x = g.get(k); if (x) x.push(d); else g.set(k, [d]); }
  return [...g].map(([id, ds]) => ({ id, nome: nome(ds[0]), ...somar(ds) })).sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome, "pt-BR"));
}

export async function painelDespesas(ctx: ContextoRelatorio): Promise<PainelDespesas> {
  const l = await lerDespesas(ctx);
  const da = (s: DespesaLida["situacao"]) => l.filter((d) => d.situacao === s);
  return {
    total: somar(l), reembolsadas: somar(da("des-reembolsadas")), pendentes: somar(da("des-pendentes")), empresa: somar(da("des-empresa")), aguardando: da("des-pendentes").filter((d) => d.aguardando).length,
    porTipo: agrupar(l, (d) => d.categoria, (d) => nomeDoTipo(d.categoria)), porColaborador: agrupar(l, (d) => d.tecnicoId, (d) => d.tecnico),
  };
}

export interface PainelDespesasNaTela extends PainelDespesas {
  /** null = sem acesso aos orçamentos, ou com um filtro que o orçamento não tem (Colaborador, Tipo de despesa) */
  orcamentos: { quantos: number; valor: number } | null;
}
export async function painelDespesasDaTela(ctx: ContextoRelatorio, veOrcamentos: boolean): Promise<PainelDespesasNaTela> {
  const { tecnicoIds, categoria } = ctx.filtros;
  const [painel, orcamentos] = await Promise.all([painelDespesas(ctx), veOrcamentos && !tecnicoIds.length && !categoria ? despesasDosOrcamentos(ctx) : null]);
  return { ...painel, orcamentos };
}

/* ───────── a lista ───────── */

export interface LinhaDespesaRelatorio {
  id: string; dia: string; tecnicoId: string; colaborador: string; categoria: string; tipo: string; descricao: string | null; os: string | null; cliente: string | null;
  situacao: SituacaoDespesa; aguardando: boolean; valor: number;
}

export async function listaDeDespesas(ctx: ContextoRelatorio, r: RecorteLista): Promise<{ todas: DespesaLida[]; valor: number; detalhar: (l: DespesaLida[]) => Promise<LinhaDespesaRelatorio[]> }> {
  const todas = (await lerDespesas(ctx)).filter((d) => (r.lista === "des-total" || (r.lista === "des-aprovar" ? d.situacao === "des-pendentes" && d.aguardando : d.situacao === r.lista)) && (!r.cat || d.categoria === r.cat) && (!r.colab || d.tecnicoId === r.colab));
  return {
    todas, valor: somar(todas).valor,
    detalhar: async (l) => {
      const de = new Map<string, { data: Date; descricao: string | null; ordemServico: { numero: string; chamadoNumero: string | null; cliente: { nome: string; nomeFantasia: string | null } } | null }>();
      for (let i = 0; i < l.length; i += 5000) {
        for (const d of await prisma.despesaCampo.findMany({
          where: { empresaId: ctx.empresaId, id: { in: l.slice(i, i + 5000).map((x) => x.id) } },
          select: { id: true, data: true, descricao: true, ordemServico: { select: { numero: true, chamadoNumero: true, cliente: { select: { nome: true, nomeFantasia: true } } } } },
        })) de.set(d.id, d);
      }
      return l.flatMap((x) => {
        const d = de.get(x.id), os = d?.ordemServico;
        return d ? [{
          id: x.id, dia: chaveDiaCivil(d.data), tecnicoId: x.tecnicoId, colaborador: x.tecnico, categoria: x.categoria, tipo: nomeDoTipo(x.categoria), descricao: d.descricao,
          os: os ? os.chamadoNumero ?? os.numero : null, cliente: os ? os.cliente.nomeFantasia || os.cliente.nome : null, situacao: x.situacao, aguardando: x.aguardando, valor: x.centavos / 100,
        }] : [];
      });
    },
  };
}
