// @vitest-environment happy-dom
/**
 * Os dois painéis (18/12, pedido e correção do Edione): o financeiro é a Visão Geral do Conta Azul; o operacional, o
 * Início do Field, sem R$. O que se prova, num DOM de verdade e com dados fictícios:
 *  - cada número abre a lista no MESMO filtro que ele conta (A receber / A pagar, atrasadas e solicitações);
 *  - Operação do dia: o dia com as setas, X de Y concluídas, a contagem por situação e a lista por horário;
 *  - a cor fica só no valor (verde no que entra, vermelho no que sai), sem ponto colorido e sem frase de contexto;
 *  - "Ocultar valores" esconde todo R$ e guarda a escolha por usuário (cookie deste navegador);
 *  - Saldo em contas: o que está sem conta é "Sem conta definida" (apagado, abre o extrato desses lançamentos), e a
 *    lista bate com o total;
 *  - o eixo Y dos gráficos na altura das linhas de grade (revisão do Edione, 18/12);
 *  - Equipe hoje e Vence nos próximos dias com os links certos; a data "AAAA-MM-DD" sem virar o dia;
 *  - o "Novo" mostra só o que o perfil pode criar;
 *  - na fonte: a Frivo IA saiu do painel, sem saudação, sem animação nem gradiente nos gráficos.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { act, createElement, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ValoresDoPainel, BotaoOcultarValores } from "@/components/dashboard/valores";
import { SaldoPrevisto, SecaoAtencao, SecaoEquipe, SecaoFaturamento, SecaoFluxo, SecaoReceberPagar, SecaoSaldo, SecaoVencimentos } from "@/components/dashboard/secoes";
import { SecaoOperacao } from "@/components/dashboard/operacao-dia";
import { GraficoFaturamento, GraficoFluxoPainel } from "@/components/dashboard/graficos";
import { NovoRegistro } from "@/components/dashboard/novo-registro";
import { DestaqueImplantacao } from "@/components/dashboard/destaque-implantacao";
import {
  alternarOcultos, COOKIE_OCULTAR_VALORES, FILTRO_PARTE, hrefPagar, hrefReceber, mesContraAnterior, textoMaiorAtraso, textoOrigens, textoVariacao,
  valoresOcultos, VALOR_OCULTO,
} from "@/lib/dashboard/visao-geral";
import { URL_SOLICITACOES } from "@/lib/solicitacoes";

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
const LADO = { vencidos: parte(16320), hoje: parte(0, 0), restante: parte(6200), amanha: parte(1500) };
const AMANHA = "2027-01-01";

describe("A receber / A pagar", () => {
  it("cada número abre a lista no filtro que ele conta; verde no receber, vermelho no pagar", () => {
    render(createElement(SecaoReceberPagar, { d: { receber: LADO, pagar: LADO, aFaturar: null, amanha: AMANHA }, novaReceita: { rotulo: "Nova receita", href: "/financeiro/contas-receber/nova" }, novaDespesa: null }));
    expect(href('[data-numero-painel="receber-vencidos"]')).toBe("/financeiro/contas-receber?card=VENCIDO&periodo=todos");
    expect(href('[data-numero-painel="receber-hoje"]')).toBe("/financeiro/contas-receber?card=VENCE_HOJE");
    expect(href('[data-numero-painel="receber-restante"]')).toBe("/financeiro/contas-receber?card=A_VENCER");
    expect(href('[data-numero-painel="pagar-vencidos"]')).toBe("/financeiro/contas-pagar?card=VENCIDO&periodo=todos");
    // Amanhã é o dia, não o mês: no último dia do ano, 1º de janeiro
    expect(href('[data-numero-painel="receber-amanha"]')).toBe("/financeiro/contas-receber?card=A_VENCER&de=2027-01-01&ate=2027-01-01");
    expect(href('[data-numero-painel="pagar-amanha"]')).toBe("/financeiro/contas-pagar?card=A_VENCER&de=2027-01-01&ate=2027-01-01");
    for (const p of ["vencidos", "hoje", "restante"] as const) {
      expect(params(hrefReceber(p))).toEqual(FILTRO_PARTE[p]);
      expect(params(hrefPagar(p))).toEqual(FILTRO_PARTE[p]);
    }
    expect(txt($('[data-cartao="receber-vencidos"]'))).toBe("R$ 16.320,00 Vencidos");
    expect(txt($('[data-cartao="pagar-hoje"]'))).toBe("R$ 0,00 Vencem hoje Amanhã: R$ 1.500,00 Restante do mês: R$ 6.200,00");
    expect($('[data-cartao="receber-vencidos"] .text-ok')).not.toBeNull();
    expect($('[data-cartao="pagar-vencidos"] .text-atrasado')).not.toBeNull();
    // a ação de cada lado só aparece para quem pode criar
    expect(href('[data-acao-secao="receber"]')).toBe("/financeiro/contas-receber/nova");
    expect($('[data-acao-secao="pagar"]')).toBeNull();
  });

  it("sem contas a receber, só o A pagar", () => {
    render(createElement(SecaoReceberPagar, { d: { receber: null, pagar: LADO, aFaturar: null, amanha: AMANHA }, novaReceita: null, novaDespesa: null }));
    expect($('[data-bloco="receber"]')).toBeNull();
    expect($('[data-bloco="pagar"]')).not.toBeNull();
  });
});

describe("Precisa da sua atenção (Painel operacional)", () => {
  const D = { atrasadas: 7, maiorAtraso: 12, solicitacoes: 3, origem: { portal: 2, whatsapp: 1 } };

  it("as atrasadas com o maior atraso e as solicitações com a origem; cada número abre a lista filtrada", () => {
    render(createElement(SecaoAtencao, { d: D, verSolicitacoes: true }));
    expect(href('[data-numero-painel="atrasadas"]')).toBe("/atividades?atrasadas=1&sort=agendamento&dir=asc");
    expect(href('[data-numero-painel="solicitacoes"]')).toBe(URL_SOLICITACOES);
    expect(txt($('[data-cartao="atrasadas"]'))).toBe("7 Atividades atrasadas Maior atraso: 12 dias");
    expect(txt($('[data-cartao="solicitacoes"]'))).toBe("3 Solicitações aguardando triagem 2 do portal ou QR Code · 1 do WhatsApp");
    expect($('[data-cartao="atrasadas"] .text-atrasado')).not.toBeNull();
    expect(txt(caixa)).not.toContain("R$");
  });

  it("solicitação urgente: o cartão fica em vermelho e diz quantas; uma só abre ela, com a sugestão", () => {
    render(createElement(SecaoAtencao, { d: { ...D, urgentes: 1, solicitacaoId: "s9" }, verSolicitacoes: true }));
    expect(txt($('[data-cartao="solicitacoes"]'))).toBe("3 Solicitações aguardando triagem 1 urgente · 2 do portal ou QR Code · 1 do WhatsApp");
    expect($('[data-cartao="solicitacoes"] .text-atrasado')).not.toBeNull();
    expect(href('[data-numero-painel="solicitacoes"]')).toBe(URL_SOLICITACOES);
    render(createElement(SecaoAtencao, { d: { ...D, solicitacoes: 1, origem: { portal: 1, whatsapp: 0 }, urgentes: 0, solicitacaoId: "s9" }, verSolicitacoes: true }));
    expect(href('[data-numero-painel="solicitacoes"]')).toBe("/solicitacoes?id=s9");
    expect($('[data-cartao="solicitacoes"] .text-atrasado')).toBeNull();
  });

  it("sem nada pendente, os números ficam neutros e dizem que está em dia; sem a triagem, só as atrasadas", () => {
    render(createElement(SecaoAtencao, { d: { atrasadas: 0, maiorAtraso: 0, solicitacoes: 0, origem: { portal: 0, whatsapp: 0 } }, verSolicitacoes: false }));
    expect($('[data-cartao="atrasadas"] .text-atrasado')).toBeNull();
    expect(txt($('[data-cartao="atrasadas"]'))).toBe("0 Atividades atrasadas Nenhuma atividade fora do prazo");
    expect($('[data-cartao="solicitacoes"]')).toBeNull();
  });

  it("tudo zerado: cartões baixos, que ainda abrem a lista; com um pendente, voltam os altos", () => {
    const ZERO = { atrasadas: 0, maiorAtraso: 0, solicitacoes: 0, origem: { portal: 0, whatsapp: 0 } };
    render(createElement(SecaoAtencao, { d: ZERO, verSolicitacoes: true }));
    expect(caixa.querySelectorAll("[data-cartao-baixo]")).toHaveLength(2);
    expect(href('[data-numero-painel="solicitacoes"]')).toBe(URL_SOLICITACOES);
    expect(txt($('[data-cartao="solicitacoes"]'))).toBe("0 Solicitações aguardando triagem Nenhuma solicitação nova");
    render(createElement(SecaoAtencao, { d: { ...ZERO, solicitacoes: 1, origem: { portal: 1, whatsapp: 0 } }, verSolicitacoes: true }));
    expect(caixa.querySelector("[data-cartao-baixo]")).toBeNull();
    render(createElement(SecaoAtencao, { d: { ...ZERO, prazoHoje: 1 }, verSolicitacoes: true }));
    expect(caixa.querySelector("[data-cartao-baixo]")).toBeNull();
  });

  it("lapidação: ao lado de outra pendência, o zero não repete em texto que não há nada; a não iniciada cabe numa linha", () => {
    render(createElement(SecaoAtencao, { d: { ...D, atrasadas: 0, maiorAtraso: 0, solicitacoes: 0, naoIniciadas: 8 }, verSolicitacoes: true }));
    expect(txt($('[data-cartao="atrasadas"]'))).toBe("0 Atividades atrasadas");
    expect(txt($('[data-cartao="solicitacoes"]'))).toBe("0 Solicitações aguardando triagem");
    expect(txt($('[data-cartao="nao-iniciadas"]'))).toBe("8 Não iniciadas no horário Agendadas para hoje");
    expect(href('[data-numero-painel="atrasadas"]')).toBe("/atividades?atrasadas=1&sort=agendamento&dir=asc");
  });

  it("o urgente do dia só aparece quando existe, e cada número abre a lista da mesma regra", () => {
    const urgente = { naoIniciadas: 3, prazoHoje: 2, paradas: { total: 4, motivos: [{ motivo: "Sem acesso", quantidade: 1 }, { motivo: "Falta de peça/material", quantidade: 3 }] }, esperando: { total: 1, conversaId: "c1" }, orcamentosParados: 2 };
    render(createElement(SecaoAtencao, { d: { ...D, ...urgente }, verSolicitacoes: true }));
    expect([...caixa.querySelectorAll("[data-cartao]")].map((c) => c.getAttribute("data-cartao"))).toEqual(["atrasadas", "nao-iniciadas", "paradas", "esperando", "prazo-hoje", "orcamentos-parados", "solicitacoes"]);
    expect(href('[data-numero-painel="nao-iniciadas"]')).toBe("/atividades?passouHorario=1&sort=agendamento&dir=asc");
    expect(href('[data-numero-painel="paradas"]')).toBe("/atividades?pendencia=impedimento&arquivadas=1");
    expect(href('[data-numero-painel="prazo-hoje"]')).toBe("/ordens?prazo=hoje&periodo=todos");
    expect(href('[data-numero-painel="esperando"]')).toBe("/atendimento?c=c1");
    expect(href('[data-numero-painel="orcamentos-parados"]')).toBe("/orcamentos?semResposta=7&periodo=todos");
    expect(txt($('[data-cartao="orcamentos-parados"]'))).toBe("2 Orçamentos sem resposta Enviados há 7 dias ou mais");
    expect(txt($('[data-cartao="paradas"]'))).toBe("4 Atividades paradas Falta de peça/material: 3 · Sem acesso: 1");
    render(createElement(SecaoAtencao, { d: { ...D, naoIniciadas: 0, prazoHoje: 0, paradas: { total: 0, motivos: [] }, esperando: { total: 0, conversaId: null }, orcamentosParados: 0 }, verSolicitacoes: true }));
    expect(caixa.querySelectorAll("[data-cartao]")).toHaveLength(2);
  });

  it("os textos: singular e plural; só os canais com alguma solicitação", () => {
    expect(textoMaiorAtraso(1)).toBe("Maior atraso: 1 dia");
    expect(textoOrigens({ portal: 0, whatsapp: 4 })).toBe("4 do WhatsApp");
    expect(textoOrigens({ portal: 1, whatsapp: 0 })).toBe("1 do portal ou QR Code");
  });
});

describe("Operação do dia (Painel operacional)", () => {
  const at = (id: string, hora: string | null, situacao: string, extra: object = {}) => ({
    id, osId: `os-${id}`, numero: `OS-${id}`, cliente: `Cliente ${id}`, titulo: "Preventiva", situacao,
    inicio: hora ? `2026-12-18T${hora}:00-03:00` : null, semHorario: !hora, duracaoMin: 60, tecnicoIds: [`t${id}`], ...extra,
  });
  const DIA = {
    dia: "2026-12-18", hoje: "2026-12-18",
    atividades: [
      at("1", "08:00", "CONCLUIDA"), at("2", "08:00", "EM_ANDAMENTO"), at("3", "08:00", "AGENDADA"), at("4", "08:00", "AGENDADA"),
      at("5", "13:30", "CANCELADA"), at("6", null, "PENDENTE"),
    ],
    tecnicos: { t1: { nome: "Lucas Pereira", foto: null }, t2: { nome: "Ana Souza", foto: null } },
  };

  it("à esquerda: o dia com as setas, X de Y concluídas (sem as canceladas) e a contagem por situação", () => {
    render(createElement(SecaoOperacao, { d: DIA as any, verCalendario: true }));
    expect(txt($("[data-dia]"))).toBe("18 Dezembro Hoje, sexta-feira");
    expect(href("[data-dia-anterior]")).toBe("/dashboard?dia=2026-12-17");
    expect(href("[data-dia-seguinte]")).toBe("/dashboard?dia=2026-12-19");
    expect(txt($("[data-concluidas]"))).toBe("1 de 5 atividades concluídas");
    expect(txt($('[data-situacao-contagem="AGENDADA"]'))).toBe("Agendada 3"); // a sem executor conta como agendada
    expect(txt($('[data-situacao-contagem="IMPEDIDA"]'))).toBe("Impedida 0");
    expect($("[data-barra-dia]").children).toHaveLength(4);
    expect(href('[data-link-secao="operacao"]')).toBe("/calendario?view=semanal&ano=2026&mes=12&dia=18");
  });

  it("à direita: por horário, o mesmo horário junto ('em paralelo', com os rostos), sem horário no fim; cada linha abre a OS", () => {
    render(createElement(SecaoOperacao, { d: DIA as any, verCalendario: false }));
    expect([...caixa.querySelectorAll("[data-faixa]")].map((f) => f.getAttribute("data-faixa"))).toEqual(["8 h", "13 h", "Sem horário"]);
    const grupo = $('[data-grupo-paralelo="4"]');
    expect(txt(grupo).startsWith("4 atividades em paralelo")).toBe(true);
    expect(txt(grupo)).toContain("+1");
    expect(grupo.querySelectorAll("[data-atividade-painel]")).toHaveLength(4);
    expect(href('[data-atividade-painel="1"]')).toBe("/ordens/os-1");
    // 24/12: no celular a linha diz quem executa (no computador, lg:hidden: fica como era)
    expect(txt($('[data-atividade-painel="1"]'))).toBe("08:00 ~09:00 Preventiva Cliente 1 · OS-1 Lucas Pereira Concluída");
    expect($('[data-atividade-painel="1"] [data-quem-executa]')!.className).toContain("lg:hidden");
    expect($('[data-link-secao="operacao"]')).toBeNull();
    expect(txt(caixa)).not.toContain("R$");
  });

  it("a situação de cada linha é um selo com a bolinha na cor da barra (como no Início do Field)", () => {
    render(createElement(SecaoOperacao, { d: DIA as any, verCalendario: false }));
    const selo = $('[data-atividade-painel="1"] [data-situacao]');
    expect(selo.getAttribute("data-situacao")).toBe("CONCLUIDA");
    expect(selo.className).toContain("rounded-full");
    expect(txt(selo)).toBe("Concluída");
    const bolinha = selo.querySelector("span[aria-hidden]") as HTMLElement;
    const barra = $('[data-atividade-painel="1"] > span[aria-hidden]') as HTMLElement;
    expect(bolinha.style.background).not.toBe("");
    expect(bolinha.style.background).toBe(barra.style.background);
  });

  it("outro dia: o título do dia muda e as setas seguem; sem atividade, uma linha só", () => {
    render(createElement(SecaoOperacao, { d: { ...DIA, dia: "2026-12-21", atividades: [] } as any, verCalendario: false }));
    expect(txt($("[data-dia]"))).toBe("21 Dezembro Segunda-feira");
    expect(href("[data-dia-anterior]")).toBe("/dashboard?dia=2026-12-20");
    expect(txt($("[data-concluidas]"))).toBe("0 de 0 atividades concluídas");
    expect(txt($("[data-lista-dia]"))).toBe("Nenhuma atividade neste dia.");
    act(() => raiz.render(createElement(SecaoOperacao, { d: { ...DIA, dia: "2026-12-19" } as any, verCalendario: false })));
    expect(href("[data-dia-anterior]")).toBe("/dashboard");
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
      createElement(SecaoReceberPagar, { d: { receber: LADO, pagar: LADO, aFaturar: null, amanha: AMANHA }, novaReceita: null, novaDespesa: null })) }));
    const botao = $('[data-acao="ocultar-valores"]');
    expect(txt(botao)).toBe("Ocultar valores");
    act(() => botao.click());
    expect(txt(botao)).toBe("Mostrar valores");
    const rs = [...caixa.querySelectorAll("[data-rs]")];
    expect(rs.length).toBe(8);
    for (const r of rs) expect(txt(r)).toBe(VALOR_OCULTO);
    expect(txt(caixa)).not.toMatch(/\d,\d\d/);
    expect(valoresOcultos(document.cookie.split("; ").find((c) => c.startsWith(COOKIE_OCULTAR_VALORES))!.split("=")[1], "u1")).toBe(true);
    act(() => botao.click());
    expect(txt($('[data-cartao="receber-vencidos"]'))).toContain("16.320,00");
  });

  it("a página já nasce escondida quando o cookie diz (sem piscar o número)", () => {
    render(createElement(ValoresDoPainel, { usuarioId: "u1", iniciais: true,
      children: createElement(SecaoReceberPagar, { d: { receber: LADO, pagar: LADO, aFaturar: null, amanha: AMANHA }, novaReceita: null, novaDespesa: null }) }));
    expect(txt(caixa)).not.toContain("16.320");
    expect(caixa.querySelector("[data-valores-ocultos]")).not.toBeNull();
  });
});

describe("Saldo em contas", () => {
  const conta = (id: string, saldo: number) => ({ id, nome: `Conta ${id}`, codigoBanco: null, banco: null, bancoNome: "Banco Exemplo", saldo });

  const SEM_CONTA = "/financeiro/extrato?contas=branco&ate=2026-12-18";

  it("o total abre as contas; o que está sem conta é 'Sem conta definida', apagado, e abre o extrato desses lançamentos", () => {
    render(createElement(SecaoSaldo, { d: { total: 110540, emBranco: -57600, hrefSemConta: SEM_CONTA, contas: [conta("c1", 168140)] }, verExtrato: true } as any));
    expect(href('[data-numero-painel="saldo-total"]')).toBe("/financeiro/contas-financeiras");
    expect(href('[data-conta-painel="c1"] a')).toBe("/financeiro/contas-financeiras/c1");
    const semConta = $('[data-conta-painel="sem-conta"] a');
    expect(txt(semConta)).toBe("Sem conta definida -R$ 57.600,00");
    expect(semConta.getAttribute("href")).toBe(SEM_CONTA);
    expect(semConta.className).toContain("text-ink-muted");
    expect(txt(caixa)).not.toContain("Em branco");
  });

  it("o link leva ao extrato só dos lançamentos sem conta, de sempre até hoje (a mesma soma do saldo)", async () => {
    const { hrefLancamentosSemConta } = await import("@/lib/dashboard/visao-geral");
    const { CONTA_EM_BRANCO, contasEscolhidas } = await import("@/lib/financeiro/extrato");
    const { lerPeriodo } = await import("@/lib/periodo");
    const h = hrefLancamentosSemConta("2026-12-18");
    expect(h).toBe(SEM_CONTA);
    expect([...contasEscolhidas(params(h).contas, [{ id: "c1", ativo: true }])]).toEqual([CONTA_EM_BRANCO]);
    expect(lerPeriodo(params(h), new Date("2026-12-18T15:00:00Z")).dias).toEqual({ de: null, ate: "2026-12-18" });
  });

  it("sem movimento sem conta, sem a linha; sem o fluxo de caixa, nem a conta nem o sem conta abrem o extrato", () => {
    render(createElement(SecaoSaldo, { d: { total: 100, emBranco: 0, hrefSemConta: SEM_CONTA, contas: [conta("c1", 100)] }, verExtrato: false } as any));
    expect($('[data-conta-painel="sem-conta"]')).toBeNull();
    expect($('[data-conta-painel="c1"] a')).toBeNull();
    act(() => raiz.render(createElement(SecaoSaldo, { d: { total: 50, emBranco: -50, hrefSemConta: SEM_CONTA, contas: [conta("c1", 100)] }, verExtrato: false } as any)));
    expect(txt($('[data-conta-painel="sem-conta"]'))).toBe("Sem conta definida -R$ 50,00");
    expect($('[data-conta-painel="sem-conta"] a')).toBeNull();
  });

  it("empresa sem conta: o valor total vem do que está sem conta definida, com o botão de cadastrar para quem pode", () => {
    const d = { total: 1250.5, emBranco: 1250.5, hrefSemConta: SEM_CONTA, contas: [] };
    render(createElement(SecaoSaldo, { d, verExtrato: true, podeCadastrar: true } as any));
    expect(txt($('[data-conta-painel="sem-conta"] a'))).toBe("Sem conta definida R$ 1.250,50");
    expect(href("[data-nova-conta-painel]")).toBe("/financeiro/contas-financeiras?novo=1");
    expect(txt(caixa)).toContain("Nenhuma conta cadastrada.");
    // Quem só olha não recebe o botão; a empresa que começou ontem não tem a linha zerada
    act(() => raiz.render(createElement(SecaoSaldo, { d: { ...d, total: 0, emBranco: 0 }, verExtrato: true } as any)));
    expect($("[data-nova-conta-painel]")).toBeNull();
    expect($("[data-contas-painel]")).toBeNull();
  });

  it("conciliações pendentes: o selo de cada conta com extrato importado, abrindo as pendentes dela; sem extrato, sem selo", () => {
    const d = { total: 300, emBranco: 0, hrefSemConta: SEM_CONTA, contas: [
      { ...conta("c1", 100), pendencias: 3 }, { ...conta("c2", 100), pendencias: 1 }, { ...conta("c3", 100), pendencias: 0 }, { ...conta("c4", 100), pendencias: null },
    ] };
    render(createElement(SecaoSaldo, { d, verExtrato: true } as any));
    expect(txt($('[data-conta-painel="c1"] [data-pendencias-painel]'))).toBe("3 conciliações pendentes");
    expect(href('[data-abrir-pendencias-painel="c1"]')).toBe("/financeiro/contas-financeiras/c1?aba=pendentes");
    expect(txt($('[data-conta-painel="c2"] [data-pendencias-painel]'))).toBe("1 conciliação pendente");
    expect(txt($('[data-conta-painel="c3"] [data-pendencias-painel]'))).toBe("Conciliação em dia");
    expect($('[data-conta-painel="c4"] [data-pendencias-painel]')).toBeNull();
    // o link da conta continua sendo o primeiro (abre a conta) e não envolve o selo
    expect(href('[data-conta-painel="c1"] a')).toBe("/financeiro/contas-financeiras/c1");
    expect($('[data-conta-painel="c1"] > a [data-pendencias-painel]')).toBeNull();
    // sem o fluxo de caixa: o selo aparece, mas não abre nada
    act(() => raiz.render(createElement(SecaoSaldo, { d, verExtrato: false } as any)));
    expect(txt($('[data-conta-painel="c1"] [data-pendencias-painel]'))).toBe("3 conciliações pendentes");
    expect($('[data-abrir-pendencias-painel="c1"]')).toBeNull();
  });
});

describe("eixo Y dos gráficos", () => {
  /** O eixo tem a mesma altura da área das barras e cada rótulo fica na altura (top %) de uma linha de grade */
  function alinhado(raizGrafico: Element) {
    const eixo = raizGrafico.querySelector("[data-eixo-y]") as HTMLElement;
    const area = raizGrafico.querySelector("[data-area-grafico]") as HTMLElement;
    expect(eixo.className).toContain("h-48");
    expect(area.className).toContain("h-48");
    expect(eixo.className).toContain("self-start");
    const rotulos = [...eixo.querySelectorAll("span")].map((s) => s.style.top);
    const grades = [...area.querySelectorAll("[data-grade]")].map((g) => (g as HTMLElement).style.top);
    expect(rotulos.length).toBeGreaterThan(2);
    expect(rotulos).toEqual(grades);
    return { eixo, rotulos };
  }

  it("Faturamento: o 0 na linha de base e o topo na linha de cima", () => {
    const meses = Array.from({ length: 12 }, (_, i) => ({ mes: `2026-${String(i + 1).padStart(2, "0")}`, valor: i < 6 ? 0 : 27000 + i * 1000 }));
    render(createElement(GraficoFaturamento, { meses, mesAtual: "2026-12" }));
    const { eixo, rotulos } = alinhado($("[data-grafico-faturamento]"));
    const zero = [...eixo.querySelectorAll("span")].find((s) => s.textContent === "0") as HTMLElement;
    expect(zero.style.top).toBe("100%");
    expect(rotulos).toContain("0%");
  });

  it("Fluxo de caixa: com recebimentos, pagamentos e saldo, os rótulos e as grades coincidem", () => {
    const dias = Array.from({ length: 14 }, (_, i) => ({
      dia: `2026-12-${String(12 + i).padStart(2, "0")}`, recebimentos: i % 3 === 0 ? 4000 : 0, pagamentos: i % 4 === 0 ? 2500 : 0,
      transferenciasEntrada: 0, transferenciasSaida: 0, saldoFinal: 10000 + i * 300, movimentos: 1, ehHoje: i === 6, futuro: i > 6,
    }));
    render(createElement(GraficoFluxoPainel, { dias } as any));
    alinhado($("[data-grafico-fluxo-painel]"));
    expect(caixa.querySelectorAll('[data-barra="recebimentos"]')).toHaveLength(14);
  });
});

