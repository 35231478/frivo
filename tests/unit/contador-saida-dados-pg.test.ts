/**
 * O contador e a saída dos dados, em PostgreSQL real, pelas rotas de verdade (o PlugNotas simulado; nada sai daqui):
 *
 *  FECHAMENTO DO MÊS
 *  - o ZIP do mês ganha as contas pagas e recebidas (pela baixa), o extrato de cada conta financeira (com o saldo
 *    anterior e o final; a inativa sem movimento fica de fora) e os comprovantes (o do pagamento e os anexos das contas
 *    baixadas no mês); nada de outro mês nem da outra empresa;
 *  - a conferência: despesa paga sem comprovante, conta baixada sem categoria, NFS-e rejeitada, nota recebida sem XML,
 *    movimento sem conciliar (só na conta que já concilia) e conta sem a data do saldo inicial; o LEIA-ME repete;
 *  - o próprio contador (somente leitura) baixa e confere; quem não vê o fiscal, não.
 *
 *  EXPORTAÇÃO EM SEGUNDO PLANO
 *  - pedir responde 202 e a geração roda depois (o `after` da rota); uma por vez; pronta, o ZIP sai em partes na ordem,
 *    com as fotos das OS e dos equipamentos, e nada da outra empresa;
 *  - o download registra quem baixou (IP e navegador); vencido, 410 e as partes apagadas (no banco e no armazenamento);
 *  - só o administrador da empresa dona: outro administrador, 404; operador, 403.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { inflateRawSync } from "node:zlib";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_saida_dados_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const fila = vi.hoisted(() => ({ depois: [] as (() => Promise<unknown>)[] }));
vi.mock("next/server", async (orig) => ({
  ...(await orig<typeof import("next/server")>()),
  after: (f: () => Promise<unknown>) => { fila.depois.push(f); },
}));
// Partes pequenas: o ZIP de teste sai em várias, e o download tem de juntar na ordem
vi.mock("@/lib/exportacao/segundo-plano-regras", async (orig) => ({ ...(await orig<object>()), TAMANHO_PARTE: 4096 }));
vi.mock("@/lib/nfse/plugnotas", async (orig) => ({
  ...(await orig<typeof import("@/lib/nfse/plugnotas")>()),
  baixarNfse: vi.fn(async (_a: string, tipo: string, id: string) => ({ bytes: new TextEncoder().encode(`${tipo} de ${id}`), contentType: "application/octet-stream" })),
}));
vi.setConfig({ testTimeout: 120_000, hookTimeout: 180_000 });

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const PDF = Buffer.from("%PDF-1.4\n% comprovante ficticio\n").toString("base64");
const dia = (d: string) => new Date(`${d}T12:00:00Z`);
const como = (id: string, empresaId: string, permissoes: unknown, role = "OPERADOR", name = "Marina Duarte") => {
  sessao.atual = { user: { id, name, email: `${id}@ficticio.test`, empresaId, role, permissoes } };
};

/** Lê um ZIP com ou sem descritor de dados (o do streaming tem): pelo diretório central */
function lerZip(bytes: Uint8Array): Record<string, Buffer> {
  const b = Buffer.from(bytes);
  let fim = b.length - 22;
  while (fim >= 0 && b.readUInt32LE(fim) !== 0x06054b50) fim--;
  const total = b.readUInt16LE(fim + 10);
  let p = b.readUInt32LE(fim + 16);
  const saida: Record<string, Buffer> = {};
  for (let i = 0; i < total; i++) {
    const metodo = b.readUInt16LE(p + 10), comprimido = b.readUInt32LE(p + 20);
    const nomeTam = b.readUInt16LE(p + 28), extraTam = b.readUInt16LE(p + 30), comTam = b.readUInt16LE(p + 32);
    const local = b.readUInt32LE(p + 42);
    const nome = b.subarray(p + 46, p + 46 + nomeTam).toString("utf8");
    const lNome = b.readUInt16LE(local + 26), lExtra = b.readUInt16LE(local + 28);
    const dados = b.subarray(local + 30 + lNome + lExtra, local + 30 + lNome + lExtra + comprimido);
    saida[nome] = metodo === 8 ? inflateRawSync(dados) : Buffer.from(dados);
    p += 46 + nomeTam + extraTam + comTam;
  }
  return saida;
}

