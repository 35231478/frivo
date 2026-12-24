/**
 * Decisões do Edione sobre os perfis prontos (22/12), uma por uma, com rotas reais e PostgreSQL real:
 *  1. o Supervisor não vê CPF, RG nem documentos do colaborador;
 *  2 e 3. Supervisor cancela OS e Financeiro cancela contrato, e nada é apagado do banco;
 *  4. o Técnico cria OS pelo app e edita só as dele;
 *  5. mudar a situação da OS concluída pede "Reabrir OS" em qualquer caminho.
 * O item 6 está em sigilo-folha-pg e o 7 em seg-acesso-app-login-existente-pg. O administrador não perde nada.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/perfis-decisoes-pg
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PRESETS, ocultaDadosPessoais, permissoesTotais, veDadosPessoais } from "@/lib/permissoes";
import { MSG_CONCLUIDA_PEDE_REABRIR } from "@/lib/os/reabrir";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

const banco = bancoDeTeste("teste_perfis_decisoes");
const QUEM = {
  admin: { id: "uAdm", role: "ADMIN", permissoes: permissoesTotais() },
  supervisor: { id: "uSup", role: "OPERADOR", permissoes: PRESETS.SUPERVISOR },
  /** Um supervisor de empresa antiga: o perfil gravado antes de "Reabrir OS" entrar no Supervisor pronto */
  supervisorAntigo: { id: "uSan", role: "OPERADOR", permissoes: { ...PRESETS.SUPERVISOR, ordens: { ...PRESETS.SUPERVISOR.ordens, reabrir: false } } },
  financeiro: { id: "uFin", role: "OPERADOR", permissoes: PRESETS.FINANCEIRO },
  tecnico: { id: "uTec", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" },
  /** Login com o perfil Técnico, sem colaborador ligado */
  solto: { id: "uSol", role: "OPERADOR", permissoes: PRESETS.TECNICO, tecnicoId: null },
} as const;
const como = (q: keyof typeof QUEM) => { sessao.atual = { user: { name: q, email: `${q}@clima.ficticio`, empresaId: "e1", tecnicoId: null, ...QUEM[q] } }; };
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, qs = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const r: Response = await mod[metodo](new NextRequest(`http://localhost/api/x${qs}`, { method: metodo, headers: { "content-type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve(params) });
  const texto = await r.text();
  let json: any = null; try { json = JSON.parse(texto); } catch { /* arquivo */ }
  return { status: r.status, texto, json };
}

describe("as marcas dos perfis prontos", () => {
  it("só o Supervisor nasce com os dados pessoais ocultos; o administrador nunca é limitado", () => {
    expect(Object.entries(PRESETS).filter(([, p]) => ocultaDadosPessoais(p)).map(([k]) => k)).toEqual(["SUPERVISOR"]);
    expect(veDadosPessoais(PRESETS.SUPERVISOR)).toBe(false);
    expect(veDadosPessoais({ equipes: { gerenciar: true, ocultarDadosPessoais: true } } as any, "ADMIN")).toBe(true);
    // Decisão de 24/12: o Supervisor reabre a OS concluída; o Técnico, não
    expect(PRESETS.SUPERVISOR.ordens.reabrir).toBe(true);
    expect(PRESETS.TECNICO.ordens.reabrir).not.toBe(true);
  });
  it("não existe rota que apague OS nem contrato: 'excluir' é cancelar", () => {
    const raiz = path.resolve(__dirname, "../..");
    const os = readFileSync(path.join(raiz, "app/api/ordens/[id]/route.ts"), "utf8");
    expect(os).not.toMatch(/ordemServico\.delete/);
    const contrato = path.join(raiz, "app/api/contratos/[id]/route.ts");
    expect(existsSync(contrato)).toBe(true);
    expect(readFileSync(contrato, "utf8")).not.toMatch(/export async function DELETE|contrato\.delete/);
  });
});

describe.skipIf(!URL_PG)("decisões dos perfis prontos (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const novaOs = async (o: { status?: string; tecnicoId?: string; manual?: boolean } = {}) => {
    const i = ++n, os = `os${i}`, at = `at${i}`;
    const concluida = o.status === "CONCLUIDA";
    await prisma.ordemServico.create({ data: { id: os, empresaId: "e1", numero: `T-${i}`, clienteId: "c1", criadoPorId: "uAdm", descricao: "Manutenção preventiva", status: o.status ?? "AGENDADA", statusManual: !!o.manual, ...(concluida ? { dataConclusao: new Date() } : {}) } });
    await prisma.atividadeOs.create({ data: { id: at, empresaId: "e1", ordemServicoId: os, titulo: "Preventiva", tipoOsId: "tp1", tecnicoId: o.tecnicoId ?? "t2", status: concluida ? "CONCLUIDA" : "AGENDADA", dataAgendada: new Date(), ...(concluida ? { concluidaEm: new Date() } : {}) } });
    return { os, at };
  };
  const situacao = async (id: string) => (await prisma.ordemServico.findUnique({ where: { id } }))?.status;

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "1", email: "e@clima.ficticio" } });
    await prisma.perfilAcesso.create({ data: { id: "pTec", empresaId: "e1", nome: "Técnico", tipo: "TECNICO", permissoes: PRESETS.TECNICO } });
    for (const [k, u] of Object.entries(QUEM)) await prisma.usuario.create({ data: { id: u.id, empresaId: "e1", nome: k, email: `${k}@clima.ficticio`, senha: "x", role: u.role, ...(k === "solto" ? { perfilAcessoId: "pTec" } : {}) } });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Bruno Teste", cpf: "11144477735", rg: "998877", telefone: "1", email: "tecnico@clima.ficticio" },
      { id: "t2", empresaId: "e1", nome: "Carla Teste", cpf: "52998224725", rg: "665544", telefone: "1", email: "carla@clima.ficticio" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", tipoPessoa: "JURIDICA", cpfCnpj: "11222333000181", telefone: "11999990000", email: "c@clima.ficticio" } });
    await prisma.tipoOs.create({ data: { id: "tp1", empresaId: "e1", nome: "Preventiva" } });
    for (const id of ["t1", "t2"]) await prisma.tecnico.update({ where: { id }, data: { competencias: { connect: { id: "tp1" } } } });
    await prisma.contrato.create({ data: { id: "k1", empresaId: "e1", numero: "CT-1", clienteId: "c1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: new Date("2026-01-01"), dataFim: new Date("2027-12-31"), valorMensal: 100 } });
  }, 240_000);
  afterAll(() => banco.descer());

  it("1: a ficha e a lista chegam ao Supervisor sem CPF nem RG, e os documentos recusam; o administrador vê", async () => {
    como("supervisor");
    const ficha = await chamar("tecnicos/[id]", "GET", { id: "t1" });
    expect(ficha.status).toBe(200);
    expect(ficha.texto).not.toMatch(/11144477735|111\.444\.777-35|998877/);
    expect((await chamar("tecnicos", "GET")).texto).not.toMatch(/11144477735|52998224725|998877/);
    expect((await chamar("tecnicos/[id]/documentos", "GET", { id: "t1" })).status).toBe(403);
    como("admin");
    expect((await chamar("tecnicos/[id]", "GET", { id: "t1" })).texto).toContain("11144477735");
    expect((await chamar("tecnicos/[id]/documentos", "GET", { id: "t1" })).status).toBe(200);
  });

  it("2: o Supervisor cancela a OS e ela continua no banco", async () => {
    como("supervisor");
    const { os } = await novaOs();
    expect((await chamar("ordens/[id]", "DELETE", { id: os }, { motivo: "Cliente desistiu do serviço" })).status).toBe(200);
    expect(await situacao(os)).toBe("CANCELADA");
  });

  it("3: o Financeiro cancela o contrato e ele continua no banco", async () => {
    como("financeiro");
    expect((await chamar("contratos/[id]/status", "PATCH", { id: "k1" }, { status: "CANCELADO", motivo: "Cliente encerrou" })).status).toBe(200);
    expect((await prisma.contrato.findUnique({ where: { id: "k1" } })).status).toBe("CANCELADO");
  });

  it("4: o Técnico cria a OS pelo app, com ele como executor; a busca não traz documento nem contato do cliente", async () => {
    como("tecnico");
    const busca = await chamar("tecnico/ordens", "GET", {}, undefined, "?q=ficti");
    expect(busca.json.clientes).toEqual([{ id: "c1", nome: "Cliente Fictício", locais: [] }]);
    // Sem acento e em maiúscula também acha
    expect((await chamar("tecnico/ordens", "GET", {}, undefined, "?q=FICTICIO")).json.clientes).toHaveLength(1);
    expect((await chamar("tecnico/ordens", "GET", {}, undefined, "?q=f")).json.clientes).toEqual([]);
    const nova = { clienteId: "c1", descricao: "Aparelho pingando na sala" };
    const r = await chamar("tecnico/ordens", "POST", {}, { ...nova, tecnicoId: "t2", responsavelId: "t2" });
    expect(r.status).toBe(201);
    const at = await prisma.atividadeOs.findFirst({ where: { ordemServicoId: r.json.id } });
    expect([at.id, at.tecnicoId]).toEqual([r.json.atividadeId, "t1"]);
    // O toque repetido devolve a mesma OS
    const de_novo = await chamar("tecnico/ordens", "POST", {}, nova);
    expect([de_novo.status, de_novo.json.id]).toEqual([200, r.json.id]);
    // A tela do escritório continua do escritório
    expect((await chamar("ordens", "POST", {}, nova)).status).toBe(403);
  });

  it("4: o Técnico não edita a OS dos outros; sem colaborador ligado, consulta mas não edita", async () => {
    const { os } = await novaOs({ tecnicoId: "t2" });
    for (const quem of ["tecnico", "solto"] as const) {
      como(quem);
      expect([quem, (await chamar("ordens/[id]", "PUT", { id: os }, { descricao: "Texto trocado por outro" })).status]).toEqual([quem, 403]);
    }
    expect((await prisma.ordemServico.findUnique({ where: { id: os } })).descricao).toBe("Manutenção preventiva");
  });

  it("5: OS concluída sem 'Reabrir OS': situação, cancelamento, lote e atividade nova recusam; com a permissão, passam", async () => {
    const { os } = await novaOs({ status: "CONCLUIDA" });
    const caminhos = {
      tela: () => chamar("ordens/[id]", "PUT", { id: os }, { status: "EM_ANDAMENTO" }),
      cancelar: () => chamar("ordens/[id]", "DELETE", { id: os }, { motivo: "Cancelada por engano" }),
      atividade: () => chamar("ordens/[id]/atividades", "POST", { id: os }, { titulo: "Retorno", tipoOsId: "tp1", tecnicoIds: ["t2"] }),
    };
    como("supervisorAntigo");
    for (const [nome, ir] of Object.entries(caminhos)) {
      const r = await ir();
      expect([nome, r.status, r.json.erro]).toEqual([nome, 403, MSG_CONCLUIDA_PEDE_REABRIR]);
    }
    const { cancelarOs } = await import("@/lib/acoes-massa/regras");
    const ctx = (q: "supervisor" | "supervisorAntigo" | "admin") => ({ empresaId: "e1", usuarioId: QUEM[q].id, usuarioNome: q, permissoes: QUEM[q].permissoes, role: QUEM[q].role, motivo: "Lote" }) as any;
    expect(await cancelarOs(os, ctx("supervisorAntigo"))).toMatchObject({ ok: false, motivo: MSG_CONCLUIDA_PEDE_REABRIR });
    expect(await situacao(os)).toBe("CONCLUIDA");
    // Os campos da OS concluída continuam editáveis (a trava é da situação)
    expect((await chamar("ordens/[id]", "PUT", { id: os }, { descricao: "Descrição corrigida depois" })).status).toBe(200);
    expect(await situacao(os)).toBe("CONCLUIDA");
    // Decisão de 24/12: o Supervisor pronto tem "Reabrir OS" e passa, como o administrador
    expect(await cancelarOs(os, ctx("supervisor"))).toMatchObject({ ok: true });
    const outra = await novaOs({ status: "CONCLUIDA" });
    expect(await cancelarOs(outra.os, ctx("admin"))).toMatchObject({ ok: true });
  });

  it("24/12: banco, PIX, PIS, CTPS, filiação, assinatura e posição não saem na ficha pela API, ao consultar nem ao salvar", async () => {
    const segredo = {
      pis: "SGL-pis", ctpsNumero: "SGL-ctps", ctpsSerie: "SGL-serie", nomeMae: "SGL-mae", nomePai: "SGL-pai", tituloEleitor: "SGL-titulo",
      reservista: "SGL-reservista", banco: "SGL-banco", agencia: "SGL-agencia", conta: "SGL-conta", pixChave: "11144477735",
      titularNome: "SGL-titular", titularDocumento: "111.444.777-35", assinaturaUrl: "SGL-assinatura", salario: 2777.77, latitude: -23.123456,
    };
    await prisma.tecnico.update({ where: { id: "t1" }, data: segredo });
    const vaza = /SGL-|11144477735|111\.444\.777-35|2777[.,]77|23\.123456/;
    const corpo = { nome: "Bruno Teste", cpf: "", telefone: "11999990001", tipo: "TECNICO_CAMPO", email: "tecnico@clima.ficticio", competenciaIds: ["tp1"] };
    como("supervisor");
    const lida = await chamar("tecnicos/[id]", "GET", { id: "t1" });
    expect([lida.status, lida.texto.match(vaza)]).toEqual([200, null]);
    const salva = await chamar("tecnicos/[id]", "PUT", { id: "t1" }, corpo);
    expect([salva.status, salva.texto.match(vaza)]).toEqual([200, null]);
    // Salvar sem ver não apaga: tudo continua no cadastro
    expect(await prisma.tecnico.findUnique({ where: { id: "t1" }, select: { cpf: true, rg: true, pis: true, pixChave: true, nomeMae: true } }))
      .toEqual({ cpf: "11144477735", rg: "998877", pis: "SGL-pis", pixChave: "11144477735", nomeMae: "SGL-mae" });
    // O administrador vê o CPF, o RG e o salário; o resto tem rota própria
    como("admin");
    const doAdmin = await chamar("tecnicos/[id]", "GET", { id: "t1" });
    expect([doAdmin.json.cpf, doAdmin.json.rg, Number(doAdmin.json.salario)]).toEqual(["11144477735", "998877", 2777.77]);
    expect(doAdmin.texto).not.toMatch(/SGL-/);
  });

  it("24/12: o SQL opcional liga 'Reabrir OS' só no Supervisor que edita OS e não tem a chave; rodar de novo não muda nada", async () => {
    const perfis = [
      { id: "pS1", tipo: "SUPERVISOR", permissoes: { ordens: { visualizar: true, editar: true } }, depois: true },
      { id: "pS2", tipo: "SUPERVISOR", permissoes: { ordens: { visualizar: true, editar: true, reabrir: false } }, depois: false },
      { id: "pS3", tipo: "SUPERVISOR", permissoes: { ordens: { visualizar: true } }, depois: undefined },
      { id: "pS4", tipo: "PERSONALIZADO", permissoes: { ordens: { visualizar: true, editar: true } }, depois: undefined },
    ];
    for (const { depois: _, ...p } of perfis) await prisma.perfilAcesso.create({ data: { ...p, empresaId: "e1", nome: p.id } });
    const sql = readFileSync(path.resolve(__dirname, "../../docs/sql-opcional/perfis-supervisor-reabrir-os.sql"), "utf8").replace(/^--.*$/gm, "");
    for (let vez = 0; vez < 2; vez++) {
      await prisma.$transaction(sql.split(";").map((c) => c.trim()).filter((c) => c && !/^(BEGIN|COMMIT)$/.test(c)).map((c) => prisma.$executeRawUnsafe(c)));
      for (const p of perfis) expect([p.id, (await prisma.perfilAcesso.findUnique({ where: { id: p.id } })).permissoes.ordens.reabrir]).toEqual([p.id, p.depois]);
    }
  });
});
