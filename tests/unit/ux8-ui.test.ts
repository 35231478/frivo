// @vitest-environment happy-dom
/**
 * UX-8 "Consistência miúda" — num DOM de verdade:
 *  - G4: "TUDO OK" na execução desktop chama a rota em lote UMA vez e marca OK na tela só o que
 *    o servidor marcou; some quando não há o que marcar;
 *  - Y6: na Nova OS, com o tipo de OS que esconde colaboradores, dá para habilitar a competência
 *    sem sair do formulário — e o colaborador passa a aparecer na lista;
 *  - Y3: tipo de OS novo nasce na própria Nova OS (cadastro rápido) e já fica escolhido;
 *  - G1: data sempre dd/mm/aaaa (máscara, data impossível marcada, ISO para fora, campo oculto em GET);
 *  - G2: FormField associa o rótulo ao campo (htmlFor ↔ id) — clicar no rótulo foca o campo;
 *  - G3: ordenação natural ("Sala 2" antes de "Sala 10");
 *  - G5: breadcrumbs com rótulos de verdade;
 *  - G14: "Nova Cobrança" só aparece para quem pode criar cobrança.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";
import { completo, faltasEquipamento, paraPendencia, verificarConclusao } from "@/lib/execucao/pendencias";
import { abrirBusca, escolherNaBusca, opcoesDaBusca } from "../util/busca-select";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {}, back: () => {} }),
  usePathname: () => "/ordens/nova", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown } | ((url: string, init: RequestInit) => { status: number; corpo: unknown })>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await Promise.all([
    import("@/components/os/atividade-execucao"), import("@/app/(dashboard)/ordens/nova/page"),
    import("@/components/providers/permissoes-provider"), import("@/components/financeiro/contas-receber-view"),
  ]);
}, 120_000);

beforeEach(() => {
  chamadas.length = 0;
  nav.push.mockClear();
  respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.includes(" ") ? k.split(" ") : ["GET", k]; return m === metodo && url.startsWith(u); })
      .sort((a, b) => b.length - a.length)[0];
    const r0 = chave ? respostas[chave] : { status: 200, corpo: {} };
    const r = typeof r0 === "function" ? r0(url, init) : r0;
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); });

async function montar(el: any, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function escolher(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}

/* ───────── G4: TUDO OK no desktop ───────── */
const ITENS = [
  { id: "i1", texto: "Limpeza dos filtros", pedirFoto: false, pedirObservacao: false, ativo: true, ordem: 0, tipoResposta: "OK_ATENCAO_NA" },
  { id: "i2", texto: "Dreno", pedirFoto: false, pedirObservacao: false, ativo: true, ordem: 1, tipoResposta: "OK_ATENCAO_NA" },
  { id: "m1", texto: "Corrente", pedirFoto: false, pedirObservacao: false, ativo: true, ordem: 2, tipoResposta: "MEDICAO" },
];
const eqTela = (respostasItens: Record<string, any> = {}) => {
  const e: any = {
    vinculoId: "v-eqA", feito: false, observacao: null,
    equipamento: { id: "eqA", titulo: "Split Sala 1", descricao: "Split", fabricante: "Daikin", tag: null, numeroSerie: null, local: "Sala 1", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" } },
    itens: ITENS, respostas: respostasItens, fotos: [], formulario: null,
  };
  e.faltas = faltasEquipamento(paraPendencia(e));
  e.completo = completo(e.faltas);
  return e;
};
const execucao = (e: any) => ({
  atividade: { id: "a1", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null },
  os: { id: "os1", numero: "OS-2026-0001", status: "EM_ANDAMENTO", clienteId: "c1", unidadeId: "un1" },
  bloqueada: false, equipamentos: [e], conclusao: verificarConclusao([paraPendencia(e)]),
});
const R = (status: string | null) => ({ status, observacao: null, valor: null, unidade: null, audio: false, audioId: null });

describe("G4: TUDO OK na execução desktop", () => {
  it("uma chamada em lote; marca na tela só o que o servidor marcou; a Atenção fica", async () => {
    respostas["/api/ordens/os1/atividades/a1/execucao"] = { status: 200, corpo: execucao(eqTela({ i2: R("ATENCAO") })) };
    respostas["POST /api/ordens/os1/atividades/a1/execucao/equipamentos/eqA/tudo-ok"] = { status: 200, corpo: { marcados: ["i1"], feito: true } };
    const { AtividadeExecucao } = await import("@/components/os/atividade-execucao");
    await montar(createElement(AtividadeExecucao, { osId: "os1", atividadeId: "a1", titulo: "Preventiva", osNumero: "OS-2026-0001", tipoOs: null }));

    const botao = $("[data-tudo-ok-desktop]");
    expect(botao).not.toBeNull();
    await clicar(botao);
    const escritas = chamadas.filter((c) => c.metodo !== "GET");
    expect(escritas.map((c) => `${c.metodo} ${c.url}`)).toEqual(["POST /api/ordens/os1/atividades/a1/execucao/equipamentos/eqA/tudo-ok"]);
    // i1 virou OK na tela; i2 continua Atenção; nada mais a marcar → o botão some
    const ativo = (item: string) => $(`[data-item="${item}"] button[aria-pressed="true"]`)?.textContent ?? "";
    expect(ativo("i1")).toContain("OK");
    expect(ativo("i2")).toContain("Atenção");
    expect($("[data-tudo-ok-desktop]")).toBeNull();
  });
});

/* ───────── Y6 + Y3: Nova OS ───────── */
describe("Nova OS: competência e tipo de OS sem sair do formulário", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/ordens/nova?clienteId=c1&unidadeId=un1&descricao=Preventiva");
    respostas["/api/clientes"] = { status: 200, corpo: [{ id: "c1", nome: "Hospital" }] };
    respostas["/api/unidades"] = { status: 200, corpo: [{ id: "un1", nome: "Matriz" }] };
    respostas["/api/equipamentos"] = { status: 200, corpo: [] };
    respostas["/api/contratos"] = { status: 200, corpo: [] };
    respostas["/api/tipos-os"] = { status: 200, corpo: [{ id: "to1", nome: "Preventiva", ativo: true }, { id: "to2", nome: "Higienização", ativo: true }] };
    respostas["/api/tecnicos"] = { status: 200, corpo: [{ id: "t1", nome: "João Silva", competencias: [{ id: "to1" }] }, { id: "t2", nome: "Maria Souza", competencias: [] }] };
    respostas["/api/equipes"] = { status: 200, corpo: [] };
  });
  const montarNova = async (permissoes?: Permissoes) => {
    const { default: NovaOrdemPage } = await import("@/app/(dashboard)/ordens/nova/page");
    await montar(createElement(NovaOrdemPage), permissoes);
  };
  // SelectCadastroRapido é um combobox de botões: abre pelo botão e escolhe a opção
  const botaoTipo = () => $$("button").find((b) => /Selecione o tipo de OS|Preventiva|Higienização|Instalação/.test(b.textContent ?? "") && !b.closest("[data-seletor-tecnicos]") && b.querySelector("svg")) as HTMLButtonElement;
  const escolherTipo = async (nome: string) => {
    await clicar(botaoTipo());
    await clicar($$("button").find((b) => b.textContent?.trim() === nome));
  };
  // Quem executa é um campo só (equipes e colaboradores na mesma busca): os colaboradores oferecidos
  const colaboradores = async () => {
    const botao = $("[data-busca-executor] > button");
    if (!botao) return [] as string[];
    await clicar(botao);
    const nomes = $$("[data-opcao-colaborador] span.block").map((b) => b.textContent?.trim() ?? "");
    await clicar(botao);
    return nomes;
  };

  it("Y6: habilita a competência inline e o colaborador aparece (sem perder o tipo escolhido)", async () => {
    respostas["POST /api/tecnicos/t2/competencias"] = { status: 200, corpo: { ok: true } };
    await montarNova();
    await escolherTipo("Higienização");
    expect(await colaboradores()).not.toContain("Maria Souza");
    // Nova OS (Field, linha 159): uma linha curta; o atalho só aparece ao pedir
    expect($("[data-ocultos-competencia]")!.textContent).toContain("sem competência neste tipo de OS");
    expect($("[data-dica-quem-executa]")).toBeNull();
    expect($("[data-habilitar-competencia]")).toBeNull();
    await clicar($("[data-abrir-habilitar]"));
    // o atalho virou o campo COM BUSCA: abrir a lista e clicar no colaborador
    const habilitar = $("[data-habilitar-competencia]");
    expect(habilitar).not.toBeNull();
    expect(opcoesDaBusca(await abrirBusca(habilitar, "habilitar competência"))).toContain("Maria Souza");
    await escolherNaBusca(habilitar, "t2");
    const post = chamadas.find((c) => c.metodo === "POST" && c.url === "/api/tecnicos/t2/competencias");
    expect(post?.corpo).toEqual({ tipoOsId: "to2" });
    expect(await colaboradores()).toContain("Maria Souza");
    // e ela sai do atalho: agora tem a competência, então não é mais alguém a habilitar
    const aindaFalta = $("[data-habilitar-competencia]");
    expect(aindaFalta ? opcoesDaBusca(await abrirBusca(aindaFalta, "habilitar competência")) : [])
      .not.toContain("Maria Souza");
    expect(botaoTipo().textContent).toContain("Higienização"); // o tipo escolhido não se perdeu
  });

  it("Y6: quem não gerencia colaboradores não vê o atalho (o servidor também recusa)", async () => {
    const p = permissoesTotais() as any;
    p.equipes = { ...p.equipes, gerenciar: false };
    await montarNova(p);
    await escolherTipo("Higienização");
    expect($("[data-ocultos-competencia]")).not.toBeNull();
    expect($("[data-habilitar-competencia], [data-abrir-habilitar]")).toBeNull();
  });

  it("Y3: tipo de OS novo nasce na própria Nova OS e já fica escolhido", async () => {
    respostas["POST /api/tipos-os"] = { status: 201, corpo: { id: "to3", nome: "Instalação", ativo: true } };
    await montarNova();
    await clicar(botaoTipo());
    await clicar($$("button").find((b) => b.textContent?.trim() === "Novo tipo de OS"));
    const nome = [...document.querySelectorAll("label")].find((l) => l.textContent?.includes("Nome do tipo"))?.parentElement?.querySelector("input")
      ?? [...document.querySelectorAll("input")].find((i) => i.getAttribute("placeholder") === "Ex: Higienização");
    await digitar(nome as HTMLInputElement, "Instalação");
    await clicar([...document.querySelectorAll("button")].find((b) => /Salvar e selecionar/.test(b.textContent ?? "")));
    expect(chamadas.find((c) => c.metodo === "POST" && c.url === "/api/tipos-os")?.corpo).toEqual({ nome: "Instalação" });
    expect(botaoTipo().textContent).toContain("Instalação"); // já fica escolhido
  });

  it("QA-44: nada de 'Obrigatório' antes de tentar salvar; o local único vem escolhido", async () => {
    window.history.replaceState(null, "", "/ordens/nova?clienteId=c1&tipoOsId=to1&descricao=Visita");
    await montarNova();
    const local = () => $("[data-campo-nome='unidadeId']")?.textContent ?? "";
    expect(local()).toContain("Matriz");
    expect(caixa.textContent).not.toContain("Obrigatório");
    // escolher alguém também não faz aparecer nada de "Obrigatório"
    await clicar($("[data-busca-executor] > button"));
    await clicar($("[data-opcao-colaborador='t1']"));
    expect(caixa.textContent).not.toContain("Obrigatório");
    // a criação leva o local único
    respostas["POST /api/ordens"] = { status: 201, corpo: { id: "os9" } };
    await clicar($$("button").find((b) => b.textContent?.trim() === "Abrir ordem de serviço"));
    expect(chamadas.find((c) => c.metodo === "POST" && c.url === "/api/ordens")?.corpo.unidadeId).toBe("un1");
  });

  it("QA-44: com dois locais nenhum vem escolhido; sem ninguém, a falta só acusa ao salvar", async () => {
    window.history.replaceState(null, "", "/ordens/nova?clienteId=c1&descricao=Visita");
    respostas["/api/unidades"] = { status: 200, corpo: [{ id: "un1", nome: "Matriz" }, { id: "un2", nome: "Filial" }] };
    await montarNova();
    expect($("[data-campo-nome='unidadeId']")?.textContent).not.toMatch(/Matriz|Filial/);
    expect($("[data-campo-nome='execucao'] [data-erro-campo]")).toBeNull();
    await clicar($$("button").find((b) => b.textContent?.trim() === "Abrir ordem de serviço"));
    expect($("[data-campo-nome='execucao'] [data-erro-campo]")?.textContent).toContain("Escolha quem executa");
    expect(chamadas.some((c) => c.metodo === "POST" && c.url === "/api/ordens")).toBe(false);
  });

  it("QA-36: o atalho começa por quem trava a atividade; ao salvar a mensagem aparece uma vez e nada vai ao servidor", async () => {
    respostas["POST /api/tecnicos/t2/competencias"] = { status: 200, corpo: { ok: true } };
    await montarNova();
    // Maria entra sem tipo de OS; depois o tipo Preventiva, em que ela não tem a competência
    await clicar($("[data-busca-executor] > button"));
    await clicar($("[data-opcao-colaborador='t2']"));
    await escolherTipo("Preventiva");
    const textoDaTela = () => caixa.textContent ?? "";
    const vezes = () => textoDaTela().split("Sem competência neste tipo de OS: Maria Souza").length - 1;
    expect($("[data-sem-competencia]")?.textContent).toContain("Maria Souza");
    expect(vezes()).toBe(1);
    // o atalho existe mesmo sem ninguém oculto e a primeira opção é quem trava
    const habilitar = $("[data-habilitar-competencia]");
    expect(opcoesDaBusca(await abrirBusca(habilitar, "habilitar competência"))[0]).toBe("Maria Souza (nesta atividade)");
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });

    // Salvar: trava na tela, sem POST; a mensagem fica no campo e só lá (nem faixa do topo, nem o aviso do seletor)
    await clicar($$("button").find((b) => b.textContent?.trim() === "Abrir ordem de serviço"));
    expect(chamadas.some((c) => c.metodo === "POST" && c.url === "/api/ordens")).toBe(false);
    expect($("[data-campo-nome='execucao'] [data-erro-campo]")?.textContent).toContain("Maria Souza");
    expect($("[data-sem-competencia]")).toBeNull();
    expect($("[data-resumo-erros]")).toBeNull();
    expect(vezes()).toBe(1);
    // o erro do campo não pinta o veículo nem o atalho de vermelho
    expect($("[data-campo-veiculo] [aria-invalid='true'], [data-habilitar-competencia] [aria-invalid='true']")).toBeNull();

    // Habilitar pelo atalho: o erro sai e a atividade fica apta
    await escolherNaBusca($("[data-habilitar-competencia]"), "t2");
    expect(chamadas.find((c) => c.metodo === "POST" && c.url === "/api/tecnicos/t2/competencias")?.corpo).toEqual({ tipoOsId: "to1" });
    expect(vezes()).toBe(0);
    expect($("[data-campo-nome='execucao'] [data-erro-campo]")).toBeNull();
  });

  it("equipe em que ninguém tem a competência: o aviso diz isso, o atalho abre com o integrante, e habilitar resolve", async () => {
    respostas["/api/equipes"] = { status: 200, corpo: [{ id: "e1", nome: "Equipe Corretiva", cor: "#0f766e", liderId: "t2", membroIds: ["t2"] }] };
    respostas["/api/tecnicos"] = { status: 200, corpo: [{ id: "t1", nome: "João Silva", competencias: [] }, { id: "t2", nome: "Maria Souza", competencias: [] }] };
    respostas["POST /api/tecnicos/t2/competencias"] = { status: 200, corpo: { ok: true } };
    respostas["POST /api/ordens"] = { status: 201, corpo: { id: "os9" } };
    await montarNova();
    await escolherTipo("Preventiva");
    await clicar($("[data-busca-executor] > button"));
    await clicar($("[data-opcao-equipe='e1']"));
    const abrir = () => clicar($$("button").find((b) => b.textContent?.trim() === "Abrir ordem de serviço"));
    const erro = () => $("[data-campo-nome='execucao'] [data-erro-campo]")?.textContent ?? "";
    await abrir();
    expect(erro()).toContain("A equipe escolhida está sem colaborador");
    expect(chamadas.some((c) => c.metodo === "POST" && c.url === "/api/ordens")).toBe(false);
    // a saída já está aberta, com o integrante da equipe em primeiro
    expect(opcoesDaBusca(await abrirBusca($("[data-habilitar-competencia]"), "habilitar competência"))[0]).toBe("Maria Souza (da equipe escolhida)");
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    // habilitado, o integrante entra na atividade e a OS abre com ele e com a equipe
    await escolherNaBusca($("[data-habilitar-competencia]"), "t2");
    expect(erro()).toBe("");
    await abrir();
    const corpo = JSON.stringify(chamadas.find((c) => c.metodo === "POST" && c.url === "/api/ordens")?.corpo);
    expect(corpo).toContain('"tecnicoIds":["t2"]');
    expect(corpo).toContain('"equipeId":"e1"');
  });
});

