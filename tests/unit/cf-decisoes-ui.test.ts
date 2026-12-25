// @vitest-environment happy-dom
/**
 * Decisões do Edione (17/12) sobre CONFIGURAÇÕES, nas telas (DOM de verdade):
 *  - CF-02: a gaveta do formulário não tem mais o "Tipo de OS vinculado"; no lugar, o link para os vínculos por tipo de
 *    equipamento (Configurações › Tipos de equipamento); salvar não manda o campo;
 *  - CF-06: Configurações › E-mail não tem mais a chave "OS concluída"; aponta para o Envio do relatório;
 *  - CF-07: as Preferências não mostram nem mandam o ISS e "Quando o orçamento é aprovado" (foram para Orçamentos);
 *  - CF-08: em Dados da empresa a inscrição municipal é só leitura, com o link para Dados fiscais (para quem tem o Fiscal);
 *  - CF-10: Comissões e Desempenho dizem que o prazo do retorno é o mesmo.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {}, back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => {
  const real = await original<typeof import("@/components/ui/avisos")>();
  return { ...real, toast: vi.fn(real.toast) };
});
// Mapa e autocompletar de endereço (dados da empresa) não fazem parte do que se testa aqui
vi.mock("@/components/ui/mapa-endereco", () => ({ MapaEndereco: () => null }));
vi.mock("@/hooks/use-auto-geocode", () => ({ useAutoGeocode: () => ({ problema: null, conhecer: () => {} }) }));

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

/** Gerencia as Configurações */
const GERENCIA = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] });
/** Só vê as Configurações e a Frota */
const SO_VE = montarPermissoes({ configuracoes: ["visualizar"], veiculos: ["visualizar"] });
/** Gerencia a Frota, e não as Configurações */
const FROTA = montarPermissoes({ veiculos: ["visualizar", "gerenciar"] });
const SOMENTE_LEITURA = "Somente leitura: requer a permissão Configurações › gerenciar.";

let root: Root, caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => dentro.querySelector(sel) as T | null;
const $$ = (sel: string, dentro: ParentNode = document) => [...dentro.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
/** Botões pelo texto visível (o ícone não conta) */
const botoes = (t: string, dentro: ParentNode = document) => [...dentro.querySelectorAll("button")].filter((b) => txt(b) === t);
const botao = (t: string, dentro: ParentNode = document) => botoes(t, dentro).at(-1) ?? null;
async function digitar(el: Element | null | undefined, v: string) {
  expect(el, "campo a preencher").toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function montar(el: ReactElement, permissoes: Permissoes) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: [createElement("div", { key: "tela" }, el), createElement(Avisos, { key: "avisos" })] })); });
  await esperar();
}
const toasts = async () => vi.mocked((await import("@/components/ui/avisos")).toast).mock.calls.map((c) => [c[0], c[1] ?? "sucesso"]);
/** O que foi para as rotas da tela (a tabela também lê e grava a preferência de colunas do usuário) */
const gravacoes = () => chamadas.filter((c) => c.metodo !== "GET" && !c.url.startsWith("/api/preferencias"));
const gaveta = () => $$('[role="dialog"]').filter((d) => !d.hasAttribute("data-confirmacao")).at(-1) ?? null;
const confirmacao = () => $("[data-confirmacao]");
/** O modal padrão de inativar (InativarRegistro), pelo título */
const modalInativar = () => $$('[role="dialog"]').find((d) => /^(Inativar|Reativar)/.test(txt($("h3", d)))) ?? null;
/** O texto do ⓘ ao lado de um rótulo */
const dica = (rotulo: string, dentro: ParentNode = document) => {
  const b = $(`[data-dica][aria-label="Ajuda: ${rotulo}"]`, dentro);
  return b ? txt(document.getElementById(b.getAttribute("aria-describedby") ?? "")) : null;
};
const somenteLeitura = (dentro: ParentNode = document) => $$("[data-somente-leitura]", dentro).map(txt);

