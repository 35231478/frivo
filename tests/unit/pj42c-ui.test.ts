// @vitest-environment happy-dom
/**
 * PJ4.2 PR C — as telas, num DOM de verdade (dados fictícios):
 *  16. a gaveta que guarda rascunho pergunta antes de fechar (Esc, clique fora, X) só com mudança não salva; sem a
 *      marca, fecha como sempre; só tabela de preço, produto e serviço têm a marca;
 *  13. o histórico diz "Mostrando os mais recentes" e o "Carregar mais" traz a página seguinte (?ate=), sem repetir;
 *  10/11. a jornada por dias ou em escala; a faixa noturna avisa "termina no dia seguinte"; acima de 44h/10h, um aviso
 *      suave (o porquê na dica);
 *   9. "Não tenho e-mail" no link (some o campo e o código) e, no painel do RH, a confirmação;
 *   6. o painel do RH avisa a jornada em branco no contrato.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, Fragment, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Drawer } from "@/components/ui/drawer";
import { Avisos } from "@/components/ui/avisos";
import { HistoricoCliente } from "@/components/clientes/historico-cliente";
import { JornadaDoColaborador } from "@/components/colaborador/jornada-faixas";
import { VerificarEmail } from "@/components/admissao/campos-admissao";
import { PainelAdmissao } from "@/components/admissao/painel-admissao";
import { AvisosDaAdmissao } from "@/components/admissao/aviso-jornada";
import { CADASTROS } from "@/lib/cadastros/registro";
import { formVazio, type FormAdmissao } from "@/lib/admissao/admissao";
import type { FaixaJornada } from "@/lib/colaborador/jornada";
import type { AdmissaoDoRh } from "@/lib/admissao/admissao-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

let caixa: HTMLDivElement; let root: Root;
const chamadas: { url: string; metodo: string }[] = [];
let resposta: (url: string) => { status: number; dados: any } = () => ({ status: 200, dados: {} });
beforeEach(() => {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  chamadas.length = 0;
  (globalThis as any).fetch = vi.fn(async (url: string, op: any = {}) => {
    chamadas.push({ url: String(url), metodo: op.method ?? "GET" });
    const r = resposta(String(url));
    return { ok: r.status < 400, status: r.status, json: async () => r.dados } as never;
  });
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el, "o elemento existe").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const montar = async (el: any) => { await act(async () => { root.render(createElement(Fragment, null, createElement(Avisos), el)); }); await esperar(); };
const esc = async () => { await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); }); await esperar(); };

/* ───────── 16 ───────── */

describe("PJ4.2 (decisão 16): a gaveta que guarda rascunho pergunta antes de fechar", () => {
  const gaveta = (alteracoesNaoSalvas: boolean | undefined, onFechar: () => void) =>
    createElement(Drawer, { aberto: true, onFechar, titulo: "Editar tabela", alteracoesNaoSalvas, children: createElement("p", null, "Conteúdo") });

  it("com mudança não salva: Esc, X e clique fora perguntam; 'não' fica, 'sim' fecha", async () => {
    const fechou = vi.fn();
    await montar(gaveta(true, fechou));
    await esc();
    expect($("[data-confirmacao]"), "perguntou no Esc").toBeTruthy();
    await clicar($("[data-confirmar-nao]"));
    expect(fechou).not.toHaveBeenCalled();
    await clicar($('button[title="Fechar"]'));
    expect($("[data-confirmacao]"), "perguntou no X").toBeTruthy();
    await clicar($("[data-confirmar-sim]"));
    expect(fechou).toHaveBeenCalledTimes(1);
  });
  it("sem mudança (ou sem a marca): fecha direto, sem perguntar", async () => {
    const fechou = vi.fn();
    await montar(gaveta(false, fechou));
    await esc();
    expect($("[data-confirmacao]")).toBeNull();
    expect(fechou).toHaveBeenCalledTimes(1);
    const outra = vi.fn();
    await montar(gaveta(undefined, outra));
    await clicar($('button[title="Fechar"]'));
    expect($("[data-confirmacao]")).toBeNull();
    expect(outra).toHaveBeenCalledTimes(1);
  });
  it("só tabela de preço, produto e serviço guardam rascunho (as outras gavetas, como sempre)", () => {
    const comMarca = Object.entries(CADASTROS).filter(([, d]) => d.perguntarAoFechar).map(([k]) => k).sort();
    expect(comMarca).toEqual(["produtos", "servicos", "tabelas-preco"]);
  });
});

/* ───────── 13 ───────── */

