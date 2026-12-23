// @vitest-environment happy-dom
/**
 * SEGUNDA RODADA, ITEM 5 (A24/A30) nas telas do escritório (DOM de verdade):
 *  - Equipamentos › Conferir cadastro: as duas abas; antes e depois; Manter e Voltar ao anterior (com confirmação);
 *    Aplicar e Descartar na sugestão; o selo da origem; "No cadastro agora" quando mudou; sem Editar, sem botões;
 *    recusa do servidor vira aviso; "Usar este tipo em todos";
 *  - a ficha: o cartão "Unidade externa" (Ligar, Trocar, Desligar) e, na condensadora, "Evaporadoras ligadas";
 *  - Equipes › App do colaborador: "O técnico corrige dados do equipamento" (3 opções) e o salvar.
 * Dados fictícios.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import type { AlteracaoNaLista } from "@/lib/equipamento/alteracoes-campo-server";
import type { GrupoMesmoModelo } from "@/lib/equipamento/alteracoes-campo";
import { escolherNaBusca } from "../util/busca-select";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/equipamentos/conferir", useSearchParams: () => new URLSearchParams(nav.qs),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/equipamentos/conferir-cadastro-client"),
    () => import("@/components/equipamentos/unidade-externa-ligacao"),
    () => import("@/components/equipes/app-colaborador-client"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0; nav.qs = ""; nav.refresh.mockClear(); nav.replace.mockClear(); avisos.toast.mockClear(); avisos.confirmar.mockClear(); avisos.confirmar.mockImplementation(async () => true);
  respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: { ok: true } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
/** O texto do ⓘ do título (abre no foco, como no teclado) */
async function textoDaDica() {
  const b = document.querySelector("[data-cabecalho-lista] [data-modo-correcao] button") as HTMLElement;
  await act(async () => { b.focus(); });
  await esperar();
  return (document.body.textContent ?? "").replace(/\s+/g, " ");
}
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function montar(el: ReturnType<typeof createElement>) {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(el); });
  await esperar();
}

const alt = (id: string, extra: Partial<AlteracaoNaLista> = {}): AlteracaoNaLista => ({
  id, campo: "modelo", rotulo: "Modelo", antes: "S4", depois: "S4-NQ", atual: "S4-NQ", origem: "CORRECAO", aplicada: true, situacao: "PENDENTE",
  acoes: ["manter", "voltar"], criadoEm: "2026-12-06T13:00:00.000Z", por: "Carlos Fictício", decididoPor: null, decididoEm: null,
  os: { id: "osA", numero: "OS-0042" }, equipamento: { id: "eq1", titulo: "Split Recepção", cliente: "Cliente Fictício", unidade: "Matriz", local: "Térreo" },
  ...extra,
});
const GRUPO: GrupoMesmoModelo = {
  chave: "lg|s4-nq", marca: "LG", modelo: "S4-NQ", total: 3,
  tipos: [{ tipoId: "teSplit", tipoNome: "Split", quantidade: 2, ids: ["1", "2"] }, { tipoId: "teCass", tipoNome: "Cassete", quantidade: 1, ids: ["3"] }],
};

async function conferir(p: Partial<Record<string, unknown>> = {}) {
  const { ConferirCadastroClient } = await import("@/components/equipamentos/conferir-cadastro-client");
  await montar(createElement(ConferirCadastroClient, {
    aba: "alterados", todas: false, equipamentoId: null, alteracoes: [alt("a1")], grupos: [GRUPO], modo: "CONFERENCIA", podeEditar: true, podeConfigurar: true, ...p,
  } as any));
}

