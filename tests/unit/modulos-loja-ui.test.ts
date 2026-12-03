// @vitest-environment happy-dom
/**
 * Loja de Módulos — PR 11, o acabamento da tela (Configurações › Conta › Módulos) num DOM de verdade:
 *  - os cartões por área, na ordem das áreas, cada módulo com gate em exatamente um lugar;
 *  - cada cartão diz do que depende e o que leva junto ao desligar;
 *  - desligado com a dependência desligada: "Ligar" travado, dizendo o que ligar antes — e nada vai ao servidor;
 *  - a confirmação de desligar diz o que acontece E o que continua (o texto do catálogo), e o aviso da cascata;
 *  - religar não religa quem caiu junto, e o aviso diz quais continuam desligados.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AREAS_DA_LOJA, ModulosClient, type ModuloLinha } from "@/components/config/modulos-client";
import { MODULOS_COM_GATE, moduloCatalogo } from "@/lib/modulos/catalogo";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/configuracoes",
  useSearchParams: () => new URLSearchParams(),
}));
const perguntas: any[] = [];
const resposta = { sim: true };
const avisos: string[] = [];
vi.mock("@/components/ui/avisos", () => ({
  confirmar: async (o: any) => { perguntas.push(o); return resposta.sim; },
  toast: (m: string) => { avisos.push(m); },
}));

let caixa: HTMLDivElement;
let raiz: Root;
const pedidos: { metodo: string; corpo: any }[] = [];

beforeEach(() => {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
  perguntas.length = 0;
  avisos.length = 0;
  pedidos.length = 0;
  resposta.sim = true;
});
afterEach(() => {
  act(() => raiz.unmount());
  caixa.remove();
  vi.unstubAllGlobals();
});

/** Todos os módulos que a Loja oferece, do catálogo de verdade; `desligados` vêm desligados */
const linhas = (desligados: string[] = []): ModuloLinha[] => MODULOS_COM_GATE.map((id) => {
  const m = moduloCatalogo(id)!;
  return { id, nome: m.nome, descricao: m.descricao, icone: m.icone, dependeDe: m.dependeDe ?? [], ativo: !desligados.includes(id), alteradoEm: null, alteradoPor: null };
});
const responder = (porMetodo: Record<string, any>) => {
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: any) => {
    pedidos.push({ metodo: init?.method ?? "GET", corpo: init?.body ? JSON.parse(init.body) : null });
    const d = porMetodo[init?.method ?? "GET"] ?? {};
    return { ok: d.ok !== false, json: async () => d.json ?? {} } as any;
  }));
};
const tela = (inicial: ModuloLinha[], podeEditar = true) => act(() => { raiz.render(createElement(ModulosClient, { inicial, podeEditar })); });
const cartao = (id: string) => caixa.querySelector(`[data-modulo="${id}"]`)!;
const botao = (id: string) => cartao(id).querySelector("[data-alternar-modulo]") as HTMLButtonElement | null;
const em = (id: string, sel: string) => cartao(id).querySelector(sel)?.textContent ?? null;

describe("os cartões por área", () => {
  it("cada módulo com gate aparece uma vez, na área do catálogo, e as áreas seguem a ordem da Loja", () => {
    tela(linhas());
    const areas = [...caixa.querySelectorAll("[data-area]")].map((s) => s.getAttribute("data-area"));
    expect(areas).toEqual(AREAS_DA_LOJA.map((a) => a.id).filter((a) => areas.includes(a)));
    expect(areas).toEqual(expect.arrayContaining(["operacao", "comercial", "financeiro", "equipe", "campo"]));
    for (const id of MODULOS_COM_GATE) {
      const lugares = caixa.querySelectorAll(`[data-modulo="${id}"]`);
      expect(lugares.length, id).toBe(1);
      expect(lugares[0].closest("[data-area]")!.getAttribute("data-area"), id).toBe(moduloCatalogo(id)!.categoria);
    }
    expect(caixa.querySelector('[data-area="financeiro"] h2')!.textContent).toBe("Financeiro");
  });

  it("cada cartão diz do que depende e o que leva junto ao desligar", () => {
    tela(linhas());
    expect(em("compras", "[data-depende-de]")).toBe("Depende de Estoque");
    expect(em("estoque", "[data-leva-junto]")).toBe("Desligar leva junto: Compras");
    expect(em("financeiro", "[data-leva-junto]")).toBe("Desligar leva junto: NFS-e e Custo de pessoal");
    expect(em("equipamentos", "[data-leva-junto]")).toContain("QR Codes");
    expect(em("documentacao-equipe", "[data-depende-de]")).toBe("Depende de Documentos do colaborador");
    // quem não depende nem é dependência não ganha linha nenhuma
    expect(em("veiculos", "[data-depende-de]")).toBeNull();
    expect(em("veiculos", "[data-leva-junto]")).toBeNull();
  });
});

