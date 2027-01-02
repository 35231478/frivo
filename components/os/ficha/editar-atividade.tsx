"use client";

/**
 * EDITAR ATIVIDADE IGUAL AO FIELD (docs/os-field/igual-ao-field.md, parte 2). Toma o lugar da Geral (no lugar das
 * abas, "‹ Geral › Editar atividade"), em duas colunas:
 *  - "Informações gerais": Situação * e Classificação (parte 7), Duração estimada, Data * e Hora do agendamento,
 *    Observação da atividade (com o contador), Data e Hora de início e de conclusão ("Ajuste se necessário"), a
 *    Descrição da conclusão e, no pé, o "Visualizado em" (parte 7). Do Frivo, recolhido no fim, "Mais campos": título,
 *    tipo de OS e prazo;
 *  - "Atribuição de equipe": a equipe, o cartão do responsável, os outros colaboradores e o veículo.
 * "Salvar e continuar" fica fixo no rodapé; para sair sem salvar, a seta "‹ Geral".
 * Salva num PUT só (a mesma rota de antes, que confere as permissões, as travas da conclusão e os horários).
 */

import { DiasIndicados } from "@/components/visitas/dias-indicados";
import { diasParaRemarcar } from "@/lib/visitas/confirmacao";
import { useEquipesDoContrato } from "@/components/os/equipe-do-contrato";
import { useEffect, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, AlertTriangle, Eye } from "lucide-react";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { InputDataHora } from "@/components/ui/input-data-hora";
import { SeletorExecucao, corpoExecucao, ehMsgSemExecutor, msgSemExecutor, temExecutor, useExecutorUnico, useOpcoesExecucao, valorExecucaoDaAtividade, type ValorExecucao } from "@/components/os/seletor-execucao";
import { ResponderOQueFalta, faltaResponder } from "@/components/os/ficha/responder-o-que-falta";
import { conhecidosDaAtividade } from "@/components/os/seletor-tecnicos";
import { EDICAO_COM_ALTERACOES, sairDaEdicao } from "@/components/os/ficha/edicao-aberta";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useHoraPadraoAgenda } from "@/hooks/use-hora-padrao-agenda";
import { chaveDiaCivil } from "@/lib/os/prazos";
import { CONCLUSAO_MAX, OBSERVACAO_MAX, horariosForaDoPrevisto, proximoHorario, textoContador } from "@/lib/os/ficha/editar-atividade";
import { CLASSIFICACAO_NOME_MAX, nomeDoCadastro, textoVisualizado } from "@/lib/os/ficha/dados-novos-field";
import { cn } from "@/lib/utils";
import { AvisoTrocaTipo } from "@/components/os/ficha/aviso-troca-tipo";
import { MSG_USE_REABRIR } from "@/lib/os/reabrir";

/** Cada situação com a cor dela, a mesma dos cartões da atividade */
const SITUACOES = [
  { valor: "AGENDADA", rotulo: "Agendada", ponto: "bg-acento", campo: "border-acento/40 bg-acento-claro disabled:bg-acento-claro" },
  { valor: "EM_ANDAMENTO", rotulo: "Em andamento", ponto: "bg-atencao", campo: "border-atencao/50 bg-atencao-claro disabled:bg-atencao-claro" },
  { valor: "CONCLUIDA", rotulo: "Concluída", ponto: "bg-ok", campo: "border-ok/40 bg-ok-claro disabled:bg-ok-claro" },
  { valor: "CANCELADA", rotulo: "Cancelada", ponto: "bg-ink-subtle", campo: "bg-surface-alt disabled:bg-surface-alt" },
];
/** O horário que foge do previsto: a borda laranja nos campos e a orientação embaixo */
const FORA_DO_PREVISTO = "[&_input]:border-atencao [&_p]:text-atencao-texto";

type CampoHora = "agendamento" | "inicio" | "conclusao";
const NOME_DA_HORA: Record<CampoHora, string> = { agendamento: "Agendamento", inicio: "Início", conclusao: "Conclusão" };
const MSG_HORA_CURTA = "informe um horário válido (hh:mm).";

const iso = (d: string | Date | null | undefined) => (d ? new Date(d).toISOString() : "");

