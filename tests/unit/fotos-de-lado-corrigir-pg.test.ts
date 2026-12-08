/**
 * Fotos de lado (scripts/fotos-de-lado/corrigir.ts), num PostgreSQL de TESTE (schema descartável do PG_TESTE_URL;
 * nunca outro banco) e com o armazenamento EM MEMÓRIA (nada de rede, nada de credencial):
 *  - sem armazenamento, recusa; a simulação é o padrão e não grava nada (banco, armazenamento);
 *  - fotos de teste: de lado no período (banco, armazenamento, chat), em pé, da galeria, do escritório, fora do
 *    período, paisagem, com EXIF, de outra empresa;
 *  - aplicar gira só as conferidas desta empresa, guarda o original (cópia no armazenamento e na pasta), refaz as
 *    miniaturas guardadas e respeita o limite; rodar de novo não gira outra vez;
 *  - desfazer volta tudo byte a byte; rodar de novo não muda nada; nada é apagado em nenhum passo;
 *  - as consultas do plano (docs/fotos-de-lado/plano.md) rodam e contam por tabela e empresa.
 *   PG_TESTE_URL=postgresql://postgres@localhost:5433/frivo npx vitest run tests/unit/fotos-de-lado-corrigir-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria, type ArmazenamentoMemoria } from "@/lib/arquivos/memoria";
import { dataUrlDe, novaChave, sha256Hex } from "@/lib/arquivos/chave";

const URL_PG = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const SCHEMA = `teste_fotos_de_lado_${process.pid}`;
const NO_PERIODO = new Date("2026-12-01T12:00:00Z");
const NO_PERIODO_CHAT = new Date("2026-12-07T12:00:00Z");

describe.skipIf(!URL_PG)("Fotos de lado: o script de correção (PostgreSQL de teste)", () => {
  let prisma: any;
  let mem: ArmazenamentoMemoria;
  let mod: typeof import("@/scripts/fotos-de-lado/corrigir");
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "fotos-de-lado-"));
  const linhas: string[] = [];
  const log = (s: string) => linhas.push(s);
  const B: Record<string, Uint8Array> = {};
  let chaveOriginalArm = "";
  let miniOriginalArm = "";
  let chaveOriginalAnexo = "";

  /** Tudo o que importa do banco, para comparar antes e depois */
  const retrato = async () => JSON.stringify([
    await prisma.fotoAtendimento.findMany({ orderBy: { id: "asc" } }),
    await prisma.osAnexo.findMany({ orderBy: { id: "asc" } }),
    await prisma.osComentarioFoto.findMany({ orderBy: { id: "asc" } }),
  ]);
  const arquivos = () => JSON.stringify([...mem.arquivos.entries()].map(([k, v]) => [k, sha256Hex(v.bytes)]).sort());
  /** Os bytes de uma foto agora, do banco ou do armazenamento */
  const bytesDe = async (tabela: string, id: string): Promise<Uint8Array> => {
    const l = tabela === "fotos_atendimento" ? await prisma.fotoAtendimento.findUnique({ where: { id } })
      : tabela === "os_anexos" ? await prisma.osAnexo.findUnique({ where: { id } }) : await prisma.osComentarioFoto.findUnique({ where: { id } });
    if (l.chaveArquivo) return mem.arquivos.get(l.chaveArquivo)!.bytes;
    return new Uint8Array(Buffer.from((l.url ?? l.conteudo).split(",")[1], "base64"));
  };
  const dims = async (b: Uint8Array) => { const m = await sharp(b).metadata(); return [m.width, m.height]; };
  const vermelhoEm = async (b: Uint8Array, x: number, y: number) => {
    const { data, info } = await sharp(b).raw().toBuffer({ resolveWithObject: true });
    const i = (y * info.width + x) * info.channels;
    return data[i] > 200 && data[i + 1] < 60 && data[i + 2] < 60;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    mod = await import("@/scripts/fotos-de-lado/corrigir");
    // Trava do próprio teste: só o schema descartável deste teste
    expect(process.env.DATABASE_URL).toContain(`schema=${SCHEMA}`);

    // Retrato 9:16 com uma faixa vermelha no topo do quadro gravado (o que era a esquerda da cena)
    const retrato916 = async (cor: string, l = 900, a = 1600, exif = false) => {
      let s = sharp({ create: { width: l, height: a, channels: 3, background: cor } })
        .composite([{ input: { create: { width: l, height: 200, channels: 3, background: "#ff0000" } }, top: 0, left: 0 }]).jpeg({ quality: 85 });
      if (exif) s = s.withMetadata({ orientation: 6 });
      return new Uint8Array(await s.toBuffer());
    };
    B.deLado = await retrato916("#264653");
    B.emPe = await retrato916("#2a9d8f");
    B.galeria = await retrato916("#e9c46a");
    B.escritorio = await retrato916("#f4a261");
    B.foraPeriodo = await retrato916("#8ab17d");
    B.paisagem = await retrato916("#6d597a", 1600, 900);
    B.exif = await retrato916("#355070", 900, 1600, true);
    B.arm = await retrato916("#b56576");
    B.armMini = new Uint8Array(await sharp(B.arm).resize(180, 320).jpeg({ quality: 70 }).toBuffer());
    B.anexo = await retrato916("#e56b6f");
    B.chat = await retrato916("#eaac8b");
    B.chatMini = new Uint8Array(await sharp(B.chat).resize(90, 160).jpeg({ quality: 70 }).toBuffer());
    B.chatEscr = await retrato916("#0081a7");
    B.outraEmpresa = await retrato916("#00afb9");
    B.sobra = await retrato916("#f07167");

    mem = armazenamentoEmMemoria();
    definirArmazenamento(mem);
    chaveOriginalArm = novaChave("e1", "atendimento-foto", "image/jpeg");
    miniOriginalArm = novaChave("e1", "atendimento-miniatura", "image/jpeg");
    chaveOriginalAnexo = novaChave("e1", "os-anexo", "image/jpeg");
    await mem.gravar(chaveOriginalArm, B.arm, "image/jpeg");
    await mem.gravar(miniOriginalArm, B.armMini, "image/jpeg");
    await mem.gravar(chaveOriginalAnexo, B.anexo, "image/jpeg");

    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e}`, nomeFantasia: `Fantasia ${e}`, cnpj: `11.111.111/000${e === "e1" ? 1 : 2}-00`, email: `${e}@x.com` } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.com`, senha: "x" } });
      await prisma.tecnico.create({ data: { id: `t-${e}`, empresaId: e, nome: "João", cpf: e, telefone: "1", email: `joao@${e}.com` } });
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: "Cliente", cpfCnpj: `1234567800019${e === "e1" ? 1 : 2}` } });
      await prisma.unidade.create({ data: { id: `un-${e}`, empresaId: e, clienteId: `c-${e}`, nome: "Matriz" } });
      await prisma.equipamento.create({ data: { id: `eq-${e}`, empresaId: e, unidadeId: `un-${e}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "M", modelo: "X" } });
      await prisma.ordemServico.create({ data: { id: `os-${e}`, empresaId: e, numero: `OS-${e}`, clienteId: `c-${e}`, unidadeId: `un-${e}`, criadoPorId: `u-${e}`, descricao: "x" } });
      await prisma.atividadeOs.create({ data: { id: `a-${e}`, empresaId: e, ordemServicoId: `os-${e}`, titulo: "x", tecnicoId: `t-${e}`, dataAgendada: new Date() } });
    }
    const jpg = (b: Uint8Array) => dataUrlDe("image/jpeg", b);
    const fa = (id: string, e: string, url: string, criadoEm = NO_PERIODO, x: object = {}) => ({ id, empresaId: e, atividadeId: `a-${e}`, equipamentoId: `eq-${e}`, url, criadoEm, ...x });
    await prisma.fotoAtendimento.createMany({ data: [
      fa("fa-de-lado", "e1", jpg(B.deLado)),
      fa("fa-em-pe", "e1", jpg(B.emPe)),
      fa("fa-fora-periodo", "e1", jpg(B.foraPeriodo), new Date("2026-10-01T12:00:00Z")),
      fa("fa-paisagem", "e1", jpg(B.paisagem)),
      fa("fa-exif", "e1", jpg(B.exif)),
      fa("fa-arm", "e1", "", NO_PERIODO, { chaveArquivo: chaveOriginalArm, chaveMiniatura: miniOriginalArm, sha256: sha256Hex(B.arm), tamanho: B.arm.length }),
      fa("fa-sobra", "e1", jpg(B.sobra)),
      fa("fa-outra-empresa", "e2", jpg(B.outraEmpresa)),
    ] });
    const ax = (id: string, b: Uint8Array, x: object) => ({ id, ordemServicoId: "os-e1", nome: `${id}.jpg`, tipo: "image/jpeg", tamanho: b.length, conteudo: jpg(b), criadoEm: NO_PERIODO, ...x });
    await prisma.osAnexo.createMany({ data: [
      ax("ax-galeria", B.galeria, { atividadeId: "a-e1", origem: "GALERIA" }),
      ax("ax-escritorio", B.escritorio, { atividadeId: null }),
      { ...ax("ax-camera", B.anexo, { atividadeId: "a-e1" }), conteudo: "", chaveArquivo: chaveOriginalAnexo, sha256: sha256Hex(B.anexo) },
    ] });
    for (const [id, origem, b, mini] of [["ch-app", "APP", B.chat, B.chatMini], ["ch-escritorio", "ESCRITORIO", B.chatEscr, B.chatMini]] as const) {
      const chaveMini = novaChave("e1", "chat-miniatura", "image/jpeg");
      await mem.gravar(chaveMini, mini, "image/jpeg");
      await prisma.osComentario.create({ data: {
        id: `com-${id}`, empresaId: "e1", ordemServicoId: "os-e1", usuarioId: "u-e1", autorNome: "Ana", origem, texto: "", criadoEm: NO_PERIODO_CHAT,
        foto: { create: { id, empresaId: "e1", tipo: "image/jpeg", tamanho: b.length, conteudo: jpg(b), miniatura: jpg(mini), chaveMiniatura: chaveMini, criadoEm: NO_PERIODO_CHAT } },
      } });
    }
  }, 180_000);

  afterAll(async () => {
    definirArmazenamento(undefined);
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  let simulacao: { itens: any[] };
  let antesDeAplicar = "";
  const manifestos: string[] = [];

  it("sem armazenamento, recusa e não grava nada", async () => {
    const antes = await retrato();
    definirArmazenamento(null);
    await expect(mod.corrigirFotosDeLado({ modo: "simular", empresa: "e1", aplicar: false, saida: path.join(pasta, "x"), log })).rejects.toThrow(/Armazenamento desligado/);
    definirArmazenamento(mem);
    expect(await retrato()).toBe(antes);
  });

  it("simulação (o padrão): lista e monta a folha, sem gravar nada; só a empresa pedida", async () => {
    const [antes, arqAntes] = [await retrato(), arquivos()];
    const saida = path.join(pasta, "simulacao");
    const r = await mod.corrigirFotosDeLado({ modo: "simular", empresa: "e1", aplicar: false, saida, log });
    expect([await retrato(), arquivos()]).toEqual([antes, arqAntes]);
    expect(mem.apagadas).toEqual([]);
    simulacao = JSON.parse(fs.readFileSync(path.join(saida, "simulacao.json"), "utf8"));
    const classe = Object.fromEntries(simulacao.itens.map((i) => [i.id, [i.classe, i.motivo]]));
    expect(classe).toEqual({
      "fa-arm": ["candidata", "retrato 9:16 da câmera do app no período"],
      "fa-de-lado": ["candidata", "retrato 9:16 da câmera do app no período"],
      "fa-em-pe": ["candidata", "retrato 9:16 da câmera do app no período"],
      "fa-exif": ["fora", "tem marca de orientação (EXIF 6): não é deste problema"],
      "fa-paisagem": ["fora", "paisagem: a câmera do app só gravava paisagem com a tela girada junto, e aí já saía em pé"],
      "fa-sobra": ["candidata", "retrato 9:16 da câmera do app no período"],
      "ax-camera": ["candidata", "retrato 9:16 da câmera do app no período"],
      "ax-escritorio": ["fora", "enviada pelo escritório"],
      "ax-galeria": ["fora", "da galeria do celular (já sai em pé)"],
      "ch-app": ["candidata", "retrato 9:16 da câmera do app no período"],
      "ch-escritorio": ["fora", "enviada pelo escritório"],
    });
    // fora do período nem é lida (o filtro é no banco); outra empresa também não
    expect(simulacao.itens.find((i) => i.id === "fa-arm")).toMatchObject({ onde: "armazenamento", referencia: chaveOriginalArm, largura: 900, altura: 1600, sha256: sha256Hex(B.arm) });
    expect(r).toMatchObject({ modo: "simular", aplicar: false, vistas: 11, porClasse: { candidata: 6, fora: 5 } });
    const csv = fs.readFileSync(path.join(saida, "simulacao.csv"), "utf8");
    expect(csv.split("\n")[0]).toBe("tabela,id,empresa_id,criado_em,onde,referencia,largura,altura,proporcao,exif_orientacao,classe,motivo,periodo,dica_qr,giro,sha256");
    const html = fs.readFileSync(path.join(saida, "conferir.html"), "utf8");
    expect(html.match(/<figure /g)).toHaveLength(6);
    expect(html.match(/<img src="data:image\/jpeg;base64,/g)).toHaveLength(6);
  });

  it("aplicar sem a lista conferida: recusa", async () => {
    await expect(mod.corrigirFotosDeLado({ modo: "aplicar", empresa: "e1", aplicar: true, saida: path.join(pasta, "y"), log })).rejects.toThrow(/--decisoes/);
  });

  it("aplicar: gira só as conferidas desta empresa, guarda o original, refaz as miniaturas e respeita o limite", async () => {
    antesDeAplicar = await retrato();
    const sha = (id: string) => simulacao.itens.find((i) => i.id === id)!.sha256;
    const decisoes = path.join(pasta, "decisoes.csv");
    fs.writeFileSync(decisoes, mod.paraCsv(["tabela", "id", "giro", "sha256"], [
      { tabela: "fotos_atendimento", id: "fa-de-lado", giro: 270, sha256: sha("fa-de-lado") },
      { tabela: "fotos_atendimento", id: "fa-em-pe", giro: 0, sha256: sha("fa-em-pe") }, // conferida: em pé
      { tabela: "fotos_atendimento", id: "fa-arm", giro: 270, sha256: sha("fa-arm") },
      { tabela: "os_anexos", id: "ax-camera", giro: 90, sha256: sha("ax-camera") },
      { tabela: "os_comentarios_fotos", id: "ch-app", giro: 270, sha256: sha("ch-app") },
      // na lista por engano: o script recusa
      { tabela: "os_anexos", id: "ax-galeria", giro: 270, sha256: sha256Hex(B.galeria) },
      { tabela: "fotos_atendimento", id: "fa-fora-periodo", giro: 270, sha256: sha256Hex(B.foraPeriodo) },
      { tabela: "fotos_atendimento", id: "fa-outra-empresa", giro: 270, sha256: sha256Hex(B.outraEmpresa) },
      { tabela: "fotos_atendimento", id: "fa-sobra", giro: 270, sha256: "c".repeat(64) }, // mudou depois da conferência
    ]));

    // 1º lote pequeno: --limite 1
    const s1 = path.join(pasta, "aplicar-1");
    const r1 = await mod.corrigirFotosDeLado({ modo: "aplicar", empresa: "e1", aplicar: true, decisoes, limite: 1, saida: s1, log });
    expect(r1).toMatchObject({ vistas: 1, feitas: 1, puladas: 0, falhas: 0 });
    manifestos.push(path.join(s1, "manifesto.jsonl"));
    expect(await dims(await bytesDe("fotos_atendimento", "fa-de-lado"))).toEqual([1600, 900]);
    expect(await dims(await bytesDe("fotos_atendimento", "fa-arm"))).toEqual([900, 1600]);

    // o resto
    const s2 = path.join(pasta, "aplicar-2");
    const r2 = await mod.corrigirFotosDeLado({ modo: "aplicar", empresa: "e1", aplicar: true, decisoes, saida: s2, log });
    manifestos.push(path.join(s2, "manifesto.jsonl"));
    expect(r2).toMatchObject({ vistas: 8, feitas: 3, puladas: 5, falhas: 0 });
    const motivos = linhas.filter((l) => / pulada: /.test(l)).slice(-5).map((l) => l.replace(/^\S+ /, ""));
    expect(motivos).toEqual([
      "fa-de-lado pulada: já girada (270°)",
      "fa-fora-periodo pulada: fora do período",
      "fa-outra-empresa pulada: não achei nesta empresa",
      "fa-sobra pulada: a foto mudou desde a conferência (sha256 diferente)",
      "ax-galeria pulada: da galeria do celular (já sai em pé)",
    ]);

    // as giradas: paisagem, a faixa do topo foi para o lado certo, com a marca
    const deLado = await bytesDe("fotos_atendimento", "fa-de-lado");
    expect(await vermelhoEm(deLado, 50, 450)).toBe(true);
    expect(mod.lerMarca(deLado)).toEqual({ giro: 270, original: sha256Hex(B.deLado) });
    const anexo = await bytesDe("os_anexos", "ax-camera");
    expect(await dims(anexo)).toEqual([1600, 900]);
    expect(await vermelhoEm(anexo, 1550, 450)).toBe(true);
    const chat = await bytesDe("os_comentarios_fotos", "ch-app");
    expect(await dims(chat)).toEqual([1600, 900]);

    // as que não estavam conferidas para girar (ou foram recusadas) ficaram idênticas
    const depois = JSON.parse(await retrato());
    const antes = JSON.parse(antesDeAplicar);
    const intocadas = (i: number, ids: string[]) => ids.forEach((id) => expect(depois[i].find((x: any) => x.id === id)).toEqual(antes[i].find((x: any) => x.id === id)));
    intocadas(0, ["fa-em-pe", "fa-fora-periodo", "fa-paisagem", "fa-exif", "fa-sobra", "fa-outra-empresa"]);
    intocadas(1, ["ax-galeria", "ax-escritorio"]);
    intocadas(2, ["ch-escritorio"]);

    // foto no armazenamento: chave nova, sha256 e tamanho da girada; a miniatura guardada refeita em paisagem
    const arm = depois[0].find((x: any) => x.id === "fa-arm");
    const armBytes = mem.arquivos.get(arm.chaveArquivo)!.bytes;
    expect(arm.chaveArquivo).not.toBe(chaveOriginalArm);
    expect([arm.url, arm.sha256, arm.tamanho]).toEqual(["", sha256Hex(armBytes), armBytes.length]);
    expect(arm.chaveMiniatura).not.toBe(miniOriginalArm);
    const [ml, ma] = (await dims(mem.arquivos.get(arm.chaveMiniatura)!.bytes)) as number[];
    expect(ml).toBeGreaterThan(ma);
    // foto no banco: a data URL girada; tamanho nulo continua nulo
    expect(depois[0].find((x: any) => x.id === "fa-de-lado")).toMatchObject({ chaveArquivo: null, tamanho: null });
    // chat: a miniatura embutida e a do armazenamento giradas
    const ch = depois[2].find((x: any) => x.id === "ch-app");
    const miniChat = new Uint8Array(Buffer.from(ch.miniatura.split(",")[1], "base64"));
    expect(await dims(miniChat)).toEqual([160, 90]);
    expect(sha256Hex(mem.arquivos.get(ch.chaveMiniatura)!.bytes)).toBe(sha256Hex(miniChat));
    expect(ch.tamanho).toBe(chat.length);

    // o original: a chave antiga intacta, a cópia nova no armazenamento e na pasta, byte a byte
    expect(sha256Hex(mem.arquivos.get(chaveOriginalArm)!.bytes)).toBe(sha256Hex(B.arm));
    const entradas = [...manifestos].flatMap((m) => fs.readFileSync(m, "utf8").split("\n").filter(Boolean).map((s) => JSON.parse(s))).filter((x) => x.acao === "girou");
    expect(entradas.map((e) => e.id).sort()).toEqual(["ax-camera", "ch-app", "fa-arm", "fa-de-lado"]);
    const original: Record<string, Uint8Array> = { "fa-de-lado": B.deLado, "fa-arm": B.arm, "ax-camera": B.anexo, "ch-app": B.chat };
    for (const e of entradas) {
      expect(e.antes.fotoSha256).toBe(sha256Hex(original[e.id]));
      expect(sha256Hex(mem.arquivos.get(e.antes.copiaChave)!.bytes)).toBe(e.antes.fotoSha256);
      const dir = path.dirname(manifestos.find((m) => fs.readFileSync(m, "utf8").includes(`"id":"${e.id}"`))!);
      expect(sha256Hex(fs.readFileSync(path.join(dir, e.antes.copiaLocal)))).toBe(e.antes.fotoSha256);
    }
    expect(mem.apagadas).toEqual([]);
  });

  it("rodar de novo não gira outra vez", async () => {
    const [antes, arqAntes] = [await retrato(), arquivos()];
    const r = await mod.corrigirFotosDeLado({ modo: "aplicar", empresa: "e1", aplicar: true, decisoes: path.join(pasta, "decisoes.csv"), saida: path.join(pasta, "aplicar-3"), log });
    expect(r).toMatchObject({ feitas: 0, falhas: 0 });
    expect([await retrato(), arquivos()]).toEqual([antes, arqAntes]);
    expect(fs.readFileSync(path.join(pasta, "aplicar-3", "manifesto.jsonl"), "utf8")).not.toContain('"acao":"girou"');
  });

  it("desfazer: sem --aplicar só lista; com --aplicar volta tudo byte a byte; de novo não muda nada", async () => {
    const [antes, arqAntes] = [await retrato(), arquivos()];
    for (const [i, m] of manifestos.entries()) {
      const r = await mod.corrigirFotosDeLado({ modo: "desfazer", empresa: "e1", aplicar: false, manifesto: m, saida: path.join(pasta, `desfazer-sim-${i}`), log });
      expect(r.falhas).toBe(0);
    }
    expect([await retrato(), arquivos()]).toEqual([antes, arqAntes]);
    // outra empresa não desfaz o que é da e1
    const r2 = await mod.corrigirFotosDeLado({ modo: "desfazer", empresa: "e2", aplicar: true, manifesto: manifestos[1], saida: path.join(pasta, "desfazer-e2"), log });
    expect(r2).toMatchObject({ feitas: 0, puladas: 3 });
    expect(await retrato()).toBe(antes);

    for (const [i, m] of manifestos.entries()) {
      const r = await mod.corrigirFotosDeLado({ modo: "desfazer", empresa: "e1", aplicar: true, manifesto: m, saida: path.join(pasta, `desfazer-${i}`), log });
      expect(r).toMatchObject({ feitas: i === 0 ? 1 : 3, falhas: 0 });
    }
    // as linhas voltaram exatamente como estavam antes de aplicar (chaves, sha256, tamanho, data URL, miniatura)
    expect(await retrato()).toBe(antesDeAplicar);
    expect(sha256Hex(await bytesDe("fotos_atendimento", "fa-de-lado"))).toBe(sha256Hex(B.deLado));
    expect(sha256Hex(await bytesDe("fotos_atendimento", "fa-arm"))).toBe(sha256Hex(B.arm));
    expect(sha256Hex(await bytesDe("os_comentarios_fotos", "ch-app"))).toBe(sha256Hex(B.chat));

    const depoisDesfazer = await retrato();
    for (const [i, m] of manifestos.entries()) {
      const r = await mod.corrigirFotosDeLado({ modo: "desfazer", empresa: "e1", aplicar: true, manifesto: m, saida: path.join(pasta, `desfazer-de-novo-${i}`), log });
      expect(r).toMatchObject({ feitas: 0, falhas: 0 });
    }
    expect(await retrato()).toBe(depoisDesfazer);
    // nada foi apagado: os arquivos girados ficaram no armazenamento, sem uso
    expect(mem.apagadas).toEqual([]);
    expect(arquivos()).toBe(arqAntes);
  });

  it("sem a pasta originais/, a foto no armazenamento ainda volta pelo manifesto", async () => {
    const sha = sha256Hex(B.arm);
    const decisoes = path.join(pasta, "decisoes-arm.csv");
    fs.writeFileSync(decisoes, `tabela,id,giro,sha256\nfotos_atendimento,fa-arm,90,${sha}\n`);
    const antes = await retrato();
    const s = path.join(pasta, "aplicar-4");
    expect(await mod.corrigirFotosDeLado({ modo: "aplicar", empresa: "e1", aplicar: true, decisoes, saida: s, log })).toMatchObject({ feitas: 1 });
    fs.renameSync(path.join(s, "originais"), path.join(s, "originais-perdida"));
    expect(await mod.corrigirFotosDeLado({ modo: "desfazer", empresa: "e1", aplicar: true, manifesto: path.join(s, "manifesto.jsonl"), saida: path.join(pasta, "desfazer-4"), log })).toMatchObject({ feitas: 1, falhas: 0 });
    expect(await retrato()).toBe(antes);
  });

  it("as consultas do plano rodam (só leitura) e contam por tabela e empresa", async () => {
    const doc = fs.readFileSync(path.join(RAIZ, "docs/fotos-de-lado/plano.md"), "utf8");
    const selects = [...doc.matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => m[1]);
    expect(selects.length).toBe(2);
    for (const q of selects) expect(q.trim()).toMatch(/^SELECT/);
    const r = await prisma.$queryRawUnsafe(selects[0]);
    expect(r.map((x: any) => [x.tabela, x.empresa_id, Number(x.antes_da_correcao), Number(x.margem), Number(x.no_armazenamento)])).toEqual([
      ["fotos_atendimento", "e1", 6, 0, 1],
      ["fotos_atendimento", "e2", 1, 0, 0],
      ["os_anexos", "e1", 1, 0, 1],
      ["os_comentarios_fotos", "e1", 1, 0, 0],
    ]);
    const porOs = await prisma.$queryRawUnsafe(selects[1]);
    expect(porOs.map((x: any) => [x.ordem_servico_id, Number(x.fotos_do_equipamento)])).toEqual([["os-e1", 6], ["os-e2", 1]]);
  });
});
