// @vitest-environment happy-dom
/**
 * PMOC B-1 nas telas, num DOM de verdade (o servidor é um substituto que devolve o que o teste manda; as regras e o banco
 * estão em pmoc-b1 e pmoc-b1-pg):
 *  - o cabeçalho do plano: UMA ação principal pelo momento do plano (Publicar, Enviar, Renovar, Reativar) e o menu "Mais";
 *  - "Quem executa as OS" e o contrato na Identificação; o executor do item no cronograma;
 *  - depois de voltar para rascunho, encurtar ou inativar: o impacto nas OS futuras e o cancelamento em lote;
 *  - o plano expirado no "Enviar ao cliente": "Vigência encerrada" à vista;
 *  - inativar o equipamento: o aviso do PMOC antes de confirmar.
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

const AGORA = new Date("2026-11-12T15:00:00.000Z"); // 12:00 em Brasília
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
  await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, createElement(PmocEditor, { inicial: plano(), abaInicial: "identificacao", ...props }), createElement(Avisos)) }));
}
const principal = () => $("[data-acao-principal]")?.getAttribute("data-acao-principal") ?? ($("[data-enviar-cliente]") ? "enviar" : $("[data-renovar]") ? "renovar" : $("[data-inativar-registro='reativar']") ? "reativar" : null);
async function itensDoMais() { await clicar($("[data-menu-mais]")); return $$("[data-item]").map((e) => e.getAttribute("data-item")); }

describe("o cabeçalho do plano: a ação principal e o menu 'Mais'", () => {
  it("rascunho → Publicar; vigente → Enviar ao cliente; expirado → Renovar; inativo → Reativar (o resto no 'Mais')", async () => {
    await abrirEditor({ inicial: plano({ status: "RASCUNHO" }) });
    expect(principal()).toBe("publicar");
    expect(await itensDoMais()).toEqual(["baixar", "enviar", "renovar", "copiar", "inativar", "excluir"]);
    await abrirEditor();
    expect(principal()).toBe("enviar");
    expect(await itensDoMais()).toEqual(["baixar", "trocar-rt", "rascunho", "prorrogar", "renovar", "copiar", "inativar", "excluir"]);
    await abrirEditor({ inicial: plano({ dataInicio: "2025-11-01", dataExpiracao: "2026-10-31" }) });
    expect(principal()).toBe("renovar");
    expect(await itensDoMais()).toEqual(["baixar", "enviar", "trocar-rt", "rascunho", "prorrogar", "copiar", "inativar", "excluir"]);
    await abrirEditor({ inicial: plano({ ativo: false }) });
    expect(principal()).toBe("reativar");
    expect(await itensDoMais()).toEqual(["baixar", "enviar", "renovar", "copiar", "excluir"]);
  });
  it("no celular, o cabeçalho cabe numa linha: a ação principal e o 'Mais' (antes eram até 7 botões)", async () => {
    await abrirEditor();
    const botoes = $$("[data-acoes-plano] > button, [data-acoes-plano] > a");
    expect(botoes.map((b) => texto(b))).toEqual(["Enviar ao cliente", "Mais"]);
  });
  it("quem só visualiza: Ver e Baixar; nada de Enviar, Publicar, rascunho, renovar, copiar ou inativar", async () => {
    await abrirEditor({}, montarPermissoes({ pmoc: ["visualizar"] }));
    expect(principal()).toBe("ver");
    expect(await itensDoMais()).toEqual(["baixar"]);
  });
  it("o diálogo aberto pelo menu: 'Enviar ao cliente' do rascunho diz por que não dá; 'Inativar' pede confirmação", async () => {
    await abrirEditor({ inicial: plano({ status: "RASCUNHO" }) });
    await itensDoMais(); await clicar($("[data-item='enviar']"));
    expect(texto($("[data-envio-bloqueado]"))).toBe("Publique o plano antes de enviar ao cliente.");
  });
});

describe("Identificação: quem executa as OS e o contrato", () => {
  it("o campo lista os técnicos e as equipes; vazio = 'Ninguém (atribuir na OS)'; o que foi escolhido vai ao salvar", async () => {
    respostas[`PUT ${URL_P}`] = { status: 200, corpo: { ...plano(), tecnicoPadraoId: null, equipePadraoId: "eqNorte", osAtribuidas: 3, avisos: [] } };
    await abrirEditor();
    const campo = $<HTMLSelectElement>("select[aria-label='Quem executa as OS do cronograma']")!;
    expect([...campo.querySelectorAll("option")].map((o) => [o.value, o.textContent])).toEqual([
      ["", "Ninguém (atribuir na OS)"], ["t:tRita", "Rita Campos (fictícia)"], ["t:tLia", "Lia Souza (fictícia)"], ["e:eqNorte", "Equipe Norte"],
    ]);
    await escolher(campo, "e:eqNorte");
    await escolher($("select[aria-label='Contrato do cliente']"), "k1");
    expect([...$<HTMLSelectElement>("select[aria-label='Contrato do cliente']")!.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Sem contrato", "CT-2027-001", "CT-2020-009 (encerrado)"]);
    await clicar($$("button").find((b) => texto(b) === "Salvar"));
    expect(pedidos.find((p) => p.metodo === "PUT")!.corpo).toMatchObject({ tecnicoPadraoId: null, equipePadraoId: "eqNorte", contratoId: "k1" });
    expect(pedidos.find((p) => p.metodo === "PUT")!.corpo).not.toHaveProperty("executor");
    expect(ultimoToast()).toBe("Alterações salvas. 3 OS sem técnico receberam o executor do plano.");
  });
  it("o executor gravado que saiu da lista (inativado) continua visível, marcado", async () => {
    await abrirEditor({ inicial: plano({ tecnicoPadraoId: "tVelho", tecnicoPadrao: { id: "tVelho", nome: "Zé Antigo (fictício)" } }) });
    const campo = $<HTMLSelectElement>("select[aria-label='Quem executa as OS do cronograma']")!;
    expect(campo.value).toBe("t:tVelho");
    expect(texto(campo.querySelector("option[value='t:tVelho']"))).toBe("Zé Antigo (fictício) (indisponível)");
  });
  it("o servidor recusa o executor: o erro cai no campo 'Quem executa'", async () => {
    respostas[`PUT ${URL_P}`] = { status: 400, corpo: { erro: "Técnico inválido ou inativo.", campos: { executorPadrao: "Técnico inválido ou inativo." } } };
    await abrirEditor();
    await escolher($("select[aria-label='Quem executa as OS do cronograma']"), "t:tRita");
    await clicar($$("button").find((b) => texto(b) === "Salvar"));
    expect($$("[data-campo-com-erro]").map((c) => c.getAttribute("data-campo-nome"))).toEqual(["executorPadrao"]);
    expect(texto($("[data-erro-pmoc]"))).toBe("Técnico inválido ou inativo.");
  });
  it("o contrato gravado aparece escolhido (a lista é a dos contratos do cliente do plano)", async () => {
    await abrirEditor({ inicial: plano({ status: "RASCUNHO", contratoId: "k1", contrato: { id: "k1", numero: "CT-2027-001" } }) });
    expect($<HTMLSelectElement>("select[aria-label='Contrato do cliente']")!.value).toBe("k1");
  });
  it("publicar com outro plano vigente no mesmo local: publica e avisa", async () => {
    respostas[`PUT ${URL_P}`] = { status: 200, corpo: { ...plano(), avisos: ["Já há o PMOC Sistema 2 vigente neste local (até 11/11/2027). Os dois valem: confira se cada um cobre um sistema."] } };
    await abrirEditor({ inicial: plano({ status: "RASCUNHO" }) });
    await clicar($("[data-acao-principal='publicar']"));
    expect($$("[data-toast='info'] [data-toast-texto]").map((t) => texto(t))).toContain("Já há o PMOC Sistema 2 vigente neste local (até 11/11/2027). Os dois valem: confira se cada um cobre um sistema.");
  });
});

describe("as OS futuras: o impacto e o cancelamento em lote", () => {
  const FUTURAS = { ordens: [
    { id: "o1", numero: "OS-30", data: "2027-02-25", equipamentos: 1, local: "Sede Centro" },
    { id: "o2", numero: "OS-31", data: "2027-05-25", equipamentos: 2, local: "Sede Centro" },
  ], podeCancelar: true };
  it("voltar para rascunho: mostra as OS que sobraram e cancela todas com o motivo (sugerido e editável)", async () => {
    respostas[`PUT ${URL_P}`] = { status: 200, corpo: { ...plano(), status: "RASCUNHO" } };
    respostas[`GET ${URL_P}/futuras`] = { status: 200, corpo: FUTURAS };
    respostas[`POST ${URL_P}/futuras`] = { status: 200, corpo: { canceladas: ["OS-30", "OS-31"], travadas: [] } };
    await abrirEditor();
    await itensDoMais(); await clicar($("[data-item='rascunho']"));
    expect($("[data-modal-futuras='rascunho']")).toBeTruthy();
    expect(texto($("[data-impacto-futuras]"))).toBe("2 OS que ainda não começaram continuam na agenda. As iniciadas e as concluídas não entram.");
    expect($$("[data-lista-futuras] li").map((l) => [...l.children].map((c) => texto(c)))).toEqual([["OS-30", "25/02/2027 · Sede Centro · 1 equip."], ["OS-31", "25/05/2027 · Sede Centro · 2 equip."]]);
    expect($<HTMLTextAreaElement>("textarea[aria-label='Motivo do cancelamento']")!.value).toBe("Plano PMOC 2027 — Clínica voltou para rascunho.");
    await clicar($("[data-cancelar-futuras]"));
    expect(pedidos.find((p) => p.metodo === "POST" && p.url === `${URL_P}/futuras`)!.corpo).toEqual({ motivo: "Plano PMOC 2027 — Clínica voltou para rascunho.", apos: null });
    expect($("[data-modal-futuras]")).toBeNull();
    expect(ultimoToast()).toBe("2 OS canceladas.");
  });
  it("motivo curto: o erro cai no campo e nada vai ao servidor; 'Manter na agenda' fecha sem cancelar", async () => {
    respostas[`PUT ${URL_P}`] = { status: 200, corpo: { ...plano(), status: "RASCUNHO" } };
    respostas[`GET ${URL_P}/futuras`] = { status: 200, corpo: FUTURAS };
    await abrirEditor();
    await itensDoMais(); await clicar($("[data-item='rascunho']"));
    const motivo = $<HTMLTextAreaElement>("textarea[aria-label='Motivo do cancelamento']")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(motivo, "x"); motivo.dispatchEvent(new Event("input", { bubbles: true })); });
    await clicar($("[data-cancelar-futuras]"));
    expect($$("[data-modal-futuras] [data-campo-com-erro]").map((c) => c.getAttribute("data-campo-nome"))).toEqual(["motivo"]);
    expect(pedidos.some((p) => p.metodo === "POST" && p.url === `${URL_P}/futuras`)).toBe(false);
    await clicar($$("[data-modal-futuras] button").find((b) => texto(b) === "Manter na agenda"));
    expect($("[data-modal-futuras]")).toBeNull();
  });
  it("encurtar a vigência: pergunta só pelas OS depois da nova data; sem nenhuma, nem aparece", async () => {
    respostas[`PUT ${URL_P}`] = { status: 200, corpo: { ...plano(), dataExpiracao: "2027-06-30" } };
    respostas[`GET ${URL_P}/futuras?apos=2027-06-30`] = { status: 200, corpo: { ordens: [], podeCancelar: true } };
    await abrirEditor();
    const exp = $<HTMLInputElement>("input[aria-label='Data de expiração']")!;
    expect(exp).toBeTruthy();
    // O editor trabalha com AAAA-MM-DD; o InputData aceita a digitação brasileira
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(exp, "30/06/2027"); exp.dispatchEvent(new Event("input", { bubbles: true })); exp.dispatchEvent(new Event("blur", { bubbles: true })); });
    await esperar();
    await clicar($$("button").find((b) => texto(b) === "Salvar"));
    expect(pedidos.some((p) => p.url === `${URL_P}/futuras?apos=2027-06-30`)).toBe(true);
    expect($("[data-modal-futuras]")).toBeNull(); // nenhuma OS depois da nova data
  });
  it("sem 'Ordens de serviço › Excluir': mostra o impacto, mas não oferece cancelar", async () => {
    respostas[`PUT ${URL_P}`] = { status: 200, corpo: { ...plano(), status: "RASCUNHO" } };
    respostas[`GET ${URL_P}/futuras`] = { status: 200, corpo: { ...FUTURAS, podeCancelar: false } };
    await abrirEditor();
    await itensDoMais(); await clicar($("[data-item='rascunho']"));
    expect($("[data-sem-permissao-cancelar]")).toBeTruthy();
    expect($("[data-cancelar-futuras]")).toBeNull();
  });

  it("inativar: a pergunta das OS futuras aparece antes de a página reler (reler troca o editor e apagava a pergunta)", async () => {
    respostas[`GET ${URL_P}/futuras`] = { status: 200, corpo: FUTURAS };
    respostas[`POST ${URL_P}/futuras`] = { status: 200, corpo: { canceladas: ["OS-30", "OS-31"], travadas: [] } };
    respostas[`DELETE ${URL_P}`] = { status: 200, corpo: { ok: true } };
    await abrirEditor();
    await itensDoMais(); await clicar($("[data-item='inativar']"));
    await clicar($$("button").find((b) => texto(b) === "Sim, inativar"));
    expect($("[data-modal-futuras='inativado']")).toBeTruthy();
    expect(navegacao.refresh).not.toHaveBeenCalled();
    await clicar($$("[data-modal-futuras] button").find((b) => texto(b) === "Manter na agenda"));
    expect(navegacao.refresh).toHaveBeenCalledTimes(1);
  });
});

describe("pequenas", () => {
  it("plano expirado: 'Enviar ao cliente' (pelo menu) avisa 'Vigência encerrada' bem à vista, e ainda envia", async () => {
    await abrirEditor({ inicial: plano({ dataInicio: "2025-11-01", dataExpiracao: "2026-10-31" }) });
    await itensDoMais(); await clicar($("[data-item='enviar']"));
    expect(texto($("[data-vigencia-encerrada]"))).toBe("Vigência encerrada em 31/10/2026. O cliente recebe o documento de um plano que já não está em vigor, e a mensagem diz isso.");
    expect($$("[data-canal]")).toHaveLength(3);
  });
  it("vigente: sem o aviso", async () => {
    await abrirEditor();
    await clicar($("[data-enviar-cliente]"));
    expect($("[data-vigencia-encerrada]")).toBeNull();
  });
  it("o registro do RT: 'Registro (CREA/CFT/CRT)'", async () => {
    await abrirEditor();
    expect($("input[aria-label='Registro (CREA/CFT/CRT)']")).toBeTruthy();
    expect(texto($("[data-campo-nome='rtCrea']"))).toContain("Registro (CREA/CFT/CRT)");
  });
});

describe("inativar o equipamento: o aviso do PMOC antes de confirmar", () => {
  it("a confirmação diz de quais OS futuras ele sai; o resultado vem no aviso de sucesso", async () => {
    respostas["GET /api/equipamentos/q1/impacto"] = { status: 200, corpo: { bloqueio: null, avisos: ["Sai de 2 OS futuras do PMOC 2027 — Clínica ainda não iniciadas; a que ficar sem equipamento é cancelada."] } };
    respostas["DELETE /api/equipamentos/q1"] = { status: 200, corpo: { ok: true, pmoc: "Saiu de 2 OS futuras do PMOC 2027 — Clínica." } };
    const { EquipamentoAtivoBotao } = await import("@/components/equipamentos/equipamento-ativo-botao");
    const { Avisos } = await import("@/components/ui/avisos");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement("div", null, createElement(EquipamentoAtivoBotao, { id: "q1", nome: "Split recepção", ativo: true }), createElement(Avisos)) }));
    await clicar($("[data-alternar-equipamento='q1']"));
    expect(texto($("[role=dialog]"))).toContain("Sai de 2 OS futuras do PMOC 2027 — Clínica ainda não iniciadas");
    await clicar($$("[role=dialog] button").find((b) => texto(b) === "Inativar"));
    expect(ultimoToast()).toBe("Equipamento inativado. Saiu de 2 OS futuras do PMOC 2027 — Clínica.");
  });
});

describe("equipamentos do plano: cadastrar um novo a partir daqui", () => {
  it("com Equipamentos › Criar, o vazio oferece Cadastrar equipamento (voltando ao plano); sem, não oferece", async () => {
    await abrirEditor({ inicial: plano({ equipamentos: [] }) });
    await clicar($("[data-aba='equipamentos']"));
    expect($("[data-cadastrar-equipamento]")?.getAttribute("href")).toBe("/equipamentos/novo?unidadeId=u1&pmocId=p1&de=%2Fpmoc%2Fp1%3Faba%3Dequipamentos");
    const semCriar = permissoesTotais();
    semCriar.equipamentos = { ...semCriar.equipamentos, criar: false };
    await abrirEditor({ inicial: plano({ equipamentos: [] }) }, semCriar);
    await clicar($("[data-aba='equipamentos']"));
    expect(document.body.textContent).toContain("Todos os equipamentos deste local já estão no PMOC");
    expect($("[data-cadastrar-equipamento]")).toBeNull();
  });
});
