// @vitest-environment happy-dom
/**
 * O dia do técnico (01/01): a OS reaberta pelo escritório voltava como "Pausada por reabertura da OS", sem o porquê. O
 * técnico retomava e procurava no local o que tinha ficado errado.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/components/tecnico/contexto", async (orig) => ({
  ...(await orig<typeof import("@/components/tecnico/contexto")>()),
  useTecnico: () => ({ config: { exibirDadosCliente: true }, usuario: { podeGravar: true }, estado: {}, motor: null }),
}));
vi.mock("@/components/tecnico/simultaneas", () => ({ useLiberarParaIniciar: () => async () => true }));
vi.mock("@/components/tecnico/antes-de-comecar", () => ({ BlocoAntesDeComecar: () => null }));
import { CartaoParado } from "@/components/tecnico/inicio-dia";
import { TopoOs } from "@/components/tecnico/os-moldura";

const MOTIVO = "Voltou a pingar água na sala";
const c = {
  atividadeId: "a1", osId: "os1", osNumero: "OS-0001", titulo: "Corretiva", status: "EM_ANDAMENTO", prioridade: "NORMAL", hora: "14:00", cliente: "Escola Exemplo",
  unidade: null, endereco: null, rota: null, equipamentos: 0, atendidos: 0, descricao: "Vazamento de água", iniciadaEm: "2026-11-11T14:00:00.000Z",
  pausa: { clientId: "reabertura:1", motivo: "Reabertura da OS", inicio: "2026-11-11T16:00:00.000Z", impedimento: false, observacao: MOTIVO }, motivoReabertura: MOTIVO,
} as any;
const topo = (x: { status?: string; pausa?: unknown }, cartao = c) => createElement(TopoOs, {
  r: { cartao } as any, agora: Date.parse("2026-11-12T15:00:00Z"), previa: false,
  x: { atividade: { id: "a1", titulo: "Corretiva", status: x.status ?? "EM_ANDAMENTO", tipoOs: null }, os: { id: "os1", numero: "OS-0001" }, equipamentos: [], pausa: x.pausa ?? null } as any,
});
let raiz: Root; let caixa: HTMLDivElement;
beforeEach(() => { caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa); });
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); });
const ver = async (el: React.ReactElement, sel: string) => { await act(async () => { raiz.render(el); }); return caixa.querySelector(sel)?.textContent ?? null; };

describe("a OS reaberta diz ao técnico por que voltou", () => {
  it("no cartão do Meu dia, ao lado do Retomar", async () => {
    expect(await ver(createElement(CartaoParado, { c, fila: [] }), "[data-linha-parado]")).toMatch(/^OS reaberta: voltou a pingar água na sala · desde /);
  });
  it("na OS retomada, antes do pedido original; parada, o motivo fica no cartão da pausa; concluída, sai", async () => {
    const sel = "[data-motivo-reabertura]";
    expect(await ver(topo({}), sel)).toBe(`Motivo da reabertura${MOTIVO}`);
    expect(caixa.textContent!.indexOf(MOTIVO)).toBeLessThan(caixa.textContent!.indexOf("Vazamento de água"));
    expect(await ver(topo({ pausa: c.pausa }), sel)).toBeNull();
    expect(await ver(topo({ status: "CONCLUIDA" }), sel)).toBeNull();
    expect(await ver(topo({}, { ...c, motivoReabertura: undefined }), sel)).toBeNull();
  });
});
