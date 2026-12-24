// @vitest-environment happy-dom
/**
 * App do técnico (PR2) — a OS em ABAS, na tela, com o banco do aparelho e o motor reais:
 *  - Equipamentos · Materiais · Fotos · Extras, cada uma com o contador; uma aberta por vez (as outras ficam escondidas);
 *  - a aba aberta volta a mesma ao sair para o equipamento e voltar;
 *  - busca de equipamentos nas OS grandes (sem acento, por TAG/local), com "nenhum encontrado";
 *  - "Cadastrar novo" dentro do "Da lista";
 *  - "Usei o previsto": lança os materiais previstos que ainda não têm lançamento, num toque (sem sinal também);
 *  - antes do "Cheguei": sem abas (só a lista, para ler).
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { chaveDoMaterial } from "@/lib/tecnico/o-que-levar";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", () => ({ ScannerQR: () => null }));

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
const ok = (id: string, texto: string, ordem: number) => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null });
const ITENS = [ok("i1", "Limpeza dos filtros", 1)];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string, tag: string, local: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca", tag, numeroSerie: null, local, unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });
const LOCAIS = ["Recepção", "Consultório 1", "Consultório 2", "Sala de espera", "Copa", "Almoxarifado", "Diretoria"];
let n = 2; // quantos equipamentos a OS tem
let status = "EM_ANDAMENTO";
let previstos = [
  { chave: chaveDoMaterial("p1", "Filtro 30x60", "un"), descricao: "Filtro 30x60", unidade: "un", quantidade: 4 },
  { chave: chaveDoMaterial(null, "Fita isolante", "un"), descricao: "Fita isolante", unidade: "un", quantidade: 2 },
];
let materiais: unknown[] = [];
const retrato = (): RetratoAtividade => {
  const eqs = LOCAIS.slice(0, n).map((l, i) => equip(`eq${i + 1}`, `Split ${l}`, `EQ-${i + 1}`, l));
  return {
    cartao: {
      atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Preventiva", tipoOs: null, status, prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
      duracaoMin: 60, cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Preventiva", equipamentos: n, atendidos: 0, adicionais: 0,
      avisos: {}, materiais: previstos,
    },
    execucao: {
      atividade: { id: "aA", titulo: "Preventiva", status, tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [], avisos: {}, materiais, comentarios: [], fotosServico: [],
      equipamentos: eqs.map((e) => ({ vinculoId: `v-${e.id}`, feito: false, observacao: null, equipamento: e, itens: ITENS, respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false })),
      conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
    },
    equipamentosUnidade: [...eqs, equip("eqX", "Split Depósito", "EQ-X", "Depósito")].map((e) => ({ ...e, tipoEquipamentoId: "te1", qr: null })),
    checklistsPorTipo: { te1: ITENS },
    cadastro: { unidadeId: "un1", tipos: [{ valor: "AR_CONDICIONADO_SPLIT", nome: "Split Hi-Wall", tipoEquipamentoId: "te1" }], setores: [], ambientes: [] },
    avisoCliente: null, geradoEm: new Date().toISOString(),
  } as unknown as RetratoAtividade;
};
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
  n = 2; status = "EM_ANDAMENTO"; materiais = [];
  previstos = [
    { chave: chaveDoMaterial("p1", "Filtro 30x60", "un"), descricao: "Filtro 30x60", unidade: "un", quantidade: 4 },
    { chave: chaveDoMaterial(null, "Fita isolante", "un"), descricao: "Fita isolante", unidade: "un", quantidade: 2 },
  ];
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {});
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll<HTMLElement>(sel)];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
// app-06 (19/12): as opções de incluir equipamento ficam na folha do "+ Adicionar equipamento"
const opcaoAdicionar = async (sel: string) => { await clicar(document.querySelector("[data-adicionar-equipamento]")); await clicar(document.querySelector(`[data-folha-adicionar] ${sel}`)); };
const digitar = async (el: HTMLInputElement | null, v: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar(2);
};
const aba = (id: string) => $(`[data-abas-os] [data-aba="${id}"]`);
const painel = (id: string) => $(`[data-painel="${id}"]`)!;
const visivel = (id: string) => !painel(id).hidden;
const linhas = () => $$("[data-painel='equipamentos'] [data-equip-linha]").map((b) => b.dataset.equipLinha);

async function abrir(e?: string) {
  await banco.guardarRetrato(retrato(), Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: `${v.a}:${v.e ?? ""}`, atividadeId: v.a, equipamentoId: v.e }) : null; }
  window.history.replaceState(null, "", `/tecnico?ver=os&a=aA${e ? `&e=${e}` : ""}`);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => !!$("[data-vista]"), "tela carregada");
  await esperar();
}

describe("abas da OS", () => {
  it("Equipamentos · Materiais · Fotos · Extras, com contadores; abre em Equipamentos e só um painel aparece", async () => {
    materiais = [{ id: "m1", clientId: "m1", produtoId: "p9", descricao: "Gás", unidade: "kg", quantidade: 1, equipamentoId: null, meu: true, criadoPor: null }];
    await abrir();
    expect($$("[data-abas-os] [role=tab]").map((t) => t.dataset.aba)).toEqual(["equipamentos", "materiais", "fotos", "extras"]);
    expect($$("[data-contador-aba]").map((c) => texto(c))).toEqual(["2", "1", "0", "0"]) // direção A: o "N de M" fica na barra do cartão do topo;
    // QA-15: a aba conta só as fotos gerais da OS (as do equipamento ficam no equipamento) e diz isso no nome
    expect(texto(aba("fotos")).replace(/\s*\d+$/, "")).toBe("Fotos gerais");
    expect(aba("equipamentos")!.getAttribute("aria-selected")).toBe("true");
    expect(["equipamentos", "materiais", "fotos", "extras"].filter(visivel)).toEqual(["equipamentos"]);
    for (const t of $$("[data-abas-os] [role=tab]")) expect(t.className).toContain("touch-target");

    await clicar(aba("materiais"));
    expect(aba("materiais")!.getAttribute("aria-selected")).toBe("true");
    expect(["equipamentos", "materiais", "fotos", "extras"].filter(visivel)).toEqual(["materiais"]);
    expect($("[data-painel='materiais'] [data-novo-material]")).toBeTruthy();
    await clicar(aba("extras"));
    expect($("[data-painel='extras'] [data-novo-adicional]")).toBeTruthy();
    expect(visivel("extras")).toBe(true);
  });

  it("T1 (leva de campo): 'Adicionar material' é botão secundário comum — sem borda tracejada, borda fina, texto escuro e o ícone na cor primária", async () => {
    await abrir();
    await clicar(aba("materiais"));
    const b = $("[data-painel='materiais'] [data-novo-material]")!;
    expect(b.className).not.toMatch(/\bborder-dashed\b|\bborder-2\b/);
    expect(b.className).toMatch(/\brounded-card\b.*\bborder\b.*\bborder-surface-border\b.*\bbg-white\b.*\btext-ink\b/);
    expect(b.className).toContain("active:bg-surface-alt");
    expect(b.className).toContain("touch-target");
    const icone = b.querySelector("svg")!;
    expect(icone.getAttribute("class")).toContain("text-primary-700");
    expect(icone.getAttribute("aria-hidden")).toBe("true");
    expect(texto(b)).toBe("Adicionar material");
  });

  it("a aba aberta volta a mesma depois de entrar num equipamento e voltar", async () => {
    await abrir();
    await clicar(aba("fotos"));
    await clicar($("[data-painel='equipamentos'] [data-equip-linha='eq1']"));
    await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "equipamento", "abriu o equipamento");
    act(() => root!.unmount()); document.body.innerHTML = ""; root = null;
    await abrir();
    expect(aba("fotos")!.getAttribute("aria-selected")).toBe("true");
    expect(visivel("fotos")).toBe(true);
  });

  it("antes do 'Cheguei': sem abas, só a lista para ler", async () => {
    status = "AGENDADA";
    await abrir();
    expect($("[data-vista]")!.getAttribute("data-vista")).toBe("os-antes-de-chegar");
    expect($("[data-abas-os]")).toBeNull();
    expect($$("[data-equip-previa]").length).toBe(2);
    expect($("[data-novo-material]")).toBeNull();
  });
});

describe("busca de equipamentos (OS grandes)", () => {
  it("até 5 equipamentos: sem busca", async () => {
    n = 5;
    await abrir();
    expect($("[data-busca-equipamentos]")).toBeNull();
  });

  it("6 ou mais: busca sem acento, por TAG ou local; nada encontrado diz isso; limpar volta tudo", async () => {
    n = 7;
    await abrir();
    const campo = $<HTMLInputElement>("[data-busca-equipamentos] input")!;
    expect(campo.getAttribute("aria-label")).toBe("Pesquisar equipamento");
    await digitar(campo, "consultorio");
    expect(linhas()).toEqual(["eq2", "eq3"]);
    await digitar(campo, "eq-7");
    expect(linhas()).toEqual(["eq7"]);
    await digitar(campo, "telhado");
    expect(linhas()).toEqual([]);
    expect(texto($("[data-busca-vazia]"))).toBe("Nenhum resultado para “telhado”.Limpar pesquisa");
    await clicar($("[data-limpar-busca]"));
    expect(linhas().length).toBe(7);
    // o contador da aba é sempre do total, não do filtrado
    expect(texto($("[data-contador-aba='equipamentos']"))).toBe("7");
  });
});

describe("QR / Da lista / Cadastrar", () => {
  it("app-06: na OS só '+ Adicionar equipamento'; o 'Cadastrar equipamento novo' também fica no pé da lista do local", async () => {
    await abrir();
    const painelEq = painel("equipamentos");
    expect(texto(painelEq)).toContain("Adicionar equipamento");
    expect(texto(painelEq)).not.toContain("Da lista");
    expect($("[data-cadastrar-equipamento]")).toBeNull();
    await opcaoAdicionar("[data-abrir-lista-unidade]");
    // Item 17: o mesmo cartão da lista da OS — a SALA no título e a linha curta embaixo (sem QR, a TAG)
    expect(texto($('[data-lista-unidade] [data-item-unidade="eqX"] [data-sala-equip]'))).toBe("Depósito");
    expect(texto($('[data-lista-unidade] [data-item-unidade="eqX"] [data-ident-equip]'))).toContain("TAG EQ-X");
    expect(texto($("[data-lista-unidade] [data-cadastrar-equipamento]"))).toBe("Cadastrar equipamento novo");
  });
});

describe("'Usei o previsto' (materiais)", () => {
  it("lança num toque os previstos sem lançamento (com confirmação que mostra a lista), sem sinal também", async () => {
    const confirmar = vi.spyOn(await import("@/components/ui/avisos"), "confirmar").mockResolvedValue(true);
    await abrir();
    await clicar(aba("materiais"));
    const b = $("[data-usei-previsto]")!;
    expect(texto(b)).toBe("Usei o previsto (2)");
    expect(b.className).toContain("touch-target");
    await clicar(b);
    expect(confirmar).toHaveBeenCalledTimes(1);
    expect((confirmar.mock.calls[0][0] as any).mensagem).toBe("Filtro 30x60 · 4 un\nFita isolante · 2 un");
    const ops = (await banco.fila()).filter((o: any) => o.tipo === "material").map((o: any) => ({ produtoId: o.dados.produtoId, descricao: o.dados.descricao, quantidade: o.dados.quantidade, unidade: o.dados.unidade, equipamentoId: o.dados.equipamentoId }));
    expect(ops).toEqual([
      { produtoId: "p1", descricao: "Filtro 30x60", quantidade: 4, unidade: "un", equipamentoId: null },
      { produtoId: null, descricao: "Fita isolante", quantidade: 2, unidade: "un", equipamentoId: null },
    ]);
    // lançados (no aparelho): aparecem na lista, o contador sobe e o botão some
    await esperarAte(() => $$("[data-painel='materiais'] [data-material]").length === 2, "materiais na lista");
    expect(texto($("[data-contador-aba='materiais']"))).toBe("2");
    expect($("[data-usei-previsto]")).toBeNull();
  });

  it("cancelar a confirmação não lança nada; o que já foi lançado fica de fora", async () => {
    vi.spyOn(await import("@/components/ui/avisos"), "confirmar").mockResolvedValue(false);
    materiais = [{ id: "m1", clientId: "m1", produtoId: "p1", descricao: "Filtro de ar", unidade: "un", quantidade: 2, equipamentoId: null, meu: true, criadoPor: null }];
    await abrir();
    await clicar(aba("materiais"));
    expect(texto($("[data-usei-previsto]"))).toBe("Usei o previsto (1)");
    await clicar($("[data-usei-previsto]"));
    expect((await banco.fila()).filter((o: any) => o.tipo === "material")).toEqual([]);
  });

  it("sem previstos (opção da empresa desligada): sem o botão", async () => {
    previstos = [];
    await abrir();
    expect($("[data-usei-previsto]")).toBeNull();
  });
});

/* PR C (docs/padrao-visual-app-tecnico.md): a lista de equipamentos em linhas, com a barra do estado */
describe("lista de equipamentos: um cartão por equipamento, por bloco, com o chip do estado", () => {
  it("item 17: cartões separados (8 px), o grupo com o cabeçalho e o progresso; a sala no título, a linha curta embaixo e o chip à direita", async () => {
    n = 3;
    await abrir();
    // sem bloco cadastrado: um grupo só, "Sem bloco", com o progresso do bloco (a mesma conta do contador da aba)
    const grupos = $$("[data-painel='equipamentos'] [data-grupo-bloco]");
    expect(grupos).toHaveLength(1);
    expect(texto(grupos[0].querySelector("[data-rotulo-bloco]"))).toBe("Sem setor · 0 de 3"); // g2-12
    expect(grupos[0].querySelector("[data-rotulo-bloco]")!.className).toMatch(/\bsticky\b/);
    const lista = grupos[0].querySelector("[data-lista-equipamentos]")!;
    expect(lista.tagName).toBe("UL");
    expect(lista.className).toContain("space-y-2"); // 8 px entre os cartões
    const cartoes = [...lista.querySelectorAll("[data-equip-linha]")] as HTMLElement[];
    expect(cartoes).toHaveLength(3);
    for (const c of cartoes) {
      expect(c.className).toMatch(/rounded-card/);
      expect(c.className).toContain("border");
      expect(c.className).toContain("touch-target");
      expect(c.dataset.tom).toBe("a-fazer");
      expect(c.querySelector("[data-barra-status]")).toBeNull(); // o chip diz o estado (a barra à esquerda saiu)
      const chip = c.querySelector("[data-chip-estado]")!;
      expect(chip.getAttribute("data-chip-estado")).toBe("a-fazer");
      expect(texto(chip)).toBe("A fazer");
      expect(chip.querySelector("svg")).toBeNull(); // o ✓ é só do Feito
    }
    // na ordem do relatório (pela sala, ordem natural) — Consultório 1, Consultório 2, Recepção
    expect(cartoes.map((c) => c.getAttribute("data-equip-linha"))).toEqual(["eq2", "eq3", "eq1"]);
    const l1 = cartoes[2];
    // a sala é o título; embaixo, em letra menor, o tipo curto e a TAG (o nome "Split Recepção" não diz nada a mais)
    expect(texto(l1.querySelector("[data-sala-equip]"))).toBe("Recepção");
    expect(l1.querySelector("[data-sala-equip]")!.className).toContain("font-bold");
    expect(l1.querySelector("[data-ident-equip]")!.className).toContain("text-sm");
    expect(texto(l1.querySelector("[data-ident-equip]"))).toBe("Split · TAG EQ-1");
    expect(texto(l1.querySelector("[data-tipo-equip]"))).toBe("Split");
    expect(texto(l1.querySelector("[data-ident-equip]"))).not.toMatch(/[—–]|…|\(/);
  });

  it("os estados e o tom de cada um: completo (verde), com pendência (A18: escuro, 'Faltam 2' — o âmbar é do prazo), não atendido (apagado)", async () => {
    n = 3;
    const { situacao } = await import("@/components/tecnico/execucao");
    const base = retrato().execucao.equipamentos[0];
    // T1 (10): "Concluído" (antes "Completo")
    expect(situacao({ ...base, feito: true, completo: true })).toMatchObject({ chave: "completo", rotulo: "Concluído", tom: "concluida" });
    expect(situacao({ ...base, feito: true, completo: false, faltas: { ...vazio, semResposta: ["a"], semFoto: ["b"] } })).toMatchObject({ chave: "pendente", rotulo: "Faltam 2", tom: "pendente" });
    expect(situacao({ ...base, feito: true, completo: false, faltas: { ...vazio, semFoto: ["b"] } })).toMatchObject({ rotulo: "Falta 1", tom: "pendente" });
    expect(situacao({ ...base, feito: false, observacao: "Cliente sem a chave da casa de máquinas" })).toMatchObject({ chave: "nao-atendido", rotulo: "Não atendido", tom: "cancelada" });
    expect(situacao(base)).toMatchObject({ chave: "nao-iniciado", rotulo: "A fazer", tom: "a-fazer" });
  });

  it("app-06: um botão só '+ Adicionar equipamento', largura toda, com alvo de 44 px", async () => {
    await abrir();
    const barra = $("[data-painel='equipamentos'] [data-incluir-equipamento]")!;
    expect([...barra.children].map((b) => texto(b))).toEqual(["Adicionar equipamento"]);
    expect(barra.children[0].className).toContain("w-full");
    expect(barra.children[0].className).toContain("touch-target");
  });
});
