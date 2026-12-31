"use client";

import { useEffect, useState } from "react";
import { acento } from "@/lib/ui/tokens";
import { useRouter } from "next/navigation";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { Button } from "@/components/ui/button";
import { LinkRelatorioAtividade } from "@/components/os/link-relatorio-atividade";
import { ConteudoRelatorioAtividade } from "@/components/os/conteudo-relatorio-atividade";
import { EnvioRelatorioAtividade, useEnviosRelatorio } from "@/components/os/envio-relatorio-atividade";
import { cn, LABELS_STATUS_OS } from "@/lib/utils";
import { textoDuracao } from "@/lib/relatorio-os/horas";
import {
  FileBarChart, DollarSign, Camera, ListChecks, Wrench, Users, Clock,
  CornerDownRight, CalendarRange, AlertCircle, AlertTriangle, ExternalLink,
} from "lucide-react";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

interface Atividade {
  id: string; titulo: string; status: string;
  /** DOC-32: quando foi feita, pelas horas do app ("07/12/2026, das 21:14 às 21:30"); sem hora, o dia agendado */
  quando: string | null;
  /** Tempo em serviço registrado no app (sem as pausas); null sem início e fim */
  tempoMin: number | null;
  tipoOsNome: string | null; tipoOsCor: string | null; tecnicoNome: string | null;
  resumo: string; fotos: number; respostas: number;
  /** Medições fora da faixa esperada nesta atividade */
  foraDaFaixa?: number;
  /** Link público do relatório, já com o token. */
  linkRelatorio: string;
}
interface Relatorio { id: string; numero: string; escopo: string; tokenPublico: string; status: string }
/** O modelo do relatório exige responsável técnico (lib/relatorio-os/revisao-rt) */
interface RevisaoRt { situacao: "ASSINADO" | "PENDENTE"; texto: string; assinar: boolean }
interface Resumo {
  statusOs: string; totalAtividades: number; totalTecnicos: number; totalFotos: number; totalEquipamentos: number;
  /** DOC-41: do primeiro ao último dia de execução ("07/12/2026" ou "04/12/2026 a 07/12/2026") */
  periodo: string | null; atividades: Atividade[];
}

const STATUS_ATIVIDADE: Record<string, string> = {
  AGENDADA: "bg-acento-claro text-acento", EM_ANDAMENTO: "bg-atencao-claro text-atencao-texto",
  CONCLUIDA: "bg-success-50 text-success-700", CANCELADA: "bg-atrasado-claro text-atrasado-texto",
};
const LABEL_STATUS_ATIVIDADE: Record<string, string> = {
  AGENDADA: "Agendada", EM_ANDAMENTO: "Em andamento", CONCLUIDA: "Concluída", CANCELADA: "Cancelada",
};


