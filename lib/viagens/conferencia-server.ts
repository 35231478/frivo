/** Frota › Histórico de viagens › Conferência: por veículo, as viagens entre duas leituras do hodômetro e o que o painel andou */
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { soProprios, type QuemVe } from "@/lib/escopo/proprios";
import { janela, lerPaginacao, paginaValida, TAMANHO_OPERACIONAL, um, type ParamsUrl } from "@/lib/listagem";
import type { Periodo } from "@/lib/periodo";
import { hodometroLigado } from "@/lib/veiculos/hodometro-server";
import { lerViagens, nomeVeiculo } from "@/lib/viagens/lista-server";
import { PEDE_CONFERENCIA, ordemDaConferencia, situacaoDaConferencia, trechosDoHodometro, type SituacaoConferencia } from "@/lib/viagens/conferencia";

export interface LinhaConferencia {
  id: string; veiculo: string; de: string; ate: string | null; viagens: number;
  /** Minutos somados no cliente */ noCliente: number; estimado: number; hodometro: number | null; diferenca: number | null; situacao: SituacaoConferencia;
}

/** Quem vê só as próprias OS não vê as viagens dos outros: a soma do veículo sairia errada, então não há conferência */
export const podeConferir = (quem: QuemVe) => !soProprios(quem, "ordens");

export async function carregarConferencia(empresaId: string, quem: QuemVe, sp: ParamsUrl, periodo: Pick<Periodo, "de" | "ate">) {
  const vazio = { linhas: [] as LinhaConferencia[], total: 0, pagina: 1, porPagina: TAMANHO_OPERACIONAL, conferir: 0 };
  if (!podeConferir(quem) || !(await hodometroLigado())) return vazio;
  const veiculoId = um(sp.veiculo) || null, de = periodo.de ?? null, ate = periodo.ate ?? null;
  // As leituras do período e, de cada veículo, a primeira depois dele (fecha o último trecho)
  const linhas = await prisma.$queryRaw<{ v: string; dia: Date; lido: Date; km: number }[]>`
    SELECT x.v, x.dia, x.lido, x.km FROM (
      SELECT h.veiculo_id AS v, h.dia, h.lido_em AS lido, h.quilometragem AS km, (${ate}::date IS NULL OR h.dia <= ${ate}::date) AS dentro,
        row_number() OVER (PARTITION BY h.veiculo_id, (${ate}::date IS NULL OR h.dia <= ${ate}::date) ORDER BY h.lido_em, h.id) AS n
      FROM veiculo_hodometros h JOIN checklist_preenchidos c ON c.id = h.checklist_id
      WHERE h.empresa_id = ${empresaId} AND c.inativado_em IS NULL
        AND (${de}::date IS NULL OR h.dia >= ${de}::date) AND (${veiculoId}::text IS NULL OR h.veiculo_id = ${veiculoId}::text)
    ) x WHERE x.dentro OR x.n = 1`;
  const trechos = trechosDoHodometro(linhas.map((l) => ({ veiculoId: l.v, dia: chaveDiaCivil(l.dia), lidoEm: l.lido.toISOString(), km: l.km })), (dia) => !ate || dia <= ate);
  if (!trechos.length) return vazio;
  const inicio = trechos.reduce((m, t) => (t.inicio < m ? t.inicio : m), trechos[0].inicio);
  const fins = trechos.map((t) => t.fim).filter((f): f is string => !!f);
  const fim = fins.length ? fins.reduce((m, f) => (f > m ? f : m)) : null;
  const [viagens, veiculos] = await Promise.all([
    fim ? lerViagens(empresaId, quem, { gte: new Date(inicio), lt: new Date(fim) }) : [],
    prisma.veiculo.findMany({ where: { empresaId }, select: { id: true, placa: true, marca: true, modelo: true } }),
  ]);
  const nomes = new Map(veiculos.map((v) => [v.id, nomeVeiculo(v)]));
  const porVeiculo = new Map<string, typeof viagens>();
  for (const v of viagens) if (v.veiculoId) porVeiculo.set(v.veiculoId, [...(porVeiculo.get(v.veiculoId) ?? []), v]);
  const todas = trechos.map((t): LinhaConferencia => {
    const dele = t.fim ? (porVeiculo.get(t.veiculoId) ?? []).filter((v) => v.saida >= t.inicio && v.saida < t.fim!) : [];
    const estimado = Math.round(dele.reduce((s, v) => s + (v.km ?? 0) + (v.volta ?? 0), 0));
    const base = { viagens: dele.length, estimado, hodometro: t.km };
    return {
      id: `${t.veiculoId}|${t.de}`, veiculo: nomes.get(t.veiculoId) ?? "Veículo", de: t.de, ate: t.ate, ...base, noCliente: dele.reduce((s, v) => s + (v.noCliente ?? 0), 0),
      diferenca: t.km === null ? null : t.km - estimado, situacao: situacaoDaConferencia({ ...base, parcial: dele.some((v) => v.km === null) }),
    };
  }).sort((a, b) => ordemDaConferencia(a.situacao) - ordemDaConferencia(b.situacao) || b.de.localeCompare(a.de) || a.veiculo.localeCompare(b.veiculo));
  const { pagina: pedida, porPagina } = lerPaginacao(sp, TAMANHO_OPERACIONAL);
  const pagina = paginaValida(pedida, porPagina, todas.length), { skip, take } = janela(pagina, porPagina);
  return { linhas: todas.slice(skip, skip + take), total: todas.length, pagina, porPagina, conferir: todas.filter((l) => PEDE_CONFERENCIA.includes(l.situacao)).length };
}
