/**
 * Estoque — acesso ao banco: lançar movimentação (razão + saldo na MESMA transação), a lista com
 * saldos e alertas, e o extrato de um produto. Empresa sempre da sessão (quem chama passa a da
 * sessão); o produto precisa ser da empresa (validarRefEmpresa).
 *
 * Fonte da verdade = razão (movimentacoes_estoque, quantidade COM SINAL). `produtos.saldo` é cache:
 * só muda aqui, junto com o lançamento — então saldo = soma do razão, sempre.
 */
import { Prisma } from "@prisma/client";
import { JANELA_ESTOQUE_MS, msgRepetida } from "@/lib/ao-mesmo-tempo/repetida";
import { prisma } from "@/lib/prisma";
import { ErroRefEmpresa, validarRefEmpresa } from "@/lib/ref-empresa";
import { temModulo } from "@/lib/modulos/servidor";
import { janela, lerOrdem, lerPaginacao, ordemPrisma, paginaValida, um, type MapaOrdem, type ParamsUrl } from "@/lib/listagem";
import { lerPeriodo, type Periodo } from "@/lib/periodo";
import { arred, avisoSaldo, calcularMovimento, formatarQtd, origemNoExtrato, PREFIXO_VENDA, situacaoEstoque, type Operacao, type OrigemExtrato, type OrigemMov, type Situacao, type TipoMov } from "@/lib/estoque/regras";
import { ehUso, USO_PADRAO, type Uso } from "@/lib/estoque/categoria";
import { custosMedios } from "@/lib/estoque/custo";

/** Regra de negócio recusada (vira 400 na API). */
export class ErroEstoque extends Error {}
/** A mesma entrada ou saída já lançada há instantes (a tela pergunta se é para lançar outra) */
export class ErroEstoqueRepetido extends ErroEstoque {}

export interface Movimentar {
  empresaId: string;
  produtoId: string;
  operacao: Operacao;
  /** Quantidade (ENTRADA/SAIDA/DEVOLUCAO), saldo final (AJUSTE/INVENTARIO) ou a diferença com sinal (DIFERENCA_CONTAGEM) */
  valor: number;
  usuarioId?: string | null;
  custoUnitario?: number | null;
  observacao?: string | null;
  /** Documento de origem (pedido de compra, OS…) — para as próximas levas */
  refId?: string | null;
  /** Sobrescreve a origem padrão da operação (ex.: ENTRADA vinda de inventário inicial) */
  origem?: OrigemMov;
  /**
   * Onde entrou ou saiu (local_id do razão): um local de estoque ou um veículo. Sem o campo, vale o local padrão da
   * empresa; `null` é o principal (lib/estoque/locais). Quem chama confere se o local é da empresa.
   */
  localId?: string | null;
  /**
   * Lacunas de Compras e Estoque: recusa a saída que deixaria o saldo negativo (Configurações › Preferências ›
   * "Bloquear saída sem estoque", lida por quem chama em lib/estoque/bloqueio). Sem isto, o negativo passa com aviso.
   */
  bloquearNegativo?: boolean;
  /** Quando aconteceu (sem ela, agora). Data passada entra no lugar dela no razão, e os saldos dos lançamentos seguintes acompanham */
  data?: Date | null;
  /** Lançamento da tela: a mesma entrada ou saída chegando quase junto é recusada com quem lançou e a hora */
  conferirRepetida?: boolean;
}

export interface Movimentado {
  /** `null` quando a empresa desligou o módulo Estoque: nada foi lançado, e isso não é erro */
  movimentacao: { id: string; tipo: TipoMov; origem: OrigemMov; quantidade: number; saldoApos: number } | null;
  saldo: number;
  /** Saldo negativo é permitido — mas avisa */
  aviso: string | null;
}

