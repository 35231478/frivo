"use client";

import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { clienteDaEscolha } from "@/lib/clientes/escolha";
import { useState, useEffect, useRef } from "react";
import { useAvisoSairSemSalvar } from "@/components/ui/proteger-saida";
import { useRouter } from "next/navigation";
import { RodapeTelaCheia, SairDaTela, TelaCheia } from "@/components/ui/tela-cheia";
import { abrirFichaCriada } from "@/components/listagem/painel-sobre-lista";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormSection, FormGrid } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import type { ErrosDeCampo } from "@/lib/forms/erros";
import { LABELS_PRIORIDADE } from "@/lib/utils";
import { EditarNoContexto, SelectCadastroRapido } from "@/components/ui/select-cadastro-rapido";
import { CLIENTE, UNIDADE, EQUIPAMENTO, TIPO_OS } from "@/components/cadastro-rapido/definicoes";
import { CalendarClock, Link2, Lock, Plus, Wrench, X } from "lucide-react";
import { LinhaDoContrato, useEquipeDoContrato } from "@/components/os/equipe-do-contrato";
import { SeletorExecucao, VALOR_EXECUCAO_VAZIO, aplicarExecutor, corpoExecucao, msgSemExecutor, temExecutor, useExecutorUnico, useOpcoesExecucao, type ValorExecucao } from "@/components/os/seletor-execucao";
import { msgSemCompetencia, semCompetenciaNoTipo } from "@/components/os/seletor-tecnicos";
import { QuemEstaLivre } from "@/components/os/nova/quem-esta-livre";
import { Sugestao, useSugestoesAbertura } from "@/components/os/sugestao-abertura";
import { AvisoGarantiaNovaOs, useGarantiaDaNovaOs } from "@/components/os/garantia-nova-os";
import { GavetaEquipamentos } from "@/components/os/gaveta-equipamentos";
import { useModulos } from "@/components/providers/modulos-provider";
import { detalheEquipamento, rotuloEquipamento, type EquipamentoResumo } from "@/lib/os/vincular-equipamentos";
import { InputData } from "@/components/ui/input-data";
import { InputDataHora } from "@/components/ui/input-data-hora";
import { useHoraPadraoAgenda } from "@/hooks/use-hora-padrao-agenda";
import { chaveDiaCivil } from "@/lib/fuso";
import { useAgora } from "@/lib/ui/use-agora";
import { prazoPadrao } from "@/lib/os/prazo-execucao";
import { ehRegraContrato, numeroENome, type RegraContratoTela as RegraContrato } from "@/lib/contratos/contrato-do-chamado";
import { AnexosNovaOs, useAnexosDaNovaOs } from "@/components/os/nova/anexos-nova-os";
import { AvisoConflito } from "@/components/os/nova/aviso-conflito";
import { SituacaoDoEnvio } from "@/components/anexos/envio";
import { CartaoVisita, DETALHES_VAZIOS, DetalhesDaVisita, corpoDetalhes, corpoVisita, erroDaVisita, useClassificacoes, visitaNova, type DetalhesVisita, type VisitaNova } from "@/components/os/nova/visita-nova-os";
import { MarcadoresOs, type Marcador } from "@/components/os/ficha/marcadores-os";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { textoContador } from "@/lib/os/ficha/editar-atividade";
import { avisoFormularioObrigatorio, type TipoComFormularios } from "@/lib/os/formulario-obrigatorio";
import { DESCRICAO_OS_MAX, MAX_ATIVIDADES_ABERTURA, MSG_SEM_TIPO_OS, agendaDeHoje, agendaDoDia } from "@/lib/os/nova-os";
import { AlertaPerdasCliente, type PerdasCliente } from "@/components/financeiro/alerta-perdas-cliente";
import { AlertaContaVencida } from "@/components/financeiro/alerta-conta-vencida";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";

type Item = { id: string; nome: string; nomeFantasia?: string | null };
type UnidadeItem = { id: string; nome: string; cidade?: string | null };
type ContratoItem = { id: string; numero: string; nome?: string | null };


/** Princípio 7: a regra de vínculo dos equipamentos fica no ⓘ da seção */
const DICA_EQUIPAMENTOS = "Opcional na abertura: os equipamentos podem ser vinculados durante a execução, pelo QR Code ou pela lista. Para concluir a OS, ao menos um equipamento precisa ser atendido, com o checklist respondido.";

