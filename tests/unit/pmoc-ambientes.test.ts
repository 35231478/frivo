/**
 * PMOC — AMBIENTES CLIMATIZADOS, as regras puras (lib/pmoc-ambientes):
 *  - o ambiente acha os equipamentos pelo par setor + localização, sem diferença de maiúsculas, acento e espaços;
 *    setor vazio é igual a setor nenhum; sem localização, o setor faz as vezes do ambiente;
 *  - a capacidade escrita no cadastro vira BTU/h ("12.000 BTU/h", "12k", "3 TR"…); a ilegível fica fora da soma e é apontada;
 *  - os totais (área, com a marca da estimada, e ocupantes) e as sugestões pelos equipamentos, sem repetir.
 * Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import {
  ambienteDoEquipamento, ambienteSchema, capacidadeBtuh, capacidadeInstalada, chaveAmbiente, equipamentosDoAmbiente, linhasDosAmbientes, numeroBR,
  sugestoesDeAmbientes, textoArea, textoBtuh, totaisDosAmbientes, type AmbienteDados, type EquipamentoDoAmbiente,
} from "@/lib/pmoc-ambientes";

const eq = (id: string, setor: string | null, localizacao: string | null, capacidade: string | null = "12000", patrimonio: string | null = id.toUpperCase()): EquipamentoDoAmbiente =>
  ({ id, patrimonio, nome: `Split ${id}`, marca: "LG", modelo: "S4", capacidade, setor, localizacao });
const amb = (id: string, nome: string, setor = "", extra: Partial<AmbienteDados> = {}): AmbienteDados => ({
  id, nome, setor, areaM2: null, areaEstimada: false, ocupantesFixos: null, ocupantesFlutuantes: null, atividade: null, cargaTermicaBtuh: null, ...extra,
});

describe("o par setor + localização", () => {
  it("compara sem acento, sem maiúsculas e sem espaços sobrando; setor nulo, vazio e em branco são o mesmo", () => {
    expect(chaveAmbiente({ setor: " Bloco  Á ", nome: "RECEPÇÃO " })).toBe(chaveAmbiente({ setor: "bloco a", nome: "recepcao" }));
    expect(chaveAmbiente({ setor: null, nome: "Sala 1" })).toBe(chaveAmbiente({ setor: "  ", nome: "sala 1" }));
    expect(chaveAmbiente({ setor: "Bloco A", nome: "Sala 1" })).not.toBe(chaveAmbiente({ setor: "Bloco B", nome: "Sala 1" }));
  });

  it("o ambiente do equipamento: a localização com o setor; sem localização, o setor; sem nenhum, nenhum", () => {
    expect(ambienteDoEquipamento({ setor: " Bloco A ", localizacao: " Recepção " })).toEqual({ setor: "Bloco A", nome: "Recepção" });
    expect(ambienteDoEquipamento({ setor: null, localizacao: "Recepção" })).toEqual({ setor: "", nome: "Recepção" });
    expect(ambienteDoEquipamento({ setor: "Diretoria", localizacao: "" })).toEqual({ setor: "", nome: "Diretoria" });
    expect(ambienteDoEquipamento({ setor: null, localizacao: "  " })).toBeNull();
  });

  it("os equipamentos do ambiente: acento, maiúscula e setor nulo não separam; setor diferente separa", () => {
    const lista = [
      eq("q1", "Bloco A", "Recepção"), eq("q2", "BLOCO A", "recepcao"), eq("q3", "Bloco B", "Recepção"),
      eq("q4", null, "Auditório"), eq("q5", "", "AUDITORIO"), eq("q6", "Diretoria", null), eq("q7", null, null),
    ];
    expect(equipamentosDoAmbiente({ setor: "bloco a", nome: "RECEPÇÃO" }, lista).map((e) => e.id)).toEqual(["q1", "q2"]);
    expect(equipamentosDoAmbiente({ setor: "", nome: "Auditório" }, lista).map((e) => e.id)).toEqual(["q4", "q5"]);
    expect(equipamentosDoAmbiente({ setor: null, nome: "auditorio" }, lista).map((e) => e.id)).toEqual(["q4", "q5"]);
    expect(equipamentosDoAmbiente({ setor: "", nome: "Diretoria" }, lista).map((e) => e.id)).toEqual(["q6"]);
    expect(equipamentosDoAmbiente({ setor: "Bloco C", nome: "Recepção" }, lista)).toEqual([]);
  });
});

describe("a capacidade em BTU/h", () => {
  it.each([
    ["12000", 12000], ["12.000", 12000], ["12,000", 12000], ["12.000 BTU/h", 12000], ["12.000 btu/h", 12000], ["18.000 btus", 18000], ["9000BTU", 9000],
    ["24000 Btu/hr", 24000], ["12k", 12000], ["12 K", 12000], ["12 kBTU/h", 12000], ["3 TR", 36000], ["3tr", 36000], ["7,5 TR", 90000], ["1.5 TR", 18000],
    ["  60.000  ", 60000], ["1.234.567", 1234567],
  ])("%s → %d", (texto, btuh) => expect(capacidadeBtuh(texto)).toBe(btuh));

  it.each([[null], [""], ["   "], ["3"], ["12 TR inverter"], ["split 12000"], ["doze mil"], ["0"], ["0 TR"], ["12kTR"], ["abc BTU"]])("%s → ilegível (null)", (texto) => {
    expect(capacidadeBtuh(texto)).toBeNull();
  });

  it("a soma deixa de fora a vazia e a ilegível e diz quais são", () => {
    const c = capacidadeInstalada([eq("q1", null, "Sala", "12.000 BTU/h"), eq("q2", null, "Sala", "3 TR"), eq("q3", null, "Sala", "grande"), eq("q4", null, "Sala", null, null)]);
    expect(c.btuh).toBe(48000);
    expect(c.naoSomados).toEqual([{ id: "q3", rotulo: "Q3", capacidade: "grande" }, { id: "q4", rotulo: "Split q4", capacidade: null }]);
    expect(capacidadeInstalada([eq("q1", null, "Sala", "?")]).btuh).toBeNull();
    expect(capacidadeInstalada([]).btuh).toBeNull();
  });
});

describe("as linhas, os totais e as sugestões", () => {
  const equipamentos = [eq("ac-1", "Bloco A", "Recepção", "12000"), eq("ac-2", "bloco a", "RECEPCAO", "9.000 BTU/h"), eq("ac-3", null, "Sala de reunião", "3 TR"), eq("ac-4", "Bloco A", "Copa", "x")];

  it("cada ambiente com as TAGs e a capacidade instalada, em ordem de setor e nome", () => {
    const linhas = linhasDosAmbientes([amb("a2", "Recepção", "Bloco A"), amb("a1", "Sala de reunião"), amb("a3", "Depósito")], equipamentos);
    expect(linhas.map((l) => [l.nome, l.equipamentos, l.capacidade.btuh])).toEqual([
      ["Depósito", [], null], ["Sala de reunião", ["AC-3"], 36000], ["Recepção", ["AC-1", "AC-2"], 21000],
    ]);
  });

  it("os totais: a área soma só a informada e lembra se alguma foi estimada; ocupantes vazios contam zero", () => {
    expect(totaisDosAmbientes([
      amb("a1", "A", "", { areaM2: 20.5, ocupantesFixos: 4, ocupantesFlutuantes: 10 }),
      amb("a2", "B", "", { areaM2: 30.25, areaEstimada: true, ocupantesFixos: 2 }),
      amb("a3", "C", "", { ocupantesFlutuantes: 5 }),
    ])).toEqual({ areaM2: 50.75, areaEstimada: true, ocupantesFixos: 6, ocupantesFlutuantes: 15 });
    expect(totaisDosAmbientes([amb("a1", "A")])).toEqual({ areaM2: null, areaEstimada: false, ocupantesFixos: 0, ocupantesFlutuantes: 0 });
    // A estimada sem área não marca o total
    expect(totaisDosAmbientes([amb("a1", "A", "", { areaEstimada: true }), amb("a2", "B", "", { areaM2: 10 })]).areaEstimada).toBe(false);
  });

  it("sugere um ambiente por par ainda não cadastrado (com a escrita do primeiro equipamento), sem repetir", () => {
    expect(sugestoesDeAmbientes([], equipamentos)).toEqual([
      { setor: "", nome: "Sala de reunião" }, { setor: "Bloco A", nome: "Copa" }, { setor: "Bloco A", nome: "Recepção" },
    ]);
    expect(sugestoesDeAmbientes([{ setor: "BLOCO A", nome: "recepcao" }, { setor: null, nome: "sala de reuniao" }], equipamentos)).toEqual([{ setor: "Bloco A", nome: "Copa" }]);
    expect(sugestoesDeAmbientes([], [eq("x", null, null)])).toEqual([]);
  });
});

describe("o formulário", () => {
  it("números do jeito brasileiro", () => {
    expect([numeroBR("42,5"), numeroBR("1.234,5"), numeroBR("12.5"), numeroBR("1.200"), numeroBR(""), numeroBR(null)]).toEqual([42.5, 1234.5, 12.5, 1200, null, null]);
    expect(numeroBR("12a")).toBeNaN();
    expect([textoBtuh(36000), textoBtuh(null), textoArea(25.5), textoArea(120), textoArea(null)]).toEqual(["36.000", "—", "25,5", "120", "—"]);
  });

  it("o esquema limpa o texto, exige o nome e não aceita negativo nem fração de pessoa; sem área, nada é estimado", () => {
    const ok = ambienteSchema.parse({ nome: "  Recepção  ", setor: null, areaM2: 12.345, areaEstimada: true, ocupantesFixos: 3, atividade: "  " });
    expect(ok).toEqual({ nome: "Recepção", setor: "", areaM2: 12.35, areaEstimada: true, ocupantesFixos: 3, ocupantesFlutuantes: null, atividade: null, cargaTermicaBtuh: null });
    expect(ambienteSchema.parse({ nome: "Sala", areaEstimada: true }).areaEstimada).toBe(false);
    for (const [corpo, msg] of [
      [{ nome: "  " }, "Informe o nome do ambiente."], [{}, "Informe o nome do ambiente."], [{ nome: "Sala", areaM2: -1 }, "Área: não pode ser negativa. Informe zero ou mais."],
      [{ nome: "Sala", ocupantesFixos: 2.5 }, "Ocupantes fixos: número inteiro."], [{ nome: "Sala", cargaTermicaBtuh: "12000" }, "Carga térmica: informe um número."],
    ] as const) {
      const r = ambienteSchema.safeParse(corpo);
      expect(r.success, JSON.stringify(corpo)).toBe(false);
      if (!r.success) expect(r.error.issues[0].message).toBe(msg);
    }
  });
});
