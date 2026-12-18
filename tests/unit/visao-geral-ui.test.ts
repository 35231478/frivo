// @vitest-environment happy-dom
/**
 * Visão geral (o Painel, 18/12, pedido do Edione): a hierarquia da Visão Geral do Conta Azul. O que se prova, num DOM
 * de verdade e com dados fictícios:
 *  - cada número abre a lista no MESMO filtro que ele conta (A receber / A pagar e a faixa Hoje);
 *  - a cor fica só no valor (verde no que entra, vermelho no que sai), sem ponto colorido e sem frase de contexto;
 *  - "Ocultar valores" esconde todo R$ e guarda a escolha por usuário (cookie deste navegador);
 *  - Saldo em contas soma o "(Em branco)" quando há movimento sem conta, para a lista bater com o total;
 *  - Equipe hoje e Vence nos próximos dias com os links certos; a data "AAAA-MM-DD" sem virar o dia;
 *  - o "Novo" mostra só o que o perfil pode criar;
 *  - na fonte: a Frivo IA saiu do painel, sem saudação, sem animação nem gradiente nos gráficos.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { act, createElement, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ValoresDoPainel, BotaoOcultarValores } from "@/components/dashboard/valores";
import { SecaoEquipe, SecaoHoje, SecaoReceberPagar, SecaoSaldo, SecaoVencimentos } from "@/components/dashboard/secoes";
import { GraficoFaturamento } from "@/components/dashboard/graficos";
import { NovoRegistro } from "@/components/dashboard/novo-registro";
import { DestaqueImplantacao } from "@/components/dashboard/destaque-implantacao";
import {
  alternarOcultos, COOKIE_OCULTAR_VALORES, FILTRO_HOJE, FILTRO_PARTE, HREF_HOJE, hrefPagar, hrefReceber, valoresOcultos, VALOR_OCULTO,
} from "@/lib/dashboard/visao-geral";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }), usePathname: () => "/dashboard", useSearchParams: () => new URLSearchParams() }));

const ler = (f: string) => readFileSync(f, "utf8");
let caixa: HTMLDivElement;
let raiz: Root;
beforeEach(() => { caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa); });
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); document.cookie = `${COOKIE_OCULTAR_VALORES}=; max-age=0; path=/`; });
const render = (el: React.ReactElement) => act(() => { raiz.render(el); });
const $ = (sel: string) => caixa.querySelector(sel) as HTMLElement;
const href = (sel: string) => $(sel).getAttribute("href");
/** O texto como se lê na tela: cada pedaço de texto separado por espaço */
function txt(el: Element | null) {
  if (!el) return "";
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const partes: string[] = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) partes.push(n.textContent ?? "");
  return partes.join(" ").replace(/\s+/g, " ").trim();
}
const params = (h: string) => Object.fromEntries(new URLSearchParams(h.split("?")[1] ?? ""));

const parte = (valor: number, quantidade = 1) => ({ valor, quantidade });
const LADO = { vencidos: parte(16320), hoje: parte(0, 0), restante: parte(6200) };

