/**
 * SEG-03 (varredura de segurança 18/12) — no modo técnico, as rotas de OS do escritório respeitam o escopo do técnico.
 * PostgreSQL real, rotas reais, dados fictícios.
 *
 * Antes: o perfil de técnico tem Ordens (visualizar/criar/editar/concluir) e as rotas /api/ordens/[id]/… só
 * conferiam a empresa. Com o id de qualquer OS da empresa, o técnico pelo app (ou por uma chamada direta):
 *  - baixava e apagava anexos e fotos, lia a foto do atendimento de qualquer equipamento;
 *  - se colocava numa atividade nova de qualquer OS (e daí tinha a execução inteira dela);
 *  - criava o link público do relatório de atividade alheia, reescrevia o relatório;
 *  - achava as OS de todos na busca do topo e baixava a planilha das atividades da empresa.
 * Agora: OS sem atividade dele (responsável ou na composição) responde 403 com o aviso de sempre do app ("Esta OS
 * não está atribuída a você"); a foto do atendimento de outra atividade, 404 (como a do serviço adicional); criar
 * atividade, busca do topo, sugestões e planilhas são do painel (403). O escritório segue igual.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-escopo-tecnico-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_seg03_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const como = (u: Record<string, unknown>) => { sessao.atual = { user: u }; };
const comoAdmin = () => como({ id: "uA", name: "adm", email: "ua@exemplo.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null });
const TEC = { ana: ["uAna", "tAna"], beto: ["uBeto", "tBeto"], caio: ["uCaio", "tCaio"] } as const;
const comoTec = (quem: keyof typeof TEC) => {
  const [id, tecnicoId] = TEC[quem];
  como({ id, name: id, email: `${id.toLowerCase()}@exemplo.test`, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId });
};

async function chamar(rota: string, metodo = "GET", params: Record<string, string> = {}, corpo?: unknown, qs = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${qs}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.clone().json().catch(() => null) };
}

// PNG 1x1
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe.skipIf(!URL_PG)("SEG-03: escopo do técnico nas rotas de OS do escritório (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.create({ data: { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "contato@exemplo.test" } });
    const usuario = (id: string, role = "TECNICO") => ({ id, empresaId: "e1", nome: id, email: `${id.toLowerCase()}@exemplo.test`, senha: "x", role });
    await prisma.usuario.createMany({ data: [usuario("uA", "ADMIN"), usuario("uAna"), usuario("uBeto"), usuario("uCaio")] });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.tipoOs.create({ data: { id: "tpCorr", empresaId: "e1", nome: "Corretiva", exigeEquipamento: false } });
    for (const [id, cpf, email] of [["tAna", "1", "uana"], ["tBeto", "2", "ubeto"], ["tCaio", "3", "ucaio"]]) {
      await prisma.tecnico.create({ data: { id, empresaId: "e1", nome: id, cpf, telefone: "1", email: `${email}@exemplo.test`, competencias: { connect: { id: "tpCorr" } } } });
    }
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado Exemplo", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Loja Centro" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome: "Split Sala" } });

    // OS da Ana (responsável) e OS do Beto (responsável), com o Caio na composição da atividade do Beto
    for (const [os, num, ativ, tec, equipe] of [["osAna", "OS-1", "aAna", "tAna", ["tAna"]], ["osBeto", "OS-2", "aBeto", "tBeto", ["tBeto", "tCaio"]]] as const) {
      await prisma.ordemServico.create({ data: { id: os, empresaId: "e1", numero: num, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: `Manutenção ${num}`, status: "EM_ANDAMENTO" } });
      await prisma.atividadeOs.create({ data: {
        id: ativ, empresaId: "e1", ordemServicoId: os, titulo: "Preventiva", tipoOsId: "tpCorr", tecnicoId: tec, status: "EM_ANDAMENTO",
        tecnicosEquipe: { create: equipe.map((tecnicoId) => ({ tecnicoId })) },
      } });
      await prisma.osAnexo.create({ data: { id: `anx-${os}`, ordemServicoId: os, nome: "foto.png", tipo: "image/png", tamanho: 70, conteudo: PNG, atividadeId: ativ } });
      await prisma.fotoAtendimento.create({ data: { id: `fa-${os}`, empresaId: "e1", atividadeId: ativ, equipamentoId: "eq1", url: PNG } });
    }
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  describe("parceiro: o perfil \"Só os próprios\" no app", () => {
    const SO_DELE = { ...PRESETS.TECNICO, ordens: { ...PRESETS.TECNICO.ordens, verSoProprios: true } };
    const comoParceiro = () => { comoTec("ana"); sessao.atual.user.permissoes = SO_DELE; };
    beforeAll(async () => {
      await prisma.atividadeEquipamento.create({ data: { atividadeId: "aAna", equipamentoId: "eq1" } });
      await prisma.ordemServico.create({ data: { id: "osPassada", empresaId: "e1", numero: "OS-77", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Troca do capacitor", status: "CONCLUIDA", dataConclusao: new Date() } });
      await prisma.atividadeOs.create({ data: { id: "aPassada", empresaId: "e1", ordemServicoId: "osPassada", titulo: "Corretiva", tipoOsId: "tpCorr", tecnicoId: "tBeto", status: "CONCLUIDA", dataAgendada: new Date(), iniciadaEm: new Date(), concluidaEm: new Date() } });
      await prisma.atividadeEquipamento.create({ data: { atividadeId: "aPassada", equipamentoId: "eq1", feito: true, feitoEm: new Date() } });
      await prisma.qrcode.create({ data: { id: "qr1", empresaId: "e1", codigo: "QR-1", tokenPublico: "tok-eq1", equipamentoId: "eq1" } });
    });

    it("a própria OS abre sem nada de outra OS; a equipe própria segue vendo o atendimento anterior", async () => {
      comoTec("ana");
      const equipe = await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "aAna" });
      expect(JSON.stringify(equipe.json)).toContain("OS-77");
      comoParceiro();
      const r = await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "aAna" });
      expect(r.status).toBe(200);
      expect(JSON.stringify(r.json)).not.toContain("OS-77");
      expect(r.json.execucao.equipamentos).toHaveLength(1);
      expect((await chamar("tecnico/atividades/[atividadeId]/antes-de-comecar", "POST", { atividadeId: "aAna" })).json).toEqual({ base: null, linhas: [] });
      expect(JSON.stringify((await chamar("tecnico/equipamentos/qr", "GET", {}, undefined, "?valor=tok-eq1")).json)).not.toContain("OS-77");
      expect((await chamar("ordens/[id]/anexos/[anexoId]", "GET", { id: "osAna", anexoId: "anx-osAna" }, undefined, "?inline=1")).status).toBe(200);
      expect((await chamar("fotos-atendimento/[id]", "GET", { id: "fa-osAna" })).status).toBe(200);
    });

    it("as listas da empresa inteira não respondem ao login do app; ao escritório, sim", async () => {
      const LISTAS = ["clientes", "clientes/opcoes", "contratos", "equipamentos"];
      comoTec("ana");
      for (const l of LISTAS) expect([l, (await chamar(l)).status]).toEqual([l, 403]);
      comoAdmin();
      for (const l of LISTAS) expect([l, (await chamar(l)).status]).toEqual([l, 200]);
    });

    it("escolher cliente: o parceiro não recebe a lista; quem abre OS pelo app e o escritório com a mesma marca, sim", async () => {
      comoParceiro();
      expect((await chamar("escolha-cadastro")).status).toBe(403);
      comoTec("ana"); sessao.atual.user.permissoes = { ...PRESETS.TECNICO, ordens: { ...PRESETS.TECNICO.ordens, criar: true } };
      expect((await chamar("escolha-cadastro")).status).toBe(200);
      comoAdmin();
      sessao.atual.user = { ...sessao.atual.user, role: "OPERADOR", permissoes: { ...permissoesTotais(), ordens: { ...permissoesTotais().ordens, verSoProprios: true } } };
      expect((await chamar("escolha-cadastro")).status).toBe(200);
    });
  });

  describe("OS de outro técnico: recusada", () => {
    it("anexo da OS: baixar e apagar", async () => {
      comoTec("ana");
      const baixar = await chamar("ordens/[id]/anexos/[anexoId]", "GET", { id: "osBeto", anexoId: "anx-osBeto" }, undefined, "?inline=1");
      expect(baixar.status).toBe(403);
      expect(baixar.json.erro).toBe("Esta OS não está atribuída a este colaborador. Fale com o escritório.");
      expect((await chamar("ordens/[id]/anexos/[anexoId]", "DELETE", { id: "osBeto", anexoId: "anx-osBeto" })).status).toBe(403);
      expect(await prisma.osAnexo.count({ where: { id: "anx-osBeto" } })).toBe(1);
    });

    it("foto do atendimento (execução e histórico do equipamento)", async () => {
      comoTec("ana");
      expect((await chamar("fotos-atendimento/[id]", "GET", { id: "fa-osBeto" })).status).toBe(404);
    });

    it("link público do relatório de atividade alheia e reescrever o relatório", async () => {
      comoTec("ana");
      expect((await chamar("ordens/[id]/atividades/[atividadeId]/link-curto", "POST", { id: "osBeto", atividadeId: "aBeto" })).status).toBe(403);
      expect((await chamar("ordens/[id]/atividades/[atividadeId]/relatorio-conteudo", "PUT", { id: "osBeto", atividadeId: "aBeto" }, { texto: "reescrito" })).status).toBe(403);
    });

    it("se colocar numa atividade nova da OS", async () => {
      comoTec("ana");
      const r = await chamar("ordens/[id]/atividades", "POST", { id: "osBeto" }, { titulo: "Eu mesma", tipoOsId: "tpCorr", tecnicoId: "tAna" });
      expect(r.status).toBe(403);
      expect(await prisma.atividadeOs.count({ where: { ordemServicoId: "osBeto", tecnicoId: "tAna" } })).toBe(0);
    });
  });

  describe("o que é dele continua", () => {
    it("o responsável baixa o anexo e a foto da OS dele", async () => {
      comoTec("ana");
      expect((await chamar("ordens/[id]/anexos/[anexoId]", "GET", { id: "osAna", anexoId: "anx-osAna" }, undefined, "?inline=1")).status).toBe(200);
      expect((await chamar("fotos-atendimento/[id]", "GET", { id: "fa-osAna" })).status).toBe(200);
    });

    it("quem está na composição da atividade também", async () => {
      comoTec("caio");
      expect((await chamar("ordens/[id]/anexos/[anexoId]", "GET", { id: "osBeto", anexoId: "anx-osBeto" }, undefined, "?inline=1")).status).toBe(200);
      expect((await chamar("fotos-atendimento/[id]", "GET", { id: "fa-osBeto" })).status).toBe(200);
    });
  });

  describe("áreas do painel: 403 no modo técnico", () => {
    it.each([
      ["busca", "?q=Manuten"],
      ["atividades/export", ""],
      ["ordens/export", ""],
      ["atividades/otimizador", ""],
      ["ordens/sugestoes", "?clienteId=c1"],
      ["listas/sugestoes", "?lista=clientes&q=Merc"],
    ])("%s", async (rota, qs) => {
      comoTec("ana");
      expect((await chamar(rota, "GET", {}, undefined, qs)).status).toBe(403);
    });
  });

  describe("o escritório segue igual", () => {
    it("vê e mexe em qualquer OS da empresa", async () => {
      comoAdmin();
      expect((await chamar("ordens/[id]/anexos/[anexoId]", "GET", { id: "osBeto", anexoId: "anx-osBeto" }, undefined, "?inline=1")).status).toBe(200);
      expect((await chamar("fotos-atendimento/[id]", "GET", { id: "fa-osBeto" })).status).toBe(200);
      const nova = await chamar("ordens/[id]/atividades", "POST", { id: "osBeto" }, { titulo: "Retorno", tipoOsId: "tpCorr", tecnicoId: "tAna" });
      expect([200, 201]).toContain(nova.status);
      const busca = await chamar("busca", "GET", {}, undefined, "?q=OS-2");
      expect(busca.status).toBe(200);
      expect((await chamar("atividades/export", "GET")).status).toBe(200);
    });
  });
});
