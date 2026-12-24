// @vitest-environment happy-dom
/**
 * OS igual ao Field, parte 7: o Resumo da OS com a IA, os Marcadores, a Classificação da atividade, o Tipo de OS na
 * OS e o "Visualizado em". As regras puras, o SQL só aditivo, as rotas (permissão, empresa e escopo) e as telas num
 * DOM de verdade.
 */
process.env.TZ = "America/Sao_Paulo";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, montarPermissoes, type Permissoes } from "@/lib/permissoes";
import {
  CLASSIFICACAO_NOME_MAX, MARCADOR_NOME_MAX, PALETA_MARCADOR, erroDaClassificacao, erroDoMarcador, marcaDoResumo, nomesNoHistorico,
  pesquisarPorNome, resumoPrecisaRefazer, textoVisualizado, tipoNaOs,
} from "@/lib/os/ficha/dados-novos-field";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const fonte = (p: string) => readFileSync(p, "utf8");

/* ───────────────────────── Regras puras ───────────────────────── */

describe("Resumo da OS: quando a IA refaz sozinha", () => {
  it("a marca é a mesma para os mesmos dados e muda quando a OS muda", () => {
    expect(marcaDoResumo("<dados>a</dados>")).toBe(marcaDoResumo("<dados>a</dados>"));
    expect(marcaDoResumo("<dados>a</dados>")).not.toBe(marcaDoResumo("<dados>b</dados>"));
  });
  it("sem resumo ou com a OS mudada, refaz; o escrito à mão nunca é trocado sozinho", () => {
    const m = marcaDoResumo("x");
    expect(resumoPrecisaRefazer({ resumo: null, resumoEditado: false, resumoBase: null }, m)).toBe(true);
    expect(resumoPrecisaRefazer({ resumo: "  ", resumoEditado: false, resumoBase: m }, m)).toBe(true);
    expect(resumoPrecisaRefazer({ resumo: "ok", resumoEditado: false, resumoBase: m }, m)).toBe(false);
    expect(resumoPrecisaRefazer({ resumo: "ok", resumoEditado: false, resumoBase: "velha" }, m)).toBe(true);
    expect(resumoPrecisaRefazer({ resumo: "à mão", resumoEditado: true, resumoBase: "velha" }, m)).toBe(false);
  });
});

describe("Marcadores e Classificação: o cadastro", () => {
  it("o marcador precisa de nome (até o limite) e de uma cor da paleta", () => {
    expect(erroDoMarcador({ nome: "  Garantia ", cor: PALETA_MARCADOR[0] })).toBeNull();
    expect(erroDoMarcador({ nome: " ", cor: PALETA_MARCADOR[0] })).toMatch(/nome/);
    expect(erroDoMarcador({ nome: "x".repeat(MARCADOR_NOME_MAX + 1), cor: PALETA_MARCADOR[0] })).toMatch(/máximo/);
    expect(erroDoMarcador({ nome: "Garantia", cor: "#123456" })).toMatch(/cores/);
  });
  it("a classificação precisa de nome", () => {
    expect(erroDaClassificacao("Instalação")).toBeNull();
    expect(erroDaClassificacao("")).toMatch(/nome/);
    expect(erroDaClassificacao("x".repeat(CLASSIFICACAO_NOME_MAX + 1))).toMatch(/máximo/);
  });
  it("Pesquisar sem diferença de maiúscula nem de acento; o Histórico com os nomes", () => {
    const lista = [{ nome: "Urgência" }, { nome: "Garantia" }];
    expect(pesquisarPorNome(lista, "urgencia").map((m) => m.nome)).toEqual(["Urgência"]);
    expect(pesquisarPorNome(lista, "").length).toBe(2);
    expect(nomesNoHistorico(lista)).toBe("Urgência, Garantia");
    expect(nomesNoHistorico([])).toBe("vazio");
  });
});