describe("Equipamentos › Conferir cadastro › Alterados em campo", () => {
  it("antes e depois, quem, OS, selo e o modo da empresa com o atalho para a configuração", async () => {
    await conferir();
    const linha = $("[data-alteracao=a1]")!;
    expect(txt(linha.querySelector("[data-antes]"))).toBe("S4");
    expect(txt(linha.querySelector("[data-depois]"))).toBe("S4-NQ");
    expect(txt(linha)).toContain("Split Recepção");
    expect(txt(linha)).toContain("Cliente Fictício · Matriz · Térreo");
    expect(txt(linha)).toContain("por Carlos Fictício");
    expect(txt(linha)).toContain("OS-0042");
    expect(txt(linha)).not.toContain("OS OS-0042");
    expect(txt(linha)).toContain("Corrigido em campo");
    expect(txt(linha)).not.toContain("No cadastro agora");
    expect($("[data-modo-correcao]")!.getAttribute("data-modo-correcao")).toBe("CONFERENCIA");
    // o modo da empresa fica no ⓘ do título; o atalho para a configuração, no Mais ações
    expect(await textoDaDica()).toContain("a correção vale na hora");
    await clicar($("[data-mais-acoes]"));
    expect($("a[href='/equipes/app-colaborador']")).not.toBeNull();
    expect($$("[data-acao-alteracao]").map((b) => txt(b))).toEqual(["Manter", "Voltar ao anterior"]);
  });

  it("Manter grava sem perguntar; Voltar ao anterior pergunta antes; os dois recarregam", async () => {
    respostas["POST /api/equipamentos/alteracoes-campo/a1"] = { status: 200, corpo: { id: "a1", situacao: "MANTIDA" } };
    await conferir();
    await clicar($("[data-acao-alteracao=manter]"));
    expect(avisos.confirmar).not.toHaveBeenCalled();
    expect(chamadas.at(-1)).toMatchObject({ url: "/api/equipamentos/alteracoes-campo/a1", metodo: "POST", corpo: { acao: "manter" } });
    expect(avisos.toast).toHaveBeenCalledWith("Mantida: Modelo de Split Recepção.");
    expect(nav.refresh).toHaveBeenCalled();

    avisos.confirmar.mockImplementation(async () => false);
    await clicar($("[data-acao-alteracao=voltar]"));
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ titulo: "Voltar ao anterior", mensagem: 'Modelo de Split Recepção volta para "S4".' }));
    expect(chamadas.filter((c) => c.corpo?.acao === "voltar")).toHaveLength(0);
    avisos.confirmar.mockImplementation(async () => true);
    await clicar($("[data-acao-alteracao=voltar]"));
    expect(chamadas.at(-1)!.corpo).toEqual({ acao: "voltar" });
  });

  it("recusa do servidor (mudou depois) vira aviso de erro e não recarrega", async () => {
    respostas["POST /api/equipamentos/alteracoes-campo/a1"] = { status: 409, corpo: { erro: "Modelo mudou depois da alteração em campo (agora: S9). Nada foi trocado: confira o cadastro." } };
    await conferir();
    await clicar($("[data-acao-alteracao=manter]"));
    expect(avisos.toast).toHaveBeenCalledWith("Modelo mudou depois da alteração em campo (agora: S9). Nada foi trocado: confira o cadastro.", "erro");
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it("sugestão: Aplicar e Descartar; série lida da etiqueta tem o próprio selo; cadastro mudou → 'No cadastro agora'", async () => {
    await conferir({
      modo: "SUGERE",
      alteracoes: [
        alt("s1", { aplicada: false, atual: "S4", acoes: ["aplicar", "descartar"] }),
        alt("s2", { campo: "numeroSerie", rotulo: "Nº de série", antes: null, depois: "SER-1", atual: "SER-1", origem: "SERIE" }),
        alt("s3", { atual: "S9" }),
      ],
    });
    expect(txt($("[data-alteracao=s1]"))).toContain("Sugestão");
    expect([...$("[data-alteracao=s1]")!.querySelectorAll("[data-acao-alteracao]")].map((b) => txt(b))).toEqual(["Aplicar", "Descartar"]);
    expect(txt($("[data-alteracao=s1]"))).not.toContain("No cadastro agora");
    expect(txt($("[data-alteracao=s2]"))).toContain("Lido da etiqueta");
    expect(txt($("[data-alteracao=s2] [data-antes]"))).toBe("vazio");
    expect(txt($("[data-alteracao=s3]"))).toContain("No cadastro agora: S9");
    expect(await textoDaDica()).toContain("só sugere");
  });

  it("já conferida (Todas): mostra quem decidiu e não tem botões; sem Editar, nenhuma alteração tem botão", async () => {
    await conferir({ todas: true, alteracoes: [alt("d1", { situacao: "VOLTOU", acoes: [], decididoPor: "Ana Escritório", decididoEm: "2026-12-06T15:00:00.000Z" })] });
    expect(txt($("[data-alteracao=d1]"))).toContain("Voltou ao anterior por Ana Escritório");
    expect($("[data-acao-alteracao]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await conferir({ podeEditar: false, podeConfigurar: false });
    expect($("[data-acao-alteracao]")).toBeNull();
    expect($("[data-mais-acoes]")).toBeNull();
    expect($("a[href='/equipes/app-colaborador']")).toBeNull();
  });

  it("o alto é o cabeçalho padrão: título, total e Filtros; as já conferidas e o equipamento viram etiquetas", async () => {
    await conferir({ alteracoes: [alt("a1"), alt("a2")] });
    expect(txt($("[data-cabecalho-lista] h1"))).toBe("Conferir cadastro");
    expect(txt($("[data-cabecalho-lista] [data-total-lista]"))).toBe("2");
    expect($("[data-etiqueta-filtro]")).toBeNull();
    // um filtro só: fica à vista, sem o botão Mais filtros
    expect($("[data-mais-filtros]")).toBeNull();
    await clicar($("[data-ver-todas]"));
    expect(nav.replace).toHaveBeenLastCalledWith("/equipamentos/conferir?ver=todas", { scroll: false });
    act(() => root.unmount()); caixa.remove();

    nav.qs = "ver=todas&equipamentoId=eq1";
    await conferir({ todas: true, equipamentoId: "eq1" });
    expect($$("[data-etiqueta-filtro]").map(txt)).toEqual(["Equipamento: Split Recepção"]);
    await clicar($("[data-tirar-etiqueta='equipamentoId']"));
    expect(nav.replace).toHaveBeenLastCalledWith("/equipamentos/conferir?ver=todas", { scroll: false });
    expect($<HTMLInputElement>("[data-ver-todas]")!.checked).toBe(true);
    await clicar($("[data-ver-todas]"));
    expect(nav.replace).toHaveBeenLastCalledWith("/equipamentos/conferir?equipamentoId=eq1", { scroll: false });
  });

  it("vazio: 'Nada a conferir'", async () => {
    await conferir({ alteracoes: [] });
    expect(txt($("[data-sem-alteracoes]"))).toContain("Nada a conferir");
  });
});

describe("Equipamentos › Conferir cadastro › Mesmo modelo com tipos diferentes", () => {
  it("a aba troca a URL; o grupo mostra os tipos; 'Usar este tipo em todos' confirma e grava", async () => {
    respostas["POST /api/equipamentos/mesmo-modelo"] = { status: 200, corpo: { alterados: 1 } };
    await conferir();
    await clicar($("[data-aba-conferir=modelos]"));
    expect(nav.replace).toHaveBeenCalledWith("/equipamentos/conferir?aba=modelos", { scroll: false });
    const g = $("[data-grupo-modelo]")!;
    expect(txt(g)).toContain("LG S4-NQ");
    expect(txt(g)).toContain("Split · 2");
    expect(txt(g)).toContain("Cassete · 1");
    await clicar($("[data-usar-tipo=teSplit]"));
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ mensagem: "O outro equipamento de LG S4-NQ passa a Split." }));
    expect(chamadas.at(-1)).toMatchObject({ url: "/api/equipamentos/mesmo-modelo", metodo: "POST", corpo: { chave: "lg|s4-nq", tipoEquipamentoId: "teSplit" } });
    expect(avisos.toast).toHaveBeenCalledWith("1 equipamento passou a Split.");
  });

  it("sem grupos: aviso; sem Editar: sem o botão", async () => {
    await conferir({ aba: "modelos", grupos: [] });
    expect($("[data-sem-grupos]")).not.toBeNull();
    act(() => root.unmount()); caixa.remove();
    await conferir({ aba: "modelos", podeEditar: false });
    expect($("[data-usar-tipo]")).toBeNull();
  });
});

