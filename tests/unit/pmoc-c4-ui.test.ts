// @vitest-environment happy-dom
/**
 * PMOC C4 na tela, num DOM de verdade (o servidor é um substituto; as regras e o banco estão em pmoc-c4 e pmoc-c4-pg):
 *  - no "Enviar ao cliente", "O que enviar": o documento do plano ou o relatório de um mês (do mais novo ao início do plano);
 *  - "Ver o PDF" abre o que foi escolhido; o envio leva o mês; sem mês, segue o documento como antes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { PmocDados } from "@/components/pmoc/pmoc-editor";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
const navegacao = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: navegacao.push, replace: vi.fn() }), usePathname: () => "/pmoc/p1", useSearchParams: () => new URLSearchParams() }));

const AGORA = new Date("2027-03-15T15:00:00.000Z"); // 15/03/2027, 12:00 em Brasília
const URL_P = "/api/pmocs/p1";

let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
  navegacao.push.mockClear(); navegacao.refresh.mockClear();
  pedidos = []; respostas = {
    "GET /api/tecnicos": { status: 200, corpo: [{ id: "tRita", nome: "Rita Campos (fictícia)" }, { id: "tLia", nome: "Lia Souza (fictícia)" }] },
    "GET /api/equipes?resumo=1": { status: 200, corpo: [{ id: "eqNorte", nome: "Norte" }] },
    "GET /api/contratos?clienteId=c1": { status: 200, corpo: [{ id: "k1", numero: "CT-2027-001", status: "ATIVO" }, { id: "k9", numero: "CT-2020-009", status: "ENCERRADO" }] },
  };
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    pedidos.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root; vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

const $ = <T extends Element = HTMLElement>(s: string) => (document.body.querySelector(s) as T | null);
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
/** Os avisos (toasts) ficam na pilha global entre os testes: vale o último */
const ultimoToast = (tipo = "sucesso") => { const l = document.querySelectorAll(`[data-toast='${tipo}'] [data-toast-texto]`); return texto(l[l.length - 1] ?? null); };
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const escolher = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
};
async function montar(elemento: React.ReactElement) {
  if (root) { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(elemento); });
  await esperar();
}

const Q1 = { id: "q1", nome: "Split recepção", marca: "LG", modelo: "S4", patrimonio: null, tipo: "AR_CONDICIONADO_SPLIT", capacidade: null, setor: null, localizacao: null, ativo: true, unidadeId: "u1", tipoEquipamento: null, unidade: { nome: "Sede Centro", clienteId: "c1" } };
/** Plano publicado e vigente (até 11/11/2027), com RT, ART e um equipamento */
const plano = (extra: Partial<PmocDados> = {}): PmocDados => ({
  id: "p1", nome: "PMOC 2027 — Clínica", descricao: "Texto", clienteId: "c1", unidadeId: "u1", dataInicio: "2026-11-12", dataExpiracao: "2027-11-11",
  status: "PUBLICADO", responsavelTecnicoId: null, rtNome: "Eng. Paula", rtCrea: "CREA-GO 1", artNumero: "ART-1", artArquivoNome: null, artArquivoTipo: null, artArquivoTamanho: null, ativo: true,
  cliente: { id: "c1", nome: "Clínica Boa Saúde (fictícia)", nomeFantasia: null }, unidade: { id: "u1", nome: "Sede Centro", cidade: null, estado: null },
  equipamentos: [{ id: "v1", equipamento: Q1 as any }], tecnicoPadraoId: null, equipePadraoId: null, contratoId: null, ...extra,
});
async function abrirEditor(props: Record<string, unknown> = {}, permissoes: Permissoes = permissoesTotais()) {
  const { Avisos } = await import("@/components/ui/avisos");
  const [{ PmocEditor }, { PermissoesProvider }] = await Promise.all([import("@/components/pmoc/pmoc-editor"), import("@/components/providers/permissoes-provider")]);
  await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, createElement(PmocEditor, { inicial: plano(), ...props }), createElement(Avisos)) }));
}
const principal = () => $("[data-acao-principal]")?.getAttribute("data-acao-principal") ?? ($("[data-enviar-cliente]") ? "enviar" : $("[data-renovar]") ? "renovar" : $("[data-inativar-registro='reativar']") ? "reativar" : null);

