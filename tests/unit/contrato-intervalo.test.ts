/**
 * "Repetir a cada" livre no contrato (como no Conta Azul): de 1 a 60 meses ou de 1 a 5 anos. Os contratos que já
 * existem (intervaloMeses vazio) cobram exatamente como antes; quem lê a cobrança lê sempre por passoCobranca.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  PASSO_COBRANCA_MAX, competenciasDoContrato, contratoCobraNaCompetencia, equivalenteEmMeses, passoCobranca, repeticaoDoPasso,
  repeticaoParaGravar, rotuloPeriodicidade, textoFrequencia,
} from "@/lib/financeiro/contrato-previsao";
import { intervaloDaRepeticao, maxOcorrencias, repeticaoDoIntervalo } from "@/lib/orcamentos/recorrencia";
import { inicioDoReajuste, primeiraComValorNovo } from "@/lib/contratos/reajuste";
import { valorTotalDaVigencia } from "@/lib/contratos/renovacao";
import { vencimentosPrevistos } from "@/lib/contratos/vencimentos-tela";
import { competenciaDevida } from "@/lib/faturamento/rotina-contratos";
import { lerPeriodicidade } from "@/lib/importacao/entidades";
import { whereContratos } from "@/lib/listas/filtros";
import { contratoSchema, orcamentoSchema } from "@/lib/validations";

const RAIZ = path.resolve(__dirname, "../..");
const dia = (s: string) => new Date(`${s}T00:00:00Z`);
const comps = (passo: number, fim: string | null = "2029-12-31") =>
  competenciasDoContrato(dia("2027-01-10"), fim ? dia(fim) : null, dia("2027-01-10"), passo).map((c) => `${c.ano}-${String(c.mes).padStart(2, "0")}`);

/** O que valia antes do intervalo livre, escrito por extenso */
const DE_ANTES = { SEMANAL: 1, QUINZENAL: 1, MENSAL: 1, BIMESTRAL: 2, TRIMESTRAL: 3, SEMESTRAL: 6, ANUAL: 12 };

describe("os contratos de hoje não mudam de comportamento", () => {
  it.each(Object.entries(DE_ANTES))("%s com o intervalo vazio cobra a cada %i", (periodicidade, passo) => {
    expect(passoCobranca({ periodicidade, intervaloMeses: null })).toBe(passo);
    expect(passoCobranca({ periodicidade })).toBe(passo);
  });
  it("nome, texto e gravação dos intervalos com nome próprio", () => {
    expect(["MENSAL", "BIMESTRAL", "TRIMESTRAL", "SEMESTRAL", "ANUAL"].map((periodicidade) => rotuloPeriodicidade({ periodicidade }))).toEqual(["Mensal", "Bimestral", "Trimestral", "Semestral", "Anual"]);
    expect([1, 2, 3, 6, 12].map(repeticaoDoPasso)).toEqual(["MENSAL", "BIMESTRAL", "TRIMESTRAL", "SEMESTRAL", "ANUAL"].map((periodicidade) => ({ periodicidade, intervaloMeses: null })));
    expect([1, 3, 12].map(textoFrequencia)).toEqual(["por mês", "a cada 3 meses", "por ano"]);
    // Sem fim: as mesmas 13 mensais e 2 anuais de sempre
    expect([comps(1, null).length, comps(12, null).length]).toEqual([13, 2]);
  });
  it("quem manda só a periodicidade não desfaz nem inventa intervalo", () => {
    expect(repeticaoParaGravar({ periodicidade: "MENSAL" })).toEqual({ periodicidade: "MENSAL", intervaloMeses: null });
    const antes = { periodicidade: "TRIMESTRAL", intervaloMeses: 4 };
    expect(repeticaoParaGravar({ periodicidade: "TRIMESTRAL" }, antes)).toEqual(antes);
    expect(repeticaoParaGravar({ periodicidade: "TRIMESTRAL", intervaloMeses: null }, antes)).toEqual({ periodicidade: "TRIMESTRAL", intervaloMeses: null });
    expect(repeticaoParaGravar({ periodicidade: "MENSAL" }, antes)).toEqual({ periodicidade: "MENSAL", intervaloMeses: null });
  });
});

