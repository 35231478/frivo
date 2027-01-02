"use client";

import { RespostaDaVisita } from "@/components/visitas/selo-confirmacao";
import { useEquipesDoContrato } from "@/components/os/equipe-do-contrato";
import { ABAIXO_DO_CABECALHO } from "@/components/os/ficha/ancora";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { useAgoraNoNavegador } from "@/lib/ui/use-agora";
import { nomeComEspecialidades, textoEspecialidades } from "@/lib/atividade-equipe";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { EncaixarNaVaga, temVaga } from "@/components/os/ficha/encaixar-na-vaga";
import { cn, formatarData, formatarInstante } from "@/lib/utils";
import { ComprovanteDaVisita, temComprovante } from "@/components/os/ficha/comprovante-visita";
import { AtividadeEquipamentos } from "@/components/os/atividade-equipamentos";
import { SeletorExecucao, VALOR_EXECUCAO_VAZIO, corpoExecucao, ehMsgSemExecutor, msgSemExecutor, temExecutor, useExecutorUnico, useOpcoesExecucao, valorExecucaoDaAtividade, type ValorExecucao } from "@/components/os/seletor-execucao";
import { atividadeSemExecutor } from "@/lib/atividade-equipe";
import { conhecidosDaAtividade } from "@/components/os/seletor-tecnicos";
import { Plus, X, Check, ChevronDown, ChevronRight, Wrench, User, Users, Smartphone, Pencil, Trash2, AlertTriangle, Car, Share2, Archive, ArchiveRestore, MoreHorizontal, RotateCcw, Star } from "lucide-react";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { FILTROS_SITUACAO, agendamentoDoCartao, duracaoRealMs, filtrarPorSituacao, observacaoDoCartao, textoDuracao, textoDuracaoEstimada } from "@/lib/os/ficha/geral-field";
import { AvisoTrocaTipo } from "@/components/os/ficha/aviso-troca-tipo";
import { Modal } from "@/components/ui/modal";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { SelectCadastroRapido } from "@/components/ui/select-cadastro-rapido";
import { TIPO_OS } from "@/components/cadastro-rapido/definicoes";
import { InputData } from "@/components/ui/input-data";
import { ConcluirSemEquipamento } from "@/components/os/concluir-sem-equipamento";
import { atividadeEncerrada, chaveDiaCivil, situacaoPrazoAtividade, textoPrazo } from "@/lib/os/prazos";
import { InputDataHora, MSG_HORA_INVALIDA } from "@/components/ui/input-data-hora";
import { useHoraPadraoAgenda } from "@/hooks/use-hora-padrao-agenda";
import { numerarVisitas } from "@/lib/os/visitas";
import { observacaoCurta, ordenarParaPainel } from "@/lib/os/painel-atividades";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { ROTULO_ESTADO_ATIVIDADE, TOM_ESTADO_ATIVIDADE, estadoVisivelDaAtividade } from "@/lib/os/estado-atividade";
import { EVENTO_ATIVIDADE_ARQUIVADA } from "@/components/os/ficha/arquivar-atividades";
import { ExcluirAtividade } from "@/components/os/ficha/excluir-atividade";
import { pausaAberta, resumoTempo } from "@/lib/pausas/regras";
import { TextoPausada } from "@/components/os/texto-pausada";
import { CartaoContinuacao, LinhaDoTempoAtividades, RecadoAtividade, type EscolhaContinuacao } from "@/components/os/continuidade-atividades";
import { PresentesAtividade } from "@/components/os/presentes-atividade";
import { ausentes } from "@/lib/equipes/presentes";
import { visitasAbertasDeInicio } from "@/lib/os/ficha/os-grande";
import { ResponderOQueFalta, faltaResponder } from "@/components/os/ficha/responder-o-que-falta";
import { toast } from "@/components/ui/avisos";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { MenuAcoes } from "@/components/ui/menu-acoes";
import { ReabrirOs } from "@/components/os/reabrir-os";
import { EVENTO_RESUMO_ATUALIZADO } from "@/lib/os/resumo-desatualizado";
import { EVENTO_ATIVIDADE_REABERTA, MSG_USE_REABRIR } from "@/lib/os/reabrir";
import { ModalConcluirComRetorno, buscarOfertaRetorno, textoRetornoCombinado } from "@/components/retornos/concluir-com-retorno";
import type { OfertaRetorno } from "@/lib/retornos/ao-concluir";
import type { ProximaManutencao } from "@/lib/retornos/regras";
import { SemResultado } from "@/components/ui/sem-dado";

/**
 * O estado da atividade: o mesmo rótulo e o mesmo tom em toda a OS (lista, plano de visitas, calendário).
 * O selo mostra o estado VISÍVEL (lib/os/estado-atividade): "Em deslocamento" quando o técnico tocou
 * "A caminho" hoje e ainda não chegou — derivado dos avisos, sem status novo. O seletor de status do
 * escritório continua com os quatro status gravados.
 */
const STATUS_LABELS: Record<string, string> = { AGENDADA: "Agendada", EM_ANDAMENTO: "Em andamento", CONCLUIDA: "Concluída", CANCELADA: "Cancelada" };
const TOM_STATUS: Record<string, TomStatus> = TOM_ESTADO_ATIVIDADE;

/** O máximo de atividades que uma OS comporta pela lista (o plano de visitas tem o limite próprio) */

/** O nome da atividade sem título digitado: a mesma regra da abertura da OS (lib/os/abertura.ts), o tipo ou "Atendimento".
 *  O Field não pede título; o relatório já numera ("Atividade 2 · Atendimento"). */
export function tituloPadraoAtividade(tipoNome?: string | null): string {
  return tipoNome?.trim() || "Atendimento";
}

export const ATIVIDADES_MAX = 20;

/**
 * `onMudou`: avisa a central da OS (cabeçalho/Resumo) que algo mudou — o status automático pode ter andado.
 * `novaNoTopo` + `cabecalho`: no painel, o título vem de fora e o botão "Nova atividade" fica no topo
 * (o formulário abre logo abaixo dele); sem isso, o botão fica no rodapé da lista, como sempre.
 * `antesDaLista`: o que vai entre o cabeçalho e a lista (o plano de visitas da OS em campanha).
 * `depoisDaLista`: o que vem depois da última atividade (no Field, elas começam no alto da coluna).
 */
