import Link from "next/link";
import type { ReactNode } from "react";
import { Activity, CalendarCheck, CalendarRange, ClipboardList, Pencil, Siren, Timer } from "lucide-react";
import { PmocCronograma } from "@/components/pmoc/pmoc-cronograma";
import { CronogramaRecolhido } from "@/components/contratos/cronograma-recolhido";
import { FormSection } from "@/components/ui/form-field";
import { StatusPill, TOM_ESTAGIO_OS, type TomStatus } from "@/components/ui/status-pill";
import { PLANILHA } from "@/lib/planilha";
import { LABELS_STATUS_OS, cn, formatarData } from "@/lib/utils";
import type { ProgressoVigencia } from "@/lib/contratos/termino";
import { percentualConcluido, ROTULO_PRAZO_CONTRATO, type Acompanhamento, type ContagemOs, type SituacaoPrazoContrato } from "@/lib/contratos/acompanhamento";
import type { OsDaLista } from "@/lib/contratos/acompanhamento-server";
import { PrimeiraVez } from "@/components/ui/sem-dado";

const TOM_PRAZO_CONTRATO: Record<SituacaoPrazoContrato, TomStatus> = { DENTRO: "ok", EM_RISCO: "atencao", VIOLADO: "atrasado" };

function Cartao({ titulo, icone, children, ...dados }: { titulo: string; icone: ReactNode; children: ReactNode; [k: `data-${string}`]: string }) {
  return (
    <div className="rounded-card border border-surface-border bg-white p-4 space-y-2" {...dados}>
      <p className="flex items-center gap-1.5 text-xs font-bold text-ink-muted uppercase tracking-wider">{icone}{titulo}</p>
      {children}
    </div>
  );
}

function Barra({ pct, cor = "bg-acento", rotulo }: { pct: number; cor?: string; rotulo: string }) {
  return (
    <span className="block h-1.5 rounded-full bg-surface-linha overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={rotulo}>
      <span className={cn("block h-full rounded-full", cor)} style={{ width: `${pct}%` }} />
    </span>
  );
}

/** "5 de 12 concluídas" com a barra (nada previsto: o aviso no lugar) */
function Contagem({ c, vazio, rotulo }: { c: ContagemOs; vazio: string; rotulo: string }) {
  const pct = percentualConcluido(c);
  if (pct === null) return <p className="text-sm text-ink-muted">{vazio}</p>;
  return (
    <>
      <p className="text-2xl font-bold text-ink tabular-nums">{c.concluidas}<span className="text-base font-medium text-ink-muted"> de {c.total}</span></p>
      <Barra pct={pct} cor="bg-success-600" rotulo={rotulo} />
      <p className="text-xs text-ink-muted">{pct}% concluídas</p>
    </>
  );
}

/**
 * Item 5 (como no Field): a aba ACOMPANHAMENTO. O progresso da vigência, as visitas previstas (as OS do plano ligado) e
 * as ocorrências (as OS fora do plano), feitas de quantas, e os prazos de atendimento. Tudo derivado das OS.
 */
export function PainelAcompanhamento({ progresso, numeros, temPlano }: { progresso: ProgressoVigencia | null; numeros: Acompanhamento; temPlano: boolean }) {
  const { prazos } = numeros;
  const comPrazo = prazos.DENTRO + prazos.EM_RISCO + prazos.VIOLADO;
  return (
    <FormSection title="Acompanhamento" icon={<Activity className="w-3.5 h-3.5" />} dica="Os números saem das OS do contrato: as previstas vêm do plano de manutenção ligado; as ocorrências são as OS fora do plano.">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-acompanhamento-contrato>
        <Cartao titulo="Progresso da vigência" icone={<Timer className="w-3.5 h-3.5" />} data-acompanhamento-progresso={progresso ? String(progresso.pct) : ""}>
          {progresso ? (
            <>
              <p className="text-2xl font-bold text-ink tabular-nums">{progresso.pct}%</p>
              <Barra pct={progresso.pct} rotulo="Progresso da vigência" />
              <p className="text-xs text-ink-muted">Dia {progresso.decorridos} de {progresso.total}</p>
            </>
          ) : <p className="text-sm text-ink-muted">Sem data de término: o progresso não se aplica.</p>}
        </Cartao>
        <Cartao titulo="Visitas previstas" icone={<CalendarCheck className="w-3.5 h-3.5" />} data-acompanhamento-previstas={`${numeros.previstas.concluidas}/${numeros.previstas.total}`}>
          <Contagem c={numeros.previstas} rotulo="Visitas previstas concluídas"
            vazio={temPlano ? "O plano ainda não gerou visitas." : "Sem plano de manutenção ligado a este contrato."} />
        </Cartao>
        <Cartao titulo="Ocorrências" icone={<Siren className="w-3.5 h-3.5" />} data-acompanhamento-ocorrencias={`${numeros.ocorrencias.concluidas}/${numeros.ocorrencias.total}`}>
          <Contagem c={numeros.ocorrencias} rotulo="Ocorrências concluídas" vazio="Nenhuma OS fora do plano." />
        </Cartao>
        <Cartao titulo="Prazos de atendimento" icone={<ClipboardList className="w-3.5 h-3.5" />} data-acompanhamento-prazos={`${prazos.DENTRO}/${prazos.EM_RISCO}/${prazos.VIOLADO}`}>
          {comPrazo ? (
            <ul className="space-y-1.5">
              {(Object.keys(ROTULO_PRAZO_CONTRATO) as SituacaoPrazoContrato[]).map((s) => (
                <li key={s} className="flex items-center justify-between gap-2 text-sm" data-prazo-contrato={s}>
                  <StatusPill tom={TOM_PRAZO_CONTRATO[s]} tamanho="sm">{ROTULO_PRAZO_CONTRATO[s]}</StatusPill>
                  <span className="font-semibold tabular-nums text-ink">{prazos[s]}</span>
                </li>
              ))}
            </ul>
          ) : <PrimeiraVez compacto frase="Nenhum chamado com prazo de atendimento." />}
        </Cartao>
      </div>
    </FormSection>
  );
}

