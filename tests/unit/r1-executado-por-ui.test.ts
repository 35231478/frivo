// @vitest-environment happy-dom
/**
 * R1 "Executado por" nas telas (DOM de verdade; o servidor é um substituto):
 *  - o bloco: assinatura desenhada × nome em letra de rubrica, um bloco por técnico, nada quando não há executor;
 *  - o relatório da OS: com a seção desligada na configuração, o bloco some;
 *  - o relatório da atividade (R18, REL-4453): o fecho é o "Responsável técnico" com o código de verificação;
 *  - a ficha do colaborador: desenhar e salvar (PUT), quadro vazio, excluir com confirmação (DELETE), sem permissão só vê.
 * Regras e servidor: r1-executado-por(.pg).test.ts. Dados fictícios.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import type { ExecutorRelatorio } from "@/lib/relatorio-os/executado-por";
import { CONFIG_RELATORIO_PADRAO } from "@/lib/relatorio-os/config";
import { montarRelatorioOs, type OsParaRelatorio } from "@/lib/relatorio-os/dados";
import { MSG_ASSINATURA_TECNICO } from "@/lib/colaborador/assinatura";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const quadro = vi.hoisted(() => ({ vazio: false, limpou: 0 }));
const ditos = vi.hoisted(() => [] as string[]);
const confirma = vi.hoisted(() => ({ resposta: true, pedidos: [] as unknown[] }));
vi.mock("@/components/ui/avisos", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  toast: (m: string) => { ditos.push(m); },
  confirmar: async (o: unknown) => { confirma.pedidos.push(o); return confirma.resposta; },
}));
const DESENHO = `data:image/png;base64,${"QUJD".repeat(60)}`;
vi.mock("react-signature-canvas", async () => {
  const React = await import("react");
  return {
    default: React.forwardRef((p: any, ref: any) => {
      React.useImperativeHandle(ref, () => ({ isEmpty: () => quadro.vazio, clear: () => { quadro.limpou++; }, getCanvas: () => ({ toDataURL: () => DESENHO }), toData: () => [] }));
      return React.createElement("canvas", { ...p.canvasProps });
    }),
  };
});

const ASS = `data:image/png;base64,${"QVNT".repeat(40)}`;
const exec = (x: Partial<ExecutorRelatorio>): ExecutorRelatorio => ({
  tecnicoId: "t1", nome: "Rafael Moreira Teste", funcao: "Técnico de refrigeração", registro: "CFT 123456",
  concluidoEm: new Date("2026-11-20T18:40:00Z"), assinatura: null, ...x,
});

let root: Root | undefined; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/colaborador/assinatura-colaborador");
}, 120_000);
beforeEach(() => {
  quadro.vazio = false; quadro.limpou = 0; ditos.length = 0; pedidos = []; respostas = {};
  confirma.resposta = true; confirma.pedidos = [];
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

describe("bloco Executado por", () => {
  it("com assinatura sai a imagem; sem, o nome em letra de rubrica. Um bloco por técnico, com nome, função, registro e conclusão", async () => {
    const { ExecutadoPor } = await import("@/components/relatorio/executado-por");
    const html = renderToStaticMarkup(createElement(ExecutadoPor, { executores: [
      exec({ assinatura: ASS }),
      exec({ tecnicoId: "t2", nome: "Bianca Lopes Teste", funcao: "Auxiliar", registro: null }),
    ] }));
    const d = document.createElement("div"); d.innerHTML = html;
    expect(d.querySelector('[data-secao="executadoPor"]')?.textContent).toContain("Executado por");
    const blocos = [...d.querySelectorAll("[data-executor]")];
    expect(blocos).toHaveLength(2);
    expect(blocos[0].querySelector("[data-assinatura-executor]")?.getAttribute("src")).toBe(ASS);
    expect(blocos[0].querySelector("[data-rubrica-executor]")).toBeNull();
    expect(blocos[0].querySelector("[data-nome-executor]")?.textContent).toBe("Rafael Moreira Teste");
    expect(blocos[0].querySelector("[data-funcao-executor]")?.textContent).toBe("Técnico de refrigeração · CFT 123456");
    expect(blocos[0].querySelector("[data-conclusao-executor]")?.textContent).toBe("Concluído em 20/11/2026 às 15:40");
    expect(blocos[1].querySelector("[data-assinatura-executor]")).toBeNull();
    expect(blocos[1].querySelector("[data-rubrica-executor]")?.textContent).toBe("Bianca Lopes Teste");
    expect(blocos[1].querySelector("[data-funcao-executor]")?.textContent).toBe("Auxiliar");
    expect(html).not.toContain("—");
  });

  it("sem técnico que executou, nada sai (nem o título)", async () => {
    const { ExecutadoPor } = await import("@/components/relatorio/executado-por");
    expect(renderToStaticMarkup(createElement(ExecutadoPor, { executores: [] }))).toBe("");
  });
});

describe("nos documentos", () => {
  const os = (): OsParaRelatorio => ({
    numero: "OS-901", status: "CONCLUIDA", descricao: "Preventiva", observacoes: null,
    criadoEm: new Date("2026-11-01T12:00:00Z"), dataInicio: null, dataConclusao: null, previsaoConclusao: null,
    empresa: { nome: "Clima Fictícia Ltda", nomeFantasia: "Clima Fictícia", cnpj: "11222333000181", email: null, telefone: null, logo: null } as any,
    cliente: { nome: "Cliente Fictício", nomeFantasia: null, cpfCnpj: "12345678000199" } as any,
    unidade: { nome: "Matriz", logradouro: null, numero: null, bairro: null, cidade: null, estado: null, cep: null },
    contrato: null, equipamento: null, atividades: [],
  });

  it("relatório da OS: com a seção ligada (padrão) o bloco sai antes do rodapé; desligada, some", async () => {
    const { RelatorioOsDocumento } = await import("@/components/relatorio/relatorio-os-documento");
    const dados = montarRelatorioOs(os(), null);
    const ligado = renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados, config: CONFIG_RELATORIO_PADRAO, versao: "cliente", executadoPor: [exec({})] }));
    expect(ligado).toContain('data-secao="executadoPor"');
    expect(ligado).toContain("Rafael Moreira Teste");
    const config = { ...CONFIG_RELATORIO_PADRAO, executadoPor: { ativo: true, cliente: false } };
    const desligado = renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados, config, versao: "cliente", executadoPor: [exec({})] }));
    expect(desligado).not.toContain('data-secao="executadoPor"');
    // a versão interna continua com ele (cliente: false só tira da versão do cliente)
    expect(renderToStaticMarkup(createElement(RelatorioOsDocumento, { dados, config, versao: "interna", executadoPor: [exec({})] }))).toContain('data-secao="executadoPor"');
  });

  it("relatório da atividade (R18, REL-4453): o fecho é o 'Responsável técnico' com o código; assinatura só a capturada, nunca a rubrica", async () => {
    const { AtividadeDocumento } = await import("@/components/relatorio/atividade-documento");
    const base = {
      empresa: os().empresa, os: { numero: "OS-901", criadoEm: new Date("2026-11-01T12:00:00Z"), cliente: os().cliente }, numero: "REL-1",
      atividade: { id: "a1", titulo: "Preventiva", status: "CONCLUIDA", criadoEm: new Date("2026-11-01T12:00:00Z"), dataAgendada: null, duracaoMin: null, observacao: null, resumo: null, respostas: [], equipamentos: [], respostasEquipamento: [], tecnico: { nome: "Rafael Moreira Teste" }, tipoOs: null } as any,
      equipamentos: [], verificacao: { codigo: "AB12-CD34" },
    };
    const com = renderToStaticMarkup(createElement(AtividadeDocumento, { ...base, executadoPor: [exec({ assinatura: ASS })] }));
    expect(com).not.toContain('data-secao="executadoPor"');
    expect(com).toContain("Responsável técnico");
    expect(com).toContain("data-assinatura-responsavel");
    expect(com).not.toContain("data-rubrica-executor");
    expect(com).toContain('data-codigo-verificacao');
    expect(com).toContain("AB12-CD34");
    // sem assinatura capturada: nada no lugar
    const semAss = renderToStaticMarkup(createElement(AtividadeDocumento, { ...base, executadoPor: [exec({ assinatura: null })] }));
    expect(semAss).not.toContain("data-assinatura-responsavel");
    expect(semAss).not.toContain("data-rubrica-executor");
    // sem o "Executado por" (seção desligada): o técnico da atividade, sem assinatura
    const sem = renderToStaticMarkup(createElement(AtividadeDocumento, base));
    expect(sem).toContain("Rafael Moreira Teste");
    expect(sem).toContain("data-responsavel-tecnico");
    expect(sem).not.toContain("Técnico executor");
  });
});

describe("ficha do colaborador › Assinatura", () => {
  const URL_API = "/api/tecnicos/c1/assinatura";
  async function abrir(inicial: string | null, podeEditar = true) {
    const { AssinaturaColaborador } = await import("@/components/colaborador/assinatura-colaborador");
    await montar(createElement(AssinaturaColaborador, { colaboradorId: "c1", inicial, inicialEm: inicial ? "2026-11-10T13:00:00.000Z" : null, podeEditar }));
  }

  it("sem assinatura: avisa que o relatório sai com o nome; desenhar e salvar manda o PNG (PUT) e mostra a nova", async () => {
    await abrir(null);
    expect($("[data-sem-assinatura]")?.textContent).toContain("letra de rubrica");
    respostas[`PUT ${URL_API}`] = { status: 200, corpo: { assinatura: DESENHO, assinaturaEm: "2026-11-21T10:00:00.000Z" } };
    await clicar($("[data-desenhar-assinatura-colaborador]"));
    expect($("canvas[aria-label='Quadro de assinatura do colaborador']")).toBeTruthy();
    await clicar($("[data-salvar-assinatura-colaborador]"));
    expect(pedidos).toEqual([{ url: URL_API, metodo: "PUT", corpo: { assinatura: DESENHO } }]);
    expect($("[data-assinatura-atual] img")?.getAttribute("src")).toBe(DESENHO);
    expect($("[data-desenhar-assinatura-colaborador]")?.textContent).toContain("Trocar assinatura");
    expect(ditos).toEqual(["Assinatura salva. Vale para os próximos relatórios."]);
  });

  it("quadro vazio: não envia e pede a assinatura; Limpar limpa o quadro", async () => {
    await abrir(null);
    quadro.vazio = true;
    await clicar($("[data-desenhar-assinatura-colaborador]"));
    await clicar($("[data-salvar-assinatura-colaborador]"));
    expect(pedidos).toEqual([]);
    expect($("[data-erro-assinatura-colaborador]")?.textContent).toBe(MSG_ASSINATURA_TECNICO);
    await clicar($("[data-limpar-assinatura-colaborador]"));
    expect(quadro.limpou).toBe(1);
    expect($("[data-erro-assinatura-colaborador]")).toBeNull();
  });

  it("erro do servidor aparece na tela e o quadro continua aberto", async () => {
    await abrir(null);
    respostas[`PUT ${URL_API}`] = { status: 400, corpo: { erro: MSG_ASSINATURA_TECNICO } };
    await clicar($("[data-desenhar-assinatura-colaborador]"));
    await clicar($("[data-salvar-assinatura-colaborador]"));
    expect($("[data-erro-assinatura-colaborador]")?.textContent).toBe(MSG_ASSINATURA_TECNICO);
    expect($("[data-salvar-assinatura-colaborador]")).toBeTruthy();
    expect(ditos).toEqual([]);
  });

  it("com assinatura: mostra a imagem e quando foi gravada; Excluir confirma, manda DELETE e volta ao aviso", async () => {
    await abrir(ASS);
    expect($("[data-assinatura-atual] img")?.getAttribute("src")).toBe(ASS);
    expect($("[data-assinatura-atual]")?.textContent).toContain("Gravada em");
    // desistiu na confirmação: nada sai
    confirma.resposta = false;
    await clicar($("[data-excluir-assinatura-colaborador]"));
    expect(confirma.pedidos).toHaveLength(1);
    expect(pedidos).toEqual([]);
    expect($("[data-assinatura-atual]")).toBeTruthy();
    confirma.resposta = true;
    respostas[`DELETE ${URL_API}`] = { status: 200, corpo: { assinatura: null, assinaturaEm: null } };
    await clicar($("[data-excluir-assinatura-colaborador]"));
    expect(pedidos.map((p) => `${p.metodo} ${p.url}`)).toEqual([`DELETE ${URL_API}`]);
    expect($("[data-assinatura-atual]")).toBeNull();
    expect($("[data-sem-assinatura]")).toBeTruthy();
    expect(ditos).toEqual(["Assinatura excluída. Os próximos relatórios saem com o nome."]);
  });

  it("Cancelar fecha o quadro sem enviar nada", async () => {
    await abrir(ASS);
    await clicar($("[data-desenhar-assinatura-colaborador]"));
    await clicar(botao("Cancelar"));
    expect(pedidos).toEqual([]);
    expect($("[data-assinatura-atual] img")?.getAttribute("src")).toBe(ASS);
  });

  it("sem permissão de editar o colaborador: vê a assinatura, sem botões", async () => {
    await abrir(ASS, false);
    expect($("[data-assinatura-atual]")).toBeTruthy();
    expect($("[data-desenhar-assinatura-colaborador]")).toBeNull();
    expect($("[data-excluir-assinatura-colaborador]")).toBeNull();
  });
});
