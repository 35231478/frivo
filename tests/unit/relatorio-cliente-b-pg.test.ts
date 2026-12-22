/**
 * Revisão do relatório ao cliente (REL-4453 / OS-4477), o que faltava, com as rotas reais, Prisma real e PostgreSQL
 * real (dados fictícios):
 *  - R12 o "Produto aplicado" (nome, fabricante, registro Anvisa, método) do material lançado com registro; nos tipos
 *    sem o modelo de higienização, só o da atividade (o padrão da empresa não entra);
 *  - R13 a conclusão e o próximo passo automáticos das situações; o escritório escreve outro (e volta ao automático
 *    em branco); a seção desligada some com os dois;
 *  - R15 o número do contrato na página e no PDF;
 *  - R16 o QR do equipamento na linha da tabela (dois "Auditório" no mesmo bloco);
 *  - R18 o "Responsável técnico" com o código de verificação: o RT do contrato, ou quem executou; a assinatura
 *    desenhada só a capturada, nunca a rubrica;
 *  - o editor do conteúdo devolve o automático (sem o token) e a atividade de outra empresa dá 404.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/relatorio-cliente-b-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesVazias } from "@/lib/permissoes";
import { textoDoPdf } from "./pmoc-pdf-util";
import sharp from "sharp";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_rel_cliente_b_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 120_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
// Relatório único (c): o link da atividade leva ao relatório da OS (tests/unit/relatorio-links-antigos-pg). Aqui se
// confere o documento da atividade, que continua sendo o do PDF até o passo (e) e a página quando não há para onde ir
vi.mock("@/lib/relatorio-os/destino-unico-server", async (orig) => ({ ...(await orig<object>()), destinoDoLinkDaAtividade: async () => null }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));
const logar = (empresaId: string) => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "Ana", email: "a@x.com", empresaId, role: "ADMIN", permissoes: permissoesVazias() } };
};

describe.skipIf(!URL_PG)("relatório ao cliente, o que faltava (PostgreSQL real)", () => {
  let prisma: any;
  const tk: Record<string, string> = {};

  const html = async (id: string) => {
    const { default: Pagina } = await import("@/app/(publico)/relatorio/atividade/[id]/page");
    return renderToStaticMarkup(await Pagina({ params: Promise.resolve({ id }), searchParams: Promise.resolve({ t: tk[id] }) })).replace(/<!-- -->/g, "");
  };
  const pdf = async (id: string) => {
    const { GET } = await import("@/app/(publico)/relatorio/atividade/[id]/pdf/route");
    const r = await GET(new NextRequest(`http://frivo.test/relatorio/atividade/${id}/pdf?t=${tk[id]}`), { params: Promise.resolve({ id }) });
    return textoDoPdf(new Uint8Array(await r.arrayBuffer()));
  };
  const conteudo = async (metodo: "GET" | "PUT", osId: string, atividadeId: string, corpo?: unknown) => {
    const mod = await import("@/app/api/ordens/[id]/atividades/[atividadeId]/relatorio-conteudo/route");
    const req = new NextRequest(`http://frivo.test/api/ordens/${osId}/atividades/${atividadeId}/relatorio-conteudo`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    const r: Response = await mod[metodo](req, { params: Promise.resolve({ id: osId, atividadeId }) });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const impressao = async (corpo: Record<string, unknown>) => {
    const { PUT } = await import("@/app/api/configuracoes/impressao-os/route");
    const { CONFIG_RELATORIO_PADRAO } = await import("@/lib/relatorio-os/config");
    const r = await PUT(new NextRequest("http://frivo.test/api/configuracoes/impressao-os", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...CONFIG_RELATORIO_PADRAO, ...corpo }) }));
    return r.status;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: e === "e1" ? "Clima Exemplo" : "Gelo Norte", cnpj: e === "e1" ? "11.111.111/0001-11" : "22.222.222/0001-22", email: `${e}@x.com` } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.com`, senha: "x" } });
    }
    // O padrão da higienização da empresa: vale só no tipo com o modelo de higienização
    await prisma.configuracao.create({ data: { empresaId: "e1", relatorioHigienizacao: { produto: "Padrão da empresa", fabricante: "Fábrica Padrão", registro: "0.0000", metodo: "Método padrão." } } });
    await prisma.configuracao.create({ data: { empresaId: "e2" } });
    const tec = (id: string, nome: string, crea: string | null = null, e = "e1") => prisma.tecnico.create({ data: { id, empresaId: e, nome, cpf: id, telefone: "1", email: `${id}@x.com`, crea } });
    await tec("t1", "Rafael Moura", "CFT 123"); await tec("t2", "Diego Santos"); await tec("tRT", "Lúcia Engenheira", "CREA-PE 1234");
    // A assinatura do Rafael, capturada antes das conclusões (fica congelada no relatório)
    const png = `data:image/png;base64,${(await sharp({ create: { width: 300, height: 100, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: Buffer.from('<svg width="300" height="100"><path d="M10 80 Q 80 10 150 60 T 290 30" stroke="black" stroke-width="4" fill="none"/></svg>') }]).png().toBuffer()).toString("base64")}`;
    await prisma.tecnicoAssinatura.create({ data: { empresaId: "e1", tecnicoId: "t1", url: png, criadoEm: new Date("2026-11-01T12:00:00Z") } });
    await prisma.tipoOs.createMany({ data: [
      { id: "th", empresaId: "e1", nome: "Higienização Química", modeloRelatorio: "HIGIENIZACAO" },
      { id: "tc", empresaId: "e1", nome: "Corretiva" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Exemplo", cpfCnpj: "33.333.333/0001-33" } });
    await prisma.cliente.create({ data: { id: "c2", empresaId: "e2", nome: "Outro", cpfCnpj: "44.444.444/0001-44" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Prédio principal" } });
    await prisma.contrato.create({ data: {
      id: "k1", empresaId: "e1", clienteId: "c1", numero: "CT-77/2026", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01"),
      responsavelTecnicoId: "tRT", artNumero: "ART-555",
    } });
    const os = (id: string, numero: string, extra: Record<string, unknown> = {}) => prisma.ordemServico.create({ data: { id, empresaId: "e1", numero, clienteId: "c1", unidadeId: "un1", criadoPorId: "u-e1", descricao: "x", status: "CONCLUIDA", ...extra } });
    await os("os1", "OS-4477", { contratoId: "k1" }); await os("os3", "OS-10"); await os("os4", "OS-11");
    await prisma.ordemServico.create({ data: { id: "osB", empresaId: "e2", numero: "OS-1", clienteId: "c2", criadoPorId: "u-e2", descricao: "x", status: "CONCLUIDA" } });

    const atividade = async (id: string, osId: string, tipoOsId: string, tecnicoId: string) => {
      const a = await prisma.atividadeOs.create({ data: {
        id, ordemServicoId: osId, empresaId: "e1", titulo: "Serviço", tipoOsId, tecnicoId, status: "CONCLUIDA",
        iniciadaEm: new Date("2026-12-04T11:12:00Z"), concluidaEm: new Date("2026-12-04T18:31:00Z"),
      } });
      tk[id] = a.tokenRelatorio;
    };
    await atividade("a1", "os1", "th", "t1"); await atividade("a3", "os3", "tc", "t1"); await atividade("a4", "os4", "tc", "t2");
    await prisma.atividadeOs.create({ data: { id: "aB", ordemServicoId: "osB", empresaId: "e2", titulo: "x", status: "CONCLUIDA" } });

    // a1: dois "Auditório" no mesmo bloco (cada um com o seu QR) e a sala dos professores parada
    const equip = async (id: string, sala: string, atividadeId: string, situacao: string, observacao: string | null = null, qr: string | null = null) => {
      await prisma.equipamento.create({ data: { id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", localizacao: sala, setor: "Bloco A" } });
      if (qr) await prisma.qrcode.create({ data: { empresaId: "e1", codigo: qr, equipamentoId: id } });
      await prisma.atividadeEquipamento.create({ data: { atividadeId, equipamentoId: id, feito: true, situacao, observacao } });
    };
    await equip("q1", "Auditório", "a1", "FUNCIONANDO", null, "QR-1520");
    await equip("q2", "Auditório", "a1", "FUNCIONANDO", null, "QR-1521");
    await equip("q3", "Sala dos professores", "a1", "PARADO", "Elétrica desativada.", "QR-1522");
    await equip("q4", "Recepção", "a3", "FUNCIONANDO");
    await equip("q5", "Diretoria", "a4", "FUNCIONANDO");

    // R12: o produto com registro lançado nas atividades a1 e a3 (a4 não tem nenhum)
    await prisma.produto.create({ data: { id: "pBac", empresaId: "e1", codigo: 1, nome: "Bactericida Fictício", unidade: "L", fabricante: "Química Exemplo", registro: "3.0000.0000.000-0" } });
    for (const [osId, atividadeId] of [["os1", "a1"], ["os3", "a3"]])
      await prisma.atividadeMaterial.create({ data: { empresaId: "e1", ordemServicoId: osId, atividadeId, produtoId: "pBac", descricao: "Bactericida Fictício", quantidade: 1, clientId: randomUUID() } });

    await Promise.all([
      import("@/app/(publico)/relatorio/atividade/[id]/page"), import("@/app/(publico)/relatorio/atividade/[id]/pdf/route"),
      import("@/app/api/ordens/[id]/atividades/[atividadeId]/relatorio-conteudo/route"), import("@/app/api/configuracoes/impressao-os/route"),
    ]);
  }, 240_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const CONCLUSAO = "2 equipamentos higienizados e funcionando. 1 parado: Sala dos professores, elétrica desativada.";
  const PROXIMO = "orçamento de reparo do equipamento parado";

  it("a página: produto aplicado, conclusão automática, contrato, QR na linha e o Responsável técnico do contrato", async () => {
    const h = await html("a1");
    // R12
    expect(h).toContain("Produto aplicado");
    expect(h).toMatch(/data-produto-campo="produto"[^>]*>.*Bactericida Fictício/);
    expect(h).toMatch(/Registro na Anvisa<\/dt><dd[^>]*>3\.0000\.0000\.000-0/);
    expect(h).not.toContain("Padrão da empresa"); // o material lançado vence o padrão
    // R13
    expect(h).toMatch(new RegExp(`data-conclusao="true" data-automatica="true">${CONCLUSAO}`));
    expect(h).toContain(`Próximo passo:</span> ${PROXIMO}`);
    // R15
    expect(h).toMatch(/data-contrato="true"><span[^>]*>Contrato:<\/span><span[^>]*>CT-77\/2026/);
    // R16: os dois Auditório, cada um com o seu QR na linha
    expect(h.match(/data-qr-linha="true">QR-152[01]</g)).toHaveLength(2);
    // R18: o RT do contrato, com o registro e a ART; o código de verificação junto; nada de rubrica
    const bloco = h.slice(h.indexOf("data-responsavel-tecnico"));
    expect(bloco).toContain("Responsável técnico");
    expect(bloco).toContain("Lúcia Engenheira");
    expect(bloco).toContain("CREA-PE 1234 · ART ART-555");
    expect(bloco).toContain("data-codigo-verificacao");
    expect(h).not.toContain("data-rubrica-executor");
    expect(h).not.toContain('data-secao="executadoPor"');
  });

  it("o PDF: o mesmo conteúdo", async () => {
    const t = await pdf("a1");
    for (const s of ["Produto aplicado", "REGISTRO NA ANVISA", "3.0000.0000.000-0", "CONTRATO", "CT-77/2026", "QR-1520", "QR-1521",
      CONCLUSAO, `Próximo passo: ${PROXIMO}`, "RESPONSÁVEL TÉCNICO", "Lúcia Engenheira", "CREA-PE 1234 · ART ART-555", "Código de verificação"]) expect(t, s).toContain(s);
    expect(t).not.toContain("EXECUTADO POR");
  });

  it("o editor: devolve o automático (sem o token); o texto do escritório vale e, em branco, volta o automático", async () => {
    logar("e1");
    const g = await conteudo("GET", "os1", "a1");
    expect(g.status).toBe(200);
    expect(g.json.conclusaoAutomatica).toEqual({ texto: CONCLUSAO, proximoPasso: PROXIMO });
    expect(JSON.stringify(g.json)).not.toContain(tk.a1);

    expect((await conteudo("PUT", "os1", "a1", { relatorioConclusao: "Serviço feito; a sala dos professores aguarda o eletricista." })).status).toBe(200);
    let h = await html("a1");
    expect(h).toContain("Serviço feito; a sala dos professores aguarda o eletricista.");
    expect(h).not.toContain(CONCLUSAO);
    expect(h).toContain(`Próximo passo:</span> ${PROXIMO}`); // cada campo por si
    expect(await pdf("a1")).toContain("Serviço feito; a sala dos professores aguarda o eletricista.");

    expect((await conteudo("PUT", "os1", "a1", { relatorioConclusao: "" })).status).toBe(200);
    h = await html("a1");
    expect(h).toContain(CONCLUSAO);

    // mudar a situação no editor muda o automático
    const r = await conteudo("PUT", "os1", "a1", { equipamentos: [{ equipamentoId: "q3", situacao: "FUNCIONANDO", necessidade: null }] });
    expect(r.json.conclusaoAutomatica).toEqual({ texto: "3 equipamentos higienizados e funcionando.", proximoPasso: null });
    await conteudo("PUT", "os1", "a1", { equipamentos: [{ equipamentoId: "q3", situacao: "PARADO", necessidade: null }] });

    // outra empresa: a mesma 404
    logar("e2");
    expect((await conteudo("GET", "os1", "a1")).status).toBe(404);
  });

  it("a seção 'Conclusão e próximo passo' desligada some com os dois (o automático também)", async () => {
    logar("e1");
    expect(await impressao({ conclusao: { ativo: false, cliente: false } })).toBe(200);
    expect(await html("a1")).not.toContain('data-secao-atividade="conclusao"');
    expect(await pdf("a1")).not.toContain(CONCLUSAO);
    expect(await impressao({})).toBe(200);
  });

  it("sem RT na OS: o Responsável técnico é quem executou, com a assinatura capturada; sem captura, nada no lugar", async () => {
    const com = await html("a3");
    const b3 = com.slice(com.indexOf("data-responsavel-tecnico"));
    expect(b3).toContain("Rafael Moura");
    expect(b3).toContain("CFT 123");
    expect(b3).toContain("data-assinatura-responsavel");
    const sem = await html("a4");
    const b4 = sem.slice(sem.indexOf("data-responsavel-tecnico"));
    expect(b4).toContain("Diego Santos");
    expect(b4).not.toContain("data-assinatura-responsavel");
    expect(sem).not.toContain("data-rubrica-executor");
    expect(sem).not.toContain("Contrato:");
  });

  it("R12 fora da higienização: o produto lançado com registro sai; sem nenhum, o padrão da empresa não entra", async () => {
    const com = await html("a3");
    expect(com).toContain("Produto aplicado");
    expect(com).toContain("Bactericida Fictício");
    const sem = await html("a4");
    expect(sem).not.toContain("data-produto-aplicado");
    expect(sem).not.toContain("Padrão da empresa");
    expect(await pdf("a4")).not.toContain("Produto aplicado");
  });
});
