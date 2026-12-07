// @vitest-environment happy-dom
/**
 * Varredura do app (g2: a tela da OS e o Concluir). O atendido com pendência (g2-01 a g2-03): o que falta já era
 * calculado e não aparecia — agora aparece no chip, na linha da aba e o Próximo não aponta para ele. A regra do que
 * conta como concluído não muda.
 */
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { proximoEquipamento, sobraAFazer, equipamentosAFazer } from "@/lib/tecnico/offline/estado";
import { estadoDoEquipamento, faltaNoAtendido } from "@/lib/tecnico/estado-do-equipamento";
import { contarAndamento } from "@/lib/tecnico/topo-os";
import type { EquipamentoTela, ExecucaoTela } from "@/lib/tecnico/offline/tipos";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const info = (id: string, ambiente: string) => ({
  id, titulo: `Split ${ambiente}`, descricao: "Split — 12.000 BTU/h", tag: null, local: null, marca: "LG", setor: "Bloco A", ambiente,
});
const SEM_FALTA = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, ambiente: string, e: Partial<EquipamentoTela> = {}) =>
  ({ vinculoId: id, feito: false, completo: false, observacao: null, equipamento: info(id, ambiente), itens: [], respostas: {}, fotos: [], formulario: null, faltas: SEM_FALTA, ...e }) as unknown as EquipamentoTela;
const ITEM = { texto: "Dreno desobstruído", ativo: true, tipoResposta: "OK_ATENCAO", grandeza: null };
/** A Sala 101 da demo: atendida, marcada Normal, mas falta a foto de um item (Falta 1) e as fotos mínimas */
const sala101 = equip("s101", "Sala 101", {
  feito: true, completo: false, itens: [ITEM] as never, faltas: { ...SEM_FALTA, semFoto: ["Dreno desobstruído"] } as never,
  fotosFaltam: { antes: { tem: 0, minimo: 1 }, depois: { tem: 0, minimo: 1 } },
});
const sala102 = equip("s102", "Sala 102");
const sala103 = equip("s103", "Sala 103", { feito: true, completo: true });
const x = { equipamentos: [sala101, sala102, sala103] } as unknown as ExecucaoTela;

describe("g2-01: o chip diz o que falta no atendido", () => {
  it("as duas faltas já calculadas (o checklist e as fotos mínimas); a regra do 'Feito' não muda", () => {
    expect(estadoDoEquipamento(sala101)).toBe("andamento");
    expect(faltaNoAtendido(sala101)).toEqual(["Falta 1", "Sem foto de antes e de depois"]);
    // a fazer, não atendido e feito: nada a mostrar
    expect(faltaNoAtendido(sala102)).toEqual([]);
    expect(faltaNoAtendido(equip("n", "Sala 9", { observacao: "trancada" }))).toEqual([]);
    expect(faltaNoAtendido(sala103)).toEqual([]);
    // só as fotos mínimas
    expect(faltaNoAtendido(equip("f", "Sala 8", { feito: true, completo: true, fotosFaltam: { antes: { tem: 0, minimo: 1 }, depois: { tem: 1, minimo: 1 } } }))).toEqual(["Sem foto de antes"]);
  });

  let root: Root | undefined; let caixa: HTMLDivElement | undefined;
  afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); root = undefined; });

  it("no cartão: a primeira falta no chip (neutro, no lugar de 'Em andamento'), a outra numa linha; Atenção fica no chip", async () => {
    const { MioloEquipamento } = await import("@/components/tecnico/cartao-equipamento");
    caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa);
    await act(async () => {
      root!.render(createElement("div", null,
        createElement("div", { "data-caso": "andamento" }, createElement(MioloEquipamento, { equipamento: sala101.equipamento, estado: "andamento", falta: faltaNoAtendido(sala101) })),
        createElement("div", { "data-caso": "atencao" }, createElement(MioloEquipamento, { equipamento: sala101.equipamento, estado: "atencao", falta: ["Falta 1"] })),
        createElement("div", { "data-caso": "feito" }, createElement(MioloEquipamento, { equipamento: sala103.equipamento, estado: "feito", falta: [] }))));
    });
    const caso = (k: string) => document.querySelector(`[data-caso=${k}]`)!;
    const chip = caso("andamento").querySelector("[data-chip-estado]")!;
    expect(chip.getAttribute("data-chip-estado")).toBe("pendente");
    expect(chip.textContent).toBe("Falta 1");
    expect(chip.className).toContain("bg-surface-alt");
    expect(chip.className).not.toMatch(/acento|atencao|atrasado|ok-/);
    expect([...caso("andamento").querySelectorAll("[data-falta-equip]")].map((e) => e.textContent)).toEqual(["Sem foto de antes e de depois"]);
    expect(caso("atencao").querySelector("[data-chip-estado]")!.textContent).toBe("Atenção");
    expect([...caso("atencao").querySelectorAll("[data-falta-equip]")].map((e) => e.textContent)).toEqual(["Falta 1"]);
    expect(caso("feito").querySelector("[data-chip-estado]")!.textContent).toBe("Feito");
    expect(caso("feito").querySelector("[data-falta-equip]")).toBeNull();
    // g2-09: o QR/TAG é código, sem tabular-nums
    expect(document.body.innerHTML).not.toContain("tabular-nums");
  });
});

