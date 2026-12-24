/**
 * 41ª volta: duas pessoas na mesma configuração ou no mesmo cadastro simples (PostgreSQL real e rotas reais). Quem
 * salvava por último devolvia tudo ao que tinha aberto. Agora o que a tela não mexeu fica como a outra pessoa deixou.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/config-ao-mesmo-tempo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { permissoesTotais } from "@/lib/permissoes";
import { chamar, prepararBanco } from "./helpers/ao-mesmo-tempo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_config_amt_${process.pid}`;
vi.setConfig({ testTimeout: 90_000 });

const pessoas = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => pessoas.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

type Caso = { nome: string; rota: string; metodo?: string; params?: Record<string, string>; aberto: Record<string, any>; b: Record<string, any>; a: Record<string, any>; ler: () => Promise<any>; fica: object };

describe.skipIf(!URL_PG)("A mesma configuração em duas telas (PostgreSQL real)", () => {
  let prisma: any;
  const como = (id: "uA" | "uB") => { pessoas.atual = { user: { id, name: id, email: `${id}@x.com`, empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } }; };
  const cfg = () => prisma.configuracao.findUnique({ where: { empresaId: "e1" } });

  beforeAll(async () => {
    prisma = await prepararBanco(URL_PG!, SCHEMA);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "11222333000181", email: "e@x.com", pixChave: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.createMany({ data: ["uA", "uB"].map((id) => ({ id, empresaId: "e1", nome: id, email: `${id}@x.com`, senha: "x", role: "ADMIN" })) });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado Bom" } });
    await prisma.cliente.create({ data: { id: "c2", empresaId: "e1", nome: "Padaria Sol" } });
    await prisma.cliente.create({ data: { id: "c3", empresaId: "e1", nome: "Hotel Mar" } });
    await prisma.unidade.create({ data: { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Loja 1", logradouro: "Rua A", numero: "10", cidade: "Blumenau", estado: "SC" } });
    await prisma.contatoCliente.create({ data: { id: "k1", empresaId: "e1", clienteId: "c1", nome: "Rita Melo", telefone: "(47) 3333-1111" } });
    await prisma.perfilAcesso.create({ data: { id: "p1", empresaId: "e1", nome: "Escritório", permissoes: { financeiro: { visualizar: true }, os: { visualizar: true } } } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Caio Reis", cpf: "52998224725", telefone: "47999990000", salario: 3000 } });
    await prisma.tabelaPreco.create({ data: { id: "tp1", empresaId: "e1", nome: "Atacado" } });
    await prisma.categoriaFinanceira.create({ data: { id: "g1", empresaId: "e1", nome: "Fixas", grupo: true, tipo: "DESPESA", codigo: "4" } });
    await prisma.categoriaFinanceira.create({ data: { id: "k1c", empresaId: "e1", nome: "Aluguel", tipo: "DESPESA", cor: "#111111" } });
    como("uA");
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const LOCAL = { clienteId: "c1", cnpj: "", razaoSocial: "", nomeFantasia: "", contatoResponsavelId: "", nome: "Loja 1", principal: false, logradouro: "Rua A", numero: "10", complemento: "", bairro: "", cidade: "Blumenau", estado: "SC", cep: "", latitude: null, longitude: null, telefone: "", observacoes: "", exigePedido: "" };
  const FOLHA = { regime: "CLT", salario: "3000", valorDiaria: null, diasMes: null, horasMes: null, adicionalTipo: "NENHUM", adicionalPercent: null, adicionalValor: null, horasExtrasValor: null, valeTransporte: null, descontaVt: true, valeAlimentacao: null, planoSaude: null, outrosBeneficios: null, descontos: null, descontosDescricao: null, modeloEncargosId: null, observacoes: null };
  const CONTATO = { nome: "Rita Melo", cargo: "", tipo: "OUTRO", telefone: "(47) 3333-1111", whatsapp: "", email: "", principal: false };
  const PERFIL = { nome: "Escritório", permissoes: { financeiro: { visualizar: true }, os: { visualizar: true } } };
  const casos: Caso[] = [
    { nome: "Faturar o mês", rota: "configuracoes/faturar-mes", aberto: { corte: 10, auto: false, dia: 1 }, b: { corte: 20 }, a: { dia: 5 }, ler: cfg, fica: { faturarMesCorte: 20, faturarMesDia: 5 } },
    { nome: "Fila da agenda", rota: "configuracoes/agenda/fila", aberto: { folgaMin: 30, almocoInicio: "12:00", almocoFim: "13:00" }, b: { almocoFim: "13:30" }, a: { folgaMin: 15 }, ler: cfg, fica: { agendaFolgaMin: 15, agendaAlmocoInicio: "12:00", agendaAlmocoFim: "13:30" } },
    { nome: "Dados da empresa", rota: "empresa", aberto: { nome: "Clima Total", telefone: "", pixChave: "e@x.com" }, b: { pixChave: "novo@x.com" }, a: { telefone: "(47) 3333-2222" },
      ler: () => prisma.empresa.findUnique({ where: { id: "e1" } }), fica: { pixChave: "novo@x.com", telefone: "(47) 3333-2222" } },
    { nome: "Local do cliente", rota: "unidades/[id]", params: { id: "u1" }, aberto: LOCAL, b: { logradouro: "Rua B", numero: "99" }, a: { observacoes: "Portão azul" },
      ler: () => prisma.unidade.findUnique({ where: { id: "u1" } }), fica: { logradouro: "Rua B", numero: "99", observacoes: "Portão azul" } },
    { nome: "Contato do cliente", rota: "clientes/[id]/contatos/[contatoId]", params: { id: "c1", contatoId: "k1" }, aberto: CONTATO, b: { telefone: "(47) 99999-0000" }, a: { cargo: "Gerente" },
      ler: () => prisma.contatoCliente.findUnique({ where: { id: "k1" } }), fica: { telefone: "(47) 99999-0000", cargo: "Gerente" } },
    { nome: "Folha do colaborador", rota: "folha/colaboradores/[id]", params: { id: "t1" }, aberto: FOLHA, b: { salario: "3500,00" }, a: { valeTransporte: "200,00" },
      ler: async () => { const t = await prisma.tecnico.findUnique({ where: { id: "t1" }, include: { folha: true } }); return { salario: Number(t.salario), vt: Number(t.folha.valeTransporte) }; }, fica: { salario: 3500, vt: 200 } },
    { nome: "Perfil de acesso", rota: "cadastros/[entidade]/[id]", metodo: "PATCH", params: { entidade: "perfis-acesso", id: "p1" }, aberto: PERFIL, b: { permissoes: { financeiro: { visualizar: false }, os: { visualizar: true } } }, a: { nome: "Escritório central" },
      ler: async () => { const p = await prisma.perfilAcesso.findUnique({ where: { id: "p1" } }); return { nome: p.nome, financeiro: !!p.permissoes.financeiro?.visualizar }; }, fica: { nome: "Escritório central", financeiro: false } },
    { nome: "Categoria", rota: "categorias-financeiras/plano/[id]", metodo: "PATCH", params: { id: "k1c" }, aberto: { nome: "Aluguel", cor: "#111111", grupoId: null }, b: { grupoId: "g1" }, a: { cor: "#222222" },
      ler: () => prisma.categoriaFinanceira.findUnique({ where: { id: "k1c" } }), fica: { grupoId: "g1", cor: "#222222" } },
  ];

  it.each(casos.map((c) => [c.nome, c] as const))("%s: cada pessoa mudou um campo e os dois ficam; no mesmo campo, pergunta", async (_n, c) => {
    const mandar = (quem: "uA" | "uB", corpo: object) => { como(quem); return chamar(c.rota, c.metodo ?? "PUT", c.params ?? {}, corpo); };
    const b = await mandar("uB", { ...c.aberto, ...c.b, antes: c.aberto });
    expect(b.status, JSON.stringify(b.json)).toBe(200);
    const a = await mandar("uA", { ...c.aberto, ...c.a, antes: c.aberto });
    expect(a.status, JSON.stringify(a.json)).toBe(200);
    expect(await c.ler()).toMatchObject(c.fica);
    // De novo com a tela velha, agora no campo que a outra pessoa mudou
    const campo = Object.keys(c.b)[0], outro = { corte: 25, almocoFim: "14:00", pixChave: "terceiro@x.com", logradouro: "Rua C", telefone: "(47) 98888-0000", salario: "4000,00", permissoes: { financeiro: { visualizar: true }, os: { visualizar: false } }, grupoId: "gX" }[campo];
    const mudanca = { ...c.aberto, ...c.a, [campo]: outro, antes: c.aberto };
    const recusa = await mandar("uA", mudanca);
    expect(recusa.status, JSON.stringify(recusa.json)).toBe(409);
    expect(recusa.json).toMatchObject({ mudou: true, erro: expect.stringMatching(/^[A-ZÀ-Ú].{10,}\.$/) });
    expect(await c.ler(), "a recusa não gravou nada").toMatchObject(c.fica);
    if (campo !== "grupoId") expect((await mandar("uA", { ...mudanca, gravarPorCima: true })).status).toBe(200);
  });

  it("compra recorrente: a tela antiga não religa a regra pausada nem volta a data que a rotina já gerou", async () => {
    como("uA");
    const criada = await chamar("compras/recorrentes", "POST", {}, { nome: "Fluido do mês", frequencia: "MENSAL", intervalo: 1, proximaEm: "2027-01-05", itens: [{ descricao: "Fluido R-410A", quantidade: 2, unidade: "un", valorEstimado: 50 }] });
    expect(criada.status, JSON.stringify(criada.json)).toBeLessThan(300);
    const id = criada.json.id as string, item = [{ produtoId: null, descricao: "Fluido R-410A", quantidade: 2, unidade: "un", valorEstimado: 50 }];
    const aberto = { nome: "Fluido do mês", fornecedorId: null, compradorId: null, motivo: null, observacao: null, frequencia: "MENSAL", intervalo: 1, proximaEm: "2027-01-05", fimEm: null, ativo: true, itens: item };
    await prisma.pedidoCompraRecorrencia.update({ where: { id }, data: { proximaEm: new Date("2027-02-05T00:00:00.000Z"), ativo: false } });
    const r = await chamar("compras/recorrentes/[id]", "PUT", { id }, { ...aberto, observacao: "Pedir de manhã", antes: aberto });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({ observacao: "Pedir de manhã", ativo: false, proximaEm: "2027-02-05" });
    const recusa = await chamar("compras/recorrentes/[id]", "PUT", { id }, { ...aberto, proximaEm: "2027-01-20", antes: aberto });
    expect([recusa.status, recusa.json.erro]).toEqual([409, "Alterado por outra pessoa. Próxima data: 05/02/2027."]);
  });

  it("clientes da tabela: quem a outra pessoa ligou continua, e quem ela tirou não volta", async () => {
    const p = { entidade: "tabelas-preco", id: "tp1" }, rota = "cadastros/[entidade]/[id]/clientes";
    const ligados = async () => (await prisma.cliente.findMany({ where: { tabelaPrecoId: "tp1" }, orderBy: { id: "asc" } })).map((c: any) => c.id);
    expect((await chamar(rota, "PUT", p, { clienteIds: ["c1"] })).status).toBe(200);
    // Bruno tira o Mercado e liga a Padaria; Ana, com a lista velha, liga o Hotel
    expect((await chamar(rota, "PUT", p, { clienteIds: ["c2"], clienteIdsAntes: ["c1"] })).status).toBe(200);
    expect((await chamar(rota, "PUT", p, { clienteIds: ["c1", "c3"], clienteIdsAntes: ["c1"] })).status).toBe(200);
    expect(await ligados()).toEqual(["c2", "c3"]);
  });
});
