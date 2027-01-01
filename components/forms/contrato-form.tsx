"use client";

import { comManter, nomeComSituacao } from "@/lib/cadastros/manter";
import { AVISO_SEM_CATEGORIA_CONTRATO, HREF_CATEGORIAS_PADRAO, vazioCategoriaDoContrato } from "@/lib/contratos/categoria";
import { DICA_PRAZO_ATENDIMENTO, DICA_PRAZO_DAQUI_EM_DIANTE, PrazosAtendimento } from "@/components/contratos/prazos-atendimento";
import { JORNADA_PADRAO, regrasAtendimentoSchema, rotuloDaJornada, type RegraAtendimento } from "@/lib/atendimento/prazo";
import { prazosDoFormulario, prazosParaOFormulario, type PrazosDoFormulario } from "@/lib/atendimento/formulario";
import { useState, useEffect, useMemo, useRef } from "react";
import { useIdDoForm } from "@/components/ui/use-id-do-form";
import { useForm, Controller } from "react-hook-form";
import { SelectCadastroRapido, CadastroRapidoModal, EditarNoContexto, usePodeCriar, type CampoRapido, type PermissaoCriar } from "@/components/ui/select-cadastro-rapido";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { clienteDaEscolha } from "@/lib/clientes/escolha";
import { CLIENTE, RESPONSAVEL_TECNICO, UNIDADE } from "@/components/cadastro-rapido/definicoes";
import { rtPadrao } from "@/lib/rt/registro";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import { contratoSchema, MAX_DESCRICAO_SERVICOS, MAX_NOME_CONTRATO, type ContratoInput } from "@/lib/validations";
import { novoLocalDoCliente, temEndereco, textoEndereco, unidadeDoCliente, type EnderecoCliente, type NovoLocal } from "@/lib/contratos/local-padrao";
import { descricaoContratoDaObra, idsDaUrl, origemObraDaUrl } from "@/lib/projetos/sugestao";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputNumero } from "@/components/ui/input-numero";
import { Select } from "@/components/ui/select";
import { Dica } from "@/components/ui/dica";
import { Textarea } from "@/components/ui/textarea";
import type { ContratoDoOrcamento } from "@/lib/contratos/do-orcamento-server";
import { porCobranca, type ContratoDaLicitacao } from "@/lib/licitacoes/contrato";
import { FormField, FormSection, FormGrid } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { toast } from "@/components/ui/avisos";
import { PilulaStatusContrato, type HistoricoStatusItem } from "@/components/contratos/status-contrato";
import { DialogoAplicarValor } from "@/components/contratos/aplicar-valor-contrato";
import { descricaoDaParcela, numeroDaParcela, perguntarComoAplicar, type AplicarValor, type ProximaParcela } from "@/lib/contratos/valor-contrato";
import { HistoricoReajustes, HistoricoStatusContrato, ProximoReajuste, type ReajusteItem } from "@/components/contratos/historico-contrato";
import { ContratoDocumentos } from "@/components/forms/contrato-documentos";
import {
  LABELS_TIPO_CONTRATO,
  LABELS_AJUSTE_FIM_SEMANA, LABELS_FORMA_PAGAMENTO, LABELS_INDICE_REAJUSTE, LABELS_MES,
  formatarData, formatarMoeda, cn,
} from "@/lib/utils";
import type { Contrato, Tecnico, Unidade } from "@prisma/client";
import type { SemDecimal } from "@/lib/decimal";
import { Building2, CalendarClock, FileText, HardHat, History, MapPin, Paperclip, Plus, StickyNote, Timer, Trash2, Users, Zap } from "lucide-react";
import { chaveDiaCivil, chaveHojeBR, diaCivilDeChave, diasAteDiaCivil } from "@/lib/fuso";
import { CampoArt } from "@/components/arts/campo-art";
import { detalheDaSugestao, type Sugestao } from "@/components/arts/art-sugerida";
import { numeroArt } from "@/lib/arts/rotulo";
import { InputData } from "@/components/ui/input-data";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { useTabelaPrecoCliente } from "@/hooks/use-tabela-preco-cliente";
import { PreviaCobrancaContrato } from "@/components/contratos/previa-cobranca";
import { ContratoPublicoCampos, type ContatoDoOrgao } from "@/components/contratos/contrato-publico-campos";
import { contratoEhPublico, diasDoAteste, publicoParaOFormulario, resumoDoPublico } from "@/lib/contratos/publico";
import { comNovoValor, type Acrescimos } from "@/lib/contratos/acrescimos";
import { AvisoAcrescimo } from "@/components/contratos/aviso-acrescimo";
import { ItensDosLocais } from "@/components/contratos/itens-do-local";
import { ItensDoContrato, itemDaTabela, linhaDoItem } from "@/components/contratos/itens-contrato";
import type { CadastroCatalogo, CatalogoItem, ItemTabela } from "@/components/orcamento/itens-tabela";
import { SERVICO } from "@/components/cadastro-rapido/definicoes";
import { CampoExecutor, codificarExecutor, decodificarExecutor, useOpcoesExecutor } from "@/components/pmoc/pmoc-executor-campo";
import { SugestaoDoCliente } from "@/components/equipes/sugestao-de-equipe";
import { DICA_EQUIPE_PREVENTIVA, DICA_EQUIPE_RESERVA, ROTULO_EQUIPE_PREVENTIVA, ROTULO_EQUIPE_RESERVA, nomeDaEquipePreventiva, nomeDaEquipeReserva } from "@/lib/contratos/equipe-preventiva";
import { itensDaCobranca, problemaDoContratoSemValor, problemaDosItens, servicoPrincipal, totaisDoContrato, type DescontoContrato } from "@/lib/contratos/itens";
import { mesesDaVigencia } from "@/lib/contratos/renovacao";
import { totalDasCobrancas, type ParcelaDoTotal } from "@/lib/contratos/total-vigencia";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { AtalhoDocumentacao } from "@/components/documentacao/atalho-documentacao";
import { PERIODICIDADES_COBRANCA, PRAZO_PADRAO_DIAS, passoCobranca, repeticaoDoPasso, textoFrequencia } from "@/lib/financeiro/contrato-previsao";
import Link from "next/link";
import { DICA_MODO, DICA_SEM_MODO, MODOS_MATERIAIS_CAMPO, ROTULO_CAMPO_CONTRATO, ROTULO_MODO, ROTULO_SEM_MODO, modoPadraoDoContrato, type ModoMateriaisCampo } from "@/lib/contratos/materiais-campo";
import { CONTRATO_OPCOES_ATIVAS, semCamposSemRotina } from "@/lib/contratos/opcoes-sem-rotina";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";
import { OPCOES_DIA_DO_MES, dataPrimeiraVenda, dataTermino, mesesDoPeriodo } from "@/lib/orcamentos/recorrencia";
import { DICA_CLIENTE_TRAVADO, DICA_INICIO_TRAVADO } from "@/lib/contratos/edicao";
import { MSG_COBRANCA_JA_VENCIDA, vencimentoFixoAntesDaGeracao, vencimentoParaEditar, vencimentosPrevistos } from "@/lib/contratos/vencimentos-tela";
import { localDePrestacao, localUnico, rotuloMunicipio } from "@/lib/fiscal/iss-municipio";
import { Calculado, FrequenciaDasVisitas, RecorrenciaCampos } from "@/components/orcamento/recorrencia-campos";
import { BlocoRecolhido, CampoVendedor, type DadosDaVenda, type VendaNaTela } from "@/components/orcamento/venda-campos";
import type { PropostaState } from "@/components/orcamento/proposta-campos";
import type { Desconto } from "@/lib/orcamentos/desconto-unico";
import { RodapeTelaCheia, SairDaTela, TelaCheia } from "@/components/ui/tela-cheia";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { LOCAIS_SEM_BUSCA, localCombina } from "@/lib/locais/busca";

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

/** O número guardado no formulário ("" e indefinido = vazio) */
const numeroDoCampo = (v: unknown): number | null => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

function toDateInput(date: Date | null | undefined) {
  return date ? chaveDiaCivil(date) : "";
}

type ResponsavelItem = Pick<Tecnico, "id" | "nome" | "crea"> & { formacao?: string | null; principal?: boolean };
type AnexoItem = { id: string; nome: string; tipo: string; tamanho: number; categoria?: string | null; criadoEm: string | Date };

/** O contrato como a página entrega (lib/decimal: os Decimal chegam como número) */
export interface ContratoComRelacoes extends SemDecimal<Contrato> {
  unidades?: Array<{ unidade: Unidade }>;
  responsavelTecnico?: ResponsavelItem | null;
  /** Equipe da preventiva gravada (aparece mesmo inativada) */
  equipePreventiva?: { nome: string } | null;
  tecnicoPreventiva?: { nome: string } | null;
  equipeReserva?: { nome: string } | null;
  tecnicoReserva?: { nome: string } | null;
  anexos?: AnexoItem[];
  reajustes?: ReajusteItem[];
  historicoStatus?: HistoricoStatusItem[];
  prazosAtendimento?: RegraAtendimento[];
  artItens?: { artId: string }[];
  /** Contrato público: o fiscal e o gestor gravados */
  fiscal?: ContatoDoOrgao | null;
  gestor?: ContatoDoOrgao | null;
  /** Contratos (itens, 15/12): os itens de serviço gravados */
  itens?: { id: string; servicoId: string | null; descricao: string; quantidade: number | string; valorUnitario: number | string }[];
}

/** O que a Nova venda (components/forms/orcamento-form) entrega ao contrato: um formulário só, com os mesmos campos */
export interface ContratoNaVenda {
  /** A escolha Orçamento, Venda avulsa ou Venda recorrente */
  tipo: React.ReactNode;
  cliente: string;
  onCliente: (v: string, c?: Parameters<NonNullable<React.ComponentProps<typeof ClienteCombobox>["onChange"]>>[1]) => void;
  /** Quantos produtos a venda já tinha: o contrato cobra serviços, eles ficam no orçamento */
  produtos: number;
  itens: ItemTabela[];
  onItens: React.Dispatch<React.SetStateAction<ItemTabela[]>>;
  venda: VendaNaTela;
  /** Mandar antes ao cliente, como proposta (ao lado do tipo da venda), com o que já foi digitado; ausente = quem só cria contratos */
  onProposta?: (digitado: ContratoDigitado) => void;
}

