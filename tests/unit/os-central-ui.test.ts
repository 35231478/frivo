// @vitest-environment happy-dom
/**
 * Central da OS — a tela de detalhe num DOM de verdade:
 *  - cabeçalho (ficha da OS, parte 1 do redesenho): a situação numa frase (status pelos fatos, atraso à parte), a
 *    trilha mínima Aberta→…→Faturada, cliente/local, prazo no DIA certo (fuso de Brasília), a próxima ação de quem
 *    olha e o "Também falta"; o ajuste à mão e o cancelar no menu "Mais" (os 4 números-chave saíram);
 *  - 5 abas (Atividades virou um PAINEL sempre visível ao lado), links antigos (?aba=prazos/orcamentos/…)
 *    caem na aba que as absorveu, as etapas com prazo vivem no Resumo; "O que falta" leva à aba (ou ao painel) onde se resolve;
 *  - ajuste manual discreto (sem Cancelar, Concluir só com permissão), aviso quando diverge dos
 *    fatos com quem/quando e "Voltar ao automático"; sem permissão de editar, nada disso aparece;
 *  - prazo da atividade: chip de atraso, edição em dd/mm/aaaa que vai como AAAA-MM-DD.
 */
process.env.TZ = "America/Sao_Paulo";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {}, back: nav.back }),
  usePathname: () => "/ordens/os1", useSearchParams: () => new URLSearchParams(),
}));
// canvas de assinatura não existe no happy-dom (o quadro em si é testado em os-aceite-ui)
vi.mock("react-signature-canvas", async () => {
  const React = await import("react");
  return { default: React.forwardRef((p: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({ isEmpty: () => true, clear: () => {}, getCanvas: () => ({ toDataURL: () => "" }), toData: () => [] }));
    return React.createElement("canvas", { ...p.canvasProps });
  }) };
});

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await Promise.all([import("@/components/os/os-detalhe"), import("@/components/providers/permissoes-provider")]);
}, 120_000);

beforeEach(() => {
  chamadas.length = 0;
  nav.refresh.mockClear();
  respostas = {};
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-30T15:00:00Z") }); // 30/10 12h em Brasília
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: metodo === "GET" ? [] : {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); });
// o painel rola até si com scrollIntoView (o happy-dom não tem): um espião
const rolagens: string[] = [];
beforeEach(() => { rolagens.length = 0; (HTMLElement.prototype as any).scrollIntoView = function () { rolagens.push(this.getAttribute("data-painel-atividades") !== null ? "painel" : "outro"); }; });

async function montar(os: any, abaInicial?: string, permissoes: Permissoes = permissoesTotais(), agendarInicial = false, editarVisita?: string) {
  const [{ OsDetalhe }, { PermissoesProvider }] = await Promise.all([import("@/components/os/os-detalhe"), import("@/components/providers/permissoes-provider")]);
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(OsDetalhe, { os, abaInicial, agendarInicial, editarVisita }) })); });
  await esperar();
}
const esperarTique = () => act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); });
/** Um tique e, se uma aba da OS ainda está chegando (as abas fora da Geral vêm em arquivo à parte: next/dynamic), espera
 *  ela montar. O que cada teste confere não muda: só não confere antes de a aba existir */
const esperar = async () => {
  await esperarTique();
  for (let i = 0; i < 200 && caixa?.querySelector("[data-carregando-aba]"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  if (caixa?.querySelector("[data-carregando-aba]")) throw new Error("a aba da OS não carregou em 2 s");
  await esperarTique();
};
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)] as HTMLElement[];
const texto = (sel: string) => ($(sel)?.textContent ?? "").replace(/\s+/g, " ").trim();
/** As datas da ficha (coluna da direita): { rótulo: valor } — o prazo vale pelo dia (a pílula fica ao lado) */
const datasDoResumo = () => Object.fromEntries($$("[data-cartao='datas'] dt").map((dt) => {
  const dd = dt.nextElementSibling;
  return [dt.textContent, (dd?.querySelector("[data-dia]") ?? dd)?.textContent];
}));
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
/** Os cartões das atividades vêm fechados, como no Field: "Ver o atendimento" abre */
const abrirCartoes = async (...ids: string[]) => {
  for (const id of ids) {
    const b = $(`[data-abrir-atividade='${id}']`);
    if (b?.getAttribute("aria-expanded") !== "true") await clicar(b);
  }
};
/** O menu "Mais" abre num portal (fora da caixa): procura no documento */
const doMenu = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const abrirMais = () => clicar($("[data-mais-acoes]"));
const frase = () => texto("[data-frase-situacao]");
const trilha = () => $$("[data-trilha-os] [data-etapa]").map((i) => [i.getAttribute("data-etapa"), i.getAttribute("data-estado")]);
/** OS aberta no jeito do Field (parte 1): as abas; das seções recolhidas, fica "Prazos e etapas", na Geral */
const abaAtiva = () => $("[data-aba-os][aria-selected='true']")?.getAttribute("data-aba-os") ?? null;
const abas = () => $$("[data-aba-os]").map((b) => b.getAttribute("data-aba-os"));
const abrirAba = (id: string) => clicar($(`[data-aba-os='${id}']`));
const secoesAbertas = () => $$("[data-secao-os][data-aberta]").map((x) => x.getAttribute("data-secao-os"));
const abrirSecao = (id: string) => clicar($(`[data-abrir-secao='${id}']`));
const alertaDaSecao = (id: string) => !!$(`[data-secao-os='${id}'] [data-alerta-secao]`);
const resumoDaSecao = (id: string) => texto(`[data-secao-os='${id}'] [data-resumo-secao]`);
async function escolher(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
}

const tec = { id: "t1", nome: "João Silva" };
const atividade = (id: string, extra: Record<string, unknown> = {}) => ({
  id, titulo: `Atividade ${id}`, status: "AGENDADA", dataAgendada: null, prazo: null, duracaoMin: null, observacao: null, resumo: null,
  tipoOs: null, tipoOsId: null, tecnicoId: "t1", tecnico: tec, equipe: null, tecnicosEquipe: [{ tecnico: tec }], veiculo: null, equipamentos: [], respostas: [], ...extra,
});
const fixture = (extra: Record<string, unknown> = {}) => ({
  id: "os1", numero: "OS-2026-0301", chamadoNumero: null, origem: "INTERNA", status: "AGENDADA", statusManual: false, prioridade: "ALTA",
  cliente: { id: "c1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Hospital Santa Clara" },
  unidade: { id: "un1", nome: "Bloco B", cidade: "Florianópolis", estado: "SC" }, unidadeId: "un1", contrato: null,
  responsavel: { id: "u1", nome: "Ana Gestora" }, criadoPor: { id: "u1", nome: "Ana Gestora" },
  criadoEm: "2026-10-20T13:00:00.000Z", previsaoConclusao: "2026-10-28T00:00:00.000Z", prazoExecucao: "2026-10-28T00:00:00.000Z", dataInicio: null, dataConclusao: null,
  descricao: "Manutenção corretiva nos splits do bloco B", observacoes: null,
  atividades: [
    atividade("a1", { status: "CONCLUIDA", equipamentos: [{ feito: true }, { feito: true }], resumo: "Filtros limpos" }),
    atividade("a2", { status: "EM_ANDAMENTO", prazo: "2026-10-27T00:00:00.000Z", equipamentos: [{ feito: true }, { feito: false }] }),
    atividade("a3", { status: "CANCELADA", prazo: "2026-10-01T00:00:00.000Z" }), // encerrada: prazo antigo não vira atraso
  ],
  itensOrcamento: [{ id: "io1", descricao: "Capacitor", quantidade: 1, valorUnitario: 200, valorTotal: 200 }],
  orcamentos: [{ orcamento: { id: "orc1", codigo: "ORC-0007", nome: "Troca de compressor", status: "APROVADO", totalGeral: 1000, criadoEm: "2026-10-21T13:00:00Z", validadeEm: null, tokenPublico: "tk" } }],
  medicoes: [], anexos: [], servicosAdicionais: [], prazos: [{ id: "p1", status: "ATRASADO" }],
  historico: [
    { id: "h1", acao: "Status automático", detalhes: "ABERTA → AGENDADA", criadoEm: "2026-10-20T13:00:00Z", usuario: { nome: "Ana Gestora" } },
  ],
  ...extra,
});

