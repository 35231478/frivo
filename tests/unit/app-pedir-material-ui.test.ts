// @vitest-environment happy-dom
/**
 * "Pedir material" na área de Materiais: só um atalho para a pausa por "Falta de peça/material". Grava a mesma operação do
 * menu Mais opções › Pausar atividade, com sinal e sem sinal; não aparece quando a pausa não é possível.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MOTIVOS_PADRAO, motivoDeMaterial } from "@/lib/pausas/regras";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", () => ({ toast: avisos.toast, confirmar: avisos.confirmar }));
const acesso = vi.hoisted(() => ({ podeGravar: true }));
vi.mock("@/components/tecnico/contexto", () => ({
  useTecnico: () => ({ usuario: { podeGravar: acesso.podeGravar }, motor: { baixarLista: async () => ({ dados: { produtos: [] } }), banco: { ler: async () => null } } }),
  useTecnicoOpcional: () => null, irPara: vi.fn(), voltarPara: vi.fn(),
}));
vi.mock("@/components/tecnico/captura", () => ({ BotaoDitar: () => null, BotaoFoto: () => null, Miniatura: () => null, ObservacaoVoz: () => null }));

let root: Root | null = null, caixa: HTMLDivElement | null = null;
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = (ms = 20) => new Promise((ok) => setTimeout(ok, ms));
async function desmontar() { await act(async () => root?.unmount()); caixa?.remove(); root = null; document.body.innerHTML = ""; }
async function clicar(s: string) { expect($(s), s).toBeTruthy(); await act(async () => { $(s)!.click(); await esperar(); }); }

const MOTIVOS = MOTIVOS_PADRAO.map((m, i) => ({ id: `m${i + 1}`, nome: m.nome, tipo: m.tipo, pedeTexto: m.pedeTexto }));
const tela = (extra: Record<string, unknown> = {}) => ({
  atividade: { id: "a1", titulo: "Corretiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "os1", numero: "OS-1", status: "EM_ANDAMENTO", clienteId: "c1", unidadeId: null },
  bloqueada: false, pausa: null, equipamentos: [], adicionais: [], materiais: [], ...extra,
}) as any;
async function abrir(x = tela(), r: any = { motivosPausa: MOTIVOS }, aoPedir?: () => void) {
  const registrar = vi.fn(async (_ops: any[]) => {});
  const { MateriaisUsados } = await import("@/components/tecnico/materiais");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(MateriaisUsados, { x, r, registrar, aoPedir })); await esperar(); });
  return registrar;
}
const sinal = (tem: boolean) => Object.defineProperty(navigator, "onLine", { configurable: true, get: () => tem });
beforeEach(() => { avisos.toast.mockClear(); acesso.podeGravar = true; sinal(true); });
afterEach(async () => { await desmontar(); sinal(true); });

describe("Pedir material: atalho da pausa por falta de material", () => {
  it.each([[true, "Atividade pausada."], [false, "Pausa salva. Sobe quando houver sinal."]])("com sinal %s: abre com o motivo marcado e grava a mesma pausa", async (tem, aviso) => {
    sinal(tem);
    const aoPedir = vi.fn();
    const registrar = await abrir(tela(), undefined, aoPedir);
    expect(texto($("[data-pedir-material]"))).toBe("Pedir material");
    expect($("[data-pedir-material]")!.className).toContain("touch-target");
    await clicar("[data-pedir-material]");
    expect(document.body.textContent).toContain("Pausar atividade");
    expect($("[data-motivo-pausa='Falta de peça/material']")!.getAttribute("aria-checked")).toBe("true");
    expect(registrar).not.toHaveBeenCalled(); // o toque no atalho não grava nada
    await clicar("[data-confirmar-pausa]");
    expect(registrar).toHaveBeenCalledTimes(1);
    const ops = registrar.mock.calls[0][0];
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ tipo: "pausar", atividadeId: "a1", dados: { motivoId: "m1", motivo: "Falta de peça/material", impedimento: true, observacao: null } });
    expect(avisos.toast.mock.calls.map((c) => c[0])).toEqual([aviso]);
    expect(aoPedir).toHaveBeenCalledTimes(1);
    expect($("[data-modal-pausar]")).toBeNull();
  });

  it("não aparece onde a pausa não é possível: a fazer, já pausada, OS encerrada, só consulta; o 'Adicionar material' não muda", async () => {
    const casos: [any, boolean][] = [
      [tela({ atividade: { id: "a1", titulo: "", status: "AGENDADA", tipoOs: null } }), true],
      [tela({ pausa: { clientId: "c", motivo: "x", impedimento: true, inicio: new Date().toISOString() } }), true],
      [tela({ bloqueada: true }), false],
    ];
    for (const [x, adiciona] of casos) {
      await abrir(x);
      expect($("[data-pedir-material]")).toBeNull();
      expect(!!$("[data-novo-material]")).toBe(adiciona);
      await desmontar();
    }
    acesso.podeGravar = false;
    await abrir();
    expect($("[data-pedir-material]")).toBeNull();
  });

  it("o motivo: o padrão; na empresa que renomeou, o impedimento de peça ou material; sem nenhum, a folha pede o motivo", async () => {
    const m = (nome: string, tipo: "IMPEDIMENTO" | "INTERVALO" = "IMPEDIMENTO") => ({ id: nome, nome, tipo, pedeTexto: false });
    expect(motivoDeMaterial(MOTIVOS)?.nome).toBe("Falta de peça/material");
    expect(motivoDeMaterial([m("Cliente ausente"), m("Aguardando peças")])?.nome).toBe("Aguardando peças");
    expect(motivoDeMaterial([m("Buscar material", "INTERVALO"), m("Cliente ausente")])).toBeNull();
    await abrir(tela(), { motivosPausa: [m("Cliente ausente")] });
    await clicar("[data-pedir-material]");
    expect(texto($("[data-falta-pausa]"))).toBe("Escolha o motivo da pausa.");
  });
});
