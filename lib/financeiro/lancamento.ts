/**
 * O LANÇAMENTO COMUM (receita e despesa): o que o tipo decide no formulário único
 * (components/financeiro/lancamento/form-lancamento.tsx). Pedido da sessão de Contas a pagar,
 * docs/contas-pagar/componente-comum.md, itens 1 e 2: um componente só, com o tipo como parâmetro, e nenhuma lógica
 * de despesa dentro dele. O que só a despesa tem (pedido de compra, obra, linha digitável, valor a confirmar) entra
 * pelos encaixes do componente.
 *
 * Puro: a tela e os testes leem daqui.
 */
import { principalDoRateio, type LinhaRateio } from "@/lib/financeiro/rateio";
import type { RotaContas } from "@/lib/financeiro/anexos-receber";
import type { ConfigRepeticao } from "@/lib/financeiro/recorrencia";

export type TipoLancamento = "receita" | "despesa";

export interface ConfigLancamento {
  /** "Nova receita" / "Nova despesa" */
  titulo: string;
  /** Rótulo da contraparte: Cliente (receita) ou Fornecedor (despesa) */
  contraparte: string;
  contraparteObrigatoria: boolean;
  /** O nome do campo na rota (o erro do servidor cai no campo certo) */
  campoContraparte: "clienteId" | "fornecedorId";
  /** O tipo da categoria no plano de categorias */
  tipoCategoria: "RECEITA" | "DESPESA";
  /** "Conta de recebimento" / "Conta de pagamento" */
  rotuloConta: string;
  /** Informar NSU: só na receita (o comprovante da maquininha) */
  temNsu: boolean;
  /**
   * Habilitar rateio (docs/contas-receber/proposta.md, 1.6): a receita grava desde o PR 3 do receber; a despesa, desde o
   * P3 do contas a pagar (docs/contas-pagar/p3-rateio.md).
   */
  temRateio: boolean;
  /**
   * A aba "Anexo" (PR 5): PDF e imagem, enviados depois que a conta é criada. A receita grava em conta_receber_anexos;
   * a despesa, desde o P5 do contas a pagar, em conta_pagar_anexos (docs/contas-pagar/p5-anexo.md).
   */
  temAnexo: boolean;
  /**
   * Repetir lançamento (docs/contas-receber/proposta.md, 1.4; PR 4): a receita cria a regra com todas as ocorrências.
   * A despesa também, desde o P4 do contas a pagar (docs/contas-pagar/p4-repeticao.md), nas regras dela.
   */
  temRepeticao: boolean;
  /** "receitas" / "despesas" (o aviso de salvar a repetição) */
  plural: string;
  /** A rota que grava e a lista para onde Salvar volta */
  rota: RotaContas;
  lista: string;
  ajudaCodigo: string;
  /** Os avisos ao salvar */
  avisoUma: string;
  avisoErro: string;
  /** A mensagem do campo da contraparte vazio (só quando é obrigatória) */
  erroContraparte: string;
}

export const CONFIG_LANCAMENTO: Record<TipoLancamento, ConfigLancamento> = {
  receita: {
    titulo: "Nova receita",
    contraparte: "Cliente",
    contraparteObrigatoria: true,
    campoContraparte: "clienteId",
    tipoCategoria: "RECEITA",
    rotuloConta: "Conta de recebimento",
    temNsu: true,
    temRateio: true,
    temAnexo: true,
    temRepeticao: true,
    plural: "receitas",
    rota: "/api/contas-receber",
    lista: "/financeiro/contas-receber",
    ajudaCodigo: "Número que o cliente usa para identificar a cobrança, como o pedido de compra.",
    avisoUma: "Receita criada.",
    avisoErro: "Não foi possível criar a receita. Tente de novo.",
    erroContraparte: "Selecione o cliente.",
  },
  despesa: {
    titulo: "Nova despesa",
    contraparte: "Fornecedor",
    contraparteObrigatoria: false,
    campoContraparte: "fornecedorId",
    tipoCategoria: "DESPESA",
    rotuloConta: "Conta de pagamento",
    temNsu: false,
    temRateio: true,
    // P5 do contas a pagar: a aba Anexo grava em conta_pagar_anexos
    temAnexo: true,
    // P4 do contas a pagar: a despesa usa a repetição com fim do módulo comum
    temRepeticao: true,
    plural: "despesas",
    rota: "/api/contas-pagar",
    lista: "/financeiro/contas-pagar",
    ajudaCodigo: "Número que identifica a conta no fornecedor, como o da nota ou do pedido.",
    avisoUma: "Despesa criada.",
    avisoErro: "Não foi possível criar a despesa. Tente de novo.",
    erroContraparte: "Selecione o fornecedor.",
  },
};

