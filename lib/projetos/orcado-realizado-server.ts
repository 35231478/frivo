/**
 * PROJETOS / OBRAS (O-3, PR C) — orçado × realizado × comprometido no servidor, e os AVISOS de custo (não bloqueiam
 * nada): a OS de obra concluída sem material lançado quando a etapa previa material, a nota de compra do período sem
 * obra (com o que não passa pelo estoque) e o capítulo com o custo real acima do orçado. Tudo filtrado pela empresa; só
 * para quem vê o custo da obra (as rotas e a tela conferem). As regras puras estão em lib/projetos/orcado-realizado.ts.
 */
import { round2 as r2 } from "@/lib/arredondar";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { aplicarMedidas } from "@/lib/compras/item-medida-server";
import { ultimosCustosOuMedios } from "@/lib/estoque/custo";
import { temModulo } from "@/lib/modulos/servidor";
import { pedidoEncerrado } from "@/lib/compras/pedido";
import { recebidoDoItem } from "@/lib/compras/recebimento-calc";
import { carregarPlanilha } from "@/lib/projetos/planilha-server";
import { receitaDaObra } from "@/lib/projetos/custo";
import { custoRealDasObras } from "@/lib/projetos/custo-real-server";
import { financeiroDasObras } from "@/lib/projetos/medicao-financeiro-server";
import { planoMede } from "@/lib/projetos/recebimento";
import { avancoDosProjetos } from "@/lib/projetos/servidor";
import { pendenteDoItem } from "@/lib/projetos/materiais";
import { orcadoRealizado, receitaAteAgora, type Comprometido, type MaterialSemBaixa, type OrcadoRealizado } from "@/lib/projetos/orcado-realizado";
import type { CustoReal } from "@/lib/projetos/custo-real";


/** O comprometido de cada obra: o que falta chegar dos pedidos abertos (pelo valor estimado; sem ele, o último custo ou, sem compra, o custo médio) */
async function comprometidoDasObras(empresaId: string, ids: readonly string[]): Promise<Map<string, Comprometido[]>> {
  const pedidos = await prisma.pedidoCompraInterno.findMany({
    where: { empresaId, projetoId: { in: [...ids] } },
    select: { projetoId: true, status: true, tipoCompra: true, itens: { select: { id: true, produtoId: true, quantidade: true, valorEstimado: true, vinculos: { select: { quantidade: true } }, recebimentos: { select: { quantidade: true, quantidadeDevolvida: true } } } } },
  });
  const abertos = pedidos.filter((p) => !pedidoEncerrado(p.status));
  await aplicarMedidas(prisma, abertos.flatMap((p) => p.itens));
  const semValor = [...new Set(abertos.flatMap((p) => p.itens.filter((i) => i.valorEstimado === null && i.produtoId).map((i) => i.produtoId!)))];
  const custos = semValor.length ? await ultimosCustosOuMedios(empresaId, semValor) : new Map<string, number>();
  const out = new Map<string, Comprometido[]>(ids.map((id) => [id, []]));
  for (const p of abertos) for (const i of p.itens) {
    const q = pendenteDoItem(i.quantidade, recebidoDoItem(i));
    const unit = i.valorEstimado !== null ? Number(i.valorEstimado) : i.produtoId ? custos.get(i.produtoId) ?? 0 : 0;
    if (q > 0 && unit > 0) out.get(p.projetoId!)!.push({ produtoId: i.produtoId, valor: r2(q * unit), servico: p.tipoCompra === "SERVICO" });
  }
  return out;
}

export interface CustoDaObra { custo: CustoReal; comparacao: OrcadoRealizado }

/**
 * O orçado × realizado de cada obra (em lote). A receita é a do resultado previsto (valor fechado, planilha do contrato ou
 * etapas); a receita até agora é o medido (obra que mede) ou a receita × o avanço físico.
 */
