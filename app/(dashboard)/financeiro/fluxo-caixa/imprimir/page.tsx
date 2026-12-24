import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/planilha";
import { fluxoDiarioDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { nomesDasContas } from "@/lib/financeiro/fluxo-diario";
import { FolhaImpressao, SELECT_EMPRESA_FOLHA } from "@/components/financeiro/folha-impressao";
import { CorpoTabela, DOC } from "@/components/documento/estilo-documento";

export const metadata: Metadata = { title: { absolute: "Fluxo de caixa diário" } };

/** Exportar ▾ › PDF do fluxo diário: a tabela da tela (mês e contas da URL), pronta para o papel ou PDF */
export default async function ImprimirFluxoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  const [f, empresa] = await Promise.all([
    fluxoDiarioDaEmpresa(empresaId, sp),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: SELECT_EMPRESA_FOLHA }),
  ]);
  const num = (v: number, saida = false) => (v && saida ? "-" : "") + valorSemMoeda(v);

  // Linha mais baixa: o mês inteiro, com 31 dias, cabe numa folha
  const td = cn(DOC.td, "print:py-0.5");
  const thNumero = cn(DOC.th, "text-right");

  return (
    <FolhaImpressao titulo="Fluxo de caixa diário" empresa={empresa} dados={[["Mês", f.periodo.rotulo], ["Conta", nomesDasContas(f.contas, f.escolhidas)]]} data-imprimir-fluxo>
      <div className="overflow-x-auto print:overflow-visible">
      <table className={cn(DOC.tabela, "mt-5 print:mt-3.5")}>
        <thead className="[display:table-header-group]">
          <tr className={DOC.cabecalho}>
            <th scope="col" className={cn(DOC.th, "text-left")}>Data</th><th scope="col" className={thNumero}>Recebimentos (R$)</th><th scope="col" className={thNumero}>Pagamentos (R$)</th>
            <th scope="col" className={thNumero}>Transferências, entrada (R$)</th><th scope="col" className={thNumero}>Transferências, saída (R$)</th><th scope="col" className={thNumero}>Saldo final (R$)</th>
          </tr>
        </thead>
        <CorpoTabela colunas={6} linhas={[
          <tr key="anterior" className={DOC.linha}>
            <td className={cn(td, "text-ink-muted")} colSpan={5}>Saldo do mês anterior</td>
            <td className={cn(td, DOC.numero)}>{valorSemMoeda(f.saldoAnterior)}</td>
          </tr>,
          ...(f.saldoInicial ? [<tr key="inicial" className={DOC.linha}>
            <td className={cn(td, "text-ink-muted")} colSpan={5}>Saldo inicial</td>
            <td className={cn(td, DOC.numero)}>{valorSemMoeda(f.saldoInicial)}</td>
          </tr>] : []),
          ...f.dias.map((d, i) => (
            <tr key={d.dia} className={cn(DOC.linha, DOC.zebra(i + 1), "break-inside-avoid", d.ehHoje && "font-semibold", d.futuro && "text-ink-subtle")}>
              <td className={cn(td, "tabular-nums whitespace-nowrap")}>{formatarData(d.dia)}</td>
              <td className={cn(td, DOC.numero)}>{num(d.recebimentos)}</td>
              <td className={cn(td, DOC.numero)}>{num(d.pagamentos, true)}</td>
              <td className={cn(td, DOC.numero)}>{num(d.transferenciasEntrada)}</td>
              <td className={cn(td, DOC.numero)}>{num(d.transferenciasSaida, true)}</td>
              <td className={cn(td, DOC.numero)}>{valorSemMoeda(d.saldoFinal)}</td>
            </tr>
          )),
        ]} linhaTotal={(
          <tr className="bg-primary-50 font-bold text-primary-700 print:[print-color-adjust:exact]">
            <td className={td}>Total</td>
            <td className={cn(td, DOC.numero)}>{formatarMoeda(f.totais.recebimentos)}</td>
            <td className={cn(td, DOC.numero)}>{formatarMoeda(-f.totais.pagamentos)}</td>
            <td className={cn(td, DOC.numero)}>{formatarMoeda(f.totais.transferenciasEntrada)}</td>
            <td className={cn(td, DOC.numero)}>{formatarMoeda(-f.totais.transferenciasSaida)}</td>
            <td className={cn(td, DOC.numero)}>{formatarMoeda(f.saldoFinal)}</td>
          </tr>
        )} />
      </table>
      </div>
    </FolhaImpressao>
  );
}
