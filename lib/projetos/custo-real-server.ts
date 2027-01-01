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
import { dadosDoColaborador, ITENS_FIXOS_DA_FICHA, listarModelos, modeloAplicado, type ModeloResumo } from "@/lib/folha/server";
import { tempoDeExecucaoMs } from "@/lib/pausas/regras";
import { comprasDaOsForaDoEstoque, comprasSemNotaNaObra, custosNaObra, passouPeloEstoque } from "@/lib/compras/custo-na-obra-server";
import { custoReal, horasDaAtividade, type ContaObra, type CustoReal, type FontesCustoReal, type HorasPessoa } from "@/lib/projetos/custo-real";
import { movimentosDasOs } from "@/lib/estoque/custo-os-server";
import { horasSemDobra } from "@/lib/projetos/horas-simultaneas-server";
import { trechosNaoConcluidos } from "@/lib/projetos/horas-nao-concluidas-server";
import { quemConta, SELECT_QUEM_CONTA } from "@/lib/equipes/presentes";
import { contasDeFolha } from "@/lib/financeiro/sigilo-folha-server";
import { juntarFolha, PREFIXO_FOLHA, ROTULO_FOLHA } from "@/lib/financeiro/sigilo-folha";

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * A conta a pagar que não leva obra: a da nota de compra e a da compra sem nota de um pedido da obra, a do reembolso de despesa, a do colaborador (salário) e a da
 * despesa de campo paga pela empresa (cartão, caixa): essa já entra no custo da obra pela despesa (varredura 22/12: com a
 * obra gravada nela, a despesa contava duas vezes, em "Despesas de campo" e em "Terceiros").
 */
export const MSG_CONTA_SEM_OBRA = "Esta conta já entra no custo da obra pela compra, pela despesa de campo ou pelas horas.";
export const contaAceitaObra = (c: { notaCompraId?: string | null; recebimentoCompra?: { pedido: { projetoId: string | null; ordemServico?: { projetoVinculo: { projetoId: string } | null } | null } } | null; reembolsoTipo?: string | null; tecnicoId?: string | null; despesaCampo?: { id: string } | null }) =>
  !c.notaCompraId && !c.recebimentoCompra?.pedido.projetoId && !c.recebimentoCompra?.pedido.ordemServico?.projetoVinculo && !c.reembolsoTipo && !c.tecnicoId && !c.despesaCampo;
/** A compra da conta a pagar: o pedido da obra ou de uma OS da obra já conta no custo dela pela compra */
export const SELECT_COMPRA_DA_CONTA = { select: { pedido: { select: { projetoId: true, ordemServico: { select: { projetoVinculo: { select: { projetoId: true } } } } } } } } as const;

/** O custo por hora de cada colaborador (o mesmo cálculo do Custo de pessoal); 0 = sem salário e sem dados de folha */
export async function custosPorHora(db: Db, empresaId: string, ids: string[]): Promise<Map<string, { nome: string; custoHora: number }>> {
  if (!ids.length) return new Map();
  const [tecnicos, gravados] = await Promise.all([
    db.tecnico.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true, salario: true, folha: true, folhaItensFixos: ITENS_FIXOS_DA_FICHA } }),
    listarModelos(empresaId),
  ]);
  const modelos: ModeloResumo[] = gravados.length ? gravados : MODELOS_PADRAO.map((m, i) => ({ id: `padrao-${i}`, nome: m.nome, regime: m.regime, padrao: true, ativo: true, itens: m.itens }));
  return new Map(tecnicos.map((t) => {
    const dados = dadosDoColaborador(t);
    const c = calcularCusto(dados, modeloAplicado(modelos, dados.regime as Regime, t.folha?.modeloEncargosId)?.itens ?? []);
    return [t.id, { nome: t.nome, custoHora: c.total > 0 ? c.custoHora : 0 }];
  }));
}

