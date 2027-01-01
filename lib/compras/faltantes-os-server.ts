/**
 * OS › Movimentações › "Solicitar compra": o que o pedido já traz preenchido, as peças da OS que o estoque não cobre.
 * A conta é a mesma dos "Itens sem estoque" do orçamento (lib/orcamentos/compra-faltantes), sobre os materiais da OS:
 *  - o que já foi separado ou usado (pelo escritório ou pelo app) não falta; o material com o consumo fechado, também não;
 *  - o que já está em pedido aberto da OS, do orçamento dela ou da obra não é pedido de novo.
 * Só lê: o pedido nasce no POST de sempre, com o que a pessoa deixar na tela.
 */
import { prisma } from "@/lib/prisma";
import { arred } from "@/lib/estoque/regras";
import { abrirKits } from "@/lib/produtos/kit-server";
import { faltantesDoOrcamento, type Faltante, type SaidaDoOrcamento } from "@/lib/orcamentos/compra-faltantes";
import { pedidosAbertos } from "@/lib/orcamentos/compra-faltantes-server";

export async function faltantesDaOs(empresaId: string, osId: string): Promise<Faltante[] | null> {
  const os = await prisma.ordemServico.findFirst({
    where: { id: osId, empresaId },
    select: {
      orcamentoOrigemId: true, orcamentos: { select: { orcamentoId: true } }, projetoVinculo: { select: { projetoId: true } },
      materiais: { where: { produtoId: { not: null } }, select: { produtoId: true, quantidade: true, estadoSeparacao: true, quantidadeSeparada: true, quantidadeConsumida: true } },
      materiaisCampo: { where: { produtoId: { not: null }, removidoEm: null, osMaterialId: null }, select: { produtoId: true, quantidade: true } },
    },
  });
  if (!os) return null;

  const precisa = new Map<string, number>(), reservado = new Map<string, number>(), usado = new Map<string, number>(), noApp = new Map<string, number>();
  const somar = (m: Map<string, number>, id: string, q: number) => m.set(id, arred((m.get(id) ?? 0) + q));
  for (const m of os.materiais) {
    const consumida = Number(m.quantidadeConsumida), fechado = m.estadoSeparacao === "CONSUMIDO" || m.estadoSeparacao === "DEVOLVIDO";
    somar(precisa, m.produtoId!, fechado ? consumida : Number(m.quantidade));
    somar(usado, m.produtoId!, consumida);
    if (!fechado) somar(reservado, m.produtoId!, Number(m.quantidadeSeparada));
  }
  for (const c of os.materiaisCampo) somar(noApp, c.produtoId!, Number(c.quantidade));

  const origens = [
    { ordemServicoId: osId },
    ...[os.orcamentoOrigemId, ...os.orcamentos.map((o) => o.orcamentoId)].flatMap((id) => (id ? [{ orcamentoId: id }] : [])),
    ...(os.projetoVinculo ? [{ projetoId: os.projetoVinculo.projetoId }] : []),
  ];
  // Kit de produtos: o que se compra são os itens dele
  const [necessidade, separado, gasto] = await Promise.all([precisa, reservado, usado].map((m) => abrirKits(empresaId, m)));
  const [produtos, abertos] = await Promise.all([
    necessidade.size ? prisma.produto.findMany({ where: { id: { in: [...necessidade.keys()] }, empresaId }, select: { id: true, nome: true, unidade: true, controlaEstoque: true, saldo: true } }) : Promise.resolve([]),
    pedidosAbertos({ empresaId, OR: origens }),
  ]);
  const saiu = new Map<string, SaidaDoOrcamento>([...necessidade.keys()].map((id) => [id, {
    reservado: separado.get(id) ?? 0,
    // O uso do app e o consumo do escritório falam da mesma peça: vale o maior
    usado: Math.max(gasto.get(id) ?? 0, noApp.get(id) ?? 0),
  }]));
  return faltantesDoOrcamento(necessidade, produtos.map((p) => ({ ...p, disponivel: arred(Number(p.saldo)) })), abertos, saiu);
}