export function OsRelatorios({ osId, nadaACobrar }: { osId: string; /** QA-04: concluída sem nada a cobrar: sem "Gerar medição" */ nadaACobrar?: boolean }) {
  const router = useRouter();
  // "Gerar Medição" mexe no financeiro: precisa de Financeiro › Medições (a rota exige) e do módulo ligado
  const { pode } = usePermissoes();
  const podeGerarMedicao = useModulos().tem("financeiro") && pode("financeiro", "medicoes");
  const podeEditarOs = pode("ordens", "editar");
  const [relatorios, setRelatorios] = useState<Relatorio[]>([]);
  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [revisaoRt, setRevisaoRt] = useState<RevisaoRt | null>(null);
  const [loading, setLoading] = useState(true);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState("");
  const envios = useEnviosRelatorio(osId);

  function carregar() {
    fetch(`/api/ordens/${osId}/relatorios`).then((r) => r.json()).then((d) => {
      setRelatorios(Array.isArray(d.relatorios) ? d.relatorios : []);
      setResumo(d.resumo ?? null);
      setRevisaoRt(d.revisaoRt ?? null);
    }).catch(() => {}).finally(() => setLoading(false));
  }
  useEffect(() => { carregar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const geral = relatorios.find((r) => r.escopo === "GERAL");

  function trocarLink(atividadeId: string, linkRelatorio: string) {
    setResumo((r) => r && { ...r, atividades: r.atividades.map((a) => (a.id === atividadeId ? { ...a, linkRelatorio } : a)) });
  }

  async function gerarMedicao() {
    setGerando(true); setErro("");
    try {
      const res = await fetch(`/api/ordens/${osId}/gerar-medicao-completa`, { method: "POST" });
      if (!res.ok) { const e = await res.json().catch(() => ({})); setErro(e.erro ?? "Não foi possível faturar. Tente de novo."); return; }
      const data = await res.json();
      if (data.medicaoToken) window.open(`/medicao/${data.medicaoToken}`, "_blank", "noopener");
      router.refresh();
      carregar();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setGerando(false); }
  }

  if (loading) return <p className="text-sm text-ink-subtle text-center py-8">Carregando…</p>;
  if (!resumo) return <ErroAoCarregar oque="o relatório da OS" onTentar={() => { setLoading(true); carregar(); }} />;

  const cards = [
    { label: "Atividades", valor: resumo.totalAtividades, icone: ListChecks },
    { label: "Técnicos", valor: resumo.totalTecnicos, icone: Users },
    { label: "Fotos", valor: resumo.totalFotos, icone: Camera },
    { label: "Equipamentos atendidos", valor: resumo.totalEquipamentos, icone: Wrench },
  ];

  return (
    <div className="space-y-5">
      {erro && <div className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2 flex items-center gap-2"><AlertCircle className="w-4 h-4" />{erro}</div>}

      {/* Resumo geral */}
      <div className="border border-surface-border rounded-card p-4 bg-surface-page">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {cards.map((c) => (
            <div key={c.label} className="bg-white rounded-lg border border-surface-border p-3 flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary-50"><c.icone className="w-4 h-4 text-primary-600" /></div>
              <div>
                <p className="text-xl font-bold text-ink leading-none">{c.valor}</p>
                <p className="text-xs text-ink-muted mt-0.5">{c.label}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
          <div className="text-sm text-ink-muted flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="flex items-center gap-1.5">
              <CalendarRange className="w-4 h-4" />
              {resumo.periodo ?? "Sem execução registrada"}
            </span>
            <span className="flex items-center gap-1.5">
              <Clock className="w-4 h-4" /> Status: <span className="font-medium text-ink">{LABELS_STATUS_OS[resumo.statusOs] ?? resumo.statusOs}</span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Relatório único (21/12): um relatório só, o mesmo que o cliente vê; o link dele também abre daqui */}
            <a href={`/ordens/${osId}/relatorio`} target="_blank" rel="noopener" className="btn-secondary" data-abrir-relatorio title="O relatório da OS, exatamente como o cliente vê">
              <FileBarChart className="w-4 h-4" /> Abrir relatório
            </a>
            {geral && revisaoRt?.situacao !== "PENDENTE" && (
              <a href={`/relatorio/os/${geral.tokenPublico}`} target="_blank" rel="noopener" className="btn-secondary" data-relatorio-cliente title="O link público que o cliente recebe">
                <ExternalLink className="w-4 h-4" /> Link do cliente
              </a>
            )}
            {podeGerarMedicao && !nadaACobrar && (
              <Button variant="success" onClick={gerarMedicao} loading={gerando}>
                <DollarSign className="w-4 h-4" /> Faturar
              </Button>
            )}
          </div>
        </div>
        {revisaoRt && (
          <div className={cn("mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-3 py-2 text-sm font-medium", revisaoRt.situacao === "ASSINADO" ? "bg-ok-claro text-ok-texto" : "bg-atencao-claro text-atencao-texto")} data-revisao-rt={revisaoRt.situacao}>
            <span className="min-w-0 grow basis-60">{revisaoRt.texto}</span>
            {revisaoRt.assinar && <a href={`/ordens/${osId}/relatorio`} className="btn-primary shrink-0" data-revisar-rt>Revisar e assinar</a>}
          </div>
        )}
        {/* Relatório único (b): o da OS nasce na primeira atividade concluída e cresce com as próximas */}
        {!geral && <p className="text-xs text-ink-subtle mt-2" data-relatorio-nasce>O link do cliente sai na primeira atividade concluída. O relatório já pode ser aberto.</p>}
      </div>

      {/* Hierarquia: relatório geral (pai) + atividades (filhos) */}
      <div>
        <div className="flex items-center gap-2 mb-1">
          <div className="p-2 rounded-lg bg-primary-50"><FileBarChart className="w-4 h-4 text-primary-600" /></div>
          <div>
            <p className="text-sm font-bold text-ink">Relatório Geral da OS</p>
            <p className="text-xs text-ink-muted">{geral ? "Um só, com o número da OS: cada atividade concluída é uma seção dele" : "É criado ao concluir a primeira atividade"}</p>
          </div>
        </div>

        <div className="ml-5 border-l-2 border-surface-border pl-4 space-y-3 mt-2">
          {resumo.atividades.length === 0 && (
            <PrimeiraVez compacto frase="Nenhuma atividade nesta OS." />
          )}
          {resumo.atividades.map((a) => (
            <div key={a.id} className="relative">
              <CornerDownRight className="absolute -left-[26px] top-3 w-4 h-4 text-ink-subtle" />
              <div className="border border-surface-border rounded-lg p-3 bg-white hover:border-primary-200 transition-colors">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 sm:gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-ink">{a.titulo}</p>
                      {a.tipoOsNome && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full text-ink-muted bg-surface-page border border-surface-border"><span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: a.tipoOsCor ?? acento.DEFAULT }} aria-hidden />{a.tipoOsNome}</span>
                      )}
                      <span className={cn("text-[10px] font-semibold px-1.5 py-0.5 rounded", STATUS_ATIVIDADE[a.status])}>{LABEL_STATUS_ATIVIDADE[a.status] ?? a.status}</span>
                    </div>
                    <p className="text-xs text-ink-muted mt-0.5">
                      {[a.tecnicoNome ?? "Sem técnico", a.quando, textoDuracao(a.tempoMin)].filter(Boolean).join(" · ")}
                    </p>
                    {a.resumo && <p className="text-sm text-ink-muted mt-1.5 line-clamp-2">{a.resumo}</p>}
                    <div className="flex items-center gap-3 mt-2 text-xs text-ink-muted">
                      <span className="flex items-center gap-1"><Camera className="w-3.5 h-3.5" /> {a.fotos}</span>
                      {a.respostas > 0 && <span className="flex items-center gap-1" data-respostas-atividade><ListChecks className="w-3.5 h-3.5" /> {a.respostas} {a.respostas === 1 ? "resposta" : "respostas"}</span>}
                      {(a.foraDaFaixa ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-1 rounded bg-atencao-claro px-1.5 py-0.5 font-semibold text-atencao-texto" data-fora-da-faixa-atividade>
                          <AlertTriangle className="w-3.5 h-3.5" /> {a.foraDaFaixa} {a.foraDaFaixa === 1 ? "medição fora do esperado" : "medições fora do esperado"}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-stretch sm:items-end gap-2">
                    <LinkRelatorioAtividade osId={osId} atividadeId={a.id} link={a.linkRelatorio}
                      linkCurto={envios.dados ? (envios.dados.atividades[a.id]?.linkCurto ?? null) : undefined}
                      onNovoLink={(link) => { trocarLink(a.id, link); envios.recarregar(); }} />
                    {/* R4: o que o escritório escreve ou corrige no relatório (quem acompanhou, situação, conclusão) */}
                    {podeEditarOs && <ConteudoRelatorioAtividade osId={osId} atividadeId={a.id} />}
                  </div>
                </div>
                <EnvioRelatorioAtividade osId={osId} atividadeId={a.id} concluida={a.status === "CONCLUIDA"}
                  envios={envios.dados?.atividades[a.id]?.envios ?? []} onMudou={envios.recarregar} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
