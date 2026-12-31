/**
 * Frente F, item 2: ESTOQUE POR VEÍCULO e a TRANSFERÊNCIA entre o almoxarifado e o veículo (Estoque › Veículos).
 *
 * O saldo de cada produto no veículo é o de lib/estoque/veiculo (base da última contagem aprovada + carregado − usado).
 * Aqui entram:
 *  - a lista dos veículos da empresa, com quantos produtos cada um tem e o último movimento;
 *  - o estoque de um veículo: os produtos com saldo conhecido e os que tiveram movimento sem contagem;
 *  - a transferência manual (estoque_transferencias.origem = "MANUAL"): positiva vai do almoxarifado para o veículo,
 *    negativa volta para o almoxarifado. Como o "Carregado" do app, não muda o saldo da empresa (o material continua
 *    da empresa, só muda de lugar).
 *
 * Tudo por empresaId. Gravar pede Estoque › Gerenciar e "Controlar estoque do veículo" ligado (quem chama confere a
 * permissão; a configuração é conferida aqui).
 */
import { codigoDoProduto, type CodigoVisto } from "@/lib/produtos/codigo";
import type { Prisma } from "@prisma/client";
import { JANELA_ESTOQUE_MS, msgRepetida } from "@/lib/ao-mesmo-tempo/repetida";
import { prisma } from "@/lib/prisma";
import { arred } from "@/lib/estoque/regras";
import { basesDoVeiculo, controlaEstoqueVeiculo, entradasManuaisDoVeiculo, saldosDoVeiculo } from "@/lib/estoque/veiculo";
import { manuaisComLocal } from "@/lib/estoque/locais-movimentos";
import { nomesDosLocais } from "@/lib/estoque/locais-server";
import { ORIGEM_MANUAL, outrasPontas, SELECT_PONTA } from "@/lib/estoque/transferencia-par";

export { ORIGEM_MANUAL };
export type SentidoTransferencia = "PARA_VEICULO" | "PARA_ALMOXARIFADO";

export class ErroTransferencia extends Error { constructor(readonly status: number, msg: string, readonly repetida = false) { super(msg); } }

const rotuloVeiculo = (v: { placa: string; modelo: string }) => `${v.placa} · ${v.modelo}`;

export interface VeiculoComEstoque {
  id: string; placa: string; modelo: string; rotulo: string; equipe: string | null; status: string;
  produtos: number; semContagem: number; ultimaContagem: Date | null; ultimoMovimento: Date | null;
}

