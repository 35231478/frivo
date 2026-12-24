/**
 * Frente F (item 6): VARIAÇÃO DE PRODUTO — banco. Regras puras em lib/produtos/variacao.ts.
 *
 * Tudo na empresa da sessão. Salvar as variações:
 *  - cria um produto para cada combinação nova, com o próximo código da empresa e os dados do principal (unidade,
 *    categoria, uso, controla estoque, fiscais, local, fabricante); o preço vem da tela ou, vazio, o do principal
 *    (copiado na hora de salvar);
 *  - a combinação que já tem variação só muda preço (vazio = o do principal), GTIN e nome (e volta a ficar ativa, se estava inativa);
 *  - a variação cuja combinação saiu fica INATIVA, nunca apagada: o histórico (estoque, orçamento, OS) continua;
 *  - nada muda no principal além da lista de atributos; o saldo da variação nasce zero e só muda pelo estoque.
 * Uma variação não pode ter variações (o principal é sempre de um nível só).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { criarProdutoComCodigo } from "@/lib/cadastros/codigos-server";
import { movimentar } from "@/lib/estoque/servidor";
import { limparSku, OBS_QUANTIDADE_INICIAL } from "@/lib/produtos/codigo";
import { erroSkuRepetido } from "@/lib/produtos/codigo-server";
import {
  atributosGravados, chaveDaCombinacao, combinacoes, conferirAtributos, gtinDaVariacao, nomeDaVariacao, valoresGravados,
  type AtributoVariacao, type EntradaVariacoes, type ValoresVariacao,
} from "@/lib/produtos/variacao";

export class ErroVariacao extends Error {
  constructor(public status: number, mensagem: string) { super(mensagem); }
}

export interface VariacaoTela {
  id: string; codigo: number | null; nome: string; valores: ValoresVariacao; chave: string;
  valorPadrao: number | null; gtin: string | null; sku: string | null; saldo: number; ativo: boolean;
}
export interface VariacoesDoProduto {
  produto: { id: string; codigo: number | null; nome: string; valorPadrao: number | null; ativo: boolean };
  /** Esta tela é de uma variação: o principal dela (a edição dos atributos fica no principal) */
  principal: { id: string; codigo: number | null; nome: string } | null;
  atributos: AtributoVariacao[];
  variacoes: VariacaoTela[];
}

const CAMPOS_VARIACAO = { id: true, codigo: true, sku: true, nome: true, variacaoValores: true, valorPadrao: true, gtin: true, saldo: true, ativo: true } as const;
const num = (v: Prisma.Decimal | number | null) => (v == null ? null : Number(v));

function paraTela(atributos: AtributoVariacao[], v: { id: string; codigo: number | null; sku: string | null; nome: string; variacaoValores: unknown; valorPadrao: Prisma.Decimal | null; gtin: string | null; saldo: Prisma.Decimal; ativo: boolean }): VariacaoTela {
  const valores = valoresGravados(v.variacaoValores);
  return { id: v.id, codigo: v.codigo, nome: v.nome, valores, chave: chaveDaCombinacao(atributos, valores), valorPadrao: num(v.valorPadrao), gtin: v.gtin, sku: v.sku, saldo: Number(v.saldo), ativo: v.ativo };
}

