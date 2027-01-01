// @vitest-environment happy-dom
/**
 * O técnico já cadastrado como responsável técnico, no cadastro rápido do contrato e do PMOC: a pessoa sai da lista de
 * colaboradores e só o registro é pedido (PATCH da função, sem cadastrar de novo). Pessoa nova segue como sempre.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { RESPONSAVEL_TECNICO } from "@/components/cadastro-rapido/definicoes";
import { CadastroRapidoModal, campoDoFoco } from "@/components/ui/select-cadastro-rapido";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined, caixa: HTMLDivElement | undefined, equipe: unknown[] | null;
const gravou: { url: string; metodo: string; corpo: any }[] = [];
const criados: { value: string; label: string }[] = [];
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const campos = () => [...document.querySelectorAll("[role=dialog] label")].map((l) => (l.querySelector("span")?.textContent ?? "").replace(/\s*\*.*/, "").trim());
const doCampo = (nome: string) => [...document.querySelectorAll("[role=dialog] label")].find((l) => l.textContent?.startsWith(nome))!.querySelector("input, select") as HTMLInputElement | HTMLSelectElement;
async function por(el: HTMLInputElement | HTMLSelectElement, v: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, v);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
  await esperar();
}
const salvar = async () => { await act(async () => { ([...document.querySelectorAll("[role=dialog] button")].find((b) => b.textContent?.includes("Salvar")) as HTMLElement).click(); }); await esperar(); };

beforeEach(async () => {
  gravou.length = 0; criados.length = 0;
  equipe = [
    { id: "t1", nome: "Tomas Reis", tipo: "TECNICO_CAMPO", crea: null }, { id: "t2", nome: "Bia Prado", tipo: "ADMINISTRATIVO", crea: "CFT 77" },
    { id: "t3", nome: "Rita Moraes", tipo: "RESPONSAVEL_TECNICO", crea: "CREA 1" },
  ];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = init.method ?? "GET", corpo = init.body ? JSON.parse(String(init.body)) : null;
    if (metodo === "GET") return new Response(JSON.stringify(equipe ?? { erro: "Sem acesso." }), { status: equipe ? 200 : 403 });
    gravou.push({ url, metodo, corpo });
    return new Response(JSON.stringify({ id: url.split("/")[3] ?? "novo", nome: metodo === "PATCH" ? "Tomas Reis" : corpo.nome, crea: corpo.crea, formacao: null }), { status: 200 });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });
async function abrir() {
  caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa);
  await act(async () => root!.render(createElement(CadastroRapidoModal, {
    aberto: true, onFechar: () => {}, titulo: "Novo responsável técnico", campos: RESPONSAVEL_TECNICO.campos, onCriado: (o) => { criados.push(o); },
    criar: async (v) => { const t = await RESPONSAVEL_TECNICO.criar(v); return { value: t.id, label: RESPONSAVEL_TECNICO.rotulo(t) }; },
  })));
  await esperar();
}

describe("responsável técnico: quem já é colaborador", () => {
  it("o foco segue no nome da pessoa nova: a lista de colaboradores ainda está sendo lida", () => {
    expect(campoDoFoco(RESPONSAVEL_TECNICO.campos, {})).toBe("nome");
  });

  it("escolher o técnico deixa só o registro; grava a função no cadastro dele, sem criar outro", async () => {
    await abrir();
    expect(campos()).toEqual(["Quem", "Nome completo", "CPF", "Telefone", "Registro (CREA/CFT/CRT)"]);
    // Quem já é responsável técnico não se repete na lista
    expect([...(doCampo("Quem") as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(["Pessoa nova", "Tomas Reis", "Bia Prado"]);
    await por(doCampo("Quem"), "t1");
    expect(campos()).toEqual(["Quem", "Registro (CREA/CFT/CRT)"]);
    await salvar();
    expect(gravou).toEqual([]);
    await por(doCampo("Registro"), "CFT 1234567");
    await salvar();
    expect(gravou).toEqual([{ url: "/api/tecnicos/t1", metodo: "PATCH", corpo: { rt: true, crea: "CFT 1234567" } }]);
    expect(criados).toEqual([{ value: "t1", label: "Tomas Reis — CFT 1234567" }]);
  });

  it("o registro que a pessoa já tem vem preenchido, e sai ao voltar para Pessoa nova", async () => {
    await abrir();
    await por(doCampo("Quem"), "t2");
    expect(doCampo("Registro").value).toBe("CFT 77");
    await por(doCampo("Quem"), "t1");
    expect(doCampo("Registro").value).toBe("");
  });

  it("pessoa nova segue igual; sem colaborador para escolher, o campo Quem não aparece", async () => {
    equipe = [];
    await abrir();
    expect(campos()).toEqual(["Nome completo", "CPF", "Telefone", "Registro (CREA/CFT/CRT)"]);
    await por(doCampo("Nome"), "Carla Souza"); await por(doCampo("CPF"), "168.995.350-09"); await por(doCampo("Telefone"), "(11) 95555-5555"); await por(doCampo("Registro"), "CREA SP-7001");
    await salvar();
    expect(gravou).toEqual([{ url: "/api/tecnicos", metodo: "POST", corpo: { nome: "Carla Souza", cpf: "168.995.350-09", telefone: "(11) 95555-5555", tipo: "RESPONSAVEL_TECNICO", crea: "CREA SP-7001" } }]);
  });

  it("sem conseguir ler a equipe, o cadastro da pessoa nova continua", async () => {
    equipe = null;
    await abrir();
    expect(campos()[0]).toBe("Nome completo");
  });
});
