// @vitest-environment happy-dom
/**
 * OS igual ao Field, parte 5:
 *  - Comentários: a "Comunicação externa" (com o cliente) — "Comentar para", até 10 anexos de 2 MB, o cliente vê no
 *    portal e recebe por e-mail; tabela própria (nada lê os_comentarios e vaza para o cliente);
 *  - Histórico: "Ordem de serviço n" (a OS ou uma atividade), os registros por dia, "Antes" e "Depois" nas
 *    alterações e para quem foi nos envios.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  ANEXOS_MAX_COMENTARIO, PARA_TODOS, TAMANHO_MAX_ANEXO_COMENTARIO, destinatariosDoCliente, destinatariosEscolhidos,
  enderecoAnexoComentario, enderecoAnexoComentarioNoPortal, erroDoComentario, linhaDosAnexos, textoTamanho,
} from "@/lib/os/ficha/comentarios-externos";
import {
  ALVO_OS, atividadesComRegistro, diaNoHistorico, filtrarPorAlvo, lerAlteracoes, mudancasDeQuemExecuta, mudancasEntre, porDia, tituloDoDia,
} from "@/lib/os/ficha/historico-field";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const RAIZ = path.resolve(__dirname, "../..");
const fonte = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/ordens/os1", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", () => ({ toast: avisos.toast, confirmar: avisos.confirmar }));

let root: Root | null = null;
let caixa: HTMLDivElement;
const $ = (sel: string) => caixa.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/[\s ]+/g, " ").trim();
async function montar(el: any) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el); });
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
beforeAll(async () => {
  await import("@/components/os/ficha/comunicacao-externa");
  await import("@/components/os/ficha/historico-os");
}, 120_000);
beforeEach(() => { avisos.toast.mockClear(); });
afterEach(() => { act(() => root?.unmount()); root = null; caixa?.remove(); vi.unstubAllGlobals(); });

/* ───────────────────────── Comunicação externa: a regra ───────────────────────── */

describe("Comunicação externa: para quem vai e o que impede o envio", () => {
  const cliente = { nome: "Cliente Exemplo", email: "contato@cliente.exemplo" };
  const contatos = [
    { id: "c1", nome: "Ana", email: "ana@cliente.exemplo" },
    { id: "c2", nome: "Bruno", email: "bruno@cliente.exemplo", principal: true },
    { id: "c3", nome: "Inativo", email: "velho@cliente.exemplo", ativo: false },
    { id: "c4", nome: "Sem e-mail", email: null },
    { id: "c5", nome: "Repetido", email: "CONTATO@cliente.exemplo" },
  ];

  it("o contato que abriu a OS primeiro, depois o cadastro e os contatos (o principal antes), sem repetir", () => {
    const lista = destinatariosDoCliente({ cliente, contatos, contatoOrigemId: "c1" });
    expect(lista.map((o) => o.email)).toEqual(["ana@cliente.exemplo", "contato@cliente.exemplo", "bruno@cliente.exemplo"]);
    expect(lista[0].rotulo).toBe("Ana (ana@cliente.exemplo)");
    expect(destinatariosDoCliente({ cliente: { nome: "X" }, contatos: [] })).toEqual([]);
  });

  it("quem saiu não entra, nem quando foi quem abriu a OS; o e-mail igual ao do cadastro segue pelo cadastro", () => {
    const comSaida = [
      { id: "c1", nome: "Ana", email: "ana@cliente.exemplo", saiu: true },
      { id: "c2", nome: "Bruno", email: "bruno@cliente.exemplo", principal: true, saiu: false },
      { id: "c5", nome: "Repetido", email: "CONTATO@cliente.exemplo", saiu: true },
    ];
    const opcoes = destinatariosDoCliente({ cliente, contatos: comSaida, contatoOrigemId: "c1" });
    expect(opcoes.map((o) => o.email)).toEqual(["contato@cliente.exemplo", "bruno@cliente.exemplo"]);
    expect(destinatariosEscolhidos(opcoes, "ana@cliente.exemplo")).toEqual([]);
  });

  it("\"Comentar para\": todos, um da lista ou ninguém de fora dela", () => {
    const opcoes = destinatariosDoCliente({ cliente, contatos });
    expect(destinatariosEscolhidos(opcoes, PARA_TODOS)).toHaveLength(3);
    expect(destinatariosEscolhidos(opcoes, "BRUNO@cliente.exemplo")).toEqual(["bruno@cliente.exemplo"]);
    expect(destinatariosEscolhidos(opcoes, "estranho@fora.exemplo")).toEqual([]);
  });

  it("até 10 anexos de 2 MB; texto ou anexo obrigatório", () => {
    expect(ANEXOS_MAX_COMENTARIO).toBe(10);
    expect(TAMANHO_MAX_ANEXO_COMENTARIO).toBe(2 * 1024 * 1024);
    expect(erroDoComentario("  ", [])).toBe("Escreva o comentário ou adicione um anexo.");
    expect(erroDoComentario("", [{ tamanho: 10 }])).toBeNull();
    expect(erroDoComentario("ok", Array.from({ length: 11 }, () => ({ tamanho: 1 })))).toBe("Até 10 anexos por comentário.");
    expect(erroDoComentario("ok", [{ tamanho: TAMANHO_MAX_ANEXO_COMENTARIO + 1 }])).toBe("Cada anexo pode ter até 2 MB.");
    expect(textoTamanho(1500)).toBe("1 KB");
    expect(textoTamanho(1.4 * 1024 * 1024)).toBe("1,4 MB");
    expect(linhaDosAnexos(["a.jpg", "b.pdf"])).toBe("Anexos: a.jpg, b.pdf");
    expect(enderecoAnexoComentario("os1", "a1")).toBe("/api/ordens/os1/comentarios-externos/anexos/a1");
    expect(enderecoAnexoComentarioNoPortal("os1", "a1")).toBe("/api/portal/chamados/os1/comentarios/anexos/a1");
  });
});

