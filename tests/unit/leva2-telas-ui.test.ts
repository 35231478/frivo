// @vitest-environment happy-dom
/**
 * LEVA 2 — as telas (as regras estão em leva2-regras.test.ts):
 *  1. Central da OS: o layout decide pela largura DISPONÍVEL (container query), não pela da tela;
 *  2. Estoque: o selo e o saldo de quem está sem estoque;
 *  3. Clientes: Segmento e Satisfação fora do padrão da lista (continuam em "Colunas");
 *  4. Ficha do cliente: abre em consulta (cadastro como texto) com "Editar" como ação;
 *  5. Histórico da OS: resumo agrupado, registros sob demanda e o registro completo de auditoria;
 *  (6. o gráfico Entradas × Saídas saiu com o Painel financeiro novo, 18/12.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { ocultasEfetivas, PREFERENCIA_VAZIA } from "@/lib/preferencias";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const RAIZ = path.resolve(__dirname, "../..");
const fonte = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");

const nav = vi.hoisted(() => ({ sp: new URLSearchParams(), push: vi.fn() }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<typeof import("@/components/ui/avisos")>()), toast: () => {} }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => nav.sp, usePathname: () => "/",
  useRouter: () => ({ push: nav.push, replace: () => {}, refresh: () => {}, back: () => {} }),
}));

let root: Root | null = null; let caixa: HTMLDivElement;
const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = (sel: string) => caixa.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/[\s ]+/g, " ").trim();async function montar(el: any) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el); }); await flush();
}
beforeEach(() => {
  nav.sp = new URLSearchParams(); nav.push.mockClear();
  globalThis.fetch = vi.fn(async () => new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } })) as any;
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; });

/* ───────────────────────── 1. central da OS ───────────────────────── */

