// @vitest-environment happy-dom
/**
 * C4, Inadimplentes como tela de trabalho, num DOM de verdade: as abas (números, endereço, a faixa volta para
 * Atrasadas), o "Em andamento" com o porquê, e cada botão do ⋮: Enviar lembrete (contas marcadas, prévia, WhatsApp
 * registra), Renegociar (o modal com as vencidas do cliente), Histórico de cobranças, Informar recebimento (o painel
 * da conta) e Marcar como perda (o modal; apagado sem a permissão ou com boleto). A aba Resolvidas e a planilha dela.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { analisarInadimplentes, analisarResolvidas, type ContaInadimplencia } from "@/lib/financeiro/inadimplentes";
import { permissoesTotais, montarPermissoes } from "@/lib/permissoes";

/** A leitura dos favoritos (a estrela do título) não é ação da tela: fica fora da conta das chamadas */
const semPreferencias = (c: any[]) => c.filter((x) => !String(x[0]).startsWith("/api/preferencias/"));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh }), usePathname: () => "/financeiro/relatorios/inadimplentes", useSearchParams: () => new URLSearchParams() }));

let caixa: HTMLDivElement; let root: Root;
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); refresh.mockReset(); window.history.replaceState(null, "", "/"); });

const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };
const esperar = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

const AGORA = new Date("2026-12-11T15:00:00.000Z");
const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const conta = (id: string, dados: Partial<ContaInadimplencia>): ContaInadimplencia => ({
  id, numero: id.toUpperCase(), descricao: `Serviço ${id}`, status: "A_RECEBER", valor: 1000, valorRecebido: 0,
  dataVencimento: d("2026-12-01"), clienteId: "a", clienteNome: "Alfa Hospital", clienteWhatsapp: "11988887777", clienteEmail: null, ...dados,
});
const ANALISE = analisarInadimplentes([
  conta("cr-1", {}),
  conta("cr-2", { valor: 500, dataVencimento: d("2026-10-01"), boletoStatus: "EMITIDO" }),
  conta("cr-3", { clienteId: "b", clienteNome: "Beta Shopping", clienteWhatsapp: null, clienteEmail: "fin@beta.test", valor: 2000, dataVencimento: d("2026-08-01"), ultimaCobrancaEm: new Date("2026-11-20T13:00:00Z") }),
], AGORA);
const RESOLVIDAS = analisarResolvidas([
  { id: "cr-9", numero: "CR-9", descricao: "Contrato", status: "RECEBIDO", clienteId: "a", clienteNome: "Alfa Hospital", valor: 700, valorRecebido: 700, dataVencimento: d("2026-11-01"), dataRecebimento: d("2026-11-21") },
], AGORA);

async function montar(extra: Record<string, unknown> = {}, permissoes = permissoesTotais()) {
  const { InadimplentesView } = await import("@/components/financeiro/inadimplentes-view");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, usuarioId: "u1", empresaId: "e1" } as any,
      createElement(InadimplentesView, {
        analise: ANALISE, resolvidas: RESOLVIDAS, remetente: { empresa: "Polar Clima", pix: "chave-pix" },
        hoje: "2026-12-11", faixaInicial: null, buscaInicial: "", ...extra,
      } as any)));
  });
}
const clientes = () => $$("[data-cliente-inadimplente]").map((tr) => tr.getAttribute("data-cliente-inadimplente"));
async function escolher(el: Element | null, v: string) {
  expect(el).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
}
const menuCliente = (id: string) => clicar($(`[data-acoes-cliente="${id}"]`));
const menuParcela = async (cliente: string, id: string) => {
  if (!$(`[data-parcela-vencida="${id}"]`)) await clicar($(`[data-cliente-inadimplente="${cliente}"] [data-abrir-cliente]`));
  await clicar($(`[data-acoes-parcela="${id}"]`));
};

