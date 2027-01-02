/**
 * RNP e UF do responsável técnico nos documentos (17/12): onde sai o registro (CREA/CFT…) do RT, saem junto a UF
 * do registro e o RNP do cadastro dele — orçamento, proposta, contrato (ficha, portal e relatório mensal), PMOC
 * (documento, PDF, portal e QR do equipamento) e ART.
 *  - a regra única: lib/rt/registro › registroCompletoRt ("CREA SP-506 · UF SP · RNP 2612345678"); o que não tem
 *    não aparece, e o RT sem UF nem RNP continua como antes;
 *  - o documento do orçamento e a proposta mostram a linha completa;
 *  - cada servidor que entrega o RT a um documento lê a UF e o RNP, e cada documento passa pela regra.
 *   npx vitest run tests/unit/rt-rnp-uf-documentos
 */
// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { detalhesRt, registroCompletoRt, rotuloRt } from "@/lib/rt/registro";

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (f: string) => fs.readFileSync(path.join(RAIZ, f), "utf8");

const PAULA = { nome: "Paula Rezende", formacao: "Engenheira mecânica", crea: "SP-506", registroUf: "SP", rnp: "2612345678" };

describe("a regra única: registroCompletoRt", () => {
  it("conselho e número, UF e RNP; o que não tem não aparece; sem nada, null", () => {
    expect(registroCompletoRt(PAULA)).toBe("CREA SP-506 · UF SP · RNP 2612345678");
    expect(registroCompletoRt({ crea: "CFT 123", registroUf: " go " })).toBe("CFT 123 · UF GO");
    expect(registroCompletoRt({ crea: null, rnp: "2612345678" })).toBe("RNP 2612345678");
    expect(registroCompletoRt({ crea: "5012345-D/SP" })).toBe("CREA 5012345-D/SP"); // o antigo, como antes
    expect(registroCompletoRt({ crea: " ", registroUf: "", rnp: null })).toBeNull();
    // Orçamento e proposta: a UF que o número já traz sai uma vez; a que é outra, ou não está no número, continua
    const noOrcamento = (crea: string, registroUf: string) => registroCompletoRt({ crea, registroUf, rnp: "2612345678" }, { ufUmaVez: true });
    for (const crea of ["CREA 12345/D-GO", "CREA-GO 12345", "CREA GO-12345/D", "CREA 12345-D/go"]) expect(noOrcamento(crea, "GO"), crea).toBe(`${crea} · RNP 2612345678`);
    expect(noOrcamento("CREA 12345/D-GO", "SP")).toBe("CREA 12345/D-GO · UF SP · RNP 2612345678");
    expect(noOrcamento("12345", "GO")).toBe("CREA 12345 · UF GO · RNP 2612345678");
  });
  it("o rótulo leva a UF e o RNP quando os recebe (documentos); os seletores, sem eles, ficam como antes", () => {
    expect(rotuloRt(PAULA)).toBe("Paula Rezende, Engenheira mecânica — CREA SP-506 · UF SP · RNP 2612345678");
    expect(rotuloRt({ nome: "Paula Rezende", crea: "SP-506", ativo: false })).toBe("Paula Rezende — CREA SP-506 (inativo)");
    // a linha da lista em Configurações continua a mesma (o e-mail no fim)
    expect(detalhesRt({ ...PAULA, email: "paula@exemplo.test" })).toBe("CREA SP-506 · UF SP · RNP 2612345678 · paula@exemplo.test");
  });
});