describe("cabeçalho-resumo da OS", () => {
  it("a situação numa frase (status pelos FATOS, atraso à parte), trilha mínima, cliente/local, prazo no dia certo; sem os números-chave", async () => {
    await montar(fixture());
    expect($("[data-cabecalho-os] h1")?.textContent).toBe("OS-2026-0301");
    // gravado AGENDADA, mas há atividade em andamento: diz Em execução (sem ajuste manual)
    expect($("[data-status-os]")?.getAttribute("data-status-os")).toBe("EM_ANDAMENTO");
    expect(frase()).toBe("Em execução · 1 de 2 visitas concluídas · atrasada 2 dias"); // a cancelada não conta
    expect($("[data-atraso-os]")?.className).toContain("text-atrasado-texto");
    expect($("[data-status-manual]")).toBeNull();
    expect(trilha()).toEqual([["ABERTA", "feito"], ["AGENDADA", "feito"], ["EM_ANDAMENTO", "atual"], ["CONCLUIDA", "futuro"], ["FATURADA", "futuro"]]);
    // igual ao Field: o cliente e o local saem do topo e vão para Dados do cliente; a prioridade, para Mais informações
    expect($("[data-cabecalho-os] [data-cliente-os]")).toBeNull();
    expect(texto("[data-ficha-cliente] [data-cliente-os]")).toBe("Hospital Santa Clara");
    expect(texto("[data-ficha-cliente] [data-local-os]")).toContain("Bloco B");
    expect(texto("[data-prioridade-os]")).toContain("Alta");
    // a linha solta embaixo do cabeçalho (responsável, prazo, selos) saiu: é da ficha (cartão Cliente e local / Datas)
    expect($("[data-cabecalho-os] [data-responsavel-cabecalho]")).toBeNull();
    expect($("[data-cabecalho-os] [data-prazo-os]")).toBeNull();
    expect(texto("[data-cartao='informacoes'] [data-responsavel-cabecalho]")).toContain("Ana Gestora");
    // 28/10 (e não 27/10, o erro do fuso); o atraso está na frase
    expect(texto("[data-cartao='datas'] [data-prazo-os] [data-dia]")).toBe("28/10/2026");
    expect($("[data-prazo-os]")?.getAttribute("data-prazo-os")).toBe("ATRASADO");
    // saíram: os 4 números-chave, a barra de etapas com texto e a linha de ajuste à mão
    expect([$("[data-numeros-chave]"), $("[data-barra-progresso]"), $("[data-numero]")]).toEqual([null, null, null]);
    // em execução, nada a decidir: "Acompanhar" para quem opera; o resto em "Também falta" (o atraso da OS já está na frase)
    expect($("[data-proxima-acao]")?.getAttribute("data-proxima-acao")).toBe("acompanhar");
    expect(texto("[data-abrir-tambem-falta]")).toBe("Também falta (1)");
    await clicar($("[data-abrir-tambem-falta]"));
    expect($$("[data-tambem-falta-item]").map((b) => b.getAttribute("data-tambem-falta-item"))).toEqual(["sla-atrasado"]); // a visita em andamento não é atraso
    // Leva F: ao rolar, o topo fica preso (desktop), com fundo sólido, encostado no topo da área que rola
    const presa = $("[data-cabecalho-os]")!;
    expect(presa.className.split(/\s+/)).toEqual(expect.arrayContaining(["md:sticky", "md:-top-6", "z-20", "bg-surface-page", "border-b"]));
    expect(presa.className).not.toMatch(/bg-surface-page\/|backdrop-blur|(^|\s)sticky/);
    expect(presa.parentElement?.hasAttribute("data-os-central")).toBe(true);
  });

  it("PRAZO × DATA PREVISTA (1): prevista para 28/10 (já passou), mas com prazo 05/11 — NÃO está atrasada; a ficha mostra as duas datas", async () => {
    await montar(fixture({ prazoExecucao: "2026-11-05T00:00:00.000Z", prazos: [], atividades: [atividade("a1", { dataAgendada: "2026-11-02T13:00:00Z" })] }));
    expect($("[data-prazo-os]")?.getAttribute("data-prazo-os")).toBe("NO_PRAZO");
    expect(texto("[data-prazo-os] [data-dia]")).toBe("05/11/2026");
    expect($("[data-atraso-os]")).toBeNull();
    expect(alertaDaSecao("prazos")).toBe(false);
    expect(datasDoResumo()).toMatchObject({ "Data prevista": "28/10/2026", Prazo: "05/11/2026" });
    await abrirSecao("prazos");
    expect($$("[data-cartao='prazos'] [data-linha-prazo]").map((l) => [l.getAttribute("data-linha-prazo"), l.textContent])).toEqual([["NO_PRAZO", expect.stringMatching(/^Prazo da OS05\/11\/2026/)]]);
  });

  it("PRAZO × DATA PREVISTA (2): prevista para 05/11 (ainda vem), mas o prazo era 28/10 — ATRASADA 2 dias em 30/10", async () => {
    await montar(fixture({ previsaoConclusao: "2026-11-05T00:00:00.000Z", prazoExecucao: "2026-10-28T00:00:00.000Z", prazos: [], atividades: [atividade("a1", { dataAgendada: "2026-11-02T13:00:00Z" })] }));
    expect(texto("[data-prazo-os] [data-dia]")).toBe("28/10/2026");
    expect(texto("[data-atraso-os]")).toBe("atrasada 2 dias");
    expect(resumoDaSecao("prazos")).toBe("Prazo da OS: atrasada 2 dias");
    expect(alertaDaSecao("prazos")).toBe(true);
    expect(datasDoResumo()).toMatchObject({ "Data prevista": "05/11/2026", Prazo: "28/10/2026" });
  });

  it("lapidação: Mais informações fechada só repete o prazo quando venceu; em dia, ele fica em Dados da OS", async () => {
    const resumo = () => texto("[data-recolhido='mais-informacoes'] > [data-abrir-recolhido]");
    await montar(fixture({ previsaoConclusao: "2026-11-05T00:00:00.000Z", prazoExecucao: "2026-10-28T00:00:00.000Z", prazos: [], atividades: [atividade("a1", { dataAgendada: "2026-11-02T13:00:00Z" })] }));
    expect(resumo()).toBe("Mais informaçõesPrazo da OS: atrasada 2 dias");
    act(() => root.unmount()); caixa.remove();
    await montar(fixture({ prazoExecucao: "2026-11-05T00:00:00.000Z", prazos: [], atividades: [atividade("a1", { dataAgendada: "2026-11-02T13:00:00Z" })] }));
    expect(resumo()).toBe("Mais informações");
    expect(texto("[data-prazo-dados-os]")).toContain("05/11/2026");
  });

  it("ATRASO JUSTIFICADO: a ficha ganha o selo com o motivo, e a OS continua aparecendo atrasada; sem justificativa, sem selo", async () => {
    await montar(fixture({ prazos: [], atrasoJustificadoMotivo: "CLIENTE_AUSENTE", atrasoJustificadoObs: "Portaria fechada", atrasoJustificadoEm: "2026-10-29T15:00:00.000Z", atrasoJustificadoPor: { id: "u1", nome: "Ana Gestora" } }));
    expect(texto("[data-selo-justificado]")).toBe("Atraso justificado: cliente ausente");
    expect($("[data-selo-justificado]")?.getAttribute("data-selo-justificado")).toBe("CLIENTE_AUSENTE");
    expect($("[data-selo-justificado]")?.closest("[data-prazo-os]")).toBeTruthy();
    expect(texto("[data-atraso-os]")).toBe("atrasada 2 dias"); // justificar não esconde o atraso
    expect(alertaDaSecao("prazos")).toBe(true);
    // o cartão Prazos (seção Prazos e etapas) mostra quem justificou
    await abrirSecao("prazos");
    expect(texto("[data-cartao='prazos'] [data-motivo-atraso]")).toBe("Cliente ausente");
    expect(texto("[data-cartao='prazos'] [data-autor-atraso]")).toContain("Ana Gestora · 29/10/2026");
  });

  it("OS antiga (sem prazo próprio): o prazo é o dia previsto; com a visita já começada, não está atrasada", async () => {
    await montar(fixture({ prazos: [], prazoExecucao: null }));
    expect($("[data-prazo-os]")?.getAttribute("data-prazo-os")).toBe("EM_ANDAMENTO");
    act(() => root.unmount()); caixa.remove();
    await montar(fixture({ prazos: [], prazoExecucao: null, atividades: [atividade("a1", { dataAgendada: "2026-10-28T13:00:00Z" })] }));
    // atrasada e NÃO justificada: nada de selo de justificativa
    expect($("[data-selo-justificado]")).toBeNull();
    expect(datasDoResumo()).toMatchObject({ "Data prevista": "28/10/2026", Prazo: "28/10/2026" });
    expect($("[data-prazo-os]")?.getAttribute("data-prazo-os")).toBe("ATRASADO");
  });

  it("Faturada: concluída com medição e conta paga", async () => {
    await montar(fixture({
      status: "CONCLUIDA",
      atividades: [atividade("a1", { status: "CONCLUIDA", equipamentos: [{ feito: true }] })],
      medicoes: [{ id: "m1", numero: "MED-1", status: "APROVADA", valorTotal: 1200, criadoEm: "2026-10-29T13:00:00Z", tokenPublico: "t", contasReceber: [{ status: "RECEBIDO", dataVencimento: "2026-10-29T00:00:00Z", valor: 1200 }] }],
    }));
    expect($("[data-status-os]")?.getAttribute("data-status-os")).toBe("FATURADA");
    expect(trilha().map(([, e]) => e)).toEqual(["feito", "feito", "feito", "feito", "feito"]);
    // quem vê o financeiro lê a situação do pagamento na frase
    expect(frase()).toBe("Faturada em 29/10 · pago");
    // faturada e paga: nenhum botão em destaque; o que ainda falta (a etapa atrasada da fixture) fica em "Também falta"
    expect($("[data-proxima-acao]")?.getAttribute("data-proxima-acao")).toBe("");
    expect($("[data-acao-principal]")).toBeNull();
    await clicar($("[data-abrir-tambem-falta]"));
    expect(Array.from(document.querySelectorAll("[data-tambem-falta-item]")).map((x) => x.getAttribute("data-tambem-falta-item"))).toEqual(["sla-atrasado"]);
  });

  it("ajuste manual atrás dos fatos: a barra mostra o ajustado (Aberta) e avisa", async () => {
    await montar(fixture({ status: "ABERTA", statusManual: true }));
    expect($("[data-status-os]")?.getAttribute("data-status-os")).toBe("ABERTA");
    expect($("[data-trilha-os] [data-estado='atual']")?.getAttribute("data-etapa")).toBe("ABERTA");
    expect(frase()).toContain("Aberta · ajustado à mão");
    expect($("[data-aviso-manual]")).toBeTruthy();
  });

  it("depois do router.refresh() (nova OS do servidor) o cabeçalho acompanha", async () => {
    const os = fixture();
    await montar(os);
    expect($("[data-status-os]")?.getAttribute("data-status-os")).toBe("EM_ANDAMENTO");
    const { OsDetalhe } = await import("@/components/os/os-detalhe");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const nova = fixture({ status: "CONCLUIDA", atividades: [atividade("a1", { status: "CONCLUIDA", equipamentos: [{ feito: true }] })] });
    await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(OsDetalhe, { os: nova }) })); });
    await esperar();
    expect($("[data-status-os]")?.getAttribute("data-status-os")).toBe("CONCLUIDA");
    // concluída: quem fatura vê "Faturar" no topo
    expect($("[data-proxima-acao]")?.getAttribute("data-proxima-acao")).toBe("faturar");
  });

  it("cancelada: a frase diz, sem trilha; Reabrir é a ação; o Mais não oferece ajuste nem cancelar", async () => {
    await montar(fixture({ status: "CANCELADA", historico: [{ id: "h9", acao: "OS cancelada", detalhes: "cliente desistiu", criadoEm: "2026-10-29T13:00:00Z", usuario: { nome: "Ana Gestora" } }] }));
    expect($("[data-trilha-os]")).toBeNull();
    expect(frase()).toBe("Cancelada em 29/10 por Ana Gestora · cliente desistiu");
    expect($("[data-proxima-acao]")?.getAttribute("data-proxima-acao")).toBe("reabrir");
    expect(texto("[data-acao-principal='reabrir']")).toContain("Reabrir");
    // numa OS cancelada o "Mais opções" só tem o do Field que vale sempre (Imprimir e Abrir relatório): sem ajuste, sem cancelar
    await abrirMais();
    expect(doMenu("[data-mais-abrir-relatorio]")).toBeTruthy();
    // Linha 37 (decisão de 23/12): Imprimir no Mais opções, como no Field, além do "Exportar em PDF" do topo
    expect(doMenu("[data-mais-imprimir]")?.getAttribute("href")).toBe("/ordens/os1/relatorio?imprimir=1");
    expect($("[data-exportar-pdf]")?.getAttribute("href")).toBe("/ordens/os1/relatorio");
    expect(doMenu("[data-mais-arquivar-atividades]")).toBeNull();
    expect(doMenu("[data-ajustar-status]")).toBeNull();
    expect(doMenu("[data-mais-cancelar]")).toBeNull();
    expect($$("[data-alerta-secao]")).toHaveLength(0);
  });
});

describe("parte 1b: a OS num painel por cima da lista, com o X", () => {
  beforeEach(() => { nav.push.mockClear(); nav.back.mockClear(); });

  it("aberta por um link: painel no modo direto, o X no lugar da seta (celular) e no canto (computador), e leva à lista", async () => {
    await montar(fixture());
    expect($("[data-painel-os]")?.getAttribute("data-painel-os")).toBe("direto");
    expect($("[data-painel-os] [role='dialog']")?.getAttribute("aria-label")).toBe("Ordem de serviço OS-2026-0301");
    // a seta de voltar saiu: quem fecha é o X
    expect($("[data-cabecalho-os] a[href='/ordens']")).toBeNull();
    expect($$("[data-fechar-painel-os]").map((b) => b.getAttribute("data-fechar-painel-os"))).toEqual(["celular", "tela"]);
    expect($("[data-fechar-painel-os='celular']")?.className).toContain("md:hidden");
    expect($("[data-fechar-painel-os='tela']")?.className).toContain("hidden md:inline-flex");
    await clicar($("[data-fechar-painel-os='tela']"));
    expect(nav.push).toHaveBeenCalledWith("/ordens");
    expect(nav.back).not.toHaveBeenCalled();
  });

  it("aberta pela lista: a lista por baixo fica inerte e parada; o X volta no histórico e devolve a lista como estava", async () => {
    const [{ OsDetalhe }, { PermissoesProvider }, { OsSobreLista }] = await Promise.all([
      import("@/components/os/os-detalhe"), import("@/components/providers/permissoes-provider"), import("@/components/os/ficha/painel-os")]);
    const rolagem = document.createElement("main");
    rolagem.id = "conteudo-scroll";
    const lista = document.createElement("div");
    lista.setAttribute("data-lista-sob-painel", "");
    rolagem.appendChild(lista);
    document.body.appendChild(rolagem);
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = createRoot(caixa);
    await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(),
      children: createElement(OsSobreLista, null, createElement(OsDetalhe, { os: fixture() })) })); });
    await esperar();
    expect($("[data-painel-os]")?.getAttribute("data-painel-os")).toBe("sobre-lista");
    expect(lista.hasAttribute("inert")).toBe(true);
    expect(rolagem.style.overflowY).toBe("hidden");
    await clicar($("[data-fechar-painel-os='celular']"));
    expect(nav.back).toHaveBeenCalledTimes(1);
    expect(nav.push).not.toHaveBeenCalled();
    // fechado (a rota volta para a lista): a lista volta a receber clique e a rolar
    act(() => root.unmount());
    expect(lista.hasAttribute("inert")).toBe(false);
    expect(rolagem.style.overflowY).toBe("");
    document.body.removeChild(rolagem);
  });
});