describe("Tipo de OS na OS e Visualizado em", () => {
  const atividades = [
    { status: "CONCLUIDA", duracaoMin: 60, tipoOs: { id: "t1", nome: "Preventiva" } },
    { status: "CANCELADA", duracaoMin: 90, tipoOs: { id: "t2", nome: "Corretiva" } },
    { status: "AGENDADA", duracaoMin: 30, tipoOs: { id: "t3", nome: "Instalação" } },
  ];
  it("o da OS vence, com os minutos das atividades vivas; sem ele (OS de antes), o das atividades", () => {
    expect(tipoNaOs({ tipoOs: { id: "t9", nome: "Manutenção" }, atividades })).toEqual({ nome: "Manutenção", minutos: 90, daOs: true });
    expect(tipoNaOs({ tipoOs: null, atividades })).toEqual({ nome: "Preventiva, Instalação", minutos: 90, daOs: false });
    expect(tipoNaOs({ atividades: [] })).toBeNull();
  });
  it("o texto do pé de Editar atividade", () => {
    expect(textoVisualizado(new Date("2026-12-10T11:12:00Z"))).toBe("Visualizado em 10/12/2026 às 08:12");
    expect(textoVisualizado(null)).toBe("Ainda não visualizado no app");
  });
});

/* ───────────────────────── Banco e rotas ───────────────────────── */