describe("1. central da OS: o layout pela largura disponível", () => {
  it("a Geral (OS no jeito do Field) só vira duas colunas com 56rem disponíveis: a ficha à esquerda, o atendimento à direita; abaixo, uma coluna", () => {
    const css = fonte("app/globals.css");
    expect(css).toContain(".os-central { container: os-central / inline-size; }");
    expect(css).toMatch(/@container os-central \(min-width: 56rem\) \{\s*\.os-colunas \{\s*display: grid; grid-template-columns: minmax\(0, 1fr\) 24rem;/);
    expect(css).toContain('grid-template-areas: "ficha atendimento";');
    // os pares de cartões do Resumo saíram com o Resumo
    expect(css).not.toContain(".os-pares");
  });

  it("a ficha usa as classes de container — e não decide pela tela (xl:/md:)", () => {
    const detalhe = fonte("components/os/os-detalhe.tsx");
    expect(detalhe).toContain('<div className="os-central" role="tabpanel" data-painel-aba="geral">');
    expect(detalhe).toContain('<div className="os-colunas" data-colunas-os>');
    expect(detalhe).toContain('className="os-col-atendimento ');
    expect(detalhe).toContain('className="os-col-ficha ');
    expect(detalhe).not.toMatch(/xl:grid-cols-\[minmax\(0,1fr\)_24rem\]/);
    expect(detalhe).not.toContain("md:grid-cols-2");
  });

  it("o título do painel e o resumo em duas linhas (não quebram no meio); o nome da empresa na trilha não quebra", () => {
    const painel = fonte("components/os/ficha/atendimento.tsx");
    expect(painel).toContain('<p className="text-xs font-medium text-ink-muted mt-0.5 truncate" data-resumo-painel>{resumo.texto}</p>');
    expect(fonte("components/layout/header.tsx")).toContain("whitespace-nowrap truncate max-w-[14rem] shrink-0\" data-trilha-empresa");
  });
});

/* ───────────────────────── 2. estoque ───────────────────────── */

describe("2. estoque: sem estoque não é OK", () => {
  it("o selo diz Sem estoque, em vermelho; o saldo zero também fica vermelho", async () => {
    const { SeloSituacao, SaldoQtd } = await import("@/components/estoque/situacao");
    const selo = renderToStaticMarkup(createElement(SeloSituacao, { situacao: "zerado" }));
    expect(selo).toContain(">Sem estoque<");
    expect(selo).toContain("bg-atrasado-claro");
    expect(renderToStaticMarkup(createElement(SeloSituacao, { situacao: "ok" }))).toContain(">Em estoque<");
    expect(renderToStaticMarkup(createElement(SaldoQtd, { saldo: 0, unidade: "un", situacao: "zerado" }))).toContain("text-atrasado");
    expect(renderToStaticMarkup(createElement(SaldoQtd, { saldo: 12, unidade: "un", situacao: "ok" }))).toContain("text-ink");
  });

  it("a lista filtra por Sem estoque, e os contadores da faixa vêm da contagem de alertas (um por situação)", async () => {
    const { FILTROS_SITUACAO } = await import("@/lib/estoque/servidor");
    expect(FILTROS_SITUACAO).toEqual({ zerado: "Sem estoque", abaixo: "Abaixo do mínimo", negativo: "Saldo negativo" });
    expect(fonte("components/estoque/lista-estoque.tsx")).toContain("<ContadoresEstoque negativo={alertas.negativo} semEstoque={alertas.semEstoque} abaixo={alertas.abaixo} />");
  });
});

/* ───────────────────────── 3. clientes ───────────────────────── */

describe("3. clientes: Segmento e Satisfação fora do padrão", () => {
  it("as duas colunas nascem escondidas (oculta) e continuam no menu Colunas", () => {
    const pagina = fonte("app/(dashboard)/clientes/page.tsx");
    expect(pagina).toContain('{ id: "segmento", titulo: "Segmento", largura: 140, ordenar: "segmento", classe: "truncate", oculta: true }');
    // (leva 3) a Satisfação passou a ser a média do aceite das OS: calculada, sem ordenar pela coluna. Cadastros iguais
    // ao Field: é a coluna "Média de avaliação" do Field; desde 23/12 o padrão é o do Conta Azul e ela fica em Colunas
    expect(pagina).toContain('{ id: "satisfacao", titulo: "Média de avaliação", largura: 150, ordenar: "satisfacao", oculta: true }');
    // sem preferência salva, a regra da tabela esconde exatamente as duas
    const ocultas = ocultasEfetivas(PREFERENCIA_VAZIA, [{ id: "nome" }, { id: "segmento", oculta: true }, { id: "satisfacao", oculta: true }, { id: "os" }] as any);
    expect([...ocultas].sort()).toEqual(["satisfacao", "segmento"]);
    // quem já escolheu as colunas continua com a escolha dele
    expect([...ocultasEfetivas({ ...PREFERENCIA_VAZIA, ocultas: [] }, [{ id: "segmento", oculta: true }] as any)]).toEqual([]);
  });
});

/* ───────────────────────── 4. ficha do cliente ───────────────────────── */

const CLIENTE: any = {
  id: "cl1", nome: "Clínica Vida Plena Ltda", nomeFantasia: "Vida Plena", tipoPessoa: "JURIDICA", cpfCnpj: "11222333000181",
  ativo: true, statusFinanceiro: "ADIMPLENTE", logo: null, observacoes: "Portaria fecha às 18h.", satisfacao: null,
  tabelaPreco: { nome: "Contrato", ativo: true }, emailsFaturamento: ["financeiro@vidaplena.com.br"],
  endereco: "Av. Brasil", numero: "900", bairro: "Jardim América", cidade: "São Paulo", estado: "SP", cep: "01430-000",
  unidades: [{ id: "u1", nome: "Matriz", principal: true, logradouro: "Rua das Flores", numero: "120", bairro: "Centro", cidade: "São Paulo", estado: "SP" }],
  contatosCliente: [{ id: "k1", nome: "Marta", cargo: "Gerente", principal: true, telefone: "11988887777", email: "marta@vidaplena.com.br" }],
  anexos: [{ id: "a1", nome: "contrato.pdf", tipo: "application/pdf", tamanho: 1000, criadoEm: "2026-11-01" }], interacoes: [], _count: { contratos: 1 },
};
async function montarCliente(props: any, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ClienteForm } = await import("@/components/forms/cliente-form");
  await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(ClienteForm, { initialData: CLIENTE, ...props }) }));
}