describe("A receber / A pagar", () => {
  it("cada número abre a lista no filtro que ele conta; verde no receber, vermelho no pagar", () => {
    render(createElement(SecaoReceberPagar, { d: { receber: LADO, pagar: LADO }, novaReceita: { rotulo: "Nova receita", href: "/financeiro/contas-receber/nova" }, novaDespesa: null }));
    expect(href('[data-numero-painel="receber-vencidos"]')).toBe("/financeiro/contas-receber?card=VENCIDO&periodo=todos");
    expect(href('[data-numero-painel="receber-hoje"]')).toBe("/financeiro/contas-receber?card=VENCE_HOJE");
    expect(href('[data-numero-painel="receber-restante"]')).toBe("/financeiro/contas-receber?card=A_VENCER");
    expect(href('[data-numero-painel="pagar-vencidos"]')).toBe("/financeiro/contas-pagar?card=VENCIDO&periodo=todos");
    for (const p of ["vencidos", "hoje", "restante"] as const) {
      expect(params(hrefReceber(p))).toEqual(FILTRO_PARTE[p]);
      expect(params(hrefPagar(p))).toEqual(FILTRO_PARTE[p]);
    }
    expect(txt($('[data-cartao="receber-vencidos"]'))).toBe("R$ 16.320,00 Vencidos");
    expect(txt($('[data-cartao="pagar-hoje"]'))).toBe("R$ 0,00 Vencem hoje Restante do mês: R$ 6.200,00");
    expect($('[data-cartao="receber-vencidos"] .text-ok')).not.toBeNull();
    expect($('[data-cartao="pagar-vencidos"] .text-atrasado')).not.toBeNull();
    // a ação de cada lado só aparece para quem pode criar
    expect(href('[data-acao-secao="receber"]')).toBe("/financeiro/contas-receber/nova");
    expect($('[data-acao-secao="pagar"]')).toBeNull();
  });

  it("sem contas a receber, só o A pagar", () => {
    render(createElement(SecaoReceberPagar, { d: { receber: null, pagar: LADO }, novaReceita: null, novaDespesa: null }));
    expect($('[data-bloco="receber"]')).toBeNull();
    expect($('[data-bloco="pagar"]')).not.toBeNull();
  });
});

describe("Hoje", () => {
  it("os quatro números abrem a lista de OS filtrada; Atrasadas em vermelho só quando há alguma", () => {
    render(createElement(SecaoHoje, { d: { osHoje: 3, emExecucao: 2, atrasadas: 9, solicitacoes: 0 }, novaOs: null }));
    expect(href('[data-numero-painel="osHoje"]')).toBe("/ordens?periodo=hoje");
    expect(href('[data-numero-painel="emExecucao"]')).toBe("/ordens?status=EM_ANDAMENTO&periodo=todos");
    expect(href('[data-numero-painel="atrasadas"]')).toBe("/ordens?prazo=atrasadas&periodo=todos");
    expect(href('[data-numero-painel="solicitacoes"]')).toBe(HREF_HOJE.solicitacoes);
    for (const k of ["osHoje", "emExecucao", "atrasadas"] as const) expect(params(HREF_HOJE[k])).toEqual(FILTRO_HOJE[k]);
    expect($('[data-cartao="atrasadas"] .text-atrasado')).not.toBeNull();
    expect($('[data-cartao="osHoje"] .text-atrasado')).toBeNull();
    expect(txt(caixa)).toBe("Hoje 3 OS de hoje 2 Em execução agora 9 Atrasadas 0 Solicitações novas");
  });

  it("sem atrasadas, o número fica neutro", () => {
    render(createElement(SecaoHoje, { d: { osHoje: 0, emExecucao: 0, atrasadas: 0, solicitacoes: 0 }, novaOs: { rotulo: "Nova OS", href: "/ordens/nova" } }));
    expect($('[data-cartao="atrasadas"] .text-atrasado')).toBeNull();
    expect(href('[data-acao-secao="hoje"]')).toBe("/ordens/nova");
  });
});