describe("ligar com a dependência desligada", () => {
  it("o 'Ligar' trava e diz o que ligar antes — nada vai ao servidor", async () => {
    responder({});
    tela(linhas(["financeiro", "fiscal", "folha"]));
    expect(botao("fiscal")!.disabled).toBe(true);
    expect(em("fiscal", "[data-ligue-antes]")).toContain("Ligue antes: Financeiro");
    await act(async () => { botao("fiscal")!.click(); });
    expect(pedidos).toEqual([]);
    // a base não trava
    expect(botao("financeiro")!.disabled).toBe(false);
    expect(em("financeiro", "[data-ligue-antes]")).toBeNull();
  });

  it("religar a base não religa quem caiu junto, e o aviso diz quais continuam desligados", async () => {
    const depois = linhas(["fiscal", "folha"]);
    responder({ PUT: { json: { modulos: depois, arrastados: [], aviso: "" } } });
    tela(linhas(["financeiro", "fiscal", "folha"]));
    await act(async () => { botao("financeiro")!.click(); });
    expect(perguntas).toEqual([]); // ligar não pergunta
    expect(pedidos.map((p) => p.corpo)).toEqual([{ modulo: "financeiro", ativo: true }]);
    expect(avisos.at(-1)).toBe("Financeiro ligado. NFS-e e Custo de pessoal continuam desligados: ligue se quiser.");
    // e agora a NFS-e destrava
    expect(botao("fiscal")!.disabled).toBe(false);
  });

  it("quem só lê não vê botão nem a trava (só o estado)", () => {
    tela(linhas(["financeiro", "fiscal", "folha"]), false);
    expect(botao("fiscal")).toBeNull();
    expect(em("fiscal", "[data-ligue-antes]")).toBeNull();
    expect(em("fiscal", "[data-estado-modulo]")).toBe("Desligado");
  });
});

describe("a confirmação de desligar", () => {
  it("diz o que acontece, o que continua (do catálogo) e o que cai junto — com 'Nada é apagado' uma vez só", async () => {
    const aviso = "NFS-e e Custo de pessoal dependem deste módulo e serão desligados junto. Nada é apagado: religando, tudo volta como estava.";
    responder({ POST: { json: { arrastados: ["fiscal", "folha"], aviso } }, PUT: { json: { modulos: linhas(["financeiro", "fiscal", "folha"]), arrastados: ["fiscal", "folha"], aviso } } });
    tela(linhas());
    await act(async () => { botao("financeiro")!.click(); });
    expect(perguntas).toHaveLength(1);
    const msg: string = perguntas[0].mensagem;
    expect(perguntas[0].titulo).toBe("Desligar Financeiro?");
    expect(msg).toContain("some do menu");
    expect(msg).toContain(moduloCatalogo("financeiro")!.aoDesligar!);
    expect(msg).toContain("NFS-e e Custo de pessoal dependem deste módulo");
    expect(msg.match(/Nada é apagado/g)).toHaveLength(1);
    expect(cartao("financeiro").getAttribute("data-ativo")).toBe("nao");
    expect(cartao("fiscal").getAttribute("data-ativo")).toBe("nao");
  });

  it("sem cascata, a frase do 'Nada é apagado' vem sozinha", async () => {
    resposta.sim = false;
    responder({ POST: { json: { arrastados: [], aviso: "" } } });
    tela(linhas());
    await act(async () => { botao("veiculos")!.click(); });
    expect(perguntas[0].mensagem).toContain(moduloCatalogo("veiculos")!.aoDesligar!);
    expect(perguntas[0].mensagem).toContain("Nada é apagado: os dados ficam no lugar e voltam ao religar.");
    expect(pedidos.map((p) => p.metodo)).toEqual(["POST"]); // desistiu: nenhum PUT
  });
});

describe("o texto do 'o que continua' no catálogo", () => {
  it("todo módulo que a Loja oferece tem a sua frase: curta, sem jargão de sistema", () => {
    for (const id of MODULOS_COM_GATE) {
      const t = moduloCatalogo(id)!.aoDesligar;
      expect(t, id).toBeTruthy();
      expect(t!.length, id).toBeLessThanOrEqual(140);
      expect(t, id).not.toMatch(/\b(API|403|gate|rota|módulo)\b/i);
      expect(t!.trim().endsWith("."), id).toBe(true);
    }
  });
});
