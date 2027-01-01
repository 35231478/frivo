// @vitest-environment happy-dom
/**
 * Contas a receber, PR 9 — Importar ▾ num DOM de verdade:
 *  - topo: Importar ▾ abre com "Com ajuda da IA" (com o módulo Frivo IA) e "Por planilha manualmente";
 *  - sem a permissão de lançar conta a receber, o Importar some (do topo e do "Mais opções");
 *  - no celular, "Importar por planilha" fica no "Mais opções";
 *  - a tela (página real): sem a permissão vai para /sem-permissao; com ela, a planilha única de receitas e despesas em
 *    etapas (arquivo, o que não existe, conferência), com os arquivos já importados e o caminho de volta para a lista.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), redirect: vi.fn((u: string) => { throw new Error(`REDIRECT ${u}`); }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/financeiro/contas-receber", useSearchParams: () => new URLSearchParams(), redirect: nav.redirect,
}));
const sessao = vi.hoisted(() => ({ atual: null as any }));
const lotes = vi.hoisted(() => ({ atual: [] as any[] }));
vi.mock("@/lib/importacao/lotes", () => ({ listarLotes: vi.fn(async () => lotes.atual) }));
vi.mock("@/lib/modulos/pagina", () => ({ exigirModuloNaPagina: vi.fn(async () => sessao.atual) }));

let root: Root;
let caixa: HTMLDivElement;

beforeAll(async () => {
  for (const m of [
    () => import("@/components/financeiro/contas-receber-view"),
    () => import("@/components/providers/permissoes-provider"),
    () => import("@/app/(dashboard)/financeiro/contas-receber/importar/page"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  try { localStorage.clear(); } catch { /* sem storage */ }
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ valor: null }), { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

async function montar(el: React.ReactElement, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  if (caixa?.isConnected) { act(() => root.unmount()); caixa.remove(); }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, usuarioId: "u1", children: el } as any)); });
  await esperar();
}

const base = {
  id: "cr1", numero: "CR-2026-0042", descricao: "Manutenção corretiva", valor: 1234.56, dataVencimento: "2026-11-20T00:00:00.000Z", dataRecebimento: null,
  status: "A_RECEBER", banco: null, clienteId: "c1", clienteNome: "Hospital Fictício São Lucas", clienteCnpj: null,
  whatsapp: null, email: null, notificacaoEnviadaEm: null,
  boletoStatus: null, boletoEmitidoEm: null, boletoVencimento: null, boletoLinhaDigitavel: null, boletoCodigoBarras: null,
  categoriaId: null, categoria: null, formaPagamento: "PIX", observacao: null, centroCustoId: null, contaBancariaId: null, notas: [], valorRecebido: 0,
};
const FILTROS = {
  q: "", card: "", clienteId: "", categoria: "", forma: "", valorMin: "", valorMax: "", vencDe: "", vencAte: "", status: "", conta: "",
  contas: "", origem: "", lancDe: "", lancAte: "", prevDe: "", prevAte: "", ordem: "", dir: "",
};
async function lista(permissoes: Permissoes = permissoesTotais()) {
  const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
  const props = {
    contas: [base], clientes: [{ id: "c1", nome: "Hospital Fictício São Lucas" }], categorias: [], centros: [], interAtivo: false,
    resumo: { VENCIDO: { v: 0, q: 0 }, VENCE_HOJE: { v: 0, q: 0 }, A_VENCER: { v: 1234.56, q: 1 }, RECEBIDO: { v: 0, q: 0 }, PERDA: { v: 0, q: 0 }, TOTAL: { v: 1234.56, q: 1 } },
    contasBancarias: [{ id: "cb1", nome: "Banco Fictício", ativo: true }], contasEscolhidas: null,
    periodo: { tipo: "mes", mes: "2026-11", de: null, ate: null, rotulo: "Novembro de 2026" },
    total: 1, totalFiltrado: 1234.56, pagina: 1, porPagina: 25, filtros: FILTROS,
  };
  await montar(createElement(ContasReceberView, props as any), permissoes);
}
const SO_VER = montarPermissoes({ financeiro: ["visualizar"] });

