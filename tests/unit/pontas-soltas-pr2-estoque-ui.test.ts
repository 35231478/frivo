// @vitest-environment happy-dom
/**
 * Auditoria 05/12, PR 2 (estoque, compras e equipes) — as telas num DOM de verdade, API simulada, dados fictícios:
 *  - E3: "Solicitar compra de material" (OS, orçamento, obra) só com a porta do POST /api/pedidos-compra
 *    (Compras › gerenciar ou editar a origem); falha ao listar os pedidos é erro com "Tentar de novo", não "Nenhum";
 *  - E5: no veículo, o nome do responsável e da equipe só vira link do cadastro com Equipes › gerenciar;
 *  - E6: separar / devolver material — o número da OS só é link com Ordens › visualizar;
 *  - E8: editar uma manutenção do veículo (PUT), e fechar a edição não deixa os dados para o próximo registro.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { resumoSeparacao } from "@/lib/estoque/separacao";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toast: (() => {}) as any }));
vi.mock("@/components/ui/avisos", async (original) => {
  const { vi: v } = await import("vitest");
  avisos.toast = v.fn();
  return { ...(await original<object>()), toast: (...a: unknown[]) => avisos.toast(...a), confirmar: v.fn(async () => true) };
});

let root: Root | null = null;
let caixa: HTMLDivElement | undefined;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  for (const m of [
    () => import("@/components/providers/permissoes-provider"), () => import("@/components/compras/compras-secao"),
    () => import("@/components/forms/veiculo-form"), () => import("@/components/estoque/separacao-os"), () => import("@/components/estoque/devolucao-os"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0; respostas = {}; avisos.toast.mockClear?.();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = typeof init.body === "string" && init.body ? JSON.parse(init.body) : null;
    chamadas.push({ url, metodo, corpo });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root!.unmount()); root = null; caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (t: string) => [...document.querySelectorAll("button")].filter((b) => txt(b) === t).at(-1) ?? null;
async function digitar(el: HTMLInputElement | null, valor: string) {
  expect(el, "campo").toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function montar(el: ReactElement, permissoes: Permissoes) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  if (root) { act(() => root!.unmount()); caixa?.remove(); }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}

/* ───────── E3 ───────── */
describe("E3 — Compras dentro da OS / orçamento / obra", () => {
  const PEDIDO = { id: "pc1", numero: "PCI-2026-0007", status: "SOLICITADO", prazoNecessario: null, itens: [{ id: "i1", descricao: "Filtro secador", quantidade: "2", unidade: "un" }] };
  const secao = async (props: Record<string, string>, permissoes: Permissoes) => {
    const { ComprasSecao } = await import("@/components/compras/compras-secao");
    await montar(createElement(ComprasSecao, props), permissoes);
  };

  it("o botão segue a porta do POST: quem só visualiza não vê; editar a origem ou Compras › gerenciar vê", async () => {
    respostas["GET /api/pedidos-compra?ordemServicoId=os1"] = { status: 200, corpo: [] };
    await secao({ ordemServicoId: "os1" }, montarPermissoes({ ordens: ["visualizar"], compras: ["visualizar"] }));
    expect($("[data-solicitar-compra]")).toBeNull();
    expect(txt(caixa)).toContain("Nenhum pedido de compra.");

    await secao({ ordemServicoId: "os1" }, montarPermissoes({ ordens: ["visualizar", "editar"] }));
    expect($("[data-solicitar-compra]")).toBeTruthy();

    await secao({ ordemServicoId: "os1" }, montarPermissoes({ ordens: ["visualizar"], compras: ["visualizar", "gerenciar"] }));
    expect($("[data-solicitar-compra]")).toBeTruthy();

    // Editar a OS não abre pedido de orçamento (a porta é a da origem)
    respostas["GET /api/pedidos-compra?orcamentoId=o1"] = { status: 200, corpo: [] };
    await secao({ orcamentoId: "o1" }, montarPermissoes({ ordens: ["visualizar", "editar"], orcamentos: ["visualizar"] }));
    expect($("[data-solicitar-compra]")).toBeNull();
    await secao({ orcamentoId: "o1" }, montarPermissoes({ orcamentos: ["visualizar", "editar"] }));
    expect($("[data-solicitar-compra]")).toBeTruthy();

    respostas["GET /api/pedidos-compra?projetoId=pj1"] = { status: 200, corpo: [] };
    await secao({ projetoId: "pj1" }, montarPermissoes({ projetos: ["visualizar"] }));
    expect($("[data-solicitar-compra]")).toBeNull();
    await secao({ projetoId: "pj1" }, montarPermissoes({ projetos: ["visualizar", "editar"] }));
    expect($("[data-solicitar-compra]")).toBeTruthy();
  });

  it("falha ao listar é erro com 'Tentar de novo' (não 'Nenhum pedido'); tentar de novo carrega a lista", async () => {
    respostas["GET /api/pedidos-compra?ordemServicoId=os1"] = { status: 500, corpo: { erro: "Falha no servidor" } };
    await secao({ ordemServicoId: "os1" }, montarPermissoes({ ordens: ["visualizar"] }));
    expect(txt($("[data-erro-pedidos]"))).toContain("Falha no servidor");
    expect(txt(caixa)).not.toContain("Nenhum pedido de compra");

    respostas["GET /api/pedidos-compra?ordemServicoId=os1"] = { status: 200, corpo: [PEDIDO] };
    await clicar(botao("Tentar de novo"));
    expect($("[data-erro-pedidos]")).toBeNull();
    expect($('[data-abrir-pedido="pc1"]')).toBeTruthy();
  });

  it("sem rede também é erro, com a mensagem da casa", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await secao({ ordemServicoId: "os1" }, montarPermissoes({ ordens: ["visualizar"] }));
    expect(txt($("[data-erro-pedidos]"))).toContain("Não foi possível carregar os pedidos de compra.");
  });
});

