// @vitest-environment happy-dom
/** Frivo IA, "Orçamento pela conversa": o cartão na conversa. Preço em branco segura o Confirmar; nada sai sem o clique. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/frivo-ia", useSearchParams: () => new URLSearchParams() }));
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { ConversaFrivoIA } from "@/components/ia/conversa-frivo-ia";
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const tubo = { descricao: "Tubo", unidade: "m", comportamento: "INCLUSO_NO_SERVICO", quantidade: 3, quantidadePadrao: 3, valorVendaUnit: 45, origem: "KIT", escalaComprimento: true, quantidadePorMetro: 1 };
const op = (id: string, nome: string, preco: number | null) => ({ id, tipo: "SERVICO", nome, preco, origem: preco ? "CADASTRO" : "SEM", tabela: null });
const base = { tipo: "SERVICO", quantidade: 1, metros: null, materiais: [], opcoes: [], nota: "", tabela: null };
const ORCAR = {
  cliente: { id: "c1", nome: "Clínica do Dr. João" }, escolha: "c1", unidadeId: "l1", locais: [{ id: "l1", nome: "Consultórios", iss: 0 }, { id: "l2", nome: "Anexo", iss: 5 }], iss: 0, regra: "INCLUSO", podeAlterarTabela: false, motivoTabela: "",
  itens: [
    { ...base, chave: "i1", dito: "Instalação de split 12.000", nome: "Instalação de split 12.000", catalogoId: "s12", quantidade: 3, preco: 650, origem: "CADASTRO", metros: { linha: 5, padrao: 3, valor: 80 }, materiais: [tubo], opcoes: [op("s12", "Instalação de split 12.000", 650), op("s18", "Instalação de split 18.000", 800)] },
    { ...base, chave: "i2", dito: "Pintura", nome: "Pintura", catalogoId: null, preco: null, origem: "SEM" },
  ],
  prazo: "", garantiaServico: "90 dias", garantiaPecas: "", validade: "2027-01-15", descricao: "",
};
let caixa: HTMLDivElement; let root: Root; let materiais: { status: number; corpo: unknown };
const acoes: any[] = [], pedidos: string[] = [];
beforeEach(() => {
  window.sessionStorage.clear(); acoes.length = 0; pedidos.length = 0; materiais = { status: 200, corpo: { materiais: [], metros: null } };
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "Content-Type": "application/json" } });
    if (url === "/api/ia/acoes") { acoes.push(JSON.parse(String(init.body))); return json({ feito: { texto: "ORC-1 em rascunho.", href: "/orcamentos/o1", linhas: ["Total: R$ 2.930,00"] } }); }
    if (url.startsWith("/api/orcamentos/materiais-padrao")) { pedidos.push(url); return json(materiais.corpo, materiais.status); }
    if (url.startsWith("/api/ia") && init.method === "POST") return json({ resposta: "O cartão está abaixo para conferir.", ferramentas: [], listas: [], propostas: [{ tipo: "novo_orcamento", titulo: "Novo orçamento", token: "selo.assinado", linhas: ["Cliente: X"], avisos: ["Fica em rascunho. Nada vai ao cliente."], orcar: ORCAR }] });
    return json([]);
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: HTMLElement) => { await act(async () => { el.click(); }); await esperar(); };
const escrever = async (campo: HTMLElement, v: string) => {
  await act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(campo), "value")!.set!.call(campo, v); campo.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const mostrar = async () => {
  await act(async () => { root.render(createElement(ModulosProvider, { desligados: [], children: createElement(ConversaFrivoIA, { pagina: true, guardarEm: "frivo-ia:u1", estado: { disponivel: true, ferramentas: [] }, sugestoes: [] }) })); });
  await esperar();
};
async function abrir() {
  await mostrar();
  await escrever($("textarea")!, "instalação de 3 splits de 12 mil na clínica do Dr. João, 5 metros de linha cada, e pintura");
  await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  await vi.waitFor(async () => { await esperar(); expect($("[data-formulario-orcar]")).not.toBeNull(); }, { timeout: 5000 });
}
const item = (k: string, sel = "") => $(`[data-item-orcar=${k}] ${sel}`.trim())!;
const escolher = async (k: string, nome: string) => {
  await clicar(item(k, "[data-escolha-item] button") ?? item(k, "button[data-escolha-item]"));
  await clicar([...document.querySelectorAll<HTMLElement>("[role=option]")].find((o) => txt(o).includes(nome))!);
};

describe("Chat da Frivo IA: o cartão do orçamento", () => {
  it("cliente, itens, de onde veio o preço, metros a mais e o total sem o que está em branco", async () => {
    await abrir();
    expect(txt($("[data-cliente-orcar]"))).toBe("Clínica do Dr. João");
    expect([txt(item("i1", "[data-origem-preco]")), txt(item("i2", "[data-origem-preco]"))]).toEqual(["Preço do cadastro", "Item fora do cadastro. Informe o preço."]);
    expect(txt(item("i1", "[data-inclusos-item]"))).toBe("Metros a mais: R$ 480,00, dentro do valor total");
    expect(txt($("[data-totais-orcar]"))).toBe("Total: R$ 2.430,00Total sem os itens em branco.");
    expect(acoes).toEqual([]);
  });

  it("orçamento anterior: diz qual, abre em outra guia, e a descrição acompanha os itens até ser escrita", async () => {
    const antes = { ...ORCAR };
    Object.assign(ORCAR, {
      descricaoDigitada: false, condicoes: { id: "o9", codigo: "ORC-9", quais: ["prazo", "garantia dos serviços"] },
      itens: [{ ...ORCAR.itens[0], preco: 620, origem: "ORCAMENTO", cadastro: 650, base: { id: "o9", codigo: "ORC-9", data: "2026-11-10", cliente: "", preco: 620 } }, ORCAR.itens[1]],
    });
    try {
      await abrir();
      expect(txt(item("i1", "[data-origem-preco]"))).toBe("Preço do orçamento ORC-9, 10/11/2026, mesmo cliente. No cadastro: R$ 650,00. Abrir ORC-9");
      expect(["href", "target"].map((a) => item("i1", "[data-abrir-base]").getAttribute(a))).toEqual(["/orcamentos/o9", "_blank"]);
      expect(txt($("[data-condicoes-orcar]"))).toBe("Prazo e garantia dos serviços do orçamento ORC-9. Abrir ORC-9");
      await escrever(item("i1", "[data-quantidade-item]"), "2");
      expect($<HTMLTextAreaElement>("[data-descricao-orcar]")!.value).toBe("2 x Instalação de split 12.000, 5 m de linha por unidade; Pintura. Local: Consultórios.");
      await escrever($("[data-descricao-orcar]")!, "Só a sala 2");
      await escrever(item("i1", "[data-preco-item]"), "600");
      expect([$<HTMLTextAreaElement>("[data-descricao-orcar]")!.value, txt(item("i1", "[data-origem-preco]"))]).toEqual(["Só a sala 2", "Preço digitado no cartão"]);
    } finally { Object.assign(ORCAR, { descricaoDigitada: undefined, condicoes: undefined }, antes); }
  });
  it("preço em branco: o erro fica no item e nada é enviado; preenchido, vai com o que está no cartão", async () => {
    await abrir();
    await clicar($("[data-confirmar-proposta]")!);
    expect(acoes).toEqual([]);
    expect([txt(item("i2", "[data-erro-item]")), txt($("[data-erro-proposta]"))]).toEqual(["Informe o preço.", "Confira os campos marcados."]);
    await escrever(item("i2", "[data-preco-item]"), "500");
    expect(txt(item("i2", "[data-origem-preco]"))).toBe("Preço digitado no cartão, item fora do cadastro");
    await escrever($("[data-prazo-orcar]")!, "5 dias úteis");
    await clicar($("[data-confirmar-proposta]")!);
    expect(acoes).toHaveLength(1);
    expect(acoes[0]).toMatchObject({ token: "selo.assinado", orcar: { unidadeId: "l1", prazo: "5 dias úteis", garantiaServico: "90 dias", total: 2930, itens: [{ catalogoId: "s12", quantidade: 3, preco: 650, metros: 5 }, { catalogoId: null, descricao: "Pintura", preco: 500 }] } });
    expect($("[data-formulario-orcar]")).toBeNull();
    expect(txt(caixa)).toContain("ORC-1 em rascunho.");
  });

  it("entrada: recolhida; aberta, lista cada vencimento, e o erro fica no campo", async () => {
    await abrir();
    await escrever(item("i2", "[data-preco-item]"), "500");
    expect($("[data-entrada]")).toBeNull();
    await clicar($("[data-por-entrada]")!);
    await clicar($("[data-confirmar-proposta]")!);
    expect([acoes.length, txt($("[data-entrada]")).includes("Informe o percentual da entrada.")]).toEqual([0, true]);
    await escrever($("[data-entrada] [data-desconto-valor]")!, "30");
    const s = $<HTMLSelectElement>("[data-parcelas-saldo]")!;
    await act(async () => { s.value = "3"; s.dispatchEvent(new Event("change", { bubbles: true })); });
    const linhas = [...document.querySelectorAll<HTMLElement>("[data-plano-orcar] li")].map((l) => txt(l).split(" · ").filter((_, k) => k !== 1).join(" "));
    expect(linhas).toEqual(["Entrada R$ 879,00", "2/4 R$ 683,68", "3/4 R$ 683,66", "4/4 R$ 683,66"]);
    await clicar($("[data-confirmar-proposta]")!);
    expect(acoes[0]).toMatchObject({ orcar: { total: 2930, entrada: { tipo: "PERCENTUAL", valor: 30, parcelas: 3 } } });
  });

  it("trocar o item traz o preço e os materiais pela consulta da tela; se ela falha, fica como estava", async () => {
    await abrir();
    materiais.status = 500;
    await escolher("i1", "18.000");
    expect(txt(item("i1", "[data-total-item]"))).toBe("R$ 2.430,00");
    materiais.status = 200;
    await escolher("i1", "18.000");
    expect(pedidos.at(-1)).toBe("/api/orcamentos/materiais-padrao?servicoId=s18&clienteId=c1");
    expect(txt(item("i1", "[data-total-item]"))).toBe("R$ 2.400,00");
  });

  it("tirar um item e reabrir a conversa: o cartão guarda o que mudou", async () => {
    await abrir();
    await clicar($("[aria-label='Tirar Pintura']")!);
    expect($("[data-item-orcar=i2]")).toBeNull();
    act(() => root.unmount()); root = createRoot(caixa);
    await mostrar();
    await vi.waitFor(async () => { await esperar(); expect($("[data-item-orcar=i1]")).not.toBeNull(); });
    expect($("[data-item-orcar=i2]")).toBeNull();
    expect($("[aria-label^='Tirar']")).toBeNull();
  });
});
