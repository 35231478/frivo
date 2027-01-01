// @vitest-environment happy-dom
/** Excluir a conta com lançamentos e a Nova conta pelo extrato (auditoria do Conta Azul, linhas 204 e 206 a 208) */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { nomeDaEncerrada, nomeSemMarca, contaEncerrada } from "@/lib/financeiro/encerrar-conta";
import { FRASE_TIPO, inicioPeloExtrato, TIPOS_CONTA } from "@/lib/financeiro/contas-financeiras";
import { lerOfx } from "@/lib/financeiro/ofx";

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/financeiro/contas-financeiras", useSearchParams: () => new URLSearchParams() }));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));
vi.mock("@/components/ui/avisos", () => avisos);
/** A mensagem da última pergunta */
const perguntou = () => String((avisos.confirmar.mock.lastCall as unknown as [{ mensagem: string }])[0].mensagem);

let root: Root, el: HTMLElement, situacao: Record<string, unknown>;
let pedidos: { url: string; metodo: string; corpo: any }[] = [];
const VAZIO = { receitas: 0, despesas: 0, receitasRepetem: 0, despesasRepetem: 0, contratos: 0, cartoes: 0 };
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const esperar = (ms = 10) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const clicar = async (s: string) => { const e = $(s); expect(e, s).not.toBeNull(); await act(async () => { e!.click(); }); await esperar(); };

beforeAll(async () => {
  for (const m of [() => import("@/components/financeiro/encerrar-conta"), () => import("@/components/financeiro/excluir-conta-financeira"), () => import("@/components/cadastros/editores/editor-conta-financeira"), () => import("@/components/providers/permissoes-provider")]) await m();
}, 120_000);
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  pedidos = []; avisos.toast.mockClear(); avisos.confirmar.mockClear(); nav.push.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? "GET", ok = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status });
    if (metodo !== "GET") pedidos.push({ url: String(url), metodo, corpo: init?.body instanceof FormData ? Object.fromEntries(init.body.entries()) : init?.body ? JSON.parse(String(init.body)) : null });
    if (String(url).endsWith("/encerrar")) return metodo === "GET" ? ok(situacao) : ok({ ok: true, nome: "x", destino: "Outra conta" });
    if (String(url).startsWith("/api/cadastros/contas-bancarias?")) return ok([{ id: "a", nome: "Esta", tipo: "CORRENTE" }, { id: "b", nome: "Outra conta", tipo: "CORRENTE" }, { id: "k", nome: "Cartão", tipo: "CARTAO_CREDITO" }]);
    if (url === "/api/cadastros/contas-bancarias") return ok({ id: "nova", nome: "Banco Exemplo" }, 201);
    if (url === "/api/financeiro/conciliacao/importar") return ok({ importacaoId: "i", novos: 2, fim: "2026-12-15" });
    return ok({ ok: true });
  }));
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

describe("204: excluir a conta com lançamentos", () => {
  const abrir = async () => {
    const { EncerrarConta } = await import("@/components/financeiro/encerrar-conta");
    const { excluirContaFinanceira } = await import("@/components/financeiro/excluir-conta-financeira");
    await act(async () => { root.render(createElement(EncerrarConta)); });
    const r = { fim: undefined as unknown };
    void excluirContaFinanceira({ id: "a", nome: "Esta" }).then((x) => { r.fim = x; });
    await esperar(40);
    return r;
  };

  it("diz o que há nela, pede a outra conta, sem a própria nem o cartão quando ela paga um, e devolve o que aconteceu", async () => {
    situacao = { semUso: false, saldo: 713.41, tipo: "CORRENTE", bloqueio: null, emAberto: { ...VAZIO, receitas: 2, despesas: 1, cartoes: 1 } };
    const r = await abrir();
    expect($("[data-em-aberto]")!.textContent!.replace(/\s/g, " ")).toBe("saldo de R$ 713,41, 2 receitas em aberto, 1 despesa em aberto, 1 cartão com a fatura paga por ela");
    await clicar("[data-confirmar-encerrar]");
    expect($("[data-erro-encerrar]")!.textContent).toContain("Escolha a conta");
    expect(pedidos).toHaveLength(0);
    await clicar("[data-conta-destino] button");
    expect([...document.querySelectorAll("[data-opcao]")].map((o) => (o as HTMLElement).dataset.opcao)).toEqual(["b"]);
    await clicar("[data-opcao=\"b\"]");
    await clicar("[data-confirmar-encerrar]");
    expect(pedidos).toEqual([{ url: "/api/contas-bancarias/a/encerrar", metodo: "POST", corpo: { destinoId: "b" } }]);
    expect($("[data-encerrar-conta]")).toBeNull();
    expect(r.fim).toBe("encerrada");
    expect(avisos.toast).toHaveBeenCalledWith("Conta excluída. O saldo e os lançamentos em aberto passaram para Outra conta.");
  });

  it("sem uso, pergunta e apaga; com bloqueio, diz o motivo e não grava", async () => {
    situacao = { semUso: true, saldo: 0, tipo: null, bloqueio: null, emAberto: VAZIO };
    expect((await abrir()).fim).toBe("excluida");
    expect(pedidos.map((p) => p.metodo)).toEqual(["DELETE"]);
    expect(perguntou()).not.toContain("saldo");
    // Só com o saldo inicial: a pergunta diz quanto deixa de contar
    situacao = { semUso: true, saldo: 500, tipo: null, bloqueio: null, emAberto: VAZIO };
    await abrir();
    expect(perguntou().replace(/\s/g, " ")).toContain("O saldo de R$ 500,00 deixa de contar nos totais.");
    pedidos = [];
    situacao = { semUso: false, saldo: 0, tipo: "CORRENTE", bloqueio: "Desligue “Emite boleto” antes.", emAberto: VAZIO };
    expect((await abrir()).fim).toBeNull();
    expect(pedidos).toHaveLength(0);
  });

  it("o nome da encerrada não repete, cabe no campo e volta ao original", () => {
    expect(nomeDaEncerrada("Banco", [])).toBe("Banco (Encerrada)");
    expect(nomeDaEncerrada("Banco", ["banco (encerrada)"])).toBe("Banco (Encerrada 2)");
    expect(nomeDaEncerrada("x".repeat(120), [])).toHaveLength(120);
    expect(nomeSemMarca("Banco (Encerrada 2)")).toBe("Banco");
    expect([contaEncerrada({ nome: "Banco (Encerrada)", ativo: false }), contaEncerrada({ nome: "Banco", ativo: false })]).toEqual([true, false]);
  });
});