describe("as abas do Field (eram as seções e a gaveta), o atendimento e o que falta", () => {
  it("as abas na ordem do Field, a Geral na frente; trocar de aba grava o link; Prazos e etapas fica na Geral e acende", async () => {
    const replace = vi.spyOn(window.history, "replaceState");
    await montar(fixture());
    expect(abas()).toEqual(["geral", "formularios", "vinculos", "produtos", "servicos", "despesas", "movimentacoes", "anexos", "orcamentos", "comentarios", "historico", "cobranca"]);
    expect(texto("[data-abas-os]")).toBe("GeralFormulários0Vínculos1ProdutosServiçosDespesasMovimentaçõesAnexos0Orçamentos1ComentáriosHistóricoCobrança");
    expect(abaAtiva()).toBe("geral");
    // as abas ficam no topo, que prende ao rolar; o botão "Conversa e histórico" e as seções saíram
    expect($("[data-cabecalho-os] [data-abas-os]")).toBeTruthy();
    expect($("[data-abrir-conversa]")).toBeNull();
    expect($$("[data-secao-os]").map((x) => x.getAttribute("data-secao-os"))).toEqual(["prazos"]);
    // a Geral: a ficha à esquerda e o atendimento, com a lista inteira, à direita
    const colunas = $("[data-colunas-os]")!;
    expect([...colunas.children].map((c) => c.hasAttribute("data-coluna-ficha") ? "ficha" : c.hasAttribute("data-coluna-atendimento") ? "atendimento" : "?")).toEqual(["ficha", "atendimento"]);
    expect($$("[data-painel-atividades] [data-abrir-atividade]")).toHaveLength(3);
    // Prazos e etapas fechada diz o prazo e acende (prazo da OS vencido e etapa atrasada); nada carrega antes de abrir
    expect(resumoDaSecao("prazos")).toBe("Prazo da OS: atrasada 2 dias");
    expect(alertaDaSecao("prazos")).toBe(true);
    expect(chamadas.some((c) => c.url === "/api/ordens/os1/prazos")).toBe(false);
    await abrirSecao("prazos");
    expect($$("[data-cartao='prazos'] [data-linha-prazo]").map((l) => l.getAttribute("data-linha-prazo"))).toEqual(["ATRASADO", "EM_ANDAMENTO"]);
    expect(chamadas.some((c) => c.metodo === "GET" && c.url === "/api/ordens/os1/prazos")).toBe(true);
    // cada aba mostra o que estava na seção, sem mudar
    await abrirAba("produtos");
    expect(abaAtiva()).toBe("produtos");
    expect($("[data-secao-itens]")).toBeTruthy();
    expect($("[data-painel-atividades]")).toBeNull();
    expect(replace).toHaveBeenLastCalledWith(null, "", "?aba=produtos");
    await abrirAba("orcamentos");
    expect($("[data-secao-orcamentos]")).toBeTruthy();
    await abrirAba("historico");
    expect($("[data-cartao='historico'] [data-historico-filtros]")).toBeTruthy();
    expect(replace).toHaveBeenLastCalledWith(null, "", "?aba=historico");
    // a Geral não grava nada no link
    Object.defineProperty(window, "location", { configurable: true, value: { ...window.location, search: "?aba=historico", pathname: "/ordens/os1" } });
    await abrirAba("geral");
    expect(replace).toHaveBeenLastCalledWith(null, "", "/ordens/os1");
    expect($("[data-painel-atividades]")).toBeTruthy();
  });

  it("o 'Também falta' leva ao lugar certo: a etapa atrasada abre Prazos e etapas; a atividade atrasada, o atendimento", async () => {
    await montar(fixture({ status: "CONCLUIDA", atividades: [atividade("a1", { status: "CONCLUIDA", equipamentos: [{ feito: true }] }), atividade("a2", { prazo: "2026-10-27T00:00:00.000Z" })] }), "historico");
    await clicar($("[data-abrir-tambem-falta]"));
    const itens = Array.from(document.querySelectorAll("[data-tambem-falta-item]")).map((x) => x.getAttribute("data-tambem-falta-item"));
    expect(itens).toEqual(expect.arrayContaining(["atividade-atrasada", "sla-atrasado"]));
    await clicar(document.querySelector("[data-tambem-falta-item='sla-atrasado']"));
    expect(abaAtiva()).toBe("geral");
    expect(secoesAbertas()).toEqual(["prazos"]);
    expect(rolagens).toEqual(["outro"]);
    await clicar($("[data-abrir-tambem-falta]"));
    await clicar(document.querySelector("[data-tambem-falta-item='atividade-atrasada']"));
    expect(rolagens).toEqual(["outro", "painel"]);
    expect($("[data-painel-atividades]")!.hasAttribute("data-destacado")).toBe(true);
  });

  it("links (?aba=): os de hoje, os das seções e da gaveta e os das abas antigas abrem a aba certa; ?aba=atividades rola até o atendimento", async () => {
    respostas["GET /api/ordens/os1/materiais-campo"] = { status: 200, corpo: { linhas: [] } };
    for (const [antiga, aba, conteudo] of [
      ["orcamentos", "orcamentos", "[data-secao-orcamentos]"], ["comercial", "servicos", "[data-secao-servicos]"], ["itens", "servicos", "[data-secao-servicos]"],
      ["produtos", "produtos", "[data-secao-produtos]"], ["vinculos", "vinculos", "[data-aba-vinculos]"], ["contrato", "vinculos", "[data-aba-vinculos]"],
      ["compras", "movimentacoes", "[data-secao-compras]"], ["materiais", "movimentacoes", "[data-secao-compras]"], ["financeiro", "cobranca", "[data-painel-aba='cobranca']"],
      ["anexos", "anexos", "[data-secao-anexos]"], ["relatorios", "anexos", "[data-secao-relatorios]"], ["historico", "historico", "[data-cartao='historico']"],
      ["conversa", "comentarios", "[data-secao-conversa] [data-comentarios-os]"], ["despesas", "despesas", "[data-painel-aba='despesas']"],
    ]) {
      await montar(fixture(), antiga);
      expect(abaAtiva(), antiga).toBe(aba);
      expect($(conteudo), antiga).toBeTruthy();
      act(() => root.unmount()); caixa.remove(); rolagens.length = 0;
    }
    // resumo, geral e o desconhecido: a Geral, nada aberto, sem rolar
    for (const antiga of ["resumo", "geral", "xyz"]) {
      await montar(fixture(), antiga);
      expect(abaAtiva(), antiga).toBe("geral");
      expect(secoesAbertas(), antiga).toEqual([]);
      expect(rolagens, antiga).toEqual([]);
      act(() => root.unmount()); caixa.remove();
    }
    // prazos: a Geral, com Prazos e etapas aberta
    await montar(fixture(), "prazos");
    expect([abaAtiva(), ...secoesAbertas()]).toEqual(["geral", "prazos"]);
    expect($("[data-secao-sla]")).toBeTruthy();
    act(() => root.unmount()); caixa.remove(); rolagens.length = 0;
    await montar(fixture(), "atividades");
    expect(abaAtiva()).toBe("geral");
    expect(rolagens).toEqual(["painel"]);
    expect($("[data-painel-atividades]")!.hasAttribute("data-destacado")).toBe(true);
  });

  it("a ficha e os valores na Geral; quem não vê o financeiro não vê o cartão Valores, a Cobrança nem as Despesas (o link cai na Geral)", async () => {
    await montar(fixture());
    const ficha = $("[data-coluna-ficha]")!;
    expect(ficha.querySelector("[data-ficha-cliente]")?.textContent).toContain("Hospital Santa Clara");
    expect(ficha.querySelector("[data-descricao-os]")?.textContent).toContain("Manutenção corretiva nos splits do bloco B");
    expect($$("[data-valor-os]").map((x) => x.getAttribute("data-valor-os"))).toEqual(["orcado", "medido", "pagamento"]);
    expect(texto("[data-valor-os='orcado']")).toMatch(/^Orçado R\$\s1\.200,00$/);
    // cada número leva à aba onde se resolve
    await clicar($("[data-valor-os='pagamento']"));
    expect(abaAtiva()).toBe("cobranca");
    await abrirAba("geral");
    await clicar($("[data-valor-os='orcado']"));
    expect(abaAtiva()).toBe("servicos");
    act(() => root.unmount()); caixa.remove();
    const { montarPermissoes } = await import("@/lib/permissoes");
    await montar(fixture(), "financeiro", montarPermissoes({ ordens: ["visualizar", "editar"] }));
    expect(abaAtiva()).toBe("geral");
    expect(abas()).toEqual(["geral", "formularios", "vinculos", "produtos", "servicos", "movimentacoes", "anexos", "orcamentos", "comentarios", "historico"]);
    expect($("[data-valores-os]")).toBeNull();
    expect($("[data-cartao='informacoes']")).toBeTruthy();
  });

  it("a aba com pendência da central ganha o ponto; o número no selo, como no Field (com 0 nas abas que contam itens)", async () => {
    respostas["GET /api/ordens/os1/conversa/nao-lidas"] = { status: 200, corpo: { tecnico: 2, equipes: 1, equipesAtiva: true } };
    await montar(fixture({ despesasQtd: 0, galeria: { equipamentos: [], fotos: [{ id: "f1" }, { id: "f2" }], documentos: [{ id: "d1" }] } }));
    expect($$("[data-numero-aba]").map((n) => [n.closest("[data-aba-os]")!.getAttribute("data-aba-os"), n.textContent])).toEqual([["formularios", "0"], ["vinculos", "1"], ["despesas", "0"], ["anexos", "3"], ["orcamentos", "1"], ["comentarios", "3"]]);
    act(() => root.unmount()); caixa.remove();
    // OS concluída com material a separar: Movimentações acende
    await montar(fixture({ status: "CONCLUIDA", prazos: [], previsaoConclusao: null, atividades: [atividade("a1", { status: "CONCLUIDA", equipamentos: [{ feito: true }] })],
      itensOrcamento: [{ id: "io1", descricao: "Capacitor", quantidade: 1, valorUnitario: 200, valorTotal: 200, materiais: [{ id: "m1", produtoId: "p1", descricao: "Gás", quantidade: 1, quantidadeSeparada: 0, status: "PENDENTE" }] }] }));
    const comPonto = $$("[data-pendencia-aba]").map((x) => x.closest("[data-aba-os]")!.getAttribute("data-aba-os"));
    expect(comPonto).not.toContain("geral");
    expect(comPonto.every((a) => abas().includes(a))).toBe(true);
  });

  describe("Comentários e Histórico (era a gaveta 'Conversa e histórico')", () => {
    it("a aba Comentários tem os botões do Field (interna, externa) e Entre as equipes; uma conversa por vez; o link guarda a aba; sair da aba relê as não lidas", async () => {
      const replace = vi.spyOn(window.history, "replaceState");
      await montar(fixture());
      await abrirAba("comentarios");
      expect($$("[data-canal-comentario]").map((b) => b.textContent)).toEqual(["Comunicação interna", "Comunicação externa", "Entre as equipes"]);
      expect($("[data-secao-conversa] [data-comentarios-os]")).toBeTruthy();
      expect($("[data-conversa-equipes]")).toBeNull();
      await clicar($("[data-canal-comentario='externa']"));
      expect($("[data-secao-comunicacao-externa] [data-comunicacao-externa]")).toBeTruthy();
      expect($("[data-comentarios-os]")).toBeNull();
      await clicar($("[data-canal-comentario='equipes']"));
      expect($("[data-conversa-equipes] [data-conversa-entre-equipes]")).toBeTruthy();
      expect(replace).toHaveBeenLastCalledWith(null, "", "?aba=comentarios");
      await abrirAba("historico");
      expect(chamadas.filter((c) => c.url === "/api/ordens/os1/conversa/nao-lidas")).toHaveLength(2); // ao montar e ao sair
    });

    it("o número de não lidas das duas conversas na aba; e no botão de cada conversa", async () => {
      respostas["GET /api/ordens/os1/conversa/nao-lidas"] = { status: 200, corpo: { tecnico: 0, equipes: 3, equipesAtiva: true } };
      await montar(fixture());
      expect(texto("[data-aba-os='comentarios'] [data-numero-aba]")).toBe("3");
      await abrirAba("comentarios");
      expect($$("[data-nao-lidas-canal]").map((n) => [n.getAttribute("data-nao-lidas-canal"), n.textContent])).toEqual([["equipes", "3"]]);
    });

    it("com a conversa entre as equipes desligada: só a do técnico, sem o número dela; o link #conversa-os abre a do técnico", async () => {
      respostas["GET /api/ordens/os1/conversa/nao-lidas"] = { status: 200, corpo: { tecnico: 0, equipes: 0, equipesAtiva: false } };
      window.history.replaceState(null, "", "/");
      window.location.hash = "#conversa-os";
      await montar(fixture({ conversaOsAtiva: false }));
      expect(abaAtiva()).toBe("comentarios");
      expect($("[data-aba-os='comentarios'] [data-numero-aba]")).toBeNull();
      expect($("[data-comentarios-os]")).toBeTruthy();
      expect($("[data-conversa-entre-equipes]")).toBeNull();
      expect($$("[data-canal-comentario]").map((b) => b.getAttribute("data-canal-comentario"))).toEqual(["interna", "externa"]);
      window.location.hash = ""; window.history.replaceState(null, "", "/");
    });

    it("o #conversa-os do aviso no celular e o ?aba=equipes abrem Comentários na conversa entre as equipes", async () => {
      window.history.replaceState(null, "", "/");
      window.location.hash = "#conversa-os";
      await montar(fixture());
      expect(abaAtiva()).toBe("comentarios");
      expect($("[data-aba-comentarios]")?.getAttribute("data-conversa-pedida")).toBe("equipes");
      expect($("[data-conversa-entre-equipes]")).toBeTruthy();
      window.location.hash = ""; window.history.replaceState(null, "", "/");
      act(() => root.unmount()); caixa.remove();
      await montar(fixture(), "equipes");
      expect($("[data-aba-comentarios]")?.getAttribute("data-conversa-pedida")).toBe("equipes");
    });
  });

  it("o painel: título com o resumo, 'Nova atividade' no topo (abre o formulário logo abaixo), cada atividade com selo, data, quem executa e a observação curta, na ordem do calendário", async () => {
    await montar(fixture({ atividades: [
      atividade("depois", { status: "AGENDADA", dataAgendada: "2026-11-05T17:00:00Z", observacao: "Levar a escada grande.\nE o kit de filtros." }),
      atividade("sem-data", { status: "AGENDADA", dataAgendada: null }),
      atividade("antes", { status: "CONCLUIDA", dataAgendada: "2026-10-28T12:00:00Z" }),
      atividade("cancelada", { status: "CANCELADA", dataAgendada: "2026-10-01T12:00:00Z" }),
    ] }));
    const painel = $("[data-painel-atividades]")!;
    expect(texto("[data-resumo-painel]")).toBe("1 de 3 concluídas"); // segunda linha do título (sem o "·")
    // o botão está no topo, antes da lista; o rodapé não tem outro
    expect($$("[data-nova-atividade]")).toHaveLength(1);
    const cabecalho = painel.querySelector("h2")!;
    expect(cabecalho.compareDocumentPosition($("[data-nova-atividade]")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect($("[data-nova-atividade]")!.compareDocumentPosition($("[data-abrir-atividade]")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // a ordem do calendário: concluída de 28/10, agendada de 05/11, sem data, cancelada por último
    expect($$("[data-atividade]").map((c) => c.getAttribute("data-atividade"))).toEqual(["antes", "depois", "sem-data", "cancelada"]);
    // cada linha: selo do estado (tom do sistema de design), data/hora em Brasília, quem executa, observação curta
    const linha = $("[data-atividade='depois']")!;
    expect(linha.querySelector("[data-selo-atividade]")!.textContent).toBe("Agendada");
    expect(linha.querySelector("[data-selo-atividade]")!.getAttribute("data-tom")).toBe("acento");
    expect($("[data-atividade='antes'] [data-selo-atividade]")!.getAttribute("data-tom")).toBe("ok");
    expect($("[data-atividade='cancelada'] [data-selo-atividade]")!.getAttribute("data-tom")).toBe("atrasado");
    expect(texto("[data-atividade='depois'] [data-agendada-atividade]")).toBe("Data/hora do agendamento: 05/11/2026 14:00");
    // "Ver a atividade" para abaixo do cabeçalho preso no alto: o título e o "..." da visita ficavam atrás dele
    for (const alvo of ["[data-atividade='depois']", "[data-os-central]"]) expect($(alvo)!.className, alvo).toContain("md:scroll-mt-32");
    expect(linha.querySelector("[data-responsavel-atividade]")!.textContent).toContain("João Silva");
    expect(linha.querySelector("[data-observacao-curta]")!.textContent).toBe("Observação: Levar a escada grande."); // só a primeira linha
    // sem observação, como no Field: "Não atribuído"
    expect(texto("[data-atividade='sem-data'] [data-observacao-curta]")).toBe("Observação: Não atribuído");
    // abrindo a atividade a observação inteira aparece, e quem executa por inteiro
    await clicar(linha.querySelector("[data-abrir-atividade]"));
    expect(linha.textContent).toContain("E o kit de filtros.");
    expect(linha.querySelector("[data-tecnicos-atividade]")!.textContent).toContain("João Silva");
    // Nova atividade: o formulário abre no topo do painel
    await clicar($("[data-nova-atividade]"));
    expect($("[data-form-nova-atividade]")).toBeTruthy();
    expect($("[data-nova-atividade]")).toBeNull();
    expect($("[data-form-nova-atividade]")!.compareDocumentPosition($("[data-abrir-atividade]")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("'Em deslocamento': o técnico tocou 'A caminho' HOJE e ainda não chegou — selo com tom próprio; 'Cheguei' ou toque de ontem voltam ao de sempre", async () => {
    // relógio do teste: 30/10/2026 12:00 em Brasília
    const hojeCedo = "2026-10-30T11:20:00.000Z"; // 08:20 BR
    const ontem = "2026-10-29T20:00:00.000Z";
    await montar(fixture({ atividades: [
      atividade("desloc", { status: "AGENDADA", dataAgendada: "2026-10-30T17:00:00Z", avisosCliente: [{ evento: "A_CAMINHO", registradoEm: hojeCedo }] }),
      atividade("chegou", { status: "AGENDADA", dataAgendada: "2026-10-30T18:00:00Z", avisosCliente: [{ evento: "A_CAMINHO", registradoEm: hojeCedo }, { evento: "CHEGOU", registradoEm: "2026-10-30T14:00:00.000Z" }] }),
      atividade("ontem", { status: "AGENDADA", dataAgendada: "2026-10-31T12:00:00Z", avisosCliente: [{ evento: "A_CAMINHO", registradoEm: ontem }] }),
      atividade("andamento", { status: "EM_ANDAMENTO", dataAgendada: "2026-10-30T12:00:00Z", avisosCliente: [{ evento: "A_CAMINHO", registradoEm: hojeCedo }] }),
      atividade("sem-avisos", { status: "AGENDADA", dataAgendada: "2026-11-02T12:00:00Z" }),
    ] }));
    const selo = (id: string) => $(`[data-atividade='${id}'] [data-selo-atividade]`)!;
    expect([selo("desloc").textContent, selo("desloc").getAttribute("data-tom"), selo("desloc").getAttribute("data-selo-atividade")]).toEqual(["Em deslocamento", "deslocamento", "EM_DESLOCAMENTO"]);
    expect($("[data-atividade='desloc']")!.getAttribute("data-estado-atividade")).toBe("EM_DESLOCAMENTO");
    // o status GRAVADO não muda (sem status novo no banco): a linha continua AGENDADA
    expect($("[data-atividade='desloc']")!.getAttribute("data-status-atividade")).toBe("AGENDADA");
    expect([selo("chegou").textContent, selo("chegou").getAttribute("data-tom")]).toEqual(["Agendada", "acento"]);
    expect([selo("ontem").textContent, selo("andamento").textContent, selo("sem-avisos").textContent]).toEqual(["Agendada", "Em andamento", "Agendada"]);
    expect(selo("andamento").getAttribute("data-tom")).toBe("atencao");
    // o resumo do título não muda: deslocamento não é concluída, então a segunda linha (que só repetiria "5 atividades")
    // nem aparece, como no Field (só "Atividades (n/20)")
    expect($("[data-resumo-painel]")).toBeNull();
    expect(texto("[data-titulo-atividades]")).toContain("5");
    // ao abrir a atividade, o seletor de status do escritório continua com os quatro status gravados (deslocamento não é opção)
    await clicar($("[data-atividade='desloc'] [data-abrir-atividade]"));
    const opcoes = [...$("[data-atividade='desloc'] select")!.querySelectorAll("option")].map((o) => o.textContent);
    expect(opcoes).toEqual(["Agendada", "Em andamento", "Concluída", "Cancelada"]);
  });

  it("o painel respeita a permissão: quem só visualiza vê a lista, sem 'Nova atividade' nem editar/excluir", async () => {
    const { montarPermissoes } = await import("@/lib/permissoes");
    await montar(fixture(), undefined, montarPermissoes({ ordens: ["visualizar"] }));
    expect($$("[data-painel-atividades] [data-abrir-atividade]")).toHaveLength(3);
    expect($("[data-nova-atividade]")).toBeNull();
    await clicar($("[data-atividade='a2'] [data-abrir-atividade]"));
    expect($("button[title='Editar atividade']")).toBeNull();
    expect($("button[title='Excluir atividade']")).toBeNull();
  });

  it("\"Definir quem executa\" abre a visita sem responsável, na equipe", async () => {
    await montar(fixture({ atividades: [atividade("a1", { titulo: "Com técnico", dataAgendada: "2026-11-05T12:00:00.000Z" }), atividade("a2", { titulo: "Sem ninguém", dataAgendada: "2026-11-06T12:00:00.000Z", tecnico: null, tecnicoId: null, equipe: null, tecnicosEquipe: [] })] }));
    await clicar($("[data-acao-principal='definir-executor']"));
    expect($("[data-cartao-editar='equipe']")).toBeTruthy();
    expect($<HTMLInputElement>("[aria-label='Título']")!.value).toBe("Sem ninguém");
  });

  it("a próxima ação \"Acompanhar\" volta à Geral e leva ao atendimento", async () => {
    await montar(fixture(), "financeiro");
    expect(abaAtiva()).toBe("cobranca");
    rolagens.length = 0;
    await clicar($("[data-acao-principal='acompanhar']"));
    expect(abaAtiva()).toBe("geral");
    expect(rolagens).toEqual(["painel"]);
    expect($("[data-painel-atividades]")!.hasAttribute("data-destacado")).toBe(true);
  });

  it("24/12, celular: Acompanhar abre a visita em andamento e vai até ela, com as concluídas antes dela", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("max-width"), addEventListener() {}, removeEventListener() {} }));
    window.matchMedia = globalThis.matchMedia;
    await montar(fixture({ atividades: [atividade("a0", { status: "CONCLUIDA", iniciadaEm: "2026-10-28T12:00:00Z" }), atividade("a1", { status: "EM_ANDAMENTO", iniciadaEm: "2026-10-29T12:00:00Z" })] }));
    expect($("[data-atividade='a1'] [data-abrir-atividade]")?.getAttribute("aria-expanded")).not.toBe("true");
    await clicar($("[data-acao-principal='acompanhar']"));
    await esperar();
    expect($("[data-atividade='a1'] [data-abrir-atividade]")?.getAttribute("aria-expanded")).toBe("true");
    expect($("[data-atividade='a0'] [data-abrir-atividade]")?.getAttribute("aria-expanded")).not.toBe("true");
  });

  it("24/12, celular: Solicitar compra no menu da OS abre as compras; quem não solicita não vê o item", async () => {
    respostas["GET /api/ordens/os1/materiais-campo"] = { status: 200, corpo: { linhas: [] } };
    await montar(fixture());
    await abrirMais();
    expect(doMenu("[data-mais-solicitar-compra]")!.className).toContain("lg:hidden");
    await clicar(doMenu("[data-mais-solicitar-compra]"));
    expect(abaAtiva()).toBe("movimentacoes");
    act(() => root.unmount()); caixa.remove();
    const { montarPermissoes } = await import("@/lib/permissoes");
    await montar(fixture(), undefined, montarPermissoes({ ordens: ["visualizar", "concluir"] }));
    await abrirMais();
    expect(doMenu("[data-mais-solicitar-compra]")).toBeNull();
  });

  it("Atividades no painel: chip de atraso no fuso certo e o resumo do técnico marcado no cartão", async () => {
    // a que não começou e passou do dia atrasa; a já iniciada, não (lib/os/comecou)
    await montar(fixture());
    expect($$("[data-prazo-atividade]").map((c) => c.getAttribute("data-prazo-atividade"))).toEqual(["EM_ANDAMENTO"]);
    act(() => root.unmount()); caixa.remove();
    const os = fixture(); os.atividades[1].status = "AGENDADA";
    await montar(os);
    expect($$("[data-prazo-atividade]").map((c) => [c.getAttribute("data-prazo-atividade"), c.textContent])).toEqual([["ATRASADO", "Atrasada 3 dias"]]);
    expect($$("[data-resumo-do-tecnico]")).toHaveLength(1);
  });

  it("OS sem nada pendente: nada acende e não há 'Também falta'", async () => {
    await montar(fixture({ status: "AGENDADA", previsaoConclusao: null, prazoExecucao: null, prazos: [], atividades: [atividade("a1", { dataAgendada: "2026-11-02T13:00:00Z" })] }));
    expect($("[data-status-os]")?.getAttribute("data-status-os")).toBe("AGENDADA");
    expect($$("[data-alerta-secao]")).toHaveLength(0);
    expect($$("[data-pendencia-aba]")).toHaveLength(0);
    expect($("[data-tambem-falta]")).toBeNull();
    expect(resumoDaSecao("prazos")).toBe("Sem prazo");
  });
});

describe("status: ajuste manual discreto, aviso de divergência e volta ao automático", () => {
  it("ajuste manual vai como PUT {status}, sem Cancelar na lista e sem Concluída para quem não pode concluir", async () => {
    const p = permissoesTotais() as any;
    p.ordens = { ...p.ordens, concluir: false };
    respostas["PUT /api/ordens/os1"] = { status: 200, corpo: { id: "os1", status: "PAUSADA", statusManual: true } };
    await montar(fixture(), undefined, p);
    // o ajuste à mão está no "Mais", com o automático de agora como dica
    expect($("[data-ajustar-status]")).toBeNull();
    await abrirMais();
    expect(doMenu("[data-ajustar-status]")?.textContent).toBe("Ajustar a situação à mãoautomático: Em execução");
    await clicar(doMenu("[data-ajustar-status]"));
    const opcoes = [...($<HTMLSelectElement>("[data-painel-ajuste] select")!.options)].map((o) => o.value);
    expect(opcoes).not.toContain("CANCELADA");
    expect(opcoes).not.toContain("CONCLUIDA");
    expect(opcoes).toEqual(expect.arrayContaining(["ABERTA", "AGENDADA", "EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA"]));
    expect($("[data-painel-voltar-automatico]")).toBeNull(); // não está em manual
    await escolher($("[data-painel-ajuste] select"), "PAUSADA");
    await clicar($("[data-aplicar-ajuste]"));
    expect(chamadas.filter((c) => c.metodo === "PUT")).toEqual([{ url: "/api/ordens/os1", metodo: "PUT", corpo: { status: "PAUSADA" } }]);
    expect($("[data-status-manual]")).toBeTruthy();
    expect(frase()).toMatch(/^Pausada · ajustado à mão/);
    // Pausada ≠ fatos (Em execução)? Pausada é estágio Em execução, mas o gravado não corresponde → avisa
    expect($("[data-aviso-manual]")).toBeTruthy();
  });

  it("manual que diverge dos fatos AVISA com quem/quando; Voltar ao automático manda voltarAutomatico e some o aviso", async () => {
    respostas["PUT /api/ordens/os1"] = { status: 200, corpo: { id: "os1", status: "EM_ANDAMENTO", statusManual: false } };
    await montar(fixture({
      status: "AGUARDANDO_PECA", statusManual: true,
      historico: [{ id: "h2", acao: "Status ajustado manualmente", detalhes: "EM_ANDAMENTO → AGUARDANDO_PECA", criadoEm: "2026-10-29T18:30:00Z", usuario: { nome: "Carla Souza" } }],
    }));
    expect(frase()).toBe("Aguardando Peça · ajustado à mão por Carla Souza · atrasada 2 dias");
    expect($("[data-status-manual]")).toBeTruthy();
    const aviso = texto("[data-aviso-manual]");
    expect(aviso).toContain("Aguardando Peça");
    expect(aviso).toContain("por Carla Souza em 29/10/2026 às 15:30");
    expect(aviso).toContain("Em execução");
    await clicar($("[data-voltar-automatico]"));
    expect(chamadas.filter((c) => c.metodo === "PUT").map((c) => c.corpo)).toEqual([{ voltarAutomatico: true }]);
    expect($("[data-aviso-manual]")).toBeNull();
    expect($("[data-status-manual]")).toBeNull();
    expect(frase()).toMatch(/^Em execução/);
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("manual que CONFERE com os fatos não avisa, mas o painel oferece Voltar ao automático", async () => {
    respostas["PUT /api/ordens/os1"] = { status: 200, corpo: { id: "os1", status: "EM_ANDAMENTO", statusManual: false } };
    await montar(fixture({ status: "EM_ANDAMENTO", statusManual: true }));
    expect($("[data-aviso-manual]")).toBeNull();
    await abrirMais();
    expect(doMenu("[data-ajustar-status]")?.textContent).toBe("Ajustar a situação à mãoem ajuste manual");
    await clicar(doMenu("[data-ajustar-status]"));
    await clicar($("[data-painel-voltar-automatico]"));
    expect(chamadas.filter((c) => c.metodo === "PUT").map((c) => c.corpo)).toEqual([{ voltarAutomatico: true }]);
    expect($("[data-status-manual]")).toBeNull();
  });

  it("erro do servidor no ajuste não muda nada na tela", async () => {
    respostas["PUT /api/ordens/os1"] = { status: 422, corpo: { erro: "Trava" } };
    await montar(fixture());
    await abrirMais();
    await clicar(doMenu("[data-ajustar-status]"));
    await escolher($("[data-painel-ajuste] select"), "CONCLUIDA");
    await clicar($("[data-aplicar-ajuste]"));
    expect($("[data-status-manual]")).toBeNull();
    expect($("[data-painel-ajuste]")).toBeTruthy();
  });

  it("sem permissão de editar a OS: sem Editar, sem ajuste e sem Voltar ao automático (o aviso ainda informa)", async () => {
    const p = permissoesTotais() as any;
    p.ordens = { ...p.ordens, editar: false };
    await montar(fixture({ status: "PAUSADA", statusManual: true }), undefined, p);
    await abrirMais();
    expect(doMenu("[data-ajustar-status]")).toBeNull();
    expect(doMenu("[data-editar-os-abrir]")).toBeNull();
    expect($("a[href='/ordens/os1/editar']")).toBeNull();
    expect($("[data-aviso-manual]")).toBeTruthy();
    expect($("[data-voltar-automatico]")).toBeNull();
  });
});

describe("Editar atividade em página e Arquivar (igual ao Field, parte 2)", () => {
  it("o lápis do cartão abre Editar atividade no lugar da Geral; o prazo vai em AAAA-MM-DD; salvar volta à Geral e avisa a central", async () => {
    respostas["PUT /api/ordens/os1/atividades/a2"] = { status: 200, corpo: { prazo: "2026-11-04T00:00:00.000Z" } };
    await montar(fixture());
    expect($$("[data-prazo-atividade]")).toHaveLength(1);
    await clicar($("[data-editar-atividade='a2']"));
    // as abas dão lugar à trilha "‹ Geral › Editar atividade"; a Geral sai
    expect($("[data-abas-os]")).toBeNull();
    expect(texto("[data-trilha-editar-atividade]")).toBe("GeralEditar atividade");
    expect($("[data-editar-atividade-pagina='a2']")).toBeTruthy();
    expect($("[data-colunas-os]")).toBeNull();
    expect($$("[data-cartao-editar]").map((c) => c.getAttribute("data-cartao-editar"))).toEqual(["informacoes", "equipe"]);
    // em execução: o início ("Ajuste se necessário"); a conclusão e a descrição só na concluída
    expect($("input[aria-label='Data e hora de início — data']")).toBeTruthy();
    expect($("input[aria-label='Data e hora de conclusão — data']")).toBeNull();
    expect($("[aria-label='Descrição da conclusão']")).toBeNull();
    const campo = $<HTMLInputElement>("input[aria-label='Prazo da atividade']");
    expect(campo?.value).toBe("27/10/2026");
    await digitar(campo, "04112026");
    await clicar($("[data-salvar-atividade]"));
    const put = chamadas.find((c) => c.metodo === "PUT");
    expect(put?.url).toBe("/api/ordens/os1/atividades/a2");
    expect(put?.corpo.prazo).toBe("2026-11-04");
    expect(put?.corpo.status).toBeUndefined(); // a situação não mudou
    expect(put?.corpo.iniciadaEm).toBeUndefined(); // o início não mudou
    expect(nav.refresh).toHaveBeenCalled();
    expect($("[data-editar-atividade-pagina]")).toBeNull();
    expect($("[data-abas-os]")).toBeTruthy();
  });

  it("Agendar visita do orçamento aprovado (?agendar=1): a visita sem data abre no próximo horário, e salvar grava só a data", async () => {
    const os = () => fixture({ status: "ABERTA", atividades: [atividade("a1", { titulo: "Instalação de split" })] });
    await montar(os(), undefined, permissoesTotais(), true);
    expect($("[data-editar-atividade-pagina]"), caixa.innerHTML.slice(0, 300)).toBeTruthy();
    // Sem a pessoa mudar nada, sair não pergunta; salvar leva a data sugerida (12h em Brasília: 13h)
    await clicar($("[data-salvar-atividade]"));
    const put = chamadas.find((c) => c.metodo === "PUT" && c.url.includes("/atividades/a1"))!;
    expect(put.corpo).toMatchObject({ dataAgendada: "2026-10-30T16:00:00.000Z" });
    expect(put.corpo).not.toHaveProperty("titulo");
    // A visita que já tem data não abre a edição
    act(() => root.unmount()); caixa.remove();
    await montar(fixture({ status: "ABERTA", atividades: [atividade("a1", { dataAgendada: "2026-11-05T12:00:00.000Z" })] }), undefined, permissoesTotais(), true);
    expect($("[data-editar-atividade-pagina]")).toBeNull();
  });

  it("o lápis da lista de Atividades (?visita=ID) abre direto na edição daquela visita; sem permissão ou de outra OS, abre a OS", async () => {
    await montar(fixture(), undefined, permissoesTotais(), false, "a2");
    expect($("[data-editar-atividade-pagina='a2']")).toBeTruthy();
    await clicar($("[data-voltar-geral]"));
    expect($("[data-editar-atividade-pagina]")).toBeNull();
    for (const [p, id] of [[{ ...permissoesTotais(), ordens: { ...permissoesTotais().ordens, editar: false } }, "a2"], [permissoesTotais(), "outra"]] as const) {
      act(() => root.unmount()); caixa.remove();
      await montar(fixture(), undefined, p as Permissoes, false, id);
      expect($("[data-editar-atividade-pagina]")).toBeNull();
      expect($("[data-colunas-os]")).toBeTruthy();
    }
  });

  it("‹ Geral volta sem salvar", async () => {
    await montar(fixture());
    await clicar($("[data-editar-atividade='a1']"));
    await clicar($("[data-voltar-geral]"));
    expect($("[data-editar-atividade-pagina]")).toBeNull();
    expect($("[data-colunas-os]")).toBeTruthy();
    expect(chamadas.filter((c) => c.metodo === "PUT")).toHaveLength(0);
  });

  it("arquivar tira o cartão da lista; o filtro Arquivadas mostra e desarquiva", async () => {
    respostas["PUT /api/ordens/os1/atividades/a1/arquivar"] = { status: 200, corpo: { id: "a1", arquivadaEm: "2026-10-30T15:00:00.000Z" } };
    await montar(fixture());
    expect($("[data-atividade='a1']")).toBeTruthy();
    await clicar($("[data-arquivar-atividade='a1']"));
    expect(chamadas.find((c) => c.url.endsWith("/arquivar"))?.corpo).toEqual({ arquivar: true });
    expect($("[data-atividade='a1']")).toBeNull();
    await escolher($("[data-filtro-atividades] select"), "ARQUIVADAS");
    expect($$("[data-atividade]").map((c) => c.getAttribute("data-atividade"))).toEqual(["a1"]);
    respostas["PUT /api/ordens/os1/atividades/a1/arquivar"] = { status: 200, corpo: { id: "a1", arquivadaEm: null } };
    await clicar($("[data-arquivar-atividade='a1']"));
    expect($("[data-atividade='a1']")).toBeNull(); // saiu das arquivadas
    await escolher($("[data-filtro-atividades] select"), "");
    expect($("[data-atividade='a1']")).toBeTruthy();
  });

  it("quem só visualiza não tem editar nem arquivar no cartão", async () => {
    const { montarPermissoes } = await import("@/lib/permissoes");
    await montar(fixture(), undefined, montarPermissoes({ ordens: ["visualizar"] }));
    expect($("[data-editar-atividade]")).toBeNull();
    expect($("[data-arquivar-atividade]")).toBeNull();
  });
});

describe("atendimento na frente (ficha da OS, parte 2)", () => {
  const linha = (over: Record<string, unknown> = {}) => ({
    vinculoId: "v1", equipamentoId: "e1", sala: "Recepção", linha: "Split 12.000 · Midea · TAG 7", estado: "feito", rotuloEstado: "Feito",
    relato: { texto: "Limpeza completa, sem vazamento.", quem: "Lucas Pereira", quando: "2026-10-29T14:46:00Z" }, necessidade: null,
    checklist: { total: 2, respondidos: 2, atencao: ["Dreno obstruído"], texto: "1 em atenção: dreno obstruído",
      itens: [{ id: "i1", texto: "Filtros limpos", resposta: "OK", status: "OK", observacao: null }, { id: "i2", texto: "Dreno", resposta: "Atenção", status: "ATENCAO", observacao: "Dreno obstruído" }] },
    ...over,
  });
  const adicional = (id: string, atividadeId: string, equipamentoId: string | null) => ({
    id, descricao: `Adicional ${id}`, statusCobranca: "A_AVALIAR", valor: null, criadoEm: "2026-10-29T13:00:00Z", atividade: { titulo: "Atividade" },
    equipamento: null, criadoPor: { nome: "Lucas Pereira" }, fotos: [], atividadeId, equipamentoId,
  });

  it("as visitas ficam na Geral, na coluna da direita, depois da ficha; as que começaram abrem com o atendimento", async () => {
    respostas["GET /api/ordens/os1/atividades/a1/atendimento"] = { status: 200, corpo: { bloqueada: true, equipamentos: [linha()] } };
    respostas["GET /api/ordens/os1/atividades/a2/atendimento"] = { status: 200, corpo: { bloqueada: false, equipamentos: [] } };
    await montar(fixture());
    const atendimento = $("[data-atendimento-os]")!;
    const ficha = $("[data-coluna-ficha]")!;
    expect(ficha.compareDocumentPosition(atendimento) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(atendimento.closest("[data-coluna-atendimento]")).toBeTruthy();
    expect($$("[data-painel-atividades]")).toHaveLength(1);
    // igual ao Field: todos os cartões vêm fechados; "Ver o atendimento" abre a visita com o atendimento
    expect(["a1", "a2", "a3"].map((id) => $(`[data-abrir-atividade='${id}']`)?.getAttribute("aria-expanded"))).toEqual(["false", "false", "false"]);
    await abrirCartoes("a1", "a2");
    const eq = $("[data-atendimento-visita='a1'] [data-equipamento-visita='e1']")!;
    expect(eq.querySelector("[data-sala-equip]")?.textContent).toBe("Recepção");
    expect(eq.querySelector("[data-ident-equip]")?.textContent).toBe("Split 12.000 · Midea · TAG 7");
    expect(eq.querySelector("[data-chip-estado]")?.getAttribute("data-chip-estado")).toBe("feito");
    expect(eq.querySelector("[data-relato]")?.textContent).toContain("“Limpeza completa, sem vazamento.”");
    expect(eq.querySelector("[data-relato-quem]")?.textContent).toContain("Lucas Pereira");
    // o checklist resumido abre as respostas
    expect(eq.querySelector("[data-checklist-resumo]")?.textContent).toBe("1 em atenção: dreno obstruído");
    expect(eq.querySelector("[data-checklist-respostas]")).toBeNull();
    await clicar(eq.querySelector("[data-abrir-checklist]"));
    expect(Array.from(eq.querySelectorAll("[data-item-checklist]")).map((x) => x.getAttribute("data-item-checklist"))).toEqual(["OK", "ATENCAO"]);
    // a lista de equipamentos (adicionar, tirar, editar) continua, recolhida na visita que já começou
    expect($("[data-atividade='a1'] [data-lista-equipamentos-visita]")?.hasAttribute("open")).toBe(false);
  });

  it("o adicional aparece no equipamento da visita, com Cobrar e Não cobrar; o de visita agendada fica no bloco da OS", async () => {
    respostas["GET /api/ordens/os1/atividades/a1/atendimento"] = { status: 200, corpo: { bloqueada: true, equipamentos: [linha()] } };
    respostas["GET /api/ordens/os1/atividades/a2/atendimento"] = { status: 200, corpo: { bloqueada: false, equipamentos: [] } };
    respostas["PATCH /api/ordens/os1/servicos-adicionais/ad1"] = { status: 200, corpo: {} };
    await montar(fixture({
      atividades: [
        atividade("a1", { status: "CONCLUIDA" }), atividade("a2", { status: "EM_ANDAMENTO" }), atividade("a4", { status: "AGENDADA" }),
      ],
      servicosAdicionais: [adicional("ad1", "a1", "e1"), adicional("ad2", "a2", null), adicional("ad3", "a4", null)],
    }));
    await abrirCartoes("a1", "a2");
    // no equipamento
    const noEquip = $("[data-equipamento-visita='e1'] [data-adicional-os='ad1']")!;
    expect(noEquip).toBeTruthy();
    await clicar(noEquip.querySelector("[data-cobranca='NAO_COBRAR']"));
    expect(chamadas.find((c) => c.metodo === "PATCH")).toMatchObject({ url: "/api/ordens/os1/servicos-adicionais/ad1", corpo: { statusCobranca: "NAO_COBRAR" } });
    // sem equipamento, na visita em execução: no fim da visita
    expect($("[data-atendimento-visita='a2'] [data-adicional-os='ad2']")).toBeTruthy();
    // visita agendada: no bloco da OS, fora do atendimento; nenhum aparece duas vezes
    expect($("[data-os-adicionais=''] [data-adicional-os='ad3']")).toBeTruthy();
    expect($$("[data-adicional-os]").map((x) => x.getAttribute("data-adicional-os")).sort()).toEqual(["ad1", "ad2", "ad3"]);
  });

  it("a visita concluída mostra o relatório no rodapé; 'Ver relatório' abre a aba Anexos, nos relatórios", async () => {
    respostas["GET /api/ordens/os1/atividades/a1/atendimento"] = { status: 200, corpo: { bloqueada: true, equipamentos: [] } };
    await montar(fixture());
    await abrirCartoes("a1", "a2");
    expect($("[data-atendimento-visita='a1'] [data-relatorio-visita]")).toBeTruthy();
    expect($("[data-atendimento-visita='a2'] [data-relatorio-visita]")).toBeNull();
    await clicar($("[data-atendimento-visita='a1'] [data-ver-relatorio-visita]"));
    expect(abaAtiva()).toBe("anexos");
    expect($("[data-secao-relatorios]")).toBeTruthy();
  });

  it("sem conseguir carregar, avisa na visita (o resto da tela segue)", async () => {
    respostas["GET /api/ordens/os1/atividades/a1/atendimento"] = { status: 500, corpo: { erro: "x" } };
    await montar(fixture());
    await abrirCartoes("a1");
    expect($("[data-atendimento-visita='a1'] [data-erro-atendimento]")).toBeTruthy();
    expect($("[data-frase-situacao]")).toBeTruthy();
  });
});

describe("parte 6: a OS grande (Precisa de você, filtro e busca, visitas concluídas recolhidas)", () => {
  const linhaG = (n: number, estado: string, sala = `Sala ${n}`, extra: Record<string, unknown> = {}) => ({
    vinculoId: `v${n}`, equipamentoId: `e${n}`, sala, linha: `Split 9.000 · Consul · TAG ${n}`, estado, rotuloEstado: estado, relato: null,
    necessidade: estado === "parado" ? "Compressor não parte" : null, checklist: null, ...extra,
  });
  const lote = (n: number) => Array.from({ length: n }, () => ({ feito: false }));
  const osGrande = () => fixture({
    atividades: [
      atividade("a1", { status: "CONCLUIDA", dataAgendada: "2026-10-20T13:00:00Z", concluidaEm: "2026-10-20T20:00:00Z", equipamentos: lote(10) }),
      atividade("a2", { status: "CONCLUIDA", dataAgendada: "2026-10-25T13:00:00Z", concluidaEm: "2026-10-25T20:00:00Z", equipamentos: lote(10) }),
      atividade("a3", { status: "EM_ANDAMENTO", dataAgendada: "2026-10-30T13:00:00Z", equipamentos: lote(12) }),
    ],
    servicosAdicionais: [{
      id: "ad1", descricao: "Trocar capacitor", statusCobranca: "A_AVALIAR", valor: null, criadoEm: "2026-10-20T15:00:00Z", atividade: { titulo: "Atividade a1" },
      equipamento: null, criadoPor: { nome: "Lucas Pereira" }, fotos: [], atividadeId: "a1", equipamentoId: "e3",
    }],
  });
  beforeEach(() => {
    respostas["GET /api/ordens/os1/atividades/a1/atendimento"] = { status: 200, corpo: { equipamentos: Array.from({ length: 10 }, (_, i) => linhaG(i + 1, i === 1 ? "parado" : "feito")) } };
    respostas["GET /api/ordens/os1/atividades/a2/atendimento"] = { status: 200, corpo: { equipamentos: Array.from({ length: 10 }, (_, i) => linhaG(i + 1, "feito")) } };
    respostas["GET /api/ordens/os1/atividades/a3/atendimento"] = { status: 200, corpo: { equipamentos: [
      ...Array.from({ length: 5 }, (_, i) => linhaG(i + 1, "feito")),
      linhaG(6, "atencao", "Recepção", { necessidade: "Ruído no ventilador" }),
      ...Array.from({ length: 6 }, (_, i) => linhaG(i + 7, "a-fazer")),
    ] } };
  });

  it("as visitas vêm recolhidas (como no Field), cada uma com o N de M feitos", async () => {
    await montar(osGrande());
    expect(["a1", "a2", "a3"].map((id) => $(`[data-abrir-atividade='${id}']`)?.getAttribute("aria-expanded"))).toEqual(["false", "false", "false"]);
    expect(texto("[data-atividade='a1'] [data-feitos-visita]")).toBe("9 de 10 feitos");
    expect(texto("[data-atividade='a2'] [data-feitos-visita]")).toBe("10 de 10 feitos");
    expect(texto("[data-atividade='a3'] [data-feitos-visita]")).toBe("5 de 12 feitos");
  });

  it("Precisa de você junta as visitas (as recolhidas também); Ver na visita abre a visita e leva ao equipamento", async () => {
    await montar(osGrande());
    const bloco = $("[data-precisa-de-voce]")!;
    expect(bloco.getAttribute("data-precisa-de-voce")).toBe("3");
    expect($$("[data-pendente]").map((li) => `${li.getAttribute("data-pendente-visita")}:${li.getAttribute("data-pendente")}`)).toEqual(["a1:e2", "a1:e3", "a3:e6"]);
    // o parado diz o que está acontecendo; o feito com adicional a decidir diz quantos
    expect(texto("[data-pendente-visita='a1'][data-pendente='e2'] [data-pendente-texto]")).toBe("Compressor não parte");
    expect(texto("[data-pendente-visita='a1'][data-pendente='e3'] [data-pendente-adicional]")).toBe("1 adicional a decidir");
    // o bloco vem antes das visitas, no alto do atendimento
    expect(bloco.compareDocumentPosition($("[data-atividade='a1']")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    rolagens.length = 0;
    await clicar($("[data-pendente-visita='a1'][data-pendente='e3'] [data-ver-na-visita]"));
    await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
    expect($("[data-abrir-atividade='a1']")?.getAttribute("aria-expanded")).toBe("true");
    const eq = $("[data-atendimento-visita='a1'] [data-equipamento-visita='e3']")!;
    expect(eq).toBeTruthy();
    expect(document.activeElement).toBe(eq);
    expect(rolagens).toContain("outro");
    // o Cobrar / Não cobrar continua no equipamento (um lugar só)
    expect(eq.querySelector("[data-adicional-os='ad1']")).toBeTruthy();
  });

  it("na visita com muitos equipamentos: filtro com contagem, busca e a lista curta com Ver mais", async () => {
    await montar(osGrande());
    await abrirCartoes("a3");
    const v = "[data-atendimento-visita='a3']";
    const ids = () => $$(`${v} [data-equipamento-visita]`).map((li) => li.getAttribute("data-equipamento-visita"));
    expect($$(`${v} [data-filtro-equipamento]`).map((b) => b.textContent)).toEqual(["Todos12", "Precisam de você1", "Feitos5", "A fazer6"]);
    expect(ids()).toHaveLength(8);
    expect(texto(`${v} [data-ver-mais-equipamentos]`)).toBe("Ver mais 4 equipamentos");
    await clicar($(`${v} [data-ver-mais-equipamentos]`));
    expect(ids()).toHaveLength(12);
    await clicar($(`${v} [data-filtro-equipamento='precisa']`));
    expect(ids()).toEqual(["e6"]);
    expect($(`${v} [data-filtro-equipamento='precisa']`)?.getAttribute("aria-pressed")).toBe("true");
    await clicar($(`${v} [data-filtro-equipamento='todos']`));
    await digitar($(`${v} [data-busca-equipamento]`), "recepcao");
    expect(ids()).toEqual(["e6"]);
    await digitar($(`${v} [data-busca-equipamento]`), "tag 9");
    expect(ids()).toEqual(["e9"]);
    await clicar($(`${v} [data-filtro-equipamento='feitos']`));
    expect(ids()).toEqual([]);
    expect($(`${v} [data-equipamentos-vazio]`)).toBeTruthy();
  });

  it("a OS pequena: sem Precisa de você, sem filtro; as visitas fechadas, como no Field", async () => {
    respostas["GET /api/ordens/os1/atividades/a1/atendimento"] = { status: 200, corpo: { equipamentos: [linhaG(1, "parado")] } };
    respostas["GET /api/ordens/os1/atividades/a2/atendimento"] = { status: 200, corpo: { equipamentos: [linhaG(2, "feito")] } };
    await montar(fixture());
    expect($("[data-precisa-de-voce]")).toBeNull();
    expect($("[data-filtros-equipamentos]")).toBeNull();
    expect($("[data-abrir-atividade='a1']")?.getAttribute("aria-expanded")).toBe("false");
    expect($("[data-abrir-atividade='a2']")?.getAttribute("aria-expanded")).toBe("false");
    expect(texto("[data-atividade='a1'] [data-feitos-visita]")).toBe("0 de 1 feito");
  });
});

describe("confirmação do cliente sem faixa (o que sobrou da parte 1)", () => {
  const concluida = (extra: Record<string, unknown> = {}) => fixture({
    status: "CONCLUIDA", prazos: [], previsaoConclusao: null, aceite: { situacao: "PENDENTE" },
    atividades: [atividade("a1", { status: "CONCLUIDA", equipamentos: [{ feito: true }] })], ...extra,
  });
  const aguardando = { status: 200, corpo: { estado: "AGUARDANDO", statusOs: "CONCLUIDA", caminhoPublico: "/aceite/tk1",
    aceite: { situacao: "PENDENTE", nome: null, confirmadoEm: null, metodo: null, ressalva: null, enviadoEm: "2026-10-29T13:00:00Z", enviadoCanal: "WHATSAPP", enviadoPara: "(48) 99999-0000" } } };
  const copiados: string[] = [];
  beforeEach(() => {
    copiados.length = 0;
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => { copiados.push(t); } }, configurable: true });
    respostas["GET /api/ordens/os1/aceite"] = aguardando;
    respostas["GET /api/ordens/os1/atividades/a1/atendimento"] = { status: 200, corpo: { bloqueada: true, equipamentos: [] } };
  });

  it("aguardando: nada de faixa âmbar; o botão 'Pedir a confirmação do cliente' envia, e a seta tem copiar o link e colher a assinatura", async () => {
    const { montarPermissoes } = await import("@/lib/permissoes");
    respostas["POST /api/ordens/os1/aceite/enviar"] = { status: 200, corpo: { canal: "EMAIL", publicUrl: "https://x/aceite/tk1", emailEnviado: true, emailPara: "a@b.c" } };
    // quem opera e não fatura: a confirmação é a ação do momento
    await montar(concluida(), undefined, montarPermissoes({ ordens: ["visualizar", "editar", "concluir"] }));
    expect($("[data-aceite-titulo]")).toBeNull();
    expect($("[data-acoes-aceite]")).toBeNull();
    expect(frase()).toContain("aguardando o cliente confirmar");
    expect($("[data-proxima-acao]")?.getAttribute("data-proxima-acao")).toBe("pedir-aceite");
    await clicar($("[data-acao-principal='pedir-aceite'] [data-enviar-aceite]"));
    expect(chamadas.find((c) => c.metodo === "POST" && !c.url.endsWith("/resumo"))).toMatchObject({ url: "/api/ordens/os1/aceite/enviar" });
    await clicar($("[data-mais-aceite]"));
    expect(doMenu("[data-mais-enviar-aceite]")?.textContent).toContain("Último pedido em 29/10/2026");
    await clicar(doMenu("[data-mais-copiar-aceite]"));
    expect(copiados).toEqual([`${window.location.origin}/aceite/tk1`]);
    await clicar($("[data-mais-aceite]"));
    await clicar(doMenu("[data-mais-colher-aceite]"));
    expect(document.querySelector("[role='dialog']")?.textContent).toContain("Aceite do cliente");
  });

  it("24/12, cliente ausente: registra com o nome de quem informou, sem assinatura; a confirmação continua pendente e o aviso aparece na OS", async () => {
    const { montarPermissoes } = await import("@/lib/permissoes");
    respostas["POST /api/ordens/os1/aceite/ausente"] = { status: 200, corpo: { ok: true } };
    await montar(concluida(), undefined, montarPermissoes({ ordens: ["visualizar", "editar", "concluir"] }));
    await clicar($("[data-mais-aceite]"));
    expect(doMenu("[data-mais-cliente-ausente]")!.className).toContain("lg:hidden");
    await clicar(doMenu("[data-mais-cliente-ausente]"));
    expect(document.querySelector("[data-cliente-ausente]")!.textContent).toContain("A confirmação do cliente continua pendente.");
    const a = aguardando.corpo;
    respostas["GET /api/ordens/os1/aceite"] = { status: 200, corpo: { ...a, aceite: { ...a.aceite, recusa: { motivo: "Cliente ausente", em: "2026-10-30T13:00:00Z", por: "Ana Souza" } } } };
    await clicar(document.querySelector("[data-registrar-ausente]") as HTMLElement);
    await esperar();
    expect(chamadas.find((c) => c.url.endsWith("/aceite/ausente"))).toMatchObject({ metodo: "POST", corpo: { observacao: null } });
    expect(document.querySelector("[data-cliente-ausente]")).toBeNull();
    expect($("[data-aceite-recusado]")!.textContent).toContain("Cliente ausente");
    expect($("[data-aceite-recusado]")!.textContent).toContain("Ana Souza");
    expect($("[data-proxima-acao]")?.getAttribute("data-proxima-acao")).toBe("pedir-aceite");
  });

  it("a janela Compartilhar OS (parte 6): Link da OS e Link de Assinatura, cada um com E-mail, WhatsApp e Copiar; colher e os relatórios no fim", async () => {
    respostas["GET /api/ordens/os1/compartilhar"] = { status: 200, corpo: { link: "https://x/relatorio/os/tkr", tipo: "relatorio", motivo: null, para: { cliente: "Mercado Teste", emails: ["a@b.c", "d@e.f"], motivo: null } } };
    respostas["POST /api/ordens/os1/compartilhar"] = { status: 200, corpo: { emailEnviado: true, emailPara: "a@b.c" } };
    respostas["POST /api/ordens/os1/aceite/enviar"] = { status: 200, corpo: { canal: "EMAIL", publicUrl: "https://x/aceite/tk1", emailEnviado: true, emailPara: "a@b.c" } };
    await montar(concluida());
    expect($("[data-proxima-acao]")?.getAttribute("data-proxima-acao")).toBe("faturar");
    expect($("[data-aceite-titulo]")).toBeNull();
    await abrirMais();
    expect(doMenu("[data-mais-enviar-aceite]")).toBeNull();
    await abrirMais();
    await clicar($("[data-compartilhar-os]"));
    const janela = document.querySelector("[data-compartilhar-janela]")!;
    expect([...janela.querySelectorAll("[data-compartilhar-bloco] h3")].map((h) => h.textContent)).toEqual(["Link da OS", "Link de assinatura"]);
    expect([...janela.querySelectorAll("[data-compartilhar-bloco='link-os'] [data-compartilhar]")].map((b) => b.textContent?.trim())).toEqual(["E-mail", "WhatsApp", "Copiar"]);
    expect([...janela.querySelectorAll("[data-compartilhar-bloco='link-assinatura'] [data-compartilhar]")].map((b) => b.textContent?.trim())).toEqual(["E-mail", "WhatsApp", "Copiar"]);
    expect(janela.querySelector("[data-para-quem-vai]")!.textContent).toBe("E-mail para Mercado Teste: a@b.c e mais 1."); // 24/12: antes de enviar
    expect(janela.querySelector("[data-colher-assinatura-agora]")).toBeTruthy();
    expect(janela.querySelector("[data-compartilhar-relatorios]")).toBeTruthy();
    await clicar(janela.querySelector("[data-compartilhar='link-os-copiar']") as HTMLElement);
    expect(copiados).toEqual(["https://x/relatorio/os/tkr"]);
    await clicar(janela.querySelector("[data-compartilhar='link-os-email']") as HTMLElement);
    expect(chamadas.find((c) => c.metodo === "POST" && c.url === "/api/ordens/os1/compartilhar")?.corpo).toEqual({ canal: "email" });
    await clicar(janela.querySelector("[data-compartilhar='assinatura-email']") as HTMLElement);
    expect(chamadas.some((c) => c.metodo === "POST" && c.url === "/api/ordens/os1/aceite/enviar?canal=email")).toBe(true);
    await clicar(janela.querySelector("[data-compartilhar='assinatura-copiar']") as HTMLElement);
    expect(copiados).toEqual(["https://x/relatorio/os/tkr", `${window.location.origin}/aceite/tk1`]);
  });

  it("o Mais opções na ordem do Field e, depois da linha, o do Frivo", async () => {
    await montar(concluida());
    await abrirMais();
    const itens = [...document.querySelectorAll("[data-menu-acoes] [role='menuitem']")].map((e) => e.textContent?.replace(/(na aba Cobrança|automático: .*|em ajuste manual|pede o motivo)$/, "").trim());
    // Linha 37 (23/12): "Imprimir" no Mais opções, como no Field, além do "Exportar em PDF" do topo. REABRIR OS
    // (19/12): na OS concluída, "Reabrir" (com a permissão "Reabrir OS"), antes do "Ajustar a situação à mão"
    expect(itens).toEqual(["Faturar", "Imprimir", "Arquivar atividades", "Abrir relatório", "Clonar OS", "Solicitar compra", "Emitir NFS-e", "Reabrir", "Ajustar a situação à mão", "Cancelar a OS"]);
    expect(doMenu("[data-mais-abrir-relatorio]")?.getAttribute("href")).toBe("/ordens/os1/relatorio"); // relatório único (21/12): sem versão
    await clicar(doMenu("[data-mais-arquivar-atividades]"));
    expect(document.querySelector("[data-arquivar-atividades]")?.textContent).toContain("Atividade a1");
  });

  it("Clonar leva o tipo da OS quando a visita não tem um só dela (OS que veio de um chamado)", async () => {
    await montar(concluida({ tipoOsId: "tipo-9" }));
    await abrirMais();
    expect(new URL(doMenu("[data-mais-duplicar]")!.getAttribute("href")!, "http://x").searchParams.get("tipoOsId")).toBe("tipo-9");
  });

  it("quem só visualiza não tem as ações; confirmado, a prova fecha o atendimento", async () => {
    const { montarPermissoes } = await import("@/lib/permissoes");
    await montar(concluida(), undefined, montarPermissoes({ ordens: ["visualizar"] }));
    expect($("[data-enviar-aceite]")).toBeNull();
    // no Mais opções, só Imprimir e Abrir relatório; no Compartilhar, copiar o link e os relatórios (enviar pede editar)
    await abrirMais();
    expect([...document.querySelectorAll("[data-menu-acoes] [role='menuitem']")].map((e) => e.textContent?.trim())).toEqual(["Imprimir", "Abrir relatório"]);
    await abrirMais();
    await clicar($("[data-compartilhar-os]"));
    expect(doMenu("[data-compartilhar='link-os-email']")).toBeNull();
    expect(doMenu("[data-compartilhar='assinatura-email']")).toBeNull();
    expect(doMenu("[data-compartilhar-relatorios]")).toBeTruthy();
    act(() => root.unmount()); caixa.remove();
    respostas["GET /api/ordens/os1/aceite"] = { status: 200, corpo: { estado: "CONFIRMADO", statusOs: "CONCLUIDA", caminhoPublico: null,
      aceite: { situacao: "CONFIRMADO", nome: "Marina Alves", confirmadoEm: "2026-10-29T14:44:00Z", metodo: "ASSINATURA_LOCAL", ressalva: null, vistoEm: "2026-10-29T15:00:00Z" } } };
    await montar(concluida({ aceite: { situacao: "CONFIRMADO" } }));
    expect($("[data-rodape-atendimento] [data-aceite-os='CONFIRMADO']")).toBeTruthy();
  });
});

describe("OS gerada de um orçamento (Gerar OS)", () => {
  it("a ficha (cartão Cliente e local) mostra o orçamento de origem com link; OS comum não mostra", async () => {
    await montar(fixture({ orcamentoOrigem: { id: "orc1", codigo: "ORC-0007" } }));
    const pilula = $<HTMLAnchorElement>("[data-orcamento-origem]")!;
    expect(pilula.getAttribute("href")).toBe("/orcamentos/orc1");
    expect(pilula.textContent?.replace(/\s+/g, " ").trim()).toBe("Do orçamento ORC-0007");
    expect(pilula.closest("[data-cartao='informacoes'] [data-origem-os]")).not.toBeNull();
    act(() => root.unmount()); caixa.remove();
    await montar(fixture({ orcamentoOrigem: null }));
    expect($("[data-orcamento-origem]")).toBeNull();
  });
});

describe("QA-24 / QA-31: quem abriu o chamado e por onde", () => {
  const historicoAbertura = (acao: string, nome: string) => [
    { id: "h0", acao, detalhes: `CHM-1 — ${nome}`, criadoEm: "2026-10-20T12:59:00Z", usuario: { nome: "Ana Gestora" } },
    // horas depois: linha própria (não vira consequência da abertura)
    { id: "h1", acao: "Status automático", detalhes: "ABERTA → AGENDADA", criadoEm: "2026-10-20T16:00:00Z", usuario: { nome: "Ana Gestora" } },
  ];
  // o histórico mora na aba Histórico; a ficha, na Geral
  const aberturaDoHistorico = () => [...document.querySelectorAll("[data-historico-item]")].find((li) => /Chamado aberto/.test(li.textContent ?? ""))?.textContent?.replace(/\s+/g, " ") ?? "";

  it("chamado pelo QR: etiqueta \"Chamado pelo QR\", Aberta por quem pediu e o histórico com o solicitante", async () => {
    await montar(fixture({ origem: "PORTAL_CLIENTE", canalAbertura: "QR_CODE", solicitanteNome: "Ana Ribeiro", historico: historicoAbertura("Chamado aberto via QR Code", "Ana Ribeiro") }));
    expect(texto("[data-origem-chamado]")).toBe("Chamado pelo QR");
    expect(texto("[data-aberta-por]")).toBe("Ana Ribeiro (QR Code)");
    await abrirAba("historico");
    expect(aberturaDoHistorico()).toContain("Ana Ribeiro (QR Code)");
    expect(aberturaDoHistorico()).not.toContain("Ana Gestora");
    // os registros da equipe continuam com quem fez
    expect(doMenu("[data-cartao='historico']")?.textContent).toContain("Ana Gestora");
  });

  it("chamado do portal: \"Chamado do portal\" e Aberta pelo contato; chamado antigo sem o canal usa o contato de origem", async () => {
    await montar(fixture({ origem: "PORTAL_CLIENTE", canalAbertura: "PORTAL", solicitanteNome: "Júlia Prado", historico: historicoAbertura("Chamado aberto pelo portal", "Júlia Prado") }));
    expect(texto("[data-origem-chamado]")).toBe("Chamado do portal");
    expect(texto("[data-aberta-por]")).toBe("Júlia Prado (portal)");
    await abrirAba("historico");
    expect(aberturaDoHistorico()).toContain("Júlia Prado (portal)");
    act(() => root.unmount()); caixa.remove();
    await montar(fixture({ origem: "PORTAL_CLIENTE", contatoOrigem: { nome: "Júlia Prado" } }));
    expect(texto("[data-origem-chamado]")).toBe("Chamado do portal");
    expect(texto("[data-aberta-por]")).toBe("Júlia Prado (portal)");
  });

  it("OS aberta pela equipe: sem etiqueta de chamado e Aberta por quem abriu, como antes", async () => {
    await montar(fixture());
    expect($("[data-origem-chamado]")).toBeNull();
    expect(texto("[data-aberta-por]")).toBe("Ana Gestora");
  });
});

describe("parte 5a: a etapa A conferir no topo da OS", () => {
  const concluida = (conferencia: Record<string, unknown>) => fixture({
    status: "CONCLUIDA",
    atividades: [atividade("a1", { status: "CONCLUIDA", equipamentos: [{ feito: true }] })],
    conferencia: { ligada: true, espera: true, conferentes: ["Ana Costa"], ...conferencia },
  });

  it("quem confere: o botão abre o painel Conferir (parte 5c); a frase diz 'falta conferir'; a trilha ganha o passo Conferida", async () => {
    respostas["GET /api/ordens/os1/materiais-campo"] = { status: 200, corpo: { linhas: [] } };
    await montar(concluida({ situacao: "A_CONFERIR" }));
    expect($("[data-proxima-acao]")?.getAttribute("data-proxima-acao")).toBe("conferir");
    // parte 5c: quem confere, fatura e opera (aqui, todas as permissões) vê "Conferir e faturar"
    expect(texto("[data-acao-principal='conferir']")).toBe("Conferir e faturar");
    expect(frase()).toContain("falta conferir");
    expect(frase()).not.toContain("falta faturar");
    expect(trilha()).toEqual([["ABERTA", "feito"], ["AGENDADA", "feito"], ["EM_ANDAMENTO", "feito"], ["CONCLUIDA", "atual"], ["CONFERIDA", "futuro"], ["FATURADA", "futuro"]]);
    // a frase ao lado já diz Concluída: a trilha mostra só o passo
    expect(frase()).toContain("Concluída");
    expect(texto("[data-trilha-os]")).toBe("4 de 6");
    expect($("[data-trilha-os]")?.getAttribute("title")).toBe("Aberta › Agendada › Em execução › Concluída › Conferida › Faturada");
    expect($("[data-com-quem-esta]")).toBeNull();
    expect($("[data-painel-conferir]")).toBeNull();
    await clicar($("[data-acao-principal='conferir']"));
    await esperar();
    expect($("[data-painel-conferir]")).not.toBeNull();
    // a aba Movimentações (com o aviso e o Aprovar de sempre) continua lá; o painel abre na Geral
    expect(abaAtiva()).toBe("geral");
  });

  it("quem fatura e não confere: sem botão de faturar; o topo diz com quem está", async () => {
    const { montarPermissoes } = await import("@/lib/permissoes");
    await montar(concluida({ situacao: "A_CONFERIR" }), undefined, montarPermissoes({ ordens: ["visualizar"], financeiro: ["visualizar", "medicoes"] }));
    expect($("[data-acao-principal]")).toBeNull();
    expect(texto("[data-com-quem-esta='conferir']")).toBe("Com Ana Costa para conferir");
    act(() => root.unmount()); caixa.remove();
    await montar(concluida({ situacao: "A_CONFERIR", conferentes: ["Ana Costa", "Bruno Lima"] }), undefined, montarPermissoes({ ordens: ["visualizar"], financeiro: ["visualizar", "medicoes"] }));
    expect(texto("[data-com-quem-esta='conferir']")).toBe("Com o administrativo para conferir");
  });

  it("conferida: o passo atual é Conferida e volta o Faturar", async () => {
    await montar(concluida({ situacao: "CONFERIDA" }));
    expect(texto("[data-trilha-os]")).toBe("5 de 6");
    expect(frase()).toContain("conferida · falta faturar");
    expect($("[data-proxima-acao]")?.getAttribute("data-proxima-acao")).toBe("faturar");
  });

  it("empresa sem a etapa: a trilha de sempre, com 5 passos", async () => {
    await montar(fixture({ status: "CONCLUIDA", atividades: [atividade("a1", { status: "CONCLUIDA", equipamentos: [{ feito: true }] })] }));
    expect(trilha().map(([e]) => e)).toEqual(["ABERTA", "AGENDADA", "EM_ANDAMENTO", "CONCLUIDA", "FATURADA"]);
    expect(texto("[data-trilha-os]")).toBe("4 de 5");
  });
});

describe("parte 5c: o painel Conferir", () => {
  const adicionalDecidido = {
    id: "ad9", descricao: "Troca do capacitor", statusCobranca: "COBRAR", valor: 180, criadoEm: "2026-10-29T13:00:00Z", atividade: { titulo: "Atividade" },
    equipamento: null, criadoPor: { nome: "Lucas Pereira" }, fotos: [], atividadeId: "a9", equipamentoId: null,
  };
  const ITEM_FILA = {
    id: "os1", numero: "OS-1", cliente: "Cliente", concluidaEm: "2026-10-30T12:00:00Z", tipos: ["Corretiva"], tecnicos: ["Rafael Souza"],
    lancados: [
      { id: "l1", produtoId: "pM", descricao: "Mangueira de dreno", unidade: "m", quantidade: 1.5, tecnico: "Rafael Souza", corrigido: false },
      { id: "l2", produtoId: "pG", descricao: "Fluido refrigerante R-410A", unidade: "kg", quantidade: 0.8, tecnico: "Rafael Souza", corrigido: false },
    ],
    previstos: [], destaques: [{ tipo: "FORA_DO_PREVISTO", texto: "Fluido refrigerante R-410A: lançado 0,8 kg, previsto 0,5 kg", produtoId: "pG" }],
    conferidoEm: null, conferidoPor: null,
  };
  const osConferir = () => fixture({
    status: "CONCLUIDA",
    atividades: [atividade("a1", { status: "CONCLUIDA", equipamentos: [{ feito: true }] })],
    conferencia: { ligada: true, espera: true, conferentes: ["Ana Costa"], situacao: "A_CONFERIR" },
    itensOrcamento: [
      { id: "io1", descricao: "Manutenção corretiva", tipo: "SERVICO", quantidade: 1, valorUnitario: 650, valorTotal: 650, executado: true },
      { id: "io2", descricao: "Mangueira de dreno", tipo: "PRODUTO", quantidade: 1.5, valorUnitario: 40, valorTotal: 60, executado: false, conferirCampo: true, materialCampoId: "l1" },
    ],
    servicosAdicionais: [adicionalDecidido],
  });
  const conferencia = (proxima: { id: string; restantes: number } | null = { id: "os2", restantes: 6 }) => ({
    status: 200, corpo: { conferencia: { situacao: "pendente", item: ITEM_FILA }, podeAprovar: true, proxima },
  });
  const abrirPainel = async () => { await clicar($("[data-acao-principal='conferir']")); await esperar(); };
  const linha = (chave: string) => $(`[data-linha-conferir="${chave}"]`);

  it("numa lista só: o serviço executado e o adicional decidido já aprovados; o material de campo a olhar; o lançado com o destaque", async () => {
    respostas["GET /api/ordens/os1/conferencia-materiais"] = conferencia();
    await montar(osConferir());
    await abrirPainel();
    expect(linha("item:io1")?.getAttribute("data-estado")).toBe("aprovado");
    expect(linha("adicional:ad9")?.getAttribute("data-estado")).toBe("aprovado");
    // o lançado que virou item cobrado aparece uma vez só, na linha do item
    expect(linha("item:io2")?.getAttribute("data-estado")).toBe("olhar");
    expect(linha("lancado:l1")).toBeNull();
    expect(linha("lancado:l2")?.querySelector("[data-destaque='FORA_DO_PREVISTO']")).not.toBeNull();
    expect(texto("[data-para-olhar]")).toBe("2 para olhar");
    // a cobrar: 650 + 60 + 180
    expect($("[data-a-cobrar]")?.getAttribute("data-a-cobrar")).toBe("890");
    // o material de campo a conferir segura o aprovar (o Faturar recusaria a OS com ele)
    expect(($("[data-aprovar-conferencia]") as HTMLButtonElement).disabled).toBe(true);
    expect(texto("[data-falta-aprovar]")).toBe("Falta 1 linha antes de aprovar");
  });

  it("Aprovar a linha confirma o material de campo pela rota de sempre; Corrigir edita quantidade e preço na própria linha", async () => {
    respostas["GET /api/ordens/os1/conferencia-materiais"] = conferencia();
    respostas["POST /api/ordens/os1/orcamento/io2/conferir-campo"] = { status: 200, corpo: { item: {} } };
    await montar(osConferir());
    await abrirPainel();
    await clicar(linha("item:io2")?.querySelector("[data-aprovar-linha]"));
    expect(chamadas.find((c) => c.url === "/api/ordens/os1/orcamento/io2/conferir-campo")?.corpo).toEqual({ acao: "confirmar", quantidade: 1.5, valorUnitario: 40 });
    expect(nav.refresh).toHaveBeenCalled();
    await clicar(linha("item:io2")?.querySelector("[data-corrigir-linha]"));
    expect(linha("item:io2")?.querySelector("[data-corrigir-qtd]")).not.toBeNull();
    expect(linha("item:io2")?.querySelector("[data-corrigir-preco]")).not.toBeNull();
    // o lançado incluso no serviço: só a quantidade (PATCH da correção de sempre)
    respostas["PATCH /api/ordens/os1/materiais-campo/l2"] = { status: 200, corpo: {} };
    await clicar(linha("lancado:l2")?.querySelector("[data-corrigir-linha]"));
    expect(linha("lancado:l2")?.querySelector("[data-corrigir-preco]")).toBeNull();
    await clicar(linha("lancado:l2")?.querySelector("[data-salvar-linha]"));
    expect(chamadas.find((c) => c.metodo === "PATCH")).toMatchObject({ url: "/api/ordens/os1/materiais-campo/l2", corpo: { quantidade: 0.8 } });
  });

  it("tudo em ordem: Aprovar e abrir a próxima aprova pela rota da fila e abre a próxima OS com o painel aberto", async () => {
    respostas["GET /api/ordens/os1/conferencia-materiais"] = conferencia();
    respostas["POST /api/materiais/conferencia"] = { status: 200, corpo: { conferidas: 1 } };
    const os = osConferir();
    os.itensOrcamento = [os.itensOrcamento[0]];
    await montar(os);
    await abrirPainel();
    expect(($("[data-aprovar-conferencia]") as HTMLButtonElement).disabled).toBe(false);
    expect(texto("[data-aprovar-proxima]")).toBe("Aprovar e abrir a próxima (6)");
    await clicar($("[data-aprovar-proxima]"));
    expect(chamadas.find((c) => c.url === "/api/materiais/conferencia")?.corpo).toEqual({ osIds: ["os1"] });
    expect(nav.push).toHaveBeenCalledWith("/ordens/os2?conferir=1");
  });

  it("quem só confere e fatura (o perfil Administrativo): 'Conferir materiais', sem 'Aprovar e faturar'; a mesma pessoa: 'Aprovar e faturar'", async () => {
    const { PRESETS } = await import("@/lib/permissoes");
    respostas["GET /api/ordens/os1/conferencia-materiais"] = conferencia(null);
    const os = osConferir();
    os.itensOrcamento = [os.itensOrcamento[0]];
    await montar(os, undefined, PRESETS.ADMINISTRATIVO);
    expect(texto("[data-acao-principal='conferir']")).toBe("Conferir materiais");
    await abrirPainel();
    expect($("[data-aprovar-e-faturar]")).toBeNull();
    expect($("[data-aprovar-proxima]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await montar(os);
    await abrirPainel();
    expect(texto("[data-aprovar-e-faturar]")).toMatch(/^Aprovar e faturar R\$\s?830,00$/);
  });

  it("o link ?conferir=1 abre a OS com o painel aberto; o X fecha", async () => {
    respostas["GET /api/ordens/os1/conferencia-materiais"] = conferencia();
    const [{ OsDetalhe }, { PermissoesProvider }] = await Promise.all([import("@/components/os/os-detalhe"), import("@/components/providers/permissoes-provider")]);
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(OsDetalhe, { os: osConferir(), conferirInicial: true }) })); });
    await esperar();
    expect($("[data-painel-conferir='pendente']")).not.toBeNull();
    await clicar($("[data-fechar-conferir]"));
    expect($("[data-painel-conferir]")).toBeNull();
  });
});
