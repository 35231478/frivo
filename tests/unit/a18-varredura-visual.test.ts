// @vitest-environment happy-dom
/**
 * A18 (pedido do Edione): o equipamento na lista e no "Próximo" (a sala em letra grande; embaixo bloco · tipo · marca,
 * sem repetir o tipo; agrupada por bloco e na ordem do relatório), o "Em andamento" verde com o ponto pulsando (só CSS,
 * parado com "reduzir movimento") e a cor do tipo de OS numa barra fina.
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  cabecalhoDoBloco, destinoDoProximo, gruposPorBloco, linhaDoEquipamento, ordemNoApp, posicaoNoApp, ROTULO_SEM_BLOCO, salaEBloco, textoDaLinha, textoPosicao,
} from "@/lib/tecnico/equipamento-na-lista";
import { proximoEquipamento, sobraAFazer } from "@/lib/tecnico/offline/estado";
import type { EquipamentoTela, ExecucaoTela } from "@/lib/tecnico/offline/tipos";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const info = (id: string, o: Record<string, unknown> = {}) => ({
  id, titulo: "Split Hi-Wall — 12.000 BTU/h", descricao: "Split Hi-Wall — 12.000 BTU/h", tag: null, local: null, marca: "SPRINGER", setor: null, ambiente: null, ...o,
});
const equip = (id: string, o: Record<string, unknown> = {}, e: Partial<EquipamentoTela> = {}) =>
  ({ vinculoId: id, feito: false, completo: false, observacao: null, equipamento: info(id, o), itens: [], respostas: {}, fotos: [], formulario: null, faltas: { semResposta: [], semFoto: [], semObservacao: [], formulario: null }, ...e }) as unknown as EquipamentoTela;

describe("a linha do equipamento", () => {
  it("a sala em cima; embaixo o bloco, o tipo com a capacidade (sem travessão) e a marca padronizada — o tipo não se repete", () => {
    const l = linhaDoEquipamento(info("a", { setor: "Bloco A", ambiente: "Sala 101", tag: "AC-07" }) as never);
    expect(l).toEqual({ sala: "Sala 101", bloco: "Bloco A", nome: null, tipo: "Split Hi-Wall 12.000 BTU/h", tipoCurto: "Split 12.000", marca: "Springer", tag: "AC-07" });
    expect(textoDaLinha(l)).toBe("Bloco A · Split Hi-Wall 12.000 BTU/h · Springer");
    // na lista agrupada, o bloco já está no título do grupo: não se repete na linha
    expect(textoDaLinha(l, { semBloco: true })).toBe("Split Hi-Wall 12.000 BTU/h · Springer");
  });

  it("sem sala: o nome (o tipo com a capacidade) é o texto grande e não volta embaixo", () => {
    const l = linhaDoEquipamento(info("a", { setor: "Bloco A" }) as never);
    expect(l.sala).toBe("Split Hi-Wall, 12.000 BTU/h");
    expect(l.tipo).toBeNull();
    expect(textoDaLinha(l)).toBe("Bloco A · Springer");
  });

  it("nada se perde: o nome próprio que diz algo além da sala e do tipo aparece; o que só repete, não", () => {
    expect(linhaDoEquipamento(info("a", { ambiente: "Sala 1", titulo: "Evaporadora 2" }) as never).nome).toBe("Evaporadora 2");
    expect(linhaDoEquipamento(info("a", { ambiente: "Recepção", titulo: "Split Recepção", descricao: "Split" }) as never).nome).toBeNull();
    const l = linhaDoEquipamento(info("a", { ambiente: "Sala 1", setor: "Bloco A", titulo: "Evaporadora 2" }) as never);
    expect(textoDaLinha(l)).toBe("Bloco A · Evaporadora 2 · Split Hi-Wall 12.000 BTU/h · Springer");
    // o tipo e a sala dentro do nome não contam como nome: "Split Sala 1" com o tipo "Split Sala 1" na "Sala 1"
    expect(linhaDoEquipamento(info("a", { ambiente: "Sala 1", titulo: "Split Sala 1", descricao: "Split Sala 1" }) as never).nome).toBeNull();
    // nem o tipo sem a capacidade: "Split Sala 110" na "Sala 110", tipo "Split — 18.000 BTU/h" (o cadastro de sempre)
    expect(linhaDoEquipamento(info("a", { ambiente: "Sala 110", titulo: "Split Sala 110", descricao: "Split — 18.000 BTU/h" }) as never).nome).toBeNull();
    expect(linhaDoEquipamento(info("a", { ambiente: "Diretoria", titulo: "Split novo da diretoria", descricao: "Split — 24.000 BTU/h" }) as never).nome).toBe("Split novo da diretoria");
    // …mas o número que distingue dois iguais na mesma sala, sim
    expect(linhaDoEquipamento(info("a", { ambiente: "Sala", titulo: "Split Sala 2", descricao: "Split" }) as never).nome).toBe("Split Sala 2");
  });

  it("QA-16 — sala igual ao bloco no cadastro: o texto grande é o equipamento, não o bloco repetido", () => {
    const l = linhaDoEquipamento(info("a", { setor: "Recepção", ambiente: "recepção" }) as never);
    expect(l.sala).toBe("Split Hi-Wall, 12.000 BTU/h");
    expect(l.bloco).toBe("Recepção");
    expect(textoDaLinha(l)).toBe("Recepção · Springer");
    expect(textoDaLinha(l, { semBloco: true })).toBe("Springer");
  });

  it("retrato antigo (sem setor e ambiente separados): lê o local 'sala · bloco'", () => {
    expect(salaEBloco({ titulo: "x", descricao: "x", tag: null, local: "Sala 3 · Bloco C", marca: null } as never)).toEqual({ sala: "Sala 3", bloco: "Bloco C" });
  });
});

describe("a ordem e os grupos", () => {
  const lista = [
    equip("b10", { setor: "Bloco B", ambiente: "Sala 10" }),
    equip("copa", { ambiente: "Copa" }),
    equip("b2", { setor: "Bloco B", ambiente: "Sala 2" }),
    equip("a1", { setor: "Bloco A", ambiente: "Sala 1" }),
  ];

  it("a ordem do relatório (bloco, sala em ordem natural, nome); sem bloco no fim — a mesma para a lista, a posição e o Próximo", () => {
    expect(ordemNoApp(lista).map((e) => e.equipamento.id)).toEqual(["a1", "b2", "b10", "copa"]);
    expect(posicaoNoApp(lista, "b10")).toEqual({ posicao: 3, total: 4 });
    expect(textoPosicao(1, 7)).toBe("1 de 7");
    const x = { equipamentos: lista } as unknown as ExecucaoTela;
    expect(proximoEquipamento(x, "a1")).toBe("b2");
    expect(proximoEquipamento(x, "b10")).toBe("copa");
    expect(destinoDoProximo(x, "b2")).toMatchObject({ posicao: 2, total: 4, linha: { sala: "Sala 2", bloco: "Bloco B" } });
  });

  it("item 17: sempre agrupada por bloco (ordem natural); o grupo 'Sem bloco' no fim, ou o único quando não há bloco", () => {
    const g = gruposPorBloco(lista);
    expect(g.map((x) => [x.bloco, x.itens.map((e) => e.equipamento.id)])).toEqual([["Bloco A", ["a1"]], ["Bloco B", ["b2", "b10"]], [null, ["copa"]]]);
    // Varredura g2-12: "Sem setor", o nome combinado no padrão visual (e o da lista da unidade)
    expect(ROTULO_SEM_BLOCO).toBe("Sem setor");
    // um bloco só continua agrupado (o cabeçalho com o progresso aparece igual), em ordem natural (Sala 2 antes de 10)
    expect(gruposPorBloco([lista[0], lista[2]]).map((x) => [x.bloco, x.itens.map((e) => e.equipamento.id)])).toEqual([["Bloco B", ["b2", "b10"]]]);
    // a empresa que não usa bloco: um grupo só, "Sem bloco"
    expect(gruposPorBloco([lista[1]]).map((x) => x.bloco)).toEqual([null]);
    // g2-12: sem maiúsculas gritadas
    expect(cabecalhoDoBloco("Bloco ADM", 2, 6)).toBe("Bloco ADM · 2 de 6");
    expect(cabecalhoDoBloco(null, 0, 3)).toBe("Sem setor · 0 de 3");
  });

  it("no último, 'Concluir atividade' só quando não sobra outro a fazer (o pulado faz voltar à lista)", () => {
    const feito = { feito: true, completo: true };
    const x = { equipamentos: [equip("a1", { setor: "A", ambiente: "1" }, feito), equip("b2", { setor: "B", ambiente: "2" })] } as unknown as ExecucaoTela;
    expect(proximoEquipamento(x, "b2")).toBeNull();
    expect(sobraAFazer(x, "b2")).toBe(false);
    const comPulado = { equipamentos: [equip("a1", { setor: "A", ambiente: "1" }), equip("b2", { setor: "B", ambiente: "2" })] } as unknown as ExecucaoTela;
    expect(proximoEquipamento(comPulado, "b2")).toBeNull();
    expect(sobraAFazer(comPulado, "b2")).toBe(true);
    // o marcado como não atendido não sobra (o técnico já decidiu)
    const naoAtendido = { equipamentos: [equip("a1", { setor: "A", ambiente: "1" }, { observacao: "trancado" }), equip("b2", { setor: "B", ambiente: "2" })] } as unknown as ExecucaoTela;
    expect(sobraAFazer(naoAtendido, "b2")).toBe(false);
  });
});

describe("o estado e a cor do tipo", () => {
  let root: Root | undefined; let caixa: HTMLDivElement | undefined;
  afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); root = undefined; });
  const montar = async (el: ReturnType<typeof createElement>) => {
    caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa);
    await act(async () => { root!.render(el); });
  };

  it("'Em andamento': verde e o ponto pulsa; 'Pausada': cinza, com o motivo, sem pulsar", async () => {
    const { PontoEstado } = await import("@/components/tecnico/estado-linha");
    await montar(createElement("div", null,
      createElement(PontoEstado, { tom: "em-curso", rotulo: "Em andamento", pulsa: true, "data-caso": "andamento" }),
      createElement(PontoEstado, { tom: "neutra", rotulo: "Pausada", detalhe: "Almoço", "data-caso": "pausada" })));
    const andamento = document.querySelector("[data-caso=andamento]")!;
    expect(andamento.className).toContain("text-success-700");
    expect(andamento.querySelector("[data-ponto-estado]")!.className).toContain("ponto-pulsando");
    const pausada = document.querySelector("[data-caso=pausada]")!;
    expect(pausada.className).toContain("text-ink-muted");
    expect(pausada.querySelector("[data-ponto-estado]")!.className).not.toContain("ponto-pulsando");
    expect(pausada.querySelector("[data-detalhe-estado]")!.textContent).toBe("Almoço");
    expect(pausada.textContent).toBe("Pausada Almoço");
  });

  it("o pulso é só CSS e para com 'reduzir movimento'", () => {
    const css = readFileSync("app/globals.css", "utf8");
    expect(css).toMatch(/@keyframes pontoPulso/);
    expect(css).toMatch(/\.ponto-pulsando::after\s*\{[^}]*animation:\s*pontoPulso/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.ponto-pulsando::after\s*\{[^}]*animation:\s*none/);
  });

  it("a cor do tipo de OS é uma barra fina (não ponto); tipo sem cor, sem barra", async () => {
    const { BarraTipo } = await import("@/components/tecnico/identidade-os");
    await montar(createElement("div", null, createElement(BarraTipo, { cor: "#0EA5E9" }), createElement(BarraTipo, { cor: null })));
    const barras = document.querySelectorAll<HTMLElement>("[data-barra-tipo]");
    expect(barras).toHaveLength(1);
    expect(barras[0].className).toContain("w-[4px]");
    expect(barras[0].className).toContain("inset-y-0");
    expect(barras[0].style.backgroundColor).not.toBe("");
    expect(barras[0].getAttribute("data-cor-tipo")).toBe("#0EA5E9");
    expect(barras[0].className).not.toContain("rounded-full"); // barra, não ponto
  });
});
