/**
 * NOTAS RECEBIDAS, PR2 — a nota vira conta a pagar (Gerar, sozinha ou pelo botão) ou é ligada a uma conta que já
 * existia (Vincular). Empresa SEMPRE a da sessão (quem chama passa); nota, conta e fornecedor de outra empresa nunca
 * entram.
 *
 *  - Gerar: o fornecedor pelo CNPJ (criado se não existir, como em Notas de compra), a categoria que o fornecedor
 *    usou por último (o padrão dele) ou a padrão "Nota de compra", a conta de pagamento padrão da empresa, à vista,
 *    vencimento no dia da emissão. Pelo mesmo caminho da Nova despesa (número CP- e os mesmos campos). Tudo numa
 *    transação que primeiro "pega" a nota: duas chamadas ao mesmo tempo (a rotina e o botão) geram UMA conta só.
 *  - Sozinha (a busca): só quando a empresa tem o Financeiro, a nota é do mês da ativação em diante, não está
 *    cancelada e não há conta parecida; senão fica "A informar" para a pessoa decidir.
 *  - Vincular: uma conta da empresa, não cancelada, que não esteja ligada a outra nota recebida.
 */
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { fornecedorDoClienteComDocumento, type MarcarSemCampo } from "@/lib/clientes/escolha-server";
import { Prisma } from "@prisma/client";
import { darDocumentoAoFornecedorPeloNome } from "@/lib/compras/fornecedor-pelo-nome-server";
import { prisma } from "@/lib/prisma";
import { formatarCpfCnpj } from "@/lib/utils";
import { literalNaBusca } from "@/lib/listas/filtros";
import { temModulo } from "@/lib/modulos/servidor";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/conta-padrao";
import { categoriaPadraoId } from "@/lib/financeiro/plano-categorias-server";
import { criarDespesa } from "@/lib/financeiro/nova-despesa-server";
import { dadosDaConta, geraSozinha, janelaDuplicidade, motivoNaoGerar, pareceMesmaConta } from "@/lib/notas-recebidas/conta";
import { ErroRecebidas } from "@/lib/notas-recebidas/servidor";
import { condicoesDaFolha } from "@/lib/financeiro/sigilo-folha-server";
import { recusaComo } from "@/lib/financeiro/mes-fechado-server";

type Db = Prisma.TransactionClient | typeof prisma;

const SELECT_NOTA = {
  id: true, empresaId: true, tipo: true, chave: true, serie: true, numero: true, dataEmissao: true, competencia: true,
  valor: true, valorLiquido: true, descricao: true, situacao: true, situacaoFiscal: true, emitenteCnpj: true,
  emitenteNome: true, fornecedorId: true, contaPagarId: true, notaCompraId: true,
} as const;
type Nota = Prisma.NotaRecebidaGetPayload<{ select: typeof SELECT_NOTA }>;

const num = (v: Prisma.Decimal | number | null) => (v == null ? null : Number(v));

async function notaDaEmpresa(db: Db, empresaId: string, id: string): Promise<Nota> {
  const n = await db.notaRecebida.findFirst({ where: { id, empresaId }, select: SELECT_NOTA });
  if (!n) throw new ErroRecebidas("Nota não encontrada. Atualize a página.", 404);
  return n;
}

/* ───────── Fornecedor ───────── */

const PADROES = { categoriaPadrao: { select: { id: true, ativo: true } }, centroCustoPadrao: { select: { id: true, ativo: true } } } as const;

/** O fornecedor da empresa com o CNPJ da nota (gravado com ou sem máscara); sem ele, cria (como em Notas de compra) */
async function fornecedorDaNota(db: Db, empresaId: string, cnpj: string, nome: string, marcar?: MarcarSemCampo | null) {
  const docs = [...new Set([cnpj, formatarCpfCnpj(cnpj)])];
  const achar = () => db.fornecedor.findFirst({ where: { empresaId, documento: { in: docs } }, select: { id: true, nome: true, documento: true, ...PADROES } });
  const existente = await achar();
  if (existente) return existente;
  // Cadastro único, fase 2: o cliente com o mesmo CNPJ ganha a etiqueta Fornecedor (quem gera precisa poder marcar)
  const doCliente = await fornecedorDoClienteComDocumento(empresaId, cnpj, marcar);
  if (doCliente) {
    const f = await db.fornecedor.findFirst({ where: { id: doCliente.fornecedorId, empresaId }, select: { id: true, nome: true, documento: true, ...PADROES } });
    if (f) return f;
  }
  // Cadastrado só com o nome: ganha o CNPJ da nota, em vez de nascer outro igual
  if (await darDocumentoAoFornecedorPeloNome(db, empresaId, cnpj, [nome])) { const f = await achar(); if (f) return f; }
  try {
    return await db.fornecedor.create({
      data: { empresaId, nome: nome.trim() || formatarCpfCnpj(cnpj), documento: cnpj },
      select: { id: true, nome: true, documento: true, ...PADROES },
    });
  } catch (e) {
    // Outra nota do mesmo fornecedor criou ao mesmo tempo (chave única por empresa e documento)
    if ((e as { code?: string })?.code === "P2002") { const f = await achar(); if (f) return f; }
    throw e;
  }
}

