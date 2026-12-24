"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { Activity, CalendarCheck, ChevronDown, ExternalLink, Siren } from "lucide-react";
import { SelectFiltro } from "@/components/listagem/listagem-ui";
import { useAosPoucos } from "@/components/listagem/mostrar-mais";
import { FormSection } from "@/components/ui/form-field";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { StatusPill, TOM_ESTAGIO_OS, type TomStatus } from "@/components/ui/status-pill";
import { PLANILHA } from "@/lib/planilha";
import { LABELS_STATUS_OS, cn, formatarData, formatarInstante } from "@/lib/utils";
import type { ProgressoVigencia } from "@/lib/contratos/termino";
import {
  filtrarOsContrato, percentualConcluido, ROTULO_PRAZO_CONTRATO, SEM_FILTRO, type Acompanhamento, type FiltroOsContrato, type SituacaoPrazoContrato,
} from "@/lib/contratos/acompanhamento";
import type { OsDaLista } from "@/lib/contratos/acompanhamento-server";
import { LinkSePode } from "@/components/ui/link-se-pode";

/**
 * A parte operacional do contrato, como no Field (23/12): os números do Acompanhamento abrem a lista já filtrada, os
 * Agendamentos vêm por plano, na ordem do calendário, e as Ocorrências são as OS fora do plano. Tudo derivado das OS.
 */
const TOM_PRAZO: Record<SituacaoPrazoContrato, TomStatus> = { DENTRO: "ok", EM_RISCO: "atencao", VIOLADO: "atrasado", CONCLUIDO_NO_PRAZO: "ok", CONCLUIDO_COM_VIOLACAO: "atrasado" };
const COR_PRAZO: Record<SituacaoPrazoContrato, string> = {
  DENTRO: "text-acento", EM_RISCO: "text-atencao-texto", VIOLADO: "text-atrasado-texto", CONCLUIDO_NO_PRAZO: "text-ok-texto", CONCLUIDO_COM_VIOLACAO: "text-atrasado-texto",
};
/** Quantas linhas cada lista mostra de cada vez */
const PASSO = 25;
/** Até aqui, os agendamentos de cada plano saem abertos (rede de lojas: uma linha por plano) */
const PLANOS_ABERTOS = 3;

type Lista = "agendamentos" | "ocorrencias";
const Filtros = createContext<{ filtro: Record<Lista, FiltroOsContrato>; mudar: (l: Lista, f: Partial<FiltroOsContrato>) => void; abrir: (l: Lista, f?: Partial<FiltroOsContrato>) => void } | null>(null);
const useFiltros = () => {
  const c = useContext(Filtros);
  if (!c) throw new Error("As listas de OS do contrato precisam do FiltrosDasOs em volta");
  return c;
};

/** Liga os números do Acompanhamento às duas listas, que ficam mais abaixo na página */
export function FiltrosDasOs({ children }: { children: ReactNode }) {
  const [filtro, setFiltro] = useState<Record<Lista, FiltroOsContrato>>({ agendamentos: SEM_FILTRO, ocorrencias: SEM_FILTRO });
  const valor = useMemo(() => ({
    filtro,
    mudar: (l: Lista, f: Partial<FiltroOsContrato>) => setFiltro((x) => ({ ...x, [l]: { ...x[l], ...f } })),
    abrir: (l: Lista, f: Partial<FiltroOsContrato> = {}) => {
      setFiltro((x) => ({ ...x, [l]: { ...SEM_FILTRO, ...f } }));
      document.querySelector<HTMLElement>(`[data-secao="${l}"]`)?.scrollIntoView?.({ block: "start", behavior: "smooth" });
    },
  }), [filtro]);
  return <Filtros.Provider value={valor}>{children}</Filtros.Provider>;
}

/* ───────── Acompanhamento ───────── */

const CARTAO = "rounded-card border border-surface-border bg-white p-3 sm:p-4 min-w-0";

function Progresso({ titulo, pct, detalhe, vazio, cor, ...dados }: { titulo: string; pct: number | null; detalhe: string; vazio: string; cor: string; [k: `data-${string}`]: string }) {
  return (
    <div className={cn(CARTAO, "space-y-1.5")} {...dados}>
      <p className="text-sm text-ink">{titulo}</p>
      {pct === null ? <p className="text-sm text-ink-muted">{vazio}</p> : (
        <>
          <p className="text-2xl font-bold text-ink tabular-nums leading-none">{pct}%</p>
          <span className="block h-1.5 rounded-full bg-surface-linha overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={titulo}>
            <span className={cn("block h-full rounded-full", cor)} style={{ width: `${pct}%` }} />
          </span>
          <p className="text-xs text-ink-muted">{detalhe}</p>
        </>
      )}
    </div>
  );
}

