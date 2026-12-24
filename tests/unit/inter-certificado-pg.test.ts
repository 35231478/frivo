/**
 * Boleto do Inter — o certificado da integração (validade e aviso), PostgreSQL real e rotas reais:
 *  - no envio: certificado ilegível, vencido ou com a chave de outro par é recusado (antes só falhava no banco);
 *  - na tela: a validade lida do certificado salvo, sem devolver o arquivo;
 *  - na emissão: certificado vencido recusa com a causa e o caminho;
 *  - no painel de Pendências: vencendo (30 dias) e vencido, para quem configura o banco ou emite boleto.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/inter-certificado-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import forge from "node-forge";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { lerCertificadoPem, motivoCertificadoRecusado, textoCertificadoBanco, situacaoDoCertificadoPem } from "@/lib/financeiro/certificado-banco";
import { itemPendencia, painelDePendencias } from "@/lib/alertas/pendencias";
import { escopoDoSino } from "@/lib/alertas/sino";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inter_cert_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const DIA = 86_400_000;

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
// Salvar a integração completa registra o aviso de pagamento no banco: aqui nunca sai para a rede (no CI a
// chamada ao Inter ficava sem resposta e o teste estourava os 90 s)
const registroNoBanco = vi.hoisted(() => ({ urls: [] as string[] }));
vi.mock("@/lib/inter-api", async (orig) => ({
  ...(await orig<typeof import("@/lib/inter-api")>()),
  configurarWebhookInter: vi.fn(async (_empresaId: string, url: string) => { registroNoBanco.urls.push(url); }),
}));

/** Hoje: 15/11/2026 em Brasília */
const AGORA = new Date("2026-11-15T15:00:00.000Z");

const pares = new Map<string, forge.pki.rsa.KeyPair>();
const par = (nome: string) => { if (!pares.has(nome)) pares.set(nome, forge.pki.rsa.generateKeyPair({ bits: 1024, e: 0x10001 })); return pares.get(nome)!; };
/** Certificado + chave em PEM, válido até `ate` */
function gerar(ate: Date, nome = "a") {
  const k = par(nome);
  const c = forge.pki.createCertificate();
  c.publicKey = k.publicKey; c.serialNumber = "01";
  c.validity.notBefore = new Date(ate.getTime() - 400 * DIA); c.validity.notAfter = ate;
  c.setSubject([{ name: "commonName", value: "CLIMA TOTAL LTDA" }]); c.setIssuer([{ name: "commonName", value: "Banco Teste" }]);
  c.sign(k.privateKey, forge.md.sha256.create());
  return { cert: forge.pki.certificateToPem(c), chave: forge.pki.privateKeyToPem(k.privateKey) };
}

