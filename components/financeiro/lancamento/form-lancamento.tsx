"use client";

import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ChevronDown, Copy, FilePlus2 } from "lucide-react";
import { LABELS_FORMA_PAGAMENTO, cn } from "@/lib/utils";
import { avisoVencimentoSemBanco } from "@/lib/financeiro/vencimento-banco";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { CampoCadastro } from "@/components/cadastros/campo-cadastro";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { toast } from "@/components/ui/avisos";
import { InputData } from "@/components/ui/input-data";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { SalvarENovo } from "@/components/ui/salvar-e-novo";
import { voltarAoInicio } from "@/components/ui/padrao-janela";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { TabelaParcelas, mudarParcela } from "@/components/financeiro/editor-parcelas";
import { chaveHojeBR } from "@/lib/fuso";
import { escPodeSair, marcarFormularioSalvo } from "@/lib/ui/sair-sem-salvar";
import { RodapeTelaCheia, useTelaCheia } from "@/components/ui/tela-cheia";
import {
  AJUDA_CATEGORIA, AJUDA_CENTRO,
  CONFIG_LANCAMENTO, avisoParcelas, corpoDoLancamento, opcoesColaboradores, type DadosLancamento, type TipoLancamento,
} from "@/lib/financeiro/lancamento";
import { ChaveRepetir, ConfiguracaoRepeticao, PreviaRepeticao } from "@/components/financeiro/lancamento/bloco-repeticao";
import {
  REPETICAO_PADRAO, avisoRepeticao, ocorrenciasDaRegra, chaveUltimasRepeticoes, guardarUltima, lerUltimas, motivoRegraComFim, temDiaDeCobranca, vencimentoNoDia,
  type ConfigRepeticao, type RegraComFim,
} from "@/lib/financeiro/recorrencia";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { ROTULO_BAIXA, diaDaBaixa, motivoBaixaAoLancar } from "@/lib/financeiro/baixa-ao-lancar";
import { diasDoCartao, faturaQueVence, parcelasNasFaturas, rotuloMesFatura, vencimentoNoCartao } from "@/lib/financeiro/fatura-cartao";
import { RodapeDoPainel, ValorGrande } from "@/components/financeiro/detalhe/painel-detalhe";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { GradeRetencoes, alvoDasLinhas, detalheDasLinhas, linhasCompletas, linhasIniciais, type LinhasRetencao } from "@/components/medicao/medicao-retencoes";
import { motivoRetencaoInvalida } from "@/lib/financeiro/retencoes";
import { avisoRegraDesligada, sugestaoAvulsaComRegra } from "@/lib/financeiro/retencao-avulsa";
import type { RegimeCliente, RegraRetencao } from "@/lib/financeiro/regra-retencao";
import { AvisoLancarMesFechado } from "@/components/financeiro/lancamento/aviso-lancar-mes-fechado";
import { MSG_CONFIRA_MES_FECHADO, fechadosDoLancamento, msgBaixaEmMesFechado } from "@/lib/financeiro/mes-fechado";
import { CampoLapis } from "@/components/financeiro/lancamento/campo-lapis";
import { BlocoRateio, ChaveRateio } from "@/components/financeiro/lancamento/bloco-rateio";
import { AbasObservacoesAnexo, AnexosDaConta, EscolherAnexos, ListaAnexos, conferirArquivos, enviarAnexos } from "@/components/financeiro/lancamento/bloco-anexos";
import { avisoAnexosNaoEnviados } from "@/lib/financeiro/anexos-receber";
import {
  motivoRateioInvalido, normalizarRateio, principalDoRateio, rateioInicial, rateioNoTotal, temRateio, type BaseRateio, type LinhaRateio,
} from "@/lib/financeiro/rateio";
import {
  DIAS_INTERVALO_PADRAO, MAX_DIAS_INTERVALO, MIN_DIAS_INTERVALO, OPCOES_PARCELAMENTO, dividirEmParcelas, geraParcelas,
  motivoIntervaloInvalido, motivoPlanoInvalido, rotuloParcelamento, vencimentoPadrao,
  type IntervaloParcelas, type Parcelamento, type ParcelaPlano,
} from "@/lib/financeiro/parcelas";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";

/** Os dias do "Cobrar sempre no": 1º … 31º dia do mês */
const DIAS_DO_MES = Array.from({ length: 31 }, (_, i) => String(i + 1));

/** Os limites do servidor (app/api/contas-receber) */
export const MAX_CODIGO_REFERENCIA = 60;
export const MAX_NSU = 40;

const TEXTO_REGRA_SEM_CLIENTE = "Escolha o cliente: a regra automática da empresa (Dados fiscais) marca as retenções pelo regime dele.";
const AJUDA_RETENCAO = "Quando o cliente retém impostos ao pagar (IR, PIS, COFINS, CSLL, INSS ou ISS). O Valor é o da nota; a conta a receber sai pelo líquido, como no faturamento.";
const AJUDA_INTERVALO = "Mensal: as parcelas vencem no mesmo dia dos meses seguintes (dia 31 em mês curto cai no último dia). A cada N dias: conta a partir do 1º vencimento.";

type Form = {
  /** O cliente (receita) ou o fornecedor (despesa) */
  contraparteId: string;
  competencia: string;
  descricao: string;
  valor: number | null;
  categoriaId: string;
  centroCustoId: string;
  codigoReferencia: string;
  parcelamento: Parcelamento;
  /** Vencimento (ou 1º vencimento) digitado; null = segue o padrão (competência, ou competência + 30 dias) */
  vencimento: string | null;
  intervalo: "MENSAL" | "DIAS";
  dias: string;
  forma: string;
  contaBancariaId: string;
  informarNsu: boolean;
  nsu: string;
  observacao: string;
  /**
   * Habilitar rateio: as linhas (categoria, valor, %, centros) no lugar de Categoria e Centro de custo. Guardadas com o
   * valor da conta da hora: mudar o valor depois leva o rateio junto, na proporção (rateioNoTotal)
   */
  rateio: boolean;
  rateioBase: BaseRateio;
  /** Repetir lançamento: a frequência e o término (sempre com fim); o vencimento é o da 1ª ocorrência */
  repetir: boolean;
  /** "Cobrar sempre no" (mês e ano); "" = o dia do 1º vencimento */
  diaCobranca: string;
  repeticao: ConfigRepeticao;
};

const vazio = (contaPadraoId: string | null, categoriaInicial = ""): Form => ({
  contraparteId: "", competencia: chaveHojeBR(), descricao: "", valor: null, categoriaId: categoriaInicial, centroCustoId: "", codigoReferencia: "",
  parcelamento: "AVISTA", vencimento: null, intervalo: "MENSAL", dias: String(DIAS_INTERVALO_PADRAO), forma: "",
  contaBancariaId: contaPadraoId ?? "", informarNsu: false, nsu: "", observacao: "", rateio: false, rateioBase: { linhas: [], total: 0 },
  repetir: false, diaCobranca: "", repeticao: REPETICAO_PADRAO,
});

/** A conta que o Editar abre: os campos dela no formato da tela */
function daConta(c: CamposDaConta): Form {
  const rateio = c.rateio ?? [];
  return {
    ...vazio(null), contraparteId: c.contraparteId, competencia: c.competencia ?? "", descricao: c.descricao, valor: c.valor,
    categoriaId: c.categoriaId ?? "", centroCustoId: c.centroCustoId ?? "", codigoReferencia: c.codigoReferencia ?? "",
    vencimento: c.vencimento ?? "", forma: c.forma ?? "", contaBancariaId: c.contaBancariaId ?? "", observacao: c.observacao ?? "",
    rateio: temRateio(rateio), rateioBase: { linhas: rateio, total: c.valor ?? 0 },
  };
}

/**
 * FRIVO IA, Fase 2 — a Nova despesa aberta pela leitura de um documento (XML da NF-e, boleto, foto ou PDF): os campos
 * lidos já vêm preenchidos e cada um diz de onde veio. "lido": veio do documento; "conferir": veio, mas a pessoa confere
 * (valor e vencimento); "naoLido": o documento não trazia, fica vazio e marcado; "sugerido": não veio do documento, é
 * uma sugestão (a categoria pelo histórico do fornecedor). Nada é gravado sem o Salvar.
 */
export type DestaqueCampo = "lido" | "conferir" | "naoLido" | "sugerido";
export type CampoDestacavel = "contraparte" | "dataCompetencia" | "descricao" | "valor" | "codigoReferencia" | "dataVencimento" | "forma" | "categoria";
export interface PreenchimentoDocumento {
  campos: { contraparteId?: string; competencia?: string; descricao?: string; valor?: number | null; codigoReferencia?: string; vencimento?: string | null; forma?: string; categoriaId?: string; centroCustoId?: string };
  /** As duplicatas da nota (duas ou mais): a conta abre parcelada com estes vencimentos e valores */
  parcelas?: ParcelaPlano[];
  destaques: Partial<Record<CampoDestacavel, DestaqueCampo>>;
  /** A dica de um campo no lugar da padrão do destaque ("Sugerida: usada em 3 de 4 contas do fornecedor") */
  dicas?: Partial<Record<CampoDestacavel, string>>;
  /** O arquivo lido (XML, foto ou PDF): já entra na aba Anexo e sobe com a conta, no Salvar */
  arquivo?: File;
  /** O nome do cliente achado (a Nova receita mostra na hora, sem esperar a lista de clientes carregar) */
  rotuloContraparte?: string;
}
const DICA_DESTAQUE: Record<DestaqueCampo, string> = {
  lido: "Lido do documento", conferir: "Lido do documento: confira", naoLido: "Não encontrado no documento",
  sugerido: "Sugerida pelo histórico do fornecedor",
};
const LIDO = "[&_input]:bg-acento-claro [&_select]:bg-acento-claro [&_[data-busca-select]]:bg-acento-claro";
const CLASSE_DESTAQUE: Record<DestaqueCampo, string> = {
  // (o seletor de cadastro, como o Fornecedor, é um botão [data-busca-select])
  lido: LIDO,
  sugerido: LIDO,
  conferir: "[&_input]:bg-atencao-claro [&_input]:border-atencao [&_select]:bg-atencao-claro",
  naoLido: "[&_input]:border-dashed [&_input]:border-atencao [&_select]:border-dashed [&_select]:border-atencao [&_[data-busca-select]]:border-dashed [&_[data-busca-select]]:border-atencao",
};