describe("lista: Importar ▾", () => {
  it("abre com 'Com ajuda da IA' e 'Por planilha manualmente', como no Conta Azul (prova de 22/12, linha 61)", async () => {
    await lista();
    const botao = $("[data-botoes-topo] [data-importar]");
    expect(txt(botao)).toBe("Importar");
    await clicar(botao);
    const itens = $$("[data-menu-acoes] [data-item]");
    expect(itens.map((i) => [i.getAttribute("data-item"), txt(i)])).toEqual([["importar-ia", "Com ajuda da IA"], ["importar-planilha", "Por planilha manualmente"]]);
    expect(itens[0].getAttribute("href")).toBe("/financeiro/contas-receber/importar?modo=ia");
    expect(itens[1].tagName).toBe("A");
    expect(itens[1].getAttribute("href")).toBe("/financeiro/contas-receber/importar");
  });

  it("sem a permissão de lançar conta a receber, o Importar some (topo e 'Mais opções')", async () => {
    await lista(SO_VER);
    expect($("[data-botoes-topo]")).not.toBeNull();
    expect($("[data-importar]")).toBeNull();
    await clicar($("[data-menu-topo-celular] [data-acao=menu]"));
    expect($$("[data-menu-acoes] [data-item]").map((i) => i.getAttribute("data-item"))).not.toContain("importar-planilha");
  });

  it("celular: 'Importar por planilha' no 'Mais opções', com o mesmo destino", async () => {
    await lista();
    await clicar($("[data-menu-topo-celular] [data-acao=menu]"));
    const item = $("[data-menu-acoes] [data-item=importar-planilha]");
    expect(txt(item)).toBe("Importar por planilha");
    expect(item!.getAttribute("href")).toBe("/financeiro/contas-receber/importar");
  });
});