describe("orçamento e proposta", () => {
  const orcamento = {
    codigo: "ORC-9", nome: "Teste", status: "ENVIADO", criadoEm: new Date("2026-12-01T12:00:00Z"), totalServicos: 100, totalProdutos: 0, totalGeral: 100,
    servicos: [{ descricao: "Limpeza", quantidade: 1, valorUnitario: 100, valorTotal: 100 }], produtos: [], artNumero: "ART-1",
  };
  const empresa = { nome: "Clima Exemplo", cnpj: "12345678000190" };
  const cliente = { nome: "Cliente Exemplo", cpfCnpj: "22101333000111" };

  it("o documento do orçamento: o bloco do RT mostra o registro com o RNP e a UF uma vez só", async () => {
    const { OrcamentoDocumento } = await import("@/components/orcamento/orcamento-documento");
    const html = (rt: object | null) => {
      const d = document.createElement("div");
      d.innerHTML = renderToStaticMarkup(createElement(OrcamentoDocumento as any, { versao: "cliente", orcamento: { ...orcamento, responsavelTecnico: rt }, empresa, cliente }));
      return d;
    };
    expect(html(PAULA).querySelector("[data-rt-documento] [data-rt-registro]")?.textContent).toBe("CREA SP-506, RNP 2612345678");
    // RT sem UF nem RNP: só o registro, como antes; sem registro nenhum, sem a linha
    expect(html({ nome: "Rui", crea: "CFT 9" }).querySelector("[data-rt-registro]")?.textContent).toBe("CFT 9");
    expect(html({ nome: "Rui", crea: null }).querySelector("[data-rt-documento]")).not.toBeNull();
    expect(html({ nome: "Rui", crea: null }).querySelector("[data-rt-registro]")).toBeNull();
  });

  it("a proposta: a linha Responsável técnico traz nome, formação, registro e RNP, com a UF uma vez só", async () => {
    const { PropostaDocumento } = await import("@/components/orcamento/proposta-documento");
    const html = renderToStaticMarkup(createElement(PropostaDocumento as any, {
      orcamento: { ...orcamento, tipo: "PROPOSTA_CONTRATO" }, empresa, cliente, responsavelTecnico: PAULA, equipamentos: [],
    }));
    expect(html).toContain("Paula Rezende, Engenheira mecânica, CREA SP-506, RNP 2612345678");
  });
});

describe("cada servidor entrega a UF e o RNP, e cada documento passa pela regra", () => {
  it("os selects do RT dos documentos leem registroUf e rnp", () => {
    const comUfERnp = /responsavelTecnico: \{ select: \{[^}]*registroUf: true, rnp: true[^}]*\} \}/;
    for (const f of [
      "lib/orcamentos/documento-server.ts", // documento do orçamento, link público, impressão e a proposta
      "lib/contratos/ficha-server.ts", // a ficha do contrato
      "lib/contratos/relatorio-mensal-server.ts", // a ART no relatório mensal do contrato
      "app/(portal)/portal/(protegido)/documentos/page.tsx", // a ART do contrato no portal
      "lib/pmoc-documento-server.ts", "lib/pmoc-portal-server.ts", "lib/pmoc-qr-server.ts", // PMOC: documento/PDF, portal, QR
      "lib/arts/art-server.ts", // a ART
    ]) expect(fonte(f), f).toMatch(comUfERnp);
  });

  it("os documentos montam o registro com registroCompletoRt (nada de registroRt solto no lugar do RT)", () => {
    for (const f of [
      "components/orcamento/orcamento-documento.tsx", "components/contratos/contrato-visualizacao.tsx", "lib/contratos/relatorio-mensal-server.ts",
      "app/(portal)/portal/(protegido)/documentos/page.tsx", "lib/pmoc-documento.ts", "lib/pmoc-documento-pdf.ts", "components/portal/pmoc-portal.tsx",
      "lib/pmoc-qr-server.ts", "components/arts/gaveta-art.tsx",
    ]) {
      const s = fonte(f);
      expect(s, f).toContain("registroCompletoRt(");
      expect(s, f).not.toMatch(/[^.\w]registroRt\(/);
    }
    // a ART: o registro gravado nela, com a UF e o RNP do RT
    expect(fonte("components/arts/gaveta-art.tsx")).toContain("registroCompletoRt({ crea: art.registroRt, registroUf: art.rtRegistroUf, rnp: art.rtRnp })");
    expect(fonte("lib/arts/art-server.ts")).toContain("rtRegistroUf: a.responsavelTecnico?.registroUf ?? null, rtRnp: a.responsavelTecnico?.rnp ?? null,");
  });
});