/**
 * Lança a movimentação (razão + saldo juntos). Sem `tx`: abre a própria transação. Com `tx`: roda
 * DENTRO da transação de quem chama (ex.: lançamento da nota de compra, que grava várias entradas
 * e as contas a pagar de uma vez — ou tudo, ou nada).
 *
 * DEGRADAÇÃO GRACIOSA (Loja de Módulos): a empresa que DESLIGOU o Estoque não controla saldo —
 * então aqui não se lança nada e a vida segue, devolvendo `movimentacao: null`. É de propósito
 * que isto não é um erro nem um 403: quem chama esta função é, na maior parte, o NÚCLEO —
 * informar o consumo de material de uma OS, devolver a sobra, concluir o serviço. Recusar faria
 * a OS quebrar porque a empresa desligou um módulo OPCIONAL, que é exatamente o que não pode
 * acontecer. O material continua registrado na OS; o que não existe é o razão do estoque.
 *
 * (O caminho inverso — pedir diretamente uma tela ou uma API do Estoque — esse sim é recusado,
 * em lib/permissoes-server › exigirPermissao. São as duas faces da mesma regra.)
 */
export async function movimentar(m: Movimentar, tx?: Prisma.TransactionClient): Promise<Movimentado> {
  const defineSaldo = m.operacao === "AJUSTE" || m.operacao === "INVENTARIO";
  // Quantidade > 0 (o sinal vem da operação); saldo final ≥ 0; a diferença da contagem, com sinal, ≠ 0. Também barra NaN/Infinity.
  if (m.operacao === "CUSTO_MEDIO") {
    if (m.custoUnitario == null || !Number.isFinite(m.custoUnitario) || m.custoUnitario < 0) throw new ErroEstoque("Informe o custo médio (zero ou mais).");
  } else if (m.operacao === "DIFERENCA_CONTAGEM") {
    if (!Number.isFinite(m.valor) || arred(m.valor) === 0) throw new ErroEstoque("A diferença precisa ser diferente de zero.");
  } else if (!Number.isFinite(m.valor) || (defineSaldo ? m.valor < 0 : !(arred(m.valor) > 0)))
    throw new ErroEstoque(defineSaldo ? "O saldo informado não pode ser negativo." : "A quantidade precisa ser maior que zero.");
  if (!(await temModulo(m.empresaId, "estoque"))) return SEM_ESTOQUE;
  if (tx) return lancarNaTransacao(tx, m);
  await validarRefEmpresa("produto", m.produtoId, m.empresaId, "Produto");
  return prisma.$transaction((t) => lancarNaTransacao(t, m));
}

/** O "não lancei nada" do módulo desligado: sem movimentação, sem saldo novo, sem aviso. */
const SEM_ESTOQUE: Movimentado = { movimentacao: null, saldo: 0, aviso: null };

async function lancarNaTransacao(tx: Prisma.TransactionClient, m: Movimentar): Promise<Movimentado> {
  // "saldo + 0" trava a linha do produto até o fim da transação e devolve o saldo atual:
  // dois lançamentos simultâneos do mesmo produto entram em fila (nenhum se perde).
  // Produto de outra empresa (ou inexistente) não casa com o where → recusado.
  const atual = await tx.produto.update({
    where: { id: m.produtoId, empresaId: m.empresaId },
    data: { saldo: { increment: 0 } },
    select: { saldo: true, unidade: true },
  }).catch((e: { code?: string }) => { throw e?.code === "P2025" ? new ErroRefEmpresa("Produto: opção inválida. Escolha de novo.") : e; });
  const saldoAtual = Number(atual.saldo);
  const { tipo, origem, delta } = calcularMovimento(m.operacao, saldoAtual, m.valor);
  if (m.operacao === "AJUSTE" && delta === 0) throw new ErroEstoque("O saldo já é esse — não há o que ajustar.");
  // Sem saldo, não há o que valorizar: a próxima entrada com custo já recomeça o custo médio
  if (m.operacao === "CUSTO_MEDIO" && !(saldoAtual > 0)) throw new ErroEstoque("Sem saldo, o custo médio recomeça na próxima entrada com custo.");
  if (m.conferirRepetida && (m.operacao === "ENTRADA" || m.operacao === "SAIDA")) {
    const igual = await tx.movimentacaoEstoque.findFirst({
      where: {
        empresaId: m.empresaId, produtoId: m.produtoId, tipo, origem: m.origem ?? origem, quantidade: delta, refId: null, localId: m.localId ?? null,
        criadoEm: { gte: new Date(Date.now() - JANELA_ESTOQUE_MS) },
      },
      orderBy: { criadoEm: "desc" }, select: { criadoEm: true, usuario: { select: { nome: true } } },
    });
    if (igual) throw new ErroEstoqueRepetido(msgRepetida(`${m.operacao === "ENTRADA" ? "Entrada" : "Saída"} de ${formatarQtd(Math.abs(delta))} ${atual.unidade}`, igual.usuario?.nome, igual.criadoEm));
  }
  if (m.bloquearNegativo && delta < 0 && arred(saldoAtual + delta) < 0)
    throw new ErroEstoque(`Saldo insuficiente: há ${formatarQtd(saldoAtual)} ${atual.unidade} e a saída é de ${formatarQtd(-delta)} ${atual.unidade}. A empresa bloqueia saída sem estoque.`);

  const novo = await tx.produto.update({
    where: { id: m.produtoId, empresaId: m.empresaId },
    data: { saldo: { increment: delta } },
    select: { saldo: true },
  });
  const localId = m.localId === undefined ? await localPadraoGravado(tx, m.empresaId) : m.localId;
  const saldoApos = m.data ? await encaixarNaData(tx, m.empresaId, m.produtoId, m.data, delta, arred(Number(novo.saldo))) : arred(Number(novo.saldo));
  const mov = await tx.movimentacaoEstoque.create({
    data: {
      empresaId: m.empresaId, produtoId: m.produtoId, tipo, origem: m.origem ?? origem,
      quantidade: delta, saldoApos,
      custoUnitario: m.custoUnitario ?? null, refId: m.refId ?? null,
      observacao: m.observacao?.trim() || null, usuarioId: m.usuarioId ?? null, localId,
      ...(m.data && { data: m.data }),
    },
    select: { id: true },
  });
  return {
    movimentacao: { id: mov.id, tipo, origem: m.origem ?? origem, quantidade: delta, saldoApos },
    saldo: arred(Number(novo.saldo)),
    aviso: avisoSaldo(arred(Number(novo.saldo)), atual.unidade),
  };
}

