import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { fluxoDiarioDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { nomesDasContas } from "@/lib/financeiro/fluxo-diario";
import { AutoPrint } from "@/components/orcamento/auto-print";

export const metadata: Metadata = { title: "Fluxo de caixa diário" };

/** Exportar ▾ › PDF do fluxo diário: a tabela da tela (mês e contas da URL), pronta para o papel ou PDF */
export default async function ImprimirFluxoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  const [f, empresa] = await Promise.all([
    fluxoDiarioDaEmpresa(empresaId, sp),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true } }),
  ]);
  const th = "px-2 py-1.5 text-right text-[10px] font-semibold uppercase tracking-wide text-ink-muted border-b border-surface-border";
  const td = "px-2 py-1 text-right tabular-nums border-b border-surface-border";
  const num = (v: number, saida = false) => (v ? (saida ? "-" : "") + valorSemMoeda(v) : "");

  return (
    <div /* largura-propria: impressão: a largura da folha (lib/layout/largura-conteudo.ts) */ className="bg-white p-6 text-[12px] text-ink max-w-5xl mx-auto" data-imprimir-fluxo>
      <header className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h1 className="text-lg font-bold">Fluxo de caixa diário</h1>
          <p className="text-ink-muted">{empresa?.nomeFantasia ?? empresa?.nome}</p>
        </div>
        <div className="text-right text-ink-muted">
          <p>Mês: <strong className="text-ink">{f.periodo.rotulo}</strong></p>
          <p>Conta: <strong className="text-ink">{nomesDasContas(f.contas, f.escolhidas)}</strong></p>
        </div>
      </header>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={cn(th, "text-left")}>Data</th><th className={th}>Recebimentos (R$)</th><th className={th}>Pagamentos (R$)</th>
            <th className={th}>Transferências (entrada) (R$)</th><th className={th}>Transferências (saída) (R$)</th><th className={th}>Saldo final (R$)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className={cn(td, "text-left text-ink-muted")} colSpan={5}>Saldo do mês anterior</td>
            <td className={td}>{valorSemMoeda(f.saldoAnterior)}</td>
          </tr>
          {f.dias.map((d) => (
            <tr key={d.dia} className={cn("break-inside-avoid", d.ehHoje && "font-semibold", d.futuro && "text-ink-subtle")}>
              <td className={cn(td, "text-left")}>{formatarData(d.dia)}</td>
              <td className={td}>{num(d.recebimentos)}</td>
              <td className={td}>{num(d.pagamentos, true)}</td>
              <td className={td}>{num(d.transferenciasEntrada)}</td>
              <td className={td}>{num(d.transferenciasSaida, true)}</td>
              <td className={td}>{valorSemMoeda(d.saldoFinal)}</td>
            </tr>
          ))}
          <tr className="font-semibold">
            <td className={cn(td, "text-left")}>Total</td>
            <td className={td}>{formatarMoeda(f.totais.recebimentos)}</td>
            <td className={td}>{formatarMoeda(-f.totais.pagamentos)}</td>
            <td className={td}>{formatarMoeda(f.totais.transferenciasEntrada)}</td>
            <td className={td}>{formatarMoeda(-f.totais.transferenciasSaida)}</td>
            <td className={td}>{formatarMoeda(f.saldoFinal)}</td>
          </tr>
        </tbody>
      </table>
      <AutoPrint />
    </div>
  );
}
