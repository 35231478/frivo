/**
 * Caçada de horário e data (22/12/2026): a virada de 31/12/2026 às 23h50 até 02/01/2027 em Brasília, com o servidor em
 * UTC (já é o ano seguinte às 21h) e o aparelho em qualquer fuso (Manaus, UTC−4; Rio Branco, UTC−5).
 * Os casos rodam o código de verdade em processos com TZ diferente: o resultado tem de ser o mesmo nos quatro.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { deLocalBR, ehDiaCivil, instanteBR, paraLocalBR, chaveDiaCivil } from "@/lib/fuso";
import { formatarData, formatarDataHora, formatarInstante } from "@/lib/utils";
import { posicaoNoCalendario } from "@/lib/calendario/grid";
import { quandoBR } from "@/lib/push/tipos";
import { dataDos } from "@/lib/zip";
import { fraseRascunho } from "@/lib/nfse/rascunho";
import { dentroDoPeriodo } from "@/lib/formularios/filtros";
import { vencimentoDoFechamento } from "@/lib/desempenho/fechamento-server";
import { competenciasDoContrato, contratoCobraNaCompetencia, vencimentoDaCompetencia, ajustarFimDeSemana as fimDeSemanaConta } from "@/lib/financeiro/contrato-previsao";
import { somarDiasNoDia, somarMesesNoDia, vencimentoDaOcorrenciaN } from "@/lib/financeiro/recorrencia";
import { diaBaseDaRegra, proximaDepoisDe, somarPeriodo } from "@/lib/compras/recorrencia";
import { lerPeriodo } from "@/lib/periodo";

const FUSOS = ["UTC", "America/Sao_Paulo", "America/Manaus", "America/Rio_Branco"] as const;
const TZ_ORIGINAL = process.env.TZ;
afterEach(() => { if (TZ_ORIGINAL === undefined) delete process.env.TZ; else process.env.TZ = TZ_ORIGINAL; vi.useRealTimers(); });
/** Roda `f` com o relógio local do processo em cada fuso (o Node relê o TZ quando ele muda) */
const emCadaFuso = (f: (tz: string) => void) => { for (const tz of FUSOS) { process.env.TZ = tz; f(tz); } };
const Z = (iso: string) => new Date(iso);
const dia = (d: Date) => d.toISOString().slice(0, 10);

describe("a visita das 21h em ponto (a meia-noite UTC não é um dia sem hora)", () => {
  it("31/12 às 21:00 continua 31/12 às 21:00 na tela, no calendário, no aviso e no campo", () => emCadaFuso((tz) => {
    const d = deLocalBR("2026-12-31T21:00")!;
    expect(ehDiaCivil(d), tz).toBe(false);
    expect(chaveDiaCivil(d), tz).toBe("2026-12-31");
    expect(paraLocalBR(d), tz).toBe("2026-12-31T21:00");
    expect(formatarData(d), tz).toBe("31/12/2026");
    expect(formatarDataHora(d), tz).toBe("31/12/2026 às 21:00");
    expect(posicaoNoCalendario(d, false), tz).toEqual({ chave: "2026-12-31", hora: "21:00" });
    expect(quandoBR(d), tz).toContain("31/12 às 21:00");
    expect(chaveDiaCivil(instanteBR(2026, 11, 31, 21, 0)), tz).toBe("2026-12-31");
  }));

  it("a visita gravada antes da correção (meia-noite UTC exata) também aparece no dia e na hora dela", () => emCadaFuso((tz) => {
    expect(formatarInstante(Z("2027-01-01T00:00:00.000Z"), "dd/MM/yyyy 'às' HH:mm"), tz).toBe("31/12/2026 às 21:00");
    expect(formatarInstante(null), tz).toBe("—");
  }));

  it("as outras horas não mudam e o dia sem hora continua dia sem hora", () => {
    expect(deLocalBR("2026-12-31T20:59")!.toISOString()).toBe("2026-12-31T23:59:00.000Z");
    expect(deLocalBR("2026-12-31T21:01")!.toISOString()).toBe("2027-01-01T00:01:00.000Z");
    expect(formatarData("2027-01-01T00:00:00.000Z")).toBe("01/01/2027");
  });
});

describe("31/12 às 23h50 em Brasília (em UTC já é 01/01)", () => {
  const NOITE = Z("2027-01-01T02:50:00Z"), DEPOIS = Z("2027-01-01T03:10:00Z");

  it("o fechamento atrasado de comissões vence em 31/12, não no ano seguinte", () => {
    expect(dia(vencimentoDoFechamento("2026-11", NOITE))).toBe("2026-12-31");
    expect(dia(vencimentoDoFechamento("2026-11", DEPOIS))).toBe("2027-01-01");
  });

  it("os arquivos do ZIP saem com a data e a hora de Brasília", () => emCadaFuso((tz) => {
    const { dia: d, hora: h } = dataDos(NOITE);
    expect([1980 + (d >> 9), (d >> 5) & 15, d & 31, h >> 11, (h >> 5) & 63], tz).toEqual([2026, 12, 31, 23, 50]);
  }));

  it("o rascunho da nota mostra a hora de Brasília em qualquer aparelho", () => emCadaFuso((tz) => {
    expect(fraseRascunho({ atualizadoEm: NOITE.toISOString(), por: "Ana Lima" }, NOITE), tz).toBe("Rascunho salvo em 31/12 às 23:50 por Ana");
    expect(fraseRascunho({ atualizadoEm: NOITE.toISOString(), por: null }, DEPOIS), tz).toBe("Rascunho salvo em 31/12/2026 às 23:50");
  }));

  it("o filtro por data dos formulários vira à meia-noite de Brasília", () => emCadaFuso((tz) => {
    const criado = "2027-01-01T01:00:00Z"; // 31/12 às 22h
    expect(dentroDoPeriodo(criado, "hoje", NOITE), tz).toBe(true);
    expect(dentroDoPeriodo(criado, "hoje", DEPOIS), tz).toBe(false);
    expect(dentroDoPeriodo(criado, "ano", DEPOIS), tz).toBe(false);
    expect(dentroDoPeriodo(criado, "7d", DEPOIS), tz).toBe(true);
  }));

  it("'Este mês' é dezembro até a meia-noite e janeiro depois", () => {
    expect(lerPeriodo({}, NOITE, { padrao: "mes" }).mes).toBe("2026-12");
    expect(lerPeriodo({}, DEPOIS, { padrao: "mes" }).mes).toBe("2027-01");
  });
});

