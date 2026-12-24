// @vitest-environment happy-dom
/**
 * O APP FECHADO PELO SISTEMA NO MEIO DO FORMULÁRIO (24/12; docs/app-tecnico/uma-semana.md), num DOM de verdade e com o
 * banco do aparelho: pouca memória com a câmera aberta, bateria que acaba, página recarregada pela versão nova. O que
 * foi preenchido antes do Salvar volta ao abrir o mesmo formulário; salvar, fechar ou "Começar de novo" apaga.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
const FOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
vi.mock("@/components/tecnico/captura", async (original) => {
  const { createElement: ce } = await import("react");
  return {
    ...(await original<object>()),
    BotaoDitar: () => null,
    BotaoFoto: ({ onFoto, rotulo }: { onFoto: (d: string) => void; rotulo?: string }) => ce("button", { type: "button", "data-foto-falsa": "", onClick: () => onFoto(FOTO) }, rotulo ?? "Foto"),
    Miniatura: ({ src }: { src: string }) => ce("img", { src, "data-miniatura": "" }),
  };
});

const DIA = 86_400_000;
const USUARIO = { id: "uT", nome: "João", email: "joao@clima.exemplo", empresaNome: "Clima", podeGravar: true };
const X: any = {
  atividade: { id: "aA", titulo: "Corretiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
  bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [], equipamentos: [],
};
const R: any = {
  cartao: { atividadeId: "aA", osNumero: "OS-1", endereco: "Rua Um, 10" }, execucao: X, equipamentosUnidade: [], presentes: [],
  motivosPausa: [{ id: "m1", nome: "Falta de peça", tipo: "IMPEDIMENTO", pedeTexto: false }],
  cadastro: { unidadeId: "un1", tipos: [{ valor: "SPLIT", nome: "Split" }, { valor: "CHILLER", nome: "Chiller" }], setores: [], ambientes: [], sugestaoTipo: null },
};
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "content-type": "application/json" } });
const CLIENTE = { id: "c1", nome: "Hospital Exemplo", locais: [{ id: "l1", nome: "Matriz", cidade: "Curitiba" }, { id: "l2", nome: "Filial", cidade: "Curitiba" }] };

let root: Root | null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => {
  await Promise.all(["contexto", "execucao", "despesas", "pausa", "nova-os", "cadastro-equipamento"].map((m) => import(`../../components/tecnico/${m}.tsx`)));
}, 120_000);
beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  localStorage.clear();
  const fetchFalso = vi.fn(async (url: string) => (url.startsWith("/api/tecnico/ordens?q=") ? json({ clientes: [CLIENTE] }) : url === "/api/tecnico/ordens" ? json({ tipos: [{ id: "t1", nome: "Corretiva" }] }) : json({}, 404)));
  vi.stubGlobal("fetch", fetchFalso);
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => false });
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {});
});
afterEach(async () => {
  await fecharApp();
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const esperar = async (ms = 40) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
/** O que o aparelho leva para guardar o que se digita */
const guardar = () => esperar(480);
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: Element | null | undefined, v: string) => {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
  await esperar(10);
};
const valor = (sel: string) => $<HTMLInputElement>(sel)?.value;
/** O sistema encerra o app: a tela some sem ninguém tocar em fechar */
async function fecharApp() { if (root) await act(async () => root!.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = null; }
const fechou = vi.fn();
const registrou = vi.fn(async (_ops: any[]) => {});
async function abrir(form: keyof typeof FORMULARIOS) {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const tela = await FORMULARIOS[form].tela();
  fechou.mockClear(); registrou.mockClear();
  caixa = document.createElement("div"); document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico as any, { usuario: USUARIO, motorPronto: motor, config: CONFIG_APP_PADRAO }, tela)); });
  await esperar(80);
}
const comum = { onFechar: () => fechou(), registrar: (o: any[]) => registrou(o) };

