import { describe, expect, it } from "vitest";
import {
  MESES_DO_RELATORIO, mesDoContratoValido, mesesDoContrato, mesPadraoDoRelatorio, montarRelatorioMensal, nomeArquivoRelatorioMensal, textoDaPreventiva, tituloDoMes,
  type DadosRelatorioMensal,
} from "@/lib/contratos/relatorio-mensal";
import {
  conformidadeDoEquipamento, mesDaCompetencia, motivoParaOCliente, prazoDaCompetencia, resumoDoPmoc, situacaoDaPreventiva,
  textoDaConformidade, type PreventivaParaConformidade,
} from "@/lib/portal/conformidade";

const HOJE = "2026-12-05";
const prev = (p: Partial<PreventivaParaConformidade>): PreventivaParaConformidade => ({
  periodo: "2026-11", dia: "2026-11-10", feita: false, feitaEm: null, os: "ABERTA", motivoCliente: null, ...p,
});

describe("Portal rodada 3 (PR 3): a preventiva é devida no mês de competência", () => {
  it("o prazo é o fim do mês, mais a tolerância da empresa", () => {
    expect(prazoDaCompetencia("2026-11")).toBe("2026-11-30");
    expect(prazoDaCompetencia("2027-02")).toBe("2027-02-28");
    expect(prazoDaCompetencia("2026-12", 0)).toBe("2026-12-31");
    expect(prazoDaCompetencia("2026-11", 10)).toBe("2026-12-10");
  });

  it("feita no mês: em dia; feita depois: fora; o mês corrente ainda está no prazo, mesmo com o dia sugerido passado", () => {
    expect(situacaoDaPreventiva(prev({ feita: true, feitaEm: "2026-11-28" }), HOJE)).toBe("FEITA");
    expect(situacaoDaPreventiva(prev({ feita: true, feitaEm: "2026-12-02" }), HOJE)).toBe("FEITA_FORA");
    expect(situacaoDaPreventiva(prev({ feita: true, feitaEm: "2026-12-02" }), HOJE, 5)).toBe("FEITA");
    expect(situacaoDaPreventiva(prev({ periodo: "2026-12", dia: "2026-11-28" }), HOJE)).toBe("PREVISTA");
  });

  it("fora do prazo: com data que ainda vem, reagendada; sem data, a agendar; a tolerância segura o mês anterior", () => {
    expect(situacaoDaPreventiva(prev({ dia: "2026-12-12" }), HOJE)).toBe("REAGENDADA");
    expect(situacaoDaPreventiva(prev({ dia: "2026-11-10" }), HOJE)).toBe("A_AGENDAR");
    expect(situacaoDaPreventiva(prev({ os: null }), HOJE)).toBe("A_AGENDAR");
    expect(situacaoDaPreventiva(prev({ os: "CANCELADA" }), HOJE)).toBe("A_AGENDAR");
    expect(situacaoDaPreventiva(prev({ dia: "2026-11-10" }), HOJE, 10)).toBe("PREVISTA");
    // cancelada antes de vencer não conta
    expect(situacaoDaPreventiva(prev({ periodo: "2026-12", os: "CANCELADA" }), HOJE)).toBe("CANCELADA");
  });
});

