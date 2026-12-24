// @vitest-environment happy-dom
/**
 * CONFIGURAÇÕES LIMPAS — Formulários: o construtor rápido.
 *
 *  - Sem SQL: o tipo continua o enum de sempre; Atenção, unidade/faixa e opções vão no `opcoes` (Json) do campo.
 *  - Abrir e salvar SEM MEXER manda as perguntas exatamente como vieram (id, tipo e opcoes): nada muda, nada versiona.
 *  - Uma pergunta com um clique; duplicar pergunta e formulário; modelos prontos de climatização; a escolha exige duas
 *    opções; a prévia usa o mesmo componente do app do técnico.
 *  - O app do técnico: Sim / Não continua com dois botões; com Atenção, três. Número mostra a unidade, a faixa e, fora
 *    dela, só alerta. O relatório lê "Atenção".
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import {
  ATENCAO, TIPOS_ESSENCIAIS, avisoDoNumero, comAtencao, configNumero, duplicarPergunta, mover, novaPergunta, opcoesDaEscolha,
  opcoesDoNumero, problemaDaPergunta, respostasSimNao, textoEsperado, tipoDaPergunta, trocarTipo, valorSimNao,
} from "@/lib/formularios/perguntas";
import { MODELOS_FORMULARIO } from "@/lib/formularios/modelos";
import { valorResposta } from "@/lib/relatorio-os/dados";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => {
  const real = await original<typeof import("@/components/ui/avisos")>();
  return { ...real, toast: vi.fn(real.toast) };
});

/* ───────── Regras puras ───────── */

/** Abre os cartões recolhidos (a pergunta gravada aparece recolhida, como no Field) */
async function abrirTodas(g: Element) {
  for (const b of $$("[data-campo-formulario]:not([data-aberta]) [data-abrir-pergunta]", g)) await clicar(b);
}

