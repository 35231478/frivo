import { describe, expect, it, vi } from "vitest";
import { avisoDaSituacao, mudancasDaConsulta } from "@/lib/clientes/consulta-cnpj";
import { sugestaoComEndereco } from "@/lib/cadastros/autofill-cnpj";
import { enderecoDoCep } from "@/lib/cep";
import { ehSemNumero } from "@/components/ui/campo-numero";
import { IMPORTACOES } from "@/lib/importacao/entidades";
import { analisar } from "@/lib/importacao/motor";
import { CLIENTE } from "@/components/cadastro-rapido/definicoes";

const consulta = { nome: "Rede Modelo Climatização S.A.", endereco: "Rua Nova", numero: "50", bairro: "Centro", cidade: "Goiânia", estado: "GO", cep: "74000-000" };

describe("consulta do CNPJ: o que mudou", () => {
  it("situação que não é ativa avisa, com a data; ativa ou ausente, não", () => {
    expect(avisoDaSituacao({ situacao: "BAIXADA", dataSituacao: "2024-03-12" })).toBe("CNPJ baixado na Receita Federal em 12/03/2024. Conferir antes de contratar ou emitir nota.");
    expect(avisoDaSituacao({ situacao: "inapta" })).toMatch(/^CNPJ inapto na Receita Federal\./);
    for (const situacao of ["ATIVA", "", undefined]) expect(avisoDaSituacao({ situacao })).toBeNull();
    expect(sugestaoComEndereco({ ...consulta, situacao: "SUSPENSA" })._aviso).toContain("suspenso");
    expect(sugestaoComEndereco({ ...consulta, situacao: "ATIVA" })._aviso).toBeUndefined();
  });
  it("razão social e endereço diferentes aparecem; pontuação, caixa e acento não contam", () => {
    const m = mudancasDaConsulta({ nome: "Rede Antiga Ltda", endereco: "Rua Velha", numero: "10", cep: "74111-000" }, consulta);
    expect(m.razaoSocial).toEqual({ era: "Rede Antiga Ltda", agora: "Rede Modelo Climatização S.A." });
    expect(m.endereco?.campos).toMatchObject({ endereco: "Rua Nova", numero: "50", complemento: "" });
    expect(mudancasDaConsulta({ ...consulta, nome: "REDE MODELO CLIMATIZACAO S A" }, consulta)).toEqual({ razaoSocial: null, endereco: null });
    expect(mudancasDaConsulta({ nome: "", endereco: "", cep: "" }, consulta)).toEqual({ razaoSocial: null, endereco: null });
  });
});

describe("CEP e número", () => {
  const nomes = { logradouro: "logradouro", bairro: "bairro", cidade: "cidade", estado: "estado" } as const;
  const atual = { logradouro: "Rua Velha", bairro: "Centro", cidade: "Goiânia", estado: "GO" };
  it("CEP geral de outra cidade não deixa a rua da cidade anterior", () => {
    expect(enderecoDoCep(atual, { logradouro: "", bairro: "", cidade: "Cidade Modelo", estado: "GO", complemento: "" }, nomes)).toEqual({ logradouro: "", bairro: "", cidade: "Cidade Modelo", estado: "GO" });
  });
  it("CEP geral da mesma cidade, ou sem cidade antes, mantém o que foi digitado", () => {
    const geral = { logradouro: "", bairro: "", cidade: "Goiânia", estado: "GO", complemento: "" };
    expect(enderecoDoCep(atual, geral, nomes)).toMatchObject({ logradouro: "Rua Velha", bairro: "Centro" });
    expect(enderecoDoCep({ ...atual, cidade: "" }, geral, nomes)).toMatchObject({ logradouro: "Rua Velha" });
  });
  it("as formas de escrever sem número", () => {
    for (const v of ["S/N", "s/n", "SN", "s/nº", "sem número"]) expect([v, ehSemNumero(v)]).toEqual([v, true]);
    for (const v of ["", "12", "12 S", "SNR"]) expect([v, ehSemNumero(v)]).toEqual([v, false]);
  });
});

describe("cliente estrangeiro", () => {
  it("no cadastro rápido, documento livre e país; sem CPF/CNPJ, CEP nem UF", async () => {
    const campos = (v: Record<string, string>) => CLIENTE.campos.filter((c) => c.visivel?.(v) !== false).map((c) => c.nome);
    expect(campos({ tipoPessoa: "ESTRANGEIRA" })).toEqual(["tipoPessoa", "documento", "pais", "nome", "nomeFantasia", "telefone", "celular", "email", "logradouro", "numero", "bairro", "cidade"]);
    expect(campos({ tipoPessoa: "JURIDICA" })).not.toContain("pais");
    const f = vi.fn(async (_u: string, _o?: RequestInit) => new Response(JSON.stringify({ id: "1" })));
    vi.stubGlobal("fetch", f);
    await CLIENTE.criar({ tipoPessoa: "ESTRANGEIRA", documento: "80012345-6", pais: "Paraguai", nome: "Clima del Este" });
    expect(JSON.parse(String(f.mock.calls[0][1]!.body))).toMatchObject({ tipoPessoa: "ESTRANGEIRA", cpfCnpj: "80012345-6", pais: "Paraguai" });
    vi.unstubAllGlobals();
  });
  it("na planilha, documento, cep e estado livres, com o país; volta igual", () => {
    const def = IMPORTACOES.clientes;
    const cab = ["nome", "cnpj_cpf", "tipo_pessoa", "cidade", "estado", "cep", "pais"];
    const ler = (...linhas: string[][]) => analisar([cab, ...linhas], def, { existentes: new Map(), refs: {} } as any).linhas;
    const [ok, semTipo, paisNoBrasil] = ler(
      ["Clima del Este", "80012345-6", "Estrangeira", "Ciudad del Este", "Alto Paraná", "100151", "Paraguai"],
      ["Clima del Sur", "80012345-7", "", "", "", "", ""],
      ["Loja Modelo", "11.222.333/0001-81", "Jurídica", "", "", "", "Brasil"],
    );
    expect(ok).toMatchObject({ status: "criar", dados: { tipoPessoa: "ESTRANGEIRA", cpfCnpj: "80012345-6", pais: "Paraguai", estado: "Alto Paraná", cep: "100151" } });
    expect(semTipo.status).toBe("erro");
    expect(paisNoBrasil.erros!.join()).toContain("pais: só com tipo_pessoa Estrangeira.");
    expect(def.exportar!({ nome: "Clima del Este", ...ok.dados } as any, {})).toMatchObject({ cnpj_cpf: "80012345-6", tipo_pessoa: "Estrangeira", pais: "Paraguai", cep: "100151" });
  });
});
