// @vitest-environment happy-dom
/**
 * Anotação do Edione (08/12): a LISTA de responsáveis técnicos da empresa em Configurações › Dados da empresa.
 *
 * - nome, título/formação, conselho e número do registro; um marcado como principal (o RT da empresa);
 * - adicionar (pessoa nova ou colaborador que já existe), editar, tornar principal e remover (só a função de RT);
 * - o principal não sai da lista (a tela não oferece; o servidor recusa);
 * - o registro antigo, só com o número, continua saindo como CREA (nada gravado muda);
 * - cada documento escolhe entre os da lista, com o principal como padrão (contrato, PMOC e ART novos).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import {
  MSG_RNP, comporRegistro, detalhesRt, limparRnp, nomeComFormacao, ordenarRts, registroRt, registroUfSchema, rnpSchema, rotuloRt, rtPadrao, separarRegistro,
} from "@/lib/rt/registro";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => {
  const real = await original<typeof import("@/components/ui/avisos")>();
  return { ...real, toast: vi.fn(real.toast) };
});

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");

let root: Root, caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => dentro.querySelector(sel) as T | null;
const $$ = (sel: string, dentro: ParentNode = document) => [...dentro.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null | undefined, v: string) {
  expect(el, "campo a preencher").toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function escolher(el: Element | null | undefined, v: string) {
  expect(el, "select a mudar").toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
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
const gravacoes = () => chamadas.filter((c) => c.metodo !== "GET");

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/providers/permissoes-provider");
  await import("@/components/forms/configuracoes-client");
}, 180_000);
beforeEach(async () => {
  chamadas.length = 0; respostas = {};
  vi.mocked((await import("@/components/ui/avisos")).toast).mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = typeof init.body === "string" && init.body ? JSON.parse(init.body) : null;
    chamadas.push({ url, metodo, corpo });
    const r = respostas[`${metodo} ${url}`] ?? respostas[`${metodo} ${url.split("?")[0]}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

/* ═════════ As regras puras ═════════ */
describe("registro e rótulo do responsável técnico (lib/rt/registro)", () => {
  it("o registro antigo, só com o número, continua saindo como CREA; o conselho digitado não se repete", () => {
    expect(["SP-5061", "CREA-GO 0001", "crea sp 1", "CFT 123", "CRT-04 9", "CAU A123", "CREAR-1", "  ", null].map(registroRt))
      .toEqual(["CREA SP-5061", "CREA-GO 0001", "crea sp 1", "CFT 123", "CRT-04 9", "CAU A123", "CREA CREAR-1", null, null]);
  });
  it("separar e compor: a lista grava o conselho e o número juntos, e lê de volta sem perder nada", () => {
    expect(separarRegistro("CFT 123")).toEqual({ conselho: "CFT", numero: "123" });
    expect(separarRegistro("CREA-GO 0001")).toEqual({ conselho: "CREA", numero: "-GO 0001" });
    expect(separarRegistro("5012345-D/SP")).toEqual({ conselho: null, numero: "5012345-D/SP" });
    expect(separarRegistro(null)).toEqual({ conselho: null, numero: "" });
    expect(comporRegistro("CFT", " 123 ")).toBe("CFT 123");
    expect(comporRegistro("CREA", "-GO 0001")).toBe("CREA-GO 0001");
    expect(comporRegistro("", "5012345-D/SP")).toBe("CREA 5012345-D/SP");
    expect(comporRegistro("CREA", "CFT 9")).toBe("CFT 9");
    expect(comporRegistro("CFT", "  ")).toBeNull();
    for (const r of ["CFT 123", "CREA-GO 0001", "CAU A1"]) { const s = separarRegistro(r); expect(comporRegistro(s.conselho, s.numero)).toBe(r); }
  });
  it("o rótulo: nome, formação e registro; o inativo marcado", () => {
    expect(rotuloRt({ nome: "Paula Rezende", formacao: "Engenheira mecânica", crea: "SP-506", ativo: true })).toBe("Paula Rezende, Engenheira mecânica — CREA SP-506");
    expect(rotuloRt({ nome: "Caio", crea: "CFT 9", ativo: false })).toBe("Caio — CFT 9 (inativo)");
    expect(nomeComFormacao({ nome: "Caio", formacao: "  " })).toBe("Caio");
  });
  it("a ordem e o padrão: o principal na frente e é ele que um documento novo traz", () => {
    const l = [{ id: "b", nome: "Bia" }, { id: "z", nome: "Zé", principal: true }, { id: "a", nome: "Ana" }];
    expect(ordenarRts(l).map((t) => t.id)).toEqual(["z", "a", "b"]);
    expect(rtPadrao(l)).toBe("z");
    expect(rtPadrao([{ id: "z", principal: true, ativo: false }])).toBeNull();
    expect(rtPadrao([{ id: "a" }])).toBeNull();
  });
  it("e-mail, RNP e UF (16/12): a linha de baixo junta o que tem; o RNP guarda só os 10 dígitos; a UF é uma das 27", () => {
    expect(detalhesRt({ crea: "SP-506", registroUf: "SP", rnp: "2612345678", email: "paula@exemplo.test" })).toBe("CREA SP-506 · UF SP · RNP 2612345678 · paula@exemplo.test");
    expect(detalhesRt({ crea: "CFT 9" })).toBe("CFT 9");
    expect(detalhesRt({ crea: null, email: " " })).toBeNull();
    expect(limparRnp("261.234.567-8 99")).toBe("2612345678");
    expect(rnpSchema.parse("261.234.567-8")).toBe("2612345678");
    expect(rnpSchema.parse("")).toBe("");
    expect(rnpSchema.safeParse("12345").error?.issues[0].message).toBe(MSG_RNP);
    expect(registroUfSchema.parse(" mg ")).toBe("MG");
    expect(registroUfSchema.safeParse("XX").success).toBe(false);
  });
});

