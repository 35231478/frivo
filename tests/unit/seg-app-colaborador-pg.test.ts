/**
 * SEG-17 (varredura de segurança 18/12): dentro da própria OS, o técnico (modo técnico) não alcança mais as rotas do
 * escritório. PostgreSQL real, rotas reais, dados fictícios.
 *
 * Antes: com uma atividade na OS, o técnico chamava o PUT da atividade do escritório (trocava status, datas e equipe e
 * concluía sem as regras do app), o orçamento da OS e o relatório de OUTRA atividade da mesma OS.
 * Agora: essas rotas respondem 403 ("Esta área é do painel...") no modo técnico. O escritório segue igual.
 *
 * E o principal: o técnico continua fazendo TUDO o que faz hoje na OS dele pelo app do colaborador — abrir a
 * atividade, iniciar, fotos (do equipamento e da OS), materiais, concluir, assinatura do cliente e enviar o link do
 * aceite, tudo pela fila de sincronização offline (/api/tecnico/sync), e ver as fotos depois.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-app-colaborador-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MSG_PAINEL_BLOQUEADO } from "@/lib/tecnico/painel";
import { PNG, dataUrl } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_seg17_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async () => ({ data: { id: "x" } }) }; } }));

const comoTecnico = (permissoes: Permissoes = PRESETS.TECNICO) => {
  sessao.atual = { user: { id: "uT", name: "João", email: "joao@exemplo.test", empresaId: "e1", role: "TECNICO", permissoes, tecnicoId: "t1" } };
};
// A empresa pode dar ao técnico "Enviar relatório ao cliente" (Equipes › perfis): nem assim as rotas do escritório
const TECNICO_COM_ENVIO = montarPermissoes({
  dashboard: ["visualizar"], ordens: ["visualizar", "criar", "editar", "concluir", "enviarRelatorio"], equipamentos: ["visualizar", "criar", "editar"],
});
const comoEscritorio = () => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@exemplo.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, qs = "", cabecalhos: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${qs}`, {
    method: metodo, headers: { "Content-Type": "application/json", ...cabecalhos }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const APARELHO = { "x-forwarded-for": "189.10.20.30", "user-agent": "Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile" };
const sync = async (operacoes: unknown[]) => {
  const r = await chamar("tecnico/sync", "POST", {}, { operacoes }, "", APARELHO);
  expect(r.status, JSON.stringify(r.json)).toBe(200);
  return r.json.resultados as { ok: boolean; status: number; erro?: string; dados?: any }[];
};
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const FOTO = dataUrl("image/png", PNG);
const ASSINATURA = `data:image/png;base64,${"iVBORw0KGgo".padEnd(400, "A")}`;

describe.skipIf(!URL_PG)("SEG-17: o técnico faz tudo pelo app na OS dele; as rotas do escritório não (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const { criptografar } = await import("@/lib/crypto");

    await prisma.empresa.create({ data: { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "contato@exemplo.test" } });
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: criptografar("re_teste"), remetente: "avisos@exemplo.test", nomeRemetente: "Empresa Exemplo" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@exemplo.test", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "João", email: "joao@exemplo.test", senha: "x", role: "TECNICO" },
      { id: "uT2", empresaId: "e1", nome: "Maria", email: "maria@exemplo.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@exemplo.test" },
      { id: "t2", empresaId: "e1", nome: "Maria Souza", cpf: "2", telefone: "2", email: "maria@exemplo.test" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado Exemplo", cpfCnpj: "1", email: "compras@mercado.test" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Loja Centro" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome: "Split Sala" } });

    const os = (id: string, numero: string) => ({ id, empresaId: "e1", numero, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: `Manutenção ${numero}`, status: "EM_ANDAMENTO" });
    await prisma.ordemServico.createMany({ data: [os("osApp", "OS-1"), os("osMista", "OS-2")] });
    const at = (id: string, ordemServicoId: string, tecnicoId: string, status = "AGENDADA") =>
      ({ id, empresaId: "e1", ordemServicoId, titulo: "Preventiva", tecnicoId, status, dataAgendada: new Date() });
    // osApp: só a atividade do João (é a última da OS: o aceite é oferecido). osMista: a do João e a da Maria
    await prisma.atividadeOs.createMany({ data: [at("aApp", "osApp", "t1"), at("aJoao", "osMista", "t1", "EM_ANDAMENTO"), at("aMaria", "osMista", "t2", "EM_ANDAMENTO")] });
    await prisma.atividadeEquipamento.createMany({ data: [
      { atividadeId: "aApp", equipamentoId: "eq1" }, { atividadeId: "aJoao", equipamentoId: "eq1" }, { atividadeId: "aMaria", equipamentoId: "eq1" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("pelo app, na OS dele: abrir, iniciar, fotos, materiais, concluir, assinatura e o link do aceite (fila offline)", async () => {
    comoTecnico();
    // Abrir a atividade no app
    const aberta = await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "aApp" });
    expect(aberta.status).toBe(200);

    // A fila feita sem sinal sobe inteira: iniciar, foto do equipamento, foto da OS, material, equipamento feito, concluir
    const fila = [
      op("iniciar", "aApp"),
      op("foto", "aApp", { equipamentoId: "eq1", dados: { dataUrl: FOTO, momento: "ANTES", clientId: "seg17-foto-antes-01" } }),
      op("fotoOs", "aApp", { dados: { dataUrl: FOTO, equipamentoId: null, legenda: "Quadro elétrico", clientId: "seg17-foto-os-0001" } }),
      op("material", "aApp", { dados: { clientId: "seg17-material-001", quantidade: 2, equipamentoId: null, produtoId: null, descricao: "Fita isolante", unidade: "un" } }),
      op("equipamento", "aApp", { equipamentoId: "eq1", dados: { feito: true } }),
      op("concluir", "aApp", { dados: { resumo: "Preventiva feita." } }),
    ];
    const r = await sync(fila);
    expect(r.map((x) => [x.ok, x.erro ?? null])).toEqual(fila.map(() => [true, null]));

    expect((await prisma.atividadeOs.findUnique({ where: { id: "aApp" } })).status).toBe("CONCLUIDA");
    const fotoEquip = await prisma.fotoAtendimento.findFirst({ where: { atividadeId: "aApp", clientId: "seg17-foto-antes-01" } });
    const fotoOs = await prisma.osAnexo.findFirst({ where: { ordemServicoId: "osApp", clientId: "seg17-foto-os-0001" } });
    expect(fotoEquip).toBeTruthy();
    expect(fotoOs).toBeTruthy();
    expect(await prisma.atividadeMaterial.count({ where: { atividadeId: "aApp" } })).toBe(1);

    // Ver as fotos depois (a galeria do app lê por estas rotas)
    expect((await chamar("ordens/[id]/anexos/[anexoId]", "GET", { id: "osApp", anexoId: fotoOs.id }, undefined, "?inline=1")).status).toBe(200);
    expect((await chamar("fotos-atendimento/[id]", "GET", { id: fotoEquip.id })).status).toBe(200);

    // Enviar o link do aceite ao cliente pelo app (o botão do app chama esta rota da OS)
    const enviar = await chamar("ordens/[id]/aceite/enviar", "POST", { id: "osApp" });
    expect(enviar.status, JSON.stringify(enviar.json)).toBe(200);

    // A assinatura do cliente no aparelho, pela fila
    const [assinatura] = await sync([op("aceite", "aApp", { dados: { nome: "Cliente Exemplo da Silva", assinatura: ASSINATURA } })]);
    expect([assinatura.ok, assinatura.erro ?? null]).toEqual([true, null]);
    expect(await prisma.osAceite.findUnique({ where: { ordemServicoId: "osApp" } })).toMatchObject({ situacao: "CONFIRMADO", metodo: "LOCAL", colhidoPorId: "uT" });

    // Reenviar a mesma fila (resposta perdida) não duplica nada
    const de_novo = await sync(fila);
    expect(de_novo.every((x) => x.ok)).toBe(true);
    expect(await prisma.atividadeMaterial.count({ where: { atividadeId: "aApp" } })).toBe(1);
  });

  it("na OS dele, as rotas do escritório respondem 403: PUT da atividade, orçamento da OS, relatório de outra atividade", async () => {
    comoTecnico();
    const antes = await prisma.atividadeOs.findUnique({ where: { id: "aJoao" } });

    const put = await chamar("ordens/[id]/atividades/[atividadeId]", "PUT", { id: "osMista", atividadeId: "aJoao" }, { status: "CONCLUIDA" });
    expect([put.status, put.json?.erro]).toEqual([403, MSG_PAINEL_BLOQUEADO]);
    const datas = await chamar("ordens/[id]/atividades/[atividadeId]", "PUT", { id: "osMista", atividadeId: "aJoao" }, { dataAgendada: "2030-01-01T10:00:00.000Z", tecnicoIds: ["t1", "t2"] });
    expect(datas.status).toBe(403);
    const depois = await prisma.atividadeOs.findUnique({ where: { id: "aJoao" } });
    expect([depois.status, depois.dataAgendada?.toISOString()]).toEqual([antes.status, antes.dataAgendada?.toISOString()]);

    const orc = await chamar("ordens/[id]/orcamento", "POST", { id: "osMista" }, {});
    expect([orc.status, orc.json?.erro]).toEqual([403, MSG_PAINEL_BLOQUEADO]);

    // O relatório da atividade da Maria, na mesma OS (com "Enviar relatório" no perfil: sem ele, o RBAC já barrava)
    comoTecnico(TECNICO_COM_ENVIO);
    const link = await chamar("ordens/[id]/atividades/[atividadeId]/link-relatorio", "POST", { id: "osMista", atividadeId: "aMaria" });
    expect([link.status, link.json?.erro]).toEqual([403, MSG_PAINEL_BLOQUEADO]);
    const conteudo = await chamar("ordens/[id]/atividades/[atividadeId]/relatorio-conteudo", "PUT", { id: "osMista", atividadeId: "aMaria" }, { texto: "reescrito" });
    expect(conteudo.status).toBe(403);
  });

  it("o escritório segue igual nas mesmas rotas", async () => {
    comoEscritorio();
    const put = await chamar("ordens/[id]/atividades/[atividadeId]", "PUT", { id: "osMista", atividadeId: "aJoao" }, { titulo: "Preventiva trimestral" });
    expect(put.status, JSON.stringify(put.json)).toBe(200);
    expect((await prisma.atividadeOs.findUnique({ where: { id: "aJoao" } })).titulo).toBe("Preventiva trimestral");
    const link = await chamar("ordens/[id]/atividades/[atividadeId]/link-relatorio", "POST", { id: "osMista", atividadeId: "aMaria" });
    expect(link.status, JSON.stringify(link.json)).toBeLessThan(300);
  });
});
