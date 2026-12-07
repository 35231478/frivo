/**
 * Leva campo 05/12 — T4, item 16, no PostgreSQL real (rotas de verdade): MATERIAL PADRÃO POR EQUIPAMENTO.
 *  - escritório: o cadastro do serviço grava as linhas (com a empresa e a faixa de capacidade); produto de outra empresa
 *    é recusado; editar sem o campo não apaga; outra empresa não lê;
 *  - app: o retrato leva as regras dos serviços da OS e a capacidade (BTU/h) de cada equipamento;
 *  - concluir SEM material lançado: "Material sugerido, a conferir" no histórico da OS (material padrão × equipamentos
 *    concluídos, pela capacidade), SEM baixar estoque; com o material lançado (o caminho de sempre, que baixa): nada.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/leva-campo-t4-material-padrao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { ACAO_MATERIAL_SUGERIDO } from "@/lib/tecnico/material-padrao";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_material_padrao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
// A17: o material lançado baixa o estoque só com o controle de estoque do veículo LIGADO na empresa (padrão: desligado,
// coberto em app-a17-materiais-concluir-pg). Aqui a baixa é o que se prova: ligado.
vi.mock("@/lib/estoque/estoque-veiculo", () => ({ ESTOQUE_VEICULO_PADRAO: false, controlaEstoqueDoVeiculo: async () => true }));
const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "João", email: "joao@clima.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
const comoGestor = (empresaId = "e1") => { sessao.atual = { user: { id: empresaId === "e1" ? "uG" : "uX", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };
async function chamar(carregar: () => Promise<any>, metodo: string, params: Record<string, string>, corpo?: unknown, url = "http://localhost/api/x") {
  const mod = await carregar();
  const req = new NextRequest(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const servicos = (metodo: string, corpo?: unknown, id?: string) => id
  ? chamar(() => import("@/app/api/cadastros/[entidade]/[id]/route"), metodo, { entidade: "servicos", id }, corpo)
  : chamar(() => import("@/app/api/cadastros/[entidade]/route"), metodo, { entidade: "servicos" }, corpo, "http://localhost/api/cadastros/servicos");
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const sync = async (operacoes: unknown[]) => (await chamar(() => import("@/app/api/tecnico/sync/route"), "POST", {}, { operacoes, agora: new Date().toISOString() })).json.resultados as any[];
const retrato = async (id: string) => (await chamar(() => import("@/app/api/tecnico/atividades/[atividadeId]/route"), "GET", { atividadeId: id })).json;

describe.skipIf(!URL_PG)("Material padrão por equipamento (PostgreSQL real)", () => {
  let prisma: any;
  let servicoId = "";
  const sugeridos = (osId: string) => prisma.osHistorico.findMany({ where: { ordemServicoId: osId, acao: ACAO_MATERIAL_SUGERIDO } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([import("@/app/api/cadastros/[entidade]/route"), import("@/app/api/cadastros/[entidade]/[id]/route"), import("@/app/api/tecnico/sync/route"), import("@/app/api/tecnico/atividades/[atividadeId]/route")]);
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1", appOsSimultaneas: "LIVRE" }, { empresaId: "e2" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João", email: "joao@clima.com", senha: "x", role: "TECNICO" },
      { id: "uG", empresaId: "e1", nome: "Ana", email: "ana@clima.com", senha: "x", role: "OPERADOR" },
      { id: "uX", empresaId: "e2", nome: "Bia", email: "bia@outra.com", senha: "x", role: "OPERADOR" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@clima.com" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado Bom Preço", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Loja Centro" } });
    await prisma.produto.createMany({ data: [
      { id: "pGas", empresaId: "e1", nome: "Gás R410A", unidade: "kg", saldo: 10 },
      { id: "pFita", empresaId: "e1", nome: "Fita PVC", unidade: "un", saldo: 20 },
      { id: "pOutra", empresaId: "e2", nome: "Produto da outra", unidade: "un" },
    ] });
    const eq = (id: string, nome: string, capacidade: string | null) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "X", nome, capacidade });
    await prisma.equipamento.createMany({ data: [eq("eq9", "Split Sala 1", "9.000 BTU/h"), eq("eq24", "Split Salão", "24000"), eq("eqSem", "Split Copa", null)] });
    // Item 16 (fotos mínimas): o assunto aqui é o material, não as fotos — o tipo com mínimo 0 e 0 (desligado)
    await prisma.tipoOs.create({ data: { id: "tPrev", empresaId: "e1", nome: "Preventiva", exigeEquipamento: false, fotosAntesMinimo: 0, fotosDepoisMinimo: 0 } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("escritório: o serviço grava o material por equipamento (empresa, faixa); produto de outra empresa e faixa invertida são recusados", async () => {
    comoGestor();
    const materiaisEquipamento = [
      { produtoId: "pFita", quantidade: "1", capacidadeMin: null, capacidadeMax: null },
      { produtoId: "pGas", quantidade: "0,5", capacidadeMin: "9.000", capacidadeMax: "12000" },
      { produtoId: "pGas", quantidade: "1,2", capacidadeMin: "18000", capacidadeMax: "30000" },
    ];
    const r = await servicos("POST", { nome: "Limpeza de split", materiaisEquipamento: JSON.stringify(materiaisEquipamento) });
    expect(r.status).toBe(201);
    servicoId = r.json.id;
    const linhas = await prisma.servicoMaterialEquipamento.findMany({ where: { servicoId }, orderBy: { ordem: "asc" } });
    expect(linhas.map((l: any) => [l.empresaId, l.produtoId, Number(l.quantidade), l.capacidadeMinBtuh, l.capacidadeMaxBtuh, l.ordem])).toEqual([
      ["e1", "pFita", 1, null, null, 0], ["e1", "pGas", 0.5, 9000, 12000, 1], ["e1", "pGas", 1.2, 18000, 30000, 2],
    ]);
    const deOutra = await servicos("POST", { nome: "Outro", materiaisEquipamento: [{ produtoId: "pOutra", quantidade: 1 }] });
    expect(deOutra.status).toBe(400);
    const invertida = await servicos("POST", { nome: "Outro 2", materiaisEquipamento: [{ produtoId: "pFita", quantidade: 1, capacidadeMin: 12000, capacidadeMax: 9000 }] });
    expect(invertida.status).toBe(400);
    expect(JSON.stringify(invertida.json)).toContain("A capacidade mínima não pode passar da máxima.");
    // editar sem o campo não apaga; o registro único traz as linhas
    expect((await servicos("PUT", { nome: "Limpeza de split" }, servicoId)).status).toBe(200);
    const um = await servicos("GET", undefined, servicoId);
    expect(um.json.materiaisEquipamento.map((l: any) => l.produto.nome)).toEqual(["Fita PVC", "Gás R410A", "Gás R410A"]);
    comoGestor("e2");
    expect((await servicos("GET", undefined, servicoId)).status).toBe(404);
  });

  it("app: o retrato leva as regras dos serviços da OS e a capacidade de cada equipamento (sem preço)", async () => {
    await prisma.ordemServico.createMany({ data: ["osA", "osB"].map((id, i) => ({ id, empresaId: "e1", numero: `OS-${i + 1}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uG", descricao: "Preventiva" })) });
    await prisma.osItemOrcamento.createMany({ data: ["osA", "osB"].map((ordemServicoId) => ({ ordemServicoId, descricao: "Limpeza de split", quantidade: 3, valorUnitario: 100, valorTotal: 300, servicoId })) });
    const a = (id: string, ordemServicoId: string) => ({ id, empresaId: "e1", ordemServicoId, titulo: "Preventiva", tipoOsId: "tPrev", tecnicoId: "t1", dataAgendada: new Date(), status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 3_600_000) });
    await prisma.atividadeOs.createMany({ data: [a("aA", "osA"), a("aB", "osB")] });
    // criadoEm distinto e crescente: a sugestão segue a ordem de entrada dos equipamentos (createMany daria o mesmo
    // instante a todos, e o empate no banco não tem ordem garantida)
    const base = Date.now() - 60_000;
    await prisma.atividadeEquipamento.createMany({ data: ["aA", "aB"].flatMap((atividadeId) => ["eq9", "eq24", "eqSem"].map((equipamentoId, i) => ({ atividadeId, equipamentoId, feito: true, feitoEm: new Date(), criadoEm: new Date(base + i * 1000) }))) });
    comoTecnico();
    const r = await retrato("aA");
    expect(r.materialPadrao.capacidades).toEqual({ eq9: 9000, eq24: 24000, eqSem: null });
    expect(r.materialPadrao.regras).toEqual([
      // A17: cada regra diz se é por equipamento (as de antes) ou por OS
      { servicoId, produtoId: "pFita", nome: "Fita PVC", unidade: "un", quantidade: 1, capacidadeMin: null, capacidadeMax: null, por: "EQUIPAMENTO" },
      { servicoId, produtoId: "pGas", nome: "Gás R410A", unidade: "kg", quantidade: 0.5, capacidadeMin: 9000, capacidadeMax: 12000, por: "EQUIPAMENTO" },
      { servicoId, produtoId: "pGas", nome: "Gás R410A", unidade: "kg", quantidade: 1.2, capacidadeMin: 18000, capacidadeMax: 30000, por: "EQUIPAMENTO" },
    ]);
    expect(JSON.stringify(r.materialPadrao)).not.toMatch(/valor|custo|preco/i);
  });

  it("concluiu SEM material lançado: 'Material sugerido, a conferir' no histórico, pela capacidade, e o estoque não baixa", async () => {
    comoTecnico();
    const movAntes = await prisma.movimentacaoEstoque.count();
    const [r] = await sync([op("concluir", "aA", { dados: { resumo: "Limpeza feita." } })]);
    expect(r).toMatchObject({ ok: true });
    const h = await sugeridos("osA");
    expect(h).toHaveLength(1);
    expect(h[0].usuarioId).toBe("uT");
    expect(h[0].detalhes).toBe("\"Preventiva\": concluída sem material lançado. Material padrão dos equipamentos concluídos (o estoque não baixou): "
      + "Split Sala 1: 1 un Fita PVC; 0,5 kg Gás R410A | Split Salão: 1 un Fita PVC; 1,2 kg Gás R410A | Split Copa: 1 un Fita PVC");
    expect(await prisma.movimentacaoEstoque.count()).toBe(movAntes);
    expect(await prisma.atividadeMaterial.count({ where: { atividadeId: "aA" } })).toBe(0);
    expect(Number((await prisma.produto.findUnique({ where: { id: "pGas" } })).saldo)).toBe(10);
    // repetir a conclusão (fila reenviada) não repete a sugestão
    await sync([op("concluir", "aA", { dados: { resumo: "Limpeza feita." } })]);
    expect(await sugeridos("osA")).toHaveLength(1);
  });

  it("confirmou a lista: o lançamento de material de sempre (baixa o estoque) e, ao concluir, nada de sugestão", async () => {
    comoTecnico();
    const rs = await sync([
      op("material", "aB", { dados: { clientId: "c-gas-9", produtoId: "pGas", quantidade: 0.5, equipamentoId: "eq9" } }),
      op("material", "aB", { dados: { clientId: "c-fita-9", produtoId: "pFita", quantidade: 1, equipamentoId: "eq9" } }),
      op("concluir", "aB", { dados: { resumo: "Limpeza feita." } }),
    ]);
    expect(rs.map((x) => x.ok)).toEqual([true, true, true]);
    expect(await prisma.atividadeMaterial.count({ where: { atividadeId: "aB" } })).toBe(2);
    expect(Number((await prisma.produto.findUnique({ where: { id: "pGas" } })).saldo)).toBe(9.5);
    expect(await sugeridos("osB")).toHaveLength(0);
  });
});