/** A trilha que fica no lugar das abas: "‹ Geral › Editar atividade" */
export function TrilhaEditarAtividade({ onVoltar }: { onVoltar: () => void }) {
  return (
    <nav className="flex items-center gap-1.5 text-sm border-b border-surface-linha pb-3" aria-label="Caminho" data-trilha-editar-atividade>
      <button type="button" onClick={() => sairDaEdicao(onVoltar)} className="inline-flex items-center gap-1 font-medium text-acento hover:underline" data-voltar-geral>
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

export function EditarAtividadePagina({ osId, atividade: a, sugerirData = false, diasDoCliente, onSalvo }: {
  osId: string; atividade: any; onSalvo: () => void;
  /** Aberta por "Agendar visita": sem data, começa no próximo horário */
  sugerirData?: boolean;
  /** Os dias que o cliente indicou ao aprovar o orçamento (lib/orcamentos/dias-do-cliente) */
  diasDoCliente?: string | null;
}) {
  const { pode } = usePermissoes();
  const podeEditar = pode("ordens", "editar");
  const podeStatus = podeEditar || pode("ordens", "concluir");
  const horaPadrao = useHoraPadraoAgenda();
  const opcoesExecucao = useOpcoesExecucao();
  const doContrato = useEquipesDoContrato(osId, "osId");
  const [tiposOs, setTiposOs] = useState<any[]>([]);
  useEffect(() => { fetch("/api/tipos-os").then((r) => r.json()).then((l) => setTiposOs(Array.isArray(l) ? l : [])).catch(() => {}); }, []);
  // Parte 7: a Classificação (lista da empresa); a de agora entra mesmo se foi desativada
  const [classificacoes, setClassificacoes] = useState<{ id: string; nome: string }[]>([]);
  useEffect(() => { fetch("/api/classificacoes-atividade").then((r) => r.json()).then((l) => setClassificacoes(Array.isArray(l) ? l : [])).catch(() => {}); }, []);
  const [novaClassificacao, setNovaClassificacao] = useState<string | null>(null);
  const [criandoClassificacao, setCriandoClassificacao] = useState(false);

  const [inicialF] = useState(() => ({
    status: a.status as string,
    titulo: a.titulo ?? "", tipoOsId: a.tipoOs?.id ?? a.tipoOsId ?? "", prazo: a.prazo ? chaveDiaCivil(a.prazo) : "",
    duracaoMin: a.duracaoMin ? String(a.duracaoMin) : "", dataAgendada: iso(a.dataAgendada), observacao: a.observacao ?? "",
    iniciadaEm: iso(a.iniciadaEm), concluidaEm: iso(a.concluidaEm), relatorioConclusao: a.relatorioConclusao ?? "",
    classificacaoId: a.classificacao?.id ?? a.classificacaoId ?? "",
  }));
  // O que a tela mostra ao abrir (a data sugerida ainda não é mudança da pessoa)
  const [aberta] = useState(() => (sugerirData && !inicialF.dataAgendada ? { ...inicialF, dataAgendada: proximoHorario(new Date()) } : inicialF));
  const [f, setF] = useState(aberta);
  const [execucao, setExecucao] = useState<ValorExecucao>(() => valorExecucaoDaAtividade(a));
  useExecutorUnico(true, opcoesExecucao, f.tipoOsId, execucao, setExecucao);
  // VO-40: o que a tela abriu, para mandar só o que mudou (outra pessoa pode ter trocado a equipe ou a data enquanto
  // esta tela estava aberta; mandar tudo de novo desfazia a troca dela sem aviso)
  const [inicialExecucao] = useState(() => JSON.stringify(corpoExecucao(valorExecucaoDaAtividade(a))));
  const [maisCampos, setMaisCampos] = useState(false);
  // Um problema por campo: acertar a hora de um não libera o outro que continua errado
  const [horasRuins, setHorasRuins] = useState<Record<CampoHora, string | null>>({ agendamento: null, inicio: null, conclusao: null });
  const problemaDe = (campo: CampoHora) => (p: string | null) => setHorasRuins((h) => (h[campo] === p ? h : { ...h, [campo]: p }));
  const campoRuim = (Object.keys(NOME_DA_HORA) as CampoHora[]).find((c) => horasRuins[c]);
  const [faltaExecutor, setFaltaExecutor] = useState(false);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  /** O aviso que veio da falta de resposta ao concluir (some quando o aviso muda) */
  const [falta, setFalta] = useState("");
  const mudar = (parcial: Partial<typeof f>) => setF((x) => ({ ...x, ...parcial }));

  async function criarClassificacao() {
    const nome = nomeDoCadastro(novaClassificacao);
    if (!nome) return;
    setCriandoClassificacao(true); setErro("");
    try {
      const r = await fetch("/api/classificacoes-atividade", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.classificacao) { setErro(d.erro ?? "Não foi possível criar a classificação. Tente de novo."); return; }
      setClassificacoes((l) => [...l, d.classificacao].sort((x, y) => x.nome.localeCompare(y.nome)));
      mudar({ classificacaoId: d.classificacao.id });
      setNovaClassificacao(null);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setCriandoClassificacao(false); }
  }
  const opcoesClassificacao = [...classificacoes, ...(a.classificacao && !classificacoes.some((c) => c.id === a.classificacao.id) ? [a.classificacao] : [])];

  const alterada = JSON.stringify(f) !== JSON.stringify(aberta) || JSON.stringify(corpoExecucao(execucao)) !== inicialExecucao;
  useEffect(() => {
    if (!alterada) return;
    const fechando = (ev: BeforeUnloadEvent) => { ev.preventDefault(); ev.returnValue = ""; };
    window.addEventListener("beforeunload", fechando);
    return () => window.removeEventListener("beforeunload", fechando);
  }, [alterada]);

  const iniciada = f.status === "EM_ANDAMENTO" || f.status === "CONCLUIDA";
  const concluida = f.status === "CONCLUIDA";
  // O que já foi feito e falta concluir: o término informado pode ser corrigido
  const comTermino = concluida || (f.status === "EM_ANDAMENTO" && a.status === "EM_ANDAMENTO" && !!a.concluidaEm);
  const situacao = SITUACOES.find((s) => s.valor === f.status) ?? SITUACOES[0];
  const fora = horariosForaDoPrevisto(f);
  const [conhecidos] = useState(() => conhecidosDaAtividade(a));

  async function salvar() {
    if (!f.titulo.trim()) { setMaisCampos(true); setErro("Informe o título."); return; }
    if (!temExecutor(execucao)) { setFaltaExecutor(true); setErro(msgSemExecutor(execucao)); return; }
    if (campoRuim) { setErro(`${NOME_DA_HORA[campoRuim]}: ${MSG_HORA_CURTA}`); return; }
    // Como no Field, a data é obrigatória: tirar a que existia faria a atividade sumir do app do colaborador
    if (inicialF.dataAgendada && !f.dataAgendada) { setErro("Informe a data e a hora do agendamento."); return; }
    setSalvando(true); setErro("");
    try {
      // VO-40: só os campos que mudaram nesta tela. A equipe vai também quando o tipo de OS muda (a competência dos
      // colaboradores é conferida contra o tipo).
      const corpo: Record<string, unknown> = {};
      const mudou = (k: keyof typeof f) => f[k] !== inicialF[k];
      if (mudou("titulo")) corpo.titulo = f.titulo.trim();
      if (mudou("tipoOsId")) corpo.tipoOsId = f.tipoOsId;
      const exec = corpoExecucao(execucao);
      if (mudou("tipoOsId") || JSON.stringify(exec) !== inicialExecucao) Object.assign(corpo, exec);
      if (mudou("dataAgendada")) corpo.dataAgendada = f.dataAgendada;
      if (mudou("prazo")) corpo.prazo = f.prazo;
      if (mudou("duracaoMin")) corpo.duracaoMin = f.duracaoMin ? Number(f.duracaoMin) : null;
      if (mudou("observacao")) corpo.observacao = f.observacao;
      if (f.classificacaoId !== (a.classificacao?.id ?? a.classificacaoId ?? "")) corpo.classificacaoId = f.classificacaoId || null;
      if (f.status !== a.status && podeStatus) corpo.status = f.status;
      // os horários e a conclusão só vão quando a situação tem (a API confere de novo)
      if (iniciada && f.iniciadaEm !== iso(a.iniciadaEm)) corpo.iniciadaEm = f.iniciadaEm || null;
      if (comTermino && f.concluidaEm !== iso(a.concluidaEm)) corpo.concluidaEm = f.concluidaEm || null;
      if (concluida && f.relatorioConclusao !== (a.relatorioConclusao ?? "")) corpo.relatorioConclusao = f.relatorioConclusao || null;
      if (!Object.keys(corpo).length) { onSalvo(); return; }
      const res = await gravarConferindoMudanca(`/api/ordens/${osId}/atividades/${a.id}`, { ...corpo, antes: { ...inicialF, ...JSON.parse(inicialExecucao) } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(data.erro ?? "Não foi possível salvar. Tente de novo."); setFalta(faltaResponder(data) ? data.erro ?? "" : ""); return; }
      onSalvo();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  return (
    <div {...(alterada ? { [EDICAO_COM_ALTERACOES]: "" } : {})}>
    <div className="os-editar-atividade" data-editar-atividade-pagina={a.id}>
      <Cartao titulo="Informações gerais" dados="informacoes">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Situação" required>
            {/* REABRIR OS: a concluída sai de Concluída só pelo "Reabrir" do "..." da atividade (pede o motivo) */}
            <div className="relative" data-cor-situacao={f.status}>
              <span className={cn("absolute left-3 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full pointer-events-none", situacao.ponto)} aria-hidden />
              <Select value={f.status} onChange={(e) => mudar({ status: e.target.value })} disabled={!podeStatus || a.status === "CONCLUIDA"}
                title={a.status === "CONCLUIDA" ? MSG_USE_REABRIR : undefined} className={cn("pl-7 font-medium", situacao.campo)} aria-label="Situação" data-situacao-atividade>
                {SITUACOES.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
              </Select>
            </div>
          </FormField>
          <FormField label="Classificação">
            {novaClassificacao === null ? (
              <Select value={f.classificacaoId} onChange={(e) => (e.target.value === "__nova__" ? setNovaClassificacao("") : mudar({ classificacaoId: e.target.value }))}
                disabled={!podeEditar} aria-label="Classificação" data-classificacao-atividade>
                <option value="">Sem classificação</option>
                {opcoesClassificacao.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                {podeEditar && <option value="__nova__">+ Nova classificação</option>}
              </Select>
            ) : (
              <div className="flex gap-2" data-nova-classificacao>
                <Input value={novaClassificacao} onChange={(e) => setNovaClassificacao(e.target.value.slice(0, CLASSIFICACAO_NOME_MAX))} placeholder="Nome da classificação" aria-label="Nome da nova classificação" autoFocus />
                <Button type="button" variant="secondary" onClick={() => setNovaClassificacao(null)}>Cancelar</Button>
                <Button type="button" loading={criandoClassificacao} disabled={!nomeDoCadastro(novaClassificacao)} onClick={() => void criarClassificacao()} data-criar-classificacao>Criar</Button>
              </div>
            )}
          </FormField>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Duração estimada (minutos)">
            <Input type="number" min={0} value={f.duracaoMin} onChange={(e) => mudar({ duracaoMin: e.target.value })} aria-label="Duração estimada" />
          </FormField>
          <FormField label="Data e hora do agendamento" required>
            <InputDataHora value={f.dataAgendada} onChange={(v) => mudar({ dataAgendada: v })} aria-label="Data/hora do agendamento" horaPadrao={horaPadrao} onProblema={problemaDe("agendamento")} />
            {diasDoCliente && <p className="mt-1 text-xs text-ink-muted" data-dias-do-cliente>Dias indicados pelo cliente: {diasDoCliente}</p>}
            {a.status === "AGENDADA" && a.confirmacao?.situacao === "OUTRO_DIA" && (
              // O dia pedido entra com a hora que a visita já tinha
              <div className="mt-2"><DiasIndicados dias={diasParaRemarcar(a.confirmacao)} periodo={a.confirmacao.periodo} escolhido={f.dataAgendada.slice(0, 10)}
                onEscolher={(d) => mudar({ dataAgendada: `${d}T${f.dataAgendada.slice(11, 16) || horaPadrao}` })} /></div>
            )}
          </FormField>
        </div>
        <FormField label="Observação da atividade">
          <Textarea value={f.observacao} onChange={(e) => mudar({ observacao: e.target.value.slice(0, OBSERVACAO_MAX) })} rows={3} aria-label="Observação da atividade" />
          <p className="text-right text-xs text-ink-subtle mt-1" data-contador-observacao>{textoContador(f.observacao, OBSERVACAO_MAX)}</p>
        </FormField>
        {iniciada && (
          <div className="grid gap-4 sm:grid-cols-2" data-horarios-atividade>
            <FormField label="Data e hora de início" hint={fora.inicio ? "Ajuste se necessário" : undefined} className={fora.inicio ? FORA_DO_PREVISTO : undefined}>
              <InputDataHora value={f.iniciadaEm} onChange={(v) => mudar({ iniciadaEm: v })} aria-label="Data e hora de início" horaPadrao={horaPadrao} onProblema={problemaDe("inicio")} />
            </FormField>
            {comTermino && (
              <FormField label="Data e hora de conclusão" hint={fora.conclusao ? "Ajuste se necessário" : undefined} className={fora.conclusao ? FORA_DO_PREVISTO : undefined}>
                <InputDataHora value={f.concluidaEm} onChange={(v) => mudar({ concluidaEm: v })} aria-label="Data e hora de conclusão" horaPadrao={horaPadrao} onProblema={problemaDe("conclusao")} />
              </FormField>
            )}
          </div>
        )}
        {/* O que o técnico escreveu ao concluir no app, à vista de quem confere (só leitura: a correção do texto que o
            cliente lê é na Descrição da conclusão, logo abaixo) */}
        {concluida && a.resumo?.trim() && (
          <div data-resumo-do-tecnico>
            <p className="text-sm font-medium text-ink mb-1">Resumo do técnico</p>
            <p className="text-sm text-ink whitespace-pre-wrap break-words rounded-lg border border-surface-border bg-surface-page px-3 py-2">{a.resumo.trim()}</p>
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
            <AvisoTrocaTipo osId={osId} atividadeId={a.id} trocou={f.tipoOsId !== inicialF.tipoOsId} />
          </div>
        </div>
        {/* Parte 7: no pé, como no Field, quando o colaborador abriu a atividade no app pela primeira vez */}
        <p className="flex items-center gap-1.5 text-xs text-ink-muted border-t border-surface-linha pt-3" data-visualizado-em={a.visualizadaEm ? "sim" : "nao"}>
          <Eye className="w-3.5 h-3.5" aria-hidden /> {textoVisualizado(a.visualizadaEm)}
        </p>
      </Cartao>

      <div className="space-y-4">
        <Cartao titulo="Atribuição de equipe" dados="equipe">
          <SeletorExecucao opcoes={opcoesExecucao} tipoOsId={f.tipoOsId} valor={execucao} erro={faltaExecutor} doContrato={doContrato} cartoes conhecidos={conhecidos}
            onChange={(v) => { setExecucao(v); if (temExecutor(v)) { setFaltaExecutor(false); setErro((e) => (ehMsgSemExecutor(e) ? "" : e)); } }} />
        </Cartao>
      </div>
    </div>
    {/* Fixo no pé da janela, como no Field: salvar sem rolar até o fim. As margens descontam as do painel (painel-os: p-4 sm:p-6 e a área segura) para encostar na borda */}
    <div className="sticky bottom-[calc(-1rem-var(--area-segura-baixo))] sm:bottom-[calc(-1.5rem-var(--area-segura-baixo))] z-20 mt-5 -mx-4 sm:-mx-6 -mb-[calc(1rem+var(--area-segura-baixo))] sm:-mb-[calc(1.5rem+var(--area-segura-baixo))] px-4 sm:px-6 pt-3 pb-[calc(0.75rem+var(--area-segura-baixo))] bg-white border-t border-surface-border flex flex-col sm:flex-row sm:items-center gap-3" data-rodape-editar-atividade>
      {erro && (
        <div role="alert" className="flex items-start gap-2 text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2 min-w-0" data-erro-editar-atividade>
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> <span>{erro}</span>
        </div>
      )}
      {erro && erro === falta && <ResponderOQueFalta osId={osId} atividadeId={a.id} novaAba />}
      <Button type="button" className="sm:ml-auto shrink-0" loading={salvando} onClick={salvar} disabled={!podeEditar} data-salvar-atividade>Salvar e continuar</Button>
    </div>
    </div>
  );
}