describe("PJ4.2 (decisão 13): o histórico com 'Carregar mais'", () => {
  const ev = (id: string, dia: number) => ({ id, tipo: "os", titulo: `OS ${id} criada`, quando: new Date(Date.UTC(2026, 10, dia, 12)).toISOString() });
  it("avisa 'Mostrando os mais recentes', carrega a página seguinte pela data e some quando acaba", async () => {
    resposta = (url) => (url.includes("ate=")
      ? { status: 200, dados: { eventos: [ev("b", 10), ev("c", 5)], maisAntigos: false, proximo: null } }
      : { status: 200, dados: { eventos: [ev("a", 20), ev("b", 10)], maisAntigos: true, proximo: new Date(Date.UTC(2026, 10, 10, 12)).toISOString() } });
    await montar(createElement(HistoricoCliente, { clienteId: "c1", ativo: true }));
    expect(txt($("[data-historico-aviso]"))).toBe("Mostrando os mais recentes.");
    expect($$("[data-evento-titulo]").map(txt)).toEqual(["OS a criada", "OS b criada"]);
    await clicar($("[data-carregar-mais]"));
    expect(chamadas.at(-1)!.url).toBe(`/api/clientes/c1/historico?ate=${encodeURIComponent("2026-11-10T12:00:00.000Z")}`);
    expect($$("[data-evento-titulo]").map(txt)).toEqual(["OS a criada", "OS b criada", "OS c criada"]);
    expect($("[data-historico-mais]")).toBeNull();
  });
  it("sem mais antigos: nem aviso nem botão", async () => {
    resposta = () => ({ status: 200, dados: { eventos: [ev("a", 20)], maisAntigos: false, proximo: null } });
    await montar(createElement(HistoricoCliente, { clienteId: "c1", ativo: true }));
    expect($("[data-historico-cliente]")).toBeTruthy();
    expect($("[data-historico-mais]")).toBeNull();
  });
});

/* ───────── 10 e 11 ───────── */

describe("PJ4.2 (decisões 10 e 11): a jornada por dias ou em escala", () => {
  let ultimo: { faixas: FaixaJornada[]; escala: string | null } = { faixas: [], escala: null };
  function Jornada({ faixas: f0, escala: e0 }: { faixas: FaixaJornada[]; escala: string | null }) {
    const [faixas, setFaixas] = useState(f0);
    const [escala, setEscala] = useState(e0);
    ultimo = { faixas, escala };
    return createElement(JornadaDoColaborador, { faixas, onChange: setFaixas, escala, onEscala: setEscala });
  }
  const NOITE: FaixaJornada = { dias: ["SEG", "TER", "QUA", "QUI", "SEX"], entrada: "19:00", saida: "07:00", intervaloInicio: null, intervaloFim: null };

  it("a faixa noturna conta as horas e diz que termina no dia seguinte; acima de 44h e 10h, o aviso suave com a dica", async () => {
    await montar(createElement(Jornada, { faixas: [NOITE], escala: null }));
    expect(txt($("[data-horas-faixa]"))).toBe("12h por dia");
    expect(txt($("[data-faixa-noturna]"))).toBe("· termina no dia seguinte");
    expect(txt($("[data-horas-semana]"))).toBe("60h");
    expect(txt($("[data-aviso-jornada]"))).toContain("60h por semana: acima de 44h. Mais de 10h por dia em Seg, Ter, Qua, Qui, Sex.");
    expect($("[data-aviso-jornada] [role=tooltip]")?.textContent ?? document.body.textContent).toContain("A CLT limita");
    expect($("[data-erro-faixa]")).toBeNull(); // só avisa: nada de erro
  });
  it("a jornada comum de 44h não avisa nem fala de dia seguinte", async () => {
    await montar(createElement(Jornada, { faixas: [{ dias: ["SEG", "TER", "QUA", "QUI"], entrada: "07:30", saida: "17:30", intervaloInicio: "12:00", intervaloFim: "13:00" }, { dias: ["SEX"], entrada: "07:30", saida: "16:30", intervaloInicio: "12:00", intervaloFim: "13:00" }], escala: null }));
    expect(txt($("[data-horas-semana]"))).toBe("44h");
    expect($("[data-aviso-jornada]")).toBeNull();
    expect($("[data-faixa-noturna]")).toBeNull();
  });
  it("Escala: some as faixas e o contador, fica o texto livre; voltar a 'Por dias da semana' devolve as faixas", async () => {
    await montar(createElement(Jornada, { faixas: [NOITE], escala: null }));
    await clicar($('[data-modo-jornada="escala"]'));
    expect(ultimo.escala).toBe("");
    expect($("[data-jornada-faixas]")).toBeNull();
    expect($("[data-contador-jornada]")).toBeNull();
    expect($<HTMLInputElement>("[data-campo-escala]")!.maxLength).toBe(80);
    expect($('[data-modo-jornada="escala"]')!.getAttribute("aria-pressed")).toBe("true");
    await clicar($('[data-modo-jornada="dias"]'));
    expect(ultimo.escala).toBeNull();
    expect($("[data-jornada-faixas]")).toBeTruthy();
    expect(ultimo.faixas).toEqual([NOITE]);
  });
});

