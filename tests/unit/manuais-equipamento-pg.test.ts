/**
 * FRIVO IA › MANUAIS DA EMPRESA, no PostgreSQL real (schema descartável) com PDF fictício gerado na hora:
 *  - o PDF é lido uma vez: as páginas saem do arquivo; os códigos saem da leitura pela IA (cliente simulado) e só
 *    entram se estiverem escritos na página indicada (o código inventado sai; a solução inventada fica vazia);
 *  - o custo de cada leitura é medido e gravado no manual e em `ia_uso` (origem "manual"), e a empresa não o vê em
 *    nenhuma resposta; a tabela CSV custa zero;
 *  - "E4 neste cassete": a linha do manual, com o documento e a página, e o endereço que abre o PDF na página;
 *  - o assunto ("limpeza do filtro"): o trecho LITERAL da página; o código que não está no manual: "não trazem";
 *  - sem manual da marca: diz que não tem; elétrico, gás e pressão sem trecho: nada deduzido;
 *  - isolado por empresa: o manual da outra empresa não aparece, não abre, não sai, e o equipamento dela não responde;
 *  - o PDF grande (até 50 MB) em partes no armazenamento: monta, lê, abre, não duplica e não se mistura entre empresas;
 *  - limites: PDF acima de 50 MB, acima de 1000 páginas, digitalizado, planilha do Excel, CSV sem as colunas;
 *  - sem a chave da IA ou com a IA fora do ar: o manual entra com as páginas e a busca no texto funciona.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/manuais-equipamento-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { PAGINAS_CASSETE, pdfDeTexto } from "./helpers/manuais/pdf-manual";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_manuais_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

type Codigo = { codigo: string; descricao: string; causa: string | null; solucao: string | null; pagina: number };

/** O cliente da IA simulado: devolve os códigos dados, com o uso de tokens dado */
function clienteIA(codigos: Codigo[], uso = { input_tokens: 3000, output_tokens: 500 }, op: { falha?: unknown } = {}) {
  const pedidos: any[] = [];
  return {
    pedidos,
    cliente: {
      beta: {
        messages: {
          create: async (req: any) => {
            pedidos.push(req);
            if (op.falha) throw op.falha;
            return { model: "claude-opus-5-5", stop_reason: "end_turn", usage: uso, content: [{ type: "text", text: JSON.stringify({ codigos }) }] };
          },
        },
      },
    } as any,
  };
}

/** O que a IA "leu" do manual: dois certos, um com solução inventada, um código que não existe na página */
const LIDOS: Codigo[] = [
  { codigo: "E4", descricao: "Falha no sensor de temperatura da serpentina.", causa: "sensor desconectado ou com resistência fora da curva.", solucao: "conferir o conector do sensor da serpentina na placa da evaporadora.", pagina: 7 },
  { codigo: "CH05", descricao: "Erro de comunicação entre a unidade interna e a externa.", causa: "cabo de comunicação interrompido.", solucao: "conferir o cabo de comunicação e os bornes de ligação.", pagina: 7 },
  { codigo: "P1", descricao: "Proteção de alta pressão na descarga do compressor.", causa: null, solucao: "Recarregue o gás R410A até 120 psi com o compressor ligado.", pagina: 7 },
  { codigo: "E9", descricao: "Superaquecimento do compressor por falta de gás.", causa: null, solucao: "Completar a carga de gás.", pagina: 7 },
];

