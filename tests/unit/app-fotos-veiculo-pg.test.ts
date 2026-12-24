/**
 * FOTOS DO VEÍCULO PELO APP ("Pedir fotos ao responsável") com as rotas reais e o Prisma real num PostgreSQL real:
 *  - a rota do escritório (GET/POST/DELETE /api/veiculos/:id/pedido-fotos): permissão de editar veículo, sem
 *    responsável, inativo, multiempresa, um aberto por veículo, responsável trocado, cancelar;
 *  - o que o app recebe: o Meu dia (pedidosFotos) e o resumo do checklist do veículo (fotosPedidas), só os abertos do
 *    responsável de agora; módulo Veículos desligado = nada;
 *  - a op `fotosVeiculo` pela fila (processarLote): grava no cadastro só os ângulos enviados, marca o pedido atendido,
 *    idempotente (o mesmo envio de novo não grava outra vez), e as recusas curtas (cancelado, outro responsável, já
 *    atendido, ângulo não pedido, com OS) sem travar o resto.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/app-fotos-veiculo-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, PRESETS, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_fotos_veiculo_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const logar = (permissoes: Permissoes, o: { empresaId?: string; id?: string; role?: string; tecnicoId?: string | null } = {}) => {
  sessao.atual = { user: { id: o.id ?? "g1", name: "Gestora", email: `${o.id ?? "g1"}@x.com`, empresaId: o.empresaId ?? "e1", role: o.role ?? "ADMIN", permissoes, tecnicoId: o.tecnicoId ?? null } };
};
const GESTOR = (empresaId = "e1") => logar(permissoesTotais(), { empresaId, id: empresaId === "e1" ? "g1" : "g2" });
const TECNICO = (tecnicoId = "t1") => logar(PRESETS.TECNICO as Permissoes, { role: "TECNICO", id: tecnicoId === "t1" ? "u1" : "u2", tecnicoId });

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const url = `http://localhost/api/${rota.replace("[id]", params.id ?? "")}`;
  const req = new NextRequest(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const texto = await res.text();
  let json: any = null; try { json = JSON.parse(texto); } catch { /* sem corpo */ }
  return { status: res.status, json };
}
const pedido = (veiculoId: string, metodo = "GET") => chamar("veiculos/[id]/pedido-fotos", metodo, { id: veiculoId }, metodo === "POST" ? {} : undefined);

// Imagens de verdade (o servidor decide o tipo pelos bytes)
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const PNG2 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

