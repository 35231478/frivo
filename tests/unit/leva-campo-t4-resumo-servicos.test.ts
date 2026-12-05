/**
 * Leva campo 05/12 — "Detalhe do T4": o RESUMO DOS SERVIÇOS por equipamento (lib/relatorio-os/resumo-servicos).
 * UMA função pura: o app do técnico (Concluir atividade) e o relatório da sessão do Escritório (R4) usam a mesma.
 */
import { describe, expect, it } from "vitest";
import { resumoDosServicos, totaisDoResumo, type EquipamentoNoResumo } from "@/lib/relatorio-os/resumo-servicos";

let n = 0;
const eq = (extra: Partial<EquipamentoNoResumo> = {}): EquipamentoNoResumo => ({
  id: `e${++n}`, nome: `Equipamento ${n}`, tipo: "Split Hi-Wall", capacidade: "12000", marca: "LG", atendido: true, ...extra,
});

describe("resumo dos serviços — totais", () => {
  it("'15 equipamentos atendidos · 2 com atenção' (parados e não atendidos só quando há)", () => {
    const lista = [
      ...Array.from({ length: 13 }, () => eq()),
      eq({ atencoes: [{ item: "Filtro", observacao: "muito sujo" }] }),
      eq({ foraDaFaixa: ["Pressão de sucção 95 psi — abaixo do esperado (115–140 psi)"] }),
    ];
    const r = resumoDosServicos(lista);
    expect(r.totais).toBe("15 equipamentos atendidos · 2 com atenção");
    expect(r.texto.split("\n")[0]).toBe("15 equipamentos atendidos · 2 com atenção");
    expect(r.contagem).toEqual({ total: 15, atendidos: 15, atencao: 2, parados: 0, naoAtendidos: 0 });

    const comTudo = resumoDosServicos([eq(), eq({ parado: true, observacao: "compressor queimado" }), eq({ atendido: false, observacao: "sala trancada" }), eq({ atendido: false })]);
    expect(comTudo.totais).toBe("2 equipamentos atendidos · 1 parado · 2 não atendidos");
    expect(totaisDoResumo({ total: 1, atendidos: 1, atencao: 0, parados: 0, naoAtendidos: 0 })).toBe("1 equipamento atendido");
    expect(resumoDosServicos([]).texto).toBe("");
  });
});

