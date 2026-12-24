/**
 * Plano de categorias financeiras (Contas a receber, PR 2; docs/contas-receber/proposta.md, seção 1.5).
 * Puro (sem Prisma): usado pela tela, pelos seletores, pelo servidor, pelo script de uso e pelos testes.
 *
 * - Dois planos, receita e despesa, cada um com GRUPOS numerados ("3.01 …") e CATEGORIAS dentro. A conta usa
 *   sempre a categoria; o grupo só agrupa.
 * - Categoria sem tipo (as que existiam antes do plano) fica "A classificar" e aparece nos DOIS lados, no fim
 *   do seletor, até alguém classificar na tela.
 * - O plano padrão segue a estrutura de grupos e a numeração que a equipe já usa; a empresa nova recebe ao
 *   nascer e a que já existe recebe pelo botão "Criar o plano padrão". Tudo pode ser renomeado ou apagado.
 */

export type TipoCategoria = "RECEITA" | "DESPESA";
export const TIPOS_CATEGORIA: readonly TipoCategoria[] = ["RECEITA", "DESPESA"];
export const ROTULO_TIPO: Record<TipoCategoria, string> = { RECEITA: "Receita", DESPESA: "Despesa" };
/** "Categoria de receita", "Grupo de despesa" */
export const deTipo = (t: TipoCategoria) => (t === "RECEITA" ? "de receita" : "de despesa");
export const ehTipoCategoria = (v: unknown): v is TipoCategoria => v === "RECEITA" || v === "DESPESA";

export const ROTULO_A_CLASSIFICAR = "A classificar";
export const MAX_CODIGO = 20;

/* ───────────────────────── Plano padrão ───────────────────────── */

export interface GrupoPadrao { tipo: TipoCategoria; codigo: string; nome: string; categorias: readonly string[] }

