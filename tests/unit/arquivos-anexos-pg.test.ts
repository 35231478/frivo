/**
 * ARQUIVOS FORA DO BANCO — Fase 1 nos ANEXOS DA OS (os_anexos), com o Prisma real num PostgreSQL real (schema
 * descartável via `prisma db push`) e o armazenamento EM MEMÓRIA (a mesma interface do Vercel Blob). Prova:
 *  - LIGADO: o envio (escritório e app) vai ao armazenamento — a linha fica com `conteudo` vazio, a chave começa pela
 *    empresa e o sha256 confere; DESLIGADO: grava no banco como hoje e marca `arquivoPendente`;
 *  - falha ao gravar, ao conferir (ler) ou arquivo corrompido: cai no banco (pendente) e não sobra arquivo órfão;
 *    o banco falhar DEPOIS do envio apaga o arquivo enviado;
 *  - o download devolve os MESMOS bytes e cabeçalhos (Content-Disposition, nosniff, CSP) dos dois jeitos; arquivo
 *    grande vai ao endereço assinado (≤ 5 min), que abre agora e é recusado depois de expirar;
 *  - outra empresa: 404; chave de outra empresa numa linha nunca vira endereço;
 *  - o relatório (anexo e foto do chat), a foto copiada para a proposta e o contexto da IA continuam com a imagem;
 *  - o app do técnico: a foto pela fila continua idempotente (reenviar não sobe de novo).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/arquivos-anexos-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria, type ArmazenamentoMemoria } from "@/lib/arquivos/memoria";
import { sha256Hex } from "@/lib/arquivos/chave";
import { PNG, PDF as PDF_BYTES, dataUrl } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_arq_anexos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const comoEscritorio = (id = "uA", empresaId = "e1") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
const comoTecnico = () => {
  sessao.atual = { user: { id: "uT", name: "João", email: "joao@x.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } };
};

const FOTO = { bytes: PNG, nome: "foto.png", tipo: "image/png" };
const PDF = { bytes: PDF_BYTES, nome: "laudo.pdf", tipo: "application/pdf" };
const IMG = dataUrl("image/png", PNG);

async function enviar(arquivo: { bytes: Uint8Array; nome: string; tipo: string }, campos: Record<string, string> = { referencia: "GERAL", legenda: "Fachada" }) {
  const fd = new FormData();
  fd.append("arquivo", new File([new Uint8Array(arquivo.bytes)], arquivo.nome, { type: arquivo.tipo }));
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  const { POST } = await import("@/app/api/ordens/[id]/anexos/route");
  const res = await POST(new NextRequest("http://localhost/api/ordens/osA/anexos", { method: "POST", body: fd }), { params: Promise.resolve({ id: "osA" }) });
  return { status: res.status, json: await res.json() };
}
/** Linha 53: uma parte do vídeo ou do documento grande */
async function enviarParte(bytes: Uint8Array, q: { envio?: string; parte: number; partes: number; nome: string }, osId = "osA") {
  const { POST } = await import("@/app/api/ordens/[id]/anexos/partes/route");
  const url = `http://localhost/api/ordens/${osId}/anexos/partes?${new URLSearchParams({ envio: q.envio ?? "envio-de-teste-0001", parte: String(q.parte), partes: String(q.partes), nome: q.nome })}`;
  const res = await POST(new NextRequest(url, { method: "POST", body: Buffer.from(bytes) }), { params: Promise.resolve({ id: osId }) });
  return { status: res.status, json: await res.json() };
}
const PARTE = 3 * 1024 * 1024;
const videoDe = (n: number) => { const b = new Uint8Array(n); b.set([0, 0, 0, 24, ...Buffer.from("ftypisom")]); b[n - 1] = 7; return b; };
const idDe = (r: { json: any }) => (r.json.foto ?? r.json.documento).id as string;