describe("resumo dos serviços — cada linha", () => {
  it("sala/ambiente + setor primeiro, depois tipo, capacidade e marca, e a situação", () => {
    const r = resumoDosServicos([eq({ ambiente: "Sala 101", setor: "Bloco A" })]);
    expect(r.linhas.map((l) => l.texto)).toEqual(["Sala 101, Bloco A: Split Hi-Wall 12.000 BTU/h LG. Normal."]);
  });

  it("o texto do técnico, SEM o prefixo 'Atenção em' e sem repetir o nome do item; a observação do equipamento também", () => {
    const r = resumoDosServicos([eq({
      ambiente: "Sala 2", setor: "Bloco A",
      atencoes: [
        { item: "Filtro de ar", observacao: "Filtro de ar: muito sujo, trocar na próxima" },
        { item: "Dreno e bandeja", observacao: "bandeja com lodo." },
        { item: "Isolamento térmico", observacao: null },
      ],
      observacao: "Cliente pediu orçamento da troca do dreno",
    })]);
    const linha = r.linhas[0].texto;
    expect(linha).toBe("Sala 2, Bloco A: Split Hi-Wall 12.000 BTU/h LG. Atenção: muito sujo, trocar na próxima; bandeja com lodo; Isolamento térmico; Cliente pediu orçamento da troca do dreno.");
    expect(r.texto).not.toMatch(/Atenção em/);
    expect(linha).not.toMatch(/Filtro de ar/);
    expect(linha).not.toMatch(/Dreno e bandeja/);
  });

  it("não repete o mesmo texto (observação do item igual à do equipamento)", () => {
    const r = resumoDosServicos([eq({ ambiente: "Sala 1", atencoes: [{ item: "Dreno", observacao: "dreno entupido" }], observacao: "Dreno entupido." })]);
    expect(r.linhas[0].texto).toBe("Sala 1: Split Hi-Wall 12.000 BTU/h LG. Atenção: dreno entupido.");
  });

  it("não atendido com o motivo (sem motivo, só a situação)", () => {
    const r = resumoDosServicos([eq({ ambiente: "Sala 3", setor: "Bloco C", atendido: false, observacao: "sala trancada" }), eq({ ambiente: "Sala 4", setor: "Bloco C", atendido: false })]);
    expect(r.linhas.map((l) => l.texto)).toEqual([
      "Sala 3, Bloco C: Split Hi-Wall 12.000 BTU/h LG. Não atendido: sala trancada.",
      "Sala 4, Bloco C: Split Hi-Wall 12.000 BTU/h LG. Não atendido.",
    ]);
  });

  it("parado: a situação e o que foi encontrado", () => {
    const r = resumoDosServicos([eq({ ambiente: "Sala 7", setor: "Bloco B", tipo: "Cassete", capacidade: "36000", marca: "Daikin", parado: true, observacao: "compressor queimado" })]);
    expect(r.linhas[0]).toMatchObject({ situacao: "PARADO", texto: "Sala 7, Bloco B: Cassete 36.000 BTU/h Daikin. Parado: compressor queimado." });
  });

  it("equipamento sem setor: só a sala; sem sala nem setor, o nome do equipamento abre a linha", () => {
    const r = resumoDosServicos([
      eq({ ambiente: "Recepção" }),
      eq({ nome: "Split Hi-Wall 12.000 BTU/h LG" }),
      eq({ nome: "Split da diretoria", tipo: "Split", capacidade: null, marca: "Elgin" }),
    ]);
    expect(r.linhas.map((l) => l.texto)).toEqual([
      "Recepção: Split Hi-Wall 12.000 BTU/h LG. Normal.",
      // o nome já diz o tipo, a capacidade e a marca: não repete
      "Split Hi-Wall 12.000 BTU/h LG. Normal.",
      "Split da diretoria: Split Elgin. Normal.",
    ]);
    expect(r.linhas.every((l) => l.setor === null)).toBe(true);
  });

  it("sem sala e com setor: o nome do equipamento no lugar da sala; a sala igual ao setor não se repete", () => {
    const r = resumoDosServicos([
      eq({ nome: "Split Sala 1", ambiente: null, setor: "Bloco A" }),
      eq({ nome: "Split Sala 2", ambiente: "Bloco A", setor: "Bloco A" }),
    ]);
    expect(r.linhas.map((l) => l.texto)).toEqual([
      "Split Sala 1, Bloco A: Split Hi-Wall 12.000 BTU/h LG. Normal.",
      "Split Sala 2, Bloco A: Split Hi-Wall 12.000 BTU/h LG. Normal.",
    ]);
  });

  it("no app: o retrato com o setor e sem a sala (local = o setor) não vira 'Bloco A, Bloco A'", async () => {
    const { equipamentoNoResumo } = await import("@/lib/tecnico/conclusao-os");
    const e: any = {
      feito: true, observacao: null, itens: [], respostas: {}, fotos: [],
      equipamento: { id: "x", titulo: "Split Sala 1", fabricante: "Daikin S4", local: "Bloco A", ambiente: null, setor: "Bloco A", marca: "Daikin", capacidade: "12000", tipo: { nome: "Split Hi-Wall" } },
    };
    expect(resumoDosServicos([equipamentoNoResumo(e)]).linhas[0].texto).toBe("Split Sala 1, Bloco A: Split Hi-Wall 12.000 BTU/h Daikin. Normal.");
  });
});

