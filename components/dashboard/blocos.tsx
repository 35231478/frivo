import Link from "next/link";
import {
  AlertTriangle, CalendarClock, CalendarDays, CheckCircle2, ClipboardCheck, ClipboardList, Clock, FileSignature,
  FileText, Headset, HardHat, Inbox, PlayCircle, ShieldCheck, ShoppingCart, Thermometer, Timer, TrendingUp,
  Truck, Wallet, Wrench, QrCode, Banknote, CalendarRange, FileBadge, ShieldAlert, ShieldX, Gauge, Building2,
} from "lucide-react";
import { hrefAlerta, LABEL_ALERTA, TOM_ALERTA } from "@/lib/projetos/alertas";
import { cn, LABELS_PRIORIDADE } from "@/lib/utils";
import { chaveDiaBR, horaBR, partesBR } from "@/lib/fuso";
import { textoDaHora } from "@/lib/calendario/grid";
import { URL_SOLICITACOES } from "@/lib/solicitacoes";
import type { DadosBloco } from "@/lib/dashboard/dados";
import { DIAS_FORA_DA_FAIXA, textoFaixa } from "@/lib/checklist/faixas";
import { Bloco, GradeKpi, Kpi, Vazio } from "@/components/dashboard/ui";
import { diaMais, hojeBR } from "@/lib/periodo";
import { hrefDocumentosVencendo } from "@/lib/alertas/destinos-sino";
import { DIAS_AVISO_GARANTIA } from "@/lib/equipamento-garantia";
import { AndamentoAoVivo } from "@/components/os/andamento-ao-vivo";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { STATUS_VENCE_HOJE } from "@/lib/prazo-helpers";
import { HREF_OS_ABERTAS } from "@/lib/navegacao/links-os";

/** Blocos do dashboard (Server Components). Cada um recebe só os agregados do seu bloco. */

const DIAS_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

/** "Hoje, 14:30" ou, na visita sem hora marcada, "Hoje, sem horário" (nunca o meio-dia gravado) */
export function dataCurta(iso: string, semHorario = false) {
  const d = new Date(iso);
  const { mes, dia } = partesBR(d);
  const hoje = chaveDiaBR(new Date());
  const amanha = chaveDiaBR(new Date(Date.now() + 864e5));
  const chave = chaveDiaBR(d);
  const rotulo = chave === hoje ? "Hoje" : chave === amanha ? "Amanhã" : `${String(dia).padStart(2, "0")} ${MESES[mes]}`;
  return `${rotulo}, ${textoDaHora(semHorario ? null : horaBR(d))}`;
}

export function BlocoOperacional({ d }: { d: DadosBloco["operacional"] }) {
  return (
    <Bloco id="operacional" titulo="Operacional" icone={ClipboardList} href="/ordens" link="Ver OS">
      <GradeKpi>
        {/* Varredura 16/12, IN-04: conta todo status em aberto, de qualquer data; o link abre o mesmo recorte */}
        <Kpi rotulo="OS abertas" valor={d.abertas} icone={ClipboardList} tom="info" href={HREF_OS_ABERTAS}
          detalhe={d.emAndamento ? plural(d.emAndamento, "em andamento", "em andamento") : "nenhuma em andamento"} />
        {/* DSH-03: conta OS (cada uma uma vez); o bloco por técnico e a Agenda contam atividades */}
        <Kpi rotulo="OS com atividade hoje" valor={d.agendadasHoje} icone={CalendarClock} tom="info" href="/calendario?view=semanal" detalhe="em aberto" />
        <Kpi rotulo="Atrasadas" valor={d.atrasadas} icone={AlertTriangle} tom={d.atrasadas ? "critico" : "ok"} href="/ordens?prazo=atrasadas&periodo=todos"
          detalhe={d.atrasadas ? "prazo vencido" : "nenhuma atrasada"} />
        <Kpi rotulo="Concluídas no mês" valor={d.concluidasMes} icone={CheckCircle2} tom="ok" href="/ordens?status=CONCLUIDA" />
      </GradeKpi>
    </Bloco>
  );
}