describe("perguntas (puro)", () => {
  it("os essenciais da paleta, na ordem pedida", () => {
    // na ordem do painel do Field (os 15 tipos dele), com o Sim / Não / Atenção do Frivo no fim
    expect(TIPOS_ESSENCIAIS.map((t) => t.rotulo)).toEqual(["Resposta curta", "Numérica", "Seleção única", "Assinatura", "Imagem", "Sim / Não / Atenção"]);
  });

  it("Sim / Não / Atenção é SIM_NAO + { atencao: true }; sem a chave, o Sim / Não de sempre", () => {
    const sna = novaPergunta("SIM_NAO_ATENCAO", 1);
    expect(sna).toEqual({ label: "", tipo: "SIM_NAO", obrigatorio: false, ordem: 1, opcoes: { atencao: true } });
    expect(comAtencao(sna)).toBe(true);
    expect(respostasSimNao(sna)).toEqual(["Sim", "Não", ATENCAO]);
    expect(respostasSimNao({ tipo: "SIM_NAO" })).toEqual(["Sim", "Não"]);
    expect(respostasSimNao({ tipo: "SIM_NAO", opcoes: null })).toEqual(["Sim", "Não"]);
    expect(tipoDaPergunta({ tipo: "SIM_NAO" })).toBe("SIM_NAO");
    expect(tipoDaPergunta(sna)).toBe("SIM_NAO_ATENCAO");
  });

  it("pergunta nova sem detalhe não leva `opcoes` (o texto, a foto e a assinatura gravam como sempre)", () => {
    for (const id of ["TEXTO_CURTO", "NUMERO", "FOTO", "ASSINATURA"] as const) expect(novaPergunta(id, 2)).not.toHaveProperty("opcoes");
  });

  it("número: unidade e faixa no `opcoes`; fora da faixa só um aviso; nada preenchido = null", () => {
    const o = { unidade: "psi", min: 115, max: 140 };
    expect(configNumero(o)).toEqual(o);
    expect(configNumero(null)).toEqual({ unidade: "", min: null, max: null });
    expect(textoEsperado(o)).toBe("Esperado: 115–140 psi");
    expect(textoEsperado({ unidade: "µmHg", min: null, max: 500 })).toBe("Esperado: ≤ 500 µmHg");
    expect(textoEsperado(null)).toBeNull();
    expect(avisoDoNumero(o, "150")).toBe("Acima do esperado (115–140 psi)");
    expect(avisoDoNumero(o, "100,5")).toBe("Abaixo do esperado (115–140 psi)");
    expect(avisoDoNumero(o, "120")).toBeNull();
    expect(avisoDoNumero(o, "")).toBeNull();
    expect(avisoDoNumero(null, "999")).toBeNull();
    expect(opcoesDoNumero({ unidade: " ", min: null, max: null })).toBeNull();
    expect(opcoesDoNumero({ unidade: "A", min: null, max: 10 })).toEqual({ unidade: "A", min: null, max: 10 });
    expect(problemaDaPergunta({ label: "x", tipo: "NUMERO", obrigatorio: false, ordem: 1, opcoes: { unidade: "", min: 5, max: 1 } })).toMatch(/mínimo é maior/);
  });

  it("escolha: lê o formato de hoje e o antigo; precisa de duas opções", () => {
    expect(opcoesDaEscolha(["A", "B"])).toEqual(["A", "B"]);
    expect(opcoesDaEscolha({ opcoes: ["X", "Y"] })).toEqual(["X", "Y"]);
    expect(opcoesDaEscolha(null)).toEqual([]);
    expect(problemaDaPergunta({ label: "x", tipo: "MULTIPLA_ESCOLHA", obrigatorio: false, ordem: 1, opcoes: ["A", " "] })).toMatch(/duas opções/);
    expect(problemaDaPergunta({ label: "x", tipo: "MULTIPLA_ESCOLHA", obrigatorio: false, ordem: 1, opcoes: { opcoes: ["A", "B"] } })).toBeNull();
  });

  it("trocar o tipo mantém o que serve; o mesmo tipo devolve a pergunta intacta", () => {
    const c = { id: "c1", label: "Pressão", tipo: "NUMERO", obrigatorio: true, ordem: 3, opcoes: { unidade: "psi", min: 1, max: 2 } };
    expect(trocarTipo(c, "NUMERO")).toBe(c);
    expect(trocarTipo(c, "TEXTO_CURTO")).toEqual({ id: "c1", label: "Pressão", tipo: "TEXTO_CURTO", obrigatorio: true, ordem: 3, opcoes: null });
    const sn = { label: "Dreno", tipo: "SIM_NAO", obrigatorio: false, ordem: 1 };
    expect(trocarTipo(sn, "SIM_NAO_ATENCAO")).toEqual({ ...sn, opcoes: { atencao: true } });
    expect(trocarTipo({ ...sn, opcoes: { atencao: true } }, "SIM_NAO")).toEqual(sn);
    expect(trocarTipo(sn, "MULTIPLA_ESCOLHA").opcoes).toEqual(["Opção 1", "Opção 2"]);
  });

  it("duplicar tira o id e copia o `opcoes` (sem compartilhar o objeto); mover renumera", () => {
    const c = { id: "c1", label: "Cor", tipo: "MULTIPLA_ESCOLHA", obrigatorio: true, ordem: 1, opcoes: ["A", "B"] };
    const d = duplicarPergunta(c);
    expect(d).toEqual({ label: "Cor", tipo: "MULTIPLA_ESCOLHA", obrigatorio: true, ordem: 1, opcoes: ["A", "B"] });
    expect(d.opcoes).not.toBe(c.opcoes);
    const l = [{ n: "a", ordem: 1 }, { n: "b", ordem: 2 }, { n: "c", ordem: 3 }];
    expect(mover(l, 2, 0)).toEqual([{ n: "c", ordem: 1 }, { n: "a", ordem: 2 }, { n: "b", ordem: 3 }]);
    expect(mover(l, 0, 0)).toBe(l);
    expect(mover(l, 0, 9)).toBe(l);
  });

  it("leitura humana: Atenção vira 'Atenção'; o resto como sempre (Sim / Não)", () => {
    expect(valorSimNao("Atenção")).toBe(ATENCAO);
    expect(valorSimNao("atencao")).toBe(ATENCAO);
    expect(valorSimNao("Sim")).toBe("Sim");
    expect(valorSimNao("true")).toBe("Sim");
    expect(valorSimNao("Não")).toBe("Não");
    expect(valorSimNao(null)).toBe("Não");
    expect(valorResposta("SIM_NAO", "Atenção")).toBe("Atenção");
    expect(valorResposta("SIM_NAO", "Sim")).toBe("Sim");
    expect(valorResposta("SIM_NAO", "não")).toBe("Não");
  });

  it("os quatro modelos de climatização: perguntas válidas, numeradas, sem id", () => {
    expect(MODELOS_FORMULARIO.map((m) => m.nome)).toEqual(["Manutenção preventiva", "Manutenção corretiva", "Higienização", "Instalação"]);
    for (const m of MODELOS_FORMULARIO) {
      expect(m.campos.length).toBeGreaterThanOrEqual(6);
      m.campos.forEach((c, i) => {
        expect(c.ordem).toBe(i + 1);
        expect(c.label.trim()).not.toBe("");
        expect(c).not.toHaveProperty("id");
        expect(problemaDaPergunta(c)).toBeNull();
      });
    }
    const prev = MODELOS_FORMULARIO[0].campos;
    expect(prev.find((c) => c.label === "Tensão de alimentação")?.opcoes).toEqual({ unidade: "V", min: 198, max: 242 });
    expect(comAtencao(prev[0])).toBe(true);
  });
});

