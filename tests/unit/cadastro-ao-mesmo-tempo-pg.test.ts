/**
 * 35ª volta: duas pessoas no mesmo cadastro (PostgreSQL real e rotas reais). Esses formulários mandam o cadastro
 * inteiro; quem salvava por último devolvia tudo ao que tinha aberto. Agora o que a tela não mexeu continua como a outra
 * pessoa deixou, e o que as duas mudaram volta com o valor de agora.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/cadastro-ao-mesmo-tempo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { permissoesTotais } from "@/lib/permissoes";
import { valoresDoFormulario } from "@/lib/clientes/fornecedor-valores";
import { resumoDasFotos, resumoDosDocumentos } from "@/lib/veiculos/edicao-simultanea";
import { chamar, juntos, prepararBanco } from "./helpers/ao-mesmo-tempo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cadastro_amt_${process.pid}`;
vi.setConfig({ testTimeout: 90_000 });

const pessoas = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => pessoas.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<object>()), enviarEmail: vi.fn(async () => ({ ok: true })) }));

describe.skipIf(!URL_PG)("O mesmo cadastro em duas telas (PostgreSQL real)", () => {
  let prisma: any;
  const como = (id: "uA" | "uB") => { pessoas.atual = { user: { id, name: id === "uA" ? "Ana Souza" : "Bruno Lima", email: `${id}@x.com`, empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };
  const por = async (id: "uA" | "uB", rota: string, params: Record<string, string>, corpo: unknown) => { como(id); return chamar(rota, "PUT", params, corpo); };

  beforeAll(async () => {
    prisma = await prepararBanco(URL_PG!, SCHEMA);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "uA@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e1", nome: "Bruno Lima", email: "uB@x.com", senha: "x", role: "ADMIN" },
    ] });
    como("uA");
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  describe("cliente", () => {
    const ABERTO = {
      tipoPessoa: "JURIDICA", nome: "MERCADO BOM LTDA", nomeFantasia: "Mercado Bom", cpfCnpj: "11.222.333/0001-81", email: "", telefone: "(47) 3333-1111", observacoes: "",
      cep: "89010-000", endereco: "Rua das Palmeiras", numero: "10", complemento: "", bairro: "Centro", cidade: "Blumenau", estado: "SC",
      statusFinanceiro: "ADIMPLENTE", ativo: true, emailsFaturamento: [], perfilCliente: true, perfilFornecedor: false, indicadorInscricaoEstadual: "", optanteSimples: false,
    };
    const novo = async (id: string) => {
      const { perfilFornecedor: _f, indicadorInscricaoEstadual: _i, ...d } = ABERTO;
      await prisma.cliente.create({ data: { id, empresaId: "e1", ...d, cpfCnpj: null, email: null, observacoes: null } });
      const antes = { ...ABERTO, cpfCnpj: "" };
      return { p: { id }, corpo: (muda: object, extra: object = {}) => ({ ...antes, ...muda, antes, ...extra }), ler: () => prisma.cliente.findUnique({ where: { id } }) };
    };

    it("cada pessoa mudou um campo: os dois ficam, sem aviso", async () => {
      const x = await novo("c1");
      const b = await por("uB", "clientes/[id]", x.p, x.corpo({ emailsFaturamento: ["financeiro@mercado.com"], telefone: "(47) 99999-0000" }));
      expect(b.status, JSON.stringify(b.json)).toBe(200);
      const a = await por("uA", "clientes/[id]", x.p, x.corpo({ observacoes: "Entregar pela lateral" }));
      expect(a.status, JSON.stringify(a.json)).toBe(200);
      expect(await x.ler()).toMatchObject({ emailsFaturamento: ["financeiro@mercado.com"], telefone: "(47) 99999-0000", observacoes: "Entregar pela lateral", nome: "MERCADO BOM LTDA" });
    });

    it("quem foi inativado, e a etiqueta que a outra pessoa marcou, não voltam atrás", async () => {
      const x = await novo("c2");
      expect((await por("uB", "clientes/[id]", x.p, x.corpo({ perfilFornecedor: true }))).status).toBe(200);
      await prisma.cliente.update({ where: { id: "c2" }, data: { ativo: false } });
      expect((await por("uA", "clientes/[id]", x.p, x.corpo({ observacoes: "Ligar antes" }))).status).toBe(200);
      expect(await x.ler()).toMatchObject({ ativo: false, observacoes: "Ligar antes" });
      expect(await prisma.fornecedor.findFirst({ where: { clienteId: "c2" }, select: { perfilFornecedor: true } })).toEqual({ perfilFornecedor: true });
    });

    it("as duas mudaram o mesmo campo: quem, a hora e o valor de agora; só troca com a confirmação", async () => {
      const x = await novo("c3");
      expect((await por("uB", "clientes/[id]", x.p, x.corpo({ telefone: "(47) 99999-0000" }))).status).toBe(200);
      const r = await por("uA", "clientes/[id]", x.p, x.corpo({ telefone: "(47) 98888-0000" }));
      expect([r.status, r.json.mudou]).toEqual([409, true]);
      expect(r.json.erro).toMatch(/^Alterado por Bruno Lima às \d{2}:\d{2}\. Telefone: \(47\) 99999-0000\.$/);
      expect((await x.ler()).telefone).toBe("(47) 99999-0000");
      expect((await por("uA", "clientes/[id]", x.p, x.corpo({ telefone: "(47) 98888-0000" }, { gravarPorCima: true }))).status).toBe(200);
      expect((await x.ler()).telefone).toBe("(47) 98888-0000");
    });

    it("endereço: a rua de uma pessoa não se mistura com o número da outra", async () => {
      const x = await novo("c4");
      expect((await por("uB", "clientes/[id]", x.p, x.corpo({ cep: "89020-000", endereco: "Rua São Paulo", bairro: "Victor Konder" }))).status).toBe(200);
      const r = await por("uA", "clientes/[id]", x.p, x.corpo({ numero: "12" }));
      expect([r.status, r.json.mudancas.map((m: any) => m.campo)]).toEqual([409, ["cep", "endereco", "bairro"]]);
      expect(await x.ler()).toMatchObject({ endereco: "Rua São Paulo", numero: "10" });
    });

    it("sozinho: o nome gravado em maiúsculas não vira conflito, e sem `antes` grava como sempre", async () => {
      const x = await novo("c5");
      expect((await por("uA", "clientes/[id]", x.p, x.corpo({ nome: "Mercado Bom Alimentos Ltda" }))).status).toBe(200);
      const { antes: _a, ...semAntes } = x.corpo({ telefone: "(47) 3333-2222" }) as any;
      expect((await por("uA", "clientes/[id]", x.p, semAntes)).status).toBe(200);
      expect((await x.ler()).telefone).toBe("(47) 3333-2222");
    });
  });

  it("fornecedor: o que cada pessoa mudou fica; o mesmo campo pergunta", async () => {
    const f = await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Distribuidora Sul", documento: "11222333000181", telefone: "4733331111" } });
    const antes = valoresDoFormulario(f);
    const salvar = (quem: "uA" | "uB", muda: object, extra: object = {}) => por(quem, "cadastros-perfis/fornecedor/[id]", { id: "f1" }, { ...antes, ...muda, antes, ...extra });
    const ler = () => prisma.fornecedor.findUnique({ where: { id: "f1" } });
    const b = await salvar("uB", { telefone: "(47) 99999-0000", cidade: "Joinville", estado: "SC" });
    expect(b.status, JSON.stringify(b.json)).toBe(200);
    expect((await salvar("uA", { observacoes: "Só boleto" })).status).toBe(200);
    expect(await ler()).toMatchObject({ telefone: "(47) 99999-0000", cidade: "Joinville", observacoes: "Só boleto", documento: "11222333000181" });
    const r = await salvar("uA", { telefone: "(47) 98888-0000" });
    expect([r.status, r.json.mudou, r.json.erro]).toEqual([409, true, "Alterado por outra pessoa. Telefone: (47) 99999-0000."]);
  });

  it("fornecedor: o contato e o marcador que outra pessoa incluiu não somem com o meu Salvar", async () => {
    await prisma.osMarcador.createMany({ data: ["Peças", "Urgente"].map((nome, i) => ({ id: `mk${i}`, empresaId: "e1", nome, cor: "azul" })) });
    const f = await prisma.fornecedor.create({ data: { id: "f2", empresaId: "e1", nome: "Casa do Compressor", contatos: { create: { empresaId: "e1", nome: "Rui" } } }, include: { contatos: true, marcadores: true } });
    const antes = valoresDoFormulario(f) as { contatos: object[] };
    const salvar = (quem: "uA" | "uB", muda: object) => por(quem, "cadastros-perfis/fornecedor/[id]", { id: "f2" }, { ...antes, ...muda, antes });
    const novo = (nome: string) => ({ nome, cargo: "", tipo: "OUTRO", telefone: "", whatsapp: "", email: "", principal: false });
    const b = await salvar("uB", { contatos: [...antes.contatos, novo("Ana")], marcadorIds: ["mk0"] });
    expect(b.status, JSON.stringify(b.json)).toBe(200);
    expect((await salvar("uA", { observacoes: "Só boleto" })).status).toBe(200);
    const agora = await prisma.fornecedor.findUnique({ where: { id: "f2" }, include: { contatos: { orderBy: { nome: "asc" } }, marcadores: true } });
    expect([agora.observacoes, agora.contatos.map((c: { nome: string }) => c.nome), agora.marcadores.map((m: { marcadorId: string }) => m.marcadorId)]).toEqual(["Só boleto", ["Ana", "Rui"], ["mk0"]]);
    const r = await salvar("uA", { contatos: [...antes.contatos, novo("Bia")] });
    expect(r.status).toBe(409);
    expect(r.json.erro).toMatch(/^Alterado por outra pessoa\. Contatos: (Rui, Ana|Ana, Rui)\.$/);
  });

  it("colaborador: o perfil de acesso e a situação que outra pessoa mudou não voltam atrás", async () => {
    await prisma.cargo.createMany({ data: [{ id: "cg1", empresaId: "e1", nome: "Auxiliar" }, { id: "cg2", empresaId: "e1", nome: "Técnico II" }] });
    await prisma.perfilAcesso.createMany({ data: ["Financeiro", "Só agenda"].map((nome, i) => ({ id: `pa${i + 1}`, empresaId: "e1", nome, tipo: "PERSONALIZADO", permissoes: {} })) });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Reis", cpf: "529.982.247-25", telefone: "(47) 3333-1111", perfilAcessoId: "pa1", cargoId: "cg1" } });
    const antes = {
      nome: "João Reis", cpf: "529.982.247-25", rg: "", dataNascimento: "", email: "", telefone: "(47) 3333-1111", cargoId: "cg1", perfilAcessoId: "pa1", veiculoId: null, avatar: "",
      tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO", crea: "", dataAdmissao: "", statusColaborador: "ATIVO", observacoes: "", especialidades: [], competenciaIds: [], jornadaFaixas: [], jornadaEscala: null,
    };
    const salvar = (quem: "uA" | "uB", muda: object, extra: object = {}) => por(quem, "tecnicos/[id]", { id: "t1" }, { ...antes, ...muda, antes, ...extra });
    const ler = () => prisma.tecnico.findUnique({ where: { id: "t1" } });
    const b = await salvar("uB", { perfilAcessoId: "pa2", statusColaborador: "FERIAS", cargoId: "cg2", jornadaEscala: "12x36" });
    expect(b.status, JSON.stringify(b.json)).toBe(200);
    expect((await salvar("uA", { observacoes: "Tem moto" })).status).toBe(200);
    expect(await ler()).toMatchObject({ perfilAcessoId: "pa2", statusColaborador: "FERIAS", cargoId: "cg2", jornadaEscala: "12x36", observacoes: "Tem moto" });
    const r = await salvar("uA", { cargoId: null });
    expect([r.status, r.json.erro]).toEqual([409, "Alterado por outra pessoa. Cargo: Técnico II."]);
    expect((await ler()).cargoId).toBe("cg2");
  });

  describe("veículo", () => {
    const novo = async (id: string, placa: string) => {
      const v = await prisma.veiculo.create({ data: {
        id, empresaId: "e1", placa, modelo: "Fiorino", quilometragemAtual: 1000, fotos: [],
        documentos: { create: [{ tipo: "CRLV", nome: "CRLV 2026" }] },
      }, include: { documentos: true } });
      const documentos = v.documentos.map((d: any) => ({ tipo: d.tipo, nome: d.nome, arquivoUrl: null, dataVencimento: null, valor: "", contaPagarId: null }));
      const form = { placa, modelo: "Fiorino", quilometragemAtual: "1000", observacoes: "", status: "ATIVO", responsavelId: "", proximaRevisaoData: "", seguroVencimento: "" };
      const antes = { ...form, documentos: resumoDosDocumentos(documentos), fotos: resumoDasFotos([], []) };
      return {
        documentos, corpo: (muda: object, extra: object = {}) => ({ ...form, documentos, fotos: [], fotosRotulos: [], ...muda, antes, ...extra }),
        ler: () => prisma.veiculo.findUnique({ where: { id }, include: { documentos: { orderBy: { nome: "asc" } } } }),
      };
    };
    const IPVA = { tipo: "IPVA", nome: "IPVA 2027", arquivoUrl: null, dataVencimento: "2027-03-10", valor: "900,00", contaPagarId: null };

    it("o IPVA que outra pessoa incluiu e a quilometragem do checklist continuam", async () => {
      const x = await novo("v1", "AAA1A11");
      const b = await por("uB", "veiculos/[id]", { id: "v1" }, x.corpo({ documentos: [...x.documentos, IPVA] }));
      expect(b.status, JSON.stringify(b.json)).toBe(200);
      await prisma.veiculo.update({ where: { id: "v1" }, data: { quilometragemAtual: 1500 } });
      const a = await por("uA", "veiculos/[id]", { id: "v1" }, x.corpo({ observacoes: "Pneu novo" }));
      expect(a.status, JSON.stringify(a.json)).toBe(200);
      const v = await x.ler();
      expect([v.quilometragemAtual, v.observacoes, v.documentos.map((d: any) => d.nome)]).toEqual([1500, "Pneu novo", ["CRLV 2026", "IPVA 2027"]]);
      expect(await prisma.contaPagar.count({ where: { empresaId: "e1", descricao: { contains: "AAA1A11" } } })).toBe(1);
    });

    it("as duas incluíram documento: pergunta; gravando por cima, o mesmo IPVA não gera a segunda conta", async () => {
      const x = await novo("v2", "BBB2B22");
      expect((await por("uB", "veiculos/[id]", { id: "v2" }, x.corpo({ documentos: [...x.documentos, IPVA] }))).status).toBe(200);
      const daAna = x.corpo({ documentos: [...x.documentos, IPVA, { ...IPVA, tipo: "OUTRO", nome: "Laudo", valor: "", dataVencimento: null }] });
      const r = await por("uA", "veiculos/[id]", { id: "v2" }, daAna);
      expect([r.status, r.json.erro]).toEqual([409, "Alterado por outra pessoa. Documentos: CRLV 2026, IPVA 2027."]);
      expect((await por("uA", "veiculos/[id]", { id: "v2" }, { ...daAna, gravarPorCima: true })).status).toBe(200);
      expect((await x.ler()).documentos.map((d: any) => d.nome)).toEqual(["CRLV 2026", "IPVA 2027", "Laudo"]);
      expect(await prisma.contaPagar.count({ where: { empresaId: "e1", descricao: { contains: "BBB2B22" } } })).toBe(1);
    });
  });

  it("obra: o valor fechado que outra pessoa mudou não volta atrás", async () => {
    await prisma.cliente.create({ data: { id: "co", empresaId: "e1", nome: "Construtora Alfa" } });
    await prisma.projeto.create({ data: { id: "p1", empresaId: "e1", numero: "OB-1", titulo: "Climatização", clienteId: "co", valorFechado: 10000 } });
    const antes = { titulo: "Climatização", descricao: null, clienteId: "co", unidadeId: null, responsavelId: null, dataInicio: null, dataFim: null, valorFechado: 10000 };
    const salvar = (quem: "uA" | "uB", muda: object, extra: object = {}) => por(quem, "projetos/[id]", { id: "p1" }, { ...antes, ...muda, antes, ...extra });
    const ler = () => prisma.projeto.findUnique({ where: { id: "p1" } });
    const b = await salvar("uB", { valorFechado: 12500 });
    expect(b.status, JSON.stringify(b.json)).toBe(200);
    expect((await salvar("uA", { titulo: "Climatização do bloco B" })).status).toBe(200);
    expect([(await ler()).titulo, Number((await ler()).valorFechado)]).toEqual(["Climatização do bloco B", 12500]);
    const r = await salvar("uA", { valorFechado: 11000 });
    expect([r.status, r.json.mudou]).toEqual([409, true]);
    expect(r.json.erro.replace(/\u00a0/g, " ")).toMatch(/Valor fechado: R\$ 12\.500,00\.$/);
    expect((await salvar("uA", { valorFechado: 11000 }, { gravarPorCima: true })).status).toBe(200);
    expect(Number((await ler()).valorFechado)).toBe(11000);
  });

  describe("rascunho da fatura", () => {
    const nova = async (id: string) => {
      await prisma.cliente.upsert({ where: { id: "cf" }, create: { id: "cf", empresaId: "e1", nome: "Hotel Mar" }, update: {} });
      await prisma.ordemServico.create({ data: { id: `os-${id}`, empresaId: "e1", clienteId: "cf", numero: `OS-${id}`, descricao: "Limpeza", criadoPorId: "uA", status: "CONCLUIDA" } });
      const m = await prisma.medicao.create({ data: {
        id, empresaId: "e1", numero: `MED-${id}`, tokenPublico: `tk-${id}`, clienteId: "cf", status: "RASCUNHO", tipo: "ADICIONAL", valorTotal: 300, valorLiquido: 300,
        itens: { create: [
          { id: `${id}-1`, tipo: "SERVICO", descricao: "Limpeza", quantidade: 1, valorUnitario: 200, valorTotal: 200, ordemServicoId: `os-${id}`, ordem: 0 },
          { id: `${id}-2`, tipo: "SERVICO", descricao: "Carga de gás", quantidade: 1, valorUnitario: 100, valorTotal: 100, ordem: 1 },
        ] },
      } });
      const itens = [{ id: `${id}-1`, tipo: "SERVICO", descricao: "Limpeza", quantidade: 1, valorUnitario: 200 }, { id: `${id}-2`, tipo: "SERVICO", descricao: "Carga de gás", quantidade: 1, valorUnitario: 100 }];
      return {
        itens, p: { id }, corpo: (muda: object, extra: object = {}) => ({ clienteId: "cf", tipo: "ADICIONAL", descontoValor: 0, descontoPercent: 0, itens, versao: m.atualizadoEm.toISOString(), ...muda, ...extra }),
        ler: () => prisma.medicao.findUnique({ where: { id }, include: { itens: { orderBy: { ordem: "asc" } } } }),
      };
    };
    const VISITA = { tipo: "SERVICO", descricao: "Visita", quantidade: 1, valorUnitario: 80 };

    it("o item que outra pessoa incluiu não some calado: pergunta com o valor de agora", async () => {
      const x = await nova("m1");
      const b = await por("uB", "medicoes/[id]", x.p, x.corpo({ itens: [...x.itens, VISITA] }));
      expect(b.status, JSON.stringify(b.json)).toBe(200);
      const r = await por("uA", "medicoes/[id]", x.p, x.corpo({ observacao: "Enviar dia 5" }));
      expect([r.status, r.json.mudou, r.json.erro.replace(/\u00a0/g, " ")]).toEqual([409, true, "Alterado por outra pessoa. Valor da fatura: R$ 380,00."]);
      expect((await x.ler()).itens).toHaveLength(3);
    });

    it("gravando por cima, o item guarda o id e a OS: ela não volta a poder ser cobrada", async () => {
      const x = await nova("m2");
      expect((await por("uB", "medicoes/[id]", x.p, x.corpo({ observacao: "Nota no dia 5" }))).status).toBe(200);
      const r = await por("uA", "medicoes/[id]", x.p, x.corpo({ descricao: "Dezembro" }, { gravarPorCima: true }));
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect((await x.ler()).itens.map((i: any) => [i.id, i.ordemServicoId])).toEqual([["m2-1", "os-m2"], ["m2-2", null]]);
    });

    it("o item que a outra pessoa removeu não volta sem a OS", async () => {
      const x = await nova("m3");
      expect((await por("uB", "medicoes/[id]", x.p, x.corpo({ itens: [x.itens[1]] }))).status).toBe(200);
      const r = await por("uA", "medicoes/[id]", x.p, x.corpo({}, { gravarPorCima: true }));
      expect([r.status, r.json.erro]).toEqual([409, "Outra pessoa removeu “Limpeza” desta fatura. Atualize a página."]);
      expect((await x.ler()).itens.map((i: any) => i.id)).toEqual(["m3-2"]);
    });

    it("no mesmo instante: só uma gravação vale e a outra pergunta", async () => {
      const x = await nova("m4");
      como("uA");
      const rs = await juntos(4, (i) => chamar("medicoes/[id]", "PUT", x.p, x.corpo({ itens: [...x.itens, { ...VISITA, descricao: `Visita ${i}` }] })));
      expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409, 409]);
      expect((await x.ler()).itens).toHaveLength(3);
      expect(Number((await x.ler()).valorTotal)).toBe(380);
    });
  });
});
