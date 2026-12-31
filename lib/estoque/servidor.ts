/**
 * Estoque — acesso ao banco: lançar movimentação (razão + saldo na MESMA transação), a lista com
 * saldos e alertas, e o extrato de um produto. Empresa sempre da sessão (quem chama passa a da
 * sessão); o produto precisa ser da empresa (validarRefEmpresa).
 *
 * Fonte da verdade = razão (movimentacoes_estoque, quantidade COM SINAL). `produtos.saldo` é cache:
 * só muda aqui, junto com o lançamento — então saldo = soma do razão, sempre.
 */
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { Prisma } from "@prisma/client";
import { JANELA_ESTOQUE_MS, msgRepetida } from "@/lib/ao-mesmo-tempo/repetida";
import { prisma } from "@/lib/prisma";
import { ErroRefEmpresa, validarRefEmpresa } from "@/lib/ref-empresa";
import { temModulo } from "@/lib/modulos/servidor";
import { janela, lerOrdem, lerPaginacao, ordemPrisma, paginaValida, um, type MapaOrdem, type ParamsUrl } from "@/lib/listagem";
import { lerPeriodo, type Periodo } from "@/lib/periodo";
import { arred, avisoSaldo, calcularMovimento, formatarQtd, origemNoExtrato, PREFIXO_SALDO_INICIAL, PREFIXO_VENDA, situacaoEstoque, valorEmEstoque, type Operacao, type OrigemExtrato, type OrigemMov, type Situacao, type TipoExtrato, type TipoMov } from "@/lib/estoque/regras";
import { abaDoProduto, ABAS_ESTOQUE, ehAbaEstoque, type AbaEstoque } from "@/lib/estoque/abas";
import { ehUso, USO_PADRAO, type Uso } from "@/lib/estoque/categoria";
import { custosMedios } from "@/lib/estoque/custo";
import { locaisDaEmpresa, saldosPorLocal } from "@/lib/estoque/locais-server";
import { localPadrao, quantidadeRegistrada, temMaisDeUmLocal, type LocalDaEmpresa, type SaldoNoLocal } from "@/lib/estoque/locais";
import { dadosDasTransferencias, ehTransferencia, paginaComTransferencias, transferenciasDoEstoque } from "@/lib/estoque/transferencias-server";

export { abaDoProduto, ABAS_ESTOQUE, ehAbaEstoque, type AbaEstoque };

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
   * Lacunas de Compras e Estoque: recusa a saída que deixaria o saldo negativo (Configurações › Conferência e estoque ›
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
    throw new ErroEstoque(defineSaldo ? "O saldo informado não pode ser negativo. Informe zero ou mais." : "A quantidade precisa ser maior que zero.");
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
  if (m.operacao === "AJUSTE" && delta === 0) throw new ErroEstoque("O saldo já é esse. Informe outra quantidade.");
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
  sku: (d) => [{ sku: { sort: d, nulls: "last" } }, { codigo: { sort: d, nulls: "last" } }],
  preco: (d) => ({ valorPadrao: { sort: d, nulls: "last" } }),
  // Contas do razão, que o banco não tem prontas: a lista sai por nome e é ordenada em listarEstoque
  reservado: () => ({ nome: "asc" }),
  custoMedio: () => ({ nome: "asc" }),
  custoTotal: () => ({ nome: "asc" }),
};
export const ORDEM_PADRAO_ESTOQUE = { nome: "asc" };
/** Os filtros da lista: uma situação cada (a de "Em estoque" não filtra — é o resto da lista). */
export const FILTROS_SITUACAO = { zerado: "Sem estoque", abaixo: "Abaixo do mínimo", negativo: "Saldo negativo" } as const;
export type FiltroSituacao = keyof typeof FILTROS_SITUACAO;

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
  /** O Código (SKU) digitado; sem ele a tela mostra o sequencial (lib/produtos/codigo) */
  sku: string | null;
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
  /** Disponível + reservado, sem negativo, vezes o custo médio; null = sem custo ou sem permissão de ver custo */
  custoTotal: number | null;
  /** O saldo em cada local; só na empresa com mais de um local */
  locais?: { id: string; nome: string; quantidade: number | null; registrado?: number }[];
  /** Preço de venda do cadastro (valor padrão); null = sem preço */
  preco: number | null;
}

