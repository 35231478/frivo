/**
 * O consumo no banco: os abastecimentos são as despesas de campo de combustível com o veículo gravado. Só a aprovada conta, como
 * na lista que o número abre (decisão de 24/12). A que espera aprovação interrompe o trecho: pular os litros dela daria
 * um consumo maior do que é. A recusada é como se não existisse.
 */
import { prisma } from "@/lib/prisma";
import { hodometroLigado } from "@/lib/veiculos/hodometro-server";
import { diaCivilDeChave, chaveDiaCivil } from "@/lib/fuso";
import { consumoDoVeiculo, leituraDosAbastecimentos, type AbastecimentoDoDia, type Consumo, type LeituraDoDia } from "@/lib/veiculos/consumo";

export interface ConsumosDoPeriodo {
  /** O veículo sem dois abastecimentos seguidos que sirvam não vem */
  porVeiculo: Map<string, Consumo>;
  /** A leitura usada em cada abastecimento: "<veículo>|<dia>" */
  hodometro: Map<string, number>;
}

export async function consumosDoPeriodo(empresaId: string, dias: { de?: string | null; ate?: string | null } | null | undefined, veiculoId?: string | null): Promise<ConsumosDoPeriodo> {
  const saida: ConsumosDoPeriodo = { porVeiculo: new Map(), hodometro: new Map() };
  if (!(await hodometroLigado())) return saida;
  const de = dias?.de ?? null, ate = dias?.ate ?? null;
  // Os dias com abastecimento no período e, de cada veículo, o último antes dele
  const linhas = await prisma.$queryRaw<{ v: string; dia: string; litros: number | null; ultimo: Date | null; dentro: boolean }[]>`
    SELECT x.v, x.dia::text AS dia, x.litros, x.ultimo, x.dentro FROM (
      SELECT d.veiculo_id AS v, d.data AS dia, (CASE WHEN bool_and(d.litros > 0 AND d.status = 'APROVADA') THEN sum(d.litros) END)::float8 AS litros,
        max(d.lancada_em) FILTER (WHERE ((d.lancada_em AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo')::date = d.data) AS ultimo,
        (${de}::date IS NULL OR d.data >= ${de}::date) AS dentro,
        row_number() OVER (PARTITION BY d.veiculo_id, (${de}::date IS NULL OR d.data >= ${de}::date) ORDER BY d.data DESC) AS n
      FROM despesas_campo d
      WHERE d.empresa_id = ${empresaId} AND d.categoria = 'COMBUSTIVEL' AND d.status <> 'RECUSADA' AND d.veiculo_id IS NOT NULL
        AND (${ate}::date IS NULL OR d.data <= ${ate}::date) AND (${veiculoId ?? null}::text IS NULL OR d.veiculo_id = ${veiculoId ?? null}::text)
      GROUP BY d.veiculo_id, d.data
    ) x WHERE x.dentro OR x.n = 1
    ORDER BY x.v, x.dia`;
  if (!linhas.length) return saida;
  const abastecimentos = new Map<string, AbastecimentoDoDia[]>();
  for (const l of linhas) abastecimentos.set(l.v, [...(abastecimentos.get(l.v) ?? []), { dia: l.dia, litros: l.litros, noPeriodo: l.dentro, ultimoEm: l.ultimo }]);
  const primeiro = linhas.reduce((m, l) => (l.dia < m ? l.dia : m), linhas[0].dia), leituras = new Map<string, LeituraDoDia[]>();
  for (const h of await prisma.veiculoHodometro.findMany({
    where: { empresaId, veiculoId: { in: [...abastecimentos.keys()] }, dia: { gte: diaCivilDeChave(primeiro)!, ...(ate && { lte: diaCivilDeChave(ate)! }) }, checklist: { inativadoEm: null } },
    orderBy: [{ lidoEm: "asc" }, { id: "asc" }], select: { veiculoId: true, dia: true, quilometragem: true, lidoEm: true },
  })) {
    const l = { dia: chaveDiaCivil(h.dia), km: h.quilometragem, lidoEm: h.lidoEm }, lista = leituras.get(h.veiculoId);
    if (lista) lista.push(l); else leituras.set(h.veiculoId, [l]);
  }
  for (const [v, a] of abastecimentos) {
    const l = leituras.get(v) ?? [], c = consumoDoVeiculo(a, l);
    if (c) saida.porVeiculo.set(v, c);
    for (const [dia, { km }] of leituraDosAbastecimentos(a, l)) saida.hodometro.set(`${v}|${dia}`, km);
  }
  return saida;
}