describe("g2-02: o contador continua só com o completo; o atendido com pendência conta à parte", () => {
  it("0 de 3 completos com a Sala 101 atendida: 1 com pendência", () => {
    expect(contarAndamento([sala101, sala102])).toEqual({ comecados: 1, completos: 0, comPendencia: 1 });
    expect(contarAndamento(x.equipamentos)).toEqual({ comecados: 2, completos: 1, comPendencia: 1 });
  });
});

describe("g2-06/g2-07: o topo e o (i) não repetem o título", () => {
  it("mesmoTexto ignora caixa, acento, pontuação e espaços", async () => {
    const { mesmoTexto } = await import("@/components/tecnico/os-moldura");
    expect(mesmoTexto("Preventiva do Bloco A", "preventiva do bloco a.")).toBe(true);
    expect(mesmoTexto("Manutenção  Preventiva", "Manutencao preventiva")).toBe(true);
    expect(mesmoTexto("Preventiva do Bloco A", "Manutenção Preventiva")).toBe(false);
    expect(mesmoTexto("", "")).toBe(false);
    expect(mesmoTexto(null, undefined)).toBe(false);
  });
});

describe("g2-03: o Próximo da OS aponta para o que ainda não foi atendido", () => {
  it("na OS: a Sala 102 (não a 101, já atendida); sem intocado, nenhum (o Concluir lista o que falta)", () => {
    expect(proximoEquipamento(x, null)).toBe("s102");
    const soPendente = { equipamentos: [sala101, sala103] } as unknown as ExecucaoTela;
    expect(proximoEquipamento(soPendente, null)).toBeNull();
    // a regra do "a fazer" (Faltam N, sobra a fazer) não muda: a 101 continua a fazer
    expect(equipamentosAFazer(soPendente).map((e) => e.equipamento.id)).toEqual(["s101"]);
    expect(sobraAFazer(soPendente, "s103")).toBe(true);
  });
  it("no equipamento: primeiro o intocado; sem ele, o atendido incompleto, como antes", () => {
    expect(proximoEquipamento(x, "s103")).toBe("s101"); // nada depois da 103: volta ao atendido incompleto
    const comDepois = { equipamentos: [equip("s100", "Sala 100", { feito: true, completo: true }), sala101, sala102] } as unknown as ExecucaoTela;
    expect(proximoEquipamento(comDepois, "s100")).toBe("s102");
    const soAtendido = { equipamentos: [equip("s100", "Sala 100", { feito: true, completo: true }), sala101] } as unknown as ExecucaoTela;
    expect(proximoEquipamento(soAtendido, "s100")).toBe("s101");
  });
});