describe("contrato e contas recorrentes: o mesmo dia em qualquer fuso", () => {
  const inicio = Z("2027-01-01T00:00:00Z"), fim = Z("2027-12-31T00:00:00Z");
  it("o contrato de 01/01 a 31/12/2027 cobra de janeiro a dezembro de 2027", () => emCadaFuso((tz) => {
    const c = competenciasDoContrato(inicio, fim);
    expect([c.length, c[0], c[11]], tz).toEqual([12, { ano: 2027, mes: 1 }, { ano: 2027, mes: 12 }]);
    expect(contratoCobraNaCompetencia(inicio, fim, 2026, 12), tz).toBe(false);
    expect(contratoCobraNaCompetencia(inicio, fim, 2027, 1), tz).toBe(true);
  }));

  it("vencimento no dia 31: último dia do mês curto e volta ao 31; feriado e fim de semana", () => emCadaFuso((tz) => {
    const base = { diaFaturamento: null, diaFixoMes: 31, diaVencimento: null, tipoVencimento: "DIA_FIXO_MES", diasAposVencimento: null };
    const v = (ano: number, mes: number, ajuste: string) => dia(vencimentoDaCompetencia({ ...base, ajusteFinsDeSemana: ajuste }, ano, mes));
    expect([v(2027, 2, "MANTER"), v(2027, 3, "MANTER"), v(2027, 4, "MANTER"), v(2028, 2, "MANTER")], tz).toEqual(["2027-02-28", "2027-03-31", "2027-04-30", "2028-02-29"]);
    // 28/02/2027 é domingo
    expect([v(2027, 2, "ADIANTAR"), v(2027, 2, "POSTERGAR")], tz).toEqual(["2027-02-26", "2027-03-01"]);
    // 01/01/2027 é feriado, na sexta: adianta para 31/12/2026 ou posterga para segunda, 04/01
    const dia1 = (ajuste: string) => dia(vencimentoDaCompetencia({ ...base, diaFixoMes: 1, ajusteFinsDeSemana: ajuste }, 2027, 1));
    expect([dia1("ADIANTAR"), dia1("POSTERGAR"), dia1("MANTER")], tz).toEqual(["2026-12-31", "2027-01-04", "2027-01-01"]);
    expect(dia(fimDeSemanaConta(Z("2027-01-02T00:00:00Z"), "POSTERGAR")), tz).toBe("2027-01-04");
  }));

  it("a 1ª cobrança usa a data escolhida no contrato", () => emCadaFuso((tz) => {
    const c = { diaFaturamento: 5, diaFixoMes: null, diaVencimento: null, tipoVencimento: null, diasAposVencimento: 0, ajusteFinsDeSemana: null, dataInicio: inicio, primeiroVencimento: Z("2027-01-20T00:00:00Z") };
    expect(dia(vencimentoDaCompetencia(c, 2027, 1)), tz).toBe("2027-01-20");
    expect(dia(vencimentoDaCompetencia(c, 2027, 2)), tz).toBe("2027-02-05");
  }));

  it("a conta recorrente do dia 31 e a semanal que atravessa o ano", () => emCadaFuso((tz) => {
    expect([somarMesesNoDia("2026-12-31", 2), somarMesesNoDia("2026-12-31", 3), somarDiasNoDia("2026-12-31", 1)], tz).toEqual(["2027-02-28", "2027-03-31", "2027-01-01"]);
    const r = { unidade: "MES" as const, passo: 1, diaVencimento: 31, ajusteDiaNaoUtil: "MANTER" as const, primeiroVencimento: "2026-12-31" };
    expect([1, 2, 3, 4].map((n) => vencimentoDaOcorrenciaN(r as never, n)), tz).toEqual(["2026-12-31", "2027-01-31", "2027-02-28", "2027-03-31"]);
  }));
});

describe("pedido de compra recorrente no dia 31", () => {
  it("passa pelos meses curtos, uma rodada por mês, e volta ao dia 31", () => {
    let proxima = "2026-12-31";
    const base = diaBaseDaRegra(proxima, null);
    const datas: string[] = [];
    for (let i = 0; i < 5; i++) { proxima = proximaDepoisDe(proxima, proxima, "MENSAL", 1, base); datas.push(proxima); }
    expect(datas).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
  });
  it("sem o dia guardado, vale o dia da próxima data; semana e quinzena não usam o dia", () => {
    expect(somarPeriodo("2027-02-28", "MENSAL")).toBe("2027-03-28");
    expect(somarPeriodo("2027-02-28", "MENSAL", 1, 31)).toBe("2027-03-31");
    expect(somarPeriodo("2026-12-28", "SEMANAL", 1, 31)).toBe("2027-01-04");
    expect(diaBaseDaRegra("2027-02-28", 31)).toBe(31);
    // a pessoa trocou a data: o dia guardado que não combina mais sai
    expect(diaBaseDaRegra("2027-03-15", 31)).toBe(15);
  });
});