describe.skipIf(!URL_PG)("contador e saída dos dados (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Ltda (fictícia)", nomeFantasia: "Clima Total", cnpj: "12.345.678/0001-90", email: "c@climatotal.exemplo" },
      { id: "e2", nome: "Gelo Norte Ltda (fictícia)", cnpj: "98.765.432/0001-10", email: "g@gelonorte.exemplo" },
    ] });
    await prisma.perfilAcesso.create({ data: { id: "pCont1", empresaId: "e1", nome: "Contador", tipo: "CONTADOR", cor: "#8B5CF6", permissoes: PRESETS.CONTADOR } });
    await prisma.usuario.createMany({ data: [
      { id: "uAdm", empresaId: "e1", nome: "Marina", email: "marina@climatotal.exemplo", senha: "x", role: "ADMIN" },
      { id: "uOp", empresaId: "e1", nome: "Operador", email: "op@climatotal.exemplo", senha: "x", role: "OPERADOR" },
      { id: "uCont", empresaId: "e1", nome: "Renata Lima", email: "renata@contabil.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pCont1" },
      { id: "uAdm2", empresaId: "e2", nome: "Otávio", email: "otavio@gelonorte.exemplo", senha: "x", role: "ADMIN" },
      { id: "uTec", empresaId: "e1", nome: "Técnico", email: "tec@climatotal.exemplo", senha: "x", role: "OPERADOR" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Padaria Pão Quente (fictícia)", cpfCnpj: "1" },
      { id: "c2", empresaId: "e2", nome: "Cliente Segredo Norte", cpfCnpj: "2" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "catR", empresaId: "e1", nome: "Manutenção", tipo: "RECEITA" },
      { id: "catD", empresaId: "e1", nome: "Peças", tipo: "DESPESA" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cb1", empresaId: "e1", nome: "Inter PJ", saldoInicial: 1000, saldoInicialEm: dia("2026-10-01") },
      { id: "cb2", empresaId: "e1", nome: "Caixa da loja" }, // sem a data do saldo inicial
      { id: "cbVelha", empresaId: "e1", nome: "Conta antiga", ativo: false, saldoInicialEm: dia("2026-01-01") },
      { id: "cbNova", empresaId: "e1", nome: "Conta nova", saldoInicial: 300, saldoInicialEm: dia("2026-11-15") }, // começou no meio do mês
      { id: "cbE2", empresaId: "e2", nome: "Banco Norte", saldoInicialEm: dia("2026-01-01") },
    ] });
    // Inter PJ usa a conciliação: um extrato do banco importado
    await prisma.extratoImportacao.create({ data: { empresaId: "e1", contaBancariaId: "cb1", arquivoNome: "inter.ofx" } });

    // Despesas pagas em novembro: com comprovante, com anexo e sem nada (e sem categoria); uma paga em dezembro
    const cp = (id: string, extra: object = {}) => ({
      id, empresaId: "e1", numero: id, fornecedor: "Refrigeração Polar", descricao: `Compra ${id}`, valorTotal: 100, saldoRestante: 0,
      status: "PAGO_TOTAL", dataVencimento: dia("2026-11-10"), categoriaId: "catD", contaBancariaId: "cb1", ...extra,
    });
    await prisma.contaPagar.createMany({ data: [cp("CP-1"), cp("CP-2"), cp("CP-3", { categoriaId: null }), cp("CP-4"), { ...cp("CP-X"), id: "CP-X", empresaId: "e2", contaBancariaId: "cbE2", categoriaId: null }] });
    await prisma.pagamentoContaPagar.createMany({ data: [
      { contaPagarId: "CP-1", valor: 100, dataPagamento: dia("2026-11-05"), contaBancariaId: "cb1", comprovante: `data:application/pdf;base64,${PDF}` },
      { contaPagarId: "CP-2", valor: 100, dataPagamento: dia("2026-11-06"), contaBancariaId: "cb1" },
      { contaPagarId: "CP-3", valor: 100, dataPagamento: dia("2026-11-07"), contaBancariaId: "cb1" },
      { contaPagarId: "CP-4", valor: 100, dataPagamento: dia("2026-12-02"), contaBancariaId: "cb1", comprovante: `data:application/pdf;base64,${PDF}` },
      { contaPagarId: "CP-X", valor: 100, dataPagamento: dia("2026-11-05"), contaBancariaId: "cbE2", comprovante: `data:application/pdf;base64,${PDF}` },
    ] });
    await prisma.contaPagarAnexo.create({ data: { empresaId: "e1", contaPagarId: "CP-2", nome: "boleto.pdf", tipo: "application/pdf", tamanho: 30, conteudo: `data:application/pdf;base64,${PDF}` } });
    // Receita recebida em novembro, com anexo
    await prisma.contaReceber.create({ data: { id: "CR-1", empresaId: "e1", clienteId: "c1", numero: "CR-1", descricao: "Manutenção mensal", valor: 500, valorRecebido: 500, status: "RECEBIDO", dataVencimento: dia("2026-11-10"), dataRecebimento: dia("2026-11-10"), categoriaId: "catR", contaBancariaId: "cb1" } });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: "CR-1", valor: 500, data: dia("2026-11-10"), origem: "MANUAL", contaBancariaId: "cb1" } });
    await prisma.contaReceberAnexo.create({ data: { empresaId: "e1", contaReceberId: "CR-1", nome: "recibo.png", tipo: "image/png", tamanho: 70, conteudo: `data:image/png;base64,${PNG}` } });
    // NFS-e rejeitada e nota recebida sem XML, em novembro
    await prisma.notaFiscal.create({ data: { id: "nRej", empresaId: "e1", clienteId: "c1", numero: null, status: "REJEITADO", origem: "AVULSA", ambiente: "PRODUCAO", grupo: "g", discriminacao: "Serviço", valorServicos: 100, tomadorCpfCnpj: "1", tomadorNome: "Padaria", criadoEm: dia("2026-11-15") } });
    await prisma.notaRecebida.create({ data: { id: "rSemXml", empresaId: "e1", tipo: "NFE", numero: "9", chave: "9".repeat(44), emitenteCnpj: "1", emitenteNome: "Fornecedor", dataEmissao: dia("2026-11-12"), valor: 10, ambiente: "PRODUCAO" } });

    // Operação com fotos: OS, atividade, foto do atendimento, anexo de imagem e foto do equipamento; a outra empresa também
    await prisma.unidade.createMany({ data: [{ id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" }, { id: "un2", empresaId: "e2", clienteId: "c2", nome: "Sede" }] });
    const eq = (id: string, empresaId: string, unidadeId: string, patrimonio: string) => ({ id, empresaId, unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M", patrimonio, fotos: [`data:image/png;base64,${PNG}`] });
    await prisma.equipamento.createMany({ data: [eq("eq1", "e1", "un1", "PAT-001"), eq("eqN", "e2", "un2", "SEGREDO-NORTE")] });
    await prisma.ordemServico.createMany({ data: [
      { id: "os1", empresaId: "e1", numero: "OS-7", clienteId: "c1", unidadeId: "un1", criadoPorId: "uAdm", descricao: "Preventiva" },
      { id: "osN", empresaId: "e2", numero: "OS-NORTE", clienteId: "c2", unidadeId: "un2", criadoPorId: "uAdm2", descricao: "Da outra" },
    ] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Limpeza" },
      { id: "aN", empresaId: "e2", ordemServicoId: "osN", titulo: "Da outra" },
    ] });
    await prisma.fotoAtendimento.createMany({ data: [
      { empresaId: "e1", atividadeId: "a1", equipamentoId: "eq1", url: `data:image/png;base64,${PNG}` },
      { empresaId: "e2", atividadeId: "aN", equipamentoId: "eqN", url: `data:image/png;base64,${PNG}` },
    ] });
    await prisma.osAnexo.create({ data: { ordemServicoId: "os1", nome: "placa.png", tipo: "image/png", tamanho: 70, conteudo: `data:image/png;base64,${PNG}` } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(() => { fila.depois = []; como("uAdm", "e1", PRESETS.ADMINISTRADOR, "ADMIN"); });

  describe("fechamento do mês", () => {
    const baixar = async (mes: string) => (await import("@/app/api/contador/pacote/baixar/route")).GET(new NextRequest(`http://localhost/api/contador/pacote/baixar?mes=${mes}`));
    const conferir = async (mes: string) => (await import("@/app/api/contador/fechamento/route")).GET(new NextRequest(`http://localhost/api/contador/fechamento?mes=${mes}`));

    it("o ZIP de novembro: contas pagas e recebidas, extrato de cada conta e os comprovantes, só do mês e só da empresa", async () => {
      const res = await baixar("2026-11");
      expect(res.status).toBe(200);
      const z = lerZip(new Uint8Array(await res.arrayBuffer()));
      const nomes = Object.keys(z);
      expect(nomes).toEqual(expect.arrayContaining([
        "relatorios/contas-pagas-e-recebidas-2026-11.pdf", "relatorios/contas-pagas-e-recebidas-2026-11.xlsx",
        "extratos/extrato-inter-pj-2026-11.pdf", "extratos/extrato-inter-pj-2026-11.xlsx",
        "extratos/extrato-caixa-da-loja-2026-11.pdf", "extratos/extrato-caixa-da-loja-2026-11.xlsx",
        "comprovantes/pagas/2026-11-05-refrigeracao-polar-compra-cp-1-comprovante.pdf",
        "comprovantes/pagas/2026-11-06-refrigeracao-polar-compra-cp-2-boleto.pdf",
        "comprovantes/recebidas/2026-11-10-padaria-pao-quente-ficticia-manutencao-mensal-recibo.png",
      ]));
      // A conta inativa sem movimento no mês e o pagamento de dezembro ficam de fora
      expect(nomes.some((n) => n.includes("conta-antiga"))).toBe(false);
      expect(nomes.some((n) => n.includes("compra-cp-4"))).toBe(false);
      expect(nomes.filter((n) => n.startsWith("comprovantes/"))).toHaveLength(3);
      expect(z["comprovantes/pagas/2026-11-05-refrigeracao-polar-compra-cp-1-comprovante.pdf"].subarray(0, 5).toString()).toBe("%PDF-");
      expect(z["extratos/extrato-inter-pj-2026-11.pdf"].subarray(0, 5).toString()).toBe("%PDF-");
      // O extrato: saldo anterior, os movimentos com o saldo andando, o saldo final
      const { dataDoExcel, lerXlsx } = await import("@/lib/folha/planilha");
      const inter = lerXlsx(z["extratos/extrato-inter-pj-2026-11.xlsx"]).map((l) => l.slice(1, 5).map((c) => (c == null ? "" : String(c))));
      expect(inter[0]).toEqual(["Descrição", "Situação", "Valor", "Saldo"]);
      expect(inter[1]).toEqual(["Saldo anterior", "", "", "1000"]);
      expect(inter.at(-1)).toEqual(["Saldo final", "", "", "1200"]);
      expect(inter.filter((l) => l[0].startsWith("Compra CP-")).map((l) => l[2])).toEqual(["-100", "-100", "-100"]);
      // A conta que começou em 15/11: o saldo inicial aparece na data dele, e não como movimento
      const nova = lerXlsx(z["extratos/extrato-conta-nova-2026-11.xlsx"]).map((l) => l.slice(0, 5).map((c) => (c == null ? "" : String(c))));
      // A data sai como data do Excel (o número de série), e não como texto
      const dia = (t: string) => String(dataDoExcel(t)!.serie);
      expect(nova.slice(1)).toEqual([
        [dia("01/11/2026"), "Saldo anterior", "", "", "0"],
        [dia("15/11/2026"), "Saldo inicial da conta", "", "300", "300"],
        [dia("30/11/2026"), "Saldo final", "", "", "300"],
      ]);
      // Nada da outra empresa em lugar nenhum
      for (const [n, b] of Object.entries(z)) {
        expect(n).not.toContain("banco-norte");
        if (n.endsWith(".txt")) expect(b.toString()).not.toContain("Norte");
      }
      const leia = z["LEIA-ME.txt"].toString();
      expect(leia).toContain("extratos");
      expect(leia).toContain("comprovantes dos pagamentos e anexos das contas pagas e recebidas no mês (3)");
      expect(leia).toContain("Confira antes de fechar:");
      expect(leia).toContain("Uma despesa paga sem comprovante nem anexo.");
    });

    it("a conferência: o que falta em novembro, com onde arrumar; o LEIA-ME e a tela dizem o mesmo", async () => {
      const res = await conferir("2026-11");
      expect(res.status).toBe(200);
      const d = await res.json();
      expect(Object.fromEntries(d.avisos.map((a: any) => [a.id, a.texto]))).toEqual({
        nfseComProblema: "Uma NFS-e do mês sem autorização (rejeitada, interrompida ou na prefeitura): não entra no pacote.",
        pagasSemComprovante: "Uma despesa paga sem comprovante nem anexo.",
        semCategoria: "Uma conta baixada sem categoria: fica fora do lugar na DRE.",
        recebidasSemXml: "Uma nota recebida sem o XML.",
        naoConciliados: "4 movimentos do mês sem conciliar com o extrato do banco.",
        contasSemSaldoInicial: "Uma conta financeira sem a data do saldo inicial: o extrato dela não fecha com o banco.",
      });
      expect(d.avisos.every((a: any) => a.href.startsWith("/financeiro/"))).toBe(true);
      expect((await conferir("2099-01")).status).toBe(400);
    });

    it("o próprio contador (somente leitura) confere e baixa; quem não vê o fiscal, não; a outra empresa só vê o dela", async () => {
      como("uCont", "e1", PRESETS.CONTADOR, "OPERADOR", "Renata Lima");
      expect((await conferir("2026-11")).status).toBe(200);
      expect((await baixar("2026-11")).status).toBe(200);
      como("uTec", "e1", montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));
      expect((await conferir("2026-11")).status).toBe(403);
      expect((await baixar("2026-11")).status).toBe(403);
      como("uAdm2", "e2", PRESETS.ADMINISTRADOR, "ADMIN", "Otávio");
      const z = lerZip(new Uint8Array(await (await baixar("2026-11")).arrayBuffer()));
      expect(Object.keys(z).filter((n) => n.startsWith("extratos/") || n.startsWith("comprovantes/")).sort()).toEqual([
        "comprovantes/pagas/2026-11-05-refrigeracao-polar-compra-cp-x-comprovante.pdf",
        "extratos/extrato-banco-norte-2026-11.pdf", "extratos/extrato-banco-norte-2026-11.xlsx",
      ]);
    });
  });

  describe("exportação em segundo plano", () => {
    const rota = () => import("@/app/api/configuracoes/exportar-dados/route");
    const rotaArquivo = () => import("@/app/api/configuracoes/exportar-dados/[id]/arquivo/route");
    const pedir = async (corpo: object) => {
      const res = await (await rota()).POST(new NextRequest("http://localhost/api/configuracoes/exportar-dados", { method: "POST", body: JSON.stringify(corpo) }));
      return { status: res.status, d: await res.json() };
    };
    const lista = async () => (await (await (await rota()).GET()).json()).exportacoes;
    const rodarDepois = async () => { const fs = fila.depois; fila.depois = []; for (const f of fs) await f(); };
    const baixar = async (id: string) => (await rotaArquivo()).GET(
      new NextRequest(`http://localhost/api/configuracoes/exportar-dados/${id}/arquivo`, { headers: { "x-forwarded-for": "203.0.113.7, 10.0.0.1", "user-agent": "Navegador de teste" } }),
      { params: Promise.resolve({ id }) },
    );

    it("pede (202), gera depois de responder; pronta, sai em partes na ordem com as fotos e nada da outra empresa", async () => {
      const r = await pedir({ parte: "tudo", comFotos: true });
      expect(r.status).toBe(202);
      expect((await lista())[0]).toMatchObject({ id: r.d.id, situacao: "NA_FILA", comFotos: true, usuarioNome: "Marina" });
      // Uma por vez
      expect((await pedir({ parte: "cadastros" })).status).toBe(409);

      await rodarDepois();
      const pronta = (await lista())[0];
      expect(pronta).toMatchObject({ id: r.d.id, situacao: "PRONTA", avisos: [], downloads: [] });
      expect(new Date(pronta.expiraEm).getTime() - Date.now()).toBeGreaterThan(6.9 * 24 * 3600_000);
      expect(await prisma.exportacaoDadosParte.count({ where: { exportacaoId: r.d.id } })).toBeGreaterThan(1);

      const res = await baixar(r.d.id);
      expect(res.status).toBe(200);
      expect(Number(res.headers.get("content-length"))).toBe(pronta.tamanhoBytes);
      expect(res.headers.get("content-disposition")).toMatch(/frivo-dados-clima-total-\d{4}-\d{2}-\d{2}\.zip/);
      const bytes = new Uint8Array(await res.arrayBuffer());
      expect(bytes.length).toBe(pronta.tamanhoBytes);
      const z = lerZip(bytes);
      const fotos = Object.keys(z).filter((n) => n.startsWith("fotos/")).sort();
      expect(fotos).toEqual([
        "fotos/LEIA-ME.txt",
        "fotos/equipamentos/PAT-001-eq1-1.png",
        expect.stringMatching(/^fotos\/os\/OS-7\/PAT-001-.+\.png$/),
        expect.stringMatching(/^fotos\/os\/OS-7\/anexo-.+\.png$/),
      ]);
      expect(z["fotos/equipamentos/PAT-001-eq1-1.png"].subarray(1, 4).toString()).toBe("PNG");
      expect(Object.keys(z)).toContain("LEIA-ME.txt");
      const tudo = Object.entries(z).map(([n, b]) => n + b.toString("latin1")).join("\n");
      expect(tudo).not.toContain("Segredo Norte");
      expect(tudo).not.toContain("SEGREDO-NORTE");
      expect(tudo).not.toContain("OS-NORTE");

      // O download ficou registrado: quem, IP e navegador
      const regs = await prisma.exportacaoDadosDownload.findMany({ where: { exportacaoId: r.d.id } });
      expect(regs).toHaveLength(1);
      expect(regs[0]).toMatchObject({ empresaId: "e1", usuarioId: "uAdm", usuarioNome: "Marina", ip: "203.0.113.7", navegador: "Navegador de teste" });
      expect((await lista())[0].downloads).toEqual([{ usuarioNome: "Marina", criadoEm: expect.any(String) }]);
    });

    it("só o administrador da empresa dona: outro administrador não acha (404), operador 403, e nada é registrado", async () => {
      const [e] = await lista();
      const antes = await prisma.exportacaoDadosDownload.count();
      como("uAdm2", "e2", PRESETS.ADMINISTRADOR, "ADMIN", "Otávio");
      expect((await baixar(e.id)).status).toBe(404);
      expect(await lista()).toEqual([]);
      como("uOp", "e1", PRESETS.ADMINISTRADOR, "OPERADOR");
      expect((await baixar(e.id)).status).toBe(403);
      expect((await pedir({ parte: "tudo" })).status).toBe(403);
      expect(await prisma.exportacaoDadosDownload.count()).toBe(antes);
    });

    it("com o armazenamento ligado: as partes vão para ele; vencido, 410 e as partes saem do banco e do armazenamento", async () => {
      const { armazenamentoEmMemoria } = await import("@/lib/arquivos/memoria");
      const { definirArmazenamento } = await import("@/lib/arquivos/armazenamento");
      const mem = armazenamentoEmMemoria();
      definirArmazenamento(mem);
      try {
        const r = await pedir({ parte: "operacao", comFotos: false });
        expect(r.status).toBe(202);
        await rodarDepois();
        const partes = await prisma.exportacaoDadosParte.findMany({ where: { exportacaoId: r.d.id } });
        expect(partes.length).toBeGreaterThan(0);
        expect(partes.every((p: any) => p.chaveArquivo?.startsWith("e1/exportacao/") && p.conteudo === null)).toBe(true);
        expect(mem.arquivos.size).toBe(partes.length);
        const ok = await baixar(r.d.id);
        expect(ok.status).toBe(200);
        expect(Object.keys(lerZip(new Uint8Array(await ok.arrayBuffer())))).toContain("LEIA-ME.txt");

        await prisma.exportacaoDados.update({ where: { id: r.d.id }, data: { expiraEm: new Date(Date.now() - 1000) } });
        expect((await baixar(r.d.id)).status).toBe(410);
        const l = await lista(); // a lista limpa as vencidas
        expect(l.find((e: any) => e.id === r.d.id).situacao).toBe("VENCIDA");
        expect(await prisma.exportacaoDadosParte.count({ where: { exportacaoId: r.d.id } })).toBe(0);
        expect(mem.apagadas.length).toBe(partes.length);
      } finally {
        definirArmazenamento(undefined);
      }
    });

    it("a geração que caiu no meio (passou do prazo) aparece como falha e libera pedir outra", async () => {
      const presa = await prisma.exportacaoDados.create({ data: { empresaId: "e1", usuarioId: "uAdm", usuarioNome: "Marina", parte: "tudo", situacao: "GERANDO", criadoEm: new Date(Date.now() - 20 * 60_000), iniciadaEm: new Date(Date.now() - 20 * 60_000) } });
      const l = await lista();
      expect(l.find((e: any) => e.id === presa.id)).toMatchObject({ situacao: "FALHOU", erro: expect.stringContaining("parou no meio") });
      const r = await pedir({ parte: "financeiro" });
      expect(r.status).toBe(202);
      await rodarDepois();
      expect((await lista())[0]).toMatchObject({ id: r.d.id, situacao: "PRONTA", comFotos: false });
    });
  });
});