const logar = (permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe("Certificado do banco — regras", () => {
  it("lê a validade e o titular; arquivo que não é certificado: null", () => {
    const { cert } = gerar(new Date("2027-03-01T12:00:00Z"));
    const l = lerCertificadoPem(cert)!;
    expect(l.validoAte.toISOString()).toBe("2027-03-01T12:00:00.000Z");
    expect(l.titular).toBe("CLIMA TOTAL LTDA");
    expect(lerCertificadoPem("não é um certificado")).toBeNull();
    expect(lerCertificadoPem("")).toBeNull();
  });

  it("recusa ilegível, vencido e o par trocado", () => {
    const a = gerar(new Date("2027-03-01T12:00:00Z"), "a"), b = gerar(new Date("2027-03-01T12:00:00Z"), "b");
    expect(motivoCertificadoRecusado(a.cert, a.chave, AGORA)).toBeNull();
    expect(motivoCertificadoRecusado("lixo", null, AGORA)).toBe("O arquivo enviado não é um certificado (.crt ou .pem).");
    expect(motivoCertificadoRecusado(gerar(new Date("2026-11-01T12:00:00Z")).cert, null, AGORA)).toBe("Este certificado venceu em 01/11/2026: gere um novo no banco e envie.");
    expect(motivoCertificadoRecusado(a.cert, b.chave, AGORA)).toBe("A chave privada não é a deste certificado: envie o par gerado junto no banco.");
  });

  it("a frase: válido, vencendo (30 dias) e vencido", () => {
    const sit = (ate: string) => situacaoDoCertificadoPem(gerar(new Date(ate)).cert, AGORA)!;
    expect(textoCertificadoBanco(sit("2027-03-01T12:00:00Z"))).toBe("Certificado válido até 01/03/2027.");
    expect(textoCertificadoBanco(sit("2026-11-25T18:00:00Z"))).toBe("Certificado vence em 10 dias (25/11/2026). Envie o novo antes.");
    expect(textoCertificadoBanco(sit("2026-11-10T12:00:00Z"))).toBe("Certificado vencido em 10/11/2026. Os boletos não saem até enviar o novo.");
  });

  it("o painel: um item por situação; só quem configura o banco ou emite boleto vê", () => {
    const dados = (n: number | null) => ({ foraDoNumero: { contasPagarHoje: 0, contasReceberHoje: 0, certificadoBancoDias: n } }) as any;
    expect(itemPendencia("certificadoBancoVencendo", dados(10))).toMatchObject({ valor: 1, detalhe: "em 10 dias", href: "/configuracoes/integracoes/inter" });
    expect(itemPendencia("certificadoBancoVencido", dados(10)).valor).toBe(0);
    expect(itemPendencia("certificadoBancoVencido", dados(-3))).toMatchObject({ valor: 1, detalhe: "há 3 dias", tom: "atrasado" });
    expect(itemPendencia("certificadoBancoVencendo", dados(45)).valor).toBe(0);
    expect(itemPendencia("certificadoBancoVencendo", dados(null)).valor).toBe(0);

    const so = (modulo: string, acao: string) => ({ [modulo]: { [acao]: true } }) as unknown as Permissoes;
    const quem = (p: Permissoes) => escopoDoSino({ permissoes: p, role: "OPERADOR", restrito: false }).certificadoBanco;
    expect(quem(so("configuracoes", "gerenciar"))).toBe(true);
    expect(quem(so("financeiro", "contasReceber"))).toBe(false); // a tela do banco pede Configurações (acesso 22/12, ponto 18)
    expect(quem(so("ordens", "visualizar"))).toBe(false);
    expect(escopoDoSino({ permissoes: permissoesTotais(), role: "OPERADOR", restrito: true }).certificadoBanco).toBe(false);
    const areas = painelDePendencias(dados(-1), escopoDoSino({ permissoes: so("configuracoes", "gerenciar"), role: "OPERADOR", restrito: false }));
    expect(areas.flatMap((a) => a.itens.map((i) => i.id))).toContain("certificadoBancoVencido");
  });
});

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Certificado do banco — rotas e painel (PostgreSQL real)", () => {
  let prisma: any;
  let servidor: typeof import("@/lib/alertas/sino-server");
  const salvar = (corpo: object) => chamar("integracoes/inter", "PUT", {}, corpo);
  const ler = () => chamar("integracoes/inter", "GET");
  const painelDias = async () => (await servidor.contarSino({ empresaId: "e1", usuarioId: "uA", escopo: escopoDoSino({ permissoes: permissoesTotais(), role: "OPERADOR", restrito: false }), filtroTecnico: {}, agora: AGORA, painel: true })).foraDoNumero.certificadoBancoDias;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    for (const sql of ["2026-11-14_faturamento_travas_retencoes.sql", "2026-11-16_faturar_avulso.sql", "2026-11-18_contas_receber_parcelas.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    servidor = await import("@/lib/alertas/sino-server");
    await Promise.all(["integracoes/inter", "contas-receber", "contas-receber/[id]/boleto"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181" } });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
  }, 240_000);

  beforeEach(() => logar());

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("envio: recusa vencido e o par trocado, sem gravar; aceita o par certo e mostra a validade sem o arquivo", async () => {
    const vencido = gerar(new Date("2026-11-01T12:00:00Z"), "a");
    let r = await salvar({ certificado: vencido.cert, chavePrivada: vencido.chave });
    expect(r.status).toBe(400);
    expect(r.json.erro).toBe("Este certificado venceu em 01/11/2026: gere um novo no banco e envie.");
    expect(await prisma.integracaoInter.findUnique({ where: { empresaId: "e1" } })).toBeNull();

    const a = gerar(new Date("2026-11-25T18:00:00Z"), "a"), b = gerar(new Date("2026-11-25T18:00:00Z"), "b");
    r = await salvar({ certificado: a.cert, chavePrivada: b.chave });
    expect(r.status).toBe(400);
    expect(r.json.erro).toBe("A chave privada não é a deste certificado: envie o par gerado junto no banco.");

    expect((await salvar({ ativo: true, clientId: "id", clientSecret: "s", certificado: a.cert, chavePrivada: a.chave })).status).toBe(200);
    expect(registroNoBanco.urls).toHaveLength(1);
    // Só a chave de outro par, depois: recusa (confere com o certificado salvo)
    expect((await salvar({ chavePrivada: b.chave })).json.erro).toBe("A chave privada não é a deste certificado: envie o par gerado junto no banco.");

    const g = await ler();
    expect(g.json).toMatchObject({ temCertificado: true, certificadoTom: "atencao", certificadoTexto: "Certificado vence em 10 dias (25/11/2026). Envie o novo antes." });
    expect(JSON.stringify(g.json)).not.toContain("BEGIN");
  });

  it("painel: vencendo, vencido e integração desligada (não avisa)", async () => {
    expect(await painelDias()).toBe(10);
    const { criptografar } = await import("@/lib/crypto");
    await prisma.integracaoInter.update({ where: { empresaId: "e1" }, data: { certificado: criptografar(gerar(new Date("2026-11-12T18:00:00Z"), "a").cert) } });
    expect(await painelDias()).toBe(-3);
    await prisma.integracaoInter.update({ where: { empresaId: "e1" }, data: { ativo: false } });
    expect(await painelDias()).toBeNull();
    await prisma.integracaoInter.update({ where: { empresaId: "e1" }, data: { ativo: true } });
  });

  it("painel: o certificado do Itaú também avisa; com os dois bancos, vale o que vence primeiro", async () => {
    const { criptografar } = await import("@/lib/crypto");
    const inter = (data: object) => prisma.integracaoInter.update({ where: { empresaId: "e1" }, data });
    const itau = (data: object) => prisma.integracaoBancaria.update({ where: { empresaId_banco: { empresaId: "e1", banco: "ITAU" } }, data });
    const { certificado } = await prisma.integracaoInter.findUnique({ where: { empresaId: "e1" } });
    await prisma.integracaoBancaria.create({ data: { empresaId: "e1", banco: "ITAU", ativo: true, certificado: criptografar(gerar(new Date("2026-12-03T18:00:00Z"), "b").cert) } });
    // Só o Itaú ligado
    await inter({ ativo: false });
    expect(await painelDias()).toBe(18);
    // Os dois ligados: o Inter vence antes
    await inter({ ativo: true, certificado: criptografar(gerar(new Date("2026-11-20T18:00:00Z"), "a").cert) });
    expect(await painelDias()).toBe(5);
    await itau({ certificado: criptografar(gerar(new Date("2026-11-13T18:00:00Z"), "b").cert) });
    expect(await painelDias()).toBe(-2);
    // Itaú desligado ou com o certificado ilegível: não avisa e não derruba o painel
    await itau({ ativo: false });
    expect(await painelDias()).toBe(5);
    await itau({ ativo: true, certificado: "ilegível" });
    expect(await painelDias()).toBe(5);
    await prisma.integracaoBancaria.deleteMany({ where: { empresaId: "e1" } });
    await inter({ certificado });
  });

  it("emissão: certificado vencido recusa com a causa e o caminho, sem chamar o banco", async () => {
    const c = await chamar("contas-receber", "POST", {}, { clienteId: "c1", descricao: "Manutenção", valor: 700, dataVencimento: "2026-11-20" });
    expect(c.status).toBe(201);
    const r = await chamar("contas-receber/[id]/boleto", "POST", { id: c.json.id }, { vencimento: "2026-11-20" });
    expect(r.status).toBe(400);
    expect(r.json.erro).toBe("O certificado do Banco Inter venceu em 12/11/2026: envie o novo em Configurações › Banco Inter.");
    expect((await prisma.contaReceber.findUnique({ where: { id: c.json.id } })).boletoId).toBeNull();
  });
});
