// @vitest-environment happy-dom
/**
 * A17 — o passo "MATERIAIS" do Concluir atividade, com o banco do aparelho e o motor reais, SEM SINAL:
 *  - Obrigatório: a lista pronta (o previsto), a trava (Concluir desligado, a frase) até confirmar ou "Não usei material";
 *  - + e − com fração (kg de meio em meio, un de um em um), tirar, "Do cliente";
 *  - acrescentar pela busca no catálogo do aparelho e pelo leitor de código;
 *  - "Confirmar o previsto" = o lançamento de material de sempre (um por produto e equipamento, com client_id);
 *  - "Não usei material": quem e quando, "Desfazer";
 *  - o saldo só aparece com o catálogo trazendo saldo (controle de estoque do veículo ligado); do cliente, não;
 *  - Opcional mostra sem travar; Não usa não mostra.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { MSG_TRAVA_MATERIAIS, type ModoMateriais } from "@/lib/tecnico/materiais-concluir";
import type { MaterialPadraoRetrato } from "@/lib/tecnico/material-padrao";
import type { ProdutoCatalogo } from "@/lib/tecnico/materiais";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
// A câmera não existe no teste: o leitor "lê" o código na hora
const lido = vi.hoisted(() => ({ codigo: "7891234567895" }));
vi.mock("@/components/estoque/contagem/leitor-codigo", async () => {
  const { createElement: h, useEffect } = await import("react");
  return { LeitorCodigo: ({ onLer }: { onLer: (c: string) => void }) => { useEffect(() => { onLer(lido.codigo); }, [onLer]); return h("div", { "data-leitor-codigo": "" }); } };
});

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
const MP: MaterialPadraoRetrato = {
  regras: [
    { servicoId: "s1", produtoId: "pFita", nome: "Fita PVC", unidade: "un", quantidade: 1, capacidadeMin: null, capacidadeMax: null },
    { servicoId: "s1", produtoId: "pGas", nome: "Gás R410A", unidade: "kg", quantidade: 0.5, capacidadeMin: 9000, capacidadeMax: 12000 },
  ],
  capacidades: { eq9: 9000 },
};
const CATALOGO: ProdutoCatalogo[] = [
  { id: "pFita", codigo: 1, nome: "Fita PVC", unidade: "un", saldo: null },
  { id: "pGas", codigo: 2, nome: "Gás R410A", unidade: "kg", saldo: null },
  { id: "pCabo", codigo: 3, nome: "Cabo PP 3x2,5", unidade: "m", saldo: null, gtin: "7891234567895" },
];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string, feito = true) => ({
  vinculoId: `v-${id}`, feito, observacao: null, itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: feito,
  equipamento: { id, titulo, descricao: "Split", fabricante: "LG", tag: null, numeroSerie: null, local: null, unidade: "Matriz", ativo: true, tipo: null, garantiaAte: null },
});
const retrato = (o: { modo?: ModoMateriais | null; materiais?: unknown[]; semMaterial?: unknown; semPrevisto?: boolean } = {}): RetratoAtividade => {
  const tipoOs = { id: "t1", nome: "Preventiva", cor: "#3b82f6", ...(o.modo !== null && { materiaisAoConcluir: o.modo ?? "OBRIGATORIO" }) };
  return {
    cartao: {
      atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Preventiva", tipoOs, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
      duracaoMin: 60, iniciadaEm: "2026-11-12T13:00:00.000Z", cliente: "Mercado", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Preventiva", equipamentos: 1, atendidos: 1, adicionais: 0, avisos: {},
    },
    execucao: {
      atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [], avisos: {}, materiais: o.materiais ?? [], comentarios: [], ...(o.semMaterial ? { semMaterial: o.semMaterial } : {}),
      equipamentos: [equip("eq9", "Split Sala 1")],
      dispensaEquipamento: { motivo: "TIPO", texto: "Não exige." },
      conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 1, naoAtendidos: 0, mensagem: null, dispensa: null },
    },
    equipamentosUnidade: [], checklistsPorTipo: {}, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(), materialPadrao: o.semPrevisto ? null : MP,
  } as unknown as RetratoAtividade;
};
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
const fila = async () => (await banco.fila()).filter((o) => o.tipo !== "visualizada").map((o) => ({ tipo: o.tipo, dados: (o as any).dados }));

async function abrir(r: RetratoAtividade, catalogo: ProdutoCatalogo[] = CATALOGO) {
  await banco.guardarRetrato(r, Date.now());
  // O catálogo guardado no aparelho (sem sinal, é ele que vale)
  await banco.gravar("catalogo", { dados: { produtos: catalogo }, baixadoEm: Date.now() });
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a }) : null; }
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "os", "OS aberta");
  await esperar();
}
const abrirConcluir = async () => {
  if (!$("[data-acao-principal='concluir']") && !$("[data-concluir-atividade]")) await clicar($("[data-mais-acoes]"));
  await clicar($("[data-acao-principal='concluir']") ?? $("[data-concluir-atividade]"));
  await esperarAte(() => !!$("[data-confirmar-conclusao]"), "o Concluir aberto");
};
const passo = () => $("[data-passo-materiais]")?.getAttribute("data-passo-materiais") ?? null;
const linha = (chave: string) => $(`[data-linha-material-padrao='${chave}']`)!;
const qtd = (chave: string) => (linha(chave).querySelector("[data-qtd-material-padrao]") as HTMLInputElement).value;
const concluirDesligado = () => ($("[data-confirmar-conclusao]") as HTMLButtonElement).disabled;

describe("Obrigatório: a lista pronta e a trava", () => {
  it("a lista nasce do previsto; sem confirmar nem 'Não usei material', o Concluir fica desligado com a frase", async () => {
    await abrir(retrato());
    await abrirConcluir();
    expect(passo()).toBe("a-confirmar");
    expect($("[data-passo-materiais]")!.getAttribute("data-modo-materiais")).toBe("OBRIGATORIO");
    expect(texto($("[data-rotulo-modo]"))).toBe("Obrigatório");
    expect($$("[data-linha-material-padrao]").map((l) => l.getAttribute("data-linha-material-padrao"))).toEqual(["eq9|pFita", "eq9|pGas"]);
    expect([qtd("eq9|pFita"), qtd("eq9|pGas")]).toEqual(["1", "0,5"]);
    expect(texto($("[data-confirmar-previsto]"))).toBe("Confirmar o previsto (2)");
    // g2-41: a frase colada ao passo Materiais (logo depois dele), sem o "Materiais:" e em texto escuro
    expect(texto($("[data-trava-materiais]"))).toBe("Confirme os materiais ou toque em Não usei material.");
    expect($("[data-passo-materiais]")!.nextElementSibling).toBe($("[data-trava-materiais]"));
    expect($("[data-trava-materiais]")!.className).not.toMatch(/atrasado/);
    expect(MSG_TRAVA_MATERIAIS).toBe("Materiais: confirme o que usou ou toque em Não usei material."); // a do servidor, igual
    // g2-43: o mesmo "Adicionar material" da aba; o "Ler código" continua
    expect(texto($("[data-buscar-material]"))).toBe("Adicionar material");
    expect(texto($("[data-ler-codigo-material]"))).toBe("Ler código");
    expect(concluirDesligado()).toBe(true);
    await clicar($("[data-confirmar-conclusao]"));
    expect(await fila()).toEqual([]);
    // Padrão visual: sem emoji, sem borda tracejada no passo
    expect(texto($("[data-passo-materiais]"))).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
    expect($$("[data-passo-materiais] *").some((el) => /\bborder-dashed\b/.test(el.className))).toBe(false);
  });

  it("+ e − com fração (kg de meio em meio; un de um em um), o − não zera; tirar; 'Do cliente'; confirmar = um material por linha", async () => {
    await abrir(retrato());
    await abrirConcluir();
    const gas = () => linha("eq9|pGas");
    expect(gas().querySelector("[data-mais-material]")!.getAttribute("aria-label")).toBe("Mais 0,5 de Gás R410A");
    await clicar(gas().querySelector("[data-mais-material]"));
    await clicar(gas().querySelector("[data-mais-material]"));
    expect(qtd("eq9|pGas")).toBe("1,5");
    await clicar(gas().querySelector("[data-menos-material]"));
    expect(qtd("eq9|pGas")).toBe("1");
    await clicar(linha("eq9|pFita").querySelector("[data-mais-material]"));
    expect(qtd("eq9|pFita")).toBe("2");
    await clicar(linha("eq9|pFita").querySelector("[data-menos-material]"));
    await clicar(linha("eq9|pFita").querySelector("[data-menos-material]"));
    expect(qtd("eq9|pFita")).toBe("1");
    // Do cliente: alterna (aria-pressed)
    const doCliente = gas().querySelector("[data-do-cliente]") as HTMLButtonElement;
    expect(doCliente.getAttribute("aria-pressed")).toBe("false");
    await clicar(doCliente);
    expect((gas().querySelector("[data-do-cliente]") as HTMLElement).getAttribute("aria-pressed")).toBe("true");
    // tirar uma linha: sai da lista e do botão
    await clicar(linha("eq9|pFita").querySelector("[data-tirar-material-padrao]"));
    expect($("[data-linha-material-padrao='eq9|pFita']")).toBeNull();
    expect(texto($("[data-confirmar-previsto]"))).toBe("Confirmar o previsto (1)");
    await clicar($("[data-confirmar-previsto]"));
    const f = await fila();
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ tipo: "material", dados: { produtoId: "pGas", equipamentoId: "eq9", quantidade: 1, unidade: "kg", doCliente: true } });
    await esperarAte(() => passo() === "confirmado", "o passo confirmado");
    expect(texto($("[data-materiais-ok]"))).toBe("Confirmado");
    expect(texto($("[data-material-lancado]"))).toMatch(/Gás R410A.*Do cliente.*1 kg/);
    expect($("[data-trava-materiais]")).toBeNull();
    expect(concluirDesligado()).toBe(false);
    await clicar($("[data-confirmar-conclusao]"));
    expect((await fila()).map((o) => o.tipo)).toEqual(["material", "concluir"]);
  });

  it("acrescentar pela busca (catálogo do aparelho) e pelo leitor de código (GTIN): entram como geral da atividade", async () => {
    await abrir(retrato());
    await abrirConcluir();
    await clicar($("[data-buscar-material]"));
    await esperarAte(() => !!$("[data-busca-catalogo]"), "a busca");
    await digitar($("[data-busca-material]"), "gás");
    await clicar($("[data-produto='pGas']"));
    // o Gás que já está no Split vale para ele; o da busca entra como "geral da atividade"
    expect(qtd("geral|pGas")).toBe("0,5");
    await clicar($("[data-ler-codigo-material]"));
    await esperarAte(() => !!$("[data-linha-material-padrao='geral|pCabo']"), "o cabo lido pelo código");
    expect(qtd("geral|pCabo")).toBe("0,5");
    // lido de novo: soma um passo na mesma linha
    await clicar($("[data-ler-codigo-material]"));
    await esperarAte(() => qtd("geral|pCabo") === "1", "o cabo somado");
    expect($$("[data-material-padrao-equip]").map((g) => g.getAttribute("data-material-padrao-equip"))).toEqual(["eq9", "geral"]);
    expect(texto($("[data-material-padrao-equip='geral'] p"))).toBe("Geral da OS"); // g2-20
    await clicar($("[data-confirmar-previsto]"));
    const f = await fila();
    expect(f.map((o) => `${o.dados.equipamentoId ?? "geral"}:${o.dados.produtoId}:${o.dados.quantidade}`)).toEqual(["eq9:pFita:1", "eq9:pGas:0.5", "geral:pGas:0.5", "geral:pCabo:1"]);
    expect(new Set(f.map((o) => o.dados.clientId)).size).toBe(4);
    expect(f.every((o) => !("doCliente" in o.dados))).toBe(true);
  });

  it("código fora do catálogo: nada entra", async () => {
    lido.codigo = "000";
    try {
      await abrir(retrato());
      await abrirConcluir();
      await clicar($("[data-ler-codigo-material]"));
      await esperar();
      expect($$("[data-linha-material-padrao]")).toHaveLength(2);
    } finally { lido.codigo = "7891234567895"; }
  });

  it("'Não usei material': libera o Concluir, mostra quem (este aparelho) e quando; Desfazer volta a travar", async () => {
    await abrir(retrato());
    await abrirConcluir();
    await clicar($("[data-nao-usei-material]"));
    expect(await fila()).toEqual([{ tipo: "semMaterial", dados: { marcar: true } }]);
    await esperarAte(() => passo() === "sem-material", "o passo marcado");
    expect(texto($("[data-sem-material-quem]"))).toBe("12:00 no celular");
    expect($("[data-material-padrao]")).toBeNull();
    expect($("[data-trava-materiais]")).toBeNull();
    expect(concluirDesligado()).toBe(false);
    await clicar($("[data-desfazer-sem-material]"));
    await esperarAte(() => passo() === "a-confirmar", "desfeito");
    expect(concluirDesligado()).toBe(true);
    expect((await fila()).map((o) => o.dados)).toEqual([{ marcar: true }, { marcar: false }]);
  });

  it("marcado no servidor (retrato): quem e quando com o nome", async () => {
    await abrir(retrato({ semMaterial: { por: "Ana Souza", em: "2026-11-12T14:10:00.000Z" } }));
    await abrirConcluir();
    expect(passo()).toBe("sem-material");
    expect(texto($("[data-sem-material-quem]"))).toBe("Ana Souza 11:10");
    expect(concluirDesligado()).toBe(false);
  });
});

describe("o saldo do veículo (só com o controle ligado: o catálogo traz o saldo)", () => {
  it("com saldo no catálogo: avisa o que passa do saldo; do cliente não avisa", async () => {
    await abrir(retrato(), CATALOGO.map((p) => (p.id === "pGas" ? { ...p, saldo: 0.2 } : p)));
    await abrirConcluir();
    await esperarAte(() => !!linha("eq9|pGas").querySelector("[data-saldo-insuficiente]"), "o aviso de saldo");
    expect(texto(linha("eq9|pGas").querySelector("[data-saldo-insuficiente]"))).toBe("Saldo 0,2 kg");
    await clicar(linha("eq9|pGas").querySelector("[data-do-cliente]"));
    expect(linha("eq9|pGas").querySelector("[data-saldo-insuficiente]")).toBeNull();
    // o aviso não trava: confirma igual (saldo negativo não bloqueia)
    expect(($("[data-confirmar-previsto]") as HTMLButtonElement).disabled).toBe(false);
  });
  it("controle desligado (catálogo sem saldo): nenhum aviso de saldo", async () => {
    await abrir(retrato());
    await abrirConcluir();
    await esperar();
    expect($("[data-saldo-insuficiente]")).toBeNull();
  });
});

describe("o que o escritório já lançou na OS", () => {
  const comEscritorio = (doEscritorio: unknown[], o = {}) => { const r = retrato(o); return { ...r, execucao: { ...r.execucao, doEscritorio } } as unknown as RetratoAtividade; };
  it("usado aparece como lançado, desce do previsto, muda o botão e avisa ao lançar de novo", async () => {
    await abrir(comEscritorio([{ produtoId: "pGas", descricao: "Gás R410A", unidade: "kg", separado: 0, usado: 0.5 }]));
    await abrirConcluir();
    expect(texto($("[data-material-escritorio='pGas']"))).toBe("Gás R410AUsado0,5 kg");
    expect($$("[data-linha-material-padrao]").map((l) => l.getAttribute("data-linha-material-padrao"))).toEqual(["eq9|pFita"]);
    expect(texto($("[data-nao-usei-material]"))).toBe("Não usei outro material");
    expect(texto($("[data-trava-materiais]"))).toBe("Confirme os materiais ou toque em Não usei outro material.");
    await clicar($("[data-buscar-material]"));
    await digitar($("[data-busca-material]"), "gás");
    await clicar($("[data-produto='pGas']"));
    expect(texto(linha("geral|pGas").querySelector("[data-aviso-escritorio]"))).toBe("O escritório já lançou 0,5 kg nesta OS. Lançar só o que foi usado a mais.");
  });
  it("separado e fora do previsto entra na lista, à espera da confirmação", async () => {
    await abrir(comEscritorio([{ produtoId: "pCabo", descricao: "Cabo PP 3x2,5", unidade: "m", separado: 3, usado: 0 }]));
    await abrirConcluir();
    expect(qtd("geral|pCabo")).toBe("3");
    expect(texto($("[data-nao-usei-material]"))).toBe("Não usei material");
    await clicar($("[data-confirmar-previsto]"));
    expect((await fila()).map((o) => [o.dados.produtoId, o.dados.quantidade])).toContainEqual(["pCabo", 3]);
  });
});

describe("produto com unidade de uso (tubo em kg, usado em metro)", () => {
  const TUBO: ProdutoCatalogo = { id: "pTubo", codigo: 9, nome: "Tubo de cobre 3/8", unidade: "kg", saldo: 2.46, unidadeUso: "m", fatorUso: 0.123 };
  it("no Concluir digita-se em metro, mostra o kg e grava o kg", async () => {
    await abrir(retrato({ modo: "OPCIONAL", semPrevisto: true }), [...CATALOGO, TUBO]);
    await abrirConcluir();
    await clicar($("[data-buscar-material]"));
    expect(texto($("[data-produto='pTubo'] [data-saldo-veiculo]"))).toBe("20 m · 2,46 kg no veículo");
    await clicar($("[data-produto='pTubo']"));
    const campo = () => linha("geral|pTubo").querySelector("[data-qtd-material-padrao]") as HTMLInputElement;
    expect(campo().value).toBe("1");
    expect(texto(linha("geral|pTubo").querySelector("[data-unidade-material-padrao]"))).toBe("m = 0,123 kg");
    await digitar(campo(), "5");
    expect(campo().value).toBe("5");
    await clicar(linha("geral|pTubo").querySelector("[data-mais-material]"));
    expect(campo().value).toBe("5,5");
    await digitar(campo(), "2");
    await clicar($("[data-confirmar-previsto]"));
    expect((await fila()).map((o) => [o.dados.produtoId, o.dados.quantidade, o.dados.unidade])).toEqual([["pTubo", 0.246, "kg"]]);
    await esperarAte(() => passo() === "confirmado", "lançado");
    expect(texto($("[data-material-lancado]"))).toContain("2 m · 0,246 kg");
    // Corrigir a linha lançada: também em metro
    await clicar($("[data-material-lancado]"));
    expect(($("[data-qtd-material]") as HTMLInputElement).value).toBe("2");
    await digitar($("[data-qtd-material]"), "3");
    expect(texto($("[data-modal-material] [data-em-estoque]"))).toBe("= 0,369 kg");
    await clicar($("[data-salvar-material]"));
    expect((await fila()).at(-1)!.dados.quantidade).toBe(0.369);
  });
});

describe("os outros modos", () => {
  it("Opcional sem material previsto: o passo aparece, sem travar", async () => {
    await abrir(retrato({ modo: "OPCIONAL", semPrevisto: true }));
    await abrirConcluir();
    expect(passo()).toBe("a-confirmar");
    expect(texto($("[data-rotulo-modo]"))).toBe("Opcional");
    expect($("[data-trava-materiais]")).toBeNull();
    expect(concluirDesligado()).toBe(false);
    await clicar($("[data-confirmar-conclusao]"));
    expect((await fila()).map((o) => o.tipo)).toEqual(["concluir"]);
  });
  it("QA-22 — Opcional com material previsto: pede Confirmar o previsto ou Não usei material antes de concluir", async () => {
    await abrir(retrato({ modo: "OPCIONAL" }));
    await abrirConcluir();
    expect(passo()).toBe("a-confirmar");
    expect(texto($("[data-rotulo-modo]"))).toBe("Obrigatório");
    expect($("[data-trava-materiais]")).not.toBeNull();
    expect(concluirDesligado()).toBe(true);
    await clicar($("[data-nao-usei-material]"));
    await esperarAte(() => passo() === "sem-material", "o passo marcado");
    expect($("[data-trava-materiais]")).toBeNull();
    expect(concluirDesligado()).toBe(false);
  });
  it("tipo sem o valor gravado (antes do preenchimento): Opcional", async () => {
    await abrir(retrato({ modo: null }));
    await abrirConcluir();
    expect($("[data-passo-materiais]")!.getAttribute("data-modo-materiais")).toBe("OPCIONAL");
    expect(concluirDesligado()).toBe(false);
  });
  it("QA-64 — Opcional sem previsto: o material acrescentado e não lançado entra junto da conclusão", async () => {
    await abrir(retrato({ modo: "OPCIONAL", semPrevisto: true }));
    await abrirConcluir();
    await clicar($("[data-buscar-material]"));
    await esperarAte(() => !!$("[data-busca-catalogo]"), "a busca");
    await digitar($("[data-busca-material]"), "cabo");
    await clicar($("[data-produto='pCabo']"));
    await clicar(linha("geral|pCabo").querySelector("[data-mais-material]"));
    expect(qtd("geral|pCabo")).toBe("1");
    // o botão diz o que faz: o item foi acrescentado, não previsto
    expect(texto($("[data-lancar-material-padrao]"))).toBe("Lançar material (1)");
    expect(concluirDesligado()).toBe(false);
    // sem tocar em "Lançar material": antes, o cabo sumia e só o "concluir" subia
    await clicar($("[data-confirmar-conclusao]"));
    const f = await fila();
    expect(f.map((o) => o.tipo)).toEqual(["material", "concluir"]);
    expect(f[0].dados).toMatchObject({ produtoId: "pCabo", equipamentoId: null, quantidade: 1, unidade: "m", descricao: "Cabo PP 3x2,5" });
  });
  it("QA-64 — quantidade inválida na linha acrescentada: o Concluir espera a correção", async () => {
    await abrir(retrato({ modo: "OPCIONAL", semPrevisto: true }));
    await abrirConcluir();
    await clicar($("[data-ler-codigo-material]"));
    await esperarAte(() => !!$("[data-linha-material-padrao='geral|pCabo']"), "o cabo lido pelo código");
    await digitar(linha("geral|pCabo").querySelector("[data-qtd-material-padrao]") as HTMLInputElement, "0");
    expect(concluirDesligado()).toBe(true);
    await clicar($("[data-confirmar-conclusao]"));
    expect(await fila()).toEqual([]);
    await digitar(linha("geral|pCabo").querySelector("[data-qtd-material-padrao]") as HTMLInputElement, "2");
    expect(concluirDesligado()).toBe(false);
    await clicar($("[data-confirmar-conclusao]"));
    expect((await fila()).map((o) => `${o.tipo}:${o.dados.produtoId ?? ""}:${o.dados.quantidade ?? ""}`)).toEqual(["material:pCabo:2", "concluir::"]);
  });
  it("QA-64 — sem trava (tipo sem o valor gravado): o previsto sem toque não é lançado; o que o técnico mudou, sim", async () => {
    await abrir(retrato({ modo: null }));
    await abrirConcluir();
    expect(texto($("[data-confirmar-previsto]"))).toBe("Confirmar o previsto (2)");
    await clicar(linha("eq9|pGas").querySelector("[data-mais-material]"));
    expect(qtd("eq9|pGas")).toBe("1");
    await clicar($("[data-confirmar-conclusao]"));
    const f = await fila();
    expect(f.map((o) => `${o.tipo}:${o.dados.equipamentoId ?? ""}:${o.dados.produtoId ?? ""}:${o.dados.quantidade ?? ""}`)).toEqual(["material:eq9:pGas:1", "concluir:::"]);
  });
  it("QA-64 — sem trava e sem mexer na lista: conclui como antes, sem material", async () => {
    await abrir(retrato({ modo: null }));
    await abrirConcluir();
    await clicar($("[data-confirmar-conclusao]"));
    expect((await fila()).map((o) => o.tipo)).toEqual(["concluir"]);
  });
  it("Não usa: o passo não aparece e não trava", async () => {
    await abrir(retrato({ modo: "NAO_USA" }));
    await abrirConcluir();
    expect($("[data-passo-materiais]")).toBeNull();
    expect($("[data-trava-materiais]")).toBeNull();
    expect(concluirDesligado()).toBe(false);
  });
});

/*
 * Dia inteiro simulado (2ª rodada da varredura, 22/12): a OS urgente tinha 1 cilindro de R-410A no "O que levar", mas o
 * Concluir abria o passo Materiais vazio (sem material padrão do serviço). Quem não lembrasse de procurar o gás concluía
 * sem lançar: o veículo e a OS ficavam sem o material. Agora a lista já começa com o material planejado da OS (o mesmo
 * do "O que levar"): um toque em "Confirmar o previsto". A trava não muda.
 */
