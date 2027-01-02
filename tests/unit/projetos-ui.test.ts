// @vitest-environment happy-dom
/**
 * Projetos / obras (O-1, PR A) nas telas, num DOM de verdade (o servidor é um substituto que devolve o que o teste manda; as
 * regras e o banco estão em projetos-regras e projetos-pg):
 *  - o cabeçalho: UMA ação principal pela situação e o menu "Mais", por permissão; quem só visualiza não vê ações;
 *  - mudar a situação: pausar e cancelar pedem o motivo, no campo;
 *  - o Resumo: avanço, prazo, pendências e os dados; o estado vazio de etapas e documentos;
 *  - as etapas: a lista com peso, soma, quantidade e avanço; a gaveta com erro no campo (técnico e equipe num campo só);
 *    subir e descer mandam a ordem inteira;
 *  - a gaveta do projeto: título e cliente obrigatórios no campo; o corpo que vai ao servidor;
 *  - os documentos: enviar exige tipo e arquivo, no campo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { ProjetoTela as Projeto, OpcoesProjeto } from "@/lib/projetos/servidor";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1366 });
const navegacao = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: navegacao.push, replace: vi.fn() }), usePathname: () => "/projetos/p1", useSearchParams: () => new URLSearchParams() }));

const AGORA = new Date("2026-12-30T15:00:00.000Z");
let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
  navegacao.push.mockClear(); navegacao.refresh.mockClear();
  pedidos = []; respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    let corpo: any;
    if (init?.body instanceof FormData) corpo = Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === "string" ? v : (v as File).name]));
    else corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    pedidos.push({ url, metodo, corpo });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: url.endsWith("/documentos") && metodo === "GET" ? { versoes: {} } : [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root; vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

const $ = <T extends Element = HTMLElement>(s: string) => (document.body.querySelector(s) as T | null);
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const escolher = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
};
async function montar(elemento: React.ReactElement) {
  if (root) { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(elemento); });
  await esperar();
}

const OPCOES: OpcoesProjeto = {
  usuarios: [{ id: "uA", nome: "Gabriela (fictícia)" }], tecnicos: [{ id: "tRita", nome: "Rita Campos (fictícia)" }],
  equipes: [{ id: "eqNorte", nome: "Norte" }], tiposOs: [{ id: "toInst", nome: "Instalação" }],
};
const ETAPA = (extra: Partial<Projeto["etapas"][number]> = {}): Projeto["etapas"][number] => ({
  id: "et1", ordem: 1, nome: "Instalação dos aparelhos", descricao: null, peso: 60, dataInicio: "2027-01-15", dataFim: "2027-03-05", tecnicoId: null, equipeId: "eqNorte",
  tipoOsId: "toInst", tecnicoNome: null, equipeNome: "Norte", tipoOsNome: "Instalação", quantidadePrevista: 50, unidadeQuantidade: "aparelhos", frequenciaOs: "DIARIA", valor: null,
  avancoManual: null, avancoManualMotivo: null, avanco: 24, origemAvanco: "QUANTIDADE", execucao: { osTotal: 0, osConcluidas: 0, quantidadeExecutada: 12 }, ...extra,
});
const PROJETO = (extra: Partial<Projeto> = {}): Projeto => ({
  id: "p1", numero: "OBR-7", titulo: "Climatização do edifício-sede (fictício)", descricao: null, clienteId: "c1", unidadeId: "u1", responsavelId: "uA",
  clienteNome: "Condomínio Aurora (fictício)", unidadeNome: "Torre A", unidadeEndereco: "Rua Exemplo, 100 — Centro — Goiânia/GO", responsavelNome: "Gabriela (fictícia)",
  dataInicio: "2026-12-01", dataFim: "2027-03-30", dataInicioReal: "2026-12-01", dataEntrega: null, valorFechado: 480000, formaRecebimento: "MEDICAO", recebimentoObs: "Saldo por medição mensal", planoRecebimento: null,
  situacao: "EM_EXECUCAO", situacaoMotivo: null, situacaoEm: null, incluiSabado: true, incluiDomingo: false, avancoManual: null, avancoManualMotivo: null,
  avanco: 14.4, avancoEhManual: false, avancoCalculado: 14.4, ativo: true, criadoEm: "2026-11-20T12:00:00.000Z", aditivos: { total: 0, aprovados: 0, valor: 0, valorVigente: null, prazoOriginal: null },
  etapas: [ETAPA({ id: "et0", ordem: 1, nome: "Infraestrutura", peso: 40, quantidadePrevista: null, unidadeQuantidade: null, avanco: 0, origemAvanco: "SEM_DADOS", execucao: { osTotal: 0, osConcluidas: 0, quantidadeExecutada: 0 } }), ETAPA({ ordem: 2 })],
  documentos: [], historico: [{ id: "h1", acao: "CRIOU", usuarioNome: "Gabriela (fictícia)", detalhes: "OBR-7 — Climatização", criadoEm: "2026-11-20T12:00:00.000Z" }],
  ...extra,
});
async function abrir(projeto: Projeto = PROJETO(), permissoes: Permissoes = permissoesTotais(), abaInicial?: string) {
  const { Avisos } = await import("@/components/ui/avisos");
  const [{ ProjetoTela }, { PermissoesProvider }] = await Promise.all([import("@/components/projetos/projeto-tela"), import("@/components/providers/permissoes-provider")]);
  await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, createElement(ProjetoTela, { projeto, opcoes: OPCOES, abaInicial }), createElement(Avisos)) }));
}
async function itensDoMais() { await clicar($("[data-menu-mais]")); return $$("[data-item]").map((e) => e.getAttribute("data-item")); }

describe("o cabeçalho: a ação principal e o menu 'Mais'", () => {
  it("cada situação tem a sua ação principal; as outras transições, editar, avanço e inativar ficam no 'Mais'", async () => {
    await abrir(PROJETO({ situacao: "EM_ORCAMENTO" }));
    expect($("[data-acao-principal]")?.getAttribute("data-acao-principal")).toBe("APROVADO");
    expect(await itensDoMais()).toEqual(["editar", "avanco", "relatorio", "aditivo", "situacao-CANCELADO", "inativar", "excluir"]);
    await abrir();
    expect(texto($("[data-acao-principal]"))).toBe("Marcar como entregue");
    expect(await itensDoMais()).toEqual(["editar", "avanco", "relatorio", "aditivo", "situacao-PAUSADO", "situacao-CANCELADO", "inativar", "excluir"]);
    await abrir(PROJETO({ situacao: "PAUSADO" }));
    expect(texto($("[data-acao-principal]"))).toBe("Retomar execução");
    await abrir(PROJETO({ situacao: "CANCELADO" }));
    expect($("[data-acao-principal]")).toBeNull();
    expect(await itensDoMais()).toEqual(["editar", "avanco", "relatorio", "aditivo", "situacao-EM_ORCAMENTO", "inativar", "excluir"]);
  });
  it("quem só visualiza não vê ação nenhuma; quem edita sem excluir não vê inativar; o inativo mostra Reativar", async () => {
    await abrir(PROJETO(), montarPermissoes({ projetos: ["visualizar"] }));
    expect($("[data-acao-principal]")).toBeNull();
    expect($("[data-menu-mais]")).toBeNull();
    await abrir(PROJETO(), montarPermissoes({ projetos: ["visualizar", "editar"] }));
    expect(await itensDoMais()).not.toContain("inativar");
    await abrir(PROJETO({ ativo: false }), montarPermissoes({ projetos: ["visualizar", "editar"] }));
    expect($("[data-selo-inativo]")?.textContent).toBe("Inativa"); // a obra
    expect($("[data-acao-principal]")).toBeNull();
    expect($("[data-inativar-registro='reativar']")).toBeTruthy();
  });
  it("pausar pede o motivo no campo; com o motivo, vai ao servidor", async () => {
    await abrir();
    await itensDoMais();
    await clicar($("[data-item='situacao-PAUSADO']"));
    expect($("[data-mudar-situacao='PAUSADO']")).toBeTruthy();
    await clicar($("[data-confirmar-situacao]"));
    expect(pedidos.filter((p) => p.url.endsWith("/situacao"))).toHaveLength(0);
    const campo = $("[data-motivo-situacao-campo]");
    expect(campo?.getAttribute("aria-invalid")).toBe("true");
    expect(texto(document.getElementById(campo!.getAttribute("aria-describedby")!.split(" ").find((i) => document.getElementById(i)?.textContent?.includes("motivo")) ?? ""))).toBe("Informe o motivo.");
    await digitar(campo, "Aguardando liberação do forro");
    await clicar($("[data-confirmar-situacao]"));
    expect(pedidos.at(-1)).toEqual({ url: "/api/projetos/p1/situacao", metodo: "POST", corpo: { situacao: "PAUSADO", motivo: "Aguardando liberação do forro" } });
    expect(navegacao.refresh).toHaveBeenCalled();
  });
});

describe("o Resumo", () => {
  it("o avanço, o prazo com os dias, as pendências e os dados da obra", async () => {
    await abrir();
    expect($("[data-bloco-avanco] [data-avanco]")?.getAttribute("data-avanco")).toBe("14.4");
    expect(texto($("[data-origem-avanco]"))).toBe("Calculado pelas etapas · esperado hoje 25%");
    expect(texto($("[data-bloco-prazo] [data-prazo]"))).toBe("Até 30/03/2027");
    expect(texto($("[data-dias]"))).toBe("30 de 120 dias decorridos");
    // PRJ-07: o bloco é o que falta no cadastro ("Pendências" fica só na Entrega)
    expect(texto($("[data-bloco-pendencias] h2"))).toBe("Cadastro a completar");
    expect(texto($("[data-sem-pendencias]"))).toBe("Cadastro completo");
    expect(texto($("[data-dado='valor'] dd"))).toContain("480.000,00");
    // O recebimento mora na aba Financeiro; sábado e domingo, na programação das OS
    expect($("[data-dado='recebimento']")).toBeNull();
    expect($("[data-dado='fim-de-semana']")).toBeNull();
  });
  it("as pendências dizem o que falta: pesos, período, quem executa, responsável", async () => {
    await abrir(PROJETO({ responsavelId: null, responsavelNome: null, etapas: [ETAPA({ peso: 60, dataFim: null, equipeId: null, equipeNome: null })] }));
    expect($$("[data-bloco-pendencias] li").map(texto)).toEqual([
      "Sem responsável", "Soma dos pesos das etapas: 60%", "1 etapa sem período", "1 etapa sem técnico ou equipe",
    ]);
  });
  it("a obra atrasada e a pausada com o motivo", async () => {
    vi.setSystemTime(new Date("2027-04-04T15:00:00.000Z"));
    await abrir(PROJETO({ situacao: "PAUSADO", situacaoMotivo: "Aguardando o cliente", situacaoEm: "2027-03-01T12:00:00.000Z" }));
    expect(texto($("[data-bloco-prazo] [data-prazo]"))).toBe("5 dias de atraso");
    expect(texto($("[data-motivo-situacao]"))).toBe("Pausada em 01/03/2027: Aguardando o cliente");
  });
});

describe("as etapas", () => {
  it("a lista mostra a ordem, o peso, a soma, a quantidade executada e o avanço; o estado vazio", async () => {
    await abrir(PROJETO(), permissoesTotais(), "etapas");
    expect(texto($("[data-soma-pesos]"))).toBe("2 etapas · soma dos pesos 100%");
    expect($$("[data-etapa-nome]").map(texto)).toEqual(["Infraestrutura · peso 40%", "Instalação dos aparelhos · peso 60%"]);
    expect(texto($("[data-etapa='et1'] [data-etapa-quantidade]"))).toBe("12 de 50 aparelhos");
    await abrir(PROJETO({ etapas: [] }), permissoesTotais(), "etapas");
    expect($("[data-etapas-vazio]")).toBeTruthy();
    await abrir(PROJETO({ etapas: [] }), montarPermissoes({ projetos: ["visualizar"] }), "etapas");
    expect($("[data-nova-etapa]")).toBeNull();
    expect(texto($("[data-etapas-vazio]"))).toBe("Nenhuma etapa cadastrada.");
  });
  it("descer manda a ordem inteira ao servidor", async () => {
    await abrir(PROJETO(), permissoesTotais(), "etapas");
    expect(($("[data-etapa='et0'] [data-subir]") as HTMLButtonElement).disabled).toBe(true);
    await clicar($("[data-etapa='et0'] [data-descer]"));
    expect(pedidos.at(-1)).toEqual({ url: "/api/projetos/p1/etapas", metodo: "PUT", corpo: { ordem: ["et1", "et0"] } });
  });
  it("a gaveta: o nome é obrigatório no campo; a recusa do servidor em técnico ou equipe cai em 'Quem executa'; o corpo que vai", async () => {
    await abrir(PROJETO(), permissoesTotais(), "etapas");
    await clicar($("[data-nova-etapa]"));
    await clicar($("[data-salvar-etapa]"));
    expect($("[data-campo-nome-etapa]")?.getAttribute("aria-invalid")).toBe("true");
    expect(pedidos.some((p) => p.metodo === "POST")).toBe(false);
    await digitar($("[data-campo-nome-etapa]"), "Rede frigorígena");
    await digitar($("[data-campo-peso]"), "25,5");
    await escolher($("[data-campo-executor]"), "t:tRita");
    await escolher($("[data-campo-frequencia]"), "SEMANAL");
    respostas["POST /api/projetos/p1/etapas"] = { status: 400, corpo: { erro: "O técnico está inativo.", campos: { tecnicoId: "O técnico está inativo." } } };
    await clicar($("[data-salvar-etapa]"));
    expect(pedidos.at(-1)).toMatchObject({ metodo: "POST", corpo: { nome: "Rede frigorígena", peso: 25.5, tecnicoId: "tRita", equipeId: null, frequenciaOs: "SEMANAL", quantidadePrevista: null, avancoManual: null } });
    expect($("[data-campo-executor]")?.getAttribute("aria-invalid")).toBe("true");
    respostas["POST /api/projetos/p1/etapas"] = { status: 201, corpo: { id: "novo" } };
    await escolher($("[data-campo-executor]"), "e:eqNorte");
    await clicar($("[data-salvar-etapa]"));
    expect(pedidos.at(-1)?.corpo).toMatchObject({ tecnicoId: null, equipeId: "eqNorte" });
    expect(navegacao.refresh).toHaveBeenCalled();
  });
  it("o avanço manual da etapa pede o motivo", async () => {
    await abrir(PROJETO(), permissoesTotais(), "etapas");
    await clicar($("[data-etapa='et1'] [data-editar-etapa]"));
    await digitar($("[data-campo-avanco-etapa]"), "40");
    await clicar($("[data-salvar-etapa]"));
    expect($("[data-campo-motivo-avanco-etapa]")?.getAttribute("aria-invalid")).toBe("true");
    expect(pedidos.some((p) => p.metodo === "PUT")).toBe(false);
  });
});

describe("a gaveta do projeto", () => {
  it("título e cliente obrigatórios no campo; o valor digitado vai como número", async () => {
    const { ProjetoGaveta } = await import("@/components/projetos/projeto-gaveta");
    const { Avisos } = await import("@/components/ui/avisos");
    respostas["GET /api/clientes"] = { status: 200, corpo: [{ id: "c1", nome: "Condomínio Aurora (fictício)" }] };
    await montar(createElement("div", null, createElement(ProjetoGaveta, { aberto: true, onFechar: () => {}, usuarios: OPCOES.usuarios }), createElement(Avisos)));
    await clicar($("[data-salvar-projeto]"));
    expect($("[data-campo-titulo]")?.getAttribute("aria-invalid")).toBe("true");
    expect(texto($("[data-gaveta-projeto]"))).toContain("Escolha o cliente.");
    expect(pedidos.some((p) => p.metodo === "POST")).toBe(false);
  });
  describe("gerar obra de orçamento já cobrado", () => {
    const INICIAL = { titulo: "Sede (fictícia)", descricao: null, clienteId: "c1", unidadeId: null, responsavelId: null, dataInicio: null, dataFim: null, valorFechado: 10000, orcamentoId: "o1" };
    const COBRANCA = { medicaoId: "m1", numeros: "Fatura 2027-0001", valor: 10000, parcelas: 3, motivo: null };
    const abrirCom = async (cobranca: unknown) => {
      const { ProjetoGaveta } = await import("@/components/projetos/projeto-gaveta");
      const { Avisos } = await import("@/components/ui/avisos");
      respostas["GET /api/clientes"] = { status: 200, corpo: [{ id: "c1", nome: "Condomínio Aurora (fictício)" }] };
      respostas["POST /api/projetos"] = { status: 201, corpo: { id: "p9", numero: "OBR-9" } };
      await montar(createElement("div", null, createElement(ProjetoGaveta, { aberto: true, onFechar: () => {}, usuarios: OPCOES.usuarios, inicial: INICIAL as any, cobranca: cobranca as any }), createElement(Avisos)));
    };
    const criadas = () => pedidos.filter((p) => p.metodo === "POST").map((p) => p.corpo.trocarFaturaId);
    const botao = (t: string) => $$("button").find((b) => texto(b) === t);

    it("intacta: oferece a troca, desmarcada; marcada, pede confirmação antes de criar", async () => {
      await abrirCom(COBRANCA);
      expect(texto($("[data-cobranca-do-orcamento]"))).toContain("Orçamento já cobrado: Fatura 2027-0001, R$ 10.000,00 em 3 parcelas.");
      const caixaTroca = $<HTMLInputElement>("[data-trocar-cobranca]")!;
      expect(caixaTroca.checked).toBe(false);
      await clicar(caixaTroca);
      await clicar($("[data-salvar-projeto]"));
      expect(criadas()).toEqual([]);
      expect(texto(document.body)).toContain("A fatura 2027-0001 (R$ 10.000,00) será cancelada.");
      await clicar(botao("Trocar e criar obra"));
      expect(criadas()).toEqual(["m1"]);
      expect(texto(document.body)).toContain("Cobrança passada para o plano da obra.");
    });
    it("sem marcar: cria a obra e não pede troca", async () => {
      await abrirCom(COBRANCA);
      await clicar($("[data-salvar-projeto]"));
      expect(criadas()).toEqual([undefined]);
    });
    it("que já andou: diz por quê e não oferece", async () => {
      await abrirCom({ ...COBRANCA, medicaoId: null, motivo: "A fatura já tem boleto." });
      expect($("[data-trocar-cobranca]")).toBeNull();
      expect(texto($("[data-cobranca-mantida]"))).toBe("A fatura já tem boleto. A cobrança continua como está.");
    });
  });
  it("a Nova obra é o mínimo: título, cliente, local, responsável, período e valor (sem recebimento, sábado, domingo nem descrição)", async () => {
    const { ProjetoGaveta } = await import("@/components/projetos/projeto-gaveta");
    await montar(createElement(ProjetoGaveta, { aberto: true, onFechar: () => {}, usuarios: OPCOES.usuarios }));
    const rotulos = $$("[data-gaveta-projeto] label").map(texto).filter(Boolean);
    expect(rotulos).toEqual(["Título*", "Cliente*", "Local", "Responsável", "Início previsto", "Fim previsto", "Valor fechado (R$)"]);
    expect($("[data-inclui-sabado]")).toBeNull();
    expect($("[data-campo-recebimento]")).toBeNull();
  });
  it("cliente com um local só: a obra nova já vem com ele; com dois, a pessoa escolhe", async () => {
    const { ProjetoGaveta } = await import("@/components/projetos/projeto-gaveta");
    respostas["GET /api/escolha-cadastro?papel=cliente"] = { status: 200, corpo: [["c1", "Padaria Aurora (fictícia)"], ["c2", "Rede Boreal (fictícia)"]].map(([valor, nome]) => ({ valor, nome, tipo: "Cliente", falta: false })) };
    respostas["GET /api/unidades?clienteId=c1"] = { status: 200, corpo: [{ id: "u1", nome: "Loja", ativo: true }] };
    respostas["GET /api/unidades?clienteId=c2"] = { status: 200, corpo: [{ id: "u2", nome: "Norte", ativo: true }, { id: "u3", nome: "Sul", ativo: true }] };
    await montar(createElement(ProjetoGaveta, { aberto: true, onFechar: () => {}, usuarios: OPCOES.usuarios }));
    const cliente = async (id: string) => {
      const campo = $("[data-gaveta-projeto] [data-campo-cadastro]")!;
      const busca = campo.querySelector("input");
      if (busca) { await act(async () => busca.focus()); await esperar(); } else await clicar(campo.querySelector("button"));
      await clicar($(`[data-cliente-opcao="${id}"]`));
    };
    await digitar($("[data-campo-titulo]"), "Troca de split");
    await cliente("c1");
    await clicar($("[data-salvar-projeto]"));
    expect(pedidos.filter((x) => x.metodo === "POST").at(-1)?.corpo).toMatchObject({ clienteId: "c1", unidadeId: "u1" });
    await cliente("c2");
    await clicar($("[data-salvar-projeto]"));
    expect(pedidos.filter((x) => x.metodo === "POST").at(-1)?.corpo).toMatchObject({ clienteId: "c2", unidadeId: null });
  });
  it("editar manda o que está na tela (o valor em número) por PUT, sem recebimento nem dias de trabalho", async () => {
    const { ProjetoGaveta } = await import("@/components/projetos/projeto-gaveta");
    const p = PROJETO();
    respostas["PUT /api/projetos/p1"] = { status: 200, corpo: { mudou: true, detalhes: [] } };
    await montar(createElement(ProjetoGaveta, { aberto: true, onFechar: () => {}, usuarios: OPCOES.usuarios, inicial: p }));
    expect(($("[data-campo-valor]") as HTMLInputElement).value).toBe("480.000,00");
    await digitar($("[data-campo-valor]"), "500.000,50");
    await clicar($("[data-salvar-projeto]"));
    const put = pedidos.find((x) => x.metodo === "PUT")!;
    expect(put).toMatchObject({ url: "/api/projetos/p1", corpo: { titulo: p.titulo, clienteId: "c1", valorFechado: 500000.5 } });
    expect(Object.keys(put.corpo)).not.toContain("formaRecebimento");
    expect(Object.keys(put.corpo)).not.toContain("incluiSabado");
  });
});

describe("a aba Financeiro", () => {
  // O-4 (PR A): o plano de recebimento substituiu a forma de recebimento (testes completos em projetos-recebimento-ui)
  const PLANO = { plano: null, faturamento: "SERVICO", divisaoTipo: null, divisaoMateriais: null, recebimentoObs: "Saldo por medição mensal", formaRecebimentoAntiga: "MEDICAO", valorFechado: 480000, linhas: [], total: 0, aviso: null, pelasMedicoes: null };
  it("o valor fechado e o plano (a forma antiga sugere o plano); quem só visualiza lê", async () => {
    respostas["GET /api/projetos/p1/plano-recebimento"] = { status: 200, corpo: PLANO };
    await abrir(PROJETO(), permissoesTotais(), "financeiro");
    expect(texto($("[data-valor-fechado]"))).toContain("480.000,00");
    expect(($("[data-campo-plano]") as HTMLSelectElement).value).toBe("MEDICAO");
    expect(($("[data-salvar-plano]") as HTMLButtonElement).disabled).toBe(true);
    await abrir(PROJETO(), montarPermissoes({ projetos: ["visualizar", "editar"] }), "financeiro");
    expect($("[data-salvar-plano]")).toBeNull();
    expect(($("[data-campo-plano]") as HTMLSelectElement).disabled).toBe(true);
  });
});

describe("os documentos", () => {
  it("o estado vazio; enviar exige tipo e arquivo, no campo", async () => {
    await abrir(PROJETO(), permissoesTotais(), "documentos");
    expect($("[data-documentos-vazio]")).toBeTruthy();
    await clicar($("[data-enviar-documento]"));
    await clicar($("[data-confirmar-documento]"));
    expect($("[data-campo-tipo-documento]")?.getAttribute("aria-invalid")).toBe("true");
    expect(texto($("[data-gaveta-documento]"))).toContain("Escolha o arquivo.");
    expect(pedidos.some((p) => p.metodo === "POST")).toBe(false);
  });
  it("a lista: tipo, descrição, quem enviou; baixar aponta para a rota; sem editar, só baixar", async () => {
    const doc = { id: "d1", tipo: "ART" as const, descricao: "ART de execução", arquivoNome: "art.pdf", arquivoTipo: "application/pdf", arquivoTamanho: 204800, enviadoPorNome: "Gabriela (fictícia)", visivelCliente: false, criadoEm: "2026-12-02T12:00:00.000Z" };
    await abrir(PROJETO({ documentos: [doc] }), montarPermissoes({ projetos: ["visualizar"] }), "documentos");
    expect(texto($("[data-documento='d1']"))).toContain("ART de execução");
    expect(texto($("[data-documento='d1']"))).toContain("art.pdf · 200 KB · Gabriela (fictícia) · 02/12/2026");
    expect($("[data-baixar-documento]")?.getAttribute("href")).toBe("/api/projetos/p1/documentos/d1");
    expect($("[data-substituir-documento]")).toBeNull();
    expect($("[data-excluir-documento]")).toBeNull();
    expect($("[data-enviar-documento]")).toBeNull();
  });
});