export const PLANO_PADRAO: readonly GrupoPadrao[] = [
  { tipo: "RECEITA", codigo: "3.01", nome: "Receitas de Vendas e de Serviços", categorias: ["Receita de Produtos", "Receitas de Serviços"] },
  { tipo: "RECEITA", codigo: "3.02", nome: "Receitas Financeiras", categorias: ["Rendimentos de Aplicações"] },
  {
    tipo: "RECEITA", codigo: "3.03", nome: "Outras Receitas e Entradas", categorias: [
      "Adiantamentos para futuros Aumentos de Capital - AFAC", "Descontos financeiros obtidos", "Descontos incondicionais obtidos",
      "Devoluções de Valores", "Empréstimos de Bancos", "Empréstimos de Instituições", "Empréstimos de Sócios",
      "Integralização de Capital Social", "Juros recebidos", "Multas recebidas", "Receitas a Identificar",
    ],
  },
  { tipo: "DESPESA", codigo: "4.01", nome: "Impostos sobre Vendas e sobre Serviços", categorias: ["Impostos retidos em vendas", "Simples Nacional - DAS"] },
  {
    tipo: "DESPESA", codigo: "4.02", nome: "Despesas com Vendas e Serviços", categorias: [
      "Comissões de Vendedores", "Descontos incondicionais concedidos", "Despesas com Prestadores de Serviços", "Fretes pagos",
      "Materiais Aplicados na Prestação de Serviços",
    ],
  },
  {
    tipo: "DESPESA", codigo: "4.03", nome: "Despesas com Salários e Encargos", categorias: [
      "13º Salário - 1ª Parcela", "13º Salário - 2ª Parcela", "Adiantamento Salarial", "Férias", "FGTS e Multa de FGTS",
      "INSS sobre Salários - GPS", "IRRF s/ Salários - DARF 0561", "PLR - Participação nos Lucros e Resultados",
      "Remuneração de Autônomos", "Remuneração de Estagiários", "Rescisões", "Salários",
    ],
  },
  {
    tipo: "DESPESA", codigo: "4.04", nome: "Despesas com Colaboradores", categorias: [
      "Comissões de Serviços / Obras", "Confraternizações", "Contribuição Sindical", "Cursos e Treinamentos", "Exames Médicos",
      "Farmácia", "Gratificações e Benefícios", "Hora Extra", "Plano de Saúde Colaboradores", "Plano Odontológico Colaboradores",
      "Seguro de Vida", "Uniformes", "Vale-Alimentação", "Vale-Transporte",
    ],
  },
  {
    tipo: "DESPESA", codigo: "4.05", nome: "Despesas Administrativas", categorias: [
      "Anuidades, Taxas, Tarifas em Conselhos e Órgãos", "Bens de Pequeno Valor", "Cartório", "Copa e Cozinha", "Correios",
      "Honorários Advocatícios", "Honorários Consultoria", "Honorários Contábeis", "Honorários (outros)", "Lanches e Refeições",
      "Manutenção de Equipamentos", "Materiais de Escritório", "Materiais de Limpeza e de Higiene", "Retenção - Darf 1708 - IRRF",
      "Retenção - Darf 5952 - PIS/COFINS/CSLL", "Retenção - GPS 2631 - INSS", "Retenção - ISS Serviços Tomados",
      "Sistemas e assinaturas", "Telefonia e Internet", "Telefonia Móvel", "Transporte Urbano (táxi, Uber)",
    ],
  },
  { tipo: "DESPESA", codigo: "4.06", nome: "Despesas Comerciais", categorias: ["Brindes para Clientes", "Cartão de Crédito", "Marketing e Publicidade", "Viagens e Representações"] },
  {
    tipo: "DESPESA", codigo: "4.07", nome: "Despesas com Imóvel", categorias: [
      "Água e Saneamento", "Aluguel", "Alvará de Funcionamento", "Condomínio", "Energia Elétrica", "IPTU", "Manutenção Predial",
      "Retenção - Darf 3208 - IRRF Aluguel", "Seguro de Imóveis", "Taxa de Lixo", "Vigilância e Segurança Patrimonial",
    ],
  },
  {
    tipo: "DESPESA", codigo: "4.08", nome: "Despesas com Veículos", categorias: [
      "Combustíveis", "Estacionamento", "IPVA / DPVAT / Licenciamento", "Manutenção de Veículos", "Multas de Trânsito", "Pedágios",
      "Seguros de Veículos",
    ],
  },
  {
    tipo: "DESPESA", codigo: "4.09", nome: "Despesas com Diretoria", categorias: [
      "Antecipação de Lucros", "Aquisição de cotas (sócio)", "Despesas Pessoais dos Sócios", "INSS sobre Pró-labore - GPS",
      "IRRF sobre Pró-labore - Darf", "Plano de Saúde Sócios", "Plano Odontológico Sócios", "Pró-labore",
    ],
  },
  {
    tipo: "DESPESA", codigo: "4.10", nome: "Despesas Financeiras", categorias: [
      "Aplicações em Investimentos para Rendimentos", "Descontos financeiros concedidos", "Impostos sobre Aplicações", "Juros pagos",
      "Multas pagas", "Tarifas Bancárias", "Tarifas de Boletos", "Tarifas de Cartões de Crédito", "Tarifas DOC / TED", "Tarifas / Taxas",
    ],
  },
  { tipo: "DESPESA", codigo: "4.11", nome: "Outras Despesas", categorias: ["Despesas a identificar", "Empréstimos Fornecidos", "Perdas"] },
  {
    tipo: "DESPESA", codigo: "5.01", nome: "Bens Imobilizados da Empresa", categorias: [
      "Benfeitorias em Bens de Terceiros", "Computadores e Periféricos", "Construções em Andamento - Imóvel Próprio",
      "Edifícios e Construções", "Leasing - Imóveis", "Leasing - Máquinas, Equipamentos e Instalações Industriais",
      "Leasing - Móveis, Utensílios e Instalações Administrativos", "Leasing - Móveis, Utensílios e Instalações Comerciais",
      "Leasing - Outras Imobilizações", "Leasing - Veículos", "Máquinas, Equipamentos e Instalações Industriais",
      "Móveis, Utensílios e Instalações Administrativos", "Móveis, Utensílios e Instalações Comerciais",
      "Outras Imobilizações por Aquisição", "Software / Licença de Uso", "Terrenos", "Veículos",
    ],
  },
  {
    tipo: "DESPESA", codigo: "5.02", nome: "Empréstimos e Financiamentos", categorias: [
      "Empréstimos de Bancos", "Empréstimos de Outras Instituições", "Empréstimos de Sócios", "Juros Conta Garantida",
    ],
  },
  { tipo: "DESPESA", codigo: "5.03", nome: "Parcelamentos e Dívidas", categorias: ["Parcelamento do Simples Nacional"] },
];