/* ───────── Contas parecidas ───────── */

export interface ContaParecida {
  id: string;
  numero: string;
  descricao: string;
  fornecedor: string;
  valor: number;
  /** "AAAA-MM-DD" ou null */
  vencimento: string | null;
  status: string;
}

const SELECT_CONTA = {
  id: true, numero: true, descricao: true, fornecedor: true, fornecedorId: true, fornecedorCnpj: true, valorTotal: true,
  dataVencimento: true, criadoEm: true, status: true,
} as const;
type ContaLida = Prisma.ContaPagarGetPayload<{ select: typeof SELECT_CONTA }>;

const paraTela = (c: ContaLida): ContaParecida => ({
  id: c.id, numero: c.numero, descricao: c.descricao, fornecedor: c.fornecedor, valor: Number(c.valorTotal),
  vencimento: c.dataVencimento ? c.dataVencimento.toISOString().slice(0, 10) : null, status: c.status,
});

/** As contas ligadas a alguma nota recebida (não entram de novo como parecidas nem para vincular) */
async function jaLigadas(db: Db, empresaId: string, ids: string[]) {
  if (!ids.length) return new Set<string>();
  const r = await db.notaRecebida.findMany({ where: { empresaId, contaPagarId: { in: ids } }, select: { contaPagarId: true } });
  return new Set(r.map((n) => n.contaPagarId!));
}

/**
 * As contas que parecem ser desta nota: várias notas de uma vez (a lista da tela e a busca), numa consulta só. Chave
 * = id da nota; nota sem conta parecida não aparece no mapa.
 */
export async function contasParecidas(
  db: Db, empresaId: string,
  notas: { id: string; fornecedorId: string | null; emitenteCnpj: string; valor: number; valorLiquido: number | null; dataEmissao: Date }[],
): Promise<Map<string, ContaParecida[]>> {
  const mapa = new Map<string, ContaParecida[]>();
  if (!notas.length) return mapa;
  const cnpjs = [...new Set(notas.flatMap((n) => [n.emitenteCnpj, formatarCpfCnpj(n.emitenteCnpj)]))];
  const fornecedores = [...new Set(notas.map((n) => n.fornecedorId).filter((x): x is string => !!x))];
  const valores = [...new Set(notas.flatMap((n) => [n.valor, ...(n.valorLiquido != null ? [n.valorLiquido] : [])]))];
  const datas = notas.map((n) => janelaDuplicidade(n.dataEmissao));
  const gte = new Date(Math.min(...datas.map((d) => d.gte.getTime())));
  const lte = new Date(Math.max(...datas.map((d) => d.lte.getTime())));
  const contas = await db.contaPagar.findMany({
    where: {
      empresaId, status: { not: "CANCELADO" }, valorTotal: { in: valores },
      OR: [
        { fornecedorCnpj: { in: cnpjs } },
        ...(fornecedores.length ? [{ fornecedorId: { in: fornecedores } }] : []),
        // Conta de um fornecedor cadastrado com esse CNPJ (a conta antiga pode estar sem o CNPJ no texto)
        { fornecedorCadastro: { documento: { in: cnpjs } } },
      ],
      AND: [{ OR: [{ dataVencimento: { gte, lte } }, { dataVencimento: null, criadoEm: { gte, lte } }] }],
    },
    select: { ...SELECT_CONTA, fornecedorCadastro: { select: { documento: true } } },
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
  });
  const ligadas = await jaLigadas(db, empresaId, contas.map((c) => c.id));
  for (const n of notas) {
    const achadas = contas.filter((c) => !ligadas.has(c.id) && pareceMesmaConta(n, {
      fornecedorId: c.fornecedorId, fornecedorCnpj: c.fornecedorCnpj ?? c.fornecedorCadastro?.documento ?? null,
      valorTotal: Number(c.valorTotal), data: c.dataVencimento ?? c.criadoEm,
    }));
    if (achadas.length) mapa.set(n.id, achadas.slice(0, 3).map(paraTela));
  }
  return mapa;
}

