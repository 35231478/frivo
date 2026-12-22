/**
 * EDITOR DA NOTA (Frente F, item 3b): NBS e deduções PREPARADOS E DESLIGADOS. Prova:
 *  - as duas chaves estão desligadas e, assim, o corpo que vai ao PlugNotas sai igual (o mesmo objeto);
 *  - a emissão nem chama a montagem (ligar é decisão do Edione com o contador, em PR à parte);
 *  - ligadas (só aqui no teste), o que iria: o NBS com 9 dígitos e a dedução com tipo, descrição e valor.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { aplicarCamposPreparados, DEDUCOES_LIGADAS, NBS_LIGADO, normalizarNbs, TIPOS_DEDUCAO } from "@/lib/nfse/campos-desligados";

const corpo = () => ({
  idIntegracao: "n1",
  servico: [{ codigo: "14.01", codigoTributacao: "140101", discriminacao: "Manutenção", valor: { servico: 400, descontoIncondicionado: 40 } }],
});
const RAIZ = path.resolve(__dirname, "../..");

describe("NBS e deduções: preparados e desligados", () => {
  it("as chaves estão desligadas e o corpo sai igual, mesmo com NBS e dedução preenchidos", () => {
    expect(NBS_LIGADO).toBe(false);
    expect(DEDUCOES_LIGADAS).toBe(false);
    const c = corpo();
    expect(aplicarCamposPreparados(c, { codigoNbs: "1.0101.11.00", deducao: { tipo: 1, valor: 50 } })).toBe(c);
    expect(c).toEqual(corpo());
  });

  it("a emissão não usa a montagem (nada muda no envio)", () => {
    for (const arq of ["lib/nfse/emissao-server.ts", "lib/nfse/nota.ts", "lib/nfse/plugnotas.ts"]) {
      expect(fs.readFileSync(path.join(RAIZ, arq), "utf8")).not.toMatch(/campos-desligados|aplicarCamposPreparados|codigoNbs|deducao/);
    }
  });

  it("ligadas (só no teste): o NBS com 9 dígitos e a dedução com tipo, descrição e valor", () => {
    const ligado = aplicarCamposPreparados(corpo(), { codigoNbs: "1.0101.11.00", deducao: { tipo: 1, valor: 50 } }, { nbs: true, deducoes: true });
    expect(ligado.servico[0]).toEqual({
      codigo: "14.01", codigoTributacao: "140101", discriminacao: "Manutenção", codigoNbs: "101011100",
      deducao: { tipo: 1, descricao: "Materiais" }, valor: { servico: 400, descontoIncondicionado: 40, deducoes: 50 },
    });
    // NBS inválido, dedução "sem deduções" ou zerada: não entra
    const c = corpo();
    expect(aplicarCamposPreparados(c, { codigoNbs: "123", deducao: { tipo: 0, valor: 50 } }, { nbs: true, deducoes: true })).toBe(c);
    expect(aplicarCamposPreparados(c, { deducao: { tipo: 2, valor: 0 } }, { nbs: true, deducoes: true })).toBe(c);
  });

  it("NBS: 9 dígitos, com ou sem pontos; os tipos de dedução do PlugNotas", () => {
    expect([normalizarNbs("1.0101.11.00"), normalizarNbs("101011100"), normalizarNbs("1.0101.11"), normalizarNbs(null)]).toEqual(["101011100", "101011100", null, null]);
    expect(TIPOS_DEDUCAO.map((t) => t.tipo)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 99]);
  });
});
