import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { periodoTela } from "@/lib/periodo";
import { lerPaginacao, paginaValida, um } from "@/lib/listagem";
import { extratoDaEmpresa } from "@/lib/financeiro/extrato-server";
import { ExtratoView } from "@/components/financeiro/extrato-view";

export const metadata: Metadata = { title: "Extrato" };

/**
 * Extrato de movimentações (docs/fluxo-extrato/proposta.md, Parte 2): receitas e despesas, realizadas e em aberto, por
 * data e com o saldo das contas escolhidas. A permissão é a do Fluxo de caixa (pergunta 6).
 */
export default async function ExtratoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session!.user!;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  const [e, categorias, centros] = await Promise.all([
    extratoDaEmpresa(empresaId, sp),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true }, orderBy: { nome: "asc" } }),
    prisma.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
  ]);
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const total = e.visiveis.length;
  const pagina = paginaValida(pedida, porPagina, total);
  const linhas = e.visiveis.slice((pagina - 1) * porPagina, pagina * porPagina);

  return (
    <ExtratoView
      linhas={linhas.map((l) => ({
        id: l.id, origem: l.origem, tipo: l.tipo, dia: l.dia, valor: l.valor, saldo: l.saldo, realizada: l.realizada,
        situacao: l.situacao, status: l.status, numero: l.numero, descricao: l.descricao, nome: l.nome, href: l.href,
        categoriaId: l.categoriaId, categoria: l.categoria, centroCustoId: l.centroCustoId, contaBancariaId: l.contaBancariaId, parcial: l.parcial,
      }))}
      totais={e.totais}
      periodo={periodoTela(e.periodo)}
      filtros={{ q: um(sp.q), card: um(sp.card), categoria: um(sp.categoria), centro: um(sp.centro), situacao: um(sp.situacao), tipo: um(sp.tipo) }}
      contas={e.contas.filter((c) => c.ativo).map((c) => ({ id: c.id, nome: c.nome }))}
      escolhidas={[...e.escolhidas]}
      categorias={categorias} centros={centros}
      total={total} pagina={pagina} porPagina={porPagina} ordem={e.ordem}
      saldoAnterior={e.saldoAnterior} saldoFinal={e.saldoFinal}
      podeReceber={pode(u.permissoes, "financeiro", "contasReceber", u.role)}
      podeVerPagar={pode(u.permissoes, "financeiro", "visualizar", u.role)}
    />
  );
}
