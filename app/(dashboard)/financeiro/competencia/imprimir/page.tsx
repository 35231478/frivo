import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { categoriasDaLinha } from "@/lib/financeiro/rateio-filtro";
import { ROTULO_ORIGEM_COMPETENCIA } from "@/lib/financeiro/competencia";
import { competenciaDaEmpresa } from "@/lib/financeiro/competencia-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { linhaLonga, quebraDaLinha } from "@/components/documento/texto-corrido";
import { FolhaImpressao, SELECT_EMPRESA_FOLHA } from "@/components/financeiro/folha-impressao";
import { CorpoTabela, DOC, QuadroResumo, ValorTotal } from "@/components/documento/estilo-documento";

export const metadata: Metadata = { title: { absolute: "Competência" } };

/** Imprimir da Visão de competência: a lista inteira da tela (período e filtros da URL), pronta para o papel ou PDF */
export default async function ImprimirCompetenciaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  const [c, empresa, categorias] = await Promise.all([
    competenciaDaEmpresa(empresaId, sp, undefined, undefined, { semFolha: semFolhaPara(u) }),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: SELECT_EMPRESA_FOLHA }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true } }),
  ]);
  const t = c.totais;
  const totais = [["Receitas", t.receitas.v], ["Despesas", t.despesas.v], ["Total do período", t.total.v]] as const;

  const total = <div className="ml-auto w-full sm:w-80 mt-4 print:mt-3"><ValorTotal rotulo="Total do período" valor={formatarMoeda(t.total.v)} /></div>;

  return (
    <FolhaImpressao titulo="Competência" empresa={empresa} dados={[["Período", c.periodo.rotulo]]} data-imprimir-competencia>
      <QuadroResumo itens={totais.map(([r, v]) => [r, formatarMoeda(v)] as const)} />
      <div className="overflow-x-auto print:overflow-visible">
      <table className={DOC.tabela}>
        <thead className="[display:table-header-group]">
          <tr className={DOC.cabecalho}>
            <th scope="col" className={cn(DOC.th, "text-left w-px")}>Competência</th><th scope="col" className={cn(DOC.th, "text-left w-[7.5rem]")}>Origem do lançamento</th><th scope="col" className={cn(DOC.th, "text-left")}>Resumo do lançamento</th>
            <th scope="col" className={cn(DOC.th, "text-left w-[7.5rem]")}>Condição de pagamento</th><th scope="col" className={cn(DOC.th, "text-right w-px whitespace-nowrap")}>Valor (R$)</th>
          </tr>
        </thead>
        <CorpoTabela colunas={5} fecho={c.visiveis.length > 0 && total} partir={linhaLonga(c.visiveis.at(-1)?.descricao)} linhas={c.visiveis.map((l, i) => (
          <tr key={l.id} className={cn(DOC.linha, DOC.zebra(i), quebraDaLinha(l.descricao))}>
            <td className={cn(DOC.td, "tabular-nums whitespace-nowrap")}>{formatarData(l.dia)}</td>
            <td className={DOC.td}>{ROTULO_ORIGEM_COMPETENCIA[l.origem]}</td>
            <td className={cn(DOC.td, "[overflow-wrap:anywhere]")}>
              <p>{l.descricao}</p>
              <p className="text-xs print:text-[10px] text-ink-muted">{[categoriasDaLinha(l, categorias), l.nome, l.origemFrivo?.rotulo].filter(Boolean).join(" · ")}</p>
            </td>
            <td className={DOC.td}>{l.condicao}{l.repeticao ? " (repetição)" : ""}</td>
            <td className={cn(DOC.td, DOC.numero, l.tipo === "SAIDA" && "text-atrasado")}>{(l.tipo === "SAIDA" ? "-" : "") + valorSemMoeda(l.valor)}</td>
          </tr>
        ))} />
      </table>
      </div>
      {c.visiveis.length === 0 && <p className="py-6 text-center text-ink-muted">Nenhum lançamento no período</p>}
      {c.visiveis.length === 0 && total}
    </FolhaImpressao>
  );
}
