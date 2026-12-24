/**
 * Frente F (item 4): atualizar o preço de venda em lote, com o registro do antes e depois e o DESFAZER.
 * Tudo filtrado pela empresa da sessão: id de outra empresa não entra (nem na prévia).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { custosMedios } from "@/lib/estoque/custo";
import { arred2 } from "@/lib/estoque/preco";
import { codigoDoProduto } from "@/lib/produtos/codigo";
import { registrarPrecos, type PrecoMudado } from "@/lib/auditoria/trilha-server";
import { mudou } from "@/lib/auditoria/trilha";
import { itensDoReajuste, precoReajustado, textoDoReajuste, type DadosReajuste, type ItemReajuste, type TipoReajuste } from "@/lib/produtos/reajuste";

export class ErroReajuste extends Error {
  constructor(public status: number, mensagem: string) { super(mensagem); }
}

/** Uma linha da prévia / do resultado */
export interface LinhaReajuste { produtoId: string; nome: string; codigo: string | number | null; antes: number | null; depois: number | null; /** Só para quem vê custo (a rota tira) */ custo?: number | null }

export interface ResultadoReajuste {
  /** O que muda (antes ≠ depois) */
  mudam: LinhaReajuste[];
  /** Sem preço para aumentar (só "Definir preço" muda), ou já está no preço */
  ficam: (LinhaReajuste & { motivo: string })[];
  /** Ids que não são produtos desta empresa */
  naoEncontrados: number;
  /** Gravado (não na prévia) */
  reajusteId?: string;
}

const numero = (v: unknown) => (v == null ? null : Number(v));

type Calculo = Pick<DadosReajuste, "ids" | "tipo" | "valor" | "arredondar" | "precos">;
type Banco = Prisma.TransactionClient | typeof prisma;

async function calcularCom(db: Banco, empresaId: string, d: Calculo): Promise<ResultadoReajuste> {
  const ids = [...new Set(d.ids)];
  const produtos = await db.produto.findMany({
    // O produto escolhido traz as variações ativas dele (na lista elas ficam embaixo do principal)
    where: { empresaId, OR: [{ id: { in: ids } }, { produtoPaiId: { in: ids }, ativo: true }] },
    select: { id: true, nome: true, codigo: true, sku: true, valorPadrao: true }, orderBy: { nome: "asc" },
  });
  const achados = new Set(produtos.map((p) => p.id));
  const custos = await custosMedios(empresaId, produtos.map((p) => p.id), db);
  const mudam: LinhaReajuste[] = [];
  const ficam: ResultadoReajuste["ficam"] = [];
  for (const p of produtos) {
    const antes = numero(p.valorPadrao);
    const custo = custos.get(p.id) ?? null;
    const digitado = d.precos?.[p.id];
    const depois = digitado != null ? arred2(digitado) : precoReajustado(antes, d.tipo, d.valor, { custo, arredondar: d.arredondar });
    const linha = { produtoId: p.id, nome: p.nome, codigo: codigoDoProduto(p), antes, depois, custo };
    if (depois == null) ficam.push({ ...linha, motivo: d.tipo === "MARGEM" ? "Sem custo médio: digite o preço." : "Sem preço de venda: digite o preço." });
    else if (antes === depois) ficam.push({ ...linha, motivo: "Já está neste preço." });
    else mudam.push(linha);
  }
  return { mudam, ficam, naoEncontrados: ids.filter((id) => !achados.has(id)).length };
}

/** A prévia: o que muda e o que fica, sem gravar */
export const calcularReajuste = (empresaId: string, d: Calculo) => calcularCom(prisma, empresaId, d);

