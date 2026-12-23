import { describe, expect, it, vi, afterEach } from "vitest";
import { clienteSchema, clienteContextoSchema } from "@/lib/validations";
import { chaveDoClienteNaPlanilha, clienteSemDocumentoPeloNome, mapaDeClientes } from "@/lib/clientes/sem-documento";
import { erroDocumentoCliente, msgDocumentoRepetido } from "@/lib/clientes/documento-server";
import { faltasDoPagador } from "@/lib/financeiro/boleto-situacao";
import { pendenciasTomador } from "@/lib/nfse/nota";
import { destinatarioOrcamento } from "@/lib/orcamentos/proposta";
import { CLIENTE } from "@/components/cadastro-rapido/definicoes";
import { formatarCpfCnpj } from "@/lib/utils";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
const CNPJ = "11.222.333/0001-81";
const base = { tipoPessoa: "JURIDICA", nome: "Padaria Pão Quente" };

describe("cliente sem CPF/CNPJ (22/12, como no Conta Azul)", () => {
  it("vazio, só espaços ou ausente vira nulo; o curto é recusado na conferência do documento", () => {
    for (const v of ["", "   ", null, undefined]) expect(clienteSchema.parse({ ...base, cpfCnpj: v }).cpfCnpj).toBeNull();
    expect(clienteSchema.parse({ ...base, cpfCnpj: CNPJ }).cpfCnpj).toBe(CNPJ);
    expect(erroDocumentoCliente("JURIDICA", "123")).toMatch(/CNPJ inválido/); // o esquema aceita o documento estrangeiro (#1447)
  });
  it("a edição no contexto que não fala do documento não o apaga", () => {
    expect("cpfCnpj" in clienteContextoSchema.parse({ telefone: "3133334444" })).toBe(false);
  });
  it("informado, valida; o repetido diz de quem é", () => {
    expect(erroDocumentoCliente("JURIDICA", null)).toBeNull();
    expect(erroDocumentoCliente("JURIDICA", "11.222.333/0001-82")).toMatch(/CNPJ inválido/);
    expect(msgDocumentoRepetido({ nome: "Padaria Ltda", nomeFantasia: "Pão Quente", ativo: false })).toBe("CPF/CNPJ já cadastrado: Pão Quente (inativo).");
  });
  it("o boleto e a nota pedem o documento", () => {
    expect(faltasDoPagador({ nome: "Ana", cpfCnpj: null, cep: "30140000", endereco: "Rua A", cidade: "BH", uf: "MG" })).toEqual(["CPF ou CNPJ"]);
    const p = pendenciasTomador({ id: "c1", nome: "Ana", cpfCnpj: null, codigoCidade: null });
    expect(p[0]).toMatchObject({ area: "tomador", texto: "CPF/CNPJ do cliente: informe para emitir a nota." });
  });
  it("os documentos não mostram um CPF vazio", () => {
    expect(formatarCpfCnpj(null)).toBe("");
    expect(destinatarioOrcamento({ nome: "Ana", cpfCnpj: null }, null, null).documentos).toBe("");
  });
  it("na planilha, quem não tem documento é ligado pelo nome; o nome repetido não liga ninguém", () => {
    const mapa = mapaDeClientes([
      { id: "a", nome: "Ana Lima", cpfCnpj: null }, { id: "b", nome: "Beto", cpfCnpj: null }, { id: "b2", nome: "BETO", cpfCnpj: null },
      { id: "c", nome: "Padaria", cpfCnpj: CNPJ },
    ]);
    expect(clienteSemDocumentoPeloNome("ana lima", mapa)).toBe("a");
    expect(clienteSemDocumentoPeloNome("Beto", mapa)).toBeUndefined();
    expect(clienteSemDocumentoPeloNome("Padaria", mapa)).toBeUndefined();
    expect(mapa.get("11222333000181")).toBe("c");
    expect(chaveDoClienteNaPlanilha({ nome: "Ana Lima", cpfCnpj: null })).toBe("Ana Lima");
  });
});

describe("cadastro rápido", () => {
  afterEach(() => vi.unstubAllGlobals());
  const responder = () => { const f = vi.fn(async (_u: string, _i?: RequestInit) => new Response(JSON.stringify({ id: "1", nome: "Ana" }))); vi.stubGlobal("fetch", f); return f; };
  it("só com nome e telefone, cria sem documento", async () => {
    const f = responder();
    expect(CLIENTE.campos.find((c) => c.nome === "cpfCnpj")?.obrigatorio).toBeFalsy();
    await CLIENTE.criar({ tipoPessoa: "FISICA", nome: "Ana", telefone: "31999990000" });
    expect(JSON.parse(String(f.mock.calls[0][1]!.body))).toEqual({ tipoPessoa: "FISICA", nome: "Ana", telefone: "31999990000" });
    await expect(CLIENTE.criar({ tipoPessoa: "FISICA", nome: "Ana", cpfCnpj: "123" })).rejects.toThrow("11 dígitos");
  });
  it("completar na emissão grava só o preenchido", async () => {
    const f = responder();
    await CLIENTE.completar("1", { tipoPessoa: "JURIDICA", cpfCnpj: "11222333000181", logradouro: "Rua A" });
    expect(f.mock.calls[0][0]).toBe("/api/clientes/1");
    expect(JSON.parse(String(f.mock.calls[0][1]!.body))).toEqual({ tipoPessoa: "JURIDICA", cpfCnpj: CNPJ, endereco: "Rua A" });
  });
});
