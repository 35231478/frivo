/**
 * PROVA DOS RELATÓRIOS DE DECISÃO, numa empresa fictícia de dois anos (helpers/empresa-dois-anos): margem por OS, obra,
 * contrato, cliente e técnico; Desempenho da equipe; comissões; custo de pessoal; situação dos contratos; orçamentos
 * ganhos e perdidos; veículos por quilômetro; giro e estoque parado. Cada número é refeito aqui por SQL, direto dos
 * registros, sem usar nenhuma função do sistema, e comparado no centavo; depois, a planilha e o PDF com a tela.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/prova-decisao-dois-anos-pg
 */
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { extractText, getDocumentProxy } from "unpdf";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { bancoDeTeste, logarComo, URL_PG } from "../util/modulos-pg";
import { HOJE_DOIS_ANOS as HOJE, MES_PARADO, MESES_DOIS_ANOS, montarEmpresaDoisAnos } from "./helpers/empresa-dois-anos";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 110_000 });

const E = "e1";
const banco = bancoDeTeste("teste_dois_anos");
const fimDoMes = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).toISOString().slice(0, 10);
const mes = (m: string) => ({ de: `${m}-01`, ate: fimDoMes(m) });
/** Os períodos conferidos: cada ano, os dois, a virada, o mês sem movimento e um pedaço no meio do mês */
const PERIODOS = [{ de: "2025-01-01", ate: "2025-12-31" }, { de: "2026-01-01", ate: "2026-12-31" }, { de: "2025-01-01", ate: "2026-12-31" }, mes("2025-12"), mes("2026-01"), { de: "2025-12-31", ate: "2026-01-01" }, mes(MES_PARADO), { de: "2026-03-07", ate: "2026-05-19" }];
const n = (v: unknown) => (v == null ? null : Number(v));
const c2 = (v: number) => Math.round(v * 100) / 100;

/** Quem conta em cada atividade: os presentes informados que foram escolhidos; sem eles, todos os escolhidos */
const QUEM = `quem AS (
  SELECT a.id AS atividade_id, t.tecnico_id FROM atividades_os a
  CROSS JOIN LATERAL (SELECT a.tecnico_id UNION SELECT e.tecnico_id FROM atividade_tecnicos e WHERE e.atividade_id = a.id) t(tecnico_id)
  WHERE a.empresa_id = '${E}' AND (a.presentes_em IS NULL OR NOT EXISTS (SELECT 1 FROM atividade_presentes p WHERE p.atividade_id = a.id)
    OR EXISTS (SELECT 1 FROM atividade_presentes p WHERE p.atividade_id = a.id AND p.tecnico_id = t.tecnico_id)))`;
/** As horas de cada atividade: da chegada à conclusão, menos as pausas */
const HORAS = `horas AS (
  SELECT a.id AS atividade_id, a.ordem_servico_id AS os, (a.concluida_em - interval '3 hours')::date AS dia, a.concluida_em,
    (extract(epoch FROM a.concluida_em - a.iniciada_em) - COALESCE((SELECT sum(extract(epoch FROM p.fim - p.inicio)) FROM atividade_pausas p WHERE p.atividade_id = a.id), 0)) / 3600 AS h
  FROM atividades_os a WHERE a.empresa_id = '${E}' AND a.status = 'CONCLUIDA' AND a.concluida_em IS NOT NULL)`;
/** O custo de cada pessoa num mês (competência) ou o do cadastro (sem lançamentos): CLT com 55,24% de encargos, PJ e diarista sem */
const custoPessoal = (competencia: string | null) => `folha AS (
  SELECT t.id, t.nome, t.data_admissao, t.data_demissao, t.ativo, f.regime::text AS regime, f.horas_mes,
    CASE WHEN f.regime = 'DIARISTA' THEN round(f.valor_diaria * f.dias_mes, 2) ELSE COALESCE(t.salario, 0) END AS base,
    COALESCE(f.vale_transporte, 0) AS vt, COALESCE(f.vale_transporte, 0) + COALESCE(f.vale_alimentacao, 0) + COALESCE(f.plano_saude, 0) AS beneficios,
    COALESCE((SELECT sum(l.valor) FROM folha_lancamentos l WHERE l.colaborador_id = t.id AND l.competencia = '${competencia ?? "-"}' AND l.tipo IN ('HORA_EXTRA', 'BONUS')), 0) AS extras,
    COALESCE((SELECT sum(l.valor) FROM folha_lancamentos l WHERE l.colaborador_id = t.id AND l.competencia = '${competencia ?? "-"}' AND l.tipo = 'DESCONTO'), 0) AS descontos
  FROM tecnicos t JOIN colaborador_folha f ON f.colaborador_id = t.id WHERE t.empresa_id = '${E}'),
  pessoal AS (SELECT *, base + extras
    + CASE WHEN regime = 'CLT' THEN (SELECT sum(round((base + extras) * p / 100, 2)) FROM unnest(ARRAY[20, 2, 5.8, 8, 8.33, 11.11]::numeric[]) p) ELSE 0 END
    + beneficios - descontos - CASE WHEN regime = 'CLT' THEN round(least(vt, base * 0.06), 2) ELSE 0 END AS total FROM folha)`;