/**
 * O fornecedor tem uma COMPRA DE SERVIÇO que esta nota pode estar cobrando: o pedido ainda por receber (a conta nasce no
 * recebimento) ou já recebido com a conta sem nota ligada. O valor pode ter mudado, então não se compara: quem informa
 * é a pessoa (Vincular ou Gerar). Sem isto o parceiro ficava com duas contas a pagar pelo mesmo serviço.
 */
async function temCompraDeServico(db: Db, empresaId: string, fornecedorId: string, dataEmissao: Date): Promise<boolean> {
  const criadoEm = janelaDuplicidade(dataEmissao);
  const p = await db.pedidoCompraInterno.findFirst({
    where: {
      empresaId, fornecedorId, tipoCompra: "SERVICO", criadoEm,
      OR: [
        { status: { in: ["SOLICITADO", "COTANDO", "COMPRADO", "ENTREGUE", "PARCIAL"] } },
        { recebimentos: { some: { contasPagar: { some: { status: { not: "CANCELADO" }, notasRecebidas: { none: {} } } } } } },
      ],
    },
    select: { id: true },
  });
  return !!p;
}

/** A NFS-e do fornecedor que já gerou a própria conta a pagar (sozinha ou pelo Gerar), perto desta data: o aviso do Receber */
export async function contaDaNotaDoFornecedor(db: Db, empresaId: string, fornecedorId: string, perto: Date) {
  return db.notaRecebida.findFirst({
    where: {
      empresaId, fornecedorId, tipo: "NFSE", situacao: "IMPORTADA", situacaoFiscal: { not: "CANCELADA" }, dataEmissao: janelaDuplicidade(perto),
      contaPagar: { status: { not: "CANCELADO" } },
    },
    orderBy: { dataEmissao: "desc" }, select: { numero: true, contaPagar: { select: { numero: true, valorTotal: true } } },
  });
}

/* ───────── Gerar ───────── */

export interface ResultadoGerar { contaId: string; numero: string; fornecedorCriado: boolean }

/**
 * Gera a conta a pagar da nota. `usuarioId` null = a rotina (sozinha). Recusa nota cancelada ou que já tem conta. A
 * nota é "pega" (A informar → Importada) na mesma transação que cria a conta: ou as duas coisas, ou nenhuma.
 */
export function gerarConta(empresaId: string, notaId: string, usuarioId: string | null, marcar?: MarcarSemCampo | null): Promise<ResultadoGerar> {
  return recusaComo((m) => new ErroRecebidas(m, 409), () => gerarContaSemTrava(empresaId, notaId, usuarioId, marcar));
}

async function gerarContaSemTrava(empresaId: string, notaId: string, usuarioId: string | null, marcar?: MarcarSemCampo | null): Promise<ResultadoGerar> {
  await soltarContaCancelada(prisma, empresaId, notaId);
  const n = await notaDaEmpresa(prisma, empresaId, notaId);
  if (n.tipo !== "NFSE") throw new ErroRecebidas("Por enquanto só a NFS-e gera a conta por aqui.", 409);
  const motivo = motivoNaoGerar({ cancelada: n.situacaoFiscal === "CANCELADA", temConta: !!n.contaPagarId });
  if (motivo) throw new ErroRecebidas(motivo, 409);
  // O fornecedor fora da transação: a chave única recusada lá dentro desfaria a transação inteira
  const antes = await prisma.fornecedor.count({ where: { empresaId, documento: { in: [n.emitenteCnpj, formatarCpfCnpj(n.emitenteCnpj)] } } });
  const f = await fornecedorDaNota(prisma, empresaId, n.emitenteCnpj, n.emitenteNome, marcar);
  return prisma.$transaction(async (tx) => {
    const pegou = await tx.notaRecebida.updateMany({ where: { id: n.id, empresaId, contaPagarId: null }, data: { situacao: "IMPORTADA" } });
    if (pegou.count !== 1) throw new ErroRecebidas("Esta nota já tem conta a pagar.", 409);
    const categoriaId = f.categoriaPadrao?.ativo ? f.categoriaPadrao.id : await categoriaPadraoId(tx, empresaId, "NOTA_COMPRA");
    const d = dadosDaConta({
      serie: n.serie, numero: n.numero, chave: n.chave, dataEmissao: n.dataEmissao,
      competencia: n.competencia ? n.competencia.toISOString().slice(0, 10) : null,
      valor: Number(n.valor), valorLiquido: num(n.valorLiquido), descricao: n.descricao,
    });
    const conta = await criarDespesa(tx, {
      empresaId,
      entrada: {
        fornecedorId: f.id, favorecido: f.nome, fornecedorCnpj: f.documento ?? n.emitenteCnpj,
        descricao: d.descricao, valor: d.valor, dataVencimento: d.dataVencimento, dataCompetencia: d.dataCompetencia,
        contaBancariaId: await contaPadraoDaEmpresa(empresaId, tx), categoriaId, centroCustoId: f.centroCustoPadrao?.ativo ? f.centroCustoPadrao.id : null, observacao: d.observacao,
        criadoPorId: usuarioId,
      },
    });
    await tx.notaRecebida.update({ where: { id: n.id }, data: { contaPagarId: conta.id, fornecedorId: f.id } });
    return { contaId: conta.id, numero: conta.numero, fornecedorCriado: antes === 0 };
  }, { timeout: 20_000, maxWait: 10_000 });
}

