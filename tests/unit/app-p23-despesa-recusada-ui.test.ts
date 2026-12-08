// @vitest-environment happy-dom
/**
 * P-23 (varredura g4-23) — "Corrigir e reenviar" a despesa que o escritório RECUSOU, na TELA, num DOM de verdade, com o
 * banco do aparelho e o motor reais:
 *  - a recusada mostra o motivo, "Corrigir e reenviar" e "Falar com o escritório" (que continua);
 *  - o mesmo formulário, preenchido, com o motivo no alto; "Reenviar" só depois de mudar alguma coisa;
 *  - sem sinal vai para a fila (despesaReenviar) e a linha já fica "Aguardando aprovação" com "Reenvio no aparelho";
 *    com sinal sobe sozinho;
 *  - o servidor recusa o reenvio (ex.: o escritório aprovou antes): a linha diz por quê;
 *  - só leitura (lançamento desligado): só "Falar com o escritório".
 * E as regras puras da fila: minhasDespesas com o reenvio, NAO_TRAVAM, podeReenviarDespesa, detalhesDoReenvio.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { NAO_TRAVAM } from "@/lib/tecnico/offline/trava";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { detalhesDoReenvio, MSG_REENVIO_APROVADA, podeReenviarDespesa, SEM_OS, type DespesaTela } from "@/lib/tecnico/despesas";
import { operacaoSchema } from "@/lib/tecnico/sync";
import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
const FOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
vi.mock("@/components/tecnico/captura", async () => {
  const { createElement: ce } = await import("react");
  return {
    BotaoDitar: () => null,
    BotaoFoto: ({ onFoto, rotulo }: { onFoto: (d: string) => void; rotulo?: string }) => ce("button", { type: "button", "data-foto-falsa": "", onClick: () => onFoto(FOTO) }, rotulo ?? "Tirar foto"),
    Miniatura: ({ src, onRemover }: { src: string; onRemover?: () => void }) => ce("div", { "data-miniatura": "" }, ce("img", { src }), onRemover && ce("button", { type: "button", "data-remover-foto": "", onClick: onRemover }, "x")),
  };
});

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
let online = true;
let enviadas: any[] = [];
let servidor: DespesaTela[] = [];
/** as que o escritório aprovou antes de o reenvio subir */
let aprovadas = new Set<string>();
const S = (x: Partial<DespesaTela> = {}): DespesaTela => ({
  id: "1", clientId: "a", categoria: "COMBUSTIVEL", valor: 187.4, data: "2026-11-10", pagamento: "PROPRIO", descricao: "Van", osNumero: null, situacao: "RECUSADA", motivoRecusa: "Cupom ilegível.", ...x,
} as DespesaTela);
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "content-type": "application/json" } });
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  if (url === "/api/tecnico/meu-dia") return json({ tecnico: { id: "t1", nome: "João" }, dia: HOJE, atividades: [], anteriores: [] });
  if (url === "/api/tecnico/catalogo") return json({ produtos: [] });
  if (url === "/api/tecnico/despesas") return json({ despesas: servidor });
  if (url === "/api/tecnico/sync") {
    // a rede leva algum tempo (sem isso, o envio termina antes de a tela ler a fila)
    await new Promise((r) => setTimeout(r, 30));
    const corpo = JSON.parse(String(init!.body));
    enviadas.push(...corpo.operacoes);
    const resultados = corpo.operacoes.map((o: any) => {
      if (o.tipo === "despesaReenviar" && aprovadas.has(o.dados.clientId)) {
        servidor = servidor.map((d) => (d.clientId === o.dados.clientId ? { ...d, situacao: "APROVADA", motivoRecusa: null } : d));
        return { id: o.id, ok: false, status: 409, erro: MSG_REENVIO_APROVADA };
      }
      if (o.tipo === "despesaReenviar") servidor = servidor.map((d) => (d.clientId === o.dados.clientId
        ? { ...d, ...o.dados, foto: undefined, descricao: o.dados.descricao || null, situacao: "PENDENTE", motivoRecusa: null } as DespesaTela : d));
      return { id: o.id, ok: true, status: 200, dados: {} };
    });
    return json({ resultados });
  }
  return json({}, 404);
});