describe.skipIf(!URL_PG)("Relatórios de decisão em dois anos de dados (PostgreSQL real)", () => {
  let prisma: any;
  const sql = <T = Record<string, any>>(q: string): Promise<T[]> => prisma.$queryRawUnsafe(q);

  beforeAll(async () => {
    prisma = await banco.subir();
    const r = await montarEmpresaDoisAnos(prisma, E);
    expect(r.ordens).toBeGreaterThan(350);
    // Uma segunda empresa, com outro sorteio: nada dela pode aparecer
    await montarEmpresaDoisAnos(prisma, "outra", 7);
    logarComo(sessao, { empresaId: E, id: `${E}-uAdmin` });
  }, 240_000);
  afterAll(() => banco.descer());

  /* ───────── Margem ───────── */

  /** O custo médio de cada produto, entrada por entrada, e o de cada saída do estoque: o médio na hora dela (o estorno vale o mesmo que a saída que ele desfaz) */
  const CUSTO_MEDIO = `entrada AS (SELECT produto_id, data, quantidade AS q, custo_unitario AS c, saldo_apos - quantidade AS antes, row_number() OVER (PARTITION BY produto_id ORDER BY data) AS i
        FROM movimentacoes_estoque WHERE empresa_id = '${E}' AND tipo = 'ENTRADA'),
      medio AS (SELECT produto_id, data, i, c::numeric AS valor FROM entrada WHERE i = 1
        UNION ALL SELECT e.produto_id, e.data, e.i, (greatest(e.antes, 0) * m.valor + e.q * e.c) / (greatest(e.antes, 0) + e.q) FROM medio m JOIN entrada e ON e.produto_id = m.produto_id AND e.i = m.i + 1),
      saiu AS (SELECT s.id, s.produto_id, s.ref_id, round(-s.quantidade * (SELECT round(m.valor, 4) FROM medio m WHERE m.produto_id = s.produto_id AND m.data <= s.data ORDER BY m.data DESC LIMIT 1), 2) AS valor
        FROM movimentacoes_estoque s WHERE s.empresa_id = '${E}' AND s.tipo = 'SAIDA' AND s.quantidade < 0),
      saidas AS (SELECT m.produto_id, m.origem::text AS origem, m.ref_id AS os, (m.data - interval '3 hours')::date AS dia,
          CASE WHEN m.quantidade < 0 THEN (SELECT valor FROM saiu WHERE id = m.id) ELSE -(SELECT valor FROM saiu WHERE ref_id = m.ref_id AND produto_id = m.produto_id) END AS valor
        FROM movimentacoes_estoque m WHERE m.empresa_id = '${E}' AND m.tipo = 'SAIDA')`;
  /** Cada lançamento de margem, por SQL: tipo, dia, valor e a OS, a obra, o contrato e o cliente de quem ele é */
  const LANCAMENTOS = `WITH RECURSIVE ${CUSTO_MEDIO}, ${QUEM}, ${HORAS}, ${custoPessoal(null)},
    hora AS (SELECT id, round(total / horas_mes, 2) AS custo FROM pessoal),
    ordem AS (SELECT o.id, o.contrato_id, o.cliente_id, o.orcamento_origem_id, (SELECT p.projeto_id FROM projeto_os p WHERE p.ordem_servico_id = o.id) AS obra FROM ordens_servico o WHERE o.empresa_id = '${E}'),
    conta AS (SELECT c.id, c.medicao_id, c.projeto_id, c.contrato_id, c.cliente_id, c.data_competencia::date AS dia, c.valor + COALESCE(m.valor_retencoes, 0) AS valor
      FROM contas_receber c LEFT JOIN medicoes m ON m.id = c.medicao_id WHERE c.empresa_id = '${E}' AND c.status <> 'CANCELADO' AND c.lancamento_id IS NULL),
    item AS (SELECT c.dia, i.valor_total AS valor, o.id AS os FROM conta c JOIN medicao_itens i ON i.medicao_id = c.medicao_id JOIN ordem o ON o.id = i.ordem_servico_id OR o.orcamento_origem_id = i.orcamento_id),
    lanc AS (
      SELECT 'receita' AS tipo, c.dia, c.valor, NULL::text AS os, c.projeto_id AS obra, c.contrato_id AS contrato, c.cliente_id AS cliente FROM conta c
      UNION ALL SELECT 'receitaOs', i.dia, i.valor, i.os, o.obra, o.contrato_id, NULL FROM item i JOIN ordem o ON o.id = i.os
      UNION ALL SELECT 'material', s.dia, s.valor, s.os, o.obra, o.contrato_id, o.cliente_id FROM saidas s JOIN ordem o ON o.id = s.os WHERE s.origem = 'OS'
      UNION ALL SELECT 'maoDeObra', h.dia, round(h.h * x.custo, 2), h.os, o.obra, o.contrato_id, o.cliente_id FROM horas h JOIN quem q ON q.atividade_id = h.atividade_id JOIN hora x ON x.id = q.tecnico_id JOIN ordem o ON o.id = h.os
      UNION ALL SELECT CASE WHEN d.categoria = 'MATERIAL' THEN 'material' ELSE 'despesaCampo' END, d.data, d.valor, d.ordem_servico_id, o.obra, o.contrato_id, o.cliente_id
        FROM despesas_campo d JOIN ordem o ON o.id = d.ordem_servico_id WHERE d.status = 'APROVADA'
      UNION ALL SELECT 'terceiros', p.data_competencia::date, p.valor_total, NULL, p.projeto_id, NULL, (SELECT cliente_id FROM projetos WHERE id = p.projeto_id)
        FROM contas_pagar p WHERE p.empresa_id = '${E}' AND p.projeto_id IS NOT NULL AND p.reembolso_tipo IS NULL AND p.status <> 'CANCELADO')`;
  const CAMPOS = ["receita", "material", "maoDeObra", "despesaCampo", "terceiros"] as const;
  type Conta = Record<(typeof CAMPOS)[number], number>;
  const zero = (): Conta => ({ receita: 0, material: 0, maoDeObra: 0, despesaCampo: 0, terceiros: 0 });

  async function margemPorFora(visao: "os" | "obra" | "contrato" | "cliente", p: { de: string; ate: string }) {
    const linhas = await sql(`${LANCAMENTOS} SELECT ${visao} AS k, CASE WHEN tipo = 'receitaOs' THEN 'receita' ELSE tipo END AS tipo, sum(valor) AS v FROM lanc
      WHERE ${visao} IS NOT NULL AND dia BETWEEN '${p.de}' AND '${p.ate}' ${visao === "os" ? "" : visao === "cliente" ? "AND tipo <> 'receitaOs'" : ""} GROUP BY 1, 2`);
    const m = new Map<string, Conta>();
    for (const l of linhas) { const c = m.get(l.k) ?? zero(); c[l.tipo as keyof Conta] = c2(Number(l.v)); m.set(l.k, c); }
    for (const [k, c] of m) if (CAMPOS.every((x) => !c[x])) m.delete(k);
    return m;
  }

  it.each(["os", "obra", "contrato", "cliente"] as const)("margem por %s: cada linha e o total, em oito períodos", async (visao) => {
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    let conferidas = 0;
    for (const p of PERIODOS) {
      const [tela, fora] = [await margemDaEmpresa(E, { ...p, visao }, HOJE, undefined, true), await margemPorFora(visao, p)];
      const daTela = new Map(tela.linhas.map((l: any) => [l.id, Object.fromEntries(CAMPOS.map((c) => [c, l[c] + 0]))]));
      expect(Object.fromEntries([...daTela].sort()), `${visao} ${p.de}`).toEqual(Object.fromEntries([...fora].sort()));
      const soma = (c: keyof Conta) => c2([...fora.values()].reduce((s, l) => s + l[c], 0));
      for (const c of CAMPOS) expect(tela.total[c], `${visao} ${c} ${p.de}`).toBe(soma(c));
      const custo = c2(soma("material") + soma("maoDeObra") + soma("despesaCampo") + soma("terceiros"));
      expect([tela.total.custo, tela.total.lucro]).toEqual([custo, c2(soma("receita") - custo)]);
      // O mês a mês soma o período
      expect(c2(tela.meses.reduce((s: number, m: any) => s + m.lucro, 0))).toBe(tela.total.lucro);
      conferidas += fora.size;
      if (p.de.startsWith(MES_PARADO)) expect(fora.size).toBe(0);
    }
    expect(conferidas).toBeGreaterThan(8);
  });

  it("margem por técnico: a mão de obra é a de cada um, e o total é o da visão por OS", async () => {
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    for (const p of PERIODOS) {
      const t = await margemDaEmpresa(E, { ...p, visao: "tecnico" }, HOJE, undefined, true), os = await margemDaEmpresa(E, { ...p, visao: "os" }, HOJE);
      expect(t.total, p.de).toEqual(os.total);
      const fora = await sql(`WITH ${QUEM}, ${HORAS}, ${custoPessoal(null)} SELECT q.tecnico_id AS k, sum(round(h.h * round(x.total / x.horas_mes, 2), 2)) AS v
        FROM horas h JOIN quem q ON q.atividade_id = h.atividade_id JOIN pessoal x ON x.id = q.tecnico_id WHERE h.dia BETWEEN '${p.de}' AND '${p.ate}' GROUP BY 1`);
      expect(Object.fromEntries(t.linhas.filter((l: any) => l.maoDeObra).map((l: any) => [l.id, l.maoDeObra]))).toEqual(Object.fromEntries(fora.map((l) => [l.k, Number(l.v)])));
      // A receita e os outros custos: a parte de cada um pelas horas dele na OS, em qualquer mês (diferença só do centavo de cada lançamento)
      const partes = await sql(`${LANCAMENTOS}, peso AS (SELECT h.os, q.tecnico_id, sum(h.h) AS h FROM horas h JOIN quem q ON q.atividade_id = h.atividade_id GROUP BY 1, 2), total AS (SELECT os, sum(h) AS h FROM peso GROUP BY 1)
        SELECT COALESCE(p.tecnico_id, '-') AS k, sum(CASE WHEN l.tipo = 'receitaOs' THEN l.valor ELSE -l.valor END * COALESCE(p.h / t.h, 1)) AS v, count(*) AS lanc
        FROM lanc l LEFT JOIN peso p ON p.os = l.os LEFT JOIN total t ON t.os = l.os WHERE l.os IS NOT NULL AND l.tipo NOT IN ('maoDeObra') AND l.dia BETWEEN '${p.de}' AND '${p.ate}' GROUP BY 1`);
      for (const x of partes) {
        const l = t.linhas.find((y: any) => (x.k === "-" ? !y.href : y.id === x.k)) as any;
        expect(Math.abs((l ? l.lucro + l.maoDeObra : 0) - Number(x.v)), `${p.de} ${x.k}`).toBeLessThanOrEqual(0.01 * Number(x.lanc));
      }
    }
  });

  /* ───────── Desempenho da equipe ───────── */

  it("atividades, horas e notas de cada colaborador: iguais nos registros, em Relatórios e no Desempenho, mês a mês", async () => {
    const { painelColaboradores } = await import("@/lib/relatorios-operacional/servidor");
    const { contextoRelatorio } = await import("@/lib/relatorios-operacional/contexto");
    const { medirMes } = await import("@/lib/desempenho/medicao-server");
    const u: any = { id: `${E}-uAdmin`, empresaId: E, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null };
    for (const m of MESES_DOIS_ANOS) {
      const { de, ate } = mes(m);
      const fora = await sql(`WITH ${QUEM}, ${HORAS}, viva AS (SELECT h.* FROM horas h JOIN ordens_servico o ON o.id = h.os WHERE o.status <> 'CANCELADA'),
        nota AS (SELECT DISTINCT q.tecnico_id, x.ordem_servico_id, x.avaliacao FROM os_aceites x JOIN viva v ON v.os = x.ordem_servico_id JOIN quem q ON q.atividade_id = v.atividade_id
          WHERE (x.confirmado_em - interval '3 hours')::date BETWEEN '${de}' AND '${ate}')
        SELECT t.id, (SELECT count(*) FROM viva v JOIN quem q ON q.atividade_id = v.atividade_id WHERE q.tecnico_id = t.id AND v.dia BETWEEN '${de}' AND '${ate}') AS atividades,
          COALESCE((SELECT sum(v.h) FROM viva v JOIN quem q ON q.atividade_id = v.atividade_id WHERE q.tecnico_id = t.id AND v.dia BETWEEN '${de}' AND '${ate}'), 0) AS horas,
          (SELECT count(*) FROM nota WHERE tecnico_id = t.id) AS avaliacoes, (SELECT round(avg(avaliacao), 2) FROM nota WHERE tecnico_id = t.id) AS media
        FROM tecnicos t WHERE t.empresa_id = '${E}'`);
      const esperado = Object.fromEntries(fora.filter((l) => Number(l.atividades) || Number(l.avaliacoes)).map((l) => [l.id, { atividades: Number(l.atividades), horas: c2(Number(l.horas)), avaliacoes: Number(l.avaliacoes), media: n(l.media) }]));
      const tela = await painelColaboradores(contextoRelatorio(u, { de, ate }, HOJE));
      expect(Object.fromEntries(tela.linhas.map((l) => [l.id, { atividades: l.atividades, horas: c2(l.horas), avaliacoes: l.avaliacoes, media: l.media }])), m).toEqual(esperado);
      const d = await medirMes(E, m);
      const doDesempenho = Object.fromEntries(Object.keys(esperado).map((t) => {
        const minhas = d.atividades.filter((a) => a.executores.includes(t));
        return [t, { atividades: minhas.length, horas: c2(minhas.reduce((s, a) => s + (a.horas?.[t] ?? 0), 0)), avaliacoes: d.avaliacoes.get(t)?.avaliacoes ?? 0, media: d.avaliacoes.get(t)?.media ?? null }];
      }));
      expect(doDesempenho, m).toEqual(esperado);
    }
  });

  /* ───────── Comissões ───────── */

  it("comissões: o que cada vendedor ganha por mês pelo recebido; o relatório, os lançamentos e o extrato dizem o mesmo", async () => {
    const srv = await import("@/lib/comissoes/servidor");
    await srv.sincronizarComissoes(E, {}, HOJE);
    // 5% dos serviços de cada venda, na proporção do que o cliente já pagou da conta (acumulado: a soma dos meses é o valor)
    const fora = await sql(`WITH conta AS (SELECT c.id, c.valor, i.orcamento_id FROM contas_receber c JOIN medicao_itens i ON i.medicao_id = c.medicao_id JOIN orcamentos o ON o.id = i.orcamento_id
        WHERE c.empresa_id = '${E}' AND c.status NOT IN ('CANCELADO', 'PARCELADO') AND o.status <> 'CANCELADO'),
      pago AS (SELECT co.id, co.usuario_id, co.valor AS comissao, to_char(r.data, 'YYYY-MM') AS mes, sum(r.valor) / max(c.valor) AS parte
        FROM comissoes co JOIN conta c ON c.orcamento_id = co.orcamento_id JOIN conta_receber_recebimentos r ON r.conta_receber_id = c.id AND r.estornado_em IS NULL GROUP BY 1, 2, 3, 4),
      acum AS (SELECT *, sum(parte) OVER (PARTITION BY id ORDER BY mes) AS ate, sum(parte) OVER (PARTITION BY id ORDER BY mes) - parte AS antes FROM pago)
      SELECT mes, usuario_id, sum(round(comissao * ate, 2) - round(comissao * antes, 2)) AS v FROM acum GROUP BY 1, 2`);
    expect(fora.length).toBeGreaterThan(30);
    const lancado = await sql(`SELECT to_char(l.data, 'YYYY-MM') AS mes, l.usuario_id, sum(l.valor) AS v FROM comissao_lancamentos l WHERE l.empresa_id = '${E}' GROUP BY 1, 2`);
    const mapa = (l: Record<string, any>[]) => Object.fromEntries(l.filter((x) => Number(x.v)).map((x) => [`${x.mes} ${x.usuario_id}`, c2(Number(x.v))]).sort());
    expect(mapa(lancado)).toEqual(mapa(fora));
    const relatorio: Record<string, any>[] = [];
    // Os meses em grupos de seis: o relatório lê venda por venda e a prova inteira passava de um minuto
    const dosMeses: Awaited<ReturnType<typeof srv.relatorioDeComissoes>>[] = [];
    for (let i = 0; i < MESES_DOIS_ANOS.length; i += 6) dosMeses.push(...await Promise.all(MESES_DOIS_ANOS.slice(i, i + 6).map((m) => srv.relatorioDeComissoes(E, m))));
    for (const [i, m] of MESES_DOIS_ANOS.entries()) {
      const r = dosMeses[i];
      expect(r.total, m).toBe(c2(r.pessoas.reduce((s, p) => s + p.valor, 0)));
      for (const p of r.pessoas) relatorio.push({ mes: m, usuario_id: p.usuarioId, v: p.valor });
    }
    expect(mapa(relatorio)).toEqual(mapa(fora));
    // O extrato de cada vendedor: o liberado é a soma dos meses; o que falta das vendas vivas fica previsto
    for (const v of ["uVera", "uVitor"]) {
      const { totais } = await srv.extratoDoUsuario(E, `${E}-${v}`, HOJE);
      expect(totais.liberada, v).toBe(c2(fora.filter((l) => l.usuario_id === `${E}-${v}`).reduce((s, l) => s + Number(l.v), 0)));
      const [{ v: vivas }] = await sql(`SELECT sum(c.valor) AS v FROM comissoes c JOIN orcamentos o ON o.id = c.orcamento_id WHERE c.usuario_id = '${E}-${v}' AND o.status <> 'CANCELADO'`);
      expect(c2(totais.prevista + totais.liberada), v).toBe(Number(vivas));
    }
    // A venda cancelada não paga nada
    expect(Number((await sql(`SELECT count(*) AS q FROM comissao_lancamentos l JOIN comissoes c ON c.id = l.comissao_id JOIN orcamentos o ON o.id = c.orcamento_id WHERE l.empresa_id = '${E}' AND o.status = 'CANCELADO'`))[0].q)).toBe(0);
  });

  /* ───────── Custo de pessoal ───────── */

  it("custo de pessoal: cada pessoa em cada mês, com quem entrou, quem saiu, hora extra, bônus e desconto", async () => {
    const { folhaAtual } = await import("@/lib/folha/server");
    for (const m of MESES_DOIS_ANOS) {
      const { de, ate } = mes(m);
      const fora = await sql(`WITH ${custoPessoal(m)} SELECT id, total, round(total / horas_mes, 2) AS hora FROM pessoal WHERE data_admissao <= '${ate}' AND (ativo OR data_demissao >= '${de}')`);
      const tela = (await folhaAtual(E, m)).linhas;
      expect(Object.fromEntries(tela.map((l) => [l.id, [l.custo.total, l.custo.custoHora]]).sort()), m).toEqual(Object.fromEntries(fora.map((l) => [l.id, [Number(l.total), Number(l.hora)]]).sort()));
    }
  });

  /* ───────── Contratos ───────── */

  it("situação dos contratos: recebido, a vencer e vencido de cada um, pelo vencimento", async () => {
    const { situacaoContratosDaEmpresa } = await import("@/lib/financeiro/situacao-contratos-server");
    for (const p of PERIODOS) {
      const fora = await sql(`SELECT c.contrato_id AS id, count(*) AS cobrancas, sum(c.valor_recebido) AS recebido,
          sum(CASE WHEN c.data_vencimento < '2026-12-30' THEN c.valor - c.valor_recebido ELSE 0 END) AS vencido, sum(CASE WHEN c.data_vencimento >= '2026-12-30' THEN c.valor - c.valor_recebido ELSE 0 END) AS vencer
        FROM contas_receber c WHERE c.empresa_id = '${E}' AND c.contrato_id IS NOT NULL AND c.status NOT IN ('CANCELADO', 'PARCELADO') AND c.data_vencimento::date BETWEEN '${p.de}' AND '${p.ate}' GROUP BY 1`);
      const tela = await situacaoContratosDaEmpresa(E, p, HOJE);
      expect(Object.fromEntries(tela.linhas.map((l) => [l.id, [l.cobrancas, l.recebido, l.vencido, l.aVencer]]).sort()), p.de)
        .toEqual(Object.fromEntries(fora.map((l) => [l.id, [Number(l.cobrancas), Number(l.recebido), Number(l.vencido), Number(l.vencer)]]).sort()));
      expect(tela.total.recebido).toBe(c2(fora.reduce((s, l) => s + Number(l.recebido), 0)));
    }
  });

  /* ───────── Orçamentos ───────── */

  it("orçamentos ganhos e perdidos: pela criação (Situação) e pela resposta (Relatórios)", async () => {
    const { situacaoOrcamentosDaEmpresa } = await import("@/lib/financeiro/situacao-orcamentos-server");
    const { painelOrcamentos } = await import("@/lib/relatorios-operacional/orcamentos-server");
    const { contextoRelatorio } = await import("@/lib/relatorios-operacional/contexto");
    const u: any = { id: `${E}-uAdmin`, empresaId: E, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null };
    for (const p of PERIODOS) {
      const etapas = await sql(`SELECT CASE status::text WHEN 'REPROVADO' THEN 'RECUSADO' WHEN 'CONVERTIDA' THEN 'CONVERTIDO' WHEN 'ENVIADO' THEN CASE WHEN validade_em < '2026-12-30' THEN 'EXPIRADO' ELSE 'ENVIADO' END ELSE status::text END AS etapa,
          count(*) AS q, sum(total_geral) AS v FROM orcamentos WHERE empresa_id = '${E}' AND (criado_em - interval '3 hours')::date BETWEEN '${p.de}' AND '${p.ate}' GROUP BY 1`);
      const s = await situacaoOrcamentosDaEmpresa(E, u, p, HOJE);
      expect(Object.fromEntries(s.etapas.map((e) => [e.etapa, [e.quantidade, e.valor]]).sort()), p.de).toEqual(Object.fromEntries(etapas.map((e) => [e.etapa, [Number(e.q), Number(e.v)]]).sort()));
      const de = (nomes: string[], k: "q" | "v") => etapas.filter((e) => nomes.includes(e.etapa)).reduce((t, e) => t + Number(e[k]), 0);
      const fechados = ["APROVADO", "CONVERTIDO", "RECUSADO", "EXPIRADO"], ganhos = ["APROVADO", "CONVERTIDO"];
      expect(s.aprovacao.quantidade).toBe(de(fechados, "q") ? Math.round((de(ganhos, "q") / de(fechados, "q")) * 1000) / 10 : null);
      expect(s.aprovacao.valor).toBe(de(fechados, "v") ? Math.round((de(ganhos, "v") / de(fechados, "v")) * 1000) / 10 : null);

      const [r] = await sql(`WITH o AS (SELECT total_geral AS v, total_servicos AS sv, total_produtos AS pr, status::text AS st,
          CASE WHEN status = 'REPROVADO' THEN (COALESCE(recusado_em, criado_em) - interval '3 hours')::date ELSE COALESCE(data_venda, (COALESCE(assinado_em, criado_em) - interval '3 hours')::date) END AS dia
          FROM orcamentos WHERE empresa_id = '${E}' AND status IN ('APROVADO', 'CONVERTIDA', 'REPROVADO'))
        SELECT count(*) FILTER (WHERE st <> 'REPROVADO') AS aq, COALESCE(sum(v) FILTER (WHERE st <> 'REPROVADO'), 0) AS av, count(*) FILTER (WHERE st = 'REPROVADO') AS rq, COALESCE(sum(v) FILTER (WHERE st = 'REPROVADO'), 0) AS rv,
          COALESCE(sum(sv) FILTER (WHERE st <> 'REPROVADO'), 0) AS sv, COALESCE(sum(pr) FILTER (WHERE st <> 'REPROVADO'), 0) AS pr FROM o WHERE dia BETWEEN '${p.de}' AND '${p.ate}'`);
      const painel = await painelOrcamentos(contextoRelatorio(u, p, HOJE));
      expect([painel.aprovados.quantos, painel.aprovados.valor, painel.recusados.quantos, painel.recusados.valor, painel.servicos.valor, painel.produtos.valor], p.de)
        .toEqual([r.aq, r.av, r.rq, r.rv, r.sv, r.pr].map(Number));
    }
  });

  /* ───────── Veículos ───────── */

  it("veículos: dias de uso e quilômetros de cada um; a soma dos meses é a do ano", async () => {
    const { painelVeiculos } = await import("@/lib/relatorios-operacional/veiculos-server");
    const { contextoRelatorio } = await import("@/lib/relatorios-operacional/contexto");
    const u: any = { id: `${E}-uAdmin`, empresaId: E, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null };
    const doPeriodo = async (p: { de: string; ate: string }) => {
      const fora = await sql(`SELECT v.id,
          (SELECT count(DISTINCT (a.iniciada_em - interval '3 hours')::date) FROM atividades_os a JOIN ordens_servico o ON o.id = a.ordem_servico_id
             WHERE a.veiculo_id = v.id AND a.status <> 'CANCELADA' AND o.status <> 'CANCELADA' AND (a.iniciada_em - interval '3 hours')::date BETWEEN '${p.de}' AND '${p.ate}') AS dias,
          (SELECT max(quilometragem) - COALESCE((SELECT max(x.quilometragem) FROM veiculo_hodometros x WHERE x.veiculo_id = v.id AND x.dia < '${p.de}'), min(quilometragem)) FROM veiculo_hodometros h WHERE h.veiculo_id = v.id AND h.dia BETWEEN '${p.de}' AND '${p.ate}') AS km
        FROM veiculos v WHERE v.empresa_id = '${E}'`);
      const tela = await painelVeiculos(contextoRelatorio(u, p, HOJE));
      expect(Object.fromEntries(tela.veiculos.map((v) => [v.id, [v.dias, v.km]]).sort()), p.de).toEqual(Object.fromEntries(fora.filter((l) => Number(l.dias)).map((l) => [l.id, [Number(l.dias), n(l.km)]]).sort()));
      const com = fora.filter((l) => l.km != null);
      expect(tela.km, p.de).toBe(com.length ? com.reduce((s, l) => s + Number(l.km), 0) : null);
      return tela.km ?? 0;
    };
    for (const p of PERIODOS) await doPeriodo(p);
    let soma = 0;
    for (const m of MESES_DOIS_ANOS.slice(12)) soma += await doPeriodo(mes(m));
    expect(soma).toBe(await doPeriodo(PERIODOS[1]));
  });

  /* ───────── Estoque ───────── */

  it("giro, curva ABC e estoque parado: consumo, saldo, estoque médio e valor de cada produto; a Posição tem o mesmo saldo e custo", async () => {
    const { giroDaEmpresa } = await import("@/lib/estoque/relatorios-estoque-server");
    // O estoque vale pelo custo médio de hoje; o consumo, pelo da hora de cada saída
    const medio = new Map((await sql(`WITH RECURSIVE ${CUSTO_MEDIO} SELECT DISTINCT ON (produto_id) produto_id, round(valor, 4) AS medio FROM medio ORDER BY produto_id, i DESC`)).map((l) => [l.produto_id, Number(l.medio)]));
    for (const p of PERIODOS) {
      const fim = p.ate < "2026-12-30" ? p.ate : "2026-12-30";
      const fora = await sql(`WITH RECURSIVE ${CUSTO_MEDIO}, m AS (SELECT produto_id, (data - interval '3 hours')::date AS dia, tipo::text AS tipo, quantidade AS q FROM movimentacoes_estoque WHERE empresa_id = '${E}')
        SELECT p.id, COALESCE((SELECT sum(q) FROM m WHERE produto_id = p.id AND dia <= '${p.ate}'), 0) AS saldo, COALESCE((SELECT -sum(q) FROM m WHERE produto_id = p.id AND tipo = 'SAIDA' AND dia BETWEEN '${p.de}' AND '${p.ate}'), 0) AS consumo,
          COALESCE((SELECT sum(valor) FROM saidas WHERE produto_id = p.id AND dia BETWEEN '${p.de}' AND '${p.ate}'), 0) AS consumido,
          (SELECT count(*) FROM m WHERE produto_id = p.id AND dia BETWEEN '${p.de}' AND '${p.ate}') AS movs,
          (SELECT round(avg(x.s), 3) FROM (SELECT d, COALESCE((SELECT sum(q) FROM m WHERE produto_id = p.id AND dia <= d), 0) AS s FROM generate_series('${p.de}'::date, '${fim}'::date, interval '1 day') d) x) AS medio
        FROM produtos p WHERE p.empresa_id = '${E}'`);
      const g = await giroDaEmpresa(E, p, HOJE);
      const esperado = Object.fromEntries(fora.filter((l) => Number(l.movs) || Number(l.saldo)).map((l) => [l.id, { saldoFinal: Number(l.saldo), consumo: Number(l.consumo), estoqueMedio: Number(l.medio), valorEstoque: c2(Number(l.saldo) * medio.get(l.id)!), valorConsumo: Number(l.consumo) > 0 ? Math.max(0, Number(l.consumido)) : 0 }]).sort());
      expect(Object.fromEntries(g.linhas.map((l) => [l.produtoId, { saldoFinal: l.saldoFinal, consumo: l.consumo, estoqueMedio: l.estoqueMedio, valorEstoque: l.valorEstoque, valorConsumo: l.valorConsumo }]).sort()), p.de).toEqual(esperado);
      // O parado: sem consumo no período
      expect(g.linhas.filter((l) => l.classe === "sem").map((l) => l.produtoId).sort()).toEqual(Object.entries<{ consumo: number }>(esperado as any).filter(([, l]) => l.consumo <= 0).map(([k]) => k).sort());
    }
    const { listarEstoque } = await import("@/lib/estoque/servidor");
    const { itens } = await (listarEstoque as any)(E, {}, { comCusto: true, abaPadrao: "disponivel", todos: true });
    const hoje = await giroDaEmpresa(E, PERIODOS[1], HOJE);
    const daPosicao = Object.fromEntries(itens.map((i: any) => [i.id ?? i.produtoId, [i.saldo, c2(i.saldo * i.custoMedio)]]).sort());
    expect(Object.fromEntries(hoje.linhas.filter((l) => l.saldoFinal > 0).map((l) => [l.produtoId, [l.saldoFinal, l.valorEstoque]]).sort())).toEqual(daPosicao);
  });

  /* ───────── Exportar ───────── */

  it("a planilha, o CSV e o PDF trazem o total da tela", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: HOJE });
    onTestFinished(() => { vi.useRealTimers(); });
    const { lerPlanilhaAbas } = await import("@/lib/folha/planilha");
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    const { situacaoContratosDaEmpresa } = await import("@/lib/financeiro/situacao-contratos-server");
    const { situacaoOrcamentosDaEmpresa } = await import("@/lib/financeiro/situacao-orcamentos-server");
    const { giroDaEmpresa } = await import("@/lib/estoque/relatorios-estoque-server");
    const ano = { de: "2026-01-01", ate: "2026-12-31" }, u = sessao.atual.user;
    const br = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const casos: { rota: () => Promise<any>; url: string; q: string; numeros: number[] }[] = [];
    for (const visao of ["os", "obra", "contrato", "cliente", "tecnico"]) {
      const m = await margemDaEmpresa(E, { ...ano, visao }, HOJE, undefined, true);
      casos.push({ rota: () => import("@/app/api/financeiro/relatorios/margem/route"), url: "financeiro/relatorios/margem", q: `visao=${visao}`, numeros: [m.total.receita, m.total.custo, m.total.lucro] });
    }
    const ct = await situacaoContratosDaEmpresa(E, ano, HOJE), orc = await situacaoOrcamentosDaEmpresa(E, u, ano, HOJE), giro = await giroDaEmpresa(E, ano, HOJE);
    casos.push({ rota: () => import("@/app/api/financeiro/relatorios/situacao-contratos/route"), url: "financeiro/relatorios/situacao-contratos", q: "", numeros: [ct.total.recebido, ct.total.vencido] });
    casos.push({ rota: () => import("@/app/api/financeiro/relatorios/situacao-orcamentos/route"), url: "financeiro/relatorios/situacao-orcamentos", q: "", numeros: [orc.total.valor] });
    casos.push({ rota: () => import("@/app/api/estoque/relatorios/giro-abc/route"), url: "estoque/relatorios/giro-abc", q: "visao=giro", numeros: [giro.total.valorEstoque] });
    casos.push({ rota: () => import("@/app/api/estoque/relatorios/giro-abc/route"), url: "estoque/relatorios/giro-abc", q: "visao=abc", numeros: [giro.total.valorConsumo] });
    // Os do Operacional: o tempo e as notas de cada colaborador, os orçamentos e os quilômetros
    const operacional = () => import("@/app/api/relatorios/operacional/route");
    const { contextoRelatorio } = await import("@/lib/relatorios-operacional/contexto");
    const ctx = contextoRelatorio(u, ano, HOJE);
    const equipe = await (await import("@/lib/relatorios-operacional/servidor")).painelColaboradores(ctx);
    casos.push({ rota: operacional, url: "relatorios/operacional", q: "aba=colaboradores", numeros: equipe.linhas.map((l) => c2(l.horas)) });
    const vendas = await (await import("@/lib/relatorios-operacional/orcamentos-server")).painelOrcamentos(ctx);
    casos.push({ rota: operacional, url: "relatorios/operacional", q: "aba=orcamentos", numeros: [vendas.aprovados.valor, vendas.recusados.valor, vendas.servicos.valor, vendas.produtos.valor] });
    const frota = await (await import("@/lib/relatorios-operacional/veiculos-server")).painelVeiculos(ctx);
    casos.push({ rota: operacional, url: "relatorios/operacional", q: "aba=veiculos", numeros: [frota.km!, frota.usos] });
    for (const c of casos) {
      const { GET } = await c.rota();
      const pedir = async (formato: string) => {
        const r = await GET(new NextRequest(`http://localhost/api/${c.url}?formato=${formato}&de=${ano.de}&ate=${ano.ate}&${c.q}`));
        expect(r.status, c.url).toBe(200);
        return Buffer.from(await r.arrayBuffer());
      };
      const csv = (await pedir("csv")).toString("utf8").replace(/\./g, ""), planilha = JSON.stringify(lerPlanilhaAbas(await pedir("xlsx"), "x.xlsx").map((a) => a.tabela));
      const pdf = String((await extractText(await getDocumentProxy(new Uint8Array(await pedir("pdf"))), { mergePages: true })).text);
      // Dinheiro com duas casas; hora, quilômetro e contagem como número
      const formas = (v: number) => { const x = Math.abs(v), livre = x.toLocaleString("pt-BR", { maximumFractionDigits: 2 }); return [br(x), br(x).replace(/\./g, ""), livre, livre.replace(/\./g, ""), String(x)]; };
      for (const v of c.numeros) for (const [nome, texto] of [["csv", csv], ["pdf", pdf], ["planilha", planilha]]) {
        expect(formas(v).some((f) => texto.includes(f)), `${c.url} ${c.q} ${nome}: ${v}`).toBe(true);
      }
    }
    // Custo de pessoal e Posição de estoque (sem rota própria: a tabela que a planilha e o PDF usam)
    const { OPERACIONAIS } = await import("@/lib/relatorios/operacionais-server");
    const { folhaAtual } = await import("@/lib/folha/server");
    const pessoal = await OPERACIONAIS["custo-pessoal"].tabela(u, {}, HOJE), folha = (await folhaAtual(E, "2026-12")).linhas;
    expect(pessoal.secoes[0].linhas.at(-1)!.celulas[9]).toBe(c2(folha.reduce((s, l) => s + l.custo.total, 0)));
    const posicao = await OPERACIONAIS["posicao-estoque"].tabela(u, {}, HOJE);
    expect(posicao.secoes[0].linhas.at(-1)!.celulas).toContain(giro.total.valorEstoque);
  });
});