/** O filtro Categoria: os produtos sem categoria */
export const SEM_CATEGORIA = "sem";

/**
 * A tela Estoque é dos produtos que CONTROLAM estoque (ativos; inativos sob pedido). A busca acha pelo nome, pela
 * descrição, pelo código de origem (ex.: o código do Field), pelo local e, quando é só número, pelo código do Frivo.
 */
export function whereEstoque(empresaId: string, f: { busca?: string; inativos?: string; uso?: string; categoria?: string }): Prisma.ProdutoWhereInput {
  const q = (f.busca ?? "").trim().slice(0, 100);
  const codigo = /^\d{1,9}$/.test(q) ? Number(q) : null;
  return {
    empresaId, controlaEstoque: true,
    ...(f.inativos === "1" ? {} : { ativo: true }),
    // Filtro por Uso: só os dois valores do tipo (qualquer outra coisa na URL = sem filtro)
    ...(ehUso(f.uso) && { uso: f.uso }),
    ...(f.categoria && { categoriaProdutoId: f.categoria === SEM_CATEGORIA ? null : f.categoria }),
    ...(q && {
      OR: [
        { nome: { contains: q, mode: "insensitive" } }, { descricao: { contains: q, mode: "insensitive" } },
        { sku: { contains: q, mode: "insensitive" } }, { codigoOrigem: { contains: q, mode: "insensitive" } }, { localEstoque: { contains: q, mode: "insensitive" } },
        ...(codigo != null ? [{ codigo }] : []),
      ],
    }),
  };
}

const linha = (p: {
  id: string; nome: string; descricao: string | null; unidade: string; ativo: boolean; controlaEstoque: boolean; saldo: unknown; estoqueMinimo: number | null; uso: string;
  codigo?: number | null; sku?: string | null; codigoOrigem?: string | null; localEstoque?: string | null; categoriaProduto?: { nome: string } | null; valorPadrao?: unknown;
}): LinhaEstoque => {
  const saldo = arred(Number(p.saldo));
  return {
    id: p.id, nome: p.nome, descricao: p.descricao, unidade: p.unidade, ativo: p.ativo, controlaEstoque: p.controlaEstoque, saldo, estoqueMinimo: p.estoqueMinimo,
    situacao: situacaoEstoque(saldo, p.estoqueMinimo), uso: ehUso(p.uso) ? p.uso : USO_PADRAO,
    codigo: p.codigo ?? null, sku: p.sku ?? null, codigoOrigem: p.codigoOrigem ?? null, localEstoque: p.localEstoque ?? null, categoria: p.categoriaProduto?.nome ?? null,
    reservado: 0, custoTotal: null, preco: p.valorPadrao == null ? null : Number(p.valorPadrao),
  };
};
const SELECT_LINHA = {
  id: true, nome: true, descricao: true, unidade: true, ativo: true, controlaEstoque: true, saldo: true, estoqueMinimo: true, uso: true,
  codigo: true, sku: true, codigoOrigem: true, localEstoque: true, categoriaProduto: { select: { nome: true } }, valorPadrao: true,
} as const;

/**
 * Situação de estoque: os produtos com saldo, a contagem de cada aba, os totais dos filtrados e a página pedida. O filtro
 * Local troca o Disponível pelo que há naquele local (com saldo diferente de zero); o reservado conta no local padrão, de
 * onde a separação sai. O custo só é calculado para quem vê custo (`comCusto`). `abaPadrao`: a aba sem nada na URL; com o
 * filtro de situação (sem estoque, negativo…) a padrão é Todos, senão o aviso de saldo negativo abriria uma lista vazia.
 */