/* ───────── G1: InputData ───────── */
describe("G1: data sempre dd/mm/aaaa", () => {
  it("máscara, ISO para fora, data impossível marcada, campo oculto para formulários GET", async () => {
    const { InputData, brParaIso, isoParaBr, mascararData } = await import("@/components/ui/input-data");
    expect(mascararData("25122026")).toBe("25/12/2026");
    expect(mascararData("2a5/1")).toBe("25/1");
    expect(brParaIso("31/02/2026")).toBeNull();
    expect(brParaIso("29/02/2028")).toBe("2028-02-29");
    expect(brParaIso("10/01/0206")).toBeNull();
    expect(isoParaBr("2026-10-23")).toBe("23/10/2026");

    const mudou = vi.fn();
    await montar(createElement("form", null, createElement(InputData, { name: "dataInicio", defaultValue: "2026-10-01", onChange: mudou })));
    const campo = $<HTMLInputElement>("[data-input-data]")!;
    expect(campo.value).toBe("01/10/2026");
    expect($<HTMLInputElement>('input[type="hidden"][name="dataInicio"]')!.value).toBe("2026-10-01");

    await digitar(campo, "05112026");
    expect(campo.value).toBe("05/11/2026");
    expect(mudou).toHaveBeenLastCalledWith("2026-11-05");
    expect($<HTMLInputElement>('input[type="hidden"][name="dataInicio"]')!.value).toBe("2026-11-05");

    await digitar(campo, "31022026");
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(mudou).not.toHaveBeenCalledWith("2026-02-31");

    await digitar(campo, "");
    expect(mudou).toHaveBeenLastCalledWith("");
  });
});

