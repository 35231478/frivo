import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { categoriaDaConta } from "@/lib/financeiro/categoria";
import { CONTA_EM_BRANCO, ROTULO_SITUACAO_EXTRATO } from "@/lib/financeiro/extrato";
import { extratoDaEmpresa } from "@/lib/financeiro/extrato-server";
import { AutoPrint } from "@/components/orcamento/auto-print";

export const metadata: Metadata = { title: "Imprimir extrato" };

/** Imprimir do extrato: a lista inteira da tela (período, conta e filtros da URL), pronta para o papel ou PDF */
export default async function ImprimirExtratoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session!.user!;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  const [e, empresa, categorias, centros] = await Promise.all([
    extratoDaEmpresa(empresaId, sp),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true } }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true } }),
    prisma.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true } }),
  ]);
  const conta = new Map(e.contas.map((c) => [c.id, c.nome]));
  const centro = new Map(centros.map((c) => [c.id, c.nome]));
  const ativas = e.contas.filter((c) => c.ativo);
  const todas = ativas.every((c) => e.escolhidas.has(c.id)) && e.escolhidas.has(CONTA_EM_BRANCO);
  const nomesContas = todas ? "Todas" : [...e.escolhidas].map((id) => (id === CONTA_EM_BRANCO ? "(Em branco)" : conta.get(id) ?? "")).join(", ") || "Nenhuma";
  const t = e.totais;
  const totais = [
    ["Receitas em aberto", t.receitasEmAberto.v], ["Receitas realizadas", t.receitasRealizadas.v],
    ["Despesas em aberto", t.despesasEmAberto.v], ["Despesas realizadas", t.despesasRealizadas.v], ["Total do período", t.total.v],
  ] as const;
  const th = "px-2 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wide text-ink-muted border-b border-surface-border";
  const td = "px-2 py-1 align-top border-b border-surface-border";

  return (
    <div className="bg-white p-6 text-[12px] text-ink max-w-5xl mx-auto" data-imprimir-extrato>
      <header className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h1 className="text-lg font-bold">Extrato</h1>
          <p className="text-ink-muted">{empresa?.nomeFantasia ?? empresa?.nome}</p>
        </div>
        <div className="text-right text-ink-muted">
          <p>Período: <strong className="text-ink">{e.periodo.rotulo}</strong></p>
          <p>Conta: <strong className="text-ink">{nomesContas}</strong></p>
        </div>
      </header>
      <div className="grid grid-cols-5 gap-2 mb-4">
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
            <th className={th}>Data</th><th className={th}>Resumo do lançamento</th><th className={th}>Conta</th><th className={th}>Situação</th>
            <th className={cn(th, "text-right")}>Valor (R$)</th><th className={cn(th, "text-right")}>Saldo (R$)</th>
          </tr>
        </thead>
        <tbody>
          {e.visiveis.map((l) => (
            <tr key={l.id} className="break-inside-avoid">
              <td className={cn(td, "tabular-nums whitespace-nowrap")}>{formatarData(l.dia)}</td>
              <td className={td}>
                <p>{l.numero ? `${l.numero} - ${l.descricao}` : l.descricao}</p>
                <p className="text-[10px] text-ink-muted">
                  {[categoriaDaConta(l, categorias)?.nome, l.centroCustoId ? centro.get(l.centroCustoId) : null, l.nome].filter(Boolean).join(" · ")}
                </p>
              </td>
              <td className={td}>{l.contaBancariaId ? conta.get(l.contaBancariaId) : "(Em branco)"}</td>
              <td className={td}>{ROTULO_SITUACAO_EXTRATO[l.situacao]}</td>
              <td className={cn(td, "text-right tabular-nums", l.tipo === "SAIDA" && "text-atrasado")}>{(l.tipo === "SAIDA" ? "-" : "") + valorSemMoeda(l.valor)}</td>
              <td className={cn(td, "text-right tabular-nums", !l.realizada && "text-ink-subtle")}>{valorSemMoeda(l.saldo)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {e.visiveis.length === 0 && <p className="py-6 text-center text-ink-muted">Nenhum lançamento no período</p>}
      <p className="mt-3 text-ink-muted">
        Saldo anterior: <strong className="text-ink">{formatarMoeda(e.saldoAnterior)}</strong>
        <span className="mx-2">·</span>
        Saldo no fim do período: <strong className="text-ink">{formatarMoeda(e.saldoFinal)}</strong>
      </p>
      <AutoPrint />
    </div>
  );
}
