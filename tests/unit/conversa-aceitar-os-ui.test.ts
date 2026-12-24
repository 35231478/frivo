// @vitest-environment happy-dom
/** Conversa do WhatsApp (24/12): a OS aberta dali e ainda pendente tem "Aceitar e agendar", sem procurar na lista. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;

const vinculo = (status: string) => ({ id: "v1", tipo: "os", alvoId: "os1", numero: "OS-1", chamado: "OS-1", status, descricao: "Não gela", como: "ABRIU", prevista: null, criadoEm: "2026-12-24T13:00:00.000Z" });
async function montar(status: string, permissoes = permissoesTotais(), role = "ADMIN") {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ vinculos: [vinculo(status)], motivo: null, reclamacao: false, acoes: { verOs: true, verOrcamentos: true, abrir: true, vincular: true, anexar: true, desvincularOs: true, desvincularOrcamento: true, criarOrcamento: false } }), { status: 200 })));
  const [{ PainelOsDaConversa }, { PermissoesProvider }] = await Promise.all([import("@/components/atendimento/painel-os"), import("@/components/providers/permissoes-provider")]);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => { root!.render(createElement(PermissoesProvider, { role, permissoes, children: createElement(PainelOsDaConversa, { conversaId: "k1", clienteId: "c1", aoMudar: () => {} }) } as any)); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  expect($('[data-vinculo-numero="OS-1"]')).toBeTruthy();
}

describe("a OS pendente na conversa", () => {
  it("leva ao aceite dela", async () => {
    await montar("AGUARDANDO_ATENDIMENTO");
    expect($("[data-aceitar-da-conversa]")!.getAttribute("href")).toBe("/solicitacoes?id=os1&aceitar=1");
    expect($("[data-aceitar-da-conversa]")!.textContent).toContain("Aceitar e agendar");
  });
  it("já agendada, ou para quem não edita OS, não aparece", async () => {
    await montar("AGENDADA");
    expect($("[data-aceitar-da-conversa]")).toBeNull();
    act(() => root!.unmount()); document.body.innerHTML = "";
    await montar("AGUARDANDO_ATENDIMENTO", montarPermissoes({ ordens: ["visualizar"], atendimento: ["atender"] }), "OPERADOR");
    expect($("[data-aceitar-da-conversa]")).toBeNull();
  });
});
