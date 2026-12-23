// @vitest-environment happy-dom
/** App do gestor no celular (6): um dia do dono em até 4 toques (docs/app-gestor/um-dia-do-dono.md) */
import { readFileSync } from "node:fs";
import { act, createElement as h, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const push = vi.fn();
const modulos = vi.hoisted(() => ({ ia: true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/components/providers/modulos-provider", () => ({ useModulos: () => ({ tem: (m: string) => m !== "frivoIa" || modulos.ia, desligados: [] }) }));

const ler = (c: string) => readFileSync(c, "utf8");
let root: Root | null = null;
let caixa: HTMLDivElement;
let pedidos: { url: string; init?: RequestInit }[] = [];
let responder: (url: string) => Response | Promise<Response> = () => new Response("{}", { status: 200 });
beforeEach(() => {
  push.mockClear(); pedidos = []; modulos.ia = true; responder = () => new Response("{}", { status: 200 });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { pedidos.push({ url, init }); return responder(url); }));
});
afterEach(() => { act(() => root?.unmount()); root = null; caixa?.remove(); document.body.innerHTML = ""; });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
async function montar(el: ReactNode, permissoes: unknown = permissoesTotais(), role = "ADMIN") {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(h(PermissoesProvider, { permissoes, role, children: el } as any)); });
}
const espera = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await espera(); };

