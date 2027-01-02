/**
 * DUAS EMPRESAS NO MESMO BANCO: toda consulta diz de qual empresa é. Rota, tela ou função nova que esquece a empresa
 * reprova aqui, sem ninguém lembrar de escrever um teste para ela.
 *
 * As consultas de antes desta regra que não mostram a empresa (link público por token, cadastro do próprio Frivo, função
 * de dentro que recebe o registro já conferido) estão contadas por arquivo em empresa-em-toda-consulta.json: a contagem
 * não diz que cada uma está certa (quem prova isso é o robô), só que nenhuma nova entra. A conta só desce. Reprovou?
 *  1. Ponha a empresa na consulta (`where: { id, empresaId }`) ou confira o registro antes, na mesma função.
 *  2. A empresa já foi conferida em outro lugar: escreva `// sem-empresa: onde foi conferida` na linha de cima da consulta.
 *  3. A consulta não pode ter empresa (tabela pública, busca por token): ponha o arquivo em SEM_EMPRESA, com o motivo.
 *  4. Limpou uma consulta: `EMPRESA_BASELINE=atualizar npx vitest run tests/unit/empresa-em-toda-consulta.test.ts` (só desce).
 * Complementa o robô (tests/robo/isolamento.mjs), que prova com duas empresas cheias que nada atravessa.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { arquivosDoServidor, consultasSemEmpresa } from "./empresa-nas-consultas";

const RAIZ = process.cwd();
const BASE = path.join(RAIZ, "tests/unit/empresa-em-toda-consulta.json");
/** Arquivo novo em que nenhuma consulta pode ter empresa, e por quê */
const SEM_EMPRESA: Record<string, string> = {
  "lib/publico/empresa-do-link.ts": "descobre de qual empresa é o link público, pelo token dele: é daqui que a empresa sai",
  "lib/publico/rascunho-server.ts": "abre o documento pelo token único do link público, e é do documento que a empresa sai",
};

const achadas = new Map(["app", "lib"].flatMap((p) => arquivosDoServidor(RAIZ, p))
  .map((f) => [f, consultasSemEmpresa(f, fs.readFileSync(path.join(RAIZ, f), "utf8"))] as const).filter(([, c]) => c.length > 0));
const antes: Record<string, number> = JSON.parse(fs.readFileSync(BASE, "utf8"));

describe("toda consulta diz de qual empresa é", () => {
  it("nenhum arquivo tem mais consultas sem a empresa do que tinha (arquivo novo: nenhuma)", () => {
    const aMais = [...achadas].filter(([f, c]) => !SEM_EMPRESA[f] && c.length > (antes[f] ?? 0))
      .map(([f, c]) => `${f} (${c.length}, eram ${antes[f] ?? 0}): ${c.map((x) => `linha ${x.linha} ${x.tabela}.${x.operacao} em ${x.funcao}`).join("; ")}`);
    expect(aMais, "Consulta sem a empresa: um registro de outra empresa pode aparecer. Veja o começo deste arquivo.").toEqual([]);
  });

  it("a conta só desce: consulta corrigida sai da lista", () => {
    if (process.env.EMPRESA_BASELINE === "atualizar") {
      const nova = Object.fromEntries(Object.entries(antes).map(([f, n]) => [f, Math.min(n, achadas.get(f)?.length ?? 0)] as const).filter(([, n]) => n > 0));
      fs.writeFileSync(BASE, `${JSON.stringify(nova, null, 1)}\n`);
      return;
    }
    const total = (o: Iterable<number>) => [...o].reduce((a, b) => a + b, 0);
    expect(total(Object.values(antes))).toBeLessThanOrEqual(TETO);
  });
});

/** O total em 24/12/2026: a lista não cresce nem editando o JSON à mão */
const TETO = 866;

describe("o leitor", () => {
  const ler = (corpo: string) => consultasSemEmpresa("app/api/x/route.ts", `import { prisma } from "@/lib/prisma";\n${corpo}`).map((c) => `${c.tabela}.${c.operacao}`);
  const rota = (corpo: string) => ler(`export async function GET(req: Request, { params }: any) { const session = await auth(); const { id } = await params; ${corpo} }`);

  it("na leitura por partes, vale o filtro passado a ela", () => {
    expect(rota("return lerPorPartes({ where: { id } }, (a) => prisma.cliente.findFirst(a), 2);")).toEqual(["cliente.findFirst"]);
    expect(rota("return lerPorPartes({ where: { id }, select: { empresaId: true } }, (a) => prisma.cliente.findFirst(a));")).toEqual(["cliente.findFirst"]);
    expect(rota("return lerPorPartes({ where: { id, empresaId } }, (a) => prisma.cliente.findFirst(a), 2);")).toEqual([]);
    expect(rota("return outra({ where: { id, empresaId } }, (a) => prisma.cliente.findFirst(a));")).toEqual(["cliente.findFirst"]);
  });

  it("acusa a rota nova que esqueceu a empresa", () => {
    expect(rota("return prisma.cliente.findUnique({ where: { id } });")).toEqual(["cliente.findUnique"]);
    expect(rota("return prisma.ordemServico.findMany({ where: { ativo: true } });")).toEqual(["ordemServico.findMany"]);
    expect(rota("await prisma.cliente.update({ where: { id }, data: { nome: 'x' } });")).toEqual(["cliente.update"]);
    expect(rota("await prisma.$transaction(async (tx) => { await tx.cliente.delete({ where: { id } }); });")).toEqual(["cliente.delete"]);
  });
  it("pedir a empresa de volta não é conferir", () => {
    expect(rota("return prisma.cliente.findUnique({ where: { id }, select: { nome: true, empresaId: true } });")).toEqual(["cliente.findUnique"]);
  });
  it("conferir OUTRO registro antes não vale para este", () => {
    expect(rota("const corpo = await req.json(); const osId = corpo.osId; await prisma.cliente.findFirst({ where: { id, empresaId: session.user.empresaId } }); await prisma.ordemServico.update({ where: { id: osId }, data: {} });")).toEqual(["ordemServico.update"]);
  });
  it("aceita a empresa no filtro, no filtro montado antes e no pai", () => {
    expect(rota("return prisma.cliente.findFirst({ where: { id, empresaId: session.user.empresaId } });")).toEqual([]);
    expect(rota("const where = { id, empresaId: session.user.empresaId }; return prisma.cliente.count({ where });")).toEqual([]);
    expect(rota("return prisma.unidade.findFirst({ where: { id, cliente: { empresaId: session.user.empresaId } } });")).toEqual([]);
  });
  it("aceita o filtro espalhado (...onde) e a consulta que declara onde a empresa foi conferida, só ela", () => {
    expect(rota("const ONDE = { empresaId: session.user.empresaId }; return prisma.cliente.findMany({ where: { ...ONDE, id: { in: ids } } });")).toEqual([]);
    expect(rota("\n// sem-empresa: a rota confere a OS antes de chamar\nawait prisma.osAnexo.count({ where: { osId: x } });\nawait prisma.osHistorico.count({ where: { osId: x } });")).toEqual(["osHistorico.count"]);
    expect(rota("\n// sem-empresa: ok\nawait prisma.osAnexo.count({ where: { osId: x } });")).toEqual(["osAnexo.count"]);
  });
  it("aceita o registro conferido antes na mesma função", () => {
    expect(rota("const c = await prisma.cliente.findFirst({ where: { id, empresaId: session.user.empresaId } }); if (!c) return; await prisma.cliente.update({ where: { id }, data: {} });")).toEqual([]);
  });
});