/**
 * A nota que acabou de chegar pela busca: gera a conta sozinha quando pode; senão fica "A informar". Nunca lança
 * erro (a busca das outras notas segue): erro aqui também deixa a nota "A informar".
 */
export async function processarNova(
  empresaId: string, notaId: string, o: { temFinanceiro?: boolean; ativadaEm?: Date | null } = {},
): Promise<"importada" | "a_informar"> {
  try {
    const temFinanceiro = o.temFinanceiro ?? await temModulo(empresaId, "financeiro");
    if (!temFinanceiro) return "a_informar";
    const n = await notaDaEmpresa(prisma, empresaId, notaId);
    if (n.tipo !== "NFSE" || n.contaPagarId || n.situacaoFiscal === "CANCELADA") return "a_informar";
    if (!geraSozinha(n.dataEmissao, o.ativadaEm ?? null)) return "a_informar";
    const f = await prisma.fornecedor.findFirst({ where: { empresaId, documento: { in: [n.emitenteCnpj, formatarCpfCnpj(n.emitenteCnpj)] } }, select: { id: true } });
    const parecidas = await contasParecidas(prisma, empresaId, [{
      id: n.id, fornecedorId: f?.id ?? null, emitenteCnpj: n.emitenteCnpj, valor: Number(n.valor), valorLiquido: num(n.valorLiquido), dataEmissao: n.dataEmissao,
    }]);
    if (parecidas.size) return "a_informar";
    if (f && (await temCompraDeServico(prisma, empresaId, f.id, n.dataEmissao))) return "a_informar";
    await gerarConta(empresaId, notaId, null);
    return "importada";
  } catch (e) {
    console.error("[notas-recebidas] gerar sozinha", e instanceof Error ? e.message : e);
    return "a_informar";
  }
}

/**
 * Caçada FC-2: o Excluir da conta a pagar só a cancela, e o `contaPagarId` ficava gravado. A nota mostrava "CP-x
 * (cancelada)" sem Gerar, sem Vincular e sem Desfazer, travada para sempre. A conta cancelada não vale como a conta
 * da nota: solta a ligação e a nota volta a "A informar" (só se a conta ainda estiver cancelada no momento).
 */
async function soltarContaCancelada(db: Db, empresaId: string, notaId: string) {
  await db.notaRecebida.updateMany({
    where: { id: notaId, empresaId, contaPagar: { status: "CANCELADO" } },
    data: { contaPagarId: null, situacao: "A_INFORMAR" },
  });
}

/* ───────── Vincular ───────── */