export async function orcadoRealizadoDasObras(empresaId: string, ids: readonly string[], porPessoa: boolean): Promise<Map<string, CustoDaObra>> {
  const out = new Map<string, CustoDaObra>();
  if (!ids.length) return out;
  const obras = await prisma.projeto.findMany({
    where: { empresaId, id: { in: [...ids] } },
    select: { id: true, valorFechado: true, planoRecebimento: true, avancoManual: true, etapas: { select: { valor: true } }, aditivos: { where: { situacao: "APROVADO" }, select: { valor: true } } },
  });
  const [reais, compromissos, fin, avancos] = await Promise.all([
    custoRealDasObras(empresaId, obras.map((o) => o.id), porPessoa),
    comprometidoDasObras(empresaId, obras.map((o) => o.id)),
    financeiroDasObras(empresaId, obras.filter((o) => planoMede(o.planoRecebimento)).map((o) => o.id)),
    avancoDosProjetos(obras),
  ]);
  for (const o of obras) {
    const [contrato, custo] = await Promise.all([carregarPlanilha(empresaId, o.id, "CONTRATO"), carregarPlanilha(empresaId, o.id, "CUSTO")]);
    const comValor = o.etapas.filter((e) => e.valor !== null);
    // O-6: o valor vigente (o valor fechado + os aditivos aprovados)
    const vigente = o.valorFechado === null ? null : Math.round((Number(o.valorFechado) + o.aditivos.reduce((s, a) => s + Number(a.valor), 0)) * 100) / 100;
    const receita = receitaDaObra(vigente, contrato.capitulos.length ? contrato.total : null, comValor.length ? comValor.reduce((s, e) => s + Number(e.valor), 0) : null).receita;
    const medido = planoMede(o.planoRecebimento) ? fin.get(o.id)?.medido ?? 0 : null;
    const real = reais.get(o.id)!;
    out.set(o.id, {
      custo: real,
      comparacao: orcadoRealizado(
        custo.capitulos.map((c) => ({ id: c.id, codigo: c.codigo, nome: c.nome, grupo: c.grupo, itens: c.itens })),
        real, compromissos.get(o.id) ?? [], { receita, receitaAteAgora: receitaAteAgora(receita, medido, avancos.get(o.id) ?? null) },
      ),
    });
  }
  return out;
}

/* ───────── Avisos (não bloqueiam) ───────── */

/** As situações em que a obra está andando (os avisos de custo valem para elas) */
const SITUACOES_ANDANDO = ["APROVADO", "EM_EXECUCAO", "PAUSADO", "ENTREGUE"];
/** "Do período" da nota de compra sem obra: os últimos dias */
export const DIAS_NOTA_SEM_OBRA = 30;

/**
 * As OS de obra CONCLUÍDAS sem nenhum material lançado (nem separação consumida, nem uso em campo, nem saída no
 * estoque), quando a etapa dela prevê material na planilha de custo. `projetoIds` = só essas obras.
 */
