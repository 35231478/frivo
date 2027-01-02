/**
 * A soma dos pacotes no material da OS: a compra feita para ela, o uso no app, a NF que chega depois, o fornecedor sem CNPJ
 * e o Serviço já feito, com o estoque do veículo ligado e desligado. O custo, a cobrança e o estoque contam uma vez só.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/material-da-os-soma-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { chaveHojeBR } from "@/lib/fuso";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_soma_mat_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/email", async (o) => ({ ...(await o<typeof import("@/lib/email")>()), enviarEmail: vi.fn(async () => ({ ok: true })) }));
const esc = () => { sessao.atual = { user: { id: "uA", name: "Ana", email: "a@x.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };
const tec = () => { sessao.atual = { user: { id: "uT", name: "João", email: "j@x.test", empresaId: "e1", role: "TECNICO", permissoes: { ...PRESETS.TECNICO, ordens: { ...PRESETS.TECNICO.ordens, criar: true } }, tecnicoId: "t1" } }; };
async function api(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, q = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x" + q, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve(params) });
  return { s: res.status, j: await res.json().catch(() => null) as any };
}
const hojeIso = chaveHojeBR(), PERIODO = { de: "2026-12-01", ate: "2027-12-31" };
describe.skipIf(!URL_PG)("Material da OS: a compra, o app, a NF tardia e o Serviço já feito somados (PostgreSQL real)", () => {
  let prisma: any, N: typeof import("@/lib/compras/notas"), M: typeof import("@/lib/financeiro/margem-server"), dv: (s: string) => unknown;
  let seq = 6000, CNPJ = "33444555000162";
  const nf = async (itens: { cod: string; desc: string; un: string; q: number; v: number }[], emitente = "REFRIGAS LTDA") => {
    const n = ++seq, base = `352701${CNPJ}5500100${String(n).padStart(7, "0")}1${String(n).padStart(8, "0")}`, chave = base + dv(base);
    const prod = itens.reduce((s, i) => s + i.q * i.v, 0), tot = prod.toFixed(2);
    return { n, chave, xml: `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe${chave}" versao="4.00"><ide><cUF>35</cUF><cNF>1</cNF><natOp>VENDA</natOp><mod>55</mod><serie>1</serie><nNF>${n}</nNF><dhEmi>${new Date().toISOString().slice(0, 19)}-03:00</dhEmi><tpNF>1</tpNF><tpAmb>1</tpAmb><finNFe>1</finNFe></ide><emit><CNPJ>${CNPJ}</CNPJ><xNome>${emitente}</xNome><IE>110042490999</IE><CRT>3</CRT></emit><dest><CNPJ>12345678000190</CNPJ><xNome>CLIMA</xNome></dest>${itens.map((i, k) => `<det nItem="${k + 1}"><prod><cProd>${i.cod}</cProd><cEAN>SEM GTIN</cEAN><xProd>${i.desc}</xProd><NCM>74111010</NCM><CFOP>5102</CFOP><uCom>${i.un}</uCom><qCom>${i.q}</qCom><vUnCom>${i.v}</vUnCom><vProd>${(i.q * i.v).toFixed(2)}</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>${i.un}</uTrib><qTrib>${i.q}</qTrib><vUnTrib>${i.v}</vUnTrib><indTot>1</indTot></prod><imposto><ICMS><ICMS00><orig>0</orig><CST>00</CST></ICMS00></ICMS></imposto></det>`).join("")}<total><ICMSTot><vProd>${prod.toFixed(2)}</vProd><vFrete>0.00</vFrete><vDesc>0.00</vDesc><vOutro>0.00</vOutro><vNF>${tot}</vNF></ICMSTot></total><transp><modFrete>0</modFrete></transp><cobr><dup><nDup>001</nDup><dVenc>2027-02-05</dVenc><vDup>${tot}</vDup></dup></cobr><pag><detPag><tPag>15</tPag><vPag>${tot}</vPag></detPag></pag></infNFe></NFe><protNFe versao="4.00"><infProt><chNFe>${chave}</chNFe><nProt>1</nProt><cStat>100</cStat></infProt></protNFe></nfeProc>` };
  };
  const os = async (nome: string) => { const n = ++seq; await prisma.ordemServico.create({ data: { id: `os${n}`, empresaId: "e1", numero: String(n), clienteId: "c1", criadoPorId: "uA", descricao: nome } }); await prisma.atividadeOs.create({ data: { id: `a${n}`, empresaId: "e1", ordemServicoId: `os${n}`, titulo: "Visita", tecnicoId: "t1", dataAgendada: new Date(), status: "EM_ANDAMENTO" } }); return { id: `os${n}`, a: `a${n}` }; };
  const prod = (id: string, o: any = {}) => prisma.produto.create({ data: { id, empresaId: "e1", codigo: ++seq, nome: id, unidade: "un", valorPadrao: 60, controlaEstoque: true, ...o } });
  const itemOs = async (o: string, produtoId: string, q: number) => { esc(); expect((await api("ordens/[id]/orcamento", "POST", { id: o }, { tipo: "PRODUTO", produtoId, descricao: produtoId, quantidade: q, valorUnitario: 60 })).s).toBeLessThan(300); };
  const usar = async (a: string, produtoId: string, q: number) => { tec(); const r = await api("tecnico/sync", "POST", {}, { operacoes: [{ id: randomUUID(), tipo: "material", atividadeId: a, em: new Date().toISOString(), dados: { clientId: randomUUID(), produtoId, quantidade: q } }] }); expect(r.j.resultados[0].status).toBe(201); };
  /** O pedido para a OS, recebido sem NF */
  const comprar = async (ordemServicoId: string | null, produtoId: string, quantidade: number, valor: number, fornecedorId = "f1") => {
    esc(); const p = await api("pedidos-compra", "POST", {}, { ...(ordemServicoId ? { ordemServicoId } : { motivo: "x" }), fornecedorId, itens: [{ produtoId, descricao: produtoId, quantidade, unidade: "un", valorEstimado: valor }] }); expect(p.s).toBeLessThan(300);
    const i = await prisma.pedidoCompraItem.findFirst({ where: { pedidoId: p.j.id } });
    const r = await api("pedidos-compra/[id]/recebimentos", "POST", { id: p.j.id }, { itens: [{ pedidoItemId: i.id, quantidade, valorUnitario: valor }], data: hojeIso, categoriaId: "cat", parcelas: 1, primeiroVencimento: "2027-02-01" }); expect(r.s).toBeLessThan(300);
    return p.j;
  };
  const vincularNota = async (pedidoId: string, produtoId: string, q: number, v: number, emitente?: string) => {
    const x = await nf([{ cod: produtoId, desc: produtoId, un: "UN", q, v }], emitente), n = (await N.importarNota({ empresaId: "e1", usuarioId: "uA", xml: x.xml })).nota;
    const it = await prisma.notaCompraItem.findFirst({ where: { notaId: n.id } }); esc();
    const s = await api("compras/notas/[id]/sugestoes", "POST", { id: n.id }, { itens: [{ itemId: it.id, produtoId }] });
    expect(s.j.recebidas.map((c: any) => [c.pedidoId, c.completa])).toEqual([[pedidoId, true]]);
    expect((await api("compras/notas/[id]/vinculos", "POST", { id: n.id }, { pedidoId })).s).toBe(201);
    return n.id as string;
  };

  beforeAll(async () => {
    const url = `${URL_PG}?schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef"; (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma")); N = await import("@/lib/compras/notas"); M = await import("@/lib/financeiro/margem-server"); dv = (await import("@/lib/compras/nfe")).dvChave;
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "12345678000190", email: "a@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", orcamentoCobrancaMateriais: "A_PARTE", controlarEstoqueVeiculo: true } });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana", email: "a@x.test", senha: "x", role: "ADMIN" }, { id: "uT", empresaId: "e1", nome: "João", email: "j@x.test", senha: "x", role: "TECNICO" }] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João", cpf: "1", telefone: "1", email: "j@x.test" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hotel", cpfCnpj: "11222333000181" } });
    await prisma.categoriaFinanceira.create({ data: { id: "cat", empresaId: "e1", nome: "Materiais", tipo: "DESPESA" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "REFRIGAS LTDA", documento: "33444555000162" } });
  }, 180_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });
  const custo = async (osId: string) => (await M.fontesDaMargem("e1", PERIODO)).lancamentos.filter((l) => l.os === osId && l.tipo === "material").reduce((s, l) => s + l.valor, 0);
  const cobrado = async (osId: string) => (await prisma.osItemOrcamento.findMany({ where: { ordemServicoId: osId }, orderBy: { ordem: "asc" } })).map((i: any) => [Number(i.quantidade), Number(i.valorTotal)]);
  const saldo = async (id: string) => Number((await prisma.produto.findUnique({ where: { id } })).saldo);

  // Com o controle do veículo, a peça sai dele; sem, sai do estoque principal. A conta é a mesma
  const veiculo = (ligado: boolean) => prisma.configuracao.update({ where: { empresaId: "e1" }, data: { controlarEstoqueVeiculo: ligado } });
  for (const doVeiculo of [true, false]) for (const controla of [true, false]) it(`comprada para a OS, usada no app e com a NF depois: um custo e uma cobrança (${controla ? "controla" : "não controla"} estoque, veículo ${doVeiculo ? "ligado" : "desligado"})`, async () => {
    const p = `peca-${controla}-${doVeiculo}`; await veiculo(doVeiculo); await prod(p, { controlaEstoque: controla });
    const o = await os("peca"); await itemOs(o.id, p, 2);
    const c = await comprar(o.id, p, 2, 30);
    // No estoque, conta quando é usada; fora dele, pela compra
    expect(await custo(o.id)).toBe(controla ? 0 : 60);
    await usar(o.a, p, 2);
    expect([await custo(o.id), await cobrado(o.id), await saldo(p)]).toEqual([60, [[2, 120]], 0]);
    await vincularNota(c.id, p, 2, 30);
    expect([await custo(o.id), await cobrado(o.id), await saldo(p)]).toEqual([60, [[2, 120]], 0]);
    expect(Number((await prisma.contaPagar.aggregate({ where: { status: { not: "CANCELADO" }, OR: [{ recebimentoCompra: { pedidoId: c.id } }, { notaCompra: { itens: { some: { codigoFornecedor: p } } } }] }, _sum: { valorTotal: true } }))._sum.valorTotal)).toBe(60);
    // O escritório informa o consumo da mesma peça depois: o que o app já baixou não sai nem custa de novo
    if (!doVeiculo && controla) {
      esc(); const m = await prisma.osMaterial.findFirst({ where: { ordemServicoId: o.id, produtoId: p } });
      await api("ordens/[id]/consumo", "POST", { id: o.id }, { materiais: [{ id: m.id, quantidade: 2 }] });
      expect([await custo(o.id), await cobrado(o.id), await saldo(p)]).toEqual([60, [[2, 120]], 0]);
    }
  });

  it("peça do estoque, compra direta e a OS reaberta que termina como Não concluída: cada custo uma vez, na Margem e na obra", async () => {
    await veiculo(false); await prod("ventilador"); await prod("solda", { controlaEstoque: false });
    await prisma.tecnico.update({ where: { id: "t1" }, data: { salario: 4400 } });
    await prisma.colaboradorFolha.create({ data: { empresaId: "e1", colaboradorId: "t1", regime: "PJ", horasMes: 220 } }); // 20,00 por hora
    const o = await os("obra");
    await prisma.projeto.create({ data: { id: "p1", empresaId: "e1", numero: "OBR-1", titulo: "Obra", clienteId: "c1" } });
    await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: "p1", ordemServicoId: o.id, origem: "VINCULADA" } });
    await comprar(o.id, "ventilador", 1, 100); await comprar(o.id, "solda", 1, 45); await usar(o.a, "ventilador", 1);
    const contas = async () => {
      const l = (await M.fontesDaMargem("e1", PERIODO)).lancamentos.filter((x) => x.os === o.id), de = (t: string) => l.filter((x) => x.tipo === t).reduce((s, x) => s + x.valor, 0);
      const obra: any = (await (await import("@/lib/projetos/custo-real-server")).custoRealDasObras("e1", ["p1"], true)).get("p1");
      return { material: de("material"), maoDeObra: de("maoDeObra"), obra: obra.total };
    };
    expect(await contas()).toEqual({ material: 145, maoDeObra: 0, obra: 145 });
    const { congelarAoConcluir } = await import("@/lib/projetos/apontamentos-server"), { naoConcluirAtividade } = await import("@/lib/pausas/servidor");
    const hora = (h: number) => new Date(Date.now() - 48 * 3_600_000 + h * 3_600_000), [as0, as3, as5, as6] = [0, 3, 5, 6].map(hora);
    await prisma.ordemServico.update({ where: { id: o.id }, data: { status: "CONCLUIDA", dataConclusao: as3 } });
    await prisma.atividadeOs.update({ where: { id: o.a }, data: { status: "CONCLUIDA", dataAgendada: as0, iniciadaEm: as0, concluidaEm: as3 } });
    await congelarAoConcluir("e1", o.a, "uA");
    expect(await contas()).toEqual({ material: 145, maoDeObra: 60, obra: 205 });
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(as3); esc();
      expect((await api("ordens/[id]/reabrir", "POST", { id: o.id }, { motivo: "Voltou a pingar" })).s).toBe(200);
      await prisma.atividadePausa.updateMany({ where: { atividadeId: o.a, fim: null }, data: { fim: as5 } });
      vi.setSystemTime(as6);
      await prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId: o.a, motivo: "Falta de peça", impedimento: true, inicio: as6, clientId: "imp-soma" } });
      const atividade = await prisma.atividadeOs.findUnique({ where: { id: o.a }, include: { ordemServico: true } });
      expect((await naoConcluirAtividade({ empresaId: "e1", usuarioId: "uA", atividade } as never, { pausaClientId: "imp-soma" })).ok).toBe(true);
    } finally { vi.useRealTimers(); }
    // 3 h da primeira vez e 1 h da volta; a peça e a compra não contam de novo
    expect(await contas()).toEqual({ material: 145, maoDeObra: 80, obra: 225 });
  });

  it("usada além do previsto, com o veículo desligado: o excedente é um item só, e estoque, custo e cobrança batem", async () => {
    await veiculo(false); await prod("capacitor"); await comprar(null, "capacitor", 10, 25);
    const o = await os("troca"); await itemOs(o.id, "capacitor", 1);
    await usar(o.a, "capacitor", 3);
    expect([await saldo("capacitor"), await custo(o.id)]).toEqual([7, 75]);
    expect((await cobrado(o.id)).reduce(([q, v]: number[], [a, b]: number[]) => [q + a, v + b], [0, 0])).toEqual([3, 180]);
    const u = await prisma.atividadeMaterial.findFirst({ where: { ordemServicoId: o.id } }), { corrigirMaterialEscritorio, estornarMaterialEscritorio } = await import("@/lib/execucao/materiais-campo");
    expect((await corrigirMaterialEscritorio("e1", o.id, u.id, "uA", 2)).ok).toBe(true);
    expect([await saldo("capacitor"), await custo(o.id), (await cobrado(o.id)).reduce((t: number, [, v]: number[]) => t + v, 0)]).toEqual([8, 50, 120]);
    expect((await estornarMaterialEscritorio("e1", o.id, u.id, "uA")).ok).toBe(true);
    // Sem o uso, fica só o que já estava previsto na OS
    expect([await saldo("capacitor"), await custo(o.id), await cobrado(o.id)]).toEqual([10, 0, [[1, 60]]]);
  });

  it("fornecedor cadastrado sem CNPJ: a NF tardia ganha o cadastro dele e acha a compra já recebida", async () => {
    await prisma.fornecedor.create({ data: { id: "semdoc", empresaId: "e1", nome: "Energia do Centro" } }); await prod("rele");
    const c = await comprar(null, "rele", 2, 45, "semdoc");
    // A NF traz um CNPJ que ninguém cadastrou
    CNPJ = "11444777000161";
    const nota = await vincularNota(c.id, "rele", 2, 45, "ENERGIA DO CENTRO");
    CNPJ = "33444555000162";
    expect((await prisma.notaCompra.findUnique({ where: { id: nota } })).fornecedorId).toBe("semdoc");
    expect(await prisma.fornecedor.count({ where: { empresaId: "e1", nome: { equals: "energia do centro", mode: "insensitive" } } })).toBe(1);
    expect(await saldo("rele")).toBe(2);
  });

  it("comprada em rolo, usada no app em metro: o histórico do equipamento e a garantia dizem a peça uma vez, e o estorno a tira dos dois", async () => {
    await veiculo(false); await prod("tubo", { unidade: "m", garantiaFabricanteMeses: 12 }); await prod("compressor", { garantiaFabricanteMeses: 12 });
    esc(); const p = await api("pedidos-compra", "POST", {}, { motivo: "x", fornecedorId: "f1", itens: [{ produtoId: "tubo", descricao: "tubo", quantidade: 2, unidade: "rolo", fatorConversao: 15, valorEstimado: 150 }] }); expect(p.s).toBeLessThan(300);
    const i = await prisma.pedidoCompraItem.findFirst({ where: { pedidoId: p.j.id } });
    expect((await api("pedidos-compra/[id]/recebimentos", "POST", { id: p.j.id }, { itens: [{ pedidoItemId: i.id, quantidade: 30, valorUnitario: 10 }], data: hojeIso, categoriaId: "cat", parcelas: 1, primeiroVencimento: "2027-02-01" })).s).toBeLessThan(300);
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Gélida", modelo: "G1", nome: "Split" } });
    const o = await os("troca"); await itemOs(o.id, "compressor", 1); await comprar(o.id, "compressor", 1, 900);
    await prisma.atividadeEquipamento.create({ data: { atividadeId: o.a, equipamentoId: "eq1", feito: true } });
    await usar(o.a, "compressor", 1); await usar(o.a, "tubo", 3); await usar(o.a, "tubo", 1.5);
    expect([await saldo("tubo"), await saldo("compressor"), await custo(o.id)]).toEqual([25.5, 0, 945]);
    const { carregarHistoricoEquipamento } = await import("@/lib/equipamento-historico"), { servicoAnterior } = await import("@/lib/garantia/servidor");
    const historico = async () => (await carregarHistoricoEquipamento("e1", "eq1")).find((e) => e.os.numero === o.id.slice(2))!.materiais!.map((m) => `${m.quantidade} ${m.unidade} ${m.descricao}`).sort();
    expect(await historico()).toEqual(["1 un compressor", "4.5 m tubo"]);
    // Uma preventiva concluída depois não apaga a garantia da peça
    await prisma.ordemServico.update({ where: { id: o.id }, data: { status: "CONCLUIDA", dataConclusao: new Date(Date.now() - 40 * 86_400_000), unidadeId: "un1", equipamentoId: "eq1" } });
    const depois = await os("preventiva"); await prisma.ordemServico.update({ where: { id: depois.id }, data: { status: "CONCLUIDA", dataConclusao: new Date(Date.now() - 86_400_000), unidadeId: "un1", equipamentoId: "eq1" } });
    const garantia = async () => (await servicoAnterior("e1", { equipamentoIds: ["eq1"], unidadeId: "un1", clienteId: "c1" }))!.pecas.map((x) => [x.nome, x.osId]).sort();
    expect(await garantia()).toEqual([["compressor", o.id], ["tubo", o.id]]);
    const { estornarMaterialEscritorio } = await import("@/lib/execucao/materiais-campo");
    await prisma.ordemServico.update({ where: { id: o.id }, data: { status: "EM_ANDAMENTO" } });
    const usado = await prisma.atividadeMaterial.findFirst({ where: { ordemServicoId: o.id, produtoId: "compressor" } });
    expect((await estornarMaterialEscritorio("e1", o.id, usado.id, "uA")).ok).toBe(true);
    await prisma.ordemServico.update({ where: { id: o.id }, data: { status: "CONCLUIDA" } });
    expect([await historico(), await garantia()]).toEqual([["4.5 m tubo"], [["tubo", o.id]]]);
  });

  it("Serviço já feito: o material confirmado vira um item, uma baixa e um custo, e o reenvio não repete", async () => {
    await veiculo(false); await prod("correia"); await comprar(null, "correia", 5, 20);
    const inicio = new Date(Date.now() - 26 * 3_600_000), fim = new Date(inicio.getTime() + 3_600_000);
    tec(); const r = await api("tecnico/ordens", "POST", {}, { clienteId: "c1", descricao: "Troca da correia", feitoEm: inicio.toISOString(), registroDepois: { chave: randomUUID(), terminoEm: fim.toISOString() } });
    expect(r.s).toBe(201);
    const op = { id: randomUUID(), tipo: "material", atividadeId: r.j.atividadeId, em: new Date().toISOString(), dados: { clientId: randomUUID(), produtoId: "correia", quantidade: 1 } };
    for (const s of [201, 200]) expect((await api("tecnico/sync", "POST", {}, { operacoes: [{ ...op, id: randomUUID() }] })).j.resultados[0].status).toBe(s);
    expect([await custo(r.j.id), await cobrado(r.j.id), await saldo("correia")]).toEqual([20, [[1, 60]], 4]);
  });
});