export async function vincularConta(empresaId: string, notaId: string, contaPagarId: string) {
  return prisma.$transaction(async (tx) => {
    await soltarContaCancelada(tx, empresaId, notaId);
    const n = await notaDaEmpresa(tx, empresaId, notaId);
    if (n.contaPagarId) throw new ErroRecebidas("Esta nota já tem conta a pagar.", 409);
    // PR4: a NF-e que virou nota de compra tem as contas dela (uma por duplicata, ao lançar a compra)
    if (n.notaCompraId) throw new ErroRecebidas("Esta nota já tem nota de compra.", 409);
    const c = await tx.contaPagar.findFirst({ where: { id: contaPagarId, empresaId }, select: { id: true, numero: true, status: true, fornecedorId: true } });
    if (!c) throw new ErroRecebidas("Conta a pagar não encontrada. Atualize a página.", 404);
    if (c.status === "CANCELADO") throw new ErroRecebidas("Esta conta foi cancelada. Escolha outra.", 409);
    // Duas notas na mesma conta ao mesmo tempo: a segunda espera e encontra a primeira
    await tx.$queryRaw`SELECT id FROM contas_pagar WHERE id = ${c.id} FOR UPDATE`;
    const outra = await tx.notaRecebida.findFirst({ where: { empresaId, contaPagarId: c.id, id: { not: n.id } }, select: { numero: true, serie: true } });
    if (outra) throw new ErroRecebidas(`Esta conta já está ligada à nota ${outra.serie ? `${outra.serie}-` : ""}${outra.numero}.`, 409);
    const pegou = await tx.notaRecebida.updateMany({
      where: { id: n.id, empresaId, contaPagarId: null, notaCompraId: null },
      data: { situacao: "VINCULADA", contaPagarId: c.id, fornecedorId: c.fornecedorId ?? n.fornecedorId },
    });
    if (pegou.count !== 1) throw new ErroRecebidas("Esta nota já tem conta a pagar.", 409);
    return { contaId: c.id, numero: c.numero };
  });
}

/** Desfaz o vínculo (só o Vincular; a conta continua como estava). A nota volta para "A informar" */
export async function desfazerVinculo(empresaId: string, notaId: string) {
  const n = await notaDaEmpresa(prisma, empresaId, notaId);
  if (n.situacao !== "VINCULADA" || !n.contaPagarId) throw new ErroRecebidas("Só a nota vinculada a uma conta que já existia pode ser desvinculada.", 409);
  await prisma.notaRecebida.updateMany({ where: { id: n.id, empresaId, situacao: "VINCULADA" }, data: { situacao: n.notaCompraId ? "IMPORTADA" : "A_INFORMAR", contaPagarId: null } });
}

/**
 * As contas para o Vincular. Sem texto: as parecidas com a nota primeiro, depois as do mesmo fornecedor (as mais
 * recentes). Com texto: número, descrição ou fornecedor. Nunca as canceladas nem as já ligadas a outra nota.
 */
export async function contasParaVincular(empresaId: string, notaId: string, q: string, semFolha = false) {
  const n = await notaDaEmpresa(prisma, empresaId, notaId);
  const cnpjs = [n.emitenteCnpj, formatarCpfCnpj(n.emitenteCnpj)];
  const texto = literalNaBusca(q.trim().slice(0, 100));
  const doFornecedor: Prisma.ContaPagarWhereInput = {
    OR: [{ fornecedorCnpj: { in: cnpjs } }, { fornecedorCadastro: { documento: { in: cnpjs } } }, ...(n.fornecedorId ? [{ fornecedorId: n.fornecedorId }] : [])],
  };
  const contas = await prisma.contaPagar.findMany({
    where: await ignorarAcento("ContaPagar", empresaId, {
      // As já ligadas saem na consulta: o corte das 40 mais novas não pode esconder a conta livre mais antiga
      empresaId, status: { not: "CANCELADO" }, notasRecebidas: { none: {} },
      ...(semFolha && { AND: [(await condicoesDaFolha(empresaId)).semFolha] }),
      ...(texto
        ? { OR: [{ numero: { contains: texto, mode: "insensitive" } }, { descricao: { contains: texto, mode: "insensitive" } }, { fornecedor: { contains: texto, mode: "insensitive" } }] }
        : doFornecedor),
    } satisfies Prisma.ContaPagarWhereInput),
    select: SELECT_CONTA,
    orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
    take: 40,
  });
  const parecidas = (await contasParecidas(prisma, empresaId, [{
    id: n.id, fornecedorId: n.fornecedorId, emitenteCnpj: n.emitenteCnpj, valor: Number(n.valor), valorLiquido: num(n.valorLiquido), dataEmissao: n.dataEmissao,
  }])).get(n.id) ?? [];
  const idsParecidas = new Set(parecidas.map((c) => c.id));
  const resto = contas.filter((c) => !idsParecidas.has(c.id)).map(paraTela);
  // Com texto, a parecida só entra se também casar com o texto
  const primeiro = texto ? parecidas.filter((p) => contas.some((c) => c.id === p.id)) : parecidas;
  return { contas: [...primeiro.map((c) => ({ ...c, parecida: true })), ...resto.map((c) => ({ ...c, parecida: false }))].slice(0, 20) };
}
