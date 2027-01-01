/**
 * F10 (docs/fluxo-extrato/proposta.md, Parte 7): as regras puras da conciliação bancária, sem banco.
 *  - o OFX: SGML antigo (sem fechar tag, Windows-1252) e XML novo; data, valor com vírgula ou ponto, descrição,
 *    documento, o identificador do banco (e o que fazer quando ele falta ou repete); arquivo que não é OFX;
 *  - o lançamento encontrado: mesmo sentido, mesmo valor, data pela preferência (exata/aproximada até 5 dias), a data
 *    mais perto ganha, no empate o movimento ganha da conta em aberto, cada lançamento do Frivo serve a uma linha só;
 *  - contadores, busca, ordem, o aviso dos meses anteriores e o aviso da baixa;
 *  - as rotas: todas pedem a permissão do extrato (as que gravam, também Conciliar extrato) e usam a empresa da sessão.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { dataDoOfx, lerOfx, MSG_OFX, textoDoOfx, valorDoOfx } from "@/lib/financeiro/ofx";
import {
  avisoAoConciliar, avisoMesesAnteriores, combina, filtrarPendentes, lerChave, linhaNaBusca, ordenarPendentes, paresSugeridos,
  resumoDasPendentes, situacaoDoCandidato, type CandidatoFrivo, type LinhaBanco,
} from "@/lib/financeiro/conciliacao";

const RAIZ = path.resolve(__dirname, "../..");

const SGML = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
ENCODING:USASCII
CHARSET:1252

<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL
<BANKACCTFROM><BANKID>0341<ACCTID>12345-6<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST><DTSTART>20261201000000[-3:BRT]<DTEND>20261209235959[-3:BRT]
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261207100000[-3:BRT]<TRNAMT>-6,50<FITID>A1<CHECKNUM>778<MEMO>TARIFA PACOTE SERVIÇOS
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261203<TRNAMT>1.250,00<FITID>A2<NAME>JOAO SILVA<MEMO>PIX RECEBIDO
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261204<TRNAMT>0.00<FITID>A3<MEMO>SALDO
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261205<TRNAMT>-30.00<MEMO>PIX ENVIADO
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261206<TRNAMT>-10.00<FITID>A4<MEMO>X
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261206<TRNAMT>-11.00<FITID>A4<MEMO>Y
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

const XML = `<?xml version="1.0" encoding="UTF-8"?><?OFX OFXHEADER="200" VERSION="220"?>
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST><DTSTART>20261101</DTSTART><DTEND>20261130</DTEND>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20261110</DTPOSTED><TRNAMT>99.9</TRNAMT><FITID>X1</FITID><MEMO>Depósito &amp; ajuste</MEMO></STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

describe("F10: o arquivo OFX", () => {
  it("SGML antigo: linhas na ordem do dia, valor com sinal, descrição, documento e conta", () => {
    const r = lerOfx(SGML);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect([r.extrato.inicio, r.extrato.fim, r.extrato.banco, r.extrato.conta]).toEqual(["2026-12-01", "2026-12-09", "0341", "12345-6"]);
    expect(r.extrato.linhas.map((l) => [l.data, l.valor, l.descricao, l.documento, l.idBanco])).toEqual([
      ["2026-12-03", 1250, "JOAO SILVA PIX RECEBIDO", null, "A2"],
      ["2026-12-05", -30, "PIX ENVIADO", null, "sem-id:2026-12-05:-30.00:PIX ENVIADO"],
      ["2026-12-06", -10, "X", null, "A4"],
      ["2026-12-06", -11, "Y", null, "A4#2"],
      ["2026-12-07", -6.5, "TARIFA PACOTE SERVIÇOS", "778", "A1"],
    ]);
  });

  it("XML novo: tags fechadas e entidades", () => {
    const r = lerOfx(XML);
    expect(r.ok && r.extrato.linhas.map((l) => [l.data, l.valor, l.descricao])).toEqual([["2026-11-10", 99.9, "Depósito & ajuste"]]);
  });

  it("arquivo que não é OFX", () => {
    expect(lerOfx("data;valor\n01/12/2026;10,00")).toEqual({ ok: false, erro: MSG_OFX.naoEOfx });
  });

  it("acento: UTF-8 quando o arquivo diz; Windows-1252 no antigo", () => {
    const latin = new Uint8Array([...Buffer.from("CHARSET:1252\n<OFX><MEMO>SERVI", "latin1"), 0xc7, 0x4f]);
    expect(textoDoOfx(latin)).toContain("SERVIÇO");
    expect(textoDoOfx(new TextEncoder().encode("ENCODING:UTF-8\n<OFX><MEMO>SERVIÇO"))).toContain("SERVIÇO");
  });

  it("data e valor", () => {
    expect([dataDoOfx("20261207100000[-3:BRT]"), dataDoOfx("20260231"), dataDoOfx(null)]).toEqual(["2026-12-07", null, null]);
    expect([valorDoOfx("-6,50"), valorDoOfx("1.234,56"), valorDoOfx("1,234.56"), valorDoOfx("+10"), valorDoOfx("abc")]).toEqual([-6.5, 1234.56, 1234.56, 10, null]);
  });
});

const linha = (id: string, dia: string, valor: number, descricao = "PIX"): LinhaBanco => ({ id, dia, valor, descricao, documento: null });
const cand = (chave: string, dia: string, valor: number, tipo: "ENTRADA" | "SAIDA" = "ENTRADA", origem: CandidatoFrivo["origem"] = "RECEBIMENTO"): CandidatoFrivo => ({
  chave, origem, tipo, dia, valor, descricao: chave, nome: "", numero: "", href: "", contaBancariaId: "c1",
});
const AMBAS = { exata: true, aproximada: true };

describe("F10: lançamento encontrado", () => {
  it("mesmo sentido e mesmo valor; a data pela preferência", () => {
    const l = linha("l", "2026-12-10", 100);
    expect(combina(l, cand("a", "2026-12-10", 100), { exata: true, aproximada: false })).toBe(true);
    expect(combina(l, cand("a", "2026-12-11", 100), { exata: true, aproximada: false })).toBe(false);
    expect(combina(l, cand("a", "2026-12-15", 100), AMBAS)).toBe(true);
    expect(combina(l, cand("a", "2026-12-16", 100), AMBAS)).toBe(false);
    expect(combina(l, cand("a", "2026-12-10", 100.01), AMBAS)).toBe(false);
    expect(combina(l, cand("a", "2026-12-10", 100, "SAIDA", "PAGAMENTO"), AMBAS)).toBe(false);
    expect(combina(linha("s", "2026-12-10", -100), cand("a", "2026-12-10", 100, "SAIDA", "PAGAMENTO"), AMBAS)).toBe(true);
  });

  it("a data mais perto ganha; no empate o movimento ganha da conta em aberto; um lançamento serve a uma linha só", () => {
    const pares = paresSugeridos(
      [linha("l1", "2026-12-10", 100), linha("l2", "2026-12-11", 100), linha("l3", "2026-12-12", 100)],
      [cand("cr:1", "2026-12-10", 100, "ENTRADA", "RECEBER_ABERTA"), cand("r:1", "2026-12-10", 100), cand("r:2", "2026-12-14", 100)],
      AMBAS,
    );
    expect(Object.fromEntries([...pares].map(([k, v]) => [k, v.chave]))).toEqual({ l1: "r:1", l2: "cr:1", l3: "r:2" });
  });

  it("entre contas iguais no valor e na data, ganha a que tem o nome na linha do banco", () => {
    const conta = (chave: string, nome: string, descricao: string, origem: CandidatoFrivo["origem"] = "PAGAR_ABERTA") => ({ ...cand(chave, "2026-12-10", 1000, "SAIDA", origem), nome, descricao });
    const contas = [conta("cp:1", "Transportes Aurora Ltda", "Frete da peça"), conta("cp:2", "Imobiliária São Bento", "Aluguel do galpão")];
    const par = (descricao: string, cs = contas) => paresSugeridos([linha("l", "2026-12-10", -1000, descricao)], cs, AMBAS).get("l")?.chave;
    expect(par("PIX ENVIADO IMOBILIARIA SAO BENTO")).toBe("cp:2");
    // O banco corta o nome longo e escreve sem acento
    expect(par("PAGTO BOLETO IMOBILI 0012")).toBe("cp:2");
    // Sem nome na linha, fica como era: a primeira
    expect(par("PIX ENVIADO")).toBe("cp:1");
    // O que já saiu da conta continua ganhando da conta em aberto, mesmo sem o nome
    expect(par("PIX ENVIADO IMOBILIARIA SAO BENTO", [...contas, conta("p:9", "", "Outra", "PAGAMENTO")])).toBe("p:9");
  });

  it("mensalidade faturada e a do mês seguinte ainda prevista, no mesmo dia e valor: sugere a faturada", () => {
    const prevista = { ...cand("cr:fev", "2027-02-01", 450, "ENTRADA", "RECEBER_ABERTA"), previsao: true }, faturada = cand("cr:jan", "2027-02-01", 450, "ENTRADA", "RECEBER_ABERTA");
    const par = (cs: CandidatoFrivo[], dia = "2027-01-29") => paresSugeridos([linha("l", dia, 450)], cs, AMBAS).get("l")?.chave;
    expect([par([prevista, faturada]), par([faturada, prevista])]).toEqual(["cr:jan", "cr:jan"]);
    // Só desempata: sozinha, a previsão continua sugerida, e a data mais perto continua mandando
    expect(par([prevista])).toBe("cr:fev");
    expect(par([{ ...faturada, dia: "2027-01-28" }, prevista], "2027-02-01")).toBe("cr:fev");
  });

  it("a linha com o nome de um cliente não recebe a conta de outro com o mesmo valor", () => {
    const conta = (chave: string, dia: string, nome: string, origem: CandidatoFrivo["origem"] = "RECEBER_ABERTA") => ({ ...cand(chave, dia, 480, "ENTRADA", origem), nome, descricao: "Mensalidade" });
    const pessoas = [
      { tipo: "ENTRADA" as const, nome: "Clínica Aurora", nomes: ["Clínica Aurora Ltda", null] },
      { tipo: "ENTRADA" as const, nome: "Bom Ar", nomes: ["Condomínio Três Marias", "Bom Ar"] },
      { tipo: "SAIDA" as const, nome: "Padaria Girassol", nomes: ["Padaria Girassol"] },
    ];
    const par = (descricao: string, cs: CandidatoFrivo[]) => paresSugeridos([linha("l", "2026-12-12", 480, descricao)], cs, AMBAS, pessoas).get("l")?.chave;
    const deOutro = conta("cr:2", "2026-12-10", "Bom Ar"), dela = conta("r:1", "2026-12-15", "Clínica Aurora", "RECEBIMENTO");
    // A do próprio cliente ganha, mesmo com a data mais longe; sem ela, nada (o segundo pagamento da mesma mensalidade)
    expect(par("PIX RECEBIDO CLINICA AURORA LTDA", [deOutro, dela])).toBe("r:1");
    expect(par("PIX RECEBIDO CLINICA AURORA LTDA", [deOutro])).toBeUndefined();
    // O banco escreve a razão social e a tela mostra o nome fantasia
    expect(par("PIX RECEBIDO CONDOMINIO TRES MARIAS", [deOutro])).toBe("cr:2");
    // Uma palavra só, pagador fora do cadastro, nome de fornecedor numa entrada e lançamento sem cliente: como antes
    expect(par("PIX RECEBIDO CLINICA", [deOutro])).toBe("cr:2");
    expect(par("PIX RECEBIDO JOANA PEREIRA", [deOutro])).toBe("cr:2");
    expect(par("PIX RECEBIDO PADARIA GIRASSOL", [deOutro])).toBe("cr:2");
    expect(par("PIX RECEBIDO CLINICA AURORA LTDA", [conta("cr:3", "2026-12-10", "")])).toBe("cr:3");
  });

  it("com as duas preferências desligadas, não sugere nada", () => {
    expect(paresSugeridos([linha("l", "2026-12-10", 1)], [cand("r:1", "2026-12-10", 1)], { exata: false, aproximada: false }).size).toBe(0);
  });

  it("a chave diz o que ligar", () => {
    expect([lerChave("r:abc"), lerChave("cp:x:y"), lerChave("z:1")]).toEqual([{ origem: "RECEBIMENTO", id: "abc" }, { origem: "PAGAR_ABERTA", id: "x:y" }, null]);
  });

  it("a etiqueta e o aviso da baixa", () => {
    expect(situacaoDoCandidato(cand("cr:1", "2026-12-01", 1, "ENTRADA", "RECEBER_ABERTA"), "2026-12-10")).toEqual({ texto: "Vencido", tom: "atrasado" });
    expect(situacaoDoCandidato(cand("cp:1", "2026-12-20", 1, "SAIDA", "PAGAR_ABERTA"), "2026-12-10").texto).toBe("A pagar");
    expect(situacaoDoCandidato(cand("t:1", "2026-12-20", 1, "SAIDA", "TRANSFERENCIA"), "2026-12-10").texto).toBe("Transferido");
    expect(avisoAoConciliar(linha("l", "2026-12-07", -5), cand("cp:1", "2026-12-01", 5, "SAIDA", "PAGAR_ABERTA"))).toBe("Ao conciliar: pago em 07/12/2026");
    expect(avisoAoConciliar(linha("l", "2026-12-07", 5), cand("r:1", "2026-12-07", 5))).toBeNull();
  });
});

describe("F10: a tela das pendentes", () => {
  const ls = [linha("a", "2026-12-03", 1250, "JOÃO PIX"), linha("b", "2026-12-07", -6.5, "TARIFA"), linha("c", "2026-12-05", -30, "Pix enviado")];

  it("contadores e o valor pendente (soma com sinal)", () => {
    expect(resumoDasPendentes(ls)).toEqual({ todos: 3, recebimentos: 1, pagamentos: 2, valorPendente: 1213.5 });
  });

  it("busca por descrição sem acento, documento ou valor; filtro por tipo", () => {
    expect(linhaNaBusca(ls[0], "joao")).toBe(true);
    expect(linhaNaBusca(ls[0], "1.250,00")).toBe(true);
    expect(linhaNaBusca(ls[1], "6,50")).toBe(true);
    expect(linhaNaBusca(ls[1], "7")).toBe(false);
    expect(filtrarPendentes(ls, "PAGAMENTOS", "").map((l) => l.id)).toEqual(["b", "c"]);
    expect(filtrarPendentes(ls, "RECEBIMENTOS", "pix").map((l) => l.id)).toEqual(["a"]);
  });

  it("ordenar por data e por valor", () => {
    expect(ordenarPendentes(ls, "DATA_ASC").map((l) => l.id)).toEqual(["a", "c", "b"]);
    expect(ordenarPendentes(ls, "VALOR_DESC").map((l) => l.id)).toEqual(["a", "c", "b"]);
    expect(ordenarPendentes(ls, "VALOR_ASC").map((l) => l.id)).toEqual(["b", "c", "a"]);
  });

  it("o aviso: o mês mais antigo com pendência antes do mês da tela", () => {
    const por = [{ mes: "2026-12", quantidade: 4 }, { mes: "2026-10", quantidade: 1 }, { mes: "2026-11", quantidade: 3 }];
    expect(avisoMesesAnteriores(por, "2026-12")?.texto).toBe("Existe 1 lançamento do banco não conciliado em outubro de 2026.");
    expect(avisoMesesAnteriores(por.slice(0, 1).concat({ mes: "2026-11", quantidade: 3 }), "2026-12")?.texto).toBe("Existem 3 lançamentos do banco não conciliados em novembro de 2026.");
    expect(avisoMesesAnteriores(por, "2026-10")).toBeNull();
  });
});

describe("F10: as rotas da conciliação", () => {
  const dir = path.join(RAIZ, "app/api/financeiro/conciliacao");
  const rotas: string[] = [];
  const andar = (d: string) => readdirSync(d).forEach((f) => {
    const p = path.join(d, f);
    if (statSync(p).isDirectory()) andar(p); else if (f === "route.ts") rotas.push(p);
  });
  andar(dir);

  it("existem as quinze (sete do F10, seis do F11, duas do lote 2)", () => expect(rotas.length).toBe(15));

  it.each(rotas.map((r) => [path.relative(dir, r), r]))("%s: permissão do extrato e a empresa da sessão", (_n, r) => {
    const s = readFileSync(r, "utf8");
    // Conciliação PR5: as que gravam pedem também "Conciliar extrato" (exigirConciliar = fluxo de caixa + conciliar)
    expect(s).toMatch(/exigirPermissao\("financeiro", "fluxoCaixa"\)|exigirConciliar\(\)/);
    expect(s).toMatch(/empresaId/);
    expect(s).not.toMatch(/body\.empresaId|searchParams\.get\("empresaId"\)/);
  });
});
