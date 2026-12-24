// @vitest-environment happy-dom
/**
 * App do técnico (PR4) — a TELA CONCLUIR, com o banco do aparelho e o motor reais:
 *  - o resumo em números e os horários (início gravado, término agora): nada a digitar;
 *  - o resumo AUTOMÁTICO já escrito no campo (o técnico confere; corrigido, vale o dele);
 *  - concluída: a PRÓXIMA PARADA do dia a um toque (a lista do Meu dia guardada no aparelho).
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

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/imagem-cliente", async () => {
  const { vi: v } = await import("vitest");
  return {
    FOTO_GALERIA: { ladoMax: 1280, qualidade: 0.8 },
    reduzirImagem: v.fn(async (f: Blob) => ({ imagem: { dataUrl: "data:image/jpeg;base64,/9j/FOTO", largura: 10, altura: 10, bytes: f.size }, qualidade: {} })),
    aplicarMarcaDagua: async (d: string) => d,
    dataUrlParaArquivo: (_d: string, nome: string) => new File([new Uint8Array([1])], nome, { type: "image/jpeg" }),
  };
});

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
const ok = (id: string, texto: string, ordem: number) => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null });
const ITENS = [ok("i1", "Limpeza dos filtros", 1), ok("i2", "Dreno e bandeja", 2),
  { id: "m1", texto: "Pressão de sucção", tipoResposta: "MEDICAO", unidade: "psi", ordem: 3, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: 115, valorMax: 140 }];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca", tag: null, numeroSerie: null, local: "Sala", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });
let fotosEqA: unknown[] = [];
let respostasEqA: Record<string, unknown> = {};
const retrato = (): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
    duracaoMin: 60, iniciadaEm: "2026-11-12T13:00:00.000Z", cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Preventiva", equipamentos: 2, atendidos: 0, adicionais: 0, avisos: {},
  },
  execucao: {
    atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
    bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [],
    equipamentos: [
      { vinculoId: "v-eqA", feito: true, observacao: null, equipamento: equip("eqA", "Split Sala 1"), itens: ITENS, respostas: respostasEqA, fotos: fotosEqA, formulario: null, faltas: vazio, completo: true },
      { vinculoId: "v-eqB", feito: true, observacao: null, equipamento: equip("eqB", "Split Sala 2"), itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: true },
    ],
    conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 2, naoAtendidos: 0, mensagem: null, dispensa: null },
  },
  equipamentosUnidade: [{ ...equip("eqA", "Split Sala 1"), tipoEquipamentoId: "te1", qr: null }, { ...equip("eqB", "Split Sala 2"), tipoEquipamentoId: "te1", qr: null }],
  checklistsPorTipo: { te1: ITENS }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
  fotosEqA = [];
  const r = (extra: object) => ({ status: null, observacao: null, valor: null, unidade: null, audio: false, audioId: null, ...extra });
  respostasEqA = { i1: r({ status: "OK" }), i2: r({ status: "OK" }), m1: r({ valor: 95, unidade: "psi" }) };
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
const digitar = async (el: HTMLInputElement | null, v: string) => {
  expect(el).toBeTruthy();
  await act(async () => { el!.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar(2);
};
const sair = async (el: HTMLElement) => { await act(async () => { el.blur(); el.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); }); await esperar(); };
async function foto(input: Element | null) {
  expect(input).not.toBeNull();
  await act(async () => {
    Object.defineProperty(input, "files", { configurable: true, value: [new File([new Uint8Array([1, 2, 3])], "foto.jpg", { type: "image/jpeg" })] });
    input!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
const fila = () => banco.fila();

async function abrir(e = "", config = CONFIG_APP_PADRAO) {
  await banco.guardarRetrato(retrato(), Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, fim: v.fim }) : null; }
  window.history.replaceState(null, "", `/tecnico?ver=os&a=aA${e ? `&e=${e}` : ""}`);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "os", "OS aberta");
  await esperar();
}

const cartao = (atividadeId: string, hora: string, cliente: string) => ({ ...retrato().cartao, atividadeId, osId: `os-${atividadeId}`, osNumero: `OS-${atividadeId}`, hora, cliente, status: "AGENDADA" });
const guardarDia = (...cartoes: unknown[]) => banco.gravar("meuDia", { dados: { tecnico: { id: "uT", nome: "Técnico" }, dia: HOJE, atividades: cartoes, anteriores: [] }, baixadoEm: Date.now() });
// G1: o resumo escrito para o cliente (lib/relatorio-os/resumo-cliente): o que foi feito e onde, o resultado (sem a
// situação informada, "sem problema registrado") e o problema com o que foi encontrado (a medição fora da faixa)
const AUTOMATICO = [
  "2 equipamentos atendidos no local Sala.",
  "1 equipamento sem problema registrado.",
  "1 equipamento em atenção: Split Sala 1, Sala (pressão de sucção fora do esperado).",
].join("\n");
const area = () => $<HTMLTextAreaElement>("[role=dialog] textarea")!;
async function escrever(el: HTMLTextAreaElement, v: string) {
  await act(async () => { el.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar(2);
}
const concluir = async () => (await fila()).filter((o) => o.tipo === "concluir").map((o: any) => o.dados);

describe("tela Concluir", () => {
  it("resumo em números, horários e o resumo automático já escrito: conclui em 2 toques com o texto do app", async () => {
    await abrir();
    await clicar($("[data-concluir-atividade]"));
    // g2-45: a contagem saiu (o resumo começa pelo que foi feito: "2 equipamentos atendidos"); os horários numa linha
    expect($("[data-numeros-conclusao]")).toBeNull();
    expect(texto($("[data-horarios-conclusao]"))).toBe("10:00–12:00 · 2h");
    expect(area().value).toBe(AUTOMATICO);
    expect(Number(area().rows)).toBe(8); // o resumo inteiro à vista para conferir
    // Sem o parágrafo "O app escreveu o resumo…": só o rótulo do campo
    expect($("[data-resumo-automatico]")).toBeNull();
    expect(texto($("[data-resumo-escritorio]"))).not.toMatch(/O app escreveu|Confira/);
    expect($("[data-resumo-escritorio]")!.hasAttribute("data-resumo-editado")).toBe(false);
    expect($("[data-termino]")).toBeNull(); // tempo normal: nada a escolher
    await clicar($("[data-confirmar-conclusao]"));
    expect(await concluir()).toEqual([{ resumo: AUTOMATICO }]);
  });

  it("o técnico corrige o resumo: vale o dele (marcado como editado)", async () => {
    await abrir();
    await clicar($("[data-concluir-atividade]"));
    await escrever(area(), "Pressão baixa no Split Sala 1: avisar o cliente sobre o vazamento.");
    expect($("[data-resumo-escritorio]")!.hasAttribute("data-resumo-editado")).toBe(true);
    await clicar($("[data-confirmar-conclusao]"));
    expect(await concluir()).toEqual([{ resumo: "Pressão baixa no Split Sala 1: avisar o cliente sobre o vazamento." }]);
  });

  it("botão apagado: diz o que falta e leva até lá (o horário de término fica no alto, fora da tela)", async () => {
    vi.setSystemTime(MEIO_DIA + 20 * 3600_000); // aberta desde ontem: pede o horário de término
    await abrir();
    await clicar($("[data-concluir-atividade]"));
    await clicar($$("[data-termino] [role=radio]").at(-1)); // Outro horário
    if ($<HTMLInputElement>("[data-termino-outro] input")!.value) await digitar($<HTMLInputElement>("[data-termino-outro] input"), "");
    expect($<HTMLButtonElement>("[data-confirmar-conclusao]")!.disabled).toBe(true);
    const falta = $("[data-falta-na-folha]");
    expect(texto(falta)).toBe("Falta: horário de término");
    const idas: Element[] = [];
    (Element.prototype as any).scrollIntoView = function () { idas.push(this); };
    await clicar(falta);
    expect(idas).toContain($("[data-termino]"));
    await clicar($$("[data-termino] [role=radio]").at(-2));
    expect($("[data-falta-na-folha]")).toBeNull();
    expect($<HTMLButtonElement>("[data-confirmar-conclusao]")!.disabled).toBe(false);
  });

  it("concluída: a próxima parada do Meu dia a um toque (a seguinte que não está encerrada)", async () => {
    await guardarDia(cartao("aZ", "08:00", "Cliente Já Feito"), { ...cartao("aA", "09:00", "Cliente Exemplo") }, cartao("aB", "14:00", "Cliente Seguinte"));
    // aZ foi concluída neste aparelho (a enviar): a situação do aparelho manda
    await banco.guardarRetrato({ ...retrato(), cartao: { ...retrato().cartao, atividadeId: "aZ" }, execucao: { ...retrato().execucao, atividade: { ...retrato().execucao.atividade, id: "aZ" } } } as any, Date.now());
    await act(async () => { await motor.registrar([{ tipo: "concluir", atividadeId: "aZ", dados: {} }]); });
    await abrir();
    expect($("[data-proxima-parada]")).toBeNull(); // em andamento: ainda não
    await clicar($("[data-concluir-atividade]"));
    await clicar($("[data-confirmar-conclusao]"));
    await esperarAte(() => !!$("[data-proxima-parada]"), "próxima parada");
    const p = $("[data-proxima-parada]")!;
    expect(p.getAttribute("data-proxima-parada")).toBe("aB");
    expect(texto(p)).toContain("14:00");
    expect(texto(p)).toContain("Cliente Seguinte");
    expect(texto(p)).toContain("OS-aB");
    // g2-54 (com o g1-54 publicado): título de grupo em caixa de frase, sem pino, botão secundário padrão (sem a borda dupla)
    expect(texto(p.querySelector("h2"))).toBe("Próxima parada");
    expect(p.querySelector("h2")!.className).not.toContain("uppercase");
    expect($("[data-ir-proxima-parada]")!.className).not.toContain("border-2");
    expect(p.querySelector("svg")).toBeNull();
    await clicar($("[data-ir-proxima-parada]"));
    expect(new URLSearchParams(window.location.search).get("a")).toBe("aB");
  });

  it("concluída com a lista rolada: a tela vai ao cartão da conclusão, com a assinatura logo abaixo; o resumo cortado sem o ponto final", async () => {
    await abrir();
    await clicar($("[data-concluir-atividade]"));
    const idas: Element[] = [];
    (Element.prototype as any).scrollIntoView = function () { idas.push(this); };
    await clicar($("[data-confirmar-conclusao]"));
    await esperarAte(() => idas.includes($("[data-atividade-concluida]")!), "a tela vai à conclusão");
    const p = $("[data-resumo-concluida]")!;
    expect(p.className).toContain("line-clamp-2");
    expect(p.textContent!.split("\n")[0]).toBe("2 equipamentos atendidos no local Sala");
    await clicar($("[data-ver-tudo-concluida]"));
    expect(p.textContent).toBe(AUTOMATICO);
  });

  it("concluída e nada mais no dia: diz isso, com o atalho para o Meu dia", async () => {
    await guardarDia(cartao("aA", "09:00", "Cliente Exemplo"));
    await abrir();
    await clicar($("[data-concluir-atividade]"));
    await clicar($("[data-confirmar-conclusao]"));
    await esperarAte(() => !!$("[data-proxima-parada]"), "próxima parada");
    expect($("[data-proxima-parada]")!.getAttribute("data-proxima-parada")).toBe("nenhuma");
    expect(texto($("[data-proxima-parada]"))).toContain("Nenhuma outra OS hoje.");
  });
});

describe("tela Concluir: resumo obrigatório na empresa", () => {
  // P-03: a chave passou a exigir a REVISÃO do resumo do app: sem digitar, um toque em "Revisei o resumo" libera
  it("o resumo do app vale como resumo: conclui sem digitar, depois de 'Revisei o resumo'; apagado, trava como antes", async () => {
    await abrir("", { ...CONFIG_APP_PADRAO, conclusaoObrigatoria: true });
    await clicar($("[data-concluir-atividade]"));
    expect(($("[data-confirmar-conclusao]") as HTMLButtonElement).disabled).toBe(true);
    await clicar($("[data-marcar-revisado]"));
    expect(($("[data-confirmar-conclusao]") as HTMLButtonElement).disabled).toBe(false);
    await escrever(area(), "");
    expect(($("[data-confirmar-conclusao]") as HTMLButtonElement).disabled).toBe(true);
    expect($("[data-falta-resumo]")).toBeTruthy();
  });
});

describe("tela Concluir: sem a lista do dia", () => {
  it("o Meu dia nunca baixou neste aparelho: a próxima parada não aparece (nada de 'fim do dia' falso)", async () => {
    await abrir();
    await clicar($("[data-concluir-atividade]"));
    await clicar($("[data-confirmar-conclusao]"));
    await esperar(10);
    expect($("[data-aceite-app], [data-vista='os']")).toBeTruthy();
    expect($("[data-proxima-parada]")).toBeNull();
  });
});