/** Os veículos da empresa (os inativos só se tiverem algum movimento), com o resumo do estoque de cada um */
export async function veiculosComEstoque(empresaId: string): Promise<VeiculoComEstoque[]> {
  const [veiculos, transf, usos, contagens, manuais] = await Promise.all([
    prisma.veiculo.findMany({
      where: { empresaId }, orderBy: { placa: "asc" },
      select: { id: true, placa: true, modelo: true, status: true, equipe: { select: { nome: true } } },
    }),
    prisma.estoqueTransferencia.groupBy({ by: ["veiculoId", "produtoId"], where: { empresaId }, _max: { criadoEm: true } }),
    prisma.atividadeMaterial.groupBy({
      by: ["veiculoId", "produtoId"], where: { empresaId, veiculoId: { not: null }, produtoId: { not: null }, removidoEm: null, osMaterialId: null },
      _max: { criadoEm: true },
    }),
    // Como lib/estoque/veiculo › basesDoVeiculo: vale o item aprovado (a contagem pode ter outros itens em aberto)
    prisma.contagemEstoqueItem.findMany({
      where: { empresaId, situacao: "APROVADO", quantidade: { not: null }, contadoEm: { not: null }, contagem: { localTipo: "VEICULO", veiculoId: { not: null } } },
      select: { produtoId: true, contadoEm: true, contagem: { select: { veiculoId: true } } },
    }),
    manuaisComLocal(prisma, empresaId, null),
  ]);
  const porVeiculo = new Map<string, { produtos: Set<string>; contados: Set<string>; ultimaContagem: Date | null; ultimoMovimento: Date | null }>();
  const dele = (id: string) => {
    let r = porVeiculo.get(id);
    if (!r) porVeiculo.set(id, (r = { produtos: new Set(), contados: new Set(), ultimaContagem: null, ultimoMovimento: null }));
    return r;
  };
  const maisRecente = (a: Date | null, b: Date | null | undefined) => (!b ? a : !a || b > a ? b : a);
  for (const i of contagens) {
    const r = dele(i.contagem.veiculoId!);
    r.produtos.add(i.produtoId); r.contados.add(i.produtoId);
    r.ultimaContagem = maisRecente(r.ultimaContagem, i.contadoEm);
  }
  for (const t of transf) { const r = dele(t.veiculoId); r.produtos.add(t.produtoId); r.ultimoMovimento = maisRecente(r.ultimoMovimento, t._max.criadoEm); }
  for (const m of manuais.veiculos) { const r = dele(m.localId); r.produtos.add(m.produtoId); r.ultimoMovimento = maisRecente(r.ultimoMovimento, m.data); }
  for (const u of usos) { const r = dele(u.veiculoId!); r.produtos.add(u.produtoId!); r.ultimoMovimento = maisRecente(r.ultimoMovimento, u._max.criadoEm); }
  return veiculos
    .filter((v) => v.status !== "INATIVO" || porVeiculo.has(v.id))
    .map((v) => {
      const r = porVeiculo.get(v.id);
      return {
        id: v.id, placa: v.placa, modelo: v.modelo, rotulo: rotuloVeiculo(v), equipe: v.equipe?.nome ?? null, status: v.status,
        produtos: r?.produtos.size ?? 0, semContagem: r ? [...r.produtos].filter((p) => !r.contados.has(p)).length : 0,
        ultimaContagem: r?.ultimaContagem ?? null, ultimoMovimento: r?.ultimoMovimento ?? null,
      };
    });
}

export interface ItemDoVeiculo {
  produtoId: string; codigo: CodigoVisto; nome: string; unidade: string; ativo: boolean;
  /** null = sem contagem aprovada do veículo: o saldo não é conhecido */
  saldo: number | null;
  /** Sem contagem: o que foi registrado no veículo (entrou − saiu, nunca menos que zero) */
  registrado?: number;
  contadoEm: Date | null;
  /** Depois da contagem (ou desde sempre, sem contagem) */
  entrou: number; saiu: number;
  saldoEmpresa: number;
}

export interface TransferenciaDoVeiculo {
  id: string; criadoEm: Date; produto: string; unidade: string; quantidade: number;
  sentido: SentidoTransferencia; /** "Depósito → ABC1D23 · Strada" */ trajeto: string; origem: "MANUAL" | "APP"; observacao: string | null; por: string | null;
}