/** Aplica o reajuste: um registro por lote, com o antes e o depois de cada produto que mudou. */
export async function aplicarReajuste(empresaId: string, usuarioId: string, d: DadosReajuste): Promise<ResultadoReajuste> {
  return prisma.$transaction(async (tx) => {
    // O mesmo cálculo, lido dentro da transação (os preços da hora de gravar)
    const r = await calcularCom(tx, empresaId, d);
    if (!r.mudam.length) throw new ErroReajuste(409, "Nenhum preço muda com esse reajuste.");
    for (const l of r.mudam) {
      await tx.produto.update({ where: { id: l.produtoId }, data: { valorPadrao: l.depois } });
    }
    const itens: ItemReajuste[] = r.mudam.map((l) => ({ produtoId: l.produtoId, antes: l.antes, depois: l.depois! }));
    const reg = await tx.produtoReajustePreco.create({
      data: { empresaId, usuarioId, tipo: d.tipo, valor: d.valor, motivo: d.motivo ?? null, itens: itens as unknown as object },
    });
    return { ...r, reajusteId: reg.id };
  });
}

/**
 * Desfaz um reajuste: cada produto volta ao preço de antes, SE ainda estiver no preço que o reajuste deixou. Quem foi
 * mudado depois (à mão ou por outro reajuste) fica como está e é contado em `mantidos`.
 */
export async function desfazerReajuste(empresaId: string, usuarioId: string, reajusteId: string) {
  return prisma.$transaction(async (tx) => {
    const reg = await tx.produtoReajustePreco.findFirst({ where: { id: reajusteId, empresaId } });
    if (!reg) throw new ErroReajuste(404, "Reajuste não encontrado. Atualize a página.");
    if (reg.desfeitoEm) throw new ErroReajuste(409, "Este reajuste já foi desfeito.");
    const itens = itensDoReajuste(reg.itens);
    const atuais = await tx.produto.findMany({ where: { empresaId, id: { in: itens.map((i) => i.produtoId) } }, select: { id: true, valorPadrao: true } });
    const preco = new Map(atuais.map((p) => [p.id, numero(p.valorPadrao)]));
    let voltaram = 0;
    let mantidos = 0;
    const naTrilha: PrecoMudado[] = [];
    for (const i of itens) {
      if (!preco.has(i.produtoId) || preco.get(i.produtoId) !== i.depois) { mantidos++; continue; }
      await tx.produto.update({ where: { id: i.produtoId }, data: { valorPadrao: i.antes } });
      voltaram++;
      naTrilha.push({ itemId: i.produtoId, mudancas: [mudou("Valor de venda", i.depois, i.antes, "moeda") ?? ""] });
    }
    await tx.produtoReajustePreco.update({ where: { id: reg.id }, data: { desfeitoEm: new Date(), desfeitoPorId: usuarioId } });
    // O reajuste em si já está em `itens`, que a ficha lê; o desfazer só fica aqui, item por item
    await registrarPrecos({ empresaId, usuarioId, acao: "Desfez o reajuste de preço", itens: naTrilha }, tx);
    return { voltaram, mantidos };
  });
}

export interface ReajusteTela {
  id: string; criadoEm: string; texto: string; motivo: string | null; produtos: number;
  usuario: string | null; desfeitoEm: string | null; desfeitoPor: string | null;
}

/** Os últimos reajustes da empresa (mais novo primeiro) */
export async function listarReajustes(empresaId: string, limite = 20): Promise<ReajusteTela[]> {
  const regs = await prisma.produtoReajustePreco.findMany({ where: { empresaId }, orderBy: { criadoEm: "desc" }, take: limite });
  const ids = [...new Set(regs.flatMap((r) => [r.usuarioId, r.desfeitoPorId]).filter((v): v is string => !!v))];
  const usuarios = ids.length ? await prisma.usuario.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true } }) : [];
  const nome = new Map(usuarios.map((u) => [u.id, u.nome]));
  return regs.map((r) => ({
    id: r.id, criadoEm: r.criadoEm.toISOString(), texto: textoDoReajuste(r.tipo as TipoReajuste, Number(r.valor)), motivo: r.motivo,
    produtos: itensDoReajuste(r.itens).length, usuario: r.usuarioId ? nome.get(r.usuarioId) ?? null : null,
    desfeitoEm: r.desfeitoEm?.toISOString() ?? null, desfeitoPor: r.desfeitoPorId ? nome.get(r.desfeitoPorId) ?? null : null,
  }));
}