/** "3 parcelas criadas." (os dois lados) */
export const avisoParcelas = (n: number) => `${n} parcelas criadas.`;

/** O que a tela tem na hora de gravar (o mesmo nos dois tipos) */
export interface DadosLancamento {
  contraparteId: string;
  competencia: string;
  descricao: string;
  valor: number;
  categoriaId: string;
  centroCustoId: string;
  codigoReferencia: string;
  vencimento: string;
  formaPagamento: string;
  contaBancariaId: string;
  /** Só a receita manda; na despesa fica vazio */
  nsu: string | null;
  observacao: string;
  /** As parcelas, quando parcelado */
  parcelas?: { valor: number; vencimento: string }[];
  /** O rateio, quando ligado (duas linhas ou mais) */
  rateio?: LinhaRateio[];
  /** A repetição, quando ligada: o vencimento é o da 1ª ocorrência e a competência, a da 1ª */
  repeticao?: ConfigRepeticao & { diaVencimento?: number };
}

/**
 * O corpo do POST de cada tipo. A receita grava em /api/contas-receber (cliente, valor). A despesa, nos nomes de
 * /api/contas-pagar (fornecedor opcional, valorTotal); a competência, o código, a conta de pagamento e as parcelas
 * entram na rota da despesa quando a sessão de Contas a pagar ligar a Nova despesa neste formulário (P0 e P1 de
 * docs/contas-pagar/proposta.md). `extras`: o que veio dos encaixes da despesa (pedido de compra, obra, boleto).
 * Com rateio, a categoria e o centro do corpo são os da maior linha (os mesmos que o servidor grava na conta) e o
 * rateio vai inteiro, nos dois tipos.
 */
export function corpoDoLancamento(tipo: TipoLancamento, d: DadosLancamento, extras: Record<string, unknown> = {}): Record<string, unknown> {
  const principal = d.rateio ? principalDoRateio(d.rateio) : null;
  const comum = {
    dataCompetencia: d.competencia,
    descricao: d.descricao.trim(),
    categoriaId: (principal ? principal.categoriaId : d.categoriaId) || null,
    centroCustoId: (principal ? principal.centroCustoId : d.centroCustoId) || null,
    codigoReferencia: d.codigoReferencia.trim() || null,
    dataVencimento: d.vencimento,
    formaPagamento: d.formaPagamento || null,
    contaBancariaId: d.contaBancariaId || null,
    observacao: d.observacao.trim() || null,
    ...(d.parcelas && { parcelas: d.parcelas }),
    ...(d.rateio && { rateio: d.rateio }),
    ...(d.repeticao && { repeticao: { ...d.repeticao, primeiroVencimento: d.vencimento } }),
  };
  if (tipo === "receita") return { clienteId: d.contraparteId, valor: d.valor, nsu: d.nsu?.trim() || null, ...comum, ...extras };
  return { ...contraparteDaDespesa(d.contraparteId), valorTotal: d.valor, ...comum, ...extras };
}

/* ───────────────────────── O colaborador no seletor de fornecedor (proposta 1.4) ───────────────────────── */

