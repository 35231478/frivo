// @vitest-environment happy-dom
/**
 * A prévia de Gerar contas a pagar, num DOM de verdade: o que tem valor vem marcado; a gerada e a que tem conta à mão, não;
 * a que tem vale vem marcada, com o desconto à vista; o total segue as marcas; só as marcadas vão para o servidor; mês
 * fechado e falta de permissão travam o botão, com o motivo na tela.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configPadrao, montarPrevia, type ContaDaFolha } from "@/lib/folha/financeiro";
import type { TelaDaFolha } from "@/lib/folha/financeiro-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: nav.refresh, push: () => {}, replace: () => {} }), usePathname: () => "/" }));
const avisos = vi.hoisted(() => ({ confirmar: vi.fn(async () => true), toast: vi.fn() }));
vi.mock("@/components/ui/avisos", () => avisos);
const perm = vi.hoisted(() => ({ lancar: true }));
vi.mock("@/components/providers/permissoes-provider", () => ({ usePermissoes: () => ({ pode: (_: string, a: string) => a !== "fluxoCaixa" || perm.lancar }) }));

const cats = ["Salários", "Hora Extra", "FGTS e Multa de FGTS"].map((nome, i) => ({ id: `k${i}`, nome, tipo: "DESPESA", ativo: true }));
const pessoa = (id: string, base: number) => ({
  colaboradorId: id, nome: id, regime: "CLT" as const, base, adicional: 0, horasExtras: 0, bonus: 0, descontos: 0,
  encargos: [{ nome: "FGTS", valor: base * 0.08 }], beneficios: { vt: 0, va: 0, plano: 0, outros: 0 }, custoTotal: base * 1.08,
});
const paga: ContaDaFolha = { id: "p1", numero: "CP-1", valor: 1000, status: "PAGO_TOTAL", paga: true };
// Ana lançada e paga; Beto com 1.500,00 à mão (falta 500,00); Caio 3.000,00; FGTS 8% de 6.000,00 = 480,00
const tela = (extra: Partial<TelaDaFolha> = {}): TelaDaFolha => ({
  competencia: "2026-02", fechada: true, mesFechado: false, configGravada: true, ...extra,
  previa: montarPrevia({
    competencia: "2026-02", config: configPadrao(cats, "LUCRO_PRESUMIDO"), fotos: [pessoa("Ana", 1000), pessoa("Beto", 2000), pessoa("Caio", 3000)],
    lancadas: [{ chave: "SALARIO:Ana", valorFolha: 1000, conta: paga }],
    manuais: [{ id: "m1", numero: "CP-7", valor: 1500, status: "PENDENTE", paga: false, tecnicoId: "Beto", categoriaId: "k0" }],
  }),
});

let root: Root, caixa: HTMLDivElement;
const pedidos: { url: string; metodo: string; corpo: any }[] = [];
let respostas: Record<string, unknown> = {};
beforeAll(async () => { await import("@/components/folha/previa-folha"); }, 120_000);
beforeEach(() => {
  pedidos.length = 0; perm.lancar = true; vi.clearAllMocks();
  respostas = { "/api/folha/financeiro": { contas: [{}, {}], total: 3480 }, resumo: { abertas: [{ ...paga, id: "a1", numero: "CP-2", valor: 3000, paga: false }], pagas: [paga] }, "/api/folha/reabrir-mes": { canceladas: ["CP-2"], mantidas: [paga] } };
  globalThis.fetch = vi.fn(async (u: any, init?: RequestInit) => {
    const url = String(u);
    if (init?.body) pedidos.push({ url, metodo: init.method!, corpo: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(url.includes("resumo=1") ? respostas.resumo : respostas[url] ?? []), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as any;
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); });

const montar = async (dados: TelaDaFolha) => { const { PreviaFolha } = await import("@/components/folha/previa-folha"); await act(async () => root.render(createElement(PreviaFolha, { dados, aoFechar }))); };
const el = <T extends Element = HTMLElement>(s: string) => document.querySelector<any>(s) as T & HTMLElement;
const clicar = async (s: string) => { await act(async () => { el(s).click(); }); };
const aoFechar = vi.fn();
const total = (id: string) => el(`[data-total="${id}"]`).textContent!.replace(/\s/g, " ");
const linha = (c: string) => el(`[data-conta-folha="${c}"]`);

describe("gerar as contas a pagar da folha", () => {
  it("marca o que falta, soma só o marcado e manda só o marcado", async () => {
    await montar(tela());
    expect(["SALARIO:Ana", "SALARIO:Beto", "SALARIO:Caio", "FGTS"].map((c) => linha(c).dataset.marcada)).toEqual(["0", "0", "1", "1"]);
    expect(total("lancar")).toBe("R$ 3.480,00");
    expect(linha("SALARIO:Ana").querySelector("[data-ja-lancada]")!.textContent).toContain("Gerada, com pagamento");
    expect(linha("SALARIO:Ana").querySelector("input,[data-editar]")).toBeNull();
    expect(linha("SALARIO:Beto").querySelector("[data-lancada-a-mao]")!.textContent).toMatch(/CP-7.*O valor é a diferença/);
    await clicar('[data-conta-folha="SALARIO:Beto"] input');
    expect(total("lancar")).toBe("R$ 3.980,00");
    await clicar('[data-conta-folha="SALARIO:Beto"] input');
    await clicar("[data-lancar-folha]");
    // O painel já é a confirmação: um clique só
    expect(avisos.confirmar).not.toHaveBeenCalled();
    expect(pedidos).toEqual([{ url: "/api/folha/financeiro", metodo: "POST", corpo: { competencia: "2026-02", linhas: [
      expect.objectContaining({ chave: "SALARIO:Caio", valor: 3000, vencimento: "2026-03-06", competencia: "2026-02-28", categoriaId: "k0", valorFolha: 3000, vale: 0 }),
      expect.objectContaining({ chave: "FGTS", valor: 480, vencimento: "2026-03-20", categoriaId: "k2" }),
    ] } }]);
    expect(nav.refresh).toHaveBeenCalled();
    expect(aoFechar).toHaveBeenCalled();
  });

  it("admitido no meio do mês vem desmarcado, com o salário proporcional ao lado; no dia 1º, como sempre", async () => {
    const dados = tela();
    dados.previa = montarPrevia({ competencia: "2026-03", config: configPadrao(cats, "LUCRO_PRESUMIDO"), fotos: [{ ...pessoa("Eva", 2400), admitidoEm: "2026-03-08" }, { ...pessoa("Gil", 3000), admitidoEm: "2026-03-02" }, pessoa("Caio", 3000)] });
    await montar(dados);
    expect(["SALARIO:Eva", "SALARIO:Gil", "SALARIO:Caio"].map((c) => linha(c).dataset.marcada)).toEqual(["0", "1", "1"]);
    expect(linha("SALARIO:Eva").querySelector("[data-admitido-no-mes]")!.textContent!.replace(/\s/g, " ")).toBe("Admissão em 08/03/2026: o salário proporcional é R$ 1.920,00 (24 de 30 dias). Ajuste o valor antes de gerar.");
    expect(linha("SALARIO:Gil").querySelector("[data-admitido-no-mes]")).toBeNull();
    expect(linha("SALARIO:Caio").querySelector("[data-admitido-no-mes]")).toBeNull();
  });

  it("férias lançadas no mês: a linha vem desmarcada, com a conta das férias; marcar à mão lança", async () => {
    const dados = tela();
    const ferias = { id: "f1", numero: "CP-30", valor: 2666.67, status: "PAGO_TOTAL", paga: true, tecnicoId: "Davi", categoriaId: "k9", categoria: "Férias" };
    dados.previa = montarPrevia({ competencia: "2026-02", config: configPadrao(cats, "LUCRO_PRESUMIDO"), fotos: [pessoa("Davi", 2000), pessoa("Caio", 3000)], manuais: [ferias] });
    await montar(dados);
    expect(["SALARIO:Davi", "SALARIO:Caio"].map((c) => linha(c).dataset.marcada)).toEqual(["0", "1"]);
    const aviso = linha("SALARIO:Davi").querySelector("[data-ferias-no-mes]")!;
    expect(aviso.textContent!.replace(/\s/g, " ")).toBe("Férias lançadas neste mês: CP-30 (R$ 2.666,67). A folha traz o mês inteiro: ajuste o valor antes de gerar.");
    expect(aviso.querySelector("a")!.getAttribute("href")).toBe("/financeiro/contas-pagar/f1");
    expect(linha("SALARIO:Caio").querySelector("[data-ferias-no-mes]")).toBeNull();
    expect(total("lancar")).toBe("R$ 3.400,00");
    await clicar('[data-conta-folha="SALARIO:Davi"] input');
    expect(total("lancar")).toBe("R$ 5.400,00");
  });

  it("D-42: demitido no mês vem desmarcado, com o motivo na linha; a guia diz que tem demitido; marcar à mão lança", async () => {
    const dados = tela();
    dados.previa = montarPrevia({ competencia: "2026-02", config: configPadrao(cats, "LUCRO_PRESUMIDO"), fotos: [{ ...pessoa("Davi", 2000), horasExtras: 200, custoTotal: 2360, demitido: true }, pessoa("Caio", 3000)] });
    await montar(dados);
    expect(["SALARIO:Davi", "SALARIO:Caio", "FGTS"].map((c) => linha(c).dataset.marcada)).toEqual(["0", "1", "1"]);
    expect(linha("SALARIO:Davi").querySelector("[data-demitido-no-mes]")!.textContent).toBe("demitido neste mês. O acerto é pago na rescisão.");
    expect(linha("SALARIO:Davi").textContent).toContain("horas extras");
    expect(linha("SALARIO:Caio").querySelector("[data-demitido-no-mes]")).toBeNull();
    expect(linha("FGTS").textContent).toContain("2 colaboradores · 1 demitido neste mês");
    expect(total("lancar")).toBe("R$ 3.400,00");
    await clicar('[data-conta-folha="SALARIO:Davi"] input');
    expect(total("lancar")).toBe("R$ 5.600,00");
  });

  it("editar muda a linha e o total, e o valor editado é o que vai", async () => {
    await montar(tela());
    await clicar('[data-conta-folha="SALARIO:Caio"] [data-editar]');
    const campo = [...document.querySelectorAll<HTMLInputElement>("[data-editar-conta-folha] input")].find((i) => i.value.includes("3.000"))!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, "2.750,00"); campo.dispatchEvent(new Event("input", { bubbles: true })); campo.dispatchEvent(new Event("focusout", { bubbles: true })); });
    await clicar("[data-salvar-conta-folha]");
    expect(total("lancar")).toBe("R$ 3.230,00");
    await clicar("[data-lancar-folha]");
    expect(pedidos[0].corpo.linhas[0]).toMatchObject({ chave: "SALARIO:Caio", valor: 2750 });
  });

  it("trava com o motivo na tela: mês fechado e sem permissão", async () => {
    await montar(tela({ mesFechado: true }));
    expect(el<HTMLButtonElement>("[data-lancar-folha]").hasAttribute("disabled")).toBe(true);
    expect(document.body.textContent).toContain("Fechamento do mês");
    perm.lancar = false;
    await montar(tela());
    expect(el("[data-lancar-folha]").hasAttribute("disabled")).toBe(true);
    expect(el("[data-sem-permissao]")).toBeTruthy();
  });

  it("vale: a linha com conta à mão vem marcada, com o desconto à vista; o que não coube avisa", async () => {
    const vale = (id: string, valor: number) => ({
      id: `v-${id}`, colaboradorId: id, valor, data: "2026-02-10", competencia: "2026-02", meses: 1, contaId: `c-${id}`, criadoEm: "2026-02-10T12:00:00Z", descontos: [],
    });
    const dados = tela({ fechada: false });
    dados.previa = montarPrevia({ competencia: "2026-02", config: configPadrao(cats, "LUCRO_PRESUMIDO"), fotos: [pessoa("Beto", 2000), pessoa("Caio", 3000)], vales: [vale("Beto", 500), vale("Caio", 3400)] });
    await montar(dados);
    expect(linha("SALARIO:Beto").dataset.marcada).toBe("1");
    expect(linha("SALARIO:Beto").textContent!.replace(/\s/g, " ")).toMatch(/já com o adiantamento de R\$ 500,00.*R\$ 1\.500,00/);
    expect(linha("SALARIO:Caio").querySelector("[data-vale-nao-coube]")!.textContent!.replace(/\s/g, " ")).toBe("O adiantamento passa do valor a pagar: R$ 400,00 fica para o mês seguinte.");
    await clicar("[data-lancar-folha]");
    expect(pedidos[0].corpo.linhas.map((l: any) => [l.chave, l.valor, l.vale])).toEqual([["SALARIO:Beto", 1500, 500], ["FGTS", 400, 0]]);
  });

  it("avisa que INSS e IRRF do colaborador não entram no cálculo só quando há CLT na prévia", async () => {
    const com = async (...fotos: any[]) => { const dados = tela(); dados.previa = montarPrevia({ competencia: "2026-02", config: configPadrao(cats, "LUCRO_PRESUMIDO"), fotos }); await montar(dados); return el("[data-sem-inss-irrf]")?.textContent ?? null; };
    const semEncargo = (id: string, base: number, x: object) => ({ ...pessoa(id, base), encargos: [], ...x });
    const pj = semEncargo("Pia", 4000, { regime: "PJ" }), autonomo = semEncargo("Leo", 900, { regime: "AUTONOMO" }), diarista = semEncargo("Nei", 700, { regime: "DIARISTA" });
    const socia = semEncargo("Rosa", 0, { fixos: [{ nome: "Pró-labore", valor: 5000, categoriaId: null }] });
    expect(await com(pj, autonomo, diarista, socia)).toBeNull();
    expect(linha("SALARIO:Rosa")).toBeTruthy();
    expect(await com(pj, pessoa("Caio", 3000))).toBe("INSS e IRRF do colaborador não entram no cálculo. Confira o líquido no contracheque.");
  });
});