describe("a conformidade do equipamento", () => {
  it("em dia, com a próxima preventiva de hoje em diante", () => {
    const c = conformidadeDoEquipamento([
      prev({ feita: true, feitaEm: "2026-11-10" }),
      prev({ periodo: "2026-12", dia: "2026-12-14" }),
      prev({ periodo: "2027-01", dia: "2027-01-11", os: null }),
    ], HOJE);
    expect(c).toEqual({ estado: "EM_DIA", competencia: null, reagendadaPara: null, motivo: null, proxima: "2026-12-14" });
  });

  it("novembro reagendado para 12/12: o texto diz isso, sem a palavra atrasada", () => {
    const c = conformidadeDoEquipamento([prev({ dia: "2026-12-12" }), prev({ periodo: "2026-12", dia: "2026-12-20" })], HOJE);
    expect(c).toMatchObject({ estado: "REAGENDADA", competencia: "2026-11", reagendadaPara: "2026-12-12", proxima: "2026-12-12" });
    expect(textoDaConformidade(c, HOJE)).toEqual({ principal: "Preventiva de novembro, reagendada para 12/12", apoio: null });
  });

  it("sem data: 'A agendar', com a competência na linha de apoio; com o motivo do cliente", () => {
    const c = conformidadeDoEquipamento([prev({ motivoCliente: "ACESSO_NEGADO" })], HOJE);
    expect(c).toMatchObject({ estado: "A_AGENDAR", competencia: "2026-11", reagendadaPara: null, motivo: "Aguardando liberação do local", proxima: null });
    expect(textoDaConformidade(c, HOJE)).toEqual({ principal: "A agendar", apoio: "Preventiva de novembro" });
  });

  it("a mais antiga fora do prazo é a que aparece; a coberta por uma preventiva feita depois deixa de pesar", () => {
    const duas = [prev({ periodo: "2026-10", dia: "2026-10-10", os: "CANCELADA" }), prev({ dia: "2026-12-12" })];
    expect(conformidadeDoEquipamento(duas, HOJE).competencia).toBe("2026-10");
    const coberta = [prev({ periodo: "2026-10", dia: "2026-10-10", os: "CANCELADA" }), prev({ feita: true, feitaEm: "2026-11-20" })];
    expect(conformidadeDoEquipamento(coberta, HOJE).estado).toBe("EM_DIA");
    // no mesmo mês, um item feito não cobre o outro
    const mesmoMes = [prev({ feita: true, feitaEm: "2026-11-10" }), prev({ dia: "2026-11-10" })];
    expect(conformidadeDoEquipamento(mesmoMes, HOJE).estado).toBe("A_AGENDAR");
  });

  it("os textos: o ano só quando não é o de hoje; motivo do cliente só pelo código", () => {
    expect(mesDaCompetencia("2026-11", HOJE)).toBe("novembro");
    expect(mesDaCompetencia("2025-11", HOJE)).toBe("novembro de 2025");
    expect(motivoParaOCliente("CLIENTE_AUSENTE")).toBe("Aguardando responsável no local");
    expect(motivoParaOCliente("OUTRO")).toBe("Aguardando o cliente");
    expect(motivoParaOCliente(null)).toBeNull();
    for (const t of [textoDaConformidade({ estado: "A_AGENDAR", competencia: "2026-11", reagendadaPara: null }, HOJE), textoDaConformidade({ estado: "REAGENDADA", competencia: "2026-11", reagendadaPara: "2026-12-12" }, HOJE)]) {
      expect(`${t.principal} ${t.apoio ?? ""}`).not.toMatch(/[·—–]|atrasad/i);
    }
  });

  it("o resumo: em dia de quantos estão no PMOC, e a próxima preventiva", () => {
    const r = resumoDoPmoc([
      { pmoc: { estado: "EM_DIA", proxima: "2026-12-14" } },
      { pmoc: { estado: "A_AGENDAR", proxima: null } },
      { pmoc: { estado: "REAGENDADA", proxima: "2026-12-12" } },
      { pmoc: null },
    ]);
    expect(r).toEqual({ emDia: 1, total: 3, proxima: "2026-12-12" });
    expect(resumoDoPmoc([{ pmoc: null }])).toEqual({ emDia: 0, total: 0, proxima: null });
  });
});