/** Nome comparável: sem acento, sem caixa, espaços únicos ("Juros  Recebidos" = "juros recebidos") */
export const chaveCategoria = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/* ───────────────────────── Categorias padrão (operações) ───────────────────────── */

export type SecaoOperacao = "FRIVO" | "FRIVO_DESPESA" | "FINANCEIRA";

export interface OperacaoPadrao {
  id: string;
  rotulo: string;
  tipo: TipoCategoria;
  secao: SecaoOperacao;
  /** O ⓘ da operação: quando a categoria entra */
  ajuda: string;
  /** Nome da categoria do plano padrão sugerida quando nada foi configurado */
  sugestao?: string;
  /** Nada no financeiro lê a categoria desta operação: fica fora da tela (o que já está gravado continua no banco) */
  semUso?: true;
}

/**
 * Lançamentos automáticos do Frivo (valem já: a conta nasce com a categoria configurada), as despesas
 * automáticas (valem desde o P2 do contas a pagar; a nota de compra usa antes a categoria aprendida do fornecedor,
 * e a despesa de campo o mapa de Configurações) e as operações financeiras na ordem da tela de lá (juros, multa, desconto e tarifa: a DRE e a
 * competência leem a categoria na hora). As marcadas com `semUso` ninguém lê: a perda e a retenção têm linha própria.
 */