const FORMULARIOS = {
  cadastro: {
    tela: async () => createElement((await import("@/components/tecnico/cadastro-equipamento")).ModalCadastroEquipamento as any, { r: R, x: X, ...comum }),
    preencher: async () => {
      await digitar($("[data-tipo]") ?? $("select[aria-label='Tipo de equipamento']"), "CHILLER");
      await digitar($("input[aria-label='Sala']"), "Casa de máquinas");
      await clicar($$("[data-foto-falsa]")[0]);
    },
    conferir: () => {
      expect(valor("select[aria-label='Tipo de equipamento']")).toBe("CHILLER");
      expect($$("input").map((i) => (i as HTMLInputElement).value)).toContain("Casa de máquinas");
      expect($$("[data-miniatura]").length).toBe(1);
    },
    vazio: () => { expect(valor("select[aria-label='Tipo de equipamento']")).toBe(""); expect($$("[data-miniatura]").length).toBe(0); },
  },
  despesa: {
    tela: async () => createElement((await import("@/components/tecnico/despesas")).ModalDespesa as any, { atividadeId: "aA", osNumero: "OS-1", ...comum }),
    preencher: async () => { await clicar($("[data-categoria]")); await digitar($("[data-modal-despesa] input"), "38,50"); },
    conferir: () => { expect($("[data-categoria]")!.getAttribute("aria-checked")).toBe("true"); expect($$("[data-modal-despesa] input").map((i) => (i as HTMLInputElement).value)).toContain("38,50"); },
    vazio: () => { expect($("[data-categoria]")!.getAttribute("aria-checked")).toBe("false"); expect($$("[data-modal-despesa] input").map((i) => (i as HTMLInputElement).value)).not.toContain("38,50"); },
  },
  pausar: {
    tela: async () => createElement((await import("@/components/tecnico/pausa")).ModalPausar as any, { r: R, x: X, ...comum }),
    preencher: async () => { await clicar($("[role=radio]")); await digitar($("[data-observacao-pausar]"), "Placa chega amanhã às 10h"); await clicar($("[data-foto-falsa]")); },
    conferir: () => { expect($("[role=radio]")!.getAttribute("aria-checked")).toBe("true"); expect(valor("[data-observacao-pausar]")).toBe("Placa chega amanhã às 10h"); expect($$("[data-miniatura]").length).toBe(1); },
    vazio: () => { expect($("[role=radio]")!.getAttribute("aria-checked")).toBe("false"); expect(valor("[data-observacao-pausar]")).toBe(""); expect($$("[data-miniatura]").length).toBe(0); },
  },
  encerrar: {
    tela: async () => createElement((await import("@/components/tecnico/pausa")).ModalEncerrarVisita as any, { atividadeId: "aA", motivo: "Falta de peça", ...comum, onEncerrar: () => fechou() }),
    preencher: async () => { await digitar($("[data-modal-encerrar-visita] textarea"), "Levar a placa da condensadora 2"); },
    conferir: () => expect(valor("[data-modal-encerrar-visita] textarea")).toBe("Levar a placa da condensadora 2"),
    vazio: () => expect(valor("[data-modal-encerrar-visita] textarea")).toBe(""),
  },
  extra: {
    tela: async () => createElement((await import("@/components/tecnico/execucao")).ModalAdicional as any, { r: R, x: X, a: null, ...comum }),
    preencher: async () => { await digitar($("[data-modal-adicional] textarea"), "Troca do controle da sala 2"); await clicar($("[data-foto-falsa]")); },
    conferir: () => { expect(valor("[data-modal-adicional] textarea")).toBe("Troca do controle da sala 2"); expect($$("[data-miniatura]").length).toBe(1); },
    vazio: () => { expect(valor("[data-modal-adicional] textarea")).toBe(""); expect($$("[data-miniatura]").length).toBe(0); },
  },
  novaOs: {
    tela: async () => createElement((await import("@/components/tecnico/nova-os")).NovaOs as any, comum),
    preencher: async () => {
      await digitar($("[data-nova-os-app] input"), "Hosp"); await esperar(400);
      await clicar($("[data-opcao-cliente]")); await clicar($("[data-local-nova-os=l2]"));
      await digitar($("[data-descricao-nova-os]"), "Câmara fria sem refrigerar");
    },
    conferir: () => { expect($("[data-cliente-escolhido=c1]")).toBeTruthy(); expect($("[data-local-nova-os=l2]")!.getAttribute("aria-checked")).toBe("true"); expect(valor("[data-descricao-nova-os]")).toBe("Câmara fria sem refrigerar"); },
    vazio: () => { expect($("[data-cliente-escolhido]")).toBeNull(); expect(valor("[data-descricao-nova-os]")).toBe(""); },
  },
};
type Nome = keyof typeof FORMULARIOS;
const NOMES = Object.keys(FORMULARIOS) as Nome[];

describe("o app fechado no meio do formulário", () => {
  for (const nome of NOMES) {
    const f = FORMULARIOS[nome];
    it(`${nome}: volta com o que foi preenchido, e "Começar de novo" limpa`, async () => {
      await abrir(nome); f.vazio(); expect($("[data-rascunho-recuperado]")).toBeNull();
      await f.preencher(); await guardar(); await fecharApp();
      await abrir(nome); f.conferir();
      expect($("[data-rascunho-recuperado]")!.textContent).toContain("Preenchimento anterior recuperado.");
      await clicar($("[data-recomecar]")); f.vazio(); await guardar(); await fecharApp();
      await abrir(nome); f.vazio(); expect($("[data-rascunho-recuperado]")).toBeNull();
    });
  }

  it("a tela que apaga na hora (câmera, chamada) guarda sem esperar o intervalo", async () => {
    await abrir("extra"); await FORMULARIOS.extra.preencher();
    await act(async () => { window.dispatchEvent(new Event("pagehide")); }); await fecharApp();
    await abrir("extra"); FORMULARIOS.extra.conferir();
  });

  it("salvo, não volta: o serviço extra entra uma vez só", async () => {
    await abrir("extra"); await FORMULARIOS.extra.preencher(); await guardar();
    await clicar($("[data-salvar-adicional]"));
    expect(registrou).toHaveBeenCalledTimes(1); expect(fechou).toHaveBeenCalled(); await fecharApp();
    await abrir("extra"); FORMULARIOS.extra.vazio();
  });

  it("outra OS não recebe o preenchimento desta, e depois de 3 dias ele não volta", async () => {
    await abrir("pausar"); await FORMULARIOS.pausar.preencher(); await guardar(); await fecharApp();
    X.atividade.id = "aB";
    try { await abrir("pausar"); FORMULARIOS.pausar.vazio(); await fecharApp(); } finally { X.atividade.id = "aA"; }
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(Date.now() + 3 * DIA + 1000);
    await abrir("pausar"); FORMULARIOS.pausar.vazio();
  });

  it("a cópia do servidor pode ser limpa: o preenchimento fica", async () => {
    await abrir("encerrar"); await FORMULARIOS.encerrar.preencher(); await guardar(); await fecharApp();
    await banco.esquecerCopias();
    await abrir("encerrar"); FORMULARIOS.encerrar.conferir();
  });
});