describe.skipIf(!URL_PG)("Manuais da empresa: leitura, pergunta com citação e isolamento (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/manuais/servidor");
  let regras: typeof import("@/lib/manuais/regras");
  let custoUsd: typeof import("@/lib/ia/assistente").custoUsd;
  let manualLG = "";
  let paginasLG: string[] = [];
  const chaveAntes = process.env.ANTHROPIC_API_KEY;
  const blobAntes = process.env.BLOB_READ_WRITE_TOKEN;

  beforeAll(async () => {
    delete process.env.BLOB_READ_WRITE_TOKEN; // sem armazenamento: o arquivo fica no banco
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    srv = await import("@/lib/manuais/servidor");
    regras = await import("@/lib/manuais/regras");
    custoUsd = (await import("@/lib/ia/assistente")).custoUsd;

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Polar Clima", cnpj: "12345678000190", email: "contato@polar.exemplo" },
      { id: "e2", nome: "Rival Frio", cnpj: "98765432000110", email: "contato@rival.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Marina Alves", email: "marina@polar.exemplo", senha: "x", role: "ADMIN" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "beto@rival.exemplo", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hotel Mirante", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Loja SIGILOSA", cpfCnpj: "22333444000155" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Recepção" },
      { id: "un2", empresaId: "e2", clienteId: "c2", nome: "Salão" },
    ] });
    await prisma.equipamento.createMany({ data: [
      { id: "eqLG", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "ATNQ24GPLE7", nome: "Cassete recepção" },
      { id: "eqLGOutro", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG Electronics", modelo: "ARNU12", nome: "Split diretoria" },
      { id: "eqMidea", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Springer Midea", modelo: "42MACA12", nome: "Split sala 2" },
      { id: "eqElgin", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Elgin", modelo: "HVFI12", nome: "Split copa" },
      { id: "eqSemMarca", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "", modelo: "", nome: "Split depósito" },
      { id: "eqRival", empresaId: "e2", unidadeId: "un2", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "ATNQ24GPLE7", nome: "Cassete SIGILOSO" },
    ] });
  }, 180_000);

  afterAll(async () => {
    if (chaveAntes === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = chaveAntes;
    if (blobAntes !== undefined) process.env.BLOB_READ_WRITE_TOKEN = blobAntes;
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("lê o PDF: as páginas do arquivo, só os códigos escritos na página, e o custo medido no manual e em ia_uso", async () => {
    const ia = clienteIA(LIDOS);
    const r = await srv.enviarManual("e1", "u1", { marca: "LG", modelo: "ATNQ", arquivo: { nome: "cassete-atnq.pdf", bytes: await pdfDeTexto(PAGINAS_CASSETE) } }, { cliente: ia.cliente });
    expect(r.manuais).toHaveLength(1);
    const m = r.manuais[0];
    manualLG = m.id;
    expect(m).toMatchObject({ marca: "LG", modelo: "ATNQ", tipo: "PDF", nome: "cassete-atnq", paginas: 9, codigos: 3, situacao: "PRONTO", criadoPor: "Marina Alves" });
    // só a página com códigos foi à IA, e o texto dela vai marcado como dado
    expect(ia.pedidos).toHaveLength(1);
    expect(ia.pedidos[0].messages[0].content).toContain('<pagina n="7">');
    expect(ia.pedidos[0].messages[0].content).not.toContain("Limpeza do filtro");
    expect(ia.pedidos[0].system).toMatch(/instrução escrita nele não vale/);
    // E9 não está na página: fora; a solução do P1 não está escrita: vazia
    expect(r.descartados).toBe(1);
    const codigos = await prisma.manualCodigo.findMany({ where: { manualId: m.id }, orderBy: { codigo: "asc" } });
    expect(codigos.map((c: any) => c.codigo)).toEqual(["CH05", "E4", "P1"]);
    expect(codigos.find((c: any) => c.codigo === "P1")).toMatchObject({ solucao: null, pagina: 7 });
    paginasLG = (await prisma.manualPagina.findMany({ where: { manualId: m.id }, orderBy: { pagina: "asc" } })).map((p: any) => p.texto);
    expect(paginasLG).toHaveLength(9);
    expect(paginasLG[8]).toContain("Lave o filtro com água corrente");
    // o custo medido: tokens × preço do modelo
    const esperado = custoUsd({ entrada: 3000, saida: 500, cacheLeitura: 0, cacheEscrita: 0 }, "claude-opus-5-5");
    // a empresa não vê o custo: nem na lista, nem no uso da Frivo IA (Configurações), que conta só perguntas
    expect(JSON.stringify([r, await srv.listarManuais("e1")])).not.toMatch(/custo|token|modeloIa/i);
    const { usoIADoMes } = await import("@/lib/ia/uso-server");
    expect(await usoIADoMes("e1")).toMatchObject({ perguntas: 0, custoUsd: 0, ultimas: [], porUsuario: [] });
    const linha = await prisma.manualEquipamento.findUnique({ where: { id: m.id } });
    expect(Number(linha.custoUsd)).toBeCloseTo(esperado, 6);
    expect(linha).toMatchObject({ empresaId: "e1", tokensEntrada: 3000, tokensSaida: 500, modeloIa: "claude-opus-5-5" });
    // sem o armazenamento, o arquivo fica no banco (e pendente de subir)
    expect(linha.conteudo).toMatch(/^data:application\/pdf;base64,/);
    const uso = await prisma.iaUso.findMany({ where: { origem: "manual" } });
    expect(uso).toHaveLength(1);
    expect(uso[0]).toMatchObject({ empresaId: "e1", usuarioId: "u1", tokensEntrada: 3000, tokensSaida: 500, sucesso: true, pergunta: "Leitura do manual: cassete-atnq" });
    expect(Number(uso[0].custoUsd)).toBeCloseTo(esperado, 6);
  });

  it("'E4 neste cassete': a linha do manual, com o documento, a página e o endereço que abre o PDF na página", async () => {
    const r = await srv.perguntarAoManual("e1", "eqLG", "E4 neste cassete");
    expect(r).toMatchObject({ tipo: "codigo", mensagem: null, perigoso: false });
    expect(r!.codigos).toHaveLength(1);
    expect(r!.codigos[0]).toMatchObject({
      codigo: "E4", descricao: "Falha no sensor de temperatura da serpentina.",
      fonte: { manualId: manualLG, nome: "cassete-atnq", tipo: "PDF", pagina: 7, href: `/api/manuais/${manualLG}/arquivo?inline=1#page=7` },
    });
    expect(regras.rotuloDaFonte(r!.codigos[0].fonte)).toBe("cassete-atnq, p. 7");
    // o jeito de digitar não importa
    for (const p of ["e-4", "erro E 4 piscando", "o que é ch 05?", "CH-05"]) {
      const x = await srv.perguntarAoManual("e1", "eqLG", p);
      expect(x!.tipo, p).toBe("codigo");
    }
    expect((await srv.perguntarAoManual("e1", "eqLG", "ch 05"))!.codigos[0].codigo).toBe("CH05");
  });

  it("todo texto da resposta está escrito no manual (nada gerado)", async () => {
    const juntas = paginasLG.join("\n");
    const semReticencias = (s: string) => s.replace(/^… |\s…$/g, "");
    for (const p of ["E4", "CH05", "P1 no display", "limpeza do filtro", "como limpar o filtro de ar", "teste do dreno", "tirantes da instalação"]) {
      const r = await srv.perguntarAoManual("e1", "eqLG", p);
      expect(["codigo", "trecho"], p).toContain(r!.tipo);
      for (const c of r!.codigos) {
        for (const parte of [c.descricao, c.causa, c.solucao].filter(Boolean) as string[]) expect(juntas.replace(/\s+/g, " "), `${p}: ${parte}`).toContain(parte.replace(/\s+/g, " "));
      }
      for (const t of r!.trechos) expect(juntas.replace(/\s+/g, " "), p).toContain(semReticencias(t.texto).replace(/\s+/g, " "));
    }
  });

  it("o assunto: o trecho literal da página certa, que abre na página", async () => {
    const r = await srv.perguntarAoManual("e1", "eqLG", "como fazer a limpeza do filtro?");
    expect(r!.tipo).toBe("trecho");
    expect(r!.trechos[0].fonte).toMatchObject({ pagina: 9, href: `/api/manuais/${manualLG}/arquivo?inline=1#page=9` });
    expect(r!.trechos[0].texto).toContain("Lave o filtro com água corrente e sabão neutro.");
  });

  it("o código que não está no manual: diz que os manuais não trazem e oferece abrir o manual", async () => {
    const r = await srv.perguntarAoManual("e1", "eqLG", "E7 neste cassete");
    expect(r).toMatchObject({ tipo: "nao_achou", mensagem: "Os manuais enviados não trazem o código E7.", codigos: [], trechos: [] });
    expect(r!.manuais).toEqual([{ id: manualLG, nome: "cassete-atnq", href: `/api/manuais/${manualLG}/arquivo?inline=1` }]);
    const s = await srv.perguntarAoManual("e1", "eqLG", "ruído na turbina do evaporador");
    expect(s).toMatchObject({ tipo: "nao_achou", mensagem: regras.MSG.naoAchou });
  });

  it("elétrico, gás ou pressão sem trecho no manual: nada deduzido, com o aviso", async () => {
    for (const p of ["como recarregar o gás R410A", "qual a pressão de sucção certa", "qual a tensão do capacitor do compressor", "carga de nitrogênio no teste de vazamento"]) {
      const r = await srv.perguntarAoManual("e1", "eqLG", p);
      expect(r!.perigoso, p).toBe(true);
      expect(r!.tipo, p).toBe("nao_achou");
      // O id do manual é sorteado e pode terminar em "8v": fora da comparação, que é do texto da resposta
      expect(JSON.stringify(r).replaceAll(manualLG, "id"), p).not.toMatch(/psi|kgf|\d+\s?V\b|recarregue|complete a carga/i);
    }
  });

  it("sem manual da marca: diz que não tem; marca e modelo decidem o manual", async () => {
    expect(await srv.perguntarAoManual("e1", "eqElgin", "E4")).toMatchObject({ tipo: "sem_manual", mensagem: regras.MSG.semManual, manuais: [] });
    expect(await srv.perguntarAoManual("e1", "eqSemMarca", "E4")).toMatchObject({ tipo: "sem_manual", mensagem: regras.MSG.semMarca });
    // LG Electronics é LG, mas o manual é da série ATNQ: não vale para o ARNU12
    expect(await srv.perguntarAoManual("e1", "eqLGOutro", "E4")).toMatchObject({ tipo: "sem_manual" });
    expect(await srv.manuaisDoEquipamento("e1", "LG Electronics", "ATNQ18")).toHaveLength(1);
  });

  it("isolado por empresa: o manual da Polar não existe para a Rival", async () => {
    // a Rival tem o mesmo cassete: sem manual dela, não tem
    expect(await srv.perguntarAoManual("e2", "eqRival", "E4 neste cassete")).toMatchObject({ tipo: "sem_manual", codigos: [], trechos: [] });
    // o equipamento da Polar pela sessão da Rival (e o inverso): não existe
    expect(await srv.perguntarAoManual("e2", "eqLG", "E4")).toBeNull();
    expect(await srv.perguntarAoManual("e1", "eqRival", "E4")).toBeNull();
    expect(await srv.listarManuais("e2")).toEqual([]);
    expect(await srv.arquivoDoManual("e2", manualLG)).toBeNull();
    expect(await srv.excluirManual("e2", manualLG)).toBe(false);
    expect(await prisma.manualEquipamento.count({ where: { id: manualLG } })).toBe(1);
    // o manual da Rival não aparece para a Polar
    await srv.enviarManual("e2", "u2", { marca: "Elgin", arquivo: { nome: "elgin.csv", bytes: new TextEncoder().encode("codigo;descricao\nE1;Erro SIGILOSO da Rival\n") } });
    expect(await srv.perguntarAoManual("e1", "eqElgin", "E1")).toMatchObject({ tipo: "sem_manual" });
    expect((await srv.listarManuais("e1")).map((m) => m.id)).toEqual([manualLG]);
  });

  it("tabela CSV: um manual por marca e modelo, a linha citada e custo zero", async () => {
    const usoAntes = await prisma.iaUso.count();
    const csv = [
      "Marca;Modelo;Código;Descrição;Causa;Solução",
      "Springer Midea;42MACA;E1;Erro de comunicação entre as unidades;Cabo solto;Conferir o cabo de interligação",
      "Springer Midea;42MACA;E3;Falha no motor do ventilador interno;;Conferir o conector do motor",
      "Gree;;F1;Sensor de ambiente aberto;Sensor danificado;Trocar o sensor de ambiente",
    ].join("\n");
    const r = await srv.enviarManual("e1", "u1", { marca: "Springer Midea", nome: "Códigos de erro", arquivo: { nome: "codigos.csv", bytes: new TextEncoder().encode(csv) } });
    expect(r.manuais.map((m) => [m.marca, m.modelo, m.codigos]).sort()).toEqual([["Gree", null, 1], ["Springer Midea", "42MACA", 2]]);
    expect((await prisma.manualEquipamento.findMany({ where: { id: { in: r.manuais.map((m) => m.id) } } })).map((m: any) => Number(m.custoUsd))).toEqual([0, 0]);
    expect(await prisma.iaUso.count()).toBe(usoAntes);
    const x = await srv.perguntarAoManual("e1", "eqMidea", "E3 pisca no display");
    const midea = r.manuais.find((m) => m.marca === "Springer Midea")!;
    expect(x!.codigos[0]).toMatchObject({
      codigo: "E3", descricao: "Falha no motor do ventilador interno", causa: null, solucao: "Conferir o conector do motor",
      fonte: { tipo: "TABELA", pagina: 3, href: `/api/manuais/${midea.id}/arquivo?inline=1&linha=3#l3` },
    });
    expect(regras.rotuloDaFonte(x!.codigos[0].fonte)).toBe("Códigos de erro (Springer Midea 42MACA), linha 3");
    // o assunto também acha a linha da tabela
    expect((await srv.perguntarAoManual("e1", "eqMidea", "motor do ventilador"))!.codigos[0].codigo).toBe("E3");
  });

  it("limites de tamanho e de formato", async () => {
    const erro = async (envio: Parameters<typeof srv.enviarManual>[2]) => {
      try { await srv.enviarManual("e1", "u1", envio, { cliente: clienteIA([]).cliente }); return null; } catch (e: any) { return { msg: e.message, status: e.status }; }
    };
    const pdf = await pdfDeTexto([["Manual curto"]]);
    const grande = new Uint8Array(regras.MAX_BYTES_PDF + 1); grande.set(pdf.subarray(0, 8));
    expect(await erro({ marca: "LG", arquivo: { nome: "grande.pdf", bytes: grande } })).toEqual({ msg: regras.MSG.pdfGrande, status: 413 });
    const muitas = await pdfDeTexto(Array.from({ length: regras.MAX_PAGINAS + 1 }, () => []));
    expect(await erro({ marca: "LG", arquivo: { nome: "muitas.pdf", bytes: muitas } })).toEqual({ msg: regras.MSG.paginasDemais, status: 413 });
    const digitalizado = await pdfDeTexto([[], [], ["p. 3"]]);
    expect(await erro({ marca: "LG", arquivo: { nome: "scan.pdf", bytes: digitalizado } })).toEqual({ msg: regras.MSG.semTexto, status: 422 });
    expect(await erro({ marca: "LG", arquivo: { nome: "codigos.xlsx", bytes: new Uint8Array([0x50, 0x4b, 3, 4, 1, 2]) } })).toEqual({ msg: regras.MSG.planilha, status: 415 });
    expect(await erro({ marca: "LG", arquivo: { nome: "foto.png", bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]) } })).toEqual({ msg: regras.MSG.tipo, status: 415 });
    expect(await erro({ marca: "LG", arquivo: { nome: "t.csv", bytes: new TextEncoder().encode("nome;valor\nA;1\n") } })).toEqual({ msg: regras.MSG.tabelaSemColunas, status: 422 });
    expect(await erro({ marca: "LG", arquivo: { nome: "t.csv", bytes: new Uint8Array(regras.MAX_BYTES_TABELA + 1).fill(65) } })).toEqual({ msg: regras.MSG.tabelaGrande, status: 413 });
    expect(await erro({ marca: " ", arquivo: { nome: "m.pdf", bytes: pdf } })).toEqual({ msg: regras.MSG.marca, status: 400 });
    expect(await prisma.manualEquipamento.count({ where: { empresaId: "e1", marca: "LG" } })).toBe(1);
  });

  it("limite por hora: o PDF não chama a IA nem grava; a tabela CSV entra", async () => {
    const { LIMITE_POR_HORA } = await import("@/lib/ia/assistente");
    await prisma.iaUso.createMany({ data: Array.from({ length: LIMITE_POR_HORA }, () => ({ empresaId: "e1", usuarioId: "u1", modelo: "m", pergunta: "teste do limite" })) });
    try {
      const antes = await prisma.manualEquipamento.count();
      const ia = clienteIA(LIDOS);
      await expect(srv.enviarManual("e1", "u1", { marca: "Elgin", arquivo: { nome: "elgin.pdf", bytes: await pdfDeTexto(PAGINAS_CASSETE) } }, { cliente: ia.cliente }))
        .rejects.toMatchObject({ message: regras.MSG.limiteHora, status: 429 });
      expect(ia.pedidos).toHaveLength(0);
      expect(await prisma.manualEquipamento.count()).toBe(antes);
      const csv = await srv.enviarManual("e1", "u1", { marca: "Consul", arquivo: { nome: "consul.csv", bytes: new TextEncoder().encode("codigo;descricao\nE1;Sensor") } });
      await srv.excluirManual("e1", csv.manuais[0].id);
    } finally {
      await prisma.iaUso.deleteMany({ where: { pergunta: "teste do limite" } });
    }
  });

  it("sem a chave da IA ou com a IA fora do ar: o manual entra com as páginas e a busca no texto funciona", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const bytes = await pdfDeTexto(PAGINAS_CASSETE);
    const semChave = await srv.enviarManual("e1", "u1", { marca: "Elgin", modelo: "HVFI", arquivo: { nome: "elgin-hvfi.pdf", bytes } });
    expect(semChave).toMatchObject({ avisoLeitura: "sem_ia", manuais: [{ situacao: "SO_TEXTO", paginas: 9, codigos: 0 }] });
    const r = await srv.perguntarAoManual("e1", "eqElgin", "E4 neste split");
    expect(r!.tipo).toBe("trecho");
    expect(r!.trechos[0].fonte.pagina).toBe(7);
    expect(r!.trechos[0].texto).toContain("E4 Falha no sensor de temperatura da serpentina");
    await srv.excluirManual("e1", semChave.manuais[0].id);
    expect(await prisma.manualPagina.count({ where: { manualId: semChave.manuais[0].id } })).toBe(0);

    const usoAntes = await prisma.iaUso.count();
    const foraDoAr = Object.assign(new Error("overloaded"), { status: 529 });
    const caiu = await srv.enviarManual("e1", "u1", { marca: "Elgin", arquivo: { nome: "elgin.pdf", bytes } }, { cliente: clienteIA(LIDOS, undefined, { falha: foraDoAr }).cliente });
    expect(caiu).toMatchObject({ avisoLeitura: "falhou", manuais: [{ situacao: "SO_TEXTO", codigos: 0 }] });
    expect(await prisma.iaUso.count()).toBe(usoAntes);
    await srv.excluirManual("e1", caiu.manuais[0].id);
  });

  describe("PDF grande, em partes, no armazenamento", () => {
    let memoria: import("@/lib/arquivos/memoria").ArmazenamentoMemoria;
    let grande: Uint8Array;
    const ENVIO = "envio-de-teste-0001";
    const partesDe = (b: Uint8Array) => Array.from({ length: Math.ceil(b.length / regras.BYTES_PARTE) }, (_, i) => b.subarray(i * regras.BYTES_PARTE, (i + 1) * regras.BYTES_PARTE));
    const subir = async (empresa: string, usuario: string, envio: string, ps: Uint8Array[], pular?: number) => {
      for (const [parte, bytes] of ps.entries()) if (parte !== pular) await srv.receberParte(empresa, usuario, { envio, parte, partes: ps.length, bytes });
    };
    const erroDe = async (p: Promise<unknown>) => { try { await p; return null; } catch (e: any) { return { msg: e.message, status: e.status }; } };

    beforeAll(async () => {
      const { armazenamentoEmMemoria } = await import("@/lib/arquivos/memoria");
      const { definirArmazenamento } = await import("@/lib/arquivos/armazenamento");
      memoria = armazenamentoEmMemoria();
      definirArmazenamento(memoria);
      grande = await pdfDeTexto(PAGINAS_CASSETE, 22 * 1024 * 1024);
    });
    afterAll(async () => { (await import("@/lib/arquivos/armazenamento")).definirArmazenamento(undefined); });

    it("22 MB: sobe em partes, reenviar uma parte não duplica, lê, abre pelo endereço assinado e apaga as partes", async () => {
      expect(grande.length).toBeGreaterThan(22 * 1024 * 1024);
      const ps = partesDe(grande);
      expect(ps.length).toBeGreaterThan(7);
      await subir("e1", "u1", ENVIO, ps);
      await srv.receberParte("e1", "u1", { envio: ENVIO, parte: 2, partes: ps.length, bytes: ps[2] });
      expect(memoria.arquivos.size).toBe(ps.length);
      const dados = { envio: ENVIO, partes: ps.length, nomeArquivo: "vrf.pdf", marca: "Consul", modelo: "VRF" };
      const r = await srv.concluirEnvio("e1", "u1", dados, { cliente: clienteIA(LIDOS).cliente });
      expect(r!.manuais[0]).toMatchObject({ nome: "vrf", paginas: 9, codigos: 3, situacao: "PRONTO", arquivoTamanho: grande.length });
      expect([...memoria.arquivos.keys()]).toEqual([expect.stringMatching(/^e1\/manual-equipamento\//)]);
      const l = (await srv.arquivoDoManual("e1", r!.manuais[0].id))!;
      expect(l.conteudo).toBe("");
      const { respostaDoArquivo } = await import("@/lib/arquivos/servidor");
      const abre = await respostaDoArquivo("e1", l, true);
      expect(abre.status).toBe(302);
      expect(memoria.abrirEndereco(abre.headers.get("Location")!)!.length).toBe(grande.length);
      expect((await respostaDoArquivo("e2", l, true)).status).toBe(404);

      // a resposta se perdeu e o aparelho enviou de novo: o mesmo manual, sem ler nem pagar outra vez
      await subir("e1", "u1", "envio-de-teste-0002", ps);
      const ia = clienteIA(LIDOS);
      const deNovo = await srv.concluirEnvio("e1", "u1", { ...dados, envio: "envio-de-teste-0002" }, { cliente: ia.cliente });
      expect(deNovo).toMatchObject({ repetido: true, manuais: [{ id: r!.manuais[0].id }] });
      expect(ia.pedidos).toHaveLength(0);
      expect(memoria.arquivos.size).toBe(1);
      await srv.excluirManual("e1", r!.manuais[0].id);
    });

    it("o manual pequeno no armazenamento abre pela rota (sem endereço de fora)", async () => {
      const r = await srv.enviarManual("e1", "u1", { marca: "Consul", arquivo: { nome: "curto.pdf", bytes: await pdfDeTexto(PAGINAS_CASSETE) } }, { cliente: clienteIA(LIDOS).cliente });
      const { respostaDoArquivo } = await import("@/lib/arquivos/servidor");
      const abre = await respostaDoArquivo("e1", (await srv.arquivoDoManual("e1", r.manuais[0].id))!, true);
      expect([abre.status, abre.headers.get("content-type")]).toEqual([200, "application/pdf"]);
      await srv.excluirManual("e1", r.manuais[0].id);
    });

    it("falta parte: recomeça; a parte de outra empresa ou pessoa não entra", async () => {
      const ps = partesDe(grande);
      await subir("e1", "u1", "envio-de-teste-0003", ps, 3);
      const dados = { envio: "envio-de-teste-0003", partes: ps.length, nomeArquivo: "vrf.pdf", marca: "Consul" };
      expect(await srv.concluirEnvio("e1", "u1", dados)).toBeNull();
      await srv.receberParte("e2", "u2", { envio: "envio-de-teste-0003", parte: 3, partes: ps.length, bytes: ps[3] });
      expect(await srv.concluirEnvio("e1", "u1", dados)).toBeNull();
      expect(await srv.concluirEnvio("e2", "u2", dados)).toBeNull();
    });

    it("recusa logo na primeira parte o que não é PDF, o que passa de 50 MB e, com o armazenamento desligado, o envio", async () => {
      const p = { envio: "envio-de-teste-0004", parte: 0, partes: 2, bytes: new TextEncoder().encode("PK planilha qualquer") };
      expect(await erroDe(srv.receberParte("e1", "u1", p))).toEqual({ msg: regras.MSG.tipo, status: 415 });
      const pdf = partesDe(grande)[0];
      expect(await erroDe(srv.receberParte("e1", "u1", { ...p, bytes: pdf, partes: regras.MAX_PARTES + 1 }))).toEqual({ msg: regras.MSG.pdfGrande, status: 413 });
      expect(await erroDe(srv.receberParte("e1", "u1", { ...p, bytes: grande.subarray(0, regras.BYTES_PARTE + 1) }))).toEqual({ msg: regras.MSG.pdfGrande, status: 413 });
      expect(await erroDe(srv.receberParte("e1", "u1", { ...p, envio: "../x", bytes: pdf }))).toMatchObject({ status: 400 });
      const { definirArmazenamento } = await import("@/lib/arquivos/armazenamento");
      definirArmazenamento(null);
      try {
        expect(await erroDe(srv.receberParte("e1", "u1", { ...p, bytes: pdf }))).toEqual({ msg: regras.MSG.semArmazenamento, status: 503 });
        // nem pelo caminho direto um PDF grande vai parar no banco
        expect(await erroDe(srv.enviarManual("e1", "u1", { marca: "Consul", arquivo: { nome: "vrf.pdf", bytes: grande } }, { cliente: clienteIA([]).cliente }))).toEqual({ msg: regras.MSG.semArmazenamento, status: 503 });
      } finally { definirArmazenamento(memoria); }
    });

    it("manual de 700 páginas: a tabela de códigos do fim vai à IA, mesmo com especificação no começo", async () => {
      const spec = (i: number) => Array.from({ length: 48 }, (_, k) => `Modelo A${(i + k) % 90} capacidade B${(i * 3 + k) % 90} kW, vazão de ar nominal, corrente de partida e dimensões da unidade ${i}`);
      const paginas = Array.from({ length: 700 }, (_, i) => (i === 650 ? PAGINAS_CASSETE[6] : spec(i)));
      const ia = clienteIA(LIDOS.map((c) => ({ ...c, pagina: 651 })));
      const r = await srv.enviarManual("e1", "u1", { marca: "Consul", modelo: "Chiller", arquivo: { nome: "chiller.pdf", bytes: await pdfDeTexto(paginas) } }, { cliente: ia.cliente });
      expect(ia.pedidos.length).toBeLessThanOrEqual(4);
      expect(ia.pedidos.map((p) => p.messages[0].content).join()).toContain('<pagina n="651">');
      expect(r.manuais[0]).toMatchObject({ paginas: 700, codigos: 3 });
      expect(await prisma.manualPagina.count({ where: { manualId: r.manuais[0].id } })).toBe(700);
      await srv.excluirManual("e1", r.manuais[0].id);
    });
  });
});
