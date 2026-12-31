"use client";

/**
 * NOVA OS: as ATIVIDADES que nascem com a OS (até 20, como no Field). A primeira tem os campos da tela; as outras são
 * cartões iguais, com a data, quem executa e os detalhes (classificação, duração e observação).
 */
import type { EquipesDoContrato } from "@/lib/contratos/equipe-preventiva";
import { useEffect, useState } from "react";
import { ChevronDown, Trash2 } from "lucide-react";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputDataHora } from "@/components/ui/input-data-hora";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SeletorExecucao, VALOR_EXECUCAO_VAZIO, corpoExecucao, msgSemExecutor, temExecutor, type OpcoesExecucao, type ValorExecucao } from "@/components/os/seletor-execucao";
import { msgSemCompetencia, semCompetenciaNoTipo } from "@/components/os/seletor-tecnicos";
import { OBSERVACAO_MAX, textoContador } from "@/lib/os/ficha/editar-atividade";
import { lerDuracao } from "@/lib/os/nova-os";
import { cn } from "@/lib/utils";

export interface DetalhesVisita { classificacaoId: string; duracaoMin: string; observacao: string }
export const DETALHES_VAZIOS: DetalhesVisita = { classificacaoId: "", duracaoMin: "", observacao: "" };

/** Uma atividade a mais (a partir da segunda) */
export interface VisitaNova extends DetalhesVisita { chave: number; agendarPara: string; horaRuim: string | null; execucao: ValorExecucao; erro: string | null }
export const visitaNova = (chave: number): VisitaNova => ({ ...DETALHES_VAZIOS, chave, agendarPara: "", horaRuim: null, execucao: VALOR_EXECUCAO_VAZIO, erro: null });

/** O corpo que a rota recebe por atividade: só os detalhes preenchidos */
export const corpoDetalhes = (d: DetalhesVisita) => ({
  ...(d.classificacaoId ? { classificacaoId: d.classificacaoId } : {}),
  ...(lerDuracao(d.duracaoMin) ? { duracaoMin: lerDuracao(d.duracaoMin) } : {}),
  ...(d.observacao.trim() ? { observacao: d.observacao.trim() } : {}),
});
export const corpoVisita = (v: VisitaNova, tipoOsId: string) => ({ tipoOsId: tipoOsId || null, dataAgendada: v.agendarPara || null, ...corpoExecucao(v.execucao), ...corpoDetalhes(v) });

/** O que falta na atividade para a OS poder ser aberta. null = nada */
export function erroDaVisita(v: VisitaNova, tecnicos: OpcoesExecucao["tecnicos"], tipoOsId: string): string | null {
  if (v.horaRuim) return v.horaRuim;
  if (!temExecutor(v.execucao)) return msgSemExecutor(v.execucao);
  const sem = semCompetenciaNoTipo(v.execucao, tecnicos, tipoOsId);
  return sem.length ? msgSemCompetencia(sem.map((t) => t.nome)) : null;
}

/** As classificações da empresa (uma leitura para todos os cartões) */
export function useClassificacoes(): { id: string; nome: string }[] {
  const [lista, setLista] = useState<{ id: string; nome: string }[]>([]);
  useEffect(() => {
    fetch("/api/classificacoes-atividade").then((r) => (r.ok ? r.json() : [])).then((l) => setLista(Array.isArray(l) ? l : [])).catch(() => {});
  }, []);
  return lista;
}

/** Classificação, duração e observação: recolhidos até a pessoa abrir */
export function DetalhesDaVisita({ valor, onChange, classificacoes }: { valor: DetalhesVisita; onChange: (d: Partial<DetalhesVisita>) => void; classificacoes: { id: string; nome: string }[] }) {
  const [aberto, setAberto] = useState(false);
  return (
    <div data-detalhes-visita>
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="inline-flex items-center gap-1 text-sm font-medium text-acento hover:underline" data-abrir-detalhes-visita>
        <ChevronDown className={cn("w-4 h-4 transition-transform", !aberto && "-rotate-90")} aria-hidden /> Classificação, duração e observação
      </button>
      {aberto && (
        <div className="mt-3 space-y-4">
          <FormGrid>
            <FormField label="Classificação">
              <Select value={valor.classificacaoId} onChange={(e) => onChange({ classificacaoId: e.target.value })} data-classificacao-visita>
                <option value="">Sem classificação</option>
                {classificacoes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </Select>
            </FormField>
            <FormField label="Duração estimada (minutos)">
              <Input type="number" min={1} value={valor.duracaoMin} onChange={(e) => onChange({ duracaoMin: e.target.value })} data-duracao-visita />
            </FormField>
          </FormGrid>
          <FormField label="Observação da atividade" hint={textoContador(valor.observacao, OBSERVACAO_MAX)}>
            <Textarea rows={2} value={valor.observacao} onChange={(e) => onChange({ observacao: e.target.value.slice(0, OBSERVACAO_MAX) })} data-observacao-visita />
          </FormField>
        </div>
      )}
    </div>
  );
}

/** O cartão de uma atividade a mais */
export function CartaoVisita({ numero, visita, tipoOsId, opcoes, horaPadrao, classificacoes, onChange, onExcluir, doContrato }: {
  numero: number; visita: VisitaNova; tipoOsId: string; opcoes: OpcoesExecucao; horaPadrao: string; classificacoes: { id: string; nome: string }[];
  onChange: (v: Partial<VisitaNova>) => void; onExcluir: () => void; doContrato?: EquipesDoContrato | null;
}) {
  const rotulo = `Atividade ${numero}`;
  return (
    <div className="rounded-lg border border-surface-border p-4 space-y-4" data-visita-nova={numero} role="group" aria-label={rotulo}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-ink">{rotulo}</p>
        <button type="button" onClick={onExcluir} aria-label={`Excluir a atividade ${numero}`} title="Excluir" data-excluir-visita={numero}
          className="rounded p-1.5 text-ink-subtle hover:bg-atrasado-claro hover:text-atrasado"><Trash2 className="w-4 h-4" aria-hidden /></button>
      </div>
      <FormField label="Data e hora" error={visita.horaRuim ? visita.erro ?? undefined : undefined} hint={visita.agendarPara ? undefined : "Sem data, a atividade não aparece no app do colaborador."}>
        <InputDataHora aria-label={`Data e hora da atividade ${numero}`} value={visita.agendarPara} horaPadrao={horaPadrao}
          onChange={(v) => onChange({ agendarPara: v, erro: null })} onProblema={(p) => { if (p !== visita.horaRuim) onChange({ horaRuim: p }); }} />
      </FormField>
      <FormField label="Equipe ou colaboradores" required error={visita.horaRuim ? undefined : visita.erro ?? undefined}>
        <SeletorExecucao doContrato={doContrato} opcoes={opcoes} tipoOsId={tipoOsId} valor={visita.execucao} onChange={(execucao) => onChange({ execucao, erro: null })} erro={!!visita.erro && !visita.horaRuim && !temExecutor(visita.execucao)} enxuto />
      </FormField>
      <DetalhesDaVisita valor={visita} onChange={onChange} classificacoes={classificacoes} />
    </div>
  );
}
