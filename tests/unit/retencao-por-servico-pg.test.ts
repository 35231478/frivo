/**
 * Mês de quem emite nota: três serviços com retenções diferentes na mesma venda (PostgreSQL real; o PlugNotas é simulado).
 * A fatura, a conta a receber, as notas, o relatório de retenções e o de impostos por nota dizem o mesmo valor.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/retencao-por-servico-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}), getEmailsCobranca: vi.fn(async () => []) }));
const enviados: any[] = [];
let seq = 0;
vi.mock("@/lib/nfse/plugnotas", async (orig) => ({
  ...(await orig<typeof import("@/lib/nfse/plugnotas")>()),
  ambienteDisponivel: () => true,
  emitirNfse: vi.fn(async (_a: string, corpo: any) => { enviados.push(corpo); seq += 1; return { id: `plug-${seq}`, protocolo: `p-${seq}` }; }),
}));
vi.mock("@/lib/nfse/municipio", async (orig) => ({ ...(await orig<typeof import("@/lib/nfse/municipio")>()), buscarMunicipio: vi.fn(async () => null) }));
vi.setConfig({ testTimeout: 60_000 });

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ret_servico_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const cent = (v: number) => Math.round(v * 100);

async function chamar(rota: string, metodo: string, id: string, corpo?: unknown) {
  const mod: any = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest(`http://localhost/api/${rota}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("cada serviço com a sua retenção, da venda ao relatório (PostgreSQL real)", () => {
  let prisma: any, n = 0;
  const servicos = [["sManu", 850.33], ["sInst", 420.17], ["sObra", 2000]] as const;

  async function vender(itens: readonly (readonly [string, number])[] = servicos, clienteId = "c1") {
    const total = itens.reduce((s, [, v]) => s + cent(v), 0) / 100;
    const orc = await prisma.orcamento.create({ data: {
      empresaId: "e1", codigo: `ORC-${++n}`, nome: "Venda", clienteId, criadoPorId: "uA", status: "APROVADO", tokenPublico: `tok-${n}`, issAliquota: 0, totalGeral: total, totalServicos: total,
      servicos: { create: itens.map(([servicoId, v], ordem) => ({ servicoId, descricao: servicoId, quantidade: 1, valorUnitario: v, valorTotal: v, ordem })) },
    } });
    const r = await chamar("orcamentos/[id]/faturar", "POST", orc.id);
    expect(r.status).toBe(201);
    return r.json.id as string;
  }
  const fatura = (id: string) => prisma.medicao.findUnique({ where: { id }, include: { itens: { orderBy: { ordem: "asc" } }, contasReceber: true } });
  /** Emite (simulado), "autoriza" e devolve o líquido de cada nota pelo relatório de impostos */
  async function notas(id: string) {
    enviados.length = 0;
    const srv = await import("@/lib/nfse/emissao-server");
    await srv.emitirNotas({ id: "uA", empresaId: "e1" }, id, { origem: "MEDICAO" });
    await prisma.notaFiscal.updateMany({ where: { medicaoId: id }, data: { status: "CONCLUIDO", autorizadaEm: new Date() } });
    const { impostosNotasDaEmpresa } = await import("@/lib/financeiro/impostos-notas-server");
    const r = await impostosNotasDaEmpresa("e1", {});
    return r.linhas.filter((l) => l.fatura?.id === id);
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Termo Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com", cnaePrincipal: "4322302" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 5, faturarEsperaConferencia: false } });
    await prisma.empresaFiscal.create({ data: {
      empresaId: "e1", status: "ATIVO", ambiente: "HOMOLOGACAO", emitenteAmbiente: "HOMOLOGACAO", emitenteCnpj: "12345678000190",
      codigoMunicipio: "5220454", municipioNome: "Senador Canedo", municipioUf: "GO", certificadoValidoAte: new Date("2030-01-01"),
    } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: {
      id: "c1", empresaId: "e1", nome: "Prefeitura Exemplo", cpfCnpj: "11.222.333/0001-81", email: "fin@exemplo.com", diaFaturamento: 10,
      endereco: "Rua das Flores", numero: "10", bairro: "Centro", cidade: "Senador Canedo", estado: "GO", cep: "75250-000",
    } });
    await prisma.cliente.create({ data: {
      id: "cPF", empresaId: "e1", nome: "Joana Exemplo", tipoPessoa: "FISICA", cpfCnpj: "111.444.777-35", email: "joana@exemplo.com", diaFaturamento: 10,
      endereco: "Rua das Flores", numero: "12", bairro: "Centro", cidade: "Senador Canedo", estado: "GO", cep: "75250-000",
    } });
    await prisma.servico.createMany({ data: [
      { id: "sManu", empresaId: "e1", nome: "Manutenção", codigo: "MANU01", codigoLc116: "14.01", issRetido: true, aliquotaISS: 5, retIr: true, aliquotaIR: 1.5 },
      { id: "sInst", empresaId: "e1", nome: "Instalação", codigo: "INST01", codigoLc116: "14.06", issRetido: true, aliquotaISS: 3 },
      { id: "sObra", empresaId: "e1", nome: "Obra", codigo: "OBRA01", codigoLc116: "07.02", aliquotaISS: 2, retInss: true, aliquotaINSS: 11 },
    ] });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", role: "ADMIN", empresaId: "e1", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("a conta a receber é a soma do líquido das três notas, e os relatórios dizem o mesmo", async () => {
    const id = await vender();
    const m = await fatura(id);
    // ISS 42,52 + 12,61 · IR 12,75 · INSS 220,00
    expect(Number(m.valorRetencoes)).toBe(287.88);
    expect(Number(m.contasReceber[0].valor)).toBe(2982.62);
    const linhas = await notas(id);
    expect(linhas).toHaveLength(3);
    expect(linhas.reduce((s, l) => s + cent(l.liquido), 0)).toBe(298262);
    // O que foi para a prefeitura: cada nota com o ISS e a retenção do serviço dela
    expect(enviados.map((c) => [c.servico[0].iss.aliquota, c.servico[0].iss.retido, c.servico[0].retencao ?? null])).toEqual([
      [5, true, { irrf: { aliquota: 1.5, valor: 12.75 } }], [3, true, null], [2, false, { inss: { aliquota: 11, valor: 220 } }],
    ]);
    const { retencoesDoPeriodo } = await import("@/lib/financeiro/relatorio-retencoes-server");
    const hoje = new Date(), ano = hoje.getUTCFullYear();
    const rel = (await retencoesDoPeriodo("e1", { de: `${ano - 1}-01-01`, ate: `${ano + 1}-12-31` })).find((r) => r.medicaoId === id)!;
    expect(rel.linhas.map((l) => [l.chave, l.valor])).toEqual([["iss", 55.13], ["ir", 12.75], ["inss", 220]]);
    expect(linhas.reduce((s, l) => s + (l.issRetido ? cent(l.iss) : 0), 0)).toBe(5513);
    // A tela de cada nota mostra o mesmo líquido, com o que foi retido nela
    const [{ detalheNota }, { totaisDaNota }] = await Promise.all([import("@/lib/nfse/central-server"), import("@/lib/nfse/totais-nota")]);
    const telas = await Promise.all(linhas.map((l) => detalheNota("e1", l.id)));
    expect(telas.map((t) => totaisDaNota({ ...t!, retencoes: t!.retencoes! }).liquido)).toEqual(linhas.map((l) => l.liquido));
    expect(telas.flatMap((t) => t!.retencoes!.map((r) => [r.chave, r.valor])).sort()).toEqual([["inss", 220], ["ir", 12.75]]);
  });

  it("mudar as retenções da fatura à mão muda a nota junto; e dá para voltar à de cada serviço", async () => {
    const id = await vender();
    // Uma retenção só para a fatura inteira: ISS de 2% nos três
    expect(await chamar("medicoes/[id]/retencoes", "PUT", id, { iss: 2 })).toMatchObject({ status: 200, json: { total: 65.41 } });
    expect(Number((await fatura(id)).contasReceber[0].valor)).toBe(3205.09);
    const srv = await import("@/lib/nfse/emissao-server");
    expect((await srv.previaEmissao("e1", id)).grupos.map((g: any) => [g.aliquota, g.retido, g.retencoes.length])).toEqual([[2, true, 0], [2, true, 0], [2, true, 0]]);
    // Sem retenção nenhuma: a nota também sai sem
    expect((await chamar("medicoes/[id]/retencoes", "PUT", id, {})).status).toBe(200);
    expect((await srv.previaEmissao("e1", id)).grupos.every((g: any) => !g.retido)).toBe(true);
    expect(await chamar("medicoes/[id]/retencoes", "PUT", id, { porServico: true })).toMatchObject({ status: 200, json: { total: 287.88 } });
    const m = await fatura(id);
    expect([Number(m.contasReceber[0].valor), m.itens.map((i: any) => i.aliquotaISS && Number(i.aliquotaISS))]).toEqual([2982.62, [5, 3, null]]);
    expect((await prisma.contaReceberEvento.findFirst({ where: { contaReceberId: m.contasReceber[0].id, tipo: "RETENCOES" }, orderBy: { criadoEm: "desc" } })).detalhe).toMatch(/^ISS retido 5% e 3%, IR 1,5%, INSS 11% · valor/);
    expect((await notas(id)).reduce((s, l) => s + cent(l.liquido), 0)).toBe(298262);
  });

  it("fatura criada à mão herda as retenções, e a edição do rascunho refaz a conta pelos itens novos", async () => {
    const item = (servicoId: string, valorUnitario: number) => ({ tipo: "SERVICO", servicoId, descricao: servicoId, quantidade: 1, valorUnitario });
    const corpo = { clienteId: "c1", tipo: "ADICIONAL", mes: 12, ano: 2026, descontoValor: 0, descontoPercent: 0, itens: [item("sManu", 1000), item("sInst", 1000)] };
    const criada = await chamar("medicoes", "POST", "", corpo);
    expect(criada.status).toBe(201);
    const id = criada.json.id ?? criada.json.medicao?.id;
    let m = await fatura(id);
    expect([Number(m.valorRetencoes), m.itens.map((i: any) => Number(i.aliquotaISS))]).toEqual([95, [5, 3]]); // 50 + 30 + IR 15
    const editada = await chamar("medicoes/[id]", "PUT", id, { ...corpo, itens: [{ ...item("sManu", 2000), id: m.itens[0].id }, { ...item("sInst", 1000), id: m.itens[1].id }] });
    expect(editada.status).toBe(200);
    m = await fatura(id);
    expect([Number(m.valorRetencoes), m.itens.map((i: any) => Number(i.aliquotaISS))]).toEqual([160, [5, 3]]);
  });

  it("pessoa física não retém: a fatura, a conta e a nota saem cheias, mesmo com o serviço marcado; à mão, a nota segue a fatura", async () => {
    const id = await vender(servicos, "cPF");
    const m = await fatura(id);
    expect([Number(m.valorRetencoes), Number(m.contasReceber[0].valor)]).toEqual([0, 3270.5]);
    const srv = await import("@/lib/nfse/emissao-server");
    expect((await srv.previaEmissao("e1", id)).grupos.map((g: any) => [g.aliquota, g.retido, g.retencoes.length])).toEqual([[5, false, 0], [3, false, 0], [2, false, 0]]);
    expect(await chamar("medicoes/[id]/retencoes", "PUT", id, { iss: 5 })).toMatchObject({ status: 200, json: { total: 163.53 } });
    expect((await srv.previaEmissao("e1", id)).grupos.every((g: any) => g.retido)).toBe(true);
  });
});