export const OPERACOES_PADRAO: readonly OperacaoPadrao[] = [
  { id: "CONTRATO", rotulo: "Mensalidade de contrato", tipo: "RECEITA", secao: "FRIVO", ajuda: "A cobrança que o contrato gera a cada período, quando o contrato não tem categoria própria." },
  { id: "MEDICAO", rotulo: "Medição aprovada", tipo: "RECEITA", secao: "FRIVO", ajuda: "A conta a receber criada quando a medição é aprovada." },
  { id: "ORCAMENTO", rotulo: "Orçamento aprovado", tipo: "RECEITA", secao: "FRIVO", ajuda: "A conta a receber criada quando o orçamento é aprovado." },
  { id: "VENDA_PRODUTO", rotulo: "Venda só de produtos", tipo: "RECEITA", secao: "FRIVO", ajuda: "A cobrança do orçamento, da venda ou da medição sem nenhum serviço. O frete acompanha.", sugestao: "Receita de Produtos" },
  { id: "OBRA", rotulo: "Recebimento de obra", tipo: "RECEITA", secao: "FRIVO", ajuda: "A conta a receber das etapas de uma obra." },
  { id: "NOTA_COMPRA", rotulo: "Nota de compra", tipo: "DESPESA", secao: "FRIVO_DESPESA", ajuda: "A conta a pagar da nota lançada em Compras, quando o fornecedor não tem categoria." },
  { id: "DESPESA_CAMPO", rotulo: "Despesa de campo", tipo: "DESPESA", secao: "FRIVO_DESPESA", ajuda: "O gasto do técnico aprovado para reembolso, sem categoria escolhida." },
  { id: "VEICULO", rotulo: "Despesa de veículo", tipo: "DESPESA", secao: "FRIVO_DESPESA", ajuda: "Combustível, manutenção e multa lançados na ficha do veículo." },
  { id: "COMISSAO", rotulo: "Fechamento de comissão", tipo: "DESPESA", secao: "FRIVO_DESPESA", ajuda: "A conta a pagar do fechamento de comissão." },
  { id: "FRETES_RECEBIDOS", rotulo: "Fretes recebidos", tipo: "RECEITA", secao: "FINANCEIRA", ajuda: "O frete cobrado do cliente na venda.", sugestao: "Receita de Produtos", semUso: true },
  { id: "FRETES_PAGOS", rotulo: "Fretes pagos", tipo: "DESPESA", secao: "FINANCEIRA", ajuda: "O frete pago ao fornecedor ou à transportadora.", sugestao: "Fretes pagos", semUso: true },
  { id: "IMPOSTOS_RETIDOS_VENDAS", rotulo: "Impostos retidos em vendas", tipo: "DESPESA", secao: "FINANCEIRA", ajuda: "ISS, INSS, IR, PIS, Cofins e CSLL que o cliente desconta ao pagar a nota.", sugestao: "Impostos retidos em vendas", semUso: true },
  { id: "DESCONTOS_INCONDICIONAIS_OBTIDOS", rotulo: "Descontos incondicionais obtidos", tipo: "RECEITA", secao: "FINANCEIRA", ajuda: "O desconto que o fornecedor dá na própria nota de compra.", sugestao: "Descontos incondicionais obtidos", semUso: true },
  { id: "DESCONTOS_INCONDICIONAIS_CONCEDIDOS", rotulo: "Descontos incondicionais concedidos", tipo: "DESPESA", secao: "FINANCEIRA", ajuda: "O desconto dado ao cliente na própria venda, sem depender do pagamento.", sugestao: "Descontos incondicionais concedidos", semUso: true },
  { id: "DESCONTOS_FINANCEIROS_OBTIDOS", rotulo: "Descontos financeiros obtidos", tipo: "RECEITA", secao: "FINANCEIRA", ajuda: "O desconto recebido ao pagar uma conta, como o de pagamento antecipado.", sugestao: "Descontos financeiros obtidos" },
  { id: "DESCONTOS_FINANCEIROS_CONCEDIDOS", rotulo: "Descontos financeiros concedidos", tipo: "DESPESA", secao: "FINANCEIRA", ajuda: "O desconto dado ao cliente na hora do recebimento.", sugestao: "Descontos financeiros concedidos" },
  { id: "MULTAS_RECEBIDAS", rotulo: "Multas recebidas", tipo: "RECEITA", secao: "FINANCEIRA", ajuda: "A multa que o cliente paga por atraso.", sugestao: "Multas recebidas" },
  { id: "MULTAS_PAGAS", rotulo: "Multas pagas", tipo: "DESPESA", secao: "FINANCEIRA", ajuda: "A multa paga por atraso em uma conta a pagar.", sugestao: "Multas pagas" },
  { id: "JUROS_RECEBIDOS", rotulo: "Juros recebidos", tipo: "RECEITA", secao: "FINANCEIRA", ajuda: "Os juros que o cliente paga por atraso.", sugestao: "Juros recebidos" },
  { id: "JUROS_PAGOS", rotulo: "Juros pagos", tipo: "DESPESA", secao: "FINANCEIRA", ajuda: "Os juros pagos por atraso em uma conta a pagar.", sugestao: "Juros pagos" },
  { id: "TARIFAS", rotulo: "Tarifas", tipo: "DESPESA", secao: "FINANCEIRA", ajuda: "A tarifa do banco, do boleto ou do cartão descontada na baixa.", sugestao: "Tarifas / Taxas" },
  { id: "PERDAS", rotulo: "Perdas", tipo: "DESPESA", secao: "FINANCEIRA", ajuda: "O valor a receber marcado como perdido.", sugestao: "Perdas", semUso: true },
];
/** Só peças: tem produto e nenhum serviço nem despesa (o frete acompanha o produto) */
export const soDeProdutos = (v: { servicos: number; produtos: number; outrasDespesas: number }) => v.produtos > 0 && v.servicos === 0 && v.outrasDespesas === 0;
export type IdOperacao = (typeof OPERACOES_PADRAO)[number]["id"];
/** As operações que a tela mostra: só as que alguém lê */
export const OPERACOES_DA_TELA: readonly OperacaoPadrao[] = OPERACOES_PADRAO.filter((o) => !o.semUso);
export const operacaoPadrao = (id: string) => OPERACOES_PADRAO.find((o) => o.id === id) ?? null;

/* ───────────────────────── A categoria como a tela e o seletor veem ───────────────────────── */

export interface CategoriaPlano {
  id: string;
  nome: string;
  cor?: string | null;
  ativo?: boolean | null;
  tipo?: string | null;
  grupo?: boolean | null;
  grupoId?: string | null;
  codigo?: string | null;
}

