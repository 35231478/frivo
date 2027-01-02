"use client";

import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { comManter } from "@/lib/cadastros/manter";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useIdDoForm } from "@/components/ui/use-id-do-form";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import { AvisoAjustePedido } from "@/components/orcamento/aviso-ajuste-pedido";
import type { AjustePedido } from "@/lib/orcamentos/ajuste";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { lerErroDaApi, type ErrosDeCampo } from "@/lib/forms/erros";
import { Dica } from "@/components/ui/dica";
import { RodapeTelaCheia, TelaCheia, useTelaCheia } from "@/components/ui/tela-cheia";
import type { ItemTabela, CatalogoItem, CadastroCatalogo } from "@/components/orcamento/itens-tabela";
import { ItensUnicos } from "@/components/orcamento/itens-unicos";
import { DescontosDosPavimentosProvider } from "@/components/orcamento/pavimentos";
import { useTabelaPrecoCliente } from "@/hooks/use-tabela-preco-cliente";
import { itemDisponivelParaCliente } from "@/lib/precos/catalogo-cliente";
import { SugestoesItens, useSugestoesItens, type ItemSugerido } from "@/components/orcamento/sugestoes-itens";
import { EditarNoContexto } from "@/components/ui/select-cadastro-rapido";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { clienteDaEscolha } from "@/lib/clientes/escolha";
import { CLIENTE, CONTATO, PRODUTO, SERVICO, UNIDADE } from "@/components/cadastro-rapido/definicoes";
import { OsVinculadas } from "@/components/orcamento/os-vinculadas";
import { TotaisBloco } from "@/components/orcamento/totais-bloco";
import { AvisoLimiteDesconto, contaDaTela } from "@/components/orcamento/aviso-limite-desconto";
import { soDeProdutos } from "@/lib/financeiro/plano-categorias";
import { lerDescontosPorPavimento, repartirPorPavimento, type DescontoDoPavimento } from "@/lib/orcamentos/desconto-pavimento";
import { descontoUnicoDe, repartirDesconto, type Desconto } from "@/lib/orcamentos/desconto-unico";
import { SalvarDividido, type DepoisDeSalvar } from "@/components/orcamento/salvar-dividido";
import {
  BlocoRecolhido, VendaInformacoes, VendaObservacoes, VendaPagamento, corpoDaVenda, podeAprovarNoTipo, useVenda, type DadosDaVenda, type VendaInicial,
} from "@/components/orcamento/venda-campos";
import type { VendaGuardada } from "@/components/orcamento/venda-campos";
import { RascunhoRecuperado, useGuardarRascunho } from "@/components/orcamento/rascunho-do-aparelho";
import { apagarRascunho, chaveDoRascunho, lerRascunho, type Rascunho } from "@/lib/orcamentos/rascunho-aparelho";
import { AtalhoDoCliente } from "@/components/orcamento/atalho-do-cliente";
import { DetalharItens, ItemSimples, type TipoItemSimples } from "@/components/orcamento/venda-item-simples";
import type { PerfilNfe } from "@/lib/nfe/natureza-sugerida";
import { LIMITES_CAMPOS, contador, tituloDoFormulario, type ModoVenda } from "@/lib/orcamentos/venda";
import { CampoArt } from "@/components/arts/campo-art";
import { PropostaCampos, PROPOSTA_VAZIA, type PropostaState } from "@/components/orcamento/proposta-campos";
import { cn, formatarData } from "@/lib/utils";
import type { TipoDesconto, TipoOrcamento } from "@prisma/client";
import { BotaoModelo } from "@/components/orcamento/modelos-de-orcamento";
import { avisoSemPreco } from "@/lib/orcamentos/modelos";
import type { ModeloNoFormulario } from "@/lib/orcamentos/modelos-server";
import { Lock, Sparkles, RefreshCw, MessageCircle, ClipboardList, CalendarClock, Copy, Camera, RotateCcw } from "lucide-react";
import { AVISO_EDITA_REABRINDO } from "@/lib/orcamentos/reabrir";
import { TipoDaVenda } from "@/components/orcamento/tipo-da-venda";
import type { ContratoNaVenda } from "@/components/forms/contrato-form";
import { chaveDiaCivil, chaveHojeBR } from "@/lib/fuso";
import { SEM_DATA_DA_ENTRADA } from "@/lib/orcamentos/entrada";
import { formaComParcelas, formaPedeEntrada, parcelasDaForma } from "@/lib/orcamentos/forma-pagamento";
import { grupoDaLinha, linhasNaTela, temGrupos } from "@/lib/orcamentos/grupos";
import { round2 } from "@/lib/arredondar";
import { calcularOrcamento, DIAS_VALIDADE_PADRAO, totalDoItem, validadePadrao } from "@/lib/orcamentos/calculo";
import { pecasDosMateriais, regraDeCobranca, valorDaLinha } from "@/lib/orcamentos/materiais";
import { MateriaisLinha } from "@/components/orcamento/materiais-linha";
import { SalvarPrecoNoCadastro } from "@/components/orcamento/salvar-preco-cadastro";
import { InfoProduto, ResumoCustoMargem, useSituacaoProdutos } from "@/components/orcamento/estoque-margem";
import { custosDoOrcamento, resumoMargem } from "@/lib/orcamentos/estoque-margem";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { pedirEnvio, resultadoEmail } from "@/components/orcamento/envio-proposta";
import { guardarAvisoDoEnvio } from "@/components/orcamento/aviso-depois-de-salvar";
import { aplicarTabelaAoItem, itensComPrecoDeTabelaAlterado, marcarItensDaTabela, MOTIVO_MIN } from "@/lib/precos/trava-tabela";
import { MotivoPrecoTabela, SeloTabelaCliente } from "@/components/orcamento/preco-tabela-tela";
import { confirmar, toast } from "@/components/ui/avisos";
import { itensParaNome, nomeAutomaticoOrcamento, nomeComOutroCliente, type ContextoNomeOrcamento } from "@/lib/orcamentos/nome";
import { Select } from "@/components/ui/select";
import type { LocalParaBuscar } from "@/lib/locais/busca";
import { SeletorLocal } from "@/components/ui/seletor-local";
import { localUnicoAtivo } from "@/lib/locais/unico";
import { NOTA_ART_APOS_APROVACAO, descricaoDoCatalogo } from "@/lib/orcamentos/proposta";
import type { ItemSugeridoDaOs } from "@/lib/orcamentos/sugestoes-os";
import { materiaisDaLinha } from "@/lib/orcamentos/metros-linha";
import { ItensSugeridosDaOs } from "@/components/orcamento/itens-sugeridos-da-os";
import { enviarArquivo, prepararArquivo } from "@/lib/anexos-enviar";
import { textoDaMedida } from "@/lib/tecnico/medidas";
import { FotosDasMedidas, MedirAmbiente, type AmbienteMedido, type FotoDoAmbiente } from "@/components/orcamento/medir-ambiente";
import { FaixaEsperandoSinal, useSalvarComSinal } from "@/components/orcamento/salvar-com-sinal";
import { ItensDosDocumentos } from "@/components/orcamento/itens-dos-documentos";
import { linhasDosDocumentos, type LinhaDosDocumentos } from "@/lib/ia/orcamento/itens";
import { nomeNoPortal, rotuloEquipamentoCoberto } from "@/lib/equipamento-descricao";
import { equipamentosDasLinhas, idsDeEquipamento } from "@/lib/orcamentos/equipamentos-do-item";
import { EquipamentosDaLinhaProvider } from "@/components/orcamento/equipamentos-da-linha";
import type { EquipamentoDaProposta } from "@/components/orcamento/equipamentos-cobertos";
import {
  FormaPagamentoCampo, GARANTIAS_PECAS_SUGERIDAS, GARANTIAS_SERVICO_SUGERIDAS, NaoInclusoCampo, NormasCampo,
} from "@/components/orcamento/campos-corporativos";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { rotuloRt } from "@/lib/rt/registro";
import { issDoOrcamento, type RegraIssOrcamento } from "@/lib/orcamentos/iss-orcamento";
import { abrirFichaCriada } from "@/components/listagem/painel-sobre-lista";
import { travaDoDesconto } from "@/lib/orcamentos/aprovacao-desconto";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";

interface ClienteOpt {
  id: string;
  nome: string;
  nomeFantasia?: string | null;
}

interface TecnicoOpt {
  id: string;
  nome: string;
  crea?: string | null;
  formacao?: string | null;
  ativo?: boolean;
}

interface TermoTemplateOpt {
  id: string;
  nome: string;
  conteudo: string;
}

type EquipamentoOpt = EquipamentoDaProposta;

interface PropostaInicial {
  valorMensal?: number | null;
  frequenciaContrato?: string | null;
  intervaloContrato?: number | null;
  intervaloVisitas?: number | null;
  diaExecucao?: number | null;
  dataInicioContrato?: Date | string | null;
  vigenciaMeses?: number | null;
  condicaoPagamento?: string | null;
  diaFaturamento?: number | null;
  diaVencimentoContrato?: number | null;
  perfilFaturamento?: string | null;
  exigePcAntesNf?: boolean | null;
  responsavelTecnicoId?: string | null;
  artNumero?: string | null;
  artId?: string | null;
  termoReferencia?: string | null;
  visitasPorPeriodo?: number | null;
  equipamentosCobertos?: string[];
  prazoEmergencial?: number | null;
  prazoNormal?: number | null;
  horarioAtendimento?: string | null;
}

interface OsItem {
  id: string;
  numero: string;
  descricao: string;
  status: string;
}

interface OrcamentoInicial extends VendaInicial {
  id?: string;
  /** O frete cobrado do cliente, e a soma das outras despesas do orçamento (só leitura aqui) */
  frete?: number | null;
  outrasDespesas?: number;
  /** A versão que a tela abriu: o servidor recusa gravar por cima do que outra pessoa mudou */
  versao?: string;
  nome: string;
  clienteId: string;
  tipo?: TipoOrcamento;
  descricao?: string | null;
  observacao?: string | null;
  validadeEm?: Date | string | null;
  prazoExecucao?: string | null;
  formaPagamento?: string | null;
  /** Venda avulsa: em quantas parcelas a cobrança sai na aprovação (vazio = à vista) */
  parcelas?: number | null;
  garantiaServico?: string | null;
  garantiaPecas?: string | null;
  naoIncluso?: string | null;
  normas?: string[];
  unidadeId?: string | null;
  contatoClienteId?: string | null;
  descontoServicos: number;
  tipoDescontoServicos: TipoDesconto;
  descontoProdutos: number;
  tipoDescontoProdutos: TipoDesconto;
  /** Desconto por pavimento, como está gravado (lib/orcamentos/desconto-pavimento) */
  descontosPavimento?: unknown;
  /** Alíquota de ISS congelada neste orçamento */
  issAliquota: number;
  servicos: ItemTabela[];
  produtos: ItemTabela[];
  ordensServicoIds: string[];
  osPreCarregadas?: OsItem[];
  codigo?: string;
  proposta?: PropostaInicial;
  /** "Orçamento E2": a regra de cobrança dos materiais com que este orçamento nasceu */
  cobrancaMateriais?: string | null;
}

interface OrcamentoFormProps {
  mode: "novo" | "editar";
  clientes: ClienteOpt[];
  catalogoServicos: CatalogoItem[];
  catalogoProdutos: CatalogoItem[];
  tecnicos?: TecnicoOpt[];
  termoTemplates?: TermoTemplateOpt[];
  inicial?: OrcamentoInicial;
  clienteIdInicial?: string;
  osInicialId?: string;
  osInicial?: OsItem;
  /** Alíquota de ISS da empresa hoje (%): vale quando não há regra por cidade (regraIss) */
  issAliquota?: number;
  /** 17/12, item 4: a regra de incidência do ISS (Dados fiscais). A alíquota sai da cidade onde o ISS é devido:
   * o orçamento novo segue ela; na edição, oferece atualizar */
  regraIss?: RegraIssOrcamento;
  /** Há chave da IA no servidor? Sem ela o botão "Gerar descrição" fica desabilitado com aviso */
  iaDisponivel?: boolean;
  /** "Levar ao orçamento" (Elaborar com a IA): as linhas da lista dos documentos entram no fim das tabelas, marcadas;
   * só ficam no orçamento se a pessoa salvar, e aí viram "levadas" na lista */
  itensDosDocumentos?: LinhaDosDocumentos[];
  /** O que o cliente pediu pelo link e ainda não foi respondido */
  ajuste?: AjustePedido | null;
  /** Da OS de origem: tipo, unidade e equipamento principal (prévia do nome automático) */
  contextoNome?: Omit<ContextoNomeOrcamento, "cliente" | "itens">;
  /**
   * Construtor dentro de outra tela (gaveta "Criar orçamento" da OS): sem cabeçalho de página, o
   * cliente fica o da OS, a OS nunca sai do vínculo, e salvar/cancelar devolvem para quem abriu
   * em vez de navegar. O resto é o MESMO formulário e a MESMA API.
   */
  embutido?: { osId: string; onSalvo: (orcamento: any) => void; onCancelar: () => void };
  /** Orçamento novo: abre com este tipo da venda (?venda=avulsa|recorrente na URL) */
  vendaInicial?: ModoVenda;
  /** Nova venda: o número (automático) e o vendedor */
  venda?: DadosDaVenda;
  /** Nova venda de produto ou de serviço (?item= na URL): o tipo da venda sem detalhar itens */
  itemInicial?: TipoItemSimples;
  /** "Criar venda" na lista: o orçamento abre já como venda, com a data de hoje */
  criarVenda?: boolean;
  /** Venda ou orçamento já aprovado: salvar atualiza a OS e a cobrança (lib/orcamentos/editar-venda-server) */
  aprovada?: { travaItens: string | null };
  /** Já enviado ou recusado: o Salvar devolve a Rascunho */
  reabre?: boolean;
  /**
   * Venda recorrente = o contrato (23/12, como no Conta Azul: um formulário só). Quem abre a tela entrega o formulário do
   * contrato (components/contratos/novo-contrato) e ele toma o lugar deste enquanto o tipo for Venda recorrente; os
   * itens, o cliente e a classificação já digitados vão junto e voltam se o tipo mudar.
   */
  contrato?: (p: ContratoNaVenda) => ReactNode;
  /** Novo contrato: por que Orçamento e Venda avulsa não se escolhem aqui (módulo desligado ou sem Orçamentos › Criar) */
  soContrato?: string;
  /** Padrões de Configurações › Orçamentos (o orçamento NOVO abre com eles; cada um pode mudar) */
  padroes?: PadroesOrcamentoForm;
  /** Orçamento novo: destinatário sugerido (unidade da OS de origem, contato principal do cliente) */
  destinatarioInicial?: { unidadeId: string | null; contatoClienteId: string | null };
  /** Atendimento WhatsApp (PR 4): a conversa que pediu o orçamento; ao salvar, ele fica ligado a ela */
  conversaWhatsapp?: { id: string; titulo: string } | null;
  /** R5: o orçamento nasce desta OS (a vistoria): ao salvar, fica ligado a ela como origem e a pendência fecha */
  osOrigem?: { id: string; numero: string };
  /** R5: a descrição com que o orçamento novo abre (os equipamentos da OS de origem) */
  descricaoInicial?: string | null;
  /** R5: o nome já escrito do contexto da OS de origem (editável) */
  nomeInicial?: string;
  /** R5: os itens do catálogo que o que foi visto na OS pede (entram como linhas editáveis, com o motivo) */
  itensDaOs?: ItemSugeridoDaOs[];
  /** Vistoria: quantas fotos da OS de origem entram na proposta ao criar */
  fotosDaVistoria?: number;
  /** A34: as ocorrências escolhidas no painel (mesmo local); ao criar, ficam ligadas ao orçamento */
  ocorrencias?: { ids: string[]; resumo: string };
  /** Retorno programado: o cliente confirmou a manutenção em Pendências; ao criar, o retorno fica Confirmado */
  retornoProgramado?: { id: string; rotulo: string };
  /** Frente F, item 1: o orçamento novo é a cópia deste (lib/orcamentos/copia.ts). `inicial` traz o conteúdo; a
   * validade é a do padrão, os preços da tabela do cliente valem como item novo, e a trilha do novo diz de onde veio */
  copiaDe?: { id: string; codigo: string };
  /** /orcamentos/novo?modelo=…: o orçamento novo já abre com este modelo (lib/orcamentos/modelos) */
  modeloInicial?: string;
  /** A empresa manda e-mail pelo Frivo (Configurações › E-mail)? Sem isso, "Enviar por e-mail ao salvar" fica desligado */
  emailAtivo?: boolean;
  /** Limite de desconto do perfil de quem está na tela (ou o já aprovado neste orçamento, se maior); null = sem limite */
  limiteDesconto?: number | null;
}

