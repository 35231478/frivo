/**
 * A17: o PREVISTO de cada OS pelo material do campo dos serviços (Cadastro do serviço › Material do campo), lado do
 * SERVIDOR. A conta é a pura (lib/materiais/regras › previstoDaOs): "Por OS" uma vez; "Por equipamento" uma vez por
 * equipamento da OS que cabe na faixa. Só lê; nenhum valor (venda ou custo) é selecionado.
 *
 * Os equipamentos da OS: os das atividades dela (não canceladas). Na conferência (OS concluída), só os atendidos.
 */
import { prisma } from "@/lib/prisma";
import { capacidadeBtuh } from "@/lib/projetos/sugestao";
import { porDaLinha, previstoDaOs, type ItemPrevisto, type RegraPrevista } from "@/lib/materiais/regras";

export interface PrevistoDaOs {
  itens: ItemPrevisto[];
  /** Os serviços da OS que têm material do campo cadastrado (o "O que levar" usa estes no lugar da composição) */
  servicos: Set<string>;
}

export async function previstoDasOs(
  empresaId: string, osIds: readonly string[], op: { ignorarExecutadas?: boolean; soAtendidos?: boolean } = {},
): Promise<Map<string, PrevistoDaOs>> {
  const ids = [...new Set(osIds)];
  const saida = new Map<string, PrevistoDaOs>();
  if (!ids.length) return saida;
  const linhas = await prisma.osItemOrcamento.findMany({
    where: { ordemServicoId: { in: ids }, ordemServico: { empresaId }, servicoId: { not: null }, ...(op.ignorarExecutadas && { executado: false }) },
    orderBy: [{ ordemServicoId: "asc" }, { ordem: "asc" }], select: { ordemServicoId: true, servicoId: true },
  });
  const servicosDaOs = new Map<string, string[]>();
  for (const l of linhas) {
    const s = servicosDaOs.get(l.ordemServicoId) ?? [];
    if (!s.includes(l.servicoId!)) s.push(l.servicoId!);
    servicosDaOs.set(l.ordemServicoId, s);
  }
  const todos = [...new Set(linhas.map((l) => l.servicoId!))];
  if (!todos.length) return saida;
  const [regras, equipamentos] = await Promise.all([
    prisma.servicoMaterialEquipamento.findMany({
      where: { empresaId, servicoId: { in: todos }, produto: { ativo: true, empresaId } },
      orderBy: [{ servicoId: "asc" }, { ordem: "asc" }],
      select: { servicoId: true, produtoId: true, quantidade: true, por: true, capacidadeMinBtuh: true, capacidadeMaxBtuh: true, produto: { select: { nome: true, unidade: true } } },
    }),
    prisma.atividadeEquipamento.findMany({
      where: {
        atividade: { ordemServicoId: { in: [...servicosDaOs.keys()] }, empresaId, status: { not: "CANCELADA" } },
        equipamento: { empresaId }, ...(op.soAtendidos && { feito: true }),
      },
      select: { equipamentoId: true, atividade: { select: { ordemServicoId: true } }, equipamento: { select: { capacidade: true } } },
    }),
  ]);
  const regrasDoServico = new Map<string, RegraPrevista[]>();
  for (const r of regras) {
    const l = regrasDoServico.get(r.servicoId) ?? [];
    l.push({
      produtoId: r.produtoId, nome: r.produto.nome, unidade: r.produto.unidade, por: porDaLinha(r.por), quantidade: r.quantidade.toNumber(),
      capacidadeMin: r.capacidadeMinBtuh, capacidadeMax: r.capacidadeMaxBtuh,
    });
    regrasDoServico.set(r.servicoId, l);
  }
  // Cada equipamento conta uma vez por OS (mesmo em duas atividades)
  const capsDaOs = new Map<string, Map<string, number | null>>();
  for (const e of equipamentos) {
    const m = capsDaOs.get(e.atividade.ordemServicoId) ?? new Map<string, number | null>();
    m.set(e.equipamentoId, capacidadeBtuh(e.equipamento.capacidade));
    capsDaOs.set(e.atividade.ordemServicoId, m);
  }
  for (const [osId, servicos] of servicosDaOs) {
    const comRegra = servicos.filter((s) => regrasDoServico.has(s));
    if (!comRegra.length) continue;
    const itens = previstoDaOs(comRegra.flatMap((s) => regrasDoServico.get(s)!), [...(capsDaOs.get(osId)?.values() ?? [])]);
    saida.set(osId, { itens, servicos: new Set(comRegra) });
  }
  return saida;
}
