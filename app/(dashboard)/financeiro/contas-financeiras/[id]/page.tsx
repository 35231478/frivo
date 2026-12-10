import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { pode, type Acao } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { hojeBR, periodoTela } from "@/lib/periodo";
import { lerPaginacao, paginaValida, um } from "@/lib/listagem";
import { extratoDaEmpresa } from "@/lib/financeiro/extrato-server";
import { contasFinanceirasDaEmpresa } from "@/lib/financeiro/contas-financeiras-server";
import { ExtratoView } from "@/components/financeiro/extrato-view";
import { ContaFinanceiraTopo } from "@/components/financeiro/conta-financeira-topo";

export const metadata: Metadata = { title: "Conta financeira" };

/**
 * Detalhe da conta (docs/fluxo-extrato/proposta.md, Parte 6), como no Conta Azul: o topo (seletor de conta, Ações da
 * conta, mês e o Saldo atual no Frivo) e a aba Movimentações, que é o extrato da Parte 2 travado nesta conta, com as
 * mesmas colunas, ações e saldo. A aba Conciliações pendentes entra com a Parte 7 (F10). A permissão é a do extrato
 * (Fluxo de caixa, pergunta 6). Só a conta da empresa de quem chama.
 */
export default async function ContaFinanceiraPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const session = await exigirModuloNaPagina("financeiro");
  const u = session!.user!;
  const p = (m: string, a: Acao) => pode(u.permissoes, m, a, u.role);
  if (!p("financeiro", "fluxoCaixa")) redirect("/sem-permissao");
  const empresaId = u.empresaId;
  const agora = new Date();

  const [d, e, categorias, centros] = await Promise.all([
    contasFinanceirasDaEmpresa(empresaId, agora),
    extratoDaEmpresa(empresaId, sp, agora, undefined, { contaTravada: id }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true }, orderBy: { nome: "asc" } }),
    prisma.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
  ]);
  const conta = d.contas.find((c) => c.id === id);
  if (!conta) notFound();

  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const total = e.visiveis.length;
  const pagina = paginaValida(pedida, porPagina, total);
  const linhas = e.visiveis.slice((pagina - 1) * porPagina, pagina * porPagina);
  const hoje = hojeBR(agora);
  const periodo = periodoTela(e.periodo);

  return (
    <div className="space-y-4">
      <ContaFinanceiraTopo
        conta={conta} periodo={periodo} hoje={hoje}
        contas={d.contas.map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo, ativo: c.ativo }))}
        podeEditar={p("financeiro", "fluxoCaixa") || p("configuracoes", "gerenciar")}
      />
      <div role="tablist" aria-label="Detalhe da conta" className="flex gap-6 border-b border-surface-border">
        {/* Conciliações pendentes entra antes desta, com a Parte 7 */}
        <span role="tab" aria-selected className="-mb-px border-b-2 border-primary-600 px-1 pb-2 text-sm font-semibold text-primary-700" data-aba-conta="movimentacoes">Movimentações</span>
      </div>
      <ExtratoView
        contaTravada={{ id }}
        linhas={linhas.map((l) => ({
          id: l.id, origem: l.origem, tipo: l.tipo, dia: l.dia, valor: l.valor, saldo: l.saldo, realizada: l.realizada,
          situacao: l.situacao, numero: l.numero, descricao: l.descricao, nome: l.nome, parcela: l.parcela, href: l.href,
          categoriaId: l.categoriaId, categoria: l.categoria, centroCustoId: l.centroCustoId, contaId: l.contaId,
        }))}
        totais={e.totais}
        periodo={periodo}
        filtros={{ q: um(sp.q), card: um(sp.card), categoria: um(sp.categoria), centro: um(sp.centro), pessoa: um(sp.pessoa), situacao: um(sp.situacao), tipo: um(sp.tipo) }}
        contas={[]}
        escolhidas={[...e.escolhidas]}
        categorias={categorias} centros={centros} pessoas={e.pessoas}
        total={total} pagina={pagina} porPagina={porPagina} ordem={e.ordem}
        podeReceber={p("financeiro", "contasReceber")}
        podeVerPagar={p("financeiro", "visualizar")}
        contasTransferencia={d.contas.map((c) => ({ id: c.id, nome: c.nome, ativo: c.ativo, saldo: c.saldo }))}
        hoje={hoje}
      />
    </div>
  );
}