/** O que a pessoa já digitou no contrato e a proposta também tem. Início e dia da geração só quando mudaram: os de hoje são só o padrão */
export interface ContratoDigitado {
  nome: string; descricao: string; observacao: string; unidadeId: string | null;
  /** Sem ele, a proposta mostrava o total dos itens cheio, e o contrato aprovado perdia os itens e o desconto */
  desconto: Desconto | null;
  proposta: Partial<Pick<PropostaState, "valorMensal" | "frequenciaContrato" | "intervaloContrato" | "intervaloVisitas" | "dataInicioContrato" | "vigenciaMeses" | "diaFaturamento" | "diaVencimentoContrato" | "responsavelTecnicoId" | "artId" | "artNumero">>;
  venda: { categoriaId: string; centroCustoId: string; contaBancariaId: string; observacaoPagamento: string; observacaoNota: string; vendedorId: string };
  /** O término "Em uma data" que não fecha em meses inteiros: a proposta só conta meses, e a vigência vai em branco */
  terminoFora: string | null;
}

interface ContratoFormProps {
  initialData?: ContratoComRelacoes;
  /** Editar: a ART que deixou de ser a atual (encerrada ou retirada). O campo abre sem ART, e salvar sem escolher outra não mexe nela */
  artAnterior?: { numero: string; encerrada: boolean } | null;
  /** Editar, sem ART atual: a do plano vigente. "Usar" só preenche o campo; grava ao salvar */
  artsSugeridas?: Sugestao[];
  /** A versão que a tela abriu: o servidor recusa gravar por cima do que outra pessoa mudou (lib/contratos/versao-server) */
  versao?: string;
  /** Contratos (itens, 15/12): o catálogo de serviços ativos da empresa (lib/contratos/itens-server) */
  catalogoServicos?: CatalogoItem[];
  /** Contrato salvo (COM-1.2): o vendedor travado, com o "Trocar" para quem pode, na Classificação */
  vendedor?: React.ReactNode;
  /** Contrato novo: o próximo número (já preenchido) e os vendedores (quem cria vem escolhido) */
  novo?: DadosDaVenda;
  /** Dentro da Nova venda: o tipo da venda e o que a pessoa já preenchera antes de escolher Venda recorrente */
  naVenda?: ContratoNaVenda;
  /** Editar: o que a edição muda, escolhido antes de abrir (só a próxima cobrança ou todas as próximas) */
  aplicar?: AplicarValor | null;
  /**
   * Os planos de manutenção ligados (components/pmoc/pmoc-do-contrato) e o atalho para criar um, no Atendimento. Só
   * para quem vê PMOC, com o módulo ligado; sem ela, a parte não aparece. A OS periódica nasce do plano — o contrato não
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
  /** Contrato com órgão público ou Sistema S: quanto já subiu por aditivo (avisa perto do limite). null/ausente = particular */
  acrescimos?: Acrescimos | null;
  /** As cobranças já existentes, para o Valor total somar o que elas valem (só na edição) */
  cobrancasDoTotal?: { parcelas: ParcelaDoTotal[]; hoje: number } | null;
  /** Editar: o cliente é órgão público ou o contrato nasceu de licitação (o bloco Contrato público aparece sozinho) */
  publicoPeloCadastro?: boolean;
  /** Editar vindo de Outras ações › Contrato público: o bloco já abre ligado */
  ligarPublico?: boolean;
}

/**
 * Novo contrato = a Nova venda com Venda recorrente marcada (23/12, como no Conta Azul): uma página só, em tela cheia, na
 * ordem de preencher: informações, classificação, recorrência, itens, valor, pagamento, envio, observações e fiscal. O
 * que só a climatização tem (locais, prazo, responsável técnico, ART, planos PMOC) fica recolhido em Atendimento.
 *
 * Anotações 02/12 — o formulário é só de quem EDITA (ou cria): quem só tem "Contratos › visualizar" abre a
 * visualização (/contratos/[id]); a página de editar manda para lá. A troca de status é ação da visualização.
 */
