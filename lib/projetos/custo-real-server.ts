/**
 * PROJETOS / OBRAS (O-3, PR B) — o custo real das obras no servidor, em lote (a obra, a lista e as Pendências usam o
 * mesmo). Lê só o que já existe: o razão do Estoque (as saídas para as OS da obra), as notas de compra lançadas ligadas à
 * obra, as atividades das OS da obra e o Custo de pessoal, as despesas de campo aprovadas e as contas a pagar com a obra.
 * As regras puras (e o porquê de nada contar duas vezes) estão em lib/projetos/custo-real.ts. O custo por hora de cada
 * pessoa é o congelado na conclusão da atividade (lib/projetos/apontamentos-server.ts); sem ele, o de hoje. Tudo filtrado
 * pela empresa.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { calcularCusto, MODELOS_PADRAO, type Regime } from "@/lib/folha/calculo";
import { dadosDoColaborador, listarModelos, modeloAplicado, type ModeloResumo } from "@/lib/folha/server";
import { tempoDeExecucaoMs } from "@/lib/pausas/regras";
import { custoReal, horasDaAtividade, type ContaObra, type CustoReal, type FontesCustoReal, type HorasPessoa } from "@/lib/projetos/custo-real";
import { horasSemDobra } from "@/lib/projetos/horas-simultaneas-server";
import { quemConta, SELECT_QUEM_CONTA } from "@/lib/equipes/presentes";
import { contasDeFolha } from "@/lib/financeiro/sigilo-folha-server";
import { juntarFolha, PREFIXO_FOLHA, ROTULO_FOLHA } from "@/lib/financeiro/sigilo-folha";

type Db = Prisma.TransactionClient | typeof prisma;

/** A conta a pagar que não leva obra: a da nota de compra, a do reembolso de despesa e a do colaborador (salário) */
export const MSG_CONTA_SEM_OBRA = "Esta conta já entra no custo da obra pela nota de compra, pela despesa de campo ou pelas horas.";
export const contaAceitaObra = (c: { notaCompraId?: string | null; reembolsoTipo?: string | null; tecnicoId?: string | null }) =>
  !c.notaCompraId && !c.reembolsoTipo && !c.tecnicoId;

/** O custo por hora de cada colaborador (o mesmo cálculo do Custo de pessoal); 0 = sem salário e sem dados de folha */
export async function custosPorHora(db: Db, empresaId: string, ids: string[]): Promise<Map<string, { nome: string; custoHora: number }>> {
  if (!ids.length) return new Map();
  const [tecnicos, gravados] = await Promise.all([
    db.tecnico.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true, salario: true, folha: true } }),
    listarModelos(empresaId),
  ]);
  const modelos: ModeloResumo[] = gravados.length ? gravados : MODELOS_PADRAO.map((m, i) => ({ id: `padrao-${i}`, nome: m.nome, regime: m.regime, padrao: true, ativo: true, itens: m.itens }));
  return new Map(tecnicos.map((t) => {
    const dados = dadosDoColaborador(t);
    const c = calcularCusto(dados, modeloAplicado(modelos, dados.regime as Regime, t.folha?.modeloEncargosId)?.itens ?? []);
    return [t.id, { nome: t.nome, custoHora: c.total > 0 ? c.custoHora : 0 }];
  }));
}

/** A atividade concluída como o custo real lê: as pessoas, as pausas e o custo por hora congelado na conclusão */
export const SELECT_ATIVIDADE_CUSTO = {
  id: true, ordemServicoId: true, iniciadaEm: true, concluidaEm: true, ...SELECT_QUEM_CONTA, pausas: { select: { inicio: true, fim: true } },
  // O custo por hora congelado na conclusão (o apontamento); sem ele, o custo de hoje
  apontamentosObra: { select: { tecnicoId: true, custoHora: true } },
} as const;

type AtividadeCusto = Prisma.AtividadeOsGetPayload<{ select: typeof SELECT_ATIVIDADE_CUSTO }>;

/**
 * As horas de cada pessoa em cada atividade e o custo por hora dela (a mão de obra do custo real das obras e da Margem
 * por OS, obra e contrato): as horas de quem estava (A9: os presentes informados pelo app; sem a informação, todos os
 * escolhidos), sem contar em dobro as OS simultâneas da mesma pessoa (item 18), e o custo congelado na conclusão; sem
 * ele, o de hoje do Custo de pessoal.
 */
