/**
 * Acesso e contador, PR 5 — o pacote mensal do contador em PostgreSQL real, pelas rotas de verdade (o PlugNotas e o
 * e-mail simulados: nada sai daqui).
 *
 *  - o ZIP do mês: NFS-e emitidas (XML e PDF; cancelada com "-cancelada"), recebidas (NFS-e com XML e PDF; NF-e com o
 *    XML, e a importada em Compras com a DANFE, sem repetir a mesma chave), DRE e relação de contas, LEIA-ME; nada de
 *    outro mês nem da outra empresa; o arquivo que o PlugNotas não devolve fica na lista do que ficou de fora;
 *  - enviar: um e-mail por contador, com o ZIP anexo; o histórico guarda o envio; um e-mail que falha deixa "em parte";
 *  - ZIP grande: vai como link com validade (só o hash do token no banco); o link baixa sem login enquanto vale;
 *  - recusas: sem contador, sem e-mail configurado, mês inválido ou futuro, sem a permissão (e sem ver o financeiro).
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
process.env.AUTH_SECRET ||= "segredo-de-teste";
const SCHEMA = `teste_pacote_contador_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const XML_4800 = readFileSync(path.join(__dirname, "fixtures/nfe/nfe-4800-refrigas.xml"), "utf8");
const CHAVE_4800 = "35261133444555000162550010000048001000336004";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const correio = vi.hoisted(() => ({ configurado: true, enviados: [] as any[], falhaPara: null as string | null }));
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  emailConfigAtiva: vi.fn(async () => correio.configurado),
  enviarEmail: vi.fn(async (empresaId: string, m: any) => {
    correio.enviados.push({ empresaId, ...m });
    return m.para === correio.falhaPara ? { ok: false, erro: "caixa cheia" } : { ok: true };
  }),
}));
const plug = vi.hoisted(() => ({ falhar: new Set<string>(), grande: false, pedidos: [] as string[] }));
vi.mock("@/lib/nfse/plugnotas", async (orig) => {
  const real = await orig<typeof import("@/lib/nfse/plugnotas")>();
  return {
    ...real,
    baixarNfse: vi.fn(async (_amb: string, tipo: string, id: string) => {
      plug.pedidos.push(`${id}.${tipo}`);
      if (plug.falhar.has(`${id}.${tipo}`)) throw new real.ErroPlugNotas("o PlugNotas não respondeu", 502);
      // o "grande": bytes aleatórios não comprimem, então o ZIP passa do limite do anexo
      const bytes = plug.grande && tipo === "pdf" ? new Uint8Array(randomBytes(11 * 1024 * 1024)) : new TextEncoder().encode(`${tipo} de ${id}`);
      return { bytes, contentType: tipo === "pdf" ? "application/pdf" : "application/xml" };
    }),
  };
});

vi.mock("@/lib/nfe/plugnotas-nfe", async (orig) => ({
  ...(await orig<typeof import("@/lib/nfe/plugnotas-nfe")>()),
  baixarArquivoNfe: vi.fn(async (id: string, tipo: string) => {
    plug.pedidos.push(`${id}.${tipo}`);
    return { bytes: new TextEncoder().encode(`${tipo} de ${id}`), contentType: tipo.endsWith("pdf") ? "application/pdf" : "application/xml" };
  }),
}));

const GERENTE = { ...PRESETS.ADMINISTRADOR };
const como = (id: string, empresaId: string, permissoes: unknown, role = "OPERADOR") => {
  sessao.atual = { user: { id, name: "Marina Duarte", email: `${id}@ficticio.test`, empresaId, role, permissoes } };
};

function lerZip(bytes: Uint8Array): Record<string, Buffer> {
  const b = Buffer.from(bytes);
  const saida: Record<string, Buffer> = {};
  let p = 0;
  while (b.readUInt32LE(p) === 0x04034b50) {
    const metodo = b.readUInt16LE(p + 8), comprimido = b.readUInt32LE(p + 18);
    const nomeTam = b.readUInt16LE(p + 26), extraTam = b.readUInt16LE(p + 28);
    const nome = b.subarray(p + 30, p + 30 + nomeTam).toString("utf8");
    const dados = b.subarray(p + 30 + nomeTam + extraTam, p + 30 + nomeTam + extraTam + comprimido);
    saida[nome] = metodo === 8 ? inflateRawSync(dados) : Buffer.from(dados);
    p += 30 + nomeTam + extraTam + comprimido;
  }
  return saida;
}

describe.skipIf(!URL_PG)("pacote mensal do contador (PostgreSQL real)", () => {
  let prisma: any;
  let rota: typeof import("@/app/api/contador/pacote/route");
  let rotaBaixar: typeof import("@/app/api/contador/pacote/baixar/route");
  let rotaLink: typeof import("@/app/api/publico/pacote-contador/[token]/route");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    rota = await import("@/app/api/contador/pacote/route");
    rotaBaixar = await import("@/app/api/contador/pacote/baixar/route");
    rotaLink = await import("@/app/api/publico/pacote-contador/[token]/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Ltda (fictícia)", nomeFantasia: "Clima Total", cnpj: "12.345.678/0001-90", email: "c@climatotal.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@outra.exemplo" },
    ] });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pCont1", empresaId: "e1", nome: "Contador", tipo: "CONTADOR", cor: "#8B5CF6", permissoes: PRESETS.CONTADOR },
      { id: "pCont2", empresaId: "e2", nome: "Contador", tipo: "CONTADOR", cor: "#8B5CF6", permissoes: PRESETS.CONTADOR },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdm", empresaId: "e1", nome: "Marina", email: "marina@climatotal.exemplo", senha: "x", role: "ADMIN" },
      { id: "uAdm2", empresaId: "e2", nome: "Otávio", email: "otavio@outra.exemplo", senha: "x", role: "ADMIN" },
      { id: "uCont2", empresaId: "e2", nome: "Contador da outra", email: "contador@outra.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pCont2" },
    ] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Cliente A", cpfCnpj: "1" }, { id: "c2", empresaId: "e2", nome: "Cliente B", cpfCnpj: "2" }] });
    const nota = (id: string, empresaId: string, clienteId: string, numero: string, status: string, autorizadaEm: string) =>
      ({ id, empresaId, clienteId, numero, status, autorizadaEm: new Date(autorizadaEm), plugnotasId: `pn-${id}`, origem: "AVULSA", ambiente: "PRODUCAO", grupo: "g", discriminacao: "Serviço",
        valorServicos: 100, tomadorCpfCnpj: "12345678000190", tomadorNome: "Cliente A" });
    await prisma.notaFiscal.createMany({ data: [
      nota("n101", "e1", "c1", "101", "CONCLUIDO", "2026-11-03T13:00:00Z"),
      nota("n102", "e1", "c1", "102", "CANCELADO", "2026-11-30T23:30:00Z"), // 30/11 20h30 em Brasília: ainda novembro
      nota("n103", "e1", "c1", "103", "CONCLUIDO", "2026-12-01T02:30:00Z"), // 30/11 23h30 em Brasília: novembro
      nota("n104", "e1", "c1", "104", "CONCLUIDO", "2026-12-01T03:30:00Z"), // 01/12 00h30 em Brasília: dezembro
      nota("n900", "e2", "c2", "900", "CONCLUIDO", "2026-11-10T13:00:00Z"), // da outra empresa
      { ...nota("n105", "e1", "c1", "105", "CONCLUIDO", "2026-11-20T13:00:00Z"), ambiente: "HOMOLOGACAO" }, // teste: fica fora
    ] });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Refrigás" } });
    await prisma.notaCompra.create({ data: {
      empresaId: "e1", fornecedorId: "f1", chaveAcesso: CHAVE_4800, numero: "4800", serie: "1", dataEmissao: new Date("2026-11-05T12:30:00Z"),
      valorTotal: 100, xml: XML_4800, emitenteNome: "Refrigás", emitenteCnpj: "33444555000162",
    } });
    const recebida = (id: string, empresaId: string, tipo: string, numero: string, chave: string, extra: object = {}) =>
      ({ id, empresaId, tipo, numero, chave, emitenteCnpj: "11222333000181", emitenteNome: "Prestador", dataEmissao: new Date("2026-11-12T15:00:00Z"), valor: 50, ambiente: "PRODUCAO", ...extra });
    await prisma.notaRecebida.createMany({ data: [
      recebida("r1", "e1", "NFSE", "77", "1".repeat(50), { xml: "<CompNfse>77</CompNfse>", plugnotasId: "pn-r1" }),
      recebida("r2", "e1", "NFE", "4800", CHAVE_4800, { xml: XML_4800 }), // a mesma NF-e importada em Compras: não repete
      recebida("r3", "e1", "NFE", "5100", "2".repeat(44), { xml: "<nfeProc>5100</nfeProc>" }),
      recebida("r9", "e2", "NFSE", "88", "3".repeat(50), { xml: "<CompNfse>88</CompNfse>" }),
      recebida("r4", "e1", "NFSE", "66", "4".repeat(50), { xml: "<CompNfse>66</CompNfse>", plugnotasId: "pn-r4", ambiente: "HOMOLOGACAO" }), // teste: fica fora
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(() => { correio.enviados = []; correio.configurado = true; correio.falhaPara = null; plug.falhar = new Set(); plug.grande = false; plug.pedidos = []; como("uAdm", "e1", GERENTE, "ADMIN"); });

  const enviar = async (mes: unknown) => {
    const res = await rota.POST(new NextRequest("http://localhost/api/contador/pacote", { method: "POST", body: JSON.stringify({ mes }) }));
    return { status: res.status, d: await res.json() };
  };
  const baixar = async (mes: string) => rotaBaixar.GET(new NextRequest(`http://localhost/api/contador/pacote/baixar?mes=${mes}`));

  it("sem contador com acesso: recusa antes de montar (nada vai ao PlugNotas, nada no histórico)", async () => {
    const r = await enviar("2026-11");
    expect(r).toMatchObject({ status: 409, d: { erro: expect.stringContaining("Nenhum contador") } });
    expect(plug.pedidos).toEqual([]);
    expect(await prisma.pacoteContadorEnvio.count()).toBe(0);
  });

  it("o ZIP do mês (Baixar): as pastas certas, o fuso de Brasília, nada de outro mês nem da outra empresa", async () => {
    const res = await baixar("2026-11");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain("pacote-contador-clima-total-2026-11.zip");
    const z = lerZip(new Uint8Array(await res.arrayBuffer()));
    expect(Object.keys(z).sort()).toEqual([
      "LEIA-ME.txt",
      "notas-emitidas/nfse/nfse-101.pdf", "notas-emitidas/nfse/nfse-101.xml",
      "notas-emitidas/nfse/nfse-102-cancelada.pdf", "notas-emitidas/nfse/nfse-102-cancelada.xml",
      "notas-emitidas/nfse/nfse-103.pdf", "notas-emitidas/nfse/nfse-103.xml",
      "notas-recebidas/nfe/nfe-1-4800.pdf", "notas-recebidas/nfe/nfe-1-4800.xml", "notas-recebidas/nfe/nfe-5100.xml",
      "notas-recebidas/nfse/nfse-77.pdf", "notas-recebidas/nfse/nfse-77.xml",
      "relatorios/contas-a-receber-e-a-pagar-2026-11.pdf", "relatorios/contas-a-receber-e-a-pagar-2026-11.xlsx",
      // Fechamento do mês (22/12): as contas pagas e recebidas pela baixa (sem conta financeira aqui, sem extrato)
      "relatorios/contas-pagas-e-recebidas-2026-11.pdf", "relatorios/contas-pagas-e-recebidas-2026-11.xlsx",
      "relatorios/dre-2026-11.pdf", "relatorios/dre-2026-11.xlsx",
    ].sort());
    expect(z["notas-recebidas/nfe/nfe-1-4800.xml"].toString()).toBe(XML_4800);
    expect(z["notas-recebidas/nfe/nfe-1-4800.pdf"].subarray(0, 5).toString()).toBe("%PDF-");
    expect(z["relatorios/dre-2026-11.pdf"].subarray(0, 5).toString()).toBe("%PDF-");
    // Caçada 25: as duas planilhas da Relação saem com o valor no formato de número (a do fechamento saía crua)
    for (const nome of ["contas-a-receber-e-a-pagar", "contas-pagas-e-recebidas"]) {
      const aba = Object.entries(lerZip(z[`relatorios/${nome}-2026-11.xlsx`])).find(([k]) => k.includes("worksheets/"))![1].toString();
      expect(aba, nome).toMatch(/<c r="D\d+" s="2"/);
    }
    const leia = z["LEIA-ME.txt"].toString();
    expect(leia).toContain("Mês: Novembro de 2026");
    expect(leia).toContain("Situação: mês aberto, os números ainda podem mudar.");
    expect(leia).toContain("NFS-e emitidas no mês (3)");
    expect(leia).toContain("NF-e recebidas no mês (2)");
    expect(leia).not.toContain("Ficou de fora");
    expect(plug.pedidos.some((p) => p.startsWith("pn-n900") || p.startsWith("pn-n104"))).toBe(false);
    // As notas de homologação (teste) não vão: nem pedidas ao PlugNotas nem contadas no LEIA-ME
    expect(plug.pedidos.some((p) => p.startsWith("pn-n105") || p.startsWith("pn-r4"))).toBe(false);
  });

  it("Financeiro desligado: sem pacote (enviar, baixar e o fechamento); só a NFS-e desligada, sai sem as notas emitidas", async () => {
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    const desligar = async (modulo: string) => { await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo, ativo: false } }); esquecerModulos("e1"); };
    const religar = async () => { await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1" } }); esquecerModulos("e1"); };
    await prisma.usuario.create({ data: { id: "uCm", empresaId: "e1", nome: "Contador do módulo", email: "modulo@contabil.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pCont1" } });
    try {
      // Só a NFS-e desligada: o pacote vai, sem as notas emitidas (o Baixar da tela já pede a permissão da NFS-e)
      await desligar("fiscal");
      const r = await enviar("2026-11");
      expect(r.status).toBe(201);
      const z = lerZip(correio.enviados[0].anexos[0].conteudo);
      expect(Object.keys(z).some((n) => n.startsWith("notas-emitidas/"))).toBe(false);
      expect(z["notas-recebidas/nfse/nfse-77.xml"]).toBeDefined();
      expect(z["relatorios/dre-2026-11.pdf"]).toBeDefined();
      expect(plug.pedidos.some((p) => p.startsWith("pn-n1"))).toBe(false);
      await religar();
      correio.enviados = [];
      plug.pedidos = [];

      await desligar("financeiro");
      const msg = "O módulo Financeiro está desligado para esta empresa. Ligue em Configurações para usar de novo.";
      const antes = await prisma.pacoteContadorEnvio.count();
      expect(await enviar("2026-11")).toEqual({ status: 403, d: { erro: msg } });
      expect(await prisma.pacoteContadorEnvio.count()).toBe(antes);
      expect((await baixar("2026-11")).status).toBe(403);
      const rotaFech = await import("@/app/api/contador/fechamento/route");
      expect((await rotaFech.GET(new NextRequest("http://localhost/api/contador/fechamento?mes=2026-11"))).status).toBe(403);
      // O pacote direto (o link do e-mail e o envio automático passam por aqui) também não monta
      const { montarPacote } = await import("@/lib/contador/pacote-server");
      await expect(montarPacote("e1", "2026-11")).rejects.toThrow(msg);
      expect(plug.pedidos).toEqual([]);
      expect(correio.enviados).toEqual([]);
    } finally {
      await religar();
      await prisma.pacoteContadorEnvio.deleteMany({ where: { empresaId: "e1" } });
      await prisma.usuario.deleteMany({ where: { id: "uCm" } });
    }
  });

  it("o PlugNotas não devolve um arquivo: o pacote sai assim mesmo e diz o que ficou de fora", async () => {
    plug.falhar.add("pn-n101.pdf");
    const z = lerZip(new Uint8Array(await (await baixar("2026-11")).arrayBuffer()));
    expect(z["notas-emitidas/nfse/nfse-101.pdf"]).toBeUndefined();
    expect(z["notas-emitidas/nfse/nfse-101.xml"]).toBeDefined();
    expect(z["LEIA-ME.txt"].toString()).toContain("NFS-e emitida 101 (PDF): o PlugNotas não respondeu");
  });

  it("enviar: um e-mail por contador, com o ZIP anexo; o histórico guarda o envio e a tela recebe a linha", async () => {
    await prisma.usuario.createMany({ data: [
      { id: "uC1", empresaId: "e1", nome: "Renata Lima", email: "renata@contabil.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pCont1" },
      { id: "uC2", empresaId: "e1", nome: "João Souza", email: "joao@contabil.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pCont1" },
      { id: "uC3", empresaId: "e1", nome: "Revogado", email: "revogado@contabil.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pCont1", ativo: false },
    ] });
    const r = await enviar("2026-11");
    expect(r.status).toBe(201);
    expect(r.d.envio).toMatchObject({ mes: "2026-11", situacao: "ENVIADO", notas: 6, comoLink: false, pendencias: 0, erro: null, enviadoPor: "Marina Duarte", automatico: false });
    expect(r.d.envio.destinatarios.sort()).toEqual(["joao@contabil.exemplo", "renata@contabil.exemplo"]);
    expect(correio.enviados.map((m) => m.para).sort()).toEqual(["joao@contabil.exemplo", "renata@contabil.exemplo"]);
    for (const m of correio.enviados) {
      expect(m).toMatchObject({ empresaId: "e1", tipo: "PACOTE_CONTADOR", referenciaTipo: "PACOTE_CONTADOR", referenciaId: r.d.envio.id });
      expect(m.variaveis).toMatchObject({ mes_referencia: "Novembro de 2026" });
      expect(m.variaveis.link_pacote).toBeUndefined();
      expect(m.variaveis.mensagem_pacote).toContain("segue em anexo");
      expect(m.anexos).toHaveLength(1);
      expect(m.anexos[0].nome).toBe("pacote-contador-clima-total-2026-11.zip");
      expect(lerZip(m.anexos[0].conteudo)["LEIA-ME.txt"].toString()).toContain("Situação: mês fechado por este envio.");
    }
    expect(correio.enviados.find((m) => m.para === "renata@contabil.exemplo").variaveis.usuario_nome).toBe("Renata Lima");
    const g = await (await rota.GET()).json();
    expect(g.envios.map((e: any) => e.id)).toEqual([r.d.envio.id]);
  });

  it("um e-mail falha: fica 'enviado em parte', com o motivo de quem não recebeu", async () => {
    correio.falhaPara = "joao@contabil.exemplo";
    const r = await enviar("2026-11");
    expect(r.d.envio).toMatchObject({ situacao: "PARCIAL", erro: "joao@contabil.exemplo: caixa cheia" });
  });

  it("o mesmo mês sendo enviado: o segundo clique é recusado (dois ao mesmo tempo, só um sai); terminado, reenviar vale", async () => {
    // A conexão caiu há 1 minuto, com o envio ainda em andamento no servidor
    const preso = await prisma.pacoteContadorEnvio.create({ data: { empresaId: "e1", competencia: "2026-10", destinatarios: [], situacao: "ENVIANDO", criadoEm: new Date(Date.now() - 60_000) } });
    const r = await enviar("2026-10");
    expect(r.status).toBe(409);
    expect(r.d.erro).toMatch(/^O pacote de Outubro de 2026 já está sendo enviado \(começou às \d\d:\d\d\)\. Espere terminar/);
    expect(correio.enviados).toEqual([]);
    // Um que ficou preso além da janela (a rota já desistiu) não segura mais o mês
    await prisma.pacoteContadorEnvio.update({ where: { id: preso.id }, data: { criadoEm: new Date(Date.now() - 11 * 60_000) } });
    const [a, b] = await Promise.all([enviar("2026-10"), enviar("2026-10")]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(correio.enviados.map((m) => m.para).sort()).toEqual(["joao@contabil.exemplo", "renata@contabil.exemplo"]);
    // Terminado, reenviar de propósito vale
    expect((await enviar("2026-10")).status).toBe(201);
  });

  it("ZIP grande: vai como link com validade de 7 dias; só o hash do token fica no banco; o link baixa sem login", async () => {
    plug.grande = true;
    const agora = Date.now();
    const r = await enviar("2026-11");
    expect(r.d.envio).toMatchObject({ situacao: "ENVIADO", comoLink: true });
    expect(new Date(r.d.envio.expiraEm).getTime() - agora).toBeGreaterThan(6.9 * 24 * 3600_000);
    const m = correio.enviados[0];
    expect(m.anexos).toBeUndefined();
    expect(m.variaveis.mensagem_pacote).toContain("vai pelo botão abaixo");
    const link: string = m.variaveis.link_pacote;
    expect(link).toMatch(/\/api\/publico\/pacote-contador\/[\w-]+\.[\w-]+\.[\w-]{43}$/);
    expect(new Set(correio.enviados.map((e) => e.variaveis.link_pacote)).size).toBe(correio.enviados.length); // um link por contador
    const token = link.split("/").pop()!;
    const linha = await prisma.pacoteContadorEnvio.findUnique({ where: { id: r.d.envio.id } });
    expect(JSON.stringify(linha)).not.toContain(token);

    plug.grande = false;
    sessao.atual = null; // o link é sem login
    const IP = { headers: { "x-forwarded-for": "203.0.113.9" } };
    const res = await rotaLink.GET(new NextRequest(link, IP), { params: Promise.resolve({ token }) });
    expect(res.status).toBe(200);
    expect(Object.keys(lerZip(new Uint8Array(await res.arrayBuffer())))).toContain("notas-emitidas/nfse/nfse-101.xml");

    // vencido: 410; token que não existe: 404 (e conta no limite por IP)
    await prisma.pacoteContadorEnvio.update({ where: { id: r.d.envio.id }, data: { expiraEm: new Date(Date.now() - 1000) } });
    expect((await rotaLink.GET(new NextRequest(link, IP), { params: Promise.resolve({ token }) })).status).toBe(410);
    const falso = "x".repeat(43);
    expect((await rotaLink.GET(new NextRequest(`http://localhost/api/publico/pacote-contador/${falso}`, IP), { params: Promise.resolve({ token: falso }) })).status).toBe(404);
    expect(await prisma.tentativaAcesso.count({ where: { tipo: "PACOTE_CONTADOR_PUBLICO" } })).toBe(2);
  }, 60_000);

  it("link: revogar um contador derruba o dele na hora e o do outro segue; e-mail trocado, empresa desativada e token mexido também recusam", async () => {
    plug.grande = true;
    await prisma.tentativaAcesso.deleteMany({ where: { tipo: "PACOTE_CONTADOR_PUBLICO" } });
    const r = await enviar("2026-11");
    plug.grande = false;
    sessao.atual = null;
    const tokenDe = (email: string) => correio.enviados.find((m) => m.para === email).variaveis.link_pacote.split("/").pop() as string;
    let ip = 0;
    const abrir = async (token: string) =>
      (await rotaLink.GET(new NextRequest("http://localhost/x", { headers: { "x-forwarded-for": `203.0.113.${20 + ip++}` } }), { params: Promise.resolve({ token }) })).status;
    const renata = tokenDe("renata@contabil.exemplo"), joao = tokenDe("joao@contabil.exemplo");
    expect([await abrir(renata), await abrir(joao)]).toEqual([200, 200]);

    await prisma.usuario.update({ where: { id: "uC1" }, data: { ativo: false } });
    expect([await abrir(renata), await abrir(joao)]).toEqual([410, 200]);
    // O link de um não vira o do outro trocando o id
    expect(await abrir(renata.replace("uC1", "uC2"))).toBe(404);
    // O perfil deixou de ser de contador, o login passou para outro e-mail ou a empresa foi desativada
    for (const [modelo, id, dado, volta] of [
      ["usuario", "uC2", { perfilAcessoId: null }, { perfilAcessoId: "pCont1" }],
      ["usuario", "uC2", { email: "novo@contabil.exemplo" }, { email: "joao@contabil.exemplo" }],
      ["empresa", "e1", { ativo: false }, { ativo: true }],
    ] as const) {
      await prisma[modelo].update({ where: { id }, data: dado });
      expect(await abrir(joao), JSON.stringify(dado)).toBe(410);
      await prisma[modelo].update({ where: { id }, data: volta });
    }

    // O link de antes, um só para todos: para quando um dos que receberam perde o acesso
    const antigo = randomBytes(32).toString("base64url");
    await prisma.pacoteContadorEnvio.update({ where: { id: r.d.envio.id }, data: { tokenHash: createHash("sha256").update(antigo).digest("hex") } });
    expect(await abrir(antigo)).toBe(410);
    await prisma.usuario.update({ where: { id: "uC1" }, data: { ativo: true } });
    expect(await abrir(antigo)).toBe(200);
  }, 120_000);

  it("e-mail da empresa não configurado, mês inválido ou futuro: recusa sem montar", async () => {
    correio.configurado = false;
    expect(await enviar("2026-11")).toMatchObject({ status: 409, d: { erro: expect.stringContaining("e-mail da empresa") } });
    correio.configurado = true;
    expect((await enviar("2026-13")).status).toBe(400);
    expect((await enviar("abc")).status).toBe(400);
    expect(await enviar("2099-01")).toMatchObject({ status: 400, d: { erro: expect.stringContaining("já começou") } });
    expect((await baixar("2099-01")).status).toBe(400);
    expect(correio.enviados).toEqual([]);
  });

  it("permissão: sem Configurações › Gerenciar, 403; com ela mas sem ver o financeiro e o fiscal, 403; o contador, 403", async () => {
    como("uX", "e1", montarPermissoes({ financeiro: ["visualizar"] }));
    expect((await enviar("2026-11")).status).toBe(403);
    como("uY", "e1", montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] }));
    const r = await enviar("2026-11");
    expect(r).toMatchObject({ status: 403, d: { erro: expect.stringContaining("financeiro e fiscal") } });
    expect((await baixar("2026-11")).status).toBe(403);
    como("uC1", "e1", PRESETS.CONTADOR);
    expect((await rota.GET()).status).toBe(403);
  });

  it("NF-e de produto emitida, nota cancelada depois do mês e nota de fora do Frivo: no pacote certo ou no aviso", async () => {
    const nfe = (id: string, numero: number, extra: object = {}) => ({
      id, empresaId: "e1", clienteId: "c1", origem: "AVULSA", ambiente: "PRODUCAO", status: "CONCLUIDO", naturezaNome: "Venda", serie: 1, numero,
      destCpfCnpj: "12345678000190", destNome: "Cliente A", destIndicadorIe: 9, destUf: "SP", valorProdutos: 100, valorTotal: 100, plugnotasId: `pn-${id}`,
      criadoEm: new Date("2026-10-10T13:00:00Z"), autorizadaEm: new Date("2026-10-10T13:00:00Z"), ...extra,
    });
    await prisma.notaFiscalProduto.createMany({ data: [
      nfe("p12", 12),
      nfe("p13", 13, { status: "CANCELADO", canceladaEm: new Date("2026-10-20T13:00:00Z") }),
      nfe("p14", 14, { status: "REJEITADO", autorizadaEm: null, plugnotasId: null }),
      nfe("p15", 15, { ambiente: "HOMOLOGACAO" }),
      nfe("p11", 11, { status: "CANCELADO", autorizadaEm: new Date("2026-09-28T13:00:00Z"), criadoEm: new Date("2026-09-28T13:00:00Z"), canceladaEm: new Date("2026-10-02T13:00:00Z") }),
      { ...nfe("p90", 90), empresaId: "e2", clienteId: "c2" },
    ] });
    // NFS-e autorizada em setembro e cancelada em outubro (01/10 00h30 em Brasília)
    await prisma.notaFiscal.create({ data: {
      id: "n098", empresaId: "e1", clienteId: "c1", numero: "98", status: "CANCELADO", autorizadaEm: new Date("2026-09-15T13:00:00Z"), canceladaEm: new Date("2026-10-01T03:30:00Z"),
      plugnotasId: "pn-n098", origem: "AVULSA", ambiente: "PRODUCAO", grupo: "g", discriminacao: "Serviço", valorServicos: 100, tomadorCpfCnpj: "12345678000190", tomadorNome: "Cliente A",
    } });
    const pastas = (z: Record<string, Buffer>) => Object.keys(z).filter((n) => n.startsWith("notas-emitidas/")).sort();
    try {
      const z = lerZip(new Uint8Array(await (await baixar("2026-10")).arrayBuffer()));
      expect(pastas(z)).toEqual([
        "notas-emitidas/canceladas-no-mes/cancelamento-001-000000011.xml", "notas-emitidas/canceladas-no-mes/danfe-001-000000011-cancelada.pdf",
        "notas-emitidas/canceladas-no-mes/nfe-001-000000011-cancelada.xml",
        "notas-emitidas/canceladas-no-mes/nfse-98-cancelada.pdf", "notas-emitidas/canceladas-no-mes/nfse-98-cancelada.xml",
        "notas-emitidas/nfe/cancelamento-001-000000013.xml", "notas-emitidas/nfe/danfe-001-000000012.pdf", "notas-emitidas/nfe/danfe-001-000000013-cancelada.pdf",
        "notas-emitidas/nfe/nfe-001-000000012.xml", "notas-emitidas/nfe/nfe-001-000000013-cancelada.xml",
      ].sort());
      expect(z["notas-emitidas/nfe/nfe-001-000000012.xml"].toString()).toBe("xml de pn-p12");
      const leia = z["LEIA-ME.txt"].toString();
      expect(leia).toContain("NF-e de produto emitidas no mês (2)");
      expect(leia).toContain("notas de meses anteriores canceladas neste mês (2)");
      expect(leia).not.toContain("ainda não é feita");
      expect(leia).not.toContain("Ficou de fora");
      expect(leia).toContain("Uma NF-e do mês sem autorização");
      expect(leia).toContain("Uma nota emitida em homologação, sem valor fiscal");
      expect(leia).toContain("2 notas de meses anteriores foram canceladas neste mês");
      // No mês de origem ela segue na pasta dele, e não se repete como cancelada depois
      const set = lerZip(new Uint8Array(await (await baixar("2026-09")).arrayBuffer()));
      expect(pastas(set).some((n) => n.includes("canceladas-no-mes"))).toBe(false);
      expect(pastas(set)).toContain("notas-emitidas/nfse/nfse-98-cancelada.xml");
      expect(plug.pedidos.some((p) => p.startsWith("pn-p15") || p.startsWith("pn-p90"))).toBe(false);
    } finally {
      await prisma.notaFiscalProduto.deleteMany();
      await prisma.notaFiscal.deleteMany({ where: { id: "n098" } });
    }
  });

  it("mensalidade do mês sem fatura: avisa a prevista que o Faturar o mês cobra, também do contrato encerrado", async () => {
    const { conferenciaDoMes } = await import("@/lib/contador/fechamento-server");
    const contrato = (id: string, dados: object, conta: object = {}) => prisma.contrato.create({ data: {
      id, empresaId: "e1", clienteId: "c1", numero: id, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: new Date("2026-01-01"), criadoEm: new Date("2026-01-02T12:00:00Z"), valorMensal: 450, ...dados,
      contasReceber: { create: { empresaId: "e1", clienteId: "c1", numero: `${id}/202608`, descricao: "Mensalidade", valor: 450, dataVencimento: new Date("2026-08-31"), refAno: 2026, refMes: 8, status: "PREVISTO", ...conta } },
    } });
    const ids = ["ctM", "ctAuto", "ctPago", "ctCanc", "ctSet", "ctEnc", "ctSusp", "ctEncPago"];
    try {
      expect((await conferenciaDoMes("e1", "2026-08")).mensalidadesAFaturar).toBe(0);
      await contrato("ctM", {});
      await contrato("ctAuto", { faturamentoAutomatico: true }); // a rotina diária cobra
      await prisma.faturamentoContratoExecucao.create({ data: { empresaId: "e1", contratoId: "ctAuto", refAno: 2026, refMes: 8 } }); // está na fila dela
      await contrato("ctPago", {}, { status: "RECEBIDO" });
      await contrato("ctCanc", { status: "CANCELADO" });
      await contrato("ctSet", {}, { refMes: 9 });
      expect((await conferenciaDoMes("e1", "2026-08")).mensalidadesAFaturar).toBe(1);
      expect((await conferenciaDoMes("e2", "2026-08")).mensalidadesAFaturar).toBe(0);
      // Faturada: a cobrança passa a ser da fatura e o aviso sai
      const m = await prisma.medicao.create({ data: { id: "mM", empresaId: "e1", clienteId: "c1", numero: "mM", tokenPublico: "tok-mM", status: "PC_RECEBIDO" } });
      await prisma.contaReceber.updateMany({ where: { contratoId: "ctM" }, data: { medicaoId: m.id } });
      expect((await conferenciaDoMes("e1", "2026-08")).mensalidadesAFaturar).toBe(0);
      // Encerrado ou suspenso com a parcela do mês em aberto: ela continua a faturar. A recebida, não
      await contrato("ctEnc", { status: "ENCERRADO", dataFim: new Date("2026-08-31") });
      await contrato("ctSusp", { status: "SUSPENSO", faturamentoAutomatico: true });
      await contrato("ctEncPago", { status: "ENCERRADO" }, { status: "RECEBIDO" });
      expect((await conferenciaDoMes("e1", "2026-08")).mensalidadesAFaturar).toBe(2);
    } finally {
      await prisma.contaReceber.deleteMany({ where: { contratoId: { in: ids } } });
      await prisma.medicao.deleteMany({ where: { id: "mM" } });
      await prisma.contrato.deleteMany({ where: { id: { in: ids } } });
    }
  });

  it("mensalidade sem fatura do contrato automático ativo: conta a que a rotina diária não vai mais cobrar", async () => {
    const { conferenciaDoMes } = await import("@/lib/contador/fechamento-server");
    const auto = (id: string, dia = 5, conta: object = {}) => prisma.contrato.create({ data: {
      id, empresaId: "e1", clienteId: "c1", numero: id, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", faturamentoAutomatico: true, dataInicio: new Date("2026-01-01"), criadoEm: new Date("2026-01-02T12:00:00Z"), valorMensal: 450, diaFaturamento: dia,
      contasReceber: { create: { empresaId: "e1", clienteId: "c1", numero: `${id}/202608`, descricao: "Mensalidade", valor: 450, dataVencimento: new Date("2026-08-31"), refAno: 2026, refMes: 8, status: "PREVISTO", ...conta } },
    } });
    const execucao = (contratoId: string, situacao: string) => prisma.faturamentoContratoExecucao.create({ data: { empresaId: "e1", contratoId, refAno: 2026, refMes: 8, situacao: situacao as any } });
    const quantas = async (dia: string) => (await conferenciaDoMes("e1", "2026-08", new Date(`${dia}T15:00:00Z`))).mensalidadesAFaturar;
    const ids = ["aLigado", "aFila", "aCancelado", "aPago", "aDia31"];
    try {
      await auto("aLigado"); // ligado depois do mês: nenhuma execução
      // Em agosto, a rotina ainda cobra; depois que o mês passa, não volta nele
      expect([await quantas("2026-08-20"), await quantas("2026-09-02"), await quantas("2026-09-20")]).toEqual([0, 1, 1]);
      await auto("aFila"); await execucao("aFila", "PENDENCIA");
      await auto("aCancelado"); await execucao("aCancelado", "CANCELADA");
      await auto("aPago", 5, { status: "RECEBIDO" });
      expect([await quantas("2026-08-20"), await quantas("2026-09-20")]).toEqual([1, 2]);
      // Dia 31 que a rotina não viu: até o dia 3 ela recupera; depois, não
      await auto("aDia31", 31);
      await prisma.$executeRaw`UPDATE contratos SET atualizado_em = '2026-08-01' WHERE id = 'aDia31'`;
      expect([await quantas("2026-09-03"), await quantas("2026-09-04")]).toEqual([2, 3]);
      expect((await conferenciaDoMes("e2", "2026-08", new Date("2026-09-20T15:00:00Z"))).mensalidadesAFaturar).toBe(0);
    } finally {
      await prisma.contaReceber.deleteMany({ where: { contratoId: { in: ids } } });
      await prisma.contrato.deleteMany({ where: { id: { in: ids } } });
    }
  });

  it("mensalidade sem fatura de mês anterior à entrada do contrato no Frivo: não conta, como no Faturar o mês", async () => {
    const { conferenciaDoMes } = await import("@/lib/contador/fechamento-server");
    const { aFaturarDoMes } = await import("@/lib/faturamento/faturar-mes-server");
    // Começou em janeiro no sistema anterior e entrou no Frivo em setembro: as parcelas de julho a setembro nasceram previstas
    const contrato = (id: string, criadoEm: string, dados: object = {}) => prisma.contrato.create({ data: {
      id, empresaId: "e1", clienteId: "c1", numero: id, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: new Date("2026-01-01"), criadoEm: new Date(criadoEm), valorMensal: 450, diaFaturamento: 5, ...dados,
      contasReceber: { create: [7, 8, 9].map((mes) => ({ empresaId: "e1", clienteId: "c1", numero: `${id}/20260${mes}`, descricao: "Mensalidade", valor: 450, dataVencimento: new Date(`2026-0${mes}-28`), refAno: 2026, refMes: mes, status: "PREVISTO" as const })) },
    } });
    const quantas = async (mes: string) => (await conferenciaDoMes("e1", mes, new Date("2026-10-20T15:00:00Z"))).mensalidadesAFaturar;
    const meses = async () => [await quantas("2026-07"), await quantas("2026-08"), await quantas("2026-09")];
    const ids = ["vAuto", "vMao", "vSusp", "vVirada", "vAntigo"];
    try {
      // 01/09 à 0h30 em Brasília: agosto é anterior à entrada, setembro não
      await contrato("vAuto", "2026-09-01T03:30:00Z", { faturamentoAutomatico: true });
      expect(await meses()).toEqual([0, 0, 1]);
      await contrato("vMao", "2026-09-10T12:00:00Z");
      await contrato("vSusp", "2026-09-10T12:00:00Z", { status: "SUSPENSO", faturamentoAutomatico: true });
      expect(await meses()).toEqual([0, 0, 3]);
      // 31/08 às 23h30 em Brasília, já setembro em UTC: agosto é o mês da entrada
      await contrato("vVirada", "2026-09-01T02:30:00Z");
      expect(await meses()).toEqual([0, 1, 4]);
      // O contrato que já estava no Frivo continua a avisar em todos os meses
      await contrato("vAntigo", "2026-01-02T12:00:00Z", { faturamentoAutomatico: true });
      expect(await meses()).toEqual([1, 2, 5]);
      // A mesma regra do Faturar o mês: as que o aviso não conta são as que a tela manda conferir
      const agosto = (await aFaturarDoMes("e1", { ano: 2026, mes: 8 })).clientes.flatMap((c) => c.linhas).filter((l) => ids.includes(l.id));
      expect(agosto.filter((l) => l.conferir).map((l) => l.id).sort()).toEqual(["vAuto", "vMao", "vSusp"]);
      expect(agosto.filter((l) => !l.conferir).map((l) => l.id).sort()).toEqual(["vAntigo", "vVirada"]);
    } finally {
      await prisma.contaReceber.deleteMany({ where: { contratoId: { in: ids } } });
      await prisma.contrato.deleteMany({ where: { id: { in: ids } } });
    }
  });

  it("receita do mês sem NFS-e e mês reaberto depois do envio: o aviso antes de enviar, e some quando se resolve", async () => {
    const { conferenciaDoMes } = await import("@/lib/contador/fechamento-server");
    const agosto = async (empresaId = "e1") => {
      const { faturasSemNota, mensalidadesSemNota, enviadoAntesDeReabrir } = await conferenciaDoMes(empresaId, "2026-08");
      return { faturasSemNota, mensalidadesSemNota, enviadoAntesDeReabrir };
    };
    const NADA = { faturasSemNota: 0, mensalidadesSemNota: 0, enviadoAntesDeReabrir: false };
    const fatura = (id: string, extra: object, conta: object) => prisma.medicao.create({ data: {
      id, empresaId: "e1", clienteId: "c1", numero: id, tokenPublico: `tok-${id}`, status: "PC_RECEBIDO", ...extra,
      contasReceber: { create: { empresaId: "e1", clienteId: "c1", numero: `CR-${id}`, descricao: "Serviço", valor: 1500, dataVencimento: new Date("2026-09-10"), status: "A_RECEBER", ...conta } },
    } });
    const contrato = (id: string, emitirNfseAuto: boolean) => prisma.contrato.create({ data: {
      id, empresaId: "e1", clienteId: "c1", numero: id, tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01"), emitirNfseAuto, faturamentoAutomatico: true, valorMensal: 990,
      contasReceber: { create: { empresaId: "e1", clienteId: "c1", numero: `${id}/202608`, descricao: "Mensalidade", valor: 990, dataVencimento: new Date("2026-08-05"), refAno: 2026, refMes: 8, status: "RECEBIDO" } },
      execucoesFaturamento: { create: { empresaId: "e1", refAno: 2026, refMes: 8, situacao: "CANCELADA", erro: "Já cobrado na conta." } },
    } });
    try {
      expect(await agosto()).toEqual(NADA);
      await fatura("m1", {}, { dataCompetencia: new Date("2026-08-31"), status: "PREVISTO" }); // de agosto, prevista para setembro: conta (está na DRE)
      await fatura("m2", {}, { dataCompetencia: new Date("2026-09-01") }); // de setembro
      await fatura("m3", { nfNumero: "300" }, { dataCompetencia: new Date("2026-08-10") }); // com a nota
      await fatura("m4", {}, { dataCompetencia: new Date("2026-08-10"), status: "CANCELADO" }); // cobrança cancelada
      await contrato("ctA", true);
      await contrato("ctB", false); // sem NFS-e automática: nada prometido
      expect(await agosto()).toEqual({ ...NADA, faturasSemNota: 1, mensalidadesSemNota: 1 });
      expect(await agosto("e2")).toEqual(NADA);

      // Enviado, reaberto depois: o contador tem os arquivos de antes. Enviado de novo, o aviso sai
      const envio = (criadoEm: string, situacao = "ENVIADO") => prisma.pacoteContadorEnvio.create({ data: { empresaId: "e1", competencia: "2026-08", situacao, criadoEm: new Date(criadoEm) } });
      await envio("2026-09-02T12:00:00Z");
      expect((await agosto()).enviadoAntesDeReabrir).toBe(false);
      await prisma.financeiroFechamento.create({ data: { empresaId: "e1", competencia: "2026-08", acao: "REABRIR", motivo: "Nota cancelada", usuarioNome: "Marina", criadoEm: new Date("2026-09-05T12:00:00Z") } });
      expect((await agosto()).enviadoAntesDeReabrir).toBe(true);
      await envio("2026-09-06T12:00:00Z", "FALHOU");
      expect((await agosto()).enviadoAntesDeReabrir).toBe(true);
      // O LEIA-ME do pacote novo não pede para enviar de novo
      const leia = lerZip(new Uint8Array(await (await baixar("2026-08")).arrayBuffer()))["LEIA-ME.txt"].toString();
      expect(leia).toContain("Uma fatura do mês sem NFS-e");
      expect(leia).toContain("Uma mensalidade recebida antes do faturamento, sem NFS-e");
      expect(leia).not.toContain("reaberto depois");
      await envio("2026-09-07T12:00:00Z");
      expect((await agosto()).enviadoAntesDeReabrir).toBe(false);
    } finally {
      await prisma.contaReceber.deleteMany();
      await prisma.medicao.deleteMany();
      await prisma.contrato.deleteMany();
      await prisma.financeiroFechamento.deleteMany();
      await prisma.pacoteContadorEnvio.deleteMany({ where: { competencia: "2026-08" } });
    }
  });

  it("multiempresa: a outra empresa vê só o histórico dela e o pacote dela só tem as notas dela", async () => {
    como("uAdm2", "e2", GERENTE, "ADMIN");
    expect((await (await rota.GET()).json()).envios).toEqual([]);
    const z = lerZip(new Uint8Array(await (await baixar("2026-11")).arrayBuffer()));
    expect(Object.keys(z).filter((n) => n.startsWith("notas-")).sort()).toEqual(["notas-emitidas/nfse/nfse-900.pdf", "notas-emitidas/nfse/nfse-900.xml", "notas-recebidas/nfse/nfse-88.xml"]);
    expect(z["LEIA-ME.txt"].toString()).toContain("NFS-e recebida 88 (PDF): não disponível");
  });
});
