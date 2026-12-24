"use client";

import { Dica } from "@/components/ui/dica";
import { CabecalhoRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { AtualizarRelatorio } from "@/components/relatorios/periodo-ano";
import { ExportarDaTela } from "@/components/relatorios/exportar-da-tela";
import { FiltroBusca } from "@/components/listagem/barra-filtros";
import { acento, neutro, status } from "@/lib/ui/tokens";
import { hrefManutencoes } from "@/lib/financeiro/relatorios";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn, formatarData, formatarMoeda, nomeMes, MESES_PT } from "@/lib/utils";
import {
  CalendarDays, ChevronLeft, ChevronRight, ChevronDown, ExternalLink,
  CheckCircle2, Clock, AlertTriangle,
} from "lucide-react";
import { SemResultado } from "@/components/ui/sem-dado";
import { VerMaisLote, useLotes } from "@/components/ui/em-lotes";
import { rotuloPeriodicidade } from "@/lib/financeiro/contrato-previsao";

type StatusMes = "CONCLUIDO" | "EM_ANDAMENTO" | "PENDENTE" | "ATRASADO";

interface OsMes { id: string; numero: string; status: string; previsaoConclusao: string | null; tecnicoId: string | null; tecnicoNome: string | null }
interface LocalDoMes { unidadeId: string; nome: string; statusMes: StatusMes; dataAgendada: string; os: OsMes | null }
interface Item {
  contratoId: string; numero: string; cliente: string; clienteId: string; periodicidade: string; intervaloMeses?: number | null;
  valorMensal: number | null; statusMes: StatusMes; progresso: number; dataAgendada: string;
  os: OsMes | null; ultimaManutencao: string | null;
  /** Só do contrato com mais de um local no mês */
  locais?: LocalDoMes[]; locaisFeitos?: number;
}
interface Opcao { value: string; label: string }

const LABEL_STATUS: Record<StatusMes, string> = { CONCLUIDO: "Concluído", EM_ANDAMENTO: "Em andamento", PENDENTE: "Pendente", ATRASADO: "Atrasado" };
const COR_STATUS: Record<StatusMes, string> = {
  CONCLUIDO: "bg-ok-claro text-ok-texto", EM_ANDAMENTO: "bg-acento-claro text-acento-hover",
  PENDENTE: "bg-atencao-claro text-atencao-texto", ATRASADO: "bg-atrasado-claro text-atrasado-texto",
};
const COR_BARRA: Record<StatusMes, string> = {
  CONCLUIDO: "bg-ok", EM_ANDAMENTO: "bg-acento", PENDENTE: "bg-atencao", ATRASADO: "bg-atrasado",
};
const COR_FREQ: Record<string, string> = {
  SEMANAL: "bg-previsto-claro text-previsto-texto", QUINZENAL: "bg-previsto-claro text-previsto-texto", MENSAL: "bg-previsto-claro text-previsto-texto",
  BIMESTRAL: "bg-previsto-claro text-previsto-texto", TRIMESTRAL: "bg-previsto-claro text-previsto-texto", SEMESTRAL: "bg-previsto-claro text-previsto-texto", ANUAL: "bg-previsto-claro text-previsto-texto",
};

/** Princípio 7: o que a tela mostra fica no ⓘ do título, não num parágrafo acima da lista. */
const AJUDA = "Uma linha por contrato com manutenção prevista no mês, com o progresso das atividades da OS do plano. Contrato de vários locais só fica concluído com todos feitos. Atrasado é previsão vencida sem conclusão.";

/**
 * `deRelatorios`: aberto pela página Relatórios (`?voltar=relatorios`): o topo é o dos relatórios, e a troca de mês guarda a
 * origem. Sem ela, a seta volta para Contratos.
 */