/** As variações do produto (ou, se ele mesmo for uma variação, o principal dele) */
export async function variacoesDoProduto(empresaId: string, produtoId: string, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<VariacoesDoProduto> {
  const p = await db.produto.findFirst({
    where: { id: produtoId, empresaId },
    select: { id: true, codigo: true, nome: true, valorPadrao: true, ativo: true, variacaoAtributos: true, produtoPai: { select: { id: true, codigo: true, nome: true } } },
  });
  if (!p) throw new ErroVariacao(404, "Produto não encontrado. Atualize a página.");
  const atributos = atributosGravados(p.variacaoAtributos);
  const variacoes = p.produtoPai ? [] : await db.produto.findMany({
    where: { empresaId, produtoPaiId: p.id }, orderBy: [{ ativo: "desc" }, { codigo: "asc" }], select: CAMPOS_VARIACAO,
  });
  return {
    produto: { id: p.id, codigo: p.codigo, nome: p.nome, valorPadrao: num(p.valorPadrao), ativo: p.ativo },
    principal: p.produtoPai, atributos, variacoes: variacoes.map((v) => paraTela(atributos, v)),
  };
}

/** Quem salva: para lançar a quantidade inicial da variação nova. `tx`: grava dentro da criação do principal */
export interface OpcoesVariacoes { tx?: Prisma.TransactionClient; usuarioId?: string | null; podeLancar?: boolean; veCusto?: boolean }

/** Salva os atributos e as variações do principal (ver o cabeçalho). Devolve o que ficou e o que mudou. */
export async function salvarVariacoes(empresaId: string, produtoId: string, entrada: EntradaVariacoes, o: OpcoesVariacoes = {}) {
  const { atributos, erro } = conferirAtributos(entrada.atributos);
  if (erro) throw new ErroVariacao(400, erro);
  const porChave = new Map(entrada.variacoes.map((v) => [v.chave, v]));

  const gravar = async (tx: Prisma.TransactionClient) => {
    const pai = await tx.produto.findFirst({ where: { id: produtoId, empresaId }, include: { kit: { select: { id: true } } } });
    if (!pai) throw new ErroVariacao(404, "Produto não encontrado. Atualize a página.");
    if (pai.kit) throw new ErroVariacao(409, "Um kit de produtos não tem variações.");
    if (pai.produtoPaiId) throw new ErroVariacao(409, "Este produto já é uma variação: as variações se editam no produto principal.");
    const existentes = await tx.produto.findMany({ where: { empresaId, produtoPaiId: pai.id }, select: { ...CAMPOS_VARIACAO, nome: true } });
    const atuais = new Map(existentes.map((v) => [chaveDaCombinacao(atributos, valoresGravados(v.variacaoValores)), v]));

    const desejadas = combinacoes(atributos);
    const chavesDesejadas = new Set<string>();
    let criadas = 0, atualizadas = 0;
    for (const valores of desejadas) {
      const chave = chaveDaCombinacao(atributos, valores);
      chavesDesejadas.add(chave);
      const nome = nomeDaVariacao(pai.nome, atributos, valores);
      const pedido = porChave.get(chave);
      const g = gtinDaVariacao(nome, pedido?.gtin);
      if (g.erro) throw new ErroVariacao(400, g.erro);
      // Preço vazio = o do principal (gravado na variação: orçamento, OS e compra leem o preço do próprio produto)
      const valorPadrao = pedido?.valorPadrao ?? pai.valorPadrao;
      const atual = atuais.get(chave);
      // Sem `sku` no pedido, o código da variação não muda
      const sku = pedido && "sku" in pedido && pedido.sku !== undefined ? limparSku(pedido.sku) : undefined;
      if (sku) { const dup = await erroSkuRepetido(empresaId, sku, atual?.id, tx); if (dup) throw new ErroVariacao(409, `${nome}: ${dup}`); }
      if (atual) {
        await tx.produto.update({
          where: { id: atual.id },
          data: { nome, variacaoValores: valores, ativo: true, gtin: g.gtin, valorPadrao, ...(sku !== undefined && { sku }) },
        });
        atualizadas++;
        continue;
      }
      const quantidade = pedido?.quantidade ?? 0;
      if (quantidade > 0 && !o.podeLancar) throw new ErroVariacao(403, "Sem permissão para lançar a quantidade em estoque. Fale com o administrador.");
      if (quantidade > 0 && !pai.controlaEstoque) throw new ErroVariacao(400, "Produto que não controla estoque não recebe quantidade.");
      const nova = await criarProdutoComCodigo(empresaId, (codigo, t) => t.produto.create({
        data: {
          empresaId, codigo, sku: sku ?? null, nome, ativo: true, produtoPaiId: pai.id, variacaoValores: valores, gtin: g.gtin,
          valorPadrao,
          descricao: pai.descricao, unidade: pai.unidade, unidadeUso: pai.unidadeUso, fatorUso: pai.fatorUso,
          controlaEstoque: pai.controlaEstoque, estoqueMinimo: pai.estoqueMinimo, estoqueMaximo: pai.estoqueMaximo, categoriaProdutoId: pai.categoriaProdutoId,
          uso: pai.uso, tabelaExclusivaId: pai.tabelaExclusivaId, localEstoque: pai.localEstoque, fabricante: pai.fabricante,
          registro: pai.registro, ncm: pai.ncm, cest: pai.cest, origemMercadoria: pai.origemMercadoria, unidadeTributavel: pai.unidadeTributavel,
        },
      }), tx);
      if (quantidade > 0) await movimentar({ empresaId, produtoId: nova.id, operacao: "ENTRADA", origem: "INVENTARIO", valor: quantidade, custoUnitario: o.veCusto ? pedido?.custo ?? null : null, usuarioId: o.usuarioId, observacao: OBS_QUANTIDADE_INICIAL }, tx);
      criadas++;
    }
    const sairam = existentes.filter((v) => v.ativo && !chavesDesejadas.has(chaveDaCombinacao(atributos, valoresGravados(v.variacaoValores))));
    if (sairam.length) await tx.produto.updateMany({ where: { id: { in: sairam.map((v) => v.id) }, empresaId }, data: { ativo: false } });
    await tx.produto.update({ where: { id: pai.id }, data: { variacaoAtributos: atributos.length ? (atributos as unknown as Prisma.InputJsonValue) : Prisma.DbNull } });
    const resultado = await variacoesDoProduto(empresaId, pai.id, tx);
    return { ...resultado, criadas, atualizadas, inativadas: sairam.length };
  };
  return o.tx ? gravar(o.tx) : prisma.$transaction(gravar, { timeout: 60_000 });
}