beforeAll(async () => {
  // Um de cada vez, com os avisos primeiro: importar em paralelo cria duas cópias do módulo simulado e
  // o teste passaria a ler um `toast` que não é o da tela
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/providers/permissoes-provider"), () => import("@/components/config/telas/formularios"), 
    () => import("@/components/config/email-config-client"),
    () => import("@/components/forms/configuracoes-client"), () => import("@/components/config/orcamento-padroes-client"),
  ]) await m();
}, 120_000);
beforeEach(async () => {
  chamadas.length = 0; respostas = {}; nav.refresh.mockClear();
  vi.mocked((await import("@/components/ui/avisos")).toast).mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = typeof init.body === "string" ? JSON.parse(init.body) : null;
    chamadas.push({ url, metodo, corpo });
    // rota exata (sem a query): "/api/formularios/f1/vinculos" não é "/api/formularios"
    const chave = Object.keys(respostas).find((k) => { const [m, u] = k.split(" "); return m === metodo && url.split("?")[0] === u; });
    const r = chave ? respostas[chave] : { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });


/* ═════════ CF-02 ═════════ */
describe("CF-02: Formulários sem o 'Tipo de OS vinculado'", () => {
  const F1 = { id: "f1", nome: "Checklist de instalação", descricao: "", tipoOsId: "t1", campos: [{ id: "c1", label: "Dreno testado", tipo: "SIM_NAO", obrigatorio: true, ordem: 1 }] };
  async function abrir() {
    const { TelaFormularios } = await import("@/components/config/telas/formularios");
    respostas["GET /api/formularios"] = { status: 200, corpo: [F1] };
    await montar(createElement(TelaFormularios), GERENCIA);
  }

  it("a gaveta tem o link para os vínculos por tipo de equipamento, e não o seletor; salvar não manda o campo antigo", async () => {
    await abrir();
    // a lista não lê os tipos de OS (o campo saiu)
    expect(chamadas.some((c) => c.url.startsWith("/api/tipos-os"))).toBe(false);
    expect(txt(document.body)).not.toContain("Tipo de OS");
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    const g = gaveta()!;
    expect(txt(g)).not.toContain("Tipo de OS vinculado");
    // Modelo único (22/12): o caminho para os vínculos saiu das Definições gerais e fica na aba Vínculos
    expect($("[data-link-vinculos-formulario]", g)).toBeNull();
    respostas["PUT /api/formularios/f1"] = { status: 200, corpo: { ...F1 } };
    await clicar($("[data-salvar-formulario]", g));
    const put = gravacoes().find((c) => c.metodo === "PUT")!;
    expect(put.url).toBe("/api/formularios/f1");
    expect("tipoOsId" in put.corpo).toBe(false);
    // sem vínculo ainda: o vínculo por tipo de equipamento é feito na própria aba Vínculos (Formulários, passo 4)
    respostas["GET /api/formularios/f1/vinculos"] = { status: 200, corpo: [] };
    respostas["GET /api/formularios/f1/tipos-os"] = { status: 200, corpo: [] };
    respostas["GET /api/tipos-equipamento"] = { status: 200, corpo: [] };
    respostas["GET /api/tipos-os"] = { status: 200, corpo: [] };
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    const g2 = gaveta()!;
    await clicar([...g2.querySelectorAll("nav button")].find((b) => txt(b) === "Vínculos") as HTMLElement);
    expect(txt($("[data-sem-vinculos]", g2))).toBe("Nenhum tipo de OS vinculado.");
    await clicar($("[data-chip-vinculos='TIPO_EQUIPAMENTO']", g2));
    expect(txt($("[data-sem-vinculos]", g2))).toBe("Nenhum tipo de equipamento vinculado.");
    expect(txt($("[data-vincular-tipo]", g2))).toBe("Vincular tipo");
  });
});

/* ═════════ CF-06 ═════════ */
describe("CF-06: E-mail sem a chave 'OS concluída'", () => {
  it("a chave saiu; o texto aponta para o Envio do relatório", async () => {
    const { EmailConfigClient } = await import("@/components/config/email-config-client");
    respostas["GET /api/email/config"] = { status: 200, corpo: { ativo: true, remetente: "contato@clima.ficticio", nomeRemetente: "Clima", replyTo: "", temApiKey: true, notifOsConcluida: true } };
    await montar(createElement(EmailConfigClient), GERENCIA);
    expect(txt(document.body)).not.toContain("OS concluída");
    expect(txt(document.body)).toContain("Confirmação de pagamento"); // "Orçamento enviado" saiu: nada a lia (config-orcamento-tela-ui)
    const aviso = $("[data-link-envio-relatorio]")!;
    expect(txt(aviso)).toBe("O relatório ao concluir a OS fica em Envio do relatório.");
    expect($<HTMLAnchorElement>("a", aviso)!.getAttribute("href")).toBe(hrefSecaoConfig("envio-relatorio"));
  });
});

/* ═════════ CF-07 e CF-08 ═════════ */
describe("CF-07 e CF-08: Dados da empresa e Preferências", () => {
  const EMPRESA: any = {
    id: "e1", nome: "Clima Total", nomeFantasia: null, cnpj: "12345678000190", email: "e@x.com", telefone: null, celular: null, site: null, logo: null,
    endereco: null, numero: null, complemento: null, bairro: null, cidade: null, estado: null, cep: null, latitude: null, longitude: null,
    bancoNome: null, bancoAgencia: null, bancoConta: null, bancoTipoConta: null, bancoTitular: null, pixChave: null,
    inscricaoEstadual: "Isento", inscricaoMunicipal: "1234567", cnaePrincipal: null, responsavelTecnicoId: null,
  };
  const CONFIG: any = { issAliquota: 2, aprovacaoGeraOs: true, aprovacaoGeraCobranca: false, exigirPrestacaoContasMaterial: false };
  async function abrir(permissoes: Permissoes, parte: "empresa" | "os") {
    const { ConfiguracoesClient } = await import("@/components/forms/configuracoes-client");
    await montar(createElement(ConfiguracoesClient, { empresa: EMPRESA, config: CONFIG, parte }), permissoes);
  }

  it("CF-07: as Preferências não mostram o ISS nem 'Quando o orçamento é aprovado', e salvar não os manda", async () => {
    await abrir(GERENCIA, "os");
    expect(txt(document.body)).not.toContain("Alíquota de ISS");
    expect(txt(document.body)).not.toContain("Quando o orçamento é aprovado");
    expect($("[data-cfg-aprovacao-gera-os]")).toBeNull();
    await clicar($("[data-salvar-preferencias]"));
    const put = gravacoes().find((c) => c.url === "/api/configuracoes")!;
    expect(put.metodo).toBe("PUT");
    for (const k of ["issAliquota", "aprovacaoGeraOs", "aprovacaoGeraCobranca"]) expect(k in put.corpo, k).toBe(false);
  });

  it("CF-07: o cartão Orçamentos tem o ISS e os dois passos da aprovação, e manda os três", async () => {
    const { OrcamentoPadroesClient } = await import("@/components/config/orcamento-padroes-client");
    await montar(createElement(OrcamentoPadroesClient, { inicial: CONFIG, podeEditar: true }), GERENCIA);
    expect(($("[data-iss-orcamento]") as HTMLInputElement).value).toBe("2");
    expect(txt(document.body)).toContain("Quando o orçamento é aprovado");
    await digitar($("[data-iss-orcamento]"), "3,5");
    await clicar($("[data-cfg-aprovacao-gera-cobranca] [role='switch']"));
    await clicar($("[data-salvar-padroes-orcamento]"));
    const put = gravacoes().find((c) => c.url === "/api/configuracoes")!;
    expect(put.corpo).toMatchObject({ issAliquota: "3,5", aprovacaoGeraOs: true, aprovacaoGeraCobranca: true });
  });

  it("CF-08: a inscrição municipal é só leitura em Dados da empresa, com o link para Dados fiscais; salvar não a manda", async () => {
    await abrir(montarPermissoes({ configuracoes: ["visualizar", "gerenciar"], financeiro: ["visualizar", "fiscal"] }), "empresa");
    const im = $("[data-inscricao-municipal]")!;
    expect(txt(im)).toContain("1234567");
    expect(im.querySelector("input")).toBeNull();
    expect($<HTMLAnchorElement>("[data-editar-inscricao-municipal]")!.getAttribute("href")).toBe(hrefSecaoConfig("dados-fiscais"));
    await clicar($("[data-salvar-empresa]"));
    const put = gravacoes().find((c) => c.url === "/api/empresa")!;
    expect(put.corpo.inscricaoEstadual).toBe("Isento");
    expect("inscricaoMunicipal" in put.corpo).toBe(false);
  });

  it("CF-08: sem o Fiscal, a inscrição aparece sem o link", async () => {
    await abrir(GERENCIA, "empresa");
    expect(txt($("[data-inscricao-municipal]"))).toContain("1234567");
    expect($("[data-editar-inscricao-municipal]")).toBeNull();
  });
});

/* ═════════ CF-10 ═════════ */
describe("CF-10: o prazo do retorno é um só", () => {
  it("Comissões e Desempenho dizem que é o mesmo prazo", () => {
    expect(fonte("components/config/comissoes-client.tsx")).toContain("O prazo é o mesmo do Desempenho.");
    expect(fonte("components/config/comissoes-client.tsx")).not.toContain("0 desliga");
    expect(fonte("components/desempenho/configuracao-client.tsx")).toContain("É o mesmo prazo das Comissões.");
  });
});
