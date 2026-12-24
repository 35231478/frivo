// @vitest-environment happy-dom
/**
 * Tela "Reajustes a aplicar" (componente real, num DOM de verdade). Prova:
 *  - cards (para aplicar / adiados / vêm chegando) com o aumento por mês somado e a quantidade;
 *  - planilha no desktop e cartões no celular: aniversário, %, de → para, situação;
 *  - "Aplicar" pergunta antes (com o texto da sugestão) e manda o valor que a pessoa viu; cancelar não chama nada;
 *  - "Adiar 30 dias" só no pendente; "Dispensar" abre o modal com motivo; erro da API vira aviso e não recarrega;
 *  - "Em breve" ainda longe não aplica (só "Aplica a partir de"); ⓘ fora de botão; vazio explica onde ligar;
 *  - mês de reajuste: o que falta em cada linha, percentual do índice em lote, carta, aceite, aplicar só o que pode dos
 *    marcados e desfazer um ou vários dos aplicados há pouco.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { LinhaAplicado, LinhaReajuste } from "@/lib/contratos/reajuste-server";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: nav.refresh, push: () => {}, replace: () => {} }),
  usePathname: () => "/contratos/reajustes",
  useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ lista: [] as [string, string][], perguntas: [] as string[], responder: true }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: (m: string, t = "sucesso") => { avisos.lista.push([m, t]); },
  confirmar: async (o: { mensagem: string }) => { avisos.perguntas.push(o.mensagem); return avisos.responder; },
}));

let root: Root;
let caixa: HTMLDivElement;
let resposta: { status: number; corpo: any };
const chamadas: { url: string; corpo: any }[] = [];

const linha = (o: Partial<LinhaReajuste> & { contratoId: string }): LinhaReajuste => ({
  numero: `CT-${o.contratoId}`, cliente: `Cliente ${o.contratoId}`, situacao: "PENDENTE", aniversario: { ano: 2026, mes: 11 },
  percentual: 5, valorAtual: 1000, valorNovo: 1050, adiadoAte: null, indice: "PERCENTUAL_FIXO", semRegra: false, falta: null, aplicavel: true,
  valeDesde: o.aniversario ?? { ano: 2026, mes: 11 }, jaCobradas: [], carta: null, aceite: null, exigeAceite: false, ...o,
} as LinhaReajuste);
const LINHAS = [
  linha({ contratoId: "a" }),
  linha({ contratoId: "b", percentual: 4.5, valorAtual: 2000, valorNovo: 2090 }),
  linha({ contratoId: "c", situacao: "ADIADO", adiadoAte: "2026-12-15", valorAtual: 800, valorNovo: 840 }),
  linha({ contratoId: "d", situacao: "EM_BREVE", aniversario: { ano: 2027, mes: 1 }, percentual: 3, valorAtual: 1500, valorNovo: 1545, aplicavel: false }),
];
// A TabelaPro grava a preferência de colunas sozinha (coberta na leva 6A): aqui só interessam as ações.
const acoes = () => chamadas.filter((c) => !c.url.startsWith("/api/preferencias/"));
const $ = (s: string) => caixa.querySelector(s) as HTMLElement | null;
const sp = (t: string) => t.replace(/ /g, " ");
const tr = (id: string) => $(`table [data-linha-reajuste="${id}"]`)!;
const card = (id: string) => $(`li[data-linha-reajuste="${id}"]`)!;
const clicar = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

beforeAll(async () => { await import("@/components/contratos/reajustes-view"); }, 120_000);
beforeEach(() => {
  avisos.lista = []; avisos.perguntas = []; avisos.responder = true; chamadas.length = 0; nav.refresh.mockClear();
  resposta = { status: 200, corpo: { ok: true, texto: "Reajuste de 5% aplicado: R$ 1.000,00 → R$ 1.050,00." } };
  globalThis.fetch = vi.fn(async (u: any, init?: RequestInit) => {
    chamadas.push({ url: String(u), corpo: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify(resposta.corpo), { status: resposta.status, headers: { "Content-Type": "application/json" } });
  }) as any;
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });

// A tela vive dentro do provider de permissões (as três decisões exigem Contratos › editar, coberto
// em padronizacao-leva6a-ui.test.ts); aqui o assunto é a mecânica do reajuste, com quem pode decidir.
async function montar(linhas = LINHAS, permissoes = permissoesTotais(), ligados: unknown = undefined, aplicados: LinhaAplicado[] = []) {
  const { ReajustesView } = await import("@/components/contratos/reajustes-view");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  await act(async () =>
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(ReajustesView, { linhas, ligados: ligados as any, aplicados }) })),
  );
}

describe("Reajustes a aplicar", () => {
  it("contadores com o aumento por mês; planilha e cartões com aniversário, %, de → para e situação; ⓘ fora de botão", async () => {
    await montar();
    const contador = (id: string) => sp(caixa.querySelector(`[data-contador="${id}"]`)!.textContent!);
    expect(contador("pendentes")).toBe("2Para aplicar · R$ 140,00"); // 50 + 90
    expect(contador("adiados")).toBe("1Adiados · R$ 40,00");
    expect(contador("em-breve")).toBe("1Em breve · R$ 45,00");
    expect(caixa.querySelector('[data-contador="pendentes"]')!.getAttribute("title")).toBe("A diferença por mês, somada, se todos forem aplicados.");
    expect(caixa.querySelector("[data-cabecalho-lista] [data-total-lista]")!.textContent).toBe("4");
    expect([tr("b").querySelector("[data-aniversario]")!.textContent, tr("b").querySelector("[data-percentual]")!.textContent,
      tr("b").querySelector("[data-valor-atual]")!.textContent, tr("b").querySelector("[data-valor-novo]")!.textContent]).toEqual(["nov/2026", "4,5%", "2.000,00", "2.090,00"]);
    expect(tr("a").querySelector("[data-situacao]")!.textContent).toBe("Para aplicar");
    expect(tr("c").textContent).toContain("Adiado");
    expect(tr("c").textContent).toContain("até 15/12/2026");
    expect(tr("a").querySelector("a")!.getAttribute("href")).toBe("/contratos/a");
    expect(sp(card("b").querySelector("[data-de-para]")!.textContent!)).toBe("R$ 2.000,00 → R$ 2.090,00 · Percentual fixo 4,5%");
    // Em breve e ainda longe (Avisar antes): sem Aplicar nem Adiar; diz a partir de quando
    expect([!!tr("d").querySelector("[data-aplicar]"), !!tr("d").querySelector("[data-adiar]"), !!tr("d").querySelector("[data-dispensar]")]).toEqual([false, false, true]);
    expect(tr("d").textContent).toContain("Aplica a partir de dez/2026");
    // Adiado: aplica ou dispensa, sem "Adiar" de novo
    expect([!!tr("c").querySelector("[data-aplicar]"), !!tr("c").querySelector("[data-adiar]"), !!tr("c").querySelector("[data-dispensar]")]).toEqual([true, false, true]);
    for (const d of caixa.querySelectorAll('button[aria-label*="Reajustes"]')) expect(d.parentElement!.closest("button, a")).toBeNull();
  });

  it("o clique no contador mostra só aquela situação (vira etiqueta); de novo, ou o X da etiqueta, volta tudo", async () => {
    await montar();
    const linhasTabela = () => [...caixa.querySelectorAll("tr[data-linha-reajuste]")].map((t) => t.getAttribute("data-linha-reajuste"));
    expect(linhasTabela()).toHaveLength(4);
    await clicar(caixa.querySelector('[data-contador="adiados"]')!);
    expect(linhasTabela()).toEqual(["c"]);
    expect(sp(caixa.querySelector("[data-etiqueta-filtro='situacao']")!.textContent!)).toBe("Situação: Adiados");
    await clicar(caixa.querySelector("[data-tirar-etiqueta='situacao']")!);
    expect(linhasTabela()).toHaveLength(4);
    expect(caixa.querySelector("[data-filtros-aplicados]")).toBeNull();
    await clicar(caixa.querySelector('[data-contador="pendentes"]')!);
    await clicar(caixa.querySelector('[data-contador="pendentes"]')!);
    expect(linhasTabela()).toHaveLength(4);
  });

  it("Ver contratos fica no Mais opções", async () => {
    await montar();
    await clicar(caixa.querySelector("[data-mais-acoes]")!);
    expect(document.querySelector("[data-ir-contratos]")!.getAttribute("href")).toBe("/contratos");
  });

  it("Aplicar: pergunta com o texto da sugestão e manda o ano e o valor que a pessoa viu; cancelar não chama nada", async () => {
    await montar();
    avisos.responder = false;
    await clicar(tr("a").querySelector("[data-aplicar]")!);
    expect(acoes()).toHaveLength(0);
    avisos.responder = true;
    await clicar(tr("a").querySelector("[data-aplicar]")!);
    expect(sp(avisos.perguntas[1])).toMatch(/^Contrato CT-a faz aniversário em nov\/2026 — aplicar reajuste de 5% \(R\$ 1\.000,00 → R\$ 1\.050,00\)\? O valor novo vale só para as cobranças futuras/);
    expect(acoes()).toEqual([{ url: "/api/contratos/a/reajuste", corpo: { ano: 2026, acao: "APLICAR", valorEsperado: 1000, valorNovoEsperado: 1050 } }]);
    expect(sp(avisos.lista[0][0])).toBe("Reajuste de 5% aplicado: R$ 1.000,00 → R$ 1.050,00.");
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it("Adiar 30 dias; erro da API vira aviso (sem recarregar)", async () => {
    await montar();
    resposta = { status: 409, corpo: { erro: "Este reajuste já foi decidido por outra pessoa. Atualize a tela." } };
    await clicar(tr("b").querySelector("[data-adiar]")!);
    expect(acoes()[0]).toEqual({ url: "/api/contratos/b/reajuste", corpo: { ano: 2026, acao: "ADIAR", dias: 30 } });
    expect(avisos.lista).toEqual([["Este reajuste já foi decidido por outra pessoa. Atualize a tela.", "erro"]]);
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it("Dispensar: modal com motivo; confirma e manda o motivo", async () => {
    await montar();
    resposta = { status: 200, corpo: { ok: true } };
    await clicar(card("a").querySelector("[data-dispensar]")!);
    const modal = document.querySelector("[data-modal-dispensar]")!;
    expect(sp(modal.textContent!)).toContain("O contrato CT-a fica em R$ 1.000,00 até o aniversário de 2027.");
    const campo = document.getElementById("motivo-dispensa") as HTMLTextAreaElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      setter.call(campo, "cliente negociou manter");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await clicar(document.querySelector("[data-confirmar-dispensa]")!);
    expect(acoes()).toEqual([{ url: "/api/contratos/a/reajuste", corpo: { ano: 2026, acao: "DISPENSAR", motivo: "cliente negociou manter" } }]);
    expect(avisos.lista[0]).toEqual(["Reajuste de 2026 dispensado.", "sucesso"]);
    expect(document.querySelector("[data-modal-dispensar]")).toBeNull();
  });

  it("vazio: explica onde ligar", async () => {
    await montar([]);
    expect($("[data-lista-vazia]")!.textContent).toContain("Ligue “Reajuste anual” no contrato (aba Gestão), com o índice.");
  });

  it("vazio com reajuste já ligado: diz o próximo aniversário, em vez de mandar ligar", async () => {
    await montar([], permissoesTotais(), { ligados: 1, proximo: { numero: "CT-1", aniversario: { ano: 2027, mes: 12 } } });
    const texto = $("[data-lista-vazia]")!.textContent;
    expect(texto).toContain("1 contrato tem reajuste anual ligado. O próximo aniversário é o do CT-1, em dez/2027: ele aparece aqui quando chegar.");
    expect(texto).not.toContain("Ligue");
  });
});

describe("mês de reajuste", () => {
  const JANEIRO = { ano: 2027, mes: 1 };
  const jan = (o: Partial<LinhaReajuste> & { contratoId: string }) => linha({ situacao: "EM_BREVE", aniversario: JANEIRO, valeDesde: JANEIRO, ...o });
  const semPct = { indice: "IPCA", percentual: 0, valorNovo: 1000, falta: "PERCENTUAL" as const, aplicavel: false };
  const MES = [
    jan({ contratoId: "ok" }), jan({ contratoId: "ipca", ...semPct }), jan({ contratoId: "sem", ...semPct, indice: null, semRegra: true }),
    jan({ contratoId: "aceite", exigeAceite: true, falta: "ACEITE", aplicavel: false }),
    jan({ contratoId: "fim", falta: "RENOVACAO", aplicavel: false, valeDesde: null }),
    linha({ contratoId: "cobrado", aniversario: JANEIRO, jaCobradas: [JANEIRO], valeDesde: { ano: 2027, mes: 2 }, carta: { em: "2026-12-20T15:00:00.000Z", email: "a@x.com" } }),
  ];
  const marcar = (id: string) => clicar(tr(id).querySelector("[data-selecao-linha]")!);
  const barra = (s: string) => $(`[data-barra-lista] ${s}`) ?? $(s);
  const digitar = async (campo: Element, valor: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, valor);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });

  it("cada linha diz o que falta, com o caminho; o já cobrado no valor antigo é só informação", async () => {
    await montar(MES);
    expect([...caixa.querySelectorAll("table [data-falta]")].map((e) => e.textContent)).toEqual(["Falta o percentual", "Falta o percentual", "Falta o aceite", "Renovar antes"]);
    expect(tr("ipca").querySelector("[data-valor-novo]")!.textContent).toBe("—");
    expect(tr("sem").querySelector("[data-sem-regra]")!.textContent).toBe("Sem reajuste");
    expect(tr("fim").querySelector("[data-renovar]")!.getAttribute("href")).toBe("/contratos/fim?acao=renovar");
    expect([...caixa.querySelectorAll("table [data-aplicar]")].map((b) => b.getAttribute("data-aplicar"))).toEqual(["ok", "cobrado"]);
    expect(sp(tr("cobrado").textContent!)).toContain("jan/2027 já cobrada no valor antigo: diferença de R$ 50,00, não cobrada.");
    expect(tr("cobrado").textContent).toContain("Novo valor na cobrança de fev/2027");
    expect(tr("cobrado").querySelector("[data-carta]")!.textContent).toBe("Carta enviada em 20/12/2026");
  });

  it("percentual em lote: o campo vem com o acumulado publicado e vai para todos os marcados", async () => {
    await montar(MES);
    await marcar("ipca"); await marcar("sem");
    const doFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (u: any, i?: RequestInit) => {
      if (String(u).includes("/reajustes/indice")) return new Response(JSON.stringify({ indice: "IPCA", percentual: 4.46, de: { ano: 2025, mes: 12 }, ate: { ano: 2026, mes: 11 } }), { status: 200 });
      return doFetch(u, i);
    }) as any;
    await clicar(barra("[data-percentual-lote]")!);
    const modal = document.querySelector("[data-modal-percentual]")!;
    expect(modal.textContent).toContain("Vale para 2 contratos.");
    expect((modal.querySelector("[data-percentual-campo]") as HTMLInputElement).value).toBe("4,46");
    expect(modal.textContent).toContain("Acumulado de dez/2025 a nov/2026: 4,46% (Banco Central).");
    resposta = { status: 200, corpo: { feitos: 2, falhas: [] } };
    await clicar(modal.querySelector("[data-salvar-percentual]")!);
    expect(acoes()).toEqual([{ url: "/api/contratos/reajustes/percentual", corpo: { contratos: [{ id: "ipca", ano: 2027 }, { id: "sem", ano: 2027 }], indice: "IPCA", percentual: 4.46, ligar: true } }]);
    expect(avisos.lista[0][0]).toBe("2 contratos com o percentual informado.");
    expect(document.querySelector("[data-modal-percentual]")).toBeNull();
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("índice negativo: não entra sozinho no campo; digitado, vai com o sinal, e a lista mostra o valor menor", async () => {
    await montar([jan({ contratoId: "ipca", ...semPct }), jan({ contratoId: "caiu", percentual: -3.32, valorNovo: 966.8 })]);
    expect(tr("caiu").querySelector("[data-percentual]")!.textContent).toBe("-3,32%");
    expect([tr("caiu"), tr("ipca")].map((l) => l.querySelector("[data-valor-novo]")!.textContent)).toEqual(["966,80", "—"]);
    // O cartão do celular mostra o valor novo e o percentual
    expect(document.body.textContent!.replace(/\s/g, " ")).toContain("→ R$ 966,80");
    expect(document.body.textContent).toContain("Percentual fixo -3,32%");
    const doFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (u: any, i?: RequestInit) => {
      if (String(u).includes("/reajustes/indice")) return new Response(JSON.stringify({ indice: "IPCA", percentual: -3.32, de: { ano: 2025, mes: 12 }, ate: { ano: 2026, mes: 11 } }), { status: 200 });
      return doFetch(u, i);
    }) as any;
    await clicar(tr("ipca").querySelector("[data-informar]")!);
    const modal = document.querySelector("[data-modal-percentual]")!;
    const campo = modal.querySelector("[data-percentual-campo]") as HTMLInputElement;
    expect(campo.value).toBe("");
    expect(modal.textContent).toContain("-3,32% (Banco Central). Índice negativo: digite o percentual para reduzir o valor ou dispense o reajuste.");
    resposta = { status: 200, corpo: { feitos: 1, falhas: [] } };
    await digitar(campo, "-3,32");
    await clicar(modal.querySelector("[data-salvar-percentual]")!);
    expect(acoes()[0].corpo).toMatchObject({ percentual: -3.32 });
  });

  it("marcados com índices diferentes: vale só para os do índice escolhido", async () => {
    await montar([jan({ contratoId: "a", ...semPct }), jan({ contratoId: "b", ...semPct, indice: "INPC" }), jan({ contratoId: "c", ...semPct, indice: "INPC" })]);
    resposta = { status: 502, corpo: {} };
    for (const id of ["a", "b", "c"]) await marcar(id);
    await clicar(barra("[data-percentual-lote]")!);
    const modal = document.querySelector("[data-modal-percentual]")!;
    expect(modal.textContent).toContain("Vale para 1 de 3 marcados: só os deste índice.");
    const sel = modal.querySelector("[data-indice]") as HTMLSelectElement;
    await act(async () => { sel.value = "INPC"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(modal.textContent).toContain("Vale para 2 de 3 marcados");
    await digitar(modal.querySelector("[data-percentual-campo]")!, "4,2");
    chamadas.length = 0;
    await clicar(modal.querySelector("[data-salvar-percentual]")!);
    expect(acoes()[0].corpo).toMatchObject({ contratos: [{ id: "b" }, { id: "c" }], indice: "INPC", percentual: 4.2, ligar: false });
    await act(async () => { sel.value = "IGPM"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    expect((modal.querySelector("[data-salvar-percentual]") as HTMLButtonElement).disabled).toBe(true);
  });

  it("sem resposta do Banco Central, digita; percentual inválido não sai da janela", async () => {
    await montar(MES);
    resposta = { status: 502, corpo: { erro: "x" } };
    await clicar(tr("ipca").querySelector("[data-informar]")!);
    const modal = document.querySelector("[data-modal-percentual]")!;
    expect(modal.textContent).toContain("O Banco Central não respondeu. Digite o percentual.");
    await digitar(modal.querySelector("[data-percentual-campo]")!, "120");
    chamadas.length = 0;
    await clicar(modal.querySelector("[data-salvar-percentual]")!);
    expect(modal.textContent).toContain("Informe um percentual entre -99,99 e 99,99, diferente de zero.");
    expect(acoes()).toEqual([]);
  });

  it("aplicar: só o que pode, dos marcados; a pergunta diz quantos ficam de fora", async () => {
    await montar(MES);
    await marcar("ok"); await marcar("ipca"); await marcar("aceite");
    expect(barra("[data-aplicar-lote]")!.textContent).toContain("Aplicar 1 selecionado");
    await clicar(barra("[data-aplicar-lote]")!);
    expect(avisos.perguntas[0]).toContain("2 marcados ficam de fora: falta o percentual, o aceite ou a renovação.");
    expect(acoes().map((c) => c.url)).toEqual(["/api/contratos/ok/reajuste"]);
  });

  it("carta: dos marcados que já têm o valor novo, por e-mail; o que não foi aparece com o motivo", async () => {
    await montar(MES);
    await marcar("ok"); await marcar("ipca"); await marcar("aceite");
    await clicar(barra("[data-carta-lote]")!);
    resposta = { status: 200, corpo: { feitos: 1, falhas: [{ numero: "CT-aceite", erro: "O cliente está sem e-mail no cadastro." }] } };
    await clicar(document.querySelector("[data-carta-email]")!);
    expect(acoes()).toEqual([{ url: "/api/contratos/reajustes/carta", corpo: { ids: ["ok", "aceite"], como: "EMAIL" } }]);
    expect(avisos.lista[0][0]).toBe("1 carta enviada; 1 não foi. CT-aceite: O cliente está sem e-mail no cadastro.");
  });

  it("aceite: pede quem aceitou e manda a data", async () => {
    await montar(MES);
    await clicar(tr("aceite").querySelector("[data-registrar-aceite]")!);
    const modal = document.querySelector("[data-modal-aceite]")!;
    await clicar(modal.querySelector("[data-salvar-aceite]")!);
    expect(modal.textContent).toContain("Informe quem aceitou.");
    expect(acoes()).toEqual([]);
    await digitar(modal.querySelector("[data-aceite-nome]")!, "Carlos Lima");
    resposta = { status: 200, corpo: { ok: true, texto: "Aceite registrado para R$ 1.050,00." } };
    await clicar(modal.querySelector("[data-salvar-aceite]")!);
    expect(acoes()[0]).toMatchObject({ url: "/api/contratos/aceite/reajuste/aceite", corpo: { ano: 2027, aceite: { nome: "Carlos Lima" } } });
    expect(acoes()[0].corpo.aceite.em).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("aplicados há pouco: desfaz os marcados; o que já saiu em cobrança não tem Desfazer", async () => {
    const aplicado = (id: string, desfazivel = true): LinhaAplicado => ({ contratoId: id, numero: `CT-${id}`, cliente: `Cliente ${id}`, ano: 2027, aniversario: JANEIRO, indice: "IPCA", percentual: 4.46, valorAnterior: 1000, valorNovo: 1044.6, aplicadoEm: "2026-12-23T15:00:00.000Z", porNome: "Ana", desfazivel });
    await montar(MES, permissoesTotais(), null, [aplicado("x"), aplicado("y"), aplicado("z", false)]);
    const lin = (id: string) => $(`table [data-linha-aplicado="${id}"]`)!;
    expect(lin("z").querySelector("[data-ja-cobrado]")!.textContent).toBe("Já cobrado");
    expect(lin("z").querySelector("input")).toBeNull();
    await clicar(lin("x").querySelector("[data-selecao-linha]")!); await clicar(lin("y").querySelector("[data-selecao-linha]")!);
    await clicar($("[data-desfazer-lote]")!);
    expect(acoes()).toEqual(["x", "y"].map((id) => ({ url: `/api/contratos/${id}/reajuste`, corpo: { acao: "DESFAZER", ano: 2027 } })));
    expect(avisos.lista[0][0]).toBe("2 reajustes desfeitos.");
    // A seleção dos aplicados não se mistura com a dos que faltam aplicar
    expect(barra("[data-aplicar-lote]")).toBeNull();
  });
});