export interface PadroesOrcamentoForm {
  validadeDias: number;
  garantiaServico: string | null;
  garantiaPecas: string | null;
  naoIncluso: string | null;
  normas: string[];
  responsavelTecnicoId: string | null;
  /** "Orçamento E2": como a empresa cobra os materiais (o orçamento novo nasce com ela) */
  cobrancaMateriais?: string | null;
}

interface OpcoesDestinatario {
  unidades: (LocalParaBuscar & { principal: boolean; cidade: string | null; estado: string | null })[];
  contatos: { id: string; nome: string; cargo: string | null; principal: boolean; email: string | null }[];
  /** A cidade do cadastro do cliente (local do ISS sem unidade); undefined = ainda não leu */
  cliente?: { cidade: string | null; estado: string | null; diaFaturamento?: number | null; inadimplente?: boolean; perfilNfe?: PerfilNfe } | null;
}

function toInput(v: number | null | undefined): string {
  return v == null ? "" : String(v);
}

function propostaInicialToState(p?: PropostaInicial): PropostaState {
  if (!p) return PROPOSTA_VAZIA;
  return {
    valorMensal: toInput(p.valorMensal),
    frequenciaContrato: p.frequenciaContrato ?? "MENSAL",
    intervaloContrato: p.intervaloContrato ?? null,
    intervaloVisitas: p.intervaloVisitas ?? null,
    diaExecucao: toInput(p.diaExecucao),
    dataInicioContrato: p.dataInicioContrato ? chaveDiaCivil(p.dataInicioContrato) : "",
    // Proposta gravada sem vigência = contrato por prazo indeterminado; o orçamento comum que vira recorrente abre com 12
    vigenciaMeses: p.vigenciaMeses ? String(p.vigenciaMeses) : p.valorMensal != null ? "" : "12",
    condicaoPagamento: p.condicaoPagamento ?? "",
    diaFaturamento: toInput(p.diaFaturamento),
    diaVencimentoContrato: toInput(p.diaVencimentoContrato),
    perfilFaturamento: p.perfilFaturamento ?? "",
    exigePcAntesNf: p.exigePcAntesNf ?? false,
    responsavelTecnicoId: p.responsavelTecnicoId ?? "",
    artNumero: p.artNumero ?? "",
    artId: p.artId ?? "",
    termoReferencia: p.termoReferencia ?? "",
    visitasPorPeriodo: toInput(p.visitasPorPeriodo),
    equipamentosCobertos: p.equipamentosCobertos ?? [],
    prazoEmergencial: toInput(p.prazoEmergencial),
    prazoNormal: toInput(p.prazoNormal),
    horarioAtendimento: p.horarioAtendimento ?? "",
  };
}

/** Sugestões (o campo é texto livre) */
/** As linhas são USO: o que se digita aqui vale só neste orçamento (leva 2 da padronização) */
const DICA_LINHAS = "Descrição, quantidade e preço valem só neste orçamento. O catálogo não muda.";
const PRAZOS_SUGERIDOS = ["Imediato, após aprovação", "1 dia útil após aprovação", "3 dias úteis após aprovação", "5 dias úteis após aprovação", "10 dias úteis após aprovação", "A combinar"];

function novoId() {
  return Math.random().toString(36).slice(2);
}

function toInputDate(d: Date | string | null | undefined): string {
  return d ? chaveDiaCivil(d) : "";
}

/** O que o rascunho do aparelho guarda (lib/orcamentos/rascunho-aparelho): os campos digitáveis, do jeito que estão na tela */
interface DadosDoRascunho {
  modoVenda: ModoVenda; tipo: TipoOrcamento; parcelas: number; enviarAoSalvar: boolean; proposta: PropostaState; nome: string;
  escolhaCliente: string; nomeEscolhido: string | null; descricao: string; prazoExecucao: string; formaPagamento: string; observacao: string;
  garantiaServico: string; garantiaPecas: string; naoIncluso: string; normas: string[]; unidadeId: string; contatoClienteId: string;
  validadeEm: string; frete: number; issAliquota: number; atualizarIss: boolean; servicos: ItemTabela[]; produtos: ItemTabela[]; ordensIds: string[];
  motivoPrecoTabela: string; desconto: Desconto | null; descontosPavimento?: DescontoDoPavimento[]; querDetalhar: boolean; tipoPedido: TipoItemSimples; venda: VendaGuardada;
}
interface GuardadoNoAparelho { chave: string | null; rascunho: Rascunho<DadosDoRascunho> | null; descartar: () => void }

const SEM_MODELO = "Não foi possível abrir o modelo. Tente de novo.";

/** O formulário com o rascunho do aparelho: a página recarregada (o celular troca de aplicativo e mata a aba) volta preenchida */
export function OrcamentoForm(props: OrcamentoFormProps) {
  const { empresaId, usuarioId } = usePermissoes();
  const [guardado, setGuardado] = useState<{ vez: number; chave: string | null; rascunho: Rascunho<DadosDoRascunho> | null }>({ vez: 0, chave: null, rascunho: null });
  // Dentro da OS (gaveta) o endereço é o da OS: ali não guarda
  const guarda = !props.embutido;
  const versao = props.inicial?.versao ?? null;
  useEffect(() => {
    const chave = guarda ? chaveDoRascunho(empresaId, usuarioId, window.location.pathname + window.location.search) : null;
    if (!chave) return;
    const rascunho = lerRascunho<DadosDoRascunho>(chave, versao);
    setGuardado((g) => ({ vez: rascunho ? g.vez + 1 : g.vez, chave, rascunho }));
  }, [guarda, empresaId, usuarioId, versao]);
  const descartar = () => { apagarRascunho(guardado.chave); setGuardado((g) => ({ ...g, vez: g.vez + 1, rascunho: null })); };
  return <Formulario key={guardado.vez} {...props} guardado={{ chave: guardado.chave, rascunho: guardado.rascunho, descartar }} />;
}