describe("Inadimplentes: as abas", () => {
  it("Atrasadas (padrão), Em andamento com o porquê e Resolvidas; o número de cada uma e a aba no endereço", async () => {
    await montar();
    expect($$("[data-aba]").map((b) => txt(b))).toEqual(["Atrasadas 2", "Em andamento 1", "Resolvidas 1"]);
    expect($("[data-aba=atrasadas]")!.getAttribute("aria-selected")).toBe("true");
    expect(clientes()).toEqual(["a"]);
    // o resumo continua com todas as vencidas
    expect(txt($("[data-resumo-atraso]"))).toContain("3 contas vencidas");
    await clicar($("[data-aba=andamento]"));
    expect(window.location.search).toBe("?aba=andamento");
    expect(clientes()).toEqual(["b"]);
    expect(txt($("[data-parcela-vencida=cr-3] [data-andamento=COBRADA]"))).toBe("Cobrada em 20/11/2026");
    await clicar($("[data-aba=resolvidas]"));
    expect(window.location.search).toBe("?aba=resolvidas");
    expect(txt($("[data-resolvida=cr-9]"))).toContain("Recebida em 21/11/2026");
    expect(txt($("[data-resolvida=cr-9]"))).toContain("20 dias");
    expect($("[data-expandir-todos]")).toBeNull();
    // A faixa não vale nas Resolvidas: o filtro some e volta com as outras abas
    expect($("[data-filtro-atraso]")).toBeNull();
    await clicar($("[data-aba=atrasadas]"));
    await escolher($("[data-filtro-atraso]"), "ate30");
    expect(window.location.search).toBe("?faixa=ate30");
  });

  it("abre na aba do endereço; Exportar leva a aba Resolvidas", async () => {
    await montar({ abaInicial: "resolvidas" });
    expect($("[data-tabela-resolvidas]")).toBeTruthy();
    await clicar($("[data-exportar-relatorio]"));
    expect($("[data-exportar='xlsx']")!.getAttribute("href")).toBe("/api/financeiro/relatorios/inadimplentes?aba=resolvidas&formato=xlsx");
  });

  it("o e-mail que voltou aparece na parcela, e só nela", async () => {
    await montar({ analise: analisarInadimplentes([conta("cr-1", { emailDevolvido: true }), conta("cr-2", {})], AGORA) });
    if (!$("[data-parcela-vencida]")) await clicar($("[data-abrir-cliente]"));
    expect($$("[data-email-devolvido]").map((e) => [e.closest("[data-parcela-vencida]")!.getAttribute("data-parcela-vencida"), txt(e)])).toEqual([["cr-1", "E-mail devolvido"]]);
  });

  it("sem nada em andamento nem resolvido: os avisos de cada aba", async () => {
    await montar({ analise: analisarInadimplentes([conta("cr-1", {})], AGORA), resolvidas: [] });
    await clicar($("[data-aba=andamento]"));
    expect(txt($("[data-sem-inadimplentes]"))).toBe("Nenhuma cobrança em andamento.");
    await clicar($("[data-aba=resolvidas]"));
    expect(txt($("[data-sem-resolvidas]"))).toBe("Nada resolvido nos últimos 90 dias.");
    expect($<HTMLButtonElement>("[data-exportar-relatorio]")!.disabled).toBe(true);
  });
});