async function baixar(anexoId: string, inline = false, osId = "osA") {
  const { GET } = await import("@/app/api/ordens/[id]/anexos/[anexoId]/route");
  return GET(new NextRequest(`http://localhost/api/ordens/${osId}/anexos/${anexoId}${inline ? "?inline=1" : ""}`), { params: Promise.resolve({ id: osId, anexoId }) });
}
async function sync(operacoes: unknown[]) {
  const { POST } = await import("@/app/api/tecnico/sync/route");
  const res = await POST(new NextRequest("http://localhost/api/tecnico/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operacoes }) }));
  return res.json();
}
const fotoOs = (clientId: string, legenda = "Dreno desobstruído") =>
  ({ id: randomUUID(), tipo: "fotoOs", atividadeId: "a1", em: new Date().toISOString(), dados: { dataUrl: IMG, equipamentoId: "eqA", legenda, clientId } });

describe.skipIf(!URL_PG)("Arquivos fora do banco — anexos da OS (PostgreSQL real)", () => {
  let prisma: any;
  let mem: ArmazenamentoMemoria;
  const ligar = () => { mem = armazenamentoEmMemoria(); definirArmazenamento(mem); return mem; };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["ordens/[id]/anexos", "ordens/[id]/anexos/partes", "ordens/[id]/anexos/[anexoId]", "tecnico/sync"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "joao@x.com", senha: "x", role: "TECNICO" },
      { id: "uE2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@x.com" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "1" },
      { id: "cE2", empresaId: "e2", nome: "Da outra", cpfCnpj: "2" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "unE2", empresaId: "e2", clienteId: "cE2", nome: "Sede" },
    ] });
    await prisma.equipamento.create({ data: { id: "eqA", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTXS", nome: "Split Recepção" } });
    await prisma.ordemServico.createMany({ data: [
      { id: "osA", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" },
      { id: "osE2", empresaId: "e2", numero: "OS-9999", clienteId: "cE2", unidadeId: "unE2", criadoPorId: "uE2", descricao: "Outra" },
    ] });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva mensal", tecnicoId: "t1", status: "EM_ANDAMENTO" } });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "a1", equipamentoId: "eqA", feito: true } });
  }, 120_000);

  afterEach(() => { definirArmazenamento(undefined); });

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("LIGADO: a foto do escritório vai ao armazenamento (conteúdo vazio, chave da empresa, sha256 conferido)", async () => {
    comoEscritorio();
    const m = ligar();
    const r = await enviar(FOTO);
    expect(r.status).toBe(201);
    const linha = await prisma.osAnexo.findUnique({ where: { id: idDe(r) } });
    expect(linha).toMatchObject({ conteudo: "", arquivoPendente: false, sha256: sha256Hex(PNG), tipo: "image/png", tamanho: PNG.length });
    expect(linha.chaveArquivo).toMatch(/^e1\/os-anexo\/\d{4}\/\d{2}\/[0-9a-f]{32}\.png$/);
    expect([...m.arquivos.keys()]).toEqual([linha.chaveArquivo]);
    expect(m.arquivos.get(linha.chaveArquivo)!.bytes).toEqual(PNG);
  });

  it("DESLIGADO (sem token): grava no banco como hoje e marca para migrar depois", async () => {
    comoEscritorio();
    definirArmazenamento(null);
    const r = await enviar(FOTO, { referencia: "GERAL", legenda: "Sem armazenamento" });
    expect(r.status).toBe(201);
    expect(await prisma.osAnexo.findUnique({ where: { id: idDe(r) } })).toMatchObject({ conteudo: IMG, chaveArquivo: null, sha256: null, arquivoPendente: true });
  });

  it.each(["gravar", "ler", "corromper"] as const)("falha ao %s: cai no banco (pendente) e não sobra arquivo órfão", async (falha) => {
    comoEscritorio();
    const m = ligar();
    m.falhar.add(falha);
    const r = await enviar(FOTO, { referencia: "GERAL", legenda: `Falha ao ${falha}` });
    expect(r.status).toBe(201);
    expect(await prisma.osAnexo.findUnique({ where: { id: idDe(r) } })).toMatchObject({ conteudo: IMG, chaveArquivo: null, arquivoPendente: true });
    expect(m.arquivos.size).toBe(0);
    if (falha !== "gravar") expect(m.apagadas).toHaveLength(1);
  });

  it("o banco falha DEPOIS do envio: o arquivo enviado (nunca referenciado) é apagado e nenhuma linha fica", async () => {
    comoEscritorio();
    const m = ligar();
    const antes = await prisma.osAnexo.count();
    // Uma falha DE VERDADE no banco, só para esta legenda (a restrição sai no fim)
    await prisma.$executeRawUnsafe(`ALTER TABLE os_anexos ADD CONSTRAINT teste_banco_falha CHECK (legenda IS DISTINCT FROM 'Banco cai') NOT VALID`);
    try {
      await expect(enviar(FOTO, { referencia: "GERAL", legenda: "Banco cai" })).rejects.toThrow(/teste_banco_falha/);
    } finally {
      await prisma.$executeRawUnsafe(`ALTER TABLE os_anexos DROP CONSTRAINT teste_banco_falha`);
    }
    expect(m.arquivos.size).toBe(0);
    expect(m.apagadas).toHaveLength(1);
    expect(m.apagadas[0]).toMatch(/^e1\/os-anexo\//);
    expect(await prisma.osAnexo.count()).toBe(antes);
  });

  it("a foto do app (fila offline): o banco falha DEPOIS do envio e o arquivo enviado é apagado, sem linha", async () => {
    comoTecnico();
    const m = ligar();
    const antes = await prisma.osAnexo.count();
    await prisma.$executeRawUnsafe(`ALTER TABLE os_anexos ADD CONSTRAINT teste_banco_falha_app CHECK (legenda IS DISTINCT FROM 'Banco cai no app') NOT VALID`);
    try {
      const r = await sync([fotoOs(randomUUID(), "Banco cai no app")]);
      expect(r.resultados?.[0]?.ok).not.toBe(true);
    } finally {
      await prisma.$executeRawUnsafe(`ALTER TABLE os_anexos DROP CONSTRAINT teste_banco_falha_app`);
    }
    expect(m.arquivos.size).toBe(0);
    expect(m.apagadas).toHaveLength(1);
    expect(await prisma.osAnexo.count()).toBe(antes);
  });

  it("download: os MESMOS bytes e cabeçalhos (Content-Disposition, nosniff, CSP) do banco e do armazenamento", async () => {
    comoEscritorio();
    for (const arquivo of [FOTO, PDF]) {
      definirArmazenamento(null);
      const doBanco = idDe(await enviar(arquivo, { referencia: "GERAL", legenda: "Mesma" }));
      ligar();
      // O mesmo arquivo de novo não duplica: a linha do banco sai de vista enquanto a segunda entra
      const { tamanho } = await prisma.osAnexo.update({ where: { id: doBanco }, data: { tamanho: 1 } }).then(() => ({ tamanho: arquivo.bytes.length }));
      const deFora = idDe(await enviar(arquivo, { referencia: "GERAL", legenda: "Mesma" }));
      await prisma.osAnexo.update({ where: { id: doBanco }, data: { tamanho } });
      expect((await prisma.osAnexo.findUnique({ where: { id: deFora } })).chaveArquivo).toBeTruthy();
      for (const inline of [false, true]) {
        const [a, b] = [await baixar(doBanco, inline), await baixar(deFora, inline)];
        expect(a.status).toBe(200);
        expect(b.status).toBe(200);
        expect(Object.fromEntries(b.headers)).toEqual(Object.fromEntries(a.headers));
        expect(b.headers.get("x-content-type-options")).toBe("nosniff");
        // Imagem: sandbox total; PDF aberto no navegador fica sem CSP (o visualizador não abre em sandbox) — igual ao banco
        if (arquivo.tipo.startsWith("image/")) expect(b.headers.get("content-security-policy")).toContain("sandbox");
        expect(b.headers.get("content-disposition")).toContain(arquivo.nome);
        expect(new Uint8Array(await b.arrayBuffer())).toEqual(new Uint8Array(await a.arrayBuffer()));
      }
    }
  });

  it("arquivo grande: 302 ao endereço assinado (≤ 5 min), que abre agora e é recusado depois de expirar", async () => {
    comoEscritorio();
    const m = ligar();
    const { guardar, camposDoArquivo, LIMITE_REPASSAR_BYTES } = await import("@/lib/arquivos/servidor");
    const grande = new Uint8Array(LIMITE_REPASSAR_BYTES + 1024);
    grande.set(PDF_BYTES);
    const g = await guardar("e1", "os-anexo", grande, "application/pdf");
    expect(g.ok).toBe(true);
    const a = await prisma.osAnexo.create({ data: { ordemServicoId: "osA", nome: "manual.pdf", tipo: "application/pdf", tamanho: grande.length, ...camposDoArquivo(g, "") } });
    const agora = Date.now();
    const res = await baixar(a.id);
    expect(res.status).toBe(302);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const url = res.headers.get("location")!;
    const validoAte = Number(new URL(url).searchParams.get("validoAte"));
    expect(validoAte - agora).toBeGreaterThan(0);
    expect(validoAte - agora).toBeLessThanOrEqual(5 * 60_000 + 1000);
    const aberto = m.abrirEndereco(url, agora);
    expect(aberto && Buffer.compare(Buffer.from(aberto), Buffer.from(grande))).toBe(0);
    expect(m.abrirEndereco(url, validoAte + 1)).toBeNull();
  });

  it("isolamento: outra empresa leva 404; chave de OUTRA empresa numa linha nunca vira endereço nem bytes", async () => {
    comoEscritorio();
    const m = ligar();
    const meu = idDe(await enviar(FOTO));
    comoEscritorio("uE2", "e2");
    expect((await baixar(meu)).status).toBe(404);
    expect((await baixar(meu, false, "osE2")).status).toBe(404);

    // Uma linha da OS da e1 apontando para um arquivo da e2 (não pode acontecer; se acontecer, nada sai)
    const { guardar, camposDoArquivo, enderecoAssinado } = await import("@/lib/arquivos/servidor");
    const alheio = await guardar("e2", "os-anexo", PNG, "image/png");
    expect(alheio.ok).toBe(true);
    const chave = (alheio as { chave: string }).chave;
    const pequeno = await prisma.osAnexo.create({ data: { ordemServicoId: "osA", nome: "x.png", tipo: "image/png", tamanho: PNG.length, ...camposDoArquivo(alheio, "") } });
    const grande = await prisma.osAnexo.create({ data: { ordemServicoId: "osA", nome: "y.png", tipo: "image/png", tamanho: 50 * 1024 * 1024, ...camposDoArquivo(alheio, "") } });
    comoEscritorio();
    for (const id of [pequeno.id, grande.id]) {
      const res = await baixar(id);
      expect(res.status).toBe(404);
      expect(res.headers.get("location")).toBeNull();
    }
    expect(await enderecoAssinado("e1", chave)).toBeNull();
    expect(m.arquivos.has(chave)).toBe(true); // nada foi apagado
  });

  it("app do técnico: a foto pela fila sobe UMA vez (reenviar não sobe de novo) e o relatório, a proposta e a IA têm a imagem", async () => {
    comoTecnico();
    const m = ligar();
    const clientId = "aparelho-arq-0001";
    const op = fotoOs(clientId);
    const r1 = await sync([op]);
    expect(r1.resultados[0]).toMatchObject({ ok: true, status: 201 });
    expect(m.arquivos.size).toBe(1);
    expect((await sync([op])).resultados[0]).toMatchObject({ ok: true, repetida: true });
    expect((await sync([{ ...op, id: randomUUID() }])).resultados[0]).toMatchObject({ ok: true });
    expect(m.arquivos.size).toBe(1);
    expect(await prisma.osAnexo.count({ where: { clientId } })).toBe(1);
    const linha = await prisma.osAnexo.findUnique({ where: { clientId } });
    expect(linha).toMatchObject({ conteudo: "", atividadeId: "a1", arquivoPendente: false });
    expect(m.arquivos.has(linha.chaveArquivo)).toBe(true);

    // Foto do chat que o escritório pôs no relatório, também no armazenamento
    const { guardar } = await import("@/lib/arquivos/servidor");
    const gChat = await guardar("e1", "chat", PNG, "image/png");
    await prisma.osComentario.create({ data: {
      empresaId: "e1", ordemServicoId: "osA", atividadeId: "a1", usuarioId: "uT", autorNome: "João Silva", origem: "APP", texto: "Placa queimada",
      foto: { create: { empresaId: "e1", tipo: "image/png", tamanho: PNG.length, conteudo: "", miniatura: "", chaveArquivo: (gChat as { chave: string }).chave, noRelatorio: true, equipamentoId: "eqA" } },
    } });

    const { carregarOsParaRelatorio, fotosServicoDe } = await import("@/lib/relatorio-os/dados");
    const os = (await carregarOsParaRelatorio("osA", "e1"))!;
    const { doEquipamento } = fotosServicoDe(os.atividades as any, new Set(["eqA"]));
    expect(doEquipamento.get("eqA")!.map((f) => [f.url, f.legenda])).toEqual([[IMG, "Dreno desobstruído"], [IMG, "Placa queimada"]]);

    // O relatório público da atividade (lib/relatorio-server) também resolve a chave
    const { carregarAtividade } = await import("@/lib/relatorio-server");
    const { tokenRelatorio } = await prisma.atividadeOs.findUnique({ where: { id: "a1" }, select: { tokenRelatorio: true } });
    const pub = (await carregarAtividade("a1", tokenRelatorio))!;
    expect(pub.atividade.anexosOs.map((f: any) => f.conteudo)).toEqual([IMG]);
    expect(pub.atividade.comentarios.map((c: any) => c.foto?.conteudo)).toEqual([IMG]);

    const { fotoDaOsParaCopiar } = await import("@/lib/orcamentos/anexos-server");
    expect(await fotoDaOsParaCopiar("e1", ["osA"], "ANEXO", linha.id)).toMatchObject({ conteudo: IMG, mime: "image/png", legenda: "Dreno desobstruído" });
    expect(await fotoDaOsParaCopiar("e2", ["osA"], "ANEXO", linha.id)).toBeNull();

    const { contextoDaOs } = await import("@/lib/ia/descricao-orcamento");
    const ctx = (await contextoDaOs("osA", "e1"))!;
    expect(ctx.fotos.some((f) => f.base64 === Buffer.from(PNG).toString("base64"))).toBe(true);

    // Armazenamento fora do ar na hora de montar: a foto fica de fora desta vez, o relatório não quebra
    m.falhar.add("ler");
    const semAnexo = (await carregarOsParaRelatorio("osA", "e1"))!;
    const fotos = fotosServicoDe(semAnexo.atividades as any, new Set(["eqA"])).doEquipamento.get("eqA") ?? [];
    expect(fotos.length).toBe(1);
  });

  it("DESLIGADO: a foto pela fila grava no banco (pendente) e o relatório lê como sempre", async () => {
    comoTecnico();
    definirArmazenamento(null);
    const clientId = "aparelho-arq-0002";
    expect((await sync([fotoOs(clientId, "Quadro elétrico")])).resultados[0]).toMatchObject({ ok: true, status: 201 });
    expect(await prisma.osAnexo.findUnique({ where: { clientId } })).toMatchObject({ conteudo: IMG, chaveArquivo: null, arquivoPendente: true });
    const { carregarOsParaRelatorio } = await import("@/lib/relatorio-os/dados");
    const os = (await carregarOsParaRelatorio("osA", "e1"))!;
    expect(os.atividades[0].anexosOs!.find((f) => f.legenda === "Quadro elétrico")!.conteudo).toBe(IMG);
  });

  it("excluir o anexo apaga só a linha (Fase 1 nunca apaga arquivo referenciado)", async () => {
    comoEscritorio();
    const m = ligar();
    const id = idDe(await enviar(FOTO, { referencia: "GERAL", legenda: "A excluir" }));
    const chave = (await prisma.osAnexo.findUnique({ where: { id } })).chaveArquivo;
    const { DELETE } = await import("@/app/api/ordens/[id]/anexos/[anexoId]/route");
    const res = await DELETE(new NextRequest(`http://localhost/api/ordens/osA/anexos/${id}`, { method: "DELETE" }), { params: Promise.resolve({ id: "osA", anexoId: id }) });
    expect(res.status).toBe(200);
    expect(await prisma.osAnexo.findUnique({ where: { id } })).toBeNull();
    expect(m.arquivos.has(chave)).toBe(true);
    expect(m.apagadas).toEqual([]);
  });

  it("linha 53: vídeo em partes: monta, confere pelo conteúdo, entra nos anexos e no histórico; repetir não duplica e as partes somem", async () => {
    ligar(); comoEscritorio();
    const v = videoDe(PARTE + 500);
    const q = { envio: "video-de-teste-00001", partes: 2, nome: "vazamento.mp4" };
    expect((await enviarParte(v.slice(0, PARTE), { ...q, parte: 0 })).json).toEqual({ recebida: 0 });
    const fim = await enviarParte(v.slice(PARTE), { ...q, parte: 1 });
    expect(fim.status).toBe(201);
    expect(fim.json.documento).toMatchObject({ nome: "vazamento.mp4", tipo: "video/mp4", tamanho: v.length, enviadoPor: "Ana Souza" });
    const a = await prisma.osAnexo.findUnique({ where: { id: fim.json.documento.id } });
    expect([a.conteudo, a.sha256, a.chaveArquivo.startsWith("e1/os-anexo/")]).toEqual(["", sha256Hex(v), true]);
    const repetido = await enviarParte(v.slice(PARTE), { ...q, parte: 1 });
    expect([repetido.status, repetido.json.documento.id, repetido.json.repetido]).toEqual([200, a.id, true]);
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: "osA", acao: "Vídeo adicionado" } })).toBe(1);
    expect((await baixar(a.id, true)).status).toBe(302); // o vídeo toca pelo endereço assinado
    // sobrou só o arquivo montado
    expect([...mem.arquivos.keys()].filter((k) => k.startsWith("e1/"))).toEqual([a.chaveArquivo]);
  });

  it("linha 53: recusa a foto, o documento acima de 10 MB, a outra empresa e quem não edita; sem armazenamento, avisa", async () => {
    ligar(); comoEscritorio();
    expect((await enviarParte(PNG, { parte: 0, partes: 1, nome: "foto.png" })).status).toBe(400);
    const cheia = new Uint8Array(PARTE); cheia.set(PDF_BYTES);
    expect((await enviarParte(cheia, { parte: 0, partes: 5, nome: "laudo.pdf" })).status).toBe(413);
    expect((await enviarParte(videoDe(100), { parte: 0, partes: 18, nome: "v.mp4" })).status).toBe(413);
    expect((await enviarParte(videoDe(PARTE + 1), { parte: 0, partes: 2, nome: "v.mp4" })).status).toBe(413);
    expect((await enviarParte(videoDe(100), { parte: 0, partes: 1, nome: "v.mp4", envio: "curto" })).status).toBe(400);
    // faltou a primeira parte: pede para recomeçar
    expect((await enviarParte(videoDe(100), { envio: "sem-a-primeira-parte", parte: 1, partes: 2, nome: "v.mp4" })).json.recomecar).toBe(true);
    comoEscritorio("uE2", "e2");
    expect((await enviarParte(videoDe(100), { parte: 0, partes: 1, nome: "v.mp4" })).status).toBe(404);
    comoEscritorio(); sessao.atual.user.permissoes = { ...permissoesTotais(), ordens: { visualizar: true } };
    expect((await enviarParte(videoDe(100), { parte: 0, partes: 1, nome: "v.mp4" })).status).toBe(403);
    comoEscritorio(); definirArmazenamento(null);
    expect((await enviarParte(videoDe(100), { parte: 0, partes: 1, nome: "v.mp4" })).status).toBe(409);
  });
});