/* ───────── Telas (DOM real, API simulada) ───────── */

const GERENCIA = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] });
const SO_VE = montarPermissoes({ configuracoes: ["visualizar"] });

let root: Root, caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string, dentro: ParentNode = document) => dentro.querySelector(sel) as T | null;
const $$ = (sel: string, dentro: ParentNode = document) => [...dentro.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null | undefined, v: string) {
  expect(el, "campo a preencher").toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function montar(el: ReactElement, permissoes: Permissoes) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}
const gravacoes = () => chamadas.filter((c) => c.metodo !== "GET" && !c.url.startsWith("/api/preferencias"));
const gaveta = () => $$('[role="dialog"]').at(-1) ?? null;
const perguntas = (g: ParentNode) => $$("[data-lista-perguntas] [data-campo-formulario]", g);

/** Campos como o banco devolve: Sim/Não antigo (sem opcoes), escolha no formato antigo, número com faixa, foto */
const CAMPOS = [
  { id: "c1", label: "Dreno testado", tipo: "SIM_NAO", obrigatorio: true, ordem: 1, opcoes: null },
  { id: "c2", label: "Estado do filtro", tipo: "MULTIPLA_ESCOLHA", obrigatorio: false, ordem: 2, opcoes: { opcoes: ["Limpo", "Sujo"] } },
  { id: "c3", label: "Pressão de sucção", tipo: "NUMERO", obrigatorio: false, ordem: 3, opcoes: { unidade: "psi", min: 115, max: 140 } },
  { id: "c4", label: "Foto do equipamento", tipo: "FOTO", obrigatorio: false, ordem: 4, opcoes: null },
];
const F1 = { id: "f1", nome: "Preventiva split", descricao: "", tipoOsId: null, tipoOs: null, campos: CAMPOS };

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/providers/permissoes-provider");
  await import("@/components/config/telas/formularios");
  await import("@/components/os/execucao-equipamento");
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  respostas = { "GET /api/formularios": { status: 200, corpo: [F1] }, "GET /api/formularios?inativos=1": { status: 200, corpo: [] }, "GET /api/tipos-os": { status: 200, corpo: [] } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = typeof init.body === "string" ? JSON.parse(init.body) : null;
    chamadas.push({ url, metodo, corpo });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: metodo === "GET" ? [] : { id: "novo", nome: corpo?.nome ?? "", campos: corpo?.campos ?? [] } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

async function abrirTela(p: Permissoes = GERENCIA) {
  const { TelaFormularios } = await import("@/components/config/telas/formularios");
  await montar(createElement(TelaFormularios), p);
}

describe("Configurações › Formulários: o construtor", () => {
  it("abrir e salvar SEM MEXER manda as perguntas exatamente como vieram (nada muda no app do técnico)", async () => {
    await abrirTela();
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    const g = gaveta()!;
    expect(perguntas(g).map((p) => p.getAttribute("data-tipo-pergunta"))).toEqual(["SIM_NAO", "MULTIPLA_ESCOLHA", "NUMERO", "FOTO"]);
    await clicar($("[data-salvar-formulario]", g));
    const [put] = gravacoes();
    expect(put.url).toBe("/api/formularios/f1");
    expect(put.metodo).toBe("PUT");
    expect(put.corpo.campos).toEqual(CAMPOS);
  });

  it("novo: em branco + uma pergunta de cada tipo essencial com um clique, na ordem", async () => {
    await abrirTela();
    await clicar($("[data-novo-formulario]"));
    const g = gaveta()!;
    await clicar($("[data-modelo-formulario='branco']", g));
    expect($("[data-sem-perguntas]", g)).not.toBeNull();
    for (const t of TIPOS_ESSENCIAIS) await clicar($(`[data-adicionar-pergunta='${t.id}']`, g));
    // a pergunta nova recebe o foco para já escrever
    expect(document.activeElement).toBe($$("[data-texto-pergunta]", g).at(-1));
    const textos = ["Modelo", "Tensão", "Gás", "Assinatura do cliente", "Foto", "Dreno ok"];
    for (const [i, t] of textos.entries()) await digitar($$("[data-texto-pergunta]", g)[i], t);
    await digitar($("[data-unidade]", g), "V");
    await digitar($("[data-minimo]", g), "198");
    await digitar($("[data-maximo]", g), "242");
    await digitar($$("[data-opcao-escolha]", g)[0], "R-410A");
    await digitar($$("[data-opcao-escolha]", g)[1], "R-32");
    await digitar($("[data-nome-formulario]", g), "Teste");
    await clicar($("[data-salvar-formulario]", g));
    expect(gravacoes()[0].corpo.campos).toEqual([
      { label: "Modelo", tipo: "TEXTO_CURTO", obrigatorio: false, ordem: 1 },
      { label: "Tensão", tipo: "NUMERO", obrigatorio: false, ordem: 2, opcoes: { unidade: "V", min: 198, max: 242 } },
      { label: "Gás", tipo: "SELECAO_UNICA", obrigatorio: false, ordem: 3, opcoes: ["R-410A", "R-32"] },
      { label: "Assinatura do cliente", tipo: "ASSINATURA", obrigatorio: false, ordem: 4 },
      { label: "Foto", tipo: "FOTO", obrigatorio: false, ordem: 5 },
      { label: "Dreno ok", tipo: "SIM_NAO", obrigatorio: false, ordem: 6, opcoes: { atencao: true } },
    ]);
  });

  it("escolha com menos de duas opções trava o Salvar com o motivo", async () => {
    await abrirTela();
    await clicar($("[data-novo-formulario]"));
    const g = gaveta()!;
    await clicar($("[data-modelo-formulario='branco']", g));
    await digitar($("[data-nome-formulario]", g), "X");
    await clicar($("[data-adicionar-pergunta='MULTIPLA_ESCOLHA']", g));
    await digitar($("[data-texto-pergunta]", g), "Gás");
    await digitar($$("[data-opcao-escolha]", g)[1], "");
    await clicar($("[data-salvar-formulario]", g));
    expect(txt($("[data-erro-formulario]", g))).toBe("“Gás”: A seleção precisa de pelo menos duas opções.");
    expect(gravacoes()).toEqual([]);
  });

  it("modelo pronto: preenche nome e perguntas; o dono revisa e salva (nada é criado antes)", async () => {
    await abrirTela();
    await clicar($("[data-novo-formulario]"));
    const g = gaveta()!;
    await clicar($("[data-modelo-formulario='higienizacao']", g));
    expect(gravacoes()).toEqual([]);
    expect(($("[data-nome-formulario]", g) as HTMLInputElement).value).toBe("Higienização");
    const modelo = MODELOS_FORMULARIO.find((m) => m.id === "higienizacao")!;
    expect(perguntas(g)).toHaveLength(modelo.campos.length);
    await clicar($("[data-salvar-formulario]", g));
    expect(gravacoes()[0]).toMatchObject({ url: "/api/formularios", metodo: "POST" });
    expect(gravacoes()[0].corpo.campos).toEqual(modelo.campos);
  });

  it("duplicar pergunta: a cópia entra logo abaixo, sem id; excluir tira só ela", async () => {
    await abrirTela();
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    const g = gaveta()!;
    // como no Field, a pergunta gravada vem recolhida: abre para editar
    expect($$("[data-texto-pergunta]", g)).toHaveLength(0);
    await abrirTodas(g);
    await clicar($$("[data-duplicar-pergunta]", g)[2]);
    expect($$("[data-texto-pergunta]", g).map((i) => (i as HTMLInputElement).value)).toEqual(["Dreno testado", "Estado do filtro", "Pressão de sucção", "Pressão de sucção", "Foto do equipamento"]);
    await clicar($$("[data-excluir-pergunta]", g)[0]);
    await clicar($("[data-salvar-formulario]", g));
    const campos = gravacoes()[0].corpo.campos;
    expect(campos.map((c: any) => [c.id ?? null, c.label, c.ordem])).toEqual([
      ["c2", "Estado do filtro", 1], ["c3", "Pressão de sucção", 2], [null, "Pressão de sucção", 3], ["c4", "Foto do equipamento", 4],
    ]);
    expect(campos[2].opcoes).toEqual({ unidade: "psi", min: 115, max: 140 });
  });

  it("duplicar formulário: abre um NOVO com '(cópia)' e as perguntas sem id; só existe depois do Salvar", async () => {
    await abrirTela();
    await clicar($("[data-formulario='f1'] [data-menu-formulario]"));
    await clicar($("[role='menu'] [data-duplicar-formulario]"));
    const g = gaveta()!;
    expect(txt(g.querySelector("h2, h3"))).toBe("Novo formulário");
    expect(($("[data-nome-formulario]", g) as HTMLInputElement).value).toBe("Preventiva split (cópia)");
    expect(gravacoes()).toEqual([]);
    await clicar($("[data-salvar-formulario]", g));
    expect(gravacoes()[0]).toMatchObject({ url: "/api/formularios", metodo: "POST" });
    expect(gravacoes()[0].corpo.campos).toEqual(CAMPOS.map(({ id: _id, ...c }) => c));
  });

  it("a prévia do celular usa o componente do técnico: Atenção, unidade e faixa aparecem como lá", async () => {
    await abrirTela();
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    const g = gaveta()!;
    const previa = () => $("[data-previa-celular]", g)!;
    expect(txt(previa())).toContain("Formulário: Preventiva split");
    expect($$("[data-resposta-sim-nao]", previa()).map(txt)).toEqual(["Sim", "Não"]);
    await abrirTodas(g);
    // trocar o tipo para Sim / Não / Atenção aparece na prévia na hora
    const sel = $<HTMLSelectElement>("[data-tipo-select]", g)!;
    await act(async () => { sel.value = "SIM_NAO_ATENCAO"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar();
    expect($$("[data-resposta-sim-nao]", previa()).map(txt)).toEqual(["Sim", "Não", "Atenção"]);
    expect(txt($("[data-unidade-form]", previa()))).toBe("psi");
    expect(txt($("[data-esperado-form]", previa()))).toBe("Esperado: 115–140 psi");
    // celular: Perguntas | Prévia
    expect($("[data-aba-previa]", g)).not.toBeNull();
  });

  it("quem só vê: sem paleta, sem arrastar, sem duplicar; campos travados; a prévia continua", async () => {
    await abrirTela(SO_VE);
    expect($("[data-menu-formulario]")).toBeNull();
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    const g = gaveta()!;
    expect($("[data-paleta-perguntas]", g)).toBeNull();
    expect($("[data-arrastar-pergunta]", g)).toBeNull();
    expect($("[data-duplicar-pergunta]", g)).toBeNull();
    expect($<HTMLFieldSetElement>("fieldset[data-lista-perguntas]", g)!.disabled).toBe(true);
    expect($("[data-previa-celular]", g)).not.toBeNull();
    expect($("[data-salvar-formulario]", g)).toBeNull();
  });

  it("cada pergunta tem a alça de arrastar (teclado também: espaço + setas)", async () => {
    await abrirTela();
    await clicar($("[data-formulario='f1'] [data-abrir-formulario]"));
    const alcas = $$("[data-arrastar-pergunta]", gaveta()!);
    expect(alcas.map((a) => a.getAttribute("aria-label"))).toEqual(["Arrastar a pergunta 1", "Arrastar a pergunta 2", "Arrastar a pergunta 3", "Arrastar a pergunta 4"]);
    expect(alcas[0].getAttribute("aria-roledescription")).toBe("sortable");
  });
});

describe("app do técnico: CampoFormulario", () => {
  async function campo(c: Record<string, unknown>, valor?: string) {
    const { CampoFormulario } = await import("@/components/os/execucao-equipamento");
    const salvos: unknown[] = [];
    await montar(createElement(CampoFormulario, {
      campo: { id: "x", label: "P", obrigatorio: false, ordem: 1, ativo: true, opcoes: null, ...c } as any,
      valor: valor === undefined ? undefined : { resposta: valor, arquivoUrl: null }, somenteLeitura: false, onSalvar: (v: unknown) => salvos.push(v),
    }), GERENCIA);
    return salvos;
  }

  it("Sim / Não de sempre: dois botões (os formulários de hoje não mudam)", async () => {
    await campo({ tipo: "SIM_NAO" });
    expect($$("[data-resposta-sim-nao]").map(txt)).toEqual(["Sim", "Não"]);
  });

  it("com Atenção: três botões; tocar grava 'Atenção'", async () => {
    const salvos = await campo({ tipo: "SIM_NAO", opcoes: { atencao: true } });
    await clicar($("[data-resposta-sim-nao='Atenção']"));
    expect(salvos).toEqual([{ resposta: "Atenção" }]);
  });

  it("24/12: temperatura abaixo de zero: o sinal de menos troca o número e grava (o teclado do iPhone não tem o sinal)", async () => {
    const salvos = await campo({ tipo: "NUMERO", label: "Temperatura interna da câmara", opcoes: { unidade: "°C", min: null, max: null } });
    const botao = () => $<HTMLButtonElement>("[data-sinal-de-menos]")!;
    expect(botao().disabled).toBe(true); // vale depois do número
    const input = $<HTMLInputElement>("[data-numero-form] input")!;
    await digitar(input, "18");
    await clicar(botao());
    expect(input.value).toBe("-18");
    expect(salvos).toEqual([{ resposta: "-18" }]);
  });

  it("número: unidade ao lado, faixa embaixo e, fora dela, o aviso (só alerta)", async () => {
    const salvos = await campo({ tipo: "NUMERO", opcoes: { unidade: "psi", min: 115, max: 140 } });
    expect(txt($("[data-unidade-form]"))).toBe("psi");
    expect(txt($("[data-esperado-form]"))).toBe("Esperado: 115–140 psi");
    const input = $<HTMLInputElement>("[data-numero-form] input")!;
    await digitar(input, "150");
    expect(txt($("[data-aviso-faixa-form]"))).toBe("Acima do esperado (115–140 psi)");
    await act(async () => { input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
    expect(salvos).toEqual([{ resposta: "150" }]);
  });

  it("número sem unidade nem faixa: só o campo, como antes", async () => {
    await campo({ tipo: "NUMERO" });
    expect($("[data-unidade-form]")).toBeNull();
    expect($("[data-esperado-form]")).toBeNull();
    expect($("[data-aviso-faixa-form]")).toBeNull();
  });

  it("escolha no formato antigo continua listando as opções", async () => {
    await campo({ tipo: "LISTA", opcoes: { opcoes: ["Limpo", "Sujo"] } });
    expect($$("select option").map(txt).filter((t) => t !== "Selecione")).toEqual(["Limpo", "Sujo"]);
  });
});
