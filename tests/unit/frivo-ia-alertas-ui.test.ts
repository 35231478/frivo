// @vitest-environment happy-dom
/** Frivo IA na tela: a contagem no ícone, a aba Alertas com o botão que resolve, o dispensar, e o relatório por escrito */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { AlertaIA } from "@/lib/ia/alertas";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", () => avisos);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/" }));
import { FrivoIA } from "@/components/ia/frivo-ia";
import { PedirRelatorio } from "@/components/ia/pedir-relatorio";
import { CampoPerguntaIA } from "@/components/dashboard/campo-pergunta-ia";
import { ConversaFrivoIA } from "@/components/ia/conversa-frivo-ia";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { PRESETS } from "@/lib/permissoes";
import { decisaoSomenteLeitura } from "@/lib/acesso/somente-leitura";

const alerta = (o: Partial<AlertaIA> = {}): AlertaIA => ({
  id: "receberVencidas", titulo: "Recebimentos em atraso", texto: "2 contas a receber vencidas.", tom: "atrasado",
  botoes: [{ rotulo: "Dar baixa", href: "/financeiro/contas-receber?card=VENCIDO" }, { rotulo: "Cobrar", href: "/financeiro/relatorios/inadimplentes" }],
  assinatura: "2:a", dispensado: false, ...o,
});
let caixa: HTMLDivElement, root: Root, alertas: AlertaIA[], postOk = true;
const chamadas: { url: string; corpo?: any }[] = [];
let respostaRelatorio: any = { status: 200, corpo: { opcoes: [] } };
beforeEach(() => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  chamadas.length = 0; postOk = true; avisos.toast.mockClear();
  alertas = [alerta(), alerta({ id: "contratosVencendo", titulo: "Contratos vencendo", tom: "atencao", assinatura: "1:k", botoes: [] })];
  (globalThis as any).fetch = vi.fn(async (url: string, init?: RequestInit) => {
    chamadas.push({ url, corpo: init?.body ? JSON.parse(init.body as string) : undefined });
    const r = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status });
    if (url === "/api/ia/relatorio") return r(respostaRelatorio.status, respostaRelatorio.corpo);
    if (url === "/api/ia/alertas") return init?.method === "POST" ? r(postOk ? 200 : 500, {}) : r(200, { alertas });
    return r(200, { disponivel: true, ferramentas: [] });
  });
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });
const espera = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const montar = async (c: any) => { await act(async () => { root.render(createElement(c)); }); await espera(); };
const q = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const clicar = async (s: string) => { await act(async () => { q(s)!.click(); }); await espera(); };

describe("alertas no painel", () => {
  it("o ícone mostra quantos estão abertos; o painel abre neles, com o botão que resolve", async () => {
    await montar(FrivoIA);
    expect(q("[data-contagem-ia]")!.textContent).toBe("2");
    expect(q('[data-acao="abrir-frivo-ia"]')!.getAttribute("aria-label")).toBe("Frivo IA, 2 alertas");
    await clicar('[data-acao="abrir-frivo-ia"]');
    const cartao = q("[data-alerta=receberVencidas]")!;
    expect(cartao.textContent).toContain("2 contas a receber vencidas.");
    expect(cartao.querySelector("[data-resolver-alerta=principal]")!.getAttribute("href")).toBe("/financeiro/contas-receber?card=VENCIDO");
    expect(cartao.textContent).toContain("Cobrar");
  });

  it("sem alerta aberto, sem contagem, e o painel abre na conversa", async () => {
    alertas = [alerta({ dispensado: true })];
    await montar(FrivoIA);
    expect(q("[data-contagem-ia]")).toBeNull();
    await clicar('[data-acao="abrir-frivo-ia"]');
    expect(q("[data-painel-alertas]")).toBeNull();
  });

  it("dispensar tira da lista e da contagem na hora, manda a assinatura e guarda em Dispensados", async () => {
    await montar(FrivoIA);
    await clicar('[data-acao="abrir-frivo-ia"]');
    await clicar("[data-alerta=receberVencidas] [data-dispensar-alerta]");
    expect(chamadas.at(-1)).toEqual({ url: "/api/ia/alertas", corpo: { id: "receberVencidas", assinatura: "2:a" } });
    expect(q("[data-alerta=receberVencidas]")).toBeNull();
    expect(q("[data-contagem-ia]")!.textContent).toBe("1");
    await clicar("[data-ver-dispensados]");
    await clicar("[data-alerta=receberVencidas] [data-dispensar-alerta]");
    expect(chamadas.at(-1)!.corpo).toEqual({ id: "receberVencidas", assinatura: null });
    expect(q("[data-contagem-ia]")!.textContent).toBe("2");
  });

  it("não gravou: o alerta volta e a tela avisa", async () => {
    await montar(FrivoIA);
    await clicar('[data-acao="abrir-frivo-ia"]');
    postOk = false;
    await clicar("[data-alerta=receberVencidas] [data-dispensar-alerta]");
    expect(q("[data-alerta=receberVencidas]")).toBeTruthy();
    expect(avisos.toast).toHaveBeenCalledWith("Não foi possível salvar. Tente de novo.", "erro");
  });
});