/** O local padrão, como o razão grava: vazio quando ele é o principal (ou a empresa ainda não tem locais) */
async function localPadraoGravado(tx: Prisma.TransactionClient, empresaId: string): Promise<string | null> {
  const l = await tx.localEstoque.findFirst({ where: { empresaId, padrao: true, principal: false, ativo: true }, select: { id: true } });
  return l?.id ?? null;
}

/**
 * O lançamento com data passada: o saldo depois dele é o do último lançamento até aquela data mais o que ele trouxe, e o
 * saldo depois de cada lançamento seguinte anda junto. Assim o extrato, a contagem e o custo médio, que leem pela data,
 * continuam batendo com o saldo do produto (a linha do produto já está travada por quem chama).
 */
async function encaixarNaData(tx: Prisma.TransactionClient, empresaId: string, produtoId: string, data: Date, delta: number, saldoAtual: number): Promise<number> {
  const depois = { empresaId, produtoId, data: { gt: data } };
  const { _sum, _count } = await tx.movimentacaoEstoque.aggregate({ where: depois, _sum: { quantidade: true }, _count: { _all: true } });
  if (!_count._all) return saldoAtual;
  await tx.movimentacaoEstoque.updateMany({ where: depois, data: { saldoApos: { increment: delta } } });
  return arred(saldoAtual - Number(_sum.quantidade ?? 0));
}

/* ───────── Lista ───────── */
export const ORDEM_ESTOQUE: MapaOrdem = {
  nome: (d) => ({ nome: d }),
  saldo: (d) => ({ saldo: d }),
  minimo: (d) => ({ estoqueMinimo: { sort: d, nulls: "last" } }),
  unidade: (d) => ({ unidade: d }),
  // ANOTAÇÕES 02/12: uma informação por coluna (código, categoria, local, código de origem); vazios por último
  codigo: (d) => ({ codigo: { sort: d, nulls: "last" } }),
  categoria: (d) => ({ categoriaProduto: { nome: d } }),
  local: (d) => ({ localEstoque: { sort: d, nulls: "last" } }),
  origem: (d) => ({ codigoOrigem: { sort: d, nulls: "last" } }),
};
export const ORDEM_PADRAO_ESTOQUE = { nome: "asc" };
/** Os filtros da lista: uma situação cada (a de "Em estoque" não filtra — é o resto da lista). */
export const FILTROS_SITUACAO = { zerado: "Sem estoque", abaixo: "Abaixo do mínimo", negativo: "Saldo negativo" } as const;
export type FiltroSituacao = keyof typeof FILTROS_SITUACAO;

