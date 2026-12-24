import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { categoriasDaLinha } from "@/lib/financeiro/rateio-filtro";
import { CONTA_EM_BRANCO, etiquetaDaLinha, ROTULO_SITUACAO_EXTRATO, valorNaLista } from "@/lib/financeiro/extrato";
import { extratoDaEmpresa } from "@/lib/financeiro/extrato-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { linhaLonga, quebraDaLinha } from "@/components/documento/texto-corrido";
import { FolhaImpressao, SELECT_EMPRESA_FOLHA } from "@/components/financeiro/folha-impressao";
import { CorpoTabela, DOC, QuadroResumo, ValorTotal } from "@/components/documento/estilo-documento";

export const metadata: Metadata = { title: { absolute: "Extrato" } };

/** Imprimir do extrato: a lista inteira da tela (período, conta e filtros da URL), pronta para o papel ou PDF */
export default async function ImprimirExtratoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  const [e, empresa, categorias] = await Promise.all([
    // `travada`: a aba Movimentações da conta, que mostra também a conta inativa
    extratoDaEmpresa(empresaId, sp, undefined, undefined, { semFolha: semFolhaPara(u), contaTravada: sp.travada }),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: SELECT_EMPRESA_FOLHA }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true } }),
  ]);
  const conta = new Map(e.contas.map((c) => [c.id, c.nome]));
  const ativas = e.contas.filter((c) => c.ativo);
  const todas = ativas.every((c) => e.escolhidas.has(c.id)) && e.escolhidas.has(CONTA_EM_BRANCO);
  const nomesContas = todas ? "Todas" : [...e.escolhidas].map((id) => (id === CONTA_EM_BRANCO ? "(Em branco)" : conta.get(id) ?? "")).join(", ") || "Nenhuma";
  const t = e.totais;
  const totais = [
    ["Receitas em aberto", t.receitasEmAberto.v], ["Receitas realizadas", t.receitasRealizadas.v],
    ["Despesas em aberto", t.despesasEmAberto.v], ["Despesas realizadas", t.despesasRealizadas.v], ["Total do período", t.total.v],
  ] as const;

  const total = <div className="ml-auto w-full sm:w-80 mt-4 print:mt-3"><ValorTotal rotulo="Total do período" valor={formatarMoeda(t.total.v)} /></div>;

  return (
    <FolhaImpressao titulo="Extrato" empresa={empresa} dados={[["Período", e.periodo.rotulo], ["Conta", nomesContas]]} data-imprimir-extrato>
      <QuadroResumo itens={totais.map(([r, v]) => [r, formatarMoeda(v)] as const)} />
      <div className="overflow-x-auto print:overflow-visible">
      <table className={DOC.tabela}>
        <thead className="[display:table-header-group]">
          <tr className={DOC.cabecalho}>
            <th scope="col" className={cn(DOC.th, "text-left w-px")}>Data</th><th scope="col" className={cn(DOC.th, "text-left")}>Resumo do lançamento</th><th scope="col" className={cn(DOC.th, "text-left w-px")}>Situação</th>
            <th scope="col" className={cn(DOC.th, "text-right w-px whitespace-nowrap")}>Valor (R$)</th><th scope="col" className={cn(DOC.th, "text-right w-px whitespace-nowrap")}>Saldo (R$)</th>
          </tr>
        </thead>
        <CorpoTabela colunas={5} fecho={e.visiveis.length > 0 && total} partir={linhaLonga(e.visiveis.at(-1)?.descricao)} linhas={e.visiveis.map((l, i) => (
          <tr key={l.id} className={cn(DOC.linha, DOC.zebra(i), quebraDaLinha(l.descricao))}>
            <td className={cn(DOC.td, "tabular-nums whitespace-nowrap")}>{formatarData(l.dia)}</td>
            <td className={cn(DOC.td, "[overflow-wrap:anywhere]")}>
              <p>{l.parcela ? `${l.parcela} - ${l.descricao}` : l.descricao}</p>
              <p className="text-xs print:text-[10px] text-ink-muted">{[etiquetaDaLinha(l) ?? categoriasDaLinha(l, categorias), l.nome].filter(Boolean).join(" · ")}</p>
            </td>
            <td className={cn(DOC.td, "whitespace-nowrap")}>{ROTULO_SITUACAO_EXTRATO[l.situacao]}</td>
            <td className={cn(DOC.td, DOC.numero, l.tipo === "SAIDA" && "text-atrasado")}>{(l.tipo === "SAIDA" ? "-" : "") + valorSemMoeda(valorNaLista(l))}</td>
            <td className={cn(DOC.td, DOC.numero, !l.realizada && "text-ink-subtle")}>{valorSemMoeda(l.saldo)}</td>
          </tr>
        ))} />
      </table>
      </div>
      {e.visiveis.length === 0 && <p className="py-6 text-center text-ink-muted">Nenhum lançamento no período</p>}
      {e.visiveis.length === 0 && total}
    </FolhaImpressao>
  );
}
