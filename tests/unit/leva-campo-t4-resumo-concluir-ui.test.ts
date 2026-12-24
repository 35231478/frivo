// @vitest-environment happy-dom
/**
 * Leva campo 05/12 — "Detalhe do T4": o "Resumo para o escritório" na tela Concluir atividade, com o banco do
 * aparelho e o motor reais, SEM SINAL (fetch falha, navigator.onLine = false):
 *  - já preenchido. G1 (teste de campo de 19/12): escrito para o cliente, em poucas linhas (o que foi feito e onde,
 *    o resultado, os problemas e os não atendidos com o motivo), montado no aparelho com o que está gravado nele
 *    (lib/relatorio-os/resumo-cliente); a lista técnica fica na tabela do relatório;
 *  - editável e obrigatório; o que o técnico editou não é sobrescrito (nem ao reabrir, nem quando a OS muda);
 *  - muitos equipamentos: recolhido, com "Ver tudo";
 *  - sem o parágrafo "O app escreveu o resumo…";
 *  - concluir vai para a fila do aparelho com o resumo.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import { LINHAS_RESUMO_RECOLHIDO } from "@/lib/tecnico/conclusao-os";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
const ok = (id: string, texto: string, ordem: number) => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null });
const ITENS = [ok("i1", "Limpeza dos filtros", 1), ok("i2", "Dreno e bandeja", 2)];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const r = (extra: object) => ({ status: null, observacao: null, valor: null, unidade: null, audio: false, audioId: null, ...extra });
const equip = (id: string, titulo: string, ambiente: string | null, setor: string | null) => ({
  id, titulo, descricao: "Split", fabricante: "LG", tag: null, numeroSerie: null, local: ambiente, unidade: "Matriz", ativo: true,
  tipo: { id: "te1", nome: "Split Hi-Wall" }, garantiaAte: null, marca: "LG", capacidade: "12000", setor, ambiente,
});
type Eq = { id: string; titulo: string; ambiente: string | null; setor: string | null; feito?: boolean; observacao?: string | null; respostas?: Record<string, unknown> };
const vinculo = (e: Eq) => {
  const respostas = (e.respostas ?? { i1: r({ status: "OK" }), i2: r({ status: "OK" }) }) as Record<string, { status: string | null }>;
  // item em atenção já com a foto (a regra da conclusão pede)
  const fotos = Object.entries(respostas).filter(([, x]) => x.status === "ATENCAO").map(([itemId]) => ({ id: `f-${e.id}-${itemId}`, clientId: null, itemId, momento: null }));
  return {
    vinculoId: `v-${e.id}`, feito: e.feito ?? true, observacao: e.observacao ?? null, equipamento: equip(e.id, e.titulo, e.ambiente, e.setor),
    itens: ITENS, respostas, fotos, formulario: null, faltas: vazio, completo: true,
  };
};
const retrato = (eqs: Eq[], atividade: object = {}): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
    duracaoMin: 60, iniciadaEm: "2026-11-12T13:00:00.000Z", cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Preventiva",
    equipamentos: eqs.length, atendidos: 0, adicionais: 0, avisos: {},
  },
  execucao: {
    atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null, ...atividade }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
    bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [],
    equipamentos: eqs.map(vinculo),
    conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: eqs.filter((e) => e.feito !== false).length, naoAtendidos: eqs.filter((e) => e.feito === false).length, mensagem: null, dispensa: null },
  },
  equipamentosUnidade: eqs.map((e) => ({ ...equip(e.id, e.titulo, e.ambiente, e.setor), tipoEquipamentoId: "te1", qr: null })),
  checklistsPorTipo: { te1: ITENS }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);

// A OS do teste: 4 equipamentos em 2 setores; um com atenção (o texto do técnico) e um não atendido
const OS: Eq[] = [
  { id: "e1", titulo: "Split 1", ambiente: "Sala 101", setor: "Bloco B" },
  { id: "e2", titulo: "Split 2", ambiente: "Sala 102", setor: "Bloco A", respostas: { i1: r({ status: "OK" }), i2: r({ status: "ATENCAO", observacao: "Dreno e bandeja: bandeja com lodo, limpar" }) } },
  { id: "e3", titulo: "Split 3", ambiente: "Sala 103", setor: "Bloco A" },
  { id: "e4", titulo: "Split 4", ambiente: "Sala 104", setor: "Bloco B", feito: false, observacao: "sala trancada" },
];
// G1: o resumo para o cliente (lib/relatorio-os/resumo-cliente): o que foi feito e onde, o resultado, os problemas e
// os não atendidos com o motivo; sem modelo, marca nem capacidade (ficam na tabela do relatório)
const NOVO_FORMATO = [
  "3 equipamentos atendidos nos locais Bloco A e Bloco B.",
  "2 equipamentos sem problema registrado.",
  "1 equipamento em atenção: Sala 102, Bloco A (bandeja com lodo, limpar).",
  "1 equipamento não atendido: Sala 104, Bloco B (sala trancada).",
].join("\n");

const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
let root: Root | null = null; let caixa: HTMLDivElement | null = null; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear(); localStorage.clear();
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {});
});
const desmontar = () => { if (root) act(() => root!.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = null; caixa = null; };
afterEach(() => { desmontar(); banco.fechar(); localStorage.clear(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((res) => setTimeout(res, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg} — ${texto().slice(0, 1500)}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const area = () => $<HTMLTextAreaElement>("[role=dialog] [data-resumo-escritorio] textarea")!;
async function escrever(el: HTMLTextAreaElement, v: string) {
  await act(async () => { el.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar(2);
}
const concluidas = async () => (await banco.fila()).filter((o) => o.tipo === "concluir").map((o: any) => o.dados);

async function abrir(eqs: Eq[] = OS, config = CONFIG_APP_PADRAO, atividade: object = {}) {
  await banco.guardarRetrato(retrato(eqs, atividade), Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, fim: v.fim }) : null; }
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "os", "OS aberta");
  await esperar();
  // com equipamento não atendido, o botão principal é o próximo equipamento: o Concluir fica no menu "Mais opções"
  if (!$("[data-concluir-atividade]")) await clicar($("[data-mais-acoes]"));
  await clicar($("[data-concluir-atividade]"));
  await esperarAte(() => !!area(), "Concluir aberto");
}

describe("Concluir atividade — o resumo para o escritório no formato novo (sem sinal)", () => {
  it("já vem preenchido: totais, atenção primeiro, agrupado por setor, não atendido com o motivo; sem o parágrafo de instrução", async () => {
    await abrir();
    expect(area().value).toBe(NOVO_FORMATO);
    expect(area().value).not.toMatch(/Atenção em/);
    expect(area().value).not.toMatch(/Dreno e bandeja/);
    const bloco = $("[data-resumo-escritorio]")!;
    expect(texto(bloco)).not.toMatch(/O app escreveu|Confira|corrija ou complete/);
    expect($("[data-resumo-automatico]")).toBeNull();
    expect(bloco.querySelectorAll("p").length).toBe(0); // no máximo o rótulo do campo
    // poucos equipamentos: o campo mostra tudo, sem "Ver tudo"
    expect($("[data-ver-tudo-resumo]")).toBeNull();
    // concluir sem sinal: vai para a fila do aparelho com o resumo
    await clicar($("[data-confirmar-conclusao]"));
    expect(await concluidas()).toEqual([{ resumo: NOVO_FORMATO }]);
  });

  it("editável: o texto do técnico vale e NÃO é sobrescrito ao reabrir nem quando a OS muda", async () => {
    await abrir();
    const meu = `${NOVO_FORMATO}\nCliente pediu orçamento do dreno.`;
    await escrever(area(), meu);
    expect($("[data-resumo-escritorio]")!.hasAttribute("data-resumo-editado")).toBe(true);
    desmontar();
    // a OS mudou no aparelho (o Split 1 entrou em atenção): o resumo automático seria outro, mas o técnico já editou
    const mudou = OS.map((e) => (e.id === "e1" ? { ...e, respostas: { i1: r({ status: "ATENCAO", observacao: "filtro rasgado" }), i2: r({ status: "OK" }) } } : e));
    await abrir(mudou);
    expect(area().value).toBe(meu);
    expect($("[data-resumo-escritorio]")!.hasAttribute("data-resumo-editado")).toBe(true);
    await clicar($("[data-confirmar-conclusao]"));
    expect(await concluidas()).toEqual([{ resumo: meu }]);
  });

  it("sem edição, reabrir com a OS mudada traz o resumo novo (o automático acompanha o que foi registrado)", async () => {
    await abrir();
    desmontar();
    const mudou = OS.map((e) => (e.id === "e1" ? { ...e, respostas: { i1: r({ status: "ATENCAO", observacao: "filtro rasgado" }), i2: r({ status: "OK" }) } } : e));
    await abrir(mudou);
    expect(area().value.split("\n")).toEqual([
      "3 equipamentos atendidos nos locais Bloco A e Bloco B.",
      "1 equipamento sem problema registrado.",
      "2 equipamentos em atenção: Sala 102, Bloco A (bandeja com lodo, limpar) e Sala 101, Bloco B (filtro rasgado).",
      "1 equipamento não atendido: Sala 104, Bloco B (sala trancada).",
    ]);
  });

  // P-03: obrigatório = revisar o resumo do app ("Revisei o resumo" libera, sem digitar)
  it("obrigatório: revisado, conclui; apagado, não conclui e mostra a falta", async () => {
    await abrir(OS, { ...CONFIG_APP_PADRAO, conclusaoObrigatoria: true });
    expect(($("[data-confirmar-conclusao]") as HTMLButtonElement).disabled).toBe(true);
    await clicar($("[data-marcar-revisado]"));
    expect(($("[data-confirmar-conclusao]") as HTMLButtonElement).disabled).toBe(false);
    await escrever(area(), "");
    expect(($("[data-confirmar-conclusao]") as HTMLButtonElement).disabled).toBe(true);
    expect($("[data-falta-resumo]")).toBeTruthy();
    expect(await concluidas()).toEqual([]);
  });

  it("muitos equipamentos: o resumo do app continua curto; um texto longo recolhe, com 'Ver tudo' (e 'Recolher')", async () => {
    const muitos: Eq[] = Array.from({ length: 15 }, (_, i) => ({ id: `m${i + 1}`, titulo: `Split ${i + 1}`, ambiente: `Sala ${i + 1}`, setor: i % 2 ? "Bloco B" : "Bloco A" }));
    await abrir(muitos);
    // G1: 15 equipamentos cabem em duas linhas (a lista fica na tabela do relatório)
    expect(area().value.split("\n")).toEqual(["15 equipamentos atendidos nos locais Bloco A e Bloco B.", "Nenhum problema registrado."]);
    expect($("[data-ver-tudo-resumo]")).toBeNull();
    // o técnico escreveu um texto longo: o campo recolhe
    await escrever(area(), Array.from({ length: 20 }, (_, i) => `Sala ${i + 1}: filtro lavado.`).join("\n"));
    expect(Number(area().rows)).toBe(LINHAS_RESUMO_RECOLHIDO);
    const ver = $<HTMLButtonElement>("[data-ver-tudo-resumo]")!;
    expect(ver).toBeTruthy();
    expect(texto(ver)).toBe("Ver tudo");
    expect(ver.getAttribute("aria-expanded")).toBe("false");
    await clicar(ver);
    expect(Number(area().rows)).toBeGreaterThan(LINHAS_RESUMO_RECOLHIDO);
    expect($("[data-ver-tudo-resumo]")!.getAttribute("aria-expanded")).toBe("true");
    expect(texto($("[data-ver-tudo-resumo]"))).toBe("Recolher");
    await clicar($("[data-ver-tudo-resumo]"));
    expect(Number(area().rows)).toBe(LINHAS_RESUMO_RECOLHIDO);
  });

  // Mês do almoxarifado: reaberta e concluída de novo, a OS perdia o que o técnico tinha escrito na 1ª conclusão
  it("OS reaberta: começa pelo resumo que o técnico escreveu, diz de onde veio e troca pelo automático num toque", async () => {
    const escrito = "Troca da contatora e limpeza do dreno.\n4 equipamentos atendidos no local Bloco A.";
    await abrir(OS, CONFIG_APP_PADRAO, { resumoAnterior: escrito });
    expect(area().value).toBe(escrito);
    expect($("[data-resumo-escritorio]")!.getAttribute("data-resumo-origem")).toBe("anterior");
    expect(texto($("[data-resumo-anterior]"))).toBe("Resumo da conclusão anteriorUsar o automático");
    await clicar($("[data-trocar-resumo]"));
    expect(area().value).toBe(NOVO_FORMATO);
    expect($("[data-resumo-anterior]")).toBeNull();
  });

  it("OS reaberta sem mexer no resumo: vai o escrito antes", async () => {
    await abrir(OS, CONFIG_APP_PADRAO, { resumoAnterior: "Cliente pediu orçamento do dreno." });
    await clicar($("[data-confirmar-conclusao]"));
    expect(await concluidas()).toEqual([{ resumo: "Cliente pediu orçamento do dreno." }]);
  });

  it("OS reaberta cujo resumo era só o montado pelo app: vale o de agora, não o antigo", async () => {
    const antigo = NOVO_FORMATO.replace("3 equipamentos atendidos", "2 equipamentos atendidos");
    await abrir(OS, CONFIG_APP_PADRAO, { resumoAnterior: antigo });
    expect(area().value).toBe(NOVO_FORMATO);
    expect($("[data-resumo-anterior]")).toBeNull();
  });
});
