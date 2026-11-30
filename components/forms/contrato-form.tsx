"use client";

import { DICA_PRAZO_ATENDIMENTO, PrazosAtendimento } from "@/components/contratos/prazos-atendimento";
import { JORNADA_PADRAO, regrasAtendimentoSchema, rotuloDaJornada, type RegraAtendimento } from "@/lib/atendimento/prazo";
import { prazosDoFormulario, prazosParaOFormulario, type PrazosDoFormulario } from "@/lib/atendimento/formulario";
import { useState, useEffect, useRef } from "react";
import { useForm, Controller } from "react-hook-form";
import { SelectCadastroRapido, CadastroRapidoModal, usePodeCriar, type CampoRapido, type PermissaoCriar } from "@/components/ui/select-cadastro-rapido";
import { CLIENTE, RESPONSAVEL_TECNICO, UNIDADE } from "@/components/cadastro-rapido/definicoes";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import { contratoSchema, MAX_DESCRICAO_SERVICOS, type ContratoInput } from "@/lib/validations";
import { novoLocalDoCliente, temEndereco, textoEndereco, unidadeDoCliente, type EnderecoCliente, type NovoLocal } from "@/lib/contratos/local-padrao";
import { descricaoContratoDaObra, idsDaUrl, origemObraDaUrl } from "@/lib/projetos/sugestao";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormSection, FormGrid } from "@/components/ui/form-field";
import { ErrosDoFormulario, IndicadorErroAba, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { toast } from "@/components/ui/avisos";
import { ContratoDocumentos } from "@/components/forms/contrato-documentos";
import { RecorrenciaLocais, type LocalConfig } from "@/components/forms/recorrencia-locais";
import {
  LABELS_PERIODICIDADE, LABELS_TIPO_CONTRATO, LABELS_STATUS_CONTRATO, COR_STATUS_CONTRATO, STATUS_CONTRATO_FORM,
  LABELS_AJUSTE_FIM_SEMANA, LABELS_TIPO_VENCIMENTO, LABELS_INDICE_REAJUSTE, LABELS_MES,
  formatarMoeda, formatarData, formatarDataHora, cn,
} from "@/lib/utils";
import type { Contrato, Tecnico, Unidade } from "@prisma/client";
import {
  FileText, ClipboardList, HardHat, MapPin, TrendingUp, BellRing, Settings2,
  Paperclip, Repeat, StickyNote, Building2, FileCheck, Wand2, DollarSign,
  Plus, CalendarDays, ChevronDown, CheckCircle2, PauseCircle, RefreshCw, XCircle, History, User, Trash2, SlidersHorizontal, Timer,
  Loader2,
} from "lucide-react";
import { chaveDiaCivil, diaCivilDeChave, diasAteDiaCivil, partesBR } from "@/lib/fuso";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { InputData } from "@/components/ui/input-data";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { PreviaCobrancaContrato } from "@/components/contratos/previa-cobranca";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { AvisosImpacto } from "@/components/ui/inativar-registro";
import { AtalhoDocumentacao } from "@/components/documentacao/atalho-documentacao";
import { SomenteLeitura } from "@/components/config/permissao-config";
import { PERIODICIDADES_COBRANCA, passoCobranca, textoFrequencia } from "@/lib/financeiro/contrato-previsao";
import { proximoAniversario, sugestaoReajuste, textoCompetencia, valorReajustado, percentualDe } from "@/lib/contratos/reajuste";
import Link from "next/link";
import { DICA_MODO, DICA_SEM_MODO, MODOS_MATERIAIS_CAMPO, ROTULO_CAMPO_CONTRATO, ROTULO_MODO, ROTULO_SEM_MODO, modoPadraoDoContrato, type ModoMateriaisCampo } from "@/lib/contratos/materiais-campo";

// Opções de mudança de status oferecidas no cabeçalho (ícone, cor e descrição).
const STATUS_OPCOES: { valor: string; label: string; descricao: string; icone: any; cor: string }[] = [
  { valor: "ATIVO", label: "Ativo", descricao: "Contrato vigente e em execução", icone: CheckCircle2, cor: "text-success-600" },
  { valor: "SUSPENSO", label: "Suspenso", descricao: "Pausado temporariamente", icone: PauseCircle, cor: "text-atencao-texto" },
  { valor: "EM_RENOVACAO", label: "Em renovação", descricao: "Em processo de renovação", icone: RefreshCw, cor: "text-acento" },
  { valor: "ENCERRADO", label: "Encerrado", descricao: "Encerrado naturalmente ao fim da vigência", icone: FileCheck, cor: "text-ink-muted" },
  { valor: "CANCELADO", label: "Cancelado", descricao: "Cancelado antes do prazo", icone: XCircle, cor: "text-atrasado" },
];

// Endereço novo no contrato: campos do cadastro rápido de unidade + bairro/complemento (o painel antigo os tinha)
const CAMPOS_UNIDADE_CONTRATO: CampoRapido[] = [
  ...UNIDADE.campos,
  { nome: "bairro", label: "Bairro", colunas: 3 },
  { nome: "complemento", label: "Complemento", colunas: 3 },
];
const PERMISSAO_UNIDADE_CONTRATO: PermissaoCriar = [
  { modulo: "clientes", acao: "editar" },
  { modulo: "contratos", acao: "criar" },
  { modulo: "contratos", acao: "editar" },
];

function toDateInput(date: Date | null | undefined) {
  return date ? chaveDiaCivil(date) : "";
}

type ClienteItem = { id: string; nome: string; nomeFantasia?: string | null };
type ResponsavelItem = Pick<Tecnico, "id" | "nome" | "crea">;
type AnexoItem = { id: string; nome: string; tipo: string; tamanho: number; categoria?: string | null; criadoEm: string | Date };
type ReajusteItem = {
  id: string; data: string | Date; indice: string; percentual: any; valorAnterior: any; valorNovo: any;
  anoReferencia?: number | null; situacao?: string; motivo?: string | null; usuario?: { nome: string } | null;
};
type HistoricoStatusItem = { id: string; statusAnterior: string; statusNovo: string; motivo: string | null; createdAt: string | Date; usuario?: { id: string; nome: string } | null };
type RecorrenciaLocalItem = { unidadeId: string; ativa: boolean; frequencia: string | null; tipoOsId: string | null; tecnicoId: string | null; dataPrimeiraOs: string | Date | null };

interface ContratoComRelacoes extends Contrato {
  unidades?: Array<{ unidade: Unidade }>;
  responsavelTecnico?: ResponsavelItem | null;
  anexos?: AnexoItem[];
  reajustes?: ReajusteItem[];
  historicoStatus?: HistoricoStatusItem[];
  recorrenciasLocais?: RecorrenciaLocalItem[];
  prazosAtendimento?: RegraAtendimento[];
}

interface ContratoFormProps {
  initialData?: ContratoComRelacoes;
  somenteLeitura?: boolean;
  /** COM-1.2: o vendedor do contrato (travado, com o "Trocar" para quem pode), mostrado no cabeçalho */
  vendedor?: React.ReactNode;
  /** O horário comercial da empresa, por extenso (Configurações › Horário comercial) */
  horarioComercial?: string;
  /** PJ4.2 (item 17): a regra de cobrança de materiais da empresa (o padrão do contrato novo) */
  regraMateriaisEmpresa?: "INCLUSO" | "A_PARTE";
}

function Painel({ ativo, id, children }: { ativo: boolean; id: string; children: React.ReactNode }) {
  return <div className={cn("space-y-8", !ativo && "hidden")} data-painel-contrato={id} data-aba-painel={id} role="tabpanel" hidden={!ativo}>{children}</div>;
}

/**
 * As 5 abas do contrato (antes eram 10). O que saiu do formulário: NFS-e (serviços da nota,
 * período de referência, nº do contrato e vencimento na descrição, "exibir RT na NFS-e"),
 * itens inclusos e visitas. Tipo e periodicidade CONTINUAM (faturamento, relatório, filtro e
 * ficha do cliente usam), recolhidos em "Mais opções".
 */
export const ABAS_CONTRATO = [
  { id: "contrato", label: "Contrato", icone: FileText },
  { id: "escopo", label: "Escopo e locais", icone: ClipboardList },
  { id: "recorrencia", label: "Recorrência de OS", icone: Repeat },
  { id: "rt", label: "Responsável técnico e documentos", icone: HardHat },
  { id: "gestao", label: "Gestão", icone: Settings2 },
] as const;
type AbaContrato = (typeof ABAS_CONTRATO)[number]["id"];

// Campo → aba: o ponto vermelho da aba e o "abre a aba sozinha" (ERRO NO CAMPO)
const CAMPO_ABA: Record<string, AbaContrato> = {
  clienteId: "contrato", numero: "contrato", tipo: "contrato", status: "contrato", periodicidade: "contrato",
  valorMensal: "contrato", valorTotal: "contrato", dataInicio: "contrato", dataFim: "contrato",
  diaFaturamento: "contrato", servicoId: "contrato", diasAposVencimento: "contrato", diaFixoMes: "contrato", ajusteFinsDeSemana: "contrato",
  descricaoServicos: "escopo", unidadeIds: "escopo", prazosAtendimento: "escopo", recorrenciasLocais: "recorrencia",
  artNumero: "rt", artVencimento: "rt", responsavelTecnicoId: "rt",
  reajusteIndice: "gestao", reajustePercentual: "gestao", reajusteMesAniversario: "gestao", reajusteNotificarDias: "gestao",
  alertaDias: "gestao", renovacaoMeses: "gestao", notificarClienteDias: "gestao", observacoes: "gestao",
};
/** Campos que ficam em "Mais opções" (a seção abre sozinha se um deles tiver erro) */
const CAMPOS_MAIS_OPCOES = ["tipo", "ajusteFinsDeSemana", "nfseReferencia"];

/**
 * `somenteLeitura`: quem tem "Contratos › visualizar" mas não "Contratos › editar" abre a ficha,
 * lê tudo e não encontra caminho nenhum que o servidor fosse recusar (o PUT exige editar).
 */
export function ContratoForm({ initialData, somenteLeitura = false, horarioComercial = rotuloDaJornada(JORNADA_PADRAO), vendedor, regraMateriaisEmpresa = "INCLUSO" }: ContratoFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isEditing = !!initialData;
  const clienteIdParam = searchParams.get("clienteId") ?? "";
  // O-5 (PR D): a sugestão da obra entregue abre o contrato novo com os locais dos equipamentos e a obra de origem
  const unidadeIdsParam = isEditing || !clienteIdParam ? [] : idsDaUrl(searchParams.get("unidadeIds"));
  const origemObra = isEditing ? null : origemObraDaUrl(searchParams.get("origemObra"));
  const [aba, setAba] = useState<AbaContrato>("contrato");
  const [maisOpcoes, setMaisOpcoes] = useState(false);

  const [clientes, setClientes] = useState<ClienteItem[]>([]);
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [responsaveis, setResponsaveis] = useState<ResponsavelItem[]>([]);
  const [tiposOs, setTiposOs] = useState<{ id: string; nome: string }[]>([]);
  const [tecnicos, setTecnicos] = useState<{ id: string; nome: string }[]>([]);
  const [clienteIdSelecionado, setClienteIdSelecionado] = useState(initialData?.clienteId ?? clienteIdParam);
  const [gerandoNumero, setGerandoNumero] = useState(false);

  // Gerenciamento de status (cabeçalho + histórico)
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [statusAlvo, setStatusAlvo] = useState<string | null>(null);
  const [motivoStatus, setMotivoStatus] = useState("");
  // O que a troca faria agora (saída de Ativo: OS agendadas e previsões canceladas), antes de confirmar
  const [impactoStatus, setImpactoStatus] = useState<{ avisos: string[] } | "carregando" | null>(null);
  const [salvandoStatus, setSalvandoStatus] = useState(false);
  const [historicoStatus, setHistoricoStatus] = useState<HistoricoStatusItem[]>(initialData?.historicoStatus ?? []);

  // Recorrência de OS por local (config fora do RHF, indexada por unidadeId)
  const [recLocais, setRecLocais] = useState<Record<string, LocalConfig>>(() => {
    const o: Record<string, LocalConfig> = {};
    for (const r of initialData?.recorrenciasLocais ?? []) {
      o[r.unidadeId] = {
        ativa: r.ativa,
        frequencia: r.frequencia ?? "MENSAL",
        tipoOsId: r.tipoOsId ?? "",
        tecnicoId: r.tecnicoId ?? "",
        dataPrimeiraOs: r.dataPrimeiraOs ? chaveDiaCivil(r.dataPrimeiraOs) : "",
      };
    }
    return o;
  });
  function onChangeRecLocal(unidadeId: string, patch: Partial<LocalConfig>) {
    setRecLocais((s) => {
      const atual: LocalConfig = s[unidadeId] ?? { ativa: false, frequencia: "MENSAL", tipoOsId: "", tecnicoId: "", dataPrimeiraOs: "" };
      return { ...s, [unidadeId]: { ...atual, ...patch } };
    });
  }

  // 1º local coberto = endereço do cadastro do cliente (sugerido ao abrir; removível; nunca duplica)
  // Prazo de atendimento prometido ao cliente (por prioridade do chamado)
  const [prazosAtendimento, setPrazosAtendimento] = useState<PrazosDoFormulario>(() => prazosParaOFormulario(initialData?.prazosAtendimento));
  const [erroPrazos, setErroPrazos] = useState("");
  const [enderecoCliente, setEnderecoCliente] = useState<{ clienteId: string; end: EnderecoCliente } | null>(null);
  const [localPendente, setLocalPendente] = useState<NovoLocal | null>(null);
  const localSugeridoPara = useRef<string | null>(null);

  // Novo endereço inline (aba Locais)
  // Novo endereço (local coberto) pelo cadastro rápido compartilhado
  const [novaUnidade, setNovaUnidade] = useState(false);
  // Criar endereço aqui já era permitido a quem cuida do contrato; mantém isso e soma quem edita clientes
  const podeCriarUnidade = usePodeCriar(PERMISSAO_UNIDADE_CONTRATO);

  const unidadeIdsIniciais = initialData?.unidades?.map((u) => u.unidade.id) ?? [];

  const {
    register, handleSubmit, control, watch, setValue,
    formState: { errors, isSubmitting },
  } = useForm<ContratoInput>({
    resolver: zodResolver(contratoSchema),
    // O foco no 1º erro é do padrão do formulário (abre a aba certa antes de focar)
    shouldFocusError: false,
    defaultValues: initialData
      ? {
          clienteId: initialData.clienteId,
          numero: initialData.numero,
          tipo: initialData.tipo,
          status: initialData.status,
          // D1: o seletor de cobrança só tem mensal…anual; semanal/quinzenal (de antes) cobram como mensal
          periodicidade: (PERIODICIDADES_COBRANCA as readonly string[]).includes(initialData.periodicidade) ? initialData.periodicidade : "MENSAL",
          valorMensal: initialData.valorMensal ? Number(initialData.valorMensal) : undefined,
          valorTotal: initialData.valorTotal ? Number(initialData.valorTotal) : undefined,
          dataInicio: toDateInput(initialData.dataInicio),
          dataFim: toDateInput(initialData.dataFim),
          diaVencimento: initialData.diaVencimento ?? undefined,
          artNumero: initialData.artNumero ?? "",
          responsavelTecnicoId: initialData.responsavelTecnicoId ?? "",
          observacoes: initialData.observacoes ?? "",
          unidadeIds: unidadeIdsIniciais,
          recorrencia: initialData.recorrencia ?? false,
          frequenciaRecorrencia: initialData.frequenciaRecorrencia ?? null,
          diaRecorrencia: initialData.diaRecorrencia ?? null,
          fimSemanaRecorrencia: initialData.fimSemanaRecorrencia ?? null,
          tipoOsRecorrenciaId: initialData.tipoOsRecorrenciaId ?? "",
          tecnicoRecorrenciaId: initialData.tecnicoRecorrenciaId ?? "",
          // Faturamento
          faturamentoAdicionais: (initialData as any).faturamentoAdicionais ?? "SEPARADO",
          // PJ4.2 (item 17): o contrato que nunca escolheu fica "como antes" (nulo)
          materiaisCampo: (initialData as any).materiaisCampo ?? null,
          faturamentoAutomatico: initialData.faturamentoAutomatico ?? false,
          aprovacaoAutomatica: initialData.aprovacaoAutomatica ?? false,
          reembolsaDespesas: initialData.reembolsaDespesas ?? false,
          emitirNfseAuto: initialData.emitirNfseAuto ?? false,
          emitirBoletoAuto: initialData.emitirBoletoAuto ?? false,
          nfseReferencia: initialData.nfseReferencia ?? "CORRENTE",
          diaFaturamento: initialData.diaFaturamento ?? undefined,
          servicoId: (initialData as { servicoId?: string | null }).servicoId ?? "",
          tipoVencimento: initialData.tipoVencimento ?? undefined,
          diasAposVencimento: initialData.diasAposVencimento ?? undefined,
          diaFixoMes: initialData.diaFixoMes ?? undefined,
          ajusteFinsDeSemana: initialData.ajusteFinsDeSemana ?? undefined,
          // Escopo
          descricaoServicos: initialData.descricaoServicos ?? "",
          // RT
          artVencimento: toDateInput(initialData.artVencimento),
          exibirRTPDF: initialData.exibirRTPDF ?? false,
          // Reajuste
          reajusteAtivo: initialData.reajusteAtivo ?? false,
          reajusteIndice: initialData.reajusteIndice ?? undefined,
          reajustePercentual: initialData.reajustePercentual ? Number(initialData.reajustePercentual) : undefined,
          reajusteMesAniversario: initialData.reajusteMesAniversario ?? undefined,
          reajusteNotificar: initialData.reajusteNotificar ?? false,
          reajusteNotificarDias: initialData.reajusteNotificarDias ?? undefined,
          // Alertas
          alertaDias: initialData.alertaDias ?? 30,
          renovacaoAutomatica: initialData.renovacaoAutomatica ?? false,
          renovacaoMeses: initialData.renovacaoMeses ?? undefined,
          notificarClienteRenovacao: initialData.notificarClienteRenovacao ?? false,
          notificarClienteDias: initialData.notificarClienteDias ?? undefined,
          alertaEmailCliente: initialData.alertaEmailCliente ?? false,
        }
      : {
          clienteId: clienteIdParam || undefined,
          ...(origemObra ? { descricaoServicos: descricaoContratoDaObra(origemObra) } : {}),
          status: "ATIVO",
          // Tipo continua obrigatório no banco: o padrão evita que a seção recolhida trave o cadastro
          tipo: "MANUTENCAO_PREVENTIVA",
          periodicidade: "MENSAL",
          unidadeIds: [],
          numero: "CT-",
          recorrencia: false,
          faturamentoAdicionais: "SEPARADO",
          // PJ4.2 (item 17): o contrato novo já traz a opção da regra da empresa (o cliente ajusta ao ser escolhido)
          materiaisCampo: modoPadraoDoContrato(regraMateriaisEmpresa, null),
          faturamentoAutomatico: false,
          aprovacaoAutomatica: false,
          reembolsaDespesas: false,
          emitirNfseAuto: false,
          emitirBoletoAuto: false,
          nfseReferencia: "CORRENTE",
          diaFaturamento: undefined,
          tipoVencimento: "DIAS_APOS_FATURAMENTO",
          ajusteFinsDeSemana: "MANTER",
          exibirRTPDF: false,
          reajusteAtivo: false,
          reajusteNotificar: false,
          alertaDias: 30,
          renovacaoAutomatica: false,
          notificarClienteRenovacao: false,
          alertaEmailCliente: false,
        },
  });
  // ERRO NO CAMPO: os erros do zod + os da tela/servidor no mesmo lugar; o 1º erro abre a aba (e o "Mais opções") e recebe o foco
  const erros = useErrosDoFormulario({
    rhf: errors, abaDoCampo: CAMPO_ABA, abrirAba: (a) => setAba(a as AbaContrato),
    abrirSecao: (c) => { if (CAMPOS_MAIS_OPCOES.includes(c)) setMaisOpcoes(true); },
  });

  const recorrenciaAtiva = watch("recorrencia");
  const reajusteAtivo = watch("reajusteAtivo");
  const reajusteIndiceVal = watch("reajusteIndice");
  const renovacaoAtiva = watch("renovacaoAutomatica");
  const notificarRenov = watch("notificarClienteRenovacao");
  const reajusteNotificarVal = watch("reajusteNotificar");
  const reajustePercentualVal = watch("reajustePercentual");
  const reajusteMesVal = watch("reajusteMesAniversario");
  const reajusteNotificarDiasVal = watch("reajusteNotificarDias");
  const tipoVencimentoVal = watch("tipoVencimento");
  const faturamentoAdicionaisVal = watch("faturamentoAdicionais");
  const materiaisCampoVal = watch("materiaisCampo") as ModoMateriaisCampo | null | undefined;
  // O contrato que já existia sem a opção mostra "Como antes" (a opção some depois que ele escolhe e salva)
  const semModoNoInicio = !!initialData && !(initialData as any).materiaisCampo;
  const tocouMateriais = useRef(false);
  const statusVal = watch("status");
  const dataInicioVal = watch("dataInicio");
  const dataFimVal = watch("dataFim");
  const valorMensalVal = watch("valorMensal");
  const servicoIdVal = watch("servicoId");
  const descricaoVal = watch("descricaoServicos") ?? "";

  useEffect(() => {
    fetch("/api/clientes").then((r) => r.json()).then((d) => setClientes(Array.isArray(d) ? d : [])).catch(() => {});
    fetch("/api/tecnicos?tipo=RESPONSAVEL_TECNICO").then((r) => r.json()).then((d) => setResponsaveis(Array.isArray(d) ? d : [])).catch(() => {});
    fetch("/api/tipos-os").then((r) => r.json()).then((d) => setTiposOs(Array.isArray(d) ? d : [])).catch(() => {});
    fetch("/api/tecnicos").then((r) => r.json()).then((d) => setTecnicos(Array.isArray(d) ? d : [])).catch(() => {});
  }, []);

  const [unidadesDe, setUnidadesDe] = useState<string | null>(null);
  useEffect(() => {
    if (!clienteIdSelecionado) { setUnidades([]); setUnidadesDe(null); return; }
    fetch(`/api/unidades?clienteId=${clienteIdSelecionado}`).then((r) => r.json())
      .then((d) => { setUnidades(Array.isArray(d) ? d : []); setUnidadesDe(clienteIdSelecionado); }).catch(() => {});
    // Endereço do cadastro do cliente (para o 1º local coberto)
    fetch(`/api/clientes/${clienteIdSelecionado}`).then((r) => (r.ok ? r.json() : null))
      .then((c) => {
        if (!c?.id) return;
        setEnderecoCliente({ clienteId: c.id, end: c });
        // PJ4.2 (item 17): no contrato novo, a opção do material segue o jeito de faturar do cliente (até alguém mexer)
        if (!initialData && !tocouMateriais.current) setValue("materiaisCampo", modoPadraoDoContrato(regraMateriaisEmpresa, c.tipoFaturamento));
      }).catch(() => {});
  }, [clienteIdSelecionado]);

  // O-5 (PR D): os locais vindos da URL entram quando os locais do cliente chegam (só os deste cliente); com eles, o
  // endereço do cliente não é sugerido
  const locaisDaUrlAplicados = useRef(false);
  useEffect(() => {
    if (locaisDaUrlAplicados.current || !unidadeIdsParam.length || unidadesDe !== clienteIdParam || clienteIdSelecionado !== clienteIdParam) return;
    locaisDaUrlAplicados.current = true;
    const doCliente = unidadeIdsParam.filter((id) => unidades.some((u) => u.id === id));
    if (!doCliente.length) return;
    localSugeridoPara.current = clienteIdParam;
    setValue("unidadeIds", doCliente);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unidadesDe, unidades]);

  // Ao abrir o contrato SEM locais: o 1º local vem do endereço do cliente. Se o cliente já tem um
  // local com esse endereço, é ele que entra (não duplica); senão, fica pendente e é criado ao salvar.
  // Uma vez por cliente: se a pessoa excluir, não volta.
  useEffect(() => {
    if (!clienteIdSelecionado || unidadesDe !== clienteIdSelecionado || enderecoCliente?.clienteId !== clienteIdSelecionado) return;
    if (localSugeridoPara.current === clienteIdSelecionado) return;
    localSugeridoPara.current = clienteIdSelecionado;
    const atuais = (watch("unidadeIds") ?? []) as string[];
    if (atuais.length > 0 || !temEndereco(enderecoCliente.end)) return;
    const existente = unidadeDoCliente(unidades, enderecoCliente.end);
    if (existente) setValue("unidadeIds", [existente.id]);
    else if (podeCriarUnidade) setLocalPendente(novoLocalDoCliente(enderecoCliente.end));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteIdSelecionado, unidadesDe, enderecoCliente, podeCriarUnidade]);

  async function gerarNumero() {
    setGerandoNumero(true);
    try {
      const res = await fetch("/api/contratos/proximo-numero");
      if (res.ok) { const d = await res.json(); if (d.numero) setValue("numero", d.numero); }
    } catch {} finally { setGerandoNumero(false); }
  }

  function abrirConfirmacaoStatus(status: string) {
    setStatusMenuOpen(false);
    setMotivoStatus("");
    setStatusAlvo(status);
    setImpactoStatus("carregando");
    fetch(`/api/contratos/${initialData!.id}/impacto?status=${encodeURIComponent(status)}`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => null); setImpactoStatus(r.ok && d ? { avisos: d.avisos ?? [] } : { avisos: [] }); })
      .catch(() => setImpactoStatus({ avisos: [] }));
  }

  async function confirmarStatus() {
    if (!statusAlvo || !isEditing) return;
    setSalvandoStatus(true);
    try {
      const res = await fetch(`/api/contratos/${initialData!.id}/status`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: statusAlvo, motivo: motivoStatus || undefined }),
      });
      if (!res.ok) { erros.erroDaApi(await res.json().catch(() => ({})), "Erro ao alterar status."); setStatusAlvo(null); return; }
      const data = await res.json();
      setValue("status", statusAlvo as any);
      if (data.historico) setHistoricoStatus((prev) => [data.historico, ...prev]);
      toast(`Status alterado para “${LABELS_STATUS_CONTRATO[statusAlvo] ?? statusAlvo}”.`);
      setStatusAlvo(null);
    } catch { erros.definirGeral("Erro de conexão."); erros.focar(); } finally { setSalvandoStatus(false); }
  }

  // Meses COBRADOS na vigência (CO4): fim no aniversário do início conta até o mês anterior
  // (01/01 → 01/01 do ano seguinte = 12 meses); qualquer dia depois disso inclui o mês do fim.
  const mesesVigencia = (() => {
    if (!dataInicioVal || !dataFimVal) return null;
    const a = new Date(`${dataInicioVal}T00:00:00`);
    const b = new Date(`${dataFimVal}T00:00:00`);
    if (b < a) return null;
    const diff = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
    return b.getDate() < a.getDate() ? diff : b.getDate() === a.getDate() ? Math.max(diff, 1) : diff + 1;
  })();
  const valorMensalNum = typeof valorMensalVal === "number" && !isNaN(valorMensalVal) ? valorMensalVal : null;
  // D1: o valor é o de CADA cobrança; o total = valor × cobranças na vigência (1 a cada N meses)
  const passo = passoCobranca(watch("periodicidade"));
  const cobrancasNaVigencia = mesesVigencia != null ? Math.ceil(mesesVigencia / passo) : null;
  const valorTotalCalc = valorMensalNum != null && cobrancasNaVigencia != null ? valorMensalNum * cobrancasNaVigencia : null;
  const { pode: podePerm } = usePermissoes();
  const podeAutomatizar = podePerm("financeiro", "medicoes");
  const faturamentoAutomaticoVal = !!watch("faturamentoAutomatico");
  const aprovacaoAutomaticaVal = !!watch("aprovacaoAutomatica");
  const reembolsaDespesasVal = !!watch("reembolsaDespesas");
  // PR3-B: NFS-e e boleto automáticos pedem também a permissão de emitir cada um à mão
  const podeNfseAuto = podeAutomatizar && podePerm("financeiro", "fiscal");
  const podeBoletoAuto = podeAutomatizar && podePerm("financeiro", "contasReceber");
  const emitirNfseAutoVal = !!watch("emitirNfseAuto");
  const emitirBoletoAutoVal = !!watch("emitirBoletoAuto");
  const duracaoTexto = mesesVigencia != null ? `${mesesVigencia} ${mesesVigencia === 1 ? "mês" : "meses"}` : "Indeterminado";


  // Zod recusou: os erros já estão nos campos (rhf); rola e foca o primeiro, abrindo a aba (e o "Mais opções") dele
  function onError(errs: typeof errors) {
    if (Object.keys(errs).some((c) => CAMPOS_MAIS_OPCOES.includes(c))) setMaisOpcoes(true);
    erros.definir({});
    erros.focar();
  }

  async function onSubmit(data: ContratoInput, continuar = false) {
    erros.limparTudo(); setErroPrazos("");
    // Prazo de atendimento: confere antes de enviar (a mesma regra que o servidor aplica)
    const prazos = regrasAtendimentoSchema.safeParse(prazosDoFormulario(prazosAtendimento));
    if (!prazos.success) {
      const msg = prazos.error.issues[0]?.message ?? "Prazo de atendimento inválido.";
      setErroPrazos(msg);
      erros.validar({ prazosAtendimento: msg });
      return;
    }
    // 1º local vindo do cadastro do cliente: cria o local agora (só se ainda não existir um igual)
    let unidadeIds = [...(data.unidadeIds ?? [])];
    if (localPendente && data.clienteId === clienteIdSelecionado) {
      const igual = unidadeDoCliente(unidades, { endereco: localPendente.logradouro, numero: localPendente.numero, cep: localPendente.cep, cidade: localPendente.cidade });
      try {
        const id = igual?.id ?? (await UNIDADE.criar(data.clienteId, { ...localPendente }, unidades.length === 0)).id;
        if (!unidadeIds.includes(id)) unidadeIds = [id, ...unidadeIds];
        setLocalPendente(null);
        setValue("unidadeIds", unidadeIds);
      } catch (e) { erros.validar({ unidadeIds: e instanceof Error ? e.message : "Não foi possível cadastrar o local do cliente." }); return; }
    }
    const recPayload = unidadeIds.map((unidadeId) => {
      const c = recLocais[unidadeId];
      return c ? { unidadeId, ativa: c.ativa, frequencia: c.frequencia || null, tipoOsId: c.tipoOsId || null, tecnicoId: c.tecnicoId || null, dataPrimeiraOs: c.dataPrimeiraOs || null } : null;
    }).filter(Boolean);
    const payload: any = {
      ...data,
      unidadeIds,
      // Valor total calculado automaticamente (valor mensal × meses de vigência)
      valorTotal: valorTotalCalc ?? undefined,
      // Recorrência de OS por local coberto
      recorrenciasLocais: recPayload,
      // Prazo de atendimento prometido, por prioridade do chamado
      prazosAtendimento: prazos.data,
      // Fallback: vencimento da ART = fim da vigência, se não informado
      artVencimento: data.artVencimento || data.dataFim || undefined,
    };
    try {
      const url = isEditing ? `/api/contratos/${initialData!.id}` : "/api/contratos";
      const res = await fetch(url, {
        method: isEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      // O erro do servidor cai no campo certo ({ erro, campos }: número repetido, cliente, prazos…)
      if (!res.ok) {
        const e = erros.erroDaApi(await res.json().catch(() => ({})), "Erro ao salvar contrato.");
        const doPrazo = Object.entries(e.campos).find(([k]) => k === "prazosAtendimento" || k.startsWith("prazosAtendimento."));
        if (doPrazo) setErroPrazos(doPrazo[1]);
        return;
      }
      const saved = await res.json().catch(() => ({}));
      if (continuar) {
        toast(isEditing ? "Contrato salvo." : "Contrato criado.");
        if (!isEditing && saved?.id) { router.push(`/contratos/${saved.id}/editar`); router.refresh(); }
        else router.refresh();
      } else {
        router.push("/contratos"); router.refresh();
      }
    } catch { erros.definirGeral("Erro de conexão. Tente novamente."); erros.focar(); }
  }


  const salvar = handleSubmit((d) => onSubmit(d, false), onError);
  const salvarEContinuar = handleSubmit((d) => onSubmit(d, true), onError);
  const titulo = isEditing ? (initialData?.numero || "Editar contrato") : "Novo contrato";

  function badgeVigencia(): { txt: string; cls: string } {
    if (!dataFimVal) return { txt: "Vigência indeterminada", cls: "bg-surface-linha text-ink-muted" };
    const dias = diasAteDiaCivil(diaCivilDeChave(dataFimVal))!; // pelo dia de Brasília
    if (dias < 0) return { txt: `Vencido há ${Math.abs(dias)} dias`, cls: "bg-atrasado-claro text-atrasado-texto" };
    if (dias <= 30) return { txt: `Vence em ${dias} dias`, cls: "bg-atencao-claro text-atencao-texto" };
    return { txt: `Vence em ${dias} dias`, cls: "bg-ok-claro text-ok-texto" };
  }
  const bv = badgeVigencia();

  // Locais cobertos atualmente selecionados (para a aba de recorrência por local)
  const unidadeIdsAtuais = (watch("unidadeIds") ?? []) as string[];
  const locaisCobertos = unidades.filter((u) => unidadeIdsAtuais.includes(u.id)).map((u) => ({ id: u.id, nome: u.nome }));

  // Atalho para enviar a documentação da equipe deste cliente. O contrato só vai junto quando está
  // ativo: é dos contratos ativos que a tela de envio tira "quem atende".
  const atalhoDocumentacao = (compact: boolean) => !isEditing ? null : (
    <AtalhoDocumentacao clienteId={initialData?.clienteId} contratoId={statusVal === "ATIVO" ? initialData?.id : null} compact={compact} />
  );

  const BotoesAcao = ({ compact = false }: { compact?: boolean }) => somenteLeitura ? (
    <div className="flex items-center gap-3 flex-wrap">
      {atalhoDocumentacao(compact)}
      <SomenteLeitura permissao="Contratos › editar" />
      <Link href="/contratos" className={cn("btn-secondary", compact && "px-3 py-1.5 text-xs")} data-voltar-contratos>Voltar</Link>
    </div>
  ) : (
    <div className="flex items-center gap-2 flex-wrap">
      {atalhoDocumentacao(compact)}
      {/* Link (não router.push): o aviso de sair sem salvar (components/ui/proteger-saida) só pergunta nos links */}
      <Link href="/contratos" className={cn("btn-secondary", compact && "px-3 py-1.5 text-xs")} data-cancelar-contrato>Cancelar</Link>
      <Button type="button" variant="outline" size={compact ? "sm" : "md"} loading={isSubmitting} onClick={salvarEContinuar}>
        <span className={compact ? "hidden lg:inline" : ""}>Salvar e continuar</span>
        <span className={compact ? "lg:hidden" : "hidden"}>Continuar</span>
      </Button>
      <Button type="button" variant="primary" size={compact ? "sm" : "md"} loading={isSubmitting} onClick={salvar}>
        <FileCheck className="w-4 h-4" /> Salvar
      </Button>
    </div>
  );

  // PR4 (D8): o próximo reajuste (ou o que está esperando decisão), pelas mesmas regras da lista "Reajustes"
  const proximoReajuste = (() => {
    const pct = percentualDe({ reajusteIndice: reajusteIndiceVal ?? null, reajustePercentual: reajustePercentualVal });
    if (!dataInicioVal || pct == null || !valorMensalNum) return null;
    const p = partesBR();
    const hoje = { ano: p.ano, mes: p.mes + 1, dia: p.dia };
    const c = {
      status: statusVal ?? "ATIVO", dataInicio: dataInicioVal, valorMensal: valorMensalNum, reajusteAtivo: true, reajusteIndice: "PERCENTUAL_FIXO",
      reajustePercentual: pct, reajusteMesAniversario: reajusteMesVal ? Number(reajusteMesVal) : null, reajusteAdiadoAte: initialData?.reajusteAdiadoAte ?? null,
    };
    const decididos = (initialData?.reajustes ?? []).map((r) => r.anoReferencia).filter((a): a is number => typeof a === "number");
    const s = isEditing ? sugestaoReajuste(c, decididos, hoje) : null;
    if (s && s.situacao !== "EM_BREVE") {
      return (
        <p className="text-sm text-atencao-texto" data-proximo-reajuste="pendente">
          Aniversário de {textoCompetencia(s.aniversario)}: {formatarMoeda(s.valorAtual)} → {formatarMoeda(s.valorNovo)}.{" "}
          <Link href="/contratos/reajustes" className="font-medium text-acento hover:underline">Decidir em Contratos › Reajustes</Link>
        </p>
      );
    }
    const prox = proximoAniversario(c, hoje); // sempre depois de hoje: nunca um ano já decidido
    return (
      <p className="text-sm text-ink-muted" data-proximo-reajuste="futuro">
        Próximo reajuste: {textoCompetencia(prox)} · {formatarMoeda(valorMensalNum)} → {formatarMoeda(valorReajustado(valorMensalNum, pct))}
      </p>
    );
  })();

  return (
    <ErrosDoFormulario valor={erros}>
    <form ref={erros.ref} onSubmit={salvar} className="min-h-full -m-6 bg-surface-page p-4 sm:p-6" noValidate>
      {/* Modal de confirmação de mudança de status */}
      {statusAlvo && (
        <div className="fixed inset-0 z-[70] bg-black/40 flex items-center justify-center p-4" onClick={() => !salvandoStatus && setStatusAlvo(null)}>
          <div className="bg-white rounded-card shadow-card-hover w-full max-w-md p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-ink">Mudar status para “{LABELS_STATUS_CONTRATO[statusAlvo] ?? statusAlvo}”?</h3>
            <p className="text-sm text-ink-muted">{STATUS_OPCOES.find((o) => o.valor === statusAlvo)?.descricao}</p>
            {impactoStatus === "carregando"
              ? <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Verificando o que muda…</p>
              : <AvisosImpacto avisos={impactoStatus?.avisos} />}
            <div>
              <label className="text-xs font-semibold text-ink">Motivo (opcional)</label>
              <Textarea value={motivoStatus} onChange={(e) => setMotivoStatus(e.target.value)} rows={3} placeholder="Ex: distrato solicitado pelo cliente, pausa por inadimplência…" />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setStatusAlvo(null)} disabled={salvandoStatus}>Cancelar</Button>
              <Button type="button" variant="primary" loading={salvandoStatus} disabled={impactoStatus === "carregando"} onClick={confirmarStatus}>Confirmar</Button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto space-y-5">
        {/* Cabeçalho fixo */}
        <div className="sticky top-0 z-30 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 bg-surface-page/90 backdrop-blur border-b border-surface-border">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap min-w-0">
              <h1 className="text-xl font-bold text-ink truncate">{titulo}</h1>
              {isEditing && !somenteLeitura ? (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setStatusMenuOpen((o) => !o)}
                    title="Mudar status do contrato"
                    className={cn("inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full transition-opacity hover:opacity-80", COR_STATUS_CONTRATO[statusVal] ?? "bg-surface-linha text-ink-muted")}
                  >
                    {LABELS_STATUS_CONTRATO[statusVal] ?? statusVal} <ChevronDown className="w-3 h-3" />
                  </button>
                  {statusMenuOpen && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setStatusMenuOpen(false)} />
                      <div className="absolute left-0 mt-2 z-50 w-72 bg-white border border-surface-border rounded-card shadow-card-hover p-1.5">
                        {/* Cancelar tem permissão própria (Contratos › Excluir): sem ela, a opção não aparece */}
                        {STATUS_OPCOES.filter((o) => o.valor !== "CANCELADO" || podePerm("contratos", "excluir")).map((o) => {
                          const atual = o.valor === statusVal;
                          return (
                            <button
                              key={o.valor} type="button" disabled={atual}
                              onClick={() => abrirConfirmacaoStatus(o.valor)}
                              className={cn("w-full flex items-start gap-2.5 p-2 rounded-lg text-left transition-colors", atual ? "opacity-50 cursor-default" : "hover:bg-surface-alt")}
                            >
                              <o.icone className={cn("w-4 h-4 mt-0.5 shrink-0", o.cor)} />
                              <span className="min-w-0">
                                <span className="block text-sm font-medium text-ink">{o.label}{atual && " (atual)"}</span>
                                <span className="block text-xs text-ink-muted">{o.descricao}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <span className={cn("text-xs font-semibold px-2.5 py-1 rounded-full", COR_STATUS_CONTRATO[statusVal] ?? "bg-surface-linha text-ink-muted")}>
                  {LABELS_STATUS_CONTRATO[statusVal] ?? statusVal}
                </span>
              )}
              <span className={cn("text-xs font-medium px-2 py-0.5 rounded-full", bv.cls)}>{bv.txt}</span>
              {vendedor}
            </div>
            <BotoesAcao compact />
          </div>
        </div>

        {/* A faixa do topo é só o resumo: o erro mora no campo (ERRO NO CAMPO) */}
        <ResumoDeErros />

        <div className="bg-white rounded-card shadow-card border border-surface-border overflow-hidden">
          <nav className="flex gap-1.5 overflow-x-auto px-4 pt-4 pb-4 border-b border-surface-border" role="tablist">
            {ABAS_CONTRATO.map((t) => {
              const ativa = aba === t.id;
              const nErros = erros.porAba[t.id] ?? 0;
              return (
                <button
                  key={t.id} type="button" role="tab" onClick={() => setAba(t.id)} data-aba-contrato={t.id} aria-selected={ativa}
                  className={cn(
                    "flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-card whitespace-nowrap transition-all",
                    ativa ? "bg-primary-500 text-white shadow-sm" : "text-ink-muted hover:text-ink hover:bg-surface-alt",
                  )}
                >
                  <t.icone className="w-4 h-4" />
                  {t.label}
                  <IndicadorErroAba n={nErros} />
                </button>
              );
            })}
          </nav>

          <fieldset disabled={somenteLeitura} className="min-w-0 p-5 sm:p-6 lg:p-8">

      {/* ABA 1 — Contrato */}
      <Painel ativo={aba === "contrato"} id="contrato">
        <FormSection title="Contrato" icon={<FileText className="w-3.5 h-3.5" />}>
          <FormGrid>
            <FormField label="Cliente" required name="clienteId" valor={watch("clienteId") ?? ""}>
              <Controller
                name="clienteId"
                control={control}
                render={({ field }) => (
                  <SelectCadastroRapido
                    value={field.value ?? ""}
                    onChange={(v) => { field.onChange(v); setClienteIdSelecionado(v); setLocalPendente(null); }}
                    opcoes={clientes.map(CLIENTE.opcao)}
                    entidade={CLIENTE.entidade}
                    placeholder="Selecione o cliente"
                    campos={CLIENTE.campos}
                    valoresIniciais={CLIENTE.valoresIniciais}
                    campoBusca="nome"
                    permissao={CLIENTE.permissao}
                    linkCadastroCompleto={CLIENTE.link}
                    criar={async (v) => {
                      const c = await CLIENTE.criar(v);
                      setClientes((l) => [...l, c]);
                      return CLIENTE.opcao(c);
                    }}
                    edicao={CLIENTE.edicao()}
                  />
                )}
              />
            </FormField>
            <FormField label="Número do contrato" required name="numero" hint="Ex: CT-18">
              <div className="flex gap-2">
                <Input {...register("numero")} placeholder="CT-18" className="flex-1" />
                <Button type="button" variant="secondary" loading={gerandoNumero} onClick={gerarNumero} className="shrink-0">
                  <Wand2 className="w-4 h-4" /> <span className="hidden sm:inline">Gerar automático</span>
                </Button>
              </div>
            </FormField>
          </FormGrid>
          <FormGrid cols={3}>
            <FormField label="Status" required name="status" hint={isEditing ? "Altere pelo botão de status no cabeçalho" : undefined}>
              {isEditing ? (
                <div className="flex h-10 items-center">
                  <span className={cn("inline-flex items-center text-xs font-semibold px-2.5 py-1 rounded-full", COR_STATUS_CONTRATO[statusVal] ?? "bg-surface-linha text-ink-muted")}>
                    {LABELS_STATUS_CONTRATO[statusVal] ?? statusVal}
                  </span>
                </div>
              ) : (
                <Select {...register("status")}>
                  {STATUS_CONTRATO_FORM.map((v) => (<option key={v} value={v}>{LABELS_STATUS_CONTRATO[v]}</option>))}
                </Select>
              )}
            </FormField>
            <FormField label="Início da vigência" required name="dataInicio" formato="data">
              <Controller name="dataInicio" control={control} render={({ field }) => <InputData value={(field.value as string) ?? ""} onChange={field.onChange} aria-label="Início da vigência" />} />
            </FormField>
            <FormField label="Fim da vigência" hint="Em branco = indeterminado" name="dataFim" formato="data">
              <Controller name="dataFim" control={control} render={({ field }) => <InputData value={(field.value as string) ?? ""} onChange={field.onChange} aria-label="Fim da vigência" />} />
            </FormField>
          </FormGrid>
          <p className="flex items-center gap-1.5 text-xs text-ink-muted -mt-2">
            <CalendarDays className="w-3.5 h-3.5" /> Duração da vigência: <span className="font-semibold text-ink">{duracaoTexto}</span>
          </p>
        </FormSection>

        <FormSection title="Valores e faturamento" icon={<DollarSign className="w-3.5 h-3.5" />}>
          <FormGrid>
            <FormField
              label="Cobrança"
              required
              dica="De quanto em quanto tempo o contrato cobra. Sai uma previsão no Contas a Receber e uma medição por período, sempre pelo valor ao lado (o valor de cada cobrança, sem multiplicar)."
              name="periodicidade"
            >
              <Select {...register("periodicidade")} data-periodicidade>
                {PERIODICIDADES_COBRANCA.map((v) => (<option key={v} value={v}>{LABELS_PERIODICIDADE[v] ?? v}</option>))}
              </Select>
            </FormField>
            <FormField label="Dia de faturamento" hint="1 a 28" dica="Dia do mês em que a cobrança sai. Em branco, vale o dia de faturamento do cliente." name="diaFaturamento">
              <Input {...register("diaFaturamento")} type="number" min={1} max={28} placeholder="1" />
            </FormField>
            <FormField
              label={passo > 1 ? "Valor da cobrança (R$)" : "Valor mensal (R$)"}
              hint={passo > 1 ? (valorMensalNum ? `${formatarMoeda(valorMensalNum)} · ${textoFrequencia(passo)}` : `Cobrado ${textoFrequencia(passo)}`) : "Gera previsão de contas a receber"}
              name="valorMensal"
            >
              <Input {...register("valorMensal", { valueAsNumber: true })} type="number" step="0.01" min="0" placeholder="0,00" data-valor-cobranca />
            </FormField>
            <FormField label="Valor total (R$)" hint={passo > 1 ? "Calculado: valor da cobrança × cobranças na vigência" : "Calculado: valor mensal × meses de vigência"}>
              <div className="flex h-10 items-center rounded-lg border border-surface-border bg-surface-alt/60 px-3 text-sm font-medium text-ink" data-valor-total>
                {valorTotalCalc != null ? formatarMoeda(valorTotalCalc) : "—"}
                {passo > 1 && cobrancasNaVigencia != null && <span className="ml-1.5 text-xs font-normal text-ink-muted">({cobrancasNaVigencia} {cobrancasNaVigencia === 1 ? "cobrança" : "cobranças"})</span>}
              </div>
            </FormField>
          </FormGrid>

          <div className="space-y-2" data-servico-padrao>
            <FormField
              label="Serviço da nota"
              hint="Recomendado"
              dica="O serviço do catálogo que vai na NFS-e da mensalidade. Dele vêm o código fiscal e as retenções (ISS retido, IR, PIS, COFINS, CSLL, INSS)."
              name="servicoId" valor={servicoIdVal ?? ""}
            >
              <Controller
                control={control}
                name="servicoId"
                render={({ field }) => (
                  <SeletorCadastro entidade="servicos" id="servicoId" nome="servicoId" valor={field.value ?? ""} vazio="Sem serviço padrão" onChange={(v) => field.onChange(v || "")} />
                )}
              />
            </FormField>
            <PreviaCobrancaContrato servicoId={servicoIdVal || null} valor={typeof valorMensalVal === "number" ? valorMensalVal : null} />
          </div>

          {/* PR3-A/B: rotina diária (medição → aprovação → NFS-e → boleto). Ligar/desligar pede Financeiro › Medições;
              NFS-e pede também Fiscal e boleto Contas a receber (tela e servidor) */}
          <div className="rounded-lg border border-surface-border px-3 divide-y divide-surface-linha" data-automacao>
            <ToggleSwitch
              label="Faturamento automático"
              description={faturamentoAutomaticoVal ? `A medição sai sozinha no dia de faturamento, ${textoFrequencia(passo)}.` : undefined}
              dica="Todo dia de manhã a rotina confere os contratos com esta chave: no dia de faturamento cria a medição e segue para a aprovação. Se falhar, tenta de novo nos 2 dias seguintes e depois avisa no sino. Acompanhe em Financeiro › Faturamento de contratos."
              checked={faturamentoAutomaticoVal}
              onChange={(v) => {
                setValue("faturamentoAutomatico", v, { shouldDirty: true });
                // Desligar o automático desliga as etapas dele (só as que esta pessoa pode mexer)
                if (!v) {
                  setValue("aprovacaoAutomatica", false, { shouldDirty: true });
                  if (podeNfseAuto) setValue("emitirNfseAuto", false, { shouldDirty: true });
                  if (podeBoletoAuto) setValue("emitirBoletoAuto", false, { shouldDirty: true });
                }
              }}
              disabled={!podeAutomatizar}
            />
            <ToggleSwitch
              label="Aprovar sem esperar o cliente"
              dica="Ligada: a medição do contrato já nasce aprovada (a conta a receber sai na hora). Desligada: a medição vai por e-mail para o cliente aprovar pelo link, e a rotina espera."
              checked={aprovacaoAutomaticaVal}
              onChange={(v) => setValue("aprovacaoAutomatica", v, { shouldDirty: true })}
              disabled={!podeAutomatizar || !faturamentoAutomaticoVal}
            />
            <ToggleSwitch
              label="Emitir a NFS-e sozinha"
              description={emitirNfseAutoVal && !servicoIdVal ? "Escolha o serviço da nota acima: sem ele, a NFS-e fica pendente." : undefined}
              dica="Após a aprovação, a NFS-e da medição é emitida pela empresa (Dados fiscais), no ambiente configurado. Faltando dado (serviço, cliente, emitente), não emite e avisa no sino o que falta. Pede também a permissão Financeiro › Fiscal."
              checked={emitirNfseAutoVal}
              onChange={(v) => setValue("emitirNfseAuto", v, { shouldDirty: true })}
              disabled={!podeNfseAuto || !faturamentoAutomaticoVal}
            />
            <ToggleSwitch
              label="Emitir e enviar o boleto sozinho"
              dica="Com a NF autorizada (automática ou manual), o boleto do Banco Inter de cada cobrança da medição é emitido e enviado por e-mail ao cliente. Cobrança com boleto não ganha outro. Pede também a permissão Financeiro › Contas a receber."
              checked={emitirBoletoAutoVal}
              onChange={(v) => setValue("emitirBoletoAuto", v, { shouldDirty: true })}
              disabled={!podeBoletoAuto || !faturamentoAutomaticoVal}
            />
            {podeAutomatizar && (!podeNfseAuto || !podeBoletoAuto) && (
              <p className="py-2 text-xs text-ink-muted" data-automacao-sem-permissao-etapa>
                {!podeNfseAuto && !podeBoletoAuto ? "A NFS-e e o boleto automáticos pedem as permissões Financeiro › Fiscal e Contas a receber." : !podeNfseAuto ? "A NFS-e automática pede a permissão Financeiro › Fiscal." : "O boleto automático pede a permissão Financeiro › Contas a receber."}
              </p>
            )}
            {!podeAutomatizar && (
              <p className="py-2 text-xs text-ink-muted" data-automacao-sem-permissao>Só quem tem a permissão Financeiro › Medições liga o faturamento automático.</p>
            )}
          </div>

          {/* REEMBOLSO: só um aviso na aprovação da despesa de campo; nada é faturado sozinho */}
          <div className="rounded-lg border border-surface-border px-3" data-reembolsa-despesas-contrato>
            <ToggleSwitch
              label="O cliente reembolsa as despesas de campo"
              dica="Ligado: a despesa de campo (combustível, estacionamento…) lançada numa OS deste contrato chega à aprovação com o aviso “Cliente reembolsa despesas”, para repassar ao cliente. Nada é faturado sozinho."
              checked={reembolsaDespesasVal}
              onChange={(v) => setValue("reembolsaDespesas", v, { shouldDirty: true })}
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold text-ink-muted uppercase tracking-wider">Tipo de vencimento</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className={cn("flex flex-col gap-2 p-3 border rounded-lg cursor-pointer transition-colors", tipoVencimentoVal === "DIAS_APOS_FATURAMENTO" ? "border-acento bg-acento-claro/40" : "border-surface-border hover:border-acento/40")}>
                <span className="flex items-center gap-2 text-sm font-medium text-ink">
                  <input type="radio" checked={tipoVencimentoVal === "DIAS_APOS_FATURAMENTO"} onChange={() => setValue("tipoVencimento", "DIAS_APOS_FATURAMENTO")} className="accent-primary-600" />
                  {LABELS_TIPO_VENCIMENTO.DIAS_APOS_FATURAMENTO}
                </span>
                <Input {...register("diasAposVencimento")} type="number" min={0} placeholder="30" disabled={tipoVencimentoVal !== "DIAS_APOS_FATURAMENTO"} />
              </label>
              <label className={cn("flex flex-col gap-2 p-3 border rounded-lg cursor-pointer transition-colors", tipoVencimentoVal === "DIA_FIXO_MES" ? "border-acento bg-acento-claro/40" : "border-surface-border hover:border-acento/40")}>
                <span className="flex items-center gap-2 text-sm font-medium text-ink">
                  <input type="radio" checked={tipoVencimentoVal === "DIA_FIXO_MES"} onChange={() => setValue("tipoVencimento", "DIA_FIXO_MES")} className="accent-primary-600" />
                  {LABELS_TIPO_VENCIMENTO.DIA_FIXO_MES}
                </span>
                <Input {...register("diaFixoMes")} type="number" min={1} max={31} placeholder="10" disabled={tipoVencimentoVal !== "DIA_FIXO_MES"} />
              </label>
            </div>
          </div>

          <div className="space-y-2" data-faturamento-adicionais>
            <p className="text-xs font-bold text-ink-muted uppercase tracking-wider">Serviços avulsos do contrato (itens executados e adicionais das OS)</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className={cn("flex flex-col gap-1 p-3 border rounded-lg cursor-pointer transition-colors", faturamentoAdicionaisVal !== "CONSOLIDADO" ? "border-acento bg-acento-claro/40" : "border-surface-border hover:border-acento/40")}>
                <span className="flex items-center gap-2 text-sm font-medium text-ink">
                  <input type="radio" checked={faturamentoAdicionaisVal !== "CONSOLIDADO"} onChange={() => setValue("faturamentoAdicionais", "SEPARADO")} className="accent-primary-600" />
                  Faturas separadas
                </span>
                <span className="text-xs text-ink-muted">Cada OS gera a própria medição de adicional (padrão).</span>
              </label>
              <label className={cn("flex flex-col gap-1 p-3 border rounded-lg cursor-pointer transition-colors", faturamentoAdicionaisVal === "CONSOLIDADO" ? "border-acento bg-acento-claro/40" : "border-surface-border hover:border-acento/40")}>
                <span className="flex items-center gap-2 text-sm font-medium text-ink">
                  <input type="radio" checked={faturamentoAdicionaisVal === "CONSOLIDADO"} onChange={() => setValue("faturamentoAdicionais", "CONSOLIDADO")} className="accent-primary-600" />
                  Consolidados na fatura do mês
                </span>
                <span className="text-xs text-ink-muted">Os serviços do mês entram junto da mensalidade na medição do contrato.</span>
              </label>
            </div>
          </div>

          <div className="space-y-2" data-materiais-campo-contrato role="radiogroup" aria-label={ROTULO_CAMPO_CONTRATO}>
            <p className="text-xs font-bold text-ink-muted uppercase tracking-wider">{ROTULO_CAMPO_CONTRATO}</p>
            <div className={cn("grid grid-cols-1 gap-3", semModoNoInicio ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3")}>
              {[...(semModoNoInicio ? [null] : []), ...MODOS_MATERIAIS_CAMPO].map((modo) => {
                const ativo = (materiaisCampoVal ?? null) === modo;
                return (
                  <label key={modo ?? "antes"} data-modo-materiais={modo ?? "antes"}
                    className={cn("flex flex-col gap-1 p-3 min-h-[44px] border rounded-lg cursor-pointer transition-colors", ativo ? "border-acento bg-acento-claro/40" : "border-surface-border hover:border-acento/40")}>
                    <span className="flex items-center gap-2 text-sm font-medium text-ink">
                      <input type="radio" name="materiaisCampo" checked={ativo} disabled={somenteLeitura}
                        onChange={() => { tocouMateriais.current = true; setValue("materiaisCampo", modo, { shouldDirty: true }); }} className="accent-primary-600" />
                      {modo ? ROTULO_MODO[modo] : ROTULO_SEM_MODO}
                    </span>
                    <span className="text-xs text-ink-muted">{modo ? DICA_MODO[modo] : DICA_SEM_MODO}</span>
                  </label>
                );
              })}
            </div>
            <p className="text-xs text-ink-muted">O material só entra na cobrança depois de conferido pelo escritório na OS.</p>
          </div>

          {/* Mais opções: ajuste de dia não útil, tipo e período na nota (continuam valendo; só ficam recolhidos) */}
          <div className="border border-surface-border rounded-lg">
            <button
              type="button" onClick={() => setMaisOpcoes((v) => !v)} aria-expanded={maisOpcoes} data-mais-opcoes
              className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium text-ink hover:bg-surface-alt/60 rounded-lg"
            >
              <span className="flex items-center gap-2"><SlidersHorizontal className="w-4 h-4 text-ink-muted" /> Mais opções</span>
              <span className="flex items-center gap-2 text-xs text-ink-muted">
                {!maisOpcoes && <span className="hidden sm:inline">{LABELS_TIPO_CONTRATO[watch("tipo")] ?? "—"}{watch("nfseReferencia") === "ANTERIOR" ? " · Nota do período anterior" : ""}</span>}
                <ChevronDown className={cn("w-4 h-4 transition-transform", maisOpcoes && "rotate-180")} />
              </span>
            </button>
            {maisOpcoes && (
              <div className="px-3 pb-3 pt-1 space-y-4 border-t border-surface-border" data-mais-opcoes-conteudo>
                <FormField label="Sábados, domingos e feriados nacionais" hint="Ajuste do vencimento que cai em dia não útil" name="ajusteFinsDeSemana">
                  <Select {...register("ajusteFinsDeSemana")}>
                    {Object.entries(LABELS_AJUSTE_FIM_SEMANA).map(([v, l]) => (<option key={v} value={v}>{l}</option>))}
                  </Select>
                </FormField>
                <FormGrid>
                  <FormField label="Tipo" required name="tipo">
                    <Select {...register("tipo")} placeholder="Selecione o tipo">
                      {Object.entries(LABELS_TIPO_CONTRATO).map(([v, l]) => (<option key={v} value={v}>{l}</option>))}
                    </Select>
                  </FormField>
                  <FormField label="Período na nota" dica="O período que a nota e a cobrança descrevem (Ref.). Corrente: o próprio período da cobrança. Anterior: o período que acabou de passar (quem cobra o serviço já prestado).">
                    <Select {...register("nfseReferencia")} data-nfse-referencia>
                      <option value="CORRENTE">Período corrente</option>
                      <option value="ANTERIOR">Período anterior</option>
                    </Select>
                  </FormField>
                </FormGrid>
              </div>
            )}
          </div>
        </FormSection>
      </Painel>

      {/* ABA 2 — Escopo e locais */}
      <Painel ativo={aba === "escopo"} id="escopo">
        <FormSection title="Escopo dos serviços" icon={<ClipboardList className="w-3.5 h-3.5" />}>
          <FormField label="Descrição dos serviços" hint="O que está incluso no contrato" name="descricaoServicos">
            <Textarea {...register("descricaoServicos")} rows={5} maxLength={MAX_DESCRICAO_SERVICOS} placeholder="Descreva os serviços contratados…" data-descricao-servicos />
            <p className={cn("text-xs text-right mt-1 tabular-nums", descricaoVal.length > MAX_DESCRICAO_SERVICOS ? "text-atrasado font-semibold" : descricaoVal.length > MAX_DESCRICAO_SERVICOS * 0.9 ? "text-atencao-texto" : "text-ink-subtle")} data-contador-descricao>
              {descricaoVal.length}/{MAX_DESCRICAO_SERVICOS}
            </p>
          </FormField>
        </FormSection>

        <FormSection title="Prazo de atendimento" icon={<Timer className="w-3.5 h-3.5" />} dica={DICA_PRAZO_ATENDIMENTO}>
          {/* Os prazos são um campo do formulário (prazosAtendimento): o erro leva até aqui; a tabela mostra a mensagem */}
          <div data-campo-nome="prazosAtendimento" data-campo-com-erro={erroPrazos ? "" : undefined}>
            <PrazosAtendimento value={prazosAtendimento} onChange={(v) => { setPrazosAtendimento(v); setErroPrazos(""); erros.limpar("prazosAtendimento"); }} horario={horarioComercial} erro={erroPrazos} />
          </div>
        </FormSection>

        <div data-campo-nome="unidadeIds" data-campo-com-erro={erros.erroDe("unidadeIds") ? "" : undefined}>
        <FormSection title="Locais cobertos pelo contrato" icon={<MapPin className="w-3.5 h-3.5" />}>
          {!clienteIdSelecionado ? (
            <p className="text-sm text-ink-muted py-3">Selecione um cliente primeiro (aba &quot;Contrato&quot;).</p>
          ) : (
            <div className="space-y-4">
              {/* Locais do contrato (com excluir) */}
              <div className="space-y-2" data-locais-cobertos>
                {localPendente && (
                  <div className="flex items-start gap-3 p-3 border border-surface-border bg-surface-alt/60 rounded-lg" data-local-pendente>
                    <Building2 className="w-4 h-4 text-ink-muted shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-ink">{localPendente.nome}</p>
                      <p className="text-xs text-ink-subtle">{textoEndereco(localPendente) || "Sem endereço"}</p>
                      <p className="text-[11px] text-ink-muted mt-0.5">Endereço do cadastro do cliente; vira um local do cliente ao salvar.</p>
                    </div>
                    <button type="button" onClick={() => setLocalPendente(null)} className="p-1.5 text-ink-muted hover:text-atrasado hover:bg-atrasado-claro rounded" title="Excluir este local" aria-label={`Excluir ${localPendente.nome}`} data-excluir-local="pendente">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
                {unidades.filter((u) => unidadeIdsAtuais.includes(u.id)).map((u) => (
                  <div key={u.id} className="flex items-start gap-3 p-3 border border-surface-border rounded-lg" data-local={u.id}>
                    <Building2 className="w-4 h-4 text-ink-muted shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-ink">{u.nome}</p>
                      <p className="text-xs text-ink-subtle">{textoEndereco(u) || "Sem endereço"}</p>
                    </div>
                    <button
                      type="button" onClick={() => setValue("unidadeIds", unidadeIdsAtuais.filter((id) => id !== u.id))}
                      className="p-1.5 text-ink-muted hover:text-atrasado hover:bg-atrasado-claro rounded" title="Excluir do contrato" aria-label={`Excluir ${u.nome}`} data-excluir-local={u.id}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                {!localPendente && unidadeIdsAtuais.length === 0 && (
                  <p className="text-sm text-ink-muted">Nenhum local coberto ainda.</p>
                )}
              </div>

              {/* Outros endereços do cliente: adicionar */}
              {unidades.some((u) => !unidadeIdsAtuais.includes(u.id)) && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-ink-muted uppercase tracking-wider">Outros endereços do cliente</p>
                  {unidades.filter((u) => !unidadeIdsAtuais.includes(u.id)).map((u) => (
                    <button
                      key={u.id} type="button" onClick={() => setValue("unidadeIds", [...unidadeIdsAtuais, u.id])} data-adicionar-local={u.id}
                      className="w-full flex items-start gap-3 p-3 border border-dashed border-surface-border rounded-lg hover:border-primary-300 text-left transition-colors"
                    >
                      <Plus className="w-4 h-4 text-primary-500 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink">{u.nome}</p>
                        <p className="text-xs text-ink-subtle">{textoEndereco(u) || "Sem endereço"}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {podeCriarUnidade && (
                <Button type="button" variant="secondary" onClick={() => setNovaUnidade(true)} className="w-full justify-center border-dashed">
                  <Plus className="w-4 h-4" /> Novo endereço
                </Button>
              )}
              <CadastroRapidoModal
                aberto={novaUnidade}
                onFechar={() => setNovaUnidade(false)}
                titulo="Novo endereço"
                contexto="para este cliente"
                campos={CAMPOS_UNIDADE_CONTRATO}
                linkCadastroCompleto={UNIDADE.link(clienteIdSelecionado)}
                criar={async (v) => {
                  const nova: Unidade = await UNIDADE.criar(clienteIdSelecionado, v, unidades.length === 0);
                  setUnidades((prev) => [...prev, nova]);
                  return UNIDADE.opcao(nova);
                }}
                // Já entra marcado como local coberto pelo contrato
                onCriado={(o) => {
                  setNovaUnidade(false);
                  const atual = (watch("unidadeIds") ?? []) as string[];
                  setValue("unidadeIds", [...atual, o.value]);
                }}
              />
            </div>
          )}
        </FormSection>
        </div>
      </Painel>

      {/* ABA 3 — Recorrência de OS por local (como estava) */}
      <Painel ativo={aba === "recorrencia"} id="recorrencia">
        <FormSection title="Recorrência de OS por local" icon={<Repeat className="w-3.5 h-3.5" />} dica="Cada local coberto tem a própria recorrência: frequência, tipo de OS, responsável e data da primeira OS. A OS recorrente nasce desses dados.">
          {localPendente && (
            <p className="text-xs text-atencao-texto bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2">
              O local “{localPendente.nome}” é criado ao salvar; depois disso a recorrência dele aparece aqui.
            </p>
          )}
          <RecorrenciaLocais
            locais={locaisCobertos}
            tiposOs={tiposOs}
            tecnicos={tecnicos}
            aoMudarTiposOs={setTiposOs}
            aoMudarTecnicos={setTecnicos}
            value={recLocais}
            onChange={onChangeRecLocal}
          />
        </FormSection>
      </Painel>

      {/* ABA 4 — Responsável técnico e documentos */}
      <Painel ativo={aba === "rt"} id="rt">
        <FormSection title="Responsável técnico" icon={<HardHat className="w-3.5 h-3.5" />}>
          <FormGrid>
            <FormField label="Responsável técnico" hint="Colaborador responsável por este contrato" name="responsavelTecnicoId" valor={watch("responsavelTecnicoId") ?? ""}
              dica="Cadastrar ou editar aqui mexe no cadastro do colaborador, valendo em todo o sistema.">
              <Controller
                name="responsavelTecnicoId"
                control={control}
                render={({ field }) => (
                  <SelectCadastroRapido
                    value={(field.value as string) ?? ""}
                    onChange={field.onChange}
                    opcoes={responsaveis.map((rt) => ({ value: rt.id, label: RESPONSAVEL_TECNICO.rotulo({ ...rt, ativo: true }) }))}
                    entidade={RESPONSAVEL_TECNICO.entidade}
                    placeholder="Selecione"
                    campos={RESPONSAVEL_TECNICO.campos}
                    campoBusca="nome"
                    permissao={RESPONSAVEL_TECNICO.permissao}
                    linkCadastroCompleto={RESPONSAVEL_TECNICO.link}
                    criar={async (v) => {
                      const t = await RESPONSAVEL_TECNICO.criar(v);
                      setResponsaveis((l) => [...l, { id: t.id, nome: t.nome, crea: t.crea }].sort((a, b) => a.nome.localeCompare(b.nome)));
                      toast("Responsável técnico cadastrado.");
                      return { value: t.id, label: RESPONSAVEL_TECNICO.rotulo({ ...t, ativo: true }) };
                    }}
                    edicao={RESPONSAVEL_TECNICO.edicao((t) => {
                      setResponsaveis((l) => l.map((x) => (x.id === t.id ? { ...x, nome: t.nome, crea: t.crea } : x)));
                    })}
                  />
                )}
              />
            </FormField>
            <FormField label="Número ART" hint="Anotação de Responsabilidade Técnica" name="artNumero">
              <Input {...register("artNumero")} placeholder="Ex: ART-2024-005678" />
            </FormField>
          </FormGrid>
          <FormGrid>
            <FormField label="Vencimento da ART" hint="Se vazio, assume o fim da vigência do contrato" name="artVencimento" formato="data">
              <Controller name="artVencimento" control={control} render={({ field }) => <InputData value={(field.value as string) ?? ""} onChange={field.onChange} aria-label="Vencimento da ART" />} />
            </FormField>
          </FormGrid>
          <div className="border-t border-surface-linha pt-1 divide-y divide-surface-linha">
            <ToggleSwitch label="Exibir responsável técnico e ART no PDF/relatório da OS" description="" checked={!!watch("exibirRTPDF")} onChange={(v) => setValue("exibirRTPDF", v)} />
          </div>
        </FormSection>

        <FormSection title="Contrato assinado e anexos" icon={<Paperclip className="w-3.5 h-3.5" />}>
          {isEditing ? (
            <ContratoDocumentos contratoId={initialData!.id} anexosIniciais={initialData!.anexos ?? []} />
          ) : (
            <p className="text-sm text-ink-muted">Salve o contrato para anexar o contrato assinado e outros documentos.</p>
          )}
        </FormSection>
      </Painel>

      {/* ABA 5 — Gestão */}
      <Painel ativo={aba === "gestao"} id="gestao">
        <FormSection title="Reajuste anual" icon={<TrendingUp className="w-3.5 h-3.5" />}>
          <ToggleSwitch
            label="Reajuste anual"
            description="No aniversário, o sistema sugere o valor novo; a aplicação é manual."
            dica="No mês de aniversário o contrato entra em Contratos › Reajustes (e no sino) com o valor novo; aplicar, adiar ou dispensar é manual. Aplicado, vale só para as cobranças futuras; o já cobrado não muda. O 1º reajuste vem após 12 meses."
            checked={!!reajusteAtivo}
            onChange={(v) => setValue("reajusteAtivo", v, { shouldDirty: true })}
          />
          {reajusteAtivo && (
            <div className="space-y-4 border-l-2 border-surface-border pl-4 mt-2">
              <FormGrid cols={3}>
                <FormField label="Índice" hint={reajusteIndiceVal && reajusteIndiceVal !== "PERCENTUAL_FIXO" ? "Só o percentual fixo gera a sugestão." : undefined}>
                  <Select {...register("reajusteIndice")} placeholder="Selecione">
                    {Object.entries(LABELS_INDICE_REAJUSTE).map(([v, l]) => (<option key={v} value={v}>{l}</option>))}
                  </Select>
                </FormField>
                {reajusteIndiceVal === "PERCENTUAL_FIXO" && (
                  <FormField label="Percentual ao ano (%)">
                    <Input {...register("reajustePercentual")} type="number" step="0.001" min={0} placeholder="0,00" />
                  </FormField>
                )}
                <FormField label="Mês de aniversário" hint="Vazio: o mês do início.">
                  <Select {...register("reajusteMesAniversario")} placeholder="Mês do início">
                    {Object.entries(LABELS_MES).map(([v, l]) => (<option key={v} value={v}>{l}</option>))}
                  </Select>
                </FormField>
              </FormGrid>
              {proximoReajuste}
              <div className="border-t border-surface-linha pt-1 divide-y divide-surface-linha">
                <ToggleSwitch label="Avisar antes do aniversário" description="Aparece em Reajustes uns dias antes (sem sino)." checked={!!reajusteNotificarVal} onChange={(v) => setValue("reajusteNotificar", v, { shouldDirty: true })} />
              </div>
              {reajusteNotificarVal && (
                <FormField label="Dias antes">
                  <Input {...register("reajusteNotificarDias")} type="number" min={0} placeholder="30" />
                </FormField>
              )}
            </div>
          )}
          {isEditing && !!initialData?.reajustes?.length && (
            <div className="overflow-x-auto mt-3" data-historico-reajustes>
              <p className="text-xs font-bold text-ink-muted uppercase tracking-wider mb-2">Histórico de reajustes</p>
              <table className={PLANILHA.tabela}>
                <thead>
                  <tr className={PLANILHA.cabecalho}>
                    <th className={cn(PLANILHA.th, "text-left")}>Data</th>
                    <th className={cn(PLANILHA.th, "text-left")}>Aniversário</th>
                    <th className={cn(PLANILHA.th, "text-left")}>Decisão</th>
                    <th className={cn(PLANILHA.th, "text-right")}>%</th>
                    <th className={cn(PLANILHA.th, "text-right")}>De (R$)</th>
                    <th className={cn(PLANILHA.th, "text-right")}>Para (R$)</th>
                    <th className={cn(PLANILHA.th, "text-left")}>Por</th>
                  </tr>
                </thead>
                <tbody>
                  {initialData!.reajustes!.map((r) => (
                    <tr key={r.id} className={PLANILHA.linha} data-reajuste-historico={r.situacao ?? "APLICADO"}>
                      <td className={PLANILHA.td}>{formatarData(r.data)}</td>
                      <td className={PLANILHA.td}>{r.anoReferencia ?? "—"}</td>
                      <td className={PLANILHA.td} title={r.motivo ?? undefined}>{r.situacao === "DISPENSADO" ? `Dispensado${r.motivo ? ` · ${r.motivo}` : ""}` : `Aplicado${r.indice && r.indice !== "PERCENTUAL_FIXO" ? ` · ${LABELS_INDICE_REAJUSTE[r.indice] ?? r.indice}` : ""}`}</td>
                      <td className={cn(PLANILHA.td, PLANILHA.numero)}>{Number(r.percentual).toLocaleString("pt-BR", { maximumFractionDigits: 3 })}%</td>
                      <td className={cn(PLANILHA.td, PLANILHA.numero, "text-ink-muted")}>{valorSemMoeda(Number(r.valorAnterior))}</td>
                      <td className={cn(PLANILHA.td, PLANILHA.numero, "font-medium text-ink")}>{valorSemMoeda(Number(r.valorNovo))}</td>
                      <td className={PLANILHA.td}>{r.usuario?.nome ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </FormSection>

        <FormSection title="Alertas de vencimento" icon={<BellRing className="w-3.5 h-3.5" />}>
          <FormGrid>
            <FormField label="Alertar antes do vencimento" hint="Gera notificação no sistema">
              <div className="flex items-center gap-2">
                <Input {...register("alertaDias")} type="number" min={0} placeholder="30" className="w-28" />
                <span className="text-sm text-ink-muted">dias antes</span>
              </div>
            </FormField>
          </FormGrid>
          <div className="border-t border-surface-linha pt-1 divide-y divide-surface-linha">
            <ToggleSwitch label="Enviar alerta de vencimento por e-mail ao cliente" description="" checked={!!watch("alertaEmailCliente")} onChange={(v) => setValue("alertaEmailCliente", v)} />
          </div>
        </FormSection>

        <FormSection title="Renovação automática" icon={<Repeat className="w-3.5 h-3.5" />}>
          <ToggleSwitch
            label="Renovação automática"
            description="Renova o contrato automaticamente ao fim da vigência."
            checked={!!renovacaoAtiva}
            onChange={(v) => setValue("renovacaoAutomatica", v)}
          />
          {renovacaoAtiva && (
            <div className="space-y-4 border-l-2 border-surface-border pl-4 mt-2">
              <FormField label="Renovar por (meses)">
                <Input {...register("renovacaoMeses")} type="number" min={1} placeholder="12" className="w-40" />
              </FormField>
              <div className="border-t border-surface-linha pt-1 divide-y divide-surface-linha">
                <ToggleSwitch label="Notificar cliente sobre renovação" description="" checked={!!notificarRenov} onChange={(v) => setValue("notificarClienteRenovacao", v)} />
              </div>
              {notificarRenov && (
                <FormField label="Dias de antecedência">
                  <Input {...register("notificarClienteDias")} type="number" min={0} placeholder="30" className="w-40" />
                </FormField>
              )}
            </div>
          )}
        </FormSection>

        <FormSection title="Observações" icon={<StickyNote className="w-3.5 h-3.5" />}>
          <FormField label="Cláusulas especiais, restrições, acordos adicionais">
            <Textarea {...register("observacoes")} placeholder="Informações adicionais…" rows={5} />
          </FormField>
        </FormSection>

        <FormSection title="Histórico de status" icon={<History className="w-3.5 h-3.5" />}>
          {!isEditing || historicoStatus.length === 0 ? (
            <p className="text-sm text-ink-muted py-1">Nenhuma mudança de status registrada.</p>
          ) : (
            <div className="space-y-2">
              {historicoStatus.map((h) => (
                <div key={h.id} className="border border-surface-border rounded-lg p-3">
                  <div className="flex items-center gap-2 flex-wrap text-sm">
                    {h.statusAnterior === h.statusNovo ? (
                      // COM-1.2: a troca de vendedor fica neste histórico com o status igual antes e depois
                      <span className="text-xs font-semibold text-ink" data-historico-vendedor>Vendedor trocado</span>
                    ) : (<>
                      <span className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-full", COR_STATUS_CONTRATO[h.statusAnterior] ?? "bg-surface-linha text-ink-muted")}>
                        {LABELS_STATUS_CONTRATO[h.statusAnterior] ?? h.statusAnterior}
                      </span>
                      <span className="text-ink-subtle">→</span>
                      <span className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-full", COR_STATUS_CONTRATO[h.statusNovo] ?? "bg-surface-linha text-ink-muted")}>
                        {LABELS_STATUS_CONTRATO[h.statusNovo] ?? h.statusNovo}
                      </span>
                    </>)}
                    <span className="ml-auto text-xs text-ink-muted">{formatarDataHora(h.createdAt)}</span>
                  </div>
                  {h.motivo && <p className="text-sm text-ink mt-1.5">{h.motivo}</p>}
                  <p className="text-xs text-ink-subtle mt-1 flex items-center gap-1"><User className="w-3 h-3" /> {h.usuario?.nome ?? "—"}</p>
                </div>
              ))}
            </div>
          )}
        </FormSection>
      </Painel>

          </fieldset>{/* fim do conteúdo */}

          <div className="flex items-center justify-end gap-3 px-5 sm:px-6 lg:px-8 py-4 bg-surface-alt/40 border-t border-surface-border">
            <BotoesAcao />
          </div>
        </div>
      </div>
    </form>
    </ErrosDoFormulario>
  );
}
