/**
 * NOTAS RECEBIDAS PR3 — as NF-e recebidas (Distribuição DF-e) e a manifestação, com o servidor e as rotas reais num
 * PostgreSQL real; o PlugNotas é substituído só nas funções de rede:
 *  - a busca traz o resumo (sem XML) e a nota completa (baixa o XML); a nota em que a empresa é só a transportadora,
 *    a denegada e a de outro modelo não entram; a cancelada entra cancelada; nunca duas vezes;
 *  - o XML completo que chega depois da ciência completa a nota na busca seguinte (de outro destinatário, ela sai);
 *  - quem ligou a busca antes do PR3 tem a NF-e ligada uma vez; se o PlugNotas recusar, as NFS-e seguem com o aviso;
 *  - manifestar: Financeiro › Fiscal; empresa da sessão; cancelada, fora do prazo, sem justificativa = recusa; fica
 *    "enviada" até a busca conferir a resposta; erro do PlugNotas devolve a nota como estava;
 *  - a tela: as abas NFS-e e NF-e com o número de cada uma, a manifestação e o PDF (DANFE) pela chave.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/notas-recebidas-nfe-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_notas_recebidas_nfe_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const fixture = (nome: string) => readFileSync(path.join(__dirname, "fixtures/nfe", nome), "utf8");

const CNPJ_E1 = "12345678000190"; // o destinatário das NF-e de exemplo
const CNPJ_E2 = "98765432000110";
// As chaves das NF-e de exemplo (fixtures/nfe)
const K4610 = "35261111222333000181550010000046101000046103";
const K4800 = "35261133444555000162550010000048001000336004";
const K4855 = "35261133444555000162550010000048551000339850";
/** Uma chave válida qualquer (o DV calculado), modelo 55 ou 65 */
async function chaveValidaCom(numero: number, modelo = "55") {
  const { dvChave } = await import("@/lib/compras/nfe");
  const base = `3526115566677700018${8}${modelo}001${String(numero).padStart(9, "0")}1${String(numero).padStart(8, "0")}`;
  return base + dvChave(base);
}

const pn = vi.hoisted(() => ({
  destinadas: {} as Record<string, unknown[]>, // cnpj → o que a busca devolve
  xmls: {} as Record<string, string>, // chave → o XML completo, quando já disponível
  statusManifestacao: {} as Record<string, unknown>,
  falhaManifestar: null as null | { status: number; msg: string },
  falhaLigar: null as null | { status: number; msg: string },
  chamadas: [] as string[],
}));

vi.mock("@/lib/nfse/plugnotas", async (original) => {
  const mod = await original<typeof import("@/lib/nfse/plugnotas")>();
  return {
    ...mod,
    ambienteDisponivel: () => true,
    listarNfseRecebidas: vi.fn(async () => ({ notas: [], proxima: null })),
    listarNfeDestinadas: vi.fn(async (_amb: string, cnpj: string, p: { dataInicial: string; dataFinal: string }) => {
      pn.chamadas.push(`destinadas ${cnpj} ${p.dataInicial} ${p.dataFinal}`);
      // A data do filtro (aqui, o dia da emissão) dentro do período
      const dia = (n: unknown) => String((n as { dataEmissao?: string }).dataEmissao ?? "").slice(0, 10);
      return { notas: (pn.destinadas[cnpj] ?? []).filter((n) => dia(n) >= p.dataInicial && dia(n) <= p.dataFinal), proxima: null };
    }),
    baixarNfeRecebida: vi.fn(async (_amb: string, tipo: string, chave: string) => {
      pn.chamadas.push(`baixar ${tipo} ${chave}`);
      const xml = pn.xmls[chave];
      if (!xml) throw new mod.ErroPlugNotas("XML da nota ainda não disponível", 422);
      return tipo === "pdf"
        ? { bytes: new TextEncoder().encode(`%PDF-danfe ${chave}`), contentType: "application/pdf" }
        : { bytes: new TextEncoder().encode(xml), contentType: "application/xml" };
    }),
    manifestarNfe: vi.fn(async (_amb: string, chave: string, operacao: string, justificativa?: string | null) => {
      pn.chamadas.push(`manifestar ${chave} ${operacao}${justificativa ? ` ${justificativa}` : ""}`);
      if (pn.falhaManifestar) throw new mod.ErroPlugNotas(pn.falhaManifestar.msg, pn.falhaManifestar.status);
    }),
    consultarManifestacaoNfe: vi.fn(async (_amb: string, chave: string) => {
      pn.chamadas.push(`status ${chave}`);
      return pn.statusManifestacao[chave] ?? null;
    }),
  };
});
vi.mock("@/lib/nfse/emitente-server", async (original) => {
  const mod = await original<typeof import("@/lib/nfse/emitente-server")>();
  const { ErroPlugNotas } = await import("@/lib/nfse/plugnotas");
  return {
    ...mod,
    ligarBuscaRecebidasNoEmitente: vi.fn(async (empresaId: string, o: { nfe?: boolean } = {}) => {
      pn.chamadas.push(`ligar ${empresaId} nfe=${o.nfe ?? true}`);
      if (pn.falhaLigar && (o.nfe ?? true)) throw new ErroPlugNotas(pn.falhaLigar.msg, pn.falhaLigar.status);
    }),
  };
});

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const FISCAL = montarPermissoes({ financeiro: ["visualizar", "fiscal"] });
const SO_VER = montarPermissoes({ financeiro: ["visualizar"] });
const logar = (permissoes: Permissoes = FISCAL, empresaId = "e1") => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "x", email: "x@x.com", empresaId, empresaNome: "x", role: "OPERADOR", permissoes } };
};

