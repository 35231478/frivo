import { codigoDoProduto } from "@/lib/produtos/codigo";
import { prisma } from "@/lib/prisma";
import { arred, type TipoMov } from "@/lib/estoque/regras";
import { acaoDoMovimento, rotuloDoVeiculo, type LinhaMovimentacao } from "@/lib/os/movimentacoes";

/**
 * As movimentações de estoque desta OS (aba Movimentações, igual ao Field): o razão do estoque da empresa com a OS
 * (Depósito) e o que foi carregado no veículo para ela (Inventário). Mais novas primeiro. Só da empresa. A regra de
 * cada linha está em lib/os/movimentacoes. null = a OS não é da empresa.
 */
export async function movimentacoesDaOs(empresaId: string, osId: string): Promise<LinhaMovimentacao[] | null> {
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { id: true } });
  if (!os) return null;
  const produto = { select: { nome: true, codigo: true, sku: true, unidade: true } } as const;
  const [razao, carregado] = await Promise.all([
    prisma.movimentacaoEstoque.findMany({
      where: { empresaId, origem: "OS", refId: osId },
      orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }],
      select: { id: true, data: true, tipo: true, quantidade: true, observacao: true, localId: true, produto, usuario: { select: { nome: true } } },
    }),
    prisma.estoqueTransferencia.findMany({
      where: { empresaId, ordemServicoId: osId },
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
      select: { id: true, criadoEm: true, quantidade: true, veiculoId: true, criadoPorId: true, produto },
    }),
  ]);
  // O veículo e quem carregou não têm FK (o registro fica mesmo sem eles): busca pelos ids
  const veiculoIds = [...new Set([...carregado.map((t) => t.veiculoId), ...razao.map((m) => m.localId).filter((x): x is string => !!x)])];
  const pessoaIds = [...new Set(carregado.map((t) => t.criadoPorId).filter((x): x is string => !!x))];
  const [veiculos, pessoas, locais] = await Promise.all([
    veiculoIds.length ? prisma.veiculo.findMany({ where: { empresaId, id: { in: veiculoIds } }, select: { id: true, placa: true, modelo: true } }) : [],
    pessoaIds.length ? prisma.usuario.findMany({ where: { empresaId, id: { in: pessoaIds } }, select: { id: true, nome: true } }) : [],
    razao.some((m) => m.localId) ? prisma.localEstoque.findMany({ where: { empresaId, id: { in: razao.map((m) => m.localId).filter((x): x is string => !!x) } }, select: { id: true, nome: true } }) : [],
  ]);
  const local = new Map(locais.map((l) => [l.id, l.nome]));
  const veiculo = new Map(veiculos.map((v) => [v.id, v]));
  const pessoa = new Map(pessoas.map((p) => [p.id, p.nome]));

  const doDeposito = razao.map((m): LinhaMovimentacao => {
    const q = arred(Number(m.quantidade));
    return {
      id: m.id, onde: "deposito", data: m.data.toISOString(), produto: m.produto.nome, codigo: codigoDoProduto(m.produto), unidade: m.produto.unidade,
      quantidade: q, acao: acaoDoMovimento(m.tipo as TipoMov, q, m.observacao),
      // o uso em campo com o veículo guarda a placa no local_id: diz de onde saiu
      local: m.localId ? `Estoque da empresa · ${local.get(m.localId) ?? rotuloDoVeiculo(veiculo.get(m.localId))}` : "Estoque da empresa",
      usuario: m.usuario?.nome ?? null, observacao: m.observacao,
    };
  });
  const doVeiculo = carregado.map((t): LinhaMovimentacao => {
    const q = arred(Number(t.quantidade));
    return {
      id: t.id, onde: "inventario", data: t.criadoEm.toISOString(), produto: t.produto.nome, codigo: codigoDoProduto(t.produto), unidade: t.produto.unidade,
      quantidade: q, acao: q >= 0 ? "Carregado no veículo" : "Voltou do veículo", local: rotuloDoVeiculo(veiculo.get(t.veiculoId)),
      usuario: t.criadoPorId ? pessoa.get(t.criadoPorId) ?? null : null, observacao: null,
    };
  });
  return [...doDeposito, ...doVeiculo];
}
