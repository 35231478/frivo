/**
 * FRIVO IA, FASE 3 (item 7) — a margem que fecha, no servidor: os orçamentos aprovados e recusados da PRÓPRIA empresa
 * (últimos 24 meses), com a margem calculada como no formulário (lib/orcamentos/estoque-margem): venda sem ISS menos o
 * custo dos materiais (o copiado no orçamento) e dos produtos (o custo médio NA DATA do orçamento, das entradas de
 * estoque). Orçamento com item sem custo fica fora: a margem dele seria inventada.
 *
 * Só quem pode ver custo e margem recebe isto (a rota confere). Nada vai à IA: é conta, não palpite.
 */
import { prisma } from "@/lib/prisma";
import { custoMedioMovel, type EntradaComCusto } from "@/lib/estoque/regras";
import { custosDoOrcamento, resumoMargem } from "@/lib/orcamentos/estoque-margem";
import {
  MESES_HISTORICO, ORCAMENTOS_MAX, margensParaOrcamento, type OrcamentoDecidido,
} from "@/lib/ia/orcamento/margem-que-fecha";

const GANHOS = ["APROVADO", "CONVERTIDA"] as const;
const PERDIDOS = ["REPROVADO"] as const;

const tipoDoServico = (s: { descricao: string; servico: { nome: string; categoria: string | null } | null }) =>
  s.servico ? (s.servico.categoria?.trim() || s.servico.nome) : null;

/** Os orçamentos decididos da empresa, com a margem de cada um (só os de margem conhecida) */
export async function orcamentosDecididos(empresaId: string, agora: Date = new Date()): Promise<OrcamentoDecidido[]> {
  const desde = new Date(agora);
  desde.setMonth(desde.getMonth() - MESES_HISTORICO);
  const os = await prisma.orcamento.findMany({
    where: { empresaId, status: { in: [...GANHOS, ...PERDIDOS] }, criadoEm: { gte: desde } },
    orderBy: { criadoEm: "desc" }, take: ORCAMENTOS_MAX,
    select: {
      id: true, status: true, criadoEm: true, clienteId: true, totalGeral: true, valorIss: true, despesas: { where: { frete: true }, select: { valorTotal: true } },
      cliente: { select: { nome: true, nomeFantasia: true } },
      servicos: { select: { descricao: true, servico: { select: { nome: true, categoria: true } }, materiais: { select: { custoUnit: true, quantidade: true } } } },
      produtos: { select: { produtoId: true, quantidade: true, materialId: true } },
    },
  });
  if (!os.length) return [];

  // O custo médio de cada produto NA DATA de cada orçamento: uma consulta só das entradas, a conta em memória
  const ids = [...new Set(os.flatMap((o) => o.produtos.filter((p) => !p.materialId && p.produtoId).map((p) => p.produtoId!)))];
  const entradas = new Map<string, (EntradaComCusto & { data: Date })[]>();
  if (ids.length) {
    const movs = await prisma.movimentacaoEstoque.findMany({
      where: { empresaId, produtoId: { in: ids }, tipo: "ENTRADA", custoUnitario: { not: null }, quantidade: { gt: 0 } },
      orderBy: [{ data: "asc" }, { criadoEm: "asc" }, { id: "asc" }],
      select: { produtoId: true, data: true, quantidade: true, custoUnitario: true, saldoApos: true },
    });
    for (const m of movs) {
      const l = entradas.get(m.produtoId) ?? [];
      l.push({ data: m.data, quantidade: Number(m.quantidade), custoUnitario: Number(m.custoUnitario), saldoApos: Number(m.saldoApos) });
      entradas.set(m.produtoId, l);
    }
  }
  const custoNaData = (produtoId: string, data: Date) => {
    const l = entradas.get(produtoId);
    return l ? custoMedioMovel(l.filter((e) => e.data < data)) : null;
  };

  const lista: OrcamentoDecidido[] = [];
  for (const o of os) {
    const custos = custosDoOrcamento({
      produtos: o.produtos.map((p) => ({ catalogoId: p.produtoId, quantidade: p.quantidade, derivada: !!p.materialId })),
      servicos: o.servicos.map((s) => ({ materiais: s.materiais.map((m) => ({ custoUnit: m.custoUnit == null ? null : Number(m.custoUnit), quantidade: m.quantidade })) })),
    }, (id) => custoNaData(id, o.criadoEm));
    // O frete é repasse: não é lucro, como no formulário
    const frete = o.despesas.reduce((s, d) => s + Number(d.valorTotal), 0);
    const r = resumoMargem(Number(o.totalGeral) - Number(o.valorIss) - frete, custos);
    // Margem conhecida: tem custo, nenhum item sem custo e houve venda
    if (r.semCusto > 0 || !(r.custo > 0) || !(r.venda > 0) || r.margem == null) continue;
    lista.push({
      id: o.id, ganho: (GANHOS as readonly string[]).includes(o.status), margem: r.margem,
      clienteId: o.clienteId, clienteNome: o.cliente?.nomeFantasia || o.cliente?.nome || "Cliente",
      tipos: [...new Set(o.servicos.map(tipoDoServico).filter((t): t is string => !!t))],
    });
  }
  return lista;
}

/** A margem que fecha para um orçamento: do cliente, de cada tipo de serviço dele e da empresa */
export async function margemQueFechaDoOrcamento(empresaId: string, orcamentoId: string) {
  const o = await prisma.orcamento.findFirst({
    where: { id: orcamentoId, empresaId },
    select: { id: true, clienteId: true, cliente: { select: { nome: true, nomeFantasia: true } }, servicos: { select: { descricao: true, servico: { select: { nome: true, categoria: true } } } } },
  });
  const decididos = await orcamentosDecididos(empresaId);
  return margensParaOrcamento(decididos, {
    id: orcamentoId, clienteId: o?.clienteId ?? null, clienteNome: o?.cliente ? o.cliente.nomeFantasia || o.cliente.nome : null,
    tipos: (o?.servicos ?? []).map(tipoDoServico).filter((t): t is string => !!t),
  });
}