async function chamar(rota: string, metodo: string, o: { params?: Record<string, string>; query?: string; corpo?: unknown } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${o.query ?? ""}`, {
    method: metodo, ...(o.corpo !== undefined ? { body: JSON.stringify(o.corpo), headers: { "Content-Type": "application/json" } } : {}),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(o.params ?? {}) });
  const texto = await res.text();
  return { status: res.status, texto, headers: res.headers, json: (() => { try { return JSON.parse(texto); } catch { return null; } })() };
}

/** Como o PlugNotas devolve a nota destinada (o resumo não traz destinatário nem itens) */
const destinada = (chave: string, o: Record<string, unknown> = {}) => ({
  chave, status: "CONCLUIDO", dataEmissao: "2026-12-10T10:00:00-03:00", total: { valorNfe: 829.1 },
  emitente: { cpfCnpj: chave.slice(6, 20), razaoSocial: "Fornecedor de Peças Ltda" }, natureza: "VENDA DE MERCADORIA",
  xmlCompleto: false, manifestacao: [{ operacao: "CIENCIADAOPERACAO", status: "CONCLUIDO", data: "2026-12-10T14:00:00.000Z" }], ...o,
});

describe.skipIf(!URL_PG)("Notas recebidas: NF-e da SEFAZ e manifestação (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/notas-recebidas/servidor");
  const AGORA = new Date("2026-12-21T15:00:00Z");
  const buscar = async (empresaId = "e1") => {
    vi.useFakeTimers({ now: AGORA, toFake: ["Date"] });
    try { return await srv.buscarRecebidas(empresaId); } finally { vi.useRealTimers(); }
  };
  const nota = (chave: string, empresaId = "e1") => prisma.notaRecebida.findFirst({ where: { empresaId, chave } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/notas-recebidas/servidor");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Ltda", cnpj: CNPJ_E1, email: "a@x.com" },
      { id: "e2", nome: "Outra Ltda", cnpj: CNPJ_E2, email: "b@x.com" },
    ] });
    const valido = new Date("2027-10-01T00:00:00Z");
    // e1 ligou a busca já com a NF-e; e2 ligou antes do PR3 (sem a data da NF-e)
    await prisma.empresaFiscal.createMany({ data: [
      { empresaId: "e1", ambiente: "HOMOLOGACAO", emitenteCnpj: CNPJ_E1, emitenteAmbiente: "HOMOLOGACAO", certificadoId: "c1", certificadoValidoAte: valido,
        status: "ATIVO", recebidasAtiva: true, recebidasAtivadaEm: new Date("2026-12-01T12:00:00Z"), recebidasNfeEm: new Date("2026-12-01T12:00:00Z") },
      { empresaId: "e2", ambiente: "HOMOLOGACAO", emitenteCnpj: CNPJ_E2, emitenteAmbiente: "HOMOLOGACAO", certificadoId: "c2", certificadoValidoAte: valido,
        status: "ATIVO", recebidasAtiva: true, recebidasAtivadaEm: new Date("2026-12-01T12:00:00Z") },
    ] });
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => { pn.chamadas = []; pn.falhaManifestar = null; pn.falhaLigar = null; });

  it("a busca: resumo sem XML, nota completa com XML, cancelada; transportadora, denegada e NFC-e não entram; nunca duas vezes", async () => {
    const transportadora = await chaveValidaCom(901);
    const denegada = await chaveValidaCom(902);
    const nfce = await chaveValidaCom(903, "65");
    pn.xmls[K4800] = fixture("nfe-4800-refrigas.xml");
    pn.destinadas[CNPJ_E1] = [
      destinada(K4610), // só o resumo: o número e a série saem da chave
      destinada(K4800, { xmlCompleto: true, destinatario: { cpfCnpj: CNPJ_E1 }, total: { valorNfe: 1453 }, emitente: { cpfCnpj: "33444555000162", razaoSocial: "REFRIGAS DISTRIBUIDORA DE GASES LTDA" } }),
      destinada(K4855, { status: "CANCELADO", total: { valorNfe: 2856 } }),
      destinada(transportadora, { destinatario: { cpfCnpj: "55666777000188" } }),
      destinada(denegada, { status: "DENEGADO" }),
      destinada(nfce),
    ];
    const r = await buscar();
    expect(r).toMatchObject({ ok: true, novas: 3, ignoradas: 3, incompleta: false });
    // A primeira busca das NF-e traz o mês atual e o anterior
    expect(pn.chamadas.filter((c) => c.startsWith("destinadas"))).toEqual([`destinadas ${CNPJ_E1} 2026-11-01 2026-12-01`, `destinadas ${CNPJ_E1} 2026-12-02 2026-12-21`]);
    expect(pn.chamadas).not.toContain(`ligar e1 nfe=true`);

    expect(await nota(K4610)).toMatchObject({
      tipo: "NFE", numero: "4610", serie: "1", emitenteCnpj: "11222333000181", emitenteNome: "Fornecedor de Peças Ltda",
      xmlCompleto: false, xml: null, situacaoFiscal: "AUTORIZADA", situacao: "A_INFORMAR", descricao: "VENDA DE MERCADORIA",
      manifestacao: "CIENCIA", manifestacaoSituacao: "REGISTRADA",
    });
    expect(Number((await nota(K4610)).valor)).toBe(829.1);
    const completa = await nota(K4800);
    expect(completa).toMatchObject({ xmlCompleto: true, emitenteNome: "REFRIGAS DISTRIBUIDORA DE GASES LTDA", numero: "4800" });
    expect(completa.xml).toContain(K4800);
    expect(await nota(K4855)).toMatchObject({ situacaoFiscal: "CANCELADA" });
    expect(await nota(transportadora)).toBeNull();
    // A NF-e não vira conta a pagar sozinha (Gerar e Vincular da NF-e chegam no PR4)
    expect(completa.contaPagarId).toBeNull();

    // De novo: nada novo; o resumo continua sem XML (o PlugNotas ainda não tem)
    pn.chamadas = [];
    const r2 = await buscar();
    expect(r2).toMatchObject({ ok: true, novas: 0 });
    expect(await prisma.notaRecebida.count({ where: { empresaId: "e1", tipo: "NFE" } })).toBe(3);
    expect(pn.chamadas).toContain(`baixar xml ${K4610}`);
  });

  it("o XML completo que chega depois completa a nota; de outro destinatário, a nota sai da lista", async () => {
    pn.xmls[K4610] = fixture("nfe-4610-frigelar.xml");
    const outra = await chaveValidaCom(910);
    await prisma.notaRecebida.create({ data: {
      empresaId: "e1", tipo: "NFE", chave: outra, ambiente: "HOMOLOGACAO", emitenteCnpj: "55666777000188", emitenteNome: "Transportes X",
      numero: "910", serie: "1", dataEmissao: new Date("2026-12-12T12:00:00Z"), valor: 100, xmlCompleto: false,
    } });
    // O XML de exemplo com a chave trocada e outro destinatário
    pn.xmls[outra] = fixture("nfe-4800-refrigas.xml").replaceAll(K4800, outra).replace(`<dest><CNPJ>${CNPJ_E1}`, "<dest><CNPJ>55666777000188");
    await buscar();
    const n = await nota(K4610);
    expect(n.xmlCompleto).toBe(true);
    expect(n.xml).toContain(K4610);
    expect(await nota(outra)).toBeNull();
  });

  it("quem ligou a busca antes do PR3: a NF-e é ligada uma vez; recusada, as NFS-e seguem com o aviso", async () => {
    pn.falhaLigar = { status: 400, msg: "Falha na validação do JSON de Empresa" };
    let r = await buscar("e2");
    expect(r.ok).toBe(true);
    expect(r.erro).toBe("As NF-e não foram buscadas: Falha na validação do JSON de Empresa");
    expect(await prisma.empresaFiscal.findUnique({ where: { empresaId: "e2" } })).toMatchObject({ recebidasNfeEm: null, recebidasErro: r.erro });
    expect(pn.chamadas.some((c) => c.startsWith("destinadas"))).toBe(false);

    pn.falhaLigar = null;
    pn.chamadas = [];
    r = await buscar("e2");
    expect(r).toMatchObject({ ok: true });
    expect(r.erro).toBeUndefined();
    expect(pn.chamadas[0]).toBe("ligar e2 nfe=true");
    const f = await prisma.empresaFiscal.findUnique({ where: { empresaId: "e2" } });
    expect(f.recebidasNfeEm).not.toBeNull();
    expect(f.recebidasErro).toBeNull();
    // Na seguinte, não liga de novo
    pn.chamadas = [];
    await prisma.empresaFiscal.update({ where: { empresaId: "e2" }, data: { recebidasBuscaEm: null } });
    await buscar("e2");
    expect(pn.chamadas.filter((c) => c.startsWith("ligar"))).toEqual([]);
  });

  it("manifestar: permissão, empresa, cancelada, justificativa; fica enviada até a resposta; erro do PlugNotas desfaz", async () => {
    const id4610 = (await nota(K4610)).id;
    const id4855 = (await nota(K4855)).id;
    const rota = "fiscal/recebidas/[id]/manifestar";

    logar(SO_VER);
    expect((await chamar(rota, "POST", { params: { id: id4610 }, corpo: { operacao: "CONFIRMACAO" } })).status).toBe(403);
    logar(FISCAL, "e2");
    expect((await chamar(rota, "POST", { params: { id: id4610 }, corpo: { operacao: "CONFIRMACAO" } })).status).toBe(404);
    logar();
    let r = await chamar(rota, "POST", { params: { id: id4610 }, corpo: { operacao: "CIENCIA" } });
    expect([r.status, r.json.erro]).toEqual([400, "Escolha a manifestação."]);
    r = await chamar(rota, "POST", { params: { id: id4855 }, corpo: { operacao: "CONFIRMACAO" } });
    expect([r.status, r.json.erro]).toEqual([409, "A nota foi cancelada pelo emitente."]);
    r = await chamar(rota, "POST", { params: { id: id4610 }, corpo: { operacao: "NAO_REALIZADA", justificativa: "curta" } });
    expect([r.status, r.json.erro]).toEqual([400, "Escreva a justificativa com pelo menos 15 caracteres."]);
    expect(pn.chamadas.filter((c) => c.startsWith("manifestar"))).toEqual([]);

    // O PlugNotas recusa: a nota volta ao que era, com o motivo
    pn.falhaManifestar = { status: 400, msg: "Certificado não encontrado para a empresa" };
    r = await chamar(rota, "POST", { params: { id: id4610 }, corpo: { operacao: "CONFIRMACAO" } });
    expect([r.status, r.json.erro]).toEqual([422, "Certificado não encontrado para a empresa"]);
    expect(await nota(K4610)).toMatchObject({ manifestacao: "CIENCIA", manifestacaoSituacao: "REGISTRADA", manifestacaoResposta: "Certificado não encontrado para a empresa" });

    // Operação não realizada, com a justificativa
    pn.falhaManifestar = null;
    r = await chamar(rota, "POST", { params: { id: id4610 }, corpo: { operacao: "NAO_REALIZADA", justificativa: "  Mercadoria devolvida na entrega  " } });
    expect(r.status).toBe(200);
    expect(pn.chamadas).toContain(`manifestar ${K4610} OPERACAONAOREALIZADA Mercadoria devolvida na entrega`);
    expect(await nota(K4610)).toMatchObject({ manifestacao: "NAO_REALIZADA", manifestacaoSituacao: "PROCESSANDO", manifestacaoJustificativa: "Mercadoria devolvida na entrega" });
    // Enquanto a SEFAZ não responde, outra é recusada
    r = await chamar(rota, "POST", { params: { id: id4610 }, corpo: { operacao: "CONFIRMACAO" } });
    expect([r.status, r.json.erro]).toEqual([409, "A manifestação enviada ainda está com a SEFAZ."]);

    // A busca confere: ainda processando (nada muda), depois registrada
    pn.statusManifestacao[K4610] = { operacao: "OPERACAONAOREALIZADA", status: "PROCESSANDO" };
    await buscar();
    expect((await nota(K4610)).manifestacaoSituacao).toBe("PROCESSANDO");
    pn.statusManifestacao[K4610] = { operacao: "OPERACAONAOREALIZADA", status: "CONCLUIDO", respostaSefaz: "Evento registrado e vinculado a NF-e", data: "2026-12-21T16:00:00.000Z" };
    await buscar();
    expect(await nota(K4610)).toMatchObject({ manifestacaoSituacao: "REGISTRADA", manifestacaoResposta: "Evento registrado e vinculado a NF-e" });
    r = await chamar(rota, "POST", { params: { id: id4610 }, corpo: { operacao: "CONFIRMACAO" } });
    expect([r.status, r.json.erro]).toEqual([409, "A nota já tem manifestação registrada: operação não realizada."]);
  });

  it("o prazo de 180 dias e duas manifestações ao mesmo tempo", async () => {
    const antiga = await chaveValidaCom(920);
    const nova = await chaveValidaCom(921);
    await prisma.notaRecebida.createMany({ data: [
      { empresaId: "e1", tipo: "NFE", chave: antiga, ambiente: "HOMOLOGACAO", emitenteCnpj: "55666777000188", emitenteNome: "Antiga", numero: "920", serie: "1", dataEmissao: new Date("2026-01-10T12:00:00Z"), valor: 10, xmlCompleto: false },
      { empresaId: "e1", tipo: "NFE", chave: nova, ambiente: "HOMOLOGACAO", emitenteCnpj: "55666777000188", emitenteNome: "Nova", numero: "921", serie: "1", dataEmissao: new Date(), valor: 10, xmlCompleto: false },
    ] });
    logar();
    const rota = "fiscal/recebidas/[id]/manifestar";
    let r = await chamar(rota, "POST", { params: { id: (await nota(antiga)).id }, corpo: { operacao: "DESCONHECIMENTO" } });
    expect([r.status, r.json.erro]).toEqual([409, "O prazo de 180 dias para a manifestação acabou."]);

    const id = (await nota(nova)).id;
    pn.chamadas = [];
    const [a, b] = await Promise.all([
      chamar(rota, "POST", { params: { id }, corpo: { operacao: "DESCONHECIMENTO" } }),
      chamar(rota, "POST", { params: { id }, corpo: { operacao: "CONFIRMACAO" } }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(pn.chamadas.filter((c) => c.startsWith("manifestar"))).toHaveLength(1);
    r = await chamar(rota, "POST", { params: { id }, corpo: { operacao: "CONFIRMACAO" } });
    expect(r.status).toBe(409);
  });

  it("a tela: as abas NFS-e e NF-e, a manifestação e o PDF (DANFE) pela chave", async () => {
    const nfe = await srv.carregarRecebidas("e1", { periodo: "todos", tipo: "nfe" }, AGORA);
    expect(nfe.filtros.tipo).toBe("NFE");
    expect(nfe.notas.every((n) => n.tipo === "NFE")).toBe(true);
    expect(nfe.porTipo.NFE).toBe(nfe.total);
    expect(nfe.nfeLigada).toBe(true);
    const n4855 = nfe.notas.find((n) => n.numero === "4855")!;
    expect(n4855.manifestacao).toMatchObject({ atual: "CIENCIA", bloqueio: "A nota foi cancelada pelo emitente." });
    const n4800 = nfe.notas.find((n) => n.numero === "4800")!;
    expect(n4800).toMatchObject({ temXml: true, temPdf: true, parecidas: [] });
    expect(n4800.manifestacao).toMatchObject({ atual: "CIENCIA", situacao: "REGISTRADA", bloqueio: null });
    // A aba NFS-e (a de sempre) não mostra as NF-e
    const nfse = await srv.carregarRecebidas("e1", { periodo: "todos" }, AGORA);
    expect(nfse.filtros.tipo).toBe("NFSE");
    expect(nfse.notas.some((n) => n.tipo === "NFE")).toBe(false);
    // Outra empresa não vê nada da e1
    expect((await srv.carregarRecebidas("e2", { periodo: "todos", tipo: "nfe" }, AGORA)).total).toBe(0);

    // O DANFE pela chave; o resumo ainda não tem PDF
    logar();
    const pdf = await chamar("fiscal/recebidas/[id]/arquivo", "GET", { params: { id: n4800.id }, query: "?tipo=pdf" });
    expect(pdf.status).toBe(200);
    expect(pdf.texto).toBe(`%PDF-danfe ${K4800}`);
    const resumo = await prisma.notaRecebida.findFirst({ where: { empresaId: "e1", numero: "921" } });
    expect((await chamar("fiscal/recebidas/[id]/arquivo", "GET", { params: { id: resumo.id }, query: "?tipo=pdf" })).status).toBe(404);
  });
});
