/**
 * EDITOR DA NOTA (Frente F, item 3b): deduções PREPARADAS E DESLIGADAS. Prova:
 *  - a chave está desligada e, assim, o corpo que vai ao PlugNotas sai igual (o mesmo objeto);
 *  - a emissão nem chama a montagem (ligar é decisão do Edione com o contador, em PR à parte);
 *  - ligada (só aqui no teste), o que iria: a dedução com tipo, descrição e valor.
 * A NBS saiu daqui: tem regra, chave e testes próprios (tests/unit/nbs.test.ts e nbs-pg.test.ts).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { aplicarCamposPreparados, DEDUCOES_LIGADAS, TIPOS_DEDUCAO } from "@/lib/nfse/campos-desligados";

const corpo = () => ({
  idIntegracao: "n1",
  servico: [{ codigo: "14.01", codigoTributacao: "140101", discriminacao: "Manutenção", valor: { servico: 400, descontoIncondicionado: 40 } }],
});
const RAIZ = path.resolve(__dirname, "../..");

describe("deduções: preparadas e desligadas", () => {
  it("a chave está desligada e o corpo sai igual, mesmo com dedução preenchida", () => {
    expect(DEDUCOES_LIGADAS).toBe(false);
    const c = corpo();
    expect(aplicarCamposPreparados(c, { deducao: { tipo: 1, valor: 50 } })).toBe(c);
    expect(c).toEqual(corpo());
  });

  it("a emissão não usa a montagem (nada muda no envio)", () => {
    for (const arq of ["lib/nfse/emissao-server.ts", "lib/nfse/nota.ts", "lib/nfse/plugnotas.ts"]) {
      expect(fs.readFileSync(path.join(RAIZ, arq), "utf8")).not.toMatch(/campos-desligados|aplicarCamposPreparados|deducao/);
    }
  });

  it("ligada (só no teste): a dedução com tipo, descrição e valor", () => {
    const ligado = aplicarCamposPreparados(corpo(), { deducao: { tipo: 1, valor: 50 } }, { deducoes: true });
    expect(ligado.servico[0]).toEqual({
      codigo: "14.01", codigoTributacao: "140101", discriminacao: "Manutenção",
      deducao: { tipo: 1, descricao: "Materiais" }, valor: { servico: 400, descontoIncondicionado: 40, deducoes: 50 },
    });
    // "sem deduções" ou zerada: não entra
    const c = corpo();
    expect(aplicarCamposPreparados(c, { deducao: { tipo: 0, valor: 50 } }, { deducoes: true })).toBe(c);
    expect(aplicarCamposPreparados(c, { deducao: { tipo: 2, valor: 0 } }, { deducoes: true })).toBe(c);
  });

  it("os tipos de dedução do PlugNotas", () => {
    expect(TIPOS_DEDUCAO.map((t) => t.tipo)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 99]);
  });
});
