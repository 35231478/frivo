import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { hojeBR, periodoTela } from "@/lib/periodo";
import { lerPaginacao, paginaValida, um } from "@/lib/listagem";
import { extratoDaEmpresa } from "@/lib/financeiro/extrato-server";
import { saldosDaEmpresa } from "@/lib/financeiro/movimentos-server";
import { dadosDasContas } from "@/lib/financeiro/contas-bancarias-server";
import { hrefAnalise } from "@/lib/financeiro/analise-categorias";
import { chaveDiaCivil } from "@/lib/fuso";
import { ExtratoView } from "@/components/financeiro/extrato-view";
import { ContaFinanceiraDetalhe } from "@/components/financeiro/conta-financeira-detalhe";

export const metadata: Metadata = { title: "Conta financeira" };

/**
 * Detalhe da conta financeira (docs/fluxo-extrato/proposta.md, Parte 6): o topo da conta e a aba Movimentações, que é o
 * extrato da Parte 2 travado na conta (as mesmas colunas, ações e saldo). A permissão é a do Fluxo de caixa (pergunta 6).
 */
export default async function ContaFinanceiraPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [{ id }, sp0] = await Promise.all([params, searchParams]);
  const session = await exigirModuloNaPagina("financeiro");
  const u = session!.user!;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  const conta = await prisma.contaBancaria.findFirst({ where: { id, empresaId } });
  if (!conta) notFound();
  // O extrato só desta conta: o filtro de conta da URL é sempre ela
  const sp = { ...sp0, contas: conta.id };
  const agora = new Date();
  const [e, saldos, dados, categorias, centros] = await Promise.all([
    extratoDaEmpresa(empresaId, sp, agora),
    saldosDaEmpresa(empresaId, agora),
    dadosDasContas(empresaId, [conta]),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true }, orderBy: { nome: "asc" } }),
    prisma.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
  ]);
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const total = e.visiveis.length;
  const pagina = paginaValida(pedida, porPagina, total);
  const linhas = e.visiveis.slice((pagina - 1) * porPagina, pagina * porPagina);
  const dias = e.periodo.dias;
  const item = {
    ...conta, saldoInicial: conta.saldoInicial == null ? null : Number(conta.saldoInicial),
    saldoInicialEm: conta.saldoInicialEm ? chaveDiaCivil(conta.saldoInicialEm) : null,
    criadoEm: conta.criadoEm.toISOString(), atualizadoEm: conta.atualizadoEm.toISOString(), ...dados.get(conta.id),
  };

  return (
    <ContaFinanceiraDetalhe
      conta={item}
      contas={e.contas.filter((c) => c.ativo || c.id === conta.id).map((c) => ({ id: c.id, nome: c.nome }))}
      saldo={saldos.porConta.get(conta.id) ?? 0}
      hrefAnalise={hrefAnalise({ ...(dias?.de && dias?.ate ? { de: dias.de, ate: dias.ate } : { mes: hojeBR(agora).slice(0, 7) }), contas: conta.id })}
      podeEditar={pode(u.permissoes, "financeiro", "fluxoCaixa", u.role) || pode(u.permissoes, "configuracoes", "gerenciar", u.role)}
    >
      <ExtratoView
        contaFixa
        linhas={linhas.map((l) => ({
          id: l.id, origem: l.origem, tipo: l.tipo, dia: l.dia, valor: l.valor, saldo: l.saldo, realizada: l.realizada,
          situacao: l.situacao, numero: l.numero, descricao: l.descricao, nome: l.nome, parcela: l.parcela, href: l.href,
          categoriaId: l.categoriaId, categoria: l.categoria, centroCustoId: l.centroCustoId, contaId: l.contaId,
        }))}
        totais={e.totais}
        periodo={periodoTela(e.periodo)}
        filtros={{ q: um(sp.q), card: um(sp.card), categoria: um(sp.categoria), centro: um(sp.centro), pessoa: um(sp.pessoa), situacao: um(sp.situacao), tipo: um(sp.tipo) }}
        contas={[{ id: conta.id, nome: conta.nome }]}
        escolhidas={[conta.id]}
        categorias={categorias} centros={centros} pessoas={e.pessoas}
        total={total} pagina={pagina} porPagina={porPagina} ordem={e.ordem}
        podeReceber={pode(u.permissoes, "financeiro", "contasReceber", u.role)}
        podeVerPagar={pode(u.permissoes, "financeiro", "visualizar", u.role)}
        contasTransferencia={e.contas.map((c) => ({ id: c.id, nome: c.nome, ativo: c.ativo, saldo: saldos.porConta.get(c.id) ?? 0 }))}
        hoje={hojeBR(agora)}
      />
    </ContaFinanceiraDetalhe>
  );
}