/** O estoque de um veículo: cada produto com saldo (ou sem contagem) e as últimas transferências */
export async function estoqueDoVeiculo(empresaId: string, veiculoId: string) {
  const veiculo = await prisma.veiculo.findFirst({
    where: { id: veiculoId, empresaId },
    select: { id: true, placa: true, modelo: true, status: true, equipe: { select: { nome: true } } },
  });
  if (!veiculo) return null;
  const [bases, saldos, transferidos, manuais, usos, recentes] = await Promise.all([
    basesDoVeiculo(empresaId, veiculoId, null),
    saldosDoVeiculo(empresaId, veiculoId, null),
    prisma.estoqueTransferencia.findMany({ where: { empresaId, veiculoId }, select: { produtoId: true, quantidade: true, criadoEm: true } }),
    entradasManuaisDoVeiculo(empresaId, veiculoId, null),
    prisma.atividadeMaterial.findMany({
      where: { empresaId, veiculoId, produtoId: { not: null }, removidoEm: null, osMaterialId: null },
      select: { produtoId: true, quantidade: true, criadoEm: true },
    }),
    prisma.estoqueTransferencia.findMany({
      where: { empresaId, veiculoId }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], take: 30,
      select: { ...SELECT_PONTA, observacao: true, produto: { select: { nome: true, unidade: true } } },
    }),
  ]);
  const transf = [...transferidos, ...manuais];
  const ids = new Set<string>([...bases.keys(), ...transf.map((t) => t.produtoId), ...usos.map((u) => u.produtoId!)]);
  const [produtos, pessoas, pares, nomes] = await Promise.all([
    prisma.produto.findMany({
      where: { empresaId, id: { in: [...ids] } }, orderBy: { nome: "asc" },
      select: { id: true, codigo: true, sku: true, nome: true, unidade: true, ativo: true, saldo: true },
    }),
    prisma.usuario.findMany({
      where: { empresaId, id: { in: [...new Set(recentes.map((r) => r.criadoPorId).filter((x): x is string => !!x))] } },
      select: { id: true, nome: true },
    }),
    outrasPontas(empresaId, recentes),
    nomesDosLocais(empresaId),
  ]);
  const nomeDe = new Map(pessoas.map((p) => [p.id, p.nome]));
  const itens: ItemDoVeiculo[] = produtos.map((p) => {
    const base = bases.get(p.id);
    const depois = (d: Date) => !base || d > base.em;
    const entrou = arred(transf.filter((t) => t.produtoId === p.id && depois(t.criadoEm) && Number(t.quantidade) > 0).reduce((s, t) => s + Number(t.quantidade), 0));
    const voltou = transf.filter((t) => t.produtoId === p.id && depois(t.criadoEm) && Number(t.quantidade) < 0).reduce((s, t) => s - Number(t.quantidade), 0);
    const usado = usos.filter((u) => u.produtoId === p.id && depois(u.criadoEm)).reduce((s, u) => s + Number(u.quantidade), 0);
    const saiu = arred(voltou + usado), saldo = saldos.get(p.id) ?? null;
    return {
      produtoId: p.id, codigo: codigoDoProduto(p), nome: p.nome, unidade: p.unidade, ativo: p.ativo,
      saldo, ...(saldo == null && { registrado: Math.max(0, arred(entrou - saiu)) }), contadoEm: base?.em ?? null,
      entrou, saiu, saldoEmpresa: Number(p.saldo),
    };
  });
  const transferencias: TransferenciaDoVeiculo[] = recentes.map((r) => {
    const volta = Number(r.quantidade) < 0, outro = nomes.de(pares.get(r.id)?.veiculoId ?? r.localId), este = rotuloVeiculo(veiculo);
    return {
      id: r.id, criadoEm: r.criadoEm, produto: r.produto.nome, unidade: r.produto.unidade, quantidade: Math.abs(Number(r.quantidade)),
      sentido: volta ? "PARA_ALMOXARIFADO" : "PARA_VEICULO", trajeto: volta ? `${este} → ${outro}` : `${outro} → ${este}`,
      origem: r.origem === ORIGEM_MANUAL ? "MANUAL" : "APP", observacao: r.observacao, por: r.criadoPorId ? nomeDe.get(r.criadoPorId) ?? null : null,
    };
  });
  return {
    veiculo: { id: veiculo.id, placa: veiculo.placa, modelo: veiculo.modelo, rotulo: rotuloVeiculo(veiculo), equipe: veiculo.equipe?.nome ?? null, status: veiculo.status },
    itens, transferencias,
  };
}

export interface DadosTransferencia {
  veiculoId: string; produtoId: string; quantidade: number; sentido: SentidoTransferencia; observacao?: string | null;
  /** Outra transferência igual de propósito (lib/ao-mesmo-tempo/repetida) */
  confirmarRepetida?: boolean;
}

