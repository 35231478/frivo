/**
 * A17 (segunda rodada, item 1): ESTOQUE DO VEÍCULO.
 *
 * O saldo do produto continua UM só (o da empresa, lib/estoque/servidor). O veículo tem um saldo de acompanhamento,
 * ligado em Configurações › Conferência e estoque ("Controlar estoque do veículo", padrão desligado):
 *
 *   saldo do veículo = base + carregado depois da base − usado em campo depois da base
 *
 *  - BASE: a última contagem APROVADA daquele veículo com aquele produto (a quantidade contada, na hora em que foi
 *    contada). Sem contagem aprovada: sem base, saldo desconhecido (null): o app não mostra saldo nem aviso.
 *  - CARREGADO: a entrada ou saída manual feita no veículo e o "Carregado" do "O que levar" (tabela estoque_transferencias), do estoque da empresa para o veículo.
 *    Não mexe no saldo da empresa: o material continua da empresa, só muda de lugar.
 *  - USADO: o material lançado em campo com aquele veículo (atividade_materiais.veiculo_id), sem os estornados e sem o
 *    que saiu de uma separação da OS (esse saiu do almoxarifado para a OS, não do veículo).
 *
 * Desligado: nada disso aparece no app (catálogo sem saldo, nenhum aviso de estoque) e o "Carregado" é recusado.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { arred } from "@/lib/estoque/regras";

type Db = Prisma.TransactionClient | typeof prisma;

/** A configuração da empresa (sem linha de configuração: o padrão de fábrica, desligado) */
export async function controlaEstoqueVeiculo(empresaId: string, db: Db = prisma): Promise<boolean> {
  const c = await db.configuracao.findUnique({ where: { empresaId }, select: { controlarEstoqueVeiculo: true } });
  return c?.controlarEstoqueVeiculo ?? false;
}

export interface BaseVeiculo { quantidade: number; em: Date }

/** A base de cada produto no veículo: a última contagem aprovada (por produto) */
export async function basesDoVeiculo(empresaId: string, veiculoId: string, produtoIds: readonly string[] | null, db: Db = prisma, ate?: Date): Promise<Map<string, BaseVeiculo>> {
  const itens = await db.contagemEstoqueItem.findMany({
    where: {
      empresaId, situacao: "APROVADO", quantidade: { not: null }, contadoEm: ate ? { not: null, lte: ate } : { not: null },
      contagem: { veiculoId, localTipo: "VEICULO" },
      ...(produtoIds && { produtoId: { in: [...produtoIds] } }),
    },
    orderBy: { contadoEm: "desc" },
    select: { produtoId: true, quantidade: true, contadoEm: true },
  });
  const bases = new Map<string, BaseVeiculo>();
  for (const i of itens) if (!bases.has(i.produtoId)) bases.set(i.produtoId, { quantidade: Number(i.quantidade), em: i.contadoEm! });
  return bases;
}

/** Conta pura: base + carregado − usado (cada lista já filtrada para depois da base) */
export const saldoDoVeiculoPuro = (base: number, carregados: readonly number[], usados: readonly number[]) =>
  arred(base + carregados.reduce((s, q) => s + q, 0) - usados.reduce((s, q) => s + q, 0));

/** Primeira contagem do veículo: o saldo é o contado (o que já havia nele não é sobra) ou o registrado, se faltou alguma coisa */
export const primeiroSaldoDoVeiculo = (contado: number, registrado: number | undefined) => arred(Math.max(contado, registrado ?? 0));

/**
 * A entrada ou saída manual feita no veículo (Nova movimentação, com o veículo como local): conta como carregado, com o
 * sinal dela. O uso em campo e a contagem também gravam o veículo no local_id, mas têm outra origem e outra conta.
 */
export async function entradasManuaisDoVeiculo(empresaId: string, veiculoId: string, produtoIds: readonly string[] | null, db: Db = prisma, data?: Prisma.DateTimeFilter) {
  const movs = await db.movimentacaoEstoque.findMany({
    where: { empresaId, localId: veiculoId, refId: null, origem: { in: ["ENTRADA_MANUAL", "AJUSTE"] }, ...(produtoIds && { produtoId: { in: [...produtoIds] } }), ...(data && { data }) },
    select: { produtoId: true, quantidade: true, data: true },
  });
  return movs.map((m) => ({ produtoId: m.produtoId, quantidade: m.quantidade, criadoEm: m.data }));
}

