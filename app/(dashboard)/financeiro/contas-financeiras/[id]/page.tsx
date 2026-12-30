import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { pode, type Acao } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { hojeBR, lerPeriodo, periodoTela } from "@/lib/periodo";
import { lerPaginacao, paginaValida, um } from "@/lib/listagem";
import { extratoDaEmpresa, filtrosDaTela, marcarLinhas } from "@/lib/financeiro/extrato-server";
import { marcarDadosDoLancamento } from "@/lib/financeiro/extrato-lancamento-server";
import { contasFinanceirasDaEmpresa } from "@/lib/financeiro/contas-financeiras-server";
import type { LinhaExtrato } from "@/lib/financeiro/extrato";
import { ExtratoView, type LinhaExtratoTela } from "@/components/financeiro/extrato-view";
import { ContaFinanceiraTopo } from "@/components/financeiro/conta-financeira-topo";
import { AbasLink } from "@/components/ui/tabs";
import { conciliacaoDaConta, preferenciasDaEmpresa, resumoConciliacaoDasContas } from "@/lib/financeiro/conciliacao-server";
import { saldoDoBancoDaConta } from "@/lib/financeiro/conciliacao-saldo-server";
import { AbaPendentes } from "@/components/financeiro/conciliacao/aba-pendentes";
import { AvisoAutomaticas } from "@/components/financeiro/conciliacao/automaticas";
import { automaticasDaUltimaImportacao } from "@/lib/financeiro/conciliacao-automatica-server";
import { movimentacoesPorDia } from "@/lib/financeiro/movimentacoes-dia-server";
import { JanelasConciliacao } from "@/components/financeiro/conciliacao/janelas";
import { ROTULO_TIPO, ehTipoConta } from "@/lib/financeiro/contas-financeiras";
import { faturasDaConta } from "@/lib/financeiro/fatura-cartao-server";
import { FaturasCartaoCliente } from "@/components/financeiro/faturas-cartao-cliente";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { centrosDaEmpresa } from "@/lib/financeiro/centros-custo-server";

export const metadata: Metadata = { title: "Conta financeira" };

/** Só o que a tela usa de cada linha do extrato */
const daTela = (l: LinhaExtrato): LinhaExtratoTela => ({
  id: l.id, origem: l.origem, tipo: l.tipo, dia: l.dia, valor: l.valor, saldo: l.saldo, realizada: l.realizada,
  situacao: l.situacao, numero: l.numero, descricao: l.descricao, nome: l.nome, parcela: l.parcela, href: l.href,
  categoriaId: l.categoriaId, categoria: l.categoria, centroCustoId: l.centroCustoId, contaId: l.contaId, conciliada: l.conciliada, comprovante: l.comprovante, contaBancariaId: l.contaBancariaId,
  lancamento: l.lancamento, rateio: l.rateio, parte: l.parte,
});

/**
 * Detalhe da conta (docs/fluxo-extrato/proposta.md, Partes 6 e 7), como no Conta Azul: o topo (seletor de conta,
 * Ações da conta, mês, última importação, Saldo atual no Frivo e Valor pendente de conciliação) e as duas abas:
 * Conciliações pendentes (a linha do banco e o lançamento do Frivo lado a lado) e Movimentações, que é o extrato da
 * Parte 2 travado nesta conta. Abre em Conciliações pendentes quando a conta já importou extrato. A permissão é a
 * do extrato (Fluxo de caixa, pergunta 6). Só a conta da empresa de quem chama.
 */
