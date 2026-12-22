// @vitest-environment happy-dom
/**
 * NOTAS RECEBIDAS, PR2 — as regras puras da conta que nasce da NFS-e (valor líquido, vencimento no dia da emissão,
 * competência, possível duplicidade) e a tela num DOM de verdade: o menu da nota (Gerar, Vincular, Abrir conta,
 * Desfazer vínculo, XML e PDF) e o Vincular (sugerida marcada, busca, recusa do servidor na tela).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  dadosDaConta, geraSozinha, janelaDuplicidade, motivoNaoGerar, pareceMesmaConta, situacaoNaTela, valorAPagar,
} from "@/lib/notas-recebidas/conta";
import type { NotaRecebidaLinha } from "@/lib/notas-recebidas/servidor";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: nav.refresh, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro/notas-recebidas", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

describe("a conta que nasce da nota", () => {
  const base = {
    serie: "900", numero: "101", chave: "5".repeat(50), dataEmissao: new Date("2026-12-11T01:30:00Z"), // 10/12 22:30 em Brasília
    competencia: "2026-11-01", valor: 1850, valorLiquido: 1813, descricao: "Manutenção   preventiva\n do chiller",
  };

  it("valor líquido, vencimento no dia da emissão em Brasília, competência da nota e a chave na observação", () => {
    expect(dadosDaConta(base)).toEqual({
      descricao: "Serviço NFS-e 900-101", valor: 1813, dataVencimento: "2026-12-10", dataCompetencia: "2026-11-01",
      observacao: `NFS-e recebida, chave ${"5".repeat(50)}. Serviço: Manutenção preventiva do chiller`,
    });
    expect(dadosDaConta({ ...base, serie: null, competencia: null, descricao: null })).toMatchObject({
      descricao: "Serviço NFS-e 101", dataCompetencia: "2026-12-10", observacao: `NFS-e recebida, chave ${"5".repeat(50)}.`,
    });
  });

  it("o líquido só vale quando é positivo e não passa do valor da nota", () => {
    expect(valorAPagar(1850, 1813)).toBe(1813);
    expect(valorAPagar(1850, null)).toBe(1850);
    expect(valorAPagar(1850, 0)).toBe(1850);
    expect(valorAPagar(1850, 1900)).toBe(1850);
  });

  it("gerar: com conta, não; cancelada, não; a conta excluída volta a A informar", () => {
    expect(motivoNaoGerar({ cancelada: false, temConta: false })).toBeNull();
    expect(motivoNaoGerar({ cancelada: true, temConta: false })).toBe("A nota foi cancelada pelo fornecedor.");
    expect(motivoNaoGerar({ cancelada: true, temConta: true })).toBe("Esta nota já tem conta a pagar.");
    expect(situacaoNaTela("IMPORTADA", true)).toBe("IMPORTADA");
    expect(situacaoNaTela("IMPORTADA", false)).toBe("A_INFORMAR");
  });

  it("sozinha, só a nota do mês da ativação em diante (o mês de Brasília); sem a data da ativação, todas", () => {
    const ativada = new Date("2026-12-05T13:00:00Z");
    expect(geraSozinha(new Date("2026-12-01T03:00:00Z"), ativada)).toBe(true); // 01/12 00:00 em Brasília
    expect(geraSozinha(new Date("2026-12-01T02:59:00Z"), ativada)).toBe(false); // 30/11 23:59 em Brasília
    expect(geraSozinha(new Date("2027-01-10T12:00:00Z"), ativada)).toBe(true);
    expect(geraSozinha(new Date("2020-01-01T12:00:00Z"), null)).toBe(true);
  });

  it("possível duplicidade: mesmo fornecedor (cadastro ou CNPJ), valor cheio ou líquido, perto da emissão", () => {
    const n = { fornecedorId: "f1", emitenteCnpj: "22111111000101", valor: 1850, valorLiquido: 1813, dataEmissao: new Date("2026-12-10T15:00:00Z") };
    const c = { fornecedorId: null, fornecedorCnpj: "22.111.111/0001-01", valorTotal: 1813, data: new Date("2026-12-20T12:00:00Z") };
    expect(pareceMesmaConta(n, c)).toBe(true);
    expect(pareceMesmaConta(n, { ...c, valorTotal: 1850 })).toBe(true);
    expect(pareceMesmaConta(n, { ...c, fornecedorCnpj: null, fornecedorId: "f1" })).toBe(true);
    expect(pareceMesmaConta(n, { ...c, valorTotal: 1813.5 })).toBe(false);
    expect(pareceMesmaConta(n, { ...c, fornecedorCnpj: "33222222000102" })).toBe(false);
    expect(pareceMesmaConta(n, { ...c, fornecedorCnpj: null })).toBe(false);
    expect(pareceMesmaConta(n, { ...c, data: new Date("2027-03-15T12:00:00Z") })).toBe(false); // > 90 dias depois
    expect(pareceMesmaConta(n, { ...c, data: new Date("2026-10-05T12:00:00Z") })).toBe(false); // > 60 dias antes
    const j = janelaDuplicidade(n.dataEmissao);
    expect(j.gte.toISOString().slice(0, 10)).toBe("2026-10-11");
    expect(j.lte.toISOString().slice(0, 10)).toBe("2027-03-10");
  });
});

/* ───────── A tela ───────── */

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }> = {};
const chamadas: string[] = [];

