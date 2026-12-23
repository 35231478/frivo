/**
 * O financeiro com que a empresa NOVA nasce, além do plano de categorias: a conta "Caixa" (a primeira baixa pede uma
 * conta, e a empresa recém-criada não tinha nenhuma) e a categoria de cada operação (a receita do orçamento e do
 * contrato entra no DRE sem ninguém escolher). Só em criarEmpresa: empresa que já existe não recebe nada.
 */
import type { Prisma } from "@prisma/client";
import { hojeBR } from "@/lib/periodo";
import { OPERACOES_PADRAO, categoriaSugerida, chaveCategoria } from "@/lib/financeiro/plano-categorias";

export const NOME_CAIXA = "Caixa";

/** A categoria das operações do Frivo (as financeiras já têm a sugestão em OPERACOES_PADRAO). Nomes do plano padrão. */
export const CATEGORIA_DA_OPERACAO: Readonly<Record<string, string>> = {
  CONTRATO: "Receitas de Serviços", MEDICAO: "Receitas de Serviços", ORCAMENTO: "Receitas de Serviços", OBRA: "Receitas de Serviços",
  NOTA_COMPRA: "Materiais Aplicados na Prestação de Serviços", COMISSAO: "Comissões de Serviços / Obras",
};

export async function criarFinanceiroPadrao(db: Prisma.TransactionClient, empresaId: string) {
  const categorias = await db.categoriaFinanceira.findMany({
    where: { empresaId }, select: { id: true, nome: true, tipo: true, grupo: true, ativo: true },
  });
  const linhas = OPERACOES_PADRAO.flatMap((op) => {
    const nome = CATEGORIA_DA_OPERACAO[op.id];
    const c = nome
      ? categorias.find((x) => !x.grupo && x.tipo === op.tipo && chaveCategoria(x.nome) === chaveCategoria(nome))
      : categoriaSugerida(op, categorias);
    return c ? [{ empresaId, operacao: op.id, categoriaId: c.id }] : [];
  });
  await db.categoriaPadrao.createMany({ data: linhas, skipDuplicates: true });
  await db.contaBancaria.create({
    data: { empresaId, nome: NOME_CAIXA, tipo: "CAIXINHA", padrao: true, ativo: true, saldoInicial: 0, saldoInicialEm: new Date(`${hojeBR()}T00:00:00.000Z`) },
  });
  return { categoriasPadrao: linhas.length };
}