/** "À vista" ou o "Nx" das parcelas que já vêm prontas (a nota com duplicatas, o clone do parcelado) */
const parcelamentoDe = (ps?: readonly ParcelaPlano[]): Form["parcelamento"] => (ps && ps.length >= 2 && OPCOES_PARCELAMENTO.includes(ps.length) ? ps.length : "AVISTA");

/** A tela preenchida pela leitura: os campos lidos por cima da Nova em branco; duplicatas viram o parcelamento */
function doDocumento(d: PreenchimentoDocumento, contaPadraoId: string | null, categoriaInicial: string): Form {
  const base = vazio(contaPadraoId, categoriaInicial);
  const c = d.campos;
  return {
    ...base,
    contraparteId: c.contraparteId ?? "", competencia: c.competencia ?? base.competencia, descricao: c.descricao ?? "",
    valor: c.valor ?? null, codigoReferencia: c.codigoReferencia ?? "", forma: c.forma ?? "",
    categoriaId: c.categoriaId || base.categoriaId, centroCustoId: c.centroCustoId || base.centroCustoId,
    // Sem vencimento lido, fica vazio para a pessoa informar (nunca o padrão calculado, que pareceria lido)
    vencimento: c.vencimento ?? "",
    parcelamento: parcelamentoDe(d.parcelas),
  };
}

/** "informar": no Editar empilhado, salva e abre o Informar pagamento no lugar (PR E) */
type Depois = "voltar" | "clonar" | "nova" | "informar";

/** O que os encaixes enxergam da tela (para aparecer só quando servem: o pedido do fornecedor, o boleto à vista) */
export interface EstadoDoLancamento {
  contraparteId: string;
  descricao: string;
  valor: number | null;
  forma: string;
  parcelado: boolean;
  /** O vencimento (ou 1º vencimento) em vigor */
  vencimento: string | null;
  /** A repetição está ligada (os campos de parcela e vencimento saem) */
  repetindo: boolean;
  /** A conta de pagamento ou de recebimento escolhida ("" = nenhuma) */
  contaBancariaId: string;
}

/** Um encaixe: um pedaço de tela pronto, ou uma função do estado da tela */
export type Encaixe = ReactNode | ((e: EstadoDoLancamento) => ReactNode);
const mostrar = (x: Encaixe | undefined, e: EstadoDoLancamento): ReactNode => (typeof x === "function" ? x(e) : x);

/**
 * Os lugares para o que só a despesa tem, sem lógica de despesa aqui dentro (docs/contas-pagar/componente-comum.md,
 * item 2). Quem liga a despesa guarda o estado desses campos e manda o que eles gravam em `extras`.
 */
export interface EncaixesLancamento {
  /** Ao lado da contraparte: Pedido de compra */
  aoLadoDaContraparte?: Encaixe;
  /** No fim da linha de Categoria, Centro de custo e Código de referência (só na Nova): Obra da despesa */
  naLinhaDaCategoria?: Encaixe;
  /** No fim de Informações do lançamento: Obra */
  fimDasInformacoes?: Encaixe;
  /** Abaixo da forma de pagamento: Linha digitável do boleto */
  abaixoDaForma?: Encaixe;
  /** Ao lado do vencimento: Previsão de pagamento (Editar da despesa), como a Previsão de recebimento da receita */
  aoLadoDoVencimento?: Encaixe;
  /** Dentro da repetição, abaixo das configurações: Valor a confirmar (despesa) */
  naRepeticao?: Encaixe;
  /** No alto, antes de Informações do lançamento: o alcance do ajuste na conta de uma repetição (Editar da despesa) */
  antesDasInformacoes?: Encaixe;
}

/** Os campos de uma conta que já existe (vazio = a conta não tinha) */
export interface CamposDaConta {
  contraparteId: string;
  competencia: string | null;
  descricao: string;
  valor: number;
  categoriaId: string | null;
  centroCustoId: string | null;
  codigoReferencia: string | null;
  vencimento: string | null;
  forma: string | null;
  contaBancariaId: string | null;
  observacao: string | null;
  rateio?: LinhaRateio[];
  /** Só no Clonar de um lançamento parcelado: a cópia abre com os mesmos vencimentos e valores */
  parcelas?: ParcelaPlano[];
}

/**
 * EDITAR no formulário comum: a mesma tela da Nova, aberta com a conta. Sai o que é de criar (parcelamento, Repetir,
 * Salvar ▾); a gravação é um PUT na conta e os anexos gravam na hora, na aba Anexo.
 */
export interface EdicaoLancamento {
  id: string;
  conta: CamposDaConta;
  /** Sem "Habilitar rateio" (a conta de uma repetição: a regra guarda uma categoria só) */
  semRateio?: boolean;
  /** A contraparte não troca (a conta da nota, do reembolso, da comissão): o motivo, abaixo do campo */
  contraparteTravada?: string | null;
  /** Por que o valor não muda aqui (a despesa de campo manda nele); null = muda */
  valorTravado?: string | null;
  /** A despesa paga: só estes campos do corpo mudam e vão no Salvar; os outros aparecem travados */
  soClassificacao?: readonly string[] | null;
  /** O bloco do alto do Conta Azul: "Recorrente" (Sim ou Não) e o "Valor total" grande */
  recorrente?: boolean;
  /** Os nomes da categoria e do centro de custo: no Editar aparecem como texto, com o lápis (CampoLapis) */
  categoriaNome?: string | null;
  centroCustoNome?: string | null;
  /** O colaborador da conta: entra no grupo mesmo inativo */
  colaborador?: { id: string; nome: string } | null;
  /** O aviso de salvo, a partir da resposta da rota */
  aviso: (resposta: Record<string, unknown> | null) => string;
  /**
   * PR E do detalhe: o Editar empilhado por cima do detalhe (sem página). Voltar volta UM nível (`onVoltar`), e
   * salvar chama `onSalvo` em vez de ir para a lista. `informar`: o "Salvar e informar pagamento" do Mais ▾ (motivo =
   * por que não dá; null = dá). Sem ele, a página de sempre.
   */
  noPainel?: {
    onVoltar: () => void;
    onSalvo: () => void;
    informar?: { rotulo: string; motivo: string | null; onSalvo: () => void };
  };
}

export interface FormLancamentoProps {
  tipo: TipoLancamento;
  /** A conta bancária padrão da empresa: já vem como conta de recebimento (ou de pagamento) */
  contaPadraoId?: string | null;
  /** A conta que já vem escolhida no lugar da padrão ("Adicionar lançamento" na fatura do cartão) */
  contaInicialId?: string | null;
  /** A categoria que já vem escolhida (a receita de produto abre com a categoria de venda de produtos) */
  categoriaInicial?: string;
  encaixes?: EncaixesLancamento;
  /** Os campos dos encaixes, no corpo do POST (ou uma função do estado da tela) */
  extras?: Record<string, unknown> | ((e: EstadoDoLancamento) => Record<string, unknown>);
  /** Editar: a conta que a tela abre (sem ela, é a Nova) */
  edicao?: EdicaoLancamento;
  /** Clonar lançamento: a Nova abre preenchida com os campos de outra conta (sem anexos, baixas nem situação) */
  copia?: CamposDaConta;
  /** Ler documento (Frivo IA, Fase 2): a Nova abre com o que foi lido, cada campo marcado (lido, conferir, não achado) */
  documento?: PreenchimentoDocumento;
  /** O arquivo que já entra no Anexo sem ter sido lido (compartilhado do celular) */
  anexoInicial?: File | null;
  /** Depois de gravar (antes de sair ou de abrir a próxima): quem abriu pela leitura limpa o que leu */
  aoSalvar?: () => void;
  /** Para onde o Salvar leva (padrão: a lista). O Importar com ajuda da IA volta para a fila de documentos */
  voltarPara?: string;
  /** Despesa: o fornecedor lido e não cadastrado, num botão "Cadastrar fornecedor" no próprio campo (já preenchido) */
  cadastroContraparte?: { rotulo: string; valores: Record<string, string>; contexto?: string } | null;
  /** Os erros dos campos dos encaixes (campo → mensagem), conferidos junto com os da tela antes de gravar */
  validarEncaixes?: (e: EstadoDoLancamento) => Record<string, string>;
  /** Nova: uma pergunta antes de gravar (o documento lido que já tem conta); false = não grava e a tela fica como está */
  confirmarAntesDeSalvar?: () => Promise<boolean>;
  /**
   * Retenções na fonte (só a Nova receita): a grade do faturamento, atrás da chave "Reter impostos na fonte?". O
   * "Valor" é o da nota e a conta sai pelo líquido. `aliquotaIss`: a da empresa (a grade já a traz, desmarcada)
   */
  retencao?: { aliquotaIss: number | null; regra?: RegraRetencao | null };
  /**
   * A Nova por cima de outra tela (a conciliação bancária): Voltar volta para ela e salvar devolve o id da conta
   * criada, sem ir para a lista. Uma conta só: sem parcelar, repetir nem o Salvar ▾; o cliente é opcional, como lá.
   * `inteira` (o documento de Importações): parcela, repete e pede o cliente, como a página da Nova. `estreito`: o
   * formulário divide a tela com o arquivo, e as linhas de campos cabem na metade.
   */
  noPainelNova?: { onVoltar: () => void; onCriada: (id: string, e: EstadoDoLancamento) => void; inteira?: boolean; estreito?: boolean };
}

