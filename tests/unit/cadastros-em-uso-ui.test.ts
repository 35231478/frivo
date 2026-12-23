// @vitest-environment happy-dom
/**
 * O cadastro inativado depois de em uso, nas telas (as rotas e o banco estão em cadastros-em-uso-pg):
 *  - o registro que já usa mostra o nome com "(inativo)", nunca o campo vazio; os outros não oferecem o inativo;
 *  - excluir o local: sem uso confirma e apaga; em uso diz onde e oferece Inativar;
 *  - o documento do pedido de compra mostra a descrição gravada, sem o nome atual do produto.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { comManter, idsManter, nomeComSituacao, paraEscolher } from "@/lib/cadastros/manter";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));

let root: Root; let caixa: HTMLDivElement;
let pedidos: string[]; let respostas: Record<string, { status?: number; corpo: unknown }>;
beforeEach(() => {
  pedidos = []; respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (u: RequestInfo | URL, i?: RequestInit) => {
    const chave = `${i?.method ?? "GET"} ${String(u)}`; pedidos.push(chave);
    const r = respostas[chave] ?? { corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (t: string) => [...document.body.querySelectorAll("button")].filter((b) => b.textContent?.trim() === t).pop();
const texto = () => (document.body.textContent ?? "").replace(/\s+/g, " ");
const opcoes = (rotulo: string) => [...(document.body.querySelector(`select[aria-label="${rotulo}"]`) as HTMLSelectElement).options].map((o) => o.text);
async function montar(el: React.ReactElement, permissoes: Permissoes = permissoesTotais()) {
  const [{ PermissoesProvider }, { Avisos }] = await Promise.all([import("@/components/providers/permissoes-provider"), import("@/components/ui/avisos")]);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, el, createElement(Avisos)) })); });
  await esperar();
}

describe("a regra do valor inativo já gravado", () => {
  it("o endereço da lista leva os ids gravados, sem repetir; sem nenhum, fica igual", () => {
    expect(comManter("/api/unidades?clienteId=c1", ["u1", null, "u1", "u2"])).toBe("/api/unidades?clienteId=c1&manter=u1,u2");
    expect(comManter("/api/tecnicos", ["t1"])).toBe("/api/tecnicos?manter=t1");
    expect(comManter("/api/tecnicos", [undefined, "", null])).toBe("/api/tecnicos");
    expect(idsManter(new URLSearchParams("manter=a, b,,"))).toEqual(["a", "b"]);
  });
  it("oferece os ativos e só o inativo deste registro, marcado", () => {
    const l = [{ id: "a", nome: "A" }, { id: "b", nome: "B", ativo: false }, { id: "c", nome: "C", ativo: false }];
    expect(paraEscolher(l, "b").map((x) => nomeComSituacao(x))).toEqual(["A", "B (inativo)"]);
    expect(paraEscolher(l, null).map((x) => x.id)).toEqual(["a"]);
    expect(nomeComSituacao({ nome: "Norte", ativo: false }, true)).toBe("Norte (inativa)");
  });
  it("o local inativo aparece marcado no seletor comum", async () => {
    const { UNIDADE } = await import("@/components/cadastro-rapido/definicoes");
    expect(UNIDADE.opcao({ id: "u1", nome: "Filial Norte", cidade: "Goiânia", ativo: false }).label).toBe("Filial Norte (inativo)");
    expect(UNIDADE.opcao({ id: "u2", nome: "Matriz" }).label).toBe("Matriz");
  });
});

describe("obra", () => {
  it("editar: o local e o responsável inativos aparecem escolhidos; o inativo de outro registro não é oferecido", async () => {
    respostas["GET /api/unidades?clienteId=c1&manter=u1"] = { corpo: [{ id: "u1", nome: "Filial Norte", ativo: false }, { id: "u2", nome: "Matriz", ativo: true }] };
    const { ProjetoGaveta } = await import("@/components/projetos/projeto-gaveta");
    const inicial = { id: "p1", titulo: "Obra", descricao: null, clienteId: "c1", unidadeId: "u1", responsavelId: "v", dataInicio: null, dataFim: null, valorFechado: null };
    await montar(createElement(ProjetoGaveta, { aberto: true, onFechar: () => {}, inicial, usuarios: [{ id: "a", nome: "Ana", ativo: true }, { id: "v", nome: "Davi", ativo: false }, { id: "w", nome: "Lia", ativo: false }] }));
    expect(opcoes("Responsável pela obra")).toEqual(["Sem responsável", "Ana", "Davi (inativo)"]);
    const local = [...document.body.querySelectorAll("select")].find((s) => [...s.options].some((o) => o.value === "u1"))!;
    expect([local.value, local.selectedOptions[0].text]).toEqual(["u1", "Filial Norte (inativo)"]);
  });
  it("etapa: quem executa e o tipo de OS inativos aparecem escolhidos só na etapa que os tem", async () => {
    const { ProjetoEtapas } = await import("@/components/projetos/projeto-etapas");
    const e = (x: object) => ({ id: "e1", ordem: 1, nome: "Tubulação", descricao: null, peso: 50, dataInicio: null, dataFim: null, tecnicoId: "t2", equipeId: null, tipoOsId: "o2", tecnicoNome: "Bruno", equipeNome: null, tipoOsNome: "Vistoria",
      quantidadePrevista: null, unidadeQuantidade: null, frequenciaOs: "UNICA", valor: null, avancoManual: null, avancoManualMotivo: null, avanco: 0, origemAvanco: "SEM_DADOS", execucao: { osTotal: 0, osConcluidas: 0, quantidadeExecutada: 0 }, ...x });
    const projeto = { id: "p1", ativo: true, situacao: "EM_EXECUCAO", etapas: [e({}), e({ id: "e2", ordem: 2, nome: "Elétrica", tecnicoId: null, tecnicoNome: null, tipoOsId: null, tipoOsNome: null })] } as any;
    const lista = { usuarios: [], equipes: [{ id: "q1", nome: "Sul", ativo: true }], tecnicos: [{ id: "t1", nome: "Rita", ativo: true }, { id: "t2", nome: "Bruno", ativo: false }], tiposOs: [{ id: "o1", nome: "Instalação", ativo: true }, { id: "o2", nome: "Vistoria", ativo: false }] };
    await montar(createElement(ProjetoEtapas, { projeto, opcoes: lista, podeEditar: true }));
    const selects = () => [...document.body.querySelectorAll("select")] as HTMLSelectElement[];
    await clicar(document.body.querySelector('[aria-label="Editar Tubulação"]'));
    expect(selects().map((s) => s.selectedOptions[0]?.text)).toEqual(expect.arrayContaining(["Bruno (inativo)", "Vistoria (inativo)"]));
    await clicar(botao("Cancelar"));
    await clicar(document.body.querySelector('[aria-label="Editar Elétrica"]'));
    expect(selects().flatMap((s) => [...s.options].map((o) => o.text)).filter((t) => t.includes("inativ"))).toEqual([]);
  });
});

describe("excluir o local", () => {
  const abrir = async (p: { aoExcluir?: () => void; aoInativar?: () => void }, permissoes?: Permissoes) => {
    const { ExcluirLocal } = await import("@/components/clientes/excluir-local");
    await montar(createElement(ExcluirLocal, { local: { id: "l1", nome: "Galpão" }, aoExcluir: p.aoExcluir ?? (() => {}), aoInativar: p.aoInativar }), permissoes);
  };
  it("sem uso: confirma, apaga de vez e sai da lista", async () => {
    respostas["GET /api/unidades/l1/excluir"] = { corpo: { podeExcluir: true, motivo: null, podeInativar: false } };
    respostas["POST /api/unidades/l1/excluir"] = { corpo: { ok: true } };
    const aoExcluir = vi.fn(); await abrir({ aoExcluir });
    await clicar(document.body.querySelector("[data-excluir-local]"));
    expect(texto()).toContain("“Galpão” não está em uso e sai de vez da lista.");
    expect(pedidos).not.toContain("POST /api/unidades/l1/excluir");
    await clicar([...document.body.querySelectorAll("button")].filter((b) => b.textContent?.trim() === "Excluir" && !b.hasAttribute("data-excluir-local")).pop());
    expect(pedidos).toContain("POST /api/unidades/l1/excluir");
    expect(aoExcluir).toHaveBeenCalledTimes(1);
  });
  it("em uso: diz onde e oferece Inativar", async () => {
    respostas["GET /api/unidades/l1/excluir"] = { corpo: { podeExcluir: false, motivo: "Em uso: 2 OS.", podeInativar: true } };
    respostas["GET /api/unidades/l1/impacto"] = { corpo: { bloqueio: null, avisos: [] } };
    respostas["DELETE /api/unidades/l1"] = { corpo: { ok: true } };
    const aoInativar = vi.fn(); await abrir({ aoInativar });
    await clicar(document.body.querySelector("[data-excluir-local]"));
    expect(texto()).toContain("Em uso: 2 OS. Para tirar o local das novas escolhas, inative.");
    await clicar(botao("Inativar"));
    expect(pedidos).toContain("DELETE /api/unidades/l1");
    expect(aoInativar).toHaveBeenCalledTimes(1);
  });
  it("com equipamento ativo no local, inativar também seria recusado: só o motivo, sem oferecer", async () => {
    respostas["GET /api/unidades/l1/excluir"] = { corpo: { podeExcluir: false, motivo: "Em uso: 1 equipamento.", podeInativar: true } };
    respostas["GET /api/unidades/l1/impacto"] = { corpo: { bloqueio: "Tem 1 equipamento ativo neste local.", avisos: [] } };
    await abrir({ aoInativar: () => {} });
    await clicar(document.body.querySelector("[data-excluir-local]"));
    expect(texto()).toContain("Tem 1 equipamento ativo neste local.");
    expect(botao("Inativar")).toBeUndefined();
  });
  it("sem a permissão de excluir clientes, o botão não aparece", async () => {
    await abrir({}, montarPermissoes({ clientes: ["visualizar", "editar"] }));
    expect(document.body.querySelector("[data-excluir-local]")).toBeNull();
  });
});

it("pedido de compra: o documento do fornecedor mostra a descrição gravada", async () => {
  const { PedidoCompraDocumento } = await import("@/components/compras/pedido-compra-documento");
  const pedido = { numero: "PC-1", emitidoEm: "2026-12-01T12:00:00Z", prazoNecessario: null, observacao: null, motivo: "Reposição", comprador: null, fornecedor: null, origem: { os: null, orcamento: null, obra: null },
    itens: [{ descricao: "Filtro G4", produtoNome: "Filtro G4 plissado", quantidade: 2, unidade: "un" }] } as any;
  await montar(createElement(PedidoCompraDocumento, { pedido, empresa: { nome: "Clima Total" } as any }));
  expect(texto()).toContain("Filtro G4");
  expect(texto()).not.toContain("plissado");
});
