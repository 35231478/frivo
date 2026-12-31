"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, Lock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { BuscaSelect } from "@/components/ui/busca-select";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { MSG_HORA_INVALIDA } from "@/components/ui/input-data-hora";
import { isoParaBr } from "@/components/ui/input-data";
import { toast } from "@/components/ui/avisos";
import { CamposAgendamento } from "@/components/os/campos-agendamento";
import { LinhaDoContrato, useEquipeDoContrato } from "@/components/os/equipe-do-contrato";
import { SeletorExecucao, VALOR_EXECUCAO_VAZIO, aplicarExecutor, corpoExecucao, msgSemExecutor, temExecutor, useOpcoesExecucao, type ValorExecucao } from "@/components/os/seletor-execucao";
import { AvisoConflito } from "@/components/os/nova/aviso-conflito";
import { QuemEstaLivre } from "@/components/os/nova/quem-esta-livre";
import { lerDuracao } from "@/lib/os/nova-os";
import { deLocalBR } from "@/lib/fuso";
import { useHoraPadraoAgenda } from "@/hooks/use-hora-padrao-agenda";
import { agendaDeHoje } from "@/lib/os/nova-os";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import type { ErrosDeCampo } from "@/lib/forms/erros";
import { LABELS_PRIORIDADE } from "@/lib/utils";
import type { RegraContratoTela } from "@/lib/contratos/contrato-do-chamado";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

