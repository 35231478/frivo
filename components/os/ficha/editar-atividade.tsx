"use client";

/**
 * EDITAR ATIVIDADE IGUAL AO FIELD (docs/os-field/igual-ao-field.md, parte 2). Toma o lugar da Geral (no lugar das
 * abas, "‹ Geral › Editar atividade"), em duas colunas:
 *  - "Informações gerais": Situação *, Duração estimada, Data * e Hora do agendamento, Observação da atividade (com o
 *    contador), Data e Hora de início e de conclusão ("Ajuste se necessário") e a Descrição da conclusão. Do Frivo,
 *    recolhido no fim, "Mais campos": título, tipo de OS e prazo;
 *  - "Atribuição de equipe": quem executa (a equipe, o responsável, os outros colaboradores e o veículo) e
 *    "Salvar e continuar".
 * Salva num PUT só (a mesma rota de antes, que confere as permissões, as travas da conclusão e os horários).
 */

import { useEffect, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { InputDataHora } from "@/components/ui/input-data-hora";
import { SeletorExecucao, corpoExecucao, temExecutor, useOpcoesExecucao, valorExecucaoDaAtividade, type ValorExecucao } from "@/components/os/seletor-execucao";
import { MSG_SEM_EXECUTOR_TELA } from "@/lib/atividade-equipe";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useHoraPadraoAgenda } from "@/hooks/use-hora-padrao-agenda";
import { chaveDiaCivil } from "@/lib/os/prazos";
import { CONCLUSAO_MAX, OBSERVACAO_MAX, textoContador } from "@/lib/os/ficha/editar-atividade";
import { cn } from "@/lib/utils";

const SITUACOES = [
  { valor: "AGENDADA", rotulo: "Agendada" },
  { valor: "EM_ANDAMENTO", rotulo: "Em execução" },
  { valor: "CONCLUIDA", rotulo: "Concluída" },
  { valor: "CANCELADA", rotulo: "Cancelada" },
];

const iso = (d: string | Date | null | undefined) => (d ? new Date(d).toISOString() : "");

/** A trilha que fica no lugar das abas: "‹ Geral › Editar atividade" */
export function TrilhaEditarAtividade({ onVoltar }: { onVoltar: () => void }) {
  return (
    <nav className="flex items-center gap-1.5 text-sm border-b border-surface-linha pb-3" aria-label="Onde você está" data-trilha-editar-atividade>
      <button type="button" onClick={onVoltar} className="inline-flex items-center gap-1 font-medium text-acento hover:underline" data-voltar-geral>
        <ChevronLeft className="w-4 h-4" aria-hidden /> Geral
      </button>
      <ChevronRight className="w-3.5 h-3.5 text-ink-subtle" aria-hidden />
      <span className="font-semibold text-ink">Editar atividade</span>
    </nav>
  );
}

function Cartao({ titulo, children, className, dados }: { titulo: string; children: React.ReactNode; className?: string; dados?: string }) {
  return (
    <section className={cn("bg-white rounded-card border border-surface-border shadow-card p-5 space-y-4", className)} data-cartao-editar={dados}>
      <h2 className="font-display text-[15px] font-semibold text-ink">{titulo}</h2>
      {children}
    </section>
  );
}

