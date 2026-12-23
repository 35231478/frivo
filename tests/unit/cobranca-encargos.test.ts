/**
 * Cobrança C1 — Configurar cobranças (Edione, 21/12): a multa e os juros padrão de cada meio numa tela só.
 *  - o aviso dos limites legais (CDC art. 52 § 1º: multa até 2% ao consumidor; juros acima de 1% ao mês: conferir);
 *  - Salvar só com tudo preenchido e de 0 a 10%;
 *  - a sugestão do "Informar recebimento": multa sobre o valor e juros pro rata dia, só boleto e Pix com atraso;
 *  - o boleto do Inter continua só LENDO as colunas de sempre (a emissão não muda).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ENCARGOS_POR_MEIO_FABRICA, MSG_COBRANCAS, avisosLegais, lerPercentual, meioDaForma, motivoNaoSalvarEncargos, sugestaoEncargos,
} from "@/lib/financeiro/cobranca-encargos";
import { itemConfig, podeVerItemConfig } from "@/lib/navegacao/configuracoes";
import { montarPermissoes } from "@/lib/permissoes";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");
const preenchido = { BOLETO: { multa: "2", juros: "1" }, PIX: { multa: "2", juros: "1" } };

describe("o aviso dos limites legais", () => {
  it("dentro dos limites: nenhum aviso (o padrão de fábrica 2% e 1% inclusive)", () => {
    expect(avisosLegais({ multaPercentual: 2, jurosPercentualMes: 1 })).toEqual([]);
    expect(avisosLegais({ multaPercentual: 0, jurosPercentualMes: 0 })).toEqual([]);
  });
  it("multa acima de 2%: o CDC; juros acima de 1% ao mês: conferir com o contador", () => {
    expect(avisosLegais({ multaPercentual: 2.5, jurosPercentualMes: 1 })).toEqual([
      "Multa de 2,5%: acima de 2% não vale para cliente consumidor (CDC, art. 52, § 1º).",
    ]);
    expect(avisosLegais({ multaPercentual: 2, jurosPercentualMes: 1.5 })).toEqual([
      "Juros de 1,5% ao mês: acima de 1% ao mês, confira com o contador se o contrato prevê essa taxa.",
    ]);
    expect(avisosLegais({ multaPercentual: 10, jurosPercentualMes: 3 })).toHaveLength(2);
  });
  it("o texto fixo cita as duas leis, conferidas no planalto.gov.br", () => {
    expect(MSG_COBRANCAS.limites).toContain("art. 52, § 1º");
    expect(MSG_COBRANCAS.limites).toContain("art. 406, Lei 14.905/2024");
    expect(MSG_COBRANCAS.limites).toContain("até 2% da parcela");
    expect(MSG_COBRANCAS.limites).toContain("até 1% ao mês");
  });
});

describe("Salvar", () => {
  it("lê vírgula e ponto; vazio e texto são null", () => {
    expect([lerPercentual("2,5"), lerPercentual(" 1.25 "), lerPercentual("0"), lerPercentual(""), lerPercentual("abc")]).toEqual([2.5, 1.25, 0, null, null]);
  });
  it("tudo preenchido e na faixa: pode; vazio ou fora de 0 a 10: diz por quê", () => {
    expect(motivoNaoSalvarEncargos(preenchido)).toBeNull();
    expect(motivoNaoSalvarEncargos({ ...preenchido, PIX: { multa: "", juros: "1" } })).toBe(MSG_COBRANCAS.vazio);
    expect(motivoNaoSalvarEncargos({ ...preenchido, PIX: { multa: "20", juros: "1" } })).toBe("Pix: multa e juros vão de 0 a 10%.");
    expect(motivoNaoSalvarEncargos({ ...preenchido, BOLETO: { multa: "2", juros: "-1" } })).toBe("Boleto: multa e juros vão de 0 a 10%.");
  });
});

describe("a sugestão do Informar recebimento", () => {
  const padrao = { BOLETO: { multaPercentual: 2, jurosPercentualMes: 1 }, PIX: { multaPercentual: 2, jurosPercentualMes: 3 } };
  const base = { valor: 2815.5, vencimento: "2026-12-08", dataRecebimento: "2026-12-21", forma: "PIX", padrao };

  it("Pix 13 dias depois: multa sobre o valor e juros pro rata dia, em centavos", () => {
    // multa 2% de 2.815,50 = 56,31; juros 3%/30 × 13 dias = 1,3% = 36,6015 → 36,60
    expect(sugestaoEncargos(base)).toEqual({ meio: "PIX", dias: 13, multa: 56.31, juros: 36.6 });
  });
  it("boleto usa o padrão do boleto", () => {
    expect(sugestaoEncargos({ ...base, forma: "BOLETO" })).toEqual({ meio: "BOLETO", dias: 13, multa: 56.31, juros: 12.2 });
  });
  it("no vencimento ou antes, outra forma, sem padrão, sem vencimento ou valor zero: nada", () => {
    expect(sugestaoEncargos({ ...base, dataRecebimento: "2026-12-08" })).toBeNull();
    expect(sugestaoEncargos({ ...base, dataRecebimento: "2026-12-01" })).toBeNull();
    for (const forma of ["DINHEIRO", "CARTAO", "TRANSFERENCIA", null]) expect(sugestaoEncargos({ ...base, forma })).toBeNull();
    expect(sugestaoEncargos({ ...base, padrao: null })).toBeNull();
    expect(sugestaoEncargos({ ...base, vencimento: null })).toBeNull();
    expect(sugestaoEncargos({ ...base, valor: 0 })).toBeNull();
  });
  it("padrão zerado não sugere nada; só multa zerada sugere os juros", () => {
    expect(sugestaoEncargos({ ...base, padrao: { ...padrao, PIX: { multaPercentual: 0, jurosPercentualMes: 0 } } })).toBeNull();
    expect(sugestaoEncargos({ ...base, padrao: { ...padrao, PIX: { multaPercentual: 0, jurosPercentualMes: 1 } } })).toEqual({ meio: "PIX", dias: 13, multa: 0, juros: 12.2 });
  });
  it("atravessa a virada do mês e do ano", () => {
    expect(sugestaoEncargos({ ...base, vencimento: "2026-12-30", dataRecebimento: "2027-01-02" })?.dias).toBe(3);
  });
  it("só boleto e Pix têm meio", () => {
    expect([meioDaForma("BOLETO"), meioDaForma("PIX"), meioDaForma("DINHEIRO"), meioDaForma(null)]).toEqual(["BOLETO", "PIX", null, null]);
    expect(ENCARGOS_POR_MEIO_FABRICA).toEqual({ BOLETO: { multaPercentual: 2, jurosPercentualMes: 1 }, PIX: { multaPercentual: 2, jurosPercentualMes: 1 } });
  });
});

describe("onde fica e quem vê", () => {
  it("Configurações › Comercial e financeiro › Cobrança; vê quem vê as Configurações", () => {
    const i = itemConfig("cobrancas")!;
    expect(i.label).toBe("Multa e juros");
    expect(i.cartao?.label).toBe("Cobrança");
    expect(podeVerItemConfig(i, montarPermissoes({ configuracoes: ["visualizar"] }))).toBe(true);
    expect(podeVerItemConfig(i, montarPermissoes({ financeiro: ["visualizar"] }))).toBe(false);
  });
  it("Integrações bancárias aponta para a tela nova (a multa e os juros não ficam em dois lugares)", () => {
    const inter = ler("components/config/telas/banco-inter.tsx");
    expect(inter).toContain('hrefSecaoConfig("cobrancas")');
    expect(inter).not.toContain("BoletoEncargosConfig");
  });
});

describe("o boleto do Inter só LÊ a configuração (a emissão em produção não muda)", () => {
  it("a emissão continua lendo as colunas de sempre e não conhece as do Pix", () => {
    const boleto = ler("lib/financeiro/boleto-server.ts");
    expect(boleto).toContain("select: { boletoMultaPercentual: true, boletoJurosMesPercentual: true }");
    expect(boleto).not.toMatch(/pixMulta|pixJuros|cobranca-encargos/);
  });
  it("a tela nova grava nas mesmas colunas do boleto; a tela geral não sobrescreve nenhuma das quatro", () => {
    const srv = ler("lib/financeiro/cobranca-encargos-server.ts");
    expect(srv).toContain("boletoMultaPercentual: e.BOLETO.multaPercentual, boletoJurosMesPercentual: e.BOLETO.jurosPercentualMes");
    expect(ler("app/api/configuracoes/route.ts")).toContain("boletoMultaPercentual: _bolMulta, boletoJurosMesPercentual: _bolJuros, pixMultaPercentual: _pixMulta, pixJurosMesPercentual: _pixJuros");
  });
});