export function BlocoOsDoDia({ d }: { d: DadosBloco["os-do-dia"] }) {
  return (
    <Bloco id="os-do-dia" titulo="Atividades de hoje por técnico" icone={HardHat} href="/calendario?view=semanal" link="Agenda">
      {d.total === 0 ? <Vazio>Nenhuma atividade agendada para hoje.</Vazio> : (
        <ul className="divide-y divide-surface-border -my-1">
          {d.linhas.map((l) => {
            const pct = l.total ? Math.round((l.concluidas / l.total) * 100) : 0;
            return (
              <li key={l.chave} className="py-2.5 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className={cn("text-sm font-medium truncate", l.chave === "sem-tecnico" ? "text-atencao-texto" : "text-ink")}>{l.nome}</p>
                  <p className="text-xs text-ink-subtle truncate">
                    {l.equipe ? `${rotuloEquipe(l.equipe)} · ` : ""}{plural(l.concluidas, "concluída", "concluídas")}
                    {/* A19: correndo agora, o estado do app (ponto vivo e tempo); senão, a conta de sempre */}
                    {l.aoVivoDesde ? <>{" · "}<AndamentoAoVivo desde={l.aoVivoDesde} className="text-xs" /></>
                      : l.emAndamento ? ` · ${l.emAndamento} em andamento` : ""}
                  </p>
                </div>
                <div className="w-24 sm:w-32 shrink-0" title={`${l.concluidas} de ${l.total} concluídas`}>
                  <div className="h-1.5 rounded-full bg-surface-linha overflow-hidden" role="meter" aria-valuemin={0} aria-valuemax={l.total} aria-valuenow={l.concluidas} aria-label={`${l.nome}: ${l.concluidas} de ${l.total} concluídas`}>
                    <div className="h-full rounded-full bg-primary-500" style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <span className="text-sm font-semibold text-ink tabular-nums w-10 text-right">{l.concluidas}/{l.total}</span>
              </li>
            );
          })}
          {d.outros > 0 && <li className="pt-2 text-xs text-ink-subtle">+ {plural(d.outros, "técnico", "técnicos")} com atividades hoje</li>}
        </ul>
      )}
    </Bloco>
  );
}

