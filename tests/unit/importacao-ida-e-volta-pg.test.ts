/**
 * Importar e exportar, a VOLTA COMPLETA de cada cadastro, com as rotas reais e um PostgreSQL real:
 *  - exportar e importar de novo sem alterar não muda NADA no cadastro, não cria e não recusa nenhuma linha, mesmo com o
 *    cadastro "torto" que existe na vida real (tabela de preço, cargo e tipo inativos, documento antigo inválido, unidade
 *    inativa, contatos com o mesmo nome ou e-mail);
 *  - alterar uma célula muda só aquela informação;
 *  - o arquivo salvo pelo Excel brasileiro: .xlsx com número e data como número, e CSV com ";" em Windows-1252.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/importacao-ida-e-volta-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { gerarXlsx, lerPlanilha, type Tabela } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ida_volta_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

/** O CSV como o Excel brasileiro salva em "CSV (separado por ponto e vírgula)": Windows-1252, sem BOM, CRLF */
const CP1252: Record<string, number> = { "–": 0x96, "—": 0x97, "“": 0x93, "”": 0x94, "’": 0x92, "€": 0x80, "…": 0x85, "•": 0x95, "™": 0x99 };
function csvDoExcel(t: Tabela): Buffer {
  const texto = t.map((l) => l.map((c) => {
    const s = c == null ? "" : typeof c === "number" ? String(c).replace(".", ",") : c;
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(";")).join("\r\n") + "\r\n";
  return Buffer.from([...texto].map((ch) => CP1252[ch] ?? ch.charCodeAt(0)));
}
const xlsx = (t: Tabela) => gerarXlsx([{ nome: "Plan1", linhas: t.map((l) => l.map((c) => c ?? "")) }]);

type Formato = "xlsx" | "csv";
async function importar(entidade: string, t: Tabela, formato: Formato, etapa: "previa" | "confirmar" = "confirmar") {
  const fd = new FormData();
  const corpo = formato === "xlsx" ? xlsx(t) : csvDoExcel(t);
  fd.append("arquivo", new File([new Uint8Array(corpo)], `${entidade}.${formato}`));
  fd.append("etapa", etapa);
  const mod = await import("@/app/api/importacao/[entidade]/route");
  const res = await mod.POST(new NextRequest(`http://localhost/api/importacao/${entidade}`, { method: "POST", body: fd }), { params: Promise.resolve({ entidade }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
async function exportar(entidade: string): Promise<Tabela> {
  const mod = await import("@/app/api/importacao/[entidade]/exportar/route");
  const res = await mod.GET(new Request(`http://localhost/api/importacao/${entidade}/exportar`), { params: Promise.resolve({ entidade }) });
  expect(res.status).toBe(200);
  return lerPlanilha(Buffer.from(await res.arrayBuffer()), "x.xlsx");
}
const col = (t: Tabela, nome: string) => { const i = t[0].indexOf(nome); expect(i, `coluna ${nome}`).toBeGreaterThanOrEqual(0); return i; };
/** Troca a célula da linha daquele registro (pelo id_sistema) */
function trocar(t: Tabela, id: string, mudancas: Record<string, string | number | null>): Tabela {
  const iId = col(t, "id_sistema");
  return t.map((l) => (l[iId] === id ? l.map((c, i) => (String(t[0][i]) in mudancas ? mudancas[String(t[0][i])] : c)) : l));
}

const MODELO: Record<string, string> = {
  clientes: "cliente", unidades: "unidade", contatos: "contatoCliente", equipamentos: "equipamento", fornecedores: "fornecedor",
  servicos: "servico", produtos: "produto", estoque: "produto", colaboradores: "tecnico", veiculos: "veiculo",
};

describe.skipIf(!URL_PG)("exportar, alterar e importar de volta (PostgreSQL real)", () => {
  let prisma: any;
  const foto = async (e: string) => {
    const rs = await prisma[MODELO[e]].findMany({ where: { empresaId: "e1" }, orderBy: { id: "asc" } });
    return JSON.parse(JSON.stringify(rs, (k, v) => (k === "atualizadoEm" ? undefined : v))) as Record<string, any>[];
  };
  const erros = (r: any) => (r.json?.erros ?? r.json).valueOf();

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([import("@/app/api/importacao/[entidade]/route"), import("@/app/api/importacao/[entidade]/exportar/route")]);
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    for (const m of ["importacaoLote", "movimentacaoEstoque", "equipamento", "tipoEquipamentoCustom", "contatoCliente", "unidade", "contrato", "cliente", "tabelaPreco", "fornecedor", "servico", "produto", "veiculo", "tecnico", "cargo", "usuario", "empresa"])
      await prisma[m].deleteMany({});
    const e1 = { empresaId: "e1" };
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", ...e1, nome: "Zé", email: "ze@x.com", senha: "x" } });
    sessao.atual = { user: { id: "u1", name: "Zé", email: "ze@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
    await prisma.tabelaPreco.createMany({ data: [{ id: "tpA", ...e1, nome: "Atacado" }, { id: "tpI", ...e1, nome: "Tabela antiga", ativo: false }] });
    await prisma.cliente.createMany({ data: [
      { id: "cA", ...e1, nome: "Padaria São João – Matriz", cpfCnpj: "11.222.333/0001-81", tipoPessoa: "JURIDICA", cidade: "Maricá", estado: "RJ", cep: "24900-000", numero: "0123", telefone: "(21) 2222-0001", tabelaPrecoId: "tpI", observacoes: "Portão \"azul\"; tocar\n2ª linha: às 14h" },
      { id: "cB", ...e1, nome: "Cliente de documento antigo", cpfCnpj: "00.000.000/0000-99", tipoPessoa: "JURIDICA" },
      { id: "cC", ...e1, nome: "Maria da Conceição", cpfCnpj: "529.982.247-25", tipoPessoa: "JURIDICA", telefone: "+55 21 99999-0000" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "uA1", ...e1, clienteId: "cA", nome: "Principal", principal: true, logradouro: "Rua A", numero: "10" },
      { id: "uA2", ...e1, clienteId: "cA", nome: "Filial Niterói" },
      { id: "uA3", ...e1, clienteId: "cA", nome: "Filial Niterói" }, // o mesmo nome no mesmo cliente
      { id: "uA4", ...e1, clienteId: "cA", nome: "Loja fechada", ativo: false },
      { id: "uB1", ...e1, clienteId: "cB", nome: "Principal", principal: true },
      { id: "uC1", ...e1, clienteId: "cC", nome: "Casa", principal: true },
    ] });
    await prisma.contatoCliente.createMany({ data: [
      { id: "k1", ...e1, clienteId: "cA", nome: "Recepção", email: "sindico@predio.exemplo", principal: true },
      { id: "k2", ...e1, clienteId: "cA", nome: "Recepção", telefone: "(21) 2222-0002" },
      { id: "k3", ...e1, clienteId: "cB", nome: "Síndico", email: "sindico@predio.exemplo" },
    ] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [{ id: "tI", ...e1, nome: "Cortina de ar", ativo: false }] });
    const eq = { ...e1, marca: "LG", modelo: "S4" };
    await prisma.equipamento.createMany({ data: [
      { id: "q1", ...eq, unidadeId: "uA1", tipo: "AR_CONDICIONADO_SPLIT", capacidade: "12.000 BTU/h", numeroSerie: "000123", localizacao: "Recepção" },
      { id: "q2", ...eq, unidadeId: "uA3", tipo: "OUTRO", tipoEquipamentoId: "tI", capacidade: "3 HP" },
      { id: "q3", ...eq, unidadeId: "uA4", tipo: "CASSETE", capacidade: "7,5 TR", patrimonio: "TAG-1" },
      { id: "q4", ...eq, unidadeId: "uB1", tipo: "CASSETE" },
    ] });
    await prisma.fornecedor.createMany({ data: [
      { id: "f1", ...e1, nome: "Peças & Cia", documento: "11444777000161", observacoes: "=SOMA não é fórmula" },
      { id: "f2", ...e1, nome: "Fornecedor antigo", documento: "123" },
      { id: "f3", ...e1, nome: "Sem documento" },
    ] });
    await prisma.servico.createMany({ data: [
      { id: "s1", ...e1, codigo: "LIMP01", nome: "Limpeza química", unidade: "un", valorPadrao: 1250.5, codigoLc116: "14.01", aliquotaISS: 5 },
      { id: "s2", ...e1, codigo: "LIMP-02", nome: "Limpeza química", unidade: "un", valorPadrao: 0.37 },
    ] });
    await prisma.produto.createMany({ data: [
      { id: "p1", ...e1, codigo: 1, nome: "Gás R410A", unidade: "kg", valorPadrao: 89.9, estoqueMinimo: 2, controlaEstoque: true, saldo: 1.125, codigoOrigem: "004512" },
      { id: "p2", ...e1, codigo: 2, nome: "Gás R410A", unidade: "cil", valorPadrao: 1500, controlaEstoque: true, saldo: 0.369 },
    ] });
    await prisma.cargo.createMany({ data: [{ id: "gA", ...e1, nome: "Técnico de refrigeração" }, { id: "gI", ...e1, nome: "Meio oficial", ativo: false }] });
    const tec = { ...e1, telefone: "(21) 98888-0000", tipo: "TECNICO_CAMPO", tipoEquipe: "CAMPO" };
    await prisma.tecnico.createMany({ data: [
      { id: "t1", ...tec, nome: "João", cpf: "529.982.247-25", cargoId: "gA", email: "equipe@clima.exemplo", especialidades: ["VRF", "Chiller"] },
      { id: "t2", ...tec, nome: "José", cpf: "11144477735", cargoId: "gI", email: "equipe@clima.exemplo", telefone: "ramal 12" },
    ] });
    await prisma.veiculo.createMany({ data: [
      { id: "v1", ...e1, placa: "ABC1D23", modelo: "Fiorino", ano: "2022", renavam: "00123456789", quilometragemAtual: 45300, responsavelId: "t1", tipo: "VAN" },
      { id: "v2", ...e1, placa: "SEM-PLACA", modelo: "Reboque", ano: "2010/2011" },
    ] });
  });

  for (const formato of ["xlsx", "csv"] as const)
    for (const entidade of Object.keys(MODELO))
      it(`${entidade}: exportar e importar de volta sem alterar (${formato}) não muda, não cria e não recusa nada`, async () => {
        const antes = await foto(entidade);
        const cargos = await prisma.cargo.count();
        const r = await importar(entidade, await exportar(entidade), formato);
        // A linha igual ao cadastro fica de fora (#1383): quando nenhuma mudou, a resposta diz isso e nada é gravado
        if (r.status === 400) expect(r.json).toEqual({ erro: "Nada para importar: tudo já está no Frivo." });
        else { expect(erros(r)).toEqual([]); expect(r.json.criados).toBe(0); }
        expect(await foto(entidade)).toEqual(antes);
        expect(await prisma.cargo.count()).toBe(cargos);
      });

  /** Uma célula alterada em cada cadastro, como a pessoa digita no Excel brasileiro */
  const ALTERACOES: [string, string, Record<string, string | number>, Record<string, unknown>][] = [
    ["clientes", "cA", { nome: "Padaria São João – Centro", telefone: "(21) 3333-0000" }, { nome: "Padaria São João – Centro", telefone: "(21) 3333-0000" }],
    // Um CNPJ que não é de ninguém aqui: o do fornecedor f1 é recusado como cliente sem a coluna perfil (#1356)
    ["clientes", "cB", { cnpj_cpf: "33.344.455/0001-83" }, { cpfCnpj: "33.344.455/0001-83" }],
    ["clientes", "cA", { tabela_preco: "atacado" }, { tabelaPrecoId: "tpA" }],
    ["unidades", "uA3", { nome: "Filial Icaraí" }, { nome: "Filial Icaraí" }],
    ["contatos", "k2", { cargo: "Zeladoria", nome: "Portaria" }, { cargo: "Zeladoria", nome: "Portaria" }],
    ["equipamentos", "q2", { capacidade: "9.000 btu" }, { capacidade: "9.000 BTU/h" }],
    ["equipamentos", "q3", { setor: "2º andar" }, { setor: "2º andar" }],
    ["fornecedores", "f2", { telefone: "(11) 3333-0000", nome: "Fornecedor São José" }, { telefone: "(11) 3333-0000", nome: "Fornecedor São José" }],
    ["servicos", "s2", { valor_padrao: "R$ 1.300,75" }, { valorPadrao: "1300.75" }],
    ["produtos", "p1", { valor_padrao: 99.9, estoque_minimo: 10 }, { valorPadrao: "99.9", estoqueMinimo: 10 }],
    ["colaboradores", "t2", { cidade: "Maricá" }, { cidade: "Maricá" }],
    ["colaboradores", "t2", { cargo: "técnico de refrigeração" }, { cargoId: "gA" }],
    ["veiculos", "v1", { quilometragem: "46.150" }, { quilometragemAtual: 46150 }],
  ];
  for (const formato of ["xlsx", "csv"] as const)
    for (const [entidade, id, planilha, esperado] of ALTERACOES.filter(([, , , e]) => Object.keys(e).length))
      it(`${entidade} ${id} (${formato}): alterar ${Object.keys(planilha).join(" e ")} muda só isso`, async () => {
        const antes = await foto(entidade);
        const r = await importar(entidade, trocar(await exportar(entidade), id, planilha), formato);
        expect(erros(r)).toEqual([]);
        expect(r.json.criados).toBe(0);
        expect(await foto(entidade)).toEqual(antes.map((x) => (x.id === id ? { ...x, ...esperado } : x)));
      });

  it("estoque: o saldo com três casas volta igual e o alterado lança só a diferença", async () => {
    const t = await exportar("estoque");
    const r = await importar("estoque", trocar(t, "p2", { quantidade: "2,369" }), "csv");
    expect(erros(r)).toEqual([]);
    const ps = await foto("estoque");
    expect(ps.map((p) => Number(p.saldo))).toEqual([1.125, 2.369]);
    const movs = await prisma.movimentacaoEstoque.findMany({ where: { empresaId: "e1" } });
    expect(movs.map((m: any) => [m.produtoId, Number(m.quantidade)])).toEqual([["p2", 2]]);
  });

  it("linha nova no meio da exportada: entra uma vez; importar a exportação de novo não duplica", async () => {
    const t = await exportar("contatos");
    const nova = t[0].map((c) => ({ cnpj_cpf: "11.222.333/0001-81", nome: "Ação e Manutenção", email: "acao@predio.exemplo" })[String(c)] ?? null);
    const r = await importar("contatos", [...t, nova], "csv");
    expect(r.json).toMatchObject({ criados: 1, comErro: 0 });
    const r2 = await importar("contatos", await exportar("contatos"), "xlsx", "previa");
    expect(r2.json.analise.resumo).toMatchObject({ criar: 0, atualizar: 0, erros: 0 });
    expect(await prisma.contatoCliente.count({ where: { nome: "Ação e Manutenção" } })).toBe(1);
  });

  it("equipamento já cadastrado, planilha sem a coluna unidade: continua na unidade dele (não vai para a principal)", async () => {
    await prisma.equipamento.update({ where: { id: "q2" }, data: { numeroSerie: "SN-77" } });
    const r = await importar("equipamentos", [["cnpj_cpf", "marca", "modelo", "numero_serie", "setor"], ["11.222.333/0001-81", "LG", "S4", "SN 77", "Térreo"]], "csv");
    expect(r.json).toMatchObject({ criados: 0, atualizados: 1, comErro: 0 });
    expect(await prisma.equipamento.findUnique({ where: { id: "q2" }, select: { unidadeId: true, setor: true } })).toEqual({ unidadeId: "uA3", setor: "Térreo" });
  });

  it("valor inativo só passa quando já é o do cadastro: escolher um inativo em outra linha continua recusado", async () => {
    const r = await importar("clientes", trocar(await exportar("clientes"), "cC", { tabela_preco: "Tabela antiga" }), "xlsx", "previa");
    const linhas = r.json.analise.linhas.filter((l: any) => l.status === "erro");
    expect(linhas).toHaveLength(1);
    expect(linhas[0].erros[0]).toContain("Tabela antiga");
    const c = await importar("colaboradores", trocar(await exportar("colaboradores"), "t1", { cargo: "Meio oficial" }), "xlsx", "previa");
    expect(c.json.analise.linhas.filter((l: any) => l.status === "erro").map((l: any) => l.erros[0])).toEqual(["cargo “Meio oficial” está inativo. Reative em Configurações › Cargos (ou use outro)."]);
  });

  it("e-mail trocado para o de outro colaborador da planilha continua recusado", async () => {
    await prisma.tecnico.update({ where: { id: "t2" }, data: { email: "jose@clima.exemplo" } });
    const r = await importar("colaboradores", trocar(await exportar("colaboradores"), "t2", { email: "equipe@clima.exemplo" }), "xlsx", "previa");
    expect(r.json.analise.linhas.filter((l: any) => l.status === "erro").map((l: any) => l.erros[0].split(":")[0])).toEqual(["email"]);
  });

  it("contratos: data e valor como número do Excel; reenviar a planilha sem número de contrato avisa do possível duplicado", async () => {
    const t: Tabela = [["cnpj_cpf", "tipo", "data_inicio", "valor_mensal"], ["11.222.333/0001-81", "Manutenção Preventiva", 46054, 1250.5]];
    expect((await importar("contratos", t, "xlsx")).json).toMatchObject({ criados: 1, comErro: 0 });
    const c = await prisma.contrato.findFirst({ where: { empresaId: "e1" } });
    expect([c.dataInicio.toISOString().slice(0, 10), Number(c.valorMensal)]).toEqual(["2026-02-01", 1250.5]);
    const r = await importar("contratos", [t[0], ["11.222.333/0001-81", "manutencao preventiva", "01/02/2026", "1.250,50"]], "csv", "previa");
    expect(r.json.analise.linhas[0].avisos.join(" ")).toContain(`Possível duplicado: o contrato ${c.numero}`);
  });
});

describe("arquivo do Excel", () => {
  it("linha vazia formatada (<row/>) não engole a linha seguinte: a numeração segue a planilha", () => {
    const base = gerarXlsx([{ nome: "P", linhas: [["nome"], ["@@"]] }]).toString("latin1");
    // o gerador grava sem compactação: dá para trocar o XML mantendo o tamanho do arquivo
    const linha = '<row r="2"><c r="A2" t="inlineStr"><is><t xml:space="preserve">@@</t></is></c></row>';
    const nova = '<row r="2"/><row r="3"><c r="A3" t="inlineStr"><is><t>Ana</t></is></c></row>';
    expect(base).toContain(linha);
    const buf = Buffer.from(base.replace(linha, nova.padEnd(linha.length, " ")), "latin1");
    expect(lerPlanilha(buf, "x.xlsx")).toEqual([["nome"], [], ["Ana"]]);
  });
  it("CSV em Windows-1252: travessão, aspas curvas e acento chegam certos", () => {
    expect(lerPlanilha(csvDoExcel([["nome"], ["São João – “Matriz” €"]]), "x.csv")).toEqual([["nome"], ["São João – “Matriz” €"]]);
  });
});