/**
 * Lacunas de Compras e Estoque: as ABAS da lista, como no Conta Azul. Disponível = com saldo; Reservado = com material
 * separado para OS ainda não usado nem devolvido; Esgotado = saldo zero ou negativo; Todos (padrão).
 */
export const ABAS_ESTOQUE = [
  { id: "disponivel", label: "Disponível" }, { id: "reservado", label: "Reservado" }, { id: "esgotado", label: "Esgotado" }, { id: "todos", label: "Todos" },
] as const;
export type AbaEstoque = (typeof ABAS_ESTOQUE)[number]["id"];
export const ehAbaEstoque = (v: string): v is AbaEstoque => ABAS_ESTOQUE.some((a) => a.id === v);
/** Em qual aba (além de Todos) o produto entra, pelo disponível (saldo) e pelo reservado */
export function abaDoProduto(aba: AbaEstoque, saldo: number, reservado: number): boolean {
  if (aba === "disponivel") return saldo > 0;
  if (aba === "reservado") return reservado > 0;
  if (aba === "esgotado") return !(saldo > 0);
  return true;
}

/**
 * RESERVADO de cada produto: o separado para OS que ainda não foi usado nem devolvido (o que está fora da prateleira,
 * mas ainda é da empresa). Sai do material da OS: separado − consumido − devolvido, nos estados Separado e Consumido
 * (a sobra do consumo também espera a devolução). Não entra no saldo: a separação já tirou do saldo (RESERVA no razão),
 * então Disponível = saldo e Em estoque = saldo + reservado. `produtoIds` null = todos os produtos da empresa.
 */