describe("Fluxo de caixa diário", () => {
  it("em cima do gráfico, as receitas e as despesas da semana, cada uma com o Extrato dela", () => {
    render(createElement(SecaoFluxo, { d: { dias: [], semana: { de: "2026-12-28", ate: "2027-01-03", receitas: 202443.17, despesas: 0 } } }));
    expect(txt($("[data-semana-painel]"))).toBe("Nesta semana, 28/12 a 03/01 R$ 202.443,17 Receitas R$ 0,00 Despesas");
    expect(href('[data-numero-painel="semana-receitas"]')).toBe("/financeiro/extrato?periodo=semana&tipo=RECEITA");
    expect(href('[data-numero-painel="semana-despesas"]')).toBe("/financeiro/extrato?periodo=semana&tipo=DESPESA");
  });
});

describe("Faturamento", () => {
  it("uma barra por mês, cada uma abre o faturado do mês; o mês atual em destaque no eixo", () => {
    const meses = Array.from({ length: 12 }, (_, i) => ({ mes: `2026-${String(i + 1).padStart(2, "0")}`, valor: i < 6 ? 0 : 30000 + i * 1000 }));
    render(createElement(GraficoFaturamento, { meses, mesAtual: "2026-12" }));
    expect(caixa.querySelectorAll("[data-mes-painel]")).toHaveLength(12);
    expect(href('[data-mes-painel="2026-07"]')).toBe("/financeiro/relatorios/vendas-relacao?mes=2026-07");
  });

  it("o mês até hoje contra o anterior até o mesmo dia, cada valor com a lista dele", () => {
    const d = (atual: number, anterior: number) => ({
      ano: 2027, mesAtual: "2027-01", meses: [],
      atual: { de: "2027-01-01", ate: "2027-01-24", valor: atual }, anterior: { de: "2026-12-01", ate: "2026-12-24", valor: anterior },
    });
    render(createElement(SecaoFaturamento, { d: d(1100, 1000) } as any));
    expect(txt($("[data-mes-contra-anterior]"))).toMatch(/1\.100,00.*Janeiro até hoje.*10% acima · Dezembro até o dia 24 ?:.*1\.000,00/);
    expect(href('[data-numero-painel="vendas-mes"]')).toBe("/financeiro/relatorios/vendas-relacao?de=2027-01-01&ate=2027-01-24");
    expect(href('[data-numero-painel="vendas-mes-anterior"]')).toBe("/financeiro/relatorios/vendas-relacao?de=2026-12-01&ate=2026-12-24");
    render(createElement(SecaoFaturamento, { d: d(500, 1000) } as any));
    expect(txt($("[data-variacao-vendas]"))).toContain("50% abaixo");
    // A empresa que começou ontem: sem venda no mês anterior, sem porcentagem
    render(createElement(SecaoFaturamento, { d: d(500, 0) } as any));
    expect(caixa.querySelector("[data-variacao-vendas]")).toBeNull();
  });

  it("os dias comparados: o mês anterior mais curto, o dia 1º do mês e o do ano", () => {
    expect(mesContraAnterior("2026-12-24")).toEqual({ atual: { de: "2026-12-01", ate: "2026-12-24" }, anterior: { de: "2026-11-01", ate: "2026-11-24" } });
    expect(mesContraAnterior("2026-03-31").anterior).toEqual({ de: "2026-02-01", ate: "2026-02-28" });
    expect(mesContraAnterior("2028-03-30").anterior).toEqual({ de: "2028-02-01", ate: "2028-02-29" });
    expect(mesContraAnterior("2027-01-01")).toEqual({ atual: { de: "2027-01-01", ate: "2027-01-01" }, anterior: { de: "2026-12-01", ate: "2026-12-01" } });
    expect([textoVariacao(1000, 1000), textoVariacao(1083, 1000), textoVariacao(0, 1000), textoVariacao(5, 0)]).toEqual(["Igual", "8,3% acima", "100% abaixo", null]);
  });
});