/**
 * O saldo de cada produto no veículo (produtoId → saldo). Produto sem base fica de fora (saldo desconhecido).
 * `produtoIds` null = todos os que têm base. `ate`: o saldo naquele momento (a contagem do veículo); ausente = agora.
 */
export async function saldosDoVeiculo(
  empresaId: string, veiculoId: string, produtoIds: readonly string[] | null = null, db: Db = prisma, ate?: Date,
): Promise<Map<string, number>> {
  const bases = await basesDoVeiculo(empresaId, veiculoId, produtoIds, db, ate);
  if (!bases.size) return new Map();
  const ids = [...bases.keys()];
  const desde = new Date(Math.min(...[...bases.values()].map((b) => b.em.getTime())));
  const criadoEm = ate ? { gt: desde, lte: ate } : { gt: desde };
  const [transferidos, manuais, usados] = await Promise.all([
    db.estoqueTransferencia.findMany({ where: { empresaId, veiculoId, produtoId: { in: ids }, criadoEm }, select: { produtoId: true, quantidade: true, criadoEm: true } }),
    entradasManuaisDoVeiculo(empresaId, veiculoId, ids, db, criadoEm),
    db.atividadeMaterial.findMany({
      where: { empresaId, veiculoId, produtoId: { in: ids }, removidoEm: null, osMaterialId: null, criadoEm },
      select: { produtoId: true, quantidade: true, criadoEm: true },
    }),
  ]);
  const carregados = [...transferidos, ...manuais];
  const saida = new Map<string, number>();
  for (const [produtoId, b] of bases) {
    const depois = <T extends { produtoId: string | null; criadoEm: Date; quantidade: Prisma.Decimal }>(l: T[]) =>
      l.filter((x) => x.produtoId === produtoId && x.criadoEm > b.em).map((x) => Number(x.quantidade));
    saida.set(produtoId, saldoDoVeiculoPuro(b.quantidade, depois(carregados), depois(usados)));
  }
  return saida;
}

/** O veículo padrão do técnico (lib/tecnico/sessao › tecnicoDaSessao dá o técnico); sem veículo: null */
export async function veiculoDoTecnico(empresaId: string, tecnicoId: string | null | undefined, db: Db = prisma): Promise<string | null> {
  if (!tecnicoId) return null;
  const t = await db.tecnico.findFirst({ where: { id: tecnicoId, empresaId, ativo: true }, select: { veiculoId: true } });
  return t?.veiculoId ?? null;
}

export class ErroCarregado extends Error { constructor(readonly status: number, msg: string) { super(msg); } }

export const MSG_VEICULO_FORA_DO_TECNICO = "Este veículo não é seu nem da sua equipe. Fale com o escritório.";
export const MSG_OS_FORA_DO_TECNICO = "Esta OS não está atribuída a este colaborador. Fale com o escritório.";

/**
 * SEG-22 (varredura de segurança 18/12): no app do colaborador (modo técnico), o "Carregado" só vale para um veículo
 * dele (o padrão do cadastro, o que ele é responsável ou o de uma equipe em que está, como líder ou membro) e para
 * uma OS/atividade em que ele tem atividade. Antes aceitava qualquer veículo e qualquer OS da empresa. Fora do modo
 * técnico (escritório), nada muda. Veículo, OS ou atividade que não existem na empresa seguem para registrarCarregado,
 * que responde o 400 dele (como antes). Devolve o motivo da recusa (403) ou null.
 */