/**
 * NOVA RECEITA e NOVA DESPESA: um formulário só, a tela do Conta Azul (docs/contas-receber/proposta.md, Parte 1),
 * com os componentes do Frivo: Informações do lançamento, Condição de pagamento e as abas Observações e Anexo; rodapé
 * com Voltar e Salvar ▾. O tipo decide a contraparte (cliente obrigatório × fornecedor opcional), as categorias, o nome da conta,
 * o NSU (só na receita), a rota e os avisos (lib/financeiro/lancamento.ts).
 */
export function FormLancamento({ tipo, contaPadraoId = null, contaInicialId = null, categoriaInicial = "", encaixes = {}, extras, edicao, copia, documento, anexoInicial, aoSalvar, voltarPara, cadastroContraparte, validarEncaixes, confirmarAntesDeSalvar, retencao, noPainelNova }: FormLancamentoProps) {
  const umaConta = !!noPainelNova && !noPainelNova.inteira, estreito = !!noPainelNova?.estreito;
  const cfg = umaConta ? { ...CONFIG_LANCAMENTO[tipo], contraparteObrigatoria: false } : CONFIG_LANCAMENTO[tipo];
  const router = useRouter();
  const erros = useErrosDoFormulario();
  const { salvando, comecar, terminar, vaiSair } = useSalvarUmaVez();
  // Na página (Nova receita/despesa, Editar), o Esc é o Voltar, como no Conta Azul: com alteração, o aviso de sair da
  // página (ProtegerSaida) pergunta "Descartar edições?"; sem, sai. Com uma janela, menu ou lista aberta, o Esc é dela.
  // Empilhado no detalhe (noPainel), o Esc é da camada do painel
  // Na tela cheia (components/ui/tela-cheia.tsx), o Esc, o X e o Voltar são dela: voltam para a tela de onde a pessoa veio
  const telaCheia = useTelaCheia();
  const voltarNoPainel = edicao?.noPainel?.onVoltar ?? noPainelNova?.onVoltar;
  const naPagina = !voltarNoPainel && !telaCheia;
  useEffect(() => {
    if (!naPagina || salvando) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || !escPodeSair(document)) return;
      router.back();
    };
    // Na captura: antes que o menu ou a lista fechem e saiam da tela (a conferência os veria fechados)
    window.addEventListener("keydown", tecla, true);
    return () => window.removeEventListener("keydown", tecla, true);
  }, [naPagina, salvando, router]);
  // A tela recomeça (nova em branco) trocando a chave: os seletores voltam ao estado inicial
  const [versao, setVersao] = useState(0);
  // Clonar: a conta antiga sem competência vale pelo vencimento em todos os relatórios; o clone já nasce com ela preenchida
  const [f, setF] = useState<Form>(() => (edicao ? daConta(edicao.conta)
    : copia ? { ...daConta(copia), competencia: copia.competencia ?? copia.vencimento ?? chaveHojeBR(), vencimento: copia.vencimento, parcelamento: parcelamentoDe(copia.parcelas), contaBancariaId: copia.contaBancariaId ?? contaPadraoId ?? "" }
    : documento ? doDocumento(documento, contaPadraoId, categoriaInicial)
    : vazio(contaInicialId ?? contaPadraoId, categoriaInicial)));
  // O destaque de cada campo (só na Nova aberta pela leitura de um documento): a dica embaixo e a cor do campo
  // (o Salvar e criar nova abre a Nova em branco: os destaques vão embora com o que foi lido)
  const [comDocumento, setComDocumento] = useState(!!documento && !edicao && !copia);
  const destaque = (campo: CampoDestacavel) => {
    const d = comDocumento ? documento?.destaques[campo] : undefined;
    return d ? { hint: documento?.dicas?.[campo] ?? DICA_DESTAQUE[d], className: CLASSE_DESTAQUE[d] } : { hint: undefined, className: undefined };
  };
  // Editar: o que a conta já não tinha (as antigas, sem competência, categoria ou vencimento) não trava a gravação
  const legado = {
    competencia: !!edicao && !edicao.conta.competencia,
    categoria: !!edicao && !edicao.conta.categoriaId && !temRateio(edicao.conta.rateio ?? []),
    vencimento: !!edicao && !edicao.conta.vencimento,
  };
  const [qtdAnexosConta, setQtdAnexosConta] = useState(0);

  // Despesa: os colaboradores (salário, pró-labore) num grupo próprio no fim do seletor de Fornecedor (proposta 1.4)
  const [colaboradores, setColaboradores] = useState<{ id: string; nome: string; ativo?: boolean }[]>(
    () => (edicao?.colaborador ? [{ ...edicao.colaborador, ativo: false }] : []),
  );
  useEffect(() => {
    if (tipo !== "despesa" || edicao?.contraparteTravada) return;
    let vivo = true;
    fetch("/api/tecnicos").then((r) => r.json()).then((d: unknown) => {
      if (!vivo || !Array.isArray(d)) return;
      const ativos = d.map((t: { id: string; nome: string }) => ({ id: t.id, nome: t.nome, ativo: true }));
      // O colaborador da conta, se não vier entre os ativos, fica como inativo
      setColaboradores((xs) => [...ativos, ...xs.filter((x) => !ativos.some((a) => a.id === x.id)).map((x) => ({ ...x, ativo: false }))]);
    }).catch(() => {});
    return () => { vivo = false; };
  }, [tipo, edicao?.contraparteTravada]);
  const upd = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  // Aba Anexo: os arquivos escolhidos ficam aqui e só sobem DEPOIS que a conta é criada (com o id dela). O documento
  // lido pelo Ler documento já entra aqui (a pessoa pode tirar antes de salvar)
  const [anexos, setAnexos] = useState<File[]>(() => (!cfg.temAnexo ? [] : comDocumento && documento?.arquivo ? [documento.arquivo] : anexoInicial ? [anexoInicial] : []));
  // O documento que não deu para ler chega com a tela já aberta: entra no Anexo sem mexer no que foi digitado; outra foto troca a anterior
  const anexoDeFora = useRef(anexoInicial ?? null);
  useEffect(() => {
    const antes = anexoDeFora.current;
    anexoDeFora.current = anexoInicial ?? null;
    if (anexoInicial && anexoInicial !== antes && cfg.temAnexo) setAnexos((xs) => [...xs.filter((x) => x !== antes), anexoInicial]);
  }, [anexoInicial]); // eslint-disable-line react-hooks/exhaustive-deps
  const escolherAnexos = (lista: File[]) => {
    const { aceitos, erro } = conferirArquivos(lista);
    erros.definirCampo("anexos", erro);
    if (aceitos.length) setAnexos((xs) => [...xs, ...aceitos]);
  };

  // Repetir lançamento e parcelamento não se combinam: com a repetição ligada, o parcelamento some (à vista)
  const repetir = cfg.temRepeticao && !edicao && f.repetir;
  const parcelado = !repetir && geraParcelas(f.parcelamento);
  const qtd = f.parcelamento === "AVISTA" ? 1 : f.parcelamento;
  // Despesa no cartão (padrão Conta Azul): o vencimento é o da fatura em que a compra cai; dá para trocar
  const [diasCartao, setDiasCartao] = useState<ReturnType<typeof diasDoCartao>>(null);
  const noCartao = tipo === "despesa" && !edicao ? diasCartao : null;
  const vencimento = f.vencimento ?? (noCartao && f.competencia ? vencimentoNoCartao(f.competencia, noCartao) : vencimentoPadrao(f.competencia, f.parcelamento));
  const faturaDoVencimento = noCartao && vencimento ? faturaQueVence(vencimento, noCartao) : null;
  const intervalo: IntervaloParcelas = f.intervalo === "DIAS" ? { tipo: "DIAS", dias: Number(f.dias) } : { tipo: "MENSAL" };
  const motivoIntervalo = parcelado ? motivoIntervaloInvalido(intervalo) : null;

  // "Pago" (despesa) e "Recebido" (receita), como no Conta Azul: só à vista, sem repetir. A data segue o vencimento (até
  // hoje) enquanto a pessoa não escolher outra. Aberta pela conciliação, não: conciliar é que dá a baixa, com a linha do banco
  const lado = tipo === "receita" ? "receber" : "pagar";
  const aceitaBaixa = !edicao && !repetir && !parcelado && !(noPainelNova && !noPainelNova.inteira);
  const [baixado, setBaixado] = useState(false);
  const [diaBaixa, setDiaBaixa] = useState<string | null>(null);
  const comBaixa = aceitaBaixa && baixado;
  // No cartão, a compra sai no dia dela (a fatura vence depois)
  const baixaEm = diaBaixa ?? diaDaBaixa(noCartao ? f.competencia : vencimento, chaveHojeBR());

  // Retenções na fonte (Nova receita): o "Valor" é o da nota; a conta, as parcelas e o rateio vão pelo líquido
  // Com a regra automática da empresa (Dados fiscais), a grade vem marcada pelo regime do cliente e pelo valor, até o
  // usuário mexer nela ("Aplicar a regra de novo" volta à sugestão)
  const regraRet = retencao?.regra?.ativa ? retencao.regra : null;
  const [regime, setRegime] = useState<{ clienteId: string; regime: RegimeCliente } | null>(null);
  const regimeAtual = regime && regime.clienteId === f.contraparteId ? regime.regime : null;
  useEffect(() => {
    if (!regraRet || !f.contraparteId || edicao) return;
    let vivo = true;
    const clienteId = f.contraparteId;
    fetch(`/api/financeiro/retencoes/regime-cliente?clienteId=${encodeURIComponent(clienteId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { regime?: RegimeCliente } | null) => { if (vivo && d?.regime) setRegime({ clienteId, regime: d.regime }); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [regraRet, f.contraparteId, edicao]);
  const sugestaoRet = sugestaoAvulsaComRegra(f.valor ?? 0, regimeAtual, regraRet, retencao?.aliquotaIss ?? null);
  const sugestaoRetencao = () => linhasIniciais({}, sugestaoRet);
  const [reter, setReter] = useState(false);
  const [linhasRet, setLinhasRet] = useState<LinhasRetencao>(sugestaoRetencao);
  const [gradeMexida, setGradeMexida] = useState(false);
  const chaveSugestao = JSON.stringify([sugestaoRet.retencoes, sugestaoRet.aliquotas]);
  useEffect(() => {
    if (gradeMexida) return;
    const [retencoes, aliquotas] = JSON.parse(chaveSugestao);
    setLinhasRet(linhasIniciais({}, { retencoes, parciais: [], aliquotas }));
  }, [chaveSugestao, gradeMexida]);
  const aceitaRetencao = !!retencao && !edicao;
  const avisoRegra = regraRet && regimeAtual && (f.valor ?? 0) > 0 ? avisoRegraDesligada(sugestaoRet.retencoes) : null;
  const comRetencao = aceitaRetencao && !repetir && reter;
  const detalheRet = comRetencao && (f.valor ?? 0) > 0 ? detalheDasLinhas(f.valor!, linhasRet) : null;
  const valorConta = detalheRet && detalheRet.linhas.length && detalheRet.liquido > 0 ? detalheRet.liquido : f.valor;

  // As parcelas saem do valor, da quantidade, do 1º vencimento e do intervalo; cada linha ainda pode ser ajustada.
  // Mudou qualquer um desses, o ajuste à mão recomeça (como no Parcelar).
  const chavePlano = JSON.stringify([valorConta, qtd, vencimento, f.intervalo, f.dias]);
  // A nota com duplicatas e o clone do parcelado já abrem com os vencimentos e valores delas (o ajuste à mão, com a chave da tela inicial)
  const [ajuste, setAjuste] = useState<{ chave: string; plano: ParcelaPlano[] } | null>(() => {
    if (edicao) return null;
    const ps = copia ? copia.parcelas : documento?.parcelas;
    const [valor, venc] = copia ? [copia.valor, copia.vencimento] : [documento?.campos.valor, documento?.campos.vencimento];
    if (!ps || ps.length < 2 || !OPCOES_PARCELAMENTO.includes(ps.length)) return null;
    return { chave: JSON.stringify([valor ?? null, ps.length, venc ?? "", "MENSAL", String(DIAS_INTERVALO_PADRAO)]), plano: ps };
  });
  const divididas = parcelado && (valorConta ?? 0) > 0 && vencimento && !motivoIntervalo ? dividirEmParcelas(valorConta!, qtd, vencimento, intervalo) : [];
  const planoBase = noCartao && intervalo.tipo === "MENSAL" ? parcelasNasFaturas(divididas, noCartao) : divididas;
  const plano = ajuste?.chave === chavePlano ? ajuste.plano : planoBase;
  const motivoPlano = parcelado && plano.length ? motivoPlanoInvalido(valorConta ?? 0, plano) : null;
  const mudarLinha = (i: number, campo: keyof ParcelaPlano, v: string) => setAjuste({ chave: chavePlano, plano: mudarParcela(plano, i, campo, v) });
  const estado: EstadoDoLancamento = { contraparteId: f.contraparteId, descricao: f.descricao, valor: f.valor, forma: f.forma, parcelado, vencimento, repetindo: repetir, contaBancariaId: f.contaBancariaId };

  // Rateio: ligar leva a categoria e o centro escolhidos para a 1ª linha; desligar (pela chave ou ao sobrar uma linha)
  // traz de volta os da maior linha
  const aceitaRateio = cfg.temRateio && !edicao?.semRateio;
  const comRateio = aceitaRateio && f.rateio;
  const linhasRateio = rateioNoTotal(f.rateioBase, valorConta ?? 0);
  const semRateio = { rateio: false, rateioBase: { linhas: [], total: 0 } };
  const ligarRateio = (ligar: boolean) => setF((x) => {
    if (ligar) return { ...x, rateio: true, rateioBase: { linhas: rateioInicial(valorConta ?? 0, x.categoriaId || null, x.centroCustoId || null), total: valorConta ?? 0 } };
    const p = principalDoRateio(rateioNoTotal(x.rateioBase, valorConta ?? 0).filter((l) => l.categoriaId));
    return { ...x, ...semRateio, categoriaId: p.categoriaId ?? x.categoriaId, centroCustoId: p.centroCustoId ?? x.centroCustoId };
  });
  const desligarCom = (l: LinhaRateio) => setF((x) => {
    const p = principalDoRateio([l]);
    return { ...x, ...semRateio, categoriaId: p.categoriaId ?? "", centroCustoId: p.centroCustoId ?? "" };
  });

  // As configurações usadas por último ficam neste navegador, uma lista por tipo (como o Conta Azul faz)
  const [ultimas, setUltimas] = useState<ConfigRepeticao[]>([]);
  useEffect(() => {
    if (!cfg.temRepeticao) return;
    try { setUltimas(lerUltimas(window.localStorage.getItem(chaveUltimasRepeticoes(tipo)))); } catch { /* navegador sem armazenamento */ }
  }, [cfg.temRepeticao, tipo]);
  const ligarRepeticao = (ligar: boolean) => setF((x) => ({ ...x, repetir: ligar, ...(ligar && { parcelamento: "AVISTA" as const }) }));
  // A regra como o servidor monta (regraDaEntrada): o dia de cobrança é o do 1º vencimento; a competência anda junto
  const comDia = repetir && temDiaDeCobranca(f.repeticao.unidade);
  const diaCobranca = comDia && vencimento ? Number(f.diaCobranca) || (faturaDoVencimento ? noCartao!.diaVencimento : Number(vencimento.slice(8, 10))) : null;
  const regra: RegraComFim | null = repetir && vencimento ? {
    ...f.repeticao, diaVencimento: diaCobranca ?? Number(vencimento.slice(8, 10)), primeiroVencimento: vencimento, competenciaInicial: f.competencia || vencimento,
  } : null;
  // Mês fechado: o lançamento novo entra, com o aviso antes de salvar; o servidor só aceita os meses que o aviso mostrou
  const [mesesFechados, setMesesFechados] = useState<string[]>([]);
  const nova = !edicao;
  useEffect(() => {
    if (!nova) return;
    let vivo = true;
    fetch("/api/financeiro/meses-fechados").then((r) => (r.ok ? r.json() : null))
      .then((d: { meses?: string[] } | null) => { if (vivo && Array.isArray(d?.meses)) setMesesFechados(d.meses); }).catch(() => {});
    return () => { vivo = false; };
  }, [nova]);
  const mesesDoAviso = nova && mesesFechados.length
    ? fechadosDoLancamento(regra ? ocorrenciasDaRegra(regra).map((o) => o.competencia) : [f.competencia], mesesFechados) : [];
  /** O dia leva o 1º vencimento junto; a data nova traz o dia dela */
  const escolherDia = (d: string) => setF((x) => ({ ...x, diaCobranca: d, ...(vencimento && { vencimento: vencimentoNoDia(vencimento, Number(d)) }) }));

  function validar() {
    const c: Record<string, string> = {};
    if (cfg.contraparteObrigatoria && !f.contraparteId) c[cfg.campoContraparte] = cfg.erroContraparte;
    if (!f.competencia && !legado.competencia) c.dataCompetencia = "Informe a data de competência.";
    if (!f.descricao.trim()) c.descricao = "Informe a descrição.";
    if (!f.valor || f.valor <= 0) c.valor = "Informe um valor maior que zero.";
    if (comRateio) {
      const motivo = motivoRateioInvalido(valorConta ?? 0, linhasRateio);
      if (motivo) c.rateio = motivo;
    } else if (!f.categoriaId && !legado.categoria) c.categoriaId = "Escolha a categoria.";
    if (!vencimento && !legado.vencimento) c.dataVencimento = parcelado ? "Informe o 1º vencimento." : "Informe o vencimento.";
    if (motivoIntervalo) c.intervalo = motivoIntervalo;
    if (motivoPlano) c.parcelas = motivoPlano;
    if (comBaixa && baixaEm && mesesFechados.includes(baixaEm.slice(0, 7))) c.baixaEm = msgBaixaEmMesFechado(baixaEm.slice(0, 7));
    if (comRetencao && !c.valor) {
      const alvo = alvoDasLinhas(linhasRet);
      const motivo = !linhasCompletas(linhasRet) ? "Informe a alíquota de cada retenção marcada."
        : motivoRetencaoInvalida(f.valor ?? 0, alvo)
          ?? (Object.values(alvo).every((a) => a == null) ? "Marque ao menos uma retenção (ou desligue “Reter impostos na fonte?”)." : null);
      if (motivo) c.retencao = motivo;
    }
    if (cfg.temNsu && f.informarNsu && !f.nsu.trim()) c.nsu = "Informe o NSU ou desmarque a opção.";
    if (comBaixa) {
      const m = motivoBaixaAoLancar(lado, { dia: baixaEm, contaBancariaId: f.contaBancariaId, parcelado, repetindo: repetir });
      if (m) c[m.campo] = m.erro;
    }
    // A regra só se confere com o resto em ordem (a descrição, o valor e as datas já têm o erro no campo deles)
    if (regra && f.competencia && !c.descricao && !c.valor) {
      const motivo = motivoRegraComFim({ ...regra, descricao: f.descricao, valor: f.valor }, "Informe a descrição.");
      if (motivo) c.repeticao = motivo;
    }
    return erros.validar({ ...c, ...validarEncaixes?.(estado) });
  }

  /** Editar: um PUT na conta. O rateio desligado numa conta que tinha vai como null (tira) */
  function corpoDaEdicao(e: EdicaoLancamento): Record<string, unknown> {
    const dados: DadosLancamento = {
      contraparteId: f.contraparteId, competencia: f.competencia, descricao: f.descricao, valor: f.valor ?? 0,
      categoriaId: f.categoriaId, centroCustoId: f.centroCustoId, codigoReferencia: f.codigoReferencia,
      vencimento: vencimento ?? "", formaPagamento: f.forma, contaBancariaId: f.contaBancariaId,
      nsu: cfg.temNsu && f.informarNsu ? f.nsu : null, observacao: f.observacao,
      ...(comRateio && { rateio: normalizarRateio(linhasRateio, f.valor ?? 0) }),
    };
    return {
      ...corpoDoLancamento(tipo, dados, typeof extras === "function" ? extras(estado) : extras),
      dataCompetencia: f.competencia || null,
      dataVencimento: vencimento || null,
      ...(!comRateio && temRateio(e.conta.rateio ?? []) && { rateio: null }),
    };
  }
  // O que a tela abriu: o servidor avisa se outra pessoa mudou o mesmo campo enquanto isso
  const antesDaEdicao = useRef<Record<string, unknown> | null>(null);
  if (edicao && !antesDaEdicao.current) antesDaEdicao.current = { ...corpoDaEdicao(edicao), rateio: temRateio(edicao.conta.rateio ?? []) ? edicao.conta.rateio : null };

  async function salvarEdicao(e: EdicaoLancamento, depois: Depois) {
    const corpo = Object.entries(corpoDaEdicao(e)).filter(([campo]) => !e.soClassificacao || e.soClassificacao.includes(campo));
    const res = await gravarConferindoMudanca(`${cfg.rota}/${e.id}`, { ...Object.fromEntries(corpo), antes: antesDaEdicao.current });
    if (!res.ok) { erros.erroDaApi(await res.json().catch(() => ({})), "Não foi possível salvar a conta. Tente de novo."); return; }
    toast(e.aviso(await res.json().catch(() => null)));
    marcarFormularioSalvo();
    // Empilhado no detalhe: volta para ele (ou abre o Informar), sem sair da lista
    if (e.noPainel) { (depois === "informar" && e.noPainel.informar ? e.noPainel.informar.onSalvo : e.noPainel.onSalvo)(); return; }
    sairDepoisDeSalvar();
  }

  /** Salvo: a tela de onde a pessoa veio (na tela cheia) ou a lista, já com a conta nova */
  function sairDepoisDeSalvar() {
    vaiSair();
    // A fila do Importar com ajuda da IA vive na memória da aba: só o push (o refresh logo depois venceria o push
    // para uma página que não estava pré-carregada, e a tela ficava na Nova)
    if (voltarPara) { router.push(voltarPara); return; }
    if (telaCheia) return telaCheia.voltar({ salvo: true });
    router.push(cfg.lista);
    router.refresh();
  }

  async function salvar(depois: Depois) {
    if (salvando || !validar() || !comecar()) return;
    if (!edicao && confirmarAntesDeSalvar && !(await confirmarAntesDeSalvar().catch(() => false))) { terminar(); return; }
    if (edicao) {
      try { await salvarEdicao(edicao, depois); } catch { erros.definirGeral("Sem conexão. Tente de novo."); } finally { terminar(); }
      return;
    }
    try {
      const dados: DadosLancamento = {
        contraparteId: f.contraparteId, competencia: f.competencia, descricao: f.descricao, valor: valorConta ?? 0,
        categoriaId: f.categoriaId, centroCustoId: f.centroCustoId, codigoReferencia: f.codigoReferencia,
        vencimento: vencimento ?? "", formaPagamento: f.forma, contaBancariaId: f.contaBancariaId,
        nsu: cfg.temNsu && f.informarNsu ? f.nsu : null, observacao: f.observacao,
        ...(parcelado && { parcelas: plano }),
        ...(comRateio && { rateio: normalizarRateio(linhasRateio, valorConta ?? 0) }),
      };
      const corpo = {
        ...corpoDoLancamento(tipo, {
          ...dados,
          ...(repetir && { repeticao: { ...f.repeticao, ...(diaCobranca && { diaVencimento: diaCobranca }) } }),
        }, typeof extras === "function" ? extras(estado) : extras),
        ...(comBaixa && { baixaEm }),
        ...(mesesDoAviso.length && { mesesFechadosVistos: mesesDoAviso }),
        ...(comRetencao && { retencao: { valorBruto: f.valor, aliquotas: alvoDasLinhas(linhasRet) } }),
        ...(umaConta && tipo === "receita" && !f.contraparteId && { clienteId: null, semCliente: true }),
      };
      const res = await fetch(cfg.rota, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        // O mês fechou com a tela aberta: o aviso aparece e a pessoa salva de novo
        if (d?.codigo === "MES_FECHADO" && d.lancamento) { setMesesFechados((ms) => [...new Set([...ms, ...d.meses])]); erros.definirGeral(MSG_CONFIRA_MES_FECHADO); return; }
        erros.erroDaApi(d, cfg.avisoErro);
        return;
      }
      const avisoUma = comBaixa ? ROTULO_BAIXA[lado].aviso : cfg.avisoUma;
      // Os anexos vão para a conta que o POST devolveu (no parcelado, o lançamento; na repetição, a 1ª ocorrência).
      // Arquivo que falhar não desfaz a conta: o aviso diz qual não foi
      const criada = await res.json().catch(() => null);
      const contaDosAnexos: string | undefined = repetir ? criada?.contas?.[0]?.id : criada?.id;
      const falhas = !cfg.temAnexo || !anexos.length ? []
        : contaDosAnexos ? (await enviarAnexos(contaDosAnexos, anexos, cfg.rota)).falhas
          : anexos.map((a) => ({ nome: a.name, erro: "Não foi possível anexar. Tente de novo." }));
      if (repetir) {
        const aviso = avisoRepeticao(f.repeticao.ocorrencias, cfg.plural);
        if (falhas.length) toast(avisoAnexosNaoEnviados(aviso, falhas), "erro");
        else toast(aviso);
        const lista = guardarUltima(ultimas, f.repeticao);
        setUltimas(lista);
        try { window.localStorage.setItem(chaveUltimasRepeticoes(tipo), JSON.stringify(lista)); } catch { /* navegador sem armazenamento */ }
      } else if (falhas.length) toast(avisoAnexosNaoEnviados(parcelado ? avisoParcelas(plano.length) : avisoUma, falhas), "erro");
      else toast(parcelado ? avisoParcelas(plano.length) : avisoUma);
      marcarFormularioSalvo();
      aoSalvar?.();
      if (noPainelNova) { if (contaDosAnexos) noPainelNova.onCriada(contaDosAnexos, estado); else noPainelNova.onVoltar(); return; }
      if (depois === "voltar") return sairDepoisDeSalvar();
      // Clonar: tudo continua preenchido, menos os anexos. Nova em branco: competência hoje e a conta padrão.
      setAnexos([]);
      setComDocumento(false);
      if (depois === "nova") { setF(vazio(contaInicialId ?? contaPadraoId, categoriaInicial)); setAjuste(null); setBaixado(false); setDiaBaixa(null); setReter(false); setGradeMexida(false); setLinhasRet(sugestaoRetencao()); setVersao((v) => v + 1); }
      erros.limparTudo();
      window.scrollTo?.({ top: 0, behavior: "smooth" });
      voltarAoInicio("[data-form-lancamento]");
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); } finally { terminar(); }
  }

  // ── Os campos do primeiro bloco: a Nova e o Editar os arrumam em linhas diferentes (como no Conta Azul) ──
  // No painel estreito (documento de Importações) não há linha de várias colunas no computador
  const largo = estreito ? "col-span-2" : "col-span-2 lg:col-span-1";
  /** Na despesa paga, o que não é a classificação fica travado (o fieldset trava o campo e os botões dele) */
  const travar = (campo: ReactNode) => (edicao?.soClassificacao ? <fieldset disabled className="contents [&>*]:opacity-65 [&_[data-lapis]]:hidden" data-travado-paga>{campo}</fieldset> : campo);
  const noLapis = (rotulo: string, texto: string | null | undefined, nome: string, campo: ReactElement<{ id?: string }>) =>
    (edicao ? <CampoLapis rotulo={rotulo} texto={texto} forcar={!!erros.erroDe(nome)}>{campo}</CampoLapis> : campo);
  const campoContraparte = (className?: string) => (
    <FormField label={cfg.contraparte} name={cfg.campoContraparte} valor={f.contraparteId} required={cfg.contraparteObrigatoria}
      hint={edicao?.contraparteTravada ?? destaque("contraparte").hint} className={cn(className, destaque("contraparte").className)}>
      {tipo === "receita"
        ? <ClienteCombobox placeholder="" value={f.contraparteId} onChange={(v) => upd("contraparteId", v)} initialLabel={comDocumento ? documento?.rotuloContraparte : undefined} />
        // Cadastro único, fase 2: o campo único busca em todos os cadastros; quem é só Cliente ganha a etiqueta
        // Fornecedor ao salvar (o aviso aparece ao escolher). Os colaboradores ficam num grupo no fim
        : <CampoCadastro papel="fornecedor" value={f.contraparteId} placeholder="" disabled={!!edicao?.contraparteTravada}
            semCriar={!!edicao} adicionais={opcoesColaboradores(colaboradores, f.contraparteId).map((o) => ({ valor: o.value, nome: o.label, grupo: o.secao }))}
            onChange={(v) => upd("contraparteId", v)} nome={cfg.campoContraparte}
            sugestaoCriar={!edicao && comDocumento ? cadastroContraparte ?? null : null} editavel={!edicao?.contraparteTravada} />}
    </FormField>
  );
  const campoCompetencia = () => (
    <FormField label="Data de competência" name="dataCompetencia" valor={f.competencia} required={!legado.competencia}
      {...destaque("dataCompetencia")} className={cn("max-sm:[&_label]:tracking-tight", destaque("dataCompetencia").className)}>
      <InputData value={f.competencia} onChange={(v) => upd("competencia", v)} aria-label="Data de competência" />
    </FormField>
  );
  const campoDescricao = (className?: string) => (
    <FormField label="Descrição" name="descricao" required hint={destaque("descricao").hint} className={cn(className, destaque("descricao").className)}>
      {noLapis("Descrição", edicao?.conta.descricao, "descricao", <Input value={f.descricao} onChange={(e) => upd("descricao", e.target.value)} maxLength={500} />)}
    </FormField>
  );
  const campoValor = () => (
    <FormField label={repetir ? "Valor de cada ocorrência" : comRetencao ? "Valor da nota" : "Valor"} name="valor" valor={f.valor} required {...destaque("valor")}
      hint={edicao?.valorTravado ?? destaque("valor").hint}>
      <InputDinheiro comCaixa valor={f.valor} onChange={(v) => upd("valor", v)} disabled={!!edicao?.valorTravado} />
    </FormField>
  );
  const campoCategoria = (className?: string) => (
    <FormField label="Categoria" name="categoriaId" valor={f.categoriaId} required={!legado.categoria} dica={AJUDA_CATEGORIA} hint={destaque("categoria").hint}
      className={cn(className, destaque("categoria").className)}>
      {noLapis("Categoria", edicao?.conta.categoriaId ? edicao.categoriaNome : null, "categoriaId",
        <SeletorCategoria tipo={cfg.tipoCategoria} valor={f.categoriaId} placeholder="" onChange={(v) => upd("categoriaId", v)} nome="categoriaId" />)}
    </FormField>
  );
  const campoCentro = () => (
    <FormField label="Centro de custo" dica={AJUDA_CENTRO}>
      {noLapis("Centro de custo", edicao?.centroCustoNome, "centroCustoId",
        <SeletorCadastro entidade="centros-custo" valor={f.centroCustoId} vazio="" editavel onChange={(v) => upd("centroCustoId", v)} nome="centroCustoId" />)}
    </FormField>
  );
  const campoCodigo = (className?: string | false) => (
    <FormField label="Código de referência" name="codigoReferencia" dica={cfg.ajudaCodigo} hint={destaque("codigoReferencia").hint}
      className={cn(className, destaque("codigoReferencia").className)}>
      <Input value={f.codigoReferencia} onChange={(e) => upd("codigoReferencia", e.target.value)} maxLength={MAX_CODIGO_REFERENCIA} />
    </FormField>
  );

  const campoObservacoes = (
    <FormField label="Observações" rotuloOculto={!!edicao} hint={edicao ? undefined : "Descreva observações relevantes sobre esse lançamento financeiro"}>
      <Textarea value={f.observacao} onChange={(e) => upd("observacao", e.target.value)} rows={3} maxLength={2000} />
    </FormField>
  );

  const botoesDoRodape = (
    <>
            <Button type="button" variant="secondary" onClick={() => (voltarNoPainel ? voltarNoPainel() : telaCheia ? telaCheia.voltar() : router.back())} disabled={salvando && !!voltarNoPainel} data-voltar>Voltar</Button>
            {edicao?.noPainel?.informar ? (
              <div className="flex items-center justify-end gap-2 min-w-0">
                <MenuAcoes rotulo="Outras ações" semIcones largura="min-w-64" ocupado={false} dadosGatilho={{ "data-mais-salvar": "" }}
                  gatilho={<><span className="sm:hidden">Mais</span><span className="hidden sm:inline">Outras ações</span> <ChevronDown className="w-4 h-4" /></>}
                  classeGatilho="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-lg text-sm font-semibold bg-white border border-surface-border text-ink hover:bg-surface-alt whitespace-nowrap">
                  {(fechar) => (
                    <ItemMenu id="salvar-informar" icone={CheckCircle2} desabilitado={!!edicao.noPainel!.informar!.motivo || salvando} motivo={edicao.noPainel!.informar!.motivo}
                      onClick={() => { fechar(); void salvar("informar"); }}>
                      {edicao.noPainel!.informar!.rotulo}
                    </ItemMenu>
                  )}
                </MenuAcoes>
                <Button type="button" loading={salvando} onClick={() => salvar("voltar")} data-salvar>Salvar</Button>
              </div>
            ) : edicao || noPainelNova ? (
              <Button type="button" loading={salvando} onClick={() => salvar("voltar")} data-salvar>Salvar</Button>
            ) : (
            <div className="inline-flex" data-salvar-dividido>
              <SalvarENovo onSalvar={() => void salvar("nova")} desabilitado={salvando} />
              <Button type="button" loading={salvando} onClick={() => salvar("voltar")} className="rounded-r-none" data-salvar>Salvar</Button>
              <MenuAcoes rotulo="Mais opções de salvar" largura="min-w-56" ocupado={false} desabilitado={salvando}
                gatilho={<ChevronDown className="w-4 h-4" />} dadosGatilho={{ "data-salvar-mais": "" }}
                classeGatilho="inline-flex items-center px-2.5 rounded-r-lg rounded-l-none border-l border-white/30 bg-acento text-white hover:bg-acento-hover disabled:opacity-60">
                {(fechar) => (
                  <>
                    <ItemMenu id="salvar-clonar" icone={Copy} onClick={() => { fechar(); void salvar("clonar"); }}>Salvar e clonar</ItemMenu>
                    <ItemMenu id="salvar-nova" icone={FilePlus2} onClick={() => { fechar(); void salvar("nova"); }}>Salvar e nova em branco</ItemMenu>
                  </>
                )}
              </MenuAcoes>
            </div>
            )}
    </>
  );
  // O rodapé de antes: o cartão preso ao pé da página (e do detalhe, empilhado)
  const rodapeDaPagina = (
    <div className={cn("sticky z-20", voltarNoPainel ? "bottom-0" : "bottom-0 lg:bottom-4")} data-rodape-lancamento>
      <div className="flex items-center justify-between gap-3 bg-white/95 backdrop-blur border border-surface-border rounded-card shadow-lg px-4 py-3">
        {botoesDoRodape}
      </div>
    </div>
  );
  // Editar: os cartões do painel do Editar da receita (o mesmo lançamento, a mesma tela)
  const cartao = edicao ? CARD_EDITAR : CARD, tituloCartao = edicao ? TITULO_EDITAR : TITULO;
  const blocoRateio = comRateio && (
    <BlocoRateio tipoCategoria={cfg.tipoCategoria} total={valorConta ?? 0} linhas={linhasRateio}
      onChange={(ls) => upd("rateioBase", { linhas: ls, total: valorConta ?? 0 })} onDesligar={desligarCom} />
  );
  const aoLadoDoVencimento = mostrar(encaixes.aoLadoDoVencimento, estado), naLinhaDaCategoria = mostrar(encaixes.naLinhaDaCategoria, estado);
  return (
    <ErrosDoFormulario valor={erros}>
      <div ref={erros.ref} className={edicao ? "space-y-4" : "space-y-5 pb-4"} data-form-lancamento={tipo} key={versao}>
        <ResumoDeErros />

        {mostrar(encaixes.antesDasInformacoes, estado) && <div data-encaixe="antes">{mostrar(encaixes.antesDasInformacoes, estado)}</div>}

        <section className={cartao} aria-labelledby="titulo-info-lancamento" data-bloco="informacoes">
          <h2 id="titulo-info-lancamento" className={tituloCartao}>Informações do lançamento</h2>
          {edicao ? (
            // Como no Editar do Conta Azul: contraparte, código e competência na mesma linha, com a categoria ao lado; a
            // categoria, o centro de custo e a descrição como texto, com o lápis que abre o campo
            <div className="flex flex-col-reverse md:flex-row md:items-start gap-4">
              <div className={cn("flex-1 min-w-0 grid grid-cols-2 gap-4", !estreito && (aceitaRateio ? "lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,1fr)_auto_minmax(0,1fr)]" : "lg:grid-cols-[minmax(0,1.7fr)_repeat(3,minmax(0,1fr))]"))} data-linhas-editar>
                {travar(<>{campoContraparte(largo)}{campoCodigo()}</>)}
                {campoCompetencia()}
                {/* A chave antes da categoria, como na Nova; com o rateio, ela ocupa o lugar das duas e a descrição desce */}
                {aceitaRateio && <div className={cn("col-span-2", !estreito && !comRateio && "lg:col-span-1")}><ChaveRateio ligada={f.rateio} onChange={ligarRateio} /></div>}
                {!comRateio && campoCategoria(largo)}
                {travar(campoDescricao(largo))}
                {!comRateio && campoCentro()}
                {travar(campoValor())}
                {edicao.recorrente !== undefined && <FormField label="Recorrente"><p className="text-sm text-ink py-2" data-campo-recorrente>{edicao.recorrente ? "Sim" : "Não"}</p></FormField>}
              </div>
              {edicao.recorrente !== undefined && <ValorGrande rotulo="Valor total" valor={valorConta ?? 0} />}
            </div>
          ) : (
            // Como na Nova do Conta Azul: contraparte, competência, descrição e valor na mesma linha. No celular, a
            // contraparte em cima, competência e valor lado a lado e a descrição embaixo
            <div className={cn("grid grid-cols-2 grid-flow-row-dense gap-4", !estreito && "lg:grid-flow-row lg:grid-cols-[minmax(0,25%)_180px_minmax(0,1fr)_190px]")} data-linha-contraparte>
              {campoContraparte(largo)}
              {campoCompetencia()}
              {campoDescricao(largo)}
              {campoValor()}
            </div>
          )}
          <AvisoLancarMesFechado meses={mesesDoAviso} />
          {mostrar(encaixes.aoLadoDaContraparte, estado) && (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,25%)] gap-4 max-lg:has-[>:empty]:hidden">
              <div data-encaixe="contraparte">{mostrar(encaixes.aoLadoDaContraparte, estado)}</div>
            </div>
          )}
          {/* Como no CA: a chave "Habilitar rateio" abre a linha, antes de Categoria, Centro de custo e Código */}
          {!edicao && (
            <div className={cn("grid grid-cols-2 gap-4 max-lg:items-end", estreito ? "" : aceitaRateio && naLinhaDaCategoria ? "lg:justify-start lg:grid-cols-[auto_minmax(0,25%)_minmax(0,25%)_200px] xl:grid-cols-[auto_minmax(0,25%)_minmax(0,25%)_200px_minmax(0,1fr)]" : aceitaRateio ? "lg:justify-start lg:grid-cols-[auto_minmax(0,25%)_minmax(0,25%)_200px]" : "lg:justify-start lg:grid-cols-[minmax(0,25%)_minmax(0,25%)_200px]")}>
              {aceitaRateio && <ChaveRateio ligada={f.rateio} onChange={ligarRateio} />}
              {!comRateio && campoCategoria(largo)}
              {!comRateio && campoCentro()}
              {campoCodigo(comRateio && cn(largo, !estreito && (aceitaRateio ? "lg:col-start-4" : "lg:col-start-3")))}
              {naLinhaDaCategoria && <div className={cn("col-span-2 min-w-0", !estreito && "xl:col-span-1")} data-encaixe="categoria">{naLinhaDaCategoria}</div>}
            </div>
          )}
          {!edicao && blocoRateio}
          {mostrar(encaixes.fimDasInformacoes, estado) && <div data-encaixe="informacoes">{travar(mostrar(encaixes.fimDasInformacoes, estado))}</div>}
        </section>

        {/* No Editar, o rateio é um cartão próprio, como na receita e no Conta Azul */}
        {edicao && blocoRateio && (
          <section className={cartao} aria-labelledby="titulo-rateio" data-bloco="rateio">
            <h2 id="titulo-rateio" className={tituloCartao}>Informações de categoria e centro de custo</h2>
            {blocoRateio}
          </section>
        )}

        {aceitaRetencao && (
          <section className={CARD} aria-labelledby="titulo-retencao" data-bloco="retencao">
            <h2 id="titulo-retencao" className={TITULO}>Retenções na fonte</h2>
            {!repetir && (
              <div className="w-fit -mt-3" data-reter-na-fonte>
                <ToggleSwitch checked={reter} label="Reter impostos na fonte?" dica={AJUDA_RETENCAO}
                  onChange={(v) => { setReter(v); erros.definirCampo("retencao", null); }} />
              </div>
            )}
            {repetir ? (
              <p className="text-sm text-ink-muted" data-retencao-repeticao>Com “Repetir lançamento” ligado não há retenção. Para cobrança recorrente com retenção, use o contrato.</p>
            ) : comRetencao ? (
              <FormField label="Retenções" name="retencao" rotuloOculto>
                <div className="space-y-2" data-grade-retencao-avulsa>
                  <GradeRetencoes base={f.valor ?? 0} linhas={linhasRet} editavel
                    onMudar={(k, p) => { erros.definirCampo("retencao", null); setGradeMexida(true); setLinhasRet((x) => ({ ...x, [k]: { ...x[k], ...p } })); }} />
                  {regraRet && regimeAtual ? (
                    <div className="text-xs text-ink-muted" data-regra-automatica>
                      <p className="font-medium text-ink">Regra automática da empresa (Dados fiscais):</p>
                      <ul className="list-disc pl-4">{sugestaoRet.motivos.map((m) => <li key={m}>{m}</li>)}</ul>
                      {gradeMexida && (
                        <button type="button" className="text-acento hover:underline mt-1" data-reaplicar-regra
                          onClick={() => { erros.definirCampo("retencao", null); setGradeMexida(false); }}>Aplicar a regra de novo</button>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-ink-muted">{regraRet && !f.contraparteId ? TEXTO_REGRA_SEM_CLIENTE : "Já vêm as alíquotas usuais, desmarcadas: marque só o que este cliente retém."}</p>
                  )}
                  {parcelado && <p className="text-xs text-ink-muted">As parcelas dividem o líquido.</p>}
                </div>
              </FormField>
            ) : (
              <>
                <p className="text-sm text-ink-muted" data-sem-retencao>Sem retenção: a conta sai pelo Valor.</p>
                {avisoRegra && <p className="text-xs text-atencao-texto mt-1" data-aviso-regra>{avisoRegra}</p>}
              </>
            )}
          </section>
        )}

        <section className={cartao} aria-labelledby="titulo-condicao" data-bloco="condicao">
          {/* Repetir lançamento?: no alto do cartão, logo acima do título Condição de pagamento (a posição do CA, a11) */}
          {cfg.temRepeticao && !edicao && !umaConta && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-x-5 gap-y-3" data-linha-repetir>
              <ChaveRepetir ligada={f.repetir} onChange={ligarRepeticao} />
              {repetir && (
                <FormField label="Configurações de repetição" name="repeticao" valor={f.repeticao} required className="w-full sm:max-w-md">
                  <ConfiguracaoRepeticao valor={f.repeticao} ultimas={ultimas} onChange={(c) => upd("repeticao", c)} />
                </FormField>
              )}
            </div>
          )}
          <h2 id="titulo-condicao" className={tituloCartao}>Condição de pagamento</h2>
          {travar(<div className={cn("grid gap-4", aoLadoDoVencimento ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2", estreito ? "" : aoLadoDoVencimento ? "lg:grid-cols-4" : cn("lg:justify-start", parcelado ? "lg:grid-cols-[150px_190px_190px_minmax(0,25%)_minmax(0,25%)]" : comDia ? "lg:grid-cols-[190px_190px_minmax(0,25%)_minmax(0,25%)]" : repetir || edicao || umaConta ? "lg:grid-cols-[190px_minmax(0,25%)_minmax(0,25%)]" : "lg:grid-cols-[150px_190px_minmax(0,25%)_minmax(0,25%)]"))}>
            {edicao || umaConta || repetir ? null : (
              <FormField label="Parcelamento" required>
                <Select value={String(f.parcelamento)} data-parcelamento
                  onChange={(e) => upd("parcelamento", e.target.value === "AVISTA" ? "AVISTA" : Number(e.target.value))}>
                  {OPCOES_PARCELAMENTO.map((p) => <option key={p} value={p}>{rotuloParcelamento(p)}</option>)}
                </Select>
              </FormField>
            )}
            {comDia && (
              <FormField label="Cobrar sempre no" required>
                <Select value={String(diaCobranca ?? "")} onChange={(e) => escolherDia(e.target.value)} data-dia-cobranca aria-label="Cobrar sempre no">
                  {DIAS_DO_MES.map((d) => <option key={d} value={d}>{d}º dia do mês</option>)}
                </Select>
              </FormField>
            )}
            <FormField label={parcelado || repetir ? "1º vencimento" : "Vencimento"} name="dataVencimento" valor={vencimento} required={!legado.vencimento}
              hint={destaque("dataVencimento").hint ?? (faturaDoVencimento ? `Fatura de ${rotuloMesFatura(faturaDoVencimento)}` : undefined)} className={destaque("dataVencimento").className}>
              <InputData value={vencimento} onChange={(v) => setF((x) => ({ ...x, vencimento: v, diaCobranca: "" }))} aria-label={parcelado || repetir ? "Primeiro vencimento" : "Vencimento"} />
              {tipo === "despesa" && avisoVencimentoSemBanco(vencimento) && <p className="mt-1 text-xs text-ink-muted" data-vencimento-sem-banco>{avisoVencimentoSemBanco(vencimento)}</p>}
            </FormField>
            {aoLadoDoVencimento}
            {parcelado && (
              <FormField label="Intervalo entre parcelas" name="intervalo" dica={AJUDA_INTERVALO} className="col-span-2 lg:col-span-1">
                <div className="space-y-2" data-intervalo>
                  <Select value={f.intervalo} onChange={(e) => upd("intervalo", e.target.value as Form["intervalo"])} aria-label="Intervalo entre parcelas">
                    <option value="MENSAL">Mensal, mesmo dia</option>
                    <option value="DIAS">A cada N dias</option>
                  </Select>
                  {f.intervalo === "DIAS" && (
                    <div className="flex items-center gap-2 text-sm text-ink-muted">
                      A cada
                      <Input type="number" inputMode="numeric" min={MIN_DIAS_INTERVALO} max={MAX_DIAS_INTERVALO} value={f.dias}
                        onChange={(e) => upd("dias", e.target.value)} aria-label="Dias entre as parcelas" className="w-20 text-right tabular-nums" data-intervalo-dias />
                      dias
                    </div>
                  )}
                </div>
              </FormField>
            )}
            <FormField label="Forma de pagamento" hint={destaque("forma").hint} className={cn(parcelado && "col-span-2 lg:col-span-1", destaque("forma").className)}>
              <Select value={f.forma} onChange={(e) => upd("forma", e.target.value)}>
                <option value=""></option>
                {Object.entries(LABELS_FORMA_PAGAMENTO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </FormField>
            <FormField label={cfg.rotuloConta} name="contaBancariaId" valor={f.contaBancariaId} required={comBaixa} className={aoLadoDoVencimento ? undefined : "col-span-2 lg:col-span-1"}
              hint={contaPadraoId && f.contaBancariaId === contaPadraoId ? "Conta padrão da empresa" : undefined}>
              <SeletorCadastro entidade="contas-bancarias" valor={f.contaBancariaId} vazio="" editavel onChange={(v) => upd("contaBancariaId", v)} aoConhecer={(c) => setDiasCartao(diasDoCartao(c))} nome="contaBancariaId" />
            </FormField>
          </div>)}
          {repetir && mostrar(encaixes.naRepeticao, estado) && <div data-encaixe="repeticao">{mostrar(encaixes.naRepeticao, estado)}</div>}
          {mostrar(encaixes.abaixoDaForma, estado) && <div data-encaixe="forma">{travar(mostrar(encaixes.abaixoDaForma, estado))}</div>}
          {aceitaBaixa && (
            <div className="flex flex-wrap items-start gap-x-8 gap-y-2">
              <div className="w-fit" data-baixa-ao-lancar>
                <label className={cn("inline-flex h-[38px] items-center gap-2 text-sm text-ink cursor-pointer select-none", !comBaixa && "lg:h-6")}>
                  <input type="checkbox" checked={baixado} onChange={(e) => setBaixado(e.target.checked)} data-pago />
                  {ROTULO_BAIXA[lado].chave}
                </label>
              </div>
              {comBaixa && (
                <FormField label={ROTULO_BAIXA[lado].data} name="baixaEm" valor={baixaEm} required className="w-[190px]">
                  <InputData value={baixaEm} onChange={setDiaBaixa} aria-label={ROTULO_BAIXA[lado].data} />
                </FormField>
              )}
            </div>
          )}
          {cfg.temNsu && <div className="space-y-3">
            <label className="inline-flex items-center gap-2 text-sm text-ink cursor-pointer" data-informar-nsu>
              <input type="checkbox" checked={f.informarNsu} onChange={(e) => upd("informarNsu", e.target.checked)} />
              Informar NSU?
            </label>
            {f.informarNsu && (
              <div className="max-w-xs">
                <FormField label="NSU" name="nsu" required>
                  <Input value={f.nsu} onChange={(e) => upd("nsu", e.target.value)} maxLength={MAX_NSU} autoFocus />
                </FormField>
              </div>
            )}
          </div>}
          {regra && <PreviaRepeticao regra={regra} descricao={f.descricao} valor={f.valor ?? 0} />}
          {parcelado && (
            <details className="group rounded-lg border border-surface-border" data-campo-nome="parcelas" data-parcelas-recolhidas>
              <summary className="flex items-center justify-between cursor-pointer select-none px-4 py-2.5 text-sm font-semibold text-ink">
                Parcelas ({qtd})
                <ChevronDown className="w-4 h-4 text-ink-muted transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <div className="px-3 pb-3 space-y-2">
                {plano.length
                  ? <TabelaParcelas plano={plano} total={valorConta ?? 0} onMudar={mudarLinha} descricao={f.descricao.trim()} />
                  : <p className="text-sm text-ink-muted px-1" data-parcelar-sem-valor>Informe o valor e o 1º vencimento para ver as parcelas.</p>}
                {motivoPlano && <p role="alert" className="text-xs text-atrasado-texto font-medium" data-motivo-plano>{motivoPlano}</p>}
              </div>
            </details>
          )}
          {/* Observações e Anexo no pé do mesmo cartão, em duas abas, como no Conta Azul */}
          {cfg.temAnexo ? (
            <div className="pt-1" data-bloco="observacoes">
              <AbasObservacoesAnexo qtdAnexos={edicao ? qtdAnexosConta : anexos.length} errosAnexo={erros.erroDe("anexos") ? 1 : 0}
                observacoes={travar(campoObservacoes)}
                anexo={edicao
                  ? <div data-aba-anexo><AnexosDaConta contaId={edicao.id} rota={cfg.rota} onQuantidade={setQtdAnexosConta} /></div>
                  : (
                  <div className="space-y-3" data-aba-anexo>
                    <FormField label="Anexo" name="anexos" rotuloOculto>
                      <EscolherAnexos onEscolher={escolherAnexos} ocupado={salvando} />
                    </FormField>
                    <ListaAnexos itens={anexos.map((a, i) => ({ chave: String(i), nome: a.name, tamanho: a.size, tipo: a.type }))}
                      onRemover={salvando ? undefined : (chave) => setAnexos((xs) => xs.filter((_, i) => String(i) !== chave))} />
                  </div>
                )} />
            </div>
          ) : <div className="pt-1" data-bloco="observacoes">{campoObservacoes}</div>}
        </section>

        {/* Rodapé fixo: Voltar e Salvar ▾ (salvar e clonar, salvar e nova em branco) */}
        {/* PR E: empilhado no detalhe, o rodapé fica no pé do painel (bottom-0) e o Voltar volta um nível */}
        {/* No celular, bottom-0: o sticky conta a partir do padding do <main> (pb-24, que já passa da barra de baixo). Com
            bottom-20 ele subia mais 80px e, no fim da rolagem, cobria o fim do último cartão (a aba Anexo) */}
                {/* Na tela cheia, o rodapé fixo dela (Voltar à esquerda e Salvar à direita, nas bordas do conteúdo) */}
        {/* No painel do detalhe, o pé dele: a mesma faixa da largura da tela */}
        {voltarNoPainel ? (
          <RodapeDoPainel fora={rodapeDaPagina}>
            <div className="flex w-full items-center justify-between gap-3" data-rodape-lancamento="painel">{botoesDoRodape}</div>
          </RodapeDoPainel>
        ) : (
          <RodapeTelaCheia fora={rodapeDaPagina}>
            <div className="flex items-center justify-between gap-3" data-rodape-lancamento="tela-cheia">{botoesDoRodape}</div>
          </RodapeTelaCheia>
        )}
      </div>
    </ErrosDoFormulario>
  );
}

const CARD = "bg-white rounded-card shadow-card border border-surface-border p-5 sm:p-6 space-y-5";
/** O título do bloco, com a linha que o separa dos campos (como no Conta Azul) */
const TITULO = "text-base font-semibold text-ink border-b border-surface-linha pb-3";
/** Os cartões do Editar: os do painel (Bloco, em detalhe/painel-detalhe.tsx) */
const CARD_EDITAR = "bg-white border border-surface-border rounded-card px-4 sm:px-5 py-4 space-y-4";
const TITULO_EDITAR = "font-display text-base font-semibold text-ink border-b border-surface-linha pb-3";