/* ───────── E5 e E8 (veículo) ───────── */
const VEICULO = {
  id: "v1", placa: "RTA4F21", marca: "Fiat", modelo: "Strada", tipo: "CARRO", status: "ATIVO", responsavelId: "t1", equipeId: "eq1",
  fotos: [], fotosRotulos: [], documentos: [], checklists: [],
  manutencoes: [
    { id: "m1", tipo: "PREVENTIVA", descricao: "Troca de óleo", quilometragem: 45000, custo: "250", dataRealizacao: "2026-11-18T12:00:00.000Z", proximaData: null, proximaKm: null },
    { id: "m2", tipo: "CORRETIVA", descricao: "Pastilhas de freio", quilometragem: null, custo: null, dataRealizacao: "2026-10-02T12:00:00.000Z", proximaData: null, proximaKm: null },
  ],
};
async function abrirVeiculo(permissoes: Permissoes) {
  respostas["GET /api/tecnicos?manter=t1"] = { status: 200, corpo: [{ id: "t1", nome: "Carlos Dias" }] };
  // anotação do Edione (PR 6): a equipe do veículo é a do motorista (t1 é membro da Equipe Norte)
  respostas["GET /api/equipes?resumo=1"] = { status: 200, corpo: [{ id: "eq1", nome: "Equipe Norte", liderId: null, membroIds: ["t1"] }] };
  const { VeiculoForm } = await import("@/components/forms/veiculo-form");
  await montar(createElement(VeiculoForm, { initialData: VEICULO, abaInicial: "manutencoes" }), permissoes);
}

describe("E5 — veículo: link do cadastro do responsável e da equipe só com a permissão", () => {
  it("só Veículos: os nomes não viram link; com Equipes › gerenciar, viram", async () => {
    await abrirVeiculo(montarPermissoes({ veiculos: ["visualizar", "gerenciar"] }));
    expect($$("[data-link-cadastro]")).toHaveLength(0);

    await abrirVeiculo(montarPermissoes({ veiculos: ["visualizar", "gerenciar"], equipes: ["visualizar", "gerenciar"] }));
    expect($$('[data-link-cadastro="colaborador"]').map((a) => a.getAttribute("href"))).toContain("/colaboradores/t1/editar");
    expect($$('[data-link-cadastro="equipe"]').map((a) => a.getAttribute("href"))).toContain("/equipes/eq1/editar");
  });
});