describe("Ocultar valores", () => {
  it("o cookie guarda a escolha por usuário, sem mexer na dos outros do navegador", () => {
    expect(valoresOcultos(undefined, "u1")).toBe(false);
    const v = alternarOcultos(null, "u1", true);
    expect(valoresOcultos(v, "u1")).toBe(true);
    expect(valoresOcultos(v, "u2")).toBe(false);
    const dois = alternarOcultos(v, "u2", true);
    expect(valoresOcultos(alternarOcultos(dois, "u1", false), "u2")).toBe(true);
    expect(valoresOcultos(alternarOcultos(dois, "u1", false), "u1")).toBe(false);
    // lixo no cookie não entra
    expect(alternarOcultos("x%3Cscript%3E.u3", "u1", true)).toBe(encodeURIComponent("u3.u1"));
  });

  it("o botão esconde todo R$ da página e grava o cookie; de novo, mostra", () => {
    render(createElement(ValoresDoPainel, { usuarioId: "u1", iniciais: false, children: createElement(Fragment, null,
      createElement(BotaoOcultarValores),
      createElement(SecaoReceberPagar, { d: { receber: LADO, pagar: LADO }, novaReceita: null, novaDespesa: null })) }));
    const botao = $('[data-acao="ocultar-valores"]');
    expect(txt(botao)).toBe("Ocultar valores");
    act(() => botao.click());
    expect(txt(botao)).toBe("Mostrar valores");
    const rs = [...caixa.querySelectorAll("[data-rs]")];
    expect(rs.length).toBe(6);
    for (const r of rs) expect(txt(r)).toBe(VALOR_OCULTO);
    expect(txt(caixa)).not.toMatch(/\d,\d\d/);
    expect(valoresOcultos(document.cookie.split("; ").find((c) => c.startsWith(COOKIE_OCULTAR_VALORES))!.split("=")[1], "u1")).toBe(true);
    act(() => botao.click());
    expect(txt($('[data-cartao="receber-vencidos"]'))).toContain("16.320,00");
  });

  it("a página já nasce escondida quando o cookie diz (sem piscar o número)", () => {
    render(createElement(ValoresDoPainel, { usuarioId: "u1", iniciais: true,
      children: createElement(SecaoReceberPagar, { d: { receber: LADO, pagar: LADO }, novaReceita: null, novaDespesa: null }) }));
    expect(txt(caixa)).not.toContain("16.320");
    expect(caixa.querySelector("[data-valores-ocultos]")).not.toBeNull();
  });
});

describe("Saldo em contas", () => {
  const conta = (id: string, saldo: number) => ({ id, nome: `Conta ${id}`, codigoBanco: null, banco: null, bancoNome: "Banco Exemplo", saldo });

  it("o total abre as contas; a lista mostra cada conta e o (Em branco) quando há movimento sem conta", () => {
    render(createElement(SecaoSaldo, { d: { total: 110540, emBranco: -57600, contas: [conta("c1", 168140)] }, verExtrato: true } as any));
    expect(href('[data-numero-painel="saldo-total"]')).toBe("/financeiro/contas-financeiras");
    expect(href('[data-conta-painel="c1"] a')).toBe("/financeiro/contas-financeiras/c1");
    expect(txt($('[data-conta-painel="em-branco"]'))).toBe("(Em branco) -R$ 57.600,00");
  });

  it("sem movimento sem conta, sem a linha; sem o fluxo de caixa, a conta não abre o extrato", () => {
    render(createElement(SecaoSaldo, { d: { total: 100, emBranco: 0, contas: [conta("c1", 100)] }, verExtrato: false } as any));
    expect($('[data-conta-painel="em-branco"]')).toBeNull();
    expect($('[data-conta-painel="c1"] a')).toBeNull();
  });
});

describe("Faturamento", () => {
  it("uma barra por mês, cada uma abre o faturado do mês; o mês atual em destaque no eixo", () => {
    const meses = Array.from({ length: 12 }, (_, i) => ({ mes: `2026-${String(i + 1).padStart(2, "0")}`, valor: i < 6 ? 0 : 30000 + i * 1000 }));
    render(createElement(GraficoFaturamento, { meses, mesAtual: "2026-12" }));
    expect(caixa.querySelectorAll("[data-mes-painel]")).toHaveLength(12);
    expect(href('[data-mes-painel="2026-07"]')).toBe("/financeiro/contas-receber?mes=2026-07&card=TOTAL");
  });
});