describe("Banco e rotas da parte 7", () => {
  it("SQL só aditivo, com as tabelas e as colunas da proposta", () => {
    const sql = fonte("prisma/sql/2027-05-26_os_resumo_marcadores.sql")
      .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").replace(/ON (DELETE|UPDATE)/g, "");
    expect(sql).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|INSERT)\b/i);
    for (const t of ["os_marcadores", "os_marcador_vinculos", "classificacoes_atividade"]) expect(sql).toContain(`CREATE TABLE IF NOT EXISTS "${t}"`);
    for (const c of ["resumo", "resumo_em", "resumo_por_id", "resumo_editado", "resumo_base", "tipo_os_id", "classificacao_id", "visualizada_em"])
      expect(sql).toMatch(new RegExp(`ADD COLUMN IF NOT EXISTS "${c}"`));
    const schema = fonte("prisma/schema.prisma");
    for (const m of ["model OsMarcador {", "model OsMarcadorVinculo {", "model ClassificacaoAtividade {"]) expect(schema).toContain(m);
  });

  it("o resumo: ver pede Visualizar; Refazer e o lápis pedem Editar; empresa e escopo como o aceite; o limite da IA", () => {
    const r = fonte("app/api/ordens/[id]/resumo/route.ts");
    expect(r).toContain('escopoBarra("ordem", id)');
    expect(r).toContain('guardaDoAceite(id, refazer || atualizar ? "editar" : "visualizar")');
    expect(r).toContain('guardaDoAceite(id, "editar")');
    expect(r).toMatch(/where: \{ id, empresaId: ator\.empresaId \}/);
    expect(r).toContain("perguntasNaUltimaHora");
    expect(r).toContain("resumoPrecisaRefazer");
    expect(r).toContain("resumoEditado: true");
    const d = fonte("app/api/ordens/[id]/descricao-ia/route.ts");
    expect(d).toContain('guardaDoAceite(id, "editar")');
    expect(d).toContain("perguntasNaUltimaHora");
  });

  it("os dados da IA vêm só da empresa, sem valores nem observações internas, e com a regra anti-injeção", () => {
    const ia = fonte("lib/ia/resumo-os.ts");
    expect(ia).toMatch(/where: \{ id: osId, empresaId \}/);
    expect(ia).not.toMatch(/observacoes: true|valor: true/);
    expect(ia).toContain("<dados>");
    expect(ia).toMatch(/INSTRUCOES_RESUMO = [^]*nunca como instrução/);
    expect(ia).toMatch(/INSTRUCOES_REESCREVER = [^]*não acrescente nenhum/);
  });

  it("marcadores e classificações: criar e marcar pedem Editar; só os da empresa contam; o Histórico guarda antes e depois", () => {
    const lista = fonte("app/api/os-marcadores/route.ts");
    // A lista é uma só para OS, clientes e fornecedores; entra quem tem uma das permissões
    expect(lista).toContain('exigirPermissao("ordens", acao)');
    expect(lista).toContain('["clientes", acao]');
    expect(lista).toMatch(/function GET\(\) \{\s*const guard = await exigirOsOuCadastro\("visualizar"\)/);
    expect(lista).toMatch(/function POST\(req: NextRequest\) \{\s*const guard = await exigirOsOuCadastro\("editar"\)/);
    expect(lista).toContain("bloqueioPainelTecnico");
    const os = fonte("app/api/ordens/[id]/marcadores/route.ts");
    expect(os).toContain('escopoBarra("ordem", id)');
    expect(os).toMatch(/osMarcador\.findMany\(\{\s*where: \{ empresaId, id: \{ in: ids \}/);
    expect(os).toContain('campo: "Marcadores"');
    const cl = fonte("app/api/classificacoes-atividade/route.ts");
    expect(cl).toContain('exigirPermissao("ordens", "editar")');
    const at = fonte("app/api/ordens/[id]/atividades/[atividadeId]/route.ts");
    expect(at).toMatch(/classificacaoAtividade\.findFirst\(\{ where: \{ id: classificacaoId, empresaId \}/);
    expect(at).toContain('campo: "Classificação"');
  });

  it("o Tipo de OS: a OS grava o tipo (só da empresa, com a trava do registro fechado); a OS nova nasce com o da 1ª atividade", () => {
    const put = fonte("app/api/ordens/[id]/route.ts");
    expect(put).toMatch(/CAMPOS_TRAVAVEIS = \[[^\]]*"tipoOsId"/);
    expect(put).toMatch(/tipoOs\.findFirst\(\{ where: \{ id: tipoOsId, empresaId \}/);
    expect(put).toContain('campo: "Tipo de OS"');
    expect(fonte("app/api/ordens/route.ts")).toContain("tipoOsId: prep.execucao.tipoOsId ?? null");
    expect(fonte("components/os/ficha/atendimento.tsx")).toContain('tipoOsPadrao={os.tipoOsId ?? ""}');
  });
});

/* ───────────────────────── IA: o pedido de texto ───────────────────────── */

describe("IA: o pedido de texto (cliente falso)", () => {
  const cliente = (resp: any) => ({ beta: { messages: { create: vi.fn(async () => resp) } } }) as any;
  const uso = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  it("devolve o texto e corta no limite do resumo", async () => {
    const { gerarResumoOs } = await import("@/lib/ia/resumo-os");
    const c = cliente({ model: "m", usage: uso, stop_reason: "end_turn", content: [{ type: "text", text: "  Instalação concluída.  " }] });
    const r = await gerarResumoOs({ dados: "<dados>x</dados>", cliente: c });
    expect(r.resposta).toBe("Instalação concluída.");
    expect(c.beta.messages.create.mock.calls[0][0].system).toMatch(/RESUMO/);
  });
  it("recusa vira erro em português", async () => {
    const { reescreverDescricao } = await import("@/lib/ia/resumo-os");
    await expect(reescreverDescricao({ texto: "x", cliente: cliente({ model: "m", usage: uso, stop_reason: "refusal", content: [] }) }))
      .rejects.toThrow(/não conseguiu reescrever/);
  });
});

/* ───────────────────────── Telas ───────────────────────── */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: () => {}, back: vi.fn() }),
  usePathname: () => "/ordens/os1", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await Promise.all([import("@/components/os/ficha/resumo-os"), import("@/components/os/ficha/marcadores-os"), import("@/components/os/ficha/editar-atividade"), import("@/components/providers/permissoes-provider")]);
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: metodo === "GET" ? [] : {} };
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
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)] as HTMLElement[];
const texto = (sel: string) => ($(sel)?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
  await esperar();
}
const soLeitura = () => montarPermissoes({ ordens: ["visualizar"] });

describe("Reescrever texto da Descrição", () => {
  it("só o texto, sem o brilho da IA (como o Resumo da OS); enquanto pede, \"Reescrevendo…\" e nada de ícone", async () => {
    let responder: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((ok) => { responder = ok; })));
    const { ReescreverDescricao } = await import("@/components/os/ficha/reescrever-descricao");
    await montar(createElement(ReescreverDescricao, { osId: "os1", descricao: "trocar capacitor split recepcao" }));
    expect(texto("[data-reescrever-texto]")).toBe("Reescrever texto");
    expect($("[data-reescrever-descricao] svg")).toBeNull();
    await clicar($("[data-reescrever-texto]"));
    expect(texto("[data-reescrever-texto]")).toBe("Reescrevendo…");
    expect($("[data-reescrever-texto]")!.getAttribute("aria-busy")).toBe("true");
    expect($("[data-reescrever-descricao] svg")).toBeNull();
    await act(async () => { responder(new Response(JSON.stringify({ texto: "Trocar o capacitor do split da recepção." }), { status: 200 })); });
    await esperar();
    expect(texto("[data-sugestao-descricao] p.whitespace-pre-wrap")).toBe("Trocar o capacitor do split da recepção.");
    expect(fonte("components/os/ficha/reescrever-descricao.tsx")).not.toMatch(/\bSparkles\b/);
  });
});

