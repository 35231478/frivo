// @vitest-environment happy-dom
/**
 * Leva campo (T4, item 16) — MATERIAL PADRÃO no "Concluir atividade", com o banco do aparelho e o motor reais (sem
 * sinal): sem material lançado, a lista pronta (material padrão × equipamentos concluídos, pela capacidade); ajustar a
 * quantidade e tirar uma linha; "Lançar material" vira o lançamento de material de sempre (um por produto e
 * equipamento); com material já lançado, nada de lista; ignorar e concluir = só a conclusão (o servidor sugere ao
 * escritório). E as regras puras e o cadastro do escritório (faixa de capacidade).
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import {
  MSG_FAIXA_INVALIDA, cabeNaFaixa, detalheMaterialSugerido, sugerirAoConcluir, sugestaoDeMaterial, textoDaFaixa, type MaterialPadraoRetrato,
} from "@/lib/tecnico/material-padrao";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
const MP: MaterialPadraoRetrato = {
  regras: [
    { servicoId: "s1", produtoId: "pFita", nome: "Fita PVC", unidade: "un", quantidade: 1, capacidadeMin: null, capacidadeMax: null },
    { servicoId: "s1", produtoId: "pGas", nome: "Gás R410A", unidade: "kg", quantidade: 0.5, capacidadeMin: 9000, capacidadeMax: 12000 },
    { servicoId: "s1", produtoId: "pGas", nome: "Gás R410A", unidade: "kg", quantidade: 1.2, capacidadeMin: 18000, capacidadeMax: 30000 },
  ],
  capacidades: { eq9: 9000, eq24: 24000 },
};
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string, feito = true) => ({
  vinculoId: `v-${id}`, feito, observacao: null, itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: feito,
  equipamento: { id, titulo, descricao: "Split", fabricante: "LG", tag: null, numeroSerie: null, local: null, unidade: "Matriz", ativo: true, tipo: null, garantiaAte: null },
});
const retrato = (o: { materiais?: unknown[]; mp?: MaterialPadraoRetrato | null } = {}): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
    duracaoMin: 60, iniciadaEm: "2026-11-12T13:00:00.000Z", cliente: "Mercado", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Preventiva", equipamentos: 3, atendidos: 2, adicionais: 0, avisos: {},
  },
  execucao: {
    atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
    bloqueada: false, adicionais: [], avisos: {}, materiais: o.materiais ?? [], comentarios: [],
    // o terceiro não foi atendido: fica fora da lista
    equipamentos: [equip("eq9", "Split Sala 1"), equip("eq24", "Split Salão"), equip("eqX", "Split Copa", false)],
    dispensaEquipamento: { motivo: "TIPO", texto: "Não exige." },
    conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 2, naoAtendidos: 0, mensagem: null, dispensa: null },
  },
  equipamentosUnidade: [], checklistsPorTipo: {}, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
  ...(o.mp === null ? {} : { materialPadrao: o.mp ?? MP }),
} as unknown as RetratoAtividade);
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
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
async function digitar(el: HTMLInputElement | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { el!.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar(2);
}
const fila = async () => (await banco.fila()).map((o) => ({ tipo: o.tipo, dados: (o as any).dados }));

async function abrir(r: RetratoAtividade) {
  await banco.guardarRetrato(r, Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a }) : null; }
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "os", "OS aberta");
  await esperar();
}
// Com um equipamento ainda a fazer, o botão principal é o "próximo": o concluir fica no menu ⋯
const abrirConcluir = async () => {
  if (!$("[data-acao-principal='concluir']") && !$("[data-concluir-atividade]")) await clicar($("[data-mais-acoes]"));
  await clicar($("[data-acao-principal='concluir']") ?? $("[data-concluir-atividade]"));
};
const linhasNaTela = () => $$("[data-linha-material-padrao]").map((l) => `${texto(l.querySelector("[data-nome-material-padrao]"))}=${(l.querySelector("input") as HTMLInputElement).value}`);

describe("Concluir atividade: material padrão", () => {
  it("sem material lançado: a lista pronta por equipamento concluído, pela capacidade (o não atendido fica fora)", async () => {
    await abrir(retrato());
    await abrirConcluir();
    expect($$("[data-material-padrao-equip]").map((g) => g.getAttribute("data-material-padrao-equip"))).toEqual(["eq9", "eq24"]);
    expect(texto($("[data-material-padrao-equip='eq9'] p"))).toBe("Split Sala 1");
    expect(linhasNaTela()).toEqual(["Fita PVC=1", "Gás R410A=0,5", "Fita PVC=1", "Gás R410A=1,2"]);
    // A17: o material padrão virou o passo "Materiais" (a lista é o previsto; o botão confirma o previsto)
    expect(texto($("[data-lancar-material-padrao]"))).toBe("Confirmar o previsto (4)");
    expect($("[data-passo-materiais]")!.getAttribute("data-passo-materiais")).toBe("a-confirmar");
    // Padrão visual do app: rótulo, sem parágrafo de instrução ("Sem lançar, vai ao escritório…")
    expect(texto($("[data-passo-materiais] h3"))).toBe("Materiais");
    expect($$("[data-passo-materiais] p").filter((p) => !p.closest("[data-material-padrao-equip]")).map((p) => texto(p))).toEqual([]);
    expect(texto($("[data-passo-materiais]"))).not.toMatch(/escritório|estoque|Sem lançar/);
    // A folha do Concluir: o cabeçalho fica fora da rolagem (o título nunca é cortado em cima); só o meio rola, e o que
    // vai à vista para acima do rodapé preso
    const corpo = $("[data-painel-modal] [data-corpo-janela]")!;
    expect(corpo.className).toMatch(/\boverflow-y-auto\b/);
    expect(corpo.className).toMatch(/\bscroll-pb-24\b/);
    expect(corpo.contains($("[data-cabecalho-janela]"))).toBe(false);
    expect(corpo.contains($("[data-material-padrao]"))).toBe(true);
  });

  it("ajusta (quantidade e tira uma linha) e lança com um toque: o lançamento de material de sempre; a lista some; depois conclui", async () => {
    await abrir(retrato());
    await abrirConcluir();
    await digitar($$("[data-qtd-material-padrao]")[3] as HTMLInputElement, "1,5");
    await clicar($$("[data-tirar-material-padrao]")[2]); // a fita do Split Salão
    expect(linhasNaTela()).toEqual(["Fita PVC=1", "Gás R410A=0,5", "Gás R410A=1,5"]);
    await clicar($("[data-lancar-material-padrao]"));
    const f = await fila();
    expect(f.map((o) => o.tipo)).toEqual(["material", "material", "material"]);
    expect(f.map((o) => ({ p: o.dados.produtoId, e: o.dados.equipamentoId, q: o.dados.quantidade, u: o.dados.unidade }))).toEqual([
      { p: "pFita", e: "eq9", q: 1, u: "un" }, { p: "pGas", e: "eq9", q: 0.5, u: "kg" }, { p: "pGas", e: "eq24", q: 1.5, u: "kg" },
    ]);
    expect(new Set(f.map((o) => o.dados.clientId)).size).toBe(3);
    await esperarAte(() => !$("[data-material-padrao]"), "a lista some com o material lançado");
    expect($("[data-passo-materiais]")!.getAttribute("data-passo-materiais")).toBe("confirmado");
    expect($$("[data-material-lancado]")).toHaveLength(3);
    await clicar($("[data-confirmar-conclusao]"));
    expect((await fila()).map((o) => o.tipo)).toEqual(["material", "material", "material", "concluir"]);
  });

  it("quantidade inválida trava o lançamento (diz o que falta)", async () => {
    await abrir(retrato());
    await abrirConcluir();
    await digitar($$("[data-qtd-material-padrao]")[0] as HTMLInputElement, "0");
    expect(($("[data-lancar-material-padrao]") as HTMLButtonElement).disabled).toBe(true);
    expect($("[data-qtd-material-padrao-invalida]")).toBeTruthy();
  });

  it("ignorar e concluir: só a conclusão (nada lançado calado)", async () => {
    await abrir(retrato());
    await abrirConcluir();
    await clicar($("[data-confirmar-conclusao]"));
    expect((await fila()).map((o) => o.tipo)).toEqual(["concluir"]);
  });

  it("com material já lançado na atividade, ou sem material padrão nos serviços da OS: nada de lista", async () => {
    const lancado = { id: "m1", clientId: "c1", produtoId: "pFita", descricao: "Fita PVC", unidade: "un", quantidade: 1, equipamentoId: "eq9", meu: true, criadoPor: "Técnico" };
    await abrir(retrato({ materiais: [lancado] }));
    await abrirConcluir();
    expect($("[data-confirmar-conclusao]")).toBeTruthy();
    expect($("[data-material-padrao]")).toBeNull();
    act(() => root!.unmount()); caixa.remove(); root = null;
    await abrir(retrato({ mp: null }));
    await abrirConcluir();
    expect($("[data-material-padrao]")).toBeNull();
  });
});

describe("regras puras", () => {
  it("a faixa de capacidade: sem faixa vale sempre; com faixa e capacidade desconhecida, não", () => {
    expect(cabeNaFaixa(null, null, null)).toBe(true);
    expect(cabeNaFaixa(9000, 9000, 12000)).toBe(true);
    expect(cabeNaFaixa(12000, 9000, 12000)).toBe(true);
    expect(cabeNaFaixa(12001, 9000, 12000)).toBe(false);
    expect(cabeNaFaixa(null, 9000, null)).toBe(false);
    expect(cabeNaFaixa(60000, 18000, null)).toBe(true);
    expect(textoDaFaixa(9000, 12000)).toBe("9.000 a 12.000 BTU/h");
    expect(textoDaFaixa(18000, null)).toBe("a partir de 18.000 BTU/h");
    expect(textoDaFaixa(null, 12000)).toBe("até 12.000 BTU/h");
    expect(textoDaFaixa(null, null)).toBe("qualquer capacidade");
  });
  it("a lista: soma o mesmo produto no mesmo equipamento (dois serviços); só com equipamento concluído; só sem material lançado", () => {
    const mp: MaterialPadraoRetrato = { regras: [...MP.regras, { ...MP.regras[0], servicoId: "s2", quantidade: 2 }], capacidades: { eq9: 9000 } };
    const l = sugestaoDeMaterial(mp, [{ id: "eq9", titulo: "Split Sala 1" }, { id: "eqNovo", titulo: "Cadastrado em campo" }]);
    expect(l.map((x) => `${x.equipamentoId}:${x.produtoId}:${x.quantidade}`)).toEqual(["eq9:pFita:3", "eq9:pGas:0.5", "eqNovo:pFita:3"]);
    expect(sugestaoDeMaterial(mp, [])).toEqual([]);
    expect(sugestaoDeMaterial(null, [{ id: "eq9", titulo: "x" }])).toEqual([]);
    expect(sugerirAoConcluir(0, l)).toBe(true);
    expect(sugerirAoConcluir(1, l)).toBe(false);
    expect(sugerirAoConcluir(0, [])).toBe(false);
    expect(detalheMaterialSugerido("Preventiva", l.slice(0, 2))).toBe("\"Preventiva\": concluída sem material lançado. Material padrão dos equipamentos concluídos (o estoque não baixou): Split Sala 1: 3 un Fita PVC; 0,5 kg Gás R410A");
  });
  it("escritório: o cadastro do serviço tem a seção e a faixa (BTU/h com ponto; mínima não passa da máxima)", async () => {
    const { CADASTROS, GRUPO_MATERIAL_EQUIPAMENTO } = await import("@/lib/cadastros/registro");
    const s = CADASTROS.servicos;
    expect(s.campos.find((c) => c.key === "materiaisEquipamento")).toMatchObject({ tipo: "estruturado", grupo: GRUPO_MATERIAL_EQUIPAMENTO });
    const criar = (materiaisEquipamento: unknown) => s.schemaCriar.safeParse({ nome: "Limpeza", materiaisEquipamento });
    const ok = criar(JSON.stringify([{ produtoId: "p1", quantidade: "0,5", capacidadeMin: "9.000", capacidadeMax: "" }]));
    expect(ok.success && (ok.data as any).materiaisEquipamento).toEqual([{ produtoId: "p1", quantidade: 0.5, por: "EQUIPAMENTO", capacidadeMin: 9000, capacidadeMax: null }]);
    expect(criar([{ produtoId: "p1", quantidade: 1, capacidadeMin: 12000, capacidadeMax: 9000 }]).success).toBe(false);
    expect(criar([{ produtoId: "p1", quantidade: 0 }]).success).toBe(false);
    expect(criar([{ produtoId: "", quantidade: 1 }]).success).toBe(false);
    expect((s.schemaCriar.parse({ nome: "Sem nada" }) as any).materiaisEquipamento).toEqual([]);
  });

  it("escritório: a seção tem nome que a diferencia dos 'Materiais padrão' (sem frase), e a linha só fala quando há erro", async () => {
    const { GRUPO_MATERIAIS, GRUPO_MATERIAL_EQUIPAMENTO, CADASTROS } = await import("@/lib/cadastros/registro");
    expect(GRUPO_MATERIAL_EQUIPAMENTO).toBe("Material do campo (por OS ou por equipamento)");
    expect(GRUPO_MATERIAL_EQUIPAMENTO).not.toMatch(/padr[aã]o/i);
    expect(GRUPO_MATERIAL_EQUIPAMENTO).not.toBe(GRUPO_MATERIAIS);
    const campo = CADASTROS.servicos.campos.find((c) => c.key === "materiaisEquipamento")!;
    expect(campo.label).toBe(GRUPO_MATERIAL_EQUIPAMENTO);
    // A seção, com a API simulada: uma linha sem faixa e uma com a faixa invertida
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(
      String(url).startsWith("/api/cadastros/servicos/s1")
        ? { materiaisEquipamento: [
          { produtoId: "p1", quantidade: "1", capacidadeMinBtuh: null, capacidadeMaxBtuh: null },
          { produtoId: "p1", quantidade: "0.5", capacidadeMinBtuh: 12000, capacidadeMaxBtuh: 9000 },
        ] }
        : [{ id: "p1", codigo: 1, nome: "Gás R410A", unidade: "kg", ativo: true }],
    ), { status: 200, headers: { "Content-Type": "application/json" } })));
    const { SecaoMaterialEquipamento } = await import("@/components/servicos/secao-material-equipamento");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(SecaoMaterialEquipamento, { campos: [campo], valores: {}, mudar: vi.fn(), bloqueado: () => false, item: { id: "s1" } as any })); });
    await esperarAte(() => $$("[data-linha-material-equipamento]").length === 2, "as duas linhas");
    const [semFaixa, invertida] = $$("[data-linha-material-equipamento]");
    expect(semFaixa.querySelector("[data-faixa-capacidade]")).toBeNull();
    expect(texto(invertida.querySelector("[data-faixa-capacidade]"))).toBe(MSG_FAIXA_INVALIDA);
    expect(texto($("[data-secao-material-equipamento]"))).not.toMatch(/Vale para|qualquer capacidade/i);
  });
});