/** Um número que abre a lista já filtrada (zero: não há o que abrir) */
function Numero({ n, rotulo, cor, onClick, ...dados }: { n: number; rotulo: string; cor: string; onClick: () => void; [k: `data-${string}`]: string }) {
  return (
    <button type="button" onClick={onClick} disabled={n === 0} aria-label={`${rotulo}: ${n}${n ? ". Ver a lista" : ""}`} {...dados}
      className={cn(CARTAO, "text-left flex items-start justify-between gap-2 enabled:hover:border-acento enabled:hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento/60")}>
      <span className="min-w-0">
        <span className={cn("block text-2xl font-bold tabular-nums leading-none", n ? cor : "text-ink-subtle")}>{n}</span>
        <span className="mt-1.5 block text-sm text-ink">{rotulo}</span>
      </span>
      {n > 0 && <ExternalLink className="w-4 h-4 shrink-0 text-ink-muted" aria-hidden />}
    </button>
  );
}

export function PainelAcompanhamento({ progresso, numeros, temPlano, prometePrazo }: {
  progresso: ProgressoVigencia | null; numeros: Acompanhamento; temPlano: boolean; /** O contrato tem prazo de atendimento cadastrado */ prometePrazo: boolean;
}) {
  const { abrir } = useFiltros();
  const { previstas, ocorrencias, prazos } = numeros;
  const situacoes = Object.keys(ROTULO_PRAZO_CONTRATO) as SituacaoPrazoContrato[];
  return (
    <FormSection title="Acompanhamento" icon={<Activity className="w-3.5 h-3.5" />} dica="Os números saem das OS do contrato, sem as canceladas. Visita é a OS gerada pelo plano; ocorrência é a OS fora dele.">
      <div className="space-y-3" data-acompanhamento-contrato>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-6">
          <Progresso titulo="Progresso geral" pct={percentualConcluido(previstas)} cor="bg-success-600" data-acompanhamento-previstas={`${previstas.concluidas}/${previstas.total}`}
            detalhe={`${previstas.concluidas} de ${previstas.total} visitas`} vazio={temPlano ? "O plano ainda não gerou visitas." : "Sem plano de manutenção."} />
          <Progresso titulo="Vigência" pct={progresso?.pct ?? null} cor="bg-acento" data-acompanhamento-progresso={progresso ? String(progresso.pct) : ""}
            detalhe={progresso ? `Dia ${progresso.decorridos} de ${progresso.total}` : ""} vazio="Sem data de término." />
          <Numero n={previstas.total} rotulo="Total de visitas" cor="text-acento" onClick={() => abrir("agendamentos")} data-numero="previstas" />
          <Numero n={previstas.concluidas} rotulo="Visitas concluídas" cor="text-ok-texto" onClick={() => abrir("agendamentos", { situacao: "CONCLUIDA" })} data-numero="previstas-concluidas" />
          <Numero n={ocorrencias.total} rotulo="Total de ocorrências" cor="text-ink" onClick={() => abrir("ocorrencias")} data-numero="ocorrencias" data-acompanhamento-ocorrencias={`${ocorrencias.concluidas}/${ocorrencias.total}`} />
          <Numero n={ocorrencias.concluidas} rotulo="Ocorrências concluídas" cor="text-ok-texto" onClick={() => abrir("ocorrencias", { situacao: "CONCLUIDA" })} data-numero="ocorrencias-concluidas" />
        </div>
        <p className="text-xs font-medium text-ink-muted pt-1">Prazos de atendimento</p>
        {prometePrazo || situacoes.some((s) => prazos[s]) ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5" data-acompanhamento-prazos={situacoes.map((s) => prazos[s]).join("/")}>
            {situacoes.map((s) => <Numero key={s} n={prazos[s]} rotulo={ROTULO_PRAZO_CONTRATO[s]} cor={COR_PRAZO[s]} onClick={() => abrir("ocorrencias", { prazo: s })} data-prazo-contrato={s} />)}
          </div>
        ) : <p className="text-sm text-ink-muted" data-acompanhamento-prazos="">Este contrato não tem prazo de atendimento.</p>}
      </div>
    </FormSection>
  );
}

/* ───────── As listas ───────── */

/** As opções que existem na lista, pelo nome (as outras não achariam nada) */
const opcoesDe = (valores: (string | null)[], rotulo: (v: string) => string = (v) => v) =>
  [...new Set(valores.filter((v): v is string => !!v))].map((v) => ({ value: v, label: rotulo(v) })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));

