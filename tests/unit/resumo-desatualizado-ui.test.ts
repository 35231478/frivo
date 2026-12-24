// @vitest-environment happy-dom
/**
 * "Resumo desatualizado" (24/12) no cartão Resumo da OS: o aviso diz qual equipamento chegou depois da conclusão, um
 * toque atualiza, o aviso some e a lista de atividades recebe o texto novo. Quem só visualiza vê o aviso, sem o botão.
 */
import { createElement as h, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResumoDaOs } from "@/components/os/ficha/resumo-os";
import { EVENTO_RESUMO_ATUALIZADO } from "@/lib/os/resumo-desatualizado";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let edita = true;
vi.mock("@/components/providers/permissoes-provider", () => ({ usePermissoes: () => ({ pode: () => edita }) }));
let raiz: Root, tela: HTMLDivElement, pedidos: string[];
const $ = (s: string) => tela.querySelector<HTMLElement>(s);
const resposta = (d: unknown) => ({ ok: true, json: async () => d });

beforeEach(() => {
  edita = true; pedidos = [];
  tela = document.body.appendChild(document.createElement("div")); raiz = createRoot(tela);
  vi.stubGlobal("fetch", vi.fn(async (_: string, o: { body: string }) => {
    pedidos.push(o.body);
    return JSON.parse(o.body).acao === "atualizar"
      ? resposta({ resumo: "Os dois chillers atendidos.", editado: false, desatualizados: [], atividades: [{ id: "a1", resumo: "2 equipamentos atendidos." }] })
      : resposta({ resumo: "Chiller 2 não atendido.", editado: false, desatualizados: [{ atividadeId: "a1", titulo: "Preventiva", equipamentos: ["Chiller 2, Central"] }] });
  }));
});
afterEach(() => { act(() => raiz.unmount()); tela.remove(); vi.unstubAllGlobals(); });
const abrir = async (onAtualizado?: () => void) => { await act(async () => { raiz.render(h(ResumoDaOs, { os: { id: "os1", resumo: "Chiller 2 não atendido.", atividades: [] }, onAtualizado })); }); await act(async () => {}); };

describe("Resumo desatualizado", () => {
  it("avisa com o equipamento, sem trocar o texto; um toque atualiza e avisa a lista de atividades", async () => {
    const ouvidos: any[] = [], onAtualizado = vi.fn();
    const ouvir = (e: Event) => ouvidos.push((e as CustomEvent).detail);
    window.addEventListener(EVENTO_RESUMO_ATUALIZADO, ouvir);
    await abrir(onAtualizado);
    expect($("[data-resumo-desatualizado]")!.textContent).toContain("Resumo desatualizado");
    expect($("[data-resumo-desatualizado]")!.textContent).toContain("Registro recebido depois da conclusão: Chiller 2, Central.");
    expect($("[data-resumo-texto]")!.textContent).toBe("Chiller 2 não atendido.");
    await act(async () => { $("[data-resumo-atualizar]")!.click(); });
    expect(pedidos.map((p) => JSON.parse(p))).toEqual([{}, { acao: "atualizar" }]);
    expect($("[data-resumo-desatualizado]")).toBeNull();
    expect($("[data-resumo-texto]")!.textContent).toBe("Os dois chillers atendidos.");
    expect(ouvidos).toEqual([{ osId: "os1", atividade: { id: "a1", resumo: "2 equipamentos atendidos." } }]);
    expect(onAtualizado).toHaveBeenCalledTimes(1);
    window.removeEventListener(EVENTO_RESUMO_ATUALIZADO, ouvir);
  });

  it("quem só visualiza vê o aviso, sem o botão", async () => {
    edita = false;
    await abrir();
    expect($("[data-resumo-desatualizado]")).not.toBeNull();
    expect($("[data-resumo-atualizar]")).toBeNull();
  });
});