/** "3.01" < "3.02" < "3.10" < "4.01"; sem código vai para o fim */
export function compararCodigo(a: string | null | undefined, b: string | null | undefined): number {
  if (!a || !b) return a ? -1 : b ? 1 : 0;
  const pa = a.split(".").map((p) => Number(p) || 0), pb = b.split(".").map((p) => Number(p) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? -1) - (pb[i] ?? -1);
    if (d) return d;
  }
  return a.localeCompare(b);
}

const porNome = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" });

/** "3.01 Receitas de Vendas e de Serviços" */
export const rotuloGrupo = (g: Pick<CategoriaPlano, "codigo" | "nome">) => (g.codigo ? `${g.codigo} ${g.nome}` : g.nome);

export interface GrupoArvore<T extends CategoriaPlano> { grupo: T; categorias: T[] }
export interface Arvore<T extends CategoriaPlano> {
  grupos: GrupoArvore<T>[];
  /** Categorias do tipo fora de qualquer grupo (criadas sem grupo, ou cujo grupo é de outro tipo) */
  semGrupo: T[];
}

/**
 * A árvore de um tipo para a tela: grupos em ordem de código, categorias em ordem de nome. `busca` filtra pelo
 * nome (sem acento): o grupo aparece se ele ou alguma categoria dele bater, e aí mostra só as que batem (ou
 * todas, se foi o grupo que bateu). Inativas só com `inativas`.
 */
/** O filtro de situação da tela, como nas outras listas de Configurações (Ativas / Inativas / Todas). */
export type SituacaoCategoria = "ativas" | "inativas" | "todas";

const passaSituacao = (c: CategoriaPlano, s: SituacaoCategoria) =>
  s === "todas" || (s === "inativas" ? c.ativo === false : c.ativo !== false);

/**
 * A árvore de um tipo. `situacao` (padrão "ativas"; `inativas: true`, o nome antigo, vale "todas"): em "inativas",
 * o grupo aparece se ele mesmo estiver inativo ou tiver categoria inativa dentro, e só com as inativas.
 */
export function arvoreDoTipo<T extends CategoriaPlano>(itens: readonly T[], tipo: TipoCategoria, opts: { busca?: string; inativas?: boolean; situacao?: SituacaoCategoria } = {}): Arvore<T> {
  const situacao = opts.situacao ?? (opts.inativas ? "todas" : "ativas");
  const q = chaveCategoria(opts.busca ?? "");
  const bate = (c: T) => !q || chaveCategoria(c.nome).includes(q) || (!!c.codigo && c.codigo.includes(q));
  const doTipo = itens.filter((c) => c.tipo === tipo);
  // Em "inativas" todos os grupos entram (a categoria inativa fica no grupo dela, mesmo ativo); nos outros, só os que passam
  const grupos = doTipo.filter((c) => c.grupo && (situacao === "inativas" || passaSituacao(c, situacao)))
    .sort((a, b) => compararCodigo(a.codigo, b.codigo) || porNome(a, b));
  const categorias = doTipo.filter((c) => !c.grupo && passaSituacao(c, situacao));
  const ids = new Set(grupos.map((g) => g.id));
  const resultado: GrupoArvore<T>[] = [];
  for (const g of grupos) {
    const filhas = categorias.filter((c) => c.grupoId === g.id).sort(porNome);
    if (bate(g) && (passaSituacao(g, situacao) || filhas.length)) resultado.push({ grupo: g, categorias: filhas });
    else {
      const achadas = filhas.filter(bate);
      if (achadas.length) resultado.push({ grupo: g, categorias: achadas });
    }
  }
  const semGrupo = categorias.filter((c) => (!c.grupoId || !ids.has(c.grupoId)) && bate(c)).sort(porNome);
  return { grupos: resultado, semGrupo };
}

/** Quantas categorias (grupos não contam) do tipo há em cada situação: o número ao lado de Ativas / Inativas / Todas. */
export function contagemSituacao(itens: readonly CategoriaPlano[], tipo: TipoCategoria): Record<SituacaoCategoria, number> {
  const cats = itens.filter((c) => c.tipo === tipo && !c.grupo);
  const inativas = cats.filter((c) => c.ativo === false).length;
  return { ativas: cats.length - inativas, inativas, todas: cats.length };
}