export async function reservadosDe(empresaId: string, produtoIds: readonly string[] | null, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<Map<string, number>> {
  const reservados = new Map<string, number>();
  if (produtoIds && !produtoIds.length) return reservados;
  const ms = await db.osMaterial.findMany({
    where: {
      ordemServico: { empresaId }, estadoSeparacao: { in: ["SEPARADO", "CONSUMIDO"] },
      produtoId: produtoIds ? { in: [...produtoIds] } : { not: null },
    },
    select: { produtoId: true, quantidadeSeparada: true, quantidadeConsumida: true, quantidadeDevolvida: true },
  });
  for (const m of ms) {
    const r = arred(Number(m.quantidadeSeparada) - Number(m.quantidadeConsumida) - Number(m.quantidadeDevolvida));
    if (r > 0) reservados.set(m.produtoId!, arred((reservados.get(m.produtoId!) ?? 0) + r));
  }
  return reservados;
}

export interface LinhaEstoque {
  id: string; nome: string; descricao: string | null; unidade: string; ativo: boolean; controlaEstoque: boolean;
  saldo: number; estoqueMinimo: number | null; situacao: Situacao;
  /** "Orçamento E": Material (vai dentro do serviço) ou Peça (vendida à parte) */
  uso: Uso;
  /** ANOTAÇÕES 02/12: o código do produto no Frivo (sequencial da empresa) */
  codigo: number | null;
  /** O código no sistema anterior (ex.: Field), texto livre */
  codigoOrigem: string | null;
  /** Onde fica guardado (ex.: "Almoxarifado · prateleira B3"), texto livre */
  localEstoque: string | null;
  categoria: string | null;
  /**
   * Custo médio ponderado móvel por unidade (lib/estoque/regras › custoMedioMovel); null = nenhuma entrada com custo.
   * SÓ existe na linha de quem pode ver custo (listarEstoque com `comCusto`): para os outros a chave nem vem.
   */
  custoMedio?: number | null;
  /** Lacunas de Compras e Estoque: separado para OS, ainda não usado nem devolvido (reservadosDe) */
  reservado: number;
  /** Preço de venda do cadastro (valor padrão); null = sem preço */
  preco: number | null;
}

/**
 * A tela Estoque é dos produtos que CONTROLAM estoque (ativos; inativos sob pedido). A busca acha pelo nome, pela
 * descrição, pelo código de origem (ex.: o código do Field), pelo local e, quando é só número, pelo código do Frivo.
 */
export function whereEstoque(empresaId: string, f: { busca?: string; inativos?: string; uso?: string }): Prisma.ProdutoWhereInput {
  const q = (f.busca ?? "").trim().slice(0, 100);
  const codigo = /^\d{1,9}$/.test(q) ? Number(q) : null;
  return {
    empresaId, controlaEstoque: true,
    ...(f.inativos === "1" ? {} : { ativo: true }),
    // Filtro por Uso: só os dois valores do tipo (qualquer outra coisa na URL = sem filtro)
    ...(ehUso(f.uso) && { uso: f.uso }),
    ...(q && {
      OR: [
        { nome: { contains: q, mode: "insensitive" } }, { descricao: { contains: q, mode: "insensitive" } },
        { codigoOrigem: { contains: q, mode: "insensitive" } }, { localEstoque: { contains: q, mode: "insensitive" } },
        ...(codigo != null ? [{ codigo }] : []),
      ],
    }),
  };
}

const linha = (p: {
  id: string; nome: string; descricao: string | null; unidade: string; ativo: boolean; controlaEstoque: boolean; saldo: unknown; estoqueMinimo: number | null; uso: string;
  codigo?: number | null; codigoOrigem?: string | null; localEstoque?: string | null; categoriaProduto?: { nome: string } | null; valorPadrao?: unknown;
}): LinhaEstoque => {
  const saldo = arred(Number(p.saldo));
  return {
    id: p.id, nome: p.nome, descricao: p.descricao, unidade: p.unidade, ativo: p.ativo, controlaEstoque: p.controlaEstoque, saldo, estoqueMinimo: p.estoqueMinimo,
    situacao: situacaoEstoque(saldo, p.estoqueMinimo), uso: ehUso(p.uso) ? p.uso : USO_PADRAO,
    codigo: p.codigo ?? null, codigoOrigem: p.codigoOrigem ?? null, localEstoque: p.localEstoque ?? null, categoria: p.categoriaProduto?.nome ?? null,
    reservado: 0, preco: p.valorPadrao == null ? null : Number(p.valorPadrao),
  };
};
const SELECT_LINHA = {
  id: true, nome: true, descricao: true, unidade: true, ativo: true, controlaEstoque: true, saldo: true, estoqueMinimo: true, uso: true,
  codigo: true, codigoOrigem: true, localEstoque: true, categoriaProduto: { select: { nome: true } }, valorPadrao: true,
} as const;

/**
 * A lista da tela Estoque (paginada). `comCusto` (quem pode ver custo — lib/estoque/custo-acesso ›
 * usuarioVeCustoDeCompra) acrescenta o custo médio de cada linha, calculado em lote para a página inteira.
 */
export async function listarEstoque(empresaId: string, sp: ParamsUrl, opcoes: { comCusto?: boolean; /** Todos de uma vez (o Exportar) */ todos?: boolean } = {}) {
  const busca = um(sp.busca), inativos = um(sp.inativos), sit = um(sp.situacao), uso = um(sp.uso), abaPedida = um(sp.aba);
  const situacao = (Object.prototype.hasOwnProperty.call(FILTROS_SITUACAO, sit) ? sit : "") as FiltroSituacao | "";
  const aba: AbaEstoque = ehAbaEstoque(abaPedida) ? abaPedida : "todos";
  const where = whereEstoque(empresaId, { busca, inativos, uso });
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const orderBy = ordemPrisma(lerOrdem(sp, ORDEM_ESTOQUE), ORDEM_ESTOQUE, ORDEM_PADRAO_ESTOQUE) as Prisma.ProdutoOrderByWithRelationInput[];

  // As abas e a situação dependem do saldo, do mínimo e do reservado (que o banco não compara de uma vez): filtra aqui
  // e pagina os ids. A contagem de cada aba usa a busca, o uso, os inativos e a situação da tela.
  const [candidatos, reservados] = await Promise.all([
    prisma.produto.findMany({ where, select: { id: true, saldo: true, estoqueMinimo: true }, orderBy }),
    reservadosDe(empresaId, null),
  ]);
  const naSituacao = situacao ? candidatos.filter((p) => situacaoEstoque(Number(p.saldo), p.estoqueMinimo) === situacao) : candidatos;
  const contagemAbas = Object.fromEntries(ABAS_ESTOQUE.map((a) => [
    a.id, naSituacao.filter((p) => abaDoProduto(a.id, arred(Number(p.saldo)), reservados.get(p.id) ?? 0)).length,
  ])) as Record<AbaEstoque, number>;
  const ids = naSituacao.filter((p) => abaDoProduto(aba, arred(Number(p.saldo)), reservados.get(p.id) ?? 0)).map((p) => p.id);
  const total = ids.length;
  const pagina = paginaValida(pedida, porPagina, total);
  const { skip, take } = janela(pagina, porPagina);
  const daPagina = opcoes.todos ? ids : ids.slice(skip, skip + take);
  let itens = daPagina.length
    ? (await prisma.produto.findMany({ where: { id: { in: daPagina }, empresaId }, select: SELECT_LINHA, orderBy })).map((p) => ({ ...linha(p), reservado: reservados.get(p.id) ?? 0 }))
    : [];
  if (opcoes.comCusto && itens.length) {
    const medios = await custosMedios(empresaId, itens.map((i) => i.id));
    itens = itens.map((i) => ({ ...i, custoMedio: medios.get(i.id) ?? null }));
  }
  return { itens, total, pagina, porPagina, busca, situacao, aba, contagemAbas, inativos: inativos === "1" };
}

/**
 * Produtos ativos (que controlam estoque) por situação, para o aviso no topo — cada um conta numa só:
 * sem estoque (saldo 0), abaixo do mínimo e com saldo negativo (a regra em lib/estoque/regras › situacaoEstoque).
 */
export async function contarAlertas(empresaId: string) {
  const ps = await prisma.produto.findMany({
    where: { empresaId, ativo: true, controlaEstoque: true, OR: [{ estoqueMinimo: { not: null } }, { saldo: { lte: 0 } }] },
    select: { saldo: true, estoqueMinimo: true },
  });
  let semEstoque = 0, abaixo = 0, negativo = 0;
  for (const p of ps) {
    const s = situacaoEstoque(Number(p.saldo), p.estoqueMinimo);
    if (s === "zerado") semEstoque++;
    else if (s === "abaixo") abaixo++;
    else if (s === "negativo") negativo++;
  }
  return { semEstoque, abaixo, negativo };
}

/* ───────── Extrato ───────── */
export interface LinhaExtrato {
  id: string; data: Date; tipo: TipoMov; origem: OrigemExtrato; quantidade: number; saldoApos: number;
  custoUnitario: number | null; observacao: string | null; refId: string | null; usuario: string | null;
}

const TIPOS: readonly TipoMov[] = ["ENTRADA", "SAIDA", "AJUSTE", "DEVOLUCAO", "RESERVA"];
const ORIGENS: readonly OrigemExtrato[] = ["COMPRA", "ENTRADA_MANUAL", "OS", "VENDA", "AJUSTE", "INVENTARIO"];
/** QA-38: a venda sem OS é uma saída com o ref_id "venda:…"; no filtro "Ordem de serviço" ela não entra */
const condOrigem = (o: OrigemExtrato): Prisma.MovimentacaoEstoqueWhereInput =>
  o === "VENDA" ? { refId: { startsWith: PREFIXO_VENDA } }
    : o === "OS" ? { origem: o, OR: [{ refId: null }, { NOT: { refId: { startsWith: PREFIXO_VENDA } } }] } : { origem: o };

/** O período do extrato (padrão da casa) sobre a DATA da movimentação; padrão: todo o período. */
export function periodoExtrato(sp: ParamsUrl, agora = new Date()): Periodo {
  return lerPeriodo(sp, agora, { permitirTodos: true, padrao: "todos" });
}
const condPeriodoData = (p: Periodo): Prisma.MovimentacaoEstoqueWhereInput =>
  !p.gte && !p.lt ? {} : { data: { ...(p.gte && { gte: p.gte }), ...(p.lt && { lt: p.lt }) } };

/** null = produto não existe NA EMPRESA (a rota responde 404, sem dizer se existe em outra). */
export async function extratoProduto(empresaId: string, produtoId: string, sp: ParamsUrl, agora = new Date()) {
  const produto = await prisma.produto.findFirst({ where: { id: produtoId, empresaId }, select: SELECT_LINHA });
  if (!produto) return null;
  const periodo = periodoExtrato(sp, agora);
  const tipo = TIPOS.includes(um(sp.tipo) as TipoMov) ? (um(sp.tipo) as TipoMov) : "";
  const origem = ORIGENS.includes(um(sp.origem) as OrigemExtrato) ? (um(sp.origem) as OrigemExtrato) : "";
  const busca = um(sp.busca).trim().slice(0, 100);
  const where: Prisma.MovimentacaoEstoqueWhereInput = {
    empresaId, produtoId, ...condPeriodoData(periodo), ...(tipo && { tipo }), ...(origem && condOrigem(origem)),
    ...(busca && { observacao: { contains: busca, mode: "insensitive" } }),
  };
  const total = await prisma.movimentacaoEstoque.count({ where });
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const pagina = paginaValida(pedida, porPagina, total);
  const movs = total ? await prisma.movimentacaoEstoque.findMany({
    where, orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }], ...janela(pagina, porPagina),
    select: { id: true, data: true, tipo: true, origem: true, quantidade: true, saldoApos: true, custoUnitario: true, observacao: true, refId: true, usuario: { select: { nome: true } } },
  }) : [];
  // A conferência é sobre o razão INTEIRO (não só o período da tela)
  const soma = await prisma.movimentacaoEstoque.aggregate({ where: { empresaId, produtoId }, _sum: { quantidade: true } });
  const p = linha(produto);
  return {
    produto: p, periodo, tipo, origem, busca,
    movimentacoes: movs.map((m): LinhaExtrato => ({
      id: m.id, data: m.data, tipo: m.tipo, origem: origemNoExtrato(m), quantidade: arred(Number(m.quantidade)), saldoApos: arred(Number(m.saldoApos)),
      custoUnitario: m.custoUnitario == null ? null : Number(m.custoUnitario), observacao: m.observacao, refId: m.refId, usuario: m.usuario?.nome ?? null,
    })),
    total, pagina, porPagina,
    /** Conferência: soma do razão (deve ser igual ao saldo do produto) */
    somaRazao: arred(Number(soma._sum.quantidade ?? 0)),
  };
}

