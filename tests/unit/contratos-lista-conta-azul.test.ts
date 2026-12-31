/**
 * @vitest-environment happy-dom
 *
 * A lista de Contratos como no Conta Azul (docs/financeiro/diferencas-conta-azul.csv, linhas 361 a 380): os filtros
 * novos, a lista que abre em Ativos, Atualizar contratos (renovar e reajustar juntos), o cifrão, o botão Ações, a linha
 * branca e o Ir para página. Dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { indiceDosContratos, MOTIVO_SEM_REAJUSTE, planoDeAtualizacao, type BaseDoPercentual, type ReajusteAberto, type VigenciaDoContrato } from "@/lib/contratos/atualizar";
import { valorNovoDe } from "@/lib/contratos/reajuste";
import { spDaListaContratos, whereContratos } from "@/lib/listas/filtros";
import { condContratoAtivo } from "@/lib/contratos/vigencia";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
const url = vi.hoisted(() => ({ sp: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/contratos", useSearchParams: () => new URLSearchParams(url.sp) }));
const avisos = vi.hoisted(() => ({ toasts: [] as string[] }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<object>()), toast: (m: string) => { avisos.toasts.push(m); }, confirmar: async () => true }));

let root: Root, caixa: HTMLDivElement;
const montar = async (no: React.ReactElement) => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(no); });
};
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: Element | null, v: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = (s: string) => document.querySelector(s);
beforeEach(() => { url.sp = ""; avisos.toasts = []; nav.replace.mockReset(); nav.refresh.mockReset(); localStorage.clear(); });
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); });

/* ═════════ Regras ═════════ */
const AGORA = new Date("2026-12-23T15:00:00Z");
describe("filtros da lista", () => {
  it("abre em Ativos; Todos, uma situação ou Mostrar cancelados continuam valendo", () => {
    const status = (sp: Record<string, string>) => whereContratos("e1", spDaListaContratos(sp), AGORA).status;
    expect(status({})).toEqual(condContratoAtivo().status);
    expect(status({ status: "TODOS" })).toEqual({ not: "CANCELADO" });
    expect(status({ status: "ENCERRADO" })).toBe("ENCERRADO");
    expect(status({ cancelados: "1" })).toBeUndefined();
    // quem chama direto (pesquisa do topo, Frivo IA) continua olhando todas
    expect(whereContratos("e1", { busca: "x" }, AGORA).status).toEqual({ not: "CANCELADO" });
  });
  it("a Pesquisa acha pelo nome do contrato e pela descrição, como no Field", () => {
    const campos = (whereContratos("e1", { busca: "lojas" }, AGORA).OR as object[]).map((c) => Object.keys(c)[0]);
    expect(campos).toEqual(["numero", "nome", "descricaoServicos", "cliente", "cliente"]);
  });
  it("ao abrir uma OS, o contrato diz o número e o nome", async () => {
    const { rotuloContrato } = await import("@/lib/contratos/contrato-do-chamado");
    expect(rotuloContrato({ numero: "CT-40", nome: "Lojas do centro", status: "EM_RENOVACAO" })).toBe("CT-40 · Lojas do centro (em renovação)");
    expect(rotuloContrato({ numero: "CT-41", nome: null, status: "ATIVO" })).toBe("CT-41");
  });
  it("Data de término: soma com a situação, que também olha a data de término (Vencido)", () => {
    const w = whereContratos("e1", { status: "VENCIDO", terminoDe: "2026-01-01", terminoAte: "2026-03-31" }, AGORA);
    expect(w.dataFim).toHaveProperty("lt");
    expect(w.AND).toEqual([{ dataFim: { gte: new Date("2026-01-01T00:00:00Z"), lt: new Date("2026-04-01T00:00:00Z") } }]);
  });
  it("serviço, forma de pagamento e conta de recebimento; valor inventado na URL não vira filtro", () => {
    const w = whereContratos("e1", { servicoId: "s1", formaPagamento: "BOLETO", contaBancariaId: "b1" }, AGORA);
    expect(w.AND).toEqual([{ OR: [{ servicoId: "s1" }, { itens: { some: { servicoId: "s1" } } }] }]);
    expect([w.formaPagamento, w.contaBancariaId]).toEqual(["BOLETO", "b1"]);
    expect(whereContratos("e1", { formaPagamento: "FIADO", ultimoReajuste: "2026-13", aniversario: "13" }, AGORA)).toEqual(whereContratos("e1", {}, AGORA));
  });
  it("mês do último reajuste: aplicado no mês (Brasília) e nenhum depois", () => {
    const [c] = whereContratos("e1", { ultimoReajuste: "2026-02" }, AGORA).AND;
    const aplicado = { situacao: "APLICADO", desfeitoEm: null };
    expect(c.reajustes).toEqual({
      some: { ...aplicado, data: { gte: new Date("2026-02-01T03:00:00Z"), lt: new Date("2026-03-01T03:00:00Z") } },
      none: { ...aplicado, data: { gte: new Date("2026-03-01T03:00:00Z") } },
    });
  });
  it("mês de aniversário: o do reajuste ou, sem ele, o mês do início em qualquer ano; com data-base, o mês dela", () => {
    const [{ OR: [semDataBase, comDataBase] }] = whereContratos("e1", { aniversario: "2" }, AGORA).AND;
    expect(semDataBase.reajusteDataBase).toBeNull();
    expect(comDataBase.OR.map((x: any) => x.reajusteDataBase)).toEqual(semDataBase.OR[1].OR.map((x: any) => x.dataInicio));
    const c = semDataBase;
    expect(c.OR[0]).toEqual({ reajusteMesAniversario: 2 });
    const inicios = c.OR[1].OR.map((x: any) => [x.dataInicio.gte.toISOString().slice(0, 10), x.dataInicio.lt.toISOString().slice(0, 10)]);
    expect(inicios).toContainEqual(["2024-02-01", "2024-03-01"]); // bissexto
    expect(inicios).toContainEqual(["2026-02-01", "2026-03-01"]);
  });
});

