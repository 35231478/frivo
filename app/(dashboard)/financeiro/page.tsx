import type { Metadata } from "next";
import Link from "next/link";
import { pode } from "@/lib/permissoes";
import { redirect } from "next/navigation";
import { formatarMoeda, cn } from "@/lib/utils";
import { resumoFinanceiro } from "@/lib/financeiro-server";
import { Dica } from "@/components/ui/dica";
import { GraficoEntradasSaidas } from "@/components/financeiro/grafico-entradas-saidas";
import {
  Wallet, TrendingUp, TrendingDown, AlertTriangle, CheckCircle, Receipt, Upload, CalendarClock,
} from "lucide-react";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";

export const metadata: Metadata = { title: "Dashboard financeiro" };

/** "1 conta" / "3 contas": o plural escrito do manifesto, nunca a forma abreviada entre parênteses. */
const plural = (n: number, um: string, muitos: string) => `${n} ${n === 1 ? um : muitos}`;

const AJUDA = "O mês corrente em números: o que entrou, o que saiu e o que ainda está em aberto. Os cards de contas levam para a lista que os explica, com os mesmos filtros; o saldo previsto é a conta entre eles. O fechamento do caixa, dia a dia, fica em Fluxo de caixa.";

export default async function FinanceiroDashboardPage() {
  const session = await exigirModuloNaPagina("financeiro");
  if (!pode(session!.user!.permissoes, "financeiro", "visualizar", session!.user!.role)) redirect("/sem-permissao");
  const r = await resumoFinanceiro(session!.user!.empresaId);
  // auditoria 05/12, N4: Contas a receber exige Financeiro › Contas a receber (a mesma exigência da página dela)
  const podeReceber = pode(session!.user!.permissoes, "financeiro", "contasReceber", session!.user!.role);
  const seReceber = (href: string) => (podeReceber ? href : undefined);

  const cards = [
    {
      titulo: "A receber este mês", valor: r.aReceberMes.valor, qtd: r.aReceberMes.qtd, icone: Receipt, cor: "text-primary-600", bg: "bg-primary-50", href: seReceber("/financeiro/contas-receber"),
      // Opção A: os orçamentos aprovados ainda sem fatura entram na previsão, numa linha à parte
      aFaturar: r.aReceberMes.aFaturar,
    },
    { titulo: "Recebido este mês", valor: r.recebidoMes.valor, qtd: r.recebidoMes.qtd, icone: CheckCircle, cor: "text-success-600", bg: "bg-success-50", href: seReceber("/financeiro/contas-receber?card=RECEBIDO") },
    { titulo: "Vencido (a receber)", valor: r.vencidoReceber.valor, qtd: r.vencidoReceber.qtd, icone: AlertTriangle, cor: "text-atrasado", bg: "bg-atrasado-claro", href: seReceber("/financeiro/contas-receber?card=VENCIDO&periodo=todos"), alerta: r.vencidoReceber.qtd > 0 },
    { titulo: "A pagar este mês", valor: r.aPagarMes.valor, qtd: r.aPagarMes.qtd, icone: Upload, cor: "text-atencao", bg: "bg-atencao-claro", href: "/financeiro/contas-pagar" },
    { titulo: "Contas a pagar vencidas", valor: r.pagasVencidas.valor, qtd: r.pagasVencidas.qtd, icone: AlertTriangle, cor: "text-atrasado", bg: "bg-atrasado-claro", href: "/financeiro/contas-pagar?card=VENCIDO&periodo=todos", alerta: r.pagasVencidas.qtd > 0 },
    { titulo: "Saldo previsto", valor: r.saldoPrevisto, icone: Wallet, cor: r.saldoPrevisto >= 0 ? "text-success-600" : "text-atrasado", bg: r.saldoPrevisto >= 0 ? "bg-success-50" : "bg-atrasado-claro",
      // Sem link: é uma conta sobre os outros cards (não há uma lista que a explique)
      dica: "Contas a receber em aberto do mês + orçamentos aprovados a faturar − contas a pagar do mês." },
  ] as { titulo: string; valor: number; qtd?: number; icone: typeof Wallet; cor: string; bg: string; href?: string; alerta?: boolean; aFaturar?: { valor: number; qtd: number }; dica?: string }[];


  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="p-2 bg-surface-alt rounded-lg"><Wallet className="w-5 h-5 text-ink-muted" /></div>
        <h1 className="page-title flex items-center gap-1.5">Dashboard financeiro <Dica texto={AJUDA} rotulo="Dashboard financeiro" lado="direita" /></h1>
      </div>

      {/* Cards do mês */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((c) => {
          const conteudo = (
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">{c.titulo}</p>
                  <p className={cn("text-2xl font-bold mt-2 tabular-nums", c.cor)} data-valor-card>{formatarMoeda(c.valor)}</p>
                  {c.qtd != null && <p className="text-xs text-ink-subtle mt-1">{c.qtd === 1 ? "1 conta" : `${c.qtd} contas`}</p>}
                  {c.aFaturar && c.aFaturar.qtd > 0 && (
                    <p className="text-xs text-ink-muted mt-1.5 pr-6" data-a-faturar>
                      inclui <strong className="text-ink tabular-nums">{formatarMoeda(c.aFaturar.valor)}</strong> a faturar · {c.aFaturar.qtd} {c.aFaturar.qtd === 1 ? "orçamento" : "orçamentos"}
                    </p>
                  )}
                </div>
                <div className={cn("p-3 rounded-card shrink-0", c.bg)}><c.icone className={cn("w-6 h-6", c.cor)} /></div>
              </div>
          );
          const caixa = cn("block h-full bg-white rounded-card border p-5 shadow-card", c.alerta ? "border-atrasado/20" : "border-surface-border");
          return (
          // O ⓘ fica FORA do link (botão dentro de link é HTML inválido)
          <div key={c.titulo} className="relative" data-card-financeiro={c.titulo}>
            {c.href ? (
              <Link href={c.href} className={cn(caixa, "hover:shadow-card-hover transition-all", !c.alerta && "hover:border-primary-200")}>{conteudo}</Link>
            ) : (
              // auditoria 05/12: sem a permissão da lista (N4) ou sem lista própria, como o Saldo previsto (N9),
              // o card só mostra o número, sem link para o "sem permissão" nem para esta mesma página
              <div className={caixa} data-card-sem-link>{conteudo}</div>
            )}
            {c.aFaturar && c.aFaturar.qtd > 0 && (
              <span className="absolute bottom-4 right-4">
                <Dica rotulo="A faturar" texto="Orçamentos aprovados ainda sem fatura, previstos para este mês (pela previsão de conclusão da OS; sem OS, o mês corrente). Viram conta a receber no Faturar." />
              </span>
            )}
            {c.dica && <span className="absolute bottom-4 right-4"><Dica rotulo={c.titulo} texto={c.dica} /></span>}
          </div>
          );
        })}
      </div>

      {/* Entradas × Saídas: um eixo, valores no eixo, resultado do mês e do período (components/financeiro/grafico-entradas-saidas) */}
      <GraficoEntradasSaidas meses={r.meses} />

      {/* Alertas do dia */}
      <div className="card-padded">
        <h2 className="card-title mb-3">Alertas do dia</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <AlertaItem icone={CalendarClock} cor="text-atencao" bg="bg-atencao-claro" titulo="Vencem hoje" valor={plural(r.alertas.vencemHoje, "conta", "contas")} detalhe={`${r.alertas.vencemHojeReceber} a receber · ${r.alertas.vencemHojePagar} a pagar`} />
          <AlertaItem icone={AlertTriangle} cor="text-atrasado" bg="bg-atrasado-claro" titulo="Vencidas sem notificação" valor={plural(r.alertas.vencidasSemNotificacao, "conta", "contas")} detalhe="Atrasadas há mais de 3 dias" />
          <AlertaItem icone={r.saldoPrevisto >= 0 ? TrendingUp : TrendingDown} cor={r.saldoPrevisto >= 0 ? "text-success-600" : "text-atrasado"} bg={r.saldoPrevisto >= 0 ? "bg-success-50" : "bg-atrasado-claro"} titulo="Saldo previsto do mês" valor={formatarMoeda(r.saldoPrevisto)} detalhe="Receber (com a faturar) − Pagar (em aberto)" />
        </div>
      </div>
    </div>
  );
}

function AlertaItem({ icone: Icone, cor, bg, titulo, valor, detalhe }: any) {
  return (
    <div className="flex items-start gap-3 border border-surface-border rounded-lg p-4">
      <div className={cn("p-2 rounded-lg shrink-0", bg)}><Icone className={cn("w-5 h-5", cor)} /></div>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">{titulo}</p>
        <p className={cn("text-lg font-bold mt-0.5", cor)}>{valor}</p>
        <p className="text-xs text-ink-subtle">{detalhe}</p>
      </div>
    </div>
  );
}