export async function listarEstoque(empresaId: string, sp: ParamsUrl, opcoes: { comCusto?: boolean; abaPadrao?: AbaEstoque; /** Todos de uma vez (o Exportar) */ todos?: boolean } = {}) {
  const busca = um(sp.busca), inativos = um(sp.inativos), sit = um(sp.situacao), uso = um(sp.uso), abaPedida = um(sp.aba), categoria = um(sp.categoria);
  const situacao = (Object.prototype.hasOwnProperty.call(FILTROS_SITUACAO, sit) ? sit : "") as FiltroSituacao | "";
  const abaPadrao: AbaEstoque = situacao ? "todos" : opcoes.abaPadrao ?? "todos";
  const aba: AbaEstoque = ehAbaEstoque(abaPedida) ? abaPedida : abaPadrao;
  const where = await ignorarAcento("Produto", empresaId, whereEstoque(empresaId, { busca, inativos, uso, categoria }));
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const ordem = lerOrdem(sp, ORDEM_ESTOQUE);
  const orderBy = ordemPrisma(ordem, ORDEM_ESTOQUE, ORDEM_PADRAO_ESTOQUE) as Prisma.ProdutoOrderByWithRelationInput[];

  // As abas e a situação dependem do saldo, do mínimo e do reservado (que o banco não compara de uma vez): filtra aqui
  // e pagina os ids. A contagem de cada aba usa a busca e os filtros da tela.
  const [candidatos, reservados, locais] = await Promise.all([
    prisma.produto.findMany({ where, select: { id: true, saldo: true, estoqueMinimo: true }, orderBy }),
    reservadosDe(empresaId, null),
    locaisDaEmpresa(empresaId),
  ]);
  const local = locais.find((l) => l.id === um(sp.local)) ?? null;
  const noLocal = local ? await saldosPorLocal(empresaId, candidatos.map((c) => c.id)) : null;
  const contaReserva = !local || local.id === localPadrao(locais)?.id;
  let linhas = candidatos.map((p) => ({
    id: p.id, minimo: p.estoqueMinimo, saldoEmpresa: Number(p.saldo),
    // Veículo sem contagem: o que foi registrado nele
    saldo: noLocal ? quantidadeRegistrada(noLocal.get(p.id)?.find((x) => x.localId === local!.id) ?? { quantidade: 0 }) : arred(Number(p.saldo)),
    reservado: contaReserva ? reservados.get(p.id) ?? 0 : 0,
  }));
  if (local) linhas = linhas.filter((p) => p.saldo !== 0 || p.reservado > 0);
  // A faixa de cima conta o que a pesquisa e os filtros trazem: o número é o que a lista mostra ao clicar nele
  const naSituacao = (s: Situacao) => linhas.filter((p) => situacaoEstoque(p.saldoEmpresa, p.minimo) === s).length;
  const contagemSituacao = { semEstoque: naSituacao("zerado"), abaixo: naSituacao("abaixo"), negativo: naSituacao("negativo") };
  if (situacao) linhas = linhas.filter((p) => situacaoEstoque(p.saldoEmpresa, p.minimo) === situacao);
  const contagemAbas = Object.fromEntries(ABAS_ESTOQUE.map((a) => [a.id, linhas.filter((p) => abaDoProduto(a.id, p.saldo, p.reservado)).length])) as Record<AbaEstoque, number>;
  linhas = linhas.filter((p) => abaDoProduto(aba, p.saldo, p.reservado));

  const medios = opcoes.comCusto && linhas.length ? await custosMedios(empresaId, linhas.map((l) => l.id)) : new Map<string, number>();
  const contas = linhas.map((l) => ({ ...l, medio: medios.get(l.id) ?? null, custoTotal: valorEmEstoque(l.saldo, l.reservado, medios.get(l.id)) }));
  ordenarPelaConta(contas, ordem, !!local);

  const total = contas.length;
  const pagina = paginaValida(pedida, porPagina, total);
  const { skip, take } = janela(pagina, porPagina);
  const daPagina = opcoes.todos ? contas : contas.slice(skip, skip + take);
  const ids = daPagina.map((l) => l.id);
  const variosLocais = temMaisDeUmLocal(locais);
  const [produtos, porLocal] = ids.length
    ? await Promise.all([prisma.produto.findMany({ where: { id: { in: ids }, empresaId }, select: SELECT_LINHA }), variosLocais ? noLocal ?? saldosPorLocal(empresaId, ids) : null])
    : [[], null];
  const cadastro = new Map(produtos.map((p) => [p.id, linha(p)]));
  const itens = daPagina.flatMap((l): LinhaEstoque[] => {
    const p = cadastro.get(l.id);
    return p ? [{
      ...p, saldo: l.saldo, reservado: l.reservado, custoTotal: l.custoTotal, ...(opcoes.comCusto && { custoMedio: l.medio }),
      ...(porLocal && { locais: comNome(porLocal.get(l.id) ?? [], locais) }),
    }] : [];
  });
  return {
    itens, total, pagina, porPagina, busca, situacao, aba, abaPadrao, contagemAbas, contagemSituacao, inativos: inativos === "1", locais, local,
    /** A soma dos produtos filtrados (todas as páginas) */
    totais: { disponivel: arred(contas.reduce((t, l) => t + l.saldo, 0)), custo: opcoes.comCusto ? Math.round(contas.reduce((t, l) => t + (l.custoTotal ?? 0), 0) * 100) / 100 : null },
  };
}