function Formulario({
  guardado,
  mode,
  clientes: clientesIniciais,
  catalogoServicos: servicosIniciais,
  catalogoProdutos: produtosIniciais,
  tecnicos = [],
  termoTemplates = [],
  inicial,
  clienteIdInicial,
  osInicialId,
  osInicial,
  issAliquota: issAliquotaEmpresa = 0,
  regraIss,
  iaDisponivel = false,
  itensDosDocumentos, ajuste,
  contextoNome,
  embutido,
  vendaInicial,
  venda: dadosVenda,
  itemInicial,
  criarVenda = false,
  aprovada,
  reabre = false,
  contrato,
  soContrato,
  padroes,
  destinatarioInicial,
  conversaWhatsapp,
  osOrigem,
  descricaoInicial,
  nomeInicial,
  itensDaOs,
  fotosDaVistoria = 0,
  ocorrencias,
  retornoProgramado,
  copiaDe,
  modeloInicial,
  emailAtivo = false,
  limiteDesconto = null,
}: OrcamentoFormProps & { guardado: GuardadoNoAparelho }) {
  const r = guardado.rascunho?.dados;
  const router = useRouter();
  const idForm = useIdDoForm();

  // Listas locais: itens criados no cadastro rápido entram aqui sem recarregar a página
  const [clientes] = useState<ClienteOpt[]>(clientesIniciais);
  const [catalogoServicos, setCatalogoServicos] = useState<CatalogoItem[]>(servicosIniciais);
  const [catalogoProdutos, setCatalogoProdutos] = useState<CatalogoItem[]>(produtosIniciais);
  const cadastroServico: CadastroCatalogo = {
    entidade: SERVICO.entidade, campos: SERVICO.campos, permissao: SERVICO.permissao, link: SERVICO.link,
    criar: async (v) => {
      const s = await SERVICO.criar(v);
      const item = { ...s, valorPadrao: s.valorPadrao != null ? Number(s.valorPadrao) : null };
      setCatalogoServicos((l) => [...l, item]);
      return item;
    },
  };
  const cadastroProduto: CadastroCatalogo = {
    entidade: PRODUTO.entidade, campos: PRODUTO.campos, permissao: PRODUTO.permissao, link: PRODUTO.link,
    criar: async (v) => {
      const p = await PRODUTO.criar(v);
      const item = { ...p, valorPadrao: p.valorPadrao != null ? Number(p.valorPadrao) : null };
      setCatalogoProdutos((l) => [...l, item]);
      return item;
    },
  };

  // Tipo de venda (22/12, como no Conta Azul): venda avulsa (o orçamento comum: cobra uma vez, à vista ou parcelado) ou
  // venda recorrente (a proposta de contrato: aprovada, vira contrato e cobra todo mês). Só o rascunho é editável, então
  // dá para trocar enquanto não sai. Dentro da OS (gaveta): Orçamento ou Venda recorrente, sempre como proposta ao cliente.
  const { pode } = usePermissoes();
  const podeAprovarVenda = pode("orcamentos", "aprovar");
  const podeCriarContrato = pode("contratos", "criar");
  // "Vender" (lista de clientes) e links com ?venda=avulsa|recorrente: o orçamento NOVO abre com o tipo escolhido;
  // a venda avulsa sem a permissão de aprovar abre como Orçamento (a opção fica travada)
  const vendaPedida: ModoVenda | null = mode === "novo" && !embutido && vendaInicial
    ? (vendaInicial === "AVULSA" && !podeAprovarVenda ? "ORCAMENTO" : vendaInicial) : null;
  const [tipo, setTipo] = useState<TipoOrcamento>(r ? r.tipo : embutido ? "COMUM" : vendaPedida ? (vendaPedida === "RECORRENTE" ? "PROPOSTA_CONTRATO" : "COMUM") : inicial?.tipo ?? "COMUM");
  // Tipo da venda (como no Conta Azul): Orçamento (aguarda o cliente), Venda avulsa (já aprovada ao salvar) ou Venda
  // recorrente (vira contrato em Contratos ao salvar; ou, marcado, vai ao cliente como proposta antes). Abrir um
  // orçamento que já existe nunca aprova nada sozinho: abre como Orçamento ou como proposta aguardando o cliente.
  const [modoVenda, setModoVenda] = useState<ModoVenda>(r ? r.modoVenda : criarVenda || aprovada ? "AVULSA" : vendaPedida ?? (tipo === "PROPOSTA_CONTRATO" ? "RECORRENTE" : inicial?.dataVenda && !embutido ? "AVULSA" : "ORCAMENTO"));
  const ehAvulsa = modoVenda === "AVULSA" && !embutido;
  const ehRecorrente = modoVenda === "RECORRENTE";
  const mudarModo = (m: ModoVenda) => { setModoVenda(m); setTipo(m === "RECORRENTE" ? "PROPOSTA_CONTRATO" : "COMUM"); };
  // Contrato direto: o formulário dele, criado em Contratos (só Contratos › Criar)
  const contratoDireto = !!contrato && mode === "novo" && !embutido;
  // Venda avulsa: à vista (1) ou em N parcelas mensais na aprovação
  const [parcelas, setParcelas] = useState<number>(r ? r.parcelas : inicial?.parcelas && inicial.parcelas > 1 ? inicial.parcelas : 1);
  // Enviar ao cliente por e-mail logo depois de salvar (pede Orçamentos › editar, como o Compartilhar)
  const [enviarAoSalvar, setEnviarAoSalvar] = useState(r?.enviarAoSalvar ?? false);
  // RT/ART valem nos dois tipos; o orçamento novo nasce com o RT padrão da empresa
  const [proposta, setProposta] = useState<PropostaState>(
    r ? r.proposta : inicial ? propostaInicialToState(inicial.proposta) : { ...PROPOSTA_VAZIA, responsavelTecnicoId: padroes?.responsavelTecnicoId ?? "" },
  );
  const [equipamentos, setEquipamentos] = useState<EquipamentoOpt[]>([]);
  const [versaoEquipamentos, setVersaoEquipamentos] = useState(0); // o lote cadastrado na proposta: relê a lista
  const patchProposta = (patch: Partial<PropostaState>) => setProposta((p) => ({ ...p, ...patch }));

  const [nome, setNome] = useState(r?.nome ?? inicial?.nome ?? nomeInicial ?? "");
  // Cadastro único, fase 2: o valor do campo (pode vir com prefixo de quem ainda não é Cliente) e o cliente que já
  // existe por trás dele, para buscar locais, contatos e a tabela de preço
  const [escolhaCliente, setClienteId] = useState(r?.escolhaCliente ?? inicial?.clienteId ?? clienteIdInicial ?? "");
  const clienteId = clienteDaEscolha(escolhaCliente);
  const [nomeEscolhido, setNomeEscolhido] = useState<string | null>(r?.nomeEscolhido ?? null);
  // Anotações 01/12 (D): trocou o cliente — a ART escolhida era do outro (o efeito fica depois do estado da proposta)
  const clienteDaArt = useRef(clienteId);
  useEffect(() => {
    if (clienteDaArt.current === clienteId) return;
    clienteDaArt.current = clienteId;
    // Os equipamentos cobertos também eram do outro cliente (o clone que troca de cliente começa sem eles)
    setProposta((p) => (p.artId || p.equipamentosCobertos?.length ? { ...p, artId: "", artNumero: "", equipamentosCobertos: [] } : p));
    const semEquipamento = (l: ItemTabela[]) => (l.some((i) => i.equipamentoIds?.length) ? l.map((i) => ({ ...i, equipamentoIds: [] })) : l);
    setServicos(semEquipamento);
    setProdutos(semEquipamento);
  }, [clienteId]);
  const [descricao, setDescricao] = useState(r ? r.descricao : inicial ? inicial.descricao ?? "" : descricaoInicial ?? "");
  const [prazoExecucao, setPrazoExecucao] = useState(r?.prazoExecucao ?? inicial?.prazoExecucao ?? "");
  const [formaPagamento, setFormaPagamento] = useState(r?.formaPagamento ?? inicial?.formaPagamento ?? "");
  // A forma "Parcelado no boleto em Nx" e a condição de pagamento dizem o mesmo número, no documento e na cobrança
  const mudarForma = (t: string) => {
    setFormaPagamento(t);
    const n = tipo === "COMUM" ? parcelasDaForma(t) : null;
    if (!n || n === parcelas) return false;
    setParcelas(n);
    return true;
  };
  const mudarParcelas = (n: number) => { setParcelas(n); if (tipo === "COMUM") setFormaPagamento((t) => formaComParcelas(t, n)); };
  const [observacao, setObservacao] = useState(r?.observacao ?? inicial?.observacao ?? "");
  // Novo: garantias, não incluso e normas vêm dos padrões de Configurações; edição: os gravados
  const [garantiaServico, setGarantiaServico] = useState(r?.garantiaServico ?? (inicial ? inicial.garantiaServico : padroes?.garantiaServico) ?? "");
  const [garantiaPecas, setGarantiaPecas] = useState(r?.garantiaPecas ?? (inicial ? inicial.garantiaPecas : padroes?.garantiaPecas) ?? "");
  const [naoIncluso, setNaoIncluso] = useState(r?.naoIncluso ?? (inicial ? inicial.naoIncluso : padroes?.naoIncluso) ?? "");
  const [normas, setNormas] = useState<string[]>(r?.normas ?? (inicial ? inicial.normas : padroes?.normas) ?? []);
  // Destinatário ("Para:"): unidade do cliente e contato A/C
  const [unidadeId, setUnidadeId] = useState(r?.unidadeId ?? (inicial ? inicial.unidadeId : destinatarioInicial?.unidadeId) ?? "");
  const [contatoClienteId, setContatoClienteId] = useState(r?.contatoClienteId ?? (inicial ? inicial.contatoClienteId : destinatarioInicial?.contatoClienteId) ?? "");
  const [destinos, setDestinos] = useState<OpcoesDestinatario>({ unidades: [], contatos: [] });
  // Unidade ou contato corrigido daqui (edição no contexto): as listas do "Para:" são lidas de novo
  const [versaoDestinos, setVersaoDestinos] = useState(0);
  const recarregarDestinos = useCallback(() => setVersaoDestinos((v) => v + 1), []);
  // Validade: no novo, a data de hoje (a do orçamento) + os dias do padrão (Configurações; 10) — editável
  const diasValidade = padroes?.validadeDias ?? DIAS_VALIDADE_PADRAO;
  const [validadeEm, setValidadeEm] = useState(
    r ? r.validadeEm : inicial && !copiaDe ? toInputDate(inicial.validadeEm ?? null) : validadePadrao(chaveHojeBR(), diasValidade),
  );
  const [frete, setFrete] = useState(r?.frete ?? Number(inicial?.frete ?? 0));
  // ISS: novo = a da empresa; edição = a congelada no orçamento (até alguém pedir a atual)
  const [issAliquota, setIssAliquota] = useState(r ? r.issAliquota : inicial ? Number(inicial.issAliquota ?? 0) : issAliquotaEmpresa);
  const [atualizarIss, setAtualizarIss] = useState(r?.atualizarIss ?? false);
  // IA: texto sugerido aguardando decisão (nunca substitui a descrição sem o usuário pedir)
  const [gerandoIa, setGerandoIa] = useState(false);
  const [sugestaoIa, setSugestaoIa] = useState<string | null>(null);
  // R5: no orçamento que nasce da OS, os itens que ela pede entram como linhas do catálogo (o mesmo que escolher na
  // busca: preço padrão, e a tabela do cliente vale quando chega), marcados com o motivo
  const linhasDaOs = (tipo: ItemSugeridoDaOs["tipo"], catalogo: CatalogoItem[]): ItemTabela[] => (inicial ? [] : (itensDaOs ?? []).flatMap((s) => {
    const c = s.tipo === tipo ? catalogo.find((x) => x.id === s.catalogoId) : undefined;
    if (!c) return [];
    const padrao = c.valorPadrao == null ? 0 : Number(c.valorPadrao);
    return [{ id: novoId(), catalogoId: c.id, descricao: descricaoDoCatalogo(c.nome, c.descricao), quantidade: s.quantidade, valorUnitario: padrao, valorPadraoCadastro: padrao, sugeridaDaOs: s.motivo, observacao: s.observacao ?? null, metrosMedidos: s.metros ?? null, equipamentoIds: s.equipamentoIds }];
  }));
  const [servicos, setServicos] = useState<ItemTabela[]>(
    r ? r.servicos :
    // valorGravado: o preço já salvo (a tabela do cliente não o troca ao abrir; ver lib/precos/trava-tabela)
    // Clone: as linhas são novas (sem valorGravado), então o item que está na tabela do cliente escolhido segue a tabela
    [...(inicial?.servicos.map((s) => ({ ...s, id: s.id || novoId(), valorGravado: copiaDe ? undefined : Number(s.valorUnitario) })) ?? linhasDaOs("SERVICO", servicosIniciais)),
      ...linhasDosDocumentos(itensDosDocumentos ?? [], "SERVICO", catalogoServicos).map((l) => ({ ...l, id: novoId() }))],
  );
  const [produtos, setProdutos] = useState<ItemTabela[]>(
    r ? r.produtos : [...(inicial?.produtos.map((p) => ({ ...p, id: p.id || novoId(), valorGravado: copiaDe ? undefined : Number(p.valorUnitario) })) ?? linhasDaOs("PRODUTO", produtosIniciais)),
      ...linhasDosDocumentos(itensDosDocumentos ?? [], "PRODUTO", catalogoProdutos).map((l) => ({ ...l, id: novoId() }))],
  );
  const [ordensIds, setOrdensIds] = useState<string[]>(
    r?.ordensIds ?? inicial?.ordensServicoIds ?? (osInicialId ? [osInicialId] : []),
  );

  // ERRO NO CAMPO: cada erro no campo dele (cliente, linhas da tabela, valor mensal, motivo); a faixa é o resumo
  const erros = useErrosDoFormulario();
  const { salvando, comecar, terminar, vaiSair } = useSalvarUmaVez();
  // A tabela de preços do cliente (ou nenhuma = catálogo geral). Trocar o cliente busca de novo: a tabela
  // (ou a ausência dela) é sempre a do cliente escolhido agora. `tabelaInativa`: ligada mas inativa (valem os preços
  // padrão, e a tela avisa). `tabelaDoClienteId`: decide o que a busca oferece (lib/precos/catalogo-cliente)
  const { tabela: tabelaPreco, inativa: tabelaInativa, tabelaId: tabelaDoClienteId } = useTabelaPrecoCliente(clienteId);

  // Unidades e contatos do cliente para o "Para:"; trocar de cliente solta o que era do anterior
  const clienteAnterior = useRef(clienteId);
  const localUnicoDe = useRef<string | null>(null);
  useEffect(() => {
    if (clienteAnterior.current !== clienteId) { setUnidadeId(""); setContatoClienteId(""); clienteAnterior.current = clienteId; localUnicoDe.current = clienteId || null; }
    if (!clienteId) { setDestinos({ unidades: [], contatos: [], cliente: null }); return; }
    let ativo = true;
    fetch(comManter(`/api/orcamentos/destinatario?clienteId=${encodeURIComponent(clienteId)}`, [inicial?.unidadeId]))
      .then((r) => (r.ok ? r.json() : { unidades: [], contatos: [], cliente: null }))
      .then((d: OpcoesDestinatario) => {
        if (!ativo) return;
        setDestinos({ unidades: d.unidades ?? [], contatos: d.contatos ?? [], cliente: d.cliente ?? null });
        // Cliente com um local só: já vem com ele. Uma vez por escolha do cliente (quem tirou o local não o vê voltar)
        const unico = localUnicoDe.current === clienteId ? localUnicoAtivo(d.unidades ?? []) : null;
        localUnicoDe.current = null;
        if (unico) setUnidadeId((v) => v || unico);
      })
      .catch(() => { if (ativo) setDestinos({ unidades: [], contatos: [], cliente: null }); });
    return () => { ativo = false; };
  }, [clienteId, versaoDestinos]);

  // 17/12, item 4: o ISS pela regra da cidade onde ele é devido (padrão: o município do prestador; exceção: a cidade do
  // local marcada "ISS devido no local"). O local é a unidade do "Para:"; sem ela, a cidade do cliente. O servidor
  // refaz a mesma conta ao salvar (lib/orcamentos/iss-orcamento-server.ts)
  const destinosLidos = destinos.cliente !== undefined;
  const unidadeDoLocal = destinos.unidades.find((u) => u.id === unidadeId) ?? null;
  const issHoje = useMemo(
    () => (regraIss ? issDoOrcamento(regraIss, [unidadeDoLocal, destinos.cliente]) : { aliquota: issAliquotaEmpresa, frase: null }),
    [regraIss, unidadeDoLocal, destinos.cliente, issAliquotaEmpresa],
  );
  // O orçamento novo (e o editado em que a pessoa pediu "Usar") acompanha a regra enquanto o local muda
  const seguirRegraIss = mode !== "editar" || atualizarIss;
  useEffect(() => {
    if (seguirRegraIss && (destinosLidos || !clienteId)) setIssAliquota(issHoje.aliquota);
  }, [seguirRegraIss, destinosLidos, clienteId, issHoje.aliquota]);

  // Os equipamentos do cliente, para o escopo da proposta e para as linhas (o que a linha já tem vem mesmo inativo)
  const [daLinhaAoAbrir] = useState(() => equipamentosDasLinhas([...servicos, ...produtos]));
  useEffect(() => {
    if (!clienteId) { setEquipamentos([]); return; }
    let ativo = true;
    fetch(comManter(`/api/equipamentos?resumo=1&clienteId=${clienteId}`, [...(inicial?.proposta?.equipamentosCobertos ?? []), ...daLinhaAoAbrir]))
      .then((r) => r.json())
      .then((d: any[]) => {
        if (!ativo) return;
        setEquipamentos(
          (Array.isArray(d) ? d : []).map((e) => ({
            id: e.id,
            rotulo: `${rotuloEquipamentoCoberto({ ...e, unidade: null })}${e.ativo === false ? " (inativo)" : ""}`,
            curto: nomeNoPortal(e),
            localId: e.unidadeId,
            local: e.unidade?.nome,
            detalhe: [e.patrimonio, e.localizacao || e.setor].filter(Boolean).join(" · ") || null,
          })),
        );
      })
      .catch(() => { if (ativo) setEquipamentos([]); });
    return () => { ativo = false; };
  }, [clienteId, versaoEquipamentos, daLinhaAoAbrir]); // eslint-disable-line react-hooks/exhaustive-deps

  // O mesmo cálculo que o servidor grava (lib/orcamentos/calculo.ts)
  // E3.3: as peças (venda à parte) dos materiais de cada serviço viram linhas de produto derivadas (só leitura)
  // Princípio 9: o histórico deste cliente sugere itens (com o último preço praticado); quem decide
  // é quem clica — a linha entra editável como qualquer outra.
  const sugestoesItens = useSugestoesItens(clienteId, inicial?.id);
  // Anotações 03/12: o histórico não sugere item exclusivo da tabela de outro cliente (lib/precos/catalogo-cliente)
  const sugestoesDisponiveis = useMemo(() => {
    const exclusiva = new Map([...catalogoServicos, ...catalogoProdutos].map((c) => [c.id, c.tabelaExclusivaId ?? null]));
    return sugestoesItens.filter((s) => !s.catalogoId || itemDisponivelParaCliente({ tabelaExclusivaId: exclusiva.get(s.catalogoId) }, tabelaDoClienteId));
  }, [sugestoesItens, catalogoServicos, catalogoProdutos, tabelaDoClienteId]);
  const jaNaLista = (lista: ItemTabela[]) => (s: ItemSugerido) =>
    lista.some((it) => (s.catalogoId ? it.catalogoId === s.catalogoId : it.descricao.trim().toLowerCase() === s.descricao.trim().toLowerCase()));
  const linhaDaSugestao = (s: ItemSugerido): ItemTabela => {
    const linha: ItemTabela = { id: novoId(), catalogoId: s.catalogoId ?? null, descricao: s.descricao, quantidade: 1, valorUnitario: s.valorUnitario, valorTotal: s.valorUnitario };
    // O item está na tabela do cliente: vale o preço da tabela (não o último praticado), como no catálogo
    const t = s.catalogoId ? tabelaPreco?.itens[s.catalogoId] : undefined;
    return t ? aplicarTabelaAoItem(linha, t, podeAlterarPrecoTabela) : linha;
  };

  // "Orçamento E2": a regra de cobrança dos materiais — a do orçamento (edição) ou a da empresa (novo); o servidor
  // decide de novo ao gravar (o navegador não escolhe), aqui é só para a tela mostrar o mesmo que vai ser gravado
  const regraMateriais = useMemo(() => regraDeCobranca(inicial ? inicial.cobrancaMateriais : padroes?.cobrancaMateriais), [inicial, padroes?.cobrancaMateriais]);
  const pecasDerivadas = useMemo<ItemTabela[]>(() => servicos.flatMap((s) => pecasDosMateriais(s.materiais, regraMateriais).map((p, i) => ({
    id: `peca:${s.id}:${i}`, catalogoId: p.material.produtoId ?? null, descricao: p.descricao, quantidade: p.quantidade,
    valorUnitario: p.valorUnitario, valorTotal: p.valorTotal, pavimento: s.pavimento, ambiente: s.ambiente, equipamentoIds: s.equipamentoIds, derivada: { deServico: s.descricao || "serviço", material: p.ehMaterial },
    ...("custoUnit" in p.material ? { custoUnit: p.material.custoUnit } : {}),
  }))), [servicos, regraMateriais]);

  const produtoIds = useMemo(() => [
    ...produtos.map((p) => p.catalogoId), ...pecasDerivadas.map((p) => p.catalogoId),
    ...servicos.flatMap((s) => (s.materiais ?? []).map((m) => m.produtoId)),
  ].filter((x): x is string => !!x), [produtos, pecasDerivadas, servicos]);
  const situacao = useSituacaoProdutos(produtoIds);
  const verCusto = pode("orcamentos", "verCusto") && situacao?.verCusto !== false;
  // Preço que vem da tabela do cliente: travado; com "Alterar preço de tabela", editável com motivo (lib/precos/trava-tabela)
  const podeAlterarPrecoTabela = pode("orcamentos", "alterarPrecoTabela");
  const [motivoPrecoTabela, setMotivoPrecoTabela] = useState(r?.motivoPrecoTabela ?? "");
  // Ao abrir um orçamento salvo (ou trocar de cliente), os itens que estão na tabela do cliente ficam marcados
  // (sem tabela — cliente novo sem tabela — os itens marcados pela tabela do cliente anterior destravam)
  // Rascunho recuperado: o item da tabela volta com o preço que a pessoa já tinha trocado (a tabela chega depois da tela)
  const aguardaTabela = useRef(!!r);
  useEffect(() => {
    if (aguardaTabela.current && !tabelaPreco) return;
    const mantem = aguardaTabela.current && podeAlterarPrecoTabela;
    aguardaTabela.current = false;
    const marcar = (prev: ItemTabela[]) => {
      const marcados = marcarItensDaTabela(prev, tabelaPreco?.itens, podeAlterarPrecoTabela);
      return mantem ? marcados.map((m, i) => (m.origemPreco === "contrato" && prev[i].origemPreco === "contrato" ? { ...m, valorUnitario: prev[i].valorUnitario, valorTotal: prev[i].valorTotal } : m)) : marcados;
    };
    setServicos(marcar);
    setProdutos(marcar);
  }, [tabelaPreco, podeAlterarPrecoTabela]);
  // O preço que o servidor compara (lib/precos/trava-tabela-server › precoComparavelDoServico): no serviço com o
  // total digitado à mão, o unitário efetivo — assim a tela pede o motivo nos mesmos casos que o servidor
  const precosDeTabelaAlterados = itensComPrecoDeTabelaAlterado([
    ...servicos.map((s) => (s.valorManual && s.materiais?.length ? { ...s, valorUnitario: valorDaLinha(s, regraMateriais).valorUnitario, valorManual: false } : s)),
    ...produtos,
  ]);
  // O servidor recusou pelo preço de tabela (400 sem motivo): o campo do motivo aparece mesmo que a conta da tela não o peça
  const [servidorPediuMotivo, setServidorPediuMotivo] = useState(false);
  const pedirMotivo = precosDeTabelaAlterados.length > 0 || servidorPediuMotivo;
  const itensDoCalculo = useMemo(() => ({
    // Serviço com materiais: base + ajuste dos inclusos (ou o manual) — lib/orcamentos/materiais.ts
    servicos: servicos.filter((s) => s.descricao.trim()).map((s) => (s.materiais?.length ? { quantidade: s.quantidade, valorUnitario: valorDaLinha(s, regraMateriais).valorUnitario, valorTotal: valorDaLinha(s, regraMateriais).valorTotal, pavimento: s.pavimento } : s)),
    produtos: [...produtos.filter((p) => p.descricao.trim()), ...pecasDerivadas],
  }), [servicos, produtos, pecasDerivadas, regraMateriais]);
  const { subtotalServicos, subtotalProdutos } = useMemo(() => calcularOrcamento(itensDoCalculo), [itensDoCalculo]);
  // Um desconto só para a venda inteira (lib/orcamentos/desconto-unico): o banco guarda por grupo. null = o registro antigo
  // com descontos diferentes, que valem como estão até a pessoa digitar outro
  const [descontoGravado] = useState({
    descontoServicos: Number(inicial?.descontoServicos ?? 0), tipoDescontoServicos: inicial?.tipoDescontoServicos ?? "VALOR" as TipoDesconto,
    descontoProdutos: Number(inicial?.descontoProdutos ?? 0), tipoDescontoProdutos: inicial?.tipoDescontoProdutos ?? "VALOR" as TipoDesconto,
  });
  const [desconto, setDesconto] = useState<Desconto | null>(() => r ? r.desconto : lerDescontosPorPavimento(inicial?.descontosPavimento)?.geral ?? descontoUnicoDe(descontoGravado, subtotalServicos, subtotalProdutos));
  // Opcional: o desconto de cada pavimento. O da venda passa a valer sobre o que sobra
  const [descontosPavimento, setDescontosPavimento] = useState<DescontoDoPavimento[]>(() => (r ? r.descontosPavimento : lerDescontosPorPavimento(inicial?.descontosPavimento)?.pavimentos) ?? []);
  const comPavimento = useMemo(() => repartirPorPavimento({ pavimentos: descontosPavimento, geral: desconto ?? { valor: 0, tipo: "VALOR" } }, itensDoCalculo.servicos, itensDoCalculo.produtos), [descontosPavimento, desconto, itensDoCalculo]);
  const descontos = comPavimento.gravar ? comPavimento.colunas : desconto ? repartirDesconto(desconto, subtotalServicos, subtotalProdutos) : descontoGravado;
  const destinoAtual = useRef<{ pavimento: string | null; ambiente: string | null } | null>(null);
  const pavimentosAtuais = useRef<string[]>([]);
  const noDestino = (l: ItemTabela): ItemTabela => ({ ...l, ...destinoAtual.current });
  const descontosDosPavimentos = useMemo(() => ({ destinoAtual, pavimentosAtuais, lista: descontosPavimento, partes: comPavimento.partes, onChange: (l: DescontoDoPavimento[]) => {
    setDescontosPavimento(l);
    // Registro antigo com um desconto em cada lista: ao usar o do pavimento, os dois viram um só, com a mesma soma
    if (!desconto) setDesconto({ valor: round2(calcularOrcamento({ ...itensDoCalculo, ...descontoGravado }).descontoTotal), tipo: "VALOR" });
  } }), [descontosPavimento, comPavimento, desconto, itensDoCalculo, descontoGravado]);
  // O frete é da venda de produto; já digitado, continua à vista mesmo sem produto na lista
  const comFrete = !embutido && tipo !== "PROPOSTA_CONTRATO" && (frete > 0 || produtos.length > 0 || pecasDerivadas.length > 0);
  const despesasDoTotal = (inicial?.outrasDespesas ?? 0) + (embutido ? Number(inicial?.frete ?? 0) : comFrete ? frete : 0);
  const totais = calcularOrcamento({
    ...itensDoCalculo, ...descontos, issAliquota,
    despesas: despesasDoTotal > 0 ? [{ quantidade: 1, valorUnitario: despesasDoTotal, valorTotal: despesasDoTotal }] : [],
  });

  // Proposta de contrato: o valor mensal que é o total dos itens acompanha a revisão de preço e de desconto. O combinado
  // à mão (outro valor) fica como está, com o atalho "Usar o total dos itens"
  const totalDosItens = round2(totais.totalGeral);
  const totalAnterior = useRef(totalDosItens);
  useEffect(() => {
    const era = totalAnterior.current;
    // Lista vazia a caminho de outro item: a comparação continua sendo com o último total
    if (totalDosItens <= 0 || era === totalDosItens) return;
    totalAnterior.current = totalDosItens;
    if (tipo === "PROPOSTA_CONTRATO" && era > 0) setProposta((p) => (Number(p.valorMensal) === era ? { ...p, valorMensal: totalDosItens.toFixed(2) } : p));
  }, [totalDosItens, tipo]);
  // Proposta nova: o valor mensal já vem com o total dos itens, sem digitar o mesmo número duas vezes
  const mexeuNoValorMensal = useRef(false);
  useEffect(() => {
    if (mode !== "novo" || tipo !== "PROPOSTA_CONTRATO" || totalDosItens <= 0 || mexeuNoValorMensal.current) return;
    setProposta((p) => (p.valorMensal === "" ? { ...p, valorMensal: totalDosItens.toFixed(2) } : p));
  }, [mode, totalDosItens, tipo]);

  // Limite de desconto do perfil: a mesma conta do servidor, só para avisar antes de salvar
  const contaLimite = useMemo(() => (limiteDesconto == null ? null : contaDaTela({
    servicos, produtos, pecas: pecasDerivadas, desconto: totais.descontoTotal, regra: regraMateriais, tabela: tabelaPreco, catalogoServicos, catalogoProdutos,
    combinado: ehRecorrente ? proposta.valorMensal : null,
  })), [limiteDesconto, servicos, produtos, pecasDerivadas, totais.descontoTotal, regraMateriais, tabelaPreco, catalogoServicos, catalogoProdutos, ehRecorrente, proposta.valorMensal]);
  const avisoLimite = contaLimite && <AvisoLimiteDesconto conta={contaLimite} limite={limiteDesconto} vendaAprovada={!!aprovada} />;

  // Nova venda (23/12, como no Conta Azul): situação, data, classificação, vencimentos e observações
  const venda = useVenda({ modo: modoVenda, guardada: r?.venda, inicial, dados: dadosVenda, podeAprovar: podeAprovarNoTipo(modoVenda, { podeVender: podeAprovarVenda, podeContrato: podeCriarContrato, contratoDireto }), retomar: (mode !== "novo" && !criarVenda) || !!copiaDe, aprovada: !!aprovada, criarVenda, soProdutos: soDeProdutos({ servicos: itensDoCalculo.servicos.length, produtos: itensDoCalculo.produtos.length, outrasDespesas: Number(inicial?.outrasDespesas ?? 0) }), total: totais.totalGeral, parcelas, diaFaturamento: destinos.cliente?.diaFaturamento });
  // "Entrada + saldo na entrega" abre a Entrada: o documento do cliente diz o valor e as datas dela, não a frase
  const escolherForma = (t: string) => {
    if (mudarForma(t)) venda.refazerParcelas();
    if (formaPedeEntrada(t) && !venda.entrada) venda.porEntrada();
  };
  // O novo que já nasce com essa forma (cópia ou rascunho de antes da Entrada) também abre com ela
  const nasceuComEntrada = useRef(mode === "novo" && tipo === "COMUM" && formaPedeEntrada(formaPagamento));
  useEffect(() => {
    if (nasceuComEntrada.current && !venda.entrada) venda.porEntrada();
    nasceuComEntrada.current = false;
  }, []); // só ao abrir
  // A recorrente aprovada é o contrato: o formulário dele toma o lugar deste. Em andamento, segue como proposta
  const noContrato = contratoDireto && ehRecorrente && podeCriarContrato && venda.situacao === "APROVADA";
  // O título da aba do navegador acompanha o tipo (o da página nasce no servidor)
  const titulo = noContrato ? "Novo contrato" : criarVenda ? `Nova venda ${inicial?.codigo ?? ""}`.trim() : tituloDoFormulario(mode, modoVenda, inicial?.codigo);
  useEffect(() => {
    if (!embutido && mode === "novo") document.title = document.title.replace(/^(Novo orçamento|Nova venda recorrente|Nova venda|Novo contrato)/, titulo);
  }, [titulo, embutido, mode]);
  // Ao salvar, registra a aprovação (e gera a OS e a cobrança; na recorrente, o contrato). Dentro da OS, nunca
  const aprovaAoSalvar = !embutido && !aprovada && venda.situacao === "APROVADA";
  // A validade é da proposta (o que ainda espera o cliente); a venda fechada não vence
  const temValidade = !!embutido || modoVenda === "ORCAMENTO" || (modoVenda === "RECORRENTE" && !aprovaAoSalvar);
  // Leva B: disponível em estoque (módulo Estoque ligado) e custo/margem (só com "Orçamentos › Ver custo e margem").
  // O servidor decide o que vem (lib/orcamentos/estoque-margem-server): sem a permissão, o custo nem chega aqui.
  // Enviar ao salvar: a API do envio pede "Orçamentos › editar" e o e-mail da empresa ligado (sem ele, o envio abriria o
  // e-mail do usuário, o que não combina com salvar e sair da tela: aí fica o Compartilhar). Dentro da OS não aparece
  // Venda avulsa (prova de 22/12, como no Conta Azul): o envio ao salvar vai DEPOIS de registrar a venda e leva a
  // cobrança da fatura gerada (Financeiro › Contas a receber), não a proposta, que o cliente já aprovou
  const avulsaDireta = aprovaAoSalvar && !ehRecorrente;
  const podeEnviarAoSalvar = !embutido && emailAtivo && (avulsaDireta ? pode("financeiro", "contasReceber") : pode("orcamentos", "editar"));

  // Detalhar itens (Conta Azul): a venda nova começa só com a descrição e o valor (uma linha livre); com item do cadastro
  // ou mais de uma linha, os itens ficam sempre detalhados
  const linhasDigitadas = [...servicos, ...produtos].filter((l) => l.descricao.trim() || l.valorUnitario || l.catalogoId);
  const [querDetalhar, setQuerDetalhar] = useState(r?.querDetalhar ?? (linhasDigitadas.length > 0 || mode !== "novo"));
  const [tipoPedido, setTipoPedido] = useState<TipoItemSimples>(r?.tipoPedido ?? itemInicial ?? "SERVICO");
  const motivoDetalhar = linhasDigitadas.length > 1 || linhasDigitadas.some((l) => l.catalogoId || l.materiais?.length || Number(l.quantidade) !== 1)
    ? "Com item do cadastro ou mais de um item, a venda fica detalhada." : null;
  const detalhar = querDetalhar || !!motivoDetalhar;
  const simples = ehAvulsa && !detalhar;
  const linhaSimples = linhasDigitadas[0] ?? null;
  const tipoSimples: TipoItemSimples = !linhaSimples ? tipoPedido : produtos.some((p) => p.id === linhaSimples.id) ? "PRODUTO" : "SERVICO";
  const mudarSimples = (patch: { descricao?: string; valorUnitario?: number }, doTipo = tipoSimples) => {
    const linha: ItemTabela = { ...(linhaSimples ?? { id: novoId(), catalogoId: null, descricao: "", quantidade: 1, valorUnitario: 0 }), valorTotal: null, ...patch };
    setServicos(doTipo === "SERVICO" ? [linha] : []);
    setProdutos(doTipo === "PRODUTO" ? [linha] : []);
  };
  const alternarDetalhar = (v: boolean) => {
    // A linha em branco da venda simples não vira item vazio na tabela
    if (!linhasDigitadas.length) { setServicos([]); setProdutos([]); }
    setQuerDetalhar(v);
  };

  // Serviço do catálogo com composição (E3.2): materializa os materiais/peças com os preços deste cliente
  // Sem sinal (24/12): os materiais do kit entram quando ele volta, e o salvar espera por eles (os metros a mais têm preço)
  const semMateriais = useRef(new Map<string, [ItemTabela, CatalogoItem]>());
  const materiaisACaminho = useRef<Promise<void> | null>(null);
  function trazerMateriais() {
    const faltam = [...semMateriais.current.values()].filter(([i]) => servicos.some((s) => s.id === i.id));
    semMateriais.current.clear();
    if (faltam.length) materiaisACaminho.current = Promise.all(faltam.map(([i, c]) => materializarServico(i, c))).then(() => { materiaisACaminho.current = null; });
    return materiaisACaminho.current;
  }
  useEffect(() => { window.addEventListener("online", trazerMateriais); return () => window.removeEventListener("online", trazerMateriais); });
  async function materializarServico(item: ItemTabela, c: CatalogoItem) {
    if (!c.temMateriais) return;
    if (navigator.onLine === false) { semMateriais.current.set(item.id, [item, c]); toast("Sem conexão: os materiais do serviço entram quando o sinal voltar.", "info"); return; }
    try {
      const res = await fetch(`/api/orcamentos/materiais-padrao?servicoId=${encodeURIComponent(c.id)}${clienteId ? `&clienteId=${encodeURIComponent(clienteId)}` : ""}`, { cache: "no-store" });
      const d = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(d?.materiais)) { toast(d?.erro ?? "Não foi possível carregar os materiais do serviço. Tente de novo.", "erro"); return; }
      const materiais = d.materiais.map((m: any, i: number) => ({ ...m, id: `${item.id}:m${i}` }));
      // Vistoria: os metros medidos valem no lugar do comprimento do kit (os materiais já entram recalculados)
      const medidos = d.metros ? item.metrosMedidos ?? null : null;
      // Parte 3: o kit com comprimento traz os metros de linha (padrão = o comprimento do kit)
      const metros = d.metros ? { metrosLinha: medidos ?? d.metros.metrosPadrao, metrosPadrao: d.metros.metrosPadrao, valorMetroAdicional: d.metros.valorMetroAdicional } : { metrosLinha: null, metrosPadrao: null, valorMetroAdicional: null };
      setServicos((prev) => prev.map((s) => (s.id === item.id ? { ...s, materiais: materiaisDaLinha<any>(materiais, { ...s, ...metros }), ...metros } : s)));
    } catch { semMateriais.current.set(item.id, [item, c]); toast("Sem conexão: os materiais do serviço não foram carregados. Tente de novo.", "erro"); }
  }
  // R5: o serviço sugerido pela OS que tem composição traz os materiais dele, como quando é escolhido na busca (uma vez)
  const materializouSugeridos = useRef(!!r);
  useEffect(() => {
    if (materializouSugeridos.current) return;
    materializouSugeridos.current = true;
    for (const s of servicos) {
      const c = (s.sugeridaDaOs || s.daLista) && s.catalogoId ? catalogoServicos.find((x) => x.id === s.catalogoId) : undefined;
      if (c) void materializarServico(s, c);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // O que ainda não foi salvo fica no aparelho até salvar ou sair da tela
  const esquecerRascunho = useGuardarRascunho<DadosDoRascunho>({
    chave: guardado.chave, versao: inicial?.versao ?? null, recuperado: !!r,
    dados: {
      modoVenda, tipo, parcelas, enviarAoSalvar, proposta, nome, escolhaCliente, nomeEscolhido, descricao, prazoExecucao, formaPagamento, observacao,
      garantiaServico, garantiaPecas, naoIncluso, normas, unidadeId, contatoClienteId, validadeEm, frete, issAliquota, atualizarIss, servicos, produtos,
      ordensIds, motivoPrecoTabela, desconto, descontosPavimento, querDetalhar, tipoPedido, venda: venda.paraGuardar,
    },
  });

  // Começar por um modelo: os itens entram como itens novos, com o preço do cadastro e a tabela do cliente; cliente, nome e
  // pagamento ficam como estão. Os preços de venda dos materiais seguem o cliente escolhido depois, menos o digitado à mão
  const [modelo, setModelo] = useState<Pick<ModeloNoFormulario, "nome" | "materiaisFora"> | null>(null);
  const materiaisDoModelo = useRef<{ clienteId: string; precos: Record<string, number> } | null>(null);
  async function usarModelo(id: string) {
    if (linhasDigitadas.length && !(await confirmar({ titulo: "Trocar os itens?", mensagem: "Os itens e as condições desta tela serão trocados pelos do modelo.", confirmarTexto: "Trocar" }))) return;
    try {
      const res = await fetch(`/api/orcamentos/modelos/${encodeURIComponent(id)}/usar${clienteId ? `?clienteId=${encodeURIComponent(clienteId)}` : ""}`, { cache: "no-store" });
      const m = await res.json().catch(() => null) as (ModeloNoFormulario & { erro?: string }) | null;
      if (!res.ok || !m) { toast(m?.erro ?? SEM_MODELO, "erro"); return; }
      const novas = (l: ModeloNoFormulario["servicos"]): ItemTabela[] => marcarItensDaTabela(l.map((x): ItemTabela => {
        const linha = novoId();
        return { ...x, id: linha, ...(x.materiais && { materiais: x.materiais.map((mt, i) => ({ ...mt, id: `${linha}:m${i}` })) }) };
      }), tabelaPreco?.itens, podeAlterarPrecoTabela);
      materiaisDoModelo.current = { clienteId, precos: Object.fromEntries(m.servicos.flatMap((s) => (s.materiais ?? []).flatMap((x) => (x.produtoId ? [[x.produtoId, x.valorVendaUnit]] : [])))) };
      setServicos(novas(m.servicos)); setProdutos(novas(m.produtos));
      setPrazoExecucao(m.prazoExecucao ?? ""); setGarantiaServico(m.garantiaServico ?? ""); setGarantiaPecas(m.garantiaPecas ?? "");
      setNaoIncluso(m.naoIncluso ?? ""); setNormas(m.normas); setQuerDetalhar(true); setModelo(m);
    } catch { toast(SEM_MODELO, "erro"); }
  }
  const abriuModelo = useRef(!!r);
  useEffect(() => {
    if (!modeloInicial || abriuModelo.current) return;
    abriuModelo.current = true;
    void usarModelo(modeloInicial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const m = materiaisDoModelo.current, ids = m && Object.keys(m.precos);
    if (!m || m.clienteId === clienteId || !ids?.length) return;
    let vale = true;
    fetch(`/api/orcamentos/materiais-padrao?precos=${ids.join(",")}${clienteId ? `&clienteId=${encodeURIComponent(clienteId)}` : ""}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null)).then((d: { precos?: Record<string, number> } | null) => {
        if (!vale || !d?.precos) return;
        const novos = d.precos, antes = m.precos;
        setServicos((prev) => prev.map((s) => (s.materiais?.some((x) => x.produtoId && novos[x.produtoId] !== undefined && x.valorVendaUnit === antes[x.produtoId])
          ? { ...s, materiais: s.materiais.map((x) => (x.produtoId && novos[x.produtoId] !== undefined && x.valorVendaUnit === antes[x.produtoId] ? { ...x, valorVendaUnit: novos[x.produtoId] } : x)) } : s)));
        materiaisDoModelo.current = { clienteId, precos: { ...antes, ...novos } };
      }).catch(() => undefined);
    return () => { vale = false; };
  }, [clienteId]);
  const semPrecoNoModelo = modelo ? linhasDigitadas.filter((l) => !(Number(l.valorUnitario) > 0)).length : 0;

  // Medir ambiente (24/12): o aparelho, a instalação com os metros medidos e a tubulação entram como linhas comuns
  const [fotosMedidas, setFotosMedidas] = useState<FotoDoAmbiente[]>([]);
  function adicionarAmbiente({ aparelho, instalacao, tubulacao, medida }: AmbienteMedido, pavimento: string | null) {
    // Com pavimento, o ambiente medido é o grupo das linhas dele, com subtotal: o nome não se repete em cada uma
    const grupo = pavimento ? { pavimento, ambiente: medida.ambiente } : pavimentosAtuais.current.length ? { pavimento: null, ambiente: null } : null;
    const nome = pavimento ? null : medida.ambiente;
    const linha = (c: CatalogoItem, quantidade: number, observacao: string | null): ItemTabela => {
      const padrao = c.valorPadrao == null ? 0 : Number(c.valorPadrao);
      const l: ItemTabela = { id: novoId(), catalogoId: c.id, descricao: descricaoDoCatalogo(c.nome, c.descricao), quantidade, valorUnitario: padrao, valorPadraoCadastro: padrao, observacao };
      const t = tabelaPreco?.itens[c.id];
      return { ...(t ? aplicarTabelaAoItem(l, t, podeAlterarPrecoTabela) : l), ...grupo };
    };
    const texto = textoDaMedida(medida);
    const semVazias = (l: ItemTabela[]) => l.filter((x) => x.descricao.trim() || x.valorUnitario || x.catalogoId);
    if (instalacao) {
      const l = { ...linha(instalacao, medida.aparelhos, texto), metrosMedidos: medida.metros };
      setServicos((prev) => [...semVazias(prev), l]);
      void materializarServico(l, instalacao);
    }
    const novos = [
      ...(aparelho ? [linha(aparelho, medida.aparelhos, instalacao ? nome : texto)] : []),
      ...(tubulacao ? [linha(tubulacao.item, tubulacao.metros, nome)] : []),
    ];
    if (novos.length) setProdutos((prev) => [...semVazias(prev), ...novos]);
  }
  const doCliente = (l: CatalogoItem[]) => l.filter((c) => itemDisponivelParaCliente(c, tabelaDoClienteId));

  // Prévia do nome automático: tipo da OS, equipamento, cliente/unidade ou os itens
  const clienteSel = clientes.find((c) => c.id === clienteId) ?? (nomeEscolhido ? { nome: nomeEscolhido, nomeFantasia: null } : undefined);
  const nomeDoCliente = clienteSel ? (clienteSel.nomeFantasia || clienteSel.nome) : null;
  const clienteDoNome = useRef(nomeDoCliente);
  useEffect(() => {
    if (!nomeDoCliente || nomeDoCliente === clienteDoNome.current) return;
    const antes = clienteDoNome.current;
    clienteDoNome.current = nomeDoCliente;
    setNome((n) => nomeComOutroCliente(n, antes, nomeDoCliente));
  }, [nomeDoCliente]);
  const nomeAuto = nomeAutomaticoOrcamento({
    ...contextoNome,
    cliente: nomeDoCliente,
    itens: itensParaNome([...servicos, ...produtos]),
  });

  const osDaIa = embutido?.osId ?? (ordensIds.length === 1 ? ordensIds[0] : null);
  async function gerarDescricaoIa() {
    if (!iaDisponivel || gerandoIa) return;
    const itens = (lista: ItemTabela[]) => lista.filter((i) => i.descricao.trim()).map((i) => ({ descricao: i.descricao.trim(), observacao: i.observacao ?? null }));
    setGerandoIa(true);
    try {
      const res = await fetch("/api/orcamentos/descricao-ia", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ osId: osDaIa, nome: nome.trim() || null, servicos: itens(servicos), produtos: itens(produtos) }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.descricao) { toast(d.erro ?? "Não foi possível gerar a descrição. Tente de novo.", "erro"); return; }
      if (!descricao.trim()) {
        setDescricao(d.descricao);
        setSugestaoIa(null);
        toast("Descrição gerada pela IA — revise antes de salvar.");
      } else {
        // Já havia texto: mostra a sugestão ao lado; só troca se o usuário pedir
        setSugestaoIa(d.descricao);
      }
    } catch {
      toast("Sem conexão: a descrição não foi gerada. Tente de novo.", "erro");
    } finally {
      setGerandoIa(false);
    }
  }
  async function usarSugestaoIa() {
    if (!sugestaoIa) return;
    const ok = await confirmar({ titulo: "Substituir a descrição?", mensagem: "O texto atual da descrição será trocado pelo texto sugerido pela IA.", confirmarTexto: "Substituir" });
    if (!ok) return;
    setDescricao(sugestaoIa);
    setSugestaoIa(null);
  }

  const osPreCarregadas = useMemo<OsItem[]>(() => {
    const lista: OsItem[] = inicial?.osPreCarregadas ?? [];
    if (osInicial && !lista.find((o) => o.id === osInicial.id)) {
      return [...lista, osInicial];
    }
    return lista;
  }, [inicial?.osPreCarregadas, osInicial]);

  // O que vem depois de salvar: abrir o registro (padrão), a emissão da nota, a impressão ou outra venda em branco
  const depois = useRef<DepoisDeSalvar>(null);
  // Sem sinal: o salvar espera e sai quando ele volta
  const esperaSinal = useSalvarComSinal(idForm, depois);
  const [salvarDepois, setSalvarDepois] = useState<{ seguinte: typeof depois.current } | null>(null);
  useEffect(() => {
    if (!salvarDepois || !idForm) return;
    depois.current = salvarDepois.seguinte;
    (document.getElementById(idForm) as HTMLFormElement | null)?.requestSubmit();
  }, [salvarDepois, idForm]);
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const { current: seguinte } = depois;
    depois.current = null;
    const emitir = seguinte === "emitir";

    // Tudo o que falta de uma vez, cada um no campo dele; o primeiro recebe o foco
    const faltando: ErrosDeCampo = {};
    if (!escolhaCliente) faltando.clienteId = "Selecione um cliente.";
    if (simples) {
      if (!linhaSimples?.descricao.trim()) faltando.itemDescricao = "Informe a descrição.";
      if (!(Number(linhaSimples?.valorUnitario) > 0)) faltando.itemValor = "Informe o valor.";
    } else if (servicos.length === 0 && produtos.length === 0) faltando.servicos = "Adicione ao menos um serviço ou produto.";
    // Linha com valor ou observação e sem descrição: ela não ia para o servidor, e o valor sumia sem aviso
    if (!simples) {
      const semNome = (l: ItemTabela) => !l.descricao.trim() && !l.derivada && (Number(l.valorUnitario) > 0 || Number(l.valorTotal) > 0 || !!l.observacao?.trim());
      servicos.forEach((s, i) => { if (semNome(s)) faltando[`servicos.${i}.descricao`] = "Informe a descrição."; });
      produtos.forEach((p, i) => { if (semNome(p)) faltando[`produtos.${i}.descricao`] = "Informe a descrição."; });
    }
    // Linha com descrição e sem quantidade: o servidor recusaria sem dizer qual
    servicos.forEach((s, i) => { if (s.descricao.trim() && !(Number(s.quantidade) > 0)) faltando[`servicos.${i}.quantidade`] = "Quantidade maior que zero."; });
    produtos.forEach((p, i) => { if (p.descricao.trim() && !p.derivada && !(Number(p.quantidade) > 0)) faltando[`produtos.${i}.quantidade`] = "Quantidade maior que zero."; });
    if (tipo === "PROPOSTA_CONTRATO" && (!proposta.valorMensal || Number(proposta.valorMensal) <= 0)) {
      faltando.valorMensal = "Informe o valor mensal do contrato proposto.";
    }
    if (ehAvulsa && !venda.dataVenda) faltando.dataVenda = "Informe a data da venda.";
    if (!embutido && !ehRecorrente && !venda.dataVenda && !ehAvulsa) faltando.dataOrcamento = "Informe a data do orçamento.";
    if (!ehRecorrente && venda.motivoPlano) faltando.parcelasPlano = venda.motivoPlano;
    if (venda.motivoEntrada) faltando[venda.motivoEntrada === SEM_DATA_DA_ENTRADA ? "dataEntrada" : "entrada"] = venda.motivoEntrada;
    if (pedirMotivo && motivoPrecoTabela.trim().length < MOTIVO_MIN) {
      faltando.motivoPrecoTabela = "Informe o motivo da alteração do preço de tabela.";
    }
    if (!erros.validar(faltando)) return;
    // Com pavimento, cada linha leva a posição que tem na tela (serviços e produtos juntos)
    const naTela = linhasNaTela(servicos.filter((s) => s.descricao.trim()), produtos.filter((p) => p.descricao.trim() && !p.derivada));
    const posicoes = temGrupos(naTela) ? new Map(naTela.map((l, i) => [l.id, i])) : null;
    const limpar = (it: ItemTabela) => ({
      catalogoId: it.catalogoId ?? null,
      descricao: it.descricao.trim(),
      quantidade: Number(it.quantidade) || 0,
      valorUnitario: Number(it.valorUnitario) || 0,
      // O total que vale para a linha (o digitado manda; o servidor confere com unitário × qtd)
      valorTotal: totalDoItem(it),
      observacao: it.observacao?.trim() || null,
      equipamentoIds: idsDeEquipamento(it.equipamentoIds),
      ...(posicoes && { ...grupoDaLinha(it), ordem: posicoes.get(it.id) }),
    });
    // E3.3: o serviço leva o snapshot dos materiais (unitário = base; o servidor recalcula o total = base + ajuste, ou o manual)
    const servPayload = servicos.filter((s) => s.descricao.trim()).map((s) => ({
      ...limpar(s),
      ...(s.materiais?.length ? {
        valorTotal: valorDaLinha(s, regraMateriais).valorTotal, valorManual: !!s.valorManual,
        materiais: s.materiais.map((m) => ({
          produtoId: m.produtoId ?? null, descricao: m.descricao, unidade: m.unidade, comportamento: m.comportamento, quantidade: m.quantidade,
          quantidadePadrao: m.quantidadePadrao, valorVendaUnit: m.valorVendaUnit, custoUnit: m.custoUnit ?? null, origem: m.origem, kitNome: m.kitNome ?? null,
          ...(m.quantidadePorUnidade != null && { quantidadePorUnidade: m.quantidadePorUnidade }),
          // Parte 3: o item que acompanha os metros (o servidor refaz o padrão dele pelos metros)
          ...(m.escalaComprimento && { escalaComprimento: true, arredondaCima: !!m.arredondaCima, quantidadePorMetro: m.quantidadePorMetro ?? null, alteradoMao: !!m.alteradoMao }),
        })),
        // Parte 3: os metros de linha (só com o kit que tem comprimento)
        ...(s.metrosPadrao != null && { metrosLinha: s.metrosLinha ?? s.metrosPadrao, metrosPadrao: s.metrosPadrao, valorMetroAdicional: s.valorMetroAdicional ?? 0 }),
      } : {}),
    }));
    // As peças derivadas NÃO vão como produto: o servidor as recompõe dos materiais
    const prodPayload = produtos.filter((p) => p.descricao.trim() && !p.derivada).map(limpar);
    // As linhas em branco não vão: o erro do servidor em "servicos.N.x" volta para a linha N da TELA
    const linhaDaTela = {
      servicos: servicos.flatMap((s, i) => (s.descricao.trim() ? [i] : [])),
      produtos: produtos.flatMap((p, i) => (p.descricao.trim() && !p.derivada ? [i] : [])),
    };

    const payload: Record<string, any> = {
      motivoPrecoTabela: pedirMotivo ? motivoPrecoTabela.trim() : null,
      // Em branco = o servidor compõe o nome automático (a mesma regra da prévia)
      nome: nome.trim() || null,
      prazoExecucao: prazoExecucao.trim() || null,
      formaPagamento: formaPagamento.trim() || null,
      parcelas: tipo === "COMUM" && parcelas > 1 ? parcelas : null,
      garantiaServico: garantiaServico.trim() || null,
      garantiaPecas: garantiaPecas.trim() || null,
      naoIncluso: naoIncluso.trim() || null,
      normas,
      unidadeId: unidadeId || null,
      contatoClienteId: contatoClienteId || null,
      // Responsável técnico (nome/CREA no documento) e ART — nos dois tipos
      responsavelTecnicoId: proposta.responsavelTecnicoId || null,
      artNumero: proposta.artNumero?.trim() || null,
      artId: proposta.artId || null,
      clienteId: escolhaCliente,
      tipo,
      descricao: descricao?.trim() || null,
      observacao: observacao?.trim() || null,
      // A validade é da proposta: a venda não vence
      validadeEm: (!temValidade ? null : validadeEm) || null,
      ...(embutido ? { parcelasPlano: venda.plano.length ? venda.plano : null } : corpoDaVenda(venda, modoVenda)),
      ...(mode === "novo" && !embutido && venda.vendedorId && venda.vendedorId !== dadosVenda?.vendedorId ? { vendedorId: venda.vendedorId } : {}),
      ...descontos,
      ...(comPavimento.gravar && { descontosPavimento: comPavimento.gravar }),
      ...(embutido || tipo === "PROPOSTA_CONTRATO" ? {} : { frete: comFrete ? frete : 0 }),
      atualizarIss,
      servicos: servPayload,
      produtos: prodPayload,
      // Embutido na OS: a OS de origem vai sempre (desmarcar na lista não a tira). R5: o orçamento que NASCE da OS
      // (a vistoria) a leva como origem, fora da lista de OS do orçamento ("Gerar OS" no aprovado cria a de execução)
      ordensServicoIds: embutido && !osOrigem && !ordensIds.includes(embutido.osId) ? [...ordensIds, embutido.osId] : ordensIds,
      ...(mode === "novo" && osOrigem ? { osOrigemId: osOrigem.id } : {}),
      // Atendimento WhatsApp (PR 4): o servidor liga à conversa (só com o mesmo cliente)
      ...(mode === "novo" && conversaWhatsapp ? { conversaWhatsappId: conversaWhatsapp.id } : {}),
      // A34: as ocorrências escolhidas no painel ficam ligadas ao orçamento
      ...(mode === "novo" && ocorrencias?.ids.length ? { ocorrenciaIds: ocorrencias.ids } : {}),
      // Retorno programado: o servidor marca o retorno como Confirmado (só do mesmo cliente)
      ...(mode === "novo" && retornoProgramado ? { retornoId: retornoProgramado.id } : {}),
      // Clone: a trilha do orçamento novo e a do original registram a cópia
      ...(mode === "novo" && copiaDe ? { copiaDeId: copiaDe.id } : {}),
      ...(mode === "editar" && inicial?.versao ? { versao: inicial.versao } : {}),
      ...(reabre ? { reabrir: true } : {}),
    };

    if (tipo === "PROPOSTA_CONTRATO") {
      Object.assign(payload, {
        valorMensal: proposta.valorMensal || null,
        frequenciaContrato: proposta.frequenciaContrato || null,
        intervaloContrato: proposta.intervaloContrato,
        intervaloVisitas: proposta.intervaloVisitas,
        diaExecucao: proposta.diaExecucao || null,
        dataInicioContrato: proposta.dataInicioContrato || null,
        vigenciaMeses: proposta.vigenciaMeses || null,
        condicaoPagamento: proposta.condicaoPagamento?.trim() || null,
        diaFaturamento: proposta.diaFaturamento || null,
        diaVencimentoContrato: proposta.diaVencimentoContrato || null,
        perfilFaturamento: proposta.perfilFaturamento || null,
        exigePcAntesNf: proposta.exigePcAntesNf,
        responsavelTecnicoId: proposta.responsavelTecnicoId || null,
        artNumero: proposta.artNumero?.trim() || null,
        artId: proposta.artId || null,
        termoReferencia: proposta.termoReferencia || null,
        visitasPorPeriodo: proposta.visitasPorPeriodo || null,
        equipamentosCobertos: proposta.equipamentosCobertos,
        prazoEmergencial: proposta.prazoEmergencial || null,
        prazoNormal: proposta.prazoNormal || null,
        horarioAtendimento: proposta.horarioAtendimento?.trim() || null,
      });
    }

    if (esperaSinal.esperar(seguinte)) return;
    const materiais = trazerMateriais();
    if (materiais) { await materiais; if (!semMateriais.current.size) setSalvarDepois({ seguinte }); return; }
    if (!comecar()) return;
    let aoImprimir: string | null = null;
    /** Para onde ir: a impressão, outra em branco ou o registro. Com aviso do que faltou, sempre o registro */
    const seguir = (registro: string, comAviso = false) => {
      vaiSair();
      if (!comAviso && aoImprimir) return void window.location.replace(aoImprimir);
      if (!comAviso && seguinte === "outra") return void window.location.replace(modoVenda === "ORCAMENTO" ? "/orcamentos/novo" : `/orcamentos/novo?venda=${ehAvulsa ? "avulsa" : "recorrente"}`);
      abrirFichaCriada(registro, { substituir: true });
    };
    try {
      const url = mode === "novo" ? "/api/orcamentos" : `/api/orcamentos/${inicial!.id}`;
      const method = mode === "novo" ? "POST" : "PUT";
      const res = await gravarConferindoMudanca(url, payload, method);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const e = lerErroDaApi(err, "Não foi possível salvar. Tente de novo.");
        const campos: ErrosDeCampo = {};
        for (const [k, v] of Object.entries(e.campos)) {
          const m = /^(servicos|produtos)\.(\d+)\.(.+)$/.exec(k);
          const i = m ? linhaDaTela[m[1] as "servicos" | "produtos"][Number(m[2])] : undefined;
          campos[m && i !== undefined ? `${m[1]}.${i}.${m[3]}` : k] = v;
        }
        erros.erroDaApi({ erro: e.geral ?? "", campos }, "Não foi possível salvar. Tente de novo.");
        if (err.precoTabela && res.status === 400) setServidorPediuMotivo(true);
        return;
      }
      const saved = await res.json();
      esquecerRascunho();
      // As linhas da lista dos documentos que ficaram no orçamento salvo viram "levadas" (a falha não desfaz o salvar)
      const levadas = [...servicos, ...produtos].flatMap((l) => (l.daLista && l.descricao.trim() ? [l.daLista.iaItemId] : []));
      if (levadas.length && saved?.id) {
        await fetch(`/api/orcamentos/${saved.id}/ia/itens/levar`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: levadas }),
        }).catch(() => null);
      }
      // As fotos das medidas, antes do envio (depois de enviado, os anexos não mudam); a que falhar é avisada
      const semFoto = saved?.id && fotosMedidas.length ? await enviarFotosDasMedidas(saved.id, fotosMedidas) : 0;
      const avisoFotos = semFoto ? `Orçamento salvo, mas ${semFoto === 1 ? "1 foto não foi enviada" : `${semFoto} fotos não foram enviadas`}. Envie de novo em Anexos.${podeEnviarAoSalvar && enviarAoSalvar ? " O e-mail ao cliente não saiu." : ""}` : "";
      if (avisoFotos) guardarAvisoDoEnvio(saved.id, { tipo: "erro", msg: avisoFotos });
      // Desconto acima do limite: salvou e espera aprovação. Não envia, não imprime e não registra a venda
      if (saved?.id && saved.descontoAprovacao && travaDoDesconto(saved)) {
        const msg = `${avisoFotos || "Salvo."} ${travaDoDesconto(saved)}`;
        if (embutido) { toast(msg, avisoFotos ? "erro" : "info"); embutido.onSalvo(saved); return; }
        guardarAvisoDoEnvio(saved.id, { tipo: avisoFotos ? "erro" : "info", msg });
        seguir(`/orcamentos/${saved.id}`, true);
        return;
      }
      // "Enviar por e-mail ao salvar": o mesmo envio do Compartilhar (o servidor confere a permissão, marca Enviado e
      // registra na linha do tempo). Falhar no envio não desfaz o salvar: o aviso diz o que houve na tela do orçamento
      if (!semFoto && podeEnviarAoSalvar && enviarAoSalvar && saved?.id && !avulsaDireta) {
        try {
          const { ok, dados } = await pedirEnvio(saved.id, "EMAIL");
          const saiu = ok && !!dados.emailEnviado;
          const motivo = ok ? dados.erroEmail ?? resultadoEmail({ ...dados, mailtoUrl: null }).msg : dados.erro ?? "Não foi possível enviar o e-mail. Tente de novo.";
          guardarAvisoDoEnvio(saved.id, saiu ? { tipo: "sucesso", msg: resultadoEmail(dados).msg } : { tipo: "erro", msg: `Orçamento salvo, mas não enviado: ${motivo}${dados.mailtoUrl ? " Use Compartilhar." : ""}` });
        } catch {
          guardarAvisoDoEnvio(saved.id, { tipo: "erro", msg: "Orçamento salvo, mas não enviado: erro de conexão. Use Compartilhar." });
        }
      }
      if (embutido) { embutido.onSalvo(saved); return; }
      if (seguinte === "imprimir" && saved?.tokenPublico) aoImprimir = `/orcamento/${saved.tokenPublico}/imprimir`;
      const aoAbrir = emitir ? `?aba=cobranca&emitir=${servPayload.length ? "nfse" : "nfe"}` : "";
      // Venda aprovada: o servidor já refez a OS e a cobrança; o aviso diz o que ficou para a pessoa conferir
      if (aprovada) {
        if (saved?.vendaEditada?.aviso) guardarAvisoDoEnvio(saved.id, { tipo: "erro", msg: saved.vendaEditada.aviso });
        seguir(`/orcamentos/${saved.id}${aoAbrir}`, !!saved?.vendaEditada?.aviso);
        return;
      }
      // Venda avulsa / venda recorrente direta: o salvar registra a aprovação (o mesmo "Cliente aprovou" da tela do
      // orçamento, que gera a OS e a conta a receber) e, na recorrente, cria o contrato em Contratos. Falhar aqui não
      // desfaz o salvar: o orçamento abre com o aviso do que faltou.
      if (aprovaAoSalvar && saved?.id) {
        const destino = await registrarVendaDireta(saved.id, modoVenda, clienteSel ? (clienteSel.nomeFantasia || clienteSel.nome) : "Cliente");
        if (destino.aviso) guardarAvisoDoEnvio(saved.id, { tipo: "erro", msg: destino.aviso });
        else if (avulsaDireta && podeEnviarAoSalvar && enviarAoSalvar) guardarAvisoDoEnvio(saved.id, await enviarCobrancaDaVenda(destino.faturaId));
        const ir = destino.contratoId ? `/contratos/${destino.contratoId}` : `/orcamentos/${saved.id}${destino.aviso ? "" : aoAbrir}`;
        seguir(ir, !!destino.aviso);
        return;
      }
      // replace: o formulário sai do histórico, e o X/Esc do orçamento salvo não volta para ele (CO-01)
      // Carregada de novo, a ficha abre sobre a lista; pelo router, o Editar ficava parado atrás dela
      seguir(`/orcamentos/${saved.id}`);
    } catch {
      erros.definirGeral("Sem conexão. Tente de novo.");
      erros.focar();
    } finally {
      terminar();
    }
  }

  const blocoTotais = (
    <TotaisBloco
      totais={totais}
      rotuloTotal={ehAvulsa || ehRecorrente ? "Total da venda" : "Total do orçamento"}
      desconto={desconto}
      onDesconto={setDesconto}
      aviso={contaLimite?.combinado ? null : avisoLimite}
      descontoPavimentos={round2(comPavimento.partes.reduce((s, p) => s + p.valor, 0))}
      frete={comFrete ? { valor: frete, onChange: setFrete } : undefined}
      issAliquotaEmpresa={mode === "editar" && (destinosLidos || !clienteId) ? issHoje.aliquota : undefined}
      onUsarIssEmpresa={() => { setIssAliquota(issHoje.aliquota); setAtualizarIss(true); }}
      // Onde o ISS é devido HOJE: só quando é a alíquota do orçamento (congelada diferente = o aviso "pela regra de hoje")
      issFrase={issAliquota === issHoje.aliquota ? issHoje.frase : null}
      margem={verCusto && situacao ? (
        <ResumoCustoMargem resumo={resumoMargem(totais.totalGeral - totais.valorIss - (comFrete ? frete : 0), custosDoOrcamento({ produtos, servicos }, (id) => situacao.produtos[id]?.custo))} />
      ) : undefined}
    />
  );
  const blocoOs = (
    <OsVinculadas
      clienteId={clienteId || null} semCadastroCliente={!clienteId && !!escolhaCliente}
      selecionadas={ordensIds}
      onChange={setOrdensIds}
      osPreCarregadas={osPreCarregadas}
    />
  );
  // Em tela cheia, como no Conta Azul (components/ui/tela-cheia.tsx): o título na barra; o X, o Cancelar e o Esc voltam
  // para onde a pessoa estava (sem origem, para a lista ou para o orçamento); o rodapé fixo leva o envio por e-mail, o
  // Cancelar e o Criar. Embutido na OS, fica como era (o formulário dentro da ficha)
  // Como no Conta Azul: a venda aprovada pode ser salva já abrindo a emissão da nota
  const podeEmitirNota = !embutido && !ehRecorrente && venda.situacao === "APROVADA" && podeAprovarVenda && (pode("financeiro", "fiscal") || pode("financeiro", "emitirNfe"));
  const botoesSalvar = (
    <SalvarDividido idForm={idForm} salvando={salvando} depois={depois} emitir={podeEmitirNota} opcoes={!embutido} outra={mode === "novo" && !copiaDe}
      rotuloOutra={modoVenda === "ORCAMENTO" ? "Salvar e criar outro orçamento" : "Salvar e criar outra venda"} />
  );
  const enviarPorEmail = !embutido && (
    <label className={cn("flex items-center gap-2 text-sm", podeEnviarAoSalvar ? "text-ink cursor-pointer" : "text-ink-muted cursor-not-allowed")}
      title={podeEnviarAoSalvar ? undefined : avulsaDireta ? motivoSemCobrarAoSalvar(emailAtivo, pode("financeiro", "contasReceber")) : motivoSemEnviarAoSalvar(emailAtivo, pode("orcamentos", "editar"))}
      data-enviar-ao-salvar-rotulo>
      <input type="checkbox" className="h-4 w-4 accent-primary-600" checked={podeEnviarAoSalvar && enviarAoSalvar}
        disabled={!podeEnviarAoSalvar} onChange={(e) => setEnviarAoSalvar(e.target.checked)} data-enviar-ao-salvar />
      {avulsaDireta ? ROTULO_COBRAR_AO_SALVAR : "Enviar ao cliente por e-mail ao salvar"}
    </label>
  );
  // Condições do documento: no orçamento, um cartão; na venda avulsa, recolhidas (o pagamento tem o bloco dele)
  const condicoes = (
    <div className="space-y-6" data-condicoes-comerciais>
      <FormSection title="Condições comerciais" dica="Exibidas no bloco “Condições” do documento do cliente. Campos em branco não são exibidos.">
        <FormGrid cols={2}>
          <FormField label="Garantia dos serviços">
            <Input value={garantiaServico} onChange={(e) => setGarantiaServico(e.target.value)} list="sugestoes-garantia-servico" maxLength={200} placeholder="Ex.: 90 dias" data-garantia-servico />
          </FormField>
          <FormField label="Garantia das peças">
            <Input value={garantiaPecas} onChange={(e) => setGarantiaPecas(e.target.value)} list="sugestoes-garantia-pecas" maxLength={200} placeholder="Ex.: Conforme garantia do fabricante" data-garantia-pecas />
          </FormField>
        </FormGrid>
        <datalist id="sugestoes-garantia-servico">{GARANTIAS_SERVICO_SUGERIDAS.map((v) => <option key={v} value={v} />)}</datalist>
        <datalist id="sugestoes-garantia-pecas">{GARANTIAS_PECAS_SUGERIDAS.map((v) => <option key={v} value={v} />)}</datalist>
        <FormField label="Não incluso" dica="Uma exclusão por linha, exibida no documento como “Não incluso”.">
          <NaoInclusoCampo id="nao-incluso-orcamento" valor={naoIncluso} onChange={setNaoIncluso} />
        </FormField>
      </FormSection>

      <FormSection title="Responsável técnico e normas">
        <FormGrid cols={2}>
          <FormField label="Responsável técnico" dica="O orçamento novo já vem com o principal, e nome, formação e registro saem no documento. Em branco, o bloco não aparece.">
            <Select value={proposta.responsavelTecnicoId} onChange={(e) => patchProposta({ responsavelTecnicoId: e.target.value })} placeholder="Sem responsável técnico" data-rt-orcamento>
              {tecnicos.map((t) => <option key={t.id} value={t.id}>{rotuloRt(t)}</option>)}
            </Select>
          </FormField>
          <FormField label="ART" dica={`Do cadastro de ARTs do cliente. Em branco, o documento exibe “${NOTA_ART_APOS_APROVACAO}”.`}>
            <div data-art-orcamento>
              <CampoArt clienteId={clienteId || null} artId={proposta.artId || null} numeroLegado={proposta.artNumero}
                onChange={(id, numero) => patchProposta({ artId: id ?? "", artNumero: numero ?? "" })} />
            </div>
          </FormField>
        </FormGrid>
        <FormField label="Normas atendidas" dica="Marque apenas as normas aplicáveis. Sem nenhuma marcada, o bloco não é exibido.">
          <NormasCampo valor={normas} onChange={setNormas} />
        </FormField>
      </FormSection>
    </div>
  );
  // Logo depois da descrição, como a previsão de entrega do Conta Azul
  const campoPrazo = (
    <FormField label="Prazo de execução dos serviços" curto={false} dica="Sai no bloco “Condições” do documento do cliente.">
      <Input value={prazoExecucao} onChange={(e) => setPrazoExecucao(e.target.value)} list="sugestoes-prazo-execucao" maxLength={200} placeholder="Ex.: 5 dias úteis após aprovação" data-prazo-execucao />
      <datalist id="sugestoes-prazo-execucao">{PRAZOS_SUGERIDOS.map((v) => <option key={v} value={v} />)}</datalist>
    </FormField>
  );
  const campoNome = (
    <FormField label={ehAvulsa || ehRecorrente ? "Nome da venda" : "Nome do orçamento"} hint={contador(nome, LIMITES_CAMPOS.nome)} dica="Gerado automaticamente a partir do tipo da OS, do equipamento, do cliente ou dos itens. Pode ser editado; apague o texto para voltar ao nome automático.">
      <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder={nomeAuto} maxLength={LIMITES_CAMPOS.nome} data-nome-orcamento />
    </FormField>
  );
  const campoCliente = (
    <FormField label="Cliente" required name="clienteId" valor={escolhaCliente}>
      {/* Cadastro único, fase 2: o campo único busca em todos os cadastros e mostra o tipo ao lado do nome */}
      <div className="flex gap-2" data-foco-primeiro={mode === "novo" && !clienteId ? "" : undefined}>
        <div className="flex-1 min-w-0">
          <ClienteCombobox
            value={escolhaCliente}
            onChange={(v, c) => { setClienteId(v); setNomeEscolhido(c ? (c.nomeFantasia || c.nome) : null); }}
            disabled={!!embutido}
            initialLabel={clientes.filter((c) => c.id === clienteId).map((c) => CLIENTE.opcao(c).label)[0] ?? (embutido ? "Cliente da OS" : r?.nomeEscolhido ?? undefined)}
            placeholder="Selecione..."
            nome="clienteId"
          />
        </div>
        {/* Referência: corrige o CADASTRO do cliente (telefone, e-mail, contatos) sem sair do orçamento */}
        {!embutido && clienteId === escolhaCliente && clienteId && (
          <EditarNoContexto comMoldura id={clienteId} rotulo="Editar o cliente selecionado" edicao={CLIENTE.edicao({ aoMudarContatos: recarregarDestinos })} />
        )}
      </div>
      {!embutido && clienteId && <AtalhoDoCliente clienteId={clienteId} inadimplente={!!destinos.cliente?.inadimplente} />}
    </FormField>
  );
  const campoValidade = temValidade && <FormField curto label="Validade do orçamento" name="validadeEm" valor={validadeEm} error={validadeEm && validadeEm < chaveHojeBR() ? "Data já passou: o orçamento não será enviado nem aprovado." : undefined} dica={`Padrão: ${diasValidade} dias após a data do orçamento (Configurações › Orçamentos). Após a validade, o orçamento não pode ser aprovado.`}>
      <InputData value={validadeEm} onChange={setValidadeEm} aria-label="Validade do orçamento" />
    </FormField>;
  const observacoesInternas = (
    <FormField label="Observações internas" dica="Não saem no documento do cliente.">
      <Textarea value={observacao ?? ""} onChange={(e) => setObservacao(e.target.value)} rows={2} data-observacoes-internas />
    </FormField>
  );
  const formulario = (
    <ErrosDoFormulario valor={erros}>
    <form id={idForm} ref={erros.ref} onSubmit={salvar} noValidate className="space-y-6" data-orcamento-form={embutido ? "embutido" : mode}>

      {/* A faixa do topo é só o resumo: o erro mora no campo (ERRO NO CAMPO) */}
      <ResumoDeErros />

      {guardado.rascunho && <RascunhoRecuperado em={guardado.rascunho.em} onDescartar={guardado.descartar} />}

      {mode === "novo" && copiaDe && (
        <p className="flex items-start gap-1.5 text-sm text-ink-muted" data-copia-de={copiaDe.codigo}>
          <Copy className="w-4 h-4 mt-0.5 text-acento shrink-0" aria-hidden />
          <span>Cópia do {copiaDe.codigo}. Para outro cliente ou local, troque abaixo antes de criar. O {copiaDe.codigo} não muda.</span>
        </p>
      )}

      {mode === "novo" && !copiaDe && !ehRecorrente && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-faixa-do-modelo>
          <BotaoModelo onUsar={(id) => void usarModelo(id)} />
          {modelo && <span className="text-sm text-ink-muted" data-modelo-usado>Modelo: {modelo.nome}. Preços atuais do cadastro.</span>}
        </div>
      )}
      {semPrecoNoModelo > 0 && <p className="text-sm text-atencao-texto" role="status" data-modelo-sem-preco>{avisoSemPreco(semPrecoNoModelo)}</p>}
      {!!modelo?.materiaisFora.length && <p className="text-sm text-atencao-texto" role="status" data-modelo-material-fora>Fora do cadastro, não incluído: {modelo.materiaisFora.join(", ")}.</p>}

      {mode === "novo" && conversaWhatsapp && (
        <p className="flex items-center gap-1.5 text-sm text-ink-muted" data-orcamento-da-conversa={conversaWhatsapp.id}>
          <MessageCircle className="w-4 h-4 text-ok-texto shrink-0" aria-hidden />
          Pedido pelo WhatsApp de {conversaWhatsapp.titulo}: o orçamento fica ligado à conversa.
        </p>
      )}

      {ajuste && <AvisoAjustePedido ajuste={ajuste} editando />}

      {mode === "novo" && retornoProgramado && (
        <p className="flex items-center gap-1.5 text-sm text-ink-muted" data-orcamento-do-retorno={retornoProgramado.id}>
          <CalendarClock className="w-4 h-4 text-acento shrink-0" aria-hidden />
          Retorno programado: {retornoProgramado.rotulo}. Ao criar, o retorno fica como Confirmado.
        </p>
      )}

      {mode === "novo" && osOrigem && (
        <p className="flex items-center gap-1.5 text-sm text-ink-muted" data-orcamento-da-os={osOrigem.id}>
          <ClipboardList className="w-4 h-4 text-acento shrink-0" aria-hidden />
          Orçamento da {rotuloDaOs(osOrigem.numero)}. Ao criar, o orçamento a fazer da OS é fechado.
        </p>
      )}
      {mode === "novo" && osOrigem && fotosDaVistoria > 0 && (
        <p className="flex items-center gap-1.5 text-sm text-ink-muted" data-fotos-da-vistoria={fotosDaVistoria}>
          <Camera className="w-4 h-4 text-acento shrink-0" aria-hidden />
          {fotosDaVistoria === 1 ? "1 foto da vistoria entra na proposta." : `${fotosDaVistoria} fotos da vistoria entram na proposta.`}
        </p>
      )}

      {mode === "novo" && ocorrencias && (
        <p className="flex items-center gap-1.5 text-sm text-ink-muted" data-orcamento-das-ocorrencias={ocorrencias.ids.length}>
          <ClipboardList className="w-4 h-4 text-acento shrink-0" aria-hidden />
          Orçamento de {ocorrencias.resumo}. Ao criar, as pendências ficam ligadas a ele.
        </p>
      )}

      {reabre && (
        <p className="flex items-start gap-1.5 text-sm text-atencao-texto" role="note" data-edita-reabrindo>
          <RotateCcw className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{AVISO_EDITA_REABRINDO}
        </p>
      )}

      {tabelaPreco && <SeloTabelaCliente nome={tabelaPreco.nome} podeAlterar={podeAlterarPrecoTabela} />}
      {tabelaInativa && (
        <p className="text-xs text-atencao-texto" data-aviso-tabela-inativa>{tabelaInativa.aviso ?? `A tabela do cliente (“${tabelaInativa.nome}”) está inativa: valem os preços padrão do catálogo.`}</p>
      )}


      <div className="card-padded space-y-6">
        <FormSection title="Informações">
          {embutido ? (
            <FormGrid cols={2}>
              <TipoDaVenda semAvulsa valor={modoVenda} onChange={mudarModo} podeAprovar={podeAprovarVenda} />
              {campoNome}
              {campoCliente}
              {campoValidade}
            </FormGrid>
          ) : (
            <VendaInformacoes venda={venda} modo={modoVenda} onModo={mudarModo} tipoTravado={!!aprovada || criarVenda}
              podeVender={podeAprovarVenda} podeContrato={podeCriarContrato} contratoDireto={contratoDireto} dados={dadosVenda} novo={mode === "novo"} cliente={campoCliente} validade={campoValidade}>
              <div className="sm:!col-span-full">{campoNome}</div>
            </VendaInformacoes>
          )}
          {clienteId && (
            <div data-destinatario>
              <FormGrid cols={2}>
                <FormField label={tipo === "PROPOSTA_CONTRATO" ? "Local" : "Local (endereço do “Para:”)"} dica={tipo === "PROPOSTA_CONTRATO"
                  ? "Com equipamentos marcados, o contrato cobre os locais deles. Sem nenhum marcado, cobre este local."
                  : osOrigem
                  ? `O endereço onde a ${rotuloDaOs(osOrigem.numero)} foi feita. O orçamento vale para o mesmo local.`
                  : "Endereço exibido no campo “Para:” do documento. Em branco, é usado o endereço do cadastro do cliente."}>
                  <div className="flex items-center gap-1.5" data-campo-com-edicao="unidade">
                    <div className="flex-1 min-w-0">
                      {/* R5: no orçamento que nasce da OS, a unidade é a da OS e não muda (o servidor também grava a dela) */}
                      <SeletorLocal value={unidadeId} onChange={setUnidadeId} locais={destinos.unidades} vazio="Endereço do cliente" disabled={!!osOrigem}
                        atributos={{ "data-unidade-orcamento": "", "data-unidade-da-os": osOrigem ? "" : undefined }} />
                    </div>
                    {unidadeId && !osOrigem && <EditarNoContexto comMoldura id={unidadeId} rotulo="Editar o local selecionado" edicao={UNIDADE.edicao(clienteId, recarregarDestinos)} />}
                  </div>
                </FormField>
                <FormField label="A/C (aos cuidados de)" dica="Contato do cliente que recebe a proposta.">
                  <div className="flex items-center gap-1.5" data-campo-com-edicao="contato">
                    <div className="flex-1 min-w-0">
                      <Select value={contatoClienteId} onChange={(e) => setContatoClienteId(e.target.value)} placeholder="Sem contato A/C" data-contato-orcamento>
                        {contatoClienteId && !destinos.contatos.some((c) => c.id === contatoClienteId) && <option value={contatoClienteId}>Contato atual</option>}
                        {destinos.contatos.map((c) => (
                          <option key={c.id} value={c.id}>{c.nome}{c.cargo ? ` (${c.cargo})` : ""}{c.principal ? " · principal" : ""}</option>
                        ))}
                      </Select>
                    </div>
                    {contatoClienteId && <EditarNoContexto comMoldura id={contatoClienteId} rotulo="Editar o contato selecionado" edicao={CONTATO.edicao(clienteId, destinos.contatos, recarregarDestinos)} />}
                  </div>
                </FormField>
              </FormGrid>
            </div>
          )}
          <div className="space-y-2" data-descricao-orcamento>
            <FormField label="Descrição" hint={contador(descricao, LIMITES_CAMPOS.descricao)} dica="Resumo da proposta, exibido ao cliente.">
              <Textarea maxLength={LIMITES_CAMPOS.descricao} value={descricao ?? ""} onChange={(e) => setDescricao(e.target.value)} rows={Math.min(14, Math.max(3, (descricao ?? "").split("\n").length + 1))} />
            </FormField>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={gerarDescricaoIa}
                loading={gerandoIa}
                disabled={!iaDisponivel}
                data-gerar-descricao-ia
                title={iaDisponivel ? "Rascunha o texto com a descrição da OS, os equipamentos, as fotos e os itens. Revise antes de salvar" : "IA não configurada"}
              >
                {descricao.trim() ? <RefreshCw className="w-3.5 h-3.5" aria-hidden /> : <Sparkles className="w-3.5 h-3.5" aria-hidden />}
                {descricao.trim() ? "Gerar outra descrição (IA)" : "Gerar descrição profissional (IA)"}
              </Button>
              {!iaDisponivel ? (
                <span className="inline-flex" data-ia-indisponivel>
                  <Dica rotulo="Descrição pela IA" lado="direita" texto="IA não configurada nesta empresa: o botão fica desligado. Com a IA ligada, ele rascunha a descrição a partir da OS e dos itens." />
                </span>
              ) : (
                <Dica rotulo="Descrição pela IA" lado="direita"
                  texto={`Rascunho gerado a partir ${osDaIa ? "da OS (descrição, equipamentos e fotos) e " : ""}dos itens do orçamento, sem inventar informações. Revise antes de salvar.`} />
              )}
            </div>
            {sugestaoIa && (
              <div className="rounded-lg border border-primary-200 bg-primary-50/60 p-3 space-y-2" data-sugestao-ia role="region" aria-label="Sugestão da IA">
                <p className="text-xs font-semibold uppercase tracking-wider text-primary-700">Sugestão da IA</p>
                <p className="text-sm text-ink whitespace-pre-line">{sugestaoIa}</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" onClick={usarSugestaoIa}>Substituir a descrição</Button>
                  <Button type="button" size="sm" variant="secondary" onClick={gerarDescricaoIa} loading={gerandoIa}>Gerar de novo</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setSugestaoIa(null)}>Descartar</Button>
                </div>
              </div>
            )}
          </div>
          {tipo !== "PROPOSTA_CONTRATO" && campoPrazo}
          {embutido && observacoesInternas}
        </FormSection>
      </div>

      <ItensDosDocumentos linhas={[...servicos, ...produtos]} onTirar={() => {
        setServicos((prev) => prev.filter((s) => !s.daLista));
        setProdutos((prev) => prev.filter((p) => !p.daLista));
      }} />

      {osOrigem && (
        <ItensSugeridosDaOs linhas={[...servicos, ...produtos]} onTirar={() => {
          setServicos((prev) => prev.filter((s) => !s.sugeridaDaOs));
          setProdutos((prev) => prev.filter((p) => !p.sugeridaDaOs));
        }} />
      )}

      {aprovada?.travaItens && (
        <p className="flex items-start gap-1.5 text-sm text-atencao-texto" role="note" data-itens-travados>
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{aprovada.travaItens}
        </p>
      )}
      {ehAvulsa && !aprovada?.travaItens && <DetalharItens ligado={detalhar} onMudar={alternarDetalhar} motivo={motivoDetalhar} />}
      {simples && (
        <ItemSimples tipo={tipoSimples} onTipo={(t) => { setTipoPedido(t); if (linhaSimples) mudarSimples({}, t); }}
          descricao={linhaSimples?.descricao ?? ""} onDescricao={(d) => mudarSimples({ descricao: d })}
          valor={linhaSimples?.valorUnitario ?? 0} onValor={(valorUnitario) => mudarSimples({ valorUnitario })}
          erroDescricao={erros.erroDe("itemDescricao") ?? undefined} erroValor={erros.erroDe("itemValor") ?? undefined} />
      )}

      {!simples && <fieldset disabled={!!aprovada?.travaItens} className="card-padded min-w-0" data-itens-da-venda>
        <SugestoesItens
          tipo="SERVICO" itens={sugestoesDisponiveis} jaNaLista={jaNaLista(servicos)}
          onUsar={(s) => { const l = noDestino(linhaDaSugestao(s)); setServicos((prev) => [...prev, l]); }}
        />
        <SugestoesItens
          tipo="PRODUTO" itens={sugestoesDisponiveis} jaNaLista={jaNaLista(produtos)}
          onUsar={(s) => { const l = noDestino(linhaDaSugestao(s)); setProdutos((prev) => [...prev, l]); }}
        />
        {modoVenda === "ORCAMENTO" && (
          <div className="mb-3 flex justify-end" data-faixa-medir>
            <MedirAmbiente servicos={doCliente(catalogoServicos)} produtos={doCliente(catalogoProdutos)} fotos={fotosMedidas} onFotos={setFotosMedidas} onAdicionar={adicionarAmbiente}
              pavimentos={() => ({ lista: pavimentosAtuais.current, atual: destinoAtual.current?.pavimento ?? null, ambiente: destinoAtual.current?.ambiente ?? null })} />
          </div>
        )}
        <EquipamentosDaLinhaProvider clienteId={clienteId} equipamentos={equipamentos} localId={unidadeId || null}>
        <DescontosDosPavimentosProvider value={descontosDosPavimentos}>
        <ItensUnicos
          titulo={tipo === "PROPOSTA_CONTRATO" ? "Itens inclusos no contrato" : "Itens"}
          dica={DICA_LINHAS}
          servicos={servicos} produtos={produtos} pecasDerivadas={pecasDerivadas}
          onServicos={setServicos} onProdutos={setProdutos}
          catalogoServicos={catalogoServicos} catalogoProdutos={catalogoProdutos} cadastros={[cadastroServico, cadastroProduto]}
          tabela={tabelaPreco}
          tabelaDoClienteId={tabelaDoClienteId}
          podeAlterarPrecoTabela={podeAlterarPrecoTabela}
          regraMateriais={regraMateriais}
          onServicoDoCatalogo={(it, c) => void materializarServico(it, c)}
          dependenciasDaLinha={[clienteId, tabelaDoClienteId, catalogoServicos, catalogoProdutos, verCusto, situacao, regraMateriais]}
          extraServico={(it) => (it.materiais ? (
            <MateriaisLinha item={it} clienteId={clienteId || null} tabelaDoClienteId={tabelaDoClienteId} catalogoProdutos={catalogoProdutos as any} verCusto={verCusto} situacao={situacao?.produtos} regra={regraMateriais} mostrarFalta={false}
              onChange={(patch) => setServicos((prev) => prev.map((s) => (s.id === it.id ? { ...s, ...patch } : s)))} />
          ) : (
            <button type="button" onClick={() => setServicos((prev) => prev.map((s) => (s.id === it.id ? { ...s, materiais: [] } : s)))}
              className="mb-1 text-[11px] font-medium text-primary-600 hover:text-primary-700" data-adicionar-materiais>+ Materiais</button>
          ))}
          infoLinha={(it) => {
            const deProduto = it.grupo === "PRODUTO";
            return (
              <SalvarPrecoNoCadastro linha={it} grupo={deProduto ? "PRODUTO" : "SERVICO"} cadastro={(deProduto ? catalogoProdutos : catalogoServicos).find((c) => c.id === it.catalogoId)}
                onSalvo={(valorPadrao) => (deProduto ? setCatalogoProdutos : setCatalogoServicos)((l) => l.map((c) => (c.id === it.catalogoId ? { ...c, valorPadrao } : c)))} />
            );
          }}
          infoProduto={(it, total) => (
            <InfoProduto quantidade={it.quantidade} venda={total} verCusto={verCusto} mostrarFalta={false}
              situacao={it.catalogoId ? situacao?.produtos[it.catalogoId] : undefined}
              custoUnit={!verCusto ? undefined : it.derivada ? it.custoUnit : it.catalogoId ? situacao?.produtos[it.catalogoId]?.custo : null} />
          )}
        />
        </DescontosDosPavimentosProvider>
        </EquipamentosDaLinhaProvider>
        <FotosDasMedidas fotos={fotosMedidas} onFotos={setFotosMedidas} />
      </fieldset>}

      {pedirMotivo && <MotivoPrecoTabela alterados={precosDeTabelaAlterados} valor={motivoPrecoTabela} onChange={setMotivoPrecoTabela} />}

      {blocoTotais}

      {tipo === "PROPOSTA_CONTRATO" && (
        <PropostaCampos
          proposta={proposta}
          avisoValor={contaLimite?.combinado ? avisoLimite : null}
          onChange={(p) => { if ("valorMensal" in p) mexeuNoValorMensal.current = true; patchProposta(p); }}
          tecnicos={tecnicos}
          termoTemplates={termoTemplates}
          equipamentos={equipamentos}
          clienteId={clienteId}
          locais={destinos.unidades}
          onCadastrados={() => { setVersaoEquipamentos((n) => n + 1); setVersaoDestinos((n) => n + 1); }}
          totalItens={totalDosItens}
        />
      )}

      {/* Dentro da OS, o mesmo pagamento (com a entrada); a conta e as observações da venda ficam no orçamento */}
      <VendaPagamento venda={venda} recorrente={ehRecorrente} comConta={!embutido && dadosVenda?.financeiro !== false} forma={formaPagamento} onForma={mudarForma} parcelas={parcelas} onParcelas={mudarParcelas}
        // No orçamento, a forma é o texto da proposta; na venda, a forma da cobrança
        campoForma={modoVenda === "ORCAMENTO" ? <FormaPagamentoCampo id="forma-pagamento-orcamento" valor={formaPagamento} onChange={escolherForma} /> : undefined}
        opcoesParcelas={OPCOES_PARCELAS} total={totais.totalGeral} erroPlano={erros.erroDe("parcelasPlano")} erroEntrada={erros.erroDe("entrada")} erroDataEntrada={erros.erroDe("dataEntrada")} />
      {!embutido && (
        <>
          <VendaObservacoes venda={venda} recorrente={ehRecorrente} naturezas={dadosVenda?.naturezas} perfilNfe={destinos.cliente?.perfilNfe}
            comProduto={produtos.length > 0 || pecasDerivadas.length > 0} />
          {/* Junto das outras observações, embaixo: em cima, empurrava os itens para fora da tela */}
          <BlocoRecolhido titulo="Observações internas" aberto={!!observacao?.trim()} dado="observacoes-internas">{observacoesInternas}</BlocoRecolhido>
        </>
      )}

      {/* A parte técnica, embaixo: não atrapalha quem só quer vender. No orçamento abre aberta: vai na proposta */}
      {tipo !== "PROPOSTA_CONTRATO" && (
        <BlocoRecolhido key={ehAvulsa ? "venda" : "orcamento"} titulo="Condições e responsável técnico" aberto={!ehAvulsa} dado="condicoes">{condicoes}</BlocoRecolhido>
      )}
      <BlocoRecolhido titulo="Ordens de serviço vinculadas" aberto={ordensIds.length > 0} dado="os-vinculadas">{blocoOs}</BlocoRecolhido>

      {/* Como no Conta Azul: o Cancelar à esquerda, longe do Salvar */}
      <RodapeTelaCheia fora={<>
        {esperaSinal.esperando && <FaixaEsperandoSinal />}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pb-4">
          <Button type="button" variant="secondary" onClick={() => (embutido ? embutido.onCancelar() : router.back())}>Cancelar</Button>
          {enviarPorEmail}
          {botoesSalvar}
        </div>
      </>}>
        {esperaSinal.esperando && <FaixaEsperandoSinal />}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-rodape-orcamento="tela-cheia">
          <div className="order-2 sm:order-1"><CancelarDaTela /></div>
          <div className="order-1 w-full sm:order-2 sm:ml-auto sm:w-auto">{enviarPorEmail}</div>
          <div className="order-3 ml-auto sm:ml-0">{botoesSalvar}</div>
        </div>
      </RodapeTelaCheia>
    </form>
    </ErrosDoFormulario>
  );
  if (embutido) return formulario;
  if (noContrato) {
    return contrato({
      tipo: (
        <FormGrid cols={3}>
          <div className="sm:col-span-2" data-meia-linha>
            <TipoDaVenda valor={modoVenda} onChange={(m) => { mudarModo(m); venda.voltarSituacao(); }} podeAprovar={podeAprovarVenda} soContrato={soContrato} />
          </div>
        </FormGrid>
      ),
      onProposta: soContrato ? undefined : (d) => {
        // O que já foi digitado no contrato segue na proposta; o campo em branco lá não apaga o que há aqui
        if (d.nome.trim()) setNome(d.nome);
        if (d.descricao.trim()) setDescricao(d.descricao);
        if (d.observacao.trim()) setObservacao(d.observacao);
        if (d.unidadeId) setUnidadeId(d.unidadeId);
        if (d.desconto) setDesconto(d.desconto);
        patchProposta(d.proposta);
        venda.receber(d.venda);
        venda.setSituacao("EM_ANDAMENTO");
        if (d.terminoFora) toast(`O término em ${formatarData(d.terminoFora)} não fecha em meses inteiros. Escolha o término da proposta.`, "erro");
      },
      cliente: escolhaCliente, produtos: produtos.filter((p) => p.descricao.trim()).length, itens: servicos, onItens: setServicos, venda,
      onCliente: (v, c) => { setClienteId(v); setNomeEscolhido(c ? (c.nomeFantasia || c.nome) : null); },
    });
  }
  return (
    <TelaCheia
      titulo={titulo}
      aoLadoDoTitulo={mode === "novo" && dadosVenda ? <span className="font-mono" title="Número automático, confirmado ao salvar" data-numero-novo>{dadosVenda.codigo}</span> : undefined}
      lista={mode === "novo" ? "/orcamentos" : `/orcamentos/${inicial?.id}`}>
      {formulario}
    </TelaCheia>
  );
}

/** O Cancelar do rodapé da tela cheia: volta para onde a pessoa estava (com o aviso de sair sem salvar) */
function CancelarDaTela() {
  const telaCheia = useTelaCheia();
  return <Button type="button" variant="secondary" onClick={() => telaCheia?.voltar()} data-cancelar-orcamento>Cancelar</Button>;
}

/** Venda avulsa: de 2 a 48 parcelas mensais (o mesmo limite do Faturar parcelado) */
const OPCOES_PARCELAS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18, 24, 36, 48];

/** Por que "Enviar por e-mail ao salvar" está desligado (a dica no rótulo) */
export function motivoSemEnviarAoSalvar(emailAtivo: boolean, podeEditar: boolean): string {
  if (!podeEditar) return "Enviar pede a permissão Orçamentos › Editar.";
  if (!emailAtivo) return "Ligue o e-mail da empresa em Configurações › E-mail. Sem ele, use Compartilhar no orçamento salvo.";
  return "";
}

export const ROTULO_COBRAR_AO_SALVAR = "Enviar a cobrança ao cliente por e-mail ao salvar";

export function motivoSemCobrarAoSalvar(emailAtivo: boolean, podeCobrar: boolean): string {
  if (!podeCobrar) return "Enviar a cobrança pede a permissão Financeiro › Contas a receber.";
  if (!emailAtivo) return "Ligue o e-mail da empresa em Configurações › E-mail. Sem ele, use Enviar cobrança na conta a receber.";
  return "";
}

/** Venda avulsa: a cobrança da parcela que vence primeiro, pelo e-mail da empresa (as outras parcelas seguem a régua) */
async function enviarCobrancaDaVenda(faturaId: string | undefined): Promise<{ tipo: "sucesso" | "erro"; msg: string }> {
  if (!faturaId) return { tipo: "erro", msg: "Venda registrada, mas a cobrança não foi enviada: a fatura não foi gerada. Use Faturar." };
  try {
    const r = await fetch(`/api/medicoes/${encodeURIComponent(faturaId)}/cobrar-email`, { method: "POST" });
    const d = (await r.json().catch(() => ({}))) as { erro?: string; para?: string; numero?: string | null };
    if (!r.ok) return { tipo: "erro", msg: `Venda registrada, mas a cobrança não foi enviada: ${d.erro ?? "tente Enviar cobrança na conta."}` };
    return { tipo: "sucesso", msg: `Venda registrada. Cobrança${d.numero ? ` ${d.numero}` : ""} enviada para ${d.para}.` };
  } catch {
    return { tipo: "erro", msg: "Venda registrada, mas a cobrança não foi enviada: erro de conexão." };
  }
}

/**
 * Depois de salvar: "Cliente aprovou" (canal Outro, registrado pela equipe) e, na recorrente, o contrato a partir da
 * proposta (o mesmo Gerar contrato da tela do orçamento; nunca cria um segundo). Devolve para onde ir e o aviso.
 */
async function registrarVendaDireta(id: string, modo: ModoVenda, cliente: string): Promise<{ contratoId?: string; faturaId?: string; aviso?: string }> {
  const ler = async (r: Response) => (await r.json().catch(() => ({}))) as { erro?: string; contratoId?: string; gerado?: { cobranca?: { id?: string } } };
  try {
    const a = await fetch(`/api/orcamentos/${id}/aprovacao-equipe`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome: cliente.slice(0, 120).padEnd(2, "."), canal: "OUTRO", observacao: modo === "AVULSA" ? "Venda avulsa registrada no formulário" : modo === "RECORRENTE" ? "Venda recorrente registrada no formulário" : "Aprovação registrada no formulário" }),
    });
    const aprovacao = await ler(a);
    if (!a.ok) return { aviso: `Orçamento salvo, mas a venda não foi registrada: ${aprovacao.erro ?? "tente Cliente aprovou."}` };
    if (modo !== "RECORRENTE") return { faturaId: aprovacao.gerado?.cobranca?.id };
    const c = await fetch(`/api/orcamentos/${id}/gerar-contrato`, { method: "POST" });
    const d = await ler(c);
    if (!c.ok || !d.contratoId) return { aviso: `Venda aprovada, mas o contrato não foi criado: ${d.erro ?? "use Gerar contrato."}` };
    return { contratoId: d.contratoId };
  } catch {
    return { aviso: "Orçamento salvo, mas a venda não foi registrada: erro de conexão." };
  }
}

/** As fotos dos ambientes medidos viram anexos do orçamento, com o ambiente na legenda. Devolve quantas não foram */
async function enviarFotosDasMedidas(id: string, fotos: FotoDoAmbiente[]): Promise<number> {
  let falhas = 0;
  for (const f of fotos) {
    const p = await prepararArquivo(f.arquivo, { imagemPrecisaAbrir: true, fotoLeve: true });
    const r = p.ok ? await enviarArquivo(`/api/orcamentos/${id}/anexos`, p.arquivo, { legenda: f.legenda }) : p;
    if (!r.ok) falhas++;
  }
  return falhas;
}