/* ═════════════ A tela de importação ═════════════ */
const logar = (permissoes: Permissoes) => { sessao.atual = { user: { id: "u1", empresaId: "e1", role: "OPERADOR", permissoes } }; };
/** `de`: a tela que abriu a importação (o Importar ▾ do Extrato e da Competência) */
const params = (de?: string) => ({ searchParams: Promise.resolve(de ? { de } : {}) });
async function pagina(permissoes: Permissoes = permissoesTotais(), de?: string) {
  logar(permissoes);
  const { default: Pagina } = await import("@/app/(dashboard)/financeiro/contas-receber/importar/page");
  await montar(await Pagina(params(de)), permissoes);
}
function rede(respostas: { status: number; json: unknown }[]) {
  const enviados: { url: string; body: FormData }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    enviados.push({ url, body: init?.body as FormData });
    const r = respostas.shift()!;
    return new Response(JSON.stringify(r.json), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  return enviados;
}
async function escolherArquivo() {
  const input = $("[data-campo='arquivo']") as HTMLInputElement;
  Object.defineProperty(input, "files", { value: [new File(["x"], "receitas.csv")], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
const VAZIO = { quantidade: 0, valor: 0, baixados: 0 };
const linha = (n: number, tipo: string, rotulo: string, erros: string[] = []) => ({ linha: n, status: erros.length ? "erro" : "criar", rotulo, erros, valores: {}, tipo });
const previa = (o: Record<string, unknown> = {}) => ({
  leitura: "SINAL", linhas: [linha(2, "RECEITA", "Manutenção preventiva"), linha(3, "DESPESA", "Combustível da equipe"), linha(4, "DESPESA", "Tarifa", ["vencimento: obrigatório."])],
  resumo: { total: 3, criar: 2, atualizar: 0, erros: 1, avisos: 0 }, totais: { RECEITA: { quantidade: 1, valor: 1250.37, baixados: 0 }, DESPESA: { quantidade: 1, valor: 154.19, baixados: 1 } },
  colunasIgnoradas: [], colunas: { cabecalho: [], ligadas: {}, faltando: [] }, faltam: { categorias: [], centros: [], pessoas: [] },
  semCriar: { categorias: null, centros: null, clientes: null, fornecedores: null }, contas: [{ id: "cb1", nome: "Banco Fictício", padrao: true }, { id: "cb2", nome: "Caixa", padrao: false }], semSaldo: [], precisaDeConta: true, ...o,
});
const FALTAM = {
  categorias: [{ chave: "DESPESA|combustivel", tipo: "DESPESA", nome: "Combustível", linhas: 1 }], centros: [{ chave: "obra sul", nome: "Obra Sul", linhas: 2 }],
  pessoas: [{ chave: "RECEITA|clinica alfa", tipo: "RECEITA", nome: "Clínica Alfa", documento: null, linhas: 1 }, { chave: "DESPESA|posto beta", tipo: "DESPESA", nome: "Posto Beta", documento: null, linhas: 1 }],
};
const FEITO = { ok: true, receitas: 1, despesas: 1, baixados: 1, criados: { categorias: 1, centros: 1, clientes: 1, fornecedores: 1 }, loteId: "l1" };
const etapa = () => $("[data-importar-lancamentos]")?.getAttribute("data-importar-lancamentos");
async function digitar(el: HTMLInputElement | HTMLSelectElement, v: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); });
  await esperar();
}

describe("tela: Importar receitas e despesas", () => {
  it("sem lançar a receber nem a pagar, a página manda para /sem-permissao; quem lança um dos lados entra", async () => {
    logar(SO_VER);
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/contas-receber/importar/page");
    await expect(Pagina(params())).rejects.toThrow("REDIRECT /sem-permissao");
    await pagina(montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }));
    expect(txt($("h1"))).toMatch(/^Importar receitas e despesas/);
  });

  it("nada falta: vai do arquivo direto à conferência; com erro nada entra, e sem erro a conta vale para a planilha inteira", async () => {
    const certa = previa({ linhas: [linha(2, "RECEITA", "Manutenção preventiva"), linha(3, "DESPESA", "Combustível da equipe")], resumo: { total: 2, criar: 2, atualizar: 0, erros: 0, avisos: 0 } });
    const enviados = rede([{ status: 200, json: previa() }, { status: 200, json: previa() }, { status: 200, json: {} }, { status: 200, json: certa }, { status: 200, json: FEITO }]);
    await pagina();
    await escolherArquivo();
    expect(txt($("[data-contagem-lida]"))).toBe("1 receita e 2 despesas");
    expect($$("[data-passo]").map((p) => p.getAttribute("data-passo"))).toEqual(["arquivo", "conferencia"]);
    await clicar($("[data-acao=continuar]"));
    expect(etapa()).toBe("conferencia");
    expect(txt($("[data-total=receitas]"))).toMatch(/1\.250,37/);
    expect(txt($("[data-total=despesas]"))).toMatch(/154,19.*1 já pagas/);
    expect($$("[data-linha-status]").map((l) => l.getAttribute("data-linha-status"))).toEqual(["criar", "criar", "erro"]);
    // Tudo ou nada: a confirmação fica fechada, e a planilha com os erros traz TODAS as linhas
    expect(($("[data-acao=confirmar-importacao]") as HTMLButtonElement).disabled).toBe(true);
    expect(txt($("[data-bloqueada]"))).toBe("Nenhuma linha entra enquanto houver erro. Corrija a linha marcada e envie a planilha de novo.");
    await clicar($("[data-acao=baixar-erros]"));
    expect(JSON.parse(String(enviados[2].body)).erros.map((e: any) => e.linha)).toEqual([2, 3, 4]);
    await digitar($("[data-campo=conta]") as HTMLSelectElement, "cb2");
    expect(enviados[3].body.get("conta")).toBe("cb2");
    // O "Importar" surge no lugar do "Continuar": o clique repetido não grava antes de a pessoa ver a conferência
    await clicar($("[data-acao=confirmar-importacao]")); await clicar($("[data-acao=confirmar-importacao]"));
    expect([enviados.length, etapa()]).toEqual([4, "conferencia"]);
    const depois = Date.now() + 1500, relogio = vi.spyOn(Date, "now").mockImplementation(() => depois);
    await clicar($("[data-acao=confirmar-importacao]"));
    relogio.mockRestore();
    expect(enviados.filter((e) => e.body instanceof FormData).map((e) => [e.url, e.body.get("etapa")])).toEqual([["/api/importacao/lancamentos", "previa"], ["/api/importacao/lancamentos", "previa"], ["/api/importacao/lancamentos", "previa"], ["/api/importacao/lancamentos", "confirmar"]]);
    expect(enviados[4].body.get("conta")).toBe("cb2");
    expect(txt($("[data-resumo-final]"))).toBe("1 receita e 1 despesa lançadas, 1 já baixada.");
    expect(txt($("[data-nascidos]"))).toBe("Criados junto: 1 categoria, 1 centro de custo, 1 cliente, 1 fornecedor.");
    expect($("[data-acao=ver-contas-receber]")!.getAttribute("href")).toBe("/financeiro/contas-receber");
    // A planilha errada se percebe no resultado: quem configura a empresa desfaz ali mesmo
    expect(txt($("[data-acao=desfazer-importacao]"))).toBe("Desfazer importação");
  });

  it("planilha sem competência: a conferência mostra a coluna Emissão e troca para o vencimento ali mesmo", async () => {
    const colunas = (c: string | null) => ({ cabecalho: ["Emissão", "Vencimento"], ligadas: { data_de_competencia: c, vencimento: "Vencimento" }, faltando: [] });
    const enviados = rede([{ status: 200, json: previa({ colunas: colunas("Emissão") }) }, { status: 200, json: previa({ colunas: colunas("Emissão") }) }, { status: 200, json: previa({ colunas: colunas(null) }) }]);
    await pagina();
    await escolherArquivo();
    await clicar($("[data-acao='continuar']"));
    const campo = () => $("[data-campo='competencia-da-planilha']") as HTMLSelectElement;
    expect([...campo().options].map((o) => o.text)).toEqual(["Coluna “Emissão”", "Data de vencimento"]);
    expect(campo().value).toBe("Emissão");
    await digitar(campo(), "");
    expect(JSON.parse(enviados.at(-1)!.body.get("ligacoes") as string)).toEqual({ data_de_competencia: null, vencimento: "Vencimento" });
    expect([campo().value, etapa()]).toEqual(["", "conferencia"]);
  });
  it("a conferência conta as linhas com contrato que seguem o vencimento; com o vencimento para todas, a frase some", async () => {
    const colunas = (c: string | null) => ({ cabecalho: ["Emissão", "Vencimento", "Contrato"], ligadas: { data_de_competencia: c, vencimento: "Vencimento", contrato: "Contrato" }, faltando: [] });
    const comContrato = (n: number, tipo: string) => ({ ...linha(n, tipo, "Mensalidade"), valores: { contrato: "CT-101" } });
    const linhas = [comContrato(2, "RECEITA"), linha(3, "RECEITA", "Conserto"), comContrato(4, "DESPESA")];
    const p = (c: string | null) => ({ status: 200, json: previa({ linhas, resumo: { total: 3, criar: 3, atualizar: 0, erros: 0, avisos: 0 }, colunas: colunas(c) }) });
    rede([p("Emissão"), p("Emissão"), p(null)]);
    await pagina(); await escolherArquivo(); await clicar($("[data-acao='continuar']"));
    expect(txt($("[data-contrato-pelo-vencimento]"))).toBe("1 linha com contrato segue a data de vencimento.");
    await digitar($("[data-campo='competencia-da-planilha']") as HTMLSelectElement, "");
    expect($("[data-contrato-pelo-vencimento]")).toBeNull();
  });

  it("a baixa antiga em conta sem saldo inicial e a linha já lançada que mudou avisam na conferência", async () => {
    const jaPaga = { ...linha(3, "RECEITA", "Visita", ["Já lançada: CR-0009."]), status: "fora", avisos: ["Baixada na planilha em 04/03/2027 e em aberto no Frivo (R$ 400,00). Registre o recebimento na CR-0009."] };
    const p = previa({ linhas: [linha(2, "RECEITA", "Manutenção preventiva"), jaPaga], resumo: { total: 2, criar: 1, atualizar: 0, erros: 0, avisos: 1, fora: 1 }, semSaldo: [{ conta: "Caixa", quantidade: 2 }], mesesFechados: ["2027-02"] });
    rede([{ status: 200, json: p }, { status: 200, json: p }]);
    await pagina(); await escolherArquivo(); await clicar($("[data-acao=continuar]"));
    expect(txt($("[data-sem-saldo]"))).toBe("Caixa está sem saldo inicial: 2 baixas da planilha mudam o saldo dela. Informe o saldo e a data em Contas financeiras.");
    expect(txt($("[data-aviso-lancar-mes-fechado]"))).toBe("Fevereiro de 2027 está fechado: o resultado do mês muda. Reenvie o pacote do contador.");
    expect(txt($("[data-linha-aviso]"))).toMatch(/^Baixada na planilha em 04\/03\/2027/);
    // Aviso não trava
    expect(($("[data-acao=confirmar-importacao]") as HTMLButtonElement).disabled).toBe(false);
  });

  it("o que não existe aparece em duas etapas, marcado; o cliente sem documento pede o CNPJ, e só o marcado vai", async () => {
    const enviados = rede([{ status: 200, json: previa({ faltam: FALTAM }) }, { status: 200, json: previa({ faltam: FALTAM }) }]);
    await pagina();
    await escolherArquivo();
    expect($$("[data-passo]").map((p) => p.getAttribute("data-passo"))).toEqual(["arquivo", "cadastros", "pessoas", "conferencia"]);
    await clicar($("[data-acao=continuar]"));
    expect($$("[data-novos]").map((x) => x.getAttribute("data-novos"))).toEqual(["categorias-despesa", "centros"]);
    await clicar($("[data-novo='cen:obra sul'] input"));
    await clicar($("[data-acao=continuar]"));
    const cliente = $("[data-novo='pes:RECEITA|clinica alfa']")!;
    expect((cliente.querySelector("input[type=checkbox]") as HTMLInputElement).checked).toBe(false);
    expect(($("[data-novo='pes:DESPESA|posto beta'] input[type=checkbox]") as HTMLInputElement).checked).toBe(true);
    // Marcado sem o documento: diz o que falta e não deixa seguir
    await digitar(cliente.querySelector("[data-campo=documento-novo]") as HTMLInputElement, "123");
    expect(txt($("[data-pendencia]"))).toBe("CNPJ ou CPF inválido: confira os dígitos.");
    expect(($("[data-acao=continuar]") as HTMLButtonElement).disabled).toBe(true);
    await digitar(cliente.querySelector("[data-campo=documento-novo]") as HTMLInputElement, "11.222.333/0001-81");
    await clicar($("[data-acao=continuar]"));
    expect(JSON.parse(enviados[1].body.get("criar") as string)).toEqual({
      categorias: ["DESPESA|combustivel"], centros: [],
      pessoas: [{ chave: "RECEITA|clinica alfa", nome: "", documento: "11.222.333/0001-81" }, { chave: "DESPESA|posto beta" }],
    });
    await clicar($("[data-acao=voltar-etapa]"));
    expect(etapa()).toBe("pessoas");
  });

  it("sem a permissão de cadastrar, a lista diz o motivo e nada fica marcado", async () => {
    rede([{ status: 200, json: previa({ faltam: FALTAM, semCriar: { categorias: "Seu perfil não cadastra categorias.", centros: null, clientes: null, fornecedores: null } }) }]);
    await pagina();
    await escolherArquivo();
    await clicar($("[data-acao=continuar]"));
    expect(txt($("[data-novos=categorias-despesa] [data-sem-criar]"))).toBe("Seu perfil não cadastra categorias.");
    expect(($("[data-novo='cat:DESPESA|combustivel'] input") as HTMLInputElement).disabled).toBe(true);
  });

  it("trocar o que há na planilha confere de novo", async () => {
    const enviados = rede([{ status: 200, json: previa() }, { status: 200, json: previa({ leitura: "DESPESAS" }) }]);
    await pagina();
    await escolherArquivo();
    await digitar($("[data-campo=leitura]") as HTMLSelectElement, "DESPESAS");
    expect(enviados.map((e) => e.body.get("leitura"))).toEqual([null, "DESPESAS"]);
  });

  it("os arquivos já importados: quem, quando e situação; o desfazer é de quem configura a empresa", async () => {
    lotes.atual = [{ id: "l1", entidade: "lancamentos", arquivo: "janeiro.xlsx", criadoEm: "2027-01-05T12:00:00.000Z", quem: "Marina Prado", criados: 7, atualizados: 0, comErro: 2, avisos: 0, desfeitoEm: null, desfeitoPor: null, apagados: 0, pendentes: 7 }];
    await pagina();
    expect(txt($("[data-lote=l1]"))).toMatch(/janeiro\.xlsx\s*Receitas e despesas\s*Marina Prado.*Importada\s*7 criados · 2 com erro/);
    expect($("[data-lote=l1] [data-acao=ver-lote]")).not.toBeNull();
    await pagina(montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));
    expect($("[data-lote=l1] [data-acao=ver-lote]")).toBeNull();
    lotes.atual = [];
  });

  it("aberta pelo Importar ▾ do Extrato ou da Competência, o voltar leva de volta para lá; origem desconhecida, ao Contas a receber", async () => {
    for (const [de, href] of [["extrato", "/financeiro/extrato"], ["competencia", "/financeiro/competencia"], ["qualquer-coisa", "/financeiro/contas-receber"]]) {
      await pagina(permissoesTotais(), de);
      expect($("[data-voltar]")!.getAttribute("href")).toBe(href);
    }
  });
});
