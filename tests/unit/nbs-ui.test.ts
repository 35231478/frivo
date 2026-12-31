// @vitest-environment happy-dom
/**
 * NBS nas telas, num DOM de verdade:
 *  - cadastro de serviço: por padrão usa a NBS do item; sem ela, diz que falta e leva aos Dados fiscais; desmarcado, a busca
 *    traz as sugestões da correlação primeiro, com o campo VAZIO (nada é preenchido sozinho); salvar manda o escolhido;
 *  - Dados fiscais: um item por linha, "Definir NBS" abre o campo vazio, só grava depois de escolher e confirmar; excluir pergunta;
 *  - emissão: com o envio ligado e sem o código, o aviso aparece antes de emitir, com o atalho.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { tabelaNbsTela } from "@/lib/nfse/nbs-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/x", useSearchParams: () => new URLSearchParams(),
}));

const GESTOR = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] });
const GESTOR_FISCAL = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"], financeiro: ["visualizar", "medicoes", "fiscal"] });
const BASE = {
  descricao: null, unidade: "un", valorPadrao: "120", ativo: true, codigoMunicipal: null, aliquotaISS: "5", nfseTributacao: null, issRetido: false, discriminacaoPadrao: null, cnae: null,
  aliquotaPIS: null, aliquotaCOFINS: null, aliquotaCSLL: null, aliquotaIR: null, observacaoFiscal: null,
};
const HERDA = { ...BASE, id: "s1", nome: "Limpeza de split", codigo: "LIMP01", codigoLc116: "14.01" };
const PROPRIA = { ...BASE, id: "s2", nome: "Instalação", codigo: "INST01", codigoLc116: "14.06", codigoNbs: "101063200" };

let root: Root | undefined; let caixa: HTMLDivElement;
let enviados: { metodo: string; url: string; corpo: any }[]; let apoio: any; let itens: any; let previa: any; let recusa: string | null;
beforeEach(() => {
  enviados = []; recusa = null; previa = null;
  apoio = { cnaeEmpresa: "4322302", issEmpresa: 5, servicos: [], ibscbsPadrao: { classTrib: "000001", indOp: "050101" }, nbsPorItem: { "14.01": "120016000" } };
  itens = { envioLigado: false, itens: [
    { item: "14.01", descricao: "Lubrificação, limpeza", servicos: 3, proprios: 1, codigo: null, descricaoNbs: null, confirmadoPor: null, confirmadoEm: null },
    { item: "14.06", descricao: "Instalação e montagem", servicos: 1, proprios: 0, codigo: "101063200", descricaoNbs: "Serviços de instalação", confirmadoPor: "Ana Exemplo", confirmadoEm: "2026-12-30T15:00:00.000Z" },
  ] };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const u = new URL(url, "http://localhost"), metodo = init?.method ?? "GET";
    const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
    if (metodo !== "GET") {
      enviados.push({ metodo, url: `${u.pathname}${u.search}`, corpo: init?.body ? JSON.parse(String(init.body)) : null });
      return recusa ? json({ erro: recusa }, 400) : json({ ...HERDA, ok: true });
    }
    if (u.pathname === "/api/fiscal/nbs") return json(tabelaNbsTela());
    if (u.pathname === "/api/fiscal/nbs/itens") return json(itens);
    if (u.pathname === "/api/fiscal/apoio-servico") return json(apoio);
    if (u.pathname === "/api/fiscal/notas") return json({ medicaoId: "m1", podeEmitir: true, notas: [], previa, rascunho: null });
    if (u.searchParams.get("sugestoes") === "1") return json({ sugestoes: [] });
    return json({ itens: [HERDA, PROPRIA], total: 2, pagina: 1, porPagina: 50, contagens: { ativos: 2, inativos: 0, todos: 2 } });
  }));
});
function desmontar() { act(() => root?.unmount()); root = undefined; caixa?.remove(); }
afterEach(() => { desmontar(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
async function clicar(el: Element | null | undefined) { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); }
const botao = (r: RegExp) => [...document.querySelectorAll("button")].find((b) => r.test(txt(b)));
async function digitar(el: HTMLInputElement, v: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
}
const focar = (el: HTMLElement) => act(async () => { el.focus(); el.dispatchEvent(new FocusEvent("focusin", { bubbles: true })); });
const campoNbs = () => $<HTMLInputElement>('[data-campo-nbs] input[role="combobox"]')!;
const opcoes = () => [...document.querySelectorAll<HTMLElement>('[data-campo-nbs] [role="option"]')];
const escolher = async (codigo: string) => {
  await digitar(campoNbs(), codigo);
  await act(async () => { opcoes().find((o) => o.dataset.codigo === codigo)!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true })); });
};
async function montar(filho: any, permissoes: Permissoes = GESTOR_FISCAL) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { Avisos } = await import("@/components/ui/avisos");
  desmontar();
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: [createElement(Avisos, { key: "a" }), filho] })); });
  await esperar();
}
async function abrirServico(nome: string, permissoes?: Permissoes) {
  const { TelaServicos } = await import("@/components/config/telas/servicos");
  await montar(createElement(TelaServicos, { key: "t" }), permissoes);
  await clicar($(`[aria-label="Editar ${nome}"]`));
}
const caixaDoItem = () => $<HTMLInputElement>('[data-campo="nbsDoItem"] input')!;

describe("Cadastro de serviço: NBS", () => {
  it("por padrão usa a do item e mostra o código, com o atalho; sem ela, diz que falta", async () => {
    await abrirServico("Limpeza de split");
    expect(caixaDoItem().checked).toBe(true);
    expect(txt($("[data-nbs-herdada] > span"))).toBe("NBS do item 14.01: 1.2001.60.00");
    expect($("[data-atalho-nbs-itens]")!.getAttribute("href")).toMatch(/secao=dados-fiscais#nbs-por-item$/);
    apoio.nbsPorItem = {};
    await abrirServico("Limpeza de split");
    expect(txt($("[data-nbs-herdada] > span"))).toBe("O item 14.01 ainda não tem NBS definida.");
  });

  it("própria: o campo abre vazio, com as sugestões da correlação primeiro; salvar manda só o que foi escolhido", async () => {
    await abrirServico("Limpeza de split");
    await clicar(caixaDoItem());
    expect(campoNbs().value).toBe("");
    expect(txt($("[data-nbs-fonte]"))).toBe("25 sugestões para o item 14.01. Tabela NBS 1.01, de 22/01/2026.");
    await focar(campoNbs());
    expect(txt($("[data-campo-nbs] ul p"))).toBe("Sugestões para o item 14.01 (correlação oficial)");
    expect(opcoes().slice(0, 25).map((o) => o.dataset.codigo)).toContain("1.2001.60.00");
    await digitar(campoNbs(), "ar condicionado");
    expect(opcoes().map((o) => o.dataset.codigo)).toContain("1.0106.32.00");
    await escolher("1.0106.32.00");
    expect(campoNbs().value).toBe("1.0106.32.00");
    expect(txt($("[data-nbs-fora-da-correlacao]"))).toBe("Código fora da correlação oficial do item 14.01. Confirme com o contador.");
    await escolher("1.2001.81.00");
    expect($("[data-nbs-fora-da-correlacao]")).toBeNull();
    await clicar(botao(/^Salvar$/));
    expect(enviados.at(-1)!.corpo).toMatchObject({ codigoNbs: "1.2001.81.00" });
  });

  it("serviço com a própria abre com ela; marcar o item de novo salva vazio", async () => {
    await abrirServico("Instalação");
    expect([caixaDoItem().checked, campoNbs().value]).toEqual([false, "1.0106.32.00"]);
    await clicar(caixaDoItem());
    await clicar(botao(/^Salvar$/));
    expect(enviados.at(-1)!.corpo).toMatchObject({ codigoNbs: "" });
  });

  it("sem Financeiro › Fiscal: só leitura, sem atalho", async () => {
    await abrirServico("Instalação", GESTOR);
    expect([caixaDoItem().disabled, campoNbs().disabled]).toEqual([true, true]);
    await abrirServico("Limpeza de split", GESTOR);
    expect($("[data-atalho-nbs-itens]")).toBeNull();
  });
});

describe("Dados fiscais: NBS por item", () => {
  const abrir = async () => { const { NbsPorItem } = await import("@/components/fiscal/nbs-itens"); await montar(createElement(NbsPorItem, { key: "n" })); };
  const linha = (item: string) => $(`[data-item-nbs="${item}"]`)!;

  it("mostra os itens em uso, o que falta e quem confirmou", async () => {
    await abrir();
    expect(txt($("[data-nbs-situacao]"))).toBe("Envio na nota desligado: o código fica só no cadastro. 1 item sem NBS.");
    expect(txt(linha("14.01"))).toContain("NBS não definida");
    expect(txt(linha("14.01"))).toContain("3 serviços ativos · 1 com NBS própria");
    expect(txt(linha("14.06"))).toContain("1.0106.32.00 Serviços de instalação");
    expect(txt(linha("14.06"))).toContain("Confirmada por Ana Exemplo em 30/12/2026");
  });

  it("definir: o campo abre vazio e só grava depois de escolher e confirmar; o erro do servidor aparece", async () => {
    await abrir();
    await clicar(linha("14.01").querySelector("[data-definir-nbs]"));
    expect(campoNbs().value).toBe("");
    expect($<HTMLButtonElement>("[data-salvar-nbs]")!.disabled).toBe(true);
    expect(enviados).toEqual([]);
    await escolher("1.2001.60.00");
    recusa = "NBS fora da tabela oficial (Anexo B da NFS-e Nacional). Escolha um código da lista.";
    await clicar($("[data-salvar-nbs]"));
    expect(txt($("[data-erro-nbs]"))).toBe(recusa);
    recusa = null;
    await clicar($("[data-salvar-nbs]"));
    expect(enviados.at(-1)).toEqual({ metodo: "PUT", url: "/api/fiscal/nbs/itens", corpo: { item: "14.01", codigo: "1.2001.60.00" } });
    expect($("[data-form-nbs]")).toBeNull();
  });

  it("excluir pergunta antes", async () => {
    await abrir();
    await clicar(linha("14.06").querySelector("[data-excluir-nbs]"));
    expect(enviados).toEqual([]);
    expect(document.body.textContent).toContain("Excluir a NBS do item 14.06?");
    await clicar(botao(/^Excluir$/));
    expect(enviados.at(-1)).toMatchObject({ metodo: "DELETE", url: "/api/fiscal/nbs/itens?item=14.06" });
  });
});

describe("Emitir NFS-e: a NBS da nota", () => {
  const abrir = async (nbs: any) => {
    previa = {
      medicao: { id: "m1", numero: "MED-1", status: "PC_RECEBIDO" }, ambiente: "HOMOLOGACAO", ambienteLabel: "Homologação (testes)", pendencias: [], itensSemServico: [], jaEmNota: 0, produtos: { quantidade: 0, valor: 0 },
      tomador: { nome: "Rede Exemplo", cpfCnpj: "11222333000181", emails: [] },
      grupos: [{ chave: "g1", rotulo: "Código 14.01", codigoLc116: "14.01", codigoTributacao: "14.01", aliquota: 5, retido: false, valorServicos: 100, valorDesconto: 0, discriminacao: "Manutenção", itens: [{ id: "i", descricao: "Manutenção", quantidade: 1, valorTotal: 100, desconto: 0 }], nbs }],
    };
    const { EmitirNfseModal } = await import("@/components/fiscal/nfse-notas");
    await montar(createElement(EmitirNfseModal, { key: "e", medicaoId: "m1", origem: "MEDICAO", onFechar: () => {}, onEmitido: () => {} }));
    return $("[data-campo-nbs-nota]")!;
  };
  const CODIGO = [{ codigo: "1.2001.60.00", descricao: "Serviços de manutenção" }];

  it("ligado e sem o código: aviso antes de enviar, com o atalho para definir", async () => {
    const campo = await abrir({ codigos: [], envio: "LIGADO", falta: true, href: "/configuracoes?aba=x&secao=dados-fiscais#nbs-por-item" });
    expect(campo.dataset.campoNbsNota).toBe("FALTA");
    expect(txt(campo)).toBe("NBS *—Falta a NBS. No Padrão Nacional, a nota não é enviada sem ela. Definir NBS do item");
    expect(campo.querySelector("a")!.getAttribute("href")).toMatch(/#nbs-por-item$/);
  });
  it("com o código: mostra o código e diz se ele vai na nota", async () => {
    const texto = async (envio: string) => txt(await abrir({ codigos: CODIGO, envio, falta: false, href: "#" }));
    expect(await texto("LIGADO")).toBe("NBS *1.2001.60.00 | Serviços de manutençãoVai na nota do Padrão Nacional.");
    expect(await texto("DESLIGADO")).toBe("NBS1.2001.60.00 | Serviços de manutençãoEnvio desligado: a nota sai sem a NBS.");
    expect(await texto("SEM_IBSCBS")).toBe("NBS1.2001.60.00 | Serviços de manutençãoNota sem IBS e CBS: a NBS não é enviada.");
  });
});

describe("Emitir NFS-e: recusa por falta da NBS", () => {
  it("a lista de pendências aparece e o botão trava", async () => {
    previa = {
      medicao: { id: "m1", numero: "MED-1", status: "PC_RECEBIDO" }, ambiente: "HOMOLOGACAO", ambienteLabel: "Homologação (testes)", pendencias: [], itensSemServico: [], jaEmNota: 0, produtos: { quantidade: 0, valor: 0 },
      tomador: { nome: "Rede Exemplo", cpfCnpj: "11222333000181", emails: [] },
      grupos: [{ chave: "g1", rotulo: "Código 14.01", codigoLc116: "14.01", codigoTributacao: "14.01", aliquota: 5, retido: false, valorServicos: 100, valorDesconto: 0, discriminacao: "Manutenção", itens: [{ id: "i", descricao: "Manutenção", quantidade: 1, valorTotal: 100, desconto: 0 }], nbs: { codigos: [], envio: "LIGADO", falta: true, href: "#" } }],
    };
    const { EmitirNfseModal } = await import("@/components/fiscal/nfse-notas");
    await montar(createElement(EmitirNfseModal, { key: "e", medicaoId: "m1", origem: "MEDICAO", onFechar: () => {}, onEmitido: () => {} }));
    const base = fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (init?.method === "POST"
      ? new Response(JSON.stringify({ erro: "Faltam dados para emitir.", pendencias: [{ area: "servico", chave: "g1", texto: "Código 14.01: falta a NBS do serviço, obrigatória na nota com IBS e CBS.", link: "/x", rotuloLink: "Definir NBS do item" }] }), { status: 409 })
      : base(url, init))));
    await clicar(botao(/^Emitir/));
    expect(txt($("[data-pendencias]"))).toContain("falta a NBS do serviço");
    expect((botao(/^Emitir/) as HTMLButtonElement).disabled).toBe(true);
  });
});
