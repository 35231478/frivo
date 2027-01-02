// @vitest-environment happy-dom
/** Operações › Solicitações (Field): a lista à esquerda, a aberta à direita, aceitar e recusar pela permissão e os vazios. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import type { SolicitacaoDaLista } from "@/lib/solicitacoes-lista";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
const nav = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/solicitacoes", useSearchParams: () => new URLSearchParams(nav.qs),
}));
vi.mock("@/components/calendario/aceitar-na-gaveta", () => ({
  AceitarNaGaveta: ({ id, onAceito }: any) => createElement("button", { "data-aceite": id, onClick: () => onAceito(id) }),
}));
let root: Root | null = null, caixa: HTMLDivElement | null = null;
beforeEach(() => { nav.replace.mockClear(); nav.refresh.mockClear(); nav.qs = ""; localStorage.clear(); vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 }))); });
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const txt = (s: string) => ($(s)?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (s: string) => { expect($(s), s).toBeTruthy(); await act(async () => { $(s)!.click(); }); };
const url = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");

const S: SolicitacaoDaLista = {
  id: "s1", numero: "OS-1", canal: "Portal do cliente", conversaId: null, prioridade: "NORMAL", urgenciaCliente: "Urgente: Equipamento parado", descricao: "Não gela", criadoEm: "2026-12-22T13:00:00.000Z",
  cliente: "Hotel Modelo", endereco: "Matriz — Rua A, 10", equipamento: null, contato: "Rita · 11", fotos: 2, clienteId: "c1", situacao: "PENDENTE", tipoOs: null, responsavel: null, agendadaPara: null, recusa: null,
};
const RECUSADA: SolicitacaoDaLista = { ...S, id: "s2", numero: "OS-2", situacao: "RECUSADA", recusa: { por: "Ana", em: "2026-12-23T13:00:00.000Z", motivo: "Fora da área" } };
async function montar(qs = "", extra: object = {}, permissoes = permissoesTotais(), role = "ADMIN") {
  if (root) act(() => root!.unmount());
  nav.qs = qs;
  const [{ SolicitacoesClient }, { PermissoesProvider }] = await Promise.all([import("@/components/solicitacoes/solicitacoes-client"), import("@/components/providers/permissoes-provider")]);
  caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa);
  const props = { linhas: [S, RECUSADA], doLink: null, total: 2, pendentes: 1, pagina: 1, porPagina: 25, opcoes: { clientes: [], tiposOs: [], responsaveis: [] }, veConversas: false, ...extra };
  await act(async () => { root!.render(createElement(PermissoesProvider, { role, permissoes, children: createElement(SolicitacoesClient as any, props) })); });
}

describe("Solicitações no padrão do Field", () => {
  it("sem escolha, o quadro da direita diz isso; o toque no cartão abre a solicitação na hora", async () => {
    await montar();
    expect(txt("[data-nenhuma-selecionada]")).toContain("Nenhuma solicitação selecionada");
    for (const parte of ["OS-1", "22/12/2026 10:00", "Hotel Modelo", "Matriz — Rua A, 10", "Pendente"]) expect(txt('[data-solicitacao="s1"]')).toContain(parte);
    await clicar('[data-solicitacao="s1"]');
    expect(url()).toBe("/solicitacoes?id=s1");
    for (const parte of ["Não gela", "Rita · 11", "Equipamento parado", "Normal", "2, na OS"]) expect(txt('[data-solicitacao-aberta="s1"]')).toContain(parte);
    expect($("[data-abrir-os]")!.getAttribute("href")).toBe("/ordens/s1");
  });
  it("o que o cliente pediu aparece no cartão e, na aberta, antes da sugestão, com a urgência", async () => {
    await montar("id=s1");
    expect(txt('[data-solicitacao="s1"] [data-pedido-no-cartao]')).toBe("Não gela");
    expect($('[data-solicitacao="s2"] [data-pedido-no-cartao]')).toBeNull();
    expect(txt("[data-urgencia-aberta]")).toBe("Urgente: Equipamento parado");
    const pedido = $('[data-solicitacao-aberta="s1"] [data-pedido-cliente]')!, sugestao = $("[data-sugestao-chamado]")!;
    expect(pedido.compareDocumentPosition(sugestao) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(txt('[data-solicitacao-aberta="s1"]').match(/Equipamento parado/g)).toHaveLength(1);
  });
  it("aceitar abre o agendamento ali mesmo; aceita, a lista é lida de novo", async () => {
    await montar("id=s1");
    await clicar('[data-aceitar-solicitacao="s1"]');
    await clicar('[data-aceite="s1"]');
    expect(url()).toBe("/solicitacoes");
    expect(nav.refresh).toHaveBeenCalled();
    expect($("[data-solicitacao-aberta]")).toBeNull();
  });
  it("a conversa do WhatsApp abre a solicitação, com a sugestão; no endereço antigo (?aceitar=1) o aceite já está aberto; sem permissão ou já tratada, a solicitação", async () => {
    const { hrefAceitarSolicitacao } = await import("@/lib/solicitacoes");
    expect(hrefAceitarSolicitacao("s1")).toBe("/solicitacoes?id=s1");
    await montar("id=s1&aceitar=1");
    await clicar('[data-aceite="s1"]');
    expect(url()).toBe("/solicitacoes");
    await montar("id=s1&aceitar=1", {}, montarPermissoes({ ordens: ["visualizar"] }), "OPERADOR");
    expect($("[data-aceite]")).toBeNull();
    expect($('[data-solicitacao-aberta="s1"]')).toBeTruthy();
    await montar("id=s2&aceitar=1");
    expect($("[data-aceite]")).toBeNull();
    expect(txt("[data-recusa]")).toContain("Recusada por Ana");
  });
  it("o rodapé cabe na coluna da lista: o texto Itens por página fica para o leitor de tela, e a escolha e a faixa continuam", async () => {
    await montar("", { total: 60 });
    const campo = $("[data-paginacao] [data-por-pagina]")!;
    expect(campo.getAttribute("title")).toBe("Itens por página");
    expect(campo.closest("label")!.querySelector("span")!.className).toContain("sr-only");
    expect(txt("[data-paginacao] [data-faixa]")).toBe("1 - 25 de 60");
    expect(document.querySelectorAll("[data-pagina-ir]")).toHaveLength(4);
  });
  it("as três ações da aberta continuam, com o nome escrito", async () => {
    await montar("id=s1");
    expect([...$("[data-acoes-solicitacao]")!.children].map((e) => (e.textContent ?? "").trim())).toEqual(["Escolher horário", "Recusar", "Abrir a OS"]);
  });
  it("a recusada mostra quem, quando e por quê, sem os botões de decidir", async () => {
    await montar("id=s2&situacao=RECUSADA");
    expect(txt("[data-recusa]")).toBe("Recusada por Ana em 23/12/2026 às 10:00. Motivo: Fora da área");
    expect($("[data-aceitar-solicitacao]")).toBeNull();
    expect(txt('[data-solicitacao-aberta="s2"]')).not.toContain("Recusar");
  });
  it("quem só visualiza não aceita nem recusa", async () => {
    await montar("id=s1", {}, montarPermissoes({ ordens: ["visualizar"] }), "OPERADOR");
    expect($("[data-aceitar-solicitacao]")).toBeNull();
    expect(txt('[data-solicitacao-aberta="s1"]')).not.toContain("Recusar");
    expect($("[data-abrir-os]")).toBeTruthy();
  });
  it("trocar de aba fecha a aberta e volta à primeira página; as pendentes são o endereço limpo", async () => {
    await montar("id=s1&pagina=2&clienteId=c1");
    await clicar('[data-aba-situacao="todas"]');
    expect(url()).toBe("/solicitacoes?clienteId=c1&situacao=todas");
    await montar("situacao=todas");
    await clicar('[data-aba-situacao="PENDENTE"]');
    expect(url()).toBe("/solicitacoes");
    expect(txt("[data-pendentes]")).toBe("1");
  });
  it("vazio: sem filtro diz o que falta; com filtro oferece limpar e fica na aba", async () => {
    await montar("", { linhas: [], total: 0, pendentes: 0 });
    expect(txt("[data-pagina-solicitacoes]")).toContain("Nenhuma solicitação pendente.");
    expect($("[data-limpar-sem-resultado]")).toBeNull();
    await montar("situacao=RECUSADA&numero=9", { linhas: [], total: 0 });
    await clicar("[data-limpar-sem-resultado]");
    expect(url()).toBe("/solicitacoes?situacao=RECUSADA");
  });
});