const ct = (id: string) => ({ id, numero: `CT-${id}`, cliente: "Hotel Exemplo" });
const reaj = (contratoId: string, x: Partial<ReajusteAberto> = {}) => ({ contratoId, situacao: "PENDENTE", aplicavel: true, falta: null, aniversario: { ano: 2027, mes: 1 }, valorAtual: 100, valorNovo: 105, percentual: 5, ...x }) as ReajusteAberto;
const vig = (contratoId: string, fim: string | null = "2026-12-31", renovavel = true): VigenciaDoContrato => ({ contratoId, numero: `CT-${contratoId}`, cliente: "Hotel Exemplo", fim, renovavel });

const base = (x: Partial<BaseDoPercentual> = {}): BaseDoPercentual => ({ valorMensal: 1000, itens: [], desconto: { tipo: null, valor: null }, indice: null, aniversario: null, impede: null, ...x });

describe("Atualizar contratos: índice ou percentual informado (linha 370)", () => {
  const plano = (vigencias: VigenciaDoContrato[], percentual = 4.5, o: Partial<Parameters<typeof planoDeAtualizacao>[1]> = {}) =>
    planoDeAtualizacao(vigencias.map((v) => ct(v.contratoId)), { reajustes: [reaj("a")], vigencias, renovarMeses: null, reajustar: true, informado: { indice: "IPCA", percentual }, ...o });
  const vb = (id: string, x: Partial<BaseDoPercentual> = {}, fim: string | null = "2026-12-31", renovavel = true) => ({ ...vig(id, fim, renovavel), base: base(x) });

  it("a conta é a do contrato: em centavos, item a item, com o desconto; o negativo diminui", () => {
    const itens = [{ descricao: "Manutenção", quantidade: 3, valorUnitario: 33.33 }] as unknown as BaseDoPercentual["itens"];
    const valor = (x: Partial<BaseDoPercentual>, p: number) => plano([vb("a", x)], p).linhas[0].informado!.valorNovo;
    expect(valor({}, 4.5)).toBe(1045);
    expect(valor({}, -3.32)).toBe(966.8);
    expect(valor({ valorMensal: 333.33 }, 3.333)).toBe(344.44);
    // 3 x 33,33 = 99,99; com 10% o unitário vai a 36,66 (o centavo do unitário manda): 109,98, e não 109,99
    expect(valor({ valorMensal: 99.99, itens }, 10)).toBe(valorNovoDe({ valorMensal: 99.99, itens, desconto: { tipo: null, valor: null } }, 10));
    expect(Math.round(valor({ valorMensal: 99.99, itens }, 10) * 100) % 3).toBe(0);
  });
  it("entra no lugar do previsto, também em quem não tem reajuste anual; o aniversário que ele decide vai junto", () => {
    const p = plano([vb("a", { aniversario: { ano: 2027, mes: 1 } }), vb("b", {}, null, false)], 10);
    expect(p.linhas.map((l) => [l.contrato.id, l.reajuste, l.informado])).toEqual([
      ["a", null, { indice: "IPCA", percentual: 10, valorAtual: 1000, valorNovo: 1100, aniversario: { ano: 2027, mes: 1 } }],
      ["b", null, { indice: "IPCA", percentual: 10, valorAtual: 1000, valorNovo: 1100, aniversario: null }],
    ]);
    expect(p.fora).toEqual([]);
  });
  it("o que impede fica com o motivo; renovar junto resolve só o que termina antes e o que está em renovação", () => {
    const todos = [vb("a", { impede: "TERMINA" }), vb("b", { impede: "INATIVO" }), vb("c", { impede: "ACEITE" }), vb("d", { impede: "SEM_VALOR", valorMensal: 0 })];
    const so = plano(todos);
    expect(so.linhas).toEqual([]);
    expect(so.fora.map((f) => f.motivo)).toEqual([expect.stringContaining("renove junto"), "Só o contrato ativo se reajusta", expect.stringContaining("aceite do cliente"), "O contrato está sem valor"]);
    const junto = plano(todos, 10, { renovarMeses: 12 });
    expect(junto.linhas.map((l) => [l.contrato.id, l.renovacao?.fimNovo, l.informado?.valorNovo ?? null])).toEqual([["a", "2027-12-31", 1100], ["b", "2027-12-31", 1100], ["c", "2027-12-31", null], ["d", "2027-12-31", null]]);
    expect(junto.linhas[2].aviso).toContain("aceite do cliente");
    // O encerrado não renova: continua de fora
    expect(plano([vb("a", { impede: "INATIVO" }, "2026-12-31", false)], 10, { renovarMeses: 12 }).linhas).toEqual([]);
  });
  it("quem combinou outro índice entra, com o aviso; o índice sugerido é o dos contratos quando é um só", () => {
    const p = plano([vb("a", { indice: "IGPM" }), vb("b", { indice: "IPCA" }), vb("c")]);
    expect(p.linhas.map((l) => l.aviso)).toEqual(["Índice do contrato: IGP-M", null, null]);
    expect(plano([vb("a", { indice: "IGPM" })], 4, { informado: { indice: "PERCENTUAL_FIXO", percentual: 4 } }).linhas[0].aviso).toBeNull();
    expect(indiceDosContratos([vb("a", { indice: "INPC" }), vb("b", { indice: "INPC" })])).toBe("INPC");
    expect(indiceDosContratos([vb("a", { indice: "INPC" }), vb("b")])).toBe("PERCENTUAL_FIXO");
  });
  it("sem percentual informado, o reajuste anual previsto continua como antes; Reajustar desligado não reajusta", () => {
    expect(plano([vb("a")], 10, { informado: null }).linhas.map((l) => [l.reajuste?.valorNovo, l.informado])).toEqual([[105, null]]);
    expect(plano([vb("a")], 10, { reajustar: false, renovarMeses: 1 }).linhas.map((l) => [l.reajuste, l.informado])).toEqual([[null, null]]);
  });
});