export async function horasComCusto<A extends AtividadeCusto>(db: Db, empresaId: string, atividades: readonly A[]): Promise<{ atividade: A; horas: HorasPessoa[] }[]> {
  const custos = await custosPorHora(db, empresaId, [...new Set(atividades.flatMap(quemConta))]);
  const partilhadas = await horasSemDobra(db, empresaId, atividades);
  const out: { atividade: A; horas: HorasPessoa[] }[] = [];
  for (const a of atividades) {
    const todas = horasDaAtividade(a.iniciadaEm, a.concluidaEm, a.pausas, (i, f, p) => tempoDeExecucaoMs(i, f, p));
    if (!(todas > 0)) continue;
    const congelados = new Map(a.apontamentosObra.map((x) => [x.tecnicoId, Number(x.custoHora)]));
    const horasA: HorasPessoa[] = [];
    for (const t of quemConta(a)) {
      const horas = partilhadas.get(`${a.id}|${t}`) ?? todas;
      if (!(horas > 0)) continue;
      const c = custos.get(t);
      const congelado = congelados.get(t);
      const custoHora = congelado !== undefined ? congelado : c?.custoHora;
      horasA.push({ tecnicoId: t, nome: c?.nome ?? "Colaborador", horas, custoHora: custoHora ? custoHora : null, congelado: congelado !== undefined });
    }
    out.push({ atividade: a, horas: horasA });
  }
  return out;
}