export async function osConcluidasSemMaterial(empresaId: string, projetoIds?: readonly string[]) {
  const etapasComMaterial = await prisma.projetoItem.findMany({
    where: { empresaId, planilha: "CUSTO", produtoId: { not: null }, pessoas: null, etapaId: { not: null }, ...(projetoIds && { projetoId: { in: [...projetoIds] } }), projeto: { ativo: true, situacao: { in: SITUACOES_ANDANDO } } },
    select: { etapaId: true }, distinct: ["etapaId"],
  });
  if (!etapasComMaterial.length) return [];
  const os = await prisma.projetoOs.findMany({
    where: { empresaId, etapaId: { in: etapasComMaterial.map((e) => e.etapaId!) }, ordemServico: { status: "CONCLUIDA" } },
    select: { projetoId: true, etapa: { select: { nome: true } }, ordemServico: { select: { id: true, numero: true, chamadoNumero: true } } },
  });
  if (!os.length) return [];
  const ids = os.map((o) => o.ordemServico!.id);
  const [consumidas, campo, saidas] = await Promise.all([
    prisma.osMaterial.findMany({ where: { ordemServicoId: { in: ids }, quantidadeConsumida: { gt: 0 } }, select: { ordemServicoId: true }, distinct: ["ordemServicoId"] }),
    prisma.atividadeMaterial.findMany({ where: { empresaId, ordemServicoId: { in: ids }, removidoEm: null }, select: { ordemServicoId: true }, distinct: ["ordemServicoId"] }),
    prisma.movimentacaoEstoque.findMany({ where: { empresaId, origem: "OS", tipo: "SAIDA", refId: { in: ids } }, select: { refId: true }, distinct: ["refId"] }),
  ]);
  const comMaterial = new Set([...consumidas.map((x) => x.ordemServicoId), ...campo.map((x) => x.ordemServicoId), ...saidas.map((x) => x.refId!)]);
  return os.filter((o) => !comMaterial.has(o.ordemServico!.id))
    .map((o) => ({ projetoId: o.projetoId, osId: o.ordemServico!.id, numero: o.ordemServico!.chamadoNumero ?? o.ordemServico!.numero, etapa: o.etapa?.nome ?? null }))
    .sort((a, b) => a.numero.localeCompare(b.numero));
}

/**
 * O material do catálogo lançado em campo nas OS da obra que não saiu do estoque (a empresa sem controle de estoque do
 * veículo só registra o uso): por OS e produto, o usado que passa das saídas da OS (a separação consumida também é
 * saída). Fora o material do cliente, o removido e o produto que não controla estoque. Esse custo não está no realizado.
 */
export async function materialSemBaixa(empresaId: string, projetoId: string): Promise<MaterialSemBaixa> {
  if (!(await temModulo(empresaId, "estoque"))) return { produtos: 0, os: [] };
  const l = await prisma.$queryRaw<{ os_id: string; numero: string; produto_id: string }[]>`
    SELECT o.id AS os_id, COALESCE(o.chamado_numero, o.numero) AS numero, u.produto_id
    FROM (
      SELECT m.ordem_servico_id, m.produto_id, SUM(m.quantidade) AS usado
      FROM atividade_materiais m
      JOIN projeto_os po ON po.ordem_servico_id = m.ordem_servico_id AND po.empresa_id = ${empresaId} AND po.projeto_id = ${projetoId}
      JOIN produtos p ON p.id = m.produto_id AND p.empresa_id = ${empresaId} AND p.controla_estoque
      WHERE m.empresa_id = ${empresaId} AND m.removido_em IS NULL AND NOT m.do_cliente
      GROUP BY m.ordem_servico_id, m.produto_id
    ) u
    JOIN ordens_servico o ON o.id = u.ordem_servico_id
    WHERE u.usado > COALESCE((
      SELECT -SUM(e.quantidade) FROM movimentacoes_estoque e
      WHERE e.empresa_id = ${empresaId} AND e.origem = 'OS' AND e.tipo = 'SAIDA' AND e.ref_id = u.ordem_servico_id AND e.produto_id = u.produto_id
    ), 0)
    ORDER BY 2`;
  return {
    produtos: new Set(l.map((x) => x.produto_id)).size,
    os: [...new Map(l.map((x) => [x.os_id, { osId: x.os_id, numero: x.numero }])).values()],
  };
}

/**
 * As notas de compra lançadas nos últimos dias sem nenhum item ligado a obra, com algum item que NÃO entrou no estoque
 * (sem produto, ou produto que não controla estoque). É o custo que se perde da obra: o que entra no estoque conta pelo
 * consumo. Fora a nota do pedido de uma OS ou de um orçamento (é custo daquela OS). Só quando a empresa tem obra andando
 * com planilha de custo.
 */
