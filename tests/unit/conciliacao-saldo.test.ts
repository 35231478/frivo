/**
 * Conciliação bancária, PR4 — o saldo do dia, banco x Frivo: a leitura do saldo do OFX (LEDGERBAL), as regras puras
 * (lib/financeiro/conciliacao-saldo) e a tela (o topo da conta e a janela Saldo por dia).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { lerOfx, saldoDoOfx } from "@/lib/financeiro/ofx";
import {
  diasParaComparar, MSG_SALDO_BANCO, primeiroDiaDiferente, saldoDoBancoNoDia, saldosPorDia, type AncoraSaldoBanco,
} from "@/lib/financeiro/conciliacao-saldo";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");

describe("o saldo do arquivo OFX", () => {
  const SGML = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST><DTSTART>20261201<DTEND>20261209
<STMTTRN><TRNTYPE>OTHER<DTPOSTED>20261203<TRNAMT>300.00<FITID>B1<MEMO>PIX
</BANKTRANLIST><LEDGERBAL><BALAMT>1207.10<DTASOF>20261209100000[-3:BRT]<AVAILBAL><BALAMT>5000.00<DTASOF>20261209</STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

  it("o saldo contábil (LEDGERBAL), não o disponível; SGML e XML", () => {
    expect(lerOfx(SGML)).toMatchObject({ ok: true, extrato: { saldo: { valor: 1207.1, dia: "2026-12-09" } } });
    const xml = `<?xml version="1.0"?><OFX><STMTRS><BANKTRANLIST><DTSTART>20261201</DTSTART><DTEND>20261231</DTEND>
      <STMTTRN><DTPOSTED>20261210</DTPOSTED><TRNAMT>-1.234,56</TRNAMT><FITID>X</FITID></STMTTRN></BANKTRANLIST>
      <AVAILBAL><BALAMT>1</BALAMT><DTASOF>20261220</DTASOF></AVAILBAL>
      <LEDGERBAL><BALAMT>-1.234,56</BALAMT><DTASOF>20261220</DTASOF></LEDGERBAL></STMTRS></OFX>`;
    expect(lerOfx(xml)).toMatchObject({ ok: true, extrato: { saldo: { valor: -1234.56, dia: "2026-12-20" } } });
  });

  it("DTASOF depois do fim do período vale o fim; sem DTASOF, o fim ou a última linha; sem LEDGERBAL, nada", () => {
    expect(saldoDoOfx("<LEDGERBAL><BALAMT>10<DTASOF>20261221</LEDGERBAL>", "2026-12-09", "2026-12-08")).toEqual({ valor: 10, dia: "2026-12-09" });
    expect(saldoDoOfx("<LEDGERBAL><BALAMT>10</LEDGERBAL>", "2026-12-09", "2026-12-08")).toEqual({ valor: 10, dia: "2026-12-09" });
    expect(saldoDoOfx("<LEDGERBAL><BALAMT>10</LEDGERBAL>", null, "2026-12-08")).toEqual({ valor: 10, dia: "2026-12-08" });
    expect(saldoDoOfx("<LEDGERBAL><BALAMT>abc<DTASOF>20261209</LEDGERBAL>", null, null)).toBeNull();
    expect(saldoDoOfx("<AVAILBAL><BALAMT>10<DTASOF>20261209</AVAILBAL>", null, null)).toBeNull();
    expect(lerOfx(SGML.replace(/<LEDGERBAL>.*?<AVAILBAL>/, "<AVAILBAL>"))).toMatchObject({ ok: true, extrato: { saldo: null } });
  });
});

describe("o saldo do banco por dia", () => {
  const ancoras: AncoraSaldoBanco[] = [{ dia: "2026-12-09", saldo: 1207.1, inicio: "2026-12-01" }];
  const linhas = [{ dia: "2026-12-03", valor: 300 }, { dia: "2026-12-04", valor: -80 }, { dia: "2026-12-05", valor: -12.9 }];

  it("anda para trás a partir do saldo do arquivo, só dentro do período dele (com o saldo de abertura)", () => {
    expect(saldoDoBancoNoDia(ancoras, linhas, "2026-12-09")).toEqual({ saldo: 1207.1, doArquivo: true });
    expect(saldoDoBancoNoDia(ancoras, linhas, "2026-12-04")).toEqual({ saldo: 1220, doArquivo: false });
    expect(saldoDoBancoNoDia(ancoras, linhas, "2026-11-30")).toEqual({ saldo: 1000, doArquivo: false });
    expect(saldoDoBancoNoDia(ancoras, linhas, "2026-11-29")).toBeNull();
    expect(saldoDoBancoNoDia(ancoras, linhas, "2026-12-10")).toBeNull();
  });

  it("vale a âncora mais próxima depois do dia; no empate, a primeira (a importação mais nova)", () => {
    const duas: AncoraSaldoBanco[] = [{ dia: "2026-12-09", saldo: 1500, inicio: "2026-12-01" }, ...ancoras, { dia: "2026-12-31", saldo: 9, inicio: "2026-12-01" }];
    expect(saldoDoBancoNoDia(duas, linhas, "2026-12-09")).toEqual({ saldo: 1500, doArquivo: true });
    expect(saldoDoBancoNoDia(duas, linhas, "2026-12-20")).toEqual({ saldo: 9, doArquivo: false });
  });

  it("os dias para comparar: o primeiro, o último e os que tiveram movimento, sem repetir", () => {
    expect(diasParaComparar("2026-12-01", "2026-12-10", ["2026-12-05", "2026-11-20", "2026-12-05", "2026-12-12", "2026-12-03"]))
      .toEqual(["2026-12-01", "2026-12-03", "2026-12-05", "2026-12-10"]);
    expect(diasParaComparar("2026-12-10", "2026-12-01", [])).toEqual([]);
  });

  it("a diferença por dia e o primeiro dia com diferença", () => {
    const frivo = (d: string) => (d < "2026-12-03" ? 1000 : d < "2026-12-04" ? 1300 : 1220);
    const r = saldosPorDia(ancoras, linhas, frivo, ["2026-12-01", "2026-12-04", "2026-12-05", "2026-12-10"]);
    expect(r.map((d) => d.diferenca)).toEqual([0, 0, -12.9, null]);
    expect(primeiroDiaDiferente(r)).toBe("2026-12-05");
    expect(primeiroDiaDiferente(r.slice(0, 2))).toBeNull();
  });
});

describe("a tela: o topo da conta e a janela Saldo por dia", () => {
  it("o topo mostra o saldo do banco no dia do arquivo, se bate com o Frivo, e abre o Saldo por dia", () => {
    const s = ler("components/financeiro/conta-financeira-topo.tsx");
    for (const d of ["data-saldo-banco", "data-diferenca-banco", "data-ver-saldo-dia", 'janelas.abrir("saldos")', "Saldo no banco em", "Bate com o Frivo"]) expect(s).toContain(d);
    const pagina = ler("app/(dashboard)/financeiro/contas-financeiras/[id]/page.tsx");
    expect(pagina).toMatch(/saldoDoBancoDaConta\(empresaId, id, dias, agora\)/);
    expect(pagina).toMatch(/saldoBanco: saldoBanco\?\.ultimo \?\? null/);
  });

  it("a janela: tabela no computador, cartão no celular, o primeiro dia com diferença marcado", () => {
    const s = ler("components/financeiro/conciliacao/janelas.tsx");
    const ini = s.indexOf("function SaldoPorDia");
    const bloco = s.slice(ini, s.indexOf("\nfunction ", ini + 10));
    expect(bloco).toMatch(/sm:hidden[^"]*"[^>]*data-cartoes-saldo/);
    expect(bloco).toMatch(/hidden sm:block/);
    for (const t of ["data-saldo-dia", "MSG_SALDO_BANCO.comecou", "MSG_SALDO_BANCO.explica", "Saldo no banco", "MSG_SALDO_BANCO.colunaFrivo", "Diferença"]) expect(bloco).toContain(t);
    expect(MSG_SALDO_BANCO.comecou).toBe("Primeiro dia com diferença");
  });
});