export function EditarAtividadePagina({ osId, atividade: a, onFechar, onSalvo }: {
  osId: string; atividade: any; onFechar: () => void; onSalvo: () => void;
}) {
  const { pode } = usePermissoes();
  const podeEditar = pode("ordens", "editar");
  const podeStatus = podeEditar || pode("ordens", "concluir");
  const horaPadrao = useHoraPadraoAgenda();
  const opcoesExecucao = useOpcoesExecucao();
  const [tiposOs, setTiposOs] = useState<any[]>([]);
  useEffect(() => { fetch("/api/tipos-os").then((r) => r.json()).then((l) => setTiposOs(Array.isArray(l) ? l : [])).catch(() => {}); }, []);

  const [f, setF] = useState({
    status: a.status as string,
    titulo: a.titulo ?? "", tipoOsId: a.tipoOs?.id ?? a.tipoOsId ?? "", prazo: a.prazo ? chaveDiaCivil(a.prazo) : "",
    duracaoMin: a.duracaoMin ? String(a.duracaoMin) : "", dataAgendada: iso(a.dataAgendada), observacao: a.observacao ?? "",
    iniciadaEm: iso(a.iniciadaEm), concluidaEm: iso(a.concluidaEm), relatorioConclusao: a.relatorioConclusao ?? "",
  });
  const [execucao, setExecucao] = useState<ValorExecucao>(() => valorExecucaoDaAtividade(a));
  const [maisCampos, setMaisCampos] = useState(false);
  const [horaRuim, setHoraRuim] = useState<string | null>(null);
  const [faltaExecutor, setFaltaExecutor] = useState(false);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const mudar = (parcial: Partial<typeof f>) => setF((x) => ({ ...x, ...parcial }));

  const iniciada = f.status === "EM_ANDAMENTO" || f.status === "CONCLUIDA";
  const concluida = f.status === "CONCLUIDA";

  async function salvar() {
    if (!f.titulo.trim()) { setMaisCampos(true); setErro("O título é obrigatório."); return; }
    if (!temExecutor(execucao)) { setFaltaExecutor(true); setErro(MSG_SEM_EXECUTOR_TELA); return; }
    if (horaRuim) { setErro(horaRuim); return; }
    setSalvando(true); setErro("");
    try {
      const corpo: Record<string, unknown> = {
        titulo: f.titulo.trim(), tipoOsId: f.tipoOsId, ...corpoExecucao(execucao),
        dataAgendada: f.dataAgendada, prazo: f.prazo, duracaoMin: f.duracaoMin ? Number(f.duracaoMin) : null, observacao: f.observacao,
      };
      if (f.status !== a.status && podeStatus) corpo.status = f.status;
      // os horários e a conclusão só vão quando a situação tem (a API confere de novo)
      if (iniciada && f.iniciadaEm !== iso(a.iniciadaEm)) corpo.iniciadaEm = f.iniciadaEm || null;
      if (concluida && f.concluidaEm !== iso(a.concluidaEm)) corpo.concluidaEm = f.concluidaEm || null;
      if (concluida && f.relatorioConclusao !== (a.relatorioConclusao ?? "")) corpo.relatorioConclusao = f.relatorioConclusao || null;
      const res = await fetch(`/api/ordens/${osId}/atividades/${a.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(data.erro ?? "Não foi possível salvar."); return; }
      onSalvo();
    } catch { setErro("Erro de conexão."); } finally { setSalvando(false); }
  }

  return (
    <div className="os-editar-atividade" data-editar-atividade-pagina={a.id}>
      <Cartao titulo="Informações gerais" dados="informacoes">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Situação" required>
            <Select value={f.status} onChange={(e) => mudar({ status: e.target.value })} disabled={!podeStatus} aria-label="Situação" data-situacao-atividade>
              {SITUACOES.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
            </Select>
          </FormField>
          <FormField label="Duração estimada (minutos)">
            <Input type="number" min={0} value={f.duracaoMin} onChange={(e) => mudar({ duracaoMin: e.target.value })} aria-label="Duração estimada" />
          </FormField>
        </div>
        <FormField label="Data e hora do agendamento" required>
          <InputDataHora value={f.dataAgendada} onChange={(v) => mudar({ dataAgendada: v })} aria-label="Data/hora agendada" horaPadrao={horaPadrao} onProblema={setHoraRuim} />
        </FormField>
        <FormField label="Observação da atividade">
          <Textarea value={f.observacao} onChange={(e) => mudar({ observacao: e.target.value.slice(0, OBSERVACAO_MAX) })} rows={3} aria-label="Observação da atividade" />
          <p className="text-right text-xs text-ink-subtle mt-1" data-contador-observacao>{textoContador(f.observacao, OBSERVACAO_MAX)}</p>
        </FormField>
        {iniciada && (
          <div className="grid gap-4 sm:grid-cols-2" data-horarios-atividade>
            <FormField label="Data e hora de início" hint="Ajuste se necessário">
              <InputDataHora value={f.iniciadaEm} onChange={(v) => mudar({ iniciadaEm: v })} aria-label="Data e hora de início" horaPadrao={horaPadrao} onProblema={setHoraRuim} />
            </FormField>
            {concluida && (
              <FormField label="Data e hora de conclusão" hint="Ajuste se necessário">
                <InputDataHora value={f.concluidaEm} onChange={(v) => mudar({ concluidaEm: v })} aria-label="Data e hora de conclusão" horaPadrao={horaPadrao} onProblema={setHoraRuim} />
              </FormField>
            )}
          </div>
        )}
        {concluida && (
          <FormField label="Descrição da conclusão">
            <Textarea value={f.relatorioConclusao} onChange={(e) => mudar({ relatorioConclusao: e.target.value.slice(0, CONCLUSAO_MAX) })} rows={4} aria-label="Descrição da conclusão" />
            <p className="text-right text-xs text-ink-subtle mt-1" data-contador-conclusao>{textoContador(f.relatorioConclusao, CONCLUSAO_MAX)}</p>
          </FormField>
        )}
        {/* Do Frivo: o que o Field não tem aqui, recolhido */}
        <div className="border-t border-dashed border-surface-border pt-3">
          <button type="button" onClick={() => setMaisCampos((v) => !v)} aria-expanded={maisCampos} data-mais-campos
            className="inline-flex items-center gap-1 text-sm font-medium text-acento">
            Mais campos <ChevronDown className={cn("w-4 h-4 transition-transform", maisCampos && "rotate-180")} aria-hidden />
          </button>
          <div className={cn("grid gap-4 sm:grid-cols-2 pt-3", !maisCampos && "hidden")} data-mais-campos-conteudo>
            <FormField label="Título" required>
              <Input value={f.titulo} onChange={(e) => mudar({ titulo: e.target.value })} aria-label="Título" />
            </FormField>
            <FormField label="Tipo de OS">
              <Select value={f.tipoOsId} onChange={(e) => mudar({ tipoOsId: e.target.value })} aria-label="Tipo de OS">
                <option value="">Sem tipo</option>
                {tiposOs.filter((t) => t.ativo !== false || t.id === f.tipoOsId).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </Select>
            </FormField>
            <FormField label="Prazo da atividade" hint="Até quando deve estar pronta">
              <InputData value={f.prazo} onChange={(v) => mudar({ prazo: v })} aria-label="Prazo da atividade" />
            </FormField>
          </div>
        </div>
      </Cartao>

      <div className="space-y-4">
        <Cartao titulo="Atribuição de equipe" dados="equipe">
          <SeletorExecucao opcoes={opcoesExecucao} tipoOsId={f.tipoOsId} valor={execucao} erro={faltaExecutor}
            onChange={(v) => { setExecucao(v); if (temExecutor(v)) { setFaltaExecutor(false); setErro((e) => (e === MSG_SEM_EXECUTOR_TELA ? "" : e)); } }} />
        </Cartao>
        {erro && (
          <div role="alert" className="flex items-start gap-2 text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2" data-erro-editar-atividade>
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> <span>{erro}</span>
          </div>
        )}
        <div className="flex gap-2 justify-end">
          <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button type="button" loading={salvando} onClick={salvar} disabled={!podeEditar} data-salvar-atividade>Salvar e continuar</Button>
        </div>
      </div>
    </div>
  );
}