/** As fontes do custo real de cada obra (em lote) */
export async function fontesDasObras(empresaId: string, ids: readonly string[], db: Db = prisma): Promise<Map<string, FontesCustoReal>> {
  const out = new Map<string, FontesCustoReal>(ids.map((id) => [id, { saidas: [], notas: [], horas: [], despesas: [], contas: [] }]));
  if (!ids.length) return out;
  const vinculos = await db.projetoOs.findMany({ where: { empresaId, projetoId: { in: [...ids] }, ordemServicoId: { not: null } }, select: { projetoId: true, ordemServicoId: true } });
  const obraDaOs = new Map(vinculos.map((v) => [v.ordemServicoId!, v.projetoId]));
  const osIds = [...obraDaOs.keys()];
  const empurrar = <K extends keyof FontesCustoReal>(obra: string | undefined, k: K, v: FontesCustoReal[K][number]) => { if (obra) (out.get(obra)![k] as FontesCustoReal[K][number][]).push(v); };

  const [saidas, notas, atividades, despesas, contas] = await Promise.all([
    // O consumo que saiu do estoque para as OS da obra, por OS e produto: a saída líquida e o custo de compra na data da
    // última saída (o último custo de compra até aquele momento; sem compra antes, o primeiro que houver)
    osIds.length ? db.$queryRaw<{ ref_id: string; produto_id: string; nome: string; unidade: string; quantidade: Prisma.Decimal; custo: Prisma.Decimal | null }[]>`
      WITH s AS (
        SELECT m.ref_id, m.produto_id, -SUM(m.quantidade) AS quantidade, MAX(m.data) FILTER (WHERE m.quantidade < 0) AS data_custo
        FROM movimentacoes_estoque m
        WHERE m.empresa_id = ${empresaId} AND m.origem = 'OS' AND m.tipo = 'SAIDA' AND m.ref_id IN (${Prisma.join(osIds)})
        GROUP BY m.ref_id, m.produto_id
      )
      SELECT s.ref_id, s.produto_id, p.nome, p.unidade, s.quantidade,
        COALESCE(
          (SELECT e.custo_unitario FROM movimentacoes_estoque e WHERE e.empresa_id = ${empresaId} AND e.produto_id = s.produto_id AND e.tipo = 'ENTRADA'
             AND e.custo_unitario IS NOT NULL AND e.data <= COALESCE(s.data_custo, now()) ORDER BY e.data DESC, e.criado_em DESC, e.id DESC LIMIT 1),
          (SELECT e.custo_unitario FROM movimentacoes_estoque e WHERE e.empresa_id = ${empresaId} AND e.produto_id = s.produto_id AND e.tipo = 'ENTRADA'
             AND e.custo_unitario IS NOT NULL ORDER BY e.data ASC, e.criado_em ASC, e.id ASC LIMIT 1)
        ) AS custo
      FROM s JOIN produtos p ON p.id = s.produto_id
      WHERE s.quantidade <> 0` : Promise.resolve([]),
    // Os itens das notas lançadas ligados às obras; "passou pelo estoque" = a nota deu entrada deste produto no razão
    db.$queryRaw<{ id: string; projeto_id: string; produto_id: string | null; descricao: string; valor: Prisma.Decimal; nota: string; passou: boolean }[]>`
      SELECT i.id, i.projeto_id, i.produto_id, i.descricao_fornecedor AS descricao, i.valor_total AS valor, n.numero || '/' || n.serie AS nota,
        (i.produto_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM movimentacoes_estoque e WHERE e.empresa_id = ${empresaId} AND e.origem = 'COMPRA' AND e.tipo = 'ENTRADA' AND e.ref_id = n.id AND e.produto_id = i.produto_id
        )) AS passou
      FROM notas_compra_itens i JOIN notas_compra n ON n.id = i.nota_id
      WHERE n.empresa_id = ${empresaId} AND n.status = 'LANCADA' AND i.projeto_id IN (${Prisma.join([...ids])})`,
    osIds.length ? db.atividadeOs.findMany({
      where: { empresaId, ordemServicoId: { in: osIds }, status: { not: "CANCELADA" }, iniciadaEm: { not: null }, concluidaEm: { not: null } },
      select: SELECT_ATIVIDADE_CUSTO,
    }) : Promise.resolve([]),
    osIds.length ? db.despesaCampo.findMany({ where: { empresaId, ordemServicoId: { in: osIds }, status: "APROVADA" }, select: { ordemServicoId: true, valor: true, categoria: true } }) : Promise.resolve([]),
    db.contaPagar.findMany({
      where: { empresaId, projetoId: { in: [...ids] }, status: { not: "CANCELADO" } },
      select: { id: true, numero: true, descricao: true, valorTotal: true, projetoId: true, notaCompraId: true, reembolsoTipo: true, tecnicoId: true },
      orderBy: { criadoEm: "asc" },
    }),
  ]);

  for (const s of saidas) empurrar(obraDaOs.get(s.ref_id), "saidas", { produtoId: s.produto_id, descricao: s.nome, unidade: s.unidade, quantidade: Number(s.quantidade), custoUnitario: s.custo === null ? null : Number(s.custo) });
  for (const n of notas) empurrar(n.projeto_id, "notas", { id: n.id, produtoId: n.produto_id, descricao: n.descricao, valor: Number(n.valor), passouPeloEstoque: n.passou, nota: n.nota });
  for (const { atividade, horas } of await horasComCusto(db, empresaId, atividades)) {
    for (const h of horas) empurrar(obraDaOs.get(atividade.ordemServicoId), "horas", h);
  }
  for (const d of despesas) empurrar(obraDaOs.get(d.ordemServicoId!), "despesas", { valor: Number(d.valor), categoria: d.categoria });
  // A conta que já conta por outra fonte (nota, reembolso, colaborador) não entra de novo, mesmo se alguém gravou a obra nela
  for (const c of contas) if (contaAceitaObra(c)) empurrar(c.projetoId!, "contas", { id: c.id, numero: c.numero, descricao: c.descricao, valor: Number(c.valorTotal) });
  return out;
}

/** O custo real de cada obra (em lote). `porPessoa`: quem tem Financeiro › Custo de pessoal vê as horas e o custo de cada um */
export async function custoRealDasObras(empresaId: string, ids: readonly string[], porPessoa: boolean, db: Db = prisma): Promise<Map<string, CustoReal>> {
  const fontes = await fontesDasObras(empresaId, ids, db);
  // Sem a permissão, a conta de folha lançada na obra (pela categoria) também fica sem nome: uma linha com a soma
  const folha = porPessoa ? new Set<string>() : await contasDeFolha(empresaId, [...fontes.values()].flatMap((f) => f.contas.map((c) => c.id)), db);
  const semNome = (contas: readonly ContaObra[]) => juntarFolha(contas, (c) => folha.has(c.id), () => "obra", (g) => ({
    id: `${PREFIXO_FOLHA}obra`, numero: "", descricao: ROTULO_FOLHA, valor: g.reduce((s, c) => s + Math.round(c.valor * 100), 0) / 100,
  }));
  return new Map([...fontes].map(([id, f]) => [id, custoReal({ ...f, contas: semNome(f.contas) }, porPessoa)]));
}