/* ───────────────────────── Comunicação externa: a tela ───────────────────────── */

const COMENTARIOS = [
  { id: "k1", autor: "Marina", meu: true, texto: "Peça chega amanhã.", criadoEm: "2026-12-09T13:00:00.000Z", destinatarios: ["ana@cliente.exemplo"], anexos: [{ id: "a1", nome: "orcamento.pdf", tipo: "application/pdf", tamanho: 2048 }] },
];
const DESTINATARIOS = [{ email: "ana@cliente.exemplo", rotulo: "Ana (ana@cliente.exemplo)" }];

describe("Comunicação externa: a conversa com o cliente", () => {
  it("lista os comentários com os anexos e para quem foi; \"Comentar para\", anexo e Responder", async () => {
    const { ComunicacaoExterna } = await import("@/components/os/ficha/comunicacao-externa");
    await montar(createElement(ComunicacaoExterna, { osId: "os1", podeResponder: true, inicial: { comentarios: COMENTARIOS, destinatarios: DESTINATARIOS } }));
    expect(txt($('[data-comentario-externo="k1"]'))).toContain("Peça chega amanhã.");
    expect($("[data-anexo-comentario]")!.getAttribute("href")).toBe("/api/ordens/os1/comentarios-externos/anexos/a1");
    expect(txt($("[data-destinatarios-comentario]"))).toBe("Enviado para ana@cliente.exemplo");
    expect(($("[data-texto-comentario-externo]") as HTMLTextAreaElement).placeholder).toBe("Digite aqui");
    expect([...($("[data-comentar-para]") as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(["Cliente (todos os contatos)", "Ana (ana@cliente.exemplo)"]);
    expect(txt($("[data-adicionar-anexo-comentario]"))).toBe("Adicionar anexo (até 10, 2 MB)");
    expect(($("[data-adicionar-anexo-comentario]") as HTMLButtonElement).disabled).toBe(false);
    expect(($("[data-responder-comentario-externo]") as HTMLButtonElement).disabled).toBe(true);
  });

  it("Responder manda o texto e o \"para\" e põe o comentário na lista", async () => {
    const corpos: FormData[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit = {}) => {
      corpos.push(init.body as FormData);
      return new Response(JSON.stringify({ comentario: { ...COMENTARIOS[0], id: "k2", texto: "Combinado.", anexos: [] }, email: { enviado: true } }), { status: 201 });
    }));
    const { ComunicacaoExterna } = await import("@/components/os/ficha/comunicacao-externa");
    await montar(createElement(ComunicacaoExterna, { osId: "os1", podeResponder: true, inicial: { comentarios: COMENTARIOS, destinatarios: DESTINATARIOS } }));
    const area = $("[data-texto-comentario-externo]") as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, "Combinado.");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { $("[data-responder-comentario-externo]")!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(corpos[0].get("texto")).toBe("Combinado.");
    expect(corpos[0].get("para")).toBe(PARA_TODOS);
    expect($$("[data-comentario-externo]")).toHaveLength(2);
    expect(avisos.toast).toHaveBeenCalledWith("Comentário enviado ao cliente.");
  });

  it("sem editar a OS, só lê", async () => {
    const { ComunicacaoExterna } = await import("@/components/os/ficha/comunicacao-externa");
    await montar(createElement(ComunicacaoExterna, { osId: "os1", podeResponder: false, inicial: { comentarios: [], destinatarios: [] } }));
    expect($("[data-escrever-comentario-externo]")).toBeNull();
    expect($("[data-comentarios-externos-vazio]")).not.toBeNull();
  });
});

/* ───────────────────────── Comunicação externa: servidor, portal e banco ───────────────────────── */

describe("Comunicação externa: permissões, empresa, portal e e-mail", () => {
  const rota = fonte("app/api/ordens/[id]/comentarios-externos/route.ts");
  it("a rota confere permissão, painel do técnico, escopo e empresa; valida cada arquivo", () => {
    expect(rota).toMatch(/exigirPermissao\("ordens", "visualizar"\)/);
    expect(rota).toMatch(/exigirPermissao\("ordens", "editar"\)/);
    expect(rota).toContain("bloqueioPainelTecnico");
    expect(rota).toContain("escopoBarra");
    expect(rota).toContain("empresaId");
    expect(rota).toContain("validarArquivoUpload");
    expect(rota).toContain("Comentário externo");
  });

  it("o portal mostra os comentários do chamado e baixa os anexos só do cliente dono", () => {
    expect(fonte("app/(portal)/portal/(protegido)/chamados/[id]/page.tsx")).toContain("data-comentarios-chamado");
    const anexo = fonte("app/api/portal/chamados/[id]/comentarios/anexos/[anexoId]/route.ts");
    expect(anexo).toContain("clienteId");
    expect(anexo).toContain("empresaId");
  });

  it("o e-mail \"Mensagem sobre a OS\" existe com o link do portal", () => {
    const t = fonte("lib/email-templates.ts");
    expect(t).toContain("OS_COMENTARIO");
    expect(t).toContain("mensagem_comentario");
  });

  it("SQL só aditivo: tabelas novas e a coluna alteracoes", () => {
    const sql = fonte("prisma/sql/2027-05-25_os_comentarios_historico.sql")
      .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").replace(/ON (DELETE|UPDATE)/g, "");
    expect(sql).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE)\b/i);
    expect(sql).toContain("os_comentarios_externos");
    expect(sql).toContain("os_comentario_anexos");
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS\s+"?alteracoes"?/);
  });
});