const linha = (o: Partial<NotaRecebidaLinha> = {}): NotaRecebidaLinha => ({
  id: "n1", dataEmissao: "2026-12-10T15:00:00.000Z", emitenteNome: "Fornecedor B Ltda", emitenteCnpj: "33222222000102",
  serie: "900", numero: "105", valor: 700, valorLiquido: null, situacao: "A_INFORMAR", situacaoLabel: "A informar",
  cancelada: false, descricao: "Preventiva", tipo: "NFSE", temXml: true, temPdf: true, manifestacao: null, conta: null, compra: null, bloqueioCompra: null, parecidas: [], ...o,
});

beforeAll(async () => { await import("@/components/fiscal/recebidas-acoes"); }, 60_000);
beforeEach(() => {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  chamadas.length = 0;
  respostas = {};
  avisos.toast.mockClear(); avisos.confirmar.mockClear(); nav.refresh.mockClear();
  globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const chave = `${init?.method ?? "GET"} ${String(url).split("?")[0]}`;
    chamadas.push(`${init?.method ?? "GET"} ${url}${init?.body ? ` ${init.body}` : ""}`);
    const r = respostas[chave] ?? { status: 500, corpo: { erro: "sem resposta" } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }) as any;
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });

async function montar(n: NotaRecebidaLinha, podeLancar = true) {
  const { AcoesRecebida } = await import("@/components/fiscal/recebidas-acoes");
  await act(async () => { root.render(createElement(AcoesRecebida, { n, podeLancar })); });
}
async function abrirMenu() {
  await act(async () => { (caixa.querySelector("button[aria-haspopup=menu]") as HTMLButtonElement).click(); });
  return document.querySelector("[data-menu-acoes]") as HTMLElement;
}
const itens = (menu: HTMLElement) => [...menu.querySelectorAll("[role=menuitem]")].map((e) => e.textContent?.trim());
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