describe("intervalo livre", () => {
  it("todo número de 1 a 60 meses vai e volta; o número e a unidade também", () => {
    for (let n = 1; n <= PASSO_COBRANCA_MAX; n++) {
      expect(passoCobranca(repeticaoDoPasso(n))).toBe(n);
      const r = repeticaoDoIntervalo(n);
      expect(intervaloDaRepeticao(r.quantidade, r.unidade)).toBe(n);
      expect(maxOcorrencias(n)).toBeGreaterThanOrEqual(2);
    }
    expect([intervaloDaRepeticao(0, "MES"), intervaloDaRepeticao(61, "MES"), intervaloDaRepeticao(6, "ANO"), intervaloDaRepeticao(1.5, "MES")]).toEqual([null, null, null, null]);
    expect([4, 18, 24, 60].map((n) => rotuloPeriodicidade(repeticaoDoPasso(n)))).toEqual(["A cada 4 meses", "A cada 18 meses", "A cada 2 anos", "A cada 5 anos"]);
  });
  it("previsão: 4 meses, 18 meses e 2 anos; sem término, sempre há a próxima", () => {
    expect(comps(4, "2027-12-31")).toEqual(["2027-01", "2027-05", "2027-09"]);
    expect(comps(18)).toEqual(["2027-01", "2028-07"]);
    expect(comps(24)).toEqual(["2027-01", "2029-01"]);
    for (const n of [4, 18, 24, 60]) expect(comps(n, null).length, String(n)).toBeGreaterThanOrEqual(2);
    expect([1, 5, 6].map((mes) => contratoCobraNaCompetencia(dia("2027-01-10"), null, 2028, mes, 4))).toEqual([true, true, false]);
  });
  it("faturamento automático, vencimentos da tela, valor total e equivalente por mês", () => {
    const c = { dataInicio: dia("2027-01-01"), dataFim: null, periodicidade: "TRIMESTRAL", intervaloMeses: 4, diaFaturamento: 1, diaFixoMes: null, diaVencimento: null };
    expect(competenciaDevida(c, { ano: 2027, mes: 4, dia: 10 })).toBeNull(); // trimestral cobraria
    expect(competenciaDevida(c, { ano: 2027, mes: 5, dia: 10 })).toEqual({ ano: 2027, mes: 5 });
    const v = vencimentosPrevistos({ inicio: "2027-01-01", fim: "2030-12-31", periodicidade: "ANUAL", intervaloMeses: 18, diaVencimento: 10 }, { hoje: "2027-01-01", quantidade: 3 });
    expect(v.map((d) => d.slice(0, 7))).toEqual(["2027-01", "2028-07", "2030-01"]);
    expect(valorTotalDaVigencia(1000, "2027-01-01", "2027-12-31", { periodicidade: "TRIMESTRAL", intervaloMeses: 4 })).toBe(3000);
    expect(equivalenteEmMeses([{ periodicidade: "ANUAL", intervaloMeses: 24, _sum: { valorMensal: 2400 } }], 1)).toBe(100);
  });
  it("reajuste: a 1ª cobrança com o valor novo respeita o intervalo, mesmo de 5 em 5 anos", () => {
    const base = { status: "ATIVO", dataInicio: dia("2027-01-01"), valorMensal: 1000, reajusteAtivo: true, periodicidade: "TRIMESTRAL", intervaloMeses: 4 } as any;
    expect(primeiraComValorNovo(base, { ano: 2027, mes: 6 })).toEqual({ ano: 2027, mes: 9 });
    expect(primeiraComValorNovo({ ...base, periodicidade: "ANUAL", intervaloMeses: 60 }, { ano: 2027, mes: 2 })).toEqual({ ano: 2032, mes: 1 });
    expect(inicioDoReajuste({ ...base, nfseReferencia: "ANTERIOR" }, { ano: 2028, mes: 1 })).toEqual({ ano: 2028, mes: 5 });
  });
  it("planilha: o nome próprio ou o número com a unidade", () => {
    const lido = (t: string) => lerPeriodicidade(t).valor;
    expect(lido("Trimestral")).toEqual({ periodicidade: "TRIMESTRAL", intervaloMeses: null });
    for (const t of ["A cada 4 meses", "a cada 4 meses", "4 meses"]) expect(lido(t), t).toEqual({ periodicidade: "TRIMESTRAL", intervaloMeses: 4 });
    expect(lido("a cada 2 anos")).toEqual({ periodicidade: "ANUAL", intervaloMeses: 24 });
    expect(lido("a cada 1 mês")).toEqual({ periodicidade: "MENSAL", intervaloMeses: null });
    expect(lido("1 ano")).toEqual({ periodicidade: "ANUAL", intervaloMeses: null });
    // O que o Frivo exporta volta igual
    for (let n = 1; n <= PASSO_COBRANCA_MAX; n++) expect(lido(rotuloPeriodicidade(repeticaoDoPasso(n))), String(n)).toEqual(repeticaoDoPasso(n));
    expect(lerPeriodicidade("a cada 61 meses").erro).toBe("periodicidade: de 1 a 60 meses ou de 1 a 5 anos.");
    expect(lerPeriodicidade("de vez em quando").erro).toContain("a cada 4 meses");
    expect(lerPeriodicidade("")).toEqual({});
  });
  it("filtro Frequência: o de nome próprio não traz o intervalo livre, que fica em Outro intervalo", () => {
    expect(whereContratos("e1", { frequencia: "TRIMESTRAL" }, new Date())).toMatchObject({ periodicidade: "TRIMESTRAL", intervaloMeses: null });
    expect(whereContratos("e1", { frequencia: "OUTRA" }, new Date())).toMatchObject({ intervaloMeses: { not: null } });
    expect(whereContratos("e1", { frequencia: "OUTRA" }, new Date())).not.toHaveProperty("periodicidade");
  });
  it("validação: de 1 a 60, inteiro; vazio limpa e ausente não mexe", () => {
    const campo = (s: any, k: string) => s.shape?.[k] ?? s._def.schema?.shape?.[k] ?? s._def.schema?._def.schema?.shape?.[k];
    for (const c of [campo(contratoSchema, "intervaloMeses"), campo(orcamentoSchema, "intervaloContrato")]) {
      expect([4, "18", "", null, undefined].map((v) => c.parse(v))).toEqual([4, 18, null, null, undefined]);
      expect([0, 61, 1.5, "x"].map((v) => c.safeParse(v).success)).toEqual([false, false, false, false]);
    }
  });
});