/* ───────── 9 e 6 ───────── */

describe("PJ4.2 (decisão 9): 'Não tenho e-mail' no link", () => {
  let ultimo: FormAdmissao = formVazio();
  function Campo({ inicial, confirmado = false }: { inicial: Partial<FormAdmissao>; confirmado?: boolean }) {
    const [form, setForm] = useState<FormAdmissao>({ ...formVazio(), ...inicial });
    ultimo = form;
    return createElement(VerificarEmail, { form, set: (k: any, v: any) => setForm((f) => ({ ...f, [k]: v })), token: "tok", verificado: null, onVerificado: () => {}, semEmailConfirmado: confirmado });
  }
  it("marcar some com o campo e o código (o e-mail digitado sai); desmarcar volta o campo", async () => {
    await montar(createElement(Campo, { inicial: { email: "marina@exemplo.test" } }));
    expect($("[data-campo=email]")).toBeTruthy();
    await clicar($("[data-sem-email] input"));
    expect(ultimo).toMatchObject({ semEmail: true, email: "" });
    expect($("[data-campo=email]")).toBeNull();
    expect($("[data-pedir-codigo]")).toBeNull();
    expect(txt($("[data-sem-email-aguardando]"))).toBe("O RH confirma antes do contrato. Os avisos da empresa chegam pelo celular.");
    await clicar($("[data-sem-email] input"));
    expect(ultimo.semEmail).toBe(false);
    expect($("[data-campo=email]")).toBeTruthy();
  });
  it("confirmado pelo RH: a tela diz", async () => {
    await montar(createElement(Campo, { inicial: { semEmail: true }, confirmado: true }));
    expect(txt($("[data-sem-email-confirmado]"))).toBe("O RH confirmou: admissão sem e-mail.");
  });
});