export async function notasSemObra(empresaId: string, agora = new Date()) {
  if (!(await temObraComCusto(empresaId))) return [];
  const l = await prisma.$queryRaw<{ id: string; numero: string; serie: string; fornecedor: string; valor: number }[]>`
    SELECT n.id, n.numero, n.serie, n.emitente_nome AS fornecedor, n.valor_total::float AS valor
    ${deNotasSemObra(empresaId, agora)}
    ORDER BY n.lancada_em DESC`;
  return l;
}

/** PRJ-02: só quantas são (o aviso do detalhe da obra), sem trazer a lista */
export async function contarNotasSemObra(empresaId: string, agora = new Date()): Promise<number> {
  if (!(await temObraComCusto(empresaId))) return 0;
  const [r] = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n ${deNotasSemObra(empresaId, agora)}`;
  return r?.n ?? 0;
}

const temObraComCusto = (empresaId: string) =>
  prisma.projeto.count({ where: { empresaId, ativo: true, situacao: { in: SITUACOES_ANDANDO }, itens: { some: { planilha: "CUSTO" } } } });

/** O FROM e o WHERE das notas sem obra (a lista e a contagem usam o mesmo) */
function deNotasSemObra(empresaId: string, agora: Date) {
  const desde = new Date(agora.getTime() - DIAS_NOTA_SEM_OBRA * 86_400_000);
  return Prisma.sql`
    FROM notas_compra n
    LEFT JOIN pedidos_compra_interno pc ON pc.id = n.pedido_compra_id
    WHERE n.empresa_id = ${empresaId} AND n.status = 'LANCADA' AND n.lancada_em >= ${desde}
      AND (pc.id IS NULL OR (pc.ordem_servico_id IS NULL AND pc.orcamento_id IS NULL))
      AND NOT EXISTS (SELECT 1 FROM notas_compra_itens i WHERE i.nota_id = n.id AND i.projeto_id IS NOT NULL)
      AND EXISTS (
        SELECT 1 FROM notas_compra_itens i LEFT JOIN produtos p ON p.id = i.produto_id
        WHERE i.nota_id = n.id AND NOT EXISTS (
          SELECT 1 FROM movimentacoes_estoque e WHERE e.empresa_id = ${empresaId} AND e.origem = 'COMPRA' AND e.tipo = 'ENTRADA' AND e.ref_id = n.id AND e.produto_id = i.produto_id
        )
      )`;
}

/** As obras andando com algum capítulo de custo real acima do orçado */
export async function obrasComCustoAcima(empresaId: string): Promise<{ projetoId: string; capitulos: OrcadoRealizado["acima"] }[]> {
  const obras = await prisma.projeto.findMany({ where: { empresaId, ativo: true, situacao: { in: SITUACOES_ANDANDO }, itens: { some: { planilha: "CUSTO" } } }, select: { id: true } });
  const m = await orcadoRealizadoDasObras(empresaId, obras.map((o) => o.id), false);
  return [...m].filter(([, v]) => v.comparacao.acima.length > 0).map(([projetoId, v]) => ({ projetoId, capitulos: v.comparacao.acima }));
}

/** Para o painel de Pendências: quantos de cada aviso, e o destino quando é um só */
export async function contarAvisosDeCusto(empresaId: string, agora = new Date()) {
  const [os, notas, acima] = await Promise.all([osConcluidasSemMaterial(empresaId), notasSemObra(empresaId, agora), obrasComCustoAcima(empresaId)]);
  const obrasOs = [...new Set(os.map((o) => o.projetoId))];
  return {
    osObraSemMaterial: os.length, osObraSemMaterialObraId: obrasOs.length === 1 ? obrasOs[0] : null,
    notasSemObra: notas.length, notaSemObraId: notas.length === 1 ? notas[0].id : null,
    obrasCustoAcima: acima.length, obraCustoAcimaId: acima.length === 1 ? acima[0].projetoId : null,
  };
}