describe("ninguém lê a periodicidade sem o intervalo", () => {
  const arquivos = (d: string): string[] => readdirSync(path.join(RAIZ, d), { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? arquivos(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${d}/${e.name}`] : []));
  const fontes = ["lib", "app", "components"].flatMap(arquivos).map((f) => [f, readFileSync(path.join(RAIZ, f), "utf8")] as const);
  // A emissão do boleto do Inter está no ar e não muda sem decisão do Edione. Até lá, só estas duas leituras ficam sem o
  // intervalo; quando ganharem a coluna, saem desta lista
  const BOLETO_PENDENTE = ["lib/financeiro/boleto-pedido-server.ts", "lib/financeiro/boleto-server.ts"];
  it("todo select de periodicidade leva o intervaloMeses, e passoCobranca recebe o contrato", () => {
    const erros = fontes.flatMap(([f, s]) => s.split("\n").flatMap((l, i) => (
      (/\bperiodicidade: true\b/.test(l) && !/\bintervaloMeses: true\b/.test(l)) || /passoCobranca\([^()]*\.periodicidade\)/.test(l) || /by: \["periodicidade"\]/.test(l) ? [`${f}:${i + 1}`] : []
    )));
    const doBoleto = (e: string) => BOLETO_PENDENTE.includes(e.split(":")[0]);
    expect(erros.filter((e) => !doBoleto(e))).toEqual([]);
    expect(erros.filter(doBoleto).map((e) => e.split(":")[0]).sort()).toEqual(BOLETO_PENDENTE);
  });
});