/**
 * O seletor de Fornecedor da despesa mostra os colaboradores (salário, pró-labore) num grupo próprio, no fim. O valor
 * do colaborador leva este prefixo, para não se confundir com o id de um fornecedor; a conta grava `tecnico_id`.
 */
export const PREFIXO_COLABORADOR = "colaborador:";
export const SECAO_COLABORADORES = "Colaboradores";
export const valorDoColaborador = (tecnicoId: string) => `${PREFIXO_COLABORADOR}${tecnicoId}`;

/**
 * Cadastro único, fase 2 (22/12): quem é só Cliente aparece no seletor de Fornecedor da Nova despesa, no grupo
 * "Outros cadastros". O valor leva este prefixo; ao salvar, o cadastro ganha a etiqueta Fornecedor (POST da conta).
 */
export const PREFIXO_CADASTRO_CLIENTE = "cadastro:";
export const SECAO_OUTROS_CADASTROS = "Outros cadastros (só Cliente)";
export const valorDoCadastroCliente = (clienteId: string) => `${PREFIXO_CADASTRO_CLIENTE}${clienteId}`;

/** As opções do grupo "Outros cadastros", depois dos fornecedores */
export function opcoesOutrosCadastros(cadastros: readonly { id: string; nome: string; documento?: string | null }[]) {
  return cadastros.map((c) => ({
    value: valorDoCadastroCliente(c.id),
    label: `${c.nome} (Cliente)`,
    secao: SECAO_OUTROS_CADASTROS,
    atributos: { "data-outro-cadastro": c.id },
  }));
}

/** O que a contraparte da despesa grava: o fornecedor, o colaborador ou nenhum dos dois (fornecedor opcional) */
export function contraparteDaDespesa(valor: string | null | undefined): { fornecedorId: string | null; tecnicoId: string | null; cadastroClienteId?: string } {
  const v = (valor ?? "").trim();
  if (v.startsWith(PREFIXO_COLABORADOR)) return { fornecedorId: null, tecnicoId: v.slice(PREFIXO_COLABORADOR.length) || null };
  if (v.startsWith(PREFIXO_CADASTRO_CLIENTE)) return { fornecedorId: null, tecnicoId: null, cadastroClienteId: v.slice(PREFIXO_CADASTRO_CLIENTE.length) };
  return { fornecedorId: v || null, tecnicoId: null };
}

/** O valor do seletor para uma conta que já existe: o fornecedor dela, ou o colaborador quando não há fornecedor */
export const contraparteDaConta = (c: { fornecedorId?: string | null; tecnicoId?: string | null }) =>
  c.fornecedorId ? c.fornecedorId : c.tecnicoId ? valorDoColaborador(c.tecnicoId) : "";

/** As opções do grupo Colaboradores, no fim da lista (o inativo só aparece quando é o da conta) */
export function opcoesColaboradores(colaboradores: readonly { id: string; nome: string; ativo?: boolean | null }[], atual?: string | null) {
  return colaboradores
    .filter((c) => c.ativo !== false || valorDoColaborador(c.id) === atual)
    .map((c) => ({
      value: valorDoColaborador(c.id),
      label: c.ativo === false ? `${c.nome} (inativo)` : c.nome,
      inativo: c.ativo === false,
      secao: SECAO_COLABORADORES,
      atributos: { "data-colaborador": c.id },
    }));
}

/**
 * O campo Obra no Editar da despesa (Projetos O-3, o custo real da obra): com o módulo e a permissão de ver obras, e só
 * na conta lançada à mão. A conta da nota, da compra de um pedido da obra, do
 * reembolso e do colaborador não leva obra.
 */