/* ═════════ A lista em Dados da empresa ═════════ */
describe("Dados da empresa: a lista de responsáveis técnicos", () => {
  const EMPRESA: any = {
    id: "e1", nome: "Clima Total Ltda", nomeFantasia: "Clima Total", cnpj: "12345678000190", email: "a@b.com", logo: null,
    telefone: null, celular: null, site: null, endereco: "Av. Paulista", numero: "1000", complemento: null, bairro: null, cidade: "São Paulo",
    estado: "SP", cep: null, latitude: null, longitude: null, bancoNome: null, bancoAgencia: null, bancoConta: null, bancoTipoConta: null,
    bancoTitular: null, pixChave: null, inscricaoEstadual: null, inscricaoMunicipal: null, cnaePrincipal: "4322302", responsavelTecnicoId: "t2",
  };
  const RTS = [
    { id: "t3", nome: "Caio Prado", crea: "CFT 778", formacao: "Técnico em refrigeração", ativo: true, principal: false },
    { id: "t2", nome: "Rosa Lima", crea: "5012345-D/SP", formacao: null, ativo: true, principal: true },
  ];
  const TUDO = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"], equipes: ["visualizar", "gerenciar"] });
  async function abrir(permissoes: Permissoes, tecnicosRt: unknown[] = RTS) {
    const { ConfiguracoesClient } = await import("@/components/forms/configuracoes-client");
    await montar(createElement(ConfiguracoesClient, { empresa: EMPRESA, config: { issAliquota: 2 } as any, parte: "empresa", tecnicosRt: tecnicosRt as any }), permissoes);
  }
  const linhas = () => $$("[data-rt]").map((l) => [l.getAttribute("data-rt"), txt($("[data-rt-nome-linha]", l)), txt($("[data-rt-registro]", l)), !!$("[data-rt-principal]", l)]);
  const form = () => $("[data-form-rt]")!;

  it("o responsável atual aparece como o principal, na frente; o registro antigo sai como CREA", async () => {
    await abrir(TUDO);
    expect(linhas()).toEqual([
      ["t2", "Rosa Lima", "CREA 5012345-D/SP", true],
      ["t3", "Caio Prado, Técnico em refrigeração", "CFT 778", false],
    ]);
    // o principal não tem Remover nem Tornar principal; os outros têm
    expect($('[data-remover-rt="t2"]')).toBeNull();
    expect($('[data-tornar-principal-rt="t2"]')).toBeNull();
    expect($('[data-remover-rt="t3"]')).toBeTruthy();
    // o seletor antigo de "RT padrão" saiu, e o "Salvar dados da empresa" não manda mais o RT
    expect($("[data-rt-padrao]")).toBeNull();
  });

  it("tornar principal grava na hora na empresa e reordena", async () => {
    respostas["PUT /api/empresa"] = { status: 200, corpo: { id: "e1", responsavelTecnicoId: "t3" } };
    await abrir(TUDO);
    await clicar($('[data-tornar-principal-rt="t3"]'));
    expect(gravacoes()).toEqual([{ url: "/api/empresa", metodo: "PUT", corpo: { responsavelTecnicoId: "t3" } }]);
    expect(linhas().map((l) => [l[0], l[3]])).toEqual([["t3", true], ["t2", false]]);
    expect(await toasts()).toEqual([["Responsável técnico principal alterado.", "sucesso"]]);
  });

  it("adicionar uma pessoa nova: cria o colaborador como RT com a formação e o registro (conselho + número)", async () => {
    respostas["GET /api/tecnicos"] = { status: 200, corpo: [{ id: "c9", nome: "Davi Souza", tipo: "TECNICO_CAMPO", crea: null }, { id: "t2", nome: "Rosa Lima", tipo: "RESPONSAVEL_TECNICO", crea: "1" }] };
    respostas["POST /api/tecnicos"] = { status: 201, corpo: { id: "t7", nome: "Carla Souza", crea: "CREA SP-7001", formacao: "Engenheira mecânica", ativo: true } };
    await abrir(TUDO);
    await clicar($("[data-novo-rt]"));
    // quem já é colaborador e ainda não é RT aparece para escolher
    expect($$("option", $("[data-rt-quem]")!).map(txt)).toEqual(["Pessoa nova", "Davi Souza"]);
    // sem o registro, nada é gravado e o erro fica no campo
    await clicar($("[data-salvar-rt]"));
    expect(gravacoes()).toEqual([]);
    expect(txt(form())).toContain("Informe o número do registro.");
    await digitar($("[data-rt-nome]"), "Carla Souza");
    await digitar($("[data-rt-cpf]"), "16899535009");
    await digitar($("[data-rt-telefone]"), "(11) 95555-5555");
    await digitar($("[data-rt-formacao]"), "Engenheira mecânica");
    await digitar($("[data-rt-numero]"), "SP-7001");
    await clicar($("[data-salvar-rt]"));
    expect(gravacoes()).toEqual([{ url: "/api/tecnicos", metodo: "POST", corpo: {
      nome: "Carla Souza", cpf: "168.995.350-09", telefone: "(11) 95555-5555", tipo: "RESPONSAVEL_TECNICO", crea: "CREA SP-7001", formacao: "Engenheira mecânica",
    } }]);
    expect(linhas().find((l) => l[0] === "t7")).toEqual(["t7", "Carla Souza, Engenheira mecânica", "CREA SP-7001", false]);
    expect(await toasts()).toEqual([["Responsável técnico adicionado.", "sucesso"]]);
  });

  it("adicionar quem já é colaborador: só ganha a função de RT, com o registro", async () => {
    respostas["GET /api/tecnicos"] = { status: 200, corpo: [{ id: "c9", nome: "Davi Souza", tipo: "TECNICO_CAMPO", crea: "CFT 55" }] };
    respostas["PATCH /api/tecnicos/c9"] = { status: 200, corpo: { id: "c9", nome: "Davi Souza", crea: "CFT 55", formacao: null, ativo: true } };
    await abrir(TUDO);
    await clicar($("[data-novo-rt]"));
    await escolher($("[data-rt-quem]"), "c9");
    // o registro que ele já tem vem preenchido; nome, CPF e telefone não são pedidos
    expect($<HTMLSelectElement>("[data-rt-conselho]")!.value).toBe("CFT");
    expect($<HTMLInputElement>("[data-rt-numero]")!.value).toBe("55");
    expect($("[data-rt-cpf]")).toBeNull();
    await clicar($("[data-salvar-rt]"));
    expect(gravacoes()).toEqual([{ url: "/api/tecnicos/c9", metodo: "PATCH", corpo: { rt: true, crea: "CFT 55", formacao: "" } }]);
    expect(linhas().map((l) => l[0])).toEqual(["t2", "t3", "c9"]);
  });

  it("editar: abre com o conselho e o número separados e grava os dois juntos", async () => {
    respostas["PATCH /api/tecnicos/t3"] = { status: 200, corpo: { id: "t3", nome: "Caio Prado", crea: "CRT 778", formacao: "Técnico em refrigeração", ativo: true } };
    await abrir(TUDO);
    await clicar($('[data-editar-rt="t3"]'));
    expect($<HTMLSelectElement>("[data-rt-conselho]")!.value).toBe("CFT");
    expect($<HTMLInputElement>("[data-rt-numero]")!.value).toBe("778");
    await escolher($("[data-rt-conselho]"), "CRT");
    await clicar($("[data-salvar-rt]"));
    expect(gravacoes()).toEqual([{ url: "/api/tecnicos/t3", metodo: "PATCH", corpo: { nome: "Caio Prado", crea: "CRT 778", formacao: "Técnico em refrigeração", email: "", rnp: "", registroUf: "" } }]);
    expect(linhas().find((l) => l[0] === "t3")?.[2]).toBe("CRT 778");
  });

  it("e-mail, UF e RNP: aparecem na linha, abrem na edição e gravam juntos; RNP incompleto e e-mail inválido não gravam", async () => {
    const rts = [{ ...RTS[0], email: "caio@exemplo.test", rnp: "2612345678", registroUf: "SP" }, RTS[1]];
    respostas["PATCH /api/tecnicos/t3"] = { status: 200, corpo: { id: "t3", nome: "Caio Prado", crea: "CFT 778", formacao: "Técnico em refrigeração", email: "caio.rt@exemplo.test", rnp: "2600000001", registroUf: "MG", ativo: true } };
    await abrir(TUDO, rts);
    expect(linhas().find((l) => l[0] === "t3")?.[2]).toBe("CFT 778 · UF SP · RNP 2612345678 · caio@exemplo.test");
    await clicar($('[data-editar-rt="t3"]'));
    expect([$<HTMLInputElement>("[data-rt-email]")!.value, $<HTMLInputElement>("[data-rt-rnp]")!.value, $<HTMLSelectElement>("[data-rt-uf]")!.value])
      .toEqual(["caio@exemplo.test", "2612345678", "SP"]);
    // a UF oferece as 27 e o "não informada"
    expect($$("option", $("[data-rt-uf]")!).length).toBe(28);

    await digitar($("[data-rt-rnp]"), "26000");
    await digitar($("[data-rt-email]"), "caio@");
    await clicar($("[data-salvar-rt]"));
    expect(gravacoes()).toEqual([]);
    expect(txt(form())).toContain(MSG_RNP);
    expect(txt(form())).toContain("E-mail inválido: confira o endereço.");

    await digitar($("[data-rt-rnp]"), "260.000.000-1");
    await digitar($("[data-rt-email]"), "caio.rt@exemplo.test");
    await escolher($("[data-rt-uf]"), "MG");
    await clicar($("[data-salvar-rt]"));
    expect(gravacoes()).toEqual([{ url: "/api/tecnicos/t3", metodo: "PATCH", corpo: {
      nome: "Caio Prado", crea: "CFT 778", formacao: "Técnico em refrigeração", email: "caio.rt@exemplo.test", rnp: "2600000001", registroUf: "MG",
    } }]);
    expect(linhas().find((l) => l[0] === "t3")?.[2]).toBe("CFT 778 · UF MG · RNP 2600000001 · caio.rt@exemplo.test");
  });

  it("adicionar uma pessoa nova com e-mail, UF e RNP: os três vão no cadastro", async () => {
    respostas["GET /api/tecnicos"] = { status: 200, corpo: [] };
    respostas["POST /api/tecnicos"] = { status: 201, corpo: { id: "t8", nome: "Lia Martins", crea: "CREA 8001", formacao: null, email: "lia@exemplo.test", rnp: "2600000001", registroUf: "MG", ativo: true } };
    await abrir(TUDO);
    await clicar($("[data-novo-rt]"));
    await digitar($("[data-rt-nome]"), "Lia Martins");
    await digitar($("[data-rt-cpf]"), "52998224725");
    await digitar($("[data-rt-telefone]"), "(11) 94444-4444");
    await digitar($("[data-rt-email]"), "lia@exemplo.test");
    await digitar($("[data-rt-numero]"), "8001");
    await escolher($("[data-rt-uf]"), "MG");
    await digitar($("[data-rt-rnp]"), "2600000001");
    await clicar($("[data-salvar-rt]"));
    expect(gravacoes()).toEqual([{ url: "/api/tecnicos", metodo: "POST", corpo: {
      nome: "Lia Martins", cpf: "529.982.247-25", telefone: "(11) 94444-4444", tipo: "RESPONSAVEL_TECNICO", crea: "CREA 8001", formacao: "",
      email: "lia@exemplo.test", rnp: "2600000001", registroUf: "MG",
    } }]);
    expect(linhas().find((l) => l[0] === "t8")?.[2]).toBe("CREA 8001 · UF MG · RNP 2600000001 · lia@exemplo.test");
  });

  it("remover pede confirmação e tira só a função de RT; recusado pelo servidor, a linha fica e o motivo aparece", async () => {
    respostas["PATCH /api/tecnicos/t3"] = { status: 409, corpo: { erro: "Motivo do servidor" } };
    await abrir(TUDO);
    await clicar($('[data-remover-rt="t3"]'));
    await clicar($("[data-confirmar-nao]"));
    expect(gravacoes()).toEqual([]);
    await clicar($('[data-remover-rt="t3"]'));
    await clicar($("[data-confirmar-sim]"));
    expect(gravacoes()).toEqual([{ url: "/api/tecnicos/t3", metodo: "PATCH", corpo: { rt: false } }]);
    expect(linhas().map((l) => l[0])).toEqual(["t2", "t3"]);
    expect(await toasts()).toEqual([["Motivo do servidor", "erro"]]);
    respostas["PATCH /api/tecnicos/t3"] = { status: 200, corpo: { id: "t3" } };
    await clicar($('[data-remover-rt="t3"]'));
    await clicar($("[data-confirmar-sim]"));
    expect(linhas().map((l) => l[0])).toEqual(["t2"]);
  });

  it("sem Equipes › gerenciar: só torna principal; sem Configurações › gerenciar: não troca o principal", async () => {
    await abrir(montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] }));
    expect($("[data-novo-rt]")).toBeNull();
    expect($("[data-editar-rt]")).toBeNull();
    expect($("[data-remover-rt]")).toBeNull();
    expect($('[data-tornar-principal-rt="t3"]')).toBeTruthy();
    act(() => root.unmount()); caixa.remove();
    await abrir(montarPermissoes({ configuracoes: ["visualizar"], equipes: ["visualizar", "gerenciar"] }));
    expect($("[data-tornar-principal-rt]")).toBeNull();
    expect($("[data-novo-rt]")).toBeTruthy();
  });

  it("lista vazia: o primeiro adicionado já vira o principal", async () => {
    respostas["GET /api/tecnicos"] = { status: 200, corpo: [] };
    respostas["POST /api/tecnicos"] = { status: 201, corpo: { id: "t7", nome: "Carla Souza", crea: "CFT 1", formacao: null, ativo: true } };
    await abrir(TUDO, []);
    expect(txt($("[data-lista-rt]"))).toContain("Nenhum responsável técnico cadastrado");
    await clicar($("[data-novo-rt]"));
    await digitar($("[data-rt-nome]"), "Carla Souza");
    await digitar($("[data-rt-cpf]"), "16899535009");
    await digitar($("[data-rt-telefone]"), "(11) 95555-5555");
    await escolher($("[data-rt-conselho]"), "CFT");
    await digitar($("[data-rt-numero]"), "1");
    await clicar($("[data-salvar-rt]"));
    expect(gravacoes().map((g) => `${g.metodo} ${g.url}`)).toEqual(["POST /api/tecnicos", "PUT /api/empresa"]);
    expect(linhas()).toEqual([["t7", "Carla Souza", "CFT 1", true]]);
  });
});