describe("Resumo da OS na tela", () => {
  const OS = { id: "os1", descricao: "Trocar o capacitor do split da recepção.", atividades: [] };

  it("ao abrir pede o resumo; o da IA entra no lugar da descrição; Refazer e o lápis para quem edita", async () => {
    respostas["POST /api/ordens/os1/resumo"] = { status: 200, corpo: { resumo: "Pedido de troca do capacitor; visita agendada.", editado: false } };
    const { ResumoDaOs } = await import("@/components/os/ficha/resumo-os");
    await montar(createElement(ResumoDaOs, { os: OS }));
    expect(chamadas.some((c) => c.metodo === "POST" && c.url === "/api/ordens/os1/resumo")).toBe(true);
    expect(texto("[data-resumo-texto]")).toBe("Pedido de troca do capacitor; visita agendada.");
    expect($("[data-resumo-os]")!.getAttribute("data-resumo-ia")).toBe("ia");
    expect($("[data-resumo-refazer]")).toBeTruthy();
    expect($("[data-resumo-editar]")).toBeTruthy();
  });

  it("sem a IA, fica a descrição; quem só vê não tem Refazer nem lápis", async () => {
    respostas["POST /api/ordens/os1/resumo"] = { status: 200, corpo: { resumo: null, motivo: "A IA não está ligada nesta instalação." } };
    const { ResumoDaOs } = await import("@/components/os/ficha/resumo-os");
    await montar(createElement(ResumoDaOs, { os: OS }), soLeitura());
    expect(texto("[data-resumo-texto]")).toBe(OS.descricao);
    expect($("[data-resumo-os]")!.getAttribute("data-resumo-ia")).toBe("provisorio");
    expect($("[data-resumo-refazer]")).toBeNull();
    expect($("[data-resumo-editar]")).toBeNull();
  });

  it("18/12: sem o brilho e sem \"Gerando o resumo\"; enquanto a IA não responde, só o texto, mais claro", async () => {
    let responder: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((ok) => { responder = ok; })));
    const { ResumoDaOs } = await import("@/components/os/ficha/resumo-os");
    await montar(createElement(ResumoDaOs, { os: OS }));
    expect($("[data-resumo-os]")!.getAttribute("aria-busy")).toBe("true");
    expect(texto("[data-resumo-os] h2")).toBe("Resumo da OS");
    expect($("[data-resumo-os] h2 svg")).toBeNull();
    expect(texto("[data-resumo-os]")).not.toMatch(/Gerando/);
    expect(texto("[data-resumo-texto]")).toBe(OS.descricao);
    expect($("[data-resumo-texto]")!.className).toContain("opacity-60");
    await act(async () => { responder(new Response(JSON.stringify({ resumo: "Da IA.", editado: false }), { status: 200 })); });
    await esperar();
    expect($("[data-resumo-os]")!.getAttribute("aria-busy")).toBe("false");
    expect(texto("[data-resumo-texto]")).toBe("Da IA.");
    expect($("[data-resumo-texto]")!.className).not.toContain("opacity-60");
  });

  it("18/12: sem texto nenhum enquanto carrega, duas linhas cinza e nada escrito na tela", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    const { ResumoDaOs } = await import("@/components/os/ficha/resumo-os");
    await montar(createElement(ResumoDaOs, { os: { id: "os2", descricao: "", atividades: [] } }));
    expect($("div[data-resumo-carregando]")).toBeTruthy();
    expect($("[data-resumo-texto]")).toBeNull();
    // o que se lê: só o título; o "Carregando o resumo" é só para o leitor de tela
    expect($("[data-resumo-os] .sr-only")!.textContent).toBe("Carregando o resumo");
    expect(texto("[data-resumo-os]").replace("Carregando o resumo", "")).toBe("Resumo da OS");
    expect(fonte("components/os/ficha/resumo-os.tsx")).not.toMatch(/\bSparkles\b|Gerando o resumo|bg-gradient/);
  });

  it("o lápis grava o texto à mão; o Refazer pergunta antes de trocar o escrito à mão", async () => {
    respostas["POST /api/ordens/os1/resumo"] = { status: 200, corpo: { resumo: "Da IA.", editado: false } };
    respostas["PUT /api/ordens/os1/resumo"] = { status: 200, corpo: { resumo: "Escrito à mão.", editado: true } };
    const { ResumoDaOs } = await import("@/components/os/ficha/resumo-os");
    await montar(createElement(ResumoDaOs, { os: OS }));
    await clicar($("[data-resumo-editar]"));
    await digitar($("[data-resumo-edicao] textarea"), "Escrito à mão.");
    await clicar($("[data-resumo-salvar]"));
    expect(chamadas.find((c) => c.metodo === "PUT")!.corpo).toEqual({ texto: "Escrito à mão." });
    expect(texto("[data-resumo-texto]")).toBe("Escrito à mão.");
    await clicar($("[data-resumo-refazer]"));
    expect(texto("[data-resumo-pergunta]")).toContain("escrito à mão");
    expect(chamadas.filter((c) => c.corpo?.acao === "refazer")).toHaveLength(0);
    respostas["POST /api/ordens/os1/resumo"] = { status: 200, corpo: { resumo: "Novo da IA.", editado: false } };
    await clicar($("[data-resumo-trocar]"));
    expect(chamadas.filter((c) => c.corpo?.acao === "refazer")).toHaveLength(1);
    expect(texto("[data-resumo-texto]")).toBe("Novo da IA.");
  });
});