export function RelatorioContratosClient({ mes, ano, itens, tecnicos, clientes, deRelatorios = false }: {
  mes: number; ano: number; itens: Item[]; tecnicos: Opcao[]; clientes: Opcao[]; deRelatorios?: boolean;
}) {
  const router = useRouter();
  const [fStatus, setFStatus] = useState("");
  const [fTecnico, setFTecnico] = useState("");
  const [fCliente, setFCliente] = useState("");
  const [expandido, setExpandido] = useState<Set<string>>(new Set());

  function irPara(m: number, a: number) { router.push(hrefManutencoes({ mes: m, ano: a, deRelatorios })); }
  const mesAnterior = mes === 1 ? { m: 12, a: ano - 1 } : { m: mes - 1, a: ano };
  const mesSeguinte = mes === 12 ? { m: 1, a: ano + 1 } : { m: mes + 1, a: ano };

  const filtrados = itens.filter((i) =>
    (!fStatus || i.statusMes === fStatus) &&
    (!fTecnico || i.os?.tecnicoId === fTecnico || !!i.locais?.some((l) => l.os?.tecnicoId === fTecnico)) &&
    (!fCliente || i.clienteId === fCliente),
  );
  const lotes = useLotes(filtrados.length, `${ano}-${mes}|${fStatus}|${fTecnico}|${fCliente}`);

  const total = itens.length;
  const concluidos = itens.filter((i) => i.statusMes === "CONCLUIDO").length;
  const andamento = itens.filter((i) => i.statusMes === "EM_ANDAMENTO").length;
  const pendentes = itens.filter((i) => i.statusMes === "PENDENTE").length;
  const atrasados = itens.filter((i) => i.statusMes === "ATRASADO").length;
  const pct = total > 0 ? Math.round((concluidos / total) * 100) : 0;
  const corPct = pct <= 50 ? "bg-atrasado" : pct <= 80 ? "bg-atencao" : "bg-ok";

  // Donut (conic-gradient)
  const seg = (n: number) => (total > 0 ? (n / total) * 100 : 0);
  const p1 = seg(concluidos), p2 = p1 + seg(andamento), p3 = p2 + seg(pendentes);
  // Cores do donut = tokens de status (a mesma função das pílulas): OK, acento (em andamento), atenção, atrasado
  const COR_DONUT = { concluido: status.ok.DEFAULT, andamento: acento.DEFAULT, pendente: status.atencao.DEFAULT, atrasado: status.atrasado.DEFAULT, vazio: neutro.linha };
  const donut = total > 0
    ? `conic-gradient(${COR_DONUT.concluido} 0 ${p1}%, ${COR_DONUT.andamento} ${p1}% ${p2}%, ${COR_DONUT.pendente} ${p2}% ${p3}%, ${COR_DONUT.atrasado} ${p3}% 100%)`
    : `conic-gradient(${COR_DONUT.vazio} 0 100%)`;

  function toggle(id: string) { setExpandido((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; }); }

  const exportar = <ExportarDaTela id="manutencoes" extra={{ mes, ano, situacao: fStatus, tecnico: fTecnico, cliente: fCliente }} />;
  const mesEAno = (
    <>
      <button type="button" aria-label="Mês anterior" onClick={() => irPara(mesAnterior.m, mesAnterior.a)} className="p-2 rounded-lg border border-surface-border hover:bg-surface-alt"><ChevronLeft className="w-4 h-4" aria-hidden /></button>
      <select aria-label="Mês" value={mes} onChange={(e) => irPara(Number(e.target.value), ano)} className="bg-white border border-surface-border rounded-lg px-3 py-2 text-sm">
        {MESES_PT.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
      </select>
      <input type="number" aria-label="Ano" value={ano} onChange={(e) => irPara(mes, Number(e.target.value) || ano)} className="w-24 bg-white border border-surface-border rounded-lg px-3 py-2 text-sm" />
      <button type="button" aria-label="Próximo mês" onClick={() => irPara(mesSeguinte.m, mesSeguinte.a)} className="p-2 rounded-lg border border-surface-border hover:bg-surface-alt"><ChevronRight className="w-4 h-4" aria-hidden /></button>
    </>
  );

  return (
    <div className="space-y-6">
      {deRelatorios ? (
        <CabecalhoRelatorio id="manutencoes" icone={<CalendarDays className="w-5 h-5 text-ink-muted" aria-hidden />} titulo="Manutenções de contratos" ajuda={AJUDA} acoes={exportar} />
      ) : (
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <Link href="/contratos" aria-label="Voltar aos contratos"
              className="p-2 rounded-lg text-ink-muted hover:text-primary-600 hover:bg-surface-alt" data-voltar-manutencoes><ChevronLeft className="w-5 h-5" /></Link>
            <div className="p-2 bg-surface-alt rounded-lg"><CalendarDays className="w-5 h-5 text-ink-muted" aria-hidden /></div>
            <h1 className="page-title flex items-center gap-1.5">Relatório de manutenções — {nomeMes(mes)}/{ano} <Dica texto={AJUDA} rotulo="Relatório de manutenções" lado="direita" /></h1>
          </div>
          <div className="flex items-center gap-2 flex-wrap">{exportar}{mesEAno}</div>
        </div>
      )}
      {deRelatorios && <div className="card px-4 py-3 flex items-center gap-2 flex-wrap" data-barra-manutencoes>{mesEAno}<AtualizarRelatorio /></div>}

      {/* Resumo do mês + donut */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card-padded lg:col-span-2 space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <Resumo label="Requerem atendimento" valor={total} cor="text-ink" />
            <Resumo label="Realizadas (concluídas)" valor={concluidos} cor="text-ok-texto" />
            <Resumo label="Não concluídas" valor={total - concluidos} cor="text-atencao-texto" />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm font-medium text-ink">Execução geral do mês</span>
              <span className="text-sm font-bold text-ink">{pct}%</span>
            </div>
            <div className="h-4 w-full bg-surface-alt rounded-full overflow-hidden">
              <div className={cn("h-full rounded-full transition-all", corPct)} style={{ width: `${pct}%` }} />
            </div>
          </div>
        </div>
        <div className="card-padded flex items-center gap-4">
          <div className="relative shrink-0" style={{ width: 110, height: 110 }}>
            <div className="rounded-full" style={{ width: 110, height: 110, background: donut }} />
            <div className="absolute inset-0 m-auto bg-white rounded-full flex flex-col items-center justify-center" style={{ width: 66, height: 66 }}>
              <span className="text-lg font-bold text-ink leading-none">{pct}%</span>
              <span className="text-[10px] text-ink-muted">concluído</span>
            </div>
          </div>
          <div className="text-xs space-y-1">
            <Legenda cor={COR_DONUT.concluido} label="Concluído" n={concluidos} />
            <Legenda cor={COR_DONUT.andamento} label="Em andamento" n={andamento} />
            <Legenda cor={COR_DONUT.pendente} label="Pendente" n={pendentes} />
            <Legenda cor={COR_DONUT.atrasado} label="Atrasado" n={atrasados} />
          </div>
        </div>
      </div>

      {/* Filtros */}
      <div className="card p-4 flex flex-wrap gap-2">
        <select aria-label="Situação" value={fStatus} onChange={(e) => setFStatus(e.target.value)} className="bg-white border border-surface-border rounded-lg px-3 py-2 text-sm">
          <option value="">Todas as situações do mês</option>
          {Object.entries(LABEL_STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {/* Colaboradores e clientes crescem: filtro com busca (digitar filtra) */}
        <FiltroBusca valor={fTecnico} onChange={setFTecnico} opcoes={tecnicos} param="tecnico" rotulo="Colaborador" vazio="Todos os colaboradores" />
        <FiltroBusca valor={fCliente} onChange={setFCliente} opcoes={clientes} param="cliente" rotulo="Cliente" vazio="Todos os clientes" />
        <span className="ml-auto self-center text-sm text-ink-muted">{filtrados.length} de {total === 1 ? "1 contrato" : `${total} contratos`}</span>
      </div>

      {/* Lista de contratos do mês */}
      {filtrados.length === 0 ? (
        <div className="card-padded">{fStatus || fTecnico || fCliente
          ? <SemResultado frase="Nenhum contrato neste mês com estes filtros." onLimpar={() => { setFStatus(""); setFTecnico(""); setFCliente(""); }} />
          : <SemResultado periodo frase="Nenhum contrato a atender neste mês." />}</div>
      ) : (
        <div className="space-y-3">
          {filtrados.slice(0, lotes.mostrados).map((i) => {
            const aberto = expandido.has(i.contratoId);
            return (
              <div key={i.contratoId} className="card overflow-hidden">
                <button onClick={() => toggle(i.contratoId)} className="w-full text-left p-4 hover:bg-surface-alt/40 transition-colors">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono font-semibold text-primary-600">{i.numero}</span>
                      <span className="text-sm font-medium text-ink truncate">{i.cliente}</span>
                      <span className={cn("text-[10px] font-semibold px-1.5 py-0.5 rounded-full", COR_FREQ[i.periodicidade])}>{rotuloPeriodicidade(i)}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      {!!i.locais?.length && <span className="text-xs text-ink-muted" data-locais-feitos={i.contratoId}>{i.locaisFeitos ?? 0} de {i.locais.length} locais</span>}
                      {i.valorMensal != null && <span className="text-sm font-semibold text-ink">{formatarMoeda(i.valorMensal)}</span>}
                      <span className={cn("text-xs font-semibold px-2.5 py-1 rounded-full inline-flex items-center gap-1", COR_STATUS[i.statusMes])}>
                        {i.statusMes === "CONCLUIDO" ? <CheckCircle2 className="w-3 h-3" /> : i.statusMes === "ATRASADO" ? <AlertTriangle className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                        {LABEL_STATUS[i.statusMes]}
                      </span>
                      <ChevronDown className={cn("w-4 h-4 text-ink-muted transition-transform", aberto && "rotate-180")} />
                    </div>
                  </div>
                  <div className="mt-2 h-2 w-full bg-surface-alt rounded-full overflow-hidden">
                    <div className={cn("h-full rounded-full transition-all", COR_BARRA[i.statusMes])} style={{ width: `${i.progresso}%` }} />
                  </div>
                </button>

                {aberto && (
                  <div className="border-t border-surface-border p-4 bg-surface-alt/20 text-sm space-y-3">
                    {i.locais?.length ? <LocaisDoMes locais={i.locais} /> : i.os ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div><span className="text-ink-muted">OS do mês:</span> <span className="font-mono text-primary-600">{i.os.numero}</span></div>
                        <div><span className="text-ink-muted">Técnico:</span> {i.os.tecnicoNome ?? "A designar"}</div>
                        <div><span className="text-ink-muted">Agendada:</span> {i.os.previsaoConclusao ? formatarData(i.os.previsaoConclusao) : formatarData(i.dataAgendada)}</div>
                        <div><span className="text-ink-muted">Última manutenção:</span> {i.ultimaManutencao ? formatarData(i.ultimaManutencao) : "—"}</div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <p className="text-ink-muted">Nenhuma OS gerada para este mês. Prevista para <strong>{formatarData(i.dataAgendada)}</strong>. Última manutenção: {i.ultimaManutencao ? formatarData(i.ultimaManutencao) : "—"}.</p>
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      {i.locais?.length ? null : i.os ? (
                        <Link href={`/ordens/${i.os.id}`} className="inline-flex items-center gap-1.5 text-sm font-medium bg-white border border-surface-border px-3 py-1.5 rounded-lg hover:bg-surface-alt"><ExternalLink className="w-3.5 h-3.5" aria-hidden /> Ver OS</Link>
                      ) : (
                        // A OS do mês não é mais gerada pelo contrato (anotação do dono, 30/11): o caminho é o plano de manutenção
                        <Link href={`/contratos/${i.contratoId}?aba=planos`} data-planos-do-contrato-link={i.contratoId} className="inline-flex items-center gap-1.5 text-sm font-medium bg-white border border-surface-border px-3 py-1.5 rounded-lg hover:bg-surface-alt">
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden /> Planos de manutenção
                        </Link>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          <VerMaisLote {...lotes} />
        </div>
      )}
    </div>
  );
}

/** A manutenção do mês, local por local (o contrato que atende vários) */
function LocaisDoMes({ locais }: { locais: LocalDoMes[] }) {
  return (
    <ul className="divide-y divide-surface-linha" data-locais-do-mes>
      {locais.map((l) => (
        <li key={l.unidadeId} className="py-2 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_8rem_7rem_minmax(0,1fr)_6rem] gap-x-3 gap-y-1 items-center" data-local-do-mes={l.statusMes}>
          <span className="font-medium text-ink truncate">{l.nome}</span>
          <span className={cn("text-xs font-semibold px-2.5 py-0.5 rounded-full justify-self-end sm:justify-self-start", COR_STATUS[l.statusMes])}>{LABEL_STATUS[l.statusMes]}</span>
          <span className="text-ink-muted tabular-nums">{formatarData(l.os?.previsaoConclusao ?? l.dataAgendada)}</span>
          <span className="hidden sm:block text-ink-muted truncate">{l.os ? l.os.tecnicoNome ?? "A designar" : ""}</span>
          {l.os ? <Link href={`/ordens/${l.os.id}`} className="font-mono text-primary-600 hover:underline justify-self-end">{l.os.numero}</Link> : <span />}
        </li>
      ))}
    </ul>
  );
}

function Resumo({ label, valor, cor }: { label: string; valor: number; cor: string }) {
  return (
    <div className="bg-surface-alt/50 rounded-lg p-3 text-center">
      <p className={cn("text-2xl font-bold", cor)}>{valor}</p>
      <p className="text-xs text-ink-muted mt-0.5">{label}</p>
    </div>
  );
}
function Legenda({ cor, label, n }: { cor: string; label: string; n: number }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: cor }} />
      <span className="text-ink-muted">{label}</span>
      <span className="font-semibold text-ink ml-auto">{n}</span>
    </div>
  );
}
