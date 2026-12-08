import type { Metadata } from "next";
import { perdasNoPeriodo } from "@/lib/financeiro/perda-estorno-server";
import { recebidoDaConta, saldoDaConta } from "@/lib/financeiro/parcelas";
import { pode } from "@/lib/permissoes";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { cn, formatarData, formatarMoeda, nomeMes, MESES_PT } from "@/lib/utils";
import { TrendingUp } from "lucide-react";
import Link from "next/link";
import { itensAFaturar } from "@/lib/financeiro/a-faturar";
import { Dica } from "@/components/ui/dica";
import { pedidoDosOrcamentos } from "@/lib/pedido-cliente/server";
import { EtiquetaPedido } from "@/components/pedido-cliente/etiqueta-pedido";
import { anoBR, chaveDiaCivil, diaCivilDeChave, diaDoMesCivil, mesBR } from "@/lib/fuso";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { AbasLink } from "@/components/ui/tabs";
import { lerPeriodo } from "@/lib/periodo";
import {
  ABAS_FLUXO, abaFluxoCaixa, hrefFluxoCaixa, previstoDaConta, saldoPrevisto, semanaDoMes,
  type AbaFluxo, type Realizado, type SaidaPrevista,
} from "@/lib/financeiro/fluxo-caixa";
import { aPagarPrevistoNoPeriodo, realizadoNoPeriodo } from "@/lib/financeiro/fluxo-caixa-server";
import { statusVisualPagar, statusVisualReceber } from "@/lib/financeiro-status";
import { rotuloDaOs } from "@/lib/os/aceite";

export const metadata: Metadata = { title: "Fluxo de caixa" };

// auditoria 05/12, D6 (F12): a ajuda de cada aba diz o que a aba soma de verdade (Previsto e Realizado)
const AJUDA = "Contas a receber do mês escolhido, pela data de vencimento. Previsto no mês: o valor das contas, sem as perdas e sem o saldo renegociado. Recebido: o que já entrou dessas contas, em qualquer data. O dinheiro que entrou e saiu no mês fica na aba Realizado.";
// R6 (teste de campo 05/12): com o a pagar, para quem vê contas a pagar (sem a permissão, a ajuda de cima)
const AJUDA_COM_PAGAR = "Contas a receber e a pagar do mês escolhido, pela data de vencimento. Previsto no mês: o valor das contas a receber, sem as perdas e sem o saldo renegociado. Recebido: o que já entrou dessas contas, em qualquer data. A pagar: o que falta pagar das contas em aberto, inclusive as pagas em parte. Canceladas ficam fora. Saldo previsto: A receber e Atrasado menos A pagar. O dinheiro que entrou e saiu no mês fica na aba Realizado.";
const AJUDA_REALIZADO = "O dinheiro que entrou e saiu no mês escolhido, pela data de cada recebimento e de cada pagamento, inclusive os parciais. Estorno e conta cancelada ficam fora. Saldo do período: entradas menos saídas.";