/** As atividades com horas no custo: as encerradas e os trechos das reabertas que terminaram como "Não concluída" */
export async function atividadesComHoras(db: Db, empresaId: string, { osIds, fim }: { osIds?: readonly string[]; fim?: { gte: Date; lt: Date } }): Promise<AtividadeCusto[]> {
  const daOs = osIds ? { ordemServicoId: { in: [...osIds] } } : {};
  const [encerradas, trechos] = await Promise.all([
    db.atividadeOs.findMany({
      where: { empresaId, ...daOs, status: { not: "CANCELADA" }, iniciadaEm: { not: null }, concluidaEm: { ...fim, not: null } },
      select: SELECT_ATIVIDADE_CUSTO,
    }),
    trechosNaoConcluidos(db, empresaId, { ...(osIds && { atividade: daOs }), ...(fim && { inicio: fim }) }),
  ]);
  return [...encerradas, ...trechos];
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

  const [saidas, notas, atividades, despesas, contas, semNota, daOs] = await Promise.all([
    // O consumo que saiu do estoque para as OS da obra, cada saída (e estorno) com o custo dela (a mesma regra da Margem)
    movimentosDasOs(db, empresaId, { osIds }),
    // Os itens das notas lançadas ligados às obras; "passou pelo estoque" = passouPeloEstoque
    db.$queryRaw<{ id: string; projeto_id: string; produto_id: string | null; descricao: string; valor: Prisma.Decimal; nota: string; nota_id: string; numero_item: number; passou: boolean }[]>`
      SELECT i.id, i.projeto_id, i.produto_id, i.descricao_fornecedor AS descricao, i.valor_total AS valor, n.numero || '/' || n.serie AS nota, n.id AS nota_id, i.numero_item,
        ${passouPeloEstoque(empresaId, { ref: Prisma.sql`n.id`, produto: Prisma.sql`i.produto_id`, obra: Prisma.sql`i.projeto_id` })} AS passou
      FROM notas_compra_itens i JOIN notas_compra n ON n.id = i.nota_id
      WHERE n.empresa_id = ${empresaId} AND n.status = 'LANCADA' AND i.projeto_id IN (${Prisma.join([...ids])})`,
    osIds.length ? atividadesComHoras(db, empresaId, { osIds }) : Promise.resolve([]),
    osIds.length ? db.despesaCampo.findMany({ where: { empresaId, ordemServicoId: { in: osIds }, status: "APROVADA" }, select: { ordemServicoId: true, valor: true, categoria: true } }) : Promise.resolve([]),
    db.contaPagar.findMany({
      where: { empresaId, projetoId: { in: [...ids] }, status: { not: "CANCELADO" } },
      select: { id: true, numero: true, descricao: true, valorTotal: true, projetoId: true, notaCompraId: true, reembolsoTipo: true, tecnicoId: true, despesaCampo: { select: { id: true } }, recebimentoCompra: SELECT_COMPRA_DA_CONTA },
      orderBy: { criadoEm: "asc" },
    }),
    comprasSemNotaNaObra(db, empresaId, { projetoIds: ids }),
    comprasDaOsForaDoEstoque(db, empresaId, { osIds }),
  ]);

  // Por OS e produto: a saída líquida e a soma do custo de cada movimento
  const porOsProduto = new Map<string, { osId: string; produtoId: string; quantidade: number; valor: number | null }>();
  for (const s of saidas) {
    const k = `${s.osId}|${s.produtoId}`;
    const atual = porOsProduto.get(k) ?? { osId: s.osId, produtoId: s.produtoId, quantidade: 0, valor: null };
    atual.quantidade = Math.round((atual.quantidade - s.quantidade) * 1000) / 1000;
    if (s.valor !== null) atual.valor = Math.round(((atual.valor ?? 0) + s.valor) * 100) / 100;
    porOsProduto.set(k, atual);
  }
  const usados = [...porOsProduto.values()].filter((x) => x.quantidade !== 0);
  const produtos = new Map((usados.length ? await db.produto.findMany({
    where: { empresaId, id: { in: [...new Set(usados.map((x) => x.produtoId))] } }, select: { id: true, nome: true, unidade: true },
  }) : []).map((p) => [p.id, p]));
  for (const x of usados) {
    const p = produtos.get(x.produtoId);
    if (p) empurrar(obraDaOs.get(x.osId), "saidas", { produtoId: p.id, descricao: p.nome, unidade: p.unidade, quantidade: x.quantidade, custoUnitario: x.valor === null ? null : x.valor / x.quantidade });
  }
  const custoDosItens = await custosNaObra(empresaId, notas.map((n) => ({ notaId: n.nota_id, numeroItem: n.numero_item, valor: n.valor })), db);
  for (const [k, n] of notas.entries()) empurrar(n.projeto_id, "notas", { id: n.id, produtoId: n.produto_id, descricao: n.descricao, valor: custoDosItens[k], passouPeloEstoque: n.passou, nota: n.nota });
  for (const c of semNota) empurrar(c.projetoId, "notas", { servico: c.servico, id: c.id, produtoId: c.produtoId, descricao: c.descricao, valor: c.valor, passouPeloEstoque: false, nota: c.compra });
  for (const c of daOs) if (!c.naObra) empurrar(obraDaOs.get(c.osId), "notas", { servico: c.servico, id: c.id, produtoId: c.produtoId, descricao: c.descricao, valor: c.valor, passouPeloEstoque: false, nota: c.compra });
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
