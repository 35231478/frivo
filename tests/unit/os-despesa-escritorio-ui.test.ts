// @vitest-environment happy-dom
/**
 * OS igual ao Field: "Adicionar despesa" na aba Despesas (pendência 1 de docs/os-field/cliques.md).
 *  - regra pura: o colaborador que já vem escolhido, o que falta para lançar, o motivo do botão desabilitado, o dia que
 *    o escritório pode lançar e a marca da despesa do escritório (o app não corrige nem exclui);
 *  - num DOM de verdade (happy-dom), API simulada: a janela abre com a atividade e o colaborador escolhidos, o botão diz
 *    o que falta, lança com o corpo certo e a lista recarrega; a política "exige foto" e o erro do servidor aparecem.
 * O lado do banco (a despesa entra "a aprovar" e a aprovação gera o reembolso, como a do app) está em
 * os-despesa-escritorio-pg.test.ts.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { colaboradorDaAtividade, faltaNaDespesaDoEscritorio, type FormDespesa } from "@/components/os/ficha/adicionar-despesa";
import { motivoSemAdicionarDespesa } from "@/components/os/despesas-campo-os";
import {
  dataDespesaEscritorioValida, despesaEscritorioSchema, lancadaPeloEscritorio, podeCorrigirDespesa, podeReenviarDespesa,
} from "@/lib/tecnico/despesas";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const FORM: FormDespesa = { atividadeId: "a1", tecnicoId: "t1", categoria: "PEDAGIO", valor: 12.5, data: "2026-12-10", pagamento: "PROPRIO", descricao: "", foto: null };

describe("regra do lançamento pelo escritório", () => {
  it("o colaborador vem da atividade (o responsável ou o primeiro da equipe)", () => {
    expect(colaboradorDaAtividade({ id: "a", titulo: "x", tecnicoId: "t1", equipe: ["t2"] })).toBe("t1");
    expect(colaboradorDaAtividade({ id: "a", titulo: "x", tecnicoId: null, equipe: ["t2", "t3"] })).toBe("t2");
    expect(colaboradorDaAtividade(undefined)).toBe("");
  });
  it("diz o que falta, na ordem da tela; em Outros pede a observação; com a política, o comprovante", () => {
    expect(faltaNaDespesaDoEscritorio(FORM)).toEqual([]);
    expect(faltaNaDespesaDoEscritorio({ ...FORM, atividadeId: "", categoria: "", valor: null, pagamento: "" }))
      .toEqual(["a atividade", "o tipo", "o valor", "quem pagou"]);
    expect(faltaNaDespesaDoEscritorio({ ...FORM, categoria: "OUTROS", descricao: " a " })).toEqual(["a observação (em Outros, descreva a despesa)"]);
    expect(faltaNaDespesaDoEscritorio(FORM, true)).toEqual(["o comprovante"]);
    expect(faltaNaDespesaDoEscritorio({ ...FORM, foto: "data:image/png;base64,xx" }, true)).toEqual([]);
  });
  it("Quem pagou: Empresa pede a conta ou o cartão quando a empresa tem conta cadastrada (sem nenhuma, a aprovação escolhe)", () => {
    const empresa = { ...FORM, pagamento: "EMPRESA" as const };
    expect(faltaNaDespesaDoEscritorio(empresa, false, true)).toEqual(["a conta ou o cartão que pagou"]);
    expect(faltaNaDespesaDoEscritorio({ ...empresa, contaBancariaId: "cb1" }, false, true)).toEqual([]);
    expect(faltaNaDespesaDoEscritorio(empresa, false, false)).toEqual([]);
    expect(faltaNaDespesaDoEscritorio({ ...FORM, pagamento: "PROPRIO" }, false, true)).toEqual([]);
    expect(despesaEscritorioSchema.safeParse({ atividadeId: "a1", tecnicoId: "t1", categoria: "PEDAGIO", valor: 1, data: "2026-12-10", pagamento: "EMPRESA", contaBancariaId: "cb1" }).success).toBe(true);
  });
  it("o botão só fica desabilitado com o motivo: sem permissão, OS cancelada ou sem atividade", () => {
    expect(motivoSemAdicionarDespesa({ podeEditar: true, cancelada: false, atividades: 1 })).toBeNull();
    expect(motivoSemAdicionarDespesa({ podeEditar: false, cancelada: false, atividades: 1 })).toMatch(/permissão de editar/);
    expect(motivoSemAdicionarDespesa({ podeEditar: true, cancelada: true, atividades: 1 })).toMatch(/cancelada/);
    expect(motivoSemAdicionarDespesa({ podeEditar: true, cancelada: false, atividades: 0 })).toMatch(/Crie uma atividade/);
  });
  it("o escritório lança o atrasado (o app para em 60 dias), mas não o futuro nem mais de um ano atrás", () => {
    expect(dataDespesaEscritorioValida("2026-09-01", "2026-12-11")).toBeNull();
    expect(dataDespesaEscritorioValida("2026-12-12", "2026-12-11")).toMatch(/futuro/);
    expect(dataDespesaEscritorioValida("2025-12-01", "2026-12-11")).toMatch(/um ano/);
    expect(dataDespesaEscritorioValida("2026-13-40", "2026-12-11")).toBe("Data inválida.");
  });
  it("o corpo: atividade e colaborador obrigatórios, os campos do app, nada a mais", () => {
    const corpo = { atividadeId: "a1", tecnicoId: "t1", categoria: "PEDAGIO", valor: 12.5, data: "2026-12-10", pagamento: "EMPRESA" };
    expect(despesaEscritorioSchema.safeParse(corpo).success).toBe(true);
    expect(despesaEscritorioSchema.safeParse({ ...corpo, tecnicoId: "" }).error?.issues[0]?.message).toBe("Escolha o colaborador.");
    expect(despesaEscritorioSchema.safeParse({ ...corpo, categoria: "OUTROS" }).success).toBe(false);
    expect(despesaEscritorioSchema.safeParse({ ...corpo, status: "APROVADA" }).success).toBe(false);
  });
  it("a despesa do escritório: o app mostra, mas não corrige, não exclui nem reenvia", () => {
    expect(lancadaPeloEscritorio("escritorio:123")).toBe(true);
    expect(lancadaPeloEscritorio("c7f1-aparelho")).toBe(false);
    expect(podeCorrigirDespesa({ situacao: "PENDENTE", erroEnvio: null })).toBe(true);
    expect(podeCorrigirDespesa({ situacao: "PENDENTE", erroEnvio: null, doEscritorio: true })).toBe(false);
    expect(podeReenviarDespesa({ situacao: "RECUSADA", erroEnvio: null, erroCorrecao: null, doEscritorio: true })).toBe(false);
  });
});

/* ───────── a janela, num DOM de verdade ───────── */

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "Content-Type": "application/json" } });
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const esperar = async (n = 6) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function escolher(sel: HTMLSelectElement | null, valor: string) {
  expect(sel).not.toBeNull();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, valor);
    sel!.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
