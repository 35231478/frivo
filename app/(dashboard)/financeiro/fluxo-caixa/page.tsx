import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { periodoTela } from "@/lib/periodo";
import { fluxoDiarioDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { saldosDaEmpresa } from "@/lib/financeiro/movimentos-server";
import { FluxoDiarioView } from "@/components/financeiro/fluxo-diario-view";

export const metadata: Metadata = { title: "Fluxo de caixa" };

/**
 * Fluxo de caixa diário (docs/fluxo-extrato/proposta.md, Parte 4.1), no lugar das abas Previsto e Realizado: um dia
 * por linha, com recebimentos, pagamentos, transferências e o saldo final, das contas escolhidas. Os links antigos
 * (`?aba=realizado`, `mes=N&ano=AAAA`) abrem o mesmo mês.
 */
export default async function FluxoCaixaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session!.user!;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  const agora = new Date();
  const [f, saldos] = await Promise.all([fluxoDiarioDaEmpresa(empresaId, sp, agora), saldosDaEmpresa(empresaId, agora)]);

  return (
    <FluxoDiarioView
      mes={f.mes} periodo={periodoTela(f.periodo)} dias={f.dias} totais={f.totais}
      saldoAnterior={f.saldoAnterior} saldoFinal={f.saldoFinal} vazio={f.vazio}
      contas={f.contas.filter((c) => c.ativo).map((c) => ({ id: c.id, nome: c.nome }))}
      escolhidas={[...f.escolhidas]} contasParam={f.contasParam}
      podeReceber={pode(u.permissoes, "financeiro", "contasReceber", u.role)}
      contasTransferencia={f.contas.map((c) => ({ id: c.id, nome: c.nome, ativo: c.ativo, saldo: saldos.porConta.get(c.id) ?? 0 }))}
      hoje={f.hoje}
    />
  );
}