/** Categorias sem tipo (as de antes do plano): a aba "A classificar". Grupos nunca ficam sem tipo. */
export function aClassificar<T extends CategoriaPlano>(itens: readonly T[], opts: { busca?: string; inativas?: boolean } = {}): T[] {
  const q = chaveCategoria(opts.busca ?? "");
  return itens.filter((c) => !c.tipo && !c.grupo && (opts.inativas || c.ativo !== false) && (!q || chaveCategoria(c.nome).includes(q))).sort(porNome);
}

/* ───────────────────────── Seletor de categoria (receita ou despesa) ───────────────────────── */

export interface OpcaoCategoria<T extends CategoriaPlano> { item: T; secao: string }

/**
 * O que o seletor de uma conta oferece: só CATEGORIAS (nunca grupo) do tipo da conta, agrupadas pelo grupo em
 * ordem de código; as sem grupo depois; por último as "A classificar" (sem tipo), que ainda valem dos dois
 * lados. Inativas ficam de fora, menos a que a conta já usa (`atual`), que fica onde estiver — a do outro tipo
 * também, para editar uma conta antiga nunca esvaziar o campo.
 */
export function opcoesDeCategoria<T extends CategoriaPlano>(itens: readonly T[], tipo: TipoCategoria, atual?: string | null): OpcaoCategoria<T>[] {
  const grupos = new Map(itens.filter((c) => c.grupo).map((g) => [g.id, g]));
  const serve = (c: T) => !c.grupo && (c.ativo !== false || c.id === atual) && (!c.tipo || c.tipo === tipo || c.id === atual);
  const candidatas = itens.filter(serve);
  const chave = (c: T) => {
    const g = c.grupoId ? grupos.get(c.grupoId) : undefined;
    if (!c.tipo) return { ordem: 3, codigo: null as string | null, secao: ROTULO_A_CLASSIFICAR };
    if (c.tipo !== tipo) return { ordem: 4, codigo: null, secao: `Categorias ${deTipo(c.tipo as TipoCategoria)}` };
    if (g && g.tipo === tipo) return { ordem: 1, codigo: g.codigo ?? null, secao: rotuloGrupo(g), grupoNome: g.nome };
    return { ordem: 2, codigo: null, secao: "Sem grupo" };
  };
  return candidatas
    .map((c) => ({ c, k: chave(c) }))
    .sort((a, b) => a.k.ordem - b.k.ordem || compararCodigo(a.k.codigo, b.k.codigo) || a.k.secao.localeCompare(b.k.secao, "pt-BR") || porNome(a.c, b.c))
    .map(({ c, k }) => ({ item: c, secao: k.secao }));
}

/* ───────────────────────── Regras de gravação ───────────────────────── */

export const MSG_CATEGORIA_EH_GRUPO = "Escolha uma categoria, não um grupo.";
export const msgCategoriaOutroTipo = (tipoConta: TipoCategoria) =>
  `Esta categoria é ${deTipo(tipoConta === "RECEITA" ? "DESPESA" : "RECEITA")}. Escolha uma categoria ${deTipo(tipoConta)}.`;

/**
 * Por que a categoria não serve para uma conta deste tipo (null = serve). Grupo nunca serve. A do outro tipo só
 * serve quando é a que a conta já tinha (`manter`): editar uma conta antiga não obriga a trocar.
 */
export function motivoCategoriaDaConta(cat: Pick<CategoriaPlano, "id" | "tipo" | "grupo">, tipoConta: TipoCategoria, manter?: readonly (string | null | undefined)[]): string | null {
  if (cat.grupo) return MSG_CATEGORIA_EH_GRUPO;
  if (cat.tipo && cat.tipo !== tipoConta && !manter?.includes(cat.id)) return msgCategoriaOutroTipo(tipoConta);
  return null;
}

/** Código do grupo: números separados por ponto ("3", "3.01", "4.10.2") */
export const CODIGO_GRUPO_VALIDO = /^\d{1,3}(\.\d{1,3}){0,3}$/;
export const MSG_CODIGO_GRUPO = "Use números separados por ponto, como 3.01.";

