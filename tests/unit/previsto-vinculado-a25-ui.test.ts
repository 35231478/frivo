// @vitest-environment happy-dom
/**
 * A25 (segunda rodada, item 7): PREVISTO x VINCULADO nas telas, num DOM de verdade:
 *  - Resumo da OS: o cartão "Previsto x executado" com "Previstos" e o aviso "Previstos 16, vinculados 15";
 *  - gaveta "Editar a OS": o campo "Equipamentos previstos" vai pelo PUT só quando muda (vazio = não informado);
 *    o erro do servidor cai no campo;
 *  - relatório da OS: o aviso no topo da versão interna; na do cliente só se a empresa marcar;
 *  - Configurações › Ordens de serviço: a chave "Preencher os equipamentos previstos pelo orçamento".
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";
import { permissoesTotais } from "@/lib/permissoes";
import { montarRelatorioOs, type OsParaRelatorio } from "@/lib/relatorio-os/dados";
import { CONFIG_RELATORIO_PADRAO, mesclarConfigRelatorio } from "@/lib/relatorio-os/config";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/ordens/a1", useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));

const RAIZ = path.resolve(__dirname, "../..");
let root: Root, caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await Promise.all([import("@/components/os/central/editar-os"), import("@/components/os/central/previsto-executado"), import("@/components/providers/permissoes-provider")]);
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url: String(url), metodo, corpo });
    const r = respostas[`${metodo} ${String(url).split("?")[0]}`] ?? { status: 200, corpo: metodo === "GET" ? [] : { id: "a1" } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: el })); });
  await esperar();
}
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 40)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
const escritas = () => chamadas.filter((c) => c.metodo !== "GET");
const eq = (id: string) => ({ id, nome: `Split ${id}`, marca: null, modelo: null, patrimonio: null });

describe("Resumo da OS: cartão Previsto x executado", () => {
  it("previsto diferente dos vinculados: o aviso no alto e o número 'Previstos' primeiro", async () => {
    const { PrevistoExecutado } = await import("@/components/os/central/previsto-executado");
    await montar(createElement(PrevistoExecutado, { os: {
      status: "EM_ANDAMENTO", quantidadePrevista: 16,
      atividades: [{ status: "AGENDADA", equipamentos: Array.from({ length: 15 }, (_, i) => ({ feito: i < 10, equipamentoId: `e${i}`, equipamento: eq(`e${i}`) })) }],
    } }));
    expect(texto($("[data-pe-aviso]"))).toBe("Previstos 16, vinculados 15");
    expect([...document.querySelectorAll("[data-pe]")].map((e) => e.getAttribute("data-pe"))).toEqual(["previsto", "vinculados", "atendidos", "nao-atendidos"]);
    expect(texto($("[data-pe='previsto'] dd"))).toBe("16");
    expect(texto($("[data-pe='vinculados'] dd"))).toBe("15");
  });

  it("previsto igual: sem aviso; sem previsto: o cartão de sempre (três números)", async () => {
    const { PrevistoExecutado } = await import("@/components/os/central/previsto-executado");
    await montar(createElement(PrevistoExecutado, { os: { status: "ABERTA", quantidadePrevista: 1, atividades: [{ status: "AGENDADA", equipamentos: [{ feito: false, equipamentoId: "a", equipamento: eq("a") }] }] } }));
    expect($("[data-pe-aviso]")).toBeNull();
    expect($("[data-pe='previsto']")).toBeTruthy();
    act(() => root.unmount()); caixa.remove();
    await montar(createElement(PrevistoExecutado, { os: { status: "ABERTA", atividades: [{ status: "AGENDADA", equipamentos: [{ feito: false, equipamentoId: "a", equipamento: eq("a") }] }] } }));
    expect($("[data-pe-aviso]")).toBeNull();
    expect($("[data-pe='previsto']")).toBeNull();
    expect(document.querySelectorAll("[data-pe]").length).toBe(3);
  });

  it("OS só com o previsto (nada vinculado ainda): aparece e avisa", async () => {
    const { PrevistoExecutado } = await import("@/components/os/central/previsto-executado");
    await montar(createElement(PrevistoExecutado, { os: { status: "ABERTA", quantidadePrevista: 4, atividades: [] } }));
    expect(texto($("[data-pe-aviso]"))).toBe("Previstos 4, vinculados 0");
    expect($("[data-pe-sem-equipamento]")).toBeNull();
  });
});

describe("gaveta Editar a OS: Equipamentos previstos", () => {
  const OS = {
    id: "a1", numero: "OS-0147", chamadoNumero: null, status: "AGENDADA", prioridade: "NORMAL", responsavelId: null, responsavel: null,
    previsaoConclusao: null, prazoExecucao: null, descricao: "Limpeza dos splits", observacoes: "", quantidadePrevista: 16,
  };
  const abrir = async (os: Record<string, unknown> = OS) => {
    const { EditarOs } = await import("@/components/os/central/editar-os");
    await montar(createElement(EditarOs, { os, aberto: true, onFechar: () => {}, onAtualizado: () => {} }));
  };

  it("abre com o gravado; mudar vai pelo PUT só com o campo; só número entra", async () => {
    await abrir();
    expect($<HTMLInputElement>("[data-previsto-os]")!.value).toBe("16");
    await digitar($("[data-previsto-os]"), "15a");
    expect($<HTMLInputElement>("[data-previsto-os]")!.value).toBe("15");
    await clicar($("[data-salvar-os]"));
    expect(escritas()).toEqual([{ url: "/api/ordens/a1", metodo: "PUT", corpo: { quantidadePrevista: "15", antes: expect.objectContaining({ quantidadePrevista: expect.any(String) }) } }]);
  });

  it("apagar = não informado (vai null); sem mudar, nada vai ao servidor", async () => {
    await abrir();
    await clicar($("[data-salvar-os]"));
    expect(escritas()).toEqual([]);
    await digitar($("[data-previsto-os]"), "");
    await clicar($("[data-salvar-os]"));
    expect(escritas()).toEqual([{ url: "/api/ordens/a1", metodo: "PUT", corpo: { quantidadePrevista: null, antes: expect.objectContaining({ quantidadePrevista: expect.any(String) }) } }]);
  });

  it("OS sem previsto abre vazia; o erro do servidor cai no campo", async () => {
    respostas["PUT /api/ordens/a1"] = { status: 400, corpo: { erro: "Informe um número inteiro de 1 a 9999, ou deixe vazio.", campos: { quantidadePrevista: "Informe um número inteiro de 1 a 9999, ou deixe vazio." } } };
    await abrir({ ...OS, quantidadePrevista: null });
    expect($<HTMLInputElement>("[data-previsto-os]")!.value).toBe("");
    await digitar($("[data-previsto-os]"), "0");
    await clicar($("[data-salvar-os]"));
    expect($('[data-campo-nome="quantidadePrevista"]')?.querySelector("[data-erro-campo]")?.textContent).toBe("Informe um número inteiro de 1 a 9999, ou deixe vazio.");
  });

  it("em leitura, o campo não muda", async () => {
    const { EditarOs } = await import("@/components/os/central/editar-os");
    await montar(createElement(EditarOs, { os: OS, aberto: true, onFechar: () => {}, onAtualizado: () => {}, somenteLeitura: true }));
    expect($<HTMLInputElement>("[data-previsto-os]")!.disabled).toBe(true);
  });
});

describe("relatório da OS", () => {
  const equip = (id: string) => ({ id, tipo: "AR_CONDICIONADO_SPLIT", marca: "", modelo: "", numeroSerie: null, patrimonio: null, nome: `Split ${id}`, capacidade: null, setor: null, localizacao: null });
  const os = (quantidadePrevista: number | null): OsParaRelatorio => ({
    numero: "OS-1", status: "CONCLUIDA", descricao: "Limpeza", observacoes: null, criadoEm: new Date("2026-11-01T12:00:00Z"), dataInicio: null, dataConclusao: null, previsaoConclusao: null,
    quantidadePrevista, empresa: { nome: "Clima Fictícia", cnpj: "12345678000190" } as OsParaRelatorio["empresa"], cliente: { nome: "Cliente Fictício", cpfCnpj: "1" } as OsParaRelatorio["cliente"],
    unidade: null, contrato: null, equipamento: null,
    atividades: [{ id: "at1", titulo: "Limpeza", status: "CONCLUIDA", criadoEm: new Date("2026-11-01T12:00:00Z"), dataAgendada: null, duracaoMin: null, observacao: null, resumo: null, respostas: [], respostasEquipamento: [], equipamentos: [{ feito: true, equipamento: equip("a") }, { feito: true, equipamento: equip("b") }] }],
  });
  const documento = async (q: number | null, config = CONFIG_RELATORIO_PADRAO) => {
    const { RelatorioOsDocumento } = await import("@/components/relatorio/relatorio-os-documento");
    return renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados: montarRelatorioOs(os(q), null), config }));
  };
  const ligada = mesclarConfigRelatorio({ previstoVinculado: { ativo: true, cliente: true } });

  it("ligada pela empresa: o aviso no topo, logo depois do Resultado", async () => {
    const h = await documento(3, ligada);
    expect(h).toContain('data-secao="previstoVinculado"');
    expect(h.replace(/<[^>]+>/g, "")).toContain("Equipamentos: Previstos 3, vinculados 2");
    expect(h.indexOf('data-secao="previstoVinculado"')).toBeGreaterThan(h.indexOf('data-secao="resultado"'));
  });

  it("relatório único (21/12): não sai por padrão (era só da versão interna); sai se a empresa marcar; desligada não sai; sem diferença não sai", async () => {
    expect(await documento(3)).not.toContain("previstoVinculado");
    expect(await documento(3, ligada)).toContain('data-secao="previstoVinculado"');
    expect(await documento(3, mesclarConfigRelatorio({ previstoVinculado: { ativo: false, cliente: true } }))).not.toContain("previstoVinculado");
    expect(await documento(2, ligada)).not.toContain("previstoVinculado");
    expect(await documento(null, ligada)).not.toContain("previstoVinculado");
  });
});

describe("Configurações › Ordens de serviço", () => {
  it("a chave do previsto pelo orçamento está no grupo da OS, com a explicação no (i); a API aceita a chave", () => {
    const tela = fs.readFileSync(path.join(RAIZ, "components/forms/configuracoes-client.tsx"), "utf8");
    const grupo = tela.slice(tela.indexOf('{parte === "os" && <>'), tela.indexOf("</ToggleGroup>", tela.indexOf('{parte === "os" && <>')));
    expect(grupo).toContain('label="Preencher os equipamentos previstos pelo orçamento" dica={DICA_PREVISTO_ORCAMENTO}');
    expect(grupo).toContain('checked={cfg.osPrevistoDoOrcamento} onChange={() => toggleCfg("osPrevistoDoOrcamento")}');
    expect(fs.readFileSync(path.join(RAIZ, "app/api/configuracoes/route.ts"), "utf8")).toContain("osPrevistoDoOrcamento: z.boolean().optional(),");
  });
});