/** Os locais em que o produto tem saldo (ou o veículo sem contagem), com o nome */
const comNome = (saldos: readonly SaldoNoLocal[], locais: readonly LocalDaEmpresa[]) =>
  saldos.flatMap((s) => { const l = locais.find((x) => x.id === s.localId); return l && s.quantidade !== 0 ? [{ id: l.id, nome: l.nome, quantidade: s.quantidade, ...(s.registrado && { registrado: s.registrado }) }] : []; });

/** Ordena pelas colunas que são conta (reservado, custos e, no filtro por local, o disponível); sem valor fica por último */
function ordenarPelaConta<T extends { saldo: number; reservado: number; medio: number | null; custoTotal: number | null }>(linhas: T[], ordem: { campo: string | null; dir: "asc" | "desc" }, porLocal: boolean) {
  const valor: Record<string, (l: T) => number | null> = { reservado: (l) => l.reservado, custoMedio: (l) => l.medio, custoTotal: (l) => l.custoTotal, ...(porLocal && { saldo: (l: T) => l.saldo }) };
  const de = ordem.campo ? valor[ordem.campo] : undefined;
  if (!de) return;
  const sinal = ordem.dir === "desc" ? -1 : 1;
  linhas.sort((a, b) => { const x = de(a), y = de(b); return x == null ? (y == null ? 0 : 1) : y == null ? -1 : (x - y) * sinal; });
}

/* ───────── Extrato ───────── */
export interface LinhaExtrato {
  id: string; data: Date; tipo: TipoExtrato; origem: OrigemExtrato | null; quantidade: number; saldoApos: number;
  /** Só na transferência: "Almoxarifado → Filial" (a quantidade vem sem sinal) */
  locais: string | null;
  custoUnitario: number | null; observacao: string | null; refId: string | null; usuario: string | null;
}