describe("resumo dos serviços — ordem e agrupamento", () => {
  it("com atenção primeiro, depois os normais, cada bloco agrupado por setor (sem setor por último); não atendidos no fim", () => {
    const lista = [
      eq({ ambiente: "Sala 1", setor: "Bloco B" }),
      eq({ ambiente: "Sala 2", atendido: false, observacao: "sem acesso" }),
      eq({ ambiente: "Sala 3", setor: "Bloco A", atencoes: [{ item: "Filtro", observacao: "muito sujo" }] }),
      eq({ ambiente: "Sala 4" }),
      eq({ ambiente: "Sala 5", setor: "Bloco A" }),
      eq({ ambiente: "Sala 6", setor: "Bloco B", atencoes: [{ item: "Dreno", observacao: "entupido" }] }),
      eq({ ambiente: "Sala 7", setor: "Bloco B" }),
      eq({ ambiente: "Sala 8", setor: "Bloco A", parado: true, observacao: "não liga" }),
      eq({ ambiente: "Sala 9", setor: "Bloco 10" }),
      eq({ ambiente: "Sala 10", setor: "Bloco 2" }),
    ];
    const r = resumoDosServicos(lista);
    expect(r.linhas.map((l) => `${l.situacao} ${l.texto.split(":")[0]}`)).toEqual([
      // problemas: Bloco A (o parado antes da atenção), depois Bloco B
      "PARADO Sala 8, Bloco A",
      "ATENCAO Sala 3, Bloco A",
      "ATENCAO Sala 6, Bloco B",
      // normais por setor (ordem natural: Bloco 2 antes de Bloco 10), sem setor por último; dentro do setor, a ordem recebida
      "NORMAL Sala 10, Bloco 2",
      "NORMAL Sala 9, Bloco 10",
      "NORMAL Sala 5, Bloco A",
      "NORMAL Sala 1, Bloco B",
      "NORMAL Sala 7, Bloco B",
      "NORMAL Sala 4",
      // não atendidos com o motivo
      "NAO_ATENDIDO Sala 2",
    ]);
    expect(r.texto.split("\n")[0]).toBe("9 equipamentos atendidos · 2 com atenção · 1 parado · 1 não atendido");
    expect(r.texto.split("\n").at(-1)).toBe("Sala 2: Split Hi-Wall 12.000 BTU/h LG. Não atendido: sem acesso.");
  });
});

describe("resumo dos serviços — muitos equipamentos (limite do campo)", () => {
  it("passando do limite, os normais viram uma linha por setor; ainda longo, corta e diz quantos ficaram de fora", () => {
    const muitos = [
      eq({ ambiente: "Sala 1", setor: "Bloco A", atencoes: [{ item: "Filtro", observacao: "muito sujo" }] }),
      ...Array.from({ length: 40 }, (_, i) => eq({ ambiente: `Sala ${i + 2}`, setor: i % 2 ? "Bloco B" : "Bloco A" })),
    ];
    expect(resumoDosServicos(muitos).linhas).toHaveLength(41);
    const curto = resumoDosServicos(muitos, { limite: 400 });
    expect(curto.texto.length).toBeLessThanOrEqual(400);
    expect(curto.texto.split("\n")).toEqual([
      "41 equipamentos atendidos · 1 com atenção",
      "Sala 1, Bloco A: Split Hi-Wall 12.000 BTU/h LG. Atenção: muito sujo.",
      "Bloco A: 20 equipamentos normais.",
      "Bloco B: 20 equipamentos normais.",
    ]);

    const problemas = Array.from({ length: 30 }, (_, i) => eq({ ambiente: `Sala ${i + 1}`, setor: "Bloco A", atencoes: [{ item: "Filtro", observacao: "muito sujo" }] }));
    const cortado = resumoDosServicos(problemas, { limite: 500 });
    expect(cortado.texto.length).toBeLessThanOrEqual(500);
    const ultimas = cortado.texto.split("\n");
    expect(ultimas[0]).toBe("30 equipamentos atendidos · 30 com atenção");
    expect(ultimas.at(-1)).toBe(`… e mais ${30 - cortado.linhas.length}.`);
    expect(cortado.linhas.length).toBeGreaterThan(0);
  });
});