/**
 * A transferência manual. Recusa: configuração desligada (409), veículo ou produto de outra empresa ou inativo (400),
 * produto que não controla estoque (400), quantidade não positiva (400) e, na volta ao almoxarifado, mais do que o
 * saldo conhecido do veículo (409). Sem contagem do veículo o saldo não é conhecido e a volta é aceita.
 */
export async function transferirManual(empresaId: string, usuarioId: string, d: DadosTransferencia, db: typeof prisma = prisma) {
  if (!(await controlaEstoqueVeiculo(empresaId, db))) throw new ErroTransferencia(409, "O estoque do veículo está desligado (Configurações › Conferência e estoque).");
  if (!(Number.isFinite(d.quantidade) && d.quantidade > 0)) throw new ErroTransferencia(400, "A quantidade precisa ser maior que zero.");
  const [veiculo, produto] = await Promise.all([
    db.veiculo.findFirst({ where: { id: d.veiculoId, empresaId }, select: { id: true, status: true } }),
    db.produto.findFirst({ where: { id: d.produtoId, empresaId }, select: { id: true, ativo: true, controlaEstoque: true, unidade: true } }),
  ]);
  if (!veiculo) throw new ErroTransferencia(400, "Veículo inválido. Escolha outro.");
  if (veiculo.status === "INATIVO" && d.sentido === "PARA_VEICULO") throw new ErroTransferencia(400, "Este veículo está inativo.");
  if (!produto) throw new ErroTransferencia(400, "Produto inválido. Escolha outro.");
  if (!produto.ativo && d.sentido === "PARA_VEICULO") throw new ErroTransferencia(400, "Este produto está inativo.");
  if (!produto.controlaEstoque) throw new ErroTransferencia(400, "Este produto não controla estoque.");
  const qtd = arred(d.quantidade);
  return db.$transaction(async (tx: Prisma.TransactionClient) => {
    // As transferências do mesmo produto e veículo entram em fila: o saldo conferido é o que vale na hora de gravar
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`estoque-veiculo:${veiculo.id}:${produto.id}`}))`;
    const quantidade = d.sentido === "PARA_VEICULO" ? qtd : -qtd;
    if (!d.confirmarRepetida) {
      const igual = await tx.estoqueTransferencia.findFirst({
        where: { empresaId, veiculoId: veiculo.id, produtoId: produto.id, quantidade, origem: ORIGEM_MANUAL, criadoEm: { gte: new Date(Date.now() - JANELA_ESTOQUE_MS) } },
        orderBy: { criadoEm: "desc" }, select: { criadoEm: true, criadoPorId: true },
      });
      if (igual) {
        const quem = igual.criadoPorId ? await tx.usuario.findUnique({ where: { id: igual.criadoPorId }, select: { nome: true } }) : null;
        throw new ErroTransferencia(409, msgRepetida(`Transferência de ${qtd.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${produto.unidade}`, quem?.nome, igual.criadoEm), true);
      }
    }
    if (d.sentido === "PARA_ALMOXARIFADO") {
      const saldo = (await saldosDoVeiculo(empresaId, veiculo.id, [produto.id], tx)).get(produto.id);
      if (saldo !== undefined && qtd > saldo + 1e-9)
        throw new ErroTransferencia(409, `O veículo tem ${saldo.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${produto.unidade} deste produto.`);
    }
    const t = await tx.estoqueTransferencia.create({
      data: {
        empresaId, veiculoId: veiculo.id, produtoId: produto.id, quantidade,
        origem: ORIGEM_MANUAL, observacao: d.observacao?.trim() || null, criadoPorId: usuarioId,
      },
      select: { id: true, criadoEm: true },
    });
    const saldoVeiculo = (await saldosDoVeiculo(empresaId, veiculo.id, [produto.id], tx)).get(produto.id) ?? null;
    return { id: t.id, criadoEm: t.criadoEm, saldoVeiculo };
  }, { timeout: 20_000, maxWait: 10_000 });
}
