// @vitest-environment happy-dom
/**
 * D10 — CHECKLIST POR TIPO DE OS na TELA de modelos que já existe (Configurações › Tipos de equipamento › Checklist),
 * num DOM de verdade (API simulada, dados fictícios):
 *  - sem modelo extra: só o "Geral", com "Vale para todos os tipos de OS sem modelo próprio" (nada muda);
 *  - escolher um modelo carrega os itens DELE no mesmo editor (?modelo=) e salvar grava nele;
 *  - trocar de modelo com alteração não salva pergunta antes (e cancelar fica onde estava);
 *  - "Novo modelo": nome, "Vale para os tipos de OS…" (alvos de 44 px), começar com a cópia do geral; o erro do servidor
 *    aparece; "Editar modelo" e "Inativar" (com confirmação); modelo inativo avisa; sem permissão, só lê.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams() }));

const TIPOS_OS = [{ id: "toPrev", nome: "Preventiva", ativo: true }, { id: "toCorr", nome: "Corretiva", ativo: true }, { id: "toVelho", nome: "Antigo", ativo: false }];
const item = (id: string, texto: string) => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", pedirFoto: false, pedirObservacao: false, unidade: null, grandeza: null, valorMin: null, valorMax: null });
const GERAL = [item("g1", "Limpeza dos filtros"), item("g2", "Serpentina"), item("g3", "Dreno")];
const CURTO = [item("c1", "Defeito confirmado"), item("c2", "Teste após o reparo")];
let modelos: any[] = [];
let chamadas: { url: string; metodo: string; corpo: any }[] = [];
let respostaPost: { status: number; corpo: any } = { status: 201, corpo: { id: "mNovo" } };
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "content-type": "application/json" } });
const doModelo = (url: string) => new URL(url, "http://x").searchParams.get("modelo");

function api() {
  vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
    const metodo = init?.method ?? "GET";
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    chamadas.push({ url: u, metodo, corpo });
    if (u.includes("/checklist/modelos")) return metodo === "POST" ? json(respostaPost.corpo, respostaPost.status) : json({ ok: true });
    const m = doModelo(u);
    if (metodo === "PUT") return json({ itens: corpo.itens.map((i: any, n: number) => ({ id: i.id ?? `novo${n}`, ...i })), modelos });
    return json({ tipo: { id: "te1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" }, modeloId: m, modelos, tiposOs: TIPOS_OS, itens: m ? CURTO : GERAL, sugestao: [] });
  }));
}

let root: Root | null = null; let caixa: HTMLDivElement;
beforeAll(async () => { await import("@/components/cadastros/editores/checklist-tipo"); }, 120_000);
afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = null; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const valor = async (el: HTMLInputElement | null, v: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const nomesItens = () => $$("[data-item-checklist] input[name^='item-']").map((i) => (i as HTMLInputElement).value);

async function montar(podeEditar = true) {
  chamadas = [];
  api();
  const { ChecklistTipo } = await import("@/components/cadastros/editores/checklist-tipo");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ChecklistTipo, { tipoId: "te1", podeEditar })); });
  await esperarAte(() => !!$("[data-checklist-tipo]"), "editor");
}
const GERAL_LINHA = { id: null, nome: "Geral", tiposOsIds: [], ativo: true, itens: 3 };
const CORR_LINHA = { id: "mCorr", nome: "Corretiva (curto)", tiposOsIds: ["toCorr"], ativo: true, itens: 2 };

describe("D10 — os modelos na aba Checklist do tipo de equipamento", () => {
  it("sem modelo extra: só o Geral, 'vale para todos' (nada muda); o geral usa o endereço de sempre", async () => {
    modelos = [GERAL_LINHA];
    await montar();
    expect($$("[data-modelo]").map((b) => texto(b))).toEqual(["Geral · 3"]);
    expect(texto($("[data-vale-para]"))).toBe("Vale para todos os tipos de OS sem modelo próprio");
    expect($("[data-editar-modelo]")).toBeNull(); // o geral não se edita aqui (vale para todos)
    expect(nomesItens()).toEqual(["Limpeza dos filtros", "Serpentina", "Dreno"]);
    expect(chamadas[0].url).toBe("/api/tipos-equipamento/te1/checklist");
  });

  it("escolher o modelo carrega os itens dele e salvar grava nele (?modelo=)", async () => {
    modelos = [GERAL_LINHA, CORR_LINHA];
    await montar();
    await clicar($('[data-modelo="mCorr"]'));
    await esperarAte(() => nomesItens()[0] === "Defeito confirmado", "itens do modelo");
    expect($('[data-modelo="mCorr"]')!.getAttribute("aria-checked")).toBe("true");
    expect(texto($("[data-vale-para]"))).toBe("Vale para: Corretiva Editar modelo");
    expect(chamadas.at(-1)!.url).toBe("/api/tipos-equipamento/te1/checklist?modelo=mCorr");
    await valor($<HTMLInputElement>("input[name='item-2']"), "Teste de funcionamento");
    await clicar($("[data-salvar-checklist]"));
    const put = chamadas.find((c) => c.metodo === "PUT")!;
    expect(put.url).toBe("/api/tipos-equipamento/te1/checklist?modelo=mCorr");
    expect(put.corpo.itens.map((i: any) => i.texto)).toEqual(["Defeito confirmado", "Teste de funcionamento"]);
  });

  it("trocar de modelo com alteração não salva pergunta antes; cancelar fica onde estava", async () => {
    modelos = [GERAL_LINHA, CORR_LINHA];
    await montar();
    await valor($<HTMLInputElement>("input[name='item-1']"), "Limpeza dos filtros (lavar)");
    const avisos = await import("@/components/ui/avisos");
    const conf = vi.spyOn(avisos, "confirmar").mockResolvedValueOnce(false);
    await clicar($('[data-modelo="mCorr"]'));
    expect(conf).toHaveBeenCalledWith(expect.objectContaining({ titulo: "Alterações não salvas", confirmarTexto: "Descartar e trocar" }));
    expect($('[data-modelo="geral"]')!.getAttribute("aria-checked")).toBe("true");
    expect(nomesItens()[0]).toBe("Limpeza dos filtros (lavar)");
    conf.mockResolvedValueOnce(true);
    await clicar($('[data-modelo="mCorr"]'));
    await esperarAte(() => nomesItens()[0] === "Defeito confirmado", "trocou");
  });

  it("'Novo modelo': nome, vale para (44 px, sem os inativos), cópia do geral; o erro do servidor aparece; criado, abre nele", async () => {
    modelos = [GERAL_LINHA];
    await montar();
    await clicar($("[data-novo-modelo]"));
    expect($$("[data-tipo-os-opcao]").map((l) => l.getAttribute("data-tipo-os-opcao"))).toEqual(["toPrev", "toCorr"]);
    expect($$("[data-tipo-os-opcao]").every((l) => l.className.includes("min-h-[44px]"))).toBe(true);
    expect($<HTMLSelectElement>("[name=inicio-modelo]")!.value).toBe("GERAL");
    expect([...$("[name=inicio-modelo]")!.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Itens do Geral", "Sem itens", "Instalação", "Manutenção corretiva", "Desinstalação", "Limpeza química", "Vistoria"]);
    // sem nome / sem tipo: a tela avisa sem chamar o servidor
    await clicar($("[data-salvar-modelo]"));
    expect($$("[data-modal-modelo] [data-erro-campo]").map(texto)).toEqual(["Dê um nome ao modelo (ex.: Corretiva curto).", "Escolha para quais tipos de OS o modelo vale."]);
    await valor($<HTMLInputElement>("input[name='nome-modelo']"), "Corretiva (curto)");
    await clicar($("[data-salvar-modelo]"));
    expect($$("[data-modal-modelo] [data-erro-campo]").map(texto)).toEqual(["Escolha para quais tipos de OS o modelo vale."]);
    expect(chamadas.some((c) => c.metodo === "POST")).toBe(false);
    await clicar($('[data-tipo-os-opcao="toCorr"] input'));
    respostaPost = { status: 400, corpo: { erro: '"Corretiva" já está no modelo "Outro". Um tipo de OS vale em um modelo só.' } };
    await clicar($("[data-salvar-modelo]"));
    expect(texto($("[data-modal-modelo] [role=alert]"))).toBe('"Corretiva" já está no modelo "Outro". Um tipo de OS vale em um modelo só.');
    respostaPost = { status: 201, corpo: { id: "mNovo" } };
    modelos = [GERAL_LINHA, { id: "mNovo", nome: "Corretiva (curto)", tiposOsIds: ["toCorr"], ativo: true, itens: 3 }];
    await clicar($("[data-salvar-modelo]"));
    expect(chamadas.filter((c) => c.metodo === "POST").at(-1)).toMatchObject({ url: "/api/tipos-equipamento/te1/checklist/modelos", corpo: { nome: "Corretiva (curto)", tiposOsIds: ["toCorr"], copiarDoGeral: true } });
    expect($("[data-modal-modelo]")).toBeNull();
    await esperarAte(() => $('[data-modelo="mNovo"]')?.getAttribute("aria-checked") === "true", "abriu no novo");
    expect(texto($("[role=status]"))).toBe("Modelo criado com os itens do Geral. Tire o que a corretiva não precisa e salve.");
  });

  it("24/12, lista pronta: o nome acompanha a lista até alguém escrever outro, a quantidade aparece e o servidor recebe o serviço", async () => {
    modelos = [GERAL_LINHA];
    await montar();
    await clicar($("[data-novo-modelo]"));
    const escolher = async (v: string) => { await act(async () => { const s = $<HTMLSelectElement>("[name=inicio-modelo]")!; s.value = v; s.dispatchEvent(new Event("change", { bubbles: true })); }); await esperar(); };
    await escolher("INSTALACAO");
    expect($<HTMLInputElement>("input[name='nome-modelo']")!.value).toBe("Instalação");
    expect(texto($("[data-resumo-pronto]"))).toMatch(/^\d+ itens, \d+ com medição$/);
    await escolher("CORRETIVA");
    expect($<HTMLInputElement>("input[name='nome-modelo']")!.value).toBe("Manutenção corretiva");
    await valor($<HTMLInputElement>("input[name='nome-modelo']"), "Conserto");
    await escolher("DESINSTALACAO");
    expect($<HTMLInputElement>("input[name='nome-modelo']")!.value).toBe("Conserto");
    await clicar($('[data-tipo-os-opcao="toCorr"] input'));
    respostaPost = { status: 201, corpo: { id: "mNovo" } };
    modelos = [GERAL_LINHA, { id: "mNovo", nome: "Conserto", tiposOsIds: ["toCorr"], ativo: true, itens: 9 }];
    await clicar($("[data-salvar-modelo]"));
    expect(chamadas.filter((c) => c.metodo === "POST").at(-1)!.corpo).toEqual({ nome: "Conserto", tiposOsIds: ["toCorr"], copiarDoGeral: false, pronto: "DESINSTALACAO" });
    await esperarAte(() => !!$("[role=status]"), "aviso");
    expect(texto($("[role=status]"))).toBe("Modelo criado com a lista pronta. Confira os itens e as faixas.");
  });

  it("'Editar modelo' grava nome e tipos; 'Inativar' pede confirmação; modelo inativo avisa", async () => {
    modelos = [GERAL_LINHA, CORR_LINHA];
    await montar();
    await clicar($('[data-modelo="mCorr"]'));
    await esperarAte(() => !!$("[data-editar-modelo]"), "editar");
    await clicar($("[data-editar-modelo]"));
    expect(($('[data-tipo-os-opcao="toCorr"] input') as HTMLInputElement).checked).toBe(true);
    expect($("[name=inicio-modelo]")).toBeNull(); // só ao criar
    await clicar($('[data-tipo-os-opcao="toPrev"] input'));
    await clicar($("[data-salvar-modelo]"));
    expect(chamadas.filter((c) => c.metodo === "PATCH").at(-1)).toMatchObject({ url: "/api/tipos-equipamento/te1/checklist/modelos/mCorr", corpo: { nome: "Corretiva (curto)", tiposOsIds: ["toCorr", "toPrev"] } });
    await clicar($("[data-editar-modelo]"));
    const avisos = await import("@/components/ui/avisos");
    const conf = vi.spyOn(avisos, "confirmar").mockResolvedValueOnce(false);
    await clicar($("[data-alternar-modelo]"));
    expect(conf.mock.calls[0][0]).toMatchObject({ titulo: "Inativar modelo", perigo: true });
    expect(chamadas.filter((c) => c.metodo === "PATCH").length).toBe(1);
    conf.mockResolvedValueOnce(true);
    modelos = [GERAL_LINHA, { ...CORR_LINHA, ativo: false }];
    await clicar($("[data-alternar-modelo]"));
    expect(chamadas.filter((c) => c.metodo === "PATCH").at(-1)!.corpo).toEqual({ ativo: false });
    await esperarAte(() => !!$("[data-modelo-inativo]"), "aviso de inativo");
    expect(texto($("[data-modelo-inativo]"))).toBe("Modelo inativo: não vale para as próximas OS. As OS que já começaram com ele seguem com ele.");
  });

  it("no 'Novo modelo', o tipo de OS que já está em outro modelo ativo vem travado, dizendo qual (um tipo de OS, um modelo)", async () => {
    modelos = [GERAL_LINHA, CORR_LINHA, { id: "mVelho", nome: "Antigo inativo", tiposOsIds: ["toPrev"], ativo: false, itens: 1 }];
    await montar();
    await clicar($("[data-novo-modelo]"));
    const corr = $('[data-tipo-os-opcao="toCorr"]')!;
    expect((corr.querySelector("input") as HTMLInputElement).disabled).toBe(true);
    expect(texto(corr.querySelector("[data-em-outro-modelo]"))).toBe("já no modelo Corretiva (curto)");
    // o inativo não trava; ao EDITAR o próprio modelo, os tipos dele ficam livres
    expect(($('[data-tipo-os-opcao="toPrev"] input') as HTMLInputElement).disabled).toBe(false);
  });

  it("sem permissão de gerenciar: escolhe e lê, sem 'Novo modelo' nem 'Editar modelo'", async () => {
    modelos = [GERAL_LINHA, CORR_LINHA];
    await montar(false);
    expect($("[data-novo-modelo]")).toBeNull();
    await clicar($('[data-modelo="mCorr"]'));
    await esperarAte(() => nomesItens()[0] === "Defeito confirmado", "leu o modelo");
    expect($("[data-editar-modelo]")).toBeNull();
  });
});