const TIPOS: readonly TipoExtrato[] = ["ENTRADA", "SAIDA", "TRANSFERENCIA", "AJUSTE", "DEVOLUCAO", "RESERVA"];
const ORIGENS: readonly OrigemExtrato[] = ["COMPRA", "ENTRADA_MANUAL", "OS", "VENDA", "AJUSTE", "INVENTARIO", "SALDO_INICIAL"];
/**
 * QA-38: a venda sem OS é uma saída com o ref_id "venda:…"; no filtro "Ordem de serviço" ela não entra. O mesmo com o
 * custo da planilha de saldo ("saldo-inicial:…"), que não entra em "Ajuste manual" nem em "Inventário".
 */
export const condOrigem = (o: OrigemExtrato): Prisma.MovimentacaoEstoqueWhereInput => {
  if (o === "VENDA") return { refId: { startsWith: PREFIXO_VENDA } };
  if (o === "SALDO_INICIAL") return { refId: { startsWith: PREFIXO_SALDO_INICIAL } };
  const outro = o === "OS" ? PREFIXO_VENDA : o === "AJUSTE" || o === "INVENTARIO" ? PREFIXO_SALDO_INICIAL : null;
  return { origem: o, ...(outro && { OR: [{ refId: null }, { NOT: { refId: { startsWith: outro } } }] }) };
};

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
  const tipo = TIPOS.includes(um(sp.tipo) as TipoExtrato) ? (um(sp.tipo) as TipoExtrato) : "";
  const origem = ORIGENS.includes(um(sp.origem) as OrigemExtrato) ? (um(sp.origem) as OrigemExtrato) : "";
  const busca = um(sp.busca).trim().slice(0, 100);
  const where = await ignorarAcento<Prisma.MovimentacaoEstoqueWhereInput>("MovimentacaoEstoque", empresaId, {
    empresaId, produtoId, ...condPeriodoData(periodo), ...(tipo && tipo !== "TRANSFERENCIA" && { tipo }), ...(origem && condOrigem(origem)),
    ...(busca && { observacao: { contains: busca, mode: "insensitive" } }),
  });
  // A transferência não tem origem: com o filtro de origem, ela sai
  const [totalMovs, transferencias] = await Promise.all([
    tipo === "TRANSFERENCIA" ? 0 : prisma.movimentacaoEstoque.count({ where }),
    (tipo && tipo !== "TRANSFERENCIA") || origem ? [] : transferenciasDoEstoque(empresaId, { produtoId, gte: periodo.gte ?? undefined, lt: periodo.lt ?? undefined, busca }),
  ]);
  const total = totalMovs + transferencias.length;
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const pagina = paginaValida(pedida, porPagina, total);
  const linhas = await paginaComTransferencias({ totalMovs, transferencias, ...janela(pagina, porPagina), lerMovs: (skip, take) => prisma.movimentacaoEstoque.findMany({
    where, orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }], skip, take,
    select: { id: true, data: true, criadoEm: true, tipo: true, origem: true, quantidade: true, saldoApos: true, custoUnitario: true, observacao: true, refId: true, usuario: { select: { nome: true } } },
  }) });
  const { saldo, pessoa } = await dadosDasTransferencias(empresaId, linhas.filter(ehTransferencia));
  // A conferência é sobre o razão INTEIRO (não só o período da tela)
  const soma = await prisma.movimentacaoEstoque.aggregate({ where: { empresaId, produtoId }, _sum: { quantidade: true } });
  const p = linha(produto);
  return {
    produto: p, periodo, tipo, origem, busca,
    movimentacoes: linhas.map((m): LinhaExtrato => (ehTransferencia(m) ? {
      id: m.id, data: m.data, tipo: "TRANSFERENCIA", origem: null, quantidade: m.quantidade, saldoApos: saldo.get(m.id) ?? 0, locais: m.locais,
      custoUnitario: null, observacao: m.observacao, refId: null, usuario: m.criadoPorId ? pessoa.get(m.criadoPorId) ?? null : null,
    } : {
      id: m.id, locais: null, data: m.data, tipo: m.tipo, origem: origemNoExtrato(m), quantidade: arred(Number(m.quantidade)), saldoApos: arred(Number(m.saldoApos)),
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