async function digitar(input: HTMLInputElement | null, valor: string) {
  expect(input).not.toBeNull();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, valor);
    input!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

let politica = { exigeFoto: false };
let respostaPost: { status: number; corpo: unknown } = { status: 201, corpo: { id: "nova" } };
/** As contas ativas da empresa (GET /api/despesas-campo/contas); null = a rota responde 404 */
let contasDaEmpresa: { id: string; nome: string; tipo: string }[] | null = null;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
beforeAll(async () => { await import("@/components/os/despesas-campo-os"); }, 120_000);
afterEach(() => {
  act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null;
  document.body.innerHTML = ""; chamadas.length = 0; politica = { exigeFoto: false }; respostaPost = { status: 201, corpo: { id: "nova" } }; contasDaEmpresa = null;
  vi.unstubAllGlobals();
});

async function montar(props: Record<string, unknown> = {}) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? "GET";
    chamadas.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    if (url === "/api/tecnicos") return json([{ id: "t1", nome: "João Silva" }, { id: "t2", nome: "Maria Souza" }]);
    if (url === "/api/despesas-campo/politica") return json({ config: politica });
    if (url === "/api/despesas-campo/contas" && contasDaEmpresa) return json({ contas: contasDaEmpresa });
    if (url === "/api/ordens/osA/despesas-campo" && metodo === "POST") return json(respostaPost.corpo, respostaPost.status);
    if (url === "/api/ordens/osA/despesas-campo") return json({ despesas: [] });
    return json({}, 404);
  }));
  const { DespesasCampoOs } = await import("@/components/os/despesas-campo-os");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(DespesasCampoOs, {
      osId: "osA", podeEditar: true,
      atividades: [{ id: "a1", titulo: "Preventiva", tecnicoId: "t1", equipe: [] }], ...props,
    }));
  });
  await esperar();
}
const lancar = () => $<HTMLButtonElement>("[data-lancar-despesa]")!;