describe("Ficha do equipamento: unidade externa", () => {
  const EXTERNA_VAZIA = { marca: null, modelo: null, numeroSerie: null, local: null };
  async function ficha(p: Record<string, unknown>, role = "ADMIN") {
    const { UnidadeExternaLigacao } = await import("@/components/equipamentos/unidade-externa-ligacao");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const permissoes = { equipamentos: { visualizar: true, editar: true } };
    await montar(createElement(PermissoesProvider, { role, permissoes, children: createElement(UnidadeExternaLigacao, { equipamentoId: "evap", externo: false, interno: true, ligadaA: null, internas: [], externa: EXTERNA_VAZIA, unidadeId: "un1", podeEditar: true, ...p } as any) } as any));
  }

  it("unidade interna sem nada: 'Sem condensadora ligada' e Ligar unidade externa, que escolhe e grava", async () => {
    respostas["GET /api/equipamentos/evap/ligacao"] = { status: 200, corpo: { externo: false, opcoes: [{ id: "cond1", rotulo: "Condensadora LG (Telhado)", ligadaA: null }] } };
    await ficha({});
    expect(txt($("[data-unidade-externa]"))).toContain("Sem condensadora ligada");
    expect($("[data-trocar-externa]")).toBeNull();
    await clicar($("[data-ligar-externa]"));
    expect($("[data-escolher-ligacao]")).not.toBeNull();
    expect(($("[data-confirmar-ligacao]") as HTMLButtonElement).disabled).toBe(true);
    await escolherNaBusca($("[data-escolher-ligacao]")!, "cond1");
    await esperar();
    await clicar($("[data-confirmar-ligacao]"));
    expect(chamadas.at(-1)).toMatchObject({ url: "/api/equipamentos/evap/ligacao", metodo: "PUT", corpo: { ligadaAId: "cond1" } });
    expect(avisos.toast).toHaveBeenCalledWith("Unidade externa ligada.");
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("ligada: Trocar e Desligar (com confirmação); sem condensadora no cliente, oferece cadastrar", async () => {
    respostas["GET /api/equipamentos/evap/ligacao"] = { status: 200, corpo: { externo: false, opcoes: [] } };
    await ficha({ ligadaA: { id: "cond1", rotulo: "Condensadora LG" }, externa: { marca: "LG", modelo: "Ext", numeroSerie: "X1", local: "Telhado" } });
    expect(txt($("[data-ligada-a-ficha]"))).toBe("Condensadora LG");
    expect(txt($("[data-unidade-externa]"))).toContain("Telhado");
    await clicar($("[data-desligar-externa]"));
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ titulo: "Desligar a unidade externa" }));
    expect(chamadas.at(-1)).toMatchObject({ metodo: "PUT", corpo: { ligadaAId: null } });
    await clicar($("[data-trocar-externa]"));
    expect(txt($("[data-escolher-ligacao]"))).toContain("Trocar a unidade externa");
    expect(txt($("[data-sem-opcoes]"))).toContain("Nenhuma condensadora cadastrada neste cliente.");
    expect($("[data-cadastrar-condensadora]")?.getAttribute("href")).toBe("/equipamentos/novo?unidadeId=un1&de=%2Fequipamentos%2Fevap");
  });

  it("sem Equipamentos › Criar, a lista vazia não oferece Cadastrar condensadora", async () => {
    respostas["GET /api/equipamentos/evap/ligacao"] = { status: 200, corpo: { externo: false, opcoes: [] } };
    await ficha({ ligadaA: { id: "cond1", rotulo: "Condensadora LG" } }, "TECNICO");
    await clicar($("[data-trocar-externa]"));
    expect(txt($("[data-sem-opcoes]"))).toContain("Nenhuma condensadora cadastrada neste cliente.");
    expect($("[data-cadastrar-condensadora]")).toBeNull();
  });

  it("condensadora: Evaporadoras ligadas, Ligar evaporadora e Desligar em cada uma", async () => {
    respostas["GET /api/equipamentos/cond1/ligacao"] = { status: 200, corpo: { externo: true, opcoes: [{ id: "e3", rotulo: "Split Sala 3", ligadaA: "Condensadora 2" }] } };
    await ficha({ equipamentoId: "cond1", externo: true, interno: false, internas: [{ id: "e1", rotulo: "Split Sala 1" }, { id: "e2", rotulo: "Split Sala 2" }] });
    expect($("[data-unidade-externa]")).toBeNull();
    expect(txt($("[data-internas-ligadas] h3"))).toBe("Evaporadoras ligadas (2)");
    await clicar($("[data-desligar-evaporadora=e2]"));
    expect(chamadas.at(-1)).toMatchObject({ url: "/api/equipamentos/cond1/ligacao", metodo: "PUT", corpo: { remover: ["e2"] } });
    await clicar($("[data-ligar-evaporadora]"));
    // a opção diz em qual condensadora a evaporadora está hoje
    expect(txt($("[data-escolher-ligacao]"))).toContain("Escolha a evaporadora");
    await escolherNaBusca($("[data-escolher-ligacao]")!, "e3");
    expect(txt($("[data-escolher-ligacao]"))).toContain("Split Sala 3 (hoje ligada a Condensadora 2)");
    await esperar();
    await clicar($("[data-confirmar-ligacao]"));
    expect(chamadas.at(-1)).toMatchObject({ metodo: "PUT", corpo: { adicionar: ["e3"] } });
  });

  it("sem Editar: nenhum botão; equipamento que não é interno nem ligado e sem dados da externa: nada aparece", async () => {
    await ficha({ podeEditar: false, ligadaA: { id: "cond1", rotulo: "Condensadora LG" } });
    expect($("[data-unidade-externa]")).not.toBeNull();
    expect($("[data-trocar-externa], [data-desligar-externa], [data-ligar-externa]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await ficha({ interno: false });
    expect($("[data-unidade-externa]")).toBeNull();
  });
});

describe("Equipes › App do colaborador: O técnico corrige dados do equipamento", () => {
  it("as 3 opções, padrão com conferência; escolher e salvar manda a coluna", async () => {
    const { AppColaboradorClient } = await import("@/components/equipes/app-colaborador-client");
    await montar(createElement(AppColaboradorClient, { inicial: CONFIG_APP_PADRAO }));
    const secao = $("[data-secao-corrigir-equipamento]")!;
    expect(txt(secao)).toContain("O técnico corrige dados do equipamento");
    expect($$("[data-modo-corrigir]").map((b) => [b.getAttribute("data-modo-corrigir"), b.getAttribute("aria-checked")]))
      .toEqual([["CONFERENCIA", "true"], ["SUGERE", "false"], ["NAO", "false"]]);
    await clicar($("[data-modo-corrigir=SUGERE]"));
    expect($("[data-modo-corrigir=SUGERE]")!.getAttribute("aria-checked")).toBe("true");
    await clicar($$("button").find((b) => txt(b).includes("Salvar")) ?? null);
    const put = chamadas.find((c) => c.url === "/api/configuracoes" && c.metodo === "PUT");
    expect(put?.corpo.appCorrigirEquipamento).toBe("SUGERE");
  });
});
