/**
 * A9 (DUPLA E EQUIPES): as regras puras. Quem conta na atividade (os presentes informados pelo app ou, sem a
 * informação, todos), a normalização do pedido, a soma e a retirada de equipes no seletor, o corpo para a API,
 * a divisão "Pelas horas de cada um" da comissão, o "Executado por" e as horas do colaborador no desempenho.
 */
import { describe, expect, it } from "vitest";
import {
  MSG_PRESENTES_FORA, MSG_PRESENTES_VAZIO, ausentes, normalizarPresentes, perguntaPresentes, presentesInformados, quemConta, tecnicosDaAtividade,
} from "@/lib/equipes/presentes";
import { corpoTecnicos, equipesDoValor, somarEquipe, tirarEquipe, type EquipeOpcao, type TecnicoOpcao } from "@/components/os/seletor-tecnicos";
import { equipesDoPedido } from "@/lib/atividade-tecnicos";
import { partesDaDivisao, type Participante } from "@/lib/comissoes/executor";
import { DIVISOES, ROTULO_DIVISAO } from "@/lib/comissoes/regras";
import { executoresDe } from "@/lib/relatorio-os/executado-por";
import { horasDoColaborador } from "@/lib/desempenho/regras";

const ATIV = { tecnicoId: "ana", tecnicosEquipe: [{ tecnicoId: "bia" }, { tecnicoId: "caio" }] };

describe("quem conta na atividade", () => {
  it("sem a informação do app: todos os escolhidos, o responsável primeiro e sem repetir", () => {
    expect(tecnicosDaAtividade({ tecnicoId: "ana", tecnicosEquipe: [{ tecnicoId: "ana" }, { tecnicoId: "bia" }] })).toEqual(["ana", "bia"]);
    expect(quemConta(ATIV)).toEqual(["ana", "bia", "caio"]);
    expect(presentesInformados(ATIV)).toBe(false);
    expect(ausentes(ATIV)).toEqual([]);
  });

  it("com os presentes: só eles contam, na ordem da atividade; os outros são ausentes", () => {
    const a = { ...ATIV, presentesEm: new Date(), presentes: [{ tecnicoId: "caio" }, { tecnicoId: "ana" }] };
    expect(quemConta(a)).toEqual(["ana", "caio"]);
    expect(ausentes(a)).toEqual(["bia"]);
  });

  it("presentes sem a data, vazios ou de quem saiu da atividade: vale todos (nunca fica sem ninguém)", () => {
    expect(quemConta({ ...ATIV, presentesEm: null, presentes: [{ tecnicoId: "ana" }] })).toEqual(["ana", "bia", "caio"]);
    expect(quemConta({ ...ATIV, presentesEm: new Date(), presentes: [] })).toEqual(["ana", "bia", "caio"]);
    expect(quemConta({ ...ATIV, presentesEm: new Date(), presentes: [{ tecnicoId: "zeca" }] })).toEqual(["ana", "bia", "caio"]);
  });

  it("o app pergunta só com a opção ligada e duas pessoas ou mais", () => {
    expect(perguntaPresentes(ATIV, true)).toBe(true);
    expect(perguntaPresentes(ATIV, false)).toBe(false);
    expect(perguntaPresentes({ tecnicoId: "ana", tecnicosEquipe: [] }, true)).toBe(false);
  });

  it("o pedido: só quem é da atividade; quem informa sempre entra; vazio é recusado", () => {
    expect(normalizarPresentes(ATIV, ["caio"], "bia")).toEqual({ ok: true, tecnicoIds: ["bia", "caio"] });
    expect(normalizarPresentes(ATIV, ["caio", "caio"], null)).toEqual({ ok: true, tecnicoIds: ["caio"] });
    expect(normalizarPresentes(ATIV, ["zeca"], "ana")).toEqual({ ok: false, erro: MSG_PRESENTES_FORA });
    expect(normalizarPresentes(ATIV, [], null)).toEqual({ ok: false, erro: MSG_PRESENTES_VAZIO });
    // quem informa de fora da atividade (gestor no app) não entra sozinho
    expect(normalizarPresentes(ATIV, ["ana"], "zeca")).toEqual({ ok: true, tecnicoIds: ["ana"] });
  });
});

