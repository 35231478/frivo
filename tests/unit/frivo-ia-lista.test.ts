/**
 * Frivo IA, Fase 1 — PR3: a lista clicável abaixo da resposta. A lista sai dos RESULTADOS das ferramentas (não do
 * texto da IA), só com link interno do sistema, e o chat a desenha com o resumo (quantidade e total) e um link por
 * registro. O número igual ao da tela está provado no PostgreSQL real (frivo-ia-ferramentas-pg).
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { hrefInterno, lista, listasDosResultados } from "@/lib/ia/lista";
import { ListaRespostaIA, contagemLista } from "@/components/ia/lista-resposta-ia";
import { formatarMoeda } from "@/lib/utils";

// Como a ferramenta contas_receber monta: 4 contas em 2 clientes; o que fica fora conta clientes, não contas
const vencidas = {
  ...lista("Contas a receber vencidas", "/financeiro/contas-receber?card=VENCIDO&periodo=todos", 4, [
    { rotulo: "Hospital", detalhe: "2 contas", valor: 1300, href: "/financeiro/contas-receber?card=VENCIDO&periodo=todos&clienteId=c1" },
    { rotulo: "Escola", valor: 350, href: "/financeiro/contas-receber?card=VENCIDO&periodo=todos&clienteId=c2" },
  ], 15, 1650, ["conta", "contas"]),
  restantes: 0,
};

describe("link aceito no chat: só caminho interno do sistema", () => {
  it.each([
    ["/ordens/os1", true], ["/financeiro/contas-receber?card=VENCIDO&clienteId=c1", true],
    ["https://golpe.exemplo/login", false], ["//golpe.exemplo", false], ["/\\golpe.exemplo", false],
    ["javascript:alert(1)", false], ["ordens/os1", false], ["/ordens/os1 onclick=x", false], [42, false], [null, false],
  ])("%s → %s", (h, ok) => expect(hrefInterno(h)).toBe(ok));
});

describe("listasDosResultados: as listas da resposta vêm dos dados das ferramentas", () => {
  it("lista no topo do resultado (contas, agenda, PMOC) e em `listas` (histórico do cliente)", () => {
    const historico = { encontrado: true, listas: [lista("Ordens de serviço", "/ordens?clienteId=c1", 2, [{ rotulo: "OS-1", href: "/ordens/os1" }], 10, undefined, ["OS", "OS"])] };
    const r = listasDosResultados([{ periodo: "Todo o período", ...vencidas }, historico, { semMovimento: true }]);
    expect(r.map((l) => l.titulo)).toEqual(["Contas a receber vencidas", "Ordens de serviço"]);
    expect(r[0]).toMatchObject({ quantidade: 4, total: 1650, restantes: 0, unidade: ["conta", "contas"] });
  });

  it("link de fora do sistema não passa: a lista inteira cai, ou só o registro", () => {
    const deFora = { ...vencidas, href: "https://golpe.exemplo" };
    const itemDeFora = { ...vencidas, itens: [...vencidas.itens, { rotulo: "Clique aqui", href: "javascript:alert(1)" }] };
    expect(listasDosResultados([deFora])).toEqual([]);
    expect(listasDosResultados([itemDeFora])[0].itens.map((i) => i.rotulo)).toEqual(["Hospital", "Escola"]);
  });

  it("campos estranhos não passam (valor que não é número, unidade torta); a mesma lista duas vezes aparece uma; no máximo 4", () => {
    const torta = { ...vencidas, total: "1650", unidade: ["conta"], itens: [{ rotulo: "X", valor: "10", href: "/a" }] };
    const [l] = listasDosResultados([torta]);
    expect(l.total).toBeUndefined();
    expect(l.unidade).toBeUndefined();
    expect(l.itens[0].valor).toBeUndefined();
    expect(listasDosResultados([vencidas, vencidas])).toHaveLength(1);
    const varias = Array.from({ length: 6 }, (_, k) => lista(`L${k}`, `/l${k}`, 0, [], 15));
    expect(listasDosResultados(varias).map((x) => x.titulo)).toEqual(["L2", "L3", "L4", "L5"]);
  });

  it("resultado sem lista (erro, texto, nulo) não quebra", () => {
    expect(listasDosResultados([null, "x", 3, { erro: "sem permissão" }])).toEqual([]);
  });
});

describe("a lista desenhada no chat", () => {
  it("resumo com a quantidade e o total, um link por registro, e o link da tela com a lista inteira", () => {
    const html = renderToStaticMarkup(createElement(ListaRespostaIA, { lista: vencidas }));
    expect(html).toContain("Contas a receber vencidas");
    expect(html).toContain(`4 contas · ${formatarMoeda(1650)}`);
    expect(html).toContain('href="/financeiro/contas-receber?card=VENCIDO&amp;periodo=todos&amp;clienteId=c1"');
    expect(html).toContain(formatarMoeda(1300));
    expect((html.match(/data-item-lista-ia/g) ?? []).length).toBe(2);
    // 4 contas em 2 clientes: os 2 clientes estão na lista, nada ficou de fora
    expect(html).toContain("Abrir na tela");
  });

  it("lista cortada: 'Ver mais N na tela'; sem unidade, sem contagem; sem total, sem R$", () => {
    const agenda = lista("Agenda", "/linha-do-tempo?dia=2026-12-14", 20, [{ rotulo: "Lucas", detalhe: "4 atividades", href: "/linha-do-tempo?dia=2026-12-14" }], 1);
    const html = renderToStaticMarkup(createElement(ListaRespostaIA, { lista: agenda }));
    expect(html).toContain("Ver mais 19 na tela");
    expect(html).not.toContain("data-resumo-lista");
    expect(html).not.toContain("R$");
    expect(contagemLista({ quantidade: 1, unidade: ["conta", "contas"] })).toBe("1 conta");
  });

  it("lista vazia: só o resumo e o link da tela (a resposta 'nenhuma' também leva à tela)", () => {
    const vazia = lista("Contas a receber que vencem hoje", "/financeiro/contas-receber?card=VENCE_HOJE", 0, [], 15, 0, ["conta", "contas"]);
    const html = renderToStaticMarkup(createElement(ListaRespostaIA, { lista: vazia }));
    expect(html).toContain(`0 contas · ${formatarMoeda(0)}`);
    expect(html).not.toContain("<ul");
    expect(html).toContain('href="/financeiro/contas-receber?card=VENCE_HOJE"');
  });

  it("texto do banco com marcação aparece escapado; link de fora nem é desenhado", () => {
    const injecao = lista("Clientes", "/clientes?busca=x", 1, [{ rotulo: "<img src=x onerror=alert(1)>", href: "/clientes/c1" }], 15);
    expect(renderToStaticMarkup(createElement(ListaRespostaIA, { lista: injecao }))).not.toContain("<img");
    expect(renderToStaticMarkup(createElement(ListaRespostaIA, { lista: { ...injecao, href: "https://golpe.exemplo" } }))).toBe("");
  });
});
