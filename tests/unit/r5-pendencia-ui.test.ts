// @vitest-environment happy-dom
/**
 * R5 "Orçamento a fazer" nas telas (DOM de verdade; o servidor é um substituto; dados fictícios):
 *  - o cartão da OS: aberta (de onde veio, o pedido do técnico, o prazo, Criar orçamento e Dispensar só para quem faz
 *    orçamento), vencida, orçada, dispensada; o rastro dos orçamentos nascidos e a OS de execução; nada quando não há;
 *  - dispensar: o motivo é obrigatório (no campo), o POST leva a ação e o motivo, o cartão relê e o sino é avisado;
 *  - "Criar orçamento": a gaveta abre o construtor com a OS de origem e, ao lado, o que o técnico escreveu e as fotos;
 *  - o indicador da lista de orçamentos.
 * Regras: r5-pendencia.test.ts; servidor: r5-pendencia-pg.test.ts.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { MSG_MOTIVO } from "@/lib/orcamentos/pendencia";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const ditos = vi.hoisted(() => [] as string[]);
const sino = vi.hoisted(() => ({ vezes: 0 }));
const form = vi.hoisted(() => ({ props: null as any }));
vi.mock("@/components/ui/avisos", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  toast: (m: string) => { ditos.push(m); },
  confirmar: async () => true,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => createElement("a", { href, ...p }, children) }));
vi.mock("@/lib/ui/sino", () => ({ atualizarSino: () => { sino.vezes++; } }));
// O construtor de verdade é testado à parte: aqui só o que a gaveta lhe entrega
vi.mock("@/components/forms/orcamento-form", () => ({
  OrcamentoForm: (p: any) => { form.props = p; return createElement("div", { "data-form-stub": p.osOrigem?.id ?? "" }, p.descricaoInicial ?? ""); },
}));

let root: Root | undefined; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;

beforeAll(async () => {
  await import("@/components/os/os-pendencia-orcamento");
}, 120_000);
beforeEach(() => {
  ditos.length = 0; sino.vezes = 0; form.props = null; pedidos = []; respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const u = String(entrada); const metodo = init?.method ?? "GET";
    pedidos.push({ url: u, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = respostas[`${metodo} ${u}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); root = undefined; vi.unstubAllGlobals(); });

const $ = (s: string) => document.body.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function montar(e: React.ReactElement) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(e); }); await esperar();
}
const botao = (t: string) => $$("button").find((b) => b.textContent?.trim() === t) ?? null;
function digitar(el: HTMLTextAreaElement, valor: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => { set.call(el, valor); el.dispatchEvent(new Event("input", { bubbles: true })); });
}

const PENDENCIA = {
  id: "p1", origem: "CONCLUSAO", situacao: "ABERTA", estado: "ABERTA", prazoEm: "2027-04-19T21:00:00.000Z", prazo: "até 19/04 às 18:00",
  criadoEm: "2027-04-15T13:00:00.000Z", resolvidaEm: null, dispensaMotivo: null, dispensadaPor: null, orcamento: null,
  origemTexto: "A OS de Vistoria foi concluída e pede orçamento.", pedidoTecnico: "Trocar o split da recepção",
};
const NASCIDO = { id: "orc1", codigo: "ORC-2027-0007", nome: "Troca do split", status: "APROVADO", totalGeral: 3500, enviadoEm: "2027-04-16T12:00:00.000Z", criadoEm: "2027-04-16T11:00:00.000Z", osGerada: { id: "osX", numero: "OS-2027-0099" } };

async function cartao(dados: any, podeAgir = true) {
  const { CartaoPendenciaOrcamento } = await import("@/components/os/os-pendencia-orcamento");
  const props = { dados, osId: "os1", numero: "OS-2027-0042", podeAgir, aoMudar: vi.fn() };
  const Teste = () => {
    const [d, setD] = useState(false);
    return createElement(CartaoPendenciaOrcamento, { ...props, dispensando: d, setDispensando: setD });
  };
  await montar(createElement(Teste));
  return props;
}

describe("o cartão na OS", () => {
  it("aberta: de onde veio, o pedido do técnico, o prazo (sem travar nada) e as duas ações para quem faz orçamento", async () => {
    await cartao({ pendencia: PENDENCIA, orcamentos: [] });
    expect($("[data-pendencia-orcamento]")?.dataset.pendenciaOrcamento).toBe("ABERTA");
    expect($("[data-pendencia-titulo]")?.textContent).toBe("Orçamento a fazer");
    expect($("[data-pendencia-origem]")?.textContent).toBe("A OS de Vistoria foi concluída e pede orçamento.");
    expect($("[data-pendencia-pedido]")?.textContent).toBe("O técnico escreveu: “Trocar o split da recepção”");
    expect($("[data-pendencia-prazo]")?.textContent).toBe("Prazo: até 19/04 às 18:00. Não trava a OS nem o faturamento.");
    expect($("[data-criar-orcamento='origem']")?.textContent).toContain("Criar orçamento");
    expect(botao("Dispensar")).toBeTruthy();
    expect(document.body.textContent).not.toContain("—");
  });

  it("na coluna estreita da OS os botões vêm numa linha própria, abaixo do texto (lado a lado, o texto era espremido)", async () => {
    await cartao({ pendencia: { ...PENDENCIA, estado: "VENCIDA" }, orcamentos: [] });
    const acoes = $("[data-acoes-pendencia]")!;
    const texto = $("[data-pendencia-titulo]")!.parentElement!;
    // as ações são irmãs da linha do texto (filhas do cartão), nunca dentro da mesma linha flex do texto
    expect(acoes.parentElement).toBe($("[data-pendencia-orcamento]"));
    expect(texto.parentElement!.contains(acoes)).toBe(false);
    expect(texto.parentElement!.className).not.toContain("flex-wrap");
  });

  it("vencida: o título e o prazo em vermelho; sem a permissão, nenhuma ação", async () => {
    await cartao({ pendencia: { ...PENDENCIA, estado: "VENCIDA" }, orcamentos: [] }, false);
    expect($("[data-pendencia-orcamento]")?.dataset.pendenciaOrcamento).toBe("VENCIDA");
    expect($("[data-pendencia-titulo]")?.textContent).toBe("Orçamento a fazer: prazo vencido");
    expect($("[data-pendencia-prazo]")?.textContent).toContain("Venceu.");
    expect($("[data-acoes-pendencia]")).toBeNull();
  });

  it("orçada: o orçamento que fechou; e o rastro com o status, o total e a OS de execução", async () => {
    await cartao({ pendencia: { ...PENDENCIA, situacao: "ORCADA", estado: "ORCADA", orcamento: { id: "orc1", codigo: "ORC-2027-0007" }, resolvidaEm: "2027-04-16T11:00:00.000Z" }, orcamentos: [NASCIDO] });
    expect($("[data-pendencia-titulo]")?.textContent).toBe("Orçamento feito");
    expect($("[data-pendencia-orcada] a")?.getAttribute("href")).toBe("/orcamentos/orc1");
    expect($("[data-acoes-pendencia]")).toBeNull();
    const linha = $("[data-orcamento-nascido='orc1']")!;
    expect(linha.textContent).toContain("ORC-2027-0007");
    expect(linha.textContent).toContain("Aprovado");
    expect(linha.querySelector("[data-os-execucao='osX'] a")?.getAttribute("href")).toBe("/ordens/osX");
  });

  it("dispensada: quem, quando e o motivo", async () => {
    await cartao({ pendencia: { ...PENDENCIA, situacao: "DISPENSADA", estado: "DISPENSADA", dispensaMotivo: "Cliente desistiu", dispensadaPor: "Bia Vendas", resolvidaEm: "2027-04-16T11:00:00.000Z" }, orcamentos: [] });
    expect($("[data-pendencia-titulo]")?.textContent).toBe("Orçamento dispensado");
    expect($("[data-pendencia-dispensada]")?.textContent).toMatch(/^Dispensado por Bia Vendas em 16\/04\/2027.*Motivo: Cliente desistiu$/);
  });

  it("sem pendência e sem orçamento nascido: nada; só o rastro: “Orçamentos desta OS”", async () => {
    await cartao({ pendencia: null, orcamentos: [] });
    expect($("[data-pendencia-orcamento]")).toBeNull();
    act(() => root!.unmount()); root = undefined;
    await cartao({ pendencia: null, orcamentos: [NASCIDO] });
    expect($("[data-pendencia-orcamento]")?.dataset.pendenciaOrcamento).toBe("RASTRO");
    expect($("[data-pendencia-titulo]")?.textContent).toBe("Orçamentos desta OS");
  });
});

describe("dispensar", () => {
  it("o motivo é obrigatório; o POST leva a ação e o motivo; o cartão relê e o sino é avisado", async () => {
    const { OsPendenciaOrcamento } = await import("@/components/os/os-pendencia-orcamento");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { permissoesTotais } = await import("@/lib/permissoes");
    respostas["GET /api/ordens/os1/pendencia-orcamento"] = { status: 200, corpo: { pendencia: PENDENCIA, orcamentos: [], podeAgir: true } };
    await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), usuarioId: "u1", empresaId: "e1" } as any,
      createElement(OsPendenciaOrcamento, { osId: "os1", numero: "OS-2027-0042", statusOs: "CONCLUIDA" })));
    expect($("[data-pendencia-orcamento]")?.dataset.pendenciaOrcamento).toBe("ABERTA");
    await clicar(botao("Dispensar"));
    const campo = $("[data-motivo-dispensa]") as HTMLTextAreaElement;
    expect(campo).toBeTruthy();
    await clicar($("[data-confirmar-dispensa]"));
    expect($("[data-erro-dispensa]")?.textContent).toBe(MSG_MOTIVO);
    expect(pedidos.filter((p) => p.metodo === "POST")).toHaveLength(0);

    digitar(campo, "Cliente desistiu da obra");
    respostas["GET /api/ordens/os1/pendencia-orcamento"] = { status: 200, corpo: { pendencia: { ...PENDENCIA, situacao: "DISPENSADA", estado: "DISPENSADA", dispensaMotivo: "Cliente desistiu da obra", dispensadaPor: "Ana" }, orcamentos: [], podeAgir: true } };
    await clicar($("[data-confirmar-dispensa]"));
    const post = pedidos.find((p) => p.metodo === "POST");
    expect(post).toEqual({ url: "/api/ordens/os1/pendencia-orcamento", metodo: "POST", corpo: { acao: "dispensar", motivo: "Cliente desistiu da obra" } });
    expect(ditos).toContain("Orçamento dispensado.");
    expect(sino.vezes).toBe(1);
    expect($("[data-pendencia-orcamento]")?.dataset.pendenciaOrcamento).toBe("DISPENSADA");
    expect($("[data-form-dispensa]")).toBeNull();
  });

  it("o erro do servidor fica no formulário (ex.: já resolvida)", async () => {
    await cartao({ pendencia: PENDENCIA, orcamentos: [] });
    respostas["POST /api/ordens/os1/pendencia-orcamento"] = { status: 409, corpo: { erro: "A pendência já foi resolvida. Atualize a página." } };
    await clicar(botao("Dispensar"));
    digitar($("[data-motivo-dispensa]") as HTMLTextAreaElement, "Cliente desistiu");
    await clicar($("[data-confirmar-dispensa]"));
    expect($("[data-erro-dispensa]")?.textContent).toBe("A pendência já foi resolvida. Atualize a página.");
  });
});

describe("Criar orçamento (a gaveta da OS de origem)", () => {
  it("abre o construtor com a OS de origem e a descrição; ao lado, o que o técnico escreveu e as fotos", async () => {
    respostas["GET /api/orcamentos/form-dados?origemOsId=os1"] = { status: 200, corpo: { clientes: [], catalogoServicos: [], catalogoProdutos: [], osOrigem: { id: "os1", numero: "OS-2027-0042" }, descricaoInicial: "Equipamentos da OS-2027-0042:\n- Split Sala 1" } };
    respostas["GET /api/ordens/os1/pendencia-orcamento?painel=1"] = { status: 200, corpo: {
      atividades: [{ id: "a1", titulo: "Vistoria", tipo: "Vistoria", tecnico: "João Silva", concluidaEm: "2027-04-15T13:00:00.000Z", observacao: "Cliente quer trocar o split.", resumo: null, pedidoOrcamento: "Compressor com ruído", equipamentos: [{ equipamento: "Split Sala 1", observacao: "Gabinete trincado" }] }],
      atencao: [{ item: "Ruído do compressor", observacao: "Alto", equipamento: "Split Sala 1" }],
      equipamentos: [{ id: "eqA", titulo: "Split Sala 1", detalhe: null }],
      fotos: [{ chave: "EXECUCAO:f1", src: "/api/fotos-atendimento/f1", legenda: "Placa do equipamento", equipamento: "Split Sala 1" }],
    } };
    await cartao({ pendencia: PENDENCIA, orcamentos: [] });
    await clicar($("[data-criar-orcamento='origem']"));
    expect(pedidos.map((p) => p.url)).toEqual(expect.arrayContaining(["/api/orcamentos/form-dados?origemOsId=os1", "/api/ordens/os1/pendencia-orcamento?painel=1"]));
    expect($("[data-gaveta-orcamento='origem']")).toBeTruthy();
    expect($("[data-form-stub]")?.dataset.formStub).toBe("os1");
    expect(form.props.osOrigem).toEqual({ id: "os1", numero: "OS-2027-0042" });
    expect(form.props.embutido.osId).toBe("os1");
    const notas = $("[data-notas-da-os='os1']")!;
    expect(notas.textContent).toContain("O que foi visto na OS-2027-0042"); // QA-17: sem "OS OS-"
    expect(notas.querySelector("[data-pedido-tecnico]")?.textContent).toBe("Precisa de orçamento. Compressor com ruído");
    expect(notas.querySelector("[data-nota-observacao]")?.textContent).toBe("Cliente quer trocar o split.");
    expect(notas.textContent).toContain("Split Sala 1: Gabinete trincado");
    expect(notas.querySelector("[data-notas-atencao]")?.textContent).toContain("Ruído do compressor. Alto");
    expect(notas.querySelector("[data-notas-fotos] img")?.getAttribute("src")).toBe("/api/fotos-atendimento/f1");
    // salvou: avisa e o cartão relê
    await act(async () => { form.props.embutido.onSalvo({ id: "orcN", codigo: "ORC-2027-0010" }); });
    expect(ditos).toContain("Orçamento ORC-2027-0010 criado a partir desta OS.");
  });

  it("OS sem observação nem foto: diz isso, sem inventar", async () => {
    const { ConteudoNotas } = await import("@/components/os/os-notas-para-orcamento");
    const html = renderToStaticMarkup(createElement(ConteudoNotas, { notas: { atividades: [{ id: "a", titulo: "Vistoria", tipo: "Vistoria", tecnico: null, concluidaEm: null, observacao: null, resumo: null, pedidoOrcamento: null, equipamentos: [] }], atencao: [], equipamentos: [], fotos: [] } }));
    expect(html).toContain("O técnico não deixou observação nem foto nesta OS.");
  });
});

describe("o indicador da lista de orçamentos", () => {
  it("concluídas, com orçamento enviado e aprovado, com o percentual sobre as concluídas", async () => {
    const { IndicadorVistoriasOrcamento } = await import("@/components/orcamento/indicador-vistorias");
    const d = document.createElement("div");
    d.innerHTML = renderToStaticMarkup(createElement(IndicadorVistoriasOrcamento, { dados: { concluidas: 3, enviados: 2, aprovados: 1 }, rotuloPeriodo: "Abril de 2027" }));
    expect(d.querySelector("[data-indicador-concluidas]")?.textContent).toBe("3 concluídas");
    expect(d.querySelector("[data-indicador-enviados]")?.textContent).toBe("2 com orçamento enviado (67%)");
    expect(d.querySelector("[data-indicador-aprovados]")?.textContent).toBe("1 com orçamento aprovado (33%)");
    d.innerHTML = renderToStaticMarkup(createElement(IndicadorVistoriasOrcamento, { dados: { concluidas: 0, enviados: 0, aprovados: 0 }, rotuloPeriodo: "Abril de 2027" }));
    expect(d.querySelector("[data-indicador-enviados]")?.textContent).toBe("0 com orçamento enviado");
    expect(d.textContent).not.toContain("—");
  });
});
