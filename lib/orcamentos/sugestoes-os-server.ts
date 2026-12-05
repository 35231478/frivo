import { prisma } from "@/lib/prisma";
import { equipamentosDaOs } from "@/lib/os/galeria-server";
import { itemDisponivelParaCliente } from "@/lib/precos/catalogo-cliente";
import { capacidadeBtu, nomeDoOrcamentoDaOs, sugerirItensDaOs, type ItemDoCatalogo, type TrechoDaOs } from "@/lib/orcamentos/sugestoes-os";

type ItemCatalogoServidor = ItemDoCatalogo & { tabelaExclusivaId?: string | null };

/**
 * R5: o que o orçamento que nasce da OS já traz (lib/orcamentos/sugestoes-os): os itens do catálogo que o que foi
 * visto na OS pede (o pedido do técnico, o checklist em Atenção, a observação em cada equipamento e o relato; o mesmo
 * que o painel "O que foi visto na OS" mostra) e o nome feito desse contexto. Os itens
 * exclusivos da tabela de OUTRO cliente nunca entram (lib/precos/catalogo-cliente).
 */
export async function sugestoesDaOsDeOrigem(empresaId: string, os: { id: string; numero: string; clienteId: string }, catalogo: {
  servicos: readonly ItemCatalogoServidor[]; produtos: readonly ItemCatalogoServidor[];
}) {
  const [atividades, atencao, galeria, cliente] = await Promise.all([
    prisma.atividadeOs.findMany({
      where: { ordemServicoId: os.id, empresaId, status: { not: "CANCELADA" } },
      orderBy: { criadoEm: "asc" },
      select: {
        observacao: true, precisaOrcamento: true, precisaOrcamentoObs: true,
        equipamentos: { where: { observacao: { not: null } }, select: { observacao: true, equipamentoId: true } },
      },
    }),
    prisma.checklistResposta.findMany({
      where: { empresaId, atividade: { ordemServicoId: os.id, status: { not: "CANCELADA" } }, status: "ATENCAO" },
      orderBy: { respondidoEm: "asc" }, take: 60,
      select: { textoItem: true, observacao: true, equipamentoId: true },
    }),
    equipamentosDaOs(empresaId, os.id),
    prisma.cliente.findFirst({ where: { id: os.clienteId, empresaId }, select: { nome: true, nomeFantasia: true, tabelaPrecoId: true } }),
  ]);
  // A capacidade (BTU) de cada equipamento, do campo ou do modelo ("Dual Inverter 18"): decide a peça certa
  const capacidades = new Map((await prisma.equipamento.findMany({
    where: { empresaId, id: { in: galeria.map((e) => e.id) } },
    select: { id: true, capacidade: true, modelo: true },
  })).map((e) => [e.id, capacidadeBtu(e.capacidade) ?? capacidadeBtu(e.modelo)]));

  const trechos: TrechoDaOs[] = [
    ...atividades.filter((a) => a.precisaOrcamento && a.precisaOrcamentoObs?.trim()).map((a) => ({ fonte: "PEDIDO" as const, texto: a.precisaOrcamentoObs! })),
    ...atencao.map((c) => ({ fonte: "ATENCAO" as const, texto: [c.textoItem, c.observacao].filter((x) => x?.trim()).join(": "), equipamentoId: c.equipamentoId })),
    ...atividades.flatMap((a) => a.equipamentos.filter((e) => e.observacao?.trim()).map((e) => ({ fonte: "EQUIPAMENTO" as const, texto: e.observacao!, equipamentoId: e.equipamentoId }))),
    ...atividades.filter((a) => a.observacao?.trim()).map((a) => ({ fonte: "RELATO" as const, texto: a.observacao! })),
  ];
  const doCliente = (l: readonly ItemCatalogoServidor[]) => l.filter((i) => itemDisponivelParaCliente(i, cliente?.tabelaPrecoId));
  const equips = galeria.map((e) => ({ id: e.id, titulo: e.titulo, capacidadeBtu: capacidades.get(e.id) ?? null }));
  const { itens, equipamentosCitados } = sugerirItensDaOs({ trechos, equipamentos: equips, servicos: doCliente(catalogo.servicos), produtos: doCliente(catalogo.produtos) });
  const titulo = new Map(equips.map((e) => [e.id, e.titulo]));
  return {
    itens,
    nome: nomeDoOrcamentoDaOs({
      itens, equipamentos: equipamentosCitados.map((id) => titulo.get(id)!).filter(Boolean),
      cliente: cliente ? cliente.nomeFantasia || cliente.nome : null, numeroOs: os.numero,
    }),
  };
}