describe("Atualizar contratos: o plano de cada um", () => {
  const plano = (o: Partial<Parameters<typeof planoDeAtualizacao>[1]>, ids = ["a", "b", "c", "d"]) => {
    const p = planoDeAtualizacao(ids.map(ct), {
      reajustes: [reaj("a"), reaj("b", { falta: "RENOVACAO", aplicavel: false }), reaj("d", { falta: "PERCENTUAL", aplicavel: false })],
      vigencias: [vig("a"), vig("b", "2027-01-31"), vig("c", null, false), vig("d", "2026-08-31")], renovarMeses: null, reajustar: true, ...o,
    });
    return { linhas: p.linhas.map((l) => [l.contrato.id, l.renovacao?.fimNovo ?? null, l.reajuste?.valorNovo ?? null, l.aviso]), fora: p.fora.map((f) => [f.contrato.id, f.motivo]) };
  };
  it("só reajustar: quem termina antes pede para renovar junto; sem percentual e sem reajuste ficam", () => {
    const p = plano({});
    expect(p.linhas).toEqual([["a", null, 105, null]]);
    expect(p.fora.map(([id]) => id)).toEqual(["b", "c", "d"]);
    expect(p.fora[0][1]).toContain("renove junto");
    expect(p.fora[1][1]).toBe(MOTIVO_SEM_REAJUSTE);
  });
  it("só renovar: cada um a partir do seu fim; o de prazo indeterminado fica", () => {
    const p = plano({ renovarMeses: 12, reajustar: false });
    expect(p.linhas).toEqual([["a", "2027-12-31", null, null], ["b", "2028-01-31", null, null], ["d", "2027-08-31", null, null]]);
    expect(p.fora).toEqual([["c", "Vigência indeterminada: não há o que renovar"]]);
  });
  it("a vigência que termina no último dia do mês continua terminando no último dia", () => {
    const p = plano({ vigencias: [vig("a", "2027-02-28"), vig("b", "2027-04-30")], renovarMeses: 12, reajustar: false });
    expect(JSON.stringify(p)).toContain("2028-02-29");
    expect(JSON.stringify(plano({ vigencias: [vig("b", "2027-04-30")], renovarMeses: 6, reajustar: false }))).toContain("2027-10-31");
  });
  it("os dois: a renovação destrava o reajuste que terminava antes; o que falta vira aviso e não segura a renovação", () => {
    const p = plano({ renovarMeses: 1 });
    expect(p.linhas).toEqual([["a", "2027-01-31", 105, null], ["b", "2027-02-28", 105, null], ["d", "2026-09-30", null, "Falta informar o percentual do reajuste"]]);
  });
  it("caçada V30-2: termina antes e ainda falta o aceite: renova, mas o reajuste fica com o motivo certo (o servidor recusaria)", () => {
    const semAceite = reaj("b", { falta: "RENOVACAO", aplicavel: false, exigeAceite: true, aceite: null });
    const p = plano({ renovarMeses: 12, reajustes: [semAceite] }, ["b"]);
    expect(p.linhas).toEqual([["b", "2028-01-31", null, "Falta registrar o aceite do cliente"]]);
    const aceito = { ...semAceite, aceite: { em: "2026-12-01", nome: "Marta" } };
    expect(plano({ renovarMeses: 12, reajustes: [aceito] }, ["b"]).linhas).toEqual([["b", "2028-01-31", 105, null]]);
  });
  it("o reajuste do mês que vem entra (aplicável); o de mais tarde fica com a data", () => {
    const p = plano({ reajustes: [reaj("a", { situacao: "EM_BREVE" }), reaj("b", { situacao: "EM_BREVE", aplicavel: false, aniversario: { ano: 2027, mes: 3 } })] }, ["a", "b"]);
    expect(p.linhas.map((l) => l[0])).toEqual(["a"]);
    expect(p.fora).toEqual([["b", "O reajuste vale a partir de mar/2027"]]);
  });
});