describe("Conta por foto no Novo do menu", () => {
  const menu = async (permissoes?: unknown, role?: string) => {
    const { NovoCelular } = await import("@/components/layout/novo-celular");
    await montar(h(NovoCelular), permissoes, role);
    await clicar($("[data-novo-celular] button"));
  };
  const escolher = async (f: File) => {
    const input = $("[data-conta-por-foto] input") as HTMLInputElement;
    Object.defineProperty(input, "files", { value: [f], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    for (let i = 0; i < 40 && !push.mock.calls.length && !document.querySelector("[role=status],[role=alert]"); i++) await espera(50);
  };
  const conta = new File(["%PDF conta"], "conta.pdf", { type: "application/pdf" });

  it("lê o arquivo, fecha o menu e abre a Nova despesa com ele", async () => {
    await menu();
    const fechou = vi.fn(); window.addEventListener("frivo:close-menu", fechou);
    responder = () => Response.json({ leitura: { origem: "ia", valor: 10 }, lidos: ["valor"] });
    await escolher(conta);
    window.removeEventListener("frivo:close-menu", fechou);
    expect(pedidos.map((p) => p.url)).toEqual(["/api/contas-pagar/ler-documento"]);
    expect(push).toHaveBeenCalledTimes(1);
    const { documentoPendente } = await import("@/components/financeiro/lancamento/documento-pendente");
    const id = new URL(push.mock.calls[0][0], "http://x").searchParams.get("documento");
    expect(documentoPendente(id)).toMatchObject({ leitura: { leitura: { valor: 10 } }, arquivo: { name: "conta.pdf" } });
    expect(fechou).toHaveBeenCalled();
  });

  it("a leitura recusada não perde o arquivo: ele vai no Anexo", async () => {
    await menu();
    responder = () => Response.json({ erro: "Documento ilegível." }, { status: 422 });
    await escolher(conta);
    const { documentoPendente } = await import("@/components/financeiro/lancamento/documento-pendente");
    const id = new URL(push.mock.calls[0][0], "http://x").searchParams.get("documento");
    expect(documentoPendente(id)).toMatchObject({ leitura: null, arquivo: { name: "conta.pdf" } });
  });

  it("sem conexão, fica no menu, pronto para tentar de novo", async () => {
    await menu();
    responder = () => Promise.reject(new TypeError("offline"));
    await escolher(conta);
    await espera(100);
    expect(push).not.toHaveBeenCalled();
    expect(($("[data-conta-por-foto] input") as HTMLInputElement).disabled).toBe(false);
  });

  it("só aparece com a Frivo IA ligada e para quem lança conta a pagar", async () => {
    modulos.ia = false; await menu(); expect($("[data-conta-por-foto]")).toBeNull();
    act(() => root!.unmount()); caixa.remove(); modulos.ia = true;
    await menu(montarPermissoes({ clientes: ["criar"] }), "OPERADOR"); expect($("[data-conta-por-foto]")).toBeNull();
  });
});

describe("Resumo de hoje no Painel", () => {
  const abrir = async () => {
    const { ResumoDeHoje } = await import("@/components/dashboard/resumo-de-hoje");
    await montar(h(ResumoDeHoje));
    expect(pedidos).toHaveLength(0); // nada é lido antes do toque
    await clicar($("[data-resumo-de-hoje]"));
  };
  it("um toque mostra as linhas do dia", async () => {
    responder = () => Response.json({ disponivel: true, previa: ["Bom dia, Marina.", "4 atividades hoje"] });
    await abrir();
    expect($("[data-linhas-resumo-hoje]")?.textContent).toBe("Bom dia, Marina.4 atividades hoje");
  });
  it("falhou: diz e deixa tentar de novo", async () => {
    responder = () => new Response("{}", { status: 500 });
    await abrir();
    responder = () => Response.json({ disponivel: true, previa: ["Linha"] });
    await clicar($("[data-resumo-erro-hoje] button"));
    expect($("[data-linhas-resumo-hoje]")?.textContent).toBe("Linha");
  });
  it("sem resumo para o perfil, avisa em vez de mostrar uma janela vazia", async () => {
    responder = () => Response.json({ disponivel: false, previa: null });
    await abrir();
    expect(document.body.textContent).toContain("Resumo não disponível");
  });
});

describe("Cliente aprovou, no rodapé do orçamento", () => {
  const topo = { id: "o1", codigo: "ORC-1", nome: "Split", atualizadoEm: "", etapa: "ENVIADO", tokenPublico: "t", podeEditar: false, contatos: [{ nome: "Carla Mendes", principal: true }] };
  const painel = async (extra: object = {}, permissoes?: unknown, role?: string) => {
    const { PainelOrcamento } = await import("@/components/orcamento/painel-orcamento");
    await montar(h(PainelOrcamento, { topo: { ...topo, ...extra }, abas: [{ id: "geral" }], aba: "geral", compartilhar: null, paineis: { geral: h("p") } } as any), permissoes, role);
  };
  it("abre a janela com o contato principal e exige o canal antes de registrar", async () => {
    await painel();
    await clicar($("[data-cliente-aprovou-celular]"));
    expect(($("[data-campo=nome]") as HTMLInputElement).value).toBe("Carla Mendes");
    await clicar($("[data-confirmar-aprovacao]"));
    expect($("[data-erro-aprovacao]")?.textContent).toContain("Escolha por onde");
    expect(pedidos.some((p) => p.url.includes("aprovacao-equipe"))).toBe(false);
    await clicar($("[data-canal=WHATSAPP]"));
    await clicar($("[data-confirmar-aprovacao]"));
    const p = pedidos.find((x) => x.url === "/api/orcamentos/o1/aprovacao-equipe");
    expect(JSON.parse(String(p?.init?.body))).toMatchObject({ nome: "Carla Mendes", canal: "WHATSAPP" });
  });
  it("sem contato principal, o nome fica em branco e os contatos do cliente estão a um toque", async () => {
    await painel({ contatos: [{ nome: "Ana", principal: false }, { nome: "Beto", principal: false }] });
    await clicar($("[data-cliente-aprovou-celular]"));
    expect(($("[data-campo=nome]") as HTMLInputElement).value).toBe("");
    await clicar([...document.querySelectorAll("[data-contatos-aprovacao] button")][1]);
    expect(($("[data-campo=nome]") as HTMLInputElement).value).toBe("Beto");
  });
  it.each(["RASCUNHO", "APROVADO", "EXPIRADO", "CANCELADO"])("%s: não aparece", async (etapa) => {
    await painel({ etapa });
    expect($("[data-rodape-aprovou]")).toBeNull();
  });
  it("sem a permissão de aprovar, não aparece", async () => {
    await painel({}, montarPermissoes({ orcamentos: ["visualizar"] }), "OPERADOR");
    expect($("[data-rodape-aprovou]")).toBeNull();
  });
});

describe("Receber e Cobrar no cartão da receita", () => {
  const conta = { id: "c1", numero: "REC-1", descricao: "Serviço", clienteNome: "Ana", valor: 100, valorRecebido: 0, status: "PENDENTE", dataVencimento: "2026-12-01T00:00:00.000Z", whatsapp: "62999990000", email: null, notas: [], recebimentos: [] };
  const acoes = async (extra: object = {}, props: object = {}, permissoes?: unknown, role?: string) => {
    const { ContaReceberAcoes } = await import("@/components/financeiro/conta-receber-acoes");
    const onPainel = vi.fn();
    await montar(h(ContaReceberAcoes, { conta: { ...conta, ...extra }, onDetalhes: vi.fn(), onPainel, ...props } as any), permissoes, role);
    return onPainel;
  };
  it("Receber abre o mesmo Informar recebimento dos três pontos", async () => {
    const onPainel = await acoes({}, { noCartao: true });
    await clicar($("[data-atalho-receber]"));
    expect(onPainel).toHaveBeenCalledWith("receber");
    expect($("[data-atalho-cobrar]")).not.toBeNull();
  });
  it("sem WhatsApp não há Cobrar; recebida e cancelada não têm atalho", async () => {
    await acoes({ whatsapp: null }, { noCartao: true });
    expect($("[data-atalho-receber]")).not.toBeNull(); expect($("[data-atalho-cobrar]")).toBeNull();
    for (const status of ["RECEBIDO", "CANCELADO"]) {
      act(() => root!.unmount()); caixa.remove();
      await acoes({ status, valorRecebido: status === "RECEBIDO" ? 100 : 0 }, { noCartao: true });
      expect($("[data-atalhos-cartao]"), status).toBeNull();
    }
  });
  it("na tabela do computador nada muda", async () => { await acoes(); expect($("[data-atalhos-cartao]")).toBeNull(); });
  it("vale para a vencida e a que vence hoje, pelo dia de Brasília", async () => {
    const { venceuOuVenceHoje } = await import("@/lib/financeiro/vencimento-hoje");
    const agora = new Date("2026-12-24T01:30:00Z"); // 22h30 do dia 23 em Brasília
    expect(["2026-12-22", "2026-12-23", "2026-12-24"].map((d) => venceuOuVenceHoje(`${d}T00:00:00.000Z`, agora))).toEqual([true, true, false]);
    expect(venceuOuVenceHoje(null, agora)).toBe(false);
  });
});

describe("à vista no celular, igual no computador", () => {
  it("Painel: equipe logo depois da atenção; Financeiro: saldo primeiro; tudo só abaixo de 1024 px", () => {
    const painel = ler("app/(dashboard)/dashboard/page.tsx");
    expect(painel).toContain('atencao: "max-lg:order-1", equipe: "max-lg:order-2", operacao: "max-lg:order-3"');
    expect(painel).toContain('<SuaSemana className="max-lg:order-last" />');
    expect(ler("app/(dashboard)/financeiro/page.tsx")).toContain('b.id === "saldo" ? " max-lg:order-first" : ""');
  });
  it("três pontos na linha do título, sem linha vazia", async () => {
    const { PageHeader } = await import("@/components/ui/page-header");
    await montar(h("div", null, h(PageHeader, { title: "A", backHref: "/", actions: h("i"), acaoCurta: true }), h(PageHeader, { title: "B", backHref: "/", actions: h("i") })));
    const [curta, comum] = [...document.querySelectorAll("[data-acoes-cabecalho]")].map((e) => e.className);
    expect(curta).not.toContain("max-sm:w-full"); expect(comum).toContain("max-sm:w-full");
  });
  it("Hoje e Amanhã na data da visita, só no celular e só com a agenda aberta", () => {
    expect(ler("components/os/central/editar-os.tsx")).toMatch(/abaixoDoDia=\{!agendaTravada && \([\s\S]{0,140}sm:hidden/);
  });
  it("a caixa de marcar não cobre mais a borda do cartão da OS", () => {
    expect(ler("components/ordens/ordens-lista-client.tsx")).not.toContain("z-10 bg-white rounded");
  });
});
