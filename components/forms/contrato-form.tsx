"use client";

import { comManter, nomeComSituacao } from "@/lib/cadastros/manter";
import { AVISO_SEM_CATEGORIA_CONTRATO, HREF_CATEGORIAS_PADRAO, vazioCategoriaDoContrato } from "@/lib/contratos/categoria";
import { DICA_PRAZO_ATENDIMENTO, PrazosAtendimento } from "@/components/contratos/prazos-atendimento";
import { JORNADA_PADRAO, regrasAtendimentoSchema, rotuloDaJornada, type RegraAtendimento } from "@/lib/atendimento/prazo";
import { prazosDoFormulario, prazosParaOFormulario, type PrazosDoFormulario } from "@/lib/atendimento/formulario";
import { useState, useEffect, useMemo, useRef } from "react";
import { useForm, Controller } from "react-hook-form";
import { SelectCadastroRapido, CadastroRapidoModal, EditarNoContexto, usePodeCriar, type CampoRapido, type PermissaoCriar } from "@/components/ui/select-cadastro-rapido";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { clienteDaEscolha } from "@/lib/clientes/escolha";
import { CLIENTE, RESPONSAVEL_TECNICO, UNIDADE } from "@/components/cadastro-rapido/definicoes";
import { rtPadrao } from "@/lib/rt/registro";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import { contratoSchema, MAX_DESCRICAO_SERVICOS, type ContratoInput } from "@/lib/validations";
import { novoLocalDoCliente, temEndereco, textoEndereco, unidadeDoCliente, type EnderecoCliente, type NovoLocal } from "@/lib/contratos/local-padrao";
import { descricaoContratoDaObra, idsDaUrl, origemObraDaUrl } from "@/lib/projetos/sugestao";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { ContratoDoOrcamento } from "@/lib/contratos/do-orcamento-server";
import type { ContratoDaLicitacao } from "@/lib/licitacoes/contrato";
import { FormField, FormSection, FormGrid } from "@/components/ui/form-field";
import { ErrosDoFormulario, IndicadorErroAba, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { toast } from "@/components/ui/avisos";
import { PilulaStatusContrato, type HistoricoStatusItem } from "@/components/contratos/status-contrato";
import { DialogoAplicarValor } from "@/components/contratos/aplicar-valor-contrato";
import { numeroDaParcela, perguntarComoAplicar, type AplicarValor, type ProximaParcela } from "@/lib/contratos/valor-contrato";
import { HistoricoReajustes, HistoricoStatusContrato, ProximoReajuste, type ReajusteItem } from "@/components/contratos/historico-contrato";
import { ContratoDocumentos } from "@/components/forms/contrato-documentos";
import {
  LABELS_PERIODICIDADE, LABELS_TIPO_CONTRATO, LABELS_STATUS_CONTRATO,
  LABELS_AJUSTE_FIM_SEMANA, LABELS_TIPO_VENCIMENTO, LABELS_FORMA_PAGAMENTO, LABELS_INDICE_REAJUSTE, LABELS_MES,
  formatarMoeda, cn,
} from "@/lib/utils";
import type { Contrato, Tecnico, Unidade } from "@prisma/client";
import type { SemDecimal } from "@/lib/decimal";
import {
  FileText, ClipboardList, HardHat, MapPin, TrendingUp, Settings2,
  Paperclip, StickyNote, Building2, FileCheck, Wand2, DollarSign,
  Plus, CalendarDays, ChevronDown, History, Trash2, SlidersHorizontal, Timer,
  CalendarClock, FolderOutput, Scale,
} from "lucide-react";
import { chaveDiaCivil, diaCivilDeChave, diasAteDiaCivil } from "@/lib/fuso";
import { CampoArt } from "@/components/arts/campo-art";
import { InputData } from "@/components/ui/input-data";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { useTabelaPrecoCliente } from "@/hooks/use-tabela-preco-cliente";
import { PreviaCobrancaContrato } from "@/components/contratos/previa-cobranca";
import { ItensDoContrato, itemDaTabela, linhaDoItem } from "@/components/contratos/itens-contrato";
import type { CadastroCatalogo, CatalogoItem, ItemTabela } from "@/components/orcamento/itens-tabela";
import { SERVICO } from "@/components/cadastro-rapido/definicoes";
import { itensDaCobranca, problemaDosItens, servicoPrincipal, totaisDoContrato, type DescontoContrato } from "@/lib/contratos/itens";
import { mesesDaVigencia, valorTotalDaVigencia } from "@/lib/contratos/renovacao";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { AtalhoDocumentacao, hrefNovoEnvio } from "@/components/documentacao/atalho-documentacao";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { PERIODICIDADES_COBRANCA, passoCobranca, textoFrequencia } from "@/lib/financeiro/contrato-previsao";
import Link from "next/link";
import { DICA_MODO, DICA_SEM_MODO, MODOS_MATERIAIS_CAMPO, ROTULO_CAMPO_CONTRATO, ROTULO_MODO, ROTULO_SEM_MODO, modoPadraoDoContrato, type ModoMateriaisCampo } from "@/lib/contratos/materiais-campo";
import { CONTRATO_OPCOES_ATIVAS, semCamposSemRotina } from "@/lib/contratos/opcoes-sem-rotina";
import { STATUS_CONTRATO_NOVO } from "@/lib/contratos/vigencia";
import { marcarFormularioSalvo } from "@/lib/ui/sair-sem-salvar";
import { OPCOES_DIA_DO_MES } from "@/lib/orcamentos/recorrencia";
import { PrimeiraVez } from "@/components/ui/sem-dado";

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

type ResponsavelItem = Pick<Tecnico, "id" | "nome" | "crea"> & { formacao?: string | null; principal?: boolean };
type AnexoItem = { id: string; nome: string; tipo: string; tamanho: number; categoria?: string | null; criadoEm: string | Date };

/** O contrato como a página entrega (lib/decimal: os Decimal chegam como número) */
export interface ContratoComRelacoes extends SemDecimal<Contrato> {
  unidades?: Array<{ unidade: Unidade }>;
  responsavelTecnico?: ResponsavelItem | null;
  anexos?: AnexoItem[];
  reajustes?: ReajusteItem[];
  historicoStatus?: HistoricoStatusItem[];
  prazosAtendimento?: RegraAtendimento[];
  artItens?: { artId: string }[];
  /** Contratos (itens, 15/12): os itens de serviço gravados */
  itens?: { id: string; servicoId: string | null; descricao: string; quantidade: number | string; valorUnitario: number | string }[];
}

interface ContratoFormProps {
  initialData?: ContratoComRelacoes;
  /** A versão que a tela abriu: o servidor recusa gravar por cima do que outra pessoa mudou (lib/contratos/versao-server) */
  versao?: string;
  /** Contratos (itens, 15/12): o catálogo de serviços ativos da empresa (lib/contratos/itens-server) */
  catalogoServicos?: CatalogoItem[];
  /** COM-1.2: o vendedor do contrato (travado, com o "Trocar" para quem pode), mostrado no cabeçalho */
  vendedor?: React.ReactNode;
  /**
   * A aba "Planos de manutenção" (components/pmoc/pmoc-do-contrato): os planos ligados e o atalho para criar um. Só
   * para quem vê PMOC, com o módulo ligado; sem ela, a aba não aparece. A OS periódica nasce do plano — o contrato não
   * gera mais OS (a antiga "Recorrência de OS" saiu: dois lugares gerando = OS duplicada).
   */
  planosManutencao?: React.ReactNode;
  /** O horário comercial da empresa, por extenso (Configurações › Horário comercial) */
  horarioComercial?: string;
  /** PJ4.2 (item 17): a regra de cobrança de materiais da empresa (o padrão do contrato novo) */
  regraMateriaisEmpresa?: "INCLUSO" | "A_PARTE";
  /** OR-07: o contrato novo preenchido com o orçamento aprovado (Gerar contrato no orçamento) */
  doOrcamento?: ContratoDoOrcamento | null;
  /** Licitações › Gerar contrato: o contrato novo preenchido com a licitação ganha (lib/licitacoes/contrato) */
  daLicitacao?: ContratoDaLicitacao | null;
  /**
   * Item 5 (Duplicar, como no Field): o contrato novo preenchido com outro (cliente, locais, itens, faturamento, prazos e
   * reajuste). Não vêm o número, as datas, a ART, os anexos nem o histórico: é outro contrato (lib/contratos/duplicar-server).
   */
  modelo?: ContratoComRelacoes | null;
  /** D1: a categoria padrão de mensalidade de contrato da empresa (null = não definida: o campo pede para escolher) */
  categoriaPadrao?: { nome: string } | null;
  /** D2 (como no CA): a próxima parcela prevista do contrato Ativo (null = nenhuma: o valor novo vale só para o contrato) */
  proximaParcela?: ProximaParcela | null;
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
  { id: "planos", label: "Planos de manutenção", icone: CalendarClock },
  { id: "rt", label: "Responsável técnico e documentos", icone: HardHat },
  { id: "gestao", label: "Gestão", icone: Settings2 },
] as const;
type AbaContrato = (typeof ABAS_CONTRATO)[number]["id"];

// Campo → aba: o ponto vermelho da aba e o "abre a aba sozinha" (ERRO NO CAMPO)
const CAMPO_ABA: Record<string, AbaContrato> = {
  clienteId: "contrato", numero: "contrato", tipo: "contrato", status: "contrato", periodicidade: "contrato",
  valorMensal: "contrato", valorTotal: "contrato", itens: "contrato", desconto: "contrato", dataInicio: "contrato", dataFim: "contrato",
  diaFaturamento: "contrato", servicoId: "contrato", categoriaId: "contrato", centroCustoId: "contrato", contaBancariaId: "contrato",
  formaPagamento: "contrato", primeiroVencimento: "contrato", emailDetalhesDia: "contrato", observacoesPagamento: "contrato", observacaoNota: "contrato", diasAposVencimento: "contrato", diaFixoMes: "contrato", ajusteFinsDeSemana: "contrato",
  descricaoServicos: "escopo", unidadeIds: "escopo", prazosAtendimento: "escopo",
  artNumero: "rt", artVencimento: "rt", artId: "rt", responsavelTecnicoId: "rt",
  reajusteIndice: "gestao", reajustePercentual: "gestao", reajusteMesAniversario: "gestao", reajusteNotificarDias: "gestao",
  multaRescisaoTipo: "gestao", multaRescisao: "gestao",
  observacoes: "gestao",
};
/** Campos que ficam em "Mais opções" (a seção abre sozinha se um deles tiver erro) */
const CAMPOS_MAIS_OPCOES = ["tipo", "ajusteFinsDeSemana", "nfseReferencia", "faturamentoAdicionais", "materiaisCampo"];

/**
 * Anotações 02/12 — o formulário é só de quem EDITA (ou cria): quem só tem "Contratos › visualizar" abre a
 * visualização (/contratos/[id]); a página de editar manda para lá. A troca de status é ação da visualização.
 */
export function ContratoForm({ initialData, versao, catalogoServicos = [], horarioComercial = rotuloDaJornada(JORNADA_PADRAO), vendedor, planosManutencao, regraMateriaisEmpresa = "INCLUSO", doOrcamento: doOrcamentoProp, modelo: modeloProp, categoriaPadrao = null, proximaParcela = null, daLicitacao: daLicitacaoProp }: ContratoFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isEditing = !!initialData;
  const versaoAberta = useRef(versao);
  const doOrcamento = isEditing ? null : doOrcamentoProp ?? null;
  // Duplicar: o modelo preenche o novo como a edição preenche o gravado (sem o que é só do contrato de origem)
  const daLicitacao = isEditing || doOrcamento ? null : daLicitacaoProp ?? null;
  const modelo = isEditing || doOrcamento || daLicitacao ? null : modeloProp ?? null;
  const base = initialData ?? modelo ?? undefined;
  // OR-07: o orçamento aprovado traz o cliente e o local (como a sugestão da obra, pelo mesmo caminho)
  const clienteIdParam = doOrcamento?.clienteId ?? daLicitacao?.clienteId ?? searchParams.get("clienteId") ?? "";
  // O-5 (PR D): a sugestão da obra entregue abre o contrato novo com os locais dos equipamentos e a obra de origem
  const unidadeIdsParam = isEditing || !clienteIdParam ? [] : doOrcamento ? doOrcamento.unidadeIds : idsDaUrl(searchParams.get("unidadeIds"));
  const origemObra = isEditing ? null : origemObraDaUrl(searchParams.get("origemObra"));
  // ?aba=planos (o atalho do relatório de manutenções) abre direto na aba dos planos, quando ela existe; ?aba=rt (o
  // "Escolher a ART" da visualização) abre na aba do responsável técnico, onde fica o campo da ART
  const [aba, setAba] = useState<AbaContrato>(() => {
    const pedida = searchParams.get("aba");
    return pedida === "planos" && planosManutencao ? "planos" : pedida === "rt" ? "rt" : "contrato";
  });
  const [maisOpcoes, setMaisOpcoes] = useState(false);

  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [responsaveis, setResponsaveis] = useState<ResponsavelItem[]>([]);
  const [clienteIdSelecionado, setClienteIdSelecionado] = useState(clienteDaEscolha(base?.clienteId ?? clienteIdParam));
  // Anotações 03/12: os itens oferecem só o que o cliente pode ver (sem tabela, o catálogo geral; com tabela, os dela
  // primeiro; exclusivo de outra tabela, nunca — o já gravado fica). lib/precos/catalogo-cliente. Frente F: na edição, a
  // tabela do próprio contrato (se tiver) vale no lugar da do cliente
  const { tabela: tabelaDoCliente, tabelaId: tabelaDoClienteId } = useTabelaPrecoCliente(clienteIdSelecionado || null, initialData?.id ?? null);
  // Anotações 01/12 (D): a ART vem do cadastro único (o número digitado antes fica como "sem cadastro" até escolher)
  const [artSel, setArtSel] = useState<{ id: string | null; numero: string | null }>({ id: initialData?.artItens?.[0]?.artId ?? null, numero: initialData?.artNumero ?? null });
  // Trocou o cliente: a ART escolhida era do outro cliente
  const clienteDaArt = useRef(clienteIdSelecionado);
  useEffect(() => {
    if (clienteDaArt.current !== clienteIdSelecionado) { clienteDaArt.current = clienteIdSelecionado; setArtSel({ id: null, numero: null }); }
  }, [clienteIdSelecionado]);
  const [gerandoNumero, setGerandoNumero] = useState(false);

  // Contratos (itens, 15/12): os itens de serviço e o desconto; o valor de cada cobrança é DERIVADO deles (só exibido).
  // Contrato de antes do SQL dos itens abre com o item único de sempre; o do orçamento, com o valor dele num item.
  const [itens, setItens] = useState<ItemTabela[]>(() => {
    if (initialData) {
      return itensDaCobranca({ ...initialData, itens: initialData.itens ?? [] })
        .map((it, i) => linhaDoItem({ ...it, id: initialData.itens?.[i]?.id }, i));
    }
    // Duplicar: os mesmos itens, como linhas novas (sem o id do outro contrato)
    if (modelo) return itensDaCobranca({ ...modelo, itens: modelo.itens ?? [] }).map((it, i) => linhaDoItem(it, i));
    // Licitação ganha: as linhas da planilha, com o preço final (ou o da proposta)
    if (daLicitacao?.itens.length) return daLicitacao.itens.map((it, i) => linhaDoItem(it, i));
    if (doOrcamento?.valorMensal) return [linhaDoItem({ servicoId: null, descricao: `Orçamento ${doOrcamento.codigo}`, quantidade: 1, valorUnitario: doOrcamento.valorMensal }, 0)];
    return [];
  });
  const [desconto, setDesconto] = useState<DescontoContrato>(() => ({
    tipo: base?.descontoTipo ?? null, valor: base?.desconto != null ? Number(base.desconto) : null,
  }));
  const [catalogo, setCatalogo] = useState<CatalogoItem[]>(catalogoServicos);
  const cadastroServico: CadastroCatalogo = {
    entidade: SERVICO.entidade, campos: SERVICO.campos, permissao: SERVICO.permissao, link: SERVICO.link,
    criar: async (v) => {
      const sv = await SERVICO.criar(v);
      const item = { ...sv, valorPadrao: sv.valorPadrao != null ? Number(sv.valorPadrao) : null };
      setCatalogo((l) => [...l, item]);
      return item;
    },
  };
  // D2: os itens e o desconto como abriram (gravados). "Apenas a parcela prevista" não muda o contrato: a tela volta a eles
  const itensGravados = useRef(itens);
  const descontoGravado = useRef(desconto);
  const [perguntaValor, setPerguntaValor] = useState<{ data: ContratoInput; continuar: boolean } | null>(null);
  const [salvandoValor, setSalvandoValor] = useState(false);
  const itensContrato = useMemo(() => itens.map(itemDaTabela), [itens]);
  const totaisItens = totaisDoContrato(itensContrato, desconto);

  const historicoStatus: HistoricoStatusItem[] = initialData?.historicoStatus ?? [];

  // 1º local coberto = endereço do cadastro do cliente (sugerido ao abrir; removível; nunca duplica)
  // Prazo de atendimento prometido ao cliente (por prioridade do chamado)
  const [prazosAtendimento, setPrazosAtendimento] = useState<PrazosDoFormulario>(() => prazosParaOFormulario(base?.prazosAtendimento));
  const [erroPrazos, setErroPrazos] = useState("");
  const [enderecoCliente, setEnderecoCliente] = useState<{ clienteId: string; end: EnderecoCliente } | null>(null);
  const [localPendente, setLocalPendente] = useState<NovoLocal | null>(null);
  const localSugeridoPara = useRef<string | null>(null);

  // Novo endereço inline (aba Locais)
  // Novo endereço (local coberto) pelo cadastro rápido compartilhado
  const [novaUnidade, setNovaUnidade] = useState(false);
  // Criar endereço aqui já era permitido a quem cuida do contrato; mantém isso e soma quem edita clientes
  const podeCriarUnidade = usePodeCriar(PERMISSAO_UNIDADE_CONTRATO);

  const unidadeIdsIniciais = base?.unidades?.map((u) => u.unidade.id) ?? [];

  const {
    register, handleSubmit, control, watch, setValue, getValues,
    formState: { errors, isSubmitting },
  } = useForm<ContratoInput>({
    resolver: zodResolver(contratoSchema),
    // O foco no 1º erro é do padrão do formulário (abre a aba certa antes de focar)
    shouldFocusError: false,
    defaultValues: base
      ? {
          clienteId: base.clienteId,
          numero: base.numero,
          tipo: base.tipo,
          status: base.status,
          // D1: o seletor de cobrança só tem mensal…anual; semanal/quinzenal (de antes) cobram como mensal
          periodicidade: (PERIODICIDADES_COBRANCA as readonly string[]).includes(base.periodicidade) ? base.periodicidade : "MENSAL",
          valorMensal: base.valorMensal ? Number(base.valorMensal) : undefined,
          valorTotal: base.valorTotal ? Number(base.valorTotal) : undefined,
          dataInicio: toDateInput(base.dataInicio),
          dataFim: toDateInput(base.dataFim),
          diaVencimento: base.diaVencimento ?? undefined,
          artNumero: base.artNumero ?? "",
          responsavelTecnicoId: base.responsavelTecnicoId ?? "",
          observacoes: base.observacoes ?? "",
          unidadeIds: unidadeIdsIniciais,
          recorrencia: base.recorrencia ?? false,
          frequenciaRecorrencia: base.frequenciaRecorrencia ?? null,
          diaRecorrencia: base.diaRecorrencia ?? null,
          fimSemanaRecorrencia: base.fimSemanaRecorrencia ?? null,
          tipoOsRecorrenciaId: base.tipoOsRecorrenciaId ?? "",
          tecnicoRecorrenciaId: base.tecnicoRecorrenciaId ?? "",
          // Faturamento
          faturamentoAdicionais: (base as any).faturamentoAdicionais ?? "SEPARADO",
          // PJ4.2 (item 17): o contrato que nunca escolheu fica "como antes" (nulo)
          materiaisCampo: (base as any).materiaisCampo ?? null,
          faturamentoAutomatico: base.faturamentoAutomatico ?? false,
          aprovacaoAutomatica: base.aprovacaoAutomatica ?? false,
          reembolsaDespesas: base.reembolsaDespesas ?? false,
          emitirNfseAuto: base.emitirNfseAuto ?? false,
          emitirBoletoAuto: base.emitirBoletoAuto ?? false,
          nfseSoQuandoPago: base.nfseSoQuandoPago ?? false,
          emailDetalhesDia: base.emailDetalhesDia ?? undefined,
          nfseReferencia: base.nfseReferencia ?? "CORRENTE",
          diaFaturamento: base.diaFaturamento ?? undefined,
          servicoId: (base as { servicoId?: string | null }).servicoId ?? "",
          tipoVencimento: base.tipoVencimento ?? undefined,
          // PR2 (faturamento como no CA): classificação e pagamento das cobranças
          categoriaId: (base as any).categoriaId ?? "",
          centroCustoId: (base as any).centroCustoId ?? "",
          contaBancariaId: (base as any).contaBancariaId ?? "",
          formaPagamento: (base as any).formaPagamento ?? "",
          primeiroVencimento: toDateInput((base as any).primeiroVencimento),
          observacoesPagamento: (base as any).observacoesPagamento ?? "",
          observacaoNota: (base as any).observacaoNota ?? "",
          diasAposVencimento: base.diasAposVencimento ?? undefined,
          diaFixoMes: base.diaFixoMes ?? undefined,
          ajusteFinsDeSemana: base.ajusteFinsDeSemana ?? undefined,
          // Escopo
          descricaoServicos: base.descricaoServicos ?? "",
          // RT
          artVencimento: toDateInput(base.artVencimento),
          exibirRTPDF: base.exibirRTPDF ?? false,
          // Reajuste
          reajusteAtivo: base.reajusteAtivo ?? false,
          reajusteIndice: base.reajusteIndice ?? undefined,
          reajustePercentual: base.reajustePercentual ? Number(base.reajustePercentual) : undefined,
          reajusteMesAniversario: base.reajusteMesAniversario ?? undefined,
          reajusteExigeAceite: base.reajusteExigeAceite ?? false,
          reajusteNotificar: base.reajusteNotificar ?? false,
          reajusteNotificarDias: base.reajusteNotificarDias ?? undefined,
          // D5: a multa de rescisão (o Encerrar sugere)
          multaRescisaoTipo: (base as any).multaRescisaoTipo ?? "",
          multaRescisao: (base as any).multaRescisao != null ? Number((base as any).multaRescisao) : undefined,
          // CT-08: renovação automática e alertas por contrato saíram do formulário; a gravação não mexe nessas colunas
          // Duplicar: o que é só do contrato de origem não vem (número novo, datas, ART e status do novo); a recorrência
          // antiga de OS também não (o contrato não gera OS: decisão de 30/11)
          ...(initialData ? {} : {
            numero: "CT-", status: "ATIVO", dataInicio: undefined, dataFim: undefined, primeiroVencimento: undefined, artNumero: "", artVencimento: undefined,
            recorrencia: false, frequenciaRecorrencia: null, diaRecorrencia: null, fimSemanaRecorrencia: null, tipoOsRecorrenciaId: "", tecnicoRecorrenciaId: "",
          }),
        }
      : {
          clienteId: clienteIdParam || undefined,
          ...(origemObra ? { descricaoServicos: descricaoContratoDaObra(origemObra) } : {}),
          ...(doOrcamento ? { descricaoServicos: doOrcamento.descricaoServicos || undefined, valorMensal: doOrcamento.valorMensal ?? undefined } : {}),
          ...(daLicitacao ? { descricaoServicos: daLicitacao.descricaoServicos, dataInicio: daLicitacao.dataInicio ?? undefined, dataFim: daLicitacao.dataFim ?? undefined } : {}),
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
          nfseSoQuandoPago: false,
          nfseReferencia: "CORRENTE",
          diaFaturamento: undefined,
          tipoVencimento: "DIAS_APOS_FATURAMENTO",
          // O prazo que o campo mostrava só como exemplo agora vem preenchido (vazio também vale 30: PRAZO_PADRAO_DIAS)
          diasAposVencimento: 30,
          ajusteFinsDeSemana: "MANTER",
          exibirRTPDF: false,
          reajusteAtivo: false,
          reajusteExigeAceite: false,
          reajusteNotificar: false,
        },
  });
  // ERRO NO CAMPO: os erros do zod + os da tela/servidor no mesmo lugar; o 1º erro abre a aba (e o "Mais opções") e recebe o foco
  const erros = useErrosDoFormulario({
    rhf: errors, abaDoCampo: CAMPO_ABA, abrirAba: (a) => setAba(a as AbaContrato),
    abrirSecao: (c) => { if (CAMPOS_MAIS_OPCOES.includes(c)) setMaisOpcoes(true); },
  });

  const reajusteAtivo = watch("reajusteAtivo");
  const reajusteIndiceVal = watch("reajusteIndice");
  const reajusteNotificarVal = watch("reajusteNotificar");
  const multaTipoVal = watch("multaRescisaoTipo");
  const reajusteExigeAceiteVal = watch("reajusteExigeAceite");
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
  // Derivados dos itens: o valor de cada cobrança e o serviço da nota (o do 1º item com serviço)
  const valorMensalVal = totaisItens.liquido > 0 ? totaisItens.liquido : null;
  const servicoIdVal = servicoPrincipal(itensContrato);
  const descricaoVal = watch("descricaoServicos") ?? "";

  useEffect(() => {
    fetch("/api/tecnicos?tipo=RESPONSAVEL_TECNICO").then((r) => r.json()).then((d) => {
      const lista: ResponsavelItem[] = Array.isArray(d) ? d : [];
      // O RT deste contrato continua na lista mesmo que tenha saído dela (o gravado não some do seletor)
      const atual = base?.responsavelTecnico;
      setResponsaveis(atual && !lista.some((t) => t.id === atual.id) ? [...lista, atual] : lista);
      // Contrato novo já vem com o responsável técnico principal da empresa
      const principal = rtPadrao(lista);
      if (!isEditing && principal && !getValues("responsavelTecnicoId")) setValue("responsavelTecnicoId", principal);
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [unidadesDe, setUnidadesDe] = useState<string | null>(null);
  useEffect(() => {
    if (!clienteIdSelecionado) { setUnidades([]); setUnidadesDe(null); return; }
    fetch(comManter(`/api/unidades?clienteId=${clienteIdSelecionado}`, unidadeIdsIniciais)).then((r) => r.json())
      .then((d) => { setUnidades(Array.isArray(d) ? d : []); setUnidadesDe(clienteIdSelecionado); }).catch(() => {});
    // Endereço do cadastro do cliente (para o 1º local coberto)
    fetch(`/api/clientes/${clienteIdSelecionado}`).then((r) => (r.ok ? r.json() : null))
      .then((c) => {
        if (!c?.id) return;
        setEnderecoCliente({ clienteId: c.id, end: c });
        // PJ4.2 (item 17): no contrato novo, a opção do material segue o jeito de faturar do cliente (até alguém mexer)
        if (!base && !tocouMateriais.current) setValue("materiaisCampo", modoPadraoDoContrato(regraMateriaisEmpresa, c.tipoFaturamento));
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

  // Meses COBRADOS na vigência (CO4) e o total = valor de cada cobrança × cobranças (D1): a mesma conta do servidor
  // e da renovação (lib/contratos/renovacao)
  const mesesVigencia = dataInicioVal ? mesesDaVigencia(dataInicioVal, dataFimVal || null) : null;
  const valorMensalNum = valorMensalVal;
  const passo = passoCobranca(watch("periodicidade"));
  const cobrancasNaVigencia = mesesVigencia != null ? Math.ceil(mesesVigencia / passo) : null;
  const valorTotalCalc = dataInicioVal ? valorTotalDaVigencia(valorMensalNum, dataInicioVal, dataFimVal || null, watch("periodicidade") ?? "MENSAL") : null;
  const { pode: podePerm } = usePermissoes();
  const podeAutomatizar = podePerm("financeiro", "medicoes");
  const faturamentoAutomaticoVal = !!watch("faturamentoAutomatico");
  const aprovacaoAutomaticaVal = !!watch("aprovacaoAutomatica");
  const reembolsaDespesasVal = !!watch("reembolsaDespesas");
  // PR3-B: NFS-e e boleto automáticos pedem também a permissão de emitir cada um à mão
  // Loja de Módulos: NFS-e desligada = a chave fica travada (o valor salvo não muda; a rotina espera a NF à mão)
  const temNfse = useModulos().tem("fiscal");
  const podeNfseAuto = podeAutomatizar && temNfse && podePerm("financeiro", "fiscal");
  const podeBoletoAuto = podeAutomatizar && podePerm("financeiro", "contasReceber");
  const emitirNfseAutoVal = !!watch("emitirNfseAuto");
  const emitirBoletoAutoVal = !!watch("emitirBoletoAuto");
  const nfseSoQuandoPagoVal = !!watch("nfseSoQuandoPago");
  const duracaoTexto = mesesVigencia != null ? `${mesesVigencia} ${mesesVigencia === 1 ? "mês" : "meses"}` : "Indeterminado";


  // Zod recusou: os erros já estão nos campos (rhf); rola e foca o primeiro, abrindo a aba (e o "Mais opções") dele
  function onError(errs: typeof errors) {
    if (Object.keys(errs).some((c) => CAMPOS_MAIS_OPCOES.includes(c))) setMaisOpcoes(true);
    erros.definir({});
    erros.focar();
  }

  async function onSubmit(data: ContratoInput, continuar = false, aplicarValor?: AplicarValor) {
    erros.limparTudo(); setErroPrazos("");
    // Prazo de atendimento: confere antes de enviar (a mesma regra que o servidor aplica)
    const prazos = regrasAtendimentoSchema.safeParse(prazosDoFormulario(prazosAtendimento));
    if (!prazos.success) {
      const msg = prazos.error.issues[0]?.message ?? "Prazo de atendimento inválido. Confira o campo.";
      setErroPrazos(msg);
      erros.validar({ prazosAtendimento: msg });
      return;
    }
    // Itens: confere antes de enviar (a mesma regra que o servidor aplica)
    const problemaItens = problemaDosItens(itensContrato, desconto);
    if (problemaItens) { erros.validar({ [problemaItens.campo]: problemaItens.erro }); return; }
    // D2 (como no CA): o valor mudou num contrato Ativo com parcela prevista → pergunta onde vale (só ela ou todas as próximas)
    if (isEditing && !aplicarValor && perguntarComoAplicar({ status: initialData?.status, valorAntes: initialData?.valorMensal, valorDepois: valorMensalVal, proxima: proximaParcela })) {
      setPerguntaValor({ data, continuar });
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
      } catch (e) { erros.validar({ unidadeIds: e instanceof Error ? e.message : "Não foi possível cadastrar o local do cliente. Tente de novo." }); return; }
    }
    const payload: any = {
      // CT-08: os padrões do schema (renovação automática e alertas) não vão; a rota também os ignora
      ...semCamposSemRotina(data),
      unidadeIds,
      // Contratos (itens, 15/12): os itens e o desconto; o valor da cobrança, o serviço da nota e o total da vigência
      // são calculados no servidor a partir deles (não vão digitados)
      itens: itensContrato,
      descontoTipo: desconto.valor ? desconto.tipo ?? "VALOR" : null,
      desconto: desconto.valor ?? null,
      valorMensal: undefined, valorTotal: undefined, servicoId: undefined,
      // Prazo de atendimento prometido, por prioridade do chamado
      prazosAtendimento: prazos.data,
      // Fallback: vencimento da ART = fim da vigência, se não informado
      artVencimento: data.artVencimento || data.dataFim || undefined,
      // A ART do cadastro: o servidor liga o contrato a ela e copia o número/vencimento (espelho)
      artId: artSel.id,
      artNumero: artSel.id ? artSel.numero ?? undefined : data.artNumero,
      // OR-07: o contrato guarda o orçamento de origem (o servidor confere de novo)
      origemOrcamentoId: doOrcamento?.orcamentoId ?? null,
      origemLicitacaoId: daLicitacao?.licitacaoId ?? null,
      // D2: onde vale o valor novo (só quando a pergunta apareceu)
      ...(aplicarValor ? { aplicarValor } : {}),
      ...(isEditing && versaoAberta.current ? { versao: versaoAberta.current } : {}),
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
        const e = erros.erroDaApi(await res.json().catch(() => ({})), "Não foi possível salvar o contrato. Tente de novo.");
        const doPrazo = Object.entries(e.campos).find(([k]) => k === "prazosAtendimento" || k.startsWith("prazosAtendimento."));
        if (doPrazo) setErroPrazos(doPrazo[1]);
        setPerguntaValor(null);
        return;
      }
      const saved = await res.json().catch(() => ({}));
      if (saved?.versao) versaoAberta.current = saved.versao;
      // FX-17: o botão Salvar não é o envio do formulário; sem isto, "Sair sem salvar?" perguntava depois de salvar
      marcarFormularioSalvo();
      // Anotações 02/12: "Salvar" volta para a VISUALIZAÇÃO do contrato (o criado também); "Salvar e continuar"
      // segue no formulário (o criado abre na edição dele)
      const id = isEditing ? initialData!.id : saved?.id;
      setPerguntaValor(null);
      const soNaParcela = aplicarValor === "PROXIMA" && proximaParcela;
      if (soNaParcela) {
        // O contrato seguiu com os itens de antes: a tela também (no "Salvar e continuar")
        setItens(itensGravados.current); setDesconto(descontoGravado.current);
        toast(`Contrato salvo. O valor novo vale só para a parcela ${numeroDaParcela(proximaParcela) ?? "prevista"}.`);
      }
      if (continuar) {
        if (!soNaParcela) toast(isEditing ? "Contrato salvo." : "Contrato criado.");
        if (!isEditing && id) { router.push(`/contratos/${id}/editar`); router.refresh(); }
        else router.refresh();
      } else {
        if (!soNaParcela) toast(isEditing ? "Contrato salvo." : "Contrato criado.");
        router.push(id ? `/contratos/${id}` : "/contratos"); router.refresh();
      }
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); }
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

  // Locais cobertos atualmente selecionados
  const unidadeIdsAtuais = (watch("unidadeIds") ?? []) as string[];

  // Atalho para enviar a documentação da equipe deste cliente. O contrato só vai junto quando está
  // ativo: é dos contratos ativos que a tela de envio tira "quem atende".
  const atalhoDocumentacao = (compact: boolean) => !isEditing ? null : (
    <AtalhoDocumentacao clienteId={initialData?.clienteId} contratoId={statusVal === "ATIVO" ? initialData?.id : null} compact={compact} />
  );

  // Cancelar volta para a visualização do contrato (o novo, para a lista)
  const voltarHref = isEditing ? `/contratos/${initialData!.id}` : "/contratos";
  // No celular (topo fixo), só Cancelar e Salvar ficam à vista; "Salvar e continuar" e a documentação vão para o ⋮
  const hrefDocumentacao = isEditing && initialData?.clienteId && podePerm("documentos", "enviar")
    ? hrefNovoEnvio(initialData.clienteId, statusVal === "ATIVO" ? initialData.id : null) : null;
  const BotoesAcao = ({ compact = false }: { compact?: boolean }) => (
    <div className={cn("flex items-center gap-2", compact ? "flex-wrap max-sm:flex-nowrap max-sm:ml-auto" : "flex-wrap")} data-botoes-contrato={compact ? "topo" : "rodape"}>
      {compact ? <div className="contents max-sm:hidden">{atalhoDocumentacao(compact)}</div> : atalhoDocumentacao(compact)}
      {/* Link (não router.push): o aviso de sair sem salvar (components/ui/proteger-saida) só pergunta nos links */}
      <Link href={voltarHref} className={cn("btn-secondary", compact && "px-3 py-1.5 text-xs")} data-cancelar-contrato>Cancelar</Link>
      <Button type="button" variant="outline" size={compact ? "sm" : "md"} loading={isSubmitting} onClick={salvarEContinuar} className={compact ? "max-sm:hidden" : undefined}>
        <span className={compact ? "hidden lg:inline" : ""}>Salvar e continuar</span>
        <span className={compact ? "lg:hidden" : "hidden"}>Continuar</span>
      </Button>
      <Button type="button" variant="primary" size={compact ? "sm" : "md"} loading={isSubmitting} onClick={salvar}>
        <FileCheck className="w-4 h-4" /> Salvar
      </Button>
      {compact && (
        <div className="sm:hidden">
          <MenuAcoes rotulo="Mais opções" largura="min-w-56" dadosGatilho={{ "data-mais-opcoes-topo": "" }}>
            {(fechar) => (<>
              <ItemMenu id="salvar-continuar" icone={FileCheck} onClick={() => { fechar(); void salvarEContinuar(); }}>Salvar e continuar</ItemMenu>
              {hrefDocumentacao && <ItemMenu id="documentacao" icone={FolderOutput} href={hrefDocumentacao} onClick={fechar}>Enviar documentação da equipe</ItemMenu>}
            </>)}
          </MenuAcoes>
        </div>
      )}
    </div>
  );

  // PR4 (D8): o próximo reajuste (ou o que está esperando decisão) — o mesmo da visualização
  const proximoReajuste = (
    <ProximoReajuste
      c={{ itens: itensContrato, desconto, status: statusVal, dataInicio: dataInicioVal, valorMensal: valorMensalNum, reajusteIndice: reajusteIndiceVal, reajustePercentual: reajustePercentualVal, reajusteMesAniversario: reajusteMesVal ? Number(reajusteMesVal) : null, reajusteAdiadoAte: initialData?.reajusteAdiadoAte ?? null }}
      decididos={(initialData?.reajustes ?? []).map((r) => r.anoReferencia).filter((a): a is number => typeof a === "number")}
      comSugestao={isEditing} podeDecidir={podePerm("contratos", "editar")}
    />
  );

  return (
    <ErrosDoFormulario valor={erros}>
    <form ref={erros.ref} onSubmit={salvar} className="min-h-full -m-6 bg-surface-page p-4 sm:p-6" noValidate>
      <div className="space-y-5">
        {/* Cabeçalho fixo: encostado no topo da área que rola (-top = o respiro do main) e opaco; antes o conteúdo
            aparecia na faixa de cima e por trás do fundo translúcido ao rolar (390) */}
        <div className="sticky -top-4 sm:-top-6 z-30 -mx-4 sm:-mx-6 px-4 sm:px-6 py-2.5 sm:py-3 bg-surface-page border-b border-surface-border" data-cabecalho-contrato>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-ink truncate">{titulo}</h1>
              {/* O status muda pela visualização do contrato (ação, como o inativar do cliente); aqui é informação */}
              <PilulaStatusContrato status={statusVal} />
              <span className={cn("text-xs font-medium px-2 py-0.5 rounded-full", bv.cls)}>{bv.txt}</span>
              {vendedor}
            </div>
            <BotoesAcao compact />
          </div>
        </div>

        {/* OR-07: de onde vem o preenchimento */}
        {doOrcamento && (
          <p className="text-sm text-ink bg-primary-50 border border-primary-200 rounded-card px-4 py-2.5" data-contrato-do-orcamento={doOrcamento.orcamentoId}>
            Preenchido com o orçamento <strong className="font-mono">{doOrcamento.codigo}</strong>. Confira valor e periodicidade antes de salvar.
          </p>
        )}

        {daLicitacao && (
          <p className="text-sm text-ink bg-primary-50 border border-primary-200 rounded-card px-4 py-2.5" data-contrato-da-licitacao={daLicitacao.licitacaoId}>
            Preenchido com a licitação <strong className="font-mono">{daLicitacao.numeroLicitacao}</strong>
            {daLicitacao.porMes ? ` (quantidades por mês, ${daLicitacao.meses} meses de ata)` : ""}.{" "}
            {!daLicitacao.porMes ? "Quantidades totais da planilha: ajuste para a cobrança. " : ""}
            {!daLicitacao.precoFinal ? "Preços da proposta: o valor final ainda não foi repartido. " : ""}
            Confira antes de salvar.
          </p>
        )}

        {modelo && (
          <p className="text-sm text-ink bg-primary-50 border border-primary-200 rounded-card px-4 py-2.5" data-contrato-duplicado={modelo.id}>
            Cópia do contrato <strong className="font-mono">{modelo.numero}</strong>. Confira o cliente, as datas e o número antes de salvar.
          </p>
        )}

        {/* A faixa do topo é só o resumo: o erro mora no campo (ERRO NO CAMPO) */}
        <ResumoDeErros />

        <div className="bg-white rounded-card shadow-card border border-surface-border overflow-hidden">
          <nav className="flex gap-1.5 overflow-x-auto px-4 pt-4 pb-4 border-b border-surface-border" role="tablist">
            {ABAS_CONTRATO.filter((t) => t.id !== "planos" || planosManutencao).map((t) => {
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

          <div className="min-w-0 p-5 sm:p-6 lg:p-8">

      {/* ABA 1 — Contrato */}
      <Painel ativo={aba === "contrato"} id="contrato">
        <FormSection title="Contrato" icon={<FileText className="w-3.5 h-3.5" />}>
          <FormGrid>
            <FormField label="Cliente" required name="clienteId" valor={watch("clienteId") ?? ""}>
              <Controller
                name="clienteId"
                control={control}
                render={({ field }) => (
                  // Cadastro único, fase 2: o campo único busca em todos os cadastros e mostra o tipo ao lado do nome;
                  // quem ainda não é Cliente ganha a etiqueta ao salvar. Locais e endereço seguem o cliente que já existe
                  <div className="flex gap-2">
                    <div className="flex-1 min-w-0">
                      <ClienteCombobox
                        value={field.value ?? ""}
                        onChange={(v) => { field.onChange(v); setClienteIdSelecionado(clienteDaEscolha(v)); setLocalPendente(null); }}
                        placeholder="Selecione o cliente"
                        nome="clienteId"
                      />
                    </div>
                    {field.value && field.value === clienteIdSelecionado && (
                      <EditarNoContexto comMoldura id={field.value} rotulo="Editar o cliente selecionado" edicao={CLIENTE.edicao()} />
                    )}
                  </div>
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
            <FormField label="Situação" required name="status"
              hint={isEditing ? "Mude a situação na visualização do contrato" : statusVal === "AGUARDANDO_ASSINATURA" ? "As cobranças começam quando o contrato for ativado" : undefined}>
              {isEditing ? (
                <div className="flex h-10 items-center">
                  <PilulaStatusContrato status={statusVal} />
                </div>
              ) : (
                <Select {...register("status")}>
                  {STATUS_CONTRATO_NOVO.map((v) => (<option key={v} value={v}>{LABELS_STATUS_CONTRATO[v]}</option>))}
                </Select>
              )}
            </FormField>
            <FormField label="Data de início" required name="dataInicio" formato="data">
              <Controller name="dataInicio" control={control} render={({ field }) => <InputData value={(field.value as string) ?? ""} onChange={field.onChange} aria-label="Data de início" />} />
            </FormField>
            <FormField label="Data de término" hint="Em branco = indeterminado" name="dataFim" formato="data">
              <Controller name="dataFim" control={control} render={({ field }) => <InputData value={(field.value as string) ?? ""} onChange={field.onChange} aria-label="Data de término" />} />
            </FormField>
          </FormGrid>
          <p className="flex items-center gap-1.5 text-xs text-ink-muted -mt-2">
            <CalendarDays className="w-3.5 h-3.5" /> Vigência total: <span className="font-semibold text-ink">{duracaoTexto}</span>
          </p>
        </FormSection>

        <FormSection title="Itens" icon={<ClipboardList className="w-3.5 h-3.5" />}>
          <ItensDoContrato
            itens={itens} onChange={(l) => { setItens(l); erros.limpar("itens"); }}
            desconto={desconto} onDesconto={(d) => { setDesconto(d); erros.limpar("desconto"); }}
            catalogo={catalogo} cadastro={cadastroServico}
            tabela={tabelaDoCliente} tabelaDoClienteId={tabelaDoClienteId}
            erroDesconto={erros.erroDe("desconto")}
          />
        </FormSection>

        <FormSection title="Valores e faturamento" icon={<DollarSign className="w-3.5 h-3.5" />}>
          <FormGrid>
            <FormField
              label="Repetir a cada"
              required
              dica="De quanto em quanto tempo o contrato cobra. Sai uma previsão no Contas a Receber e uma medição por período, sempre pelo valor ao lado (o valor de cada cobrança, sem multiplicar)."
              name="periodicidade"
            >
              <Select {...register("periodicidade")} data-periodicidade>
                {PERIODICIDADES_COBRANCA.map((v) => (<option key={v} value={v}>{LABELS_PERIODICIDADE[v] ?? v}</option>))}
              </Select>
            </FormField>
            <FormField label="Dia da geração das cobranças" dica="Dia do mês em que a cobrança é gerada (a medição), de 1 a 30 ou o último dia do mês. Em branco, vale o dia de faturamento do cliente." name="diaFaturamento">
              <Select {...register("diaFaturamento")} placeholder="Dia de faturamento do cliente" data-dia-geracao>
                {OPCOES_DIA_DO_MES.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
              </Select>
            </FormField>
            <FormField
              label={passo > 1 ? "Valor da cobrança (R$)" : "Valor mensal (R$)"}
              hint={passo > 1 ? (valorMensalNum ? `${formatarMoeda(valorMensalNum)} · ${textoFrequencia(passo)}` : `Cobrado ${textoFrequencia(passo)}`) : "Calculado: total líquido dos itens"}
              dica="A soma dos itens menos o desconto. Gera a previsão no Contas a Receber e a medição de cada período."
            >
              <div className="flex h-10 items-center rounded-lg border border-surface-border bg-surface-alt/60 px-3 text-sm font-medium text-ink" data-valor-cobranca>
                {valorMensalNum != null ? formatarMoeda(valorMensalNum) : "—"}
              </div>
            </FormField>
            <FormField label="Valor total (R$)" hint={passo > 1 ? "Calculado: valor da cobrança × cobranças na vigência" : "Calculado: valor mensal × meses de vigência"}>
              <div className="flex h-10 items-center rounded-lg border border-surface-border bg-surface-alt/60 px-3 text-sm font-medium text-ink" data-valor-total>
                {valorTotalCalc != null ? formatarMoeda(valorTotalCalc) : "—"}
                {passo > 1 && cobrancasNaVigencia != null && <span className="ml-1.5 text-xs font-normal text-ink-muted">({cobrancasNaVigencia} {cobrancasNaVigencia === 1 ? "cobrança" : "cobranças"})</span>}
              </div>
            </FormField>
          </FormGrid>

          <div className="space-y-2" data-servico-padrao>
            {/* O serviço da nota é o do 1º item com serviço (derivado); a prévia mostra cobrança − retenções */}
            <PreviaCobrancaContrato
              servicoId={servicoIdVal || null} valor={valorMensalVal}
              clienteId={clienteIdSelecionado || null} unidadeIds={(watch("unidadeIds") ?? []) as string[]}
            />
          </div>

          {/* PR2 (como no CA): classificação das cobranças; o vendedor fica no cabeçalho (Trocar vendedor) */}
          <div className="space-y-2" data-classificacao>
            <p className="text-xs font-bold text-ink-muted uppercase tracking-wider">Classificação</p>
            <FormGrid>
              <FormField label="Categoria financeira" name="categoriaId" dica="A categoria das contas a receber deste contrato. Em branco, vale a categoria padrão de mensalidade de contrato (Categorias financeiras › Configurar categorias padrão).">
                <Controller name="categoriaId" control={control} render={({ field }) => (
                  <>
                    <SeletorCategoria tipo="RECEITA" valor={(field.value as string) ?? ""} onChange={(v) => field.onChange(v)} vazio={vazioCategoriaDoContrato(categoriaPadrao)} nome="categoriaId" />
                    {!field.value && !categoriaPadrao && (
                      <p className="text-xs text-atencao-texto mt-1" data-aviso-sem-categoria>
                        {AVISO_SEM_CATEGORIA_CONTRATO}{" "}
                        <Link href={HREF_CATEGORIAS_PADRAO} target="_blank" className="underline font-medium">Definir a padrão</Link>
                      </p>
                    )}
                  </>
                )} />
              </FormField>
              <FormField label="Centro de custo" name="centroCustoId">
                <Controller name="centroCustoId" control={control} render={({ field }) => (
                  <SeletorCadastro entidade="centros-custo" valor={(field.value as string) ?? ""} vazio="Opcional" onChange={(v) => field.onChange(v)} nome="centroCustoId" />
                )} />
              </FormField>
            </FormGrid>
            {vendedor && <p className="text-xs text-ink-muted" data-vendedor-classificacao>O vendedor do contrato fica no alto da tela, ao lado da situação (com o Trocar vendedor).</p>}
          </div>

          {/* PR2 (como no CA): informações de pagamento que cada cobrança leva para o Contas a Receber */}
          <div className="space-y-3" data-informacoes-pagamento>
            <p className="text-xs font-bold text-ink-muted uppercase tracking-wider">Informações de pagamento</p>
            <FormGrid>
              <FormField label="Forma de pagamento" name="formaPagamento">
                <Select {...register("formaPagamento")} data-forma-pagamento>
                  <option value="">Não definida</option>
                  {Object.entries(LABELS_FORMA_PAGAMENTO).map(([v, l]) => (<option key={v} value={v}>{l}</option>))}
                </Select>
              </FormField>
              <FormField label="Conta de recebimento" name="contaBancariaId">
                <Controller name="contaBancariaId" control={control} render={({ field }) => (
                  <SeletorCadastro entidade="contas-bancarias" valor={(field.value as string) ?? ""} vazio="Não definida" onChange={(v) => field.onChange(v)} nome="contaBancariaId" />
                )} />
              </FormField>
              <FormField label="1º vencimento" name="primeiroVencimento" hint="Opcional" dica="A data da primeira cobrança (a do mês de início). As seguintes seguem a regra de vencimento abaixo.">
                <Controller name="primeiroVencimento" control={control} render={({ field }) => <InputData value={(field.value as string) ?? ""} onChange={field.onChange} aria-label="1º vencimento" />} />
              </FormField>
            </FormGrid>
          <div className="space-y-2">
            <p className="text-xs font-medium text-ink-muted">Vencimento</p>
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

            <FormGrid>
              <FormField label="Observações de pagamento" name="observacoesPagamento" dica="Vão na observação de cada conta a receber do contrato.">
                <Textarea {...register("observacoesPagamento")} rows={2} maxLength={1000} placeholder="Ex.: depósito identificado com o número do contrato" />
              </FormField>
              <FormField label="Observação da nota" name="observacaoNota" dica="Vai no fim da descrição da NFS-e de cada cobrança do contrato.">
                <Textarea {...register("observacaoNota")} rows={2} maxLength={500} placeholder="Ex.: contrato de manutenção preventiva" />
              </FormField>
            </FormGrid>
          </div>

          {/* PR3-A/B: rotina diária (medição → aprovação → NFS-e → boleto). Ligar/desligar pede Financeiro › Medições;
              NFS-e pede também Fiscal e boleto Contas a receber (tela e servidor) */}
          <p className="text-xs font-bold text-ink-muted uppercase tracking-wider">Envio automático</p>
          <div className="rounded-lg border border-surface-border px-3 divide-y divide-surface-linha" data-automacao>
            <ToggleSwitch
              label="Faturamento automático"
              description={faturamentoAutomaticoVal ? `A medição sai sozinha no dia de faturamento, ${textoFrequencia(passo)}.` : undefined}
              dica="No dia de faturamento, a rotina da manhã cria a medição e segue para a aprovação; se falhar, tenta por 2 dias e avisa no sino. Acompanhe em Financeiro › Faturamento de contratos."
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
              description={emitirNfseAutoVal && !servicoIdVal ? "Escolha o serviço do catálogo nos itens: sem ele, a NFS-e fica pendente." : undefined}
              dica="Após a aprovação, a NFS-e da medição é emitida no ambiente de Dados fiscais. Faltando dado, não emite e avisa no sino o que falta; pede a permissão Financeiro › Fiscal."
              checked={emitirNfseAutoVal}
              onChange={(v) => setValue("emitirNfseAuto", v, { shouldDirty: true })}
              disabled={!podeNfseAuto || !faturamentoAutomaticoVal}
            />
            {/* Contratos PR2b (como no CA): a NFS-e assim que a medição é aprovada ou só quando a cobrança é paga */}
            {emitirNfseAutoVal && (
              <div className="py-2 space-y-1" data-nfse-quando role="radiogroup" aria-label="Quando emitir a NFS-e">
                <p className="text-xs font-medium text-ink-muted">Emitir a NFS-e</p>
                <div className="flex flex-wrap gap-x-6 gap-y-1">
                  {([[false, "Assim que a cobrança for gerada"], [true, "Só quando a cobrança for paga"]] as const).map(([v, rotulo]) => (
                    <label key={String(v)} className="flex items-center gap-2 text-sm text-ink cursor-pointer">
                      <input type="radio" name="nfseSoQuandoPago" checked={nfseSoQuandoPagoVal === v} disabled={!podeNfseAuto || !faturamentoAutomaticoVal}
                        onChange={() => setValue("nfseSoQuandoPago", v, { shouldDirty: true })} className="accent-primary-600" />
                      {rotulo}
                    </label>
                  ))}
                </div>
                {nfseSoQuandoPagoVal && (
                  <p className="text-xs text-ink-muted" data-nfse-quando-pago-aviso>
                    A cobrança fica liberada para receber logo na aprovação; a nota sai na rodada do dia seguinte ao pagamento.
                  </p>
                )}
              </div>
            )}
            <ToggleSwitch
              label="Emitir e enviar o boleto sozinho"
              dica="Com a NF autorizada, o boleto de cada cobrança da medição é emitido no banco ligado e enviado por e-mail ao cliente. Pede a permissão Financeiro › Contas a receber."
              checked={emitirBoletoAutoVal}
              onChange={(v) => setValue("emitirBoletoAuto", v, { shouldDirty: true })}
              disabled={!podeBoletoAuto || !faturamentoAutomaticoVal}
            />
            {/* Contratos PR2b (como no CA): os detalhes da cobrança em aberto por e-mail, no dia escolhido */}
            <div className="py-2" data-email-detalhes>
              <FormField label="Enviar os detalhes da cobrança por e-mail no dia" hint="1 a 31" name="emailDetalhesDia"
                dica="No dia escolhido, todo mês, o cliente recebe por e-mail a cobrança em aberto que vence primeiro, com o boleto ou o lembrete. Em branco, não envia; dia 29 a 31 em mês curto vai no último dia.">
                <Input {...register("emailDetalhesDia")} type="number" min={1} max={31} placeholder="Não enviar" disabled={!podeAutomatizar} className="max-w-[8rem]" />
              </FormField>
            </div>
            {podeAutomatizar && !temNfse && (
              <p className="py-2 text-xs text-ink-muted" data-nfse-desligada>
                O módulo NFS-e está desligado: a cobrança espera a NF registrada à mão na medição.
              </p>
            )}
            {podeAutomatizar && temNfse && (!podeNfseAuto || !podeBoletoAuto) && (
              <p className="py-2 text-xs text-ink-muted" data-automacao-sem-permissao-etapa>
                {!podeNfseAuto && !podeBoletoAuto ? "A NFS-e e o boleto automáticos pedem as permissões Financeiro › Fiscal e Contas a receber." : !podeNfseAuto ? "A NFS-e automática pede a permissão Financeiro › Fiscal." : "O boleto automático pede a permissão Financeiro › Contas a receber."}
              </p>
            )}
            {!podeAutomatizar && (
              <p className="py-2 text-xs text-ink-muted" data-automacao-sem-permissao>Só quem tem a permissão Financeiro › Medições liga o faturamento automático.</p>
            )}
          </div>

          {/* PR2: Opções avançadas (fechadas): o que é só do Frivo (avulsos e materiais na fatura, despesas de campo) e o que já
              ficava recolhido (dia não útil, tipo e período na nota). Tudo continua valendo; só fica recolhido */}
          <div className="border border-surface-border rounded-lg">
            <button
              type="button" onClick={() => setMaisOpcoes((v) => !v)} aria-expanded={maisOpcoes} data-mais-opcoes
              className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium text-ink hover:bg-surface-alt/60 rounded-lg"
            >
              <span className="flex items-center gap-2"><SlidersHorizontal className="w-4 h-4 text-ink-muted" /> Opções avançadas</span>
              <span className="flex items-center gap-2 text-xs text-ink-muted">
                {!maisOpcoes && <span className="hidden sm:inline">{LABELS_TIPO_CONTRATO[watch("tipo")] ?? "—"}{watch("nfseReferencia") === "ANTERIOR" ? " · Nota do período anterior" : ""}</span>}
                <ChevronDown className={cn("w-4 h-4 transition-transform", maisOpcoes && "rotate-180")} />
              </span>
            </button>
            {maisOpcoes && (
              <div className="px-3 pb-3 pt-1 space-y-4 border-t border-surface-border" data-mais-opcoes-conteudo>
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
                      <input type="radio" name="materiaisCampo" checked={ativo}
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

          {/* REEMBOLSO: só um aviso na aprovação da despesa de campo; nada é faturado sozinho */}
          <div className="rounded-lg border border-surface-border px-3" data-reembolsa-despesas-contrato>
            <ToggleSwitch
              label="O cliente reembolsa as despesas de campo"
              dica="Ligado: a despesa de campo (combustível, estacionamento…) lançada numa OS deste contrato chega à aprovação com o aviso “Cliente reembolsa despesas”, para repassar ao cliente. Nada é faturado sozinho."
              checked={reembolsaDespesasVal}
              onChange={(v) => setValue("reembolsaDespesas", v, { shouldDirty: true })}
            />
          </div>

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
                  <FormField label="Período na nota" dica="O período que a nota e a cobrança descrevem (Ref.). Corrente é o da própria cobrança; Anterior, o que acabou de passar.">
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
            <p className="text-sm text-ink-muted py-3">{watch("clienteId") ? "Cadastro ainda sem locais. A inclusão é feita no contrato, depois de salvar." : <>Selecione um cliente primeiro (aba &quot;Contrato&quot;).</>}</p>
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
                      <p className="text-sm font-medium text-ink">{nomeComSituacao(u)}</p>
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
                  <PrimeiraVez compacto frase="Nenhum local coberto." />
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
                        <p className="text-sm font-medium text-ink">{nomeComSituacao(u)}</p>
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

      {/* ABA 3 — Planos de manutenção: a OS periódica nasce do plano (o contrato só aponta e dá o atalho) */}
      {planosManutencao && (
        <Painel ativo={aba === "planos"} id="planos">
          <FormSection title="Planos de manutenção" icon={<CalendarClock className="w-3.5 h-3.5" />} dica="A OS periódica é gerada pelo plano de manutenção (PMOC), com o cronograma por equipamento. O vínculo com este contrato é feito no plano.">
            {planosManutencao}
          </FormSection>
        </Painel>
      )}

      <Painel ativo={aba === "rt"} id="rt">
        <FormSection title="Responsável técnico" icon={<HardHat className="w-3.5 h-3.5" />}>
          <FormGrid>
            <FormField label="Responsável técnico" hint="Colaborador responsável por este contrato" name="responsavelTecnicoId" valor={watch("responsavelTecnicoId") ?? ""}
              dica="Contrato novo já vem com o responsável técnico principal da empresa (Configurações › Dados da empresa). Cadastrar ou editar aqui mexe no cadastro do colaborador, valendo em todo o sistema.">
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
                      setResponsaveis((l) => l.map((x) => (x.id === t.id ? { ...x, nome: t.nome, crea: t.crea, formacao: t.formacao ?? x.formacao } : x)));
                    })}
                  />
                )}
              />
            </FormField>
            <FormField label="ART" hint="Do cadastro de ARTs do cliente (o vencimento vem dela)" name="artId">
              <CampoArt clienteId={clienteIdSelecionado || null} artId={artSel.id} numeroLegado={initialData?.artNumero ?? null}
                onChange={(id, numero) => setArtSel({ id, numero })} />
            </FormField>
          </FormGrid>
          {/* D15: sem efeito no PDF ainda; fora da tela até existir (lib/contratos/opcoes-sem-rotina) */}
          {CONTRATO_OPCOES_ATIVAS.rtArtNoPdf && (
            <div className="border-t border-surface-linha pt-1 divide-y divide-surface-linha">
              <ToggleSwitch label="Exibir responsável técnico e ART no PDF/relatório da OS" description="" checked={!!watch("exibirRTPDF")} onChange={(v) => setValue("exibirRTPDF", v)} />
            </div>
          )}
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
            dica="A cada 12 meses, o contrato entra em Contratos › Reajustes e no sino com o valor novo; aplicar, adiar ou dispensar é manual. Aplicado, vale só para as cobranças futuras; o já cobrado não muda."
            checked={!!reajusteAtivo}
            onChange={(v) => setValue("reajusteAtivo", v, { shouldDirty: true })}
          />
          {reajusteAtivo && (
            <div className="space-y-4 border-l-2 border-surface-border pl-4 mt-2">
              <FormGrid cols={3}>
                <FormField label="Índice" hint={reajusteIndiceVal && reajusteIndiceVal !== "PERCENTUAL_FIXO" ? "O percentual é informado em Contratos › Reajustes." : undefined}>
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
                <ToggleSwitch label="Pede o aceite do cliente" description="O reajuste só é aplicado com o aceite registrado." checked={!!reajusteExigeAceiteVal} onChange={(v) => setValue("reajusteExigeAceite", v, { shouldDirty: true })} />
                <ToggleSwitch label="Avisar antes do aniversário" description="Aparece em Reajustes uns dias antes (sem sino)." checked={!!reajusteNotificarVal} onChange={(v) => setValue("reajusteNotificar", v, { shouldDirty: true })} />
              </div>
              {reajusteNotificarVal && (
                <FormField label="Dias antes">
                  <Input {...register("reajusteNotificarDias")} type="number" min={0} placeholder="30" />
                </FormField>
              )}
            </div>
          )}
          {isEditing && !!initialData?.reajustes?.length && <div className="mt-3"><HistoricoReajustes reajustes={initialData.reajustes} /></div>}
        </FormSection>

        {/* D5: a multa de rescisão. Só a sugestão do Encerrar a usa; nada é cobrado sozinho */}
        <FormSection title="Multa de rescisão" icon={<Scale className="w-3.5 h-3.5" />}
          dica="Ao encerrar o contrato, o Frivo sugere a multa e o proporcional dos dias do mês. Os valores são editáveis e só viram cobrança quando alguém confirma.">
          <FormGrid cols={3}>
            <FormField label="Multa">
              <Select {...register("multaRescisaoTipo", { onChange: (e) => { if (!e.target.value) setValue("multaRescisao", null as any, { shouldDirty: true }); } })} data-multa-rescisao-tipo>
                <option value="">Sem multa</option>
                <option value="PERCENTUAL">% do que falta da vigência</option>
                <option value="VALOR">Valor fixo</option>
              </Select>
            </FormField>
            {multaTipoVal === "PERCENTUAL" && (
              <FormField label="Percentual (%)" hint="Sobre as cobranças que o encerramento cancela.">
                <Input {...register("multaRescisao")} type="number" step="0.01" min={0} placeholder="20" data-multa-rescisao />
              </FormField>
            )}
            {multaTipoVal === "VALOR" && (
              <FormField label="Valor (R$)">
                <Input {...register("multaRescisao")} type="number" step="0.01" min={0} placeholder="0,00" data-multa-rescisao />
              </FormField>
            )}
          </FormGrid>
        </FormSection>

        {/* CT-08: renovação automática e alertas por contrato não existem. O aviso do fim da vigência é o da empresa
            (Configurações) e a renovação é o botão Renovar da visualização (lib/contratos/renovacao) */}
        <FormSection title="Observações" icon={<StickyNote className="w-3.5 h-3.5" />}>
          <FormField label="Cláusulas especiais, restrições, acordos adicionais">
            <Textarea {...register("observacoes")} placeholder="Informações adicionais…" rows={5} />
          </FormField>
        </FormSection>

        <FormSection title="Histórico de situação" icon={<History className="w-3.5 h-3.5" />}>
          <HistoricoStatusContrato historico={isEditing ? historicoStatus : []} />
        </FormSection>
      </Painel>

          </div>{/* fim do conteúdo */}

          <div className="flex items-center justify-end gap-3 px-5 sm:px-6 lg:px-8 py-4 bg-surface-alt/40 border-t border-surface-border">
            <BotoesAcao />
          </div>
        </div>
      </div>
      {perguntaValor && proximaParcela && (
        <DialogoAplicarValor
          aberto proxima={proximaParcela} valorAntes={Number(initialData?.valorMensal ?? 0)} valorDepois={valorMensalVal ?? 0}
          periodicidade={initialData?.periodicidade} referencia={initialData?.nfseReferencia} salvando={salvandoValor}
          onEscolher={async (aplicar) => { setSalvandoValor(true); try { await onSubmit(perguntaValor.data, perguntaValor.continuar, aplicar); } finally { setSalvandoValor(false); } }}
          onFechar={() => setPerguntaValor(null)}
        />
      )}
    </form>
    </ErrosDoFormulario>
  );
}
