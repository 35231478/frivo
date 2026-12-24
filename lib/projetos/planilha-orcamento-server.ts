/**
 * PROJETOS / OBRAS (D-52) — o orçamento de origem da obra como itens de planilha (só leitura: quem grava é a grade, no
 * Salvar planilha, com a versão e a trilha de sempre). Pede a permissão da planilha e a de ver o orçamento.
 */
import type { Session } from "next-auth";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { codigoDoProduto } from "@/lib/produtos/codigo";
import { custosAtuais } from "@/lib/projetos/custo-server";
import { gruposDoOrcamento, totalDosGrupos, type LinhaOrcamento } from "@/lib/projetos/planilha-orcamento";
import type { Planilha } from "@/lib/projetos/planilha";
import { ErroProjeto } from "@/lib/projetos/servidor";
import { filtroOrcamentos } from "@/lib/escopo/proprios";

export const MSG_SEM_ORCAMENTO = "A obra não tem orçamento de origem.";
type Usuario = NonNullable<Session["user"]>;

/** O orçamento de origem que a pessoa pode ver (a obra e o orçamento da mesma empresa); null = sem orçamento ou sem acesso */
export async function orcamentoDaObra(u: Usuario, projetoId: string): Promise<{ id: string; codigo: string } | null> {
  if (!pode(u.permissoes ?? null, "orcamentos", "visualizar", u.role ?? undefined)) return null;
  const p = await prisma.projeto.findFirst({ where: { id: projetoId, empresaId: u.empresaId, orcamentoId: { not: null } }, select: { orcamentoId: true } });
  if (!p?.orcamentoId) return null;
  return prisma.orcamento.findFirst({ where: { AND: [{ id: p.orcamentoId, empresaId: u.empresaId }, filtroOrcamentos(u)] }, select: { id: true, codigo: true } });
}

const n = (v: unknown) => Number(v ?? 0);

/** Os capítulos e itens que o orçamento oferece, com o total deles e o do orçamento (desconto e ISS ficam fora dos itens) */
export async function itensDoOrcamento(u: Usuario, projetoId: string, planilha: Planilha) {
  const orc = await orcamentoDaObra(u, projetoId);
  if (!orc) throw new ErroProjeto(null, MSG_SEM_ORCAMENTO, 404);
  const linha = { descricao: true, quantidade: true, valorUnitario: true, valorTotal: true } as const;
  const naProposta = { ...linha, ordem: true, pavimento: true, ambiente: true } as const;
  const produto = { select: { codigo: true, sku: true, unidade: true } } as const;
  const o = await prisma.orcamento.findUniqueOrThrow({
    where: { id: orc.id },
    select: {
      totalGeral: true,
      servicos: { orderBy: { ordem: "asc" }, select: { ...naProposta, servico: { select: { codigo: true, unidade: true } } } },
      produtos: { orderBy: { ordem: "asc" }, select: { ...naProposta, produtoId: true, produto } },
      despesas: { orderBy: { ordem: "asc" }, select: linha },
      // A peça vendida à parte já está nos produtos; aqui só o que vai dentro do serviço
      materiais: { where: { comportamento: "INCLUSO_NO_SERVICO", linhaProduto: { is: null } }, orderBy: { ordem: "asc" }, select: { descricao: true, unidade: true, quantidade: true, custoUnit: true, produtoId: true, produto, orcamentoServico: { select: { pavimento: true } } } },
    },
  });
  const base = (l: { descricao: string; quantidade: unknown; valorUnitario: unknown; valorTotal: unknown }): LinhaOrcamento =>
    ({ descricao: l.descricao, quantidade: n(l.quantidade), valorUnitario: n(l.valorUnitario), valorTotal: n(l.valorTotal) });
  const grupo = (l: { ordem: number; pavimento: string | null; ambiente: string | null }) => ({ ordem: l.ordem, pavimento: l.pavimento, ambiente: l.ambiente });
  const cod = (p: { sku: string | null; codigo: number | null } | null) => { const c = codigoDoProduto(p); return c === null ? null : String(c); };
  const ids = [...o.produtos, ...o.materiais].map((x) => x.produtoId).filter((x): x is string => !!x);
  // As etapas da obra só interessam ao custo: o material do pavimento vem ligado à etapa dele
  const [custos, etapas] = await Promise.all([
    planilha === "CUSTO" && ids.length ? custosAtuais(u.empresaId, ids) : {},
    planilha === "CUSTO" ? prisma.projetoEtapa.findMany({ where: { projetoId, empresaId: u.empresaId }, orderBy: { ordem: "asc" }, select: { id: true, nome: true } }) : [],
  ]);
  const grupos = gruposDoOrcamento(planilha, {
    servicos: o.servicos.map((s) => ({ ...base(s), ...grupo(s), codigo: s.servico?.codigo ?? null, unidade: s.servico?.unidade ?? null })),
    produtos: o.produtos.map((p) => ({ ...base(p), ...grupo(p), codigo: cod(p.produto), unidade: p.produto?.unidade ?? null, produtoId: p.produtoId })),
    despesas: o.despesas.map(base),
    materiais: o.materiais.map((m) => ({ descricao: m.descricao, unidade: m.unidade, quantidade: n(m.quantidade), custoUnit: m.custoUnit === null ? null : n(m.custoUnit), produtoId: m.produtoId, codigo: cod(m.produto), pavimento: m.orcamentoServico.pavimento })),
  }, custos, etapas);
  return { codigo: orc.codigo, grupos, total: totalDosGrupos(grupos), totalOrcamento: n(o.totalGeral) };
}
export type ItensDoOrcamento = Awaited<ReturnType<typeof itensDoOrcamento>>;