let root: Root; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
let toast: ReturnType<typeof vi.fn>;
beforeAll(async () => {
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/meu-dia"), import("@/components/tecnico/despesas")]);
}, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; enviadas = []; servidor = []; aprovadas = new Set();
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online, agora: () => Date.now() });
  window.history.replaceState(null, "", "/tecnico");
  toast = vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {}) as unknown as ReturnType<typeof vi.fn>;
});
afterEach(() => {
  if (root) act(() => root.unmount());
  caixa?.remove(); document.body.innerHTML = "";
  root = undefined as unknown as Root;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const USUARIO = { id: "uT", nome: "João", email: "joao@clima.com", empresaNome: "Clima", podeGravar: true };
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: HTMLTextAreaElement | HTMLInputElement | null, valor: string) => {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
async function abrirDespesas(config = CONFIG_APP_PADRAO) {
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { MeuDia } = await import("@/components/tecnico/meu-dia");
  const { VistaDespesas } = await import("@/components/tecnico/despesas");
  function Vistas() {
    const v = useVista();
    if (!v) return null;
    if (v.ver === "despesas") return createElement(VistaDespesas);
    return createElement("div", { "data-vista": v.ver, "data-c": (v as any).c ?? "" }, v.ver === "chat" ? null : createElement(MeuDia));
  }
  window.history.replaceState(null, "", "/tecnico?ver=despesas");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(ProvedorTecnico, { usuario: USUARIO, config, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => !!$("[data-vista]") && !$("[data-carregando]") && !$(".animate-spin"), "tela");
  await esperarAte(() => $$("[data-despesa]").length === servidor.length, "lista");
}
const salvar = () => $<HTMLButtonElement>("[data-salvar-despesa]")!;

describe("P-23: a recusada na lista", () => {
  it("mostra o motivo, 'Corrigir e reenviar' e 'Falar com o escritório' (alvos de 44 px); a pendente e a aprovada não têm o reenvio", async () => {
    servidor = [S(), S({ id: "2", clientId: "b", situacao: "PENDENTE", motivoRecusa: null }), S({ id: "3", clientId: "c", situacao: "APROVADA", motivoRecusa: null })];
    await abrirDespesas();
    expect(texto($("[data-despesa='RECUSADA'] [data-motivo-recusa]"))).toBe("Motivo: Cupom ilegível.");
    expect($$("[data-reenviar-despesa]").map((b) => b.getAttribute("data-reenviar-despesa"))).toEqual(["a"]);
    const barra = $("[data-despesa='RECUSADA'] [data-acoes-recusada]")!;
    expect(Array.from(barra.children).map(texto)).toEqual(["Corrigir e reenviar", "Falar com o escritório"]);
    expect(Array.from(barra.children).every((b) => b.className.includes("min-h-[44px]"))).toBe(true);
    expect($("[data-reenviar-despesa=a] svg")).not.toBeNull();
    // a corrigir/excluir de sempre continua só na pendente
    expect($$("[data-corrigir-despesa]").map((b) => b.getAttribute("data-corrigir-despesa"))).toEqual(["b"]);
    // "Falar com o escritório" continua: abre a conversa principal
    await clicar($("[data-falar-escritorio-despesa=a]"));
    expect($("[data-vista=chat]")!.getAttribute("data-c")).toBe("principal");
  });

  it("só leitura (lançamento desligado na empresa): só 'Falar com o escritório'", async () => {
    servidor = [S()];
    await abrirDespesas({ ...CONFIG_APP_PADRAO, lancarDespesas: false });
    expect($("[data-reenviar-despesa]")).toBeNull();
    expect($("[data-acoes-recusada]")).toBeNull();
    expect(texto($("[data-falar-escritorio-despesa=a]"))).toBe("Falar com o escritório");
    expect(texto($("[data-motivo-recusa]"))).toBe("Motivo: Cupom ilegível.");
  });
});

describe("P-23: corrigir e reenviar", () => {
  it("o mesmo formulário preenchido, com o motivo no alto; 'Reenviar' só depois de mudar; sem sinal vai para a fila e a linha já fica a decidir; com sinal sobe", async () => {
    servidor = [S()];
    await abrirDespesas();
    online = false;
    await clicar($("[data-reenviar-despesa=a]"));
    const dialogo = document.querySelector("[role=dialog]");
    expect(texto(dialogo)).toContain("Corrigir e reenviar");
    expect($("[data-modal-despesa]")!.hasAttribute("data-reenvio")).toBe(true);
    expect(texto($("[data-motivo-reenvio]"))).toBe("Motivo da recusa: Cupom ilegível.");
    expect($<HTMLInputElement>("[data-valor-despesa-campo]")!.value).toBe("187,40");
    expect($('[data-categoria="COMBUSTIVEL"]')!.getAttribute("aria-checked")).toBe("true");
    expect($('[data-modal-despesa] [data-pagamento="PROPRIO"]')!.getAttribute("aria-checked")).toBe("true");
    expect($<HTMLInputElement>("[data-descricao-despesa]")!.value).toBe("Van");
    expect($<HTMLImageElement>("[data-foto-ja-enviada] [data-cupom-enviado]")!.getAttribute("src")).toBe("/api/tecnico/despesas/1/foto");
    expect(texto(salvar())).toBe("Reenviar");
    expect(salvar().disabled).toBe(true);
    await clicar($("[data-foto-falsa]")); // a foto nova do cupom
    expect(salvar().disabled).toBe(false);
    await clicar(salvar());
    expect(toast).toHaveBeenCalledWith("Reenvio guardado.");
    const fila = await banco.fila();
    expect(fila.map((o) => [o.tipo, o.atividadeId, o.estado])).toEqual([["despesaReenviar", SEM_OS, "pendente"]]);
    expect((fila[0] as any).dados).toEqual({ clientId: "a", categoria: "COMBUSTIVEL", valor: 187.4, data: "2026-11-10", pagamento: "PROPRIO", descricao: "Van", foto: FOTO });
    // a linha: a decidir, "Reenvio no aparelho", sem o motivo nem o reenvio; a correção comum volta a valer
    await esperarAte(() => !!$("[data-reenvio-no-aparelho]"), "reenvio no aparelho");
    expect(texto($("[data-situacao-despesa]"))).toBe("Aguardando aprovação");
    expect(texto($("[data-reenvio-no-aparelho]"))).toBe("Reenvio no aparelho");
    expect($("[data-motivo-recusa]")).toBeNull();
    expect($("[data-reenviar-despesa]")).toBeNull();
    expect($("[data-falar-escritorio-despesa]")).toBeNull();
    expect($("[data-corrigir-despesa=a]")).not.toBeNull();
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    await esperarAte(() => !$("[data-reenvio-no-aparelho]") && texto($("[data-situacao-despesa]")) === "Aguardando aprovação", "subiu (a lista do servidor já a decidir)");
    expect(enviadas.map((o) => o.tipo)).toEqual(["despesaReenviar"]);
    expect(servidor[0].situacao).toBe("PENDENTE");
    expect($("[data-motivo-recusa]")).toBeNull();
  });

  it("com sinal: muda o valor, 'Despesa reenviada.'; a fila manda na hora", async () => {
    servidor = [S()];
    await abrirDespesas();
    await clicar($("[data-reenviar-despesa=a]"));
    await digitar($("[data-valor-despesa-campo]"), "178,90");
    await clicar(salvar());
    expect(toast).toHaveBeenCalledWith("Despesa reenviada.");
    await act(async () => { await motor.sincronizar(true); });
    await esperarAte(() => enviadas.length === 1 && !$("[data-reenvio-no-aparelho]") && texto($("[data-despesa] [data-valor-despesa]")) === "R$ 178,90",
      "subiu (a lista do servidor já com o corrigido)");
    expect([enviadas[0].tipo, enviadas[0].dados.valor]).toEqual(["despesaReenviar", 178.9]);
    expect(texto($("[data-situacao-despesa]"))).toBe("Aguardando aprovação");
  });

  it("o escritório aprovou antes de o reenvio subir: a linha diz por quê e o reenvio some", async () => {
    servidor = [S()];
    await abrirDespesas();
    online = false;
    await clicar($("[data-reenviar-despesa=a]"));
    await digitar($("[data-valor-despesa-campo]"), "100");
    await clicar(salvar());
    aprovadas.add("a");
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    await esperarAte(() => !!$("[data-erro-correcao]"), "recusado");
    expect(texto($("[data-erro-correcao]"))).toBe(`Reenvio não enviado: ${MSG_REENVIO_APROVADA}`);
    expect(texto($("[data-despesa] [data-valor-despesa]"))).toBe("R$ 187,40"); // o reenvio não entrou
    expect($("[data-reenviar-despesa]")).toBeNull();
    expect($("[data-reenvio-no-aparelho]")).toBeNull();
    // ao abrir de novo, a lista do servidor: aprovada, sem motivo e sem reenvio
    act(() => root.unmount()); caixa.remove(); document.body.innerHTML = "";
    await abrirDespesas();
    expect(texto($("[data-situacao-despesa]"))).toBe("Aprovada");
    expect($("[data-motivo-recusa]")).toBeNull();
    expect($("[data-reenviar-despesa]")).toBeNull();
  });
});

describe("P-23: as regras da fila", () => {
  const op = (x: Partial<OperacaoFila> & { dados: any }): OperacaoFila => ({ id: "o1", seq: 1, tipo: "despesaReenviar", atividadeId: SEM_OS, em: "2026-11-12T15:00:00.000Z", estado: "pendente", tentativas: 0, ...x } as OperacaoFila);
  const dados = { clientId: "a", categoria: "COMBUSTIVEL", valor: 150, data: "2026-11-10", pagamento: "PROPRIO", descricao: "Van" };

  it("minhasDespesas: no aparelho já vale como a decidir; enviada vale o servidor; com erro, a linha diz por quê", async () => {
    const { minhasDespesas } = await import("@/components/tecnico/despesas");
    const [noAparelho] = minhasDespesas([op({ dados })], [S()]);
    expect(noAparelho).toMatchObject({ situacao: "PENDENTE", motivoRecusa: null, reenviadaNoAparelho: true, valor: 150 });
    expect(noAparelho.corrigidaNoAparelho).toBeUndefined();
    const [enviada] = minhasDespesas([op({ dados, estado: "enviada" })], [S({ situacao: "RECUSADA", motivoRecusa: "De novo." })]);
    expect([enviada.situacao, enviada.motivoRecusa, enviada.reenviadaNoAparelho]).toEqual(["RECUSADA", "De novo.", undefined]);
    const [comErro] = minhasDespesas([op({ dados, estado: "erro", erro: "Corrija a despesa antes de reenviar." })], [S()]);
    expect([comErro.situacao, comErro.valor, comErro.erroCorrecao]).toEqual(["RECUSADA", 187.4, "Reenvio não enviado: Corrija a despesa antes de reenviar."]);
    expect(minhasDespesas([op({ dados, estado: "erro" })], [S()])[0].erroCorrecao).toBe("Reenvio não enviado: recusado pelo servidor.");
  });

  it("o reenvio recusado não trava a fila; o servidor aceita o tipo só com os campos da correção", () => {
    expect(NAO_TRAVAM.has("despesaReenviar")).toBe(true);
    const base = { id: "11111111-1111-4111-8111-111111111111", atividadeId: SEM_OS, em: "2026-11-12T15:00:00.000Z" };
    expect(operacaoSchema.safeParse({ ...base, tipo: "despesaReenviar", dados }).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...base, tipo: "despesaReenviar", dados: { ...dados, status: "PENDENTE" } }).success).toBe(false);
  });

  it("podeReenviarDespesa: só a recusada, sem envio ou correção parada, com o lançamento ligado", () => {
    expect(podeReenviarDespesa({ situacao: "RECUSADA" })).toBe(true);
    expect(podeReenviarDespesa({ situacao: "RECUSADA" }, false)).toBe(false);
    expect(podeReenviarDespesa({ situacao: "RECUSADA", erroCorrecao: "x" })).toBe(false);
    expect(podeReenviarDespesa({ situacao: "RECUSADA", erroEnvio: "x" })).toBe(false);
    for (const s of ["PENDENTE", "APROVADA", "REEMBOLSADA"] as const) expect(podeReenviarDespesa({ situacao: s })).toBe(false);
  });

  it("detalhesDoReenvio: a recusa anterior (quem, quando, motivo) e o que mudou", () => {
    expect(detalhesDoReenvio({ motivo: " Cupom ilegível. ", por: "Ana", em: "12/11/2026 10:05" }, ["Valor: R$ 187,40 → R$ 150,00", "Foto do cupom trocada"]))
      .toBe("Reenviada depois da recusa (Ana, 12/11/2026 10:05): “Cupom ilegível.” · Valor: R$ 187,40 → R$ 150,00 · Foto do cupom trocada");
    expect(detalhesDoReenvio({ motivo: null, por: null, em: null }, ["Dia: 10/11/2026 → 11/11/2026"])).toBe("Reenviada depois da recusa · Dia: 10/11/2026 → 11/11/2026");
  });
});
