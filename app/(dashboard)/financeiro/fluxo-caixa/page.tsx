import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { mesAtual, periodoTela } from "@/lib/periodo";
import { fluxoDiarioDaEmpresa, fluxoMensalDaEmpresa, visaoDoFluxo } from "@/lib/financeiro/fluxo-caixa-server";
import { saldosDaEmpresa } from "@/lib/financeiro/movimentos-server";
import { FluxoDiarioView } from "@/components/financeiro/fluxo-diario-view";
import { FluxoMensalView } from "@/components/financeiro/fluxo-mensal-view";

export const metadata: Metadata = { title: "Fluxo de caixa" };

/**
 * Fluxo de caixa (docs/fluxo-extrato/proposta.md, Parte 4), com o par Diário | Mensal do Conta Azul.
 *  - Diário (4.1), no lugar das abas Previsto e Realizado: um dia por linha, com recebimentos, pagamentos,
 *    transferências e o saldo final, das contas escolhidas. Os links antigos (`?aba=realizado`, `mes=N&ano=AAAA`)
 *    abrem o mesmo mês.
 *  - Mensal (4.2, `?visao=mensal&ano=AAAA`): os doze meses por categoria, previsto e realizado.
 */
export default async function FluxoCaixaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  const u = session.user;
  if (!pode(u.permissoes, "financeiro", "fluxoCaixa", u.role)) redirect("/sem-permissao");
  const empresaId = u.empresaId;

  const agora = new Date();
  if (visaoDoFluxo(sp) === "mensal") {
    const m = await fluxoMensalDaEmpresa(empresaId, sp, agora);
    return (
      <FluxoMensalView
        ano={m.ano} ver={m.ver} meses={m.meses} total={m.total} centros={m.centros} opcoesCentro={m.opcoesCentro}
        gruposRecebimento={m.gruposRecebimento} gruposPagamento={m.gruposPagamento}
        contas={m.contas.filter((c) => c.ativo).map((c) => ({ id: c.id, nome: c.nome }))}
        escolhidas={[...m.escolhidas]} contasParam={m.contasParam}
        filtroDaCategoria={m.filtroDaCategoria}
        podeReceber={pode(u.permissoes, "financeiro", "contasReceber", u.role)} podePagar={pode(u.permissoes, "financeiro", "visualizar", u.role)}
        mesDoDiario={m.ano === m.anoAtual ? mesAtual(agora) : `${m.ano}-01`}
      />
    );
  }
  const [f, saldos] = await Promise.all([fluxoDiarioDaEmpresa(empresaId, sp, agora), saldosDaEmpresa(empresaId, agora)]);

  return (
    <FluxoDiarioView
      mes={f.mes} periodo={periodoTela(f.periodo)} dias={f.dias} totais={f.totais}
      saldoAnterior={f.saldoAnterior} saldoInicial={f.saldoInicial} saldoFinal={f.saldoFinal} vazio={f.vazio}
      contas={f.contas.filter((c) => c.ativo).map((c) => ({ id: c.id, nome: c.nome }))}
      escolhidas={[...f.escolhidas]} contasParam={f.contasParam}
      podeReceber={pode(u.permissoes, "financeiro", "contasReceber", u.role)}
      contasTransferencia={f.contas.map((c) => ({ id: c.id, nome: c.nome, ativo: c.ativo, saldo: saldos.porConta.get(c.id) ?? 0 }))}
      hoje={f.hoje} comprasPrevistas={f.comprasPrevistas}
    />
  );
}