describe.skipIf(!URL_PG)("Fotos do veículo pelo app (PostgreSQL real)", () => {
  let prisma: any;
  let esquecerModulos: (e?: string) => void;
  let processarLote: typeof import("@/lib/tecnico/sync").processarLote;
  let resumoPorteiro: typeof import("@/lib/checklist-diario/servidor").resumoPorteiro;
  let pedidosFotosDoTecnico: typeof import("@/lib/veiculos/pedido-fotos-server").pedidosFotosDoTecnico;
  const ator = (tecnicoId = "t1", usuarioId = tecnicoId === "t1" ? "u1" : "u2", empresaId = "e1") => ({ empresaId, usuarioId, escopo: { restrito: true, tecnicoId } });
  const op = (dados: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo: "fotosVeiculo", atividadeId: "sem-os", dados: { clientId: randomUUID(), ...dados }, ...extra });
  async function desligarVeiculos(fn: () => Promise<void>) {
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "veiculos", ativo: false } }); esquecerModulos();
    try { await fn(); } finally { await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1", modulo: "veiculos" } }); esquecerModulos(); }
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ esquecerModulos } = await import("@/lib/modulos/servidor"));
    ({ processarLote } = await import("@/lib/tecnico/sync"));
    ({ resumoPorteiro } = await import("@/lib/checklist-diario/servidor"));
    ({ pedidosFotosDoTecnico } = await import("@/lib/veiculos/pedido-fotos-server"));
    await Promise.all(["veiculos/[id]/pedido-fotos", "tecnico/meu-dia"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Carlos", email: "u1@x.com", senha: "x", role: "TECNICO" }, { id: "u2", empresaId: "e1", nome: "Dani", email: "u2@x.com", senha: "x", role: "TECNICO" },
      { id: "g1", empresaId: "e1", nome: "Gestora", email: "g1@x.com", senha: "x" }, { id: "g2", empresaId: "e2", nome: "Gestor 2", email: "g2@x.com", senha: "x" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Carlos", cpf: "1", telefone: "1", email: "u1@x.com" },
      { id: "t2", empresaId: "e1", nome: "Dani", cpf: "2", telefone: "2", email: "u2@x.com" },
      { id: "tx", empresaId: "e2", nome: "Outro", cpf: "3", telefone: "3" },
    ] });
    await prisma.veiculo.createMany({ data: [
      { id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Strada", responsavelId: "t1", fotos: [PNG, PNG, PNG], fotosRotulos: ["FRENTE", "TRASEIRA", "OUTRO"] },
      { id: "v2", empresaId: "e1", placa: "XYZ9K87", modelo: "Fiorino" }, // sem responsável
      { id: "v3", empresaId: "e1", placa: "DEF4G56", modelo: "Saveiro", responsavelId: "t1", status: "INATIVO" },
      { id: "vx", empresaId: "e2", placa: "OUT0R00", modelo: "Outro", responsavelId: "tx" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    await prisma.veiculoPedidoFotos.deleteMany({});
    await prisma.syncOperacao.deleteMany({});
    await prisma.veiculo.update({ where: { id: "v1" }, data: { responsavelId: "t1", fotos: [PNG, PNG, PNG], fotosRotulos: ["FRENTE", "TRASEIRA", "OUTRO"] } });
    GESTOR();
  });

  describe("a rota do escritório", () => {
    it("pede ao responsável de agora; pedir de novo devolve o mesmo (um aberto por veículo); GET mostra a linha", async () => {
      const r = await pedido("v1", "POST");
      expect(r.status).toBe(201);
      expect(r.json.pedido).toMatchObject({ tecnico: { id: "t1", nome: "Carlos" }, angulos: ["FRENTE", "TRASEIRA", "LATERAL_ESQUERDA", "LATERAL_DIREITA"] });
      const de_novo = await pedido("v1", "POST");
      expect(de_novo.status).toBe(200);
      expect(de_novo.json).toMatchObject({ novo: false, pedido: { id: r.json.pedido.id } });
      expect(await prisma.veiculoPedidoFotos.count()).toBe(1);
      expect(await prisma.veiculoPedidoFotos.findFirst({ select: { pedidoPorId: true, empresaId: true } })).toEqual({ pedidoPorId: "g1", empresaId: "e1" });
      const g = await pedido("v1");
      expect(g.status).toBe(200);
      expect(g.json).toMatchObject({ responsavel: { id: "t1", nome: "Carlos" }, motivoSemPedir: null, aberto: { id: r.json.pedido.id, tecnico: { nome: "Carlos" } }, ultimoAtendido: null });
    });

    it("sem responsável ou inativo: recusa (e o GET diz o motivo do botão apagado)", async () => {
      expect(await pedido("v2", "POST")).toMatchObject({ status: 409, json: { erro: "Sem responsável no veículo." } });
      expect((await pedido("v2")).json).toMatchObject({ responsavel: null, motivoSemPedir: "Sem responsável no veículo", aberto: null });
      expect(await pedido("v3", "POST")).toMatchObject({ status: 409, json: { erro: "Veículo inativo." } });
      expect(await prisma.veiculoPedidoFotos.count()).toBe(0);
    });

    it("responsável trocado depois do pedido: pedir de novo cancela o antigo e pede ao novo", async () => {
      const a = await pedido("v1", "POST");
      await prisma.veiculo.update({ where: { id: "v1" }, data: { responsavelId: "t2" } });
      const b = await pedido("v1", "POST");
      expect(b.status).toBe(201);
      expect(b.json.pedido.tecnico).toEqual({ id: "t2", nome: "Dani" });
      const antigo = await prisma.veiculoPedidoFotos.findUnique({ where: { id: a.json.pedido.id } });
      expect(antigo.canceladoEm).not.toBeNull();
    });

    it("cancelar: o aberto deixa de valer; sem aberto, 404", async () => {
      await pedido("v1", "POST");
      expect((await pedido("v1", "DELETE")).status).toBe(200);
      expect((await pedido("v1")).json.aberto).toBeNull();
      expect((await pedido("v1", "DELETE")).status).toBe(404);
    });

    it("permissão: ver com Veículos › Visualizar; pedir e cancelar só com a que edita veículo (Gerenciar)", async () => {
      TECNICO();
      expect((await pedido("v1")).status).toBe(200);
      expect((await pedido("v1", "POST")).status).toBe(403);
      expect((await pedido("v1", "DELETE")).status).toBe(403);
      logar(montarPermissoes({ veiculos: ["visualizar", "gerenciar"] }), { role: "OPERADOR" });
      expect((await pedido("v1", "POST")).status).toBe(201);
      expect(await prisma.veiculoPedidoFotos.count()).toBe(1);
    });

    it("multiempresa: o veículo de outra empresa é 404 para ver, pedir e cancelar", async () => {
      GESTOR("e2");
      expect((await pedido("v1")).status).toBe(404);
      expect((await pedido("v1", "POST")).status).toBe(404);
      GESTOR("e1");
      expect((await pedido("vx", "POST")).status).toBe(404);
      expect(await prisma.veiculoPedidoFotos.count()).toBe(0);
    });

    it("módulo Veículos desligado: a rota é barrada", async () => {
      await desligarVeiculos(async () => { expect((await pedido("v1", "POST")).status).toBe(403); });
    });
  });

  describe("o que o app recebe", () => {
    it("Meu dia: os abertos do responsável de agora; o de outro, o cancelado e o de veículo trocado de responsável não", async () => {
      await pedido("v1", "POST");
      TECNICO("t1");
      const r = await chamar("tecnico/meu-dia", "GET");
      expect(r.status).toBe(200);
      expect(r.json.pedidosFotos).toEqual([expect.objectContaining({ veiculoId: "v1", placa: "ABC1D23", modelo: "Strada", angulos: ["FRENTE", "TRASEIRA", "LATERAL_ESQUERDA", "LATERAL_DIREITA"] })]);
      TECNICO("t2");
      expect((await chamar("tecnico/meu-dia", "GET")).json.pedidosFotos).toEqual([]);
      // o escritório trocou o responsável sem pedir de novo: o pedido antigo some do app de quem não é mais o responsável
      await prisma.veiculo.update({ where: { id: "v1" }, data: { responsavelId: "t2" } });
      expect(await pedidosFotosDoTecnico("e1", "t1")).toEqual([]);
      await prisma.veiculo.update({ where: { id: "v1" }, data: { responsavelId: "t1" } });
      expect(await pedidosFotosDoTecnico("e1", "t1")).toHaveLength(1);
      GESTOR(); await pedido("v1", "DELETE");
      expect(await pedidosFotosDoTecnico("e1", "t1")).toEqual([]);
      expect(await pedidosFotosDoTecnico("e2", "t1")).toEqual([]); // multiempresa
    });

    it("módulo Veículos desligado: o app não recebe pedido nenhum", async () => {
      await pedido("v1", "POST");
      await desligarVeiculos(async () => { expect(await pedidosFotosDoTecnico("e1", "t1")).toEqual([]); });
    });

    it("checklist do veículo: o pedido do veículo padrão vira o último passo (fotosPedidas); sem pedido, o resumo fica como era", async () => {
      await prisma.checklistTemplate.create({ data: { id: "tpl", empresaId: "e1", nome: "Diário", itens: { create: [{ id: "i1", categoria: "Pneus", descricao: "Calibragem", tipo: "OK_NOK", opcoes: ["OK", "NOK"] }] } } });
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { checklistDiarioAtivo: true, checklistDiarioDias: [0, 1, 2, 3, 4, 5, 6], checklistDiarioTemplateId: "tpl" } });
      await prisma.tecnico.update({ where: { id: "t1" }, data: { veiculoId: "v1" } });
      try {
        const sem = await resumoPorteiro("e1", "t1");
        expect(sem).not.toBeNull();
        expect(sem).not.toHaveProperty("fotosPedidas");
        const p = await pedido("v1", "POST");
        expect((await resumoPorteiro("e1", "t1"))!.fotosPedidas).toEqual({ pedidoId: p.json.pedido.id, angulos: ["FRENTE", "TRASEIRA", "LATERAL_ESQUERDA", "LATERAL_DIREITA"] });
      } finally {
        await prisma.tecnico.update({ where: { id: "t1" }, data: { veiculoId: null } });
        await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { checklistDiarioAtivo: false, checklistDiarioTemplateId: null } });
        await prisma.checklistTemplate.delete({ where: { id: "tpl" } });
      }
    });
  });

  describe("as fotos que voltam pela fila (op fotosVeiculo)", () => {
    it("substitui no cadastro só os ângulos enviados (o resto fica), marca o pedido atendido; reenviar não grava de novo", async () => {
      const p = (await pedido("v1", "POST")).json.pedido;
      const o = op({ pedidoId: p.id, fotos: [{ angulo: "TRASEIRA", dataUrl: PNG2 }, { angulo: "LATERAL_DIREITA", dataUrl: PNG2 }] });
      const [r] = await processarLote(ator(), [o]);
      expect(r).toMatchObject({ ok: true, dados: { pedidoId: p.id, veiculoId: "v1", angulos: ["TRASEIRA", "LATERAL_DIREITA"] } });
      const v = await prisma.veiculo.findUnique({ where: { id: "v1" }, select: { fotos: true, fotosRotulos: true } });
      expect(v.fotosRotulos).toEqual(["FRENTE", "TRASEIRA", "LATERAL_DIREITA", "OUTRO"]);
      expect(v.fotos).toEqual([PNG, PNG2, PNG2, PNG]);
      const ped = await prisma.veiculoPedidoFotos.findUnique({ where: { id: p.id } });
      expect(ped.atendidoEm).not.toBeNull();
      expect(ped.atendidoClientId).toBe(o.dados.clientId);
      // o mesmo envio de novo (mesma op): repetida; o mesmo clientId noutra op (reenvio do aparelho): "já estava"
      expect((await processarLote(ator(), [o]))[0]).toMatchObject({ ok: true, repetida: true });
      expect((await processarLote(ator(), [{ ...o, id: randomUUID() }]))[0]).toMatchObject({ ok: true, dados: { jaEstava: true } });
      // outro envio para o pedido já atendido: recusa curta
      expect((await processarLote(ator(), [op({ pedidoId: p.id, fotos: [{ angulo: "FRENTE", dataUrl: PNG2 }] })]))[0]).toMatchObject({ ok: false, status: 409, erro: "As fotos deste pedido já foram enviadas." });
      // a tela do escritório: "Fotos recebidas de Carlos em …"
      expect((await pedido("v1")).json).toMatchObject({ aberto: null, ultimoAtendido: { tecnicoNome: "Carlos" } });
    });

    it("recusas curtas que não travam: cancelado, outro responsável, ângulo não pedido, foto inválida, com OS, sem colaborador", async () => {
      const p = (await pedido("v1", "POST")).json.pedido;
      await prisma.veiculoPedidoFotos.update({ where: { id: p.id }, data: { angulos: ["FRENTE"] } });
      const lote = await processarLote(ator(), [
        op({ pedidoId: p.id, fotos: [{ angulo: "TRASEIRA", dataUrl: PNG2 }] }),
        op({ pedidoId: p.id, fotos: [{ angulo: "FRENTE", dataUrl: "data:image/png;base64,PGh0bWw+PC9odG1sPgAAAAAAAAAAAA==" }] }),
        op({ pedidoId: p.id, fotos: [{ angulo: "FRENTE", dataUrl: PNG2 }] }, { atividadeId: "a-qualquer" }),
        op({ pedidoId: "nao-existe", fotos: [{ angulo: "FRENTE", dataUrl: PNG2 }] }),
      ]);
      expect(lote.map((r) => [r.ok, r.status])).toEqual([[false, 400], [false, 400], [false, 400], [false, 404]]);
      expect(lote[0].erro).toBe("Foto de um lado do veículo que não foi pedido.");
      expect(lote[2].erro).toBe("As fotos do veículo não são de uma OS.");
      expect(lote.some((r) => r.adiada)).toBe(false); // nada espera nada
      // sem colaborador ligado ao login
      expect((await processarLote({ empresaId: "e1", usuarioId: "g1", escopo: { restrito: false, tecnicoId: null } }, [op({ pedidoId: p.id, fotos: [{ angulo: "FRENTE", dataUrl: PNG2 }] })]))[0]).toMatchObject({ ok: false, status: 403 });
      // outro responsável (o escritório trocou depois do pedido)
      await prisma.veiculo.update({ where: { id: "v1" }, data: { responsavelId: "t2" } });
      expect((await processarLote(ator(), [op({ pedidoId: p.id, fotos: [{ angulo: "FRENTE", dataUrl: PNG2 }] })]))[0]).toMatchObject({ ok: false, status: 409, erro: "O veículo agora é de outro responsável." });
      expect((await processarLote(ator("t2"), [op({ pedidoId: p.id, fotos: [{ angulo: "FRENTE", dataUrl: PNG2 }] })]))[0]).toMatchObject({ ok: false, status: 409, erro: "O veículo agora é de outro responsável." });
      // cancelado
      await prisma.veiculo.update({ where: { id: "v1" }, data: { responsavelId: "t1" } });
      await pedido("v1", "DELETE");
      expect((await processarLote(ator(), [op({ pedidoId: p.id, fotos: [{ angulo: "FRENTE", dataUrl: PNG2 }] })]))[0]).toMatchObject({ ok: false, status: 409, erro: "O escritório cancelou este pedido de fotos." });
      // multiempresa: o pedido de outra empresa não existe para este colaborador
      expect((await processarLote(ator("tx", "g2", "e2"), [op({ pedidoId: p.id, fotos: [{ angulo: "FRENTE", dataUrl: PNG2 }] })]))[0]).toMatchObject({ ok: false, status: 404 });
      // nada mudou no cadastro
      expect((await prisma.veiculo.findUnique({ where: { id: "v1" }, select: { fotos: true } })).fotos).toEqual([PNG, PNG, PNG]);
    });

    it("a recusa não segura o que vem depois sem OS (a despesa sem OS e as outras fotos seguem no mesmo lote)", async () => {
      const p = (await pedido("v1", "POST")).json.pedido;
      const [recusada, depois] = await processarLote(ator(), [
        op({ pedidoId: "nao-existe", fotos: [{ angulo: "FRENTE", dataUrl: PNG2 }] }),
        op({ pedidoId: p.id, fotos: [{ angulo: "FRENTE", dataUrl: PNG2 }] }),
      ]);
      expect(recusada.ok).toBe(false);
      expect(depois).toMatchObject({ ok: true });
      expect((await prisma.veiculo.findUnique({ where: { id: "v1" }, select: { fotos: true } })).fotos[0]).toBe(PNG2);
    });

    // Cada perfil no seu dia (24/12): o pedido chega ao Auxiliar responsável pelo veículo (só OS › Visualizar), e a fila recusava
    it("quem só consulta OS e responde pelo veículo envia as fotos pedidas; as gravações de OS seguem recusadas", async () => {
      const p = (await pedido("v1", "POST")).json.pedido;
      logar(PRESETS.AUXILIAR as Permissoes, { role: "AUXILIAR", id: "u1", tecnicoId: "t1" });
      const enviar = (operacoes: unknown[]) => chamar("tecnico/sync", "POST", {}, { operacoes, agora: new Date().toISOString() });
      const foto = op({ pedidoId: p.id, fotos: [{ angulo: "FRENTE", dataUrl: PNG2 }] });
      const material = { id: randomUUID(), tipo: "material", atividadeId: "a-qualquer", dados: { clientId: randomUUID(), descricao: "Fita", quantidade: 1 } };
      const r = await enviar([material, foto]);
      expect(r.status).toBe(200);
      expect(r.json.resultados.find((x: any) => x.id === foto.id)).toMatchObject({ ok: true });
      expect(r.json.resultados.find((x: any) => x.id === material.id)).toMatchObject({ ok: false, status: 403 });
      expect((await enviar([material])).status).toBe(403);
      // o pedido é de quem responde pelo veículo: outro Auxiliar não atende
      const p2 = (GESTOR(), (await pedido("v1", "POST")).json.pedido);
      logar(PRESETS.AUXILIAR as Permissoes, { role: "AUXILIAR", id: "u2", tecnicoId: "t2" });
      expect((await enviar([op({ pedidoId: p2.id, fotos: [{ angulo: "FRENTE", dataUrl: PNG2 }] })])).json.resultados[0]).toMatchObject({ ok: false, status: 409 });
    });
  });
});
