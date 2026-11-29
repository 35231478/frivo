/**
 * D10 — CHECKLIST POR TIPO DE OS: as regras puras (qual modelo vale, o limite do início, o "um tipo de OS em um modelo
 * só", a validação e o texto "Vale para…").
 */
import { describe, expect, it } from "vitest";
import { modeloParaTipoOs, modeloSchema, NOME_GERAL, TEXTO_GERAL, textoValePara, tiposEmOutroModelo } from "@/lib/checklist/modelos";

const d = (s: string) => new Date(`2027-02-${s}T12:00:00Z`);
const MODELOS = [
  { id: "mInativo", tiposOsIds: ["corr"], ativo: false, criadoEm: d("01") },
  { id: "mCorr", tiposOsIds: ["corr", "emerg"], ativo: true, criadoEm: d("10") },
  { id: "mInst", tiposOsIds: ["inst"], ativo: true, criadoEm: d("05") },
];

describe("qual modelo vale para o tipo de OS", () => {
  it("o modelo ATIVO que tem o tipo de OS; nenhum = o geral (null)", () => {
    expect(modeloParaTipoOs(MODELOS, "corr")).toBe("mCorr");
    expect(modeloParaTipoOs(MODELOS, "emerg")).toBe("mCorr");
    expect(modeloParaTipoOs(MODELOS, "inst")).toBe("mInst");
    expect(modeloParaTipoOs(MODELOS, "prev")).toBeNull();
  });
  it("OS sem tipo, ou nenhum modelo: o geral (quem não configura nada segue igual)", () => {
    expect(modeloParaTipoOs(MODELOS, null)).toBeNull();
    expect(modeloParaTipoOs(MODELOS, undefined)).toBeNull();
    expect(modeloParaTipoOs([], "corr")).toBeNull();
  });
  it("inativo nunca vale (mesmo sendo o único com o tipo)", () => {
    expect(modeloParaTipoOs([MODELOS[0]], "corr")).toBeNull();
  });
  it("atividade que já começou: só os modelos criados até o início dela (o do meio não entra)", () => {
    expect(modeloParaTipoOs(MODELOS, "corr", d("09"))).toBeNull();
    expect(modeloParaTipoOs(MODELOS, "corr", d("10"))).toBe("mCorr"); // criado no mesmo instante: vale
    expect(modeloParaTipoOs(MODELOS, "inst", d("09"))).toBe("mInst");
    expect(modeloParaTipoOs(MODELOS, "corr", null)).toBe("mCorr");
  });
});

describe("um tipo de OS em um modelo só", () => {
  const nomeados = MODELOS.map((m) => ({ ...m, nome: m.id }));
  it("aponta o tipo de OS que já está em outro modelo ATIVO", () => {
    expect(tiposEmOutroModelo(nomeados, ["prev", "corr"])).toEqual([{ tipoOsId: "corr", modelo: "mCorr" }]);
  });
  it("o próprio modelo (ao editar) e os inativos não contam", () => {
    expect(tiposEmOutroModelo(nomeados, ["corr", "emerg"], "mCorr")).toEqual([]);
    expect(tiposEmOutroModelo([nomeados[0]], ["corr"])).toEqual([]);
  });
  it("sem nome, usa o id", () => {
    expect(tiposEmOutroModelo(MODELOS, ["inst"])).toEqual([{ tipoOsId: "inst", modelo: "mInst" }]);
  });
});

describe("validação e textos", () => {
  it("nome (2 a 60) e pelo menos 1 tipo de OS, com as mensagens da tela", () => {
    expect(modeloSchema.safeParse({ nome: "Corretiva (curto)", tiposOsIds: ["corr"] }).success).toBe(true);
    expect(modeloSchema.safeParse({ nome: " C ", tiposOsIds: ["corr"] }).error?.issues[0].message).toBe("Dê um nome ao modelo (ex.: Corretiva curto).");
    expect(modeloSchema.safeParse({ nome: "x".repeat(61), tiposOsIds: ["corr"] }).error?.issues[0].message).toBe("Nome do modelo: até 60 caracteres.");
    expect(modeloSchema.safeParse({ nome: "Corretiva", tiposOsIds: [] }).error?.issues[0].message).toBe("Escolha para quais tipos de OS o modelo vale.");
    expect(modeloSchema.parse({ nome: "  Corretiva  ", tiposOsIds: ["corr"] }).nome).toBe("Corretiva");
  });
  it("'Vale para…' na ordem do cadastro; o geral tem o texto dele", () => {
    const tipos = [{ id: "prev", nome: "Preventiva" }, { id: "corr", nome: "Corretiva" }, { id: "emerg", nome: "Emergencial" }];
    expect(textoValePara(["emerg", "corr"], tipos)).toBe("Vale para: Corretiva, Emergencial");
    expect(textoValePara(["sumiu"], tipos)).toBe("Vale para: nenhum tipo de OS");
    expect(NOME_GERAL).toBe("Geral");
    expect(TEXTO_GERAL).toBe("Vale para todos os tipos de OS sem modelo próprio");
  });
});
