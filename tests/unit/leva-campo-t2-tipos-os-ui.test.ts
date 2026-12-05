// @vitest-environment happy-dom
/**
 * Leva de campo 05/12, T2 (13) — no cadastro do tipo de OS (escritório), a seção "App do técnico": no tipo NOVO o
 * nome sugere as abas (vistoria, higienização…) até alguém mexer nelas; no tipo que já existe vale o que está gravado.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/configuracoes/tipos-os", useSearchParams: () => new URLSearchParams() }));

let root: Root | null = null; let caixa: HTMLDivElement;
afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); root = null; });

let estado: Record<string, string> = {};
let setNome: (n: string) => void = () => {};

async function montar(item: unknown, inicial: Record<string, string>) {
  const { SecaoAppTipoOs } = await import("@/components/cadastros/telas/tipos-os");
  const { CADASTROS, GRUPO_APP_TIPO_OS } = await import("@/lib/cadastros/registro");
  const campos = CADASTROS["tipos-os"].campos.filter((c) => c.grupo === GRUPO_APP_TIPO_OS);
  function Form() {
    const [valores, setValores] = useState<Record<string, string>>(inicial);
    estado = valores;
    setNome = (n) => setValores((v) => ({ ...v, nome: n }));
    return createElement(SecaoAppTipoOs, { campos, valores, item: item as never, bloqueado: () => false, mudar: (k: string, v: string) => setValores((o) => ({ ...o, [k]: v })) });
  }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(Form)); });
}
const PADRAO = { nome: "", etapasEquipamento: "ANTES_DEPOIS", abaMateriais: "true", checklistGeral: "true" };

describe("T2 (13): cadastro do tipo de OS — a seção do app do técnico", () => {
  it("os três campos estão no grupo 'App do técnico'", async () => {
    await montar(null, PADRAO);
    expect(document.querySelector("[data-secao-app-tipo-os]")).toBeTruthy();
    expect(document.body.textContent).toContain("Abas do equipamento no app");
    expect(document.body.textContent).toContain("Aba Materiais no app");
    expect(document.body.textContent).toContain("Usar o checklist geral");
  });
  it("tipo novo: 'Vistoria' sugere Fotos / Checklist, sem Materiais e sem o checklist geral", async () => {
    await montar(null, PADRAO);
    await act(async () => { setNome("Vistoria técnica"); });
    expect(estado).toMatchObject({ etapasEquipamento: "FOTOS", abaMateriais: "false", checklistGeral: "false" });
    await act(async () => { setNome("Higienização"); });
    expect(estado).toMatchObject({ etapasEquipamento: "ANTES_DEPOIS", abaMateriais: "true", checklistGeral: "true" });
  });
  it("tipo que já existe: o nome não muda nada (vale o gravado)", async () => {
    await montar({ id: "t1", ativo: true }, { ...PADRAO, nome: "Manutenção" });
    await act(async () => { setNome("Vistoria"); });
    expect(estado).toMatchObject({ etapasEquipamento: "ANTES_DEPOIS", abaMateriais: "true", checklistGeral: "true" });
  });
});