describe("Equipe hoje", () => {
  const linha = (extra: object) => ({ chave: "t1", nome: "Lucas Pereira", equipe: "Alfa", concluidas: 1, total: 3, aoVivoDesde: null, atual: null, ...extra });

  it("no celular a tabela dá lugar a um cartão por técnico, que abre a OS atual", () => {
    render(createElement(SecaoEquipe, { d: { total: 2, outros: 0, linhas: [
      linha({ atual: { osId: "os1", numero: "OS-1242", cliente: "Hospital", emAndamento: true, hora: "08:00" } }),
      linha({ chave: "t2", nome: "Thiago Barros" }),
    ] } } as any));
    expect($("[data-tabela-equipe]")!.className).toContain("max-sm:hidden");
    expect($("[data-cartoes-equipe]")!.className).toContain("sm:hidden");
    const [c1, c2] = [...caixa.querySelectorAll("[data-cartao-equipe]")];
    expect(c1.querySelector("a")!.getAttribute("href")).toBe("/ordens/os1");
    for (const t of ["Lucas Pereira", "1 de 3 concluídas", "OS-1242", "Hospital", "Em execução desde 08:00"]) expect(txt(c1)).toContain(t);
    expect(c2.querySelector("a")).toBeNull();
  });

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

  it("o técnico com visita na mão e o app calado: há quanto tempo está sem sinal, na tabela e no cartão", () => {
    render(createElement(SecaoEquipe, { d: { total: 1, outros: 0, linhas: [linha({ semSinal: "Sem sinal há 1 h 20 min" })] } } as any));
    expect([...caixa.querySelectorAll("[data-sem-sinal]")].map((x) => txt(x))).toEqual(["Sem sinal há 1 h 20 min", "Sem sinal há 1 h 20 min"]);
  });

  it("a visita que passou da hora: o atraso ao lado do horário, na tabela e no cartão, e o número da OS não quebra", () => {
    render(createElement(SecaoEquipe, { d: { total: 1, outros: 0, linhas: [
      linha({ atraso: "Não iniciada há 40 min", atual: { osId: "os1", numero: "OS-1242", cliente: "Hospital", emAndamento: false, hora: "10:00" } }),
    ] } } as any));
    expect([...caixa.querySelectorAll("[data-nao-iniciada]")].map((x) => txt(x))).toEqual(["Não iniciada há 40 min", "Não iniciada há 40 min"]);
    expect(txt($("[data-cartao-equipe]"))).toContain("10:00 · Não iniciada há 40 min");
    expect($("[data-cartao-equipe] .whitespace-nowrap")?.textContent).toBe("OS-1242");
  });

  it("em outra visita, a seguinte atrasada em uma segunda linha, que abre a OS dela", () => {
    render(createElement(SecaoEquipe, { d: { total: 1, outros: 0, linhas: [linha({
      atual: { osId: "os1", numero: "OS-1909", cliente: "Clínica", emAndamento: true, hora: "09:20" },
      seguinteAtrasada: { osId: "os2", numero: "OS-1910", cliente: "Padaria", atraso: "Não iniciada há 35 min" },
    })] } } as any));
    const cartao = $("[data-cartao-equipe]");
    expect([...cartao.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/ordens/os1", "/ordens/os2"]);
    expect(txt($("[data-seguinte-atrasada]"))).toBe("OS-1910 Padaria Não iniciada há 35 min");
    expect($("[data-seguinte-atrasada]").className).toContain("min-h-11");
    const tabela = $("[data-linha-equipe]");
    expect([...tabela.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/ordens/os1", "/ordens/os2"]);
    expect(txt(tabela.querySelector("td:last-child"))).toBe("em execução desde 09:20 Não iniciada há 35 min");
  });

  it("sem atividade hoje: uma linha só", () => {
    render(createElement(SecaoEquipe, { d: { total: 0, outros: 0, linhas: [] } } as any));
    expect(txt($('[data-bloco="equipe"]'))).toBe("Equipe hoje Nenhuma atividade hoje.");
  });
});

describe("Vence nos próximos dias", () => {
  it("cada item com a data (sem virar o dia; com o ano curto fora do mês corrente) e o link para o registro", () => {
    render(createElement(SecaoVencimentos, { d: { total: 2, hoje: "2026-12-18", itens: [
      { fonte: "veiculos", data: "2026-12-30", titulo: "Seguro ABC-1234", detalhe: null, href: "/veiculos/v1" },
      { fonte: "contratos", data: "2027-02-14", titulo: "Contrato CT-38", detalhe: "Clínica Vitta", href: "/contratos/ct38" },
    ] } } as any));
    const itens = [...caixa.querySelectorAll("[data-vencimento]")];
    expect(itens.map((i) => i.getAttribute("href"))).toEqual(["/veiculos/v1", "/contratos/ct38"]);
    expect(txt(itens[0])).toBe("30/12 Seguro ABC-1234");
    expect(txt(itens[1])).toBe("14/02/27 Contrato CT-38 Clínica Vitta");
    expect($("[data-ver-vencimentos]")).toBeNull();
  });

  it("mais do que cabe: 'Ver todos' abre as Pendências", () => {
    const item = (i: number) => ({ fonte: "pmoc", data: `2026-12-2${i}`, titulo: `PMOC ${i}`, detalhe: null, href: `/pmoc/p${i}` });
    render(createElement(SecaoVencimentos, { d: { total: 9, hoje: "2026-12-18", itens: [0, 1, 2, 3, 4, 5].map(item) } } as any));
    expect(caixa.querySelectorAll("[data-vencimento]")).toHaveLength(6);
    expect($("[data-ver-vencimentos]").textContent).toBe("Ver todos (9)");
    expect(href("[data-ver-vencimentos]")).toBe("/pendencias");
  });

  it("a data: dd/mm no mês corrente, dd/mm/aa nos outros", async () => {
    const { dataVencimento } = await import("@/lib/dashboard/visao-geral");
    expect(dataVencimento("2026-12-31", "2026-12-18")).toBe("31/12");
    expect(dataVencimento("2027-01-05", "2026-12-18")).toBe("05/01/27");
    expect(dataVencimento("2026-11-30", "2026-12-18")).toBe("30/11/26");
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

  it("Alt+T abre a transferência; sem a permissão, com o foco num campo ou com o Nova da própria tela, não", async () => {
    const fetchDeAntes = globalThis.fetch;
    const pedir = vi.fn(async () => Response.json({ erro: "x" }, { status: 500 }));
    globalThis.fetch = pedir as any;
    const altT = (alvo: EventTarget = document.body) => act(async () => { alvo.dispatchEvent(new KeyboardEvent("keydown", { key: "t", code: "KeyT", altKey: true, bubbles: true, cancelable: true })); });
    try {
      render(createElement(NovoRegistro, { itens: ["pagar"] }));
      await altT();
      expect(pedir).not.toHaveBeenCalled();
      render(createElement(NovoRegistro, { itens: ["transferencia"] }));
      const campo = document.body.appendChild(document.createElement("input"));
      campo.focus(); await altT(campo); campo.remove();
      const nova = document.body.appendChild(document.createElement("button"));
      nova.setAttribute("data-nova", "menu"); await altT(); nova.remove();
      expect(pedir).not.toHaveBeenCalled();
      await altT();
      expect(pedir).toHaveBeenCalledTimes(1);
      expect(pedir).toHaveBeenCalledWith("/api/financeiro/transferencias");
    } finally { globalThis.fetch = fetchDeAntes; }
  });

  it("Novo › Transferência abre a gaveta no próprio painel e escreve a descrição pelas contas", async () => {
    const fetchDeAntes = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => Response.json({ contas: [
      { id: "a", nome: "Banco Fictício", ativo: true, saldo: 100 }, { id: "b", nome: "Caixa", ativo: true, saldo: 0 },
    ] })) as any;
    try {
      render(createElement(NovoRegistro, { itens: ["receber", "transferencia"] }));
      act(() => $('[data-acao="novo-painel"]').click());
      await act(async () => { (document.querySelector('[data-item="novo-transferencia"]') as HTMLElement).click(); });
      // A gaveta baixa só quando pedida
      await vi.waitFor(async () => { await act(async () => {}); expect(document.querySelector("[data-campo-origem]")).not.toBeNull(); }, { timeout: 20_000 });
      const campo = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
      const escolher = (s: string, v: string) => act(() => {
        const el = campo<HTMLSelectElement>(s);
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v);
        el.dispatchEvent(new Event("change", { bubbles: true }));
      });
      const descricao = () => campo<HTMLInputElement>("[data-campo-descricao]").value;
      escolher("[data-campo-origem]", "a"); escolher("[data-campo-destino]", "b");
      expect(descricao()).toBe("Origem: Banco Fictício / Destino: Caixa");
      act(() => {
        const el = campo<HTMLInputElement>("[data-campo-descricao]");
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, "Reserva");
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
      escolher("[data-campo-destino]", "");
      expect(descricao()).toBe("Reserva"); // a escrita pela pessoa fica
    } finally { globalThis.fetch = fetchDeAntes; }
  });

  it("o bloco A receber cria a venda, como no Conta Azul; sem Orçamentos no perfil ou no plano, cria a receita", () => {
    const pagina = ler("app/(dashboard)/financeiro/page.tsx");
    expect(pagina).toContain('novaReceita={acao("venda", "Nova venda") ?? acao("receber", "Nova receita")}');
    expect(pagina).toContain('venda: podeVer("orcamentos", "criar") && podeVer("orcamentos", "aprovar") && empresaTemModulo(desligados, "orcamentos") && gravaAqui');
    // a mesma permissão da tela de destino
    expect(ler("app/(dashboard)/orcamentos/novo/page.tsx")).toContain('"orcamentos", "criar"');
  });

  it("o título do gráfico de vendas fica só com o nome e o ⋮; a Nova fatura vai no menu, só para quem pode faturar", () => {
    const zero = { de: "2026-12-01", ate: "2026-12-18", valor: 0 };
    const d = { ano: 2026, mesAtual: "2026-12", meses: [], atual: zero, anterior: zero } as any;
    render(createElement(SecaoFaturamento, { d, menu: [{ id: "nova-fatura", rotulo: "Nova fatura", href: "/financeiro/faturas/nova" }] } as any));
    expect($('[data-link-secao="faturamento"]')).toBeNull();
    expect(txt(caixa)).not.toContain("Nova fatura");
    expect(ler("app/(dashboard)/financeiro/page.tsx")).toMatch(/podeVer\("financeiro", "medicoes"\) && gravaAqui \? \[\{ id: "nova-fatura"/);
  });

  it("a implantação é uma faixa fina, sem barra de progresso", () => {
    render(createElement(DestaqueImplantacao, { progresso: { feitas: 6, total: 7, pct: 86, proxima: { titulo: "Empresa e configurações" } } as any }));
    expect(txt($("[data-implantacao-destaque]"))).toBe("Implantação: 6 de 7 etapas concluídas · Próxima: Empresa e configurações Continuar implantação");
    expect(caixa.querySelector('[role="progressbar"]')).toBeNull();
  });

  it("o título Início abre a tela; as faixas e os Primeiros passos vêm depois", () => {
    const op = ler("app/(dashboard)/dashboard/page.tsx");
    const titulo = op.indexOf("data-painel-titulo");
    for (const depois of ["<ConviteNotificacoes", "<DestaqueImplantacao", "<PrimeirosPassos"]) expect(op.lastIndexOf(depois), depois).toBeGreaterThan(titulo);
  });

  it("o Novo fica na barra de cima, em todas as telas: os painéis não repetem o botão", () => {
    expect(ler("components/layout/header.tsx")).toContain("<NovoDoTopo />");
    for (const p of ["app/(dashboard)/dashboard/page.tsx", "app/(dashboard)/financeiro/page.tsx"]) expect(ler(p)).not.toContain("NovoRegistro");
  });

  it("fonte: o Painel operacional não tem R$ (nem as seções de valor, nem o Ocultar valores); o financeiro tem", () => {
    const op = ler("app/(dashboard)/dashboard/page.tsx");
    expect(op).not.toMatch(/SecaoReceberPagar|SecaoSaldo|SecaoFluxo|SecaoFaturamento|BotaoOcultarValores|ValoresDoPainel|formatarMoeda|R\$/);
    for (const f of ["components/dashboard/operacao-dia.tsx", "lib/dashboard/operacao-dia.ts"]) expect(ler(f), f).not.toMatch(/<Rs\b|formatarMoeda|R\$/);
    const fin = ler("app/(dashboard)/financeiro/page.tsx");
    expect(fin).toContain("<BotaoOcultarValores />");
    // os cards antigos (ícone colorido, título em maiúsculas) e o "Entradas × Saídas" saíram
    expect(fin).not.toMatch(/uppercase|lucide-react|GraficoEntradasSaidas|resumoFinanceiro/);
  });

  it("fonte: sem Frivo IA, sem saudação, sem ponto colorido; gráficos sem animação nem gradiente", () => {
    for (const pagina of [ler("app/(dashboard)/dashboard/page.tsx"), ler("app/(dashboard)/financeiro/page.tsx")]) {
      expect(pagina).not.toMatch(/FrivoIA|frivo-ia/);
      expect(pagina).not.toMatch(/Bom dia|Boa tarde|Boa noite|Olá/);
    }
    for (const f of ["components/dashboard/secoes.tsx", "components/dashboard/ui.tsx"]) expect(ler(f), f).not.toMatch(/data-ponto|rounded-full bg-(ok|atrasado|alerta)/);
    const graficos = ler("components/dashboard/graficos.tsx");
    expect(graficos).not.toMatch(/animate-|transition|linearGradient|gradient-to/);
  });
});

describe("Saldo previsto no topo do Painel financeiro", () => {
  const d = { valor: -1250.5, mes: "2027-01", ate: "2027-01-31" };
  it("o número, o dia e o link do Fluxo de caixa; negativo em vermelho, e escondido com Ocultar valores", () => {
    render(createElement(SaldoPrevisto, { d }));
    expect(txt($('[data-cartao="saldo-previsto"]'))).toBe("-R$ 1.250,50 Saldo previsto no fim do mês em 31/01");
    expect(href('[data-cartao="saldo-previsto"]')).toBe("/financeiro/fluxo-caixa?mes=2027-01");
    expect($('[data-cartao="saldo-previsto"] span').className).toContain("text-atrasado");
    act(() => raiz.render(createElement(ValoresDoPainel, { usuarioId: "u1", iniciais: true, children: createElement(SaldoPrevisto, { d }) } as any)));
    expect(txt($("[data-saldo-previsto] [data-rs]"))).toBe(txt(Object.assign(document.createElement("i"), { textContent: VALOR_OCULTO })));
  });
});