/* ───────── Recálculo pelo histórico (conferência/correção do cache) ───────── */
export interface Recalculo { produtoId: string; nome: string; saldoCache: number; somaRazao: number; divergia: boolean }

/**
 * Recalcula o saldo do produto a partir do razão e corrige o cache se divergir — com a linha do
 * produto trancada (um lançamento simultâneo entra na fila e já parte do saldo certo). Não grava
 * movimentação: o razão É a verdade; só o cache é acertado. null = produto não é da empresa.
 */
export async function recalcularSaldo(empresaId: string, produtoId: string): Promise<Recalculo | null> {
  return prisma.$transaction(async (tx) => {
    const p = await tx.produto.update({
      where: { id: produtoId, empresaId }, data: { saldo: { increment: 0 } }, select: { id: true, nome: true, saldo: true },
    }).catch((e: { code?: string }) => { if (e?.code === "P2025") return null; throw e; });
    if (!p) return null;
    const soma = await tx.movimentacaoEstoque.aggregate({ where: { empresaId, produtoId }, _sum: { quantidade: true } });
    const somaRazao = arred(Number(soma._sum.quantidade ?? 0));
    const saldoCache = arred(Number(p.saldo));
    const divergia = saldoCache !== somaRazao;
    if (divergia) await tx.produto.update({ where: { id: produtoId }, data: { saldo: somaRazao } });
    return { produtoId, nome: p.nome, saldoCache, somaRazao, divergia };
  });
}

/** Conferência da empresa inteira: os produtos cujo cache não bate com a soma do razão (só leitura). */
export async function conferirSaldos(empresaId: string): Promise<Recalculo[]> {
  const [produtos, somas] = await Promise.all([
    prisma.produto.findMany({ where: { empresaId }, select: { id: true, nome: true, saldo: true } }),
    prisma.movimentacaoEstoque.groupBy({ by: ["produtoId"], where: { empresaId }, _sum: { quantidade: true } }),
  ]);
  const soma = new Map(somas.map((s) => [s.produtoId, arred(Number(s._sum.quantidade ?? 0))]));
  return produtos
    .map((p) => ({ produtoId: p.id, nome: p.nome, saldoCache: arred(Number(p.saldo)), somaRazao: soma.get(p.id) ?? 0, divergia: false }))
    .map((r) => ({ ...r, divergia: r.saldoCache !== r.somaRazao }))
    .filter((r) => r.divergia);
}