export function aceitaObraNoEditar(
  c: { notaCompraId?: string | null; recebimentoCompra?: { pedido: { projetoId: string | null } } | null; reembolsoTipo?: string | null; tecnicoId?: string | null; despesaCampo?: { id: string } | null }, comProjetos: boolean, podeVerObras: boolean,
): boolean {
  // A mesma regra do servidor (contaAceitaObra): a da despesa de campo também não leva obra
  return comProjetos && podeVerObras && !c.notaCompraId && !c.recebimentoCompra?.pedido.projetoId && !c.reembolsoTipo && !c.tecnicoId && !c.despesaCampo;
}

/**
 * A conta é de REEMBOLSO de despesa de campo (a do bolso do colaborador): a ligada a uma despesa paga do bolso, ou a do
 * reembolso agrupado. A conta da despesa PAGA PELA EMPRESA (cartão ou dinheiro da empresa) não é reembolso: o
 * fornecedor (o posto, a loja) se escolhe como em qualquer despesa.
 */
export function ehReembolsoDeCampo(c: { despesaCampo?: { pagamento: string } | null; _count?: { despesasReembolso: number } }): boolean {
  return (!!c.despesaCampo && c.despesaCampo.pagamento !== "EMPRESA") || (c._count?.despesasReembolso ?? 0) > 0;
}

/**
 * A contraparte que o Editar não troca: a conta da nota fica com o fornecedor da nota, a de reembolso e a de comissão com o
 * colaborador delas (o vínculo é o que liga a conta à origem). As outras trocam como na Nova despesa.
 */
export function motivoContraparteTravada(c: {
  notaCompraId?: string | null; reembolsoTipo?: string | null; deDespesaCampo?: boolean; deComissao?: boolean;
}): string | null {
  if (c.notaCompraId) return "A conta da nota de compra fica com o fornecedor da nota.";
  if (c.reembolsoTipo || c.deDespesaCampo) return "A conta de reembolso fica com o colaborador do reembolso.";
  if (c.deComissao) return "A conta da comissão fica com o colaborador da comissão.";
  return null;
}

/* ───────────────────────── O botão Nova receita ▾ (pergunta 9, Edione 09/12, 23:25) ───────────────────────── */

/**
 * O menu do botão, como no Conta Azul: Receita de serviço, Receita de produto e Receita diversa. Cada opção leva a
 * um lugar que existe no Frivo:
 *  - serviço: a venda de serviço com nota nasce do Faturar da OS (ou do orçamento). A opção abre a fila
 *    "OS a faturar" (lib/os/a-faturar.ts), de onde sai o Faturar;
 *  - produto: o Frivo não emite nota de produto. A opção abre a receita diversa já com a categoria de venda de
 *    produtos (`?receita=produto`), quando a empresa tem uma;
 *  - diversa: o formulário da Nova receita.
 */
export type OpcaoNovaReceita = "SERVICO" | "PRODUTO" | "DIVERSA";
export const PARAM_RECEITA_PRODUTO = "produto";

/** A categoria sugerida para a receita de produto: a "Receita de Produtos" do plano padrão, ou uma de nome parecido */
const NOMES_PRODUTO = ["receita de produtos", "venda de produtos", "receita de produto", "venda de produto", "produtos"];
const chave = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export function categoriaDeProduto<T extends { id: string; nome: string; ativo?: boolean | null; tipo?: string | null; grupo?: boolean | null }>(
  categorias: readonly T[],
): T | null {
  const candidatas = categorias.filter((c) => c.ativo !== false && !c.grupo && c.tipo !== "DESPESA");
  for (const nome of NOMES_PRODUTO) {
    const achou = candidatas.find((c) => chave(c.nome) === nome);
    if (achou) return achou;
  }
  return null;
}

/** A ⓘ de Categoria e de Centro de custo nos formulários de receita e despesa (as que o Conta Azul tem) */
export const AJUDA_CATEGORIA = "Classifica o lançamento no DRE e nos relatórios por categoria.";
export const AJUDA_CENTRO = "Separa receitas e despesas por área, obra ou equipe nos relatórios.";