/* ═════════ Onde o responsável técnico é usado ═════════ */
describe("cada documento escolhe entre os da lista, com o principal como padrão", () => {
  it("contrato, PMOC e ART novos já vêm com o principal; orçamento já vinha (padroes-server)", () => {
    expect(fonte("components/forms/contrato-form.tsx")).toMatch(/rtPadrao\(lista\)[\s\S]*!isEditing && principal/);
    expect(fonte("components/pmoc/pmoc-editor.tsx")).toMatch(/novo \? ativos\.find\(\(t\) => t\.id === rtPadrao\(ativos\)\)/);
    expect(fonte("components/arts/form-art.tsx")).toMatch(/!inicial\.id && !inicial\.responsavelTecnicoId \? rts\.find\(\(r\) => r\.id === rtPadrao\(rts\)\)/);
    expect(fonte("lib/orcamentos/padroes-server.ts")).toContain("responsavelTecnicoId: rt && rt.ativo");
  });
  it("nenhum documento escreve 'CREA' fixo na frente do registro: todos passam pela regra única", () => {
    for (const f of ["components/orcamento/orcamento-documento.tsx", "components/orcamento/proposta-documento.tsx", "components/orcamento/proposta-campos.tsx",
      "components/forms/orcamento-form.tsx", "components/contratos/contrato-visualizacao.tsx", "app/(portal)/portal/(protegido)/documentos/page.tsx", "components/cadastro-rapido/definicoes.ts"]) {
      expect(fonte(f), f).not.toMatch(/CREA \$\{|>CREA \{/);
    }
  });
  it("o servidor: o principal não sai da lista, e quem entra nela precisa do registro", () => {
    const rota = fonte("app/api/tecnicos/[id]/route.ts");
    expect(rota).toContain("if (empresa?.responsavelTecnicoId === id) return NextResponse.json({ erro: MSG_RT_PRINCIPAL_SAIR }, { status: 409 })");
    expect(rota).toContain("(rt === true && crea === undefined && !atual.crea?.trim())");
  });
  it("o SQL do RNP e da UF (16/12) é aditivo: duas colunas opcionais, as mesmas do schema", () => {
    const sql = fonte("prisma/sql/2027-06-09_rt_rnp_uf.sql").replace(/--.*$/gm, "");
    expect(sql).toContain(`ALTER TABLE "tecnicos" ADD COLUMN IF NOT EXISTS "rnp" TEXT;`);
    expect(sql).toContain(`ALTER TABLE "tecnicos" ADD COLUMN IF NOT EXISTS "registro_uf" TEXT;`);
    expect(sql).not.toMatch(/\b(UPDATE|INSERT|DELETE|DROP|TRUNCATE)\b/i);
    const schema = fonte("prisma/schema.prisma");
    expect(schema).toMatch(/\n  rnp\s+String\?\n/);
    expect(schema).toMatch(/registroUf\s+String\?\s+@map\("registro_uf"\)/);
  });
  it("o SQL é aditivo: uma coluna opcional, nada copiado nem alterado", () => {
    const sql = fonte("prisma/sql/2027-05-09_responsaveis_tecnicos.sql").replace(/--.*$/gm, "");
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS "formacao" TEXT;/);
    expect(sql).not.toMatch(/\b(UPDATE|INSERT|DELETE|DROP)\b/i);
  });
});