const OFX = "OFXHEADER:100\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST><DTSTART>20261201<DTEND>20261215\n<STMTTRN><DTPOSTED>20261203<TRNAMT>250.40<FITID>1<MEMO>PIX\n<STMTTRN><DTPOSTED>20261215<TRNAMT>-100.15<FITID>2<MEMO>TARIFA\n</BANKTRANLIST><LEDGERBAL><BALAMT>1150.25<DTASOF>20261215</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>";
describe("206 a 208: a Nova conta", () => {
  it("o começo pelo extrato: a data da primeira linha e o saldo do dia anterior; sem saldo no arquivo, só a data", () => {
    const r = lerOfx(OFX);
    expect(r.ok && inicioPeloExtrato(r.extrato)).toEqual({ dia: "2026-12-03", saldo: 1000 });
    expect(r.ok && inicioPeloExtrato({ ...r.extrato, saldo: null })).toEqual({ dia: "2026-12-03", saldo: null });
    for (const t of TIPOS_CONTA) expect(FRASE_TIPO[t]).toMatch(/^[A-ZO].{10,60}\.$/);
  });

  it("tela cheia, frase em cada tipo; na conta em banco, importar o extrato sugere o saldo, cria a conta e abre a conciliação", async () => {
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { EditorContaFinanceira } = await import("@/components/cadastros/editores/editor-conta-financeira");
    const onSalvo = vi.fn();
    await act(async () => { root.render(createElement(PermissoesProvider, { role: "ADMIN", children: createElement(EditorContaFinanceira, { item: null, aberto: true, onFechar: vi.fn(), onSalvo, contas: [], hoje: "2026-12-23" }) } as any)); });
    expect($("[data-tela-cheia]")).not.toBeNull();
    expect(document.querySelectorAll("[data-frase-tipo]")).toHaveLength(8);
    await clicar("[data-tipo-conta=\"POUPANCA\"] input"); await clicar("[data-continuar]");
    await act(async () => {
      const campo = $("[data-campo=\"nome\"]") as HTMLInputElement;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, "Banco Exemplo");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await clicar("[data-continuar]");
    expect($("[data-passo=\"3\"]")!.textContent).toContain("Defina a forma de cadastro");
    expect($("[data-passo-saldo]")).toBeNull();
    await clicar("[data-forma=\"IMPORTAR\"] input");
    const input = $("[data-arquivo-ofx]") as HTMLInputElement;
    Object.defineProperty(input, "files", { value: [new File([OFX], "extrato.ofx")], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar(30);
    expect($("[data-extrato-lido]")!.textContent).toContain("2 lançamentos");
    expect(($("[data-campo=\"saldoInicial\"]") as HTMLInputElement).value).toContain("1.000,00");
    await clicar("[data-salvar-conta]"); await esperar(30);
    expect(pedidos.map((p) => p.url)).toEqual(["/api/cadastros/contas-bancarias", "/api/financeiro/conciliacao/importar"]);
    expect(pedidos[0].corpo).toMatchObject({ tipo: "POUPANCA", saldoInicial: 1000, saldoInicialEm: "2026-12-03" });
    expect(pedidos[1].corpo.contaId).toBe("nova");
    expect(onSalvo).toHaveBeenCalled();
    expect(nav.push).toHaveBeenCalledWith("/financeiro/contas-financeiras/nova?aba=pendentes&mes=2026-12");
    // O push vem antes do aviso a quem abriu: o refresh da lista, chamado antes, era descartado e prendia a navegação
    expect(nav.push.mock.invocationCallOrder[0]).toBeLessThan(onSalvo.mock.invocationCallOrder[0]);
  });
});