/* ───────────────────────── Histórico: a regra ───────────────────────── */

describe("Histórico igual ao Field: a regra", () => {
  it("lê as alterações gravadas e tolera o que não for do formato", () => {
    expect(lerAlteracoes(null)).toEqual({ mudancas: [], destinatarios: [], atividadeId: null });
    expect(lerAlteracoes({ mudancas: [{ campo: "Status", antes: "Aberta", depois: null }, { x: 1 }], destinatarios: ["a@b.c", ""], atividadeId: "at1" }))
      .toEqual({ mudancas: [{ campo: "Status", antes: "Aberta", depois: "vazio" }], destinatarios: ["a@b.c"], atividadeId: "at1" });
  });

  it("só os campos que mudaram, com o rótulo da tela", () => {
    const m = mudancasEntre({ prioridade: "MEDIA", descricao: "a", observacoes: null } as Record<string, unknown>, { prioridade: "ALTA", descricao: "a", observacoes: "" },
      { prioridade: "Prioridade", descricao: "Descrição", observacoes: "Observações" });
    expect(m).toEqual([{ campo: "Prioridade", antes: "MEDIA", depois: "ALTA" }]);
    expect(diaNoHistorico(new Date(Date.UTC(2026, 11, 25)))).toBe("25/12/2026");
    expect(diaNoHistorico(null)).toBe("vazio");
  });

  it("por dia em Brasília, o mais novo em cima", () => {
    const r = [
      { id: "1", acao: "a", criadoEm: "2026-12-09T12:00:00.000Z" },
      { id: "2", acao: "b", criadoEm: "2026-12-10T02:30:00.000Z" }, // 23h30 do dia 9 em Brasília
      { id: "3", acao: "c", criadoEm: "2026-12-10T15:00:00.000Z" },
    ];
    const dias = porDia(r);
    expect(dias.map((d) => d.dia)).toEqual(["2026-12-10", "2026-12-09"]);
    expect(dias[1].registros.map((x) => x.id)).toEqual(["2", "1"]);
    expect(tituloDoDia("2026-12-10")).toBe("Quinta-feira, 10/12/2026");
  });

  it("\"Ordem de serviço n\": a OS inteira ou só uma atividade", () => {
    const r = [
      { id: "1", acao: "a", criadoEm: "2026-12-09T12:00:00Z", alteracoes: { atividadeId: "at1" } },
      { id: "2", acao: "b", criadoEm: "2026-12-09T13:00:00Z" },
    ];
    expect(filtrarPorAlvo(r, ALVO_OS)).toHaveLength(2);
    expect(filtrarPorAlvo(r, "at1").map((x) => x.id)).toEqual(["1"]);
    expect(atividadesComRegistro(r, [{ id: "at1", titulo: "Preventiva" }, { id: "at2", titulo: "Corretiva" }])).toEqual([{ id: "at1", titulo: "Preventiva" }]);
  });
});