export function ContratoForm({ initialData, artAnterior = null, artsSugeridas = [], versao, catalogoServicos = [], horarioComercial = rotuloDaJornada(JORNADA_PADRAO), vendedor, novo, naVenda, aplicar = null, acrescimos, cobrancasDoTotal, publicoPeloCadastro = false, ligarPublico = false, planosManutencao, regraMateriaisEmpresa = "INCLUSO", doOrcamento: doOrcamentoProp, modelo: modeloProp, categoriaPadrao = null, proximaParcela = null, daLicitacao: daLicitacaoProp }: ContratoFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const idForm = useIdDoForm();
  const isEditing = !!initialData;
  // Editar só a próxima cobrança: a tela mostra só os itens e o valor dela (o contrato fica como está)
  const soProxima = isEditing && aplicar === "PROXIMA" && !!proximaParcela;
  const versaoAberta = useRef(versao);
  // Gravou: a tela só troca quando a página do contrato chega. Até lá o Salvar fica travado (o número é automático: outro
  // clique criava um segundo contrato)
  const { salvando, comecar, terminar, vaiSair } = useSalvarUmaVez();
  const doOrcamento = isEditing ? null : doOrcamentoProp ?? null;
  // Duplicar: o modelo preenche o novo como a edição preenche o gravado (sem o que é só do contrato de origem)
  const daLicitacao = isEditing || doOrcamento ? null : daLicitacaoProp ?? null;
  const [totalDividido, setTotalDividido] = useState(false);
  const modelo = isEditing || doOrcamento || daLicitacao ? null : modeloProp ?? null;
  const base = initialData ?? modelo ?? undefined;
  // OR-07: o orçamento aprovado traz o cliente e o local (como a sugestão da obra, pelo mesmo caminho)
  const clienteIdParam = doOrcamento?.clienteId ?? daLicitacao?.clienteId ?? searchParams.get("clienteId") ?? "";
  // O-5 (PR D): a sugestão da obra entregue abre o contrato novo com os locais dos equipamentos e a obra de origem
  const unidadeIdsParam = isEditing || !clienteIdParam ? [] : doOrcamento ? doOrcamento.unidadeIds : idsDaUrl(searchParams.get("unidadeIds"));
  const origemObra = isEditing ? null : origemObraDaUrl(searchParams.get("origemObra"));
  // ?aba=planos (o atalho do relatório de manutenções) e ?aba=rt (o "Escolher a ART" da visualização) abrem o Atendimento
  const abrirAtendimento = ["planos", "rt", "escopo"].includes(searchParams.get("aba") ?? "");

  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [responsaveis, setResponsaveis] = useState<ResponsavelItem[]>([]);
  const [clienteIdSelecionado, setClienteIdSelecionado] = useState(clienteDaEscolha(base?.clienteId ?? (naVenda?.cliente || clienteIdParam)));
  // Anotações 03/12: os itens oferecem só o que o cliente pode ver (sem tabela, o catálogo geral; com tabela, os dela
  // primeiro; exclusivo de outra tabela, nunca — o já gravado fica). lib/precos/catalogo-cliente. Frente F: na edição, a
  // tabela do próprio contrato (se tiver) vale no lugar da do cliente
  const { tabela: tabelaDoCliente, tabelaId: tabelaDoClienteId } = useTabelaPrecoCliente(clienteIdSelecionado || null, initialData?.id ?? null);
  // Anotações 01/12 (D): a ART vem do cadastro único (o número digitado antes fica como "sem cadastro" até escolher)
  const [artSel, setArtSel] = useState<{ id: string | null; numero: string | null }>({ id: initialData?.artItens?.[0]?.artId ?? null, numero: artAnterior ? null : initialData?.artNumero ?? null });
  // Trocou o cliente: a ART escolhida era do outro cliente
  const clienteDaArt = useRef(clienteIdSelecionado);
  useEffect(() => {
    if (clienteDaArt.current !== clienteIdSelecionado) { clienteDaArt.current = clienteIdSelecionado; setArtSel({ id: null, numero: null }); }
  }, [clienteIdSelecionado]);
  const [gerandoNumero, setGerandoNumero] = useState(false);

  // Contratos (itens, 15/12): os itens de serviço e o desconto; o valor de cada cobrança é DERIVADO deles (só exibido).
  // Contrato de antes do SQL dos itens abre com o item único de sempre; o do orçamento, com os itens e o desconto dele.
  const [itensProprios, setItensProprios] = useState<ItemTabela[]>(() => {
    if (initialData) {
      return itensDaCobranca({ ...initialData, itens: initialData.itens ?? [] })
        .map((it, i) => linhaDoItem({ ...it, id: initialData.itens?.[i]?.id }, i));
    }
    // Duplicar: os mesmos itens, como linhas novas (sem o id do outro contrato)
    if (modelo) return itensDaCobranca({ ...modelo, itens: modelo.itens ?? [] }).map((it, i) => linhaDoItem(it, i));
    // Licitação ganha: as linhas da planilha, com o preço final (ou o da proposta)
    if (daLicitacao?.itens.length) return daLicitacao.itens.map((it, i) => linhaDoItem(it, i));
    if (doOrcamento) return doOrcamento.itens.map((it, i) => linhaDoItem(it, i));
    return [];
  });
  // Na Nova venda, os itens são os da venda: trocar o tipo não perde o que já foi digitado
  const itens = naVenda ? naVenda.itens : itensProprios;
  const setItens = naVenda ? naVenda.onItens : setItensProprios;
  const [desconto, setDesconto] = useState<DescontoContrato>(() => ({
    tipo: doOrcamento?.desconto ? "VALOR" : base?.descontoTipo ?? null, valor: doOrcamento?.desconto ?? (base?.desconto != null ? Number(base.desconto) : null),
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
  const [perguntaValor, setPerguntaValor] = useState<ContratoInput | null>(null);
  const [salvandoValor, setSalvandoValor] = useState(false);
  const itensContrato = useMemo(() => itens.map(itemDaTabela), [itens]);
  const totaisItens = totaisDoContrato(itensContrato, desconto);

  // Contrato público (número e processo no órgão, valor global, fiscal…): só aparece com órgão público, licitação ou quando a pessoa liga
  const [publico, setPublico] = useState(() => {
    const p = publicoParaOFormulario(base, !!modelo);
    return ligarPublico ? { ...p, contratoPublico: true } : p;
  });
  const [mexeuNoPublico, setMexeuNoPublico] = useState(ligarPublico);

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
  const [buscaLocal, setBuscaLocal] = useState("");
  // Criar endereço aqui já era permitido a quem cuida do contrato; mantém isso e soma quem edita clientes
  const podeCriarUnidade = usePodeCriar(PERMISSAO_UNIDADE_CONTRATO);

  // Contrato novo: tudo já vem preenchido como no Conta Azul (número, início e dia da geração de hoje, 12 meses)
  const hoje = chaveHojeBR();
  const numeroSugerido = novo?.codigo ?? "CT-";
  const [vendedorId, setVendedorId] = useState(naVenda?.venda.vendedorId || novo?.vendedorId || "");
  // Término: período (em meses; vazio = indeterminado) ou uma data exata (o gravado que não fecha um período)
  const [termino, setTermino] = useState<{ emData: boolean; meses: string }>(() => {
    if (daLicitacao?.dataFim) {
      const m = mesesDoPeriodo(daLicitacao.dataInicio ?? hoje, daLicitacao.dataFim);
      return m ? { emData: false, meses: String(m) } : { emData: true, meses: "" };
    }
    if (!base) return { emData: false, meses: "12" };
    const [ini, fim] = [toDateInput(base.dataInicio), toDateInput(base.dataFim)];
    if (!fim) return { emData: false, meses: "" };
    const meses = mesesDoPeriodo(ini, fim);
    return meses ? { emData: false, meses: String(meses) } : isEditing ? { emData: true, meses: "" } : { emData: false, meses: "12" };
  });

  const unidadeIdsIniciais = base?.unidades?.map((u) => u.unidade.id) ?? [];

  const {
    register, handleSubmit, control, watch, setValue, getValues,
    formState: { errors, isSubmitting, isSubmitted },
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
          intervaloMeses: base.intervaloMeses ?? null,
          intervaloVisitas: base.intervaloVisitas ?? null,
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
          ...vencimentoParaEditar({ ...base, diaFaturamento: base.diaFaturamento == null ? null : Number(base.diaFaturamento) }),
          // PR2 (faturamento como no CA): classificação e pagamento das cobranças
          categoriaId: (base as any).categoriaId ?? "",
          centroCustoId: (base as any).centroCustoId ?? "",
          contaBancariaId: (base as any).contaBancariaId ?? "",
          formaPagamento: (base as any).formaPagamento ?? "",
          primeiroVencimento: toDateInput((base as any).primeiroVencimento),
          observacoesPagamento: (base as any).observacoesPagamento ?? "",
          observacaoNota: (base as any).observacaoNota ?? "",
          // Sem o ajuste gravado (proposta convertida, planilha, contrato antigo) o vencimento fica no dia: vazio, o campo
          // abria na primeira opção (Antecipar) e salvar qualquer coisa mudava os vencimentos em silêncio
          ajusteFinsDeSemana: base.ajusteFinsDeSemana ?? "MANTER",
          // Escopo
          descricaoServicos: base.descricaoServicos ?? "",
          nome: base.nome ?? "",
          replicarDescricaoOs: base.replicarDescricaoOs ?? false,
          equipePreventivaId: base.equipePreventivaId ?? null,
          tecnicoPreventivaId: base.tecnicoPreventivaId ?? null,
          equipeReservaId: base.equipeReservaId ?? null,
          tecnicoReservaId: base.tecnicoReservaId ?? null,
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
            numero: numeroSugerido, status: "ATIVO" as const, dataInicio: hoje, diaFaturamento: base.diaFaturamento ?? Number(hoje.slice(8)), dataFim: undefined, primeiroVencimento: undefined, artNumero: "", artVencimento: undefined,
            recorrencia: false, frequenciaRecorrencia: null, diaRecorrencia: null, fimSemanaRecorrencia: null, tipoOsRecorrenciaId: "", tecnicoRecorrenciaId: "",
          }),
        }
      : {
          clienteId: naVenda?.cliente || clienteIdParam || undefined,
          ...(naVenda ? {
            categoriaId: naVenda.venda.categoriaId, centroCustoId: naVenda.venda.centroCustoId, contaBancariaId: naVenda.venda.contaBancariaId,
            observacoesPagamento: naVenda.venda.observacaoPagamento, observacaoNota: naVenda.venda.observacaoNota,
          } : {}),
          ...(origemObra ? { descricaoServicos: descricaoContratoDaObra(origemObra) } : {}),
          ...(doOrcamento ? { descricaoServicos: doOrcamento.descricaoServicos || undefined, valorMensal: doOrcamento.valorMensal ?? undefined } : {}),
          ...(daLicitacao ? { descricaoServicos: daLicitacao.descricaoServicos, dataFim: daLicitacao.dataFim ?? undefined } : {}),
          status: "ATIVO",
          // Tipo continua obrigatório no banco: o padrão evita que a seção recolhida trave o cadastro
          tipo: "MANUTENCAO_PREVENTIVA",
          periodicidade: "MENSAL",
          intervaloMeses: null,
          intervaloVisitas: null,
          unidadeIds: [],
          numero: numeroSugerido,
          dataInicio: daLicitacao?.dataInicio ?? hoje,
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
          diaFaturamento: Number(hoje.slice(8)),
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
  // Depois da 1ª tentativa de salvar, corrigir o campo tira o erro na hora
  const mudou = { shouldDirty: true, shouldValidate: isSubmitted };
  // ERRO NO CAMPO: os erros do zod + os da tela/servidor no mesmo lugar; o 1º erro abre o bloco recolhido e recebe o foco
  const erros = useErrosDoFormulario({ rhf: errors });

  const reajusteAtivo = watch("reajusteAtivo");
  const reajusteIndiceVal = watch("reajusteIndice");
  const reajusteNotificarVal = watch("reajusteNotificar");
  const reajusteExigeAceiteVal = watch("reajusteExigeAceite");
  const multaTipoVal = watch("multaRescisaoTipo");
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
  const numeroVal = watch("numero") ?? "";
  const repeticao = { periodicidade: watch("periodicidade") ?? "MENSAL", intervaloMeses: (watch("intervaloMeses") as number | null | undefined) ?? null };
  const intervaloVisitas = watch("intervaloVisitas") as number | null | undefined;
  const diaFaturamentoVal = watch("diaFaturamento");
  const numeroAutomatico = !isEditing && numeroVal === numeroSugerido;

  // A data de término sai do período escolhido (a pessoa não digita o que dá para calcular)
  useEffect(() => {
    if (termino.emData) return;
    const fim = (termino.meses && dataTermino(dataInicioVal, Number(termino.meses))) || "";
    if ((getValues("dataFim") ?? "") !== fim) setValue("dataFim", fim);
  }, [termino, dataInicioVal, getValues, setValue]);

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
    if (soProxima || !clienteIdSelecionado || unidadesDe !== clienteIdSelecionado || enderecoCliente?.clienteId !== clienteIdSelecionado) return;
    if (localSugeridoPara.current === clienteIdSelecionado) return;
    localSugeridoPara.current = clienteIdSelecionado;
    const atuais = (watch("unidadeIds") ?? []) as string[];
    if (atuais.length > 0 || !temEndereco(enderecoCliente.end)) return;
    const existente = unidadeDoCliente(unidades, enderecoCliente.end);
    if (existente) setValue("unidadeIds", [existente.id]);
    else if (podeCriarUnidade) setLocalPendente(novoLocalDoCliente(enderecoCliente.end));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soProxima, clienteIdSelecionado, unidadesDe, enderecoCliente, podeCriarUnidade]);

  async function gerarNumero() {
    setGerandoNumero(true);
    try {
      const res = await fetch("/api/contratos/proximo-numero");
      if (res.ok) { const d = await res.json(); if (d.numero) setValue("numero", d.numero); }
    } catch {} finally { setGerandoNumero(false); }
  }

  // Meses COBRADOS na vigência (CO4) e o total = a soma das cobranças reais (lib/contratos/total-vigencia, a conta da ficha)
  const mesesVigencia = dataInicioVal ? mesesDaVigencia(dataInicioVal, dataFimVal || null) : null;
  const valorMensalNum = valorMensalVal;
  const passo = passoCobranca(repeticao);
  const cobrancasNaVigencia = mesesVigencia != null ? Math.ceil(mesesVigencia / passo) : null;
  const daTela = { ...repeticao, dataInicio: dataInicioVal ?? "", dataFim: dataFimVal || null, valor: valorMensalNum ?? null };
  const gravado = initialData
    ? { periodicidade: initialData.periodicidade, intervaloMeses: initialData.intervaloMeses, dataInicio: toDateInput(initialData.dataInicio), dataFim: toDateInput(initialData.dataFim) || null, valor: initialData.valorMensal != null ? Number(initialData.valorMensal) : null }
    : undefined;
  const valorTotalCalc = dataInicioVal ? totalDasCobrancas(daTela, cobrancasDoTotal?.parcelas ?? [], cobrancasDoTotal?.hoje ?? 0, gravado) : null;
  const { pode: podePerm } = usePermissoes();
  const podeAutomatizar = podePerm("financeiro", "medicoes");
  const faturamentoAutomaticoVal = !!watch("faturamentoAutomatico");
  const aprovacaoAutomaticaVal = !!watch("aprovacaoAutomatica");
  const reembolsaDespesasVal = !!watch("reembolsaDespesas");
  // PR3-B: NFS-e e boleto automáticos pedem também a permissão de emitir cada um à mão
  // Loja de Módulos: NFS-e desligada = a chave fica travada (o valor salvo não muda; a rotina espera a NF à mão)
  const temNfse = useModulos().tem("fiscal");
  const temPmoc = useModulos().tem("pmoc");
  const podeNfseAuto = podeAutomatizar && temNfse && podePerm("financeiro", "fiscal");
  const podeBoletoAuto = podeAutomatizar && podePerm("financeiro", "contasReceber");
  const emitirNfseAutoVal = !!watch("emitirNfseAuto");
  const emitirBoletoAutoVal = !!watch("emitirBoletoAuto");
  const nfseSoQuandoPagoVal = !!watch("nfseSoQuandoPago");

  // "Vencer sempre no": no dia da geração, N dias depois dela ou num dia fixo do mês; a tela mostra as datas
  const diasAposVal = watch("diasAposVencimento");
  const diaFixoVal = watch("diaFixoMes");
  const [emDias, setEmDias] = useState(() => Number(getValues("diasAposVencimento") ?? 0) > 0);
  // Geração no dia 1 sem prazo escolhido: vale o prazo padrão de 30 dias, e o campo diz isso
  const semPrazoNoDia1 = (diasAposVal == null || String(diasAposVal) === "") && Number(diaFaturamentoVal) === 1;
  const vencerNo = tipoVencimentoVal === "DIA_FIXO_MES" && diaFixoVal ? String(diaFixoVal) : tipoVencimentoVal !== "DIA_FIXO_MES" && (emDias || semPrazoNoDia1) ? "DIAS" : "GERACAO";
  function mudarVencerNo(v: string) {
    setEmDias(v === "DIAS");
    const fixo = v !== "DIAS" && v !== "GERACAO";
    setValue("tipoVencimento", fixo ? "DIA_FIXO_MES" : "DIAS_APOS_FATURAMENTO", mudou);
    setValue("diaFixoMes", fixo ? Number(v) : null, mudou);
    setValue("diasAposVencimento", v === "DIAS" ? (diasAposVal || PRAZO_PADRAO_DIAS) : fixo ? null : 0, mudou);
  }
  function digitado(): ContratoDigitado {
    const v = getValues(), texto = (x: unknown) => (typeof x === "string" ? x : "");
    const inicio = texto(v.dataInicio), dia = Number(v.diaFaturamento) || null;
    const locais = (v.unidadeIds ?? []) as string[];
    // A data de término vira meses só quando fecha certo, e aí o início vai junto: sem ele, o término andaria
    const fim = termino.emData ? texto(v.dataFim).slice(0, 10) : "", mesesDaData = fim ? mesesDoPeriodo(inicio || hoje, fim) : null;
    return {
      nome: texto(v.nome), descricao: texto(v.descricaoServicos), observacao: texto(v.observacoes), unidadeId: locais.length === 1 ? locais[0] : null,
      desconto: desconto.valor ? { valor: desconto.valor, tipo: desconto.tipo ?? "VALOR" } : null,
      proposta: {
        ...(valorMensalVal && { valorMensal: String(valorMensalVal) }),
        frequenciaContrato: repeticao.periodicidade ?? "MENSAL", intervaloContrato: repeticao.intervaloMeses ?? null, intervaloVisitas: intervaloVisitas ?? null,
        ...(inicio && (inicio !== hoje || mesesDaData) && { dataInicioContrato: inicio }),
        ...(dia && dia !== Number(hoje.slice(8)) && { diaFaturamento: String(dia) }),
        ...(!termino.emData ? { vigenciaMeses: termino.meses } : fim && { vigenciaMeses: mesesDaData ? String(mesesDaData) : "" }),
        ...(v.tipoVencimento === "DIA_FIXO_MES" && v.diaFixoMes && { diaVencimentoContrato: String(v.diaFixoMes) }),
        ...(v.responsavelTecnicoId && { responsavelTecnicoId: v.responsavelTecnicoId }),
        ...(artSel.id && { artId: artSel.id, artNumero: artSel.numero ?? "" }),
      },
      venda: {
        categoriaId: texto(v.categoriaId), centroCustoId: texto(v.centroCustoId), contaBancariaId: texto(v.contaBancariaId),
        observacaoPagamento: texto(v.observacoesPagamento), observacaoNota: texto(v.observacaoNota), vendedorId,
      },
      terminoFora: fim && !mesesDaData ? fim : null,
    };
  }
  const vencimentos = vencimentosPrevistos({
    inicio: dataInicioVal, fim: dataFimVal, ...repeticao, diaFaturamento: diaFaturamentoVal, tipoVencimento: tipoVencimentoVal,
    diasAposVencimento: diasAposVal, diaFixoMes: diaFixoVal, diaVencimento: base?.diaVencimento ?? null, ajusteFinsDeSemana: watch("ajusteFinsDeSemana"),
    primeiroVencimento: (watch("primeiroVencimento") as string) || null,
  }, { hoje, quantidade: 4, diaCliente: enderecoCliente?.end.diaFaturamento ?? null, aPartirDe: isEditing ? hoje : null, doMesAtual: !isEditing });
  const primeiraVenda = dataPrimeiraVenda(dataInicioVal, diaFaturamentoVal ? Number(diaFaturamentoVal) : null);
  const venceAntes = !isEditing && !!vencimentos[0] && !!primeiraVenda && vencimentos[0] < primeiraVenda
    || isEditing && vencimentoFixoAntesDaGeracao(tipoVencimentoVal, diaFixoVal, diaFaturamentoVal);

  // Zod recusou: os erros já estão nos campos (rhf); rola e foca o primeiro, abrindo o bloco dele
  function onError() {
    erros.definir({});
    erros.focar();
  }

  async function onSubmit(data: ContratoInput, escolhido?: AplicarValor) {
    if (!comecar()) return;
    try { await gravar(data, escolhido); } finally { terminar(); }
  }
  async function gravar(data: ContratoInput, escolhido?: AplicarValor) {
    erros.limparTudo(); setErroPrazos("");
    // Prazo de atendimento: confere antes de enviar (a mesma regra que o servidor aplica)
    const prazos = regrasAtendimentoSchema.safeParse(prazosDoFormulario(prazosAtendimento));
    if (!prazos.success) {
      const msg = prazos.error.issues[0]?.message ?? "Prazo de atendimento inválido. Confira o campo.";
      setErroPrazos(msg);
      erros.validar({ prazosAtendimento: msg });
      return;
    }
    // Dia da geração: obrigatório (o contrato de antes, que segue o dia do cliente, continua valendo sem ele)
    if (!data.diaFaturamento && (!isEditing || initialData?.diaFaturamento)) { erros.validar({ diaFaturamento: "Escolha o dia da geração." }); return; }
    // Itens: confere antes de enviar (a mesma regra que o servidor aplica)
    const problemaItens = problemaDosItens(itensContrato, desconto)
      ?? problemaDoContratoSemValor({ status: isEditing ? initialData?.status : data.status, faturamentoAutomatico: data.faturamentoAutomatico, itens: itensContrato, desconto });
    if (problemaItens) { erros.validar({ [problemaItens.campo]: problemaItens.erro }); return; }
    // D2 (como no CA): o valor mudou num contrato Ativo com parcela prevista → pergunta onde vale (só ela ou todas as próximas)
    const mudouOValor = isEditing && perguntarComoAplicar({ status: initialData?.status, valorAntes: initialData?.valorMensal, valorDepois: valorMensalVal, proxima: proximaParcela });
    if (soProxima && !mudouOValor) { erros.validar({ itens: "Mude os itens ou o desconto: o valor desta cobrança continua o mesmo." }); return; }
    // A escolha foi feita ao clicar em Editar; quem chegou por outro caminho escolhe agora
    const aplicarValor = mudouOValor ? escolhido ?? aplicar ?? undefined : undefined;
    if (mudouOValor && !aplicarValor) { setPerguntaValor(data); return; }
    // 1º local vindo do cadastro do cliente: cria o local agora (só se ainda não existir um igual)
    let unidadeIds = [...(data.unidadeIds ?? [])];
    if (!soProxima && localPendente && data.clienteId === clienteIdSelecionado) {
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
      artId: artAnterior && !artSel.id && clienteIdSelecionado === initialData?.clienteId ? undefined : artSel.id,
      artNumero: artSel.id ? artSel.numero ?? undefined : data.artNumero,
      // OR-07: o contrato guarda o orçamento de origem (o servidor confere de novo)
      origemOrcamentoId: doOrcamento?.orcamentoId ?? null,
      // Contrato novo: o vendedor escolhido e se o número é o sugerido (ocupado enquanto a tela estava aberta = o próximo)
      ...(!isEditing && vendedorId && vendedorId !== novo?.vendedorId ? { vendedorId } : {}),
      ...(numeroAutomatico ? { numeroAutomatico: true } : {}),
      origemLicitacaoId: daLicitacao?.licitacaoId ?? null,
      // D2: onde vale o valor novo (só quando a pergunta apareceu)
      ...(aplicarValor ? { aplicarValor } : {}),
      ...(isEditing && versaoAberta.current ? { versao: versaoAberta.current } : {}),
      // Contrato particular: nada vai, e o gravado fica como está
      ...(mostrarPublico && !soProxima ? { publico } : {}),
    };
    try {
      const url = isEditing ? `/api/contratos/${initialData!.id}` : "/api/contratos";
      const res = await gravarConferindoMudanca(url, payload, isEditing ? "PUT" : "POST");
      // O erro do servidor cai no campo certo ({ erro, campos }: número repetido, cliente, prazos…)
      if (!res.ok) {
        const e = erros.erroDaApi(await res.json().catch(() => ({})), "Não foi possível salvar o contrato. Tente de novo.");
        const doPrazo = Object.entries(e.campos).find(([k]) => k === "prazosAtendimento" || k.startsWith("prazosAtendimento."));
        if (doPrazo) setErroPrazos(doPrazo[1]);
        setPerguntaValor(null);
        return;
      }
      // Trava o Salvar até a tela sair; e sem isto, "Sair sem salvar?" perguntava depois de salvar (FX-17)
      vaiSair();
      const saved = await res.json().catch(() => ({}));
      if (saved?.versao) versaoAberta.current = saved.versao;
      // Anotações 02/12: "Salvar" volta para a VISUALIZAÇÃO do contrato (o criado também)
      const id = isEditing ? initialData!.id : saved?.id;
      setPerguntaValor(null);
      const soNaParcela = aplicarValor === "PROXIMA" && proximaParcela;
      toast(soNaParcela ? `Contrato salvo. O valor novo vale só para a parcela ${numeroDaParcela(proximaParcela) ?? "prevista"}.` : isEditing ? "Contrato salvo." : "Contrato criado.");
      router.push(id ? `/contratos/${id}` : "/contratos"); router.refresh();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); }
  }

  const salvar = handleSubmit((d) => onSubmit(d), onError);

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

  // O local da prestação (a cidade da nota e do ISS) sai dos locais do contrato ou do cadastro do cliente, como no servidor
  const outrosLocais = unidades.filter((u) => !unidadeIdsAtuais.includes(u.id));
  const outrosVistos = outrosLocais.filter((u) => localCombina(u, buscaLocal));
  const locaisDoContrato = [...unidades.filter((u) => unidadeIdsAtuais.includes(u.id)), ...(localPendente ? [localPendente] : [])];
  const dosLocais = localDePrestacao([localUnico(locaisDoContrato)]);
  const localPrestacao = dosLocais ?? localDePrestacao([enderecoCliente?.end]);
  const rtEscolhido = responsaveis.find((r) => r.id === watch("responsavelTecnicoId"));
  const nLocais = locaisDoContrato.length;
  // Equipe da preventiva: uma equipe OU um colaborador, no mesmo campo do plano de manutenção
  const opcoesEquipe = useOpcoesExecutor();
  const equipeGravada = nomeDaEquipePreventiva(base);
  const valorEquipeBase = codificarExecutor({ tecnicoId: base?.tecnicoPreventivaId, equipeId: base?.equipePreventivaId });
  const valorEquipe = codificarExecutor({ tecnicoId: watch("tecnicoPreventivaId"), equipeId: watch("equipePreventivaId") });
  const opcoesReserva = {
    ...opcoesEquipe,
    tecnicos: opcoesEquipe.tecnicos.filter((t) => `t:${t.id}` !== valorEquipe), equipes: opcoesEquipe.equipes.filter((e) => `e:${e.id}` !== valorEquipe),
  };
  const reservaGravada = nomeDaEquipeReserva(base);
  const valorReservaBase = codificarExecutor({ tecnicoId: base?.tecnicoReservaId, equipeId: base?.equipeReservaId });
  const valorReserva = codificarExecutor({ tecnicoId: watch("tecnicoReservaId"), equipeId: watch("equipeReservaId") });
  const mudarReserva = (v: string) => {
    const e = decodificarExecutor(v);
    setValue("equipeReservaId", e.equipeId, { shouldDirty: true });
    setValue("tecnicoReservaId", e.tecnicoId, { shouldDirty: true });
  };
  const resumoAtendimento = [nLocais ? `${nLocais} ${nLocais === 1 ? "local" : "locais"}` : null, rtEscolhido ? `RT ${rtEscolhido.nome}` : null, artSel.numero ? `ART ${artSel.numero}` : null].filter(Boolean).join(" · ");

  // PR4 (D8): o próximo reajuste (ou o que está esperando decisão) — o mesmo da visualização
  const proximoReajuste = (
    <ProximoReajuste
      c={{ itens: itensContrato, desconto, status: statusVal, dataInicio: dataInicioVal, valorMensal: valorMensalNum, reajusteIndice: reajusteIndiceVal, reajustePercentual: reajustePercentualVal, reajusteMesAniversario: reajusteMesVal ? Number(reajusteMesVal) : null, reajusteDataBase: publico.contratoPublico === false ? null : publico.reajusteDataBase, reajusteAdiadoAte: initialData?.reajusteAdiadoAte ?? null }}
      decididos={(initialData?.reajustes ?? []).map((r) => r.anoReferencia).filter((a): a is number => typeof a === "number")}
      podeDecidir={isEditing && podePerm("contratos", "editar")}
    />
  );

  const peloCadastro = isEditing ? publicoPeloCadastro : !!daLicitacao || (enderecoCliente?.clienteId === clienteIdSelecionado && !!enderecoCliente.end.orgaoPublico);
  const ehPublico = contratoEhPublico(publico.contratoPublico, peloCadastro);
  const mostrarPublico = ehPublico || mexeuNoPublico;
  const contatosDoOrgao = [base?.fiscal, base?.gestor].filter((c, i, l): c is ContatoDoOrgao => !!c && l.findIndex((x) => x?.id === c.id) === i);

  const camposItens = (
    <div className="card-padded" data-itens-do-contrato>
      <ItensDoContrato
        itens={itens} onChange={(l) => { setItens(l); erros.limpar("itens"); }}
        desconto={desconto} onDesconto={(d) => { setDesconto(d); erros.limpar("desconto"); }}
        catalogo={catalogo} cadastro={cadastroServico}
        tabela={tabelaDoCliente} tabelaDoClienteId={tabelaDoClienteId}
        erroDesconto={erros.erroDe("desconto")}
      />
      {/* A planilha do edital não tem serviço do catálogo, e sem ele a nota não sai: um serviço só, para todas as linhas */}
      {daLicitacao && itens.length > 0 && catalogo.length > 0 && (
        <div className="mt-4 max-w-md" data-servico-da-licitacao>
          <FormField label="Serviço da nota" dica="Vale para todas as linhas: o código fiscal e as retenções da nota vêm dele.">
            <Select value={servicoIdVal ?? ""} placeholder="Escolha o serviço" aria-label="Serviço da nota"
              onChange={(e) => { const sv = e.target.value || null; setItens(itens.map((it) => ({ ...it, catalogoId: sv }))); }}>
              {catalogo.map((sv) => <option key={sv.id} value={sv.id}>{sv.nome}</option>)}
            </Select>
          </FormField>
        </div>
      )}
      {/* As quantidades totais do edital cobrariam o valor da ata inteira em todo mês */}
      {daLicitacao && !daLicitacao.porMes && !totalDividido && itens.length > 0 && cobrancasNaVigencia != null && cobrancasNaVigencia > 1 && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" data-total-da-licitacao>
          <span>Quantidades do edital: são de todas as {cobrancasNaVigencia} cobranças?</span>
          <button type="button" className="btn-secondary" data-dividir-total onClick={() => { setItens(porCobranca(itens, cobrancasNaVigencia)); setTotalDividido(true); }}>
            Dividir em {cobrancasNaVigencia} cobranças
          </button>
        </div>
      )}
      {!!naVenda?.produtos && (
        <p className="mt-3 text-xs text-atencao-texto" data-produtos-fora>
          O contrato cobra serviços: {naVenda.produtos === 1 ? "o produto digitado não entra" : `os ${naVenda.produtos} produtos digitados não entram`}.
        </p>
      )}
      {/* "Só a próxima cobrança" não muda o contrato: não é aditivo */}
      {acrescimos && aplicar !== "PROXIMA" && valorMensalNum != null && (
        <div className="mt-3"><AvisoAcrescimo a={comNovoValor({ ...acrescimos, limite: publico.limiteAcrescimo ?? undefined }, Number(initialData?.valorMensal ?? 0), valorMensalNum)} /></div>
      )}
    </div>
  );
  const camposValor = (
    <div className="card-padded" data-valor-do-contrato>
      <FormSection title="Valor">
        <FormGrid>
          <FormField
            label={passo > 1 ? "Valor da cobrança (R$)" : "Valor mensal (R$)"}
            hint={passo > 1 ? (valorMensalNum ? `${formatarMoeda(valorMensalNum)} · ${textoFrequencia(passo)}` : `Cobrado ${textoFrequencia(passo)}`) : valorMensalNum == null && itens.length && statusVal === "ATIVO" ? "Sem valor: o contrato não gera cobrança" : "Calculado: total líquido dos itens"}
            dica="A soma dos itens menos o desconto. Gera a previsão no Contas a Receber e a fatura de cada período."
          >
            <div className="flex h-10 items-center rounded-lg border border-surface-border bg-surface-alt/60 px-3 text-sm font-medium text-ink" data-valor-cobranca>
              {valorMensalNum != null ? formatarMoeda(valorMensalNum) : "—"}
            </div>
          </FormField>
          <FormField label="Valor total (R$)" dica="Soma das cobranças da vigência: as já feitas pelo valor de cada uma e as próximas pelo valor atual.">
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
      </FormSection>
    </div>
  );
  const observacaoDaOrigem = doOrcamento ? (
    <p className="text-sm text-ink bg-primary-50 border border-primary-200 rounded-card px-4 py-2.5" data-contrato-do-orcamento={doOrcamento.orcamentoId}>
      Preenchido com o orçamento <strong className="font-mono">{doOrcamento.codigo}</strong>. {doOrcamento.jaFaturado ? "O valor já foi faturado: informe os itens e o valor mensal do contrato." : "Confira valor e periodicidade antes de salvar."}
    </p>
  ) : daLicitacao ? (
    <p className="text-sm text-ink bg-primary-50 border border-primary-200 rounded-card px-4 py-2.5" data-contrato-da-licitacao={daLicitacao.licitacaoId}>
      Preenchido com a licitação <strong className="font-mono">{daLicitacao.numeroLicitacao}</strong>
      {daLicitacao.porMes ? ` (quantidades por mês, ${daLicitacao.meses} meses de ata)` : ""}.{" "}
      {!daLicitacao.porMes && !totalDividido ? "Ajuste as quantidades para a cobrança. " : ""}
      {!daLicitacao.precoFinal ? "O valor final ainda não foi repartido nos itens. " : ""}
      Confira antes de salvar.
    </p>
  ) : modelo ? (
    <p className="text-sm text-ink bg-primary-50 border border-primary-200 rounded-card px-4 py-2.5" data-contrato-duplicado={modelo.id}>
      Cópia do contrato <strong className="font-mono">{modelo.numero}</strong>. Confira os dados antes de salvar.
    </p>
  ) : null;

  const camposDoContrato = (
    <>
      <div className="card-padded" data-informacoes-contrato>
        <FormSection title={isEditing ? "Informações do contrato" : "Informações"}>
          {naVenda?.tipo}
          {/* À vista, ao lado do tipo: dentro das Opções avançadas, quem ia mandar a proposta antes ativava o contrato direto */}
          {!isEditing && naVenda?.onProposta && (
            <div className="rounded-lg border border-surface-border px-3 sm:max-w-md" data-mandar-proposta>
              <ToggleSwitch label="Mandar antes como proposta" dica="Vai ao cliente como orçamento e vira contrato quando for aprovado." checked={false} onChange={() => naVenda.onProposta?.(digitado())} />
            </div>
          )}
          <FormGrid>
            {/* Número antes do cliente: a ordem do Conta Azul */}
            <FormField label="Número do contrato" required name="numero" dica="Já vem com o próximo da sequência. Pode ser trocado; se outra pessoa usar o mesmo número antes, o contrato fica com o seguinte.">
              <div className="flex gap-2">
                <Input {...register("numero")} placeholder="CT-18" className="flex-1" />
                {!isEditing && (
                  <Button type="button" variant="secondary" loading={gerandoNumero} onClick={gerarNumero} className="shrink-0" aria-label="Usar o próximo número da sequência" title="Usar o próximo número da sequência" data-gerar-numero>
                    <Zap className="w-4 h-4" />
                  </Button>
                )}
              </div>
            </FormField>
            {isEditing ? (
              <FormField label="Cliente" name="clienteId" dica={DICA_CLIENTE_TRAVADO}>
                <div className="flex gap-2">
                  <div className="flex-1 min-w-0">
                    <Calculado valor={(initialData as { cliente?: { nome: string; nomeFantasia?: string | null } }).cliente?.nomeFantasia || (initialData as { cliente?: { nome: string } }).cliente?.nome || "Cliente do contrato"} dado="cliente-travado" />
                  </div>
                  {clienteIdSelecionado && <EditarNoContexto comMoldura id={clienteIdSelecionado} rotulo="Editar o cliente selecionado" edicao={CLIENTE.edicao()} />}
                </div>
              </FormField>
            ) : (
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
                          onChange={(v, cli) => { field.onChange(v); setClienteIdSelecionado(clienteDaEscolha(v)); setLocalPendente(null); naVenda?.onCliente(v, cli); }}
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
            )}
            <FormField label="Nome do contrato" name="nome" dica="Para achar o contrato certo quando o cliente tem mais de um. Aparece na lista, na pesquisa e ao abrir uma OS.">
              <Input {...register("nome")} maxLength={MAX_NOME_CONTRATO} placeholder="Ex.: Lojas do centro" data-nome-do-contrato />
            </FormField>
          </FormGrid>
        </FormSection>
      </div>

      <div className="card-padded" data-classificacao>
        <FormSection title="Classificação">
          <FormGrid cols={3}>
            <FormField label="Categoria financeira" name="categoriaId" valor={watch("categoriaId")} dica="A categoria das contas a receber deste contrato. Em branco, vale a categoria padrão de mensalidade de contrato (Categorias financeiras › Configurar categorias padrão).">
              <Controller name="categoriaId" control={control} render={({ field }) => (
                <>
                  <SeletorCategoria tipo="RECEITA" valor={(field.value as string) ?? ""} onChange={(v) => { field.onChange(v); naVenda?.venda.setCategoriaId(v); }} vazio={vazioCategoriaDoContrato(categoriaPadrao)} nome="categoriaId" />
                  {!field.value && !categoriaPadrao && (
                    <p className="text-xs text-atencao-texto mt-1" data-aviso-sem-categoria>
                      {AVISO_SEM_CATEGORIA_CONTRATO}{" "}
                      <Link href={HREF_CATEGORIAS_PADRAO} target="_blank" className="underline font-medium">Definir a padrão</Link>
                    </p>
                  )}
                </>
              )} />
            </FormField>
            {!isEditing && novo && (
              <CampoVendedor venda={{ vendedorId, setVendedorId: (v) => { setVendedorId(v); naVenda?.venda.setVendedorId(v); } }} dados={novo} novo />
            )}
            {isEditing && vendedor && (
              <FormField label="Vendedor responsável"><div className="flex min-h-10 items-center" data-vendedor-classificacao>{vendedor}</div></FormField>
            )}
            <FormField label="Centro de custo" name="centroCustoId" valor={watch("centroCustoId")}>
              <Controller name="centroCustoId" control={control} render={({ field }) => (
                <SeletorCadastro entidade="centros-custo" valor={(field.value as string) ?? ""} vazio="Sem centro de custo" onChange={(v) => { field.onChange(v); naVenda?.venda.setCentroCustoId(v); }} nome="centroCustoId" />
              )} />
            </FormField>
          </FormGrid>
        </FormSection>
      </div>

      <div className="card-padded" data-recorrencia>
        <RecorrenciaCampos
          valor={{ passo, inicio: dataInicioVal ?? "", diaGeracao: diaFaturamentoVal ? String(diaFaturamentoVal) : "", meses: termino.meses }}
          onChange={(p) => {
            if (p.passo !== undefined) {
              const r = repeticaoDoPasso(p.passo);
              setValue("periodicidade", r.periodicidade as ContratoInput["periodicidade"], mudou);
              setValue("intervaloMeses", r.intervaloMeses, mudou);
            }
            if (p.inicio !== undefined) setValue("dataInicio", p.inicio, mudou);
            if (p.diaGeracao !== undefined) setValue("diaFaturamento", p.diaGeracao ? Number(p.diaGeracao) : null, mudou);
            if (p.meses !== undefined) setTermino({ emData: false, meses: p.meses });
          }}
          terminoEmData={{
            ativo: termino.emData, fim: (dataFimVal as string) ?? "",
            onAtivar: (emData) => setTermino((t) => ({ emData, meses: emData ? "" : t.meses })),
            onFim: (v) => setValue("dataFim", v, mudou),
          }}
          inicioTravado={isEditing ? DICA_INICIO_TRAVADO : undefined}
          diaObrigatorio
          vazioDoDia={isEditing && !initialData?.diaFaturamento ? "Dia de faturamento do cliente" : undefined}
          nomes={{ frequencia: "intervaloMeses", inicio: "dataInicio", diaGeracao: "diaFaturamento", fim: "dataFim" }}
        >
          <FrequenciaDasVisitas valor={intervaloVisitas ?? null} passoCobranca={passo} onChange={(m) => setValue("intervaloVisitas", m, mudou)} nome="intervaloVisitas" planoCriado={isEditing} />
        </RecorrenciaCampos>
      </div>

      {camposItens}
      {camposValor}

      <div className="card-padded" data-informacoes-pagamento>
        <FormSection title="Informações de pagamento">
          <FormGrid cols={3}>
            <FormField label="Forma de pagamento" name="formaPagamento">
              <Select {...register("formaPagamento")} data-forma-pagamento>
                <option value="">Não definida</option>
                {Object.entries(LABELS_FORMA_PAGAMENTO).map(([v, l]) => (<option key={v} value={v}>{l}</option>))}
              </Select>
            </FormField>
            <FormField label="Conta de recebimento" name="contaBancariaId" valor={watch("contaBancariaId")}>
              <Controller name="contaBancariaId" control={control} render={({ field }) => (
                <SeletorCadastro entidade="contas-bancarias" valor={(field.value as string) ?? ""} vazio="Não definida" onChange={(v) => { field.onChange(v); naVenda?.venda.setContaBancariaId(v); }} nome="contaBancariaId" />
              )} />
            </FormField>
            <FormField label="Vencer sempre no" name={vencerNo === "DIAS" ? "diasAposVencimento" : "diaFixoMes"} valor={vencerNo} dica="O vencimento de cada cobrança: no dia da geração, alguns dias depois dela ou sempre no mesmo dia do mês.">
              <div className="flex gap-2">
                <Select value={vencerNo} onChange={(e) => mudarVencerNo(e.target.value)} className="flex-1" data-vencer-no>
                  <option value="GERACAO">Dia da geração</option>
                  <option value="DIAS">Dias após a geração</option>
                  {OPCOES_DIA_DO_MES.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
                </Select>
                {vencerNo === "DIAS" && <Input {...register("diasAposVencimento")} type="number" min={0} max={365} className="w-24" placeholder={String(PRAZO_PADRAO_DIAS)} aria-label="Dias após a geração" />}
              </div>
            </FormField>
          </FormGrid>
          <p className="text-sm text-ink-muted" data-vencimentos={vencimentos.join(",")}>
            {vencimentos.length === 0 ? (dataInicioVal ? "Nenhuma cobrança do mês atual em diante." : "Escolha a data de início para ver os vencimentos.") : (<>
              {isEditing ? "Próximo vencimento" : "Primeiro vencimento"}: <strong className="text-ink">{formatarData(vencimentos[0])}</strong>
              {vencimentos.length > 1 && <>. Depois: {vencimentos.slice(1).map((v) => formatarData(v)).join(", ")}{!dataFimVal || (vencimentos.length === 4 && (cobrancasNaVigencia ?? 0) > 4) ? "…" : ""}</>}
            </>)}
          </p>
          {venceAntes && (
            <p className="text-xs text-atencao-texto" data-vence-antes>{MSG_COBRANCA_JA_VENCIDA}</p>
          )}
        </FormSection>
      </div>

      <BlocoRecolhido titulo="Envio automático" aberto={!!base?.faturamentoAutomatico || !!base?.emailDetalhesDia} dado="envio-automatico" resumo={faturamentoAutomaticoVal ? "Ligado" : "Desligado"}>
        <div className="rounded-lg border border-surface-border px-3 divide-y divide-surface-linha" data-automacao>
          <ToggleSwitch
            label="Faturamento automático"
            description={faturamentoAutomaticoVal ? `A fatura sai sozinha no dia de faturamento, ${textoFrequencia(passo)}.` : undefined}
            dica="No dia de faturamento, a rotina da manhã cria a fatura e segue para a aprovação; se falhar, tenta por 2 dias e avisa no sino. Acompanhe em Financeiro › Faturamento de contratos."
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
            dica="Ligada: a fatura do contrato é criada aprovada e a conta a receber sai na hora. Desligada: a fatura vai por e-mail para o cliente aprovar pelo link, e a rotina espera."
            checked={aprovacaoAutomaticaVal}
            onChange={(v) => setValue("aprovacaoAutomatica", v, { shouldDirty: true })}
            disabled={!podeAutomatizar || !faturamentoAutomaticoVal}
          />
          <ToggleSwitch
            label="Emitir a NFS-e sozinha"
            description={emitirNfseAutoVal && !servicoIdVal ? "Escolha o serviço do catálogo nos itens: sem ele, a NFS-e fica pendente." : undefined}
            dica="Após a aprovação, a NFS-e da fatura é emitida no ambiente de Dados fiscais. Faltando dado, não emite e avisa no sino o que falta; pede a permissão Financeiro › Fiscal."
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
                  A nota sai no dia seguinte ao pagamento.
                </p>
              )}
            </div>
          )}
          <ToggleSwitch
            label="Emitir e enviar o boleto sozinho"
            dica="Com a NF autorizada, o boleto de cada cobrança da fatura é emitido no banco ligado e enviado por e-mail ao cliente. Pede a permissão Financeiro › Contas a receber."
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
              Módulo NFS-e desligado: registre a NF à mão na fatura.
            </p>
          )}
          {podeAutomatizar && temNfse && (!podeNfseAuto || !podeBoletoAuto) && (
            <p className="py-2 text-xs text-ink-muted" data-automacao-sem-permissao-etapa>
              {!podeNfseAuto && !podeBoletoAuto ? "Faltam as permissões Financeiro › Fiscal e Contas a receber." : !podeNfseAuto ? "Falta a permissão Financeiro › Fiscal." : "Falta a permissão Financeiro › Contas a receber."}
            </p>
          )}
          {!podeAutomatizar && (
            <p className="py-2 text-xs text-ink-muted" data-automacao-sem-permissao>Só quem tem a permissão Financeiro › Faturamento de contratos liga o faturamento automático.</p>
          )}
        </div>
      </BlocoRecolhido>

      <BlocoRecolhido titulo="Observações de pagamento" aberto={!!watch("observacoesPagamento")} dado="observacoes-pagamento">
        <FormField label="Observações de pagamento" name="observacoesPagamento" dica="Vão na observação de cada conta a receber do contrato.">
          <Textarea {...register("observacoesPagamento")} rows={3} maxLength={1000} placeholder="Ex.: depósito identificado com o número do contrato" />
        </FormField>
      </BlocoRecolhido>

      <BlocoRecolhido titulo="Informações fiscais" aberto={!!watch("observacaoNota")} dado="informacoes-fiscais" resumo={localPrestacao ? `Prestação em ${rotuloMunicipio(localPrestacao)}` : undefined}>
        <FormGrid>
          <FormField label="Local da prestação" hint={!localPrestacao ? undefined : dosLocais ? "Dos locais do contrato" : "Do cadastro do cliente"}
            dica="A cidade que vai na nota e na regra do ISS. Sai dos locais do contrato, em Atendimento, quando ficam todos na mesma cidade; senão, do endereço do cliente.">
            <Calculado valor={localPrestacao ? rotuloMunicipio(localPrestacao) : "Cliente sem cidade no cadastro"} dado="local-prestacao" />
          </FormField>
          <FormField label="Período na nota" dica="O período que a nota e a cobrança descrevem (Ref.). Corrente é o da própria cobrança; Anterior, o que acabou de passar.">
            <Select {...register("nfseReferencia")} data-nfse-referencia>
              <option value="CORRENTE">Período corrente</option>
              <option value="ANTERIOR">Período anterior</option>
            </Select>
          </FormField>
        </FormGrid>
        <FormField label="Observações complementares da nota fiscal" name="observacaoNota" dica="Vai no fim da descrição da NFS-e de cada cobrança do contrato.">
          <Textarea {...register("observacaoNota")} rows={3} maxLength={500} placeholder="Ex.: contrato de manutenção preventiva" />
        </FormField>
      </BlocoRecolhido>

      {mostrarPublico && (
        <BlocoRecolhido titulo="Contrato público" aberto={ligarPublico} dado="contrato-publico" resumo={ehPublico ? resumoDoPublico(publico) : "Desligado"}>
          <ContratoPublicoCampos clienteId={clienteIdSelecionado} valor={publico} ligado={ehPublico} somaDasCobrancas={valorTotalCalc}
            gravados={contatosDoOrgao} comReajuste={!!watch("reajusteAtivo")} diasDePrazo={diasDoAteste(diasAposVal)} onChange={(p) => { setMexeuNoPublico(true); setPublico(p); }} />
        </BlocoRecolhido>
      )}

      {/* O que só a climatização tem: fechado para quem só quer cobrar todo mês */}
      <BlocoRecolhido titulo="Atendimento" aberto={abrirAtendimento} dado="atendimento" resumo={resumoAtendimento || "Locais, prazo, responsável técnico, ART e PMOC"}>
        <div data-campo-nome="unidadeIds" data-campo-com-erro={erros.erroDe("unidadeIds") ? "" : undefined}>
        <FormSection title="Locais cobertos pelo contrato" icon={<MapPin className="w-3.5 h-3.5" />}>
          {!clienteIdSelecionado ? (
            <p className="text-sm text-ink-muted py-3">{watch("clienteId") ? "Cliente sem locais. Inclua depois de salvar." : "Selecione o cliente primeiro."}</p>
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
                      <p className="text-[11px] text-ink-muted mt-0.5">Vira um local do cliente ao salvar.</p>
                    </div>
                    <button type="button" onClick={() => setLocalPendente(null)} className="p-1.5 text-ink-muted hover:text-atrasado hover:bg-atrasado-claro rounded" title="Excluir este local" aria-label={`Excluir ${localPendente.nome}`} data-excluir-local="pendente">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
                {/* Muitos locais: a lista rola aqui dentro, sem esticar o formulário */}
                <div className={unidadeIdsAtuais.length > LOCAIS_SEM_BUSCA ? "space-y-2 max-h-[420px] overflow-y-auto" : "space-y-2"}>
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
                </div>
                {!localPendente && unidadeIdsAtuais.length === 0 && (
                  <PrimeiraVez compacto frase="Nenhum local coberto." />
                )}
              </div>

              {/* Um item por local: o que saiu continua cobrando e o que entrou não cobra, até a pessoa acertar os itens */}
              <ItensDosLocais itens={itens} locais={unidades} noContrato={unidadeIdsAtuais} onChange={(l) => { setItens(l); erros.limpar("itens"); }} />

              {/* Outros endereços do cliente: adicionar */}
              {unidades.some((u) => !unidadeIdsAtuais.includes(u.id)) && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <p className="text-xs font-bold text-ink-muted uppercase tracking-wider">Outros endereços do cliente ({outrosLocais.length})</p>
                    {outrosVistos.length > 1 && (
                      <button type="button" onClick={() => setValue("unidadeIds", [...unidadeIdsAtuais, ...outrosVistos.map((u) => u.id)])} data-adicionar-todos-locais
                        className="alvo-44 text-sm font-semibold text-acento hover:underline">{buscaLocal.trim() ? `Adicionar os ${outrosVistos.length} da pesquisa` : `Adicionar todos (${outrosVistos.length})`}</button>
                    )}
                  </div>
                  {outrosLocais.length > LOCAIS_SEM_BUSCA && (
                    <Input value={buscaLocal} onChange={(e) => setBuscaLocal(e.target.value)} placeholder="Pesquisar nome, endereço, CEP ou CNPJ" aria-label="Pesquisar local" autoComplete="off" data-busca-local-contrato />
                  )}
                  {outrosVistos.length === 0 && <SemResultado compacto busca={buscaLocal.trim()} rotulo="Limpar pesquisa" onLimpar={() => setBuscaLocal("")} />}
                  <div className="space-y-2 max-h-[420px] overflow-y-auto" data-outros-locais>
                  {outrosVistos.map((u) => (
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

        <FormSection title="Prazo de atendimento" icon={<Timer className="w-3.5 h-3.5" />} dica={DICA_PRAZO_ATENDIMENTO}>
          {/* Os prazos são um campo do formulário (prazosAtendimento): o erro leva até aqui; a tabela mostra a mensagem */}
          <div data-campo-nome="prazosAtendimento" data-campo-com-erro={erroPrazos ? "" : undefined}>
            <PrazosAtendimento value={prazosAtendimento} onChange={(v) => { setPrazosAtendimento(v); setErroPrazos(""); erros.limpar("prazosAtendimento"); }} horario={horarioComercial} erro={erroPrazos} />
            {isEditing && <p className="mt-3 text-xs text-ink-muted" data-prazo-daqui-em-diante>{DICA_PRAZO_DAQUI_EM_DIANTE}</p>}
          </div>
        </FormSection>

        <FormSection title="Responsável técnico" icon={<HardHat className="w-3.5 h-3.5" />}>
          <FormGrid>
            <FormField label="Responsável técnico" hint="Colaborador responsável por este contrato" name="responsavelTecnicoId" valor={watch("responsavelTecnicoId") ?? ""}
              dica="Contrato novo já vem com o responsável técnico principal da empresa (Configurações › Dados da empresa). Cadastrar ou editar aqui altera o cadastro do colaborador, valendo em todo o sistema.">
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
            <FormField label="ART" hint={artAnterior && !artSel.id ? `Anterior: ART ${numeroArt(artAnterior.numero)} (${artAnterior.encerrada ? "encerrada" : "retirada"})` : "Do cadastro de ARTs do cliente (o vencimento vem dela)"} name="artId">
              <CampoArt clienteId={clienteIdSelecionado || null} artId={artSel.id} numeroLegado={artAnterior ? null : initialData?.artNumero ?? null}
                onChange={(id, numero) => setArtSel({ id, numero })} />
              {!artSel.id && clienteIdSelecionado === initialData?.clienteId && artsSugeridas.map((a) => (
                <p key={a.id} className="mt-1 text-xs text-ink-muted" data-art-sugerida={a.numero}>
                  <button type="button" onClick={() => setArtSel({ id: a.id, numero: a.numero })} className="font-medium text-acento hover:underline" data-usar-art>Usar a ART {numeroArt(a.numero)}</button>{" "}
                  {detalheDaSugestao(a)}
                </p>
              ))}
            </FormField>
          </FormGrid>
          {/* D15: sem efeito no PDF ainda; fora da tela até existir (lib/contratos/opcoes-sem-rotina) */}
          {CONTRATO_OPCOES_ATIVAS.rtArtNoPdf && (
            <div className="border-t border-surface-linha pt-1 divide-y divide-surface-linha">
              <ToggleSwitch label="Exibir responsável técnico e ART no PDF/relatório da OS" description="" checked={!!watch("exibirRTPDF")} onChange={(v) => setValue("exibirRTPDF", v)} />
            </div>
          )}
        </FormSection>

        <FormSection title="Equipe" icon={<Users className="w-3.5 h-3.5" />}>
          <FormGrid>
            <div>
            <FormField label={ROTULO_EQUIPE_PREVENTIVA} name="equipePreventivaId" valor={valorEquipe} dica={DICA_EQUIPE_PREVENTIVA}>
              <CampoExecutor rotulo={ROTULO_EQUIPE_PREVENTIVA} valor={valorEquipe} opcoes={opcoesEquipe} vazio="Sem equipe"
                atual={equipeGravada ? { valor: valorEquipeBase, nome: equipeGravada } : null}
                onChange={(v) => {
                  const e = decodificarExecutor(v);
                  setValue("equipePreventivaId", e.equipeId, { shouldDirty: true });
                  setValue("tecnicoPreventivaId", e.tecnicoId, { shouldDirty: true });
                  // Sem titular não há reserva, e a reserva é sempre outra
                  if (!v || v === valorReserva) mudarReserva("");
                }} />
            </FormField>
            {!valorEquipe && <SugestaoDoCliente clienteId={watch("clienteId")} onEscolher={(id) => setValue("equipePreventivaId", id, { shouldDirty: true })} />}
            </div>
            <FormField label={ROTULO_EQUIPE_RESERVA} name="equipeReservaId" valor={valorReserva} dica={DICA_EQUIPE_RESERVA}>
              <CampoExecutor rotulo={ROTULO_EQUIPE_RESERVA} valor={valorReserva} opcoes={opcoesReserva} vazio="Sem reserva" disabled={!valorEquipe && !valorReserva}
                atual={reservaGravada ? { valor: valorReservaBase, nome: reservaGravada } : null} onChange={mudarReserva} />
            </FormField>
          </FormGrid>
        </FormSection>

        {temPmoc && (
          <FormSection title="Equipamentos, visitas e PMOC" icon={<CalendarClock className="w-3.5 h-3.5" />} dica="A OS periódica é gerada pelo plano de manutenção (PMOC), com o cronograma por equipamento. O vínculo com este contrato é feito no plano.">
            {planosManutencao ?? <p className="text-sm text-ink-muted" data-planos-depois>Salve o contrato para criar o plano de manutenção.</p>}
          </FormSection>
        )}
      </BlocoRecolhido>

      <BlocoRecolhido titulo="Reajuste anual" aberto={!!base?.reajusteAtivo} dado="reajuste" resumo={reajusteAtivo ? "Ligado" : "Desligado"}>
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
                  <InputNumero valor={numeroDoCampo(reajustePercentualVal)} onChange={(n) => setValue("reajustePercentual", n as any, { shouldDirty: true })} placeholder="0,00" data-reajuste-percentual />
                </FormField>
              )}
              <FormField label="Mês de aniversário" hint={publico.reajusteDataBase && publico.contratoPublico !== false ? "Vale a data-base, em Contrato público." : "Vazio: o mês do início."}>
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
      </BlocoRecolhido>

      <BlocoRecolhido titulo="Multa de rescisão" aberto={!!base?.multaRescisaoTipo} dado="multa" resumo={multaTipoVal ? "Ligada" : "Sem multa"}>
        {/* D5: só a sugestão do Encerrar a usa; nada é cobrado sozinho */}
        <FormGrid cols={3}>
          <FormField label="Multa" name="multaRescisaoTipo" dica="Ao encerrar, o Frivo sugere a multa e o proporcional dos dias do mês. Só viram cobrança quando alguém confirma.">
            <Select {...register("multaRescisaoTipo", { onChange: (e) => { if (!e.target.value) setValue("multaRescisao", null as any, { shouldDirty: true }); } })} data-multa-rescisao-tipo>
              <option value="">Sem multa</option>
              <option value="PERCENTUAL">% do que falta da vigência</option>
              <option value="VALOR">Valor fixo</option>
            </Select>
          </FormField>
          {multaTipoVal === "PERCENTUAL" && (
            <FormField label="Percentual (%)" name="multaRescisao" hint="Sobre as cobranças que o encerramento cancela.">
              <InputNumero valor={numeroDoCampo(watch("multaRescisao"))} onChange={(n) => setValue("multaRescisao", n as any, { shouldDirty: true })} placeholder="20" data-multa-rescisao />
            </FormField>
          )}
          {multaTipoVal === "VALOR" && (
            <FormField label="Valor (R$)" name="multaRescisao">
              <InputNumero valor={numeroDoCampo(watch("multaRescisao"))} onChange={(n) => setValue("multaRescisao", n as any, { shouldDirty: true })} placeholder="0,00" data-multa-rescisao />
            </FormField>
          )}
        </FormGrid>
      </BlocoRecolhido>

      <BlocoRecolhido titulo="Descrição e observações" aberto={!!(base?.descricaoServicos || base?.observacoes || watch("descricaoServicos"))} dado="descricao">
        <FormField label="Descrição dos serviços" hint="O que está incluso no contrato" name="descricaoServicos">
          <Textarea {...register("descricaoServicos")} rows={5} maxLength={MAX_DESCRICAO_SERVICOS} placeholder="Descreva os serviços contratados…" data-descricao-servicos />
          <p className={cn("text-xs text-right mt-1 tabular-nums", descricaoVal.length > MAX_DESCRICAO_SERVICOS ? "text-atrasado font-semibold" : descricaoVal.length > MAX_DESCRICAO_SERVICOS * 0.9 ? "text-atencao-texto" : "text-ink-subtle")} data-contador-descricao>
            {descricaoVal.length}/{MAX_DESCRICAO_SERVICOS}
          </p>
        </FormField>
        <ToggleSwitch label="Replicar descrição nas ordens de serviço" dica="A descrição dos serviços vai junto na descrição das OS que o plano de manutenção gerar daqui em diante. As já geradas não mudam."
          description="" checked={!!watch("replicarDescricaoOs")} onChange={(v) => setValue("replicarDescricaoOs", v, { shouldDirty: true })} />
        <FormField label="Observações internas" name="observacoes" dica="Cláusulas especiais, restrições e acordos adicionais. Ficam no contrato, não vão ao cliente.">
          <Textarea {...register("observacoes")} rows={4} />
        </FormField>
      </BlocoRecolhido>

      <BlocoRecolhido titulo="Opções avançadas" dado="opcoes-avancadas" resumo={LABELS_TIPO_CONTRATO[watch("tipo")] ?? undefined}>
        <FormGrid cols={3}>
          <FormField label="Tipo" required name="tipo">
            <Select {...register("tipo")} placeholder="Selecione o tipo">
              {Object.entries(LABELS_TIPO_CONTRATO).map(([v, l]) => (<option key={v} value={v}>{l}</option>))}
            </Select>
          </FormField>
          <FormField label="Sábados, domingos e feriados nacionais" hint="Ajuste do vencimento que cai em dia não útil" name="ajusteFinsDeSemana">
            <Select {...register("ajusteFinsDeSemana")}>
              {Object.entries(LABELS_AJUSTE_FIM_SEMANA).map(([v, l]) => (<option key={v} value={v}>{l}</option>))}
            </Select>
          </FormField>
          <FormField label="1º vencimento" name="primeiroVencimento" hint="Opcional" dica="A data da primeira cobrança (a do mês de início). As seguintes seguem o Vencer sempre no.">
            <Controller name="primeiroVencimento" control={control} render={({ field }) => <InputData value={(field.value as string) ?? ""} onChange={field.onChange} aria-label="1º vencimento" />} />
          </FormField>
        </FormGrid>
        {!isEditing && (
          <div className="divide-y divide-surface-border rounded-lg border border-surface-border px-3" data-aguardar-assinatura>
            <ToggleSwitch
              label="Aguardar a assinatura"
              description="As cobranças começam quando o contrato for ativado."
              checked={statusVal === "AGUARDANDO_ASSINATURA"}
              onChange={(v) => setValue("status", v ? "AGUARDANDO_ASSINATURA" : "ATIVO", { shouldDirty: true })}
            />
          </div>
        )}
        <div className="space-y-2" data-faturamento-adicionais>
          <p className="text-xs font-bold text-ink-muted uppercase tracking-wider">Serviços avulsos do contrato (itens executados e adicionais das OS)</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className={cn("flex flex-col gap-1 p-3 border rounded-lg cursor-pointer transition-colors", faturamentoAdicionaisVal !== "CONSOLIDADO" ? "border-acento bg-acento-claro/40" : "border-surface-border hover:border-acento/40")}>
              <span className="flex items-center gap-2 text-sm font-medium text-ink">
                <input type="radio" checked={faturamentoAdicionaisVal !== "CONSOLIDADO"} onChange={() => setValue("faturamentoAdicionais", "SEPARADO")} className="accent-primary-600" />
                Faturas separadas
              </span>
              <span className="text-xs text-ink-muted">Cada OS gera a própria fatura de adicional (padrão).</span>
            </label>
            <label className={cn("flex flex-col gap-1 p-3 border rounded-lg cursor-pointer transition-colors", faturamentoAdicionaisVal === "CONSOLIDADO" ? "border-acento bg-acento-claro/40" : "border-surface-border hover:border-acento/40")}>
              <span className="flex items-center gap-2 text-sm font-medium text-ink">
                <input type="radio" checked={faturamentoAdicionaisVal === "CONSOLIDADO"} onChange={() => setValue("faturamentoAdicionais", "CONSOLIDADO")} className="accent-primary-600" />
                Consolidados na fatura do mês
              </span>
              <span className="text-xs text-ink-muted">Entram junto da mensalidade.</span>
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
          <p className="text-xs text-ink-muted">O material é cobrado depois de conferido na OS.</p>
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
      </BlocoRecolhido>

      {isEditing && (
        <>
          <BlocoRecolhido titulo="Contrato assinado e anexos" aberto={!!initialData!.anexos?.length} dado="anexos" resumo={initialData!.anexos?.length ? String(initialData!.anexos.length) : undefined}>
            <ContratoDocumentos contratoId={initialData!.id} anexosIniciais={initialData!.anexos ?? []} />
          </BlocoRecolhido>
          <BlocoRecolhido titulo="Histórico do contrato" dado="historico">
            <HistoricoStatusContrato historico={historicoStatus} />
          </BlocoRecolhido>
        </>
      )}
    </>
  );

  const titulo = isEditing ? `Editar contrato ${initialData!.numero}` : `Novo contrato ${/\d/.test(numeroVal) ? numeroVal : ""}`.trim();
  return (
    <TelaCheia
      titulo={titulo} lista={isEditing ? `/contratos/${initialData!.id}` : "/contratos"} dados={{ "data-formulario-contrato": isEditing ? "editar" : "novo" }}
      aoLadoDoTitulo={isEditing ? (<>
        <PilulaStatusContrato status={statusVal} />
        <span className={cn("text-xs font-medium px-2 py-0.5 rounded-full whitespace-nowrap", bv.cls)}>{bv.txt}</span>
      </>) : undefined}
      acoes={isEditing && !soProxima ? (
        <div className="hidden sm:block"><AtalhoDocumentacao clienteId={initialData?.clienteId} contratoId={statusVal === "ATIVO" ? initialData?.id : null} compact /></div>
      ) : undefined}
    >
      <ErrosDoFormulario valor={erros}>
        <form id={idForm} ref={erros.ref} onSubmit={salvar} className="space-y-6" noValidate>
          {observacaoDaOrigem}
          {soProxima && (
            <p className="text-sm text-ink bg-primary-50 border border-primary-200 rounded-card px-4 py-2.5" data-so-proxima>
              Mudando só a <strong>{descricaoDaParcela(proximaParcela!, initialData, initialData?.nfseReferencia)}</strong>
              {proximaParcela!.vencimento ? `, que vence em ${formatarData(proximaParcela!.vencimento)}` : ""}. O contrato e as outras cobranças continuam iguais.
            </p>
          )}
          <ResumoDeErros />
          {soProxima ? camposItens : camposDoContrato}
          <RodapeTelaCheia>
            <div className="flex items-center justify-between gap-3" data-botoes-contrato="rodape">
              <SairDaTela aoSairFora={() => router.push(isEditing ? `/contratos/${initialData!.id}` : "/contratos")} />
              <Button type="submit" form={idForm} loading={isSubmitting || salvando} data-salvar-contrato>Salvar</Button>
            </div>
          </RodapeTelaCheia>
        </form>
      </ErrosDoFormulario>
      {perguntaValor && proximaParcela && (
        <DialogoAplicarValor
          aberto proxima={proximaParcela} valorAntes={Number(initialData?.valorMensal ?? 0)} valorDepois={valorMensalVal ?? 0}
          repeticao={initialData} referencia={initialData?.nfseReferencia} salvando={salvandoValor}
          onEscolher={async (onde) => { setSalvandoValor(true); try { await onSubmit(perguntaValor, onde); } finally { setSalvandoValor(false); } }}
          onFechar={() => setPerguntaValor(null)}
        />
      )}
    </TelaCheia>
  );
}
