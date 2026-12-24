// @vitest-environment happy-dom
/**
 * Leva 8B — as ações da medição num DOM de verdade (happy-dom), API simulada.
 *
 *  - quem só VISUALIZA o financeiro vê a página do cliente, e mais nada: nem enviar, nem aprovar,
 *    nem registrar PC/NF/boleto/pagamento, nem cancelar;
 *  - com Financeiro › medições, cada passo do ciclo aparece no seu status;
 *  - toda ação confirma por toast, com a palavra certa (medição ou fatura);
 *  - o erro do servidor fica na tela, sem toast e sem atualizar;
 *  - cancelar pergunta antes e diz o que acontece com as contas a receber.
 * Ajustes do Faturar o mês (ponto 4): o resto do próximo passo fica no "Mais opções" (em portal); a montagem abre o menu.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {} }) }));
const avisos = vi.hoisted(() => ({ lista: [] as [string, string][], confirmar: vi.fn(async (_o?: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: (m: string, t = "sucesso") => { avisos.lista.push([m, t]); },
  confirmar: avisos.confirmar,
}));

let root: Root;
let caixa: HTMLDivElement;
let resposta: { status: number; corpo: unknown };
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeEach(() => {
  chamadas.length = 0; avisos.lista.length = 0;
  avisos.confirmar.mockClear(); avisos.confirmar.mockImplementation(async () => true);
  nav.refresh.mockClear();
  resposta = { status: 200, corpo: { ok: true } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url, metodo: String(init.method ?? "GET"), corpo: init.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify(resposta.corpo), { status: resposta.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn(async () => {}) } });
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

async function montar(permissoes: Permissoes, props: Record<string, unknown> = {}) {
  const { MedicaoAcoes } = await import("@/components/medicao/medicao-acoes");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  const acoes = createElement(MedicaoAcoes, {
    medicaoId: "m1", numero: "MED-2026-0042", tokenPublico: "tok", status: "AGUARDANDO_APROVACAO", ...props,
  } as any);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: acoes }));
  });
  await act(async () => {});
  const mais = caixa.querySelector<HTMLElement>("[data-mais-acoes]");
  if (mais) await act(async () => { mais.click(); });
}

const $ = <T extends Element = HTMLElement>(sel: string) => (caixa.querySelector(sel) ?? document.querySelector("[data-menu-acoes] " + sel)) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)];
const clicar = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); };
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const botoes = () => $$("[data-acoes-medicao] > *").map((e) => txt(e)).filter(Boolean);

const SO_VE = montarPermissoes({ financeiro: ["visualizar", "contasReceber"] });

describe("faturar só para quem pode", () => {
  it("quem só visualiza vê a página do cliente, e mais nada", async () => {
    await montar(SO_VE);
    expect($("[data-pagina-cliente]")).not.toBeNull();
    for (const marca of ["data-enviar-email", "data-aprovar-manual", "data-registrar-pagamento", "data-cancelar-medicao", "data-editar-medicao"]) {
      expect($(`[${marca}]`), marca).toBeNull();
    }
    expect(botoes()).toEqual(["Voltar", "Ver página do cliente"]);
  });

  it("com Financeiro › medições, o passo do status aparece", async () => {
    await montar(permissoesTotais());
    expect($("[data-aprovar-manual]")).not.toBeNull();
    // D7: aguardando aprovação, o pagamento aparece indisponível (só depois da aprovação do cliente)
    expect($("[data-registrar-pagamento]")).toBeNull();
    expect($("[data-pagamento-indisponivel]")).not.toBeNull();
    expect($("[data-cancelar-medicao]")).not.toBeNull();
  });

  it("cada status mostra o seu passo (rascunho, PC, NF, boleto)", async () => {
    for (const [status, marca] of [
      ["RASCUNHO", "data-enviar-email"],
      ["AGUARDANDO_PC", "data-registrar-pc"],
      ["PC_RECEBIDO", "data-registrar-nf"],
      ["NF_EMITIDA", "data-registrar-boleto"],
    ] as const) {
      await montar(permissoesTotais(), { status });
      expect($(`[${marca}]`), status).not.toBeNull();
      act(() => root.unmount()); caixa.remove();
    }
    // e o rascunho não oferece "ver página do cliente" (ainda não há o que mostrar)
    await montar(permissoesTotais(), { status: "RASCUNHO" });
    expect($("[data-pagina-cliente]")).toBeNull();
  });

  it("medição paga ou cancelada não oferece mais ação de dinheiro", async () => {
    for (const status of ["PAGO", "CANCELADA"]) {
      await montar(permissoesTotais(), { status });
      expect($("[data-registrar-pagamento]"), status).toBeNull();
      // CE-07: o Cancelar fica à vista, desligado e com o motivo
      expect($("[data-cancelar-medicao]")!.getAttribute("aria-disabled"), status).toBe("true");
      expect($("[data-cancelar-medicao]")!.getAttribute("title"), status).toMatch(status === "PAGO" ? /Estorne o recebimento/ : /já cancelada/);
      act(() => root.unmount()); caixa.remove();
    }
    await montar(permissoesTotais(), { status: "PAGO" });
  });
});

describe("toda ação confirma por toast", () => {
  it("aprovação manual: toast com a palavra do documento", async () => {
    await montar(permissoesTotais());
    await clicar($("[data-aprovar-manual]"));
    expect(chamadas.at(-1)).toMatchObject({ url: "/api/medicoes/m1/acao", metodo: "POST", corpo: { acao: "APROVAR_MANUAL" } });
    expect(avisos.lista).toEqual([["Aprovação registrada: a fatura seguiu no ciclo.", "sucesso"]]);
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("na fatura avulsa o toast diz fatura", async () => {
    await montar(permissoesTotais(), { avulsa: true, status: "NF_EMITIDA" });
    await clicar($("[data-registrar-boleto]"));
    const confirmar = [...document.querySelectorAll("button")].find((b) => txt(b).includes("Confirmar boleto"))!;
    await clicar(confirmar);
    expect(avisos.lista.at(-1)).toEqual(["Boleto registrado.", "sucesso"]);
    await montar(permissoesTotais(), { avulsa: true });
    await clicar($("[data-cancelar-medicao]"));
    expect(avisos.lista.at(-1)).toEqual(["Fatura cancelada.", "sucesso"]);
  });

  it("erro do servidor: fica na tela, sem toast e sem atualizar", async () => {
    await montar(permissoesTotais());
    resposta = { status: 403, corpo: { erro: "Sem permissão para esta ação. Fale com o administrador." } };
    await clicar($("[data-aprovar-manual]"));
    expect(txt($("[data-acoes-medicao]")?.parentElement ?? null)).toContain("Sem permissão para esta ação. Fale com o administrador.");
    expect(avisos.lista).toEqual([]);
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});

describe("cancelar pergunta antes", () => {
  it("a confirmação diz o que acontece com as contas a receber", async () => {
    await montar(permissoesTotais());
    await clicar($("[data-cancelar-medicao]"));
    const o = avisos.confirmar.mock.calls[0][0] as { titulo: string; mensagem: string; perigo?: boolean };
    // O número vai no título da confirmação; a mensagem fica com a regra das contas (texto curto, ratchet da despoluição)
    expect(o.titulo).toBe("Cancelar fatura 2026-0042?");
    // F19 (pontas soltas PR 3): o texto segue o servidor (contrato/orçamento voltam a previsto; as demais, canceladas)
    expect(o.mensagem).toContain("A conta a receber de contrato ou de orçamento volta a previsto; as demais contas geradas são canceladas.");
    expect(o.perigo).toBe(true);
  });

  it("recusar a confirmação não chama o servidor", async () => {
    await montar(permissoesTotais());
    avisos.confirmar.mockImplementation(async () => false);
    await clicar($("[data-cancelar-medicao]"));
    expect(chamadas).toEqual([]);
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});

describe("cancelar a fatura com NFS-e autorizada (FX-02)", () => {
  const recusa = { status: 409, corpo: { erro: "NFS-e autorizada nesta fatura: 9001. Cancele a nota no quadro Notas fiscais antes de cancelar a fatura.", codigo: "NOTA_AUTORIZADA" } };
  const enviados = () => chamadas.filter((c) => c.corpo?.acao === "CANCELAR").map((c) => c.corpo.notaCancelada ?? false);

  it("pergunta pela nota e só então cancela", async () => {
    await montar(permissoesTotais(), { status: "NF_EMITIDA", avulsa: true });
    resposta = recusa;
    avisos.confirmar.mockImplementation(async (o: any) => { if (o.titulo === "Nota fiscal ainda autorizada") { expect(o.mensagem).toContain("9001"); resposta = { status: 200, corpo: { ok: true } }; } return true; });
    await clicar($("[data-cancelar-medicao]"));
    expect(enviados()).toEqual([false, true]);
    expect(avisos.lista).toEqual([["Fatura cancelada.", "sucesso"]]);
  });

  it("sem a confirmação, nada é cancelado", async () => {
    await montar(permissoesTotais(), { status: "NF_EMITIDA", avulsa: true });
    resposta = recusa;
    avisos.confirmar.mockImplementation(async (o: any) => o.titulo !== "Nota fiscal ainda autorizada");
    await clicar($("[data-cancelar-medicao]"));
    expect(enviados()).toEqual([false]);
    expect(avisos.lista).toEqual([]);
  });
});
