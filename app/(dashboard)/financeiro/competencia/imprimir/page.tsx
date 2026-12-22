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
import { FolhaImpressao } from "@/components/financeiro/folha-impressao";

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
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true, cnpj: true } }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true } }),
  ]);
  const t = c.totais;
  const totais = [["Receitas (R$)", t.receitas.v], ["Despesas (R$)", t.despesas.v], ["Total do período (R$)", t.total.v]] as const;
  const th = "px-2 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wide text-ink-muted border-b border-surface-border";
  const td = "px-2 py-1 align-top border-b border-surface-border";

  return (
    <FolhaImpressao titulo="Competência" empresa={empresa} dados={[["Período", c.periodo.rotulo]]} data-imprimir-competencia>
      <div className="grid grid-cols-3 gap-2 mb-4">
        {totais.map(([r, v]) => (
          <div key={r} className="border border-surface-border rounded px-2 py-1.5">
            <p className="text-[10px] text-ink-muted">{r}</p>
            <p className="font-bold tabular-nums">{formatarMoeda(v)}</p>
          </div>
        ))}
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={th}>Competência</th><th className={th}>Origem do lançamento</th><th className={th}>Resumo do lançamento</th>
            <th className={th}>Condição de pagamento</th><th className={cn(th, "text-right")}>Valor (R$)</th>
          </tr>
        </thead>
        <tbody>
          {c.visiveis.map((l) => (
            <tr key={l.id} className="break-inside-avoid">
              <td className={cn(td, "tabular-nums whitespace-nowrap")}>{formatarData(l.dia)}</td>
              <td className={td}>{ROTULO_ORIGEM_COMPETENCIA[l.origem]}</td>
              <td className={td}>
                <p>{l.descricao}</p>
                <p className="text-[10px] text-ink-muted">{[categoriasDaLinha(l, categorias), l.nome, l.origemFrivo?.rotulo].filter(Boolean).join(" · ")}</p>
              </td>
              <td className={td}>{l.condicao}{l.repeticao ? " (repetição)" : ""}</td>
              <td className={cn(td, "text-right tabular-nums", l.tipo === "SAIDA" && "text-atrasado")}>{(l.tipo === "SAIDA" ? "-" : "") + valorSemMoeda(l.valor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {c.visiveis.length === 0 && <p className="py-6 text-center text-ink-muted">Nenhum lançamento no período</p>}
      <div className="mt-3 flex items-end justify-between">
        <p className="font-semibold">Totais do período</p>
        <p className="text-right"><span className="block text-[10px] text-ink-muted">Valor total do período (R$)</span><strong>{formatarMoeda(t.total.v)}</strong></p>
      </div>
    </FolhaImpressao>
  );
}
