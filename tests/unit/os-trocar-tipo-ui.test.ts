// @vitest-environment happy-dom
/** Trocar o Tipo de OS com formulário respondido: o aviso diz o que acontece com as respostas; sem resposta, nada. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AvisoTrocaTipo, respondidosDaAtividade } from "@/components/os/ficha/aviso-troca-tipo";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let raiz: Root; let caixa: HTMLDivElement;
afterEach(() => { act(() => raiz?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); });
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const form = (atividade: string, origem: string, tipo: string, situacao: string) => ({ atividade: { id: atividade, titulo: "Visita" }, origem, tipo, situacao }) as never;
const LISTA = [
  form("a1", "checklist", "Checklist do equipamento", "RESPONDIDO"), form("a1", "formulario_equipamento", "Higienização", "RESPONDIDO"),
  form("a1", "formulario_equipamento", "Higienização", "EM_ANDAMENTO"), form("a1", "formulario_atividade", "Vistoria", "NAO_RESPONDIDO"), form("a2", "formulario_atividade", "Laudo", "RESPONDIDO"),
];

describe("Trocar o tipo com formulário respondido", () => {
  it("conta só o formulário desta atividade que tem resposta, uma vez por nome", () => {
    expect(respondidosDaAtividade(LISTA, "a1")).toEqual(["Higienização"]);
    expect(respondidosDaAtividade(LISTA, "a3")).toEqual([]);
  });
  it("só confere e avisa depois da troca", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ formularios: LISTA }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa);
    const pintar = (trocou: boolean) => act(async () => { raiz.render(createElement(AvisoTrocaTipo, { osId: "os1", atividadeId: "a1", trocou })); });
    await pintar(false); await esperar();
    expect(f).not.toHaveBeenCalled();
    await pintar(true); await esperar();
    expect(caixa.textContent).toBe("Já respondido: Higienização. As respostas continuam em Formulários e no relatório. O novo tipo pode pedir outro formulário para concluir.");
    await pintar(false);
    expect(caixa.textContent).toBe("");
  });
});