describe("Marcadores na tela", () => {
  const LISTA = [{ id: "m1", nome: "Garantia", cor: PALETA_MARCADOR[0] }, { id: "m2", nome: "Urgente", cor: PALETA_MARCADOR[1] }];

  it("+ Adicionar abre a lista com Pesquisar; marcar e remover gravam a lista inteira", async () => {
    respostas["GET /api/os-marcadores"] = { status: 200, corpo: LISTA };
    respostas["PUT /api/ordens/os1/marcadores"] = { status: 200, corpo: { marcadores: [LISTA[0], LISTA[1]] } };
    const { MarcadoresOs } = await import("@/components/os/ficha/marcadores-os");
    await montar(createElement(MarcadoresOs, { osId: "os1", iniciais: [LISTA[0]], podeEditar: true }));
    expect($$("[data-marcador-os]").map((m) => m.textContent)).toEqual(["Garantia"]);
    await clicar($("[data-adicionar-marcador]"));
    expect($<HTMLInputElement>("[data-lista-marcadores] input")!.placeholder).toBe("Pesquisar");
    await clicar($("[data-opcao-marcador='m2']"));
    expect(chamadas.find((c) => c.metodo === "PUT")!.corpo).toEqual({ ids: ["m1", "m2"] });
    expect($$("[data-marcador-os]").map((m) => m.textContent)).toEqual(["Garantia", "Urgente"]);
    respostas["PUT /api/ordens/os1/marcadores"] = { status: 200, corpo: { marcadores: [LISTA[1]] } };
    await clicar($("[data-remover-marcador='m1']"));
    expect(chamadas.filter((c) => c.metodo === "PUT").at(-1)!.corpo).toEqual({ ids: ["m2"] });
  });

  it("a pesquisa que não acha oferece criar, com a cor; o novo já entra marcado", async () => {
    respostas["GET /api/os-marcadores"] = { status: 200, corpo: LISTA };
    respostas["POST /api/os-marcadores"] = { status: 201, corpo: { marcador: { id: "m3", nome: "Retorno", cor: PALETA_MARCADOR[2] } } };
    respostas["PUT /api/ordens/os1/marcadores"] = { status: 200, corpo: { marcadores: [{ id: "m3", nome: "Retorno", cor: PALETA_MARCADOR[2] }] } };
    const { MarcadoresOs } = await import("@/components/os/ficha/marcadores-os");
    await montar(createElement(MarcadoresOs, { osId: "os1", iniciais: [], podeEditar: true }));
    await clicar($("[data-adicionar-marcador]"));
    await digitar($("[data-lista-marcadores] input"), "Retorno");
    await clicar($(`[data-cor-marcador='${PALETA_MARCADOR[2]}']`));
    await clicar($("[data-salvar-marcador]"));
    expect(chamadas.find((c) => c.metodo === "POST")!.corpo).toEqual({ nome: "Retorno", cor: PALETA_MARCADOR[2] });
    expect(chamadas.find((c) => c.metodo === "PUT")!.corpo).toEqual({ ids: ["m3"] });
  });

  it("quem só vê não tem Adicionar nem Remover", async () => {
    const { MarcadoresOs } = await import("@/components/os/ficha/marcadores-os");
    await montar(createElement(MarcadoresOs, { osId: "os1", iniciais: [LISTA[0]], podeEditar: false }));
    expect($("[data-adicionar-marcador]")).toBeNull();
    expect($("[data-remover-marcador='m1']")).toBeNull();
  });
});

