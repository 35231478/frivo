/**
 * Quanto custa cada empresa (Fase 8), em PostgreSQL real:
 *  - a medição do mês por empresa: Frivo IA × leitura de documento (pelo começo da pergunta), leitura de foto e e-mail do
 *    Frivo (uso_servicos_frivo), armazenamento somado nas tabelas de arquivo (inclusive as que chegam à empresa pela OS
 *    e pelo colaborador), notas em produção (homologação não conta), e-mails da empresa;
 *  - nada de outro mês nem de outra empresa entra;
 *  - o painel: receita = mensalidade de quem paga, base do aviso no teste = valor do plano, aviso pela parte escolhida;
 *  - preço editável com fonte; só o dono do Frivo abre as rotas;
 *  - sem o SQL da Fase 8: o painel abre com o aviso, salvar avisa e gravar o uso não derruba ninguém; uma tabela de
 *    arquivo que ainda não existe fica fora da soma do armazenamento, sem derrubar o painel.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_custos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (role: string, empresaId = "eA") => { sessao.atual = { user: { id: "u1", name: "Dono Ficticio", email: "dono@ficticio.test", empresaId, role, permissoes: {} } }; };

const DEZ = (dia: number, hora = 12) => new Date(Date.UTC(2026, 11, dia, hora));
const MB = 1024 * 1024;

describe.skipIf(!URL_PG)("quanto custa cada empresa (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/custos/servidor");
  let reg: typeof import("@/lib/custos/registrar");
  let rota: typeof import("@/app/api/admin/assinaturas/custos/route");
  let rotaPreco: typeof import("@/app/api/admin/assinaturas/custos/precos/[item]/route");
  let rotaConfig: typeof import("@/app/api/admin/assinaturas/custos/config/route");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/custos/servidor");
    reg = await import("@/lib/custos/registrar");
    rota = await import("@/app/api/admin/assinaturas/custos/route");
    rotaPreco = await import("@/app/api/admin/assinaturas/custos/precos/[item]/route");
    rotaConfig = await import("@/app/api/admin/assinaturas/custos/config/route");

    await prisma.planoFrivo.createMany({ data: [
      { id: "pE", ordem: 1, nome: "Essencial", valorCentavos: 39700 },
      { id: "pC", ordem: 2, nome: "Completo", valorCentavos: 69700, diasTeste: 30, frivoIa: true, licitacoes: true },
    ] });
    await prisma.empresa.createMany({ data: [
      { id: "eA", nome: "Clima Norte (fictícia)", cnpj: "12.345.678/0001-90", email: "a@a.exemplo" },
      { id: "eB", nome: "Frio Sul (fictícia)", cnpj: "98.765.432/0001-10", email: "b@b.exemplo" },
      { id: "eC", nome: "Casa (fictícia)", cnpj: "11.222.333/0001-44", email: "c@c.exemplo" },
      { id: "eD", nome: "Parada (fictícia)", cnpj: "22.333.444/0001-55", email: "d@d.exemplo", ativo: false },
    ] });
    await prisma.assinaturaFrivo.createMany({ data: [
      { empresaId: "eA", planoId: "pC", situacao: "ATIVA", valorCentavos: 69700, formaPagamento: "PIX", asaasAssinaturaId: "sim_a", primeiroPagamentoEm: DEZ(1) },
      { empresaId: "eB", planoId: "pC", situacao: "TESTE", valorCentavos: 69700, testeAte: new Date("2027-01-20T03:00:00Z") },
      { empresaId: "eC", situacao: "ISENTA" },
    ] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "eA", nome: "Ana", email: "ana@a.exemplo", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "eA", nome: "Cliente fictício", cpfCnpj: "00.000.000/0001-00" } });
    await prisma.cliente.create({ data: { id: "c2", empresaId: "eB", nome: "Cliente fictício B", cpfCnpj: "00.000.000/0002-00" } });

    // Frivo IA (chat) e "Ler documento" da despesa, em dezembro; um de novembro e um da outra empresa
    const ia = (empresaId: string, pergunta: string, criadoEm: Date, t: number) => ({
      empresaId, usuarioId: "u1", modelo: "claude-opus-5-5", pergunta, ferramentas: [], tokensEntrada: t, tokensSaida: t / 10, tokensCacheLeitura: 0, tokensCacheEscrita: 0, custoUsd: 0, sucesso: true, duracaoMs: 10, criadoEm,
    });
    await prisma.iaUso.createMany({ data: [
      ia("eA", "quem ta me devendo?", DEZ(3), 1_000_000),
      ia("eA", "[os] resumo IA — OS-1", DEZ(4), 1_000_000),
      ia("eA", "[contas a pagar] ler documento — foto", DEZ(5), 500_000),
      // A leitura do edital (Licitações): item próprio, fora da Frivo IA
      { ...ia("eA", "Leitura do edital PE 12/2026", DEZ(8), 200_000), origem: "licitacao-edital" },
      ia("eA", "pergunta de novembro", new Date("2026-11-30T12:00:00Z"), 9_000_000),
      // 1/12 às 01:00 UTC ainda é 30/11 em Brasília
      ia("eA", "virada do mês", new Date("2026-12-01T01:00:00Z"), 9_000_000),
      ia("eB", "pergunta da B", DEZ(6), 2_000_000),
    ] });
    await prisma.usoServicoFrivo.createMany({ data: [
      { empresaId: "eA", item: "leitura-foto", tokensEntrada: 500_000, tokensSaida: 50_000, criadoEm: DEZ(7) },
      { empresaId: "eA", item: "email-frivo", criadoEm: DEZ(8) },
      { empresaId: "eB", item: "email-frivo", criadoEm: DEZ(8) },
      { empresaId: "eB", item: "email-frivo", criadoEm: DEZ(9) },
    ] });

    // Arquivos: anexo do cliente, anexo da OS (empresa pela OS), documento do colaborador (empresa pelo colaborador)
    await prisma.anexoCliente.create({ data: { empresaId: "eA", clienteId: "c1", nome: "contrato.pdf", tipo: "application/pdf", tamanho: 300 * MB, conteudo: "", criadoEm: DEZ(2) } });
    await prisma.anexoCliente.create({ data: { empresaId: "eA", clienteId: "c1", nome: "depois.pdf", tipo: "application/pdf", tamanho: 999 * MB, conteudo: "", criadoEm: new Date("2027-01-02T12:00:00Z") } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "eA", numero: "OS-1", clienteId: "c1", criadoPorId: "u1", descricao: "Limpeza" } });
    await prisma.osAnexo.create({ data: { ordemServicoId: "os1", nome: "foto.jpg", tipo: "image/jpeg", tamanho: 212 * MB, conteudo: "", criadoEm: DEZ(3) } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "eA", nome: "Técnico fictício", cpf: "000.000.000-00", telefone: "(00) 00000-0000" } });
    await prisma.colaboradorDocumento.create({ data: { colaboradorId: "t1", tipo: "ASO", nome: "aso.pdf", tamanho: 512 * MB, criadoEm: DEZ(3) } });

    // Notas: produção conta, homologação não; nota recebida em produção
    const nota = (ambiente: string) => ({ empresaId: "eA", clienteId: "c1", origem: "AVULSA", ambiente, grupo: "g", valorServicos: 100, discriminacao: "Serviço", tomadorCpfCnpj: "00000000000100", tomadorNome: "Cliente", criadoEm: DEZ(10) });
    await prisma.notaFiscal.createMany({ data: [nota("PRODUCAO"), nota("PRODUCAO"), nota("HOMOLOGACAO")] });
    await prisma.notaRecebida.create({ data: { empresaId: "eA", tipo: "NFE", chave: "1".repeat(44), ambiente: "PRODUCAO", emitenteCnpj: "00000000000300", emitenteNome: "Fornecedor", numero: "1", dataEmissao: DEZ(10), valor: 50, criadoEm: DEZ(10) } });
    await prisma.emailLog.createMany({ data: [
      { empresaId: "eA", para: "x@x.exemplo", assunto: "OS", enviadoEm: DEZ(11) },
      { empresaId: "eA", para: "x@x.exemplo", assunto: "OS", status: "ERRO", enviadoEm: DEZ(11) },
    ] });
  }, 120_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("mede o mês de Brasília por empresa, sem misturar mês nem empresa", async () => {
    const m = await srv.medirMes("2026-12");
    expect(m.faltaSql).toBe(false);
    expect(m.ia.get("eA")).toEqual({ usos: 2, tokens: { entrada: 2_000_000, saida: 200_000, cacheLeitura: 0, cacheEscrita: 0 } });
    // Leitura = "Ler documento" (ia_uso) + foto do cadastro (uso_servicos_frivo)
    expect(m.leitura.get("eA")).toEqual({ usos: 2, tokens: { entrada: 1_000_000, saida: 100_000, cacheLeitura: 0, cacheEscrita: 0 } });
    expect(m.ia.get("eB")?.usos).toBe(1);
    expect(m.edital.get("eA")).toEqual({ usos: 1, tokens: { entrada: 200_000, saida: 20_000, cacheLeitura: 0, cacheEscrita: 0 } });
    expect(m.edital.get("eB")).toBeUndefined();
    expect(m.emailFrivo.get("eA")).toBe(1);
    expect(m.emailFrivo.get("eB")).toBe(2);
    expect(m.emailEmpresa.get("eA")).toBe(1);
    expect(m.notas.get("eA")).toBe(2);
    expect(m.notasRecebidas.get("eA")).toBe(1);
    // 300 + 212 + 512 MB até o fim de dezembro (o anexo de janeiro fica de fora)
    expect(m.bytes.get("eA")).toBe(1024 * MB);
    expect(m.ativas).toBe(3);
  });

  it("a NF-e de produto também é nota; e os arquivos das telas novas entram no armazenamento, uma vez só", async () => {
    const MES = "2026-08", em = new Date("2026-08-10T12:00:00Z"), arq = { nome: "a.pdf", tipo: "application/pdf", conteudo: "", criadoEm: em };
    const nfe = (id: string, ambiente: string, numero: number) => ({
      id, empresaId: "eB", clienteId: "c2", origem: "RECEITA", ambiente, naturezaNome: "Venda", serie: 1, numero, destCpfCnpj: "00000000000200", destNome: "Cliente fictício B", destIndicadorIe: 9, destUf: "SP", criadoEm: em,
      valorProdutos: 10, valorTotal: 10,
    });
    await prisma.notaFiscalProduto.createMany({ data: [nfe("p1", "PRODUCAO", 1), nfe("p2", "PRODUCAO", 2), nfe("p3", "HOMOLOGACAO", 3)] });
    await prisma.unidade.create({ data: { id: "un-b", empresaId: "eB", clienteId: "c2", nome: "Loja" } });
    await prisma.unidadeAnexo.create({ data: { ...arq, empresaId: "eB", unidadeId: "un-b", tamanho: 10 * MB } });
    await prisma.manualEquipamento.create({ data: { empresaId: "eB", marca: "Fictícia", tipo: "SERVICO", nome: "Manual", arquivoNome: "m.pdf", arquivoTipo: "application/pdf", arquivoTamanho: 20 * MB, criadoEm: em } });
    // O documento importado que virou anexo da conta: o mesmo arquivo nas duas tabelas; a segunda linha dele não repete
    await prisma.contaPagar.create({ data: { id: "cp-b", empresaId: "eB", numero: "1", fornecedor: "Loja fictícia", descricao: "Peças", valorTotal: 1, saldoRestante: 1, dataVencimento: em } });
    await prisma.documentoImportado.create({ data: { ...arq, id: "d1", empresaId: "eB", tamanho: 40 * MB, sha256: "x1", chaveArquivo: "eB/mesmo" } });
    await prisma.documentoImportado.create({ data: { ...arq, id: "d2", empresaId: "eB", tamanho: 40 * MB, sha256: "x1#2", documentoOrigemId: "d1", parte: 2 } });
    await prisma.contaPagarAnexo.create({ data: { ...arq, empresaId: "eB", contaPagarId: "cp-b", tamanho: 40 * MB, chaveArquivo: "eB/mesmo" } });
    // O anexo excluído ainda ocupa espaço
    await prisma.anexoExcluido.create({ data: { id: "x1", empresaId: "eB", origem: "conta_pagar", donoId: "cp-b", nome: "b.pdf", tipo: "application/pdf", tamanho: 5 * MB, dados: {}, excluidoEm: em } });
    const m = await srv.medirMes(MES);
    expect(m.notas.get("eB")).toBe(2);
    expect(m.bytes.get("eB")).toBe(75 * MB);
  });

  it("o painel: custo da IA em dólar sem cotação, receita de quem paga, aviso pela parte escolhida", async () => {
    let p = await srv.painelCustos("2026-12", DEZ(20));
    const a = p.linhas.find((l) => l.empresaId === "eA")!;
    const b = p.linhas.find((l) => l.empresaId === "eB")!;
    const c = p.linhas.find((l) => l.empresaId === "eC")!;
    // IA da A: 2M entrada × 4 + 0,2M saída × 20 = 8 + 4 = 12 dólares; leitura: 4 + 2 = 6
    expect(a.itens.find((i) => i.item === "ia")).toMatchObject({ quantidade: 2, dolares: 12, falta: "cotacao" });
    expect(a.itens.find((i) => i.item === "leitura")).toMatchObject({ quantidade: 2, dolares: 6, falta: "cotacao" });
    // Edital: 0,2M entrada × 4 + 0,02M saída × 20 = 0,8 + 0,4 = 1,2 dólar
    expect(a.itens.find((i) => i.item === "edital")).toMatchObject({ quantidade: 1, dolares: 1.2, falta: "cotacao" });
    expect(a.itens.find((i) => i.item === "armazenamento")).toMatchObject({ quantidade: 1, falta: "preco" });
    expect(a.itens.find((i) => i.item === "whatsapp")).toMatchObject({ fora: "empresa" });
    expect(a.custo).toMatchObject({ totalReais: 0, parcial: true, totalDolares: 19.2 });
    expect(a).toMatchObject({ receita: 697, mensalidade: 697 });
    expect(b).toMatchObject({ receita: 0, mensalidade: 697 });
    expect(c).toMatchObject({ receita: 0, mensalidade: null });
    expect(p.totais).toMatchObject({ receita: 697, avisos: 0, precosADefinir: 5 });
    expect(p.faltaSql).toBe(false);

    // O dono define a cotação, o aviso (2%) e o preço da nota (com fonte)
    expect((await srv.salvarConfig({ cotacaoDolar: "5,50", limitePct: "2" }, "Dono")).ok).toBe(true);
    expect(await srv.salvarPreco("nota-enviada", { valor: "0,50", moeda: "BRL", fonte: "" }, "Dono")).toMatchObject({ ok: false, erros: { fonte: expect.any(String) } });
    expect((await srv.salvarPreco("nota-enviada", { valor: "0,50", moeda: "BRL", fonte: "Contrato fictício, dez/2026" }, "Dono")).ok).toBe(true);
    p = await srv.painelCustos("2026-12", DEZ(20));
    const a2 = p.linhas.find((l) => l.empresaId === "eA")!;
    // 19,2 dólares (IA 12 + leitura 6 + edital 1,2) × 5,50 = 105,60 + 2 notas × 0,50 = 106,60 (armazenamento, e-mail do Frivo, nota recebida e banco a definir)
    expect(a2.custo).toMatchObject({ totalReais: 106.6, parcial: true });
    expect(a2.margem).toMatchObject({ margem: 590.4, aviso: true });
    // No teste (B): 2M × 4 + 0,2M × 20 = 12 dólares = 66 reais, acima de 2% de 697 = 13,94
    expect(p.linhas.find((l) => l.empresaId === "eB")!.margem).toMatchObject({ receita: 0, custo: 66, margem: -66, aviso: true });
    // Isenta não tem base: não avisa
    expect(p.linhas.find((l) => l.empresaId === "eC")!.margem.aviso).toBe(false);
    // Quem passa do aviso vem primeiro
    expect(p.linhas.slice(0, 2).map((l) => l.empresaId).sort()).toEqual(["eA", "eB"]);
    expect(p.precos.find((x) => x.chave === "nota-enviada")).toMatchObject({ valor: 0.5, moeda: "BRL", fonte: "Contrato fictício, dez/2026", dePartida: false });
    expect(p.precos.find((x) => x.chave === "ia-entrada")).toMatchObject({ valor: 4, dePartida: true });
  });

  it("só o dono do Frivo abre as rotas de custos", async () => {
    como("ADMIN");
    expect((await rota.GET(new NextRequest("http://x/api/admin/assinaturas/custos"))).status).toBe(403);
    expect((await rotaConfig.PUT(new NextRequest("http://x", { method: "PUT", body: JSON.stringify({ limitePct: "50" }) }))).status).toBe(403);
    expect((await rotaPreco.PUT(new NextRequest("http://x", { method: "PUT", body: "{}" }), { params: Promise.resolve({ item: "nota-enviada" }) })).status).toBe(403);
    sessao.atual = null;
    expect((await rota.GET(new NextRequest("http://x/api/admin/assinaturas/custos"))).status).toBe(401);

    como("SUPER_ADMIN");
    const r = await rota.GET(new NextRequest("http://x/api/admin/assinaturas/custos?mes=2026-12"));
    expect(r.status).toBe(200);
    expect((await r.json()).mes).toBe("2026-12");
    const inexistente = await rotaPreco.PUT(new NextRequest("http://x", { method: "PUT", body: JSON.stringify({ valor: "", moeda: "BRL" }) }), { params: Promise.resolve({ item: "nao-existe" }) });
    expect(inexistente.status).toBe(404);
    const invalido = await rotaPreco.PUT(new NextRequest("http://x", { method: "PUT", body: JSON.stringify({ valor: "abc", moeda: "BRL" }) }), { params: Promise.resolve({ item: "nota-enviada" }) });
    expect(invalido.status).toBe(400);
    expect((await invalido.json()).erros.valor).toBeTruthy();
  });

  it("gravar o uso de serviço não derruba quem usou", async () => {
    await reg.registrarUsoServico({ empresaId: "eB", item: "leitura-foto", tokens: { entrada: 10, saida: 1, cacheLeitura: 0, cacheEscrita: 0 } });
    expect(await prisma.usoServicoFrivo.count({ where: { empresaId: "eB", item: "leitura-foto" } })).toBe(1);
  });

  it("sem o SQL da Fase 8: o painel abre com o aviso e salvar avisa", async () => {
    await prisma.$executeRawUnsafe(`DROP TABLE "${SCHEMA}"."uso_servicos_frivo"`);
    await prisma.$executeRawUnsafe(`DROP TABLE "${SCHEMA}"."custos_frivo_precos"`);
    await prisma.$executeRawUnsafe(`DROP TABLE "${SCHEMA}"."custos_frivo_config"`);
    // Uma tabela de arquivo cujo SQL ainda não foi aplicado não derruba a soma do armazenamento
    await prisma.$executeRawUnsafe(`DROP TABLE "${SCHEMA}"."orcamento_ia_documentos" CASCADE`);
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(reg.registrarUsoServico({ empresaId: "eA", item: "email-frivo" })).resolves.toBeUndefined();
    erro.mockRestore();
    const p = await srv.painelCustos("2026-12", DEZ(20));
    expect(p.faltaSql).toBe(true);
    expect(p.linhas.find((l) => l.empresaId === "eA")!.itens.find((i) => i.item === "armazenamento")).toMatchObject({ quantidade: 1 });
    expect(p.linhas.find((l) => l.empresaId === "eA")!.itens.find((i) => i.item === "ia")).toMatchObject({ quantidade: 2, dolares: 12 });
    expect(p.precos.find((x) => x.chave === "nota-enviada")).toMatchObject({ valor: null, dePartida: true });
    await expect(srv.salvarPreco("nota-enviada", { valor: "", moeda: "BRL" }, null)).rejects.toMatchObject({ status: 503 });
  });
});