/* ───────────────────────── Uso das categorias antigas (script e aba A classificar) ───────────────────────── */

/**
 * Onde a categoria é usada. `contratos`, `recorrenciasReceber`, `padroes` (Configurar categorias padrão) e `automacoes`
 * (regras da conciliação) também seguram a exclusão: antes ficavam de fora e o "sai de vez" apagava a categoria padrão
 * (cascade) e tirava a categoria do contrato sem aviso (caçada de configurações C-1).
 */
export interface UsoCategoria {
  contasReceber: number; contasPagar: number; recorrenciasPagar: number; notasCompra: number; fornecedores: number; despesasCampo: number;
  contratos: number; recorrenciasReceber: number; padroes: number; automacoes: number;
  /** A venda guarda a categoria até faturar, e a compra até receber: sem contar, a exclusão a deixava em branco nelas */
  orcamentos: number; compras: number;
}
const quantos = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Onde a categoria é usada, em partes: "3 contas a receber", "1 contrato"… ([] = sem uso) */
export const partesDoUso = (u: UsoCategoria): string[] => [
  u.contasReceber && quantos(u.contasReceber, "conta a receber", "contas a receber"),
  u.contasPagar && quantos(u.contasPagar, "conta a pagar", "contas a pagar"),
  u.recorrenciasPagar && quantos(u.recorrenciasPagar, "recorrência", "recorrências"),
  u.notasCompra && quantos(u.notasCompra, "nota de compra", "notas de compra"),
  u.fornecedores && quantos(u.fornecedores, "fornecedor", "fornecedores"),
  u.despesasCampo && "despesas de campo",
  u.contratos && quantos(u.contratos, "contrato", "contratos"),
  u.orcamentos && quantos(u.orcamentos, "orçamento", "orçamentos"),
  u.compras && quantos(u.compras, "compra", "compras"),
  u.recorrenciasReceber && quantos(u.recorrenciasReceber, "recorrência a receber", "recorrências a receber"),
  u.padroes && "categoria padrão",
  u.automacoes && quantos(u.automacoes, "regra da conciliação", "regras da conciliação"),
].filter((x): x is string => !!x);

export type SugestaoUso = TipoCategoria | "AMBOS" | null;

export const usoEmReceita = (u: UsoCategoria) => u.contasReceber + u.contratos + u.recorrenciasReceber + u.orcamentos;
export const usoEmDespesa = (u: UsoCategoria) => u.contasPagar + u.recorrenciasPagar + u.notasCompra + u.fornecedores + u.despesasCampo + u.compras;

/** Só em receita vira Receita, só em despesa vira Despesa, nos dois lados "Usada nos dois", sem uso nada */
export function sugestaoDeUso(u: UsoCategoria): SugestaoUso {
  const r = usoEmReceita(u) > 0, d = usoEmDespesa(u) > 0;
  return r && d ? "AMBOS" : r ? "RECEITA" : d ? "DESPESA" : null;
}

export const ROTULO_SUGESTAO: Record<Exclude<SugestaoUso, null>, string> = { RECEITA: "Receita", DESPESA: "Despesa", AMBOS: "Usada nos dois" };

/** O grupo do plano padrão onde fica uma categoria com esse nome (para sugerir na aba A classificar) */
export function grupoPadraoDoNome(nome: string, tipo?: TipoCategoria | null): GrupoPadrao | null {
  const k = chaveCategoria(nome);
  return PLANO_PADRAO.find((g) => (!tipo || g.tipo === tipo) && g.categorias.some((c) => chaveCategoria(c) === k)) ?? null;
}

/** Sugestão da categoria de uma operação: a ativa do tipo (ou sem tipo) com o nome sugerido */
export function categoriaSugerida<T extends CategoriaPlano>(op: OperacaoPadrao, itens: readonly T[]): T | null {
  if (!op.sugestao) return null;
  const k = chaveCategoria(op.sugestao);
  return itens.find((c) => !c.grupo && c.ativo !== false && c.tipo === op.tipo && chaveCategoria(c.nome) === k) ?? null;
}
