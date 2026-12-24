/**
 * Pacote F, dia de escritório (22/12): o cliente cadastrado pelo formulário completo sem nome fantasia
 * ficava com nomeFantasia = "" no banco. Como o resto do sistema lê `nomeFantasia ?? nome`, o nome sumia:
 * opção em branco no seletor de cliente (Nova OS, contrato, orçamento, licitação › Execução), "?" na lista
 * de faturas e "(Sem nome)" no pacote do contador.
 *  - a gravação passa a guardar nulo (como o cadastro rápido já fazia);
 *  - o seletor e o nome exibido tratam o "" que já está gravado como sem fantasia.
 */
import { describe, expect, it } from "vitest";
import { clienteSchema } from "@/lib/validations";
import { nomeExibido, ordenarPorNomeExibido } from "@/lib/clientes/nome-exibido";
import { CLIENTE } from "@/components/cadastro-rapido/definicoes";
import { perfisPadrao } from "@/lib/empresa/padroes";
import { readFileSync } from "node:fs";

const base = { tipoPessoa: "JURIDICA" as const, nome: "Prefeitura de Anápolis", cpfCnpj: "45.997.418/0001-53" };
const fantasia = (v: unknown) => {
  const r = clienteSchema.safeParse({ ...base, nomeFantasia: v });
  if (!r.success) throw new Error(r.error.issues[0]?.message);
  return r.data.nomeFantasia;
};

describe("gravação: nome fantasia em branco vira nulo", () => {
  it("vazio, só espaços ou nulo gravam nulo", () => {
    expect(fantasia("")).toBeNull();
    expect(fantasia("   ")).toBeNull();
    expect(fantasia(null)).toBeNull();
  });
  it("preenchido continua igual (aparado)", () => {
    expect(fantasia("  Climafrio Centro ")).toBe("Climafrio Centro");
  });
  it("ausente continua ausente (a edição não apaga o que não veio)", () => {
    const r = clienteSchema.parse(base);
    expect(r.nomeFantasia).toBeUndefined();
  });
});

describe("leitura: o \"\" já gravado não esconde o nome", () => {
  it("nomeExibido cai no nome", () => {
    expect(nomeExibido({ nome: "Prefeitura de Anápolis", nomeFantasia: "" })).toBe("Prefeitura de Anápolis");
    expect(nomeExibido({ nome: "Prefeitura de Anápolis", nomeFantasia: "  " })).toBe("Prefeitura de Anápolis");
    expect(nomeExibido({ nome: "Razão Social Ltda", nomeFantasia: "Casa & Estilo" })).toBe("Casa & Estilo");
    expect(nomeExibido({ nome: "Razão Social Ltda", nomeFantasia: null })).toBe("Razão Social Ltda");
  });
  it("a ordem usa o nome quando a fantasia está em branco", () => {
    const linhas = [{ id: "1", nome: "Zeta", nomeFantasia: "" }, { id: "2", nome: "Alfa", nomeFantasia: null }];
    expect(ordenarPorNomeExibido(linhas, "asc").map((l) => l.id)).toEqual(["2", "1"]);
  });
  it("o seletor de cliente mostra o nome, sem descrição repetida", () => {
    expect(CLIENTE.opcao({ id: "c1", nome: "Prefeitura de Anápolis", nomeFantasia: "" })).toEqual({ value: "c1", label: "Prefeitura de Anápolis", descricao: undefined });
    expect(CLIENTE.opcao({ id: "c2", nome: "Razão Social Ltda", nomeFantasia: "Casa & Estilo" })).toEqual({ value: "c2", label: "Casa & Estilo", descricao: "Razão Social Ltda" });
  });
});

describe("as telas onde o dia viu o nome em branco usam o nome exibido", () => {
  it.each([
    "app/(dashboard)/financeiro/faturas/page.tsx",
    "components/medicao/medicao-documento.tsx",
    "lib/financeiro/relacao-contas-server.ts",
  ])("%s", (arquivo) => {
    const fonte = readFileSync(arquivo, "utf8");
    expect(fonte).not.toMatch(/nomeFantasia \?\? /);
    // nomeDoCliente é o nome exibido, ou "—" na conta sem cliente (lib/financeiro/sem-cliente)
    expect(fonte).toMatch(/nomeExibido\(|nomeDoCliente\(/);
  });
});

describe("nova empresa: o texto conta os perfis que ela ganha", () => {
  it("a tela do dono não fixa um número diferente do que a empresa nasce com", () => {
    const tela = readFileSync("components/admin/empresas-admin.tsx", "utf8");
    expect(tela).not.toMatch(/Nasce com os \d+ perfis/);
    expect(tela).toContain("perfisPadrao().length");
    expect(perfisPadrao().length).toBe(8);
  });
});