/* ═════════ Telas ═════════ */
describe("Atualizar contratos: a janela", () => {
  async function abrir(respostas: Record<string, unknown>) {
    const chamadas: [string, string, any][] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
      const m = init?.method ?? "GET", caminho = String(u).split("?")[0];
      chamadas.push([m, caminho, init?.body ? JSON.parse(String(init.body)) : null]);
      const r: any = m === "GET" ? { "/api/contratos/reajustes": [reaj("a")], "/api/contratos/renovacao": [{ ...vig("a"), base: base({ indice: "IPCA" }) }, { ...vig("b", "2027-01-31"), base: base({ indice: "IPCA", valorMensal: 500 }) }], "/api/contratos/reajustes/indice": { indice: "IPCA", percentual: 4.5, de: { ano: 2025, mes: 12 }, ate: { ano: 2026, mes: 11 } } }[caminho] : respostas[caminho] ?? { ok: true };
      return new Response(JSON.stringify(r), { status: r?.erro ? 409 : 200, headers: { "Content-Type": "application/json" } });
    }));
    const { JanelaAtualizarContratos } = await import("@/components/contratos/atualizar-contratos");
    const fechar = vi.fn();
    await montar(createElement(JanelaAtualizarContratos, { contratos: [ct("a"), ct("b")], onFechar: fechar }));
    await esperar();
    return { chamadas, fechar };
  }
  const chave = (rotulo: string) => [...document.querySelectorAll("[role=switch]")].find((b) => txt(b.closest("label")).startsWith(rotulo));

  it("Renovar e Reajustar com chaves próprias: renova os dois por 6 meses e reajusta o que tem reajuste, uma chamada por contrato", async () => {
    const { chamadas, fechar } = await abrir({});
    expect([chave("Renovar"), chave("Reajustar")].map((c) => c!.getAttribute("aria-checked"))).toEqual(["false", "true"]);
    await clicar(chave("Renovar"));
    await digitar($("[data-renovar-meses-lote]"), "6");
    expect(txt($("[data-atualizar=a]"))).toMatch(/31\/12\/2026 → 30\/06\/2027.*100,00 → R\$\s?105,00/);
    expect(txt($("[data-atualizar=b]"))).toContain("31/01/2027 → 31/07/2027");
    await clicar($("[data-confirmar-atualizar]"));
    expect(chamadas.filter((c) => c[0] === "POST")).toEqual([
      ["POST", "/api/contratos/a/renovacao", { fimNovo: "2027-06-30", fimEsperado: "2026-12-31", reajuste: { ano: 2027, valorEsperado: 100 } }],
      ["POST", "/api/contratos/b/renovacao", { fimNovo: "2027-07-31", fimEsperado: "2027-01-31", reajuste: null }],
    ]);
    expect(avisos.toasts).toEqual(["2 contratos atualizados."]);
    expect(fechar).toHaveBeenCalledWith(true);
  });
  const escolher = async (sel: string, v: string) => { await act(async () => { const el = $(sel) as HTMLSelectElement; el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); }); await esperar(); };
  it("Reajustar com o índice informado: vem o acumulado, a pessoa troca o percentual, e cada contrato vai com o valor que ela viu", async () => {
    const { chamadas } = await abrir({});
    expect(($("[data-reajuste-tipo]") as HTMLSelectElement).value).toBe("PREVISTO");
    expect($("[data-reajuste-percentual]")).toBeNull();
    await escolher("[data-reajuste-tipo]", "INFORMADO");
    expect(($("[data-reajuste-indice]") as HTMLSelectElement).value).toBe("IPCA");
    expect(($("[data-reajuste-percentual]") as HTMLInputElement).value).toBe("4,5");
    expect(txt($("[data-atualizar=b]"))).toMatch(/500,00 → R\$\s?522,50 4,5%/);
    await digitar($("[data-reajuste-percentual]"), "0");
    expect(($("[data-confirmar-atualizar]") as HTMLButtonElement).disabled).toBe(true);
    expect($("[data-lista-atualizar]")).toBeNull();
    await digitar($("[data-reajuste-percentual]"), "10");
    await clicar($("[data-confirmar-atualizar]"));
    expect(chamadas.filter((c) => c[0] === "POST")).toEqual([
      ["POST", "/api/contratos/a/reajuste", { acao: "PERCENTUAL", indice: "IPCA", percentual: 10, valorEsperado: 1000 }],
      ["POST", "/api/contratos/b/reajuste", { acao: "PERCENTUAL", indice: "IPCA", percentual: 10, valorEsperado: 500 }],
    ]);
  });
  it("Renovar e reajustar com o percentual informado vão na mesma chamada", async () => {
    const { chamadas } = await abrir({});
    await clicar(chave("Renovar"));
    await escolher("[data-reajuste-tipo]", "INFORMADO");
    await escolher("[data-reajuste-indice]", "PERCENTUAL_FIXO");
    await digitar($("[data-reajuste-percentual]"), "-2,5");
    await clicar($("[data-confirmar-atualizar]"));
    expect(chamadas.filter((c) => c[0] === "POST")[0]).toEqual(
      ["POST", "/api/contratos/a/renovacao", { fimNovo: "2027-12-31", fimEsperado: "2026-12-31", reajuste: { indice: "PERCENTUAL_FIXO", percentual: -2.5, valorEsperado: 1000 } }]);
  });
  it("sem nenhuma chave ou com meses inválidos, não aplica; o que falha fica na janela com o motivo", async () => {
    const { chamadas, fechar } = await abrir({ "/api/contratos/a/renovacao": { ok: true, reajuste: { erro: "Já foi decidido." } }, "/api/contratos/b/renovacao": { erro: "O fim da vigência mudou." } });
    const confirmar = () => $("[data-confirmar-atualizar]") as HTMLButtonElement;
    await clicar(chave("Reajustar"));
    expect(confirmar().disabled).toBe(true);
    await clicar(chave("Reajustar")); await clicar(chave("Renovar"));
    await digitar($("[data-renovar-meses-lote]"), "0");
    expect(confirmar().disabled).toBe(true);
    expect(txt($("[data-renovar-lote]"))).toContain("Informe de 1 a 120 meses.");
    await digitar($("[data-renovar-meses-lote]"), "12");
    await clicar(confirmar());
    expect(chamadas.filter((c) => c[0] === "POST")).toHaveLength(2);
    expect(txt($("[data-falhas-atualizar]"))).toBe("CT-a Renovado, mas o reajuste não foi aplicado: Já foi decidido.CT-b O fim da vigência mudou.");
    expect(fechar).not.toHaveBeenCalled();
  });
});

