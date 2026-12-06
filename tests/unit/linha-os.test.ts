import { describe, expect, it } from "vitest";
import { contadorDoDia, dataCurtaBR, dataCurtaDaChave, estadoDaLinha, semTravessao, textoEquipamentos } from "@/lib/tecnico/linha-os";
import { prazoParaOTecnico } from "@/lib/os/prazo-execucao";

// Regras puras do Meu dia em lista (piloto do padrão visual, docs/padrao-visual-app-tecnico.md)
describe("cabeçalho do Meu dia: data curta e contador, sem frase", () => {
  it("data curta no dia de Brasília: 'Sex, 4 dez'", () => {
    expect(dataCurtaBR(new Date("2026-12-04T13:00:00Z"))).toBe("Sex, 4 dez");
    // 01:30 UTC de sábado ainda é sexta à noite em Brasília
    expect(dataCurtaBR(new Date("2026-12-05T01:30:00Z"))).toBe("Sex, 4 dez");
    expect(dataCurtaBR(new Date("2027-01-03T15:00:00Z"))).toBe("Dom, 3 jan");
  });

  it("Agenda: a data curta de um dia já em chave AAAA-MM-DD, sem conta de fuso", () => {
    expect(dataCurtaDaChave("2026-12-04")).toBe("Sex, 4 dez");
    expect(dataCurtaDaChave("2026-12-05")).toBe("Sáb, 5 dez");
    expect(dataCurtaDaChave("2027-01-01")).toBe("Sex, 1 jan");
    expect(dataCurtaDaChave("2028-02-29")).toBe("Ter, 29 fev");
    // o mesmo texto do cabeçalho do Meu dia para o mesmo dia
    expect(dataCurtaDaChave("2026-12-04")).toBe(dataCurtaBR(new Date("2026-12-04T13:00:00Z")));
  });

  it("contador: só número e rótulo", () => {
    expect(contadorDoDia(0, 0)).toBeNull();
    expect(contadorDoDia(3, 0)).toBe("3 OS");
    expect(contadorDoDia(3, 1)).toBe("3 OS, 1 concluída");
    expect(contadorDoDia(4, 2)).toBe("4 OS, 2 concluídas");
    expect(contadorDoDia(1, 1)).toBe("1 OS, concluída");
    expect(contadorDoDia(3, 3)).toBe("3 OS, todas concluídas");
    for (const t of [contadorDoDia(3, 1), contadorDoDia(3, 3)]) expect(t).not.toMatch(/·|—|para hoje|na ordem/);
  });
});

describe("estado da linha: rótulo em texto e o tom da barra", () => {
  const agora = new Date("2026-12-04T13:00:00Z").getTime();
  const base = { status: "AGENDADA", pausada: false, prazo: null, agora };

  it("cada estado com o seu rótulo e tom (A18: verde e pulsando só com o cronômetro correndo; pausada e no local, cinza)", () => {
    expect(estadoDaLinha({ ...base, estado: "antes" })).toEqual({ tom: "a-fazer", rotulo: "A fazer", pulsa: false });
    expect(estadoDaLinha({ ...base, estado: "a-caminho" })).toEqual({ tom: "deslocamento", rotulo: "Em deslocamento", pulsa: false });
    expect(estadoDaLinha({ ...base, estado: "chegou" })).toEqual({ tom: "neutra", rotulo: "No local", pulsa: false });
    expect(estadoDaLinha({ ...base, estado: "em-andamento", status: "EM_ANDAMENTO" })).toEqual({ tom: "em-curso", rotulo: "Em andamento", pulsa: true });
    expect(estadoDaLinha({ ...base, estado: "em-andamento", status: "EM_ANDAMENTO", pausada: true })).toEqual({ tom: "neutra", rotulo: "Pausada", pulsa: false });
    expect(estadoDaLinha({ ...base, estado: "concluida", status: "CONCLUIDA" })).toEqual({ tom: "concluida", rotulo: "Concluída", pulsa: false });
    expect(estadoDaLinha({ ...base, estado: "cancelada", status: "CANCELADA" })).toEqual({ tom: "cancelada", rotulo: "Cancelada", pulsa: false });
  });

  it("A18: o prazo não pinta o estado (âmbar e vermelho ficam no texto do prazo, ao lado); o rótulo continua dizendo o estado", () => {
    expect(estadoDaLinha({ ...base, estado: "antes", prazo: "2026-12-01" })).toEqual({ tom: "a-fazer", rotulo: "A fazer", pulsa: false });
    expect(estadoDaLinha({ ...base, estado: "em-andamento", status: "EM_ANDAMENTO", prazo: "2026-12-01" })).toEqual({ tom: "em-curso", rotulo: "Em andamento", pulsa: true });
    expect(estadoDaLinha({ ...base, estado: "antes", prazo: "2026-12-04" }).tom).toBe("a-fazer");
    expect(estadoDaLinha({ ...base, estado: "concluida", status: "CONCLUIDA", prazo: "2026-12-01" }).tom).toBe("concluida");
    expect(estadoDaLinha({ ...base, estado: "cancelada", status: "CANCELADA", prazo: "2026-12-01" }).tom).toBe("cancelada");
    // o atrasado continua sendo a regra do prazo (lib/os/prazo-execucao), só que no texto do prazo da linha
    expect(prazoParaOTecnico({ statusAtividade: "AGENDADA", prazo: "2026-12-01" }, new Date(agora))?.situacao).toBe("ATRASADO");
    expect(prazoParaOTecnico({ statusAtividade: "AGENDADA", prazo: "2026-12-04" }, new Date(agora))?.situacao).toBe("VENCE_HOJE");
  });
});

describe("texto da linha: sem travessão e contagem curta", () => {
  it("endereço sem travessão", () => {
    expect(semTravessao("Av. Paulista, 1000 — São Paulo/SP")).toBe("Av. Paulista, 1000, São Paulo/SP");
    expect(semTravessao("Rua A, 10 – Centro — Campinas/SP")).toBe("Rua A, 10, Centro, Campinas/SP");
    expect(semTravessao("Rua sem traço, 5")).toBe("Rua sem traço, 5");
  });

  it("equipamentos em texto, nunca pílula", () => {
    expect(textoEquipamentos(0)).toBeNull();
    expect(textoEquipamentos(1)).toBe("1 equip.");
    expect(textoEquipamentos(3)).toBe("3 equip.");
  });
});