/** O que GET /api/solicitacoes/[id]/aceite devolve */
export interface DadosDoAceite {
  id: string; numero: string; cliente: string; unidadeId: string | null; unidade: string | null;
  descricao: string; descricaoOriginal: string; observacoes: string | null; prioridade: string;
  urgenciaCliente: string | null; tipoProblema: string | null; tipoOsSugeridoId: string | null;
  /** false: o tipo já estava na OS, e não veio do tipo do problema */
  tipoOsDoProblema?: boolean;
  equipamentoId: string | null; equipamentos: { id: string; nome: string }[];
  /** null: módulo Contratos desligado (Loja de Módulos) — o campo nem aparece */
  contrato: RegraContratoTela | null;
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const DIA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * ACEITAR NA GAVETA (Portal rodada 2, PR D): o aceite da solicitação sem sair do Calendário. Abre dentro da gaveta
 * de Solicitações (que se alarga; no celular, tela cheia) com os campos no padrão das outras gavetas:
 *  - Primeiro a classificação (prioridade e tipo de OS), porque o tipo de OS filtra quem pode executar;
 *  - Data e hora: o MESMO bloco "Agendamento" da gaveta Editar OS (CamposAgendamento);
 *  - Quem executa: o MESMO seletor de equipe/colaboradores e veículo da OS (SeletorExecucao);
 *  - Prioridade (já vinda da urgência do cliente; mudar fica registrado no histórico), tipo de OS (o sugerido pelo
 *    tipo do problema), equipamento (o que o cliente vinculou), contrato (regra única: travado / escolher / sem) e
 *    observação. "Aceitar e agendar" grava pela rota de sempre (POST /api/solicitacoes/[id]/aceitar).
 */
export function AceitarNaGaveta({ id, tiposOs, inicial, onVoltar, onAceito }: {
  id: string;
  /** CAL-03: os tipos de OS ativos que a página do calendário já leu */
  tiposOs: { id: string; nome: string }[];
  /** A sugestão marcada na solicitação: dia, hora e quem executa já preenchidos */
  inicial?: { dia: string; hora: string; executor: { tipo: "tecnico" | "equipe"; id: string } } | null;
  onVoltar: () => void;
  /** Aceita: a gaveta tira a solicitação da lista e o calendário recarrega */
  onAceito: (id: string) => void;
}) {
  const erros = useErrosDoFormulario();
  const horaPadrao = useHoraPadraoAgenda();
  const [agendaMexida, setAgendaMexida] = useState(!!inicial);
  const [dados, setDados] = useState<DadosDoAceite | null>(null);
  const [falhaCarga, setFalhaCarga] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const opcoes = useOpcoesExecucao();
  const [dia, setDia] = useState(inicial?.dia ?? "");
  const [hora, setHora] = useState(inicial?.hora ?? "");
  const [duracaoMin, setDuracaoMin] = useState("");
  const [execucao, setExecucao] = useState<ValorExecucao>(VALOR_EXECUCAO_VAZIO);
  const [faltaExecutor, setFaltaExecutor] = useState(false);
  const [prioridade, setPrioridade] = useState("NORMAL");
  const [tipoOsId, setTipoOsId] = useState("");
  const [equipamentoId, setEquipamentoId] = useState("");
  const [contratoId, setContratoId] = useState("");
  const [observacoes, setObservacoes] = useState("");
  const [salvando, setSalvando] = useState(false);
  // As visitas no mesmo horário que já apareceram na tela, para este dia, esta hora e estas pessoas: aceitar com elas à vista é o encaixe
  const [visto, setVisto] = useState<{ chave: string; ids: string[]; recusado?: boolean } | null>(null);
  const verConflito = useCallback((chave: string, ids: string[]) => setVisto({ chave, ids }), []);

  useEffect(() => {
    let vivo = true;
    fetch(`/api/solicitacoes/${id}/aceite`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!vivo) return;
        if (!r.ok || !d?.id) { setFalhaCarga(d?.erro ?? "Não foi possível abrir a solicitação. Tente de novo."); return; }
        setDados(d);
        setPrioridade(d.prioridade ?? "NORMAL");
        setTipoOsId(d.tipoOsSugeridoId ?? "");
        setEquipamentoId(d.equipamentoId ?? "");
        setContratoId(d.contrato?.contratoId ?? "");
        setObservacoes(d.observacoes ?? "");
      })
      .catch(() => { if (vivo) setFalhaCarga("Sem conexão. Tente de novo."); });
    return () => { vivo = false; };
  }, [id, tentativa]);

  const [posta, setPosta] = useState(!inicial);
  useEffect(() => {
    if (posta || opcoes.carregando || !dados || !inicial) return;
    setPosta(true);
    const v = aplicarExecutor(inicial.executor, opcoes, dados.tipoOsSugeridoId ?? "");
    if (v) setExecucao(v);
  }, [posta, opcoes, dados, inicial]);

  // Como na Nova OS (30/12): a Equipe da preventiva do contrato já vem nos tipos de OS que a usam
  const doContrato = useEquipeDoContrato({ contratoId, tipoOsId, opcoes, valor: execucao, aplicar: (v) => { setExecucao(v); if (temExecutor(v)) setFaltaExecutor(false); } });

  // Como na Nova OS (24/12): o dia já vem hoje, na hora padrão da empresa; se ela passou, a próxima meia hora
  useEffect(() => {
    if (agendaMexida) return;
    const hoje = agendaDeHoje(new Date(), horaPadrao);
    setDia(chaveDiaBR(hoje)); setHora(horaBR(hoje));
  }, [horaPadrao, agendaMexida]);

  // O choque de horário aparece antes de aceitar; só avisa, como na Nova OS
  const quandoISO = DIA.test(dia) && HORA.test(hora) ? deLocalBR(`${dia}T${hora}`)?.toISOString() ?? "" : "";

  async function aceitar() {
    if (!dados) return;
    const faltando: ErrosDeCampo = {};
    if (!DIA.test(dia)) faltando.dataHora = "Escolha o dia do atendimento.";
    if (!HORA.test(hora)) faltando.horaAceite = hora ? MSG_HORA_INVALIDA : "Escolha a hora do atendimento.";
    if (!temExecutor(execucao)) { setFaltaExecutor(true); faltando.execucao = msgSemExecutor(execucao); }
    if (!erros.validar(faltando)) return;
    setSalvando(true);
    const escolha = `${quandoISO}|${execucao.tecnicoIds.join(",")}`;
    try {
      const res = await fetch(`/api/solicitacoes/${dados.id}/aceitar`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // "AAAA-MM-DDTHH:mm" de Brasília (o que a rota de aceitar espera)
          dataHora: `${dia}T${hora}`, descricao: dados.descricaoOriginal, prioridade,
          unidadeId: dados.unidadeId, contratoId: contratoId || null, equipamentoId: equipamentoId || null,
          tipoOsId: tipoOsId || null, observacoes: observacoes.trim() || null, duracaoMin: lerDuracao(duracaoMin), ...corpoExecucao(execucao),
          conflitosVistos: visto?.chave === escolha ? visto.ids : [],
        }),
      });
      const d = await res.json().catch(() => null);
      // Outra visita entrou neste horário com a tela aberta: a pessoa vê qual e decide
      if (d?.codigo === "CONFLITO" && Array.isArray(d.ids)) setVisto({ chave: escolha, ids: d.ids, recusado: true });
      if (!res.ok) { erros.erroDaApi(d, "Não foi possível aceitar a solicitação. Tente de novo."); return; }
      toast(`Solicitação ${dados.numero} aceita e agendada para ${isoParaBr(dia)} às ${hora}.`);
      onAceito(dados.id);
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }

  const voltar = (
    <button type="button" onClick={onVoltar} className="inline-flex items-center gap-1 text-sm font-medium text-acento hover:text-acento-hover" data-voltar-solicitacoes>
      <ArrowLeft className="w-4 h-4" /> Voltar às solicitações
    </button>
  );

  if (!dados) {
    return (
      <div className="flex-1 overflow-y-auto p-4 space-y-4" data-aceite-gaveta data-carregando={!falhaCarga || undefined}>
        {voltar}
        {falhaCarga
          ? <ErroAoCarregar oque="a solicitação" motivo={falhaCarga} onTentar={() => { setFalhaCarga(""); setTentativa((n) => n + 1); }} data-erro-aceite />
          : <p className="flex items-center justify-center gap-2 text-sm text-ink-muted py-10"><Loader2 className="w-4 h-4 animate-spin" /> Carregando…</p>}
      </div>
    );
  }

  const prioridadeMudou = !!dados.urgenciaCliente && prioridade !== dados.prioridade;
  const sugerido = tiposOs.find((t) => t.id === dados.tipoOsSugeridoId);
  const c = dados.contrato;

  return (
    <ErrosDoFormulario valor={erros}>
      <div ref={erros.ref} className="flex-1 overflow-y-auto p-4 space-y-4" data-aceite-gaveta={dados.id}>
        {voltar}
        <div>
          <h3 className="font-semibold text-ink">Aceitar {dados.numero}</h3>
          <p className="text-sm text-ink-muted">{dados.cliente}{dados.unidade ? ` · ${dados.unidade}` : ""}</p>
          <p className="mt-2 text-sm text-ink bg-surface-alt/60 border border-surface-border rounded-lg px-3 py-2 whitespace-pre-line line-clamp-4" data-pedido-cliente>{dados.descricao}</p>
        </div>
        {erros.temErros && <ResumoDeErros />}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <FormField label="Prioridade" name="prioridade">
              <Select value={prioridade} onChange={(e) => setPrioridade(e.target.value)} disabled={salvando} data-prioridade-aceite>
                {Object.entries(LABELS_PRIORIDADE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </FormField>
            {dados.urgenciaCliente && (
              <p className="mt-1 text-xs text-ink-muted" data-urgencia-cliente>Cliente informou: <span className="font-medium text-ink">{dados.urgenciaCliente}</span></p>
            )}
            {prioridadeMudou && <p className="mt-1 text-xs text-atencao-texto" data-aviso-reclassificar>A reclassificação da urgência fica registrada no histórico.</p>}
          </div>
          <div>
            <FormField label="Tipo de OS" name="tipoOsId">
              <Select value={tipoOsId} onChange={(e) => setTipoOsId(e.target.value)} placeholder="Sem tipo" disabled={salvando} data-tipo-os-aceite>
                {tiposOs.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </Select>
            </FormField>
            {sugerido && dados.tipoProblema && dados.tipoOsDoProblema !== false && (
              <p className="mt-1 text-xs text-ink-muted" data-tipo-os-sugerido>Sugerido por “{dados.tipoProblema}”: {sugerido.nome}</p>
            )}
          </div>
        </div>

        <CamposAgendamento
          legenda="Agendamento do atendimento" rotuloDia="Dia" rotuloHora="Hora" obrigatorio
          dia={dia} hora={hora} onDia={(v) => { setAgendaMexida(true); setDia(v); }} onHora={(v) => { setAgendaMexida(true); setHora(v); }} desabilitado={salvando}
          nomeDia="dataHora" nomeHora="horaAceite"
        />

        <FormField label="Quem executa" name="execucao" required>
          <SeletorExecucao opcoes={opcoes} tipoOsId={tipoOsId} valor={execucao} erro={faltaExecutor} doContrato={doContrato.doContrato}
            onChange={(v) => { setExecucao(v); if (temExecutor(v)) setFaltaExecutor(false); }} />
          <LinhaDoContrato texto={doContrato.texto} />
        </FormField>
        <QuemEstaLivre quando={quandoISO} tipoOsId={tipoOsId} unidadeId={dados.unidadeId ?? ""} duracaoMin={duracaoMin} escolhido={temExecutor(execucao)}
          urgente={prioridade === "URGENTE" || !!dados.urgenciaCliente?.startsWith("Urgente")} onAgora={(iso) => { setAgendaMexida(true); setDia(chaveDiaBR(new Date(iso))); setHora(horaBR(iso)); }}
          onEscolher={(tecnicoId) => { const v = aplicarExecutor({ tipo: "tecnico", id: tecnicoId }, opcoes, tipoOsId); if (v) { setExecucao(v); setFaltaExecutor(false); } }} />
        <AvisoConflito quando={quandoISO} tecnicoIds={execucao.tecnicoIds} duracaoMin={duracaoMin} onVisto={verConflito} />

        <FormField label="Duração estimada (minutos)" name="duracaoMin" valor={duracaoMin}>
          <Input type="number" min={1} inputMode="numeric" value={duracaoMin} onChange={(e) => setDuracaoMin(e.target.value)} disabled={salvando} data-duracao-aceite />
        </FormField>

        <FormField label="Equipamento" name="equipamentoId">
          <BuscaSelect rotulo="Equipamento" value={equipamentoId} onChange={setEquipamentoId} placeholder="Sem equipamento" disabled={salvando}
            atributos={{ "data-equipamento-aceite": "" }} options={dados.equipamentos.map((e) => ({ value: e.id, label: e.nome }))} />
        </FormField>
        {dados.equipamentoId && equipamentoId === dados.equipamentoId && (
          <p className="-mt-3 text-xs text-ink-muted" data-equipamento-do-cliente>Vinculado pelo cliente no chamado.</p>
        )}

        {c && (
          <>
          <FormField label="Contrato" name="contratoId">
            {c.modo === "travado" ? (
              <p className="flex items-center gap-2 text-sm text-ink bg-surface-alt border border-surface-border rounded-lg px-3 py-2" data-contrato-travado>
                <Lock className="w-3.5 h-3.5 text-ink-muted" aria-hidden /> {c.opcoes[0]?.numero}
                <span className="text-xs text-ink-muted">· único contrato vigente{dados.unidade ? " deste local" : ""}</span>
              </p>
            ) : c.modo === "escolher" ? (
              <Select value={contratoId} onChange={(e) => setContratoId(e.target.value)} placeholder="Sem contrato" disabled={salvando} data-contrato-escolher>
                {c.opcoes.map((o) => <option key={o.id} value={o.id}>{o.numero}{o.id === c.contratoId ? " (sugerido)" : ""}</option>)}
              </Select>
            ) : (
              <p className="text-sm text-ink-muted bg-surface-alt border border-surface-border rounded-lg px-3 py-2" data-sem-contrato>Sem contrato</p>
            )}
          </FormField>
          {c.modo === "escolher" && (
            <p className="-mt-3 text-xs text-ink-muted" data-contrato-dica>
              {c.contratoId ? "Mais de um contrato vigente: sugerido o que cobre este local." : "Mais de um contrato vigente: escolha o deste atendimento."}
            </p>
          )}
          </>
        )}

        <FormField label="Observação" name="observacoes" dica="Aparece no relatório que o cliente recebe.">
          <Textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={2} disabled={salvando} data-observacao-aceite />
        </FormField>
      </div>
      <footer className="p-3 border-t border-surface-border flex items-center justify-end gap-2 bg-white">
        <Button variant="secondary" onClick={onVoltar} disabled={salvando}>Cancelar</Button>
        <Button onClick={aceitar} loading={salvando} data-aceitar-e-agendar><Check className="w-4 h-4" /> {visto?.recusado && visto.chave === `${quandoISO}|${execucao.tecnicoIds.join(",")}` ? "Agendar assim mesmo" : "Aceitar e agendar"}</Button>
      </footer>
    </ErrosDoFormulario>
  );
}