describe("G1: data que não existe não vale calada (32ª volta)", () => {
  const sair = async (c: HTMLInputElement) => act(async () => { c.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
  const aviso = () => $("[data-aviso-data]")?.textContent ?? null;

  it("opcional: volta a última data certa e diz o que houve; o aviso sai ao digitar de novo", async () => {
    const { InputData } = await import("@/components/ui/input-data");
    const mudou = vi.fn();
    await montar(createElement(InputData, { defaultValue: "2026-01-10", onChange: mudou }));
    const campo = $<HTMLInputElement>("[data-input-data]")!;
    for (const [digitado, mostra] of [["31022026", "31/02/2026"], ["10010206", "10/01/0206"], ["10012", "10/01/2"]]) {
      await digitar(campo, digitado); await sair(campo);
      expect(campo.value).toBe("10/01/2026");
      expect(aviso()).toBe(`${mostra} não é uma data. Ficou 10/01/2026.`);
    }
    expect(mudou).not.toHaveBeenCalled();
    await digitar(campo, "12012026");
    expect(aviso()).toBeNull();
    expect(mudou).toHaveBeenLastCalledWith("2026-01-12");
  });

  it("obrigatória: esvazia, e o formulário recusa em vez de salvar a data de antes; Enter não envia", async () => {
    const { InputData } = await import("@/components/ui/input-data");
    const { FormField } = await import("@/components/ui/form-field");
    const mudou = vi.fn();
    await montar(createElement(FormField, { label: "Vencimento", required: true, children: createElement(InputData, { defaultValue: "2026-01-10", onChange: mudou }) }));
    const campo = $<HTMLInputElement>("[data-input-data]")!;
    await digitar(campo, "31022026");
    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    await act(async () => { campo.dispatchEvent(enter); });
    expect(enter.defaultPrevented).toBe(true);
    expect(mudou).toHaveBeenLastCalledWith("");
    expect([campo.value, campo.getAttribute("aria-invalid"), aviso()]).toEqual(["", "true", "31/02/2026 não é uma data."]);
  });

  it("o clique no Salvar que tirou o foco da data errada não grava; o seguinte grava", async () => {
    const { InputData } = await import("@/components/ui/input-data");
    const salvou = vi.fn();
    await montar(createElement("div", null, createElement(InputData, { defaultValue: "2026-01-10" }), createElement("button", { type: "button", onClick: salvou }, "Salvar")));
    const botao = [...document.querySelectorAll("button")].find((b) => b.textContent === "Salvar")!;
    const clicar = async (antes?: () => Promise<unknown>) => {
      await act(async () => { botao.dispatchEvent(new Event("pointerdown", { bubbles: true })); });
      await antes?.();
      await act(async () => { botao.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); });
    };
    const campo = $<HTMLInputElement>("[data-input-data]")!;
    await digitar(campo, "31022026");
    await clicar(() => sair(campo));
    expect(salvou).not.toHaveBeenCalled();
    expect(aviso()).toContain("Ficou 10/01/2026");
    await clicar();
    expect(salvou).toHaveBeenCalledTimes(1);
  });

  it("o aviso fica no lugar dele e empurra o que vem abaixo; não some sozinho (43ª volta)", async () => {
    const { InputData } = await import("@/components/ui/input-data");
    await montar(createElement(InputData, { defaultValue: "2026-01-10" }));
    const campo = $<HTMLInputElement>("[data-input-data]")!;
    await digitar(campo, "31022026"); await sair(campo);
    const p = $("[data-aviso-data]")!;
    expect(p.className).not.toMatch(/absolute|fixed|z-/);
    // Fora da caixa do campo: o calendário, que se guia pela altura dela, não sai do lugar
    expect($("[data-abrir-calendario]")!.parentElement!.contains(p)).toBe(false);
    expect(readFileSync("components/ui/input-data.tsx", "utf8")).not.toMatch(/setTimeout\(\(\) => setAviso\(""\)/);
  });

  it("quem sai do campo clicando só vê o aviso ao soltar: o botão não foge do clique", async () => {
    const { InputData } = await import("@/components/ui/input-data");
    await montar(createElement(InputData, { defaultValue: "2026-01-10" }));
    const campo = $<HTMLInputElement>("[data-input-data]")!;
    const mouse = async (tipo: string) => act(async () => { document.body.dispatchEvent(new MouseEvent(tipo, { bubbles: true })); await new Promise((r) => setTimeout(r, 5)); });
    await digitar(campo, "31022026");
    await mouse("mousedown"); await sair(campo);
    expect([campo.value, aviso()]).toEqual(["10/01/2026", null]);
    await mouse("mouseup");
    expect(aviso()).toContain("Ficou 10/01/2026");
  });

  it("o formulário acusou o campo: fica só a mensagem dele", async () => {
    const { InputData } = await import("@/components/ui/input-data");
    const { FormField } = await import("@/components/ui/form-field");
    const tela = (error?: string) => createElement(FormField, { label: "Vencimento", required: true, error, children: createElement(InputData, { defaultValue: "2026-01-10" }) });
    await montar(tela());
    const campo = $<HTMLInputElement>("[data-input-data]")!;
    await digitar(campo, "31022026"); await sair(campo);
    expect(aviso()).not.toBeNull();
    await montar(tela("Informe o vencimento."));
    expect([aviso(), $("[data-erro-campo]")?.textContent]).toEqual([null, "Informe o vencimento."]);
  });

  it("a data antiga gravada com ano errado não some de quem só passa pelo campo", async () => {
    const { InputData } = await import("@/components/ui/input-data");
    const mudou = vi.fn();
    await montar(createElement(InputData, { defaultValue: "0206-01-10", onChange: mudou }));
    const campo = $<HTMLInputElement>("[data-input-data]")!;
    await sair(campo);
    expect([campo.value, aviso()]).toEqual(["10/01/0206", null]);
    expect(mudou).not.toHaveBeenCalled();
  });
});

/* ───────── G2: FormField ───────── */
describe("G2: rótulo associado ao campo", () => {
  it("htmlFor ↔ id gerado; id próprio do campo é respeitado", async () => {
    const { FormField } = await import("@/components/ui/form-field");
    await montar(createElement("div", null,
      createElement(FormField, { label: "Marca", children: createElement("input", { "data-a": "" }) }),
      createElement(FormField, { label: "Modelo", children: createElement("input", { id: "meu-id", "data-b": "" }) }),
    ));
    const [l1, l2] = $$("label");
    const a = $<HTMLInputElement>("[data-a]")!;
    expect(a.id).toBeTruthy();
    expect(l1.getAttribute("for")).toBe(a.id);
    expect(l2.getAttribute("for")).toBe("meu-id");
  });
});

/* ───────── G3, G5 ───────── */
describe("G3/G5: ordenação natural e breadcrumbs", () => {
  it("'Sala 2' antes de 'Sala 10'; acento e caixa não atrapalham", async () => {
    const { comparaNatural } = await import("@/lib/utils");
    expect(["Sala 10", "Sala 2", "sala 1", "Academia 103", "Academia 19"].sort(comparaNatural))
      .toEqual(["Academia 19", "Academia 103", "sala 1", "Sala 2", "Sala 10"]);
  });
  it("segmentos viram rótulos de verdade", async () => {
    const { gerarBreadcrumb } = await import("@/components/layout/header");
    expect(gerarBreadcrumb("/financeiro/contas-pagar").map((i) => i.label)).toEqual(["Financeiro", "Contas a pagar"]);
    expect(gerarBreadcrumb("/financeiro/medicoes").map((i) => i.label)).toEqual(["Financeiro", "Medições"]);
    expect(gerarBreadcrumb("/financeiro/fluxo-caixa").map((i) => i.label)).toEqual(["Financeiro", "Fluxo de caixa"]);
  });
});

/* ───────── G14 ───────── */
describe("G14: 'Nova receita' segue a permissão de criar cobrança", () => {
  const props = {
    contas: [], clientes: [], categorias: [], interAtivo: false,
    resumo: { VENCIDO: { v: 0, q: 0 }, VENCE_HOJE: { v: 0, q: 0 }, A_VENCER: { v: 0, q: 0 }, RECEBIDO: { v: 0, q: 0 }, PERDA: { v: 0, q: 0 }, TOTAL: { v: 0, q: 0 } },
    periodo: { tipo: "mes", mes: "2026-11", de: null, ate: null, rotulo: "Novembro de 2026" },
    total: 0, totalFiltrado: 0, pagina: 1, porPagina: 25,
    filtros: { q: "", card: "", clienteId: "", categoria: "", forma: "", banco: "", valorMin: "", valorMax: "", vencDe: "", vencAte: "", status: "" },
  };
  it("com contasReceber: aparece; sem: some", async () => {
    const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
    await montar(createElement(ContasReceberView, props as any));
    expect($("[data-nova-receita]")).not.toBeNull();
    act(() => root.unmount()); caixa.remove();

    const p = permissoesVazias() as any;
    p.financeiro = { visualizar: true };
    await montar(createElement(ContasReceberView, props as any), p);
    expect($("[data-nova-receita]")).toBeNull();
  });
});