describe("o relatório mensal do contrato (regra pura)", () => {
  it("os meses: do início do contrato até hoje (ou o fim), o mais novo primeiro, no máximo 24", () => {
    expect(mesesDoContrato({ inicio: "2026-09-15", fim: null }, HOJE)).toEqual(["2026-12", "2026-11", "2026-10", "2026-09"]);
    expect(mesesDoContrato({ inicio: "2025-11-01", fim: "2026-02-28" }, HOJE)).toEqual(["2026-02", "2026-01", "2025-12", "2025-11"]);
    expect(mesesDoContrato({ inicio: "2020-01-01", fim: null }, HOJE)).toHaveLength(MESES_DO_RELATORIO);
    expect(mesesDoContrato({ inicio: "2027-01-01", fim: null }, HOJE)).toEqual([]);
    expect(mesDoContratoValido("2026-10", { inicio: "2026-09-15", fim: null }, HOJE)).toBe(true);
    expect(mesDoContratoValido("2027-01", { inicio: "2026-09-15", fim: null }, HOJE)).toBe(false);
    expect(mesDoContratoValido(undefined, { inicio: "2026-09-15", fim: null }, HOJE)).toBe(false);
    expect(tituloDoMes("2026-03")).toBe("Março de 2026");
    // já vem escolhido o último mês fechado; o corrente só quando é o único
    expect(mesPadraoDoRelatorio(["2026-12", "2026-11", "2026-10"], HOJE)).toBe("2026-11");
    expect(mesPadraoDoRelatorio(["2026-12"], HOJE)).toBe("2026-12");
    expect(mesPadraoDoRelatorio(["2026-02", "2026-01"], HOJE)).toBe("2026-02");
    expect(nomeArquivoRelatorioMensal("CT/38", "2026-11")).toBe("Contrato CT 38 - relatorio 2026-11.pdf");
  });

  it("o texto de cada preventiva no papel: rótulo e data; o motivo do cliente embaixo", () => {
    expect(textoDaPreventiva(prev({ feita: true, feitaEm: "2026-11-15" }), "FEITA", HOJE)).toBe("Feita em 15/11");
    expect(textoDaPreventiva(prev({ feita: true, feitaEm: "2026-12-02" }), "FEITA_FORA", HOJE)).toBe("Feita em 02/12, fora do mês");
    expect(textoDaPreventiva(prev({ periodo: "2026-12", dia: "2026-12-14" }), "PREVISTA", HOJE)).toBe("Prevista para 14/12");
    expect(textoDaPreventiva(prev({ dia: "2026-12-12", motivoCliente: "CLIENTE_AUSENTE" }), "REAGENDADA", HOJE)).toBe("Reagendada para 12/12\nAguardando responsável no local");
    expect(textoDaPreventiva(prev({}), "A_AGENDAR", HOJE)).toBe("A agendar");
  });

  it("sem PMOC ligado e sem chamado: rótulos no lugar dos números, nunca o traço; a tolerância vai na legenda", () => {
    const base: DadosRelatorioMensal = {
      empresa: { nome: "Clima Fictício", documento: "" }, cliente: { nome: "Clínica", documento: "" },
      contrato: { numero: "CT-1", inicio: "2026-01-01", fim: null }, mes: "2026-11", hoje: HOJE, geradoEm: "05/12/2026 12:00",
      toleranciaDias: 0, planos: [], preventivas: [], chamados: [], prazos: null,
    };
    const r = montarRelatorioMensal(base);
    expect(r.numeros).toEqual({ pmocEmDia: "Sem PMOC", preventivasFeitas: "Nenhuma", chamadosNoPrazo: "Sem chamados", proximaPreventiva: "Sem PMOC" });
    expect(JSON.stringify(r)).not.toMatch(/medição/i);
    // com chamado e nenhum prazo medido
    const chamado = { numero: "CHM-1", abertura: "2026-11-03", servico: "Corretiva", situacao: "Concluída", conclusao: "2026-11-04" };
    expect(montarRelatorioMensal({ ...base, chamados: [chamado], prazos: { percentual: "—", medidos: "" } }).numeros.chamadosNoPrazo).toBe("Sem prazo definido");
    expect(montarRelatorioMensal({ ...base, chamados: [chamado], prazos: { percentual: "100%", medidos: "1 de 1" } }).numeros.chamadosNoPrazo).toBe("100%");
    // sem ART: nem responsável técnico nem ART na identificação
    expect(r.identificacao.map((c) => c.rotulo)).not.toContain("ART");
    expect(r.identificacao.map((c) => c.rotulo)).not.toContain("Responsável técnico");
    expect(r.semPmoc).toBe(true);
    expect(JSON.stringify(r)).not.toMatch(/[—–]/);
    expect(r.legenda[0].valor).toContain("30/11/2026");
    expect(montarRelatorioMensal({ ...base, toleranciaDias: 5 }).legenda[0].valor).toContain("mais 5 dias (05/12/2026");
  });

  it("a rede de lojas: o contrato inteiro abre com uma linha por local; o relatório de um local só traz o CNPJ dele e nenhum resumo", () => {
    const p = (localId: string, equipamentoId: string, extra = {}) => ({ ...prev(extra), equipamentoId, equipamento: equipamentoId, localId, local: localId, servico: "Preventiva", osNumero: null });
    const chamado = (localId: string, conclusao: string | null) => ({ numero: `CHM-${localId}`, abertura: "2026-11-03", servico: "Corretiva", situacao: "x", conclusao, localId, local: `Loja ${localId}` });
    const base: DadosRelatorioMensal = {
      empresa: { nome: "Clima Fictício", documento: "" }, cliente: { nome: "Rede", documento: "" },
      contrato: { numero: "CT-1", inicio: "2026-01-01", fim: null }, mes: "2026-11", hoje: HOJE, geradoEm: "05/12/2026 12:00", toleranciaDias: 0,
      planos: Array.from({ length: 6 }, (_, i) => `Plano ${i}`), prazos: null,
      locais: [{ id: "l10", nome: "Loja 10" }, { id: "l2", nome: "Loja 2" }, { id: "l3", nome: "Loja 3" }],
      preventivas: [p("l2", "a", { feita: true, feitaEm: "2026-11-10" }), p("l2", "b"), p("l10", "c", { dia: "2026-12-12" })],
      chamados: [chamado("l2", "2026-11-04"), chamado("l2", null)],
    };
    const r = montarRelatorioMensal(base);
    expect(r.resumoPorLocal).toEqual([
      { local: "Loja 2", pmocEmDia: "1 de 2", preventivasFeitas: "1 de 2", chamados: "1 de 2 concluídos", proximaPreventiva: "A agendar" },
      { local: "Loja 3", pmocEmDia: "Sem PMOC", preventivasFeitas: "Nenhuma", chamados: "Nenhum", proximaPreventiva: "Sem PMOC" },
      { local: "Loja 10", pmocEmDia: "0 de 1", preventivasFeitas: "0 de 1", chamados: "Nenhum", proximaPreventiva: "12/12/2026" },
    ]);
    expect(r.numeros).toMatchObject({ pmocEmDia: "1 de 3", preventivasFeitas: "1 de 3" });
    expect(r.chamados[0].servico).toBe("Corretiva\nLoja l2");
    // 6 planos (um por loja) não viram 6 linhas na identificação
    expect(r.identificacao.find((c) => c.rotulo.startsWith("Plano"))!.valor).toBe("6 planos");
    const loja = montarRelatorioMensal({ ...base, local: { nome: "Loja 2", documento: "99.888.777/0002-00" }, planos: ["Plano 1"], preventivas: base.preventivas.slice(0, 2) });
    expect(loja.resumoPorLocal).toEqual([]);
    expect(loja.identificacao.find((c) => c.rotulo === "Local")!.valor).toBe("Loja 2\n99.888.777/0002-00");
    expect(loja.chamados[0].servico).toBe("Corretiva");
    expect(loja.nomeArquivo).toBe("Contrato CT-1 - Loja 2 - relatorio 2026-11.pdf");
    // o chamado sem local do contrato fica à vista, para a soma fechar
    expect(montarRelatorioMensal({ ...base, chamados: [{ ...chamado("l2", null), localId: null }] }).resumoPorLocal.at(-1)).toEqual({ local: "Outros locais", pmocEmDia: "Sem PMOC", preventivasFeitas: "Nenhuma", chamados: "0 de 1 concluídos", proximaPreventiva: "Sem PMOC" });
    // um local só: como era
    expect(montarRelatorioMensal({ ...base, locais: base.locais!.slice(0, 1) }).resumoPorLocal).toEqual([]);
    expect(nomeArquivoRelatorioMensal("CT-1", "2026-11")).toBe("Contrato CT-1 - relatorio 2026-11.pdf");
  });

  it("com ART ligada: o responsável técnico (nome e registro) e a ART (número e validade) na identificação", () => {
    const base: DadosRelatorioMensal = {
      empresa: { nome: "Clima Fictício", documento: "" }, cliente: { nome: "Clínica", documento: "" },
      contrato: { numero: "CT-1", inicio: "2026-01-01", fim: null }, mes: "2026-11", hoje: HOJE, geradoEm: "05/12/2026 12:00",
      toleranciaDias: 0, planos: ["PMOC 2026"], preventivas: [], chamados: [], prazos: null,
      art: { numero: "ART-77", rtNome: "Paula Rezende", rtRegistro: "CREA GO-0000123/D", termino: "2027-02-06" },
    };
    const campos = Object.fromEntries(montarRelatorioMensal(base).identificacao.map((c) => [c.rotulo, c.valor]));
    expect(campos["Responsável técnico"]).toBe("Paula Rezende\nCREA GO-0000123/D");
    expect(campos.ART).toBe("ART-77\nValidade 06/02/2027");
    // ART sem RT e sem término: só o número
    const so = Object.fromEntries(montarRelatorioMensal({ ...base, art: { numero: "ART-77", rtNome: null, rtRegistro: null, termino: null } }).identificacao.map((c) => [c.rotulo, c.valor]));
    expect(so.ART).toBe("ART-77");
    expect(so["Responsável técnico"]).toBeUndefined();
  });
});