function TabelaOs({ oss, comPrazo, vazio, ...dados }: { oss: OsDaLista[]; comPrazo: boolean; vazio: string; [k: `data-${string}`]: string }) {
  if (!oss.length) return <p className="text-sm text-ink-muted py-2" {...dados}>{vazio}</p>;
  return (
    <div className="overflow-x-auto" {...dados}>
      <table className={PLANILHA.tabela}>
        <thead>
          <tr className={PLANILHA.cabecalho}>
            <th className={cn(PLANILHA.th, "text-left")}>OS</th>
            <th className={cn(PLANILHA.th, "text-left")}>Data</th>
            <th className={cn(PLANILHA.th, "text-left")}>Serviço</th>
            <th className={cn(PLANILHA.th, "text-left")}>Local</th>
            <th className={cn(PLANILHA.th, "text-left")}>Situação</th>
            {comPrazo && <th className={cn(PLANILHA.th, "text-left")}>Prazo</th>}
          </tr>
        </thead>
        <tbody>
          {oss.map((o) => (
            <tr key={o.id} className={cn(PLANILHA.linha, PLANILHA.linhaHover)} data-os-contrato={o.id}>
              <td className={PLANILHA.td}><Link href={`/ordens/${o.id}`} className="font-mono font-medium text-acento hover:underline">{o.numero}</Link></td>
              <td className={cn(PLANILHA.td, "tabular-nums")}>{formatarData(o.data)}</td>
              <td className={cn(PLANILHA.td, "max-w-[22rem] truncate")} title={o.descricao}>{o.tipo ?? o.descricao}</td>
              <td className={cn(PLANILHA.td, "max-w-[14rem] truncate")}>{o.local ?? "—"}</td>
              <td className={PLANILHA.td}><StatusPill tom={TOM_ESTAGIO_OS[o.status] ?? "previsto"} tamanho="sm">{LABELS_STATUS_OS[o.status] ?? o.status}</StatusPill></td>
              {comPrazo && (
                <td className={PLANILHA.td}>
                  {o.prazo ? <StatusPill tom={TOM_PRAZO_CONTRATO[o.prazo]} tamanho="sm">{ROTULO_PRAZO_CONTRATO[o.prazo]}</StatusPill> : <span className="text-ink-subtle">—</span>}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Item 5: a aba OS DO CONTRATO, dividida em Previstas (do plano) e Ocorrências (fora do plano) */
export function PainelOsDoContrato({ previstas, ocorrencias, limite }: { previstas: OsDaLista[]; ocorrencias: OsDaLista[]; limite: number }) {
  return (
    <>
      <FormSection title={`Previstas (${previstas.length})`} icon={<CalendarCheck className="w-3.5 h-3.5" />} dica="As OS que o cronograma do plano de manutenção ligado ao contrato gerou.">
        <TabelaOs oss={previstas} comPrazo={false} vazio="Nenhuma OS prevista: o plano de manutenção ligado gera as visitas." data-os-previstas="" />
      </FormSection>
      <FormSection title={`Ocorrências (${ocorrencias.length})`} icon={<Siren className="w-3.5 h-3.5" />} dica="As OS do contrato fora do plano: chamados e corretivas, com o prazo de atendimento do contrato.">
        <TabelaOs oss={ocorrencias} comPrazo vazio="Nenhuma ocorrência neste contrato." data-os-ocorrencias="" />
      </FormSection>
      {previstas.length + ocorrencias.length >= limite && <p className="text-xs text-ink-muted">Mostrando as {limite} OS mais recentes.</p>}
    </>
  );
}

/** Até aqui, o cronograma de cada plano sai aberto */
const PLANOS_ABERTOS = 3;

export interface PlanoDoCronograma { id: string; nome: string; dataExpiracao: string }

/**
 * Item 5: o CRONOGRAMA do plano ligado, só leitura (o mesmo do PMOC, em modo leitura). Mudar é no plano: o link abre a
 * aba Cronograma do plano. O vínculo e a edição continuam do módulo PMOC.
 */
export function PainelCronograma({ planos }: { planos: PlanoDoCronograma[] }) {
  if (!planos.length) {
    return <PrimeiraVez compacto frase="Nenhum plano de manutenção ligado a este contrato." data-sem-cronograma />;
  }
  const editar = (id: string) => (
    <Link href={`/pmoc/${id}?aba=cronograma`} className="btn-secondary min-h-[44px]" data-editar-cronograma={id}>
      <Pencil className="w-4 h-4" aria-hidden /> Editar no plano
    </Link>
  );
  if (planos.length > PLANOS_ABERTOS) return (
    <div className="space-y-2">{planos.map((p) => <CronogramaRecolhido key={p.id} {...p}>{editar(p.id)}</CronogramaRecolhido>)}</div>
  );
  return (
    <>
      {planos.map((p) => (
        <section key={p.id} className="space-y-3" data-cronograma-plano={p.id}>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink"><CalendarRange className="w-4 h-4 text-ink-muted" aria-hidden />{p.nome}</h3>
            {editar(p.id)}
          </div>
          <PmocCronograma pmocId={p.id} dataExpiracao={p.dataExpiracao} somenteLeitura />
        </section>
      ))}
    </>
  );
}