describe("E8 — veículo: editar uma manutenção", () => {
  const descricao = () => $<HTMLInputElement>('input[placeholder="Ex: Troca de óleo e filtros"]');

  it("Editar abre o formulário com os dados; Salvar manda PUT e troca a linha na lista", async () => {
    await abrirVeiculo(montarPermissoes({ veiculos: ["visualizar", "gerenciar"] }));
    await clicar($('[data-editar-manutencao="m1"]'));
    expect(txt(caixa)).toContain("Editar manutenção");
    expect(descricao()!.value).toBe("Troca de óleo");
    expect(txt($("[data-registrar-manutencao]"))).toBe("Salvar");

    await digitar(descricao(), "Troca de óleo e filtro");
    respostas["PUT /api/veiculos/v1/manutencoes?manutencaoId=m1"] = { status: 200, corpo: { ...VEICULO.manutencoes[0], descricao: "Troca de óleo e filtro" } };
    await clicar($("[data-registrar-manutencao]"));
    const put = chamadas.find((c) => c.metodo === "PUT")!;
    expect(put.url).toBe("/api/veiculos/v1/manutencoes?manutencaoId=m1");
    expect(put.corpo).toMatchObject({ tipo: "PREVENTIVA", descricao: "Troca de óleo e filtro", quilometragem: "45000", custo: "250", dataRealizacao: "2026-11-18", proximaData: null, proximaKm: null });
    expect(txt(caixa)).toContain("Troca de óleo e filtro");
    expect(txt(caixa)).toContain("Pastilhas de freio");
    expect(avisos.toast).toHaveBeenCalledWith("Manutenção salva.");
    // Salvo: o formulário fecha e "Registrar manutenção" volta vazio
    expect(descricao()).toBeNull();
    await clicar($("[data-nova-manutencao]"));
    expect(descricao()!.value).toBe("");
    expect(txt($("[data-registrar-manutencao]"))).toBe("Registrar");
  });

  it("recusado: a mensagem da API aparece e o formulário fica aberto com o que foi digitado", async () => {
    await abrirVeiculo(montarPermissoes({ veiculos: ["visualizar", "gerenciar"] }));
    await clicar($('[data-editar-manutencao="m2"]'));
    respostas["PUT /api/veiculos/v1/manutencoes?manutencaoId=m2"] = { status: 403, corpo: { erro: "Sem permissão para esta ação" } };
    await clicar($("[data-registrar-manutencao]"));
    expect(avisos.toast).toHaveBeenCalledWith("Sem permissão para esta ação", "erro");
    expect(descricao()!.value).toBe("Pastilhas de freio");
  });

  it("Cancelar a edição não deixa os dados para o próximo registro (que segue com POST)", async () => {
    await abrirVeiculo(montarPermissoes({ veiculos: ["visualizar", "gerenciar"] }));
    await clicar($('[data-editar-manutencao="m1"]'));
    // O "Cancelar" do formulário da manutenção (o do rodapé é o do veículo)
    await clicar($("[data-registrar-manutencao]")!.previousElementSibling);
    await clicar($("[data-nova-manutencao]"));
    expect(descricao()!.value).toBe("");
    expect(txt(caixa)).toContain("Registrar manutenção");
  });

  it("só leitura: sem botão de editar", async () => {
    const { VeiculoForm } = await import("@/components/forms/veiculo-form");
    await montar(createElement(VeiculoForm, { initialData: VEICULO, abaInicial: "manutencoes", somenteLeitura: true }), montarPermissoes({ veiculos: ["visualizar"] }));
    expect($$("[data-editar-manutencao]")).toHaveLength(0);
  });
});