describe("o menu da nota recebida", () => {
  it("A informar, quem lança: Gerar, Vincular, XML e PDF; sem a permissão, só os arquivos", async () => {
    await montar(linha());
    expect(itens(await abrirMenu())).toEqual(["Gerar conta a pagar", "Vincular a uma conta", "Baixar XML", "Baixar PDF"]);
    act(() => root.unmount());
    root = createRoot(caixa);
    await montar(linha(), false);
    expect(itens(await abrirMenu())).toEqual(["Baixar XML", "Baixar PDF"]);
  });

  it("com conta: Abrir conta a pagar (o link) e, na vinculada, Desfazer vínculo", async () => {
    await montar(linha({ situacao: "VINCULADA", situacaoLabel: "Vinculada", conta: { id: "cp9", numero: "CP-902", cancelada: false } }));
    const menu = await abrirMenu();
    expect(itens(menu)).toEqual(["Abrir conta a pagar", "Desfazer vínculo", "Baixar XML", "Baixar PDF"]);
    expect(menu.querySelector("[data-abrir-conta]")?.getAttribute("href")).toBe("/financeiro/contas-pagar/cp9");
  });

  it("Gerar sem parecida: chama o servidor direto e avisa a conta gerada", async () => {
    respostas["POST /api/fiscal/recebidas/n1/gerar"] = { status: 201, corpo: { contaId: "cp1", numero: "CP-77", fornecedorCriado: true } };
    await montar(linha());
    const menu = await abrirMenu();
    await act(async () => { (menu.querySelector("[data-gerar-conta]") as HTMLElement).click(); });
    await esperar();
    expect(avisos.confirmar).not.toHaveBeenCalled();
    expect(chamadas).toEqual(["POST /api/fiscal/recebidas/n1/gerar"]);
    expect(avisos.toast).toHaveBeenCalledWith("Conta CP-77 gerada e fornecedor cadastrado.");
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("Gerar com parecida: pergunta antes; desistir não chama o servidor; recusa do servidor vira aviso de erro", async () => {
    const parecida = { id: "cp-900", numero: "CP-900", descricao: "Manutenção", fornecedor: "Fornecedor B Ltda", valor: 700, vencimento: "2026-12-15", status: "PAGO_TOTAL" };
    avisos.confirmar.mockResolvedValueOnce(false);
    await montar(linha({ parecidas: [parecida] }));
    await act(async () => { ((await abrirMenu()).querySelector("[data-gerar-conta]") as HTMLElement).click(); });
    await esperar();
    expect((avisos.confirmar.mock.calls[0][0] as any).mensagem).toBe("A conta CP-900 tem o mesmo fornecedor e o mesmo valor. Gerar outra conta para esta nota mesmo assim?");
    expect(chamadas).toEqual([]);

    respostas["POST /api/fiscal/recebidas/n1/gerar"] = { status: 409, corpo: { erro: "Esta nota já tem conta a pagar." } };
    await act(async () => { ((await abrirMenu()).querySelector("[data-gerar-conta]") as HTMLElement).click(); });
    await esperar();
    expect(chamadas).toEqual(["POST /api/fiscal/recebidas/n1/gerar"]);
    expect(avisos.toast).toHaveBeenCalledWith("Esta nota já tem conta a pagar.", "erro");
  });

  it("nota cancelada: Gerar desabilitado com o motivo", async () => {
    await montar(linha({ cancelada: true }));
    const item = (await abrirMenu()).querySelector("[data-gerar-conta]") as HTMLElement;
    expect(item.getAttribute("aria-disabled") ?? (item as HTMLButtonElement).disabled?.toString()).toBe("true");
  });

  it("Desfazer vínculo: pergunta e chama o DELETE", async () => {
    respostas["DELETE /api/fiscal/recebidas/n1/vincular"] = { status: 200, corpo: { ok: true } };
    await montar(linha({ situacao: "VINCULADA", situacaoLabel: "Vinculada", conta: { id: "cp9", numero: "CP-902", cancelada: false } }));
    await act(async () => { ((await abrirMenu()).querySelector("[data-desfazer-vinculo]") as HTMLElement).click(); });
    await esperar();
    expect((avisos.confirmar.mock.calls[0][0] as any).mensagem).toBe('A NFS-e 900-105 volta para "A informar". A conta CP-902 continua como está.');
    expect(chamadas).toEqual(["DELETE /api/fiscal/recebidas/n1/vincular"]);
    expect(avisos.toast).toHaveBeenCalledWith("Vínculo desfeito.");
  });
});

describe("o Vincular", () => {
  const contas = [
    { id: "cp-902", numero: "CP-902", descricao: "Serviço preventivo", fornecedor: "Fornecedor B Ltda", valor: 700, vencimento: "2026-12-20", status: "PENDENTE", parecida: true },
    { id: "cp-900", numero: "CP-900", descricao: "Manutenção dezembro", fornecedor: "Fornecedor B Ltda", valor: 500, vencimento: "2026-12-15", status: "PAGO_TOTAL", parecida: false },
  ];

  it("abre com a parecida escolhida; Vincular manda a conta; a recusa aparece no modal", async () => {
    respostas["GET /api/fiscal/recebidas/n1/contas"] = { status: 200, corpo: { contas } };
    respostas["POST /api/fiscal/recebidas/n1/vincular"] = { status: 409, corpo: { erro: "Esta conta já está ligada à nota 900-101." } };
    await montar(linha());
    await act(async () => { ((await abrirMenu()).querySelector("[data-vincular-conta]") as HTMLElement).click(); });
    await esperar();
    const modal = document.querySelector("[data-vincular]") as HTMLElement;
    expect(modal.textContent).toContain("NFS-e 900-105 · Fornecedor B Ltda");
    const opcoes = [...modal.querySelectorAll("[data-conta-opcao]")];
    expect(opcoes.map((o) => o.getAttribute("data-conta-opcao"))).toEqual(["cp-902", "cp-900"]);
    expect((opcoes[0].querySelector("input") as HTMLInputElement).checked).toBe(true);
    expect(opcoes[0].textContent).toContain("Mesmo fornecedor e valor");
    expect(opcoes[1].textContent).toContain("paga");

    await act(async () => { (opcoes[1].querySelector("input") as HTMLInputElement).click(); });
    await act(async () => { (modal.querySelector("[data-confirmar-vinculo]") as HTMLButtonElement).click(); });
    await esperar();
    expect(chamadas.at(-1)).toBe('POST /api/fiscal/recebidas/n1/vincular {"contaPagarId":"cp-900"}');
    expect(modal.querySelector("[role=alert]")?.textContent).toBe("Esta conta já está ligada à nota 900-101.");

    respostas["POST /api/fiscal/recebidas/n1/vincular"] = { status: 200, corpo: { contaId: "cp-900", numero: "CP-900" } };
    await act(async () => { (modal.querySelector("[data-confirmar-vinculo]") as HTMLButtonElement).click(); });
    await esperar();
    expect(avisos.toast).toHaveBeenCalledWith("Nota vinculada à conta CP-900.");
    expect(document.querySelector("[data-vincular]")).toBeNull();
  });

  it("sem conta do fornecedor: o texto para pesquisar; o botão fica desabilitado", async () => {
    respostas["GET /api/fiscal/recebidas/n1/contas"] = { status: 200, corpo: { contas: [] } };
    await montar(linha());
    await act(async () => { ((await abrirMenu()).querySelector("[data-vincular-conta]") as HTMLElement).click(); });
    await esperar();
    expect(document.querySelector("[data-sem-contas]")?.textContent).toBe("Nenhuma conta deste fornecedor. Pesquise pelo número ou pela descrição.");
    expect((document.querySelector("[data-confirmar-vinculo]") as HTMLButtonElement).disabled).toBe(true);
  });
});