describe("PJ4.2 (decisões 9 e 6): o painel do RH", () => {
  const ADMISSAO = (extra: Partial<AdmissaoDoRh> = {}): AdmissaoDoRh => ({
    id: "a1", token: "tok-abc", situacao: "PREENCHENDO", situacaoRotulo: "Preenchendo", expiraEm: "2026-11-23T12:00:00.000Z",
    expirado: false, etapa: "DADOS", envios: 1, enviadoEm: "2026-11-16T12:00:00.000Z", enviadoCanal: "LINK", enviadoPara: null,
    abertoEm: "2026-11-16T12:00:00.000Z", consentimentoEm: "2026-11-16T12:00:00.000Z", concluidoEm: null, assinaturaEm: null, assinaturaNome: null,
    assinaturaIp: null, emailVerificado: null, canceladaEm: null, cancelamentoMotivo: null, canceladaPor: null,
    enviadoContadorEm: null, admitidoEm: null, criadoEm: "2026-11-16T12:00:00.000Z", criadoPor: "Ana Souza",
    colaborador: { id: "t1", nome: "Marina Alves", cpf: "52998224725", email: null, telefone: "11988887777", cargo: "Ajudante" },
    documentosEnviados: 0, documentosObrigatorios: 4, semEmail: false, semEmailConfirmadoEm: null, semEmailConfirmadoPor: null,
    semJornadaNoContrato: false, semSalarioNoContrato: false, assinaturas: [], ...extra,
  });
  const props = (admissao: AdmissaoDoRh) => ({ colaborador: { id: "t1", nome: "Marina Alves", cargoId: "g1" }, admissao, cargos: [], validadePadrao: 7 });

  it("sem e-mail aguardando: o painel diz e o RH confirma (com a pergunta)", async () => {
    resposta = () => ({ status: 200, dados: ADMISSAO({ semEmail: true, semEmailConfirmadoEm: "2026-11-16T13:00:00.000Z", semEmailConfirmadoPor: "Ana Souza" }) });
    await montar(createElement(PainelAdmissao, props(ADMISSAO({ semEmail: true }))));
    expect(txt($('[data-painel-sem-email="aguardando"]'))).toBe("Sem e-mail · aguardando a confirmação do RH");
    await clicar($("[data-acao-sem-email]"));
    expect(txt($("[data-confirmacao]"))).toContain("Nenhum acesso ao sistema é criado.");
    await clicar($("[data-confirmar-sim]"));
    expect(chamadas.at(-1)).toEqual({ url: "/api/admissoes/a1/sem-email", metodo: "POST" });
  });
  it("confirmado: quem e quando, sem o botão; com e-mail, a linha de sempre; depois do preenchimento, sem botão", async () => {
    await montar(createElement(PainelAdmissao, props(ADMISSAO({ semEmail: true, semEmailConfirmadoEm: "2026-11-16T13:00:00.000Z", semEmailConfirmadoPor: "Ana Souza" }))));
    expect(txt($('[data-painel-sem-email="confirmado"]'))).toMatch(/^Sem e-mail · confirmado por Ana Souza em 16\/11\/2026 \d{2}:00$/);
    expect($("[data-acao-sem-email]")).toBeNull();
    await montar(createElement(PainelAdmissao, props(ADMISSAO())));
    expect($("[data-painel-sem-email]")).toBeNull();
    await montar(createElement(PainelAdmissao, props(ADMISSAO({ semEmail: true, situacao: "AGUARDANDO_ASSINATURA" }))));
    expect($("[data-acao-sem-email]")).toBeNull();
  });
  it("EQ-03: na lista, o menu da linha tem \"Confirmar sem e-mail\" (a mesma rota da ficha); sem a pendência, não tem", async () => {
    const { AcoesAdmissao } = await import("@/components/admissao/acoes-admissao");
    await montar(createElement(AcoesAdmissao, { admissao: ADMISSAO({ semEmail: true }), abreFicha: false }));
    await clicar($('[data-acao="menu"]'));
    expect(txt($('[data-item="sem-email"]'))).toBe("Confirmar sem e-mail");
    await clicar($('[data-item="sem-email"]'));
    expect(txt($("[data-confirmacao]"))).toContain("Nenhum acesso ao sistema é criado.");
    await clicar($("[data-confirmar-sim]"));
    expect(chamadas.at(-1)).toEqual({ url: "/api/admissoes/a1/sem-email", metodo: "POST" });
    const semItem: Partial<AdmissaoDoRh>[] = [{}, { semEmail: true, semEmailConfirmadoEm: "2026-11-16T13:00:00.000Z" }, { semEmail: true, situacao: "AGUARDANDO_ASSINATURA" }];
    for (const extra of semItem) {
      await montar(createElement(AcoesAdmissao, { admissao: ADMISSAO(extra), abreFicha: false }));
      await clicar($('[data-acao="menu"]'));
      expect($('[data-item="sem-email"]')).toBeNull();
      expect($('[data-item="progresso"]')).toBeTruthy();
      await esc();
    }
  });
  it("a lista do RH: os avisos junto ao nome (fora da coluna de progresso, que corta o texto); sem nada, nada", async () => {
    await montar(createElement(AvisosDaAdmissao, { semJornada: true, semEmailAguardando: true }));
    expect(txt($("[data-aviso-jornada-contrato]"))).toBe("Sem jornada");
    expect(txt($("[data-aviso-sem-email]"))).toBe("Sem e-mail");
    expect(document.body.textContent).toContain("o RH usa “Confirmar sem e-mail” nas ações da admissão");
    await montar(createElement(AvisosDaAdmissao, { semJornada: false, semEmailAguardando: false }));
    expect($("[data-aviso-jornada-contrato]")).toBeNull();
    expect($("[data-aviso-sem-email]")).toBeNull();
    // na tabela, só os ícones (o nome não some), com o porquê no título
    await montar(createElement(AvisosDaAdmissao, { semJornada: true, semEmailAguardando: true, compacto: true }));
    expect($("[data-aviso-jornada-contrato]")!.getAttribute("title")).toContain("{{jornada}}");
    expect($("[data-aviso-sem-email]")!.getAttribute("aria-label")).toBe("Sem e-mail: falta confirmar");
    expect(txt($("[data-aviso-sem-email]"))).toBe("");
  });
  it("6: a jornada em branco no contrato vira um aviso (com o porquê na dica), sem tirar nenhuma ação", async () => {
    await montar(createElement(PainelAdmissao, props(ADMISSAO({ semJornadaNoContrato: true }))));
    expect(txt($("[data-aviso-jornada-contrato]"))).toContain("Sem jornada na ficha: o contrato sai com a jornada em branco.");
    expect(document.body.textContent).toContain("Preencha a jornada na aba Profissionais antes da assinatura.");
    const acoes = $$("[data-acoes-admissao] button").map(txt);
    await montar(createElement(PainelAdmissao, props(ADMISSAO())));
    expect($("[data-aviso-jornada-contrato]")).toBeNull();
    expect($$("[data-acoes-admissao] button").map(txt)).toEqual(acoes);
  });
});
