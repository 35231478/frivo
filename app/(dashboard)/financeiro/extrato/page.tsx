import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { hojeBR, periodoTela } from "@/lib/periodo";
import { lerPaginacao, paginaValida } from "@/lib/listagem";
import { extratoDaEmpresa, filtrosDaTela, marcarLinhas } from "@/lib/financeiro/extrato-server";
import { marcarDadosDoLancamento } from "@/lib/financeiro/extrato-lancamento-server";
import { saldosDaEmpresa } from "@/lib/financeiro/movimentos-server";
import { ExtratoView } from "@/components/financeiro/extrato-view";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";

export const metadata: Metadata = { title: "Extrato" };

/**
 * Extrato de movimentações (docs/fluxo-extrato/proposta.md, Parte 2): receitas e despesas, realizadas e em aberto, por
 * data e com o saldo das contas escolhidas. A permissão é a do Fluxo de caixa (pergunta 6).
 */
export default async function ExtratoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  const agora = new Date();
  const [e, saldos, categorias, centros] = await Promise.all([
    extratoDaEmpresa(empresaId, sp, agora, undefined, { semFolha: semFolhaPara(u), marcasDepois: true }),
    saldosDaEmpresa(empresaId, agora),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true }, orderBy: { nome: "asc" } }),
    prisma.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
  ]);
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const total = e.visiveis.length;
  const pagina = paginaValida(pedida, porPagina, total);
  const linhas = e.visiveis.slice((pagina - 1) * porPagina, pagina * porPagina);
  // Origem, Recorrência e Forma de pagamento (colunas do CA), parcela, conciliação, comprovante e rateio: só das linhas da página
  await Promise.all([marcarDadosDoLancamento(empresaId, linhas), e.marcadas ? undefined : marcarLinhas(empresaId, linhas, e.filtros)]);

  return (
    <ExtratoView
      linhas={linhas.map((l) => ({
        id: l.id, origem: l.origem, tipo: l.tipo, dia: l.dia, valor: l.valor, saldo: l.saldo, realizada: l.realizada,
        situacao: l.situacao, numero: l.numero, descricao: l.descricao, nome: l.nome, parcela: l.parcela, href: l.href,
        // O vencimento só vem quando a linha está na data de previsão (lib/financeiro/extrato)
        vencimento: (l as { vencimento?: string }).vencimento,
        categoriaId: l.categoriaId, categoria: l.categoria, centroCustoId: l.centroCustoId, contaId: l.contaId, conciliada: l.conciliada, comprovante: l.comprovante, contaBancariaId: l.contaBancariaId,
        lancamento: l.lancamento, rateio: l.rateio, parte: l.parte,
      }))}
      totais={e.totais}
      periodo={periodoTela(e.periodo)}
      filtros={filtrosDaTela(sp)}
      contas={e.contas.filter((c) => c.ativo).map((c) => ({ id: c.id, nome: c.nome }))}
      escolhidas={[...e.escolhidas]}
      categorias={categorias} centros={centros} pessoas={e.pessoas}
      total={total} pagina={pagina} porPagina={porPagina} ordem={e.ordem}
      podeReceber={pode(u.permissoes, "financeiro", "contasReceber", u.role)}
      podeVerPagar={pode(u.permissoes, "financeiro", "visualizar", u.role)}
      contasTransferencia={e.contas.map((c) => ({ id: c.id, nome: c.nome, ativo: c.ativo, saldo: saldos.porConta.get(c.id) ?? 0 }))}
      hoje={hojeBR(agora)}
    />
  );
}