describe("C4: o relatório do mês no 'Enviar ao cliente'", () => {
  const abrirEnvio = async () => { await abrirEditor(); await clicar($("[data-enviar-cliente]")); };
  const opcoes = () => [...($<HTMLSelectElement>("[data-o-que-enviar]")?.options ?? [])].map((o) => [o.value, o.textContent]);

  it("os meses do plano, do mais novo ao início; o documento vem primeiro e é o padrão", async () => {
    await abrirEnvio();
    expect(opcoes()).toEqual([
      ["", "Documento do plano"], ["2027-03", "Relatório de Março de 2027"], ["2027-02", "Relatório de Fevereiro de 2027"], ["2027-01", "Relatório de Janeiro de 2027"],
      ["2026-12", "Relatório de Dezembro de 2026"], ["2026-11", "Relatório de Novembro de 2026"],
    ]);
    expect($<HTMLSelectElement>("[data-o-que-enviar]")!.value).toBe("");
    expect($<HTMLAnchorElement>("[data-ver-pdf]")!.getAttribute("href")).toBe("/api/pmocs/p1/documento?inline=1");
    expect(texto($("[data-modal-enviar]"))).toContain("O cliente recebe um link para abrir o documento em PDF.");
  });

  it("escolhido o mês: 'Ver o PDF' abre o relatório e o envio leva o mês", async () => {
    respostas["POST /api/pmocs/p1/enviar"] = { status: 200, corpo: { canal: "LINK", publicUrl: "https://app.exemplo/relatorio/pmoc/tok/2027-02" } };
    const copiar = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: copiar } });
    await abrirEnvio();
    await escolher($("[data-o-que-enviar]"), "2027-02");
    expect($<HTMLAnchorElement>("[data-ver-pdf]")!.getAttribute("href")).toBe("/api/pmocs/p1/relatorio-mensal?mes=2027-02&inline=1");
    expect(texto($("[data-modal-enviar]"))).toContain("O cliente recebe um link para abrir o relatório em PDF.");
    expect(texto($("[data-modal-enviar]"))).toContain("As manutenções do mês, as ocorrências e as pendências, gerado na hora.");
    await clicar($("[data-canal='LINK']"));
    expect(pedidos.filter((p) => p.metodo === "POST").map((p) => [p.url, p.corpo])).toEqual([["/api/pmocs/p1/enviar", { canal: "LINK", mes: "2027-02" }]]);
    expect(copiar).toHaveBeenCalledWith("https://app.exemplo/relatorio/pmoc/tok/2027-02");
  });

  it("de volta ao documento, o envio vai sem mês", async () => {
    respostas["POST /api/pmocs/p1/enviar"] = { status: 400, corpo: { erro: "x" } };
    await abrirEnvio();
    await escolher($("[data-o-que-enviar]"), "2027-01");
    await escolher($("[data-o-que-enviar]"), "");
    await clicar($("[data-canal='LINK']"));
    expect(pedidos.filter((p) => p.metodo === "POST").map((p) => p.corpo)).toEqual([{ canal: "LINK" }]); // como antes do C4
  });

  it("D-29: o mês alterado depois da aprovação aparece no topo do plano e o RT aprova de novo em um clique", async () => {
    const mudancas = Array.from({ length: 7 }, (_, i) => `OS-${i}, Split: Atrasada → Realizada`);
    const A = { mes: "2027-02", texto: "Aprovado no sistema por Eng. Paula em 05/03/2027 às 12:00.", aprovadoEm: AGORA.toISOString(), alterado: { titulo: "Alterado depois da aprovação em 12/03.", mudancas } };
    respostas["GET /api/pmocs/p1/aprovacao"] = { status: 200, corpo: { souRt: false, aprovaveis: ["2027-02"], aprovacoes: [A] } };
    respostas["POST /api/pmocs/p1/aprovacao"] = { status: 200, corpo: { ...A, alterado: null } };
    const { MesesAlterados } = await import("@/components/pmoc/pmoc-envio");
    await montar(createElement(MesesAlterados, { pmocId: "p1" }));
    expect(texto($("[data-mes-alterado='2027-02']"))).toContain("Fevereiro de 2027: alterado depois da aprovação em 12/03.");
    expect(document.querySelectorAll("[data-o-que-mudou] li")).toHaveLength(6);
    expect(texto($("[data-o-que-mudou]"))).toContain("E mais 2 alterações.");
    expect($("[data-aprovar-de-novo]")).toBeNull(); // quem não é o RT só vê
    respostas["GET /api/pmocs/p1/aprovacao"] = { status: 200, corpo: { souRt: true, aprovaveis: ["2027-02"], aprovacoes: [A] } };
    await montar(createElement(MesesAlterados, { pmocId: "p1", key: "rt" }));
    respostas["GET /api/pmocs/p1/aprovacao"] = { status: 200, corpo: { souRt: true, aprovaveis: ["2027-02"], aprovacoes: [{ ...A, alterado: null }] } };
    await clicar($("[data-aprovar-de-novo='2027-02']"));
    expect(pedidos.filter((p) => p.metodo === "POST" && p.url.endsWith("/aprovacao")).map((p) => p.corpo)).toEqual([{ mes: "2027-02" }]);
    expect($("[data-meses-alterados]")).toBeNull();
  });
  it("D-28: o RT aprova o mês encerrado e desfaz; quem não é o RT só vê; o mês aberto não aprova", async () => {
    const APROV = { mes: "2027-02", texto: "Aprovado no sistema por Eng. Paula · CREA-GO 1 em 15/03/2027 às 12:00.", aprovadoEm: AGORA.toISOString() };
    respostas["GET /api/pmocs/p1/aprovacao"] = { status: 200, corpo: { souRt: true, aprovaveis: ["2027-02", "2027-01", "2026-12", "2026-11"], aprovacoes: [] } };
    respostas["POST /api/pmocs/p1/aprovacao"] = { status: 200, corpo: APROV };
    await abrirEnvio();
    expect($("[data-aprovacao-mes]")).toBeNull(); // o documento do plano não tem aprovação
    await escolher($("[data-o-que-enviar]"), "2027-03");
    expect(texto($("[data-sem-aprovacao]"))).toBe("O mês ainda não terminou.");
    expect($("[data-aprovar-mes]")).toBeNull();
    await escolher($("[data-o-que-enviar]"), "2027-02");
    expect(texto($("[data-sem-aprovacao]"))).toBe("Mês ainda não aprovado.");
    respostas["GET /api/pmocs/p1/aprovacao"] = { status: 200, corpo: { souRt: true, aprovaveis: ["2027-02"], aprovacoes: [APROV] } };
    await clicar($("[data-aprovar-mes='2027-02']"));
    expect(pedidos.filter((p) => p.url.endsWith("/aprovacao") && p.metodo !== "GET").map((p) => [p.metodo, p.corpo])).toEqual([["POST", { mes: "2027-02" }]]);
    expect(texto($("[data-aprovacao-texto]"))).toBe(APROV.texto);
    expect(texto($("[data-aprovacao-texto]"))).not.toMatch(/substitu/i);
    expect(ultimoToast()).toBe("Registro de Fevereiro de 2027 aprovado.");
    respostas["DELETE /api/pmocs/p1/aprovacao"] = { status: 200, corpo: { ok: true } };
    respostas["GET /api/pmocs/p1/aprovacao"] = { status: 200, corpo: { souRt: true, aprovaveis: ["2027-02"], aprovacoes: [] } };
    await clicar($("[data-desfazer-aprovacao='2027-02']"));
    expect(texto($("[data-sem-aprovacao]"))).toBe("Mês ainda não aprovado.");
    // quem não é o RT vê a aprovação, sem botão
    respostas["GET /api/pmocs/p1/aprovacao"] = { status: 200, corpo: { souRt: false, aprovaveis: ["2027-02"], aprovacoes: [APROV] } };
    await abrirEnvio();
    await escolher($("[data-o-que-enviar]"), "2027-02");
    expect(texto($("[data-aprovacao-texto]"))).toBe(APROV.texto);
    expect($("[data-aprovar-mes]") ?? $("[data-desfazer-aprovacao]")).toBeNull();
  });

  it("o RT com só 'Visualizar' aprova o mês em 'Ver documento', sem os canais de envio", async () => {
    respostas["GET /api/pmocs/p1/aprovacao"] = { status: 200, corpo: { souRt: true, aprovaveis: ["2027-02"], aprovacoes: [] } };
    await abrirEditor({}, montarPermissoes({ pmoc: ["visualizar"] }));
    await clicar($("[data-ver-documentos]"));
    await escolher($("[data-o-que-enviar]"), "2027-02");
    expect($("[data-aprovar-mes='2027-02']")).toBeTruthy();
    expect($("[data-canal]")).toBeNull();
  });

  it("plano que ainda não começou: só o documento, sem a escolha", async () => {
    await abrirEditor({ inicial: plano({ dataInicio: "2027-04-01", dataExpiracao: "2028-03-31" }) });
    await clicar($("[data-enviar-cliente]"));
    expect($("[data-o-que-enviar]")).toBeNull();
    expect($("[data-ver-pdf]")).not.toBeNull();
  });
});