describe("Adicionar despesa (escritório), como no Field", () => {
  it("abre a janela com a atividade e o colaborador escolhidos; diz o que falta; lança e a lista recarrega", async () => {
    await montar();
    const botao = $<HTMLButtonElement>("[data-adicionar-despesa]")!;
    expect(botao.disabled).toBe(false);
    await clicar(botao);
    expect($("[data-form-despesa]")).not.toBeNull();
    expect($<HTMLSelectElement>('[data-campo-despesa="atividade"]')!.value).toBe("a1");
    expect($<HTMLSelectElement>('[data-campo-despesa="colaborador"]')!.value).toBe("t1");
    expect(lancar().disabled).toBe(true);
    expect(lancar().title).toBe("Falta o tipo, o valor, quem pagou.");

    await escolher($('[data-campo-despesa="tipo"]'), "PEDAGIO");
    await digitar($<HTMLInputElement>('input[data-campo-despesa="valor"]'), "12,50");
    await escolher($('[data-campo-despesa="colaborador"]'), "t2");
    await clicar($('[data-pagamento-despesa="PROPRIO"]'));
    expect(lancar().disabled).toBe(false);
    const listasAntes = chamadas.filter((c) => c.url === "/api/ordens/osA/despesas-campo" && c.metodo === "GET").length;
    await clicar(lancar());
    const post = chamadas.find((c) => c.metodo === "POST")!;
    expect(post.url).toBe("/api/ordens/osA/despesas-campo");
    expect(post.corpo).toMatchObject({ atividadeId: "a1", tecnicoId: "t2", categoria: "PEDAGIO", valor: 12.5, pagamento: "PROPRIO" });
    expect(post.corpo.data).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(post.corpo).not.toHaveProperty("foto");
    // Fechou a janela e a lista buscou de novo
    expect($("[data-form-despesa]")).toBeNull();
    expect(chamadas.filter((c) => c.url === "/api/ordens/osA/despesas-campo" && c.metodo === "GET").length).toBe(listasAntes + 1);
  });

  it("Quem pagou: Empresa (escolhendo a conta ou o cartão, em grupos) ou Técnico (reembolso); a conta vai no corpo", async () => {
    contasDaEmpresa = [
      { id: "cbCaixa", nome: "Caixa da loja", tipo: "CAIXINHA" }, { id: "cbBanco", nome: "Inter PJ", tipo: "CORRENTE" },
      { id: "cbVisa", nome: "Visa final 4821", tipo: "CARTAO_CREDITO" },
    ];
    await montar();
    await clicar($("[data-adicionar-despesa]"));
    expect($$("[data-pagamento-despesa]").map((r) => r.closest("label")!.textContent!.trim().split("Ao aprovar")[0])).toEqual(["Empresa", "Técnico (reembolso)"]);
    await escolher($('[data-campo-despesa="tipo"]'), "PEDAGIO");
    await digitar($<HTMLInputElement>('input[data-campo-despesa="valor"]'), "12,50");
    expect($("[data-conta-que-pagou-os]")).toBeNull(); // só aparece com "Empresa"
    await clicar($('[data-pagamento-despesa="EMPRESA"]'));
    const sel = $<HTMLSelectElement>('[data-campo-despesa="conta"]')!;
    expect([...sel.querySelectorAll("optgroup")].map((g) => g.label)).toEqual(["Caixa", "Contas bancárias", "Cartões de crédito"]);
    expect(sel.value).toBe(""); // três contas: nenhuma vem marcada
    expect(lancar().title).toBe("Falta a conta ou o cartão que pagou.");
    await escolher(sel, "cbVisa");
    expect(lancar().disabled).toBe(false);
    await clicar(lancar());
    expect(chamadas.find((c) => c.metodo === "POST")!.corpo).toMatchObject({ pagamento: "EMPRESA", contaBancariaId: "cbVisa" });
  });

  it("Empresa com uma conta só: já vem marcada; sem conta cadastrada, lança e a conta fica para a aprovação; Técnico não manda conta", async () => {
    contasDaEmpresa = [{ id: "cbUnica", nome: "Caixa da loja", tipo: "CAIXINHA" }];
    await montar();
    await clicar($("[data-adicionar-despesa]"));
    await escolher($('[data-campo-despesa="tipo"]'), "PEDAGIO");
    await digitar($<HTMLInputElement>('input[data-campo-despesa="valor"]'), "9");
    await clicar($('[data-pagamento-despesa="EMPRESA"]'));
    expect($<HTMLSelectElement>('[data-campo-despesa="conta"]')!.value).toBe("cbUnica");
    // Mudou para Técnico (reembolso): a conta escolhida não vai junto
    await clicar($('[data-pagamento-despesa="PROPRIO"]'));
    await clicar(lancar());
    expect(chamadas.find((c) => c.metodo === "POST")!.corpo).not.toHaveProperty("contaBancariaId");
    act(() => root?.unmount()); caixa?.remove(); root = null; chamadas.length = 0;

    contasDaEmpresa = [];
    await montar();
    await clicar($("[data-adicionar-despesa]"));
    await escolher($('[data-campo-despesa="tipo"]'), "PEDAGIO");
    await digitar($<HTMLInputElement>('input[data-campo-despesa="valor"]'), "9");
    await clicar($('[data-pagamento-despesa="EMPRESA"]'));
    expect($("[data-sem-contas-os]")!.textContent).toMatch(/a conta é escolhida na aprovação/);
    expect(lancar().disabled).toBe(false);
    await clicar(lancar());
    expect(chamadas.find((c) => c.metodo === "POST")!.corpo).not.toHaveProperty("contaBancariaId");
  });

  it("com a política da empresa, o comprovante é obrigatório; o erro do servidor aparece na janela", async () => {
    politica = { exigeFoto: true };
    respostaPost = { status: 422, corpo: { erro: "Escolha um colaborador ativo da empresa." } };
    await montar();
    await clicar($("[data-adicionar-despesa]"));
    await escolher($('[data-campo-despesa="tipo"]'), "COMBUSTIVEL");
    await digitar($<HTMLInputElement>('input[data-campo-despesa="valor"]'), "100");
    await clicar($('[data-pagamento-despesa="EMPRESA"]'));
    expect(lancar().title).toBe("Falta o comprovante.");
    expect(lancar().disabled).toBe(true);
    politica = { exigeFoto: false };
    // Sem a política (outra empresa), lança; o servidor recusa e a mensagem fica na janela, que não fecha
    act(() => root?.unmount()); document.body.innerHTML = ""; chamadas.length = 0;
    await montar();
    await clicar($("[data-adicionar-despesa]"));
    await escolher($('[data-campo-despesa="tipo"]'), "COMBUSTIVEL");
    await digitar($<HTMLInputElement>('input[data-campo-despesa="valor"]'), "100");
    await clicar($('[data-pagamento-despesa="EMPRESA"]'));
    await clicar(lancar());
    expect($("[data-erro-despesa]")?.textContent).toBe("Escolha um colaborador ativo da empresa.");
    expect($("[data-form-despesa]")).not.toBeNull();
  });

  it("várias atividades: nenhuma vem escolhida; escolher a atividade traz o colaborador dela", async () => {
    await montar({ atividades: [{ id: "a1", titulo: "Preventiva", tecnicoId: "t1" }, { id: "a2", titulo: "Corretiva", tecnicoId: null, equipe: ["t2"] }] });
    await clicar($("[data-adicionar-despesa]"));
    expect($<HTMLSelectElement>('[data-campo-despesa="atividade"]')!.value).toBe("");
    expect($<HTMLSelectElement>('[data-campo-despesa="colaborador"]')!.value).toBe("");
    await escolher($('[data-campo-despesa="atividade"]'), "a2");
    expect($<HTMLSelectElement>('[data-campo-despesa="colaborador"]')!.value).toBe("t2");
    await escolher($('[data-campo-despesa="atividade"]'), "a1");
    expect($<HTMLSelectElement>('[data-campo-despesa="colaborador"]')!.value).toBe("t1");
  });

  it("o selo da aba acompanha: avisa o número de despesas ao carregar e de novo depois de lançar", async () => {
    const onContagem = vi.fn();
    await montar({ onContagem, atividades: [{ id: "a1", titulo: "Preventiva", tecnicoId: "t1" }] });
    expect(onContagem).toHaveBeenLastCalledWith(0);
    politica = { exigeFoto: false };
    await clicar($("[data-adicionar-despesa]"));
    await escolher($('[data-campo-despesa="tipo"]'), "PEDAGIO");
    await digitar($<HTMLInputElement>('input[data-campo-despesa="valor"]'), "5");
    await clicar($('[data-pagamento-despesa="EMPRESA"]'));
    await clicar(lancar());
    expect(onContagem).toHaveBeenCalledTimes(2);
  });

  it("sem permissão de editar a OS: o botão fica desabilitado com o motivo e não abre nada", async () => {
    await montar({ podeEditar: false });
    const botao = $<HTMLButtonElement>("[data-adicionar-despesa]")!;
    expect(botao.disabled).toBe(true);
    expect(botao.getAttribute("aria-label")).toMatch(/permissão de editar ordens de serviço/);
  });
});