export function BlocoSolicitacoes({ d }: { d: DadosBloco["solicitacoes"] }) {
  return (
    <Bloco id="solicitacoes" titulo="Solicitações pendentes" icone={Headset} href={URL_SOLICITACOES} link={d.total ? `Ver ${d.total}` : "Ver"}>
      {d.total === 0 ? <Vazio>Nenhuma solicitação aguardando atendimento.</Vazio> : (
        <ul className="divide-y divide-surface-border -my-1">
          {d.recentes.map((s) => (
            <li key={s.id}>
              <Link href={`/ordens/${s.id}`} className="py-2.5 flex items-start gap-3 hover:bg-surface-alt -mx-2 px-2 rounded-lg">
                <Inbox className="w-4 h-4 text-acento mt-0.5 shrink-0" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-ink truncate"><span className="font-mono text-xs font-semibold text-primary-600 mr-1.5">{s.numero}</span>{s.cliente}</p>
                  <p className="text-xs text-ink-subtle truncate">{s.resumo}</p>
                </div>
                {s.prioridade !== "NORMAL" && s.prioridade !== "BAIXA" && (
                  <span className="text-[11px] font-semibold text-atrasado-texto bg-atrasado-claro rounded px-1.5 py-0.5 shrink-0 inline-flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" aria-hidden />{LABELS_PRIORIDADE[s.prioridade] ?? s.prioridade}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Bloco>
  );
}

/** Faixa de 14 dias: mais atividades = tom mais escuro (um só tom). Número e dia sempre escritos. */
function corDia(total: number, max: number) {
  if (!total) return "bg-surface-alt text-ink-subtle border-surface-border";
  const r = total / Math.max(max, 1);
  if (r > 0.75) return "bg-primary-700 text-white border-primary-700";
  if (r > 0.5) return "bg-primary-500 text-white border-primary-500";
  if (r > 0.25) return "bg-primary-200 text-primary-900 border-primary-200";
  return "bg-primary-50 text-primary-800 border-primary-100";
}

export function BlocoAgenda({ d }: { d: DadosBloco["agenda"] }) {
  const max = Math.max(...d.dias.map((x) => x.total), 0);
  const total = d.dias.reduce((s, x) => s + x.total, 0);
  return (
    <Bloco id="agenda" titulo="Agenda: próximos 14 dias" icone={CalendarDays} href="/calendario" link="Calendário">
      <div>
        <ol className="grid grid-cols-7 gap-1 sm:gap-1.5" aria-label={`${total} atividades nos próximos 14 dias`}>
          {d.dias.map((dia, i) => {
            const { ano, mes, dia: n } = partesBR(new Date(dia.inicio));
            const semana = new Date(Date.UTC(ano, mes, n)).getUTCDay();
            return (
              <li key={dia.chave}>
                <Link href={`/calendario?view=semanal&ano=${ano}&mes=${mes + 1}&dia=${n}`}
                  title={`${DIAS_SEMANA[semana]} ${n}/${mes + 1}: ${plural(dia.total, "atividade", "atividades")}`}
                  className={cn("flex flex-col items-center rounded-lg border py-1.5 transition-transform hover:-translate-y-0.5", corDia(dia.total, max), i === 0 && "ring-2 ring-offset-1 ring-primary-300")}>
                  <span className="text-[9px] sm:text-[10px] uppercase tracking-wide opacity-80">{i === 0 ? "hoje" : DIAS_SEMANA[semana]}</span>
                  <span className="text-sm font-semibold leading-tight">{n}</span>
                  <span className="text-[11px] tabular-nums font-medium">{dia.total || "–"}</span>
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
      <p className="label-uppercase mt-4 mb-2">Próximas atividades</p>
      {d.proximas.length === 0 ? <Vazio>Nada agendado nos próximos 14 dias.</Vazio> : (
        <ul className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
          {d.proximas.map((a) => (
            <li key={a.id} className="border-b border-surface-border min-w-0">
              <Link href={`/ordens/${a.osId}`} className="py-2 flex items-center gap-3 hover:bg-surface-alt -mx-2 px-2 rounded-lg">
                <span className="text-xs font-semibold text-ink-muted w-24 sm:w-28 shrink-0 tabular-nums">{dataCurta(a.quando, a.semHorario)}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-ink truncate"><span className="font-mono text-xs font-semibold text-primary-600 mr-1.5">{a.numero}</span>{a.cliente}</p>
                  <p className="text-xs text-ink-subtle truncate">{a.titulo}{a.tecnico ? ` · ${a.tecnico}` : " · sem técnico"}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Bloco>
  );
}

export function BlocoComercial({ d }: { d: DadosBloco["comercial"] }) {
  return (
    <Bloco id="comercial" titulo="Comercial" icone={FileSignature}>
      <GradeKpi colunas={2} valores>
        {d.contratosAtivos !== null && <Kpi rotulo="Contratos ativos" valor={d.contratosAtivos} icone={FileText} tom="info" href="/contratos" detalhe="ativo ou em renovação" />}
        {d.contratosVencendo !== null && (
          // Proposta 5.4: os dias de aviso da empresa; o link abre a lista no filtro Vencendo (o mesmo número)
          <Kpi rotulo={`Vencendo em ${d.contratoAvisoDias} dias`} valor={d.contratosVencendo} icone={CalendarRange} tom={d.contratosVencendo ? "atencao" : "ok"}
            href="/contratos?status=VENCENDO" detalhe={d.contratosVencendo ? "renovar ou encerrar" : "nenhum vencendo"} />
        )}
        {/* D14: a mesma regra do card "Vencidos" da lista; o link abre a lista já no filtro Vencido */}
        {d.contratosVencidos !== null && (
          <Kpi rotulo="Contratos vencidos" valor={d.contratosVencidos} icone={AlertTriangle} tom={d.contratosVencidos ? "critico" : "ok"}
            href="/contratos?status=VENCIDO" detalhe={d.contratosVencidos ? "fim da vigência já passou" : "nenhum vencido"} />
        )}
        {d.orcamentosAbertos !== null && <Kpi rotulo="Orçamentos em aberto" valor={d.orcamentosAbertos} icone={ClipboardList} tom="info" href="/orcamentos" detalhe="rascunho ou enviado" />}
        {d.orcamentosEnviados && (
          <Kpi rotulo="Aguardando cliente" valor={d.orcamentosEnviados.valor} moeda icone={TrendingUp} tom="neutro" href="/orcamentos?status=ENVIADO&periodo=todos"
            detalhe={plural(d.orcamentosEnviados.quantidade, "orçamento enviado", "orçamentos enviados")} />
        )}
      </GradeKpi>
    </Bloco>
  );
}

/**
 * auditoria 05/12, N8: cada indicador abre Contas a receber com o filtro que a lista já aceita
 * (lib/listas/filtros › whereListaReceber; período pelo vencimento, lib/periodo › lerPeriodo):
 *  - Faturado no mês: o mês corrente (padrão da lista) no card "Total do período";
 *  - A receber: os títulos em aberto (Vencido, Vence hoje, A vencer) em todo o período;
 *  - Vencidos: o card "Vencidos" em todo o período;
 *  - Próximos 7 dias: de hoje a hoje + 7 (a mesma janela de lib/dashboard/dados), Vence hoje e A vencer.
 */
export function destinosFinanceiro(agora = new Date()) {
  const base = "/financeiro/contas-receber";
  const hoje = hojeBR(agora);
  return {
    faturadoMes: `${base}?card=TOTAL`,
    aReceber: `${base}?status=VENCIDO,VENCE_HOJE,A_VENCER&periodo=todos`,
    vencidos: `${base}?card=VENCIDO&periodo=todos`,
    proximos7: `${base}?de=${hoje}&ate=${diaMais(hoje, 7)}&status=VENCE_HOJE,A_VENCER`,
  };
}

export function BlocoFinanceiro({ d }: { d: DadosBloco["financeiro"] }) {
  const destino = destinosFinanceiro();
  return (
    <Bloco id="financeiro" titulo="Financeiro" icone={Wallet} href="/financeiro/contas-receber" link="Contas a receber">
      <GradeKpi colunas={2} valores>
        <Kpi rotulo="Faturado no mês" valor={d.faturadoMes} moeda icone={TrendingUp} tom="info" href={destino.faturadoMes}
          detalhe={`recebido: ${d.recebidoMes.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`} />
        <Kpi rotulo="A receber" valor={d.aReceber.valor} moeda icone={Banknote} tom="neutro" href={destino.aReceber}
          detalhe={plural(d.aReceber.quantidade, "título em aberto", "títulos em aberto")} />
        <Kpi rotulo="Vencidos" valor={d.vencidos.valor} moeda icone={AlertTriangle} tom={d.vencidos.quantidade ? "critico" : "ok"} href={destino.vencidos}
          detalhe={d.vencidos.quantidade ? `${plural(d.vencidos.quantidade, "título", "títulos")} · ${plural(d.vencidos.clientes, "cliente", "clientes")}` : "nenhum vencido"} />
        <Kpi rotulo="Próximos 7 dias" valor={d.proximos7.valor} moeda icone={Clock} tom={d.proximos7.quantidade ? "atencao" : "neutro"} href={destino.proximos7}
          detalhe={plural(d.proximos7.quantidade, "título a vencer", "títulos a vencer")} />
      </GradeKpi>
    </Bloco>
  );
}

export function BlocoEquipamentos({ d, temQr = true }: { d: DadosBloco["equipamentos"]; temQr?: boolean }) {
  return (
    <Bloco id="equipamentos" titulo="Equipamentos" icone={Thermometer} href="/equipamentos" link="Ver equipamentos">
      <GradeKpi colunas={2}>
        <Kpi rotulo="Cadastrados" valor={d.total} icone={Thermometer} tom="info" href="/equipamentos" />
        {/* auditoria 05/12, N8: a lista com o filtro de garantia (lib/equipamento-listagem › lerFiltros) */}
        <Kpi rotulo="Garantia vencendo" valor={d.garantiaVencendo} icone={ShieldCheck} tom={d.garantiaVencendo ? "atencao" : "ok"} href="/equipamentos?garantia=vencendo"
          detalhe={d.garantiaVencendo ? `nos próximos ${d.avisoGarantiaDias ?? DIAS_AVISO_GARANTIA} dias` : `${d.garantiaVigente} em garantia`} />
        {/* Campo-ponte: a contagem "Sem QR Code" só faz sentido para quem usa o módulo QR Codes */}
        {temQr && <Kpi rotulo="Sem QR Code" valor={d.semQr} icone={QrCode} tom={d.semQr ? "atencao" : "ok"} href="/qrcodes" detalhe="sem etiqueta vinculada" />}
        {/* Medição fora da faixa esperada (app de campo): só alerta. DSH-02: o número conta equipamentos e abre a lista
            deles (antes abria só a OS da última leitura); cada leitura abaixo abre a sua OS */}
        {d.foraDaFaixa && (
          <Kpi rotulo="Fora do esperado" valor={d.foraDaFaixa.equipamentos} icone={Gauge} tom={d.foraDaFaixa.equipamentos ? "atencao" : "ok"}
            href="/equipamentos?medicao=fora"
            detalhe={`${d.foraDaFaixa.equipamentos === 1 ? "equipamento" : "equipamentos"} · ${d.foraDaFaixaDias ?? DIAS_FORA_DA_FAIXA} dias`} />
        )}
      </GradeKpi>
      {(d.foraDaFaixa?.ultimas.length ?? 0) > 0 && (
        <ul className="divide-y divide-surface-border mt-3" data-fora-da-faixa-painel>
          {d.foraDaFaixa!.ultimas.map((u) => (
            <li key={u.id}>
              <Link href={`/ordens/${u.os.id}?aba=relatorios`} className="py-2 flex items-start gap-3 hover:bg-surface-alt -mx-2 px-2 rounded-lg">
                <Gauge className="w-4 h-4 text-atencao mt-0.5 shrink-0" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-ink truncate">{u.equipamento} · {u.item} {u.valor !== null ? `${String(u.valor).replace(".", ",")} ${u.unidade ?? ""}` : ""}</p>
                  <p className="text-xs text-ink-subtle truncate">{u.os.numero} · esperado {textoFaixa(u.faixa, u.unidade)}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Bloco>
  );
}

export function BlocoPmoc({ d }: { d: DadosBloco["pmoc"] }) {
  return (
    <Bloco id="pmoc" titulo="PMOC" icone={FileBadge} href="/pmoc" link="Ver planos">
      <GradeKpi colunas={3}>
        <Kpi rotulo="Vigentes" valor={d.vigentes} icone={ShieldCheck} tom="info" href="/pmoc?status=VIGENTE" />
        <Kpi rotulo="Vencendo" valor={d.vencendo} icone={ShieldAlert} tom={d.vencendo ? "atencao" : "ok"} href="/pmoc?status=VENCENDO" detalhe={`em até ${d.diasAviso} dias`} />
        <Kpi rotulo="Expirados" valor={d.expirados} icone={ShieldX} tom={d.expirados ? "critico" : "ok"} href="/pmoc?status=EXPIRADO" />
      </GradeKpi>
      {d.avisos.length > 0 && (
        <ul className="divide-y divide-surface-border mt-3" data-avisos-pmoc>
          {d.avisos.map((a) => (
            <li key={a.id}>
              <Link href={`/pmoc/${a.id}`} className="py-2 flex items-start gap-3 hover:bg-surface-alt -mx-2 px-2 rounded-lg">
                {a.tipo === "EXPIRADO" ? <ShieldX className="w-4 h-4 text-atrasado mt-0.5 shrink-0" aria-hidden /> : <ShieldAlert className="w-4 h-4 text-atencao mt-0.5 shrink-0" aria-hidden />}
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-ink truncate">{a.nome}</p>
                  <p className="text-xs text-ink-subtle truncate">{a.cliente} · {a.texto}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Bloco>
  );
}

export function BlocoFrota({ d }: { d: DadosBloco["frota"] }) {
  return (
    <Bloco id="frota" titulo="Frota" icone={Truck} href="/veiculos" link="Ver veículos">
      <GradeKpi colunas={2}>
        {/* auditoria 05/12, N8: a frota com o filtro do número (lib/veiculo-listagem › lerFiltrosVeiculos); os
            números contam todo status, então os avisos abrem com "todos"; documentos: a mesma regra do sino */}
        <Kpi rotulo="Em manutenção" valor={d.veiculosManutencao} icone={Wrench} tom={d.veiculosManutencao ? "atencao" : "ok"} href="/veiculos?status=manutencao" />
        <Kpi rotulo="Checklist pendente" valor={d.checklistPendente} icone={ClipboardCheck} tom={d.checklistPendente ? "atencao" : "ok"} href="/veiculos/checklist" detalhe="hoje" />
        <Kpi rotulo="Documentos vencendo" valor={d.documentosVencendo} icone={AlertTriangle} tom={d.documentosVencendo ? "critico" : "ok"} href={hrefDocumentosVencendo(d.documentosVencendo, d.documentoVencendoVeiculoId)} detalhe={`próximos ${d.diasAvisoVeiculo} dias`} />
        <Kpi rotulo="Revisões chegando" valor={d.revisaoChegando} icone={PlayCircle} tom={d.revisaoChegando ? "atencao" : "ok"} href="/veiculos?aviso=revisao_proxima&status=todos" detalhe={`próximos ${d.diasAvisoVeiculo} dias`} />
      </GradeKpi>
    </Bloco>
  );
}

export function BlocoPrazos({ d }: { d: DadosBloco["prazos"] }) {
  return (
    <Bloco id="prazos" titulo="Etapas com prazo" icone={Timer} href="/ordens/etapas" link="Ver etapas">
      <GradeKpi colunas={d.pedidosPendentes === null ? 2 : 3}>
        <Kpi rotulo="Etapas vencidas" valor={d.prazosVencidos} icone={AlertTriangle} tom={d.prazosVencidos ? "critico" : "ok"} href="/ordens/etapas?status=ATRASADO" />
        <Kpi rotulo="Vencendo hoje" valor={d.etapasVencendoHoje} icone={Clock} tom={d.etapasVencendoHoje ? "atencao" : "ok"} href={`/ordens/etapas?status=${STATUS_VENCE_HOJE}`} />
        {d.pedidosPendentes !== null && <Kpi rotulo="Compras pendentes" valor={d.pedidosPendentes} icone={ShoppingCart} tom={d.pedidosPendentes ? "atencao" : "ok"} href="/compras/pedidos?abertos=1" />}
      </GradeKpi>
    </Bloco>
  );
}

/** O-6 (PR C): as obras em andamento — quantas, com alerta, atrasadas — e as primeiras com alerta (só com obra na empresa) */
export function BlocoObras({ d }: { d: DadosBloco["obras"] }) {
  if (!d.temObra) return null;
  return (
    <Bloco id="obras" titulo="Obras em andamento" icone={Building2} href="/projetos?situacao=ANDAMENTO" link="Ver obras">
      <GradeKpi colunas={3}>
        <Kpi rotulo="Em andamento" valor={d.emAndamento} icone={Building2} tom="info" href="/projetos?situacao=ANDAMENTO" />
        <Kpi rotulo="Com alerta" valor={d.comAlerta} icone={AlertTriangle} tom={d.comAlerta ? "atencao" : "ok"} href="/projetos?alerta=1" />
        <Kpi rotulo="Atrasadas" valor={d.atrasadas} icone={Clock} tom={d.atrasadas ? "critico" : "ok"} href="/projetos?atrasadas=1" />
      </GradeKpi>
      {d.obras.length > 0 && (
        <ul className="divide-y divide-surface-border mt-3" data-obras-alerta>
          {d.obras.map((o) => (
            <li key={o.id} className="py-2 space-y-1" data-obra-alerta={o.numero}>
              <Link href={`/projetos/${o.id}`} className="block text-sm text-ink truncate hover:text-acento"><span className="text-ink-muted tabular-nums">{o.numero}</span> {o.titulo}</Link>
              <span className="flex flex-wrap gap-1">
                {o.alertas.map((a) => (
                  <Link key={a.tipo} href={hrefAlerta(o.id, a)} data-alerta={a.tipo}
                    className={cn("text-[11px] leading-4 font-medium px-1.5 py-0.5 rounded whitespace-nowrap hover:underline", TOM_ALERTA[a.tipo] === "atrasado" ? "bg-atrasado-claro text-atrasado-texto" : "bg-atencao-claro text-atencao-texto")}>
                    {LABEL_ALERTA[a.tipo]}{a.detalhe ? ` · ${a.detalhe}` : ""}
                  </Link>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Bloco>
  );
}