describe("Inadimplentes: as ações", () => {
  it("Enviar lembrete: as contas marcadas, a prévia com o total e o PIX; WhatsApp abre e registra; sem e-mail, o botão apagado", async () => {
    const abrir = vi.fn();
    vi.stubGlobal("open", abrir);
    const chamadas: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      chamadas.push([url, init?.method, init?.body && JSON.parse(String(init.body))]);
      return new Response(JSON.stringify({ registradas: 1 }), { status: 200 });
    }));
    await montar();
    await menuCliente("a");
    await clicar($("[data-enviar-lembrete=a]"));
    expect($$("[data-lembrete-conta]")).toHaveLength(2);
    expect(txt($("[data-previa-lembrete]"))).toContain("Constam em aberto as 2 cobranças");
    expect(txt($("[data-previa-lembrete]"))).toContain("Total em aberto");
    expect(txt($("[data-previa-lembrete]"))).toContain("Chave PIX: chave-pix");
    expect($<HTMLButtonElement>("[data-lembrete-email]")!.disabled).toBe(true);
    await clicar($("[data-lembrete-conta=cr-1]"));
    expect(txt($("[data-previa-lembrete]"))).toContain("Consta em aberto a cobrança abaixo");
    await clicar($("[data-lembrete-whatsapp]"));
    await esperar();
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(String(abrir.mock.calls[0][0])).toContain("5511988887777");
    expect(semPreferencias(chamadas)).toEqual([["/api/financeiro/inadimplentes/lembrete", "POST", { clienteId: "a", contas: ["cr-2"], canal: "whatsapp" }]]);
    expect(refresh).toHaveBeenCalled();
    expect($("[data-modal-lembrete]")).toBeNull();
  });

  it("Enviar lembrete por e-mail: com o e-mail da empresa ativo o Frivo envia; a falha aparece e não fecha", async () => {
    const chamadas: any[] = [];
    let resposta = new Response(JSON.stringify({ erro: "O e-mail não saiu." }), { status: 422 });
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { chamadas.push([url, init?.method, init?.body && JSON.parse(String(init.body))]); return resposta; }));
    await montar({ analise: analisarInadimplentes([conta("cr-1", { clienteEmail: "financeiro@a.exemplo" })], AGORA), remetente: { empresa: "Polar", pix: null, emailAtivo: true } });
    await menuCliente("a");
    await clicar($("[data-enviar-lembrete=a]"));
    expect(txt($("[data-lembrete-email]"))).toBe("Enviar por e-mail");
    await clicar($("[data-lembrete-email]"));
    await esperar();
    expect(txt($("[data-erro-lembrete]"))).toBe("O e-mail não saiu.");
    resposta = new Response(JSON.stringify({ registradas: 1, para: "financeiro@a.exemplo" }), { status: 200 });
    await clicar($("[data-lembrete-email]"));
    await esperar();
    expect($("[data-modal-lembrete]")).toBeNull();
    expect(semPreferencias(chamadas)[1]).toEqual(["/api/financeiro/inadimplentes/lembrete", "POST", { clienteId: "a", contas: ["cr-1"], canal: "email", enviar: true }]);
  });

  it("caçada K-1: duplo clique no WhatsApp abre uma janela e registra uma vez; o erro destrava", async () => {
    const abrir = vi.fn();
    vi.stubGlobal("open", abrir);
    let responder: (r: Response) => void = () => {};
    const fetchMock = vi.fn(() => new Promise<Response>((r) => { responder = r; }));
    vi.stubGlobal("fetch", fetchMock);
    await montar();
    await menuCliente("a");
    await clicar($("[data-enviar-lembrete=a]"));
    const wa = $<HTMLButtonElement>("[data-lembrete-whatsapp]")!;
    await act(async () => { wa.click(); wa.click(); });
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(semPreferencias(fetchMock.mock.calls as unknown as unknown[][])).toHaveLength(1);
    expect($<HTMLButtonElement>("[data-lembrete-whatsapp]")!.disabled).toBe(true);
    // o registro falhou: avisa e deixa tentar de novo
    await act(async () => { responder(new Response(JSON.stringify({ erro: "Falhou." }), { status: 500 })); });
    await esperar();
    expect(txt($("[data-erro-lembrete]"))).toBe("Falhou.");
    expect($<HTMLButtonElement>("[data-lembrete-whatsapp]")!.disabled).toBe(false);
  });

  it("Enviar lembrete sem nenhuma conta marcada avisa e não abre nada; cliente sem contato: o item apagado", async () => {
    const abrir = vi.fn();
    vi.stubGlobal("open", abrir);
    await montar({ analise: analisarInadimplentes([conta("cr-1", {}), conta("cr-5", { clienteId: "z", clienteNome: "Zeta", clienteWhatsapp: null })], AGORA) });
    await menuCliente("a");
    await clicar($("[data-enviar-lembrete=a]"));
    await clicar($("[data-lembrete-conta=cr-1]"));
    await clicar($("[data-lembrete-whatsapp]"));
    expect(txt($("[data-erro-lembrete]"))).toBe("Escolha ao menos uma conta.");
    expect(abrir).not.toHaveBeenCalled();
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    await menuCliente("z");
    expect($("[data-enviar-lembrete=z]")?.tagName).not.toBe("BUTTON");
  });

  it("Renegociar abre o modal com as vencidas do cliente; Histórico de cobranças lista o que veio do servidor", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      urls.push(url);
      if (url.includes("/historico")) {
        return new Response(JSON.stringify([
          { id: "ev1", em: "2026-11-20T13:00:00.000Z", tipo: "COBRANCA_ENVIADA", rotulo: "Cobrança enviada", contaId: "cr-3", numero: "CR-3", detalhe: "WhatsApp", quem: "Ana" },
        ]), { status: 200 });
      }
      return new Response("[]", { status: 200 });
    }));
    await montar();
    await menuCliente("a");
    await clicar($("[data-renegociar-cliente=a]"));
    await esperar();
    expect(urls).toContain("/api/contas-receber/renegociar?clienteId=a");
    expect(txt(document.body)).toContain("Renegociar — Alfa Hospital");
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });

    await clicar($("[data-aba=andamento]"));
    await menuCliente("b");
    await clicar($("[data-historico-cliente=b]"));
    await esperar();
    expect(urls).toContain("/api/financeiro/inadimplentes/historico?clienteId=b");
    expect(txt($("[data-evento-cobranca=COBRANCA_ENVIADA]"))).toContain("Cobrança enviada");
    expect(txt($("[data-evento-cobranca=COBRANCA_ENVIADA]"))).toContain("CR-3 · Ana · WhatsApp");
  });

  it("a coluna Histórico explica o que traz", async () => {
    await montar();
    const th = [...document.querySelectorAll("thead th")].find((x) => txt(x).startsWith("Histórico"))!;
    expect(th.querySelector("button")?.getAttribute("aria-label")).toMatch(/ajuda|histórico/i);
  });

  it("Histórico que falha avisa", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    await montar();
    await menuCliente("a");
    await clicar($("[data-historico-cliente=a]"));
    await esperar();
    expect(txt($("[data-historico-falhou]"))).toBe("Não foi possível carregar o histórico. Tentar de novo");
  });

  it("caçada K-8: a linha de total diz de qual aba é (o cartão 'Total vencido' soma as duas)", async () => {
    await montar();
    expect(txt($("[data-numero=total]"))).toContain("3.500,00");
    expect(document.body.textContent).toContain("Total das atrasadas · 1 cliente");
    await clicar($("[data-aba=andamento]"));
    expect(document.body.textContent).toContain("Total em andamento · 1 cliente");
    expect(document.body.textContent).not.toMatch(/Total · 1 cliente/);
  });

  it("caçada K-9: Marcar como perda de uma parcela com parte recebida mostra o já recebido (não R$ 0,00)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    await montar({ analise: analisarInadimplentes([conta("cr-5", { valorRecebido: 400 })], AGORA) });
    await menuParcela("a", "cr-5");
    await clicar($("[data-marcar-perda=cr-5]"));
    expect(txt($("[data-valor-perda-modal]"))).toBe("R$ 600,00");
    expect(txt($("[data-texto-perda]"))).toContain("O valor já recebido, R$ 400,00, continua recebido.");
  });

  it("Informar recebimento leva ao painel da conta; Marcar como perda abre o modal e grava; com boleto emitido, apagado", async () => {
    const chamadas: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      chamadas.push([url, init?.method]);
      return new Response("{}", { status: 200 });
    }));
    await montar();
    await menuParcela("a", "cr-1");
    expect($("[data-informar-recebimento=cr-1]")!.getAttribute("href")).toBe("/financeiro/contas-receber?conta=cr-1&painel=receber");
    await clicar($("[data-marcar-perda=cr-1]"));
    expect($("[data-marcar-perda] [data-valor-perda-modal]") ?? $("[data-valor-perda-modal]")).toBeTruthy();
    await clicar($("[data-confirmar-perda]"));
    await esperar();
    expect(semPreferencias(chamadas)).toEqual([["/api/contas-receber/cr-1/perda", "POST"]]);
    expect(refresh).toHaveBeenCalled();
    await menuParcela("a", "cr-2");
    expect($("[data-marcar-perda=cr-2]")?.tagName).not.toBe("BUTTON");
  });

  it("no celular, cartões: o cliente abre as contas e os dois ⋮ têm as mesmas ações", async () => {
    await montar();
    expect($$("[data-cartao-cliente]").map((e) => e.getAttribute("data-cartao-cliente"))).toEqual(["a"]);
    expect($$("[data-cartao-parcela]").map((e) => e.getAttribute("data-cartao-parcela"))).toEqual(["cr-2", "cr-1"]);
    await clicar($("[data-cartao-cliente=a] [data-abrir-cartao]"));
    expect($$("[data-cartao-parcela]")).toHaveLength(0);
    await clicar($("[data-cartao-cliente=a] [data-abrir-cartao]"));
    await clicar($('[data-acoes-cliente-cartao="a"]'));
    expect($("[data-enviar-lembrete=a]")).toBeTruthy();
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    await clicar($('[data-acoes-parcela-cartao="cr-1"]'));
    expect($("[data-informar-recebimento=cr-1]")!.getAttribute("href")).toBe("/financeiro/contas-receber?conta=cr-1&painel=receber");
    await clicar($("[data-aba=resolvidas]"));
    expect(txt($("[data-cartao-resolvida=cr-9]"))).toContain("Recebida em 21/11/2026 · 20 dias de atraso");
  });

  it("sem a permissão de Perdas: Renegociar e Marcar como perda apagados", async () => {
    await montar({}, montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));
    await menuCliente("a");
    expect($("[data-renegociar-cliente=a]")?.tagName).not.toBe("BUTTON");
    expect($("[data-historico-cliente=a]")?.tagName).toBe("BUTTON");
    // sem o que fazer com a marcação, as caixas não aparecem
    expect($$("[data-marcar-parcela], [data-marcar-cliente], [data-barra-selecao]")).toEqual([]);
  });

  it("como no Conta Azul: marcar contas e Renegociar só elas; marcar o cliente marca todas", async () => {
    const DO_CLIENTE = ["cr-1", "cr-2"].map((id) => ({ id, numero: id.toUpperCase(), descricao: id, status: "A_RECEBER", dataVencimento: "2026-12-01T00:00:00.000Z", valor: 100, recebido: 0, saldo: 100, parcelaNumero: null, parcelaTotal: null, motivo: null }));
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(url.includes("renegociar") ? DO_CLIENTE : []), { status: 200 })));
    await montar();
    const barra = () => txt($('[data-barra-selecao="a"] span'));
    const botao = () => $<HTMLButtonElement>('[data-renegociar-marcadas="a"]')!;
    expect([barra(), botao().disabled]).toEqual(["0 registros selecionados", true]);
    await clicar($("[data-marcar-cliente=a]"));
    expect([barra(), botao().disabled]).toEqual(["2 registros selecionados", false]);
    await clicar($("[data-marcar-parcela=cr-2]"));
    expect(barra()).toBe("1 registro selecionado");
    await clicar(botao());
    await esperar();
    const modal = $$('[role="dialog"]').at(-1)!;
    expect(txt(modal)).toContain("Renegociar — Alfa Hospital");
    expect([...modal.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].map((c) => c.checked)).toEqual([true, false]);
  });

  it("Marcar como perda as contas marcadas: uma chamada por conta; a do boleto emitido fica de fora, com o motivo", async () => {
    const chamadas: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { chamadas.push([url, init?.method, init?.body]); return new Response("{}", { status: 200 }); }));
    await montar({ analise: analisarInadimplentes([conta("cr-1", {}), conta("cr-2", { boletoStatus: "EMITIDO" }), conta("cr-5", { valorRecebido: 400 })], AGORA) });
    const botao = () => $<HTMLButtonElement>('[data-perda-marcadas="a"]')!;
    expect(botao().disabled).toBe(true);
    await clicar($("[data-marcar-cliente=a]"));
    await clicar(botao());
    // 1.000,00 da cr-1 e os 600,00 que faltam da cr-5
    expect(txt($("[data-texto-perda-lote]"))).toContain("2 contas: R$ 1.600,00 saem do a receber e passam a perda.");
    expect(txt($("[data-ficam-de-fora]"))).toContain("1 conta não mudou:CR-2 · ");
    await clicar($("[data-confirmar-perda-lote]"));
    await esperar();
    expect(semPreferencias(chamadas).map(([u, m]: any) => [u, m]).sort()).toEqual([["/api/contas-receber/cr-1/perda", "POST"], ["/api/contas-receber/cr-5/perda", "POST"]]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect($("[data-perda-em-lote]")).toBeNull();
  });

  it("Marcar como perda com recusa: a recusada fica na janela com o motivo; as outras viram perda", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.includes("cr-5") ? new Response(JSON.stringify({ erro: "Novembro de 2026 está fechado." }), { status: 409 }) : new Response("{}", { status: 200 }))));
    await montar({ analise: analisarInadimplentes([conta("cr-1", {}), conta("cr-5", {})], AGORA) });
    await clicar($("[data-marcar-cliente=a]"));
    await clicar($('[data-perda-marcadas="a"]'));
    await clicar($("[data-confirmar-perda-lote]"));
    await esperar();
    expect(txt($("[data-ficam-de-fora]"))).toBe("1 conta não mudou:CR-5 · Novembro de 2026 está fechado.");
    expect($("[data-confirmar-perda-lote]")).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("a conta escondida pela faixa não entra na seleção", async () => {
    await montar();
    await clicar($("[data-marcar-cliente=a]"));
    await escolher($("[data-filtro-atraso]"), "ate30");
    expect(txt($('[data-barra-selecao="a"] span'))).toBe("1 registro selecionado");
  });

  it("o Ações da conta tem as quatro ações na ordem; o lembrete vem só com ela; o histórico da linha é só dela", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([
      { id: "e1", em: "2026-11-20T13:00:00.000Z", tipo: "COBRANCA_ENVIADA", rotulo: "Cobrança enviada", contaId: "cr-1", numero: "CR-1", detalhe: "", quem: "Ana" },
      { id: "e2", em: "2026-11-21T13:00:00.000Z", tipo: "COBRANCA_ENVIADA", rotulo: "Cobrança enviada", contaId: "cr-2", numero: "CR-2", detalhe: "", quem: "Ana" },
    ]), { status: 200 })));
    await montar();
    expect(txt($('[data-acoes-parcela="cr-1"]'))).toBe("Ações");
    await menuParcela("a", "cr-1");
    expect($$("[data-lembrete-parcela], [data-renegociar-parcela], [data-informar-recebimento], [data-marcar-perda]").map(txt)).toEqual(["Enviar lembrete", "Renegociar", "Informar recebimento", "Marcar como perda"]);
    await clicar($("[data-lembrete-parcela=cr-1]"));
    expect($$("[data-lembrete-conta]").filter((c) => (c as HTMLInputElement).checked).map((c) => c.getAttribute("data-lembrete-conta"))).toEqual(["cr-1"]);
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    await clicar($("[data-historico-parcela=cr-1]"));
    await esperar();
    expect($$("[data-evento-cobranca]").map(txt)).toEqual([expect.stringContaining("CR-1")]);
  });

  it("no topo: Extrato, Relatórios, Exportar e Configurar cobranças; a gaveta lê, salva e fecha", async () => {
    const chamadas: any[] = [];
    const E = { multaPercentual: 2, jurosPercentualMes: 1 };
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/configuracoes/cobrancas") chamadas.push([init?.method ?? "GET", init?.body && JSON.parse(String(init.body))]);
      return new Response(JSON.stringify(url === "/api/configuracoes/cobrancas" ? { BOLETO: E, PIX: E } : {}), { status: 200 });
    }));
    await montar();
    expect([...$("[data-botoes-inadimplentes]")!.children].map(txt)).toEqual(["Extrato", "Relatórios", "Exportar", "Configurar cobranças"]);
    expect($("[data-abrir-extrato]")!.getAttribute("href")).toBe("/financeiro/extrato");
    await clicar($("[data-configurar-cobrancas]"));
    await esperar();
    const multa = $<HTMLInputElement>("[data-multa-meio=BOLETO]")!;
    expect(multa.value).toBe("2");
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(multa, "1.5"); multa.dispatchEvent(new Event("input", { bubbles: true })); });
    await clicar($("[data-salvar-encargos]"));
    await esperar();
    expect(chamadas).toEqual([["GET", undefined], ["PUT", { BOLETO: { ...E, multaPercentual: 1.5 }, PIX: E, antes: { BOLETO: E, PIX: E } }]]);
    expect($("[data-gaveta-cobrancas]")).toBeNull();
    await clicar($("[data-configurar-cobrancas]"));
    await clicar($("[data-cancelar-cobrancas]"));
    expect($("[data-gaveta-cobrancas]")).toBeNull();
    expect(chamadas.filter((c) => c[0] === "PUT")).toHaveLength(1);
  });

  it("sem Configurações › gerenciar, a gaveta é só leitura; sem o fluxo de caixa, sem Extrato", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    await montar({}, montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));
    expect($("[data-abrir-extrato]")).toBeNull();
    await clicar($("[data-configurar-cobrancas]"));
    expect($("[data-gaveta-cobrancas] [data-somente-leitura]")).toBeTruthy();
    expect($("[data-salvar-encargos]")).toBeNull();
    expect(txt($("[data-cancelar-cobrancas]"))).toBe("Fechar");
  });
});

describe("02/01: as contas mais cedo na tela", () => {
  it("a seleção fica na linha do cliente; no cartão do celular, só aparece com conta marcada", async () => {
    await montar();
    const linha = $("[data-cliente-inadimplente=a]")!;
    expect(txt(linha.querySelector("[data-barra-selecao=a]"))).toContain("0 registros selecionados");
    const cartao = $("[data-cartao-cliente=a]")!;
    expect(cartao.querySelector("[data-barra-selecao]")).toBeNull();
    await clicar($("[data-marcar-cartao]"));
    expect(txt(cartao.querySelector("[data-barra-selecao] span"))).toBe("1 registro selecionado");
  });

  it("a chamada, o total e o filtro de atraso abrem o cartão das contas", async () => {
    await montar();
    const topo = $("[data-resumo-inadimplentes]")!;
    expect(txt(topo.querySelector("h2"))).toBe("Recuperar lançamentos atrasados");
    expect(txt(topo.closest(".card"))).toContain("Total em aberto");
    expect(topo.closest("header")!.querySelector("[data-expandir-todos]")).toBeTruthy();
    expect(topo.closest(".card")?.querySelector("[data-cliente-inadimplente]")).toBeTruthy();
  });
});
