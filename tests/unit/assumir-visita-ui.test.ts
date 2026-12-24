// @vitest-environment happy-dom
/** Assumir visita (24/12) no Hoje: a lista da equipe, um toque, o pedido sem sinal, o Desfazer e a recusa. Dados fictícios. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pedidoDaVisita, type VisitaDaEquipe } from "@/lib/tecnico/assumir-visita";

const tec = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/components/tecnico/contexto", () => ({ useTecnico: () => tec.atual }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const V = (id: string, extra: Partial<VisitaDaEquipe> = {}): VisitaDaEquipe => ({ atividadeId: id, osNumero: `OS-${id}`, hora: "14:00", cliente: "Padaria Fictícia", unidade: null, cidade: "Campinas", tipoOs: "Preventiva", colega: { id: "tB", nome: "Bruno" }, assumida: false, ...extra });
let fila: any[] = [], raiz: Root, caixa: HTMLDivElement;
const mudou = vi.fn();
const motor = {
  banco: { filaDaAtividade: vi.fn(async (id: string) => fila.filter((o) => o.atividadeId === id)) },
  registrar: vi.fn(async () => []), retirarPendentes: vi.fn(async () => true), descartar: vi.fn(async () => true),
};
async function mostrar(visitas: VisitaDaEquipe[] | undefined, listaEm = 100) {
  const { VisitasDaEquipe } = await import("@/components/tecnico/visitas-da-equipe");
  await act(async () => { raiz.render(createElement(VisitasDaEquipe, { visitas, fila, listaEm, onMudou: mudou })); });
}
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const tocar = async (s: string) => { expect($(s), s).toBeTruthy(); await act(async () => { $(s)!.click(); }); };

beforeEach(() => { fila = []; vi.clearAllMocks(); tec.atual = { motor, usuario: { podeGravar: true } }; caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa); });
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); });

describe("Visitas da equipe", () => {
  it("empresa que não ligou (sem a lista): nada aparece; só leitura também não", async () => {
    await mostrar(undefined); expect(caixa.innerHTML).toBe("");
    tec.atual.usuario.podeGravar = false;
    await mostrar([V("a")]); expect(caixa.innerHTML).toBe("");
  });

  it("nasce fechada; aberta, diz com quem está e um toque em Assumir manda o pedido", async () => {
    await mostrar([V("a"), V("b")]);
    expect($("[data-abrir-equipe]")!.textContent).toContain("Visitas da equipe (2)");
    expect($("[data-visita-equipe]")).toBeNull();
    await tocar("[data-abrir-equipe]");
    expect($("[data-visita-equipe='a'] [data-com-quem]")!.textContent).toBe("Com Bruno");
    await tocar("[data-visita-equipe='a'] [data-acao-visita='assumir']");
    expect(motor.registrar).toHaveBeenCalledWith([{ tipo: "assumirVisita", atividadeId: "a", osNumero: "OS-a", dados: { deTecnicoId: "tB" } }]);
  });

  it("sem sinal: fica pendente, à vista, e o Desfazer tira o pedido do aparelho", async () => {
    fila = [{ seq: 7, tipo: "assumirVisita", atividadeId: "a", estado: "pendente" }];
    await mostrar([V("a")]);
    expect($("[data-visita-equipe='a'] [data-com-quem]")!.textContent).toBe("Assumida, aguardando sinal");
    await tocar("[data-acao-visita='desfazer']");
    expect(motor.retirarPendentes).toHaveBeenCalledWith([7]);
    expect(motor.registrar).not.toHaveBeenCalled();
  });

  it("já assumida no servidor: Desfazer manda a devolução", async () => {
    await mostrar([V("a", { assumida: true })]);
    expect($("[data-com-quem]")!.textContent).toBe("Assumida de Bruno");
    await tocar("[data-acao-visita='desfazer']");
    expect(motor.registrar).toHaveBeenCalledWith([{ tipo: "devolverVisita", atividadeId: "a", osNumero: "OS-a", dados: {} }]);
  });

  it("recusada na volta do sinal: o motivo fica na tela, a visita segue com o colega e a lista é pedida de novo", async () => {
    fila = [{ seq: 7, tipo: "assumirVisita", atividadeId: "a", estado: "pendente" }];
    await mostrar([V("a")]);
    fila = [{ seq: 7, tipo: "assumirVisita", atividadeId: "a", osNumero: "OS-a", estado: "erro", erro: "Esta visita já passou para outro técnico." }];
    await mostrar([V("a")]);
    expect(mudou).toHaveBeenCalledTimes(1);
    expect($("[role='alert']")!.textContent).toContain("OS-a: Esta visita já passou para outro técnico.");
    expect($("[data-assumida]")).toBeNull();
    await tocar("[role='alert'] button");
    expect(motor.descartar).toHaveBeenCalledWith(7);
  });

  it("o pedido antigo sai da fila na hora em que o novo é confirmado: a lista é pedida de novo mesmo assim", async () => {
    fila = [{ seq: 1, tipo: "assumirVisita", atividadeId: "a", estado: "enviada" }, { seq: 2, tipo: "assumirVisita", atividadeId: "b", estado: "pendente" }];
    await mostrar([V("a"), V("b")]); expect(mudou).not.toHaveBeenCalled();
    fila = [{ seq: 2, tipo: "assumirVisita", atividadeId: "b", estado: "enviada" }];
    await mostrar([V("a"), V("b")]); expect(mudou).toHaveBeenCalledTimes(1);
  });

  it("com sinal bom, o pedido sobe antes de a tela vê-lo esperando: a lista é pedida de novo", async () => {
    await mostrar([V("a")]);
    fila = [{ seq: 1, tipo: "assumirVisita", atividadeId: "a", estado: "enviada" }];
    await mostrar([V("a")]); expect(mudou).toHaveBeenCalledTimes(1);
    fila = []; await mostrar([V("a")]); expect(mudou).toHaveBeenCalledTimes(1);
  });

  it("o pedido confirmado vale até a lista nova descer", () => {
    const o = { tipo: "assumirVisita", atividadeId: "a", estado: "enviada", enviadaEm: 200 };
    expect(pedidoDaVisita([o], "a", 100)).toBe(o);
    expect(pedidoDaVisita([o], "a", 300)).toBeNull();
  });
});
