// @vitest-environment happy-dom
/**
 * "Exportar dados" — a tela, num DOM de verdade (saída dos dados, 22/12: em segundo plano):
 *  - escolher a parte e as fotos (só onde há OS e equipamentos) e pedir: POST com { parte, comFotos } (SEG-33: nunca GET);
 *  - a lista: quando, quem, parte, fotos, tamanho, até quando vale, quem baixou, avisos de foto e a situação;
 *  - só a PRONTA tem o botão de baixar, para o link da própria exportação;
 *  - enquanto uma está na fila ou gerando, o botão fica travado e a tela confere até ficar pronta (aviso) ou falhar;
 *  - recusa do servidor (já há uma gerando) aparece na tela; botões com área de toque de 44 px.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("next/navigation", async (original) => ({ ...(await original<typeof import("next/navigation")>()), useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: vi.fn() }));

let root: Root;
let caixa: HTMLDivElement;
let historico: any[];
const pedidos: string[] = [];
let resposta: Response | null = null;

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/config/exportar-dados-client");
}, 120_000);
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false, toFake: ["setInterval", "clearInterval", "Date"] });
  vi.setSystemTime(new Date("2026-11-27T15:00:00Z"));
  pedidos.length = 0;
  historico = [];
  resposta = null;
  (globalThis as any).fetch = vi.fn(async (url: string, init?: RequestInit) => {
    pedidos.push(`${init?.method ?? "GET"} ${url}${init?.body ? ` ${init.body}` : ""}`);
    if (init?.method === "POST") return resposta ?? new Response(JSON.stringify({ id: "nova" }), { status: 202 });
    return new Response(JSON.stringify({ exportacoes: historico }), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.useRealTimers(); });

const linha = (id: string, extra: Partial<any> = {}) => ({
  id, usuarioNome: "Ana (fictícia)", parte: "tudo", comFotos: true, situacao: "PRONTA", criadoEm: "2026-11-27T14:00:00.000Z",
  concluidaEm: "2026-11-27T14:03:00.000Z", expiraEm: "2026-12-04T14:03:00.000Z", tamanhoBytes: 3_500_000, arquivos: 40, linhas: 1234,
  erro: null, avisos: [], downloads: [], ...extra,
});

async function montar(inicial: any[], confirmarCom: "senha" | "codigo" = "senha") {
  const { ExportarDadosClient } = await import("@/components/config/exportar-dados-client");
  await act(async () => { root.render(createElement(ExportarDadosClient, { inicial, usuarioId: "ana", confirmarCom })); });
}
const $ = (s: string) => caixa.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...caixa.querySelectorAll(s)] as HTMLElement[];
async function passar(ms: number) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); }

describe("Exportar dados — tela", () => {
  it("pedir: a parte e as fotos vão no POST; fotos só onde há OS e equipamentos", async () => {
    await montar([]);
    expect($$("[data-parte]").map((b) => [b.dataset.parte, b.textContent, b.getAttribute("aria-checked")])).toEqual([
      ["tudo", "Tudo", "true"], ["cadastros", "Cadastros", "false"], ["operacao", "Operação", "false"], ["financeiro", "Financeiro", "false"],
    ]);
    expect($("[data-exportar-vazio]")?.textContent).toBe("Nenhuma exportação feita.");
    const fotos = $("[data-com-fotos]") as HTMLInputElement;
    expect(fotos.checked).toBe(true);
    await act(async () => { $('[data-parte="financeiro"]')!.click(); });
    expect(fotos.disabled).toBe(true);
    expect(fotos.checked).toBe(false);
    await act(async () => { $('[data-parte="operacao"]')!.click(); });
    expect(fotos.disabled).toBe(false);
    await act(async () => { $("[data-gerar-exportacao]")!.click(); });
    expect(pedidos).toContain('POST /api/configuracoes/exportar-dados {"parte":"operacao","comFotos":true}');
    await act(async () => { $('[data-parte="cadastros"]')!.click(); });
    await act(async () => { $("[data-gerar-exportacao]")!.click(); });
    expect(pedidos).toContain('POST /api/configuracoes/exportar-dados {"parte":"cadastros","comFotos":false}');
    for (const b of [...$$("[data-parte]"), $("[data-gerar-exportacao]")!]) expect(b.className).toContain("min-h-[44px]");
    expect($$("form")).toEqual([]);
  });

  it("a lista: situação, detalhe, até quando vale, quem baixou e avisos; só a pronta tem o link de baixar", async () => {
    await montar([
      linha("a", { downloads: [{ usuarioNome: "Bruno", criadoEm: "2026-11-27T14:10:00.000Z" }, { usuarioNome: "Ana", criadoEm: "2026-11-27T14:05:00.000Z" }], avisos: ["OS OS-7: foto indisponível agora"] }),
      linha("b", { situacao: "VENCIDA", parte: "financeiro", comFotos: false }),
      linha("c", { situacao: "FALHOU", erro: "Fotos demais para um arquivo só.", tamanhoBytes: null, expiraEm: null }),
      linha("d", { situacao: "NA_HORA", tamanhoBytes: null, expiraEm: null, comFotos: false }),
    ]);
    const itens = $$("[data-exportacao]");
    expect(itens.map((li) => li.querySelector("[data-situacao-exportacao]")?.textContent)).toEqual(["Pronta", "Link vencido", "Não gerada", "Baixada na hora"]);
    expect(itens[0].querySelector("[data-exportacao-detalhe]")?.textContent).toMatch(/^Tudo · com fotos · 3,3 MB · vale até 04\/12\/2026/);
    expect(itens[0].querySelector("[data-exportacao-baixado]")?.textContent).toMatch(/^Baixado por Bruno em 27\/11\/2026.* \(2 downloads\)$/);
    expect(itens[0].querySelector("[data-exportacao-avisos]")?.textContent).toBe("Uma foto estava indisponível na hora: OS OS-7: foto indisponível agora");
    expect(itens[1].querySelector("[data-exportacao-detalhe]")?.textContent).toBe("Financeiro · 3,3 MB");
    expect(itens[2].querySelector("[data-exportacao-erro]")?.textContent).toBe("Fotos demais para um arquivo só.");
    expect($$("[data-baixar-exportacao]").map((a) => a.getAttribute("href"))).toEqual(["/api/configuracoes/exportar-dados/a/arquivo"]);
  });

  it("gerando: o botão trava e a tela confere até ficar pronta; depois para de conferir", async () => {
    const { toast } = await import("@/components/ui/avisos");
    (toast as any).mockClear();
    historico = [linha("n", { situacao: "GERANDO", concluidaEm: null, expiraEm: null, tamanhoBytes: null })];
    await montar(historico);
    const botao = $("[data-gerar-exportacao]") as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    expect(botao.textContent).toContain("Gerando");
    await passar(4000);
    expect(toast).not.toHaveBeenCalled();
    historico = [linha("n")];
    await passar(4000);
    expect(toast).toHaveBeenCalledWith("Exportação pronta para baixar.");
    expect(botao.disabled).toBe(false);
    expect($$("[data-baixar-exportacao]")).toHaveLength(1);
    const n = pedidos.length;
    await passar(20_000);
    expect(pedidos.length).toBe(n);
  });

  it("falhou enquanto a tela conferia: aviso de erro com o motivo", async () => {
    const { toast } = await import("@/components/ui/avisos");
    (toast as any).mockClear();
    await montar([linha("f", { situacao: "NA_FILA", concluidaEm: null })]);
    historico = [linha("f", { situacao: "FALHOU", erro: "A geração parou no meio." })];
    await passar(4000);
    expect(toast).toHaveBeenCalledWith("A geração parou no meio.", "erro");
  });

  it("o servidor recusa (já há uma gerando): a tela mostra o motivo", async () => {
    resposta = new Response(JSON.stringify({ erro: "Já há uma exportação sendo gerada. Espere ela terminar." }), { status: 409 });
    await montar([]);
    await act(async () => { $("[data-gerar-exportacao]")!.click(); });
    expect($("[data-exportar-erro]")?.textContent).toBe("Já há uma exportação sendo gerada. Espere ela terminar.");
  });

  it("exportação completa: pede a senha, manda no POST e mostra a recusa no campo", async () => {
    await montar([]);
    await act(async () => { $("[data-abrir-completa]")!.click(); });
    const form = document.querySelector("[data-form-completa]") as HTMLFormElement;
    expect(form.textContent).toContain("dados pessoais e salários");
    const enviar = () => act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await enviar();
    expect(pedidos).toEqual([]);
    expect(form.textContent).toContain("Informe a senha.");
    const senha = form.querySelector('input[type="password"]') as HTMLInputElement;
    const digitar = (v: string) => act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(senha), "value")!.set!.call(senha, v);
      senha.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await digitar("errada");
    resposta = new Response(JSON.stringify({ erro: "Senha incorreta.", campos: { confirmacao: "Senha incorreta." } }), { status: 400 });
    await enviar();
    expect(form.textContent).toContain("Senha incorreta.");
    expect(senha.value).toBe("");
    resposta = null;
    await digitar("certa-ficticia");
    await enviar();
    expect(pedidos.filter((p) => p.startsWith("POST")).at(-1)).toBe('POST /api/configuracoes/exportar-dados {"parte":"completa","comFotos":true,"confirmacao":"certa-ficticia"}');
    expect(document.querySelector("[data-form-completa]")).toBeNull();
  });

  it("com a verificação em duas etapas ligada, o campo é o código", async () => {
    await montar([], "codigo");
    await act(async () => { $("[data-abrir-completa]")!.click(); });
    const form = document.querySelector("[data-form-completa]") as HTMLFormElement;
    expect(form.textContent).toContain("Código de verificação");
    expect(form.querySelector('input[type="password"]')).toBeNull();
  });

  it("a completa de outro administrador aparece na lista, sem o botão de baixar", async () => {
    await montar([linha("minha", { parte: "completa", usuarioId: "ana" }), linha("dela", { parte: "completa", usuarioId: "bia" }), linha("comum", { usuarioId: "bia" })]);
    expect($$("[data-baixar-exportacao]").map((b) => b.dataset.baixarExportacao)).toEqual(["minha", "comum"]);
    expect($('[data-exportacao="dela"]')!.textContent).toContain("só pode ser baixado por quem o gerou");
    expect($('[data-exportacao="dela"] [data-exportacao-detalhe]')!.textContent).toContain("Backup da conta");
  });
});
