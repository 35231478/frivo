import { describe, expect, it } from "vitest";
import { proximoDaSequencia, setorInicial, sugestoesSala, sugestoesSetor, usosDaTela, type UsoNome } from "@/lib/tecnico/sugestoes-local";
import { usosParaRetrato } from "@/lib/execucao/cadastro-campo";

const dia = (d: number, h = 12) => new Date(Date.UTC(2026, 11, d, h)).toISOString();
// o local do print app-07: dois "Contêiner 02 fundo", três "Contêiner 03 Quadra", salas antigas em ordem alfabética
const LOCAL: UsoNome[] = [
  { id: "a1", setor: "Administrativo", ambiente: "Almoxarifado", em: dia(1) },
  { id: "a2", setor: "Administrativo", ambiente: "Arquivo", em: dia(1) },
  { id: "a3", setor: "Administrativo", ambiente: "Recepção", em: dia(2) },
  { id: "q1", setor: "Quadra", ambiente: "Contêiner 03 Quadra", em: dia(5) },
  { id: "q2", setor: "Quadra", ambiente: "Contêiner 03 Quadra", em: dia(5) },
  { id: "q3", setor: "Quadra", ambiente: "Contêiner 03 Quadra", em: dia(6) },
  { id: "f1", setor: "Pátio", ambiente: "Contêiner 01 fundo", em: dia(10) },
  { id: "f2", setor: "Pátio", ambiente: "Contêiner 02 fundo", em: dia(10, 13) },
];

describe("app-07: próximo da sequência", () => {
  it("o último número sobe um, com os zeros", () => {
    expect(proximoDaSequencia("Contêiner 02 fundo")).toBe("Contêiner 03 fundo");
    expect(proximoDaSequencia("Sala 01")).toBe("Sala 02");
    expect(proximoDaSequencia("Sala 9")).toBe("Sala 10");
    expect(proximoDaSequencia("Recepção")).toBeNull();
  });
});

describe("app-07: sugestões de Sala", () => {
  it("a primeira é o próximo do último nome usado; depois o último e o penúltimo; depois os mais usados (não a ordem alfabética)", () => {
    expect(sugestoesSala(LOCAL, "", "").slice(0, 5)).toEqual(["Contêiner 03 fundo", "Contêiner 02 fundo", "Contêiner 01 fundo", "Contêiner 03 Quadra", "Recepção"]);
  });
  it("nesta OS vem antes do resto do local, mesmo mais antigo", () => {
    const usos = [...LOCAL, { id: "os1", setor: "Administrativo", ambiente: "Sala 01", em: dia(3), nestaOs: true }];
    expect(sugestoesSala(usos, "", "").slice(0, 3)).toEqual(["Sala 02", "Sala 01", "Contêiner 02 fundo"]);
  });
  it("o próximo é o primeiro livre (o 02 já existe: vai o 03)", () => {
    const usos = [{ id: "n", setor: "Pátio", ambiente: "Contêiner 01 fundo", em: dia(12) }, ...LOCAL];
    expect(sugestoesSala(usos, "", "Pátio")[0]).toBe("Contêiner 03 fundo");
  });
  it("só as salas do Setor escolhido (maiúscula e acento à parte)", () => {
    expect(sugestoesSala(LOCAL, "", "patio")).toEqual(["Contêiner 03 fundo", "Contêiner 02 fundo", "Contêiner 01 fundo"]);
    expect(sugestoesSala(LOCAL, "", "Administrativo")).toEqual(["Recepção", "Almoxarifado", "Arquivo"]);
    expect(sugestoesSala(LOCAL, "", "Setor novo")).toEqual([]);
  });
  it("filtra pelo digitado: começa com primeiro, depois contém; o igual ao digitado sai", () => {
    expect(sugestoesSala(LOCAL, "cont", "")).toEqual(["Contêiner 03 fundo", "Contêiner 02 fundo", "Contêiner 01 fundo", "Contêiner 03 Quadra"]);
    expect(sugestoesSala(LOCAL, "fundo", "")).toEqual(["Contêiner 03 fundo", "Contêiner 02 fundo", "Contêiner 01 fundo"]);
    // um nome inteiro que o local já usa não filtra: os outros continuam para trocar
    expect(sugestoesSala(LOCAL, "Recepção", "Administrativo")).toEqual(["Almoxarifado", "Arquivo"]);
    expect(sugestoesSala(LOCAL, "Sala nova", "")).toEqual([]);
  });
});

describe("app-07: Setor", () => {
  it("sugestões: os 2 últimos, depois os mais usados", () => {
    expect(sugestoesSetor(LOCAL, "")).toEqual(["Pátio", "Quadra", "Administrativo"]);
    expect(sugestoesSetor(LOCAL, "qu")).toEqual(["Quadra"]);
    expect(sugestoesSetor(LOCAL, "pátio")).toEqual(["Quadra", "Administrativo"]);
  });
  it("abre com o último usado nesta OS; nada nesta OS: vazio", () => {
    expect(setorInicial(LOCAL)).toBe("");
    expect(setorInicial([...LOCAL, { id: "x", setor: "Quadra", ambiente: "Sala 1", em: dia(1), nestaOs: true }, { id: "y", setor: "Pátio", ambiente: null, em: dia(2), nestaOs: true }])).toBe("Pátio");
  });
});

describe("app-07: os usos da tela", () => {
  it("os cadastros da fila desta atividade são os mais novos, nesta OS, na ordem em que foram feitos", () => {
    const usos = usosDaTela(LOCAL, [], [
      { equipamento: { id: "f2", setor: "Pátio", ambiente: "Contêiner 02 fundo" } },
      { equipamento: { id: "novo1", setor: "Pátio", ambiente: "Contêiner 03 fundo" }, pendente: true },
      { equipamento: { id: "novo2", setor: "Pátio", ambiente: "Contêiner 04 fundo" }, pendente: true },
    ], null, Date.UTC(2026, 11, 19));
    expect(usos.filter((u) => u.nestaOs).map((u) => u.id)).toEqual(["novo1", "novo2"]);
    expect(sugestoesSala(usos, "", "Pátio")[0]).toBe("Contêiner 05 fundo");
    expect(setorInicial(usos)).toBe("Pátio");
  });
  it("retrato antigo (sem usos): os equipamentos do local, sem data", () => {
    const usos = usosDaTela(undefined, [{ id: "e1", setor: "A", ambiente: "Sala 1" }], [], { setores: ["B"], ambientes: ["Recepção"] });
    expect(usos).toEqual([{ id: "e1", setor: "A", ambiente: "Sala 1" }, { setor: "B" }, { ambiente: "Recepção" }]);
    expect(sugestoesSetor(usos, "")).toEqual(["A", "B"]);
  });
  it("o servidor manda o mais recente primeiro, só os com sala ou setor, e marca os desta OS", () => {
    const u = usosParaRetrato([
      { id: "a", setor: " Pátio ", localizacao: "Sala 1", criadoEm: new Date(dia(1)) },
      { id: "b", setor: null, localizacao: "  ", criadoEm: new Date(dia(3)) },
      { id: "c", setor: null, localizacao: "Sala 2", criadoEm: new Date(dia(2)) },
    ], new Set(["c"]));
    expect(u).toEqual([
      { id: "c", setor: null, ambiente: "Sala 2", em: dia(2), nestaOs: true },
      { id: "a", setor: "Pátio", ambiente: "Sala 1", em: dia(1) },
    ]);
  });
});