export async function recusaCarregadoDoTecnico(empresaId: string, tecnicoId: string | null, d: Pick<DadosCarregado, "veiculoId" | "ordemServicoId" | "atividadeId">): Promise<string | null> {
  const daEquipe = { OR: [{ liderId: tecnicoId ?? "" }, { membros: { some: { id: tecnicoId ?? "" } } }] };
  const meuVeiculo = tecnicoId ? [{ colaboradoresPadrao: { some: { id: tecnicoId } } }, { responsavelId: tecnicoId }, { equipe: daEquipe }] : [];
  const veiculo = await prisma.veiculo.findFirst({ where: { id: d.veiculoId, empresaId }, select: { id: true } });
  if (veiculo && !(meuVeiculo.length && (await prisma.veiculo.count({ where: { id: veiculo.id, OR: meuVeiculo } }))))
    return MSG_VEICULO_FORA_DO_TECNICO;
  const minhas = { OR: [{ tecnicoId: tecnicoId ?? "" }, { tecnicosEquipe: { some: { tecnicoId: tecnicoId ?? "" } } }] };
  if (d.ordemServicoId && (await prisma.ordemServico.count({ where: { id: d.ordemServicoId, empresaId } }))
    && !(tecnicoId && (await prisma.atividadeOs.count({ where: { ordemServicoId: d.ordemServicoId, empresaId, ...minhas } }))))
    return MSG_OS_FORA_DO_TECNICO;
  if (d.atividadeId && (await prisma.atividadeOs.count({ where: { id: d.atividadeId, empresaId } }))
    && !(tecnicoId && (await prisma.atividadeOs.count({ where: { id: d.atividadeId, empresaId, ...minhas } }))))
    return MSG_OS_FORA_DO_TECNICO;
  return null;
}

export interface DadosCarregado {
  veiculoId: string; produtoId: string; quantidade: number;
  ordemServicoId?: string | null; atividadeId?: string | null;
}

/**
 * "Carregado" (O que levar): o item saiu do estoque da empresa para o veículo. Grava a transferência; o saldo da
 * empresa não muda. Recusa com a configuração desligada, veículo ou produto de outra empresa, produto que não controla
 * estoque e quantidade não positiva.
 */
export async function registrarCarregado(empresaId: string, usuarioId: string, d: DadosCarregado) {
  if (!(await controlaEstoqueVeiculo(empresaId))) throw new ErroCarregado(409, "O estoque do veículo está desligado (Configurações › Conferência e estoque).");
  if (!(Number.isFinite(d.quantidade) && d.quantidade > 0)) throw new ErroCarregado(400, "A quantidade precisa ser maior que zero.");
  const [veiculo, produto] = await Promise.all([
    prisma.veiculo.findFirst({ where: { id: d.veiculoId, empresaId }, select: { id: true } }),
    prisma.produto.findFirst({ where: { id: d.produtoId, empresaId, ativo: true }, select: { id: true, controlaEstoque: true } }),
  ]);
  if (!veiculo) throw new ErroCarregado(400, "Veículo inválido. Escolha outro.");
  if (!produto) throw new ErroCarregado(400, "Produto inválido. Escolha outro.");
  if (!produto.controlaEstoque) throw new ErroCarregado(400, "Este produto não controla estoque.");
  if (d.ordemServicoId && !(await prisma.ordemServico.findFirst({ where: { id: d.ordemServicoId, empresaId }, select: { id: true } })))
    throw new ErroCarregado(400, "OS inválida. Atualize a página e tente de novo.");
  if (d.atividadeId && !(await prisma.atividadeOs.findFirst({ where: { id: d.atividadeId, empresaId, ...(d.ordemServicoId && { ordemServicoId: d.ordemServicoId }) }, select: { id: true } })))
    throw new ErroCarregado(400, "Atividade inválida. Atualize a página e tente de novo.");
  const t = await prisma.estoqueTransferencia.create({
    data: {
      empresaId, veiculoId: veiculo.id, produtoId: produto.id, quantidade: arred(d.quantidade),
      ordemServicoId: d.ordemServicoId ?? null, atividadeId: d.atividadeId ?? null, criadoPorId: usuarioId,
    },
    select: { id: true, criadoEm: true },
  });
  const saldo = (await saldosDoVeiculo(empresaId, veiculo.id, [produto.id])).get(produto.id) ?? null;
  return { id: t.id, criadoEm: t.criadoEm, saldoVeiculo: saldo };
}