describe("o material planejado da OS (o do \"O que levar\") já vem na lista", () => {
  const comPlanejado = (o: { visita?: boolean; semCatalogo?: boolean; padrao?: boolean } = {}) => {
    const r = retrato({ modo: null, semPrevisto: !o.padrao }) as any;
    r.cartao.materiais = [{ chave: "p:pGas|kg", produtoId: o.semCatalogo ? null : "pGas", descricao: "Gás R410A", unidade: "kg", quantidade: 1 }];
    if (o.visita) r.cartao.visita = { numero: 2, total: 5 };
    return r as RetratoAtividade;
  };
  const linhas = () => $$("[data-linha-material-padrao]").map((l) => l.getAttribute("data-linha-material-padrao"));

  it("sem material padrão, o planejado entra como geral da atividade e confirma com um toque", async () => {
    await abrir(comPlanejado());
    await abrirConcluir();
    expect(passo()).toBe("a-confirmar");
    expect(linhas()).toEqual(["geral|pGas"]);
    expect(qtd("geral|pGas")).toBe("1");
    // a trava é a de sempre: o tipo sem "materiais ao concluir" gravado não trava
    expect($("[data-trava-materiais]")).toBeNull();
    expect(concluirDesligado()).toBe(false);
    await clicar($("[data-confirmar-previsto]"));
    const f = await fila();
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ tipo: "material", dados: { produtoId: "pGas", equipamentoId: null, quantidade: 1, unidade: "kg" } });
  });

  it("o que o material padrão já prevê não repete", async () => {
    await abrir(comPlanejado({ padrao: true }));
    await abrirConcluir();
    expect(linhas()).toEqual(["eq9|pFita", "eq9|pGas"]);
  });

  it("linha livre (sem produto do catálogo) fica de fora", async () => {
    await abrir(comPlanejado({ semCatalogo: true }));
    await abrirConcluir();
    expect(linhas()).toEqual([]);
  });

  it("OS dividida em visitas fica de fora (o planejado é da OS inteira, não da visita)", async () => {
    await abrir(comPlanejado({ visita: true }));
    await abrirConcluir();
    expect(linhas()).toEqual([]);
  });

  /*
   * Dia inteiro simulado: a 390 px, com o nome ao lado de −, quantidade, + e ×, "Gás refrigerante R-32 (cilindro 9 kg)"
   * e "Gás refrigerante R-410A (cilindro 11,3 kg)" viravam os dois "Gás refrigerant…" — o técnico não sabia qual era qual.
   */
  it("o nome do material fica numa linha só dele, inteiro (sem corte), acima dos botões", async () => {
    await abrir(comPlanejado());
    await abrirConcluir();
    const linha = $("[data-linha-material-padrao='geral|pGas']")!;
    const nome = linha.querySelector("[data-nome-material-padrao]")!;
    expect(nome.textContent).toBe("Gás R410A");
    // sem corte de texto
    expect(nome.className).not.toMatch(/truncate|line-clamp/);
    // na linha dele não há botão: os controles ficam embaixo
    expect(nome.parentElement).toBe(linha);
    expect(nome.querySelector("button")).toBeNull();
    expect(linha.firstElementChild).toBe(nome);
  });
});