describe("relatório pedido por escrito", () => {
  const pedir = async (texto: string) => {
    const campo = q<HTMLInputElement>("#pedido-relatorio")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, texto);
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await clicar("[data-procurar-relatorio]");
  };
  it("mostra o relatório com o período, Abrir e Abrir para salvar", async () => {
    respostaRelatorio = { status: 200, corpo: { opcoes: [{ id: "dre", nome: "DRE", href: "/financeiro/dre?ano=2025", periodo: "2025", personalizavel: true }] } };
    await montar(PedirRelatorio);
    await pedir("dre do ano passado");
    expect(chamadas.at(-1)).toEqual({ url: "/api/ia/relatorio", corpo: { pedido: "dre do ano passado" } });
    expect(q("[data-opcao-relatorio=dre]")!.textContent).toContain("DRE · 2025");
    expect(q("[data-abrir-pedido]")!.getAttribute("href")).toBe("/financeiro/dre?ano=2025");
    expect(q("[data-salvar-pedido]")!.getAttribute("href")).toContain("personalizar=novo");
  });
  it("o campo tem o rótulo visível e o botão mantém o nome, mesmo só com o ícone no celular", async () => {
    await montar(PedirRelatorio);
    expect(q("label[for=pedido-relatorio]")!.textContent).toBe("Pedir relatório por escrito");
    expect(q("[data-procurar-relatorio]")!.textContent!.trim()).toBe("Pesquisar");
  });
  it("nada encontrado e erro do servidor aparecem na tela", async () => {
    respostaRelatorio = { status: 200, corpo: { opcoes: [] } };
    await montar(PedirRelatorio);
    await pedir("bom dia");
    expect(q("[data-pedido-vazio]")).toBeTruthy();
    respostaRelatorio = { status: 429, corpo: { erro: "Limite de 60 perguntas por hora atingido." } };
    await pedir("qualquer coisa");
    expect(q("[role=alert]")!.textContent).toContain("Limite de 60");
  });
});

// Cada perfil no seu dia (24/12): o contador via o campo de pergunta e o servidor recusava toda pergunta
describe("somente leitura (o contador): só aparece o que o servidor aceita", () => {
  const comPerfil = async (somenteLeitura: boolean, filho: any) => {
    await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: PRESETS.CONTADOR, usuarioId: "u1", empresaId: "e1", somenteLeitura, children: filho } as any)); });
    await espera();
  };
  const recusa = (rota: string) => decisaoSomenteLeitura(rota, "POST", { somenteLeitura: true });

  it("a pergunta: recusada no servidor, sem o campo no Início, na página e no painel, que fica nos Alertas", async () => {
    expect(recusa("/api/ia/chat")).toEqual({ tipo: "grava", api: true });
    for (const leitura of [false, true]) {
      await comPerfil(leitura, createElement(CampoPerguntaIA, { podeAnexar: true }));
      expect(!!q("[data-campo-ia]"), `Início, leitura ${leitura}`).toBe(!leitura);
      await comPerfil(leitura, createElement(ConversaFrivoIA, { pagina: true, estado: { disponivel: true, ferramentas: [] }, sugestoes: [], introducao: createElement("i", { "data-intro": "" }) }));
      expect(!!q('[aria-label="Pergunta para o Frivo IA"]'), `página, leitura ${leitura}`).toBe(!leitura);
      expect(q("[data-intro]")).toBeTruthy();
    }
    alertas = [alerta({ dispensado: true })];
    await comPerfil(true, createElement(FrivoIA));
    await clicar('[data-acao="abrir-frivo-ia"]');
    expect(q("[data-abas-ia]")!.textContent).not.toContain("Perguntar");
    expect(q('[role="tabpanel"][aria-label="Alertas"]')).toBeTruthy();
  });

  it("o relatório por escrito só procura no catálogo: o servidor aceita", () => {
    expect(recusa("/api/ia/relatorio")).toBeNull();
    expect(recusa("/api/ia/acoes")).toEqual({ tipo: "grava", api: true });
  });
});