/* ───────────────────────── Histórico: a tela ───────────────────────── */

const HIST = [
  { id: "h3", acao: "Relatório enviado", detalhes: "\"Preventiva\" por e-mail", criadoEm: "2026-12-10T15:00:00.000Z", usuario: { nome: "Marina" }, alteracoes: { atividadeId: "at1", destinatarios: ["Ana (ana@cliente.exemplo)"] } },
  { id: "h2", acao: "OS editada", detalhes: "Prioridade", criadoEm: "2026-12-10T14:00:00.000Z", usuario: { nome: "Marina" }, alteracoes: { mudancas: [{ campo: "Prioridade", antes: "Média", depois: "Alta" }] } },
  { id: "h1", acao: "OS criada", detalhes: null, criadoEm: "2026-12-09T12:00:00.000Z", usuario: null },
];

describe("Histórico: quem executa a visita", () => {
  const p = (id: string, nome: string) => ({ id, nome });
  const visita = (resp: string | null, outros: string[], equipe: string | null = null) => ({
    tecnico: resp ? p(resp, resp) : null, tecnicosEquipe: outros.map((o) => ({ tecnico: p(o, o) })), equipe: equipe ? p(equipe, equipe) : null, equipes: equipe ? [{ equipe: p(equipe, equipe) }] : [],
  });
  it("mostra quem saiu e quem entrou; o responsável não repete nos outros e a ordem não conta como mudança", () => {
    expect(mudancasDeQuemExecuta(visita("Ana", ["Ana", "Rui", "Bia"]), visita("Ana", ["Bia", "Ana", "Rui"]))).toEqual([]);
    expect(mudancasDeQuemExecuta(visita("Ana", ["Ana"], "Instalação"), visita("Rui", ["Rui", "Bia"]))).toEqual([
      { campo: "Responsável", antes: "Ana", depois: "Rui" }, { campo: "Outros colaboradores", antes: "vazio", depois: "Bia" }, { campo: "Equipe", antes: "Instalação", depois: "vazio" },
    ]);
  });
});

