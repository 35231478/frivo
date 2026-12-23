// @vitest-environment happy-dom
/**
 * Reforma tributária (IBS/CBS), parte 1 — regras e tela:
 *  - a lista de cAtvSN é a da NT 009 v1.02 (7 a 14 e 90), na ordem dela; só o Simples Nacional (ME/EPP) informa;
 *  - pendências e o aviso do topo: só com a empresa cadastrada no emissor e faltando algum dado;
 *  - Sim/Não vira regApIBSCBSSN 3/1 (para a emissão, quando o ambiente nacional aceitar);
 *  - Dados fiscais: seção "Reforma tributária (IBS/CBS)" com o regime de tributação só para leitura, os dois campos
 *    (Simples Nacional), o que falta; Lucro Presumido e MEI mostram o porquê de não ter campo; salvar manda os dois
 *    campos só no Simples; o aviso do topo leva para a seção (âncora), e a âncora rola até ela.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { EmitenteTela } from "@/lib/nfse/emitente-server";
import { ANCORA_IBSCBS, ATIVIDADES_SN, ehAtividadeSn, mostraAvisoIbsCbs, pedeDadosIbsCbs, pendenciasIbsCbs, regimeApuracaoIbsCbsSn } from "@/lib/nfse/ibscbs";
import { hrefDadosIbsCbs, hrefSecaoConfig } from "@/lib/navegacao/configuracoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const roteador = vi.hoisted(() => ({ refresh: 0 }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => { roteador.refresh++; } }), usePathname: () => "/configuracoes" }));
vi.mock("@/components/ui/avisos", () => ({ toast: () => {}, confirmar: async () => true }));

describe("regras (NT 009 v1.02)", () => {
  it("cAtvSN: os códigos da NT 009 na ordem dela, e nada fora deles", () => {
    expect(ATIVIDADES_SN.map((a) => a.id)).toEqual(["7", "8", "9", "10", "11", "12", "13", "14", "90"]);
    for (const v of ["7", "14", "90"]) expect(ehAtividadeSn(v)).toBe(true);
    for (const v of ["07", "1", "15", "91", "", null, undefined, 7]) expect(ehAtividadeSn(v)).toBe(false);
  });
  it("só o Simples Nacional (ME/EPP) informa os dois dados; MEI, Presumido e Real não", () => {
    expect(pedeDadosIbsCbs("SIMPLES_NACIONAL")).toBe(true);
    for (const r of ["MEI", "LUCRO_PRESUMIDO", "LUCRO_REAL", null] as const) expect(pedeDadosIbsCbs(r)).toBe(false);
  });
  it("pendências: cada dado que falta; false (Não) é resposta, não vazio", () => {
    expect(pendenciasIbsCbs("SIMPLES_NACIONAL", { ibscbsRegimeRegular: null, codigoAtividadeSn: null })).toEqual(["Regime regular do IBS/CBS", "Código da atividade do Simples Nacional"]);
    expect(pendenciasIbsCbs("SIMPLES_NACIONAL", { ibscbsRegimeRegular: false, codigoAtividadeSn: "7" })).toEqual([]);
    expect(pendenciasIbsCbs("SIMPLES_NACIONAL", { ibscbsRegimeRegular: true, codigoAtividadeSn: "99" })).toEqual(["Código da atividade do Simples Nacional"]);
    expect(pendenciasIbsCbs("LUCRO_PRESUMIDO", { ibscbsRegimeRegular: null, codigoAtividadeSn: null })).toEqual([]);
  });
  it("aviso do topo: só com a empresa cadastrada no emissor e faltando algum dado", () => {
    const sn = { regimeTributario: "SIMPLES_NACIONAL", ibscbsRegimeRegular: null, codigoAtividadeSn: null };
    expect(mostraAvisoIbsCbs(null)).toBe(false);
    expect(mostraAvisoIbsCbs({ ...sn, emitenteCnpj: null })).toBe(false);
    expect(mostraAvisoIbsCbs({ ...sn, emitenteCnpj: "12345678000190" })).toBe(true);
    expect(mostraAvisoIbsCbs({ ...sn, emitenteCnpj: "12345678000190", ibscbsRegimeRegular: true })).toBe(true);
    expect(mostraAvisoIbsCbs({ ...sn, emitenteCnpj: "12345678000190", ibscbsRegimeRegular: true, codigoAtividadeSn: "7" })).toBe(false);
    expect(mostraAvisoIbsCbs({ ...sn, regimeTributario: "LUCRO_REAL", emitenteCnpj: "12345678000190" })).toBe(false);
  });
  it("Sim/Não vira regApIBSCBSSN: Não = 1 (pelo Simples), Sim = 3 (regime regular); fora do Simples ou sem resposta = null", () => {
    expect(regimeApuracaoIbsCbsSn("SIMPLES_NACIONAL", false)).toBe(1);
    expect(regimeApuracaoIbsCbsSn("SIMPLES_NACIONAL", true)).toBe(3);
    expect(regimeApuracaoIbsCbsSn("SIMPLES_NACIONAL", null)).toBeNull();
    expect(regimeApuracaoIbsCbsSn("MEI", true)).toBeNull();
    expect(regimeApuracaoIbsCbsSn("LUCRO_PRESUMIDO", true)).toBeNull();
  });
  it("o link do aviso abre Dados fiscais já na seção do IBS/CBS", () => {
    expect(hrefDadosIbsCbs()).toBe(`${hrefSecaoConfig("dados-fiscais")}#${ANCORA_IBSCBS}`);
  });
});

describe("aviso fino do topo", () => {
  it("texto curto, link 'Preencher agora' para a seção, e some na impressão", async () => {
    const { FaixaIbsCbs } = await import("@/components/fiscal/faixa-ibscbs");
    const html = renderToStaticMarkup(createElement(FaixaIbsCbs));
    expect(html).toContain("data-aviso-ibscbs");
    expect(html).toContain("a partir de janeiro de 2027, a NFS-e pede dois dados novos da empresa");
    expect(html).toContain(`href="${hrefDadosIbsCbs().replace(/&/g, "&amp;")}"`);
    expect(html).toContain('<span class="hidden sm:inline">Preencher agora</span>');
    expect(html).toContain("print:hidden");
  });
  it("no celular: uma linha só, com 'Ver'; o texto longo fica escondido abaixo de sm", async () => {
    const { FaixaIbsCbs, TEXTO_AVISO_IBSCBS_CURTO } = await import("@/components/fiscal/faixa-ibscbs");
    const html = renderToStaticMarkup(createElement(FaixaIbsCbs));
    expect(html).toContain(`<span class="min-w-0 flex-1 truncate sm:hidden"`);
    expect(html).toContain(`>${TEXTO_AVISO_IBSCBS_CURTO}</span>`);
    expect(TEXTO_AVISO_IBSCBS_CURTO.length).toBeLessThanOrEqual(44); // cabe numa linha a 390 com o ícone, Ver e fechar
    expect(html).toContain('<span class="sm:hidden">Ver</span>');
    expect(html).toContain('<span class="hidden min-w-0 flex-1 sm:inline">Reforma tributária: a partir de janeiro de 2027');
    expect(html).toContain('aria-label="Fechar por 7 dias"');
  });
  it("fechar: cookie de 7 dias; com o cookie, o aviso não aparece; sem ele, aparece", async () => {
    const { cookieAvisoIbsCbsFechado, COOKIE_AVISO_IBSCBS } = await import("@/lib/nfse/aviso-ibscbs-fechado");
    expect(cookieAvisoIbsCbsFechado(true)).toBe(`${COOKIE_AVISO_IBSCBS}=1; Max-Age=604800; Path=/; SameSite=Lax; Secure`);
    expect(cookieAvisoIbsCbsFechado(false)).not.toContain("Secure");
    const jar = { valor: undefined as string | undefined };
    vi.doMock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (n === COOKIE_AVISO_IBSCBS && jar.valor ? { value: jar.valor } : undefined) }) }));
    vi.resetModules();
    const { AvisoIbsCbs } = await import("@/components/fiscal/aviso-ibscbs");
    expect(await AvisoIbsCbs()).not.toBeNull();
    jar.valor = "1";
    expect(await AvisoIbsCbs()).toBeNull();
    vi.doUnmock("next/headers");
  });
  it("o layout só consulta e mostra para quem pode preencher os Dados fiscais (Financeiro › Fiscal), abaixo do cabeçalho", () => {
    const layout = readFileSync(path.resolve(__dirname, "../../app/(dashboard)/layout.tsx"), "utf8");
    expect(layout).toContain(`pode(session.user.permissoes, "financeiro", "fiscal", session.user.role)`);
    expect(layout).toContain("cuidaDoFiscal ? avisoIbsCbsDaEmpresa(session.user.empresaId).catch(() => false) : Promise.resolve(false)");
    expect(layout.indexOf("{avisoIbsCbs && <AvisoIbsCbs />}")).toBeGreaterThan(layout.indexOf("<Header session={sessao}"));
  });
});

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; corpo: FormData | null }[] = [];
let resposta: unknown = {};
beforeAll(async () => { await import("@/components/fiscal/dados-fiscais-client"); }, 120_000);
beforeEach(() => {
  chamadas.length = 0; roteador.refresh = 0; resposta = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url, corpo: init.body instanceof FormData ? init.body : null });
    return new Response(JSON.stringify(resposta), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); window.location.hash = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
async function escolher(el: Element | null, v: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

const TELA: EmitenteTela = {
  dados: {
    regimeTributario: "SIMPLES_NACIONAL", regimeEspecial: null, incentivoFiscal: false, incentivadorCultural: false, ambiente: "HOMOLOGACAO",
    codigoMunicipio: "3550308", municipioNome: "São Paulo", municipioUf: "SP", inscricaoMunicipal: "12345678", ibscbsRegimeRegular: null, codigoAtividadeSn: null,
  },
  empresa: { cnpj: "12345678000190", nome: "Clima Total", endereco: "Rua das Flores, 100, Centro", cidade: "São Paulo", estado: "SP", cep: "01001-000" },
  status: "ATIVO", statusLabel: "Ativa no emissor de NFS-e", emitente: { cnpj: "12345678000190", ambiente: "HOMOLOGACAO", sincronizadoEm: null },
  certificado: null, ultimoErro: null, ultimoTeste: null, pendencias: [], prefeitura: null,
  webhook: { ativo: false, podeGerar: false, geradoEm: null, ambiente: null, registradoEm: null, erro: null, recebidoEm: null, desatualizado: false },
  ambientesDisponiveis: { HOMOLOGACAO: true, PRODUCAO: false },
};
async function montar(dados: Partial<EmitenteTela["dados"]> = {}) {
  const { DadosFiscaisClient } = await import("@/components/fiscal/dados-fiscais-client");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(DadosFiscaisClient, { inicial: { ...TELA, dados: { ...TELA.dados, ...dados } } })); });
  await esperar();
}

describe("Dados fiscais: seção Reforma tributária (IBS/CBS)", () => {
  it("Simples Nacional: regime de tributação só para leitura, os dois campos do Conta Azul e o que falta", async () => {
    await montar();
    const secao = $("[data-secao-ibscbs]")!;
    expect(secao.id).toBe(ANCORA_IBSCBS);
    expect(txt(secao)).toContain("Reforma tributária (IBS/CBS)");
    const leitura = $<HTMLInputElement>("[data-regime-leitura]")!;
    expect([leitura.value, leitura.readOnly, leitura.disabled]).toEqual(["Simples Nacional", true, true]);
    const regular = $<HTMLSelectElement>("select[name=ibscbsRegimeRegular]")!;
    expect([...regular.options].map((o) => o.textContent)).toEqual(["Escolha…", "Sim", "Não"]);
    const atividade = $<HTMLSelectElement>("select[name=codigoAtividadeSn]")!;
    expect([...atividade.options].slice(1).map((o) => o.value)).toEqual(["7", "8", "9", "10", "11", "12", "13", "14", "90"]);
    expect(atividade.options[1].textContent).toBe("7 – Serviços com ISS, tributados só pelo Anexo III");
    expect(atividade.options[1].title).toContain("tributados exclusivamente pelo Anexo III");
    expect(txt($("[data-pendencias-ibscbs]"))).toBe("Falta para a NFS-e de 2027: Regime regular do IBS/CBS; Código da atividade do Simples Nacional. A emissão de hoje não muda.");
    // escolher os dois: o aviso da seção some e salvar manda os dois campos
    await escolher(regular, "false");
    await escolher(atividade, "7");
    expect($("[data-pendencias-ibscbs]")).toBeNull();
    resposta = { sincronizado: true, mensagem: "Empresa atualizada no emissor de NFS-e (homologação (testes)).", emitente: { ...TELA, dados: { ...TELA.dados, ibscbsRegimeRegular: false, codigoAtividadeSn: "7" } } };
    await act(async () => { $<HTMLButtonElement>("[data-salvar-fiscal]")!.click(); });
    await esperar();
    const corpo = chamadas.find((c) => c.url === "/api/fiscal/emitente")!.corpo!;
    expect([corpo.get("ibscbsRegimeRegular"), corpo.get("codigoAtividadeSn")]).toEqual(["false", "7"]);
    // o aviso do topo é do layout: a tela pede para recarregá-lo
    expect(roteador.refresh).toBe(1);
    expect($<HTMLSelectElement>("select[name=codigoAtividadeSn]")!.value).toBe("7");
  });

  it("Sim é enviado como true; voltar para 'Escolha…' manda vazio (não informado)", async () => {
    await montar({ ibscbsRegimeRegular: true, codigoAtividadeSn: "14" });
    expect($<HTMLSelectElement>("select[name=ibscbsRegimeRegular]")!.value).toBe("true");
    expect($("[data-pendencias-ibscbs]")).toBeNull();
    await escolher($("select[name=ibscbsRegimeRegular]"), "");
    await act(async () => { $<HTMLButtonElement>("[data-salvar-fiscal]")!.click(); });
    await esperar();
    const corpo = chamadas.find((c) => c.url === "/api/fiscal/emitente")!.corpo!;
    expect([corpo.get("ibscbsRegimeRegular"), corpo.get("codigoAtividadeSn")]).toEqual(["", "14"]);
  });

  it("Lucro Presumido e MEI: só o regime para leitura e o porquê; salvar não manda os campos (o guardado fica)", async () => {
    await montar({ regimeTributario: "LUCRO_PRESUMIDO" });
    expect($<HTMLInputElement>("[data-regime-leitura]")!.value).toBe("Lucro Presumido");
    expect($("select[name=ibscbsRegimeRegular]")).toBeNull();
    expect($("select[name=codigoAtividadeSn]")).toBeNull();
    expect(txt($("[data-ibscbs-nao-se-aplica]"))).toBe("IBS e CBS são apurados pelo regime regular. A Nota Técnica 009 não pede dados extras para este regime.");
    expect($("[data-pendencias-ibscbs]")).toBeNull();
    await act(async () => { $<HTMLButtonElement>("[data-salvar-fiscal]")!.click(); });
    await esperar();
    const corpo = chamadas.find((c) => c.url === "/api/fiscal/emitente")!.corpo!;
    expect([corpo.has("ibscbsRegimeRegular"), corpo.has("codigoAtividadeSn")]).toEqual([false, false]);
    act(() => root.unmount()); caixa.remove();
    await montar({ regimeTributario: "MEI" });
    expect(txt($("[data-ibscbs-nao-se-aplica]"))).toBe("O MEI não informa o regime do IBS/CBS nem o código da atividade (Nota Técnica 009).");
  });

  it("trocar o regime na tela atualiza o regime para leitura e mostra os campos do Simples", async () => {
    await montar({ regimeTributario: "LUCRO_REAL" });
    await escolher($("select[name=regimeTributario]"), "SIMPLES_NACIONAL");
    expect($<HTMLInputElement>("[data-regime-leitura]")!.value).toBe("Simples Nacional");
    expect($("select[name=codigoAtividadeSn]")).toBeTruthy();
  });

  it("aberta pelo aviso do topo (#ibscbs), a tela rola até a seção", async () => {
    const rolar = vi.fn();
    (HTMLElement.prototype as any).scrollIntoView = rolar;
    window.location.hash = `#${ANCORA_IBSCBS}`;
    await montar();
    expect(rolar).toHaveBeenCalledTimes(1);
    expect((rolar.mock.contexts[0] as HTMLElement).id).toBe(ANCORA_IBSCBS);
  });
});