describe("4. ficha do cliente: consulta, com Editar como ação", () => {
  it("em consulta, só os seis campos da Geral do Field se editam ali; o resto é texto, e nada de Salvar sem mudança", async () => {
    await montarCliente({ consulta: true });
    const ficha = $("[data-ficha-cliente]")!;
    expect(ficha).not.toBeNull();
    // (cadastros iguais ao Field) nome, documento, telefone, celular, e-mail e observações (linha 112), e a imagem, que
    // grava na hora; contatos e locais são os gerenciadores de sempre, que abrem o formulário só no "Novo"/lápis
    expect([...ficha.querySelectorAll("input, textarea, select")].filter((e) => (e as HTMLInputElement).type !== "file").map((e) => e.getAttribute("data-campo-cliente")))
      .toEqual(["nome", "cpfCnpj", "telefone", "celular", "email", "observacoes"]);
    // e o formulário de Dados gerais não está na página (nem escondido): nada de campo de nome ou documento
    expect(caixa.querySelector('input[name="nome"], input[name="cpfCnpj"], select[name="tipoPessoa"]')).toBeNull();
    expect(($('[data-campo-cliente="cpfCnpj"]') as HTMLInputElement).value).toBe("11.222.333/0001-81");
    // Leva H: o ENDEREÇO PRINCIPAL (o do cadastro, numa linha) fica nos dados. Cadastros iguais ao Field (mudança
    // intencional): os locais de atendimento voltaram para a Geral, no bloco "Dados da localização"
    expect(txt(ficha)).toContain("Av. Brasil, 900 · Jardim América · São Paulo/SP · CEP 01430-000");
    expect(txt($("[data-dados-localizacao]"))).toContain("Rua das Flores, 120 · Centro · São Paulo/SP");
    expect(txt($('[data-endereco="u1"]'))).toContain("Rua das Flores, 120 · Centro · São Paulo/SP");
    expect(txt(ficha)).toContain("Marta");
    expect(txt(ficha)).toContain("financeiro@vidaplena.com.br");
    expect(txt(caixa)).not.toMatch(/\bSalvar\b/);
    expect(txt(caixa)).not.toContain("Modo somente leitura");
  });

  it("\"Editar\" leva à edição — na mesma aba em que a pessoa está", async () => {
    await montarCliente({ consulta: true });
    expect($$("[data-editar-cliente]").map((a) => a.getAttribute("href"))).toEqual(["/clientes/cl1/editar"]);
    // Leva H: a antiga aba Relacionamento virou o Histórico automático
    await act(async () => { [...caixa.querySelectorAll("[data-abas-cliente] button")].find((b) => txt(b) === "Histórico")!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect($("[data-editar-cliente]")!.getAttribute("href")).toBe("/clientes/cl1/editar?aba=historico");
    // (cadastros iguais ao Field) as observações ficam em Dados do cliente, na Geral
    expect(($('[data-campo-cliente="observacoes"]') as HTMLTextAreaElement).value).toBe("Portaria fecha às 18h.");
  });

  it("sem permissão de editar, a ficha não oferece Editar; o status é só um selo", async () => {
    await montarCliente({ consulta: true }, montarPermissoes({ clientes: ["visualizar"] }));
    expect($("[data-editar-cliente]")).toBeNull();
    expect(caixa.querySelector('button[title="Mudar status do cliente"]')).toBeNull();
  });

  it("anexos em consulta: dá para ver, não para enviar nem excluir", async () => {
    await montarCliente({ consulta: true, abaInicial: "documentos" });
    expect(txt(caixa)).toContain("contrato.pdf");
    expect(caixa.querySelector('button[title="Visualizar"]')).not.toBeNull();
    expect(caixa.querySelector('button[title="Excluir"]')).toBeNull();
    expect(txt(caixa)).not.toContain("Enviar anexo");
  });

  it("a edição continua formulário; Cancelar volta para a ficha (não para a lista)", async () => {
    await montarCliente({});
    expect($("[data-ficha-cliente]")).toBeNull();
    expect(caixa.querySelectorAll("input").length).toBeGreaterThan(3);
    // pj4 (H11, mudança intencional): Cancelar virou link (o aviso de sair sem salvar pergunta antes), não router.push
    expect([...caixa.querySelectorAll("a")].find((a) => txt(a) === "Cancelar")!.getAttribute("href")).toBe("/clientes/cl1");
  });

  it("a lista, a busca e o olho de quem só consulta levam à ficha; o lápis leva à edição", () => {
    const lista = fonte("app/(dashboard)/clientes/page.tsx");
    expect(lista).not.toContain("/editar`");
    expect(lista.match(/`\/clientes\/\$\{c\.id\}`/g)?.length).toBe(3);
    expect(fonte("lib/listas/sugestoes.ts")).toContain("href: `/clientes/${c.id}` })");
    expect(fonte("components/clientes/cliente-acoes.tsx")).toContain("href={avulso ? ficha : `${ficha}/editar`}");
    expect(fonte("app/(dashboard)/clientes/[id]/page.tsx")).toContain("<ClienteForm consulta abaInicial={aba}");
  });
});

/* ───────────────────────── 5. histórico da OS ───────────────────────── */

const H = (i: number, min: number, acao: string, detalhes: string | null, quem = "Sérgio") =>
  ({ id: `h${String(i).padStart(2, "0")}`, acao, detalhes, criadoEm: new Date(Date.UTC(2026, 10, 23, 11, 0) + min * 60_000).toISOString(), usuario: { nome: quem } });
const HISTORICO = [
  H(1, 0, "OS criada", "Ordem de serviço OS-1 aberta", "Admin"),
  H(2, 1, "Atividade adicionada", "Preventiva", "Admin"), H(3, 1, "Status automático", "ABERTA → AGENDADA", "Admin"),
  H(4, 600, "Status da atividade alterado", `"Preventiva": AGENDADA → EM_ANDAMENTO (app do técnico)`), H(5, 600, "Status automático", "AGENDADA → EM_ANDAMENTO"),
  ...[6, 7, 8, 9, 10].map((i) => H(i, 600 + i, "Foto adicionada", `Antes — sala ${100 + i} (app do técnico)`)),
  ...[11, 12, 13].map((i) => H(i, 620 + i, "Item executado", `Item ${i}`)),
  H(14, 700, "Status da atividade alterado", `"Preventiva": EM_ANDAMENTO → CONCLUIDA`),
].reverse();

describe("5. histórico da OS: o resumo do gestor e a auditoria sob demanda", () => {
  it("o resumo (do Frivo): linhas agrupadas, sem código de status", async () => {
    const { HistoricoOs } = await import("@/components/os/ficha/historico-os");
    await montar(createElement(HistoricoOs, { historico: HISTORICO }));
    await act(async () => { $('[data-modo-historico="resumo"]')!.click(); });
    const linhas = $$("[data-historico-item]");
    expect(linhas.length).toBe(6);
    const texto = txt(caixa);
    expect(texto).toContain("5 fotos adicionadas");
    expect(texto).toContain("3 itens executados");
    expect(texto).toContain("Atividade iniciada");
    expect(texto).toContain("· OS em execução");
    expect(texto).not.toMatch(/EM_ANDAMENTO|AGENDADA →|app do técnico/);
  });

  it("uma linha agrupada abre os registros dela — com a hora e o texto gravado", async () => {
    const { HistoricoOs } = await import("@/components/os/ficha/historico-os");
    await montar(createElement(HistoricoOs, { historico: HISTORICO }));
    await act(async () => { $('[data-modo-historico="resumo"]')!.click(); });
    const fotos = $$("[data-historico-item]").find((l) => txt(l).includes("5 fotos adicionadas"))!;
    const abrir = fotos.querySelector("[data-historico-abrir]") as HTMLButtonElement;
    expect(txt(abrir)).toBe("Ver os 5 registros");
    await act(async () => { abrir.click(); });
    expect(fotos.querySelectorAll("[data-historico-registros] li").length).toBe(5);
    expect(txt(fotos)).toContain("Antes — sala 110 (app do técnico)");
  });

  it("por padrão, \"Por dia\" (como no Field): cada evento como foi gravado (a auditoria inteira)", async () => {
    const { HistoricoOs } = await import("@/components/os/ficha/historico-os");
    await montar(createElement(HistoricoOs, { historico: HISTORICO }));
    await act(async () => { $('[data-modo-historico="registro"]')!.click(); });
    expect($("[data-historico]")!.getAttribute("data-historico")).toBe("registro");
    expect($$("[data-historico-registro]").length).toBe(8);
    await act(async () => { $("[data-historico-todo]")!.click(); });
    expect($$("[data-historico-registro]").length).toBe(HISTORICO.length);
    expect(txt(caixa)).toContain("Agendada → Em execução");
    expect(txt(caixa)).not.toContain("EM_ANDAMENTO");
  });

  it("sem registro: \"Nenhum registro.\"", async () => {
    const { HistoricoOs } = await import("@/components/os/ficha/historico-os");
    await montar(createElement(HistoricoOs, { historico: [] }));
    expect(txt(caixa)).toBe("Nenhum registro.");
  });
});