describe("a lista", () => {
  const linha = (id: string, x: object = {}) => ({
    id, numero: `CT-${id}`, cliente: "Hotel Exemplo", clienteLogo: null, periodicidade: "MENSAL", valorMensal: 1250.5, dataInicio: "2026-01-01T00:00:00.000Z",
    dataFim: "2027-12-31T00:00:00.000Z", status: "ATIVO", vencido: false, vencendo: false, proximaOs: null, ...x,
  });
  async function lista(contratos: ReturnType<typeof linha>[], x: object = {}) {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("null", { status: 200, headers: { "Content-Type": "application/json" } })));
    const { ContratosListaClient } = await import("@/components/contratos/contratos-lista-client");
    const { SelecaoMassaProvider } = await import("@/components/acoes-massa/selecao");
    const zero = { q: 0, v: 0 };
    await montar(createElement(PermissoesProvider, {
      role: "ADMIN", permissoes: permissoesTotais(),
      children: createElement(SelecaoMassaProvider, {
        entidade: "contratos", idsPagina: contratos.map((c) => c.id), total: contratos.length,
        children: createElement(ContratosListaClient, {
          contratos, total: contratos.length, pagina: 1, porPagina: 25, somaMensalFiltrada: 0, somaAnualFiltrada: 0, opcoesClientes: [], hoje: "2026-12-23",
          resumo: { ativos: 40, valorMensalTotal: 0, valorAnualTotal: 0, vencendo: 17, vencidos: 0, diasAviso: 60, cartoes: { encerrados: { q: 3, v: 0 }, vencidos: zero, vencendo: { q: 17, v: 0 }, ativos: { q: 40, v: 0 }, todos: { q: 43, v: 0 } } },
          ...x,
        }),
      }),
    }));
  }
  it("Valor (R$) sem repetir o R$, ao lado da Situação, com a frequência de quem não cobra todo mês; botão Ações na linha; o vencido fica em linha branca com a etiqueta", async () => {
    await lista([linha("1", { vencido: true, periodicidade: "TRIMESTRAL" })]);
    const cols = [...document.querySelectorAll("th[data-coluna]")].map((t) => t.getAttribute("data-coluna"));
    expect(cols).toEqual(["sel", "inicio", "numero", "cliente", "proximoVencimento", "fim", "valor", "status", "equipe", "acoes"]);
    const tr = $("[data-contrato='1']")!;
    expect(txt(tr.children[cols.indexOf("valor")])).toBe("1.250,50a cada 3 meses");
    expect(tr.className).not.toContain("atrasado");
    expect(txt(tr)).toContain("Vencido");
    expect(txt(tr.querySelector("[data-acoes-contrato-linha]"))).toBe("Ações");
    expect(tr.querySelector("[data-reajuste-recente]")).toBeNull();
  });
  it("cifrão no contrato reajustado há pouco, com o valor de antes e o de agora", async () => {
    await lista([linha("1", { reajusteRecente: { em: "2026-12-10T12:00:00.000Z", percentual: 5, de: 1000, para: 1050 } })]);
    expect($("[data-contrato='1'] [data-reajuste-recente]")!.getAttribute("aria-label")!.replace(/\s/g, " ")).toBe("Reajustado em 10/12/2026: R$ 1.000,00 para R$ 1.050,00 (5%)");
  });
  it("vazio: a barra '0 registros selecionados' continua, e a pesquisa em Ativos pode seguir para Todos", async () => {
    url.sp = "busca=zzz";
    await lista([]);
    expect(txt($("[data-barra-contagem]"))).toBe("0 registros selecionados");
    expect(txt($("[data-tabela-vazia]"))).toContain("Nenhum resultado para “zzz”.");
    await clicar($("[data-tabela-vazia] [data-procurar-em-todos]"));
    expect(nav.replace.mock.calls[0][0]).toContain("status=TODOS");
    expect(nav.replace.mock.calls[0][0]).toContain("busca=zzz");
  });
  it("Ir para página: o número além do fim vai para a última", async () => {
    await lista([linha("1")], { total: 60 });
    await digitar($("[data-ir-para-pagina] input"), "9");
    await clicar($("[data-ir-para-pagina] button"));
    expect(nav.replace.mock.calls[0][0]).toContain("pagina=3");
  });
});