describe("Equipe hoje", () => {
  const linha = (extra: object) => ({ chave: "t1", nome: "Lucas Pereira", equipe: "Alfa", concluidas: 1, total: 3, aoVivoDesde: null, atual: null, ...extra });

  it("técnico, equipe, concluídas/total, a atividade atual (abre a OS) e o horário", () => {
    render(createElement(SecaoEquipe, { d: { total: 4, outros: 2, linhas: [
      linha({ atual: { osId: "os1", numero: "OS-1244", cliente: "Edifício Aurora", emAndamento: true, hora: "08:10" } }),
      linha({ chave: "t2", nome: "Thiago Barros", equipe: null, concluidas: 0, total: 1, atual: { osId: "os2", numero: "OS-1243", cliente: "Colégio", emAndamento: false, hora: null } }),
    ] } } as any));
    const [l1, l2] = [...caixa.querySelectorAll("[data-linha-equipe]")];
    expect(txt(l1.querySelector("td"))).toBe("Lucas Pereira");
    expect(l1.textContent).toContain("1/3");
    expect(l1.querySelector("a")!.getAttribute("href")).toBe("/ordens/os1");
    expect(txt(l1.querySelector("td:last-child"))).toBe("em execução desde 08:10");
    expect(txt(l2.querySelector("td:last-child"))).toBe("sem horário");
    expect(txt(l2.querySelectorAll("td")[1])).toBe("—");
    expect(txt($("p a"))).toBe("+ 2 na agenda");
  });

  it("sem atividade hoje: uma linha só", () => {
    render(createElement(SecaoEquipe, { d: { total: 0, outros: 0, linhas: [] } } as any));
    expect(txt($('[data-bloco="equipe"]'))).toBe("Equipe hoje Nenhuma atividade hoje.");
  });
});

describe("Vence nos próximos dias", () => {
  it("cada item com a data (sem virar o dia) e o link para o registro", () => {
    render(createElement(SecaoVencimentos, { d: { total: 2, itens: [
      { fonte: "contratos", data: "2027-02-14", titulo: "Contrato CT-38", detalhe: "Clínica Vitta", href: "/contratos/ct38" },
      { fonte: "veiculos", data: "2027-01-01", titulo: "Seguro ABC-1234", detalhe: null, href: "/veiculos/v1" },
    ] } } as any));
    const itens = [...caixa.querySelectorAll("[data-vencimento]")];
    expect(itens.map((i) => i.getAttribute("href"))).toEqual(["/contratos/ct38", "/veiculos/v1"]);
    expect(txt(itens[0])).toBe("14/02 Contrato CT-38 Clínica Vitta");
    expect(txt(itens[1])).toBe("01/01 Seguro ABC-1234");
  });
});

describe("Topo", () => {
  it("o Novo lista só o que o perfil pode criar; sem nada, o botão some", () => {
    render(createElement(NovoRegistro, { itens: ["os", "pagar"] }));
    const gatilho = $('[data-acao="novo-painel"]');
    expect(txt(gatilho)).toBe("Novo");
    act(() => gatilho.click());
    const itens = [...document.querySelectorAll('a[href^="/"]')].filter((a) => /nova$/.test(a.getAttribute("href")!));
    expect(itens.map((a) => a.getAttribute("href"))).toEqual(["/ordens/nova", "/financeiro/contas-pagar/nova"]);
    expect(document.body.textContent).not.toContain("Orçamento");
    render(createElement(NovoRegistro, { itens: [] }));
    expect($('[data-acao="novo-painel"]')).toBeNull();
  });

  it("a implantação é uma faixa fina, sem barra de progresso", () => {
    render(createElement(DestaqueImplantacao, { progresso: { feitas: 6, total: 7, pct: 86, proxima: { titulo: "Empresa e configurações" } } as any }));
    expect(txt($("[data-implantacao-destaque]"))).toBe("Implantação: 6 de 7 etapas concluídas · Próxima: Empresa e configurações Continuar implantação");
    expect(caixa.querySelector('[role="progressbar"]')).toBeNull();
  });

  it("fonte: sem Frivo IA, sem saudação, sem ponto colorido; gráficos sem animação nem gradiente", () => {
    const pagina = ler("app/(dashboard)/dashboard/page.tsx");
    expect(pagina).not.toMatch(/FrivoIA|frivo-ia/);
    expect(pagina).not.toMatch(/Bom dia|Boa tarde|Boa noite|Olá/);
    for (const f of ["components/dashboard/secoes.tsx", "components/dashboard/ui.tsx"]) expect(ler(f), f).not.toMatch(/data-ponto|rounded-full bg-(ok|atrasado|alerta)/);
    const graficos = ler("components/dashboard/graficos.tsx");
    expect(graficos).not.toMatch(/animate-|transition|linearGradient|gradient-to/);
  });
});