export default async function ContaFinanceiraPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  const p = (m: string, a: Acao) => pode(u.permissoes, m, a, u.role);
  if (!p("financeiro", "fluxoCaixa")) redirect("/sem-permissao");
  const empresaId = u.empresaId;
  const agora = new Date();

  // Conciliação (Parte 7): o mês da tela (sem mês, o de hoje). Sai junto com o extrato, sem esperar por ele
  const hoje = hojeBR(agora);
  const daUrl = lerPeriodo(sp, agora);
  const mes = daUrl.mes ?? (daUrl.dias?.de ?? hoje).slice(0, 7);
  const dias = daUrl.tipo === "mes" && daUrl.dias?.de && daUrl.dias.ate
    ? { de: daUrl.dias.de, ate: daUrl.dias.ate }
    : { de: `${mes}-01`, ate: new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).toISOString().slice(0, 10) };
  const lerConciliacao = async () => {
    // Os três saem juntos; a conta que nunca importou extrato não mostra nenhum
    const [resumos, tela, saldo] = await Promise.all([
      resumoConciliacaoDasContas(empresaId), conciliacaoDaConta(empresaId, id, dias, undefined, semFolhaPara(u)), saldoDoBancoDaConta(empresaId, id, dias, agora),
    ]);
    const resumo = resumos.get(id);
    return resumo ? [resumo, tela, saldo] as const : [null, null, null] as const;
  };

  const [d, e, categorias, centros, [resumoConc, tela, saldoBanco]] = await Promise.all([
    contasFinanceirasDaEmpresa(empresaId, agora),
    extratoDaEmpresa(empresaId, sp, agora, undefined, { contaTravada: id, semFolha: semFolhaPara(u), marcasDepois: true }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true }, orderBy: { nome: "asc" } }),
    centrosDaEmpresa(empresaId),
    lerConciliacao(),
  ]);
  const conta = d.contas.find((c) => c.id === id);
  if (!conta) notFound();

  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const total = e.visiveis.length;
  const pagina = paginaValida(pedida, porPagina, total);
  const linhas = e.visiveis.slice((pagina - 1) * porPagina, pagina * porPagina);
  // Origem, Recorrência e Forma de pagamento (colunas do CA), parcela, conciliação, comprovante e rateio: só das linhas da página
  // O perfil somente leitura (Contador) vê as Movimentações (e as Faturas do cartão); as Conciliações pendentes são
  // trabalho de conciliar
  const leitura = u.somenteLeitura === true;
  const [preferencias, automaticas] = await Promise.all([
    tela?.preferencias ?? preferenciasDaEmpresa(empresaId),
    resumoConc && !leitura ? automaticasDaUltimaImportacao(empresaId, id) : null,
    marcarDadosDoLancamento(empresaId, linhas), e.marcadas ? undefined : marcarLinhas(empresaId, linhas, e.filtros),
  ]);
  const periodo = periodoTela(e.periodo);

  // C6: o cartão de crédito tem a aba Faturas (e abre nela)
  const cartao = conta.tipo === "CARTAO_CREDITO";
  const abasValidas = cartao ? ["faturas", "pendentes", "movimentacoes"] : ["pendentes", "movimentacoes"];
  const aba = leitura
    ? (sp.aba === "faturas" && cartao ? "faturas" : "movimentacoes")
    : sp.aba && abasValidas.includes(sp.aba) ? sp.aba : cartao ? "faturas" : resumoConc ? "pendentes" : "movimentacoes";
  // Movimentações: por dia, como no Conta Azul (a conta que já importou extrato), ou a Lista, com as ações em lote. O
  // que está em aberto só existe na Lista: os cartões e filtros de em aberto abrem nela
  const soNaLista = /_ABERTO$/.test(um(sp.card) ?? "") || ["EM_ABERTO", "VENCIDO"].includes(um(sp.situacao) ?? "") || !!um(sp.abertoMin) || !!um(sp.abertoMax);
  const ver = sp.ver === "lista" || soNaLista || (!resumoConc && sp.ver !== "dias") ? "lista" as const : "dias" as const;
  const cartoes = aba === "movimentacoes" && ver === "dias"
    ? await movimentacoesPorDia({ empresaId, contaId: id, dias, extrato: e, sp, comBanco: !!resumoConc, semFolha: semFolhaPara(u) }, agora) : null;
  const fat = cartao && aba === "faturas" ? await faturasDaConta(empresaId, id, agora, undefined, semFolhaPara(u)) : null;
  // C7: o "Pagar fatura" sai de uma conta ativa que não é cartão (a de pagamento do cadastro já vem escolhida); o
  // somente leitura (Contador) não paga: sem o botão (e o middleware recusa a gravação)
  const hrefAba = (a: string) => {
    const q = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v != null && !["aba", "pagina", "importar"].includes(k)) as [string, string][]);
    q.set("aba", a);
    if (a !== "faturas") q.delete("fatura");
    return `/financeiro/contas-financeiras/${encodeURIComponent(id)}?${q}`;
  };
  const quando = resumoConc?.ultimaImportacao
    ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
      .format(resumoConc.ultimaImportacao).replace(", ", " às ").replace(/(\d{2}):(\d{2})$/, "$1h$2")
    : null;
  const diaBr = (dia: string | null) => (dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}` : null);

  const abas = (
      <AbasLink key="abas" rotulo="Detalhe da conta" active={aba} tabs={[
        ...(cartao ? [{ id: "faturas", label: "Faturas", href: hrefAba("faturas") }] : []),
        ...(leitura ? [] : [{ id: "pendentes", label: "Conciliações pendentes", href: hrefAba("pendentes"), badge: tela?.resumo.todos }]),
        { id: "movimentacoes", label: "Movimentações", href: hrefAba("movimentacoes") },
      ]} />
  );

  return (
    <JanelasConciliacao conta={{ id, nome: conta.nome, tipo: ehTipoConta(conta.tipo) ? ROTULO_TIPO[conta.tipo] : null, ativo: conta.ativo }} mes={mes} preferencias={preferencias} saldoBanco={saldoBanco}>
    <div className="space-y-4">
      <ContaFinanceiraTopo
        conta={conta} periodo={periodo} hoje={hoje}
        contas={d.contas.map((c) => ({ id: c.id, nome: c.nome, tipo: c.tipo, ativo: c.ativo }))}
        podeEditar={!leitura && (p("financeiro", "fluxoCaixa") || p("configuracoes", "gerenciar"))}
        conciliacao={resumoConc && quando ? { ultimaImportacao: quando, ultimoLancamento: diaBr(resumoConc.ultimoLancamento), valorPendente: tela?.resumo.valorPendente ?? 0, saldoBanco: saldoBanco?.ultimo ?? null } : null}
      />
      {aba !== "pendentes" && abas}
      {automaticas && aba !== "faturas" && <AvisoAutomaticas importacaoId={automaticas.importacaoId} quantidade={automaticas.quantidade} />}
      {aba === "faturas" ? (
        <FaturasCartaoCliente
          faturas={fat?.ok ? fat.faturas : null}
          aviso={fat && !fat.ok ? fat.erro : null}
          mes={typeof sp.fatura === "string" && /^\d{4}-\d{2}$/.test(sp.fatura) ? sp.fatura : null}
          cartaoId={id}
          hrefEditar={leitura ? null : `/financeiro/contas-financeiras/${encodeURIComponent(id)}/editar`}
          hrefAdicionar={conta.ativo && !leitura && p("financeiro", "fluxoCaixa") ? `/financeiro/contas-pagar/nova?cartao=${encodeURIComponent(id)}` : null}
          pagar={conta.ativo && !leitura ? {
            cartaoId: id, hoje, contaPadraoId: conta.contaPagamentoId,
            contas: d.contas.filter((c) => c.ativo && c.tipo !== "CARTAO_CREDITO" && c.id !== id).map((c) => ({ id: c.id, nome: c.nome })),
          } : null}
        />
      ) : aba === "pendentes" ? (
        <AbaPendentes
          conta={{ id, nome: conta.nome, ativo: conta.ativo }}
          pares={tela?.pares ?? []}
          resumo={tela?.resumo ?? { todos: 0, recebimentos: 0, pagamentos: 0 }}
          aviso={tela?.aviso ?? null}
          importou={!!resumoConc}
          hoje={hoje}
          contas={d.contas.map((c) => ({ id: c.id, nome: c.nome, ativo: c.ativo }))}
          sugestoes={tela?.sugestoes ?? {}}
          abas={abas}
          comJuros={tela?.comJuros}
        />
      ) : (
      <ExtratoView
        contaTravada={{ id, ver, dias: cartoes?.map((c) => ({ ...c, linhas: c.linhas.map((g) => ({ ...g, linhas: g.linhas.map(daTela) })) })), comBanco: !!resumoConc, hrefPendentes: leitura ? null : hrefAba("pendentes") }}
        linhas={linhas.map(daTela)}
        totais={e.totais}
        periodo={periodo}
        filtros={filtrosDaTela(sp)}
        contas={[]}
        escolhidas={[...e.escolhidas]}
        categorias={categorias} centros={centros} pessoas={e.pessoas}
        total={total} pagina={pagina} porPagina={porPagina} ordem={e.ordem}
        podeReceber={p("financeiro", "contasReceber")}
        podeVerPagar={p("financeiro", "visualizar")}
        contasTransferencia={d.contas.map((c) => ({ id: c.id, nome: c.nome, ativo: c.ativo, saldo: c.saldo }))}
        hoje={hoje}
      />
      )}
    </div>
    </JanelasConciliacao>
  );
}