export function OsAtividades({ osId, atividades: iniciais, clienteId, unidadeId, onMudou, novaNoTopo, cabecalho, antesDaLista, depoisDaLista, atendimento, noCabecalho, abrir, field, onCompartilhar, onEditarAtividade, tipoOsPadrao = "", semNova = false, abrirNova = 0, osCancelada = false }: {
  osId: string; atividades: any[]; clienteId?: string; unidadeId?: string | null; onMudou?: () => void;
  /** OS igual ao Field (parte 7): a atividade nova já vem com o Tipo de OS da OS */
  tipoOsPadrao?: string;
  novaNoTopo?: boolean; cabecalho?: (botaoNova: ReactNode) => ReactNode; antesDaLista?: ReactNode; depoisDaLista?: ReactNode;
  /**
   * Ficha da OS (parte 2): o atendimento da visita (equipamentos, relato, checklist, fotos, adicionais, relatório) no
   * topo do cartão aberto. Com ele, as visitas que já começaram abrem sozinhas e a lista de equipamentos (adicionar,
   * tirar, editar) fica recolhida embaixo, aberta só na visita ainda agendada.
   */
  atendimento?: (a: any) => ReactNode;
  /** Parte 6: o que vai junto dos selos no cabeçalho da visita ("14 de 14 feitos") */
  noCabecalho?: (a: any) => ReactNode;
  /** Parte 6: abrir esta visita (o "Ver na visita" do Precisa de você); `vez` muda a cada pedido */
  abrir?: { id: string; vez: number } | null;
  /**
   * Parte 1 do "igual ao Field": cada atividade vira o cartão do Field (situação, compartilhar, editar, responsável,
   * duração estimada e real, agendamento, observação), todas fechadas; "Ver o atendimento" abre o que era o cartão aberto.
   * Com o filtro "Filtrar por" acima da lista.
   */
  field?: boolean;
  /** O compartilhar do cartão (o relatório da visita) */
  onCompartilhar?: (a: any) => void;
  /** Parte 2: editar abre a página "Editar atividade" (no lugar da Geral), em vez da janela */
  onEditarAtividade?: (a: any) => void;
  /** OS concluída e sem "Reabrir OS": não há atividade nova (tiraria a OS de Concluída) */
  semNova?: boolean;
  /** A OS inteira foi cancelada: as visitas marcadas dela também abriram horário */
  osCancelada?: boolean;
  /** "Agendar visita" da OS sem atividade: abre o formulário da nova; o número muda a cada pedido (0 = nenhum) */
  abrirNova?: number;
}) {
  const [atividades, setAtividades] = useState(iniciais);
  // A página releu (o técnico iniciou, outra pessoa mudou): o cartão acompanha, sem fechar o que está aberto
  useEffect(() => { setAtividades(iniciais); }, [iniciais]);
  // Agenda (anotação do Edione, 07/12): o dia escolhido já traz a hora padrão da empresa
  const horaPadrao = useHoraPadraoAgenda();
  // Com o atendimento, as visitas que começaram abrem sozinhas; na OS grande, as concluídas vêm recolhidas (parte 6)
  const [expandido, setExpandido] = useState<Set<string>>(() => new Set(atendimento && !field ? visitasAbertasDeInicio(iniciais) : []));
  useEffect(() => {
    if (abrir) setExpandido((s) => (s.has(abrir.id) ? s : new Set(s).add(abrir.id)));
  }, [abrir]);
  const [mostraForm, setMostraForm] = useState(false);
  useEffect(() => { if (abrirNova && !semNova) setMostraForm(true); }, [abrirNova, semNova]);
  const [filtro, setFiltro] = useState("");
  // Os tipos que as atividades já trazem; a lista toda chega quando uma das janelas abre (o nome escolhido não espera por ela)
  const [tiposOs, setTiposOs] = useState<any[]>(() => [...new Map(iniciais.filter((a: any) => a.tipoOs).map((a: any) => [a.tipoOs.id, { ativo: true, ...a.tipoOs }])).values()]);
  const [salvando, setSalvando] = useState(false);
  const [erroStatus, setErroStatus] = useState("");
  /** A atividade que não concluiu por falta de resposta: o aviso leva à tela em que se responde */
  const [faltaNa, setFaltaNa] = useState<string | null>(null);
  /** Atividade que a trava de equipamento barrou (oferece "concluir sem equipamento — justificar") */
  const [travadaSemEquip, setTravadaSemEquip] = useState<string | null>(null);
  /** RP2: a atividade que pergunta a próxima manutenção antes de concluir */
  const [concluirComRetorno, setConcluirComRetorno] = useState<{ atividadeId: string; oferta: OfertaRetorno } | null>(null);
  const [concluindoRetorno, setConcluindoRetorno] = useState(false);
  const [form, setForm] = useState({ titulo: "", tipoOsId: tipoOsPadrao, dataAgendada: "", prazo: "", duracaoMin: "", observacao: "" });
  // Quem executa (equipe e/ou colaboradores; responsável = tecnicoId) + veículo da atividade
  const [tecnicosNova, setTecnicosNova] = useState<ValorExecucao>(VALOR_EXECUCAO_VAZIO);
  const [tecnicosEdicao, setTecnicosEdicao] = useState<ValorExecucao>(VALOR_EXECUCAO_VAZIO);
  const [faltaExecutor, setFaltaExecutor] = useState(false);
  const [erroForm, setErroForm] = useState("");
  // A26: a continuação (a anterior e os pendentes marcados) e os equipamentos já atendidos que a nova levaria de novo
  const [continuacao, setContinuacao] = useState<EscolhaContinuacao>({ atividadeAnteriorId: null, equipamentoIds: [] });
  const [conflitosNova, setConflitosNova] = useState<string[]>([]);
  const { pode } = usePermissoes();
  // OS em campanha: as atividades que são visitas mostram "Visita N de M"
  const visitas = numerarVisitas(atividades.filter((a: any) => a.planoVisitasId));
  const podeEditar = pode("ordens", "editar");
  const podeExcluir = pode("ordens", "excluir");
  // REABRIR OS (19/12): a atividade concluída volta só pelo "Reabrir" (motivo; lib/os/reabrir.ts)
  const podeReabrir = pode("ordens", "reabrir");
  const [reabrindo, setReabrindo] = useState<string | null>(null);
  const podeStatus = podeEditar || pode("ordens", "concluir");
  // Editar / excluir atividade
  const [editando, setEditando] = useState<any | null>(null);
  // Colaboradores, equipes, veículos e tipos de OS são das duas janelas: a OS aberta para consulta não os baixa
  const [usouJanela, setUsouJanela] = useState(false);
  if ((mostraForm || editando) && !usouJanela) setUsouJanela(true);
  const opcoesExecucao = useOpcoesExecucao(usouJanela);
  const [formEdicao, setFormEdicao] = useState({ titulo: "", tipoOsId: "", dataAgendada: "", prazo: "", duracaoMin: "", observacao: "" });
  const doContrato = useEquipesDoContrato(editando || mostraForm ? osId : null, "osId");
  useExecutorUnico(!!editando, opcoesExecucao, formEdicao.tipoOsId, tecnicosEdicao, setTecnicosEdicao);
  useExecutorUnico(mostraForm, opcoesExecucao, form.tipoOsId, tecnicosNova, setTecnicosNova);
  const [excluindo, setExcluindo] = useState<any | null>(null);
  const [processando, setProcessando] = useState(false);
  const [erroModal, setErroModal] = useState("");
  // Data escolhida sem hora válida (nova atividade / edição): não salva enquanto não corrigir
  const [horaRuimNova, setHoraRuimNova] = useState<string | null>(null);
  const [horaRuimEdicao, setHoraRuimEdicao] = useState<string | null>(null);
  // A ordem do painel: pela data agendada (o "dia da OS" de relance), sem data no fim, canceladas por último
  const lista = ordenarParaPainel(atividades);
  const podeCriar = podeEditar && !semNova && atividades.length < ATIVIDADES_MAX;

  function abrirEdicao(a: any) {
    setErroModal("");
    const form = {
      titulo: a.titulo ?? "", tipoOsId: a.tipoOs?.id ?? a.tipoOsId ?? "",
      dataAgendada: a.dataAgendada ? new Date(a.dataAgendada).toISOString() : "", prazo: a.prazo ? chaveDiaCivil(a.prazo) : "", duracaoMin: a.duracaoMin ? String(a.duracaoMin) : "", observacao: a.observacao ?? "",
    };
    setFormEdicao(form);
    setTecnicosEdicao(valorExecucaoDaAtividade(a));
    inicialEdicao.current = { form, execucao: JSON.stringify(corpoExecucao(valorExecucaoDaAtividade(a))) };
    setFaltaExecutor(false);
    setEditando(a);
  }

  // VO-40: o que o modal abriu, para mandar só o que mudou (a troca de equipe ou de data feita por outra pessoa
  // enquanto o modal estava aberto não é desfeita). A equipe vai também quando o tipo de OS muda.
  const inicialEdicao = useRef<{ form: typeof formEdicao; execucao: string } | null>(null);
  function corpoDaEdicao(): Record<string, unknown> {
    const ini = inicialEdicao.current;
    const mudou = (k: keyof typeof formEdicao) => !ini || formEdicao[k] !== ini.form[k];
    const corpo: Record<string, unknown> = {};
    if (mudou("titulo")) corpo.titulo = formEdicao.titulo.trim();
    if (mudou("tipoOsId")) corpo.tipoOsId = formEdicao.tipoOsId;
    const exec = corpoExecucao(tecnicosEdicao);
    if (mudou("tipoOsId") || JSON.stringify(exec) !== ini?.execucao) Object.assign(corpo, exec);
    if (mudou("dataAgendada")) corpo.dataAgendada = formEdicao.dataAgendada; // instante (ISO) — hora de Brasília escolhida na tela
    if (mudou("prazo")) corpo.prazo = formEdicao.prazo;
    if (mudou("duracaoMin")) corpo.duracaoMin = formEdicao.duracaoMin ? Number(formEdicao.duracaoMin) : null;
    if (mudou("observacao")) corpo.observacao = formEdicao.observacao;
    return corpo;
  }

  async function salvarEdicao() {
    if (!editando) return;
    if (!formEdicao.titulo.trim()) { setErroModal("Informe o título."); return; }
    if (!temExecutor(tecnicosEdicao)) { setFaltaExecutor(true); setErroModal(msgSemExecutor(tecnicosEdicao)); return; }
    if (horaRuimEdicao) { setErroModal(horaRuimEdicao); return; }
    setProcessando(true); setErroModal("");
    try {
      const res = await fetch(`/api/ordens/${osId}/atividades/${editando.id}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpoDaEdicao()),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErroModal(data.erro ?? "Não foi possível salvar. Tente de novo."); return; }
      setAtividades((p) => p.map((x) => (x.id === editando.id ? { ...x, ...data } : x)));
      setEditando(null);
      onMudou?.();
    } catch { setErroModal("Sem conexão. Tente de novo."); } finally { setProcessando(false); }
  }

  useEffect(() => {
    if (!usouJanela) return;
    fetch("/api/tipos-os").then((r) => r.json()).then(setTiposOs).catch(() => {});
  }, [usouJanela]);

  // Parte 6: "Arquivar atividades" do Mais opções arquiva várias de uma vez; a lista acompanha sem recarregar
  useEffect(() => {
    const ouvir = (e: Event) => {
      const d = (e as CustomEvent<{ osId: string; id: string; arquivadaEm: string | null }>).detail;
      if (d?.osId === osId) setAtividades((p) => p.map((x) => (x.id === d.id ? { ...x, arquivadaEm: d.arquivadaEm } : x)));
    };
    window.addEventListener(EVENTO_ATIVIDADE_ARQUIVADA, ouvir);
    return () => window.removeEventListener(EVENTO_ATIVIDADE_ARQUIVADA, ouvir);
  }, [osId]);

  // Reaberta (por aqui ou pelo "Mais opções" da OS) ou com o resumo atualizado: a lista acompanha sem recarregar
  useEffect(() => {
    const ouvir = (e: Event) => {
      const d = (e as CustomEvent<{ osId: string; atividade: { id: string } }>).detail;
      if (d?.osId === osId && d.atividade) setAtividades((p) => p.map((x) => (x.id === d.atividade.id ? { ...x, ...d.atividade } : x)));
    };
    const eventos = [EVENTO_ATIVIDADE_REABERTA, EVENTO_RESUMO_ATUALIZADO];
    eventos.forEach((e) => window.addEventListener(e, ouvir));
    return () => eventos.forEach((e) => window.removeEventListener(e, ouvir));
  }, [osId]);

  /** Parte 2: arquivar tira o cartão da lista (o filtro "Arquivadas" mostra e desarquiva); nada mais muda */
  async function arquivar(a: any, sim: boolean) {
    try {
      const res = await fetch(`/api/ordens/${osId}/atividades/${a.id}/arquivar`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ arquivar: sim }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast(data.erro ?? "Não foi possível arquivar. Tente de novo.", "erro"); return; }
      setAtividades((p) => p.map((x) => (x.id === a.id ? { ...x, arquivadaEm: data.arquivadaEm ?? null } : x)));
      toast(sim ? "Atividade arquivada. Veja em Filtrar por: Arquivadas." : "Atividade de volta na lista.");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); }
  }

  function toggleExpand(id: string) {
    setExpandido((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  async function criarAtividade(refazer: string[] = []) {
    setErroForm(""); setConflitosNova([]);
    if (!temExecutor(tecnicosNova)) { setFaltaExecutor(true); setErroForm(msgSemExecutor(tecnicosNova)); return; }
    if (horaRuimNova) { setErroForm(horaRuimNova); return; }
    setSalvando(true);
    try {
      const res = await fetch(`/api/ordens/${osId}/atividades`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // Como no Field, o título não é pedido: em branco, vale o nome do tipo ou "Atendimento" (como na abertura da OS)
          ...form, titulo: form.titulo.trim() || tituloPadraoAtividade(nomeDoTipoNova), ...corpoExecucao(tecnicosNova), duracaoMin: form.duracaoMin ? Number(form.duracaoMin) : undefined,
          ...(continuacao.atividadeAnteriorId && { atividadeAnteriorId: continuacao.atividadeAnteriorId }),
          ...(continuacao.equipamentoIds.length && { equipamentoIds: continuacao.equipamentoIds }),
          ...(refazer.length && { refazer }),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErroForm(d.erro ?? "Não foi possível adicionar a atividade. Tente de novo.");
        if (res.status === 409 && Array.isArray(d.conflitos)) setConflitosNova(d.conflitos.map((c: { equipamentoId: string }) => c.equipamentoId));
        return;
      }
      setAtividades((p) => [...p, d]);
      setForm({ titulo: "", tipoOsId: tipoOsPadrao, dataAgendada: "", prazo: "", duracaoMin: "", observacao: "" });
      setTecnicosNova(VALOR_EXECUCAO_VAZIO);
      setFaltaExecutor(false);
      setMostraForm(false);
      onMudou?.();
    } catch { setErroForm("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  async function alterarStatusAtividade(atividadeId: string, novoStatus: string, proximaManutencao?: ProximaManutencao | null) {
    setErroStatus(""); setTravadaSemEquip(null); setFaltaNa(null);
    // RP2: concluir a última atividade em aberto pergunta a próxima manutenção (o servidor decide se pergunta)
    if (novoStatus === "CONCLUIDA" && proximaManutencao === undefined) {
      const oferta = await buscarOfertaRetorno(osId, atividadeId);
      if (oferta) { setConcluirComRetorno({ atividadeId, oferta }); return; }
    }
    setConcluindoRetorno(true);
    let res: Response;
    try {
      // A situação que estava na tela vai junto: o técnico iniciou ou concluiu nesse meio-tempo, a pessoa vê e decide
      const naTela = atividades.find((a) => a.id === atividadeId)?.status;
      res = await gravarConferindoMudanca(`/api/ordens/${osId}/atividades/${atividadeId}`, {
        status: novoStatus, ...(naTela && { antes: { status: naTela } }), ...(proximaManutencao && { proximaManutencao }),
      });
    } catch {
      setErroStatus("Sem conexão: a situação não mudou. Tente de novo.");
      return;
    } finally { setConcluindoRetorno(false); setConcluirComRetorno(null); }
    if (res.ok) {
      const { retornoProgramado, ...atualizada } = await res.json();
      const aviso = textoRetornoCombinado({ retornoProgramado });
      if (aviso) toast(aviso.texto, aviso.tipo === "erro" ? "erro" : undefined);
      setAtividades((p) => p.map((a) => (a.id === atividadeId ? atualizada : a)));
      onMudou?.();
    } else {
      const e = await res.json().catch(() => ({}));
      // Desistiu diante da mudança da outra pessoa: a tela relê e mostra a situação de agora
      if (e?.mudou) onMudou?.();
      setErroStatus(e?.erro ?? "Não foi possível mudar a situação da atividade. Tente de novo.");
      if (e?.semEquipamento) setTravadaSemEquip(atividadeId);
      if (faltaResponder(e)) setFaltaNa(atividadeId);
    }
  }

  const nomeDoTipoNova = tiposOs.find((t) => t.id === form.tipoOsId)?.nome ?? null;
  const formularioNova = mostraForm && (
    <div className="border border-frivo-200 bg-frivo-50/30 rounded-lg p-4 space-y-4" data-form-nova-atividade>
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-frivo-800">Nova atividade</h4>
        <button type="button" onClick={() => setMostraForm(false)} aria-label="Fechar" className="text-ink-muted hover:text-ink"><X className="w-4 h-4" /></button>
      </div>
      {/* A26: a anterior (o resumo e o recado) e os equipamentos pendentes, já marcados */}
      {atividades.length > 0 && <CartaoContinuacao osId={osId} onEscolha={setContinuacao} />}
      <FormField label="Título">
        <Input value={form.titulo} onChange={(e) => setForm((f) => ({ ...f, titulo: e.target.value }))} placeholder={tituloPadraoAtividade(nomeDoTipoNova)} data-titulo-nova-atividade />
      </FormField>
      <FormField label="Tipo de OS">
        {/* UX-8 (Y3): tipo novo nasce aqui mesmo, sem abandonar a atividade */}
        <SelectCadastroRapido
          value={form.tipoOsId} onChange={(v) => setForm((f) => ({ ...f, tipoOsId: v }))}
          opcoes={tiposOs.filter((t) => t.ativo).map((t) => ({ value: t.id, label: t.nome }))}
          entidade={TIPO_OS.entidade} placeholder="Selecione"
          campos={TIPO_OS.campos} campoBusca="nome" permissao={TIPO_OS.permissao} linkCadastroCompleto={TIPO_OS.link}
          criar={async (v) => {
            const t = await TIPO_OS.criar(v);
            setTiposOs((l: any[]) => [...l, { id: t.id, nome: t.nome, ativo: true }]);
            return { value: t.id, label: t.nome };
          }}
          edicao={TIPO_OS.edicao(tiposOs, (t) => setTiposOs((l: any[]) => l.map((x) => (x.id === t.id ? { ...x, ...t } : x))))}
        />
      </FormField>
      <FormField label="Quem executa" required>
        <SeletorExecucao opcoes={opcoesExecucao} doContrato={doContrato} tipoOsId={form.tipoOsId} valor={tecnicosNova} onChange={(v) => { setTecnicosNova(v); if (temExecutor(v)) setErroForm((e) => (ehMsgSemExecutor(e) ? "" : e)); }} erro={faltaExecutor} />
      </FormField>
      <FormGrid>
        <FormField label="Data/hora do agendamento">
          <InputDataHora value={form.dataAgendada} onChange={(iso) => setForm((f) => ({ ...f, dataAgendada: iso }))} aria-label="Data/hora do agendamento" horaPadrao={horaPadrao}
            onProblema={(p) => { setHoraRuimNova(p); if (!p) setErroForm((e) => (e === MSG_HORA_INVALIDA ? "" : e)); }} />
        </FormField>
        <FormField label="Prazo da atividade" hint="Até quando deve estar pronta">
          <InputData value={form.prazo} onChange={(iso) => setForm((f) => ({ ...f, prazo: iso }))} aria-label="Prazo da atividade" />
        </FormField>
        <FormField label="Duração estimada (min)">
          <Input type="number" value={form.duracaoMin} onChange={(e) => setForm((f) => ({ ...f, duracaoMin: e.target.value }))} placeholder="120" />
        </FormField>
      </FormGrid>
      <FormField label="Observação" dica="Aparece no relatório que o cliente recebe.">
        <Textarea value={form.observacao} onChange={(e) => setForm((f) => ({ ...f, observacao: e.target.value }))} rows={2} />
      </FormField>
      {erroForm && <ErroModal texto={erroForm} />}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={() => setMostraForm(false)}>Cancelar</Button>
        {conflitosNova.length > 0 && (
          <Button type="button" variant="secondary" loading={salvando} onClick={() => criarAtividade(conflitosNova)} data-atender-de-novo-nova>Atender de novo (refazer)</Button>
        )}
        <Button type="button" loading={salvando} onClick={() => criarAtividade()}><Check className="w-4 h-4" /> Adicionar</Button>
      </div>
    </div>
  );
  const botaoNova = podeCriar && !mostraForm && (
    novaNoTopo
      ? <Button type="button" variant={field ? "primary" : "secondary"} size="sm" onClick={() => setMostraForm(true)} data-nova-atividade className="shrink-0"><Plus className="w-4 h-4" /> Nova atividade</Button>
      : <Button type="button" variant="secondary" onClick={() => setMostraForm(true)} data-nova-atividade className="w-full justify-center border-dashed"><Plus className="w-4 h-4" /> Nova atividade</Button>
  );

  /** O que a atividade aberta mostra (o atendimento, quem estava, o recado, o status, editar, excluir, Executar, os equipamentos) */
  const detalhe = (a: any) => (
    <div className="border-t border-surface-linha p-3 space-y-3 bg-surface-page">
      {/* No cartão do Field, quem executa por inteiro (equipe, colaboradores, veículo, especialidades) fica aqui dentro */}
      {field && (
        <div className="text-xs text-ink-muted space-y-0.5" data-execucao-atividade>
          <div className="flex items-center flex-wrap gap-x-3 gap-y-0.5">
            <TecnicosAtividade a={a} />
            {a.veiculo && <span className="flex items-center gap-1 shrink-0" data-veiculo-atividade><Car className="w-3 h-3" />{a.veiculo.placa}</span>}
          </div>
          <EspecialidadesAtividade a={a} />
        </div>
      )}
      {atendimento?.(a)}
      {a.observacao && <p className="text-sm text-ink-muted">{a.observacao}</p>}
      {/* A9: quem estava (o que o app informou) e as horas de cada um; o escritório corrige */}
      {a.status !== "CANCELADA" && <PresentesAtividade osId={osId} atividadeId={a.id} podeEditar={podeEditar} />}
      {a.resumo && (
        <div>
          <p className="text-xs font-semibold text-ink-muted mb-1">Resumo do técnico:</p>
          <pre className="text-sm text-ink whitespace-pre-wrap bg-white rounded-lg p-3 border border-surface-linha font-sans">{a.resumo}</pre>
        </div>
      )}
      {/* A26: o recado que esta atividade deixa para a próxima equipe (interno) */}
      <RecadoAtividade osId={osId} atividade={a} podeEditar={podeEditar}
        onSalvo={(r) => setAtividades((p) => p.map((x) => (x.id === a.id ? { ...x, ...r } : x)))} />
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1">
          {podeStatus && (
            <Select value={a.status} onChange={(e) => alterarStatusAtividade(a.id, e.target.value)} className="text-xs w-auto py-1.5"
              disabled={a.status === "CONCLUIDA"} title={a.status === "CONCLUIDA" ? MSG_USE_REABRIR : undefined} data-status-atividade-select={a.id}>
              {Object.entries(STATUS_LABELS).map(([v, l]) => (<option key={v} value={v}>{l}</option>))}
            </Select>
          )}
          {podeReabrir && a.status === "CONCLUIDA" && (
            <Button type="button" size="sm" variant="secondary" onClick={() => setReabrindo(a.id)} data-reabrir-atividade-detalhe={a.id}>
              <RotateCcw className="w-3.5 h-3.5" aria-hidden /> Reabrir
            </Button>
          )}
          {podeEditar && (
            <button type="button" onClick={() => (onEditarAtividade ? onEditarAtividade(a) : abrirEdicao(a))} title="Editar atividade"
              className="p-2 rounded-md text-ink-muted hover:text-acento hover:bg-white">
              <Pencil className="w-4 h-4" />
            </button>
          )}
          {podeExcluir && (
            <button type="button" onClick={() => setExcluindo(a)} title="Excluir atividade"
              className="p-2 rounded-md text-ink-muted hover:text-atrasado hover:bg-atrasado-claro">
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
        <Link href={`/ordens/${osId}/atividades/${a.id}/executar`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-acento hover:text-acento-hover bg-frivo-50 hover:bg-frivo-100 px-2.5 py-1.5 rounded-lg">
          <Smartphone className="w-3.5 h-3.5" /> Executar
        </Link>
      </div>

      {atendimento ? (
        <details className="border-t border-surface-linha pt-3 group" open={a.status === "AGENDADA"} data-lista-equipamentos-visita>
          <summary className="cursor-pointer text-xs font-medium text-ink-muted hover:text-ink select-none">Lista de equipamentos da visita (adicionar, tirar, editar)</summary>
          <div className="pt-3">
            <AtividadeEquipamentos osId={osId} atividadeId={a.id} clienteId={clienteId} unidadeId={unidadeId} />
          </div>
        </details>
      ) : (
      <div className="border-t border-surface-linha pt-3">
        <AtividadeEquipamentos
          osId={osId}
          atividadeId={a.id}
          clienteId={clienteId}
          unidadeId={unidadeId}
        />
      </div>
      )}
    </div>
  );

  return (
    <div className={cn(cabecalho ? "" : "space-y-3")} data-lista-atividades>
      {cabecalho?.(botaoNova)}
      <div className={cn("space-y-3", cabecalho && "p-4")}>
      {novaNoTopo && formularioNova}
      {antesDaLista}
      {field && atividades.length > 0 && (
        <label className="flex items-center gap-2 text-sm text-ink-muted" data-filtro-atividades>
          <span className="shrink-0">Filtrar por:</span>
          <Select value={filtro} onChange={(e) => setFiltro(e.target.value)} className="text-sm py-1.5" aria-label="Filtrar por situação">
            {FILTROS_SITUACAO.map((f) => (<option key={f.valor} value={f.valor}>{f.rotulo}</option>))}
          </Select>
        </label>
      )}
      {field && filtro && filtrarPorSituacao(lista, filtro).length === 0 && (
        <SemResultado compacto frase="Nenhuma atividade nesta situação." onLimpar={() => setFiltro("")} data-filtro-vazio />
      )}
      {/* A26: as atividades na ordem em que aconteceram (2 ou mais) */}
      {!field && <LinhaDoTempoAtividades atividades={atividades} />}
      {erroStatus && (
        <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2 space-y-2" data-erro-status-atividade>
          <p className="flex items-start gap-2"><X className="w-4 h-4 shrink-0 mt-0.5" /> {erroStatus}</p>
          {faltaNa && <ResponderOQueFalta osId={osId} atividadeId={faltaNa} />}
          {travadaSemEquip && (
            <ConcluirSemEquipamento osId={osId} atividadeId={travadaSemEquip}
              onConcluido={() => {
                setAtividades((p) => p.map((a) => (a.id === travadaSemEquip ? { ...a, status: "CONCLUIDA" } : a)));
                setErroStatus(""); setTravadaSemEquip(null);
                onMudou?.();
              }} />
          )}
        </div>
      )}
      {atividades.length === 0 && !mostraForm && (
        <div data-os-sem-executor className="flex items-start gap-2 text-sm text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Esta OS ainda não tem <strong>quem execute</strong>. {podeEditar ? "Adicione uma atividade escolhendo a equipe ou os colaboradores." : "Peça a quem pode editar a OS para definir a equipe ou os colaboradores."}</span>
        </div>
      )}

      {(field ? filtrarPorSituacao(lista, filtro) : lista).map((a) => {
        const aberto = expandido.has(a.id);
        const obs = observacaoCurta(a.observacao);
        const estado = estadoVisivelDaAtividade(a);
        if (field) return <CartaoField key={a.id} a={a} estado={estado} aberto={aberto} onAbrir={() => toggleExpand(a.id)} visita={visitas.get(a.id)}
          comprovante={temComprovante(a) && <ComprovanteDaVisita osId={osId} atividadeId={a.id} />}
          onEditar={podeEditar ? () => (onEditarAtividade ? onEditarAtividade(a) : abrirEdicao(a)) : undefined} onCompartilhar={onCompartilhar}
          onArquivar={podeEditar ? () => arquivar(a, !a.arquivadaEm) : undefined} noRodape={noCabecalho?.(a)}
          onReabrir={podeReabrir && a.status === "CONCLUIDA" ? () => setReabrindo(a.id) : undefined}>
          {/* Cancelou em cima da hora: o horário que abriu, com quem encaixar */}
          {podeEditar && (a.status === "CANCELADA" || osCancelada) && temVaga(a) && <div className="px-3 pb-3 sm:px-4"><EncaixarNaVaga atividadeId={a.id} /></div>}
          {aberto && detalhe(a)}
        </CartaoField>;
        return (
          <div key={a.id} className={cn("border border-surface-border rounded-lg overflow-hidden", ABAIXO_DO_CABECALHO)} data-atividade={a.id} data-status-atividade={a.status} data-estado-atividade={estado}>
            <button type="button" onClick={() => toggleExpand(a.id)} data-abrir-atividade={a.id} aria-expanded={aberto}
              className="flex items-center justify-between w-full p-3 text-left hover:bg-surface-page transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                <Wrench className={cn("w-4 h-4 text-ink-muted shrink-0", atendimento && "hidden sm:block")} />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium text-ink">{a.titulo}</span>
                    {a.tipoOs && <span className="inline-flex items-center gap-1 text-[10px] font-medium text-ink-muted bg-surface-page border border-surface-border px-1.5 py-0.5 rounded-full"><span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: a.tipoOs.cor }} aria-hidden />{a.tipoOs.nome}</span>}
                    {/* D1: pausada pelo técnico — o motivo e há quanto tempo, no lugar do "Em andamento" */}
                    {(() => {
                      const p = a.status === "EM_ANDAMENTO" ? pausaAberta<{ motivo: string; inicio: string; fim: string | null; impedimento: boolean }>(a.pausas ?? []) : null;
                      return p
                        ? <StatusPill tom={p.impedimento ? "atrasado" : "atencao"} tamanho="sm" data-selo-atividade="PAUSADA" data-pausa-atividade={p.impedimento ? "impedimento" : "intervalo"}><TextoPausada pausa={p} /></StatusPill>
                        : <StatusPill tom={TOM_STATUS[estado] ?? "previsto"} tamanho="sm" data-selo-atividade={estado}>{ROTULO_ESTADO_ATIVIDADE[estado] ?? STATUS_LABELS[a.status]}</StatusPill>;
                    })()}
                    {/* D1: o tempo de execução sem as pausas (só o escritório vê) */}
                    {a.iniciadaEm && (a.pausas?.length ?? 0) > 0 && (
                      <span className="text-[10px] font-medium text-ink-muted" data-tempo-execucao>
                        {resumoTempo(a.iniciadaEm, a.concluidaEm ? a.concluidaEm : new Date().toISOString(), a.pausas)}
                      </span>
                    )}
                    {visitas.get(a.id) && (
                      <span data-chip-visita className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-surface-page border border-surface-border text-ink-muted">
                        Visita {visitas.get(a.id)!.numero} de {visitas.get(a.id)!.total}
                      </span>
                    )}
                    <ChipPrazo a={a} />
                    {noCabecalho?.(a)}
                    {a.resumo && <span data-resumo-do-tecnico className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-acento-claro text-acento">Resumo do técnico</span>}
                  </div>
                  <div className="flex items-center flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-muted mt-0.5">
                    <TecnicosAtividade a={a} />
                    {a.veiculo && <span className="flex items-center gap-1 shrink-0" data-veiculo-atividade><Car className="w-3 h-3" />{a.veiculo.placa}</span>}
                    {a.dataAgendada && (
                      // Anotações 01/12 (E): a visita só com o dia (cronograma do PMOC, obra) não mostra o meio-dia gravado
                      <span className="whitespace-nowrap" data-agendada-atividade>{a.semHorario ? `${formatarData(a.dataAgendada)} · sem horário` : formatarInstante(a.dataAgendada, "dd/MM/yyyy 'às' HH:mm")}</span>
                    )}
                    {a.duracaoMin && <span className="whitespace-nowrap">{a.duracaoMin} min</span>}
                  </div>
                  {a.confirmacao && <div className="mt-1"><RespostaDaVisita c={a.confirmacao} /></div>}
                  {/* Parte 6 (celular): na visita recolhida, as especialidades só na tela larga; abrindo, aparecem */}
                  <EspecialidadesAtividade a={a} className={atendimento && !aberto ? "hidden sm:block" : undefined} />
                  {/* A observação em uma linha curta (a inteira aparece ao abrir) */}
                  {obs && !aberto && <p className="text-xs text-ink-muted truncate mt-0.5" data-observacao-curta title={a.observacao}>{obs}</p>}
                </div>
              </div>
              {aberto ? <ChevronDown className="w-4 h-4 text-ink-muted" /> : <ChevronRight className="w-4 h-4 text-ink-muted" />}
            </button>

            {aberto && detalhe(a)}
          </div>
        );
      })}

      {field && <LinhaDoTempoAtividades atividades={atividades} />}
      {depoisDaLista}
      {!novaNoTopo && formularioNova}
      {!novaNoTopo && botaoNova}

      </div>

      {/* ── Editar atividade ── */}
      <Modal aberto={!!editando} onFechar={() => setEditando(null)} titulo="Editar atividade">
        <div className="space-y-4">
          <FormField label="Título" required>
            <Input value={formEdicao.titulo} onChange={(e) => setFormEdicao((f) => ({ ...f, titulo: e.target.value }))} />
          </FormField>
          <FormGrid>
            <FormField label="Tipo de OS">
              <SelectCadastroRapido
                value={formEdicao.tipoOsId} onChange={(v) => setFormEdicao((f) => ({ ...f, tipoOsId: v }))}
                opcoes={tiposOs.filter((t) => t.ativo || t.id === formEdicao.tipoOsId).map((t) => ({ value: t.id, label: t.nome }))}
                entidade={TIPO_OS.entidade} placeholder="Sem tipo"
                campos={TIPO_OS.campos} campoBusca="nome" permissao={TIPO_OS.permissao} linkCadastroCompleto={TIPO_OS.link}
                criar={async (v) => {
                  const t = await TIPO_OS.criar(v);
                  setTiposOs((l: any[]) => [...l, { id: t.id, nome: t.nome, ativo: true }]);
                  return { value: t.id, label: t.nome };
                }}
                edicao={TIPO_OS.edicao(tiposOs, (t) => setTiposOs((l: any[]) => l.map((x) => (x.id === t.id ? { ...x, ...t } : x))))}
              />
            </FormField>
          </FormGrid>
          {editando && <AvisoTrocaTipo osId={osId} atividadeId={editando.id} trocou={formEdicao.tipoOsId !== (editando.tipoOs?.id ?? editando.tipoOsId ?? "")} />}
          {atividadeSemExecutor(editando) && (
            <p data-aviso-sem-executor className="flex items-start gap-1.5 text-xs text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-2.5 py-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> Atividade antiga sem executor: para salvar, escolha a equipe ou os colaboradores.
            </p>
          )}
          <FormField label="Quem executa" required>
            <SeletorExecucao opcoes={opcoesExecucao} doContrato={doContrato} tipoOsId={formEdicao.tipoOsId} conhecidos={conhecidosDaAtividade(editando)} valor={tecnicosEdicao} onChange={(v) => { setTecnicosEdicao(v); if (temExecutor(v)) setErroModal((e) => (ehMsgSemExecutor(e) ? "" : e)); }} erro={faltaExecutor} />
          </FormField>
          <FormGrid>
            <FormField label="Data/hora do agendamento">
              <InputDataHora value={formEdicao.dataAgendada} onChange={(iso) => setFormEdicao((f) => ({ ...f, dataAgendada: iso }))} aria-label="Data/hora do agendamento" horaPadrao={horaPadrao}
                onProblema={(p) => { setHoraRuimEdicao(p); if (!p) setErroModal((e) => (e === MSG_HORA_INVALIDA ? "" : e)); }} />
            </FormField>
            <FormField label="Prazo da atividade" hint="Até quando deve estar pronta">
              <InputData value={formEdicao.prazo} onChange={(iso) => setFormEdicao((f) => ({ ...f, prazo: iso }))} aria-label="Prazo da atividade" />
            </FormField>
            <FormField label="Duração estimada (min)">
              <Input type="number" value={formEdicao.duracaoMin} onChange={(e) => setFormEdicao((f) => ({ ...f, duracaoMin: e.target.value }))} />
            </FormField>
          </FormGrid>
          <FormField label="Observação" dica="Aparece no relatório que o cliente recebe.">
            <Textarea value={formEdicao.observacao} onChange={(e) => setFormEdicao((f) => ({ ...f, observacao: e.target.value }))} rows={2} />
          </FormField>
          {erroModal && <ErroModal texto={erroModal} />}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEditando(null)}>Cancelar</Button>
            <Button type="button" loading={processando} onClick={salvarEdicao}><Check className="w-4 h-4" /> Salvar</Button>
          </div>
        </div>
      </Modal>

      {/* ── Excluir atividade: a janela diz antes o que ela já tem e oferece cancelar ── */}
      {excluindo && (
        <ExcluirAtividade osId={osId} atividade={excluindo} podeCancelar={podeStatus} onFechar={() => setExcluindo(null)}
          onExcluida={() => { setAtividades((p) => p.filter((x) => x.id !== excluindo.id)); setExcluindo(null); onMudou?.(); }}
          onCancelada={(d) => { setAtividades((p) => p.map((x) => (x.id === excluindo.id ? { ...x, ...d } : x))); setExcluindo(null); onMudou?.(); }} />
      )}

      {/* RP2: concluir a última atividade em aberto com a próxima manutenção (opcional) */}
      {concluirComRetorno && (
        <ModalConcluirComRetorno oferta={concluirComRetorno.oferta} concluindo={concluindoRetorno}
          onVoltar={() => setConcluirComRetorno(null)}
          onConcluir={(p) => void alterarStatusAtividade(concluirComRetorno.atividadeId, "CONCLUIDA", p)} />
      )}
      {/* REABRIR OS: a janela do motivo (a lista acompanha pelo aviso EVENTO_ATIVIDADE_REABERTA) */}
      <ReabrirOs osId={osId} atividadeId={reabrindo} aberto={!!reabrindo} onFechar={() => setReabrindo(null)} onReaberto={() => onMudou?.()} />
    </div>
  );
}

/**
 * "Equipe Alfa · João (resp.), Maria, Pedro" — responsável primeiro. A9: várias equipes ("Alfa + Beta") e quem não
 * estava (informado pelo app) riscado.
 */
function TecnicosAtividade({ a }: { a: any }) {
  // o responsável também listado na equipe aparece uma vez só
  const pessoas: { id: string; nome: string }[] = [...new Map([a.tecnico, ...(a.tecnicosEquipe ?? []).map((t: any) => t.tecnico)]
    .filter((t: any) => t?.nome).map((t: any) => [t.id ?? t.nome, t])).values()];
  const nomes = pessoas.map((p) => p.nome);
  const fora = new Set(ausentes({
    tecnicoId: a.tecnico?.id ?? null,
    tecnicosEquipe: (a.tecnicosEquipe ?? []).filter((t: any) => t.tecnico?.id).map((t: any) => ({ tecnicoId: t.tecnico.id })),
    presentesEm: a.presentesEm, presentes: a.presentes,
  }));
  const equipes: { id: string; nome: string; cor: string }[] = (a.equipes ?? []).map((x: any) => x.equipe).filter(Boolean);
  const listaEquipes = equipes.length ? equipes : a.equipe ? [a.equipe] : [];
  if (!nomes.length && !listaEquipes.length) {
    return (
      <span data-sem-executor className="inline-flex items-center gap-1 text-[10px] font-semibold text-atencao-texto bg-atencao-claro border border-atencao/20 px-1.5 py-0.5 rounded-full">
        <AlertTriangle className="w-3 h-3" /> Sem executor
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1 min-w-0" data-tecnicos-atividade>
      {listaEquipes.length
        ? <><Users className="w-3 h-3 shrink-0" />{listaEquipes.map((e, i) => (
          <span key={e.id} className="inline-flex items-center gap-1 font-medium text-ink-muted whitespace-nowrap" data-equipe-atividade={e.id}>
            {i > 0 && <span className="font-normal">+</span>}<span className="w-2 h-2 rounded-full" style={{ backgroundColor: e.cor }} />{e.nome}
          </span>
        ))}<span>·</span></>
        : nomes.length > 1 ? <Users className="w-3 h-3 shrink-0" /> : <User className="w-3 h-3 shrink-0" />}
      <span className="truncate">
        {pessoas.length ? pessoas.map((p, i) => (
          <span key={p.id ?? i}>
            {i > 0 && ", "}
            <span className={cn(fora.has(p.id) && "line-through text-ink-subtle")} data-ausente={fora.has(p.id) ? "" : undefined}
              title={fora.has(p.id) ? "Não estava (informado no app)" : undefined}>
              {i === 0 && pessoas.length > 1 ? `${p.nome} (resp.)` : p.nome}
            </span>
          </span>
        )) : "Sem técnico"}
      </span>
    </span>
  );
}

/** Leva J: "Lucas — especialista em Chiller e VRF" de cada técnico que tem especialidade (a OS só recebe se a empresa mostra) */
function EspecialidadesAtividade({ a, className }: { a: any; className?: string }) {
  const tecnicos: { nome: string; especialidades?: string[] }[] = [a.tecnico, ...(a.tecnicosEquipe ?? []).map((t: any) => t.tecnico)].filter(Boolean);
  const linhas = [...new Map(tecnicos.map((t) => [t.nome, t])).values()].filter((t) => textoEspecialidades(t.especialidades)).map((t) => nomeComEspecialidades(t));
  if (!linhas.length) return null;
  return <p className={cn("text-[11px] text-ink-muted mt-0.5", className)} data-especialidades-atividade>{linhas.join(" · ")}</p>;
}

const COR_CHIP_PRAZO: Record<string, string> = { ATRASADO: "bg-atrasado-claro text-atrasado-texto", VENCE_HOJE: "bg-atencao-claro text-atencao-texto", NO_PRAZO: "bg-surface-linha text-ink-muted" };

/** Prazo próprio da atividade, com atraso contado no dia de Brasília. Concluída/cancelada não mostra. */
function ChipPrazo({ a }: { a: any }) {
  if (!a.prazo || atividadeEncerrada(a.status)) return null;
  const s = situacaoPrazoAtividade(a);
  return <span data-prazo-atividade={s.situacao} className={cn("text-[10px] font-medium px-1.5 py-0.5 rounded-full", COR_CHIP_PRAZO[s.situacao])}>{textoPrazo(s, true)}</span>;
}

function ErroModal({ texto }: { texto: string }) {
  return (
    <div className="flex items-start gap-2 text-sm text-atrasado-texto bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> <span>{texto}</span>
    </div>
  );
}

/**
 * O cartão da atividade como no Field: a situação e, à direita, compartilhar e editar; o responsável com a foto;
 * "Duração estimada", "Duração real" (sem as pausas), "Data/hora do agendamento" e "Observação". Embaixo, o que é
 * do Frivo (visita N de M, prazo, feitos, formulário) e "Ver o atendimento", que abre a visita inteira.
 */
function CartaoField({ a, estado, aberto, onAbrir, visita, onEditar, onCompartilhar, onArquivar, onReabrir, noRodape, comprovante, children }: {
  a: any; estado: string; aberto: boolean; onAbrir: () => void; visita?: { numero: number; total: number };
  onEditar?: () => void; onCompartilhar?: (a: any) => void; onArquivar?: () => void; noRodape?: ReactNode; children?: ReactNode;
  /** REABRIR OS: o "..." da atividade concluída (só com a permissão "Reabrir OS") */
  onReabrir?: () => void;
  /** "Ninguém foi": o comprovante da visita */
  comprovante?: ReactNode;
}) {
  const agora = useAgoraNoNavegador();
  const pausa = a.status === "EM_ANDAMENTO" ? pausaAberta<{ motivo: string; inicio: string; fim: string | null; impedimento: boolean }>(a.pausas ?? []) : null;
  const real = agora != null ? duracaoRealMs(a, new Date(agora)) : null;
  const estimada = textoDuracaoEstimada(a.duracaoMin);
  const obs = observacaoDoCartao(a.observacao);
  const responsavel = a.tecnico?.nome ?? a.tecnicosEquipe?.[0]?.tecnico?.nome ?? null;
  const equipe = (a.equipes ?? []).map((x: any) => x.equipe?.nome).filter(Boolean).join(" + ") || a.equipe?.nome || null;
  const nome = responsavel ?? equipe;
  // Os outros técnicos da visita (o responsável não se repete), embaixo dele
  const outros: { id: string; nome: string; avatar?: string | null }[] = [...new Map((a.tecnicosEquipe ?? []).map((t: any) => t.tecnico)
    .filter((t: any) => t?.id && t.id !== (a.tecnico?.id ?? a.tecnicosEquipe?.[0]?.tecnico?.id)).map((t: any) => [t.id, t])).values()] as any;
  const agendada = a.dataAgendada ? (a.semHorario ? formatarData(a.dataAgendada) : agendamentoDoCartao(formatarInstante(a.dataAgendada, "dd/MM/yyyy 'às' HH:mm"))) : null;
  return (
    <div className={cn("bg-white border border-surface-border rounded-card overflow-hidden", ABAIXO_DO_CABECALHO)} data-atividade={a.id} data-status-atividade={a.status} data-estado-atividade={estado} data-cartao-atividade>
      <div className="p-3 sm:p-4">
        {/* 24/12: "Pausada" traz o motivo e o tempo e não cabe ao lado dos ícones: eles descem para a linha de baixo */}
        <div className="flex flex-wrap items-center justify-between gap-2" data-topo-cartao-atividade>
          <div className="flex items-center gap-2 max-w-full flex-wrap">
            {pausa
              ? <StatusPill tom={pausa.impedimento ? "atrasado" : "atencao"} tamanho="sm" className="whitespace-normal" data-selo-atividade="PAUSADA" data-pausa-atividade={pausa.impedimento ? "impedimento" : "intervalo"}><TextoPausada pausa={pausa} /></StatusPill>
              : <StatusPill tom={TOM_STATUS[estado] ?? "previsto"} tamanho="sm" data-selo-atividade={estado}>{(ROTULO_ESTADO_ATIVIDADE as Record<string, string>)[estado] ?? STATUS_LABELS[a.status]}</StatusPill>}
          </div>
          <div className="flex items-center gap-1 shrink-0 ml-auto">
            {onCompartilhar && (
              <button type="button" onClick={() => onCompartilhar(a)} title="Compartilhar" aria-label="Compartilhar" data-compartilhar-atividade={a.id}
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-surface-border text-ink-muted hover:text-acento hover:border-acento">
                <Share2 className="w-4 h-4" />
              </button>
            )}
            {onEditar && (
              <button type="button" onClick={onEditar} title="Editar atividade" aria-label="Editar atividade" data-editar-atividade={a.id}
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-surface-border text-ink-muted hover:text-acento hover:border-acento">
                <Pencil className="w-4 h-4" />
              </button>
            )}
            {onArquivar && (
              <button type="button" onClick={onArquivar} title={a.arquivadaEm ? "Desarquivar" : "Arquivar"} aria-label={a.arquivadaEm ? "Desarquivar" : "Arquivar"} data-arquivar-atividade={a.id}
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-surface-border text-ink-muted hover:text-acento hover:border-acento">
                {a.arquivadaEm ? <ArchiveRestore className="w-4 h-4" /> : <Archive className="w-4 h-4" />}
              </button>
            )}
            {onReabrir && (
              <MenuAcoes rotulo="Mais opções da atividade" largura="w-56" dadosGatilho={{ "data-mais-atividade": a.id }}
                classeGatilho="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-surface-border text-ink-muted hover:text-acento hover:border-acento"
                gatilho={<MoreHorizontal className="w-4 h-4" aria-hidden />}>
                {(fechar) => (
                  <button type="button" role="menuitem" onClick={() => { fechar(); onReabrir(); }} data-reabrir-atividade={a.id}
                    className="w-full flex items-start gap-2 px-3 py-2 text-sm text-left text-ink hover:bg-surface-page">
                    <RotateCcw className="w-4 h-4 mt-0.5 shrink-0 text-ink-muted" aria-hidden />
                    <span>Reabrir<span className="block text-xs text-ink-muted">pede o motivo</span></span>
                  </button>
                )}
              </MenuAcoes>
            )}
          </div>
        </div>
        <p className="text-sm font-semibold text-ink mt-2 break-words" data-titulo-atividade>{a.titulo}</p>
        <div className="text-sm text-ink-muted leading-7 mt-1">
          <div className="flex items-center gap-2 min-w-0" data-responsavel-atividade>
            {nome
              ? <><AvatarTecnico nome={nome} fotoUrl={a.tecnico?.avatar ?? null} size={24} /><span className="font-medium text-ink truncate">{nome}</span>
                {a.tecnico && <Star className="w-3.5 h-3.5 shrink-0 fill-atencao text-atencao" role="img" aria-label="Responsável" data-estrela-responsavel><title>Responsável</title></Star>}</>
              : <span data-sem-executor className="inline-flex items-center gap-1 text-xs font-semibold text-atencao-texto"><AlertTriangle className="w-3.5 h-3.5" /> Sem executor</span>}
          </div>
          {outros.length > 0 && (
            <ul className="flex flex-wrap items-center gap-x-3" data-outros-tecnicos={outros.length}>
              {outros.map((t) => (
                <li key={t.id} className="inline-flex items-center gap-1.5 min-w-0"><AvatarTecnico nome={t.nome} fotoUrl={t.avatar ?? null} size={20} /><span className="truncate">{t.nome}</span></li>
              ))}
            </ul>
          )}
          {estimada && <p data-duracao-estimada>Duração estimada: <strong className="font-semibold text-ink">{estimada}</strong></p>}
          {real != null && <p data-duracao-real>Duração real: <strong className="font-semibold text-ink">{textoDuracao(real)}</strong></p>}
          {agendada && <p data-agendada-atividade>Data/hora do agendamento: <strong className="font-semibold text-ink">{agendada}</strong></p>}
          <RespostaDaVisita c={a.confirmacao} />
          <p className="truncate" data-observacao-curta title={a.observacao ?? undefined}>
            Observação: {obs.vazia ? <em className="text-ink-subtle">{obs.texto}</em> : <span className="text-ink">{obs.texto}</span>}
          </p>
        </div>
        <div className="flex items-center justify-between gap-2 flex-wrap mt-3 pt-3 border-t border-dashed border-surface-border">
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            {visita && (
              <span data-chip-visita className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-surface-page border border-surface-border text-ink-muted">
                Visita {visita.numero} de {visita.total}
              </span>
            )}
            <ChipPrazo a={a} />
            {noRodape}
            {a.resumo && <span data-resumo-do-tecnico className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-acento-claro text-acento">Resumo do técnico</span>}
            {comprovante}
          </div>
          <button type="button" onClick={onAbrir} data-abrir-atividade={a.id} aria-expanded={aberto}
            className="inline-flex items-center gap-1 text-xs font-medium text-acento hover:text-acento-hover">
            {aberto ? "Fechar o atendimento" : "Ver o atendimento"}
            {aberto ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
      {children}
    </div>
  );
}
