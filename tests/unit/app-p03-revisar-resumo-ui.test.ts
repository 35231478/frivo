// @vitest-environment happy-dom
/**
 * P-03 (varredura do app; decisão do Edione 08/12): "Conclusão obrigatória" (Configuracao.appConclusaoObrigatoria,
 * mesma coluna e mesmo nome) passa a significar "o técnico revisa o resumo que o app escreveu". Com o banco do
 * aparelho e o motor reais, SEM SINAL:
 *  - desligada (padrão de fábrica): o Concluir é o de sempre, sem marcação;
 *  - ligada: "Revisei o resumo" colado ao resumo; o botão só conclui com ela marcada ou com o texto editado; o resumo
 *    abre inteiro; desmarcar trava de novo; o texto já editado (rascunho no aparelho) conta como revisado;
 *  - o resumo do app mudou depois da revisão: pede de novo;
 *  - apagado, continua travando com "Escreva o resumo." (a regra de antes; o servidor confere de novo).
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
import { LINHAS_RESUMO_RECOLHIDO, linhasDoResumoAberto } from "@/lib/tecnico/conclusao-os";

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
type Eq = { id: string; titulo: string; ambiente: string | null; setor: string | null; respostas?: Record<string, unknown> };
const vinculo = (e: Eq) => {
  const respostas = (e.respostas ?? { i1: r({ status: "OK" }), i2: r({ status: "OK" }) }) as Record<string, { status: string | null }>;
  const fotos = Object.entries(respostas).filter(([, x]) => x.status === "ATENCAO").map(([itemId]) => ({ id: `f-${e.id}-${itemId}`, clientId: null, itemId, momento: null }));
  return {
    vinculoId: `v-${e.id}`, feito: true, observacao: null, equipamento: equip(e.id, e.titulo, e.ambiente, e.setor),
    itens: ITENS, respostas, fotos, formulario: null, faltas: vazio, completo: true,
  };
};
const execucao = (eqs: Eq[]) => ({
  atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
  bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [],
  equipamentos: eqs.map(vinculo),
  conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: eqs.length, naoAtendidos: 0, mensagem: null, dispensa: null },
});
const retrato = (eqs: Eq[]): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
    duracaoMin: 60, iniciadaEm: "2026-11-12T13:00:00.000Z", cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Preventiva",
    equipamentos: eqs.length, atendidos: 0, adicionais: 0, avisos: {},
  },
  execucao: execucao(eqs),
  equipamentosUnidade: eqs.map((e) => ({ ...equip(e.id, e.titulo, e.ambiente, e.setor), tipoEquipamentoId: "te1", qr: null })),
  checklistsPorTipo: { te1: ITENS }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);

const OS: Eq[] = [
  { id: "e1", titulo: "Split 1", ambiente: "Sala 101", setor: "Bloco A" },
  { id: "e2", titulo: "Split 2", ambiente: "Sala 102", setor: "Bloco A" },
];
// G1: o resumo do app escrito para o cliente (lib/relatorio-os/resumo-cliente)
const RESUMO_OS = ["2 equipamentos atendidos no local Bloco A.", "Nenhum problema registrado."].join("\n");
const LIGADA = { ...CONFIG_APP_PADRAO, conclusaoObrigatoria: true };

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
const botao = () => $<HTMLButtonElement>("[data-confirmar-conclusao]")!;
const marca = () => $<HTMLInputElement>("[data-marcar-revisado]");
async function escrever(el: HTMLTextAreaElement, v: string) {
  await act(async () => { el.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar(2);
}
const concluidas = async () => (await banco.fila()).filter((o) => o.tipo === "concluir").map((o: any) => o.dados);
const USUARIO = { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true };

async function abrir(eqs: Eq[] = OS, config = CONFIG_APP_PADRAO) {
  await banco.guardarRetrato(retrato(eqs), Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, fim: v.fim }) : null; }
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: USUARIO, config, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "os", "OS aberta");
  await esperar();
  if (!$("[data-concluir-atividade]")) await clicar($("[data-mais-acoes]"));
  await clicar($("[data-concluir-atividade]"));
  await esperarAte(() => !!area(), "Concluir aberto");
}

describe("P-03: Conclusão obrigatória = revisar o resumo (sem sinal)", () => {
  it("desligada (padrão de fábrica): sem a marcação, conclui como antes, com o resumo do app", async () => {
    expect(CONFIG_APP_PADRAO.conclusaoObrigatoria).toBe(false);
    await abrir();
    expect(area().value).toBe(RESUMO_OS);
    expect($("[data-revisar-resumo]")).toBeNull();
    expect(botao().disabled).toBe(false);
    await clicar(botao());
    expect(await concluidas()).toEqual([{ resumo: RESUMO_OS }]);
  });

  it("ligada: 'Revisei o resumo' colado ao resumo; sem ela não conclui; marcada, conclui com o resumo do app", async () => {
    await abrir(OS, LIGADA);
    expect(area().value).toBe(RESUMO_OS);
    const linha = $("[data-revisar-resumo]")!;
    expect(linha).toBeTruthy();
    expect(texto(linha)).toBe("Revisei o resumo");
    expect(linha.getAttribute("data-revisar-resumo")).toBe("falta");
    // logo depois do resumo
    expect($("[data-resumo-escritorio]")!.nextElementSibling).toBe(linha);
    expect(marca()!.checked).toBe(false);
    expect(botao().disabled).toBe(true);
    await clicar(botao());
    expect(await concluidas()).toEqual([]);
    await clicar(marca());
    expect(marca()!.checked).toBe(true);
    expect($("[data-revisar-resumo]")!.getAttribute("data-revisar-resumo")).toBe("ok");
    expect(botao().disabled).toBe(false);
    // sem frase de instrução nem "Escreva o resumo."
    expect($("[data-falta-resumo]")).toBeNull();
    await clicar(botao());
    expect(await concluidas()).toEqual([{ resumo: RESUMO_OS }]);
  });

  it("ligada: desmarcar trava de novo", async () => {
    await abrir(OS, LIGADA);
    await clicar(marca());
    expect(botao().disabled).toBe(false);
    await clicar(marca());
    expect(marca()!.checked).toBe(false);
    expect(botao().disabled).toBe(true);
  });

  it("ligada: editar o texto conta como revisado (a marcação aparece marcada) e conclui com o texto dele", async () => {
    await abrir(OS, LIGADA);
    const meu = `${RESUMO_OS}\nCliente pediu orçamento do dreno.`;
    await escrever(area(), meu);
    expect(marca()!.checked).toBe(true);
    expect(botao().disabled).toBe(false);
    await clicar(botao());
    expect(await concluidas()).toEqual([{ resumo: meu }]);
  });

  it("ligada: o texto já editado (rascunho no aparelho) volta revisado ao reabrir; o resumo do app sem edição pede de novo", async () => {
    await abrir(OS, LIGADA);
    await clicar(marca());
    desmontar();
    // só marcou: reabrir pede de novo (a marcação não fica guardada)
    await abrir(OS, LIGADA);
    expect(marca()!.checked).toBe(false);
    const meu = `${RESUMO_OS}\nSem acesso ao telhado.`;
    await escrever(area(), meu);
    desmontar();
    await abrir(OS, LIGADA);
    expect(area().value).toBe(meu);
    expect(marca()!.checked).toBe(true);
    expect(botao().disabled).toBe(false);
  });

  it("ligada: apagado, não conclui, a marcação some e aparece 'Escreva o resumo.'", async () => {
    await abrir(OS, LIGADA);
    await clicar(marca());
    await escrever(area(), "");
    expect(botao().disabled).toBe(true);
    expect($("[data-revisar-resumo]")).toBeNull();
    expect(texto($("[data-falta-resumo]"))).toBe("Escreva o resumo.");
    await escrever(area(), "Limpeza feita.");
    expect(marca()!.checked).toBe(true);
    expect(botao().disabled).toBe(false);
  });

  it("ligada: resumo longo, abre inteiro (com 'Recolher'); desligada, recolhido como antes", async () => {
    // G1: o resumo do app tem poucas linhas mesmo com muitos equipamentos; longo é o que o técnico escreveu
    const muitos: Eq[] = Array.from({ length: 15 }, (_, i) => ({ id: `m${i + 1}`, titulo: `Split ${i + 1}`, ambiente: `Sala ${i + 1}`, setor: i % 2 ? "Bloco B" : "Bloco A" }));
    const longo = Array.from({ length: 20 }, (_, i) => `Sala ${i + 1}: filtro lavado e dreno desobstruído.`).join("\n");
    localStorage.setItem("frivo:resumo-conclusao:aA", longo);
    await abrir(muitos, LIGADA);
    expect(Number(area().rows)).toBe(linhasDoResumoAberto(area().value));
    expect(Number(area().rows)).toBeGreaterThan(LINHAS_RESUMO_RECOLHIDO);
    expect(texto($("[data-ver-tudo-resumo]"))).toBe("Recolher");
    expect($("[data-ver-tudo-resumo]")!.getAttribute("aria-expanded")).toBe("true");
    desmontar();
    localStorage.setItem("frivo:resumo-conclusao:aA", longo);
    await abrir(muitos);
    expect(Number(area().rows)).toBe(LINHAS_RESUMO_RECOLHIDO);
    expect(texto($("[data-ver-tudo-resumo]"))).toBe("Ver tudo");
  });
});

describe("P-03: o resumo do app mudou depois da revisão", () => {
  it("sem edição, a revisão vale para o texto revisado: mudou, pede de novo", async () => {
    const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
    const { ModalConcluir } = await import("@/components/tecnico/execucao");
    const concluiu: string[] = [];
    const desenhar = async (eqs: Eq[]) => {
      const x = execucao(eqs) as any;
      await act(async () => {
        root!.render(createElement(ProvedorTecnico, { usuario: USUARIO, config: LIGADA, motorPronto: motor,
          children: createElement(ModalConcluir, { x, onFechar() {}, onConcluir(resumo: string) { concluiu.push(resumo); } }) }));
      });
      await esperar();
    };
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await desenhar(OS);
    expect(area().value).toBe(RESUMO_OS);
    await clicar(marca());
    expect(botao().disabled).toBe(false);
    // o Split 2 entrou em atenção (ex.: gravado de outro aparelho): o resumo do app acompanha e a revisão volta a faltar
    await desenhar(OS.map((e) => (e.id === "e2" ? { ...e, respostas: { i1: r({ status: "OK" }), i2: r({ status: "ATENCAO", observacao: "bandeja com lodo" }) } } : e)));
    expect(area().value).not.toBe(RESUMO_OS);
    expect(area().value).toContain("1 equipamento em atenção: Sala 102 (bandeja com lodo).");
    expect(marca()!.checked).toBe(false);
    expect(botao().disabled).toBe(true);
    await clicar(marca());
    await clicar(botao());
    expect(concluiu).toEqual([area().value]);
  });
});