describe("Histórico igual ao Field: a tela", () => {
  it("por padrão, por dia: quem, a ação, a hora, o antes e o depois, para quem foi", async () => {
    const { HistoricoOs } = await import("@/components/os/ficha/historico-os");
    await montar(createElement(HistoricoOs, { historico: HIST, numero: "OS-7", atividades: [{ id: "at1", titulo: "Preventiva" }, { id: "at2", titulo: "Corretiva" }] }));
    expect($("[data-historico]")!.getAttribute("data-historico")).toBe("registro");
    expect($$("[data-historico-dia]").map((d) => d.getAttribute("data-historico-dia"))).toEqual(["2026-12-10", "2026-12-09"]);
    expect(txt($("[data-historico-dia] h3"))).toBe("Quinta-feira, 10/12/2026");
    const editada = $$("[data-historico-registro]").find((l) => txt(l).includes("OS editada"))!;
    expect(txt(editada)).toContain("Marina OS editada");
    expect([...editada.querySelectorAll("p")].map(txt)).not.toContain("Prioridade"); // o texto não repete a tabela
    expect(txt(editada)).toContain("11:00");
    expect([...editada.querySelector('[data-historico-mudanca="Prioridade"]')!.children].map(txt)).toEqual(["Prioridade", "Média", "Alta"]);
    expect(txt($("[data-historico-destinatarios]"))).toBe("Para: Ana (ana@cliente.exemplo)");
    expect(txt($$("[data-historico-registro]").at(-1)!)).toContain("Sistema OS criada");
    expect([...($("[data-historico-alvo]") as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(["Ordem de serviço OS-7", "Preventiva"]);
  });

  it("os dados técnicos do registro (<>) aparecem só para o Administrador", async () => {
    const [{ HistoricoOs }, { PermissoesProvider }, { permissoesTotais }] = await Promise.all([
      import("@/components/os/ficha/historico-os"), import("@/components/providers/permissoes-provider"), import("@/lib/permissoes"),
    ]);
    const ver = async (role: string) => {
      await montar(createElement(PermissoesProvider, { role, permissoes: permissoesTotais(), children: createElement(HistoricoOs, { historico: HIST, numero: "OS-7" }) } as any));
      const n = $$("[data-historico-tecnico]").length;
      if (n) { await act(async () => { ($("[data-historico-tecnico]") as HTMLElement).click(); }); expect($("[data-historico-dado-tecnico]")).not.toBeNull(); }
      act(() => root!.unmount()); caixa.remove();
      return n;
    };
    for (const role of ["OPERADOR", "GERENTE", "TECNICO"]) expect(await ver(role), role).toBe(0);
    expect(await ver("ADMIN")).toBe(HIST.length);
    root = null as any;
  });

  it("escolher a atividade mostra só os registros dela", async () => {
    const { HistoricoOs } = await import("@/components/os/ficha/historico-os");
    await montar(createElement(HistoricoOs, { historico: HIST, numero: "OS-7", atividades: [{ id: "at1", titulo: "Preventiva" }] }));
    const sel = $("[data-historico-alvo]") as HTMLSelectElement;
    await act(async () => { sel.value = "at1"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    expect($$("[data-historico-registro]").map((l) => txt(l.querySelector("p")))).toEqual(["Marina Relatório enviado"]);
  });

  it("os editores gravam o antes e o depois (OS, atividade) e para quem foi o relatório", () => {
    expect(fonte("app/api/ordens/[id]/route.ts")).toMatch(/acao: "OS editada"[\s\S]{0,120}alteracoes: \{ mudancas \}/);
    const ativ = fonte("app/api/ordens/[id]/atividades/[atividadeId]/route.ts");
    expect(ativ.match(/alteracoes: \{\s*atividadeId/g)?.length).toBe(3);
    expect(fonte("lib/relatorio-envio/server.ts")).toContain("alteracoes: { atividadeId: a.id, ...(destinatarios.length ? { destinatarios } : {}) }");
  });
});
