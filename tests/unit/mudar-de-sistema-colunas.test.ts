// @vitest-environment happy-dom
/**
 * Mudar de sistema: a planilha exportada pelo Conta Azul e pelo Field Control entra com os nomes de coluna deles, sem
 * editar nem ligar à mão. O dado que a planilha tem e ninguém reconheceu aparece em destaque antes de gravar.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { clientesPeloNome } from "@/lib/clientes/por-nome";
import { IMPORTACOES, type EntidadeImportacao } from "@/lib/importacao/entidades";
import { analisar, colunasDaLeitura, mapearCabecalho } from "@/lib/importacao/motor";
import { semColunaLigada } from "@/lib/importacao/nomes-de-fora";
import { telefonesDaCelula } from "@/lib/importacao/telefones";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

// Os títulos da central de ajuda do Conta Azul e das listas do Field Control
const CA_PESSOAS = ["Nome", "Razão social", "CNPJ / CPF / ID Estrangeiro", "Data de criação", "Observações", "Status/Situação", "Código do cliente", "Inscrição Estadual", "E-mail principal", "Telefone principal", "Data de fundação ou aniversário", "CEP", "Estado", "Cidade", "Endereço", "Número", "Bairro", "Complemento", "Nome de contato", "E-mail de contato"];
const FIELD_EQUIP = ["Número de série", "Nome do modelo", "Tipo de equipamento", "Marca", "Capacidade", "CNPJ", "Localização", "Ambiente", "Setor", "Status"];
const lig = (e: EntidadeImportacao, cab: string[]) => { const { mapa, ignoradas } = mapearCabecalho(cab, colunasDaLeitura(IMPORTACOES[e])); return { ...Object.fromEntries([...mapa].map(([k, i]) => [k, cab[i]])), ignoradas }; };
const ctx = { existentes: new Map(), refs: {}, podeAtualizar: true } as any;
const linha = (e: EntidadeImportacao, v: Record<string, string>) => analisar([Object.keys(v), Object.values(v)], IMPORTACOES[e], ctx).linhas[0];

describe("os nomes de coluna do sistema anterior", () => {
  it("clientes do Conta Azul: documento, e-mail, telefone, contato e situação entram", () => {
    expect(lig("clientes", CA_PESSOAS)).toMatchObject({
      nome: "Nome", razao_social: "Razão social", cnpj_cpf: "CNPJ / CPF / ID Estrangeiro", email: "E-mail principal", telefone: "Telefone principal", contato: "Nome de contato",
      situacao: "Status/Situação", inscricao_estadual: "Inscrição Estadual", ignoradas: ["Data de criação", "Código do cliente", "Data de fundação ou aniversário", "E-mail de contato"],
    });
  });
  it("fornecedores do Conta Azul", () => {
    expect(lig("fornecedores", CA_PESSOAS)).toMatchObject({ nome: "Nome", cnpj_cpf: "CNPJ / CPF / ID Estrangeiro", email: "E-mail principal", telefone: "Telefone principal", situacao: "Status/Situação" });
  });
  it("equipamentos do Field: a localização é o local do cliente, o ambiente é a sala; sozinha, a localização continua a sala", () => {
    expect(lig("equipamentos", FIELD_EQUIP)).toMatchObject({ modelo: "Nome do modelo", unidade: "Localização", ambiente: "Ambiente", numero_serie: "Número de série" });
    expect(lig("equipamentos", FIELD_EQUIP.filter((c) => c !== "Ambiente"))).toMatchObject({ ambiente: "Localização" });
    expect(lig("equipamentos", ["CNPJ", "Marca", "Modelo", "Local", "Localização"])).toMatchObject({ unidade: "Local", ambiente: "Localização" });
  });
  it("colaboradores e contratos do Field", () => {
    expect(lig("colaboradores", ["Situação", "Nome", "CPF/CNPJ", "E-mail", "Telefone", "Função"])).toMatchObject({ cpf: "CPF/CNPJ" });
    expect(lig("contratos", ["Número", "CNPJ", "Tipo", "Valor", "Frequência", "Início da vigência"])).toMatchObject({ periodicidade: "Frequência" });
  });
  it("o contrato trimestral não vira mensal", () => {
    const v = { Número: "CT-1", CNPJ: "11.222.333/0001-81", Tipo: "Preventiva", Valor: "900,00", Frequência: "Trimestral", "Início da vigência": "01/02/2026" };
    const l = analisar([Object.keys(v), Object.values(v)], IMPORTACOES.contratos, { ...ctx, mapas: { clientes: new Map([["11222333000181", "c1"]]) } }).linhas[0];
    expect([l.erros, l.dados?.periodicidade]).toEqual([[], "TRIMESTRAL"]);
  });
  it("o nome do modelo do Frivo continua valendo antes do nome de fora", () => {
    expect(lig("contratos", ["Frequência", "Periodicidade"])).toMatchObject({ periodicidade: "Periodicidade", ignoradas: ["Frequência"] });
  });
});

describe("Nome e Razão social na mesma planilha", () => {
  const doc = "11.222.333/0001-81";
  it.each([
    [{ Nome: "Padaria Pão Quente", "Razão social": "Pão Quente Alimentos Ltda", CNPJ: doc }, "Pão Quente Alimentos Ltda", "Padaria Pão Quente"],
    [{ Nome: "Padaria Pão Quente", "Razão social": "PADARIA PÃO QUENTE", CNPJ: doc }, "Padaria Pão Quente", undefined],
    [{ Nome: "João da Silva", "Razão social": "", CNPJ: "529.982.247-25" }, "João da Silva", undefined],
    [{ Nome: "Padaria", "Razão social": "Pão Quente Alimentos Ltda", CNPJ: "" }, "Padaria", undefined],
    [{ "Razão social": "Pão Quente Alimentos Ltda", CNPJ: doc }, "Pão Quente Alimentos Ltda", undefined],
  ])("%o", (v, nome, fantasia) => {
    const l = linha("clientes", v as Record<string, string>);
    expect(l.erros).toEqual([]);
    expect([l.dados?.nome, l.dados?.nomeFantasia]).toEqual([nome, fantasia]);
  });
  it("as contas a receber, que trazem o Nome, acham o cliente pelo fantasia; o nome vence, e o de dois clientes não vale", () => {
    const { docs, ambiguos } = clientesPeloNome([
      { id: "1", nome: "Pão Quente Alimentos Ltda", nomeFantasia: "Padaria Pão Quente", cpfCnpj: "11.222.333/0001-81" },
      { id: "2", nome: "Ótica Visão", nomeFantasia: "Ótica", cpfCnpj: "2" }, { id: "3", nome: "Outra Ltda", nomeFantasia: "ótica visao", cpfCnpj: "3" },
      { id: "4", nome: "Rede Sul Matriz", nomeFantasia: "Rede Sul", cpfCnpj: "4" }, { id: "5", nome: "Rede Sul Filial", nomeFantasia: "Rede Sul", cpfCnpj: "5" },
      { id: "6", nome: "Sem Documento", cpfCnpj: null },
    ]);
    expect([docs.get("padaria pao quente"), docs.get("otica visao"), docs.get("sem documento"), docs.get("rede sul")]).toEqual(["11222333000181", "2", undefined, undefined]);
    expect([...ambiguos]).toEqual([["rede sul", "2"]]);
  });
});

describe("dois telefones na célula do fornecedor", () => {
  it("fica o primeiro, e o outro vai para as observações, com aviso; antes a linha era recusada pelo tamanho", () => {
    const l = linha("fornecedores", { Nome: "Friopeças", "Telefone principal": "(62) 3201-1000 / (62) 99201-1000", Observações: "Entrega às terças" });
    expect(l.erros).toEqual([]);
    expect(l.avisos).toEqual(["telefone: fica o primeiro número. Nas observações: (62) 99201-1000."]);
    expect(l.dados).toMatchObject({ telefone: "(62) 3201-1000", observacoes: "Entrega às terças\nOutros telefones: (62) 99201-1000" });
  });
  it("um só, ou o que não é telefone, não se parte", () => {
    expect([telefonesDaCelula("+55 62 99204-5004"), telefonesDaCelula("3201-1000 ramal 12/13"), telefonesDaCelula(undefined)]).toEqual([["+55 62 99204-5004"], ["3201-1000 ramal 12/13"], []]);
  });
});

describe("o dado que ficou sem coluna", () => {
  const def = IMPORTACOES.clientes;
  it("diz o que não entra; celular serve de telefone; sem coluna sobrando, nada a ligar", () => {
    expect(semColunaLigada(def, { nome: "Nome" }, ["Documento fiscal"])).toEqual(["CNPJ/CPF", "E-mail", "Telefone"]);
    expect(semColunaLigada(def, { cnpj_cpf: "CNPJ", email: "E-mail", celular: "Zap" }, ["Código"])).toEqual([]);
    expect(semColunaLigada(def, { nome: "Nome" }, [])).toEqual([]);
  });

  let root: Root, caixa: HTMLDivElement;
  afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });
  const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
  const espera = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  it("na prévia, o aviso fica em destaque e abre o Ligar colunas", async () => {
    const colunas = { cabecalho: ["Nome", "Documento fiscal", "Correio"], ligadas: { nome: "Nome" }, faltando: [] };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ podeAtualizar: true, analise: { linhas: [{ linha: 2, status: "criar", rotulo: "Hospital", erros: [], valores: {} }], resumo: { total: 1, criar: 1, atualizar: 0, erros: 0, avisos: 0 }, colunasIgnoradas: ["Documento fiscal", "Correio"], colunas } }), { status: 200 })));
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { AssistenteImportacao } = await import("@/components/importacao/importar-planilha");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(PermissoesProvider, { permissoes: permissoesTotais(), role: "OPERADOR", children: createElement(AssistenteImportacao, { entidade: "clientes" }) } as any)); });
    const input = $("[data-campo='arquivo']") as HTMLInputElement;
    Object.defineProperty(input, "files", { value: [new File(["x"], "clientes.csv")], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); }); await espera();
    expect($("[data-falta-ligar]")!.textContent).toMatch(/Não entram: CNPJ\/CPF, E-mail, Telefone\./);
    await act(async () => { $("[data-acao='ligar-o-que-falta']")!.click(); }); await espera();
    expect($("[data-ligar-colunas]")).toBeTruthy();
  });
});