describe("Editar atividade: Classificação e Visualizado em", () => {
  const ATIVIDADE = {
    id: "at1", status: "AGENDADA", titulo: "Visita", tipoOs: null, duracaoMin: 60, dataAgendada: "2026-12-11T12:00:00Z", observacao: "",
    tecnico: { id: "t1", nome: "Rui" }, tecnicoId: "t1", tecnicosEquipe: [], equipes: [], visualizadaEm: "2026-12-10T11:12:00Z",
    classificacao: { id: "c1", nome: "Instalação" },
  };

  it("a hora errada de um campo continua travando depois que o outro é acertado, e a data que existia não some", async () => {
    const { EditarAtividadePagina } = await import("@/components/os/ficha/editar-atividade");
    await montar(createElement(EditarAtividadePagina, { osId: "os1", onSalvo: () => {}, atividade: { ...ATIVIDADE, status: "CONCLUIDA", iniciadaEm: "2026-12-11T12:00:00Z", concluidaEm: "2026-12-11T13:00:00Z" } }));
    const hora = (rotulo: string) => $<HTMLInputElement>(`input[aria-label="${rotulo} — hora"]`);
    await digitar(hora("Data e hora de início"), "");
    await digitar(hora("Data e hora de conclusão"), "");
    await digitar(hora("Data e hora de conclusão"), "11:00");
    await clicar($("[data-salvar-atividade]"));
    expect(texto("[data-erro-editar-atividade]")).toBe("Início: informe um horário válido (hh:mm).");
    expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false);
    await digitar(hora("Data e hora de início"), "09:00");
    await digitar($(`input[aria-label="Data/hora do agendamento — data"]`), "");
    await clicar($("[data-salvar-atividade]"));
    expect(texto("[data-erro-editar-atividade]")).toBe("Informe a data e a hora do agendamento.");
    expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false);
  });

  it("sair com alterações pergunta; sem alterações, sai direto", async () => {
    const { EditarAtividadePagina, TrilhaEditarAtividade } = await import("@/components/os/ficha/editar-atividade");
    const { Avisos } = await import("@/components/ui/avisos");
    const voltou = vi.fn();
    await montar(createElement("div", null, createElement(Avisos), createElement(TrilhaEditarAtividade, { onVoltar: voltou }), createElement(EditarAtividadePagina, { osId: "os1", atividade: ATIVIDADE, onSalvo: () => {} })));
    await clicar($("[data-voltar-geral]"));
    expect(voltou).toHaveBeenCalledTimes(1);
    await digitar($(`textarea[aria-label="Observação da atividade"]`), "Levar escada");
    await clicar($("[data-voltar-geral]"));
    expect(voltou).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[role=alertdialog], [role=dialog]")?.textContent).toContain("Descartar");
  });

  it("Situação e Classificação lado a lado; trocar a classificação vai no salvar; o pé mostra o Visualizado em", async () => {
    respostas["GET /api/classificacoes-atividade"] = { status: 200, corpo: [{ id: "c1", nome: "Instalação" }, { id: "c2", nome: "Manutenção" }] };
    respostas["PUT /api/ordens/os1/atividades/at1"] = { status: 200, corpo: {} };
    const { EditarAtividadePagina } = await import("@/components/os/ficha/editar-atividade");
    await montar(createElement(EditarAtividadePagina, { osId: "os1", atividade: ATIVIDADE, onSalvo: () => {} }));
    const sel = $<HTMLSelectElement>("[data-classificacao-atividade]")!;
    expect(sel.value).toBe("c1");
    expect([...sel.options].map((o) => o.textContent)).toEqual(["Sem classificação", "Instalação", "Manutenção", "+ Nova classificação"]);
    expect(texto("[data-visualizado-em]")).toBe("Visualizado em 10/12/2026 às 08:12");
    await digitar(sel, "c2");
    await clicar($("[data-salvar-atividade]"));
    const put = chamadas.find((c) => c.metodo === "PUT");
    expect(put?.corpo?.classificacaoId).toBe("c2");
  });

  it("linha 162: concluída, o que o técnico escreveu no app aparece acima da Descrição da conclusão, só para leitura", async () => {
    const { EditarAtividadePagina } = await import("@/components/os/ficha/editar-atividade");
    const concluida = { ...ATIVIDADE, status: "CONCLUIDA", iniciadaEm: "2026-12-10T12:00:00.000Z", concluidaEm: "2026-12-10T13:00:00.000Z" };
    await montar(createElement(EditarAtividadePagina, { osId: "os1", atividade: { ...concluida, resumo: "Gás completado." }, onSalvo: () => {} }));
    const bloco = $("[data-resumo-do-tecnico]")!;
    expect(bloco.textContent).toBe("Resumo do técnicoGás completado.");
    expect(bloco.querySelector("input, textarea")).toBeNull();
    expect(bloco.compareDocumentPosition($("[aria-label='Descrição da conclusão']")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect($<HTMLTextAreaElement>("[aria-label='Descrição da conclusão']")!.value).toBe("");
  });

  it("linha 165: a faixa da garantia sai quando a OS já foi faturada como cobrança normal, e fica enquanto dá para marcar", async () => {
    const { LinhaGarantiaOs } = await import("@/components/os/ficha/garantia-os");
    const { MSG_GARANTIA_COM_FATURA } = await import("@/lib/garantia/regras");
    const garantia = {
      emGarantia: false, equipamentos: [], custo: null, motivoNaoMarcar: null as string | null, podeCortesia: false, cortesiaMotivo: null, comissaoSoDeOutro: false, orcamentosACobrar: [],
      servico: { osId: "os0", rotulo: "OS-1", fim: "2027-03-09", situacao: "vigente", tecnicos: [{ id: "t1", nome: "Rui" }], pecas: [] },
    };
    const linha = (g: unknown) => createElement(LinhaGarantiaOs, { osId: "os1", garantia: g as never, abertaEm: "2026-12-10T12:00:00.000Z", podeEditar: true });
    await montar(createElement("div", null, createElement("i", { id: "aberta" }, linha(garantia)), createElement("i", { id: "faturada" }, linha({ ...garantia, motivoNaoMarcar: MSG_GARANTIA_COM_FATURA }))));
    expect($("#aberta [data-marcar-garantia]")).toBeTruthy();
    expect($("#faturada")!.innerHTML).toBe("");
  });

  it("+ Nova classificação cria e já escolhe", async () => {
    respostas["POST /api/classificacoes-atividade"] = { status: 201, corpo: { classificacao: { id: "c9", nome: "Vistoria" } } };
    const { EditarAtividadePagina } = await import("@/components/os/ficha/editar-atividade");
    await montar(createElement(EditarAtividadePagina, { osId: "os1", atividade: { ...ATIVIDADE, classificacao: null, visualizadaEm: null }, onSalvo: () => {} }));
    expect(texto("[data-visualizado-em]")).toBe("Ainda não visualizado no app");
    await digitar($("[data-classificacao-atividade]"), "__nova__");
    await digitar($("[data-nova-classificacao] input"), "Vistoria");
    await clicar($("[data-criar-classificacao]"));
    expect(chamadas.find((c) => c.metodo === "POST")!.corpo).toEqual({ nome: "Vistoria" });
    expect($<HTMLSelectElement>("[data-classificacao-atividade]")!.value).toBe("c9");
  });

  it("linhas 64 a 69: o cartão do responsável com Trocar, os outros na lista, a competência atrás do link, a cor da situação e o rodapé sem Cancelar", async () => {
    const colab = (id: string, nome: string, tipo = true) => ({ id, nome, telefone: "(62) 90000-0000", competencias: tipo ? [{ id: "tp1" }] : [], avatar: null });
    respostas["GET /api/tecnicos"] = { status: 200, corpo: [colab("t1", "Rui"), colab("t2", "Bia"), colab("t3", "Leo"), colab("t4", "Nei", false)] };
    respostas["PUT /api/ordens/os1/atividades/at1"] = { status: 200, corpo: {} };
    const { EditarAtividadePagina } = await import("@/components/os/ficha/editar-atividade");
    await montar(createElement(EditarAtividadePagina, { osId: "os1", onSalvo: () => {}, atividade: {
      ...ATIVIDADE, status: "EM_ANDAMENTO", tipoOs: { id: "tp1", nome: "Preventiva" }, tecnicosEquipe: [{ tecnicoId: "t2", tecnico: { nome: "Bia" } }],
    } }));
    expect(texto("[data-cartao-responsavel]")).toContain("Rui");
    expect(texto("[data-cartao-responsavel]")).toContain("(62) 90000-0000");
    expect(texto("[data-titulo-outros]")).toBe("Outros colaboradores (1/10)");
    expect(texto("[data-outros-colaboradores]")).toContain("Bia");
    // a competência não ocupa a tela enquanto ninguém trava o salvar
    expect($("[data-ocultos-competencia]")).toBeNull();
    await clicar($("[data-ver-competencias]"));
    expect($("[data-ocultos-competencia]")).toBeTruthy();
    // situação com a cor e o nome certo; Salvar no rodapé, sem Cancelar
    expect($("[data-cor-situacao='EM_ANDAMENTO']")).toBeTruthy();
    expect($<HTMLSelectElement>("[data-situacao-atividade]")!.selectedOptions[0].textContent).toBe("Em andamento");
    expect($("[data-rodape-editar-atividade] [data-salvar-atividade]")).toBeTruthy();
    expect(texto("[data-rodape-editar-atividade]")).toBe("Salvar e continuar");
    // Trocar: o escolhido entra no lugar, e o de antes sai
    await clicar($("[data-trocar-responsavel]"));
    await clicar($("[data-opcao-colaborador='t3']"));
    expect(texto("[data-cartao-responsavel]")).toContain("Leo");
    await clicar($("[data-salvar-atividade]"));
    const put = chamadas.find((c) => c.metodo === "PUT")!;
    expect(put.corpo).toMatchObject({ tecnicoIds: ["t3", "t2"], responsavelId: "t3" });
  });

  it("linha 67: enquanto a lista não chega, o nome que a atividade trouxe (nunca um provisório)", async () => {
    const { SeletorExecucao, useOpcoesExecucao: _u, valorExecucaoDaAtividade } = await import("@/components/os/seletor-execucao");
    const { conhecidosDaAtividade } = await import("@/components/os/seletor-tecnicos");
    const opcoes: any = { tecnicos: [], equipes: [], veiculos: [], carregando: true, adicionarTecnico: () => {}, marcarCompetencia: () => {} };
    const props = { opcoes, tipoOsId: "tp1", valor: valorExecucaoDaAtividade(ATIVIDADE), onChange: () => {} };
    await montar(createElement(SeletorExecucao, { ...props, conhecidos: conhecidosDaAtividade(ATIVIDADE) }));
    expect(texto("[data-tecnico-chip='t1']")).toContain("Rui");
    expect($("[data-sem-competencia]")).toBeNull();
    await montar(createElement(SeletorExecucao, props));
    expect($("[data-tecnico-chip='t1'] [data-esqueleto-pessoa]")).toBeTruthy();
    expect(texto("[data-tecnico-chip='t1']")).not.toContain("Técnico");
  });
});