/* ───────── Caçada, 40ª volta: salvar no painel ───────── */
describe("veículo no painel sobre a lista: salvar fecha sem perguntar \"Descartar edições?\"", () => {
  const abrir = async () => {
    const [{ VeiculoForm }, { PainelSobreLista }, { ProtegerSaida }] = await Promise.all([
      import("@/components/forms/veiculo-form"), import("@/components/listagem/painel-sobre-lista"), import("@/components/ui/proteger-saida"),
    ]);
    await montar(createElement(PainelSobreLista, { titulo: "Veículo", rotaLista: "/veiculos" } as any,
      createElement(ProtegerSaida, null as any, createElement(VeiculoForm, { initialData: VEICULO }))), montarPermissoes({ veiculos: ["visualizar", "gerenciar"] }));
    const placa = $$("input").find((i) => (i as HTMLInputElement).value === "Strada") as HTMLInputElement;
    await digitar(placa, "Strada Volcano");
    const { confirmar } = await import("@/components/ui/avisos");
    (confirmar as any).mockClear();
    return confirmar as any;
  };
  it("gravou: não pergunta", async () => {
    const confirmar = await abrir();
    await clicar(botao("Salvar alterações"));
    expect(chamadas.find((c) => c.metodo === "PUT")?.corpo.modelo).toBe("Strada Volcano");
    expect(avisos.toast).toHaveBeenCalledWith("Veículo salvo.");
    expect(confirmar).not.toHaveBeenCalled();
  });
  it("não gravou: diz o que corrigir, e o Cancelar continua perguntando", async () => {
    respostas["PUT /api/veiculos/v1"] = { status: 400, corpo: { erro: "Dados inválidos. Confira os campos e tente de novo.", campos: { ano: "Ano de fabricação: informe os quatro números, como 2022." } } };
    const confirmar = await abrir();
    await clicar(botao("Salvar alterações"));
    expect(txt(caixa)).toContain("Ano de fabricação: informe os quatro números, como 2022.");
    await clicar(botao("Cancelar"));
    expect(confirmar).toHaveBeenCalledTimes(1);
  });
});

/* ───────── E6 ───────── */
describe("E6 — separar / devolver: número da OS só é link com Ordens › visualizar", () => {
  const OS = { id: "os1", numero: "OS-2026-9264", chamadoNumero: null, status: "CONCLUIDA", descricao: "Instalação de split", previsaoConclusao: null, cliente: "Hospital", unidade: null };
  const MAT = [{
    id: "mTubo", produtoId: "tubo", descricao: "Tubo de cobre 1/4", unidade: "m", quantidade: 5, quantidadeSeparada: 5, quantidadeConsumida: 3, quantidadeDevolvida: 0,
    consumoInformado: true, estadoSeparacao: "CONSUMIDO", osItemId: "i1", item: "Instalação split", kitNome: null, comportamento: "INCLUSO_NO_SERVICO", falta: 0,
    situacao: "consumido", separadoEm: "2026-11-07T12:00:00.000Z", separadoPor: "Zé", consumidoEm: "2026-11-07T15:00:00.000Z", consumidoPor: "Carlos",
    pendenteDevolucao: 2, aDevolver: 2, devolvidoEm: null, devolvidoPor: null, saldo: 10, situacaoSaldo: "ok",
  }];
  const inicial = { os: OS, materiais: MAT, resumo: resumoSeparacao(MAT as any) } as any;

  for (const [nome, carregar] of [
    ["separação", async () => (await import("@/components/estoque/separacao-os")).SeparacaoOs],
    ["devolução", async () => (await import("@/components/estoque/devolucao-os")).DevolucaoOs],
  ] as const) {
    it(`${nome}: almoxarife (só Estoque) vê o número como texto; com Ordens › visualizar, link para a OS`, async () => {
      const Tela = await carregar();
      await montar(createElement(Tela as any, { inicial }), montarPermissoes({ estoque: ["visualizar", "separar"] }));
      expect($("[data-link-os]")).toBeNull();
      expect(txt($("[data-os-sem-link]"))).toBe("OS-2026-9264");

      await montar(createElement(Tela as any, { inicial }), montarPermissoes({ estoque: ["visualizar", "separar"], ordens: ["visualizar"] }));
      expect($("[data-os-sem-link]")).toBeNull();
      expect($("[data-link-os]")!.getAttribute("href")).toBe("/ordens/os1?aba=materiais");
    });
  }
});