export default function NovaOrdemPage() {
  // Sair sem salvar (lib/ui/sair-sem-salvar): o aviso de toda tela de edição
  const raizRef = useRef<HTMLDivElement>(null);
  useAvisoSairSemSalvar(raizRef);
  const router = useRouter();
  // Campo-ponte: a empresa sem o módulo Equipamentos não vê vínculo nem seletor de equipamento
  const temEquipamentos = useModulos().tem("equipamentos");
  // Loja de Módulos: com Contratos desligado não há contrato a vincular (o servidor também ignora o campo)
  const temContratos = useModulos().tem("contratos");
  const [unidades, setUnidades] = useState<UnidadeItem[]>([]);
  const [contratos, setContratos] = useState<ContratoItem[]>([]);
  // Portal rodada 2 (D): a regra única do contrato do atendimento (lib/contratos/contrato-do-chamado) para o cliente e o
  // local escolhidos — travado com um só vigente, escolher com sugestão, sem contrato. null = sem a regra (a lista de antes)
  const [regraContrato, setRegraContrato] = useState<RegraContrato | null>(null);
  // Cadastro único, fase 2: o valor do campo (com prefixo para quem ainda não é Cliente) e o cliente que já existe
  // por trás dele, para buscar locais, contratos e equipamentos
  const [escolhaCliente, setClienteId] = useState("");
  const clienteId = clienteDaEscolha(escolhaCliente);
  const [carregandoUnidades, setCarregandoUnidades] = useState(false);
  // ERRO NO CAMPO: cada erro no campo dele (cliente, data/hora, quem executa, descrição); a faixa é o resumo
  const erros = useErrosDoFormulario();
  const { salvando, comecar, terminar, vaiSair } = useSalvarUmaVez();
  const [form, setForm] = useState({
    prioridade: "NORMAL", descricao: "", unidadeId: "", contratoId: "",
    prazoExecucao: "", observacoes: "",
  });
  // Retorno programado confirmado pelo cliente: a OS nasce dele e, ao salvar, o retorno fica Confirmado
  const [retorno, setRetorno] = useState<{ id: string; rotulo: string } | null>(null);
  // Quem executa (OBRIGATÓRIO) + veículo — vira a 1ª atividade da OS
  const opcoesExecucao = useOpcoesExecucao();
  const [execucao, setExecucao] = useState<ValorExecucao>(VALOR_EXECUCAO_VAZIO);
  const [faltaExecutor, setFaltaExecutor] = useState(false);
  const [tiposOs, setTiposOs] = useState<({ id: string; nome: string; ativo: boolean; prazoExecucaoDias?: number | null } & TipoComFormularios)[]>([]);
  const [tipoOsId, setTipoOsId] = useState("");
  // Quem trabalha sozinho não escolhe a si mesmo a cada OS (a mesma regra da atividade nova e de Editar atividade)
  useExecutorUnico(true, opcoesExecucao, tipoOsId, execucao, setExecucao);
  const [agendarPara, setAgendarPara] = useState("");
  // Agenda (anotação do Edione, 07/12): agendar exige horário; o dia escolhido já traz a hora padrão da empresa
  const horaPadrao = useHoraPadraoAgenda();
  // Como no Field: a 1ª atividade já vem para hoje; a pessoa troca ou tira. O dia que veio no endereço vale mais, e
  // depois que alguém mexe no campo a sugestão não volta
  const [agendaMexida, setAgendaMexida] = useState(false);
  // Retorno programado: a visita nasce no dia combinado com o cliente, não em hoje
  const [diaDoRetorno, setDiaDoRetorno] = useState<string | null>(null);
  const mudarAgenda = (v: string) => { setAgendaMexida(true); setAgendarPara(v); };
  useEffect(() => {
    if (agendaMexida || new URLSearchParams(window.location.search).get("agendarPara")) return;
    setAgendarPara(agendaDoDia(diaDoRetorno, new Date(), horaPadrao));
  }, [horaPadrao, agendaMexida, diaDoRetorno]);
  // Os detalhes da 1ª atividade e as outras atividades da abertura (até 20 no total)
  const { pode } = usePermissoes();
  const podeEditarOs = pode("ordens", "editar");
  const classificacoes = useClassificacoes();
  const [detalhes, setDetalhes] = useState<DetalhesVisita>(DETALHES_VAZIOS);
  const [outras, setOutras] = useState<VisitaNova[]>([]);
  const proximaChave = useRef(1);
  const mudarOutra = (chave: number, v: Partial<VisitaNova>) => setOutras((l) => l.map((x) => (x.chave === chave ? { ...x, ...v } : x)));
  const [marcadores, setMarcadores] = useState<Marcador[]>([]);
  // Os anexos sobem depois de a OS ser criada; com `criada`, a tela só termina o envio (não cria outra OS)
  const [arquivos, setArquivos] = useState<File[]>([]);
  const { envio, enviarPara } = useAnexosDaNovaOs();
  const [criada, setCriada] = useState<{ id: string; numero?: string } | null>(null);
  // PRAZO SUGERIDO pelo tipo de OS: o dia agendado + os dias do tipo. Enquanto a pessoa não mexe no
  // campo, ele acompanha o tipo e o agendamento; depois que ela digita (ou apaga), vale o que ela pôs.
  const [prazoMexido, setPrazoMexido] = useState(false);
  // CHAMADO DO CLIENTE (OS lançada à mão): a hora em que ele pediu — é dela que conta o prazo de atendimento do contrato
  const [chamado, setChamado] = useState(false);
  // A hora de abertura do chamado é a do sistema (o servidor grava ao salvar): aqui ela só é mostrada
  const agora = useAgora();
  // Até a lista chegar, o campo diz que carrega: dizia "Nenhum tipo de OS cadastrado", com o Cadastrar agora ao lado
  const [carregandoTipos, setCarregandoTipos] = useState(true);
  const diasDoTipo = tiposOs.find((t) => t.id === tipoOsId)?.prazoExecucaoDias ?? null;
  const sugerido = prazoPadrao(agendarPara || null, diasDoTipo);
  const prazoSugerido = sugerido ? chaveDiaCivil(sugerido) : "";
  useEffect(() => {
    if (!prazoMexido) setForm((f) => (f.prazoExecucao === prazoSugerido ? f : { ...f, prazoExecucao: prazoSugerido }));
  }, [prazoSugerido, prazoMexido]);
  // Data escolhida sem hora válida: não salva (nada de 08:00 escondido nem de hora anterior valendo)
  const [horaRuim, setHoraRuim] = useState<string | null>(null);
  const aoProblemaHora = (p: string | null) => { setHoraRuim(p); if (!p) erros.limpar("agendarPara"); };
  // Equipamentos atendidos (opcional na abertura; dá para vincular na execução) — escolhidos na gaveta
  const [atendidos, setAtendidos] = useState<EquipamentoResumo[]>([]);
  const [gavetaAberta, setGavetaAberta] = useState(false);
  const [avisoSemCliente, setAvisoSemCliente] = useState(false);
  const [verTodosAtendidos, setVerTodosAtendidos] = useState(false);
  // Princípio 9: o histórico do cliente SUGERE o tipo e quem executa — nada é preenchido no escuro
  const sugestoes = useSugestoesAbertura(clienteId);
  const avisoFormulario = avisoFormularioObrigatorio(tiposOs.find((t) => t.id === tipoOsId), atendidos);
  // o mesmo tipo que o seletor usa para filtrar por competência
  const tipoDoFiltro = tipoOsId;
  // A Equipe da preventiva do contrato já vem escolhida nos tipos de OS que a usam; a pessoa pode trocar
  const doContrato = useEquipeDoContrato({ contratoId: form.contratoId, tipoOsId, opcoes: opcoesExecucao, valor: execucao, aplicar: (v) => { setExecucao(v); if (temExecutor(v)) setFaltaExecutor(false); } });
  const execSugerido = sugestoes.executor ? aplicarExecutor(sugestoes.executor, opcoesExecucao, tipoDoFiltro) : null;
  // Lote 8: o último serviço no mesmo equipamento (ou local) em garantia; "Abrir como garantia" e o técnico do serviço
  const garantia = useGarantiaDaNovaOs(clienteId, form.unidadeId, atendidos.map((e) => e.id));
  // A marca vale para o serviço em que foi feita: trocou o cliente, o local ou o equipamento, o serviço é outro e ela cai
  const [garantiaMarcada, setGarantiaMarcada] = useState<string | null>(null);
  const servicoDaGarantia = garantia?.servico?.osId ?? null;
  const emGarantia = !!servicoDaGarantia && garantiaMarcada === servicoDaGarantia;
  const garantiaVigente = garantia?.servico?.situacao === "vigente";
  // Fora do prazo, por cortesia (com o motivo), para quem tem "Dar garantia fora do prazo"
  const [motivoCortesia, setMotivoCortesia] = useState("");
  const garantiaCortesia = !!garantia?.podeCortesia && garantia?.servico?.situacao === "vencida";
  const tecnicoDoServico = garantia?.servico?.tecnicos[0]?.id;
  const execDoServico = tecnicoDoServico ? aplicarExecutor({ tipo: "tecnico", id: tecnicoDoServico }, opcoesExecucao, "") : null;

  useEffect(() => {
    fetch("/api/tipos-os").then((r) => (r.ok ? r.json() : [])).then((d) => setTiposOs(Array.isArray(d) ? d : [])).catch(() => {}).finally(() => setCarregandoTipos(false));
  }, []);

  // Pré-preenchimento opcional via URL (ex.: "Abrir OS" na ficha do equipamento)
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    // Retorno programado: "Cliente confirmou" em Pendências traz cliente, local, serviço e equipamentos do retorno
    const retornoId = sp.get("retornoId");
    if (retornoId) {
      fetch(`/api/retornos/${encodeURIComponent(retornoId)}/preenchimento`).then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!r.ok || !d) { erros.definirGeral(d?.erro ?? "Retorno não encontrado. Atualize a página."); return; }
        setRetorno({ id: d.id, rotulo: d.rotulo });
        setDiaDoRetorno(d.dataPrevista ?? null);
        setClienteId(d.clienteId);
        if (d.tipoOsId) setTipoOsId(d.tipoOsId);
        setForm((f) => ({ ...f, unidadeId: d.unidadeId ?? f.unidadeId, descricao: d.descricao }));
        if (!d.equipamentoIds?.length) return;
        const q = new URLSearchParams({ resumo: "1", clienteId: d.clienteId, ...(d.unidadeId ? { unidadeId: d.unidadeId } : {}) });
        const lista: EquipamentoResumo[] = await fetch(`/api/equipamentos?${q}`).then((x) => (x.ok ? x.json() : [])).catch(() => []);
        setAtendidos(Array.isArray(lista) ? lista.filter((e) => d.equipamentoIds.includes(e.id)) : []);
      }).catch(() => erros.definirGeral("Sem conexão. Tente de novo."));
      return;
    }
    const cli = sp.get("clienteId");
    if (cli) setClienteId(cli);
    const unidadeId = sp.get("unidadeId") ?? "";
    const descricao = sp.get("descricao") ?? "";
    if (unidadeId || descricao) setForm((f) => ({ ...f, unidadeId: unidadeId || f.unidadeId, descricao: descricao || f.descricao }));
    // Duplicar OS: o tipo e a prioridade da OS de origem
    const tipoUrl = sp.get("tipoOsId"), prioridadeUrl = sp.get("prioridade");
    if (tipoUrl) setTipoOsId(tipoUrl);
    if (prioridadeUrl && prioridadeUrl in LABELS_PRIORIDADE) setForm((f) => ({ ...f, prioridade: prioridadeUrl }));
    // Linha do tempo / Mapa: o "+" já traz o dia (e a hora) e, da linha de um técnico, quem executa
    const agendar = sp.get("agendarPara");
    if (agendar && !Number.isNaN(Date.parse(agendar))) setAgendarPara(new Date(agendar).toISOString());
    const tecnicoUrl = sp.get("tecnicoId");
    if (tecnicoUrl) setExecucao((v) => (temExecutor(v) ? v : { ...v, tecnicoIds: [tecnicoUrl], responsavelId: tecnicoUrl }));
    // D17 (O10): "Abrir OS" no equipamento já traz ele como atendido. Vem da mesma lista da gaveta (da empresa,
    // do cliente e do endereço da OS); fora dela, não entra. O servidor confere de novo ao criar.
    const equipamentoIds = [sp.get("equipamentoId"), ...(sp.get("equipamentoIds") ?? "").split(",")].filter((x): x is string => !!x);
    if (cli && equipamentoIds.length) {
      const q = new URLSearchParams({ resumo: "1", clienteId: cli, ...(unidadeId ? { unidadeId } : {}) });
      fetch(`/api/equipamentos?${q}`).then((r) => (r.ok ? r.json() : [])).then((d: EquipamentoResumo[]) => {
        const achados = Array.isArray(d) ? d.filter((x) => equipamentoIds.includes(x.id)) : [];
        if (achados.length) setAtendidos((l) => [...achados.filter((e) => !l.some((x) => x.id === e.id)), ...l]);
      }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    // O que era do cliente anterior sai na hora: enquanto o novo carrega, nada dele pode ser escolhido
    setUnidades([]); setContratos([]);
    if (!clienteId) { setCarregandoUnidades(false); return; }
    setCarregandoUnidades(true);
    let vivo = true;
    fetch(`/api/unidades?clienteId=${clienteId}`).then((r) => r.json()).then((d) => {
      if (!vivo) return; // trocou de cliente no meio: a lista do anterior não vale
      const lista: UnidadeItem[] = Array.isArray(d) ? d : [];
      setUnidades(lista);
      // QA-44: cliente com um local só: ele já vem escolhido (o que veio da URL ou da solicitação continua valendo)
      if (lista.length === 1) setForm((f) => (f.unidadeId ? f : { ...f, unidadeId: lista[0].id }));
    }).catch(() => {})
      .finally(() => { if (vivo) setCarregandoUnidades(false); });
    if (temContratos) fetch(`/api/contratos?clienteId=${clienteId}`).then((r) => r.json()).then((d) => { if (vivo) setContratos(Array.isArray(d) ? d : []); }).catch(() => {});
    return () => { vivo = false; };
  }, [clienteId, temContratos]);

  useEffect(() => {
    setRegraContrato(null);
    // Loja de Módulos: sem Contratos, nada de regra (o campo nem aparece)
    if (!clienteId || !temContratos) return;
    let vivo = true;
    const q = new URLSearchParams({ clienteId, ...(form.unidadeId ? { unidadeId: form.unidadeId } : {}) });
    fetch(`/api/contratos/atendimento?${q}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!vivo || !ehRegraContrato(d)) return;
      setRegraContrato(d);
      // Travado: o único; escolher: o que já estava (se ainda vale) ou o sugerido; sem contrato: nenhum
      setForm((f) => {
        const contratoId = d.modo === "travado" ? d.contratoId ?? ""
          : d.modo === "escolher" ? (d.opcoes.some((o) => o.id === f.contratoId) ? f.contratoId : d.contratoId ?? "")
          : "";
        return f.contratoId === contratoId ? f : { ...f, contratoId };
      });
    }).catch(() => {});
    return () => { vivo = false; };
  }, [clienteId, form.unidadeId, temContratos]);

  // Aviso antes de atender: o cliente teve perda (inadimplência) nos últimos 12 meses — só informa.
  // Também a conta vencida em aberto: o valor só vem para quem vê o financeiro do cliente, e sem ele não há aviso.
  // Sem permissão para ver o cliente (403) ou erro: nenhum aviso.
  const [perdas12m, setPerdas12m] = useState<PerdasCliente | null>(null);
  const [vencido, setVencido] = useState<number | null>(null);
  useEffect(() => {
    setPerdas12m(null); setVencido(null);
    if (!clienteId) return;
    let vivo = true;
    fetch(`/api/clientes/${clienteId}/status-financeiro`).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo) { setPerdas12m(d?.perdas12m ?? null); setVencido(d?.valorVencido ?? null); } }).catch(() => {});
    return () => { vivo = false; };
  }, [clienteId]);



  /**
   * Trocar o cliente no meio: sai o que era do anterior (local, contrato, equipamentos, acordo de atendimento, garantia e
   * retorno programado). Fica o que é do serviço: tipo, descrição, prioridade, prazo, atividades, marcadores e anexos.
   */
  function trocarCliente(v: string) {
    if (v === escolhaCliente) return;
    setClienteId(v); setAtendidos([]); setAvisoSemCliente(false); setChamado(false); setRetorno(null);
    setGarantiaMarcada(null); setMotivoCortesia("");
    setForm((f) => ({ ...f, unidadeId: "", contratoId: "" }));
  }

  // O botão fica no alto; a atividade nova entra no fim da coluna, com a equipe da anterior, e a tela rola até ela
  function novaAtividade() {
    const numero = outras.length + 2;
    setOutras((l) => [...l, { ...visitaNova(proximaChave.current++), execucao: l.at(-1)?.execucao ?? execucao }]);
    setTimeout(() => raizRef.current?.querySelector(`[data-visita-nova="${numero}"]`)?.scrollIntoView?.({ block: "center", behavior: "smooth" }), 0);
  }

  // Como no orçamento: a OS criada entra no lugar do formulário, carregando a página. Pelo router, a entrada que o
  // "Sair sem salvar?" guarda no histórico ficava por baixo, e fechar a OS levava a um formulário em branco
  const abrirCriada = (id: string) => { vaiSair(); abrirFichaCriada(`/ordens/${id}`, { substituir: true }); };

  async function salvar() {
    if (criada) { abrirCriada(criada.id); return; }
    const faltando: ErrosDeCampo = {};
    if (!escolhaCliente) faltando.clienteId = "Selecione o cliente.";
    // Como no Field (decisão do Edione, 23/12): a OS aberta no escritório tem tipo
    if (!tipoOsId) faltando.tipoOsId = MSG_SEM_TIPO_OS;
    if (horaRuim) faltando.agendarPara = horaRuim;
    if (!temExecutor(execucao)) { setFaltaExecutor(true); faltando.execucao = msgSemExecutor(execucao); }
    // QA-36: quem está na atividade sem a competência no tipo trava aqui mesmo (antes ia ao servidor e voltava 400)
    const bloqueiam = semCompetenciaNoTipo(execucao, opcoesExecucao.tecnicos, tipoOsId);
    if (bloqueiam.length) faltando.execucao = msgSemCompetencia(bloqueiam.map((t) => t.nome));
    if (!form.descricao.trim()) faltando.descricao = "Descreva o serviço ou problema.";
    // Só este erro: a mensagem fica no campo, uma vez (a faixa do topo com um erro só repetiria o mesmo texto)
    if (bloqueiam.length && Object.keys(faltando).length === 1) {
      erros.definirCampo("execucao", faltando.execucao);
      raizRef.current?.querySelector('[data-campo-nome="execucao"]')?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    const comErro = outras.map((v) => ({ ...v, erro: erroDaVisita(v, opcoesExecucao.tecnicos, tipoOsId) }));
    const primeiraComErro = comErro.findIndex((v) => v.erro);
    if (primeiraComErro >= 0) setOutras(comErro);
    if (!erros.validar(faltando)) return;
    if (primeiraComErro >= 0) {
      raizRef.current?.querySelector(`[data-visita-nova="${primeiraComErro + 2}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    if (!comecar()) return;
    try {
      const res = await fetch("/api/ordens", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form, clienteId: escolhaCliente,
          // a pessoa apagou o prazo sugerido: a OS nasce sem prazo próprio (o servidor não reaplica o padrão)
          ...(prazoMexido ? { usarPrazoPadrao: false } : {}),
          // chamado do cliente em contrato: o servidor grava a hora da abertura (não vai daqui)
          ...(chamado && form.contratoId ? { chamadoDoCliente: true } : {}),
          ...(atendidos.length ? { equipamentoIds: atendidos.map((e) => e.id) } : {}),
          ...(retorno ? { retornoId: retorno.id } : {}),
          ...(emGarantia && garantiaVigente ? { emGarantia: true } : {}),
          ...(emGarantia && garantiaCortesia ? { emGarantia: true, garantiaCortesiaMotivo: motivoCortesia } : {}),
          // dataAgendada: instante (ISO) da hora de Brasília escolhida
          execucao: { tipoOsId: tipoOsId || null, dataAgendada: agendarPara || null, ...corpoExecucao(execucao), ...corpoDetalhes(detalhes) },
          ...(outras.length ? { outrasAtividades: outras.map((v) => corpoVisita(v, tipoOsId)) } : {}),
          ...(marcadores.length ? { marcadorIds: marcadores.map((m) => m.id) } : {}),
        }),
      });
      if (!res.ok) { erros.erroDaApi(await res.json().catch(() => ({})), "Não foi possível criar a OS. Tente de novo."); return; }
      const os = await res.json();
      if (arquivos.length) {
        setCriada({ id: os.id, numero: os.numero });
        // O que não subiu fica na tela, com o motivo e o "Tentar de novo"
        if (await enviarPara(os.id, arquivos)) return;
      }
      abrirCriada(os.id);
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { terminar(); }
  }

  // Em tela cheia, como no Conta Azul (components/ui/tela-cheia.tsx): o título na barra, o X, o Cancelar e o Esc voltam
  // para onde a pessoa estava (sem origem, para a lista), e o rodapé fixo leva o Cancelar e o Abrir
  return (
    <TelaCheia titulo="Nova ordem de serviço" lista="/ordens">
    <ErrosDoFormulario valor={erros}>
    <div ref={(el) => { (raizRef as React.MutableRefObject<HTMLDivElement | null>).current = el; erros.ref(el); }} >
      <div className="bg-white rounded-card border border-surface-border p-6 space-y-6">
        {/* A faixa do topo é só o resumo: o erro mora no campo (ERRO NO CAMPO) */}
        <ResumoDeErros />
        {retorno && (
          <div data-retorno-programado className="flex items-start gap-3 bg-acento-claro border border-acento/20 text-acento-hover text-sm rounded-lg px-4 py-3">
            <CalendarClock className="w-4 h-4 shrink-0 mt-0.5" />
            <p>
              Retorno programado: <strong>{retorno.rotulo}</strong>. Confira e salve: o retorno fica como <strong>Confirmado</strong>.
            </p>
          </div>
        )}

        {criada && (
          <div className="space-y-3 rounded-lg border border-surface-border bg-surface-alt px-4 py-3" data-os-criada>
            <p className="text-sm text-ink">{criada.numero ? `${criada.numero} criada.` : "Ordem de serviço criada."} {salvando || envio.enviando ? "Os anexos estão sendo enviados." : envio.falhas.length ? "Há anexos que não foram enviados." : "Anexos enviados."}</p>
            <SituacaoDoEnvio envio={envio} />
          </div>
        )}
        {/* Como no Field: os dados da OS à esquerda e as atividades à direita (no celular, uma embaixo da outra) */}
        <div className={criada ? "hidden" : "grid gap-8 max-lg:grid-cols-[minmax(0,1fr)] max-lg:gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"} data-colunas-nova-os>
        {/* No celular as duas colunas viram uma só: o aviso de garantia sobe para logo abaixo do cliente, antes da descrição */}
        <div className="min-w-0 max-lg:contents lg:space-y-6">
        <div className="min-w-0 max-lg:-order-2">
        <FormSection title="Informações gerais">
          <FormField label="Cliente" required name="clienteId" valor={escolhaCliente}>
            {/* Cadastro único, fase 2: o campo único busca em todos os cadastros e mostra o tipo ao lado do nome */}
            <div className="flex gap-2">
              <div className="flex-1 min-w-0">
                <ClienteCombobox
                  value={escolhaCliente}
                  onChange={trocarCliente}
                  placeholder="Selecione o cliente"
                  nome="clienteId"
                />
              </div>
              {clienteId && clienteId === escolhaCliente && <EditarNoContexto comMoldura id={clienteId} rotulo="Editar o cliente selecionado" edicao={CLIENTE.edicao()} />}
            </div>
            {clienteId && <AlertaContaVencida clienteId={clienteId} valor={vencido} className="mt-2" />}
            {clienteId && <AlertaPerdasCliente clienteId={clienteId} perdas={perdas12m} className="mt-2" />}
          </FormField>
          <FormGrid>
            <FormField label="Local" name="unidadeId" valor={form.unidadeId}>
              <SelectCadastroRapido
                value={form.unidadeId}
                onChange={(v) => setForm((f) => ({ ...f, unidadeId: v }))}
                opcoes={unidades.map(UNIDADE.opcao)}
                entidade={UNIDADE.entidade}
                contexto="para este cliente"
                placeholder="Selecione"
                disabled={!clienteId}
                // Quem ainda é só Fornecedor não tem locais: eles vêm depois que a OS marca a etiqueta Cliente
                textoDesabilitado={escolhaCliente ? "Sem local cadastrado" : "Selecione um cliente primeiro"}
                carregando={carregandoUnidades}
                campos={UNIDADE.campos}
                campoBusca="nome"
                permissao={UNIDADE.permissao}
                linkCadastroCompleto={clienteId ? UNIDADE.link(clienteId) : undefined}
                criar={async (v) => {
                  const u = await UNIDADE.criar(clienteId, v, unidades.length === 0);
                  setUnidades((l) => [...l, u]);
                  return UNIDADE.opcao(u);
                }}
                edicao={UNIDADE.edicao<UnidadeItem>(clienteId, (u) => setUnidades((l) => l.map((x) => (x.id === u.id ? { ...x, ...u } : x))))}
              />
            </FormField>
            {temContratos && (
              <FormField label="Contrato vinculado" name="contratoId">
                {regraContrato?.modo === "travado" ? (
                  <p className="flex items-center gap-2 text-sm text-ink bg-surface-alt border border-surface-border rounded-lg px-3 py-2" data-contrato-travado title="Único contrato vigente do cliente para este local">
                    <Lock className="w-3.5 h-3.5 text-ink-muted" aria-hidden /> {regraContrato.opcoes[0]?.numero}
                    <span className="text-xs text-ink-muted">· único vigente</span>
                  </p>
                ) : regraContrato?.modo === "sem-contrato" ? (
                  <p className="text-sm text-ink-muted bg-surface-alt border border-surface-border rounded-lg px-3 py-2" data-sem-contrato>Sem contrato</p>
                ) : (
                  <Select value={form.contratoId} onChange={(e) => setForm((f) => ({ ...f, contratoId: e.target.value }))} placeholder="Sem contrato" disabled={!clienteId} data-contrato-da-os data-contrato-escolher={regraContrato ? "" : undefined}>
                    {(regraContrato?.opcoes ?? contratos).map((c) => (<option key={c.id} value={c.id}>{numeroENome(c)}{c.id === regraContrato?.contratoId ? " (sugerido)" : ""}</option>))}
                  </Select>
                )}
              </FormField>
            )}
          </FormGrid>
          <FormGrid>
            <FormField label="Tipo de OS" required name="tipoOsId" valor={tipoOsId} dica="Filtra os colaboradores pela competência no tipo de serviço.">
              {/* UX-8 (Y3): tipo novo nasce aqui mesmo, sem abandonar a OS */}
              <SelectCadastroRapido
                value={tipoOsId} onChange={setTipoOsId}
                opcoes={tiposOs.filter((t) => t.ativo !== false).map((t) => ({ value: t.id, label: t.nome }))}
                entidade={TIPO_OS.entidade} placeholder="Selecione o tipo de OS" carregando={carregandoTipos}
                campos={TIPO_OS.campos} campoBusca="nome" permissao={TIPO_OS.permissao} linkCadastroCompleto={TIPO_OS.link}
                criar={async (v) => {
                  const t = await TIPO_OS.criar(v);
                  setTiposOs((l) => [...l, { id: t.id, nome: t.nome, ativo: true }]);
                  return { value: t.id, label: t.nome };
                }}
                edicao={TIPO_OS.edicao(tiposOs, (t) => setTiposOs((l) => l.map((x) => (x.id === t.id ? { ...x, ...t } : x))))}
              />
              {sugestoes.tipoOs && (
                <Sugestao oQue="tipo" atributo="tipo" nome={sugestoes.tipoOs.nome} vezes={sugestoes.tipoOs.vezes}
                  escondida={!!tipoOsId} onUsar={() => setTipoOsId(sugestoes.tipoOs!.id)} />
              )}
            </FormField>
            {/* O prazo da OS: é o que a central usa para dizer se está no prazo ou atrasada */}
            <FormField label="Prazo para concluir" name="prazoExecucao" formato="data" dica="Opcional. Depois desta data, a OS fica atrasada. O tipo de OS com prazo padrão já sugere a data, que pode ser mudada."
              hint={prazoSugerido && !prazoMexido ? `Sugerido pelo tipo de OS: ${diasDoTipo === 0 ? "no dia agendado" : `${diasDoTipo} dia${diasDoTipo === 1 ? "" : "s"} após o agendamento`}.` : undefined}>
              <InputData aria-label="Prazo para concluir" value={form.prazoExecucao} onChange={(v) => { setPrazoMexido(true); setForm((f) => ({ ...f, prazoExecucao: v })); }} />
              {prazoMexido && prazoSugerido && form.prazoExecucao !== prazoSugerido && (
                <button type="button" onClick={() => setPrazoMexido(false)} className="text-xs font-medium text-acento hover:underline text-left" data-usar-prazo-sugerido>
                  Usar o prazo do tipo de OS ({prazoSugerido.split("-").reverse().join("/")})
                </button>
              )}
            </FormField>
          </FormGrid>
          <FormGrid>
            <FormField label="Prioridade" required>
              <Select value={form.prioridade} onChange={(e) => setForm((f) => ({ ...f, prioridade: e.target.value }))}>
                {Object.entries(LABELS_PRIORIDADE).map(([v, l]) => (<option key={v} value={v}>{l}</option>))}
              </Select>
            </FormField>
            <MarcadoresOs osId={null} iniciais={marcadores} podeEditar podeCadastrar={podeEditarOs} onMudar={setMarcadores} classeRotulo="font-medium text-ink" />
          </FormGrid>
          {/* Só com contrato (é ele que promete prazo de atendimento) */}
          {form.contratoId && (
            <div className="space-y-3" data-chamado-do-cliente>
              <FormGrid>
                {/* O mesmo nome da OS aberta (Field, linha 158) */}
                <FormField label="Acordo de atendimento" hint={chamado ? "Chamado do cliente: o prazo conta a partir de agora." : undefined}>
                  <Select value={chamado ? "contrato" : ""} onChange={(e) => setChamado(e.target.value === "contrato")} data-e-chamado>
                    <option value="">Sem acordo</option>
                    <option value="contrato">Prazo do contrato</option>
                  </Select>
                </FormField>
                {chamado && (
                  <FormField label="Chamado aberto em" hint="Preenchido pelo sistema ao salvar. Não pode ser alterado.">
                    {/* Travado: quem preenche é o sistema, então não há hora inválida para avisar ao formulário */}
                    <InputDataHora aria-label="Chamado aberto em" disabled value={new Date(agora).toISOString()} onChange={() => {}} onProblema={() => {}} />
                  </FormField>
                )}
              </FormGrid>
            </div>
          )}
        </FormSection>
        </div>

        {/* Como no Field: a descrição, obrigatória, vem junto dos dados da OS e antes dos equipamentos */}
        <FormSection title="Descrição">
          <FormField label="Descreva o serviço ou problema" required name="descricao" hint={textoContador(form.descricao, DESCRICAO_OS_MAX)}>
            <Textarea value={form.descricao} onChange={(e) => setForm((f) => ({ ...f, descricao: e.target.value.slice(0, DESCRICAO_OS_MAX) }))} rows={4} />
          </FormField>
          <FormField label="Observações" dica="Aparece no relatório que o cliente recebe.">
            <Textarea value={form.observacoes} onChange={(e) => setForm((f) => ({ ...f, observacoes: e.target.value }))} rows={2} />
          </FormField>
        </FormSection>

        {/* Campo-ponte: sem o módulo Equipamentos, a seção inteira some da Nova OS */}
        {temEquipamentos && (
          <FormSection title="Equipamentos atendidos" dica={DICA_EQUIPAMENTOS}>
            {atendidos.length > 0 && (
              <div data-equipamentos-escolhidos>
                <p className="text-xs font-medium text-ink-muted mb-1.5" data-qtd-atendidos>
                  {atendidos.length === 1 ? "1 equipamento selecionado" : `${atendidos.length} equipamentos selecionados`}
                </p>
                <ul className="divide-y divide-surface-linha rounded-lg border border-surface-border bg-white">
                  {(verTodosAtendidos ? atendidos : atendidos.slice(0, 5)).map((e) => (
                    <li key={e.id} className="flex items-center gap-3 px-3 py-2" data-equipamento-escolhido={e.id}>
                      <Wrench className="w-4 h-4 text-ink-subtle shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm text-ink truncate">{rotuloEquipamento(e)}</span>
                        <span className="block text-xs text-ink-muted truncate">{detalheEquipamento(e, true)}</span>
                      </span>
                      <EditarNoContexto id={e.id} rotulo={`Editar o equipamento ${rotuloEquipamento(e)}`}
                        edicao={EQUIPAMENTO.edicao<EquipamentoResumo>((novo) => setAtendidos((l) => l.map((x) => (x.id === novo.id ? { ...x, ...novo } : x))))} />
                      <button type="button" onClick={() => setAtendidos((l) => l.filter((x) => x.id !== e.id))}
                        aria-label={`Tirar ${rotuloEquipamento(e)} da OS`} className="p-1 rounded text-ink-subtle hover:text-atrasado hover:bg-atrasado-claro">
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
                {atendidos.length > 5 && (
                  <button type="button" onClick={() => setVerTodosAtendidos((v) => !v)} className="mt-1.5 text-xs font-semibold text-acento hover:underline" data-ver-todos-atendidos>
                    {verTodosAtendidos ? "Mostrar menos" : `Mostrar todos (${atendidos.length})`}
                  </button>
                )}
              </div>
            )}
            <div>
              <Button
                type="button" variant="secondary" data-vincular-equipamento aria-describedby={avisoSemCliente ? "aviso-sem-cliente" : undefined}
                onClick={() => { if (!clienteId) { setAvisoSemCliente(true); return; } setGavetaAberta(true); }}
              >
                <Link2 className="w-4 h-4" aria-hidden="true" /> {atendidos.length ? "Editar equipamentos" : "Vincular equipamento"}
              </Button>
              {avisoFormulario && <p className="mt-2 text-xs text-ink-muted" data-formulario-obrigatorio>{avisoFormulario}</p>}
              {avisoSemCliente && !clienteId && (
                <p id="aviso-sem-cliente" role="alert" data-aviso-sem-cliente className="mt-2 text-xs text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2">
                  {escolhaCliente ? "Cadastro ainda sem equipamentos. O vínculo é feito na OS, depois de salvar."
                    : <>Selecione o <strong>cliente</strong> antes: os equipamentos vêm dos locais dele.</>}
                </p>
              )}
            </div>
            {clienteId && (
              <GavetaEquipamentos
                aberto={gavetaAberta} onFechar={() => setGavetaAberta(false)}
                clienteId={clienteId} unidadeId={form.unidadeId || null} unidades={unidades.map(UNIDADE.opcao)}
                selecionados={atendidos} onConfirmar={setAtendidos}
                criarLocal={async (v) => {
                  const u = await UNIDADE.criar(clienteId, v, unidades.length === 0);
                  setUnidades((l) => [...l, u]);
                  setForm((f) => ({ ...f, unidadeId: u.id }));
                  return UNIDADE.opcao(u);
                }}
              />
            )}
          </FormSection>
        )}

        {podeEditarOs && (
          <FormSection title={arquivos.length ? `Anexos (${arquivos.length})` : "Anexos"}>
            <AnexosNovaOs arquivos={arquivos} onChange={setArquivos} travado={salvando || !!criada} />
          </FormSection>
        )}
        </div>

        <div className="min-w-0 max-lg:contents lg:space-y-6" data-atividades-nova-os>
        {/* Lote 8: garantia do serviço anterior, do equipamento e das peças, antes de escolher quem executa */}
        <AvisoGarantiaNovaOs consulta={garantia} emGarantia={emGarantia && (garantiaVigente || garantiaCortesia)} onEmGarantia={(v) => { if (servicoDaGarantia !== garantiaMarcada) setMotivoCortesia(""); setGarantiaMarcada(v ? servicoDaGarantia : null); }}
          motivoCortesia={motivoCortesia} onMotivoCortesia={setMotivoCortesia}
          onUsarTecnico={execDoServico && !execucao.tecnicoIds.includes(tecnicoDoServico!) ? () => { setExecucao(execDoServico); setFaltaExecutor(false); } : null} />

        {/* Como no Field: o "Nova atividade" no alto da coluna, ao lado do título */}
        <div className="space-y-4" data-form-secao>
          <div className="flex items-center justify-between gap-3 pb-2 border-b border-surface-border">
            <h3 className="text-xs font-semibold text-ink-muted uppercase tracking-wider">{`Atividades (${outras.length + 1}/${MAX_ATIVIDADES_ABERTURA})`}</h3>
            {outras.length + 1 < MAX_ATIVIDADES_ABERTURA && (
              <Button type="button" variant="secondary" onClick={novaAtividade} data-nova-atividade>
                <Plus className="w-4 h-4" aria-hidden /> Nova atividade
              </Button>
            )}
          </div>
          <div className="rounded-lg border border-surface-border p-4 space-y-4" data-visita-nova="1" role="group" aria-label="Atividade 1">
            <p className="text-sm font-semibold text-ink">Atividade 1</p>
            {/* Data e hora da 1ª atividade (é ela que aparece no calendário) */}
            <FormField label="Agendar para" name="agendarPara" valor={agendarPara} dica="Data e hora da primeira atividade, exibidas na agenda. Já vem para hoje; dá para trocar ou deixar sem data."
              hint={agendarPara ? undefined : "Sem data, a OS não aparece no app do colaborador."}>
                <InputDataHora aria-label="Agendar para" value={agendarPara} horaPadrao={horaPadrao}
                  onChange={mudarAgenda} onProblema={aoProblemaHora} />
                {agendarPara && (
                  <button type="button" onClick={() => mudarAgenda("")} className="max-lg:min-h-11 text-xs font-medium text-acento hover:underline text-left" data-sem-data>Deixar sem data</button>
                )}
                {!agendarPara && (
                  <button type="button" onClick={() => mudarAgenda(agendaDeHoje(new Date(), horaPadrao))}
                    className="max-lg:min-h-11 text-xs font-medium text-acento hover:underline text-left" data-agendar-hoje>
                    Agendar para hoje
                  </button>
                )}
              </FormField>
          {/* O valor muda com as pessoas, o tipo de OS e a competência habilitada pelo atalho: qualquer troca tira o erro
              do campo (QA-36) */}
          <FormField label="Equipe ou colaboradores" required name="execucao"
            valor={`${tipoDoFiltro}|${execucao.tecnicoIds.join(",")}|${semCompetenciaNoTipo(execucao, opcoesExecucao.tecnicos, tipoDoFiltro).length}`}>
            <SeletorExecucao opcoes={opcoesExecucao} tipoOsId={tipoOsId} valor={execucao} onChange={(v) => { setExecucao(v); if (temExecutor(v)) setFaltaExecutor(false); }} erro={faltaExecutor} enxuto doContrato={doContrato.doContrato} />
            <LinhaDoContrato texto={doContrato.texto} />
            {sugestoes.executor && execSugerido && (
              <Sugestao oQue="executor" atributo="executor" nome={sugestoes.executor.nome} vezes={sugestoes.executor.vezes}
                escondida={temExecutor(execucao)} onUsar={() => { setExecucao(execSugerido); setFaltaExecutor(false); }} />
            )}
          </FormField>
            <AvisoConflito quando={agendarPara} tecnicoIds={execucao.tecnicoIds} duracaoMin={detalhes.duracaoMin} />
            <QuemEstaLivre quando={agendarPara} tipoOsId={tipoDoFiltro} unidadeId={form.unidadeId} duracaoMin={detalhes.duracaoMin} escolhido={temExecutor(execucao)}
              urgente={form.prioridade === "URGENTE"} onAgora={mudarAgenda}
              onEscolher={(id) => { const v = aplicarExecutor({ tipo: "tecnico", id }, opcoesExecucao, tipoDoFiltro); if (v) { setExecucao(v); setFaltaExecutor(false); } }} />
            <DetalhesDaVisita valor={detalhes} onChange={(d) => setDetalhes((x) => ({ ...x, ...d }))} classificacoes={classificacoes} />
          </div>
          {outras.map((v, i) => (
            <CartaoVisita doContrato={doContrato.doContrato} key={v.chave} numero={i + 2} visita={v} tipoOsId={tipoOsId} opcoes={opcoesExecucao} horaPadrao={horaPadrao} classificacoes={classificacoes}
              onChange={(m) => mudarOutra(v.chave, m)} onExcluir={() => setOutras((l) => l.filter((x) => x.chave !== v.chave))} />
          ))}
        </div>
        </div>
        </div>

        <RodapeTelaCheia>
          <div className="flex items-center justify-end gap-3" data-rodape-os="tela-cheia">
            <SairDaTela aoSairFora={() => router.back()} />
            <Button loading={salvando || envio.enviando} onClick={salvar}>{criada ? "Ver ordem de serviço" : "Abrir ordem de serviço"}</Button>
          </div>
        </RodapeTelaCheia>
      </div>
    </div>
    </ErrosDoFormulario>
    </TelaCheia>
  );
}
