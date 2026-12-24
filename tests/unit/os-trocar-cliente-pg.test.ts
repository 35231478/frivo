/**
 * TROCAR O CLIENTE E O LOCAL DA OS (24/12) em PostgreSQL real, com canais falsos (nada sai da máquina).
 * A OS aberta no cliente errado se corrige em "Editar a OS": o que é do cliente antigo sai, os links já enviados deixam
 * de abrir, o histórico guarda o antes e o depois e o técnico recebe o endereço novo. O que não pode trocar, não troca:
 * outra empresa, perfil sem Editar, OS faturada, concluída, com orçamento, aberta pelo cliente ou com atendimento feito.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/os-trocar-cliente-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_os_trocar_cliente_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });

const h = vi.hoisted(() => ({ sessao: null as any, pendentes: [] as (() => unknown)[], push: [] as { endpoint: string; msg: any }[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => h.sessao) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => { h.pendentes.push(fn); } }));
vi.mock("web-push", () => ({ default: { setVapidDetails: vi.fn(), sendNotification: vi.fn(async (s: { endpoint: string }, corpo: string) => { h.push.push({ endpoint: s.endpoint, msg: JSON.parse(corpo) }); }) } }));

const depoisDaResposta = async () => { while (h.pendentes.length) await h.pendentes.shift()!(); };

describe.skipIf(!URL_PG)("trocar o cliente da OS (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;

  async function pedir(caminho: string, metodo: string, id: string, corpo?: unknown) {
    const mod = await import(/* @vite-ignore */ `@/app/${caminho}/route`);
    const req = new NextRequest("https://app.exemplo.com/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    const res: Response = await mod[metodo](req, { params: Promise.resolve({ id }) });
    return { status: res.status, json: await res.json().catch(() => null) };
  }
  const editar = (id: string, corpo: unknown) => pedir("api/ordens/[id]", "PUT", id, corpo);
  const previa = (id: string) => pedir("api/ordens/[id]/trocar-cliente", "GET", id);
  const logar = (id: string, empresaId = "e1", extra: object = { role: "ADMIN", permissoes: permissoesTotais() }) => {
    h.sessao = { user: { id, name: id, email: `${id}@clima.exemplo`, empresaId, empresaNome: "Clima", tecnicoId: null, ...extra } };
  };

  /** A OS do engano: no cliente c1, com contrato, visita do Carlos e um equipamento só vinculado */
  async function osErrada(extra: Record<string, unknown> = {}, equipamento = true) {
    const id = `os${++n}`;
    await prisma.ordemServico.create({ data: { id, empresaId: "e1", numero: `OS-${n}`, clienteId: "c1", unidadeId: "u1", contratoId: "k1", contatoOrigemId: "ct1", equipamentoId: equipamento ? "eq1" : null, descricao: "Split pingando", criadoPorId: "uAna", status: "AGENDADA", ...extra } });
    const a = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: id, titulo: "Visita 1", status: "AGENDADA", dataAgendada: new Date(Date.UTC(2027, 0, 11, 12)), tecnicoId: "tCarlos" } });
    if (equipamento) await prisma.atividadeEquipamento.create({ data: { atividadeId: a.id, equipamentoId: "eq1" } });
    return { id, atividadeId: a.id as string, tokenRelatorio: a.tokenRelatorio as string };
  }
  const ler = (id: string) => prisma.ordemServico.findUniqueOrThrow({ where: { id } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ??= "segredo-de-teste-com-tamanho-suficiente";
    process.env.NEXT_PUBLIC_APP_URL = "https://app.exemplo";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "c@x.test" },
      { id: "e2", nome: "Outra Exemplo", cnpj: "98.765.432/0001-10", email: "o@x.test" },
    ] });
    const u = (id: string, empresaId: string, role: string) => ({ id, empresaId, nome: id, email: `${id}@clima.exemplo`, senha: "x", role });
    await prisma.usuario.createMany({ data: [u("uAna", "e1", "ADMIN"), u("uLeitura", "e1", "OPERADOR"), u("uCarlos", "e1", "TECNICO"), u("uOutra", "e2", "ADMIN")] });
    await prisma.tecnico.create({ data: { id: "tCarlos", empresaId: "e1", nome: "Carlos", cpf: "1", telefone: "1", email: "uCarlos@clima.exemplo" } });
    await prisma.pushSubscription.create({ data: { id: "carlos", userId: "uCarlos", empresaId: "e1", endpoint: "https://push.exemplo/carlos", p256dh: "p", auth: "a" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Mercado Errado", cpfCnpj: "44555666000177" },
      { id: "c2", empresaId: "e1", nome: "Clínica Certa", cpfCnpj: "55666777000188" },
      { id: "cE2", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "66777888000199" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Loja Centro" }, { id: "u1b", empresaId: "e1", clienteId: "c1", nome: "Loja Sul" },
      { id: "u2", empresaId: "e1", clienteId: "c2", nome: "Edifício Certo", logradouro: "Rua das Flores", numero: "10" },
    ] });
    await prisma.contatoCliente.create({ data: { id: "ct1", empresaId: "e1", clienteId: "c1", nome: "Bia" } });
    const contrato = (id: string, clienteId: string) => ({ id, empresaId: "e1", clienteId, numero: `CT-${id}`, nome: `Contrato ${id}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: new Date("2026-01-01") });
    await prisma.contrato.createMany({ data: [contrato("k1", "c1"), contrato("k2", "c2")] });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "u1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome: "Split Caixa" } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });
  beforeEach(() => {
    Object.assign(process.env, { VAPID_PUBLIC_KEY: "BPublicaFicticia", VAPID_PRIVATE_KEY: "privadaFicticia", VAPID_SUBJECT: "mailto:contato@exemplo.com" });
    h.push.length = 0; h.pendentes.length = 0; logar("uAna");
  });

  it("troca cliente, local e contrato; contato e equipamento do antigo saem; visita, número e histórico ficam", async () => {
    const os = await osErrada();
    expect((await previa(os.id)).json).toEqual({ motivo: null, equipamentos: 1, linkEnviado: false });
    const r = await editar(os.id, { clienteId: "c2", unidadeId: "u2", contratoId: "k2" });
    expect(r.status).toBe(200);
    expect([r.json.cliente.nome, r.json.unidade.nome, r.json.contrato.numero]).toEqual(["Clínica Certa", "Edifício Certo", "CT-k2"]);
    expect(await ler(os.id)).toMatchObject({ clienteId: "c2", unidadeId: "u2", contratoId: "k2", contatoOrigemId: null, equipamentoId: null, numero: `OS-${n}`, status: "AGENDADA" });
    expect(await prisma.atividadeEquipamento.count({ where: { atividadeId: os.atividadeId } })).toBe(0);
    expect(await prisma.atividadeOs.findUnique({ where: { id: os.atividadeId } })).toMatchObject({ tecnicoId: "tCarlos", status: "AGENDADA" });
    const { alteracoes } = await prisma.osHistorico.findFirstOrThrow({ where: { ordemServicoId: os.id, acao: "OS editada" } });
    expect(alteracoes.mudancas).toEqual([
      { campo: "Cliente", antes: "Mercado Errado", depois: "Clínica Certa" }, { campo: "Local", antes: "Loja Centro", depois: "Edifício Certo" },
      { campo: "Contrato", antes: "CT-k1", depois: "CT-k2" }, { campo: "Equipamentos", antes: "1", depois: "0" },
    ]);
    await depoisDaResposta();
    expect(h.push.map((p) => [p.msg.titulo, p.msg.corpo])).toEqual([[`Endereço alterado: OS-${n}`, expect.stringMatching(/^Clínica Certa · Edifício Certo · /)]]);
  });

  it("o que não vem do cliente novo fica vazio: nunca sobra o local nem o contrato do antigo", async () => {
    const os = await osErrada();
    expect((await editar(os.id, { clienteId: "c2" })).status).toBe(200);
    expect(await ler(os.id)).toMatchObject({ clienteId: "c2", unidadeId: null, contratoId: null });
    const outra = await osErrada();
    expect((await editar(outra.id, { clienteId: "c2", unidadeId: "u1" })).json.campos).toHaveProperty("unidadeId"); // o local é do antigo
    expect((await editar(outra.id, { clienteId: "c2", contratoId: "k1" })).json.campos).toHaveProperty("contratoId");
    expect(await ler(outra.id)).toMatchObject({ clienteId: "c1", unidadeId: "u1", contratoId: "k1" });
  });

  it("todo link já enviado deixa de abrir: relatório da OS, da atividade, link curto e pedido de assinatura", async () => {
    const os = await osErrada();
    await prisma.relatorioLink.create({ data: { empresaId: "e1", atividadeId: os.atividadeId, codigo: "abc123DEF456" } });
    await prisma.relatorioOs.create({ data: { id: `r${n}`, empresaId: "e1", ordemServicoId: os.id, contratoId: "k1", numero: `R-${n}`, mesReferencia: 1, anoReferencia: 2027, tokenPublico: `tok-${n}` } });
    await prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId: os.id, token: `ace-${n}`, enviadoEm: new Date(), enviadoCanal: "EMAIL", enviadoPara: "bia@mercado.exemplo", envios: 1, contatoId: "ct1" } });
    expect((await previa(os.id)).json.linkEnviado).toBe(true);
    expect((await editar(os.id, { clienteId: "c2", unidadeId: "u2" })).status).toBe(200);
    expect((await prisma.relatorioLink.findUniqueOrThrow({ where: { codigo: "abc123DEF456" } })).canceladoEm).toBeInstanceOf(Date);
    expect(await prisma.relatorioOs.count({ where: { tokenPublico: `tok-${n}` } })).toBe(0);
    expect((await prisma.relatorioOs.findUniqueOrThrow({ where: { id: `r${n}` } })).contratoId).toBeNull();
    expect(await prisma.osAceite.count({ where: { token: `ace-${n}` } })).toBe(0);
    expect(await prisma.osAceite.findUniqueOrThrow({ where: { ordemServicoId: os.id } })).toMatchObject({ situacao: "PENDENTE", envios: 0, enviadoPara: null, contatoId: null });
    expect((await prisma.atividadeOs.findUniqueOrThrow({ where: { id: os.atividadeId } })).tokenRelatorio).not.toBe(os.tokenRelatorio);
  });

  it("só o local: troca, ou preenche na OS aberta sem local, com histórico e aviso; equipamento e links ficam", async () => {
    const os = await osErrada({ unidadeId: null });
    expect((await editar(os.id, { unidadeId: "u1b" })).status).toBe(200);
    expect(await ler(os.id)).toMatchObject({ clienteId: "c1", unidadeId: "u1b", contratoId: "k1", contatoOrigemId: "ct1", equipamentoId: "eq1" });
    const hist = await prisma.osHistorico.findFirstOrThrow({ where: { ordemServicoId: os.id, acao: "OS editada" } });
    expect(hist.alteracoes.mudancas).toEqual([{ campo: "Local", antes: "vazio", depois: "Loja Sul" }]);
    expect((await prisma.atividadeOs.findUniqueOrThrow({ where: { id: os.atividadeId } })).tokenRelatorio).toBe(os.tokenRelatorio);
    await depoisDaResposta();
    expect(h.push).toHaveLength(1);
    // editar outro campo não avisa ninguém
    h.push.length = 0;
    await editar(os.id, { descricao: "Outra" });
    await depoisDaResposta();
    expect(h.push).toHaveLength(0);
  });

  it("não troca o que já é do cliente: a mensagem diz por quê e nada muda", async () => {
    const recusada = async (id: string, texto: RegExp, status = 409) => {
      const r = await editar(id, { clienteId: "c2", unidadeId: "u2" });
      expect([r.status, r.json.erro]).toEqual([status, expect.stringMatching(texto)]);
      expect((await ler(id)).clienteId).toBe("c1");
    };
    await recusada((await osErrada({ status: "CONCLUIDA" })).id, /concluída ou cancelada/);
    await recusada((await osErrada({ canalAbertura: "QR_CODE" })).id, /próprio cliente abriu/);
    await recusada((await osErrada({ origem: "RECORRENTE" })).id, /contrato ou do PMOC/);
    const orc = await osErrada();
    await prisma.orcamento.create({ data: { id: "orc1", empresaId: "e1", codigo: "ORC-1", nome: "Troca", clienteId: "c1", criadoPorId: "uAna", vendedorId: "uAna", status: "APROVADO", tipo: "COMUM", tokenPublico: "t-orc1", totalGeral: 10 } });
    await prisma.orcamentoOs.create({ data: { orcamentoId: "orc1", ordemServicoId: orc.id } });
    await recusada(orc.id, /orçamento/);
    const visita = await osErrada();
    await prisma.atividadeOs.update({ where: { id: visita.atividadeId }, data: { status: "CONCLUIDA" } });
    await recusada(visita.id, /visita concluída/);
    // Concluída ou cancelada, com a visita feita: a saída aparece já, sem mandar reabrir à toa
    await prisma.ordemServico.update({ where: { id: visita.id }, data: { status: "CONCLUIDA" } });
    await recusada(visita.id, /^Há visita concluída neste cliente\. Para outro cliente, cancele esta OS e use Clonar OS\.$/);
    await prisma.ordemServico.update({ where: { id: visita.id }, data: { status: "CANCELADA" } });
    await recusada(visita.id, /^Há visita concluída neste cliente\. Para outro cliente, use Clonar OS\.$/);
    const feito = await osErrada();
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: feito.atividadeId }, data: { feito: true } });
    await recusada(feito.id, /atendimento registrado/);
    expect((await previa(feito.id)).json.motivo).toMatch(/atendimento registrado/);
    const assinada = await osErrada();
    await prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId: assinada.id, token: `ass-${n}`, situacao: "CONFIRMADO", confirmadoEm: new Date() } });
    expect((await editar(assinada.id, { clienteId: "c2" })).status).toBe(409);
    expect((await ler(assinada.id)).clienteId).toBe("c1");
  });

  it("outra empresa e perfil sem Editar: nem lê a prévia nem troca; cliente de outra empresa é recusado", async () => {
    const os = await osErrada();
    const r = await editar(os.id, { clienteId: "cE2" });
    expect([r.status, Object.keys(r.json.campos)]).toEqual([400, ["clienteId"]]);
    expect((await editar(os.id, { clienteId: "" })).status).toBe(400);
    logar("uOutra", "e2");
    expect([(await previa(os.id)).status, (await editar(os.id, { clienteId: "cE2" })).status]).toEqual([404, 404]);
    logar("uLeitura", "e1", { role: "OPERADOR", permissoes: montarPermissoes({ ordens: ["visualizar"] }) });
    expect([(await previa(os.id)).status, (await editar(os.id, { clienteId: "c2" })).status]).toEqual([403, 403]);
    expect((await ler(os.id)).clienteId).toBe("c1");
  });

  it("duas pessoas: quem abriu a gaveta antes da troca do colega é avisado e não grava por cima", async () => {
    const os = await osErrada();
    expect((await editar(os.id, { unidadeId: "u1b", antes: { clienteId: "c1", unidadeId: "u1" } })).status).toBe(200);
    const r = await editar(os.id, { unidadeId: "u1b", clienteId: "c2", antes: { clienteId: "c1", unidadeId: "u1" } });
    expect(r.status).toBe(400); // o local do cliente antigo não vale no novo
    const d = await editar(os.id, { unidadeId: "u2", clienteId: "c2", antes: { clienteId: "c1", unidadeId: "u1" } });
    expect([d.status, d.json.mudou, d.json.erro]).toEqual([409, true, expect.stringContaining("Local: Loja Sul")]);
  });
});