const quando = (o: OsDaLista) => (!o.data ? "Não agendada" : o.comHora ? formatarInstante(o.data, "dd/MM/yyyy HH:mm") : formatarData(o.data));
const situacaoOs = (o: OsDaLista) => <StatusPill tom={TOM_ESTAGIO_OS[o.status] ?? "previsto"} tamanho="sm">{LABELS_STATUS_OS[o.status] ?? o.status}</StatusPill>;
const prazoOs = (o: OsDaLista) => (o.prazo ? <StatusPill tom={TOM_PRAZO[o.prazo]} tamanho="sm">{ROTULO_PRAZO_CONTRATO[o.prazo]}</StatusPill> : null);
const numeroOs = (o: OsDaLista) => <LinkSePode href={`/ordens/${o.id}`} className={cn(PLANILHA.codigo, "text-acento hover:underline whitespace-nowrap")}>{o.numero}</LinkSePode>;

/** `comPrazo`: a coluna do prazo só quando alguma OS tem um (sem prazo no contrato, seria uma coluna de traços) */
function TabelaOs({ oss, ocorrencia, comPrazo = false, chave }: { oss: OsDaLista[]; ocorrencia: boolean; comPrazo?: boolean; chave: string }) {
  const { visiveis, rodape } = useAosPoucos(oss, chave, PASSO);
  const th = cn(PLANILHA.th, "text-left"), td = cn(PLANILHA.td, "py-1.5");
  return (
    <>
      <div className="hidden md:block overflow-x-auto">
        <table className={PLANILHA.tabela}>
          <thead>
            <tr className={PLANILHA.cabecalho}>
              <th className={th}>Número</th><th className={th}>Tipo de OS</th><th className={th}>Situação</th><th className={th}>Data de agendamento</th>
              <th className={th}>Responsável</th><th className={th}>Local</th>{comPrazo && <th className={th}>Prazo</th>}
            </tr>
          </thead>
          <tbody>
            {visiveis.map((o) => (
              <tr key={o.id} className={cn(PLANILHA.linha, PLANILHA.linhaHover)} data-os-contrato={o.id}>
                <td className={td}>{numeroOs(o)}</td>
                <td className={cn(td, "max-w-[22rem]")}>
                  <span className="block truncate">{o.tipo ?? o.descricao}</span>
                  {ocorrencia && o.tipo && <span className="block truncate text-xs text-ink-muted" title={o.descricao}>{o.descricao}</span>}
                </td>
                <td className={td}>{situacaoOs(o)}</td>
                <td className={cn(td, PLANILHA.data, !o.data && "text-ink-muted")}>{quando(o)}</td>
                <td className={cn(td, "max-w-[14rem] truncate", !o.responsavel && "text-ink-muted")}>{o.responsavel ?? "Sem técnico"}</td>
                <td className={cn(td, "max-w-[14rem] truncate")}>{o.local ?? "—"}</td>
                {comPrazo && <td className={td}>{prazoOs(o) ?? <span className="text-ink-subtle">—</span>}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="md:hidden divide-y divide-surface-linha border-y border-surface-linha">
        {visiveis.map((o) => (
          <li key={o.id} className="py-3 flex items-start justify-between gap-2" data-os-contrato-cartao={o.id}>
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm text-ink">{numeroOs(o)} · {quando(o)}</p>
              <p className="text-sm text-ink break-words">{ocorrencia ? o.descricao : o.tipo ?? o.descricao}</p>
              <p className="text-xs text-ink-muted">{[ocorrencia ? o.tipo : null, o.responsavel ?? "Sem técnico", o.local].filter(Boolean).join(" · ")}</p>
            </div>
            <span className="shrink-0 flex flex-col items-end gap-1">{situacaoOs(o)}{ocorrencia && prazoOs(o)}</span>
          </li>
        ))}
      </ul>
      {rodape}
    </>
  );
}

function FiltroSituacao({ lista, oss }: { lista: Lista; oss: OsDaLista[] }) {
  const { filtro, mudar } = useFiltros();
  return (
    <SelectFiltro rotulo={`Situação (${lista === "agendamentos" ? "agendamentos" : "ocorrências"})`} vazio="Situação: todas, menos as canceladas" className="w-full sm:w-auto"
      valor={filtro[lista].situacao} onChange={(situacao) => mudar(lista, { situacao })} opcoes={opcoesDe([...oss.map((o) => o.status), filtro[lista].situacao], (v) => LABELS_STATUS_OS[v] ?? v)} />
  );
}

const chaveDe = (f: FiltroOsContrato) => `${f.situacao}|${f.tipo}|${f.prazo}`;

/** As visitas que o cronograma gerou, por plano, na ordem do calendário */
export function PainelAgendamentos({ oss, cortada }: { oss: OsDaLista[]; cortada: boolean }) {
  const { filtro, mudar } = useFiltros();
  const f = filtro.agendamentos;
  const planos = useMemo(() => {
    const m = new Map<string, { id: string; nome: string; oss: OsDaLista[] }>();
    for (const o of oss) {
      const p = o.plano ?? { id: "", nome: "Plano de manutenção" };
      if (!m.has(p.id)) m.set(p.id, { ...p, oss: [] });
      m.get(p.id)!.oss.push(o);
    }
    return [...m.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
  }, [oss]);
  const filtrados = planos.map((p) => ({ ...p, oss: filtrarOsContrato(p.oss, f) }));
  const total = filtrados.reduce((n, p) => n + p.oss.length, 0);
  return (
    <FormSection title={`Agendamentos (${total})`} icon={<CalendarCheck className="w-3.5 h-3.5" />} dica="As OS que o cronograma do plano de manutenção gerou.">
      <div className="space-y-3" data-os-previstas="">
        {!oss.length ? <PrimeiraVez compacto frase="Nenhuma visita agendada." texto="O cronograma do plano gera as visitas." /> : (
          <>
            <div data-filtros-da-lista><FiltroSituacao lista="agendamentos" oss={oss} /></div>
            {total === 0 && <SemResultado compacto onLimpar={() => mudar("agendamentos", SEM_FILTRO)} data-nada-no-filtro />}
            {filtrados.filter((p) => p.oss.length).map((p) => <PlanoAgendado key={p.id} plano={p} aberto={planos.length <= PLANOS_ABERTOS} chave={chaveDe(f)} />)}
            {cortada && <Cortada />}
          </>
        )}
      </div>
    </FormSection>
  );
}

function PlanoAgendado({ plano, aberto: inicio, chave }: { plano: { id: string; nome: string; oss: OsDaLista[] }; aberto: boolean; chave: string }) {
  const [aberto, setAberto] = useState(inicio);
  return (
    <section className="rounded-card border border-surface-border bg-white" data-agendamentos-plano={plano.id}>
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} data-secao-recolhe className="w-full flex items-center gap-3 px-4 py-2 min-h-11 text-left rounded-card hover:bg-surface-page">
        <span className="min-w-0 flex-1 text-sm font-semibold text-ink break-words">{plano.nome}</span>
        <span className="text-xs text-ink-muted tabular-nums shrink-0">{plano.oss.length} OS</span>
        <ChevronDown className={cn("w-4 h-4 text-ink-subtle shrink-0 transition-transform", aberto && "rotate-180")} aria-hidden />
      </button>
      {aberto && <div className="px-4 pb-3"><TabelaOs oss={plano.oss} ocorrencia={false} chave={chave} /></div>}
    </section>
  );
}

/** As OS do contrato fora do plano: o chamado, a corretiva */
export function PainelOcorrencias({ oss, cortada }: { oss: OsDaLista[]; cortada: boolean }) {
  const { filtro, mudar } = useFiltros();
  const f = filtro.ocorrencias;
  const mostradas = filtrarOsContrato(oss, f);
  const temPrazo = oss.some((o) => o.prazo);
  return (
    <FormSection title={`Ocorrências (${mostradas.length})`} icon={<Siren className="w-3.5 h-3.5" />} dica="As OS do contrato fora do plano: chamados e corretivas, com o prazo de atendimento do contrato.">
      <div className="space-y-3" data-os-ocorrencias="">
        {!oss.length ? <PrimeiraVez compacto frase="Nenhuma ocorrência neste contrato." /> : (
          <>
            <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2" data-filtros-da-lista>
              <SelectFiltro rotulo="Tipo de OS (ocorrências)" vazio="Tipo de OS: todos" className="w-full sm:w-auto" valor={f.tipo} onChange={(tipo) => mudar("ocorrencias", { tipo })} opcoes={opcoesDe(oss.map((o) => o.tipo))} />
              <FiltroSituacao lista="ocorrencias" oss={oss} />
              {temPrazo && (
                <SelectFiltro rotulo="Prazo (ocorrências)" vazio="Prazo: todos" className="w-full sm:w-auto" valor={f.prazo} onChange={(prazo) => mudar("ocorrencias", { prazo })}
                  opcoes={(Object.keys(ROTULO_PRAZO_CONTRATO) as SituacaoPrazoContrato[]).map((s) => ({ value: s, label: ROTULO_PRAZO_CONTRATO[s] }))} />
              )}
            </div>
            {mostradas.length ? <TabelaOs oss={mostradas} ocorrencia comPrazo={temPrazo} chave={chaveDe(f)} /> : <SemResultado compacto onLimpar={() => mudar("ocorrencias", SEM_FILTRO)} data-nada-no-filtro />}
            {cortada && <Cortada />}
          </>
        )}
      </div>
    </FormSection>
  );
}

const Cortada = () => <p className="text-xs text-ink-muted" data-lista-cortada>Mostrando até 300 OS por lista. Os números do Acompanhamento contam todas.</p>;