export default async function FluxoCaixaPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; ano?: string; aba?: string }>;
}) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  if (!pode(session!.user!.permissoes, "financeiro", "fluxoCaixa", session!.user!.role)) redirect("/sem-permissao");
  const empresaId = session!.user!.empresaId;

  const agora = new Date();
  const mes = Number(sp.mes) || mesBR(agora);
  const ano = Number(sp.ano) || anoBR(agora);
  const aba = abaFluxoCaixa(sp.aba);
  const chaveMes = (a: number, m: number) => `${a}-${String(m).padStart(2, "0")}`;
  // R6: o a pagar do Previsto só para quem vê contas a pagar (a mesma permissão da lista de contas a pagar)
  const podeVerPagar = pode(session!.user!.permissoes, "financeiro", "visualizar", session!.user!.role);

  if (aba === "realizado") {
    // O mês da casa (lib/periodo): dias de Brasília. Mês ou ano fora da faixa: o mês corrente, como no Previsto
    const valido = mes >= 1 && mes <= 12 && ano >= 2000 && ano <= 2100;
    const periodo = lerPeriodo(valido ? { mes: chaveMes(ano, mes) } : {}, agora);
    const realizado = await realizadoNoPeriodo(empresaId, periodo);
    return (
      <div className="space-y-6">
        <Cabecalho aba={aba} mes={mes} ano={ano} />
        <AbaRealizado r={realizado} titulo={valido ? `${nomeMes(mes)}/${ano}` : periodo.rotulo} />
      </div>
    );
  }

  const inicioMes = new Date(ano, mes - 1, 1, 0, 0, 0);
  const fimMes = new Date(ano, mes, 0, 23, 59, 59);
  // O mesmo mês na regra da casa (lib/periodo, dias de Brasília) para o a pagar, como na aba Realizado
  const refMes = new Date(Date.UTC(ano, mes - 1, 1));
  const periodoMes = lerPeriodo({ mes: chaveMes(refMes.getUTCFullYear(), refMes.getUTCMonth() + 1) }, agora);

  // Janela dos últimos 6 meses (incluindo o mês selecionado)
  const inicioJanela = new Date(ano, mes - 6, 1, 0, 0, 0);

  const [contasMes, contasJanela, aFaturarTodos, perdasMes, aPagar] = await Promise.all([
    prisma.contaReceber.findMany({
      // Cobranças: a conta parcelada (o lançamento) fica de fora — as parcelas entram, cada uma no seu mês
      where: { empresaId, dataVencimento: { gte: inicioMes, lte: fimMes }, status: { notIn: ["CANCELADO", "PARCELADO"] } },
      include: { cliente: { select: { nome: true, nomeFantasia: true } } },
      orderBy: { dataVencimento: "asc" },
    }),
    prisma.contaReceber.findMany({
      where: { empresaId, dataVencimento: { gte: inicioJanela, lte: fimMes }, status: { notIn: ["CANCELADO", "PARCELADO"] } },
      select: { valor: true, valorRecebido: true, valorPerda: true, status: true, dataVencimento: true },
    }),
    // Opção A (P3): orçamentos aprovados ainda sem fatura, no mês da previsão (lib/financeiro/a-faturar)
    itensAFaturar(empresaId, agora),
    // Perdas do mês: pela data da MARCAÇÃO (é quando a inadimplência vira despesa), não pelo vencimento
    perdasNoPeriodo(empresaId, { gte: inicioMes, lte: fimMes }),
    // Contas a pagar em aberto do mês pelo vencimento, pelo que falta pagar (sem a permissão, fica de fora)
    podeVerPagar ? aPagarPrevistoNoPeriodo(empresaId, periodoMes) : null,
  ]);
  // A perda e o saldo renegociado saem do previsto (previstoDaConta, lib/financeiro/fluxo-caixa)
  const aFaturarMes = aFaturarTodos.filter((i) => i.mes === chaveMes(ano, mes));
  const totalAFaturarMes = aFaturarMes.reduce((acc, i) => acc + i.valor, 0);
  const pedidosAFaturar = await pedidoDosOrcamentos(empresaId, aFaturarMes.map((i) => i.orcamentoId));

  // Cards do mês
  const totalPrevistoMes = contasMes.reduce((acc, c) => acc + previstoDaConta(c), 0);
  // Baixa parcial: o que entrou vai para "Recebido" e o que falta fica em "A receber"/"Atrasado"
  const totalRecebidoMes = contasMes.reduce((acc, c) => acc + recebidoDaConta(c), 0);
  const totalAReceberMes = contasMes.filter((c) => c.status === "A_RECEBER" || c.status === "PREVISTO").reduce((acc, c) => acc + saldoDaConta(c), 0);
  const totalAtrasadoMes = contasMes.filter((c) => c.status === "ATRASADO").reduce((acc, c) => acc + saldoDaConta(c), 0);
  const saldoMes = aPagar ? saldoPrevisto({ aReceber: totalAReceberMes, atrasado: totalAtrasadoMes, aPagar: aPagar.total }) : 0;

  const cards = [
    { label: "Previsto no mês", valor: totalPrevistoMes, cor: "text-ink", bg: "bg-surface-page" },
    { label: "A receber", valor: totalAReceberMes, cor: "text-primary-700", bg: "bg-primary-50" },
    { label: "Recebido", valor: totalRecebidoMes, cor: "text-success-700", bg: "bg-success-50" },
    { label: "Atrasado", valor: totalAtrasadoMes, cor: "text-atrasado-texto", bg: "bg-atrasado-claro" },
    ...(aPagar ? [
      {
        label: "A pagar", valor: aPagar.total, cor: "text-atencao-texto", bg: "bg-atencao-claro",
        dica: "Contas a pagar em aberto com vencimento no mês, pelo que falta pagar. A paga em parte entra pelo saldo. Canceladas ficam fora.",
      },
      {
        label: "Saldo previsto", valor: saldoMes, cor: saldoMes < 0 ? "text-atrasado-texto" : "text-ink", bg: "bg-surface-page",
        dica: "O que falta receber no mês (A receber e Atrasado) menos o que falta pagar (A pagar).",
      },
    ] : []),
    {
      label: "A faturar (orçamentos aprovados)", valor: totalAFaturarMes, cor: "text-acento", bg: "bg-acento-claro",
      dica: "Orçamentos aprovados ainda sem fatura, no mês da previsão de conclusão da OS (sem OS, o mês corrente). Ainda não são contas: viram conta a receber no Faturar.",
    },
    {
      label: "Perdas do mês", valor: perdasMes.valor, cor: "text-ink", bg: "bg-surface-alt",
      dica: "Cobranças marcadas como perda neste mês (o saldo dado como perdido). Saíram do previsto; o que já tinha entrado continua em Recebido.",
    },
  ] as { label: string; valor: number; cor: string; bg: string; dica?: string }[];

  // Gráfico últimos 6 meses
  const meses: { rotulo: string; previsto: number; recebido: number; aFaturar: number }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(ano, mes - 1 - i, 1);
    const chave = chaveMes(d.getFullYear(), d.getMonth() + 1);
    meses.push({
      rotulo: `${MESES_PT[d.getMonth()].slice(0, 3)}/${String(d.getFullYear()).slice(2)}`, previsto: 0, recebido: 0,
      aFaturar: aFaturarTodos.filter((x) => x.mes === chave).reduce((acc, x) => acc + x.valor, 0),
    });
  }
  for (const c of contasJanela) {
    if (!c.dataVencimento) continue;
    const [va, vm] = chaveDiaCivil(c.dataVencimento).split("-").map(Number); // dia gravado, sem fuso
    const idx = meses.findIndex((_, i) => {
      const ref = new Date(ano, mes - 6 + i, 1);
      return ref.getMonth() + 1 === vm && ref.getFullYear() === va;
    });
    if (idx >= 0) {
      meses[idx].previsto += previstoDaConta(c);
      meses[idx].recebido += recebidoDaConta(c);
    }
  }
  const maxBar = Math.max(1, ...meses.map((m) => Math.max(m.previsto, m.recebido, m.aFaturar)));

  // Agrupa contas do mês por semana (a receber e, com a permissão, a pagar)
  const semanas = new Map<number, typeof contasMes>();
  for (const c of contasMes) {
    const dia = c.dataVencimento ? diaDoMesCivil(c.dataVencimento) : 1;
    const semana = semanaDoMes(dia);
    const arr = semanas.get(semana) ?? [];
    arr.push(c);
    semanas.set(semana, arr);
  }
  const pagarSemana = new Map<number, SaidaPrevista[]>();
  for (const p of aPagar?.contas ?? []) {
    const semana = semanaDoMes(Number(p.dia.slice(8, 10)));
    pagarSemana.set(semana, [...(pagarSemana.get(semana) ?? []), p]);
    if (!semanas.has(semana)) semanas.set(semana, []);
  }
  const semanasOrdenadas = [...semanas.entries()].sort((a, b) => a[0] - b[0]);

  return (
    <div className="space-y-6">
      <Cabecalho aba={aba} mes={mes} ano={ano} comPagar={!!aPagar} />

      <div className={cn("grid gap-4", aPagar ? "grid-cols-2 md:grid-cols-4" : "grid-cols-2 md:grid-cols-3 xl:grid-cols-6")}>
        {cards.map((c) => (
          <div key={c.label} className={cn("card p-4", c.bg)} data-card-fluxo={c.label}>
            <p className="text-xs uppercase tracking-wider text-ink-muted flex items-center gap-1">{c.label}{c.dica && <Dica rotulo={c.label} texto={c.dica} />}</p>
            <p className={cn("text-xl font-bold mt-1 tabular-nums", c.cor)}>{formatarMoeda(c.valor)}</p>
          </div>
        ))}
      </div>

      {/* Gráfico previsto vs recebido */}
      <div className="card-padded">
        <h2 className="card-title mb-4">Previsto vs. Recebido vs. A faturar — últimos 6 meses</h2>
        <div className="flex items-end justify-between gap-3 h-56">
          {meses.map((m, i) => (
            <div key={i} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
              <div className="w-full flex items-end justify-center gap-1 h-full">
                <div className="w-1/3 bg-primary-200 rounded-t" style={{ height: `${(m.previsto / maxBar) * 100}%` }} title={`Previsto: ${formatarMoeda(m.previsto)}`} />
                <div className="w-1/3 bg-success-500 rounded-t" style={{ height: `${(m.recebido / maxBar) * 100}%` }} title={`Recebido: ${formatarMoeda(m.recebido)}`} />
                <div className="w-1/3 bg-acento/60 rounded-t" style={{ height: `${(m.aFaturar / maxBar) * 100}%` }} title={`A faturar: ${formatarMoeda(m.aFaturar)}`} data-serie-a-faturar={m.aFaturar} />
              </div>
              <span className="text-[11px] text-ink-muted">{m.rotulo}</span>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-center gap-6 mt-4 text-xs text-ink-muted">
          <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-primary-200" /> Previsto</span>
          <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-success-500" /> Recebido</span>
          <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-acento/60" /> A faturar (orçamentos aprovados)</span>
        </div>
      </div>

      {/* Orçamentos aprovados a faturar no mês (ainda não são contas) */}
      {aFaturarMes.length > 0 && (
        <div className="card-padded" data-lista-a-faturar>
          <div className="flex items-center justify-between mb-3">
            <h2 className="card-title">A faturar em {nomeMes(mes)}/{ano}</h2>
            <span className="text-sm font-semibold text-ink tabular-nums">{formatarMoeda(totalAFaturarMes)}</span>
          </div>
          <div className="divide-y divide-surface-border border border-surface-border rounded-lg">
            {aFaturarMes.map((i) => (
              <div key={i.orcamentoId} className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-surface-alt/60" data-item-a-faturar={i.orcamentoId}>
                <Link href={`/orcamentos/${i.orcamentoId}`} className="min-w-0 flex-1">
                  <p className="text-sm text-ink font-medium truncate">{i.clienteNome}</p>
                  <p className="text-xs text-ink-muted truncate">{i.codigo} · {i.nome} · {i.origemMes === "OS" ? `previsão da ${rotuloDaOs(i.osNumero ?? "")}` : "sem previsão de OS: mês corrente"}</p>
                </Link>
                {/* O cliente exige o pedido dele: a fatura espera (1 clique para informar) */}
                <EtiquetaPedido situacao={pedidosAFaturar.get(i.orcamentoId)} alvo={{ orcamentoIds: [i.orcamentoId] }} />
                <span className="font-semibold text-ink tabular-nums shrink-0">{formatarMoeda(i.valor)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Contas do mês agrupadas por semana */}
      <div className="card-padded">
        <h2 className="card-title mb-4">Contas de {nomeMes(mes)}/{ano} por semana</h2>
        {semanasOrdenadas.length === 0 ? (
          <p className="text-sm text-ink-subtle text-center py-8">Nenhuma conta com vencimento neste mês.</p>
        ) : (
          <div className="space-y-5">
            {semanasOrdenadas.map(([semana, contas]) => {
              // auditoria 05/12, F9: a mesma regra do card "Previsto no mês" (perda e renegociação descontadas):
              // a soma das semanas é o previsto do mês
              const totalSemana = contas.reduce((acc, c) => acc + previstoDaConta(c), 0);
              // R6: o que falta pagar das contas a pagar da semana (a mesma regra do card "A pagar")
              const pagar = pagarSemana.get(semana) ?? [];
              const totalPagarSemana = pagar.reduce((acc, p) => acc + p.valor, 0);
              // Na ordem do vencimento; no mesmo dia, a receber antes do a pagar (como as entradas no Realizado)
              const linhas = [
                ...contas.map((c) => ({ dia: c.dataVencimento ? chaveDiaCivil(c.dataVencimento) : "", c, p: null })),
                ...pagar.map((p) => ({ dia: p.dia, c: null, p })),
              ].sort((a, b) => a.dia.localeCompare(b.dia));
              return (
                <div key={semana}>
                  <div className="flex items-center justify-between gap-x-3 gap-y-1 flex-wrap mb-2">
                    <h3 className="text-xs font-bold text-ink-muted uppercase tracking-wider">Semana {semana}</h3>
                    {aPagar ? (
                      <div className="flex items-center gap-3 text-sm text-ink-muted tabular-nums">
                        <span>Receber <span className="font-semibold text-ink" data-total-semana={semana}>{formatarMoeda(totalSemana)}</span></span>
                        <span>Pagar <span className="font-semibold text-ink" data-total-semana-pagar={semana}>{formatarMoeda(totalPagarSemana)}</span></span>
                      </div>
                    ) : (
                      <span className="text-sm font-semibold text-ink" data-total-semana={semana}>{formatarMoeda(totalSemana)}</span>
                    )}
                  </div>
                  <div className="divide-y divide-surface-border border border-surface-border rounded-lg">
                    {linhas.map(({ c, p }) => p ? <LinhaAPagar key={`p-${p.id}`} p={p} agora={agora} /> : c && (
                      <div key={c.id} className="flex items-center justify-between px-3 py-2.5">
                        <div className="min-w-0">
                          <p className="text-sm text-ink font-medium truncate">{c.cliente.nomeFantasia ?? c.cliente.nome}</p>
                          <p className="text-xs text-ink-muted">{c.numero} · venc. {formatarData(c.dataVencimento)}</p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {/* FIN-02: o mesmo selo da lista de contas a receber ("A vencer", "Vence hoje", "Vencido 3 dias") */}
                          {(() => { const sv = statusVisualReceber(c.status, c.dataVencimento, agora); return <span className={cn("badge-base", sv.classe)} data-status-receber>{sv.label}</span>; })()}
                          <span className="font-semibold text-ink">{formatarMoeda(Number(c.valor))}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

const CAMPO = "bg-white border border-surface-border rounded-lg px-3 py-2 text-sm text-ink focus:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10";

/** Uma conta a pagar no Previsto: pelo que falta pagar, com o status da lista e da ficha; abre a ficha */
function LinhaAPagar({ p, agora }: { p: SaidaPrevista; agora: Date }) {
  const sv = statusVisualPagar(p.status, p.dataVencimento, agora);
  return (
    <Link href={p.href} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2.5 hover:bg-surface-alt/60" data-previsto-pagar={p.id} data-valor={p.valor}>
      {/* No celular, sem espaço para as duas colunas, o status e o valor descem para a linha de baixo */}
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-sm text-ink font-medium truncate">{p.nome}</p>
        <p className="text-xs text-ink-muted">A pagar · {p.numero} · venc. {formatarData(p.dataVencimento)}{p.parcial && <> · total {formatarMoeda(p.valorTotal)}</>}</p>
      </div>
      <div className="flex items-center gap-3 shrink-0 ml-auto">
        <span className={cn("badge-base", sv.classe)} data-status-pagar>{sv.label}</span>
        <span className="font-semibold text-ink tabular-nums">− {formatarMoeda(p.valor)}</span>
      </div>
    </Link>
  );
}

/** Título com a ajuda da aba, o mês escolhido (fica ao trocar de aba) e as abas Previsto / Realizado */
function Cabecalho({ aba, mes, ano, comPagar = false }: { aba: AbaFluxo; mes: number; ano: number; comPagar?: boolean }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-surface-alt rounded-lg"><TrendingUp className="w-5 h-5 text-ink-muted" /></div>
          <h1 className="page-title flex items-center gap-1.5">Fluxo de caixa {aba === "realizado"
            ? <Dica texto={AJUDA_REALIZADO} rotulo="Fluxo de caixa" lado="direita" />
            : comPagar
              ? <Dica texto={AJUDA_COM_PAGAR} rotulo="Fluxo de caixa" lado="direita" />
              : <Dica texto={AJUDA} rotulo="Fluxo de caixa" lado="direita" />}</h1>
        </div>
        <form method="get" className="flex items-center gap-2">
          {aba === "realizado" && <input type="hidden" name="aba" value="realizado" />}
          <select name="mes" defaultValue={mes} className={CAMPO}>
            {MESES_PT.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
          </select>
          <input name="ano" type="number" defaultValue={ano} className={cn("w-24", CAMPO)} />
          <button type="submit" className="bg-primary-500 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-primary-600 transition-all shadow-sm">Ver</button>
        </form>
      </div>
      <AbasLink rotulo="Fluxo de caixa" active={aba} tabs={ABAS_FLUXO.map((a) => ({ id: a.id, label: a.label, href: hrefFluxoCaixa(a.id, mes, ano) }))} />
    </div>
  );
}

/** Aba Realizado: entradas e saídas pela data do dinheiro; os cards somam a lista de baixo */
function AbaRealizado({ r, titulo }: { r: Realizado; titulo: string }) {
  const cards = [
    { label: "Entradas", valor: r.entradas, cor: "text-success-700", bg: "bg-success-50", dica: "Recebimentos de contas a receber no mês, pela data de cada um (parcial também)." },
    { label: "Saídas", valor: r.saidas, cor: "text-atrasado-texto", bg: "bg-atrasado-claro", dica: "Pagamentos de contas a pagar no mês, pela data de cada um (parcial também)." },
    { label: "Saldo do período", valor: r.saldo, cor: r.saldo < 0 ? "text-atrasado-texto" : "text-ink", bg: "bg-surface-page", dica: "Entradas menos saídas do mês." },
  ];
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {cards.map((c) => (
          <div key={c.label} className={cn("card p-4", c.bg)} data-card-fluxo={c.label}>
            <p className="text-xs uppercase tracking-wider text-ink-muted flex items-center gap-1">{c.label}<Dica rotulo={c.label} texto={c.dica} /></p>
            <p className={cn("text-xl font-bold mt-1 tabular-nums", c.cor)}>{formatarMoeda(c.valor)}</p>
          </div>
        ))}
      </div>

      <div className="card-padded" data-lista-realizado>
        <div className="flex items-center justify-between mb-3">
          <h2 className="card-title">Entradas e saídas de {titulo}</h2>
          <span className="text-xs text-ink-muted">{r.movimentos.length === 1 ? "1 movimento" : `${r.movimentos.length} movimentos`}</span>
        </div>
        {r.movimentos.length === 0 ? (
          <p className="text-sm text-ink-subtle text-center py-8">Nenhum recebimento ou pagamento neste mês.</p>
        ) : (
          <div className="divide-y divide-surface-border border border-surface-border rounded-lg">
            {r.movimentos.map((m) => (
              <Link key={m.id} href={m.href} className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-surface-alt/60"
                data-movimento={m.tipo} data-valor={m.valor}>
                <div className="min-w-0">
                  <p className="text-sm text-ink font-medium truncate">{m.nome}</p>
                  <p className="text-xs text-ink-muted truncate">{formatarData(diaCivilDeChave(m.dia))} · {m.numero} · {m.descricao}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {m.parcial && <span className="badge-base bg-surface-linha text-ink-muted" data-parcial>Parcial</span>}
                  <span className={m.tipo === "ENTRADA" ? "badge-base bg-success-50 text-success-700" : "badge-base bg-atrasado-claro text-atrasado-texto"}>
                    {m.tipo === "ENTRADA" ? "Entrada" : "Saída"}
                  </span>
                  <span className={cn("font-semibold tabular-nums", m.tipo === "ENTRADA" ? "text-success-700" : "text-ink")}>
                    {m.tipo === "ENTRADA" ? "" : "− "}{formatarMoeda(m.valor)}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
