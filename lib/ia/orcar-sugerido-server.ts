/**
 * Frivo IA, "Orçamento pela conversa": o preço sugerido do serviço sem preço em lugar nenhum. É a mesma conta da tela do
 * serviço (lib/servicos/formacao-preco), com os custos da empresa: custo que falta deixa o preço em branco e diz qual.
 * Só para quem vê custo de compra, como na tela. Nada é gravado no cadastro.
 */
import { prisma } from "@/lib/prisma";
import { PRODUTO_DA_COMPOSICAO } from "@/lib/cadastros/registro";
import { expandirComposicao } from "@/lib/estoque/composicao";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { custosDeReferencia } from "@/lib/estoque/custo-referencia";
import type { ContextoIA } from "@/lib/ia/base";
import { custoHoraDaEquipe, lerConfigPreco } from "@/lib/ia/orcamento/preco-server";
import { formarPreco } from "@/lib/servicos/formacao-preco";

/** `preco` nulo: `faltas` diz o que informar para a conta fechar */
export interface PrecoSugerido { preco: number | null; faltas: string[] }

const medida = (v: unknown) => (v == null ? null : Number(v));

export async function sugeridosDosServicos(ctx: ContextoIA, servicoIds: readonly string[]): Promise<Map<string, PrecoSugerido>> {
  const { empresaId } = ctx, ids = [...new Set(servicoIds)];
  if (!ids.length || !usuarioVeCustoDeCompra({ permissoes: ctx.permissoes, role: ctx.role })) return new Map();
  const [servicos, config, equipe] = await Promise.all([
    prisma.servico.findMany({
      where: { id: { in: ids }, empresaId },
      select: {
        id: true, horasPrevistas: true, equipePessoas: true, visitasPrevistas: true,
        materiais: { orderBy: { ordem: "asc" }, include: { produto: { select: PRODUTO_DA_COMPOSICAO }, kit: { select: { id: true, nome: true, ativo: true, comprimentoPadrao: true, valorMetroAdicional: true, itens: { orderBy: { ordem: "asc" }, select: { produtoId: true, quantidade: true, escalaComprimento: true, arredondaCima: true, produto: { select: PRODUTO_DA_COMPOSICAO } } } } } } },
      },
    }),
    lerConfigPreco(empresaId), custoHoraDaEquipe(empresaId),
  ]);
  const materiais = new Map(servicos.map((s) => [s.id, expandirComposicao(s.materiais)]));
  const custos = await custosDeReferencia(empresaId, [...materiais.values()].flat().map((m) => m.produtoId));
  return new Map(servicos.map((s) => {
    const r = formarPreco({
      horas: medida(s.horasPrevistas), pessoas: s.equipePessoas, visitas: medida(s.visitasPrevistas),
      materiais: materiais.get(s.id)!, custos, config, custoHora: config.custoHora ?? equipe.custoHora,
    });
    return [s.id, { preco: r.preco && r.preco > 0 ? r.preco : null, faltas: r.faltas.map((f) => (f.onde === "PRODUTO" ? `Custo de ${f.texto}` : f.texto)) }];
  }));
}