describe("seletor: várias equipes", () => {
  const tecnicos: TecnicoOpcao[] = ["ana", "bia", "caio", "duda"].map((id) => ({ id, nome: id }));
  const ALFA: EquipeOpcao = { id: "alfa", nome: "Alfa", cor: "#000", liderId: "ana", membroIds: ["bia"] };
  const BETA: EquipeOpcao = { id: "beta", nome: "Beta", cor: "#111", liderId: "caio", membroIds: ["bia", "duda"] };

  it("somar: a primeira equipe preenche (líder responsável); a segunda soma os membros e mantém o responsável", () => {
    const um = somarEquipe({ tecnicoIds: [], responsavelId: null, equipeId: null }, ALFA, tecnicos);
    expect(um).toEqual({ tecnicoIds: ["ana", "bia"], responsavelId: "ana", equipeId: "alfa" });
    const dois = somarEquipe(um, BETA, tecnicos);
    expect(dois).toMatchObject({ tecnicoIds: ["ana", "bia", "caio", "duda"], responsavelId: "ana", equipeId: "alfa" });
    expect(equipesDoValor(dois)).toEqual(["alfa", "beta"]);
  });

  it("tirar: saem só os membros que não são de outra equipe que fica; o responsável que sai passa ao primeiro", () => {
    const dois = somarEquipe(somarEquipe({ tecnicoIds: [], responsavelId: null, equipeId: null }, ALFA, tecnicos), BETA, tecnicos);
    const semAlfa = tirarEquipe(dois, "alfa", [ALFA, BETA]);
    expect(semAlfa.tecnicoIds).toEqual(["bia", "caio", "duda"]); // a Bia é da Beta também
    expect(semAlfa.responsavelId).toBe("bia");
    expect(equipesDoValor(semAlfa)).toEqual(["beta"]);
    expect(semAlfa.equipeId).toBe("beta");
  });

  it("corpo para a API: `equipeIds` só com duas equipes ou mais (com uma, o formato de sempre)", () => {
    expect(corpoTecnicos({ tecnicoIds: ["ana"], responsavelId: "ana", equipeId: "alfa" })).toEqual({ tecnicoIds: ["ana"], responsavelId: "ana", equipeId: "alfa" });
    expect(corpoTecnicos({ tecnicoIds: ["ana"], responsavelId: "ana", equipeId: "alfa", equipeIds: ["alfa", "beta"] }))
      .toEqual({ tecnicoIds: ["ana"], responsavelId: "ana", equipeId: "alfa", equipeIds: ["alfa", "beta"] });
  });

  it("no servidor: a `equipeId` primeiro, sem repetir, no máximo 10", () => {
    expect(equipesDoPedido({ equipeId: "b", equipeIds: ["a", "b", "a"] })).toEqual(["b", "a"]);
    expect(equipesDoPedido({ equipeId: null })).toEqual([]);
    expect(equipesDoPedido({ equipeId: null, equipeIds: Array.from({ length: 12 }, (_, i) => `e${i}`) })).toHaveLength(10);
  });
});

describe("comissão: Pelas horas de cada um", () => {
  const p = (usuarioId: string, horas?: number): Participante => ({ usuarioId, tecnicoId: usuarioId, cargoId: null, nome: usuarioId, horas });

  it("é uma divisão da regra, com rótulo", () => {
    expect(DIVISOES).toContain("POR_HORAS");
    expect(ROTULO_DIVISAO.POR_HORAS).toBe("Pelas horas de cada um");
  });

  it("proporcional às horas; sem horas, parte igual (o dinheiro nunca some)", () => {
    expect(Object.fromEntries(partesDaDivisao("POR_HORAS", [p("ana", 3), p("bia", 1)]))).toEqual({ ana: 0.75, bia: 0.25 });
    expect(Object.fromEntries(partesDaDivisao("POR_HORAS", [p("ana"), p("bia")]))).toEqual({ ana: 0.5, bia: 0.5 });
    expect(Object.fromEntries(partesDaDivisao("POR_HORAS", [p("ana", 2), p("bia", 0)]))).toEqual({ ana: 1, bia: 0 });
  });
});

describe("Executado por e desempenho", () => {
  const t = (id: string) => ({ id, nome: id.toUpperCase() });

  it("o relatório lista só os presentes; sem a informação, todos", () => {
    const base = { status: "CONCLUIDA", concluidaEm: new Date("2026-12-01T15:00:00Z"), tecnico: t("ana"), tecnicosEquipe: [{ tecnico: t("bia") }, { tecnico: t("caio") }] };
    expect(executoresDe([base]).map((e) => e.tecnico.id)).toEqual(["ana", "bia", "caio"]);
    expect(executoresDe([{ ...base, presentesEm: new Date(), presentes: [{ tecnicoId: "ana" }, { tecnicoId: "caio" }] }]).map((e) => e.tecnico.id)).toEqual(["ana", "caio"]);
  });

  it("as horas do colaborador no mês: a soma das horas dele em cada atividade", () => {
    expect(horasDoColaborador("ana", [{ horas: { ana: 1.5, bia: 1.5 } }, { horas: { ana: 2.25 } }, {}])).toBe(3.75);
    expect(horasDoColaborador("caio", [{ horas: { ana: 1 } }])).toBe(0);
  });
});
