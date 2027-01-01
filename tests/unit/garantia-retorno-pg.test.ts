/**
 * Lote 8 (auditoria de padrão Field): GARANTIA E RETORNO de ponta a ponta, pelas rotas reais com o Prisma real num
 * PostgreSQL real (schema descartável via `prisma db push`):
 *  - o defeito volta DENTRO do prazo: a Nova OS acha o serviço anterior (técnico, peça em garantia do fabricante) e a OS
 *    nasce de garantia, ligada à original; Faturar recusa, a fila "A faturar" e o "Faturar o mês" pulam; o custo
 *    (peças pelo custo de compra + despesas aprovadas) aparece no topo;
 *  - FORA do prazo: "Abrir como garantia" é recusado com a data em que venceu, e a OS é cobrada;
 *  - "Marcar como garantia" e "Cobrar normalmente" no topo da OS, com o Histórico; com fatura, recusa;
 *  - a reclamação do portal vai ligada à OS do serviço e não livra o técnico do retorno;
 *  - o retrabalho entra no Desempenho de quem fez o serviço original, mesmo sem tipo de OS marcado como corretiva;
 *  - outra empresa não vê nada.
 *   PG_TESTE_URL=postgresql://frivo:frivo@localhost:5432/frivo_qa npx vitest run tests/unit/garantia-retorno-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, PRESETS, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_garantia_retorno_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const DIA = 86_400_000;

const sessao = vi.hoisted(() => ({ atual: null as any, portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<object>()), agendarPush: () => {} }));

const logar = (empresaId = "e1", permissoes: Permissoes = permissoesTotais(), id = empresaId === "e1" ? "u1" : "u2") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@ficticio.test`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Lote 8: garantia e retorno (PostgreSQL real)", () => {
  let prisma: any;
  const agora = Date.now();

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "o@ficticio.test" },
    ] });
    // 90 dias é o padrão de fábrica; ocorrências ligadas para a reclamação do portal
    // A fila "A faturar" só olha OS concluídas desde que a etapa passou a valer (conferenciaDesde); sem a etapa A conferir
    await prisma.configuracao.create({ data: { empresaId: "e1", ocorrenciasLigadasEm: new Date(agora - DIA), conferenciaDesde: new Date(agora - 365 * DIA), conferirMateriais: false } });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "u1@ficticio.test", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "u2@ficticio.test", senha: "x" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Carlos Fictício", cpf: "1", telefone: "1" },
      { id: "t2", empresaId: "e1", nome: "Bia Fictícia", cpf: "2", telefone: "2" },
    ] });
    await prisma.tipoOs.create({ data: { id: "tp1", empresaId: "e1", nome: "Corretiva", colaboradoresCompetentes: { connect: [{ id: "t1" }, { id: "t2" }] } } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Clínica Fictícia", cpfCnpj: "11222333000181" },
      { id: "cX", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "11222333000343" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "unX", empresaId: "e2", clienteId: "cX", nome: "Sede" },
    ] });
    const eq = (id: string, extra: Record<string, unknown> = {}) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M", nome: `Split ${id}`, ...extra });
    await prisma.equipamento.createMany({ data: [
      eq("eqA", { patrimonio: "TAG-01", garantiaAte: new Date(agora + 200 * DIA) }), eq("eqB"), eq("eqC"),
      { ...eq("eqX"), empresaId: "e2", unidadeId: "unX" },
    ] });
    await prisma.produto.createMany({ data: [
      { id: "pComp", empresaId: "e1", codigo: 1, nome: "Compressor (fictício)", unidade: "un", saldo: 5, garantiaFabricanteMeses: 12 },
      { id: "pFita", empresaId: "e1", codigo: 2, nome: "Fita PVC", unidade: "un", saldo: 5 },
    ] });
    const os = (id: string, numero: string, diasAtras: number, extra: Record<string, unknown> = {}) => ({
      id, empresaId: "e1", numero, clienteId: "c1", unidadeId: "un1", criadoPorId: "u1", descricao: "Teste",
      status: "CONCLUIDA", dataConclusao: new Date(agora - diasAtras * DIA), criadoEm: new Date(agora - (diasAtras + 1) * DIA), ...extra,
    });
    // osA: 20 dias atrás no eqA (em garantia), com o compressor; osB: 200 dias atrás no eqB (vencida); osC: 100 dias no eqC
    // (venceu há 10 dias: aparece, mas cobra)
    await prisma.ordemServico.createMany({ data: [os("osA", "OS-100", 20), os("osB", "OS-101", 200), os("osC", "OS-102", 100)] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "aA", empresaId: "e1", ordemServicoId: "osA", titulo: "Corretiva", tecnicoId: "t1", status: "CONCLUIDA" },
      { id: "aB", empresaId: "e1", ordemServicoId: "osB", titulo: "Corretiva", tecnicoId: "t2", status: "CONCLUIDA" },
      { id: "aC", empresaId: "e1", ordemServicoId: "osC", titulo: "Corretiva", tecnicoId: "t2", status: "CONCLUIDA" },
    ] });
    await prisma.atividadeEquipamento.createMany({ data: [
      { atividadeId: "aA", equipamentoId: "eqA", feito: true, feitoEm: new Date(agora - 20 * DIA) },
      { atividadeId: "aB", equipamentoId: "eqB", feito: true, feitoEm: new Date(agora - 200 * DIA) },
      { atividadeId: "aC", equipamentoId: "eqC", feito: true, feitoEm: new Date(agora - 100 * DIA) },
    ] });
    await prisma.atividadeMaterial.createMany({ data: [
      { empresaId: "e1", ordemServicoId: "osA", atividadeId: "aA", equipamentoId: "eqA", produtoId: "pComp", descricao: "Compressor (fictício)", quantidade: 1, clientId: randomUUID() },
      { empresaId: "e1", ordemServicoId: "osA", atividadeId: "aA", produtoId: "pFita", descricao: "Fita PVC", quantidade: 1, clientId: randomUUID() },
    ] });
    // Desempenho ligado há meses, com os dois técnicos participando; nenhum tipo de OS marcado como corretiva
    await prisma.desempenhoConfig.create({ data: { empresaId: "e1", criadoEm: new Date(agora - 120 * DIA) } });
    await prisma.desempenhoPerfil.create({ data: { id: "perf1", empresaId: "e1", nome: "Técnicos", tipo: "TECNICO" } });
    await prisma.desempenhoParticipante.createMany({ data: [{ empresaId: "e1", tecnicoId: "t1", perfilId: "perf1" }, { empresaId: "e1", tecnicoId: "t2", perfilId: "perf1" }] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const novaOs = (equipamentoIds: string[], extra: Record<string, unknown> = {}) => chamar("ordens", "POST", {}, {
    clienteId: "c1", unidadeId: "un1", descricao: "O defeito voltou", prioridade: "NORMAL", equipamentoIds,
    execucao: { tipoOsId: "tp1", tecnicoIds: ["t1"], responsavelId: "t1" }, ...extra,
  });

  it("Nova OS: o serviço anterior em garantia, com o técnico, a peça do fabricante e o equipamento", async () => {
    logar();
    const r = await chamar("garantia/consulta", "GET", {}, undefined, "?equipamentoIds=eqA&unidadeId=un1");
    expect(r.status).toBe(200);
    expect(r.json.servico).toMatchObject({ osId: "osA", rotulo: "OS-100", situacao: "vigente", porLocal: false, equipamento: "TAG-01 · Split eqA", tecnicos: [{ id: "t1", nome: "Carlos Fictício" }] });
    expect(r.json.servico.pecas).toEqual([expect.objectContaining({ nome: "Compressor (fictício)", situacao: "vigente" })]);
    expect(r.json.equipamentos).toEqual([expect.objectContaining({ id: "eqA", situacao: "vigente" })]);
    // Fora do prazo: acha, mas vencida
    const b = await chamar("garantia/consulta", "GET", {}, undefined, "?equipamentoIds=eqB");
    expect(b.json.servico).toMatchObject({ osId: "osB", situacao: "vencida" });
    // Outra empresa: nada
    logar("e2");
    const x = await chamar("garantia/consulta", "GET", {}, undefined, "?equipamentoIds=eqA&unidadeId=un1");
    expect(x.json).toEqual({ servico: null, equipamentos: [], podeCortesia: true });
  });

  it("dentro do prazo: a OS nasce de garantia, ligada à original, com o Histórico", async () => {
    logar();
    const r = await novaOs(["eqA"], { emGarantia: true });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const os = await prisma.ordemServico.findUnique({ where: { id: r.json.id }, select: { emGarantia: true, garantiaDeOsId: true, historico: { select: { acao: true, detalhes: true } } } });
    expect(os).toMatchObject({ emGarantia: true, garantiaDeOsId: "osA" });
    expect(os.historico).toContainEqual({ acao: "Marcada como garantia", detalhes: "Garantia do serviço da OS-100. A OS não gera cobrança." });
    (globalThis as any).__osGarantia = r.json.id;
  });

  it("fora do prazo: \"Abrir como garantia\" é recusado com a data em que venceu; sem marcar, a OS é criada e cobrada", async () => {
    logar();
    const r = await novaOs(["eqB"], { emGarantia: true });
    expect(r.status).toBe(409);
    // (quem tem "Dar garantia fora do prazo" lê também como dar por cortesia)
    expect(r.json.erro).toMatch(/^A garantia do serviço da OS-101 venceu em \d{2}\/\d{2}\/\d{4}\. (A OS é cobrada|Para dar por cortesia, informe o motivo)/);
    const ok = await novaOs(["eqB"]);
    expect(ok.status).toBe(201);
    expect(await prisma.ordemServico.findUnique({ where: { id: ok.json.id }, select: { emGarantia: true, garantiaDeOsId: true } })).toEqual({ emGarantia: false, garantiaDeOsId: null });
  });

  it("a OS de garantia não gera cobrança: Faturar recusa, a fila A faturar e o Faturar o mês pulam", async () => {
    const id = (globalThis as any).__osGarantia as string;
    await prisma.ordemServico.update({ where: { id }, data: { status: "CONCLUIDA", dataConclusao: new Date() } });
    await prisma.osItemOrcamento.create({ data: { ordemServicoId: id, descricao: "Troca do capacitor", quantidade: 1, valorUnitario: 300, valorTotal: 300, valorBase: 300, executado: true } });
    const { faturarOs } = await import("@/lib/faturamento/faturar-server");
    const f = await faturarOs({ empresaId: "e1", osId: id, usuarioId: "u1" } as any);
    expect(f).toMatchObject({ tipo: "bloqueado", erro: "OS de garantia não gera cobrança." });
    const { idsAFaturar } = await import("@/lib/os/a-faturar-server");
    expect(await idsAFaturar("e1", {})).not.toContain(id);
    // A mesma OS sem a garantia volta para a fila (prova de que é a garantia que tira)
    await prisma.ordemServico.update({ where: { id }, data: { emGarantia: false } });
    expect(await idsAFaturar("e1", {})).toContain(id);
    await prisma.ordemServico.update({ where: { id }, data: { emGarantia: true } });
  });

  it("o custo da garantia: peças pelo custo de compra e despesas aprovadas; o topo da OS mostra a original e o técnico", async () => {
    const id = (globalThis as any).__osGarantia as string;
    await prisma.movimentacaoEstoque.createMany({ data: [
      { empresaId: "e1", produtoId: "pComp", tipo: "ENTRADA", origem: "COMPRA", quantidade: 5, saldoApos: 5, custoUnitario: 450, data: new Date(agora - 30 * DIA) },
      { empresaId: "e1", produtoId: "pComp", tipo: "SAIDA", origem: "OS", quantidade: -1, saldoApos: 4, refId: id, data: new Date(agora - DIA) },
    ] });
    await prisma.despesaCampo.createMany({ data: [
      { empresaId: "e1", ordemServicoId: id, tecnicoId: "t1", usuarioId: "u1", valor: 35.5, status: "APROVADA", categoria: "Combustível", pagamento: "EMPRESA", clientId: randomUUID(), data: new Date() },
      { empresaId: "e1", ordemServicoId: id, tecnicoId: "t1", usuarioId: "u1", valor: 99, status: "PENDENTE", categoria: "Pedágio", pagamento: "EMPRESA", clientId: randomUUID(), data: new Date() },
    ] });
    const { garantiaNaOs } = await import("@/lib/garantia/servidor");
    const os = await prisma.ordemServico.findUnique({ where: { id }, select: { id: true, status: true, criadoEm: true, unidadeId: true, emGarantia: true, garantiaDeOsId: true } });
    const g = await garantiaNaOs("e1", os, { verCusto: true, temFatura: false });
    expect(g.custo).toEqual({ materiais: 450, despesas: 35.5, total: 485.5 });
    expect(g.servico).toMatchObject({ osId: "osA", situacao: "vigente", tecnicos: [{ id: "t1", nome: "Carlos Fictício" }] });
    expect(g.equipamentos).toEqual([expect.objectContaining({ id: "eqA" })]);
    // Quem não vê custo não recebe o custo
    expect((await garantiaNaOs("e1", os, { verCusto: false, temFatura: false })).custo).toBeNull();
  });

  it("topo da OS: Marcar como garantia e Cobrar normalmente, com o Histórico; vencida e outra empresa recusam", async () => {
    logar();
    // OS aberta à mão no eqA (sem marcar na abertura)
    const r = await novaOs(["eqA"]);
    const id = r.json.id;
    const marcar = await chamar("ordens/[id]/garantia", "PUT", { id }, { emGarantia: true });
    expect(marcar.status, JSON.stringify(marcar.json)).toBe(200);
    expect(marcar.json).toEqual({ emGarantia: true, garantiaDeOsId: "osA" });
    // 34ª volta: marcar de novo (outra aba aberta) responde igual e não repete a linha do Histórico
    const deNovo = await chamar("ordens/[id]/garantia", "PUT", { id }, { emGarantia: true });
    expect(deNovo).toEqual({ status: 200, json: { emGarantia: true, garantiaDeOsId: "osA" } });
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: id, acao: "Marcada como garantia" } })).toBe(1);
    const cobrar = await chamar("ordens/[id]/garantia", "PUT", { id }, { emGarantia: false });
    expect(cobrar.json.emGarantia).toBe(false);
    const hist = await prisma.osHistorico.findMany({ where: { ordemServicoId: id }, select: { acao: true }, orderBy: { criadoEm: "asc" } });
    expect(hist.map((h: any) => h.acao)).toEqual(expect.arrayContaining(["Marcada como garantia", "Garantia retirada"]));
    // No eqC a garantia venceu há 10 dias: recusa com a data
    const c = await novaOs(["eqC"]);
    const venc = await chamar("ordens/[id]/garantia", "PUT", { id: c.json.id }, { emGarantia: true });
    expect(venc.status).toBe(409);
    expect(venc.json.erro).toMatch(/OS-102 venceu em/);
    // Outra empresa: a OS não existe para ela
    logar("e2");
    const outra = await chamar("ordens/[id]/garantia", "PUT", { id }, { emGarantia: true });
    expect([403, 404]).toContain(outra.status);
    expect((await prisma.ordemServico.findUnique({ where: { id }, select: { emGarantia: true } })).emGarantia).toBe(false);
  });

  it("garantia por cortesia: sem a permissão, recusa; com ela, pede o motivo; com o motivo, marca e grava no Histórico", async () => {
    const { montarPermissoes } = await import("@/lib/permissoes");
    const semCortesia = montarPermissoes({ ordens: ["visualizar", "criar", "editar"] });
    const comCortesia = montarPermissoes({ ordens: ["visualizar", "criar", "editar", "garantiaCortesia"] });
    logar("e1", semCortesia);
    expect((await chamar("garantia/consulta", "GET", {}, undefined, "?equipamentoIds=eqC")).json.podeCortesia).toBe(false);
    const c = await novaOs(["eqC"]);
    expect(c.status).toBe(201);
    const id = c.json.id;
    const sem = await chamar("ordens/[id]/garantia", "PUT", { id }, { emGarantia: true, motivo: "Cliente antigo" });
    expect([sem.status, sem.json.erro]).toEqual([409, expect.stringMatching(/OS-102 venceu em .* A OS é cobrada\.$/)]);
    logar("e1", comCortesia);
    const semMotivo = await chamar("ordens/[id]/garantia", "PUT", { id }, { emGarantia: true, motivo: " ok " });
    expect([semMotivo.status, semMotivo.json.erro]).toEqual([409, expect.stringMatching(/OS-102 venceu em .*\. Para dar por cortesia, informe o motivo \(mínimo de 5 caracteres\)\.$/)]);
    const ok = await chamar("ordens/[id]/garantia", "PUT", { id }, { emGarantia: true, motivo: "  Cliente   antigo, mesmo defeito " });
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    expect(await prisma.ordemServico.findUnique({ where: { id }, select: { emGarantia: true, garantiaDeOsId: true, garantiaCortesiaMotivo: true } }))
      .toEqual({ emGarantia: true, garantiaDeOsId: "osC", garantiaCortesiaMotivo: "Cliente antigo, mesmo defeito" });
    const h = await prisma.osHistorico.findFirst({ where: { ordemServicoId: id, acao: "Marcada como garantia por cortesia" }, select: { detalhes: true } });
    expect(h.detalhes).toMatch(/^Cortesia: garantia da OS-102 venceu em \d{2}\/\d{2}\/\d{4}\. Motivo: Cliente antigo, mesmo defeito\.$/);
    // O topo da OS mostra o motivo; "Cobrar normalmente" apaga o motivo
    const { garantiaNaOs } = await import("@/lib/garantia/servidor");
    const os = await prisma.ordemServico.findUnique({ where: { id } });
    expect(await garantiaNaOs("e1", os, { verCusto: false, temFatura: false, podeCortesia: true })).toMatchObject({ emGarantia: true, cortesiaMotivo: "Cliente antigo, mesmo defeito", podeCortesia: false });
    await chamar("ordens/[id]/garantia", "PUT", { id }, { emGarantia: false });
    expect((await prisma.ordemServico.findUnique({ where: { id }, select: { garantiaCortesiaMotivo: true } })).garantiaCortesiaMotivo).toBeNull();
    // Na Nova OS, a mesma regra: com a permissão e o motivo, nasce de garantia por cortesia
    const nova = await novaOs(["eqC"], { emGarantia: true, garantiaCortesiaMotivo: "Defeito no mesmo ponto" });
    expect(nova.status, JSON.stringify(nova.json)).toBe(201);
    expect(await prisma.ordemServico.findUnique({ where: { id: nova.json.id }, select: { emGarantia: true, garantiaCortesiaMotivo: true } })).toEqual({ emGarantia: true, garantiaCortesiaMotivo: "Defeito no mesmo ponto" });
    logar("e1", semCortesia);
    expect((await novaOs(["eqC"], { emGarantia: true, garantiaCortesiaMotivo: "Defeito no mesmo ponto" })).status).toBe(409);
    logar();
  });

  it("a preventiva e o retorno concluídos depois da regra não renovam o prazo; os de antes ficam como foram informados", async () => {
    const { servicoAnterior } = await import("@/lib/garantia/servidor");
    const { GARANTIA_SEM_RENOVAR_DESDE } = await import("@/lib/garantia/regras");
    const dia = (n: number) => new Date(GARANTIA_SEM_RENOVAR_DESDE.getTime() + n * DIA + 12 * 3_600_000);
    await prisma.equipamento.createMany({ data: ["rA", "rB", "rC", "rD"].map((id) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M", nome: `Split ${id}` })) });
    const os = (id: string, equipamentoId: string | null, quando: Date, extra: Record<string, unknown> = {}) => prisma.ordemServico.create({ data: {
      id, empresaId: "e1", numero: id.toUpperCase(), clienteId: "c1", unidadeId: "un1", criadoPorId: "u1", descricao: "Renovação", status: "CONCLUIDA", equipamentoId, dataConclusao: quando, criadoEm: quando, ...extra,
    } });
    const achar = async (equipamentoId: string, referencia: Date) => {
      const s = await servicoAnterior("e1", { equipamentoIds: [equipamentoId], clienteId: "c1" }, { referencia });
      return s && [s.osId, s.fim.slice(0, 10), s.situacao];
    };
    const mais90 = (d: Date) => new Date(d.getTime() + 90 * DIA).toISOString().slice(0, 10);
    // O conserto, a preventiva do contrato, a do cronograma e o retorno em garantia, todos depois da regra
    await os("rconserto", "rA", dia(10));
    await os("rprev", "rA", dia(40), { origem: "RECORRENTE" });
    await os("rpmoc", "rA", dia(50), { periodoRecorrencia: "PMOC:2027-03" });
    await os("rretorno", "rA", dia(60), { emGarantia: true, garantiaDeOsId: "rconserto" });
    expect(await achar("rA", dia(70))).toEqual(["rconserto", mais90(dia(10)), "vigente"]);
    expect(await achar("rA", dia(120))).toEqual(["rconserto", mais90(dia(10)), "vencida"]);
    // Serviço novo depois abre prazo novo
    await os("rnovo", "rA", dia(110));
    expect(await achar("rA", dia(120))).toEqual(["rnovo", mais90(dia(110)), "vigente"]);
    // Antes da regra: a preventiva já tinha dado prazo ao cliente, e ele não encurta
    await os("rantigo", "rB", dia(-80));
    await os("rprevantiga", "rB", dia(-5), { origem: "RECORRENTE" });
    await os("rprevnova", "rB", dia(20), { origem: "RECORRENTE" });
    expect(await achar("rB", dia(60))).toEqual(["rprevantiga", mais90(dia(-5)), "vigente"]);
    // Só preventivas: a última responde por ela mesma
    await os("rsoprev", "rC", dia(5), { origem: "RECORRENTE" });
    expect(await achar("rC", dia(30))).toEqual(["rsoprev", mais90(dia(5)), "vigente"]);
    // O retorno trocou de equipamento (o original não tem este): vale o prazo da OS original
    await os("rretornoD", "rD", dia(60), { emGarantia: true, garantiaDeOsId: "rconserto" });
    expect(await achar("rD", dia(120))).toEqual(["rconserto", mais90(dia(10)), "vencida"]);
    await prisma.ordemServico.deleteMany({ where: { descricao: "Renovação" } });
  });

  it("por perfil: a consulta pede Criar OS; marcar pede Editar OS, e o papel Técnico não marca", async () => {
    logar();
    const { id } = (await novaOs(["eqA"])).json;
    const ver = () => chamar("garantia/consulta", "GET", {}, undefined, "?equipamentoIds=eqA&unidadeId=un1").then((r) => r.status);
    const marcar = () => chamar("ordens/[id]/garantia", "PUT", { id }, { emGarantia: false }).then((r) => r.status);
    const esperado: [string, number, number][] = [
      ["ADMINISTRADOR", 200, 200], ["SUPERVISOR", 200, 200], ["ADMINISTRATIVO", 403, 200],
      ["FINANCEIRO", 403, 403], ["AUXILIAR", 403, 403], ["CONTADOR", 403, 403],
    ];
    try {
      for (const [perfil, consulta, marca] of esperado) {
        logar("e1", PRESETS[perfil]);
        expect([perfil, await ver(), await marcar()]).toEqual([perfil, consulta, marca]);
      }
      logar("e1", PRESETS.TECNICO);
      sessao.atual.user.role = "TECNICO";
      expect(await marcar()).toBe(403);
      // "Ver só os próprios": a OS de outra pessoa não existe para quem tem a marca
      logar("e1", montarPermissoes({ ordens: ["visualizar", "editar", "verSoProprios"] }), "u3");
      expect(await marcar()).toBe(404);
    } finally { logar(); }
  });

  it("portal: a reclamação vai ligada à OS do serviço em garantia, com a garantia no evento", async () => {
    sessao.portal = { user: { id: "ct1", name: "Contato Fictício", empresaId: "e1", clienteId: "c1", clienteNome: "Clínica", permissoes: { verEquipamentos: true, abrirChamados: true } } };
    const r = await chamar("portal/reclamacoes", "POST", {}, { descricao: "O ar voltou a pingar", equipamentoId: "eqA" });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const o = await prisma.pmocOcorrencia.findUnique({ where: { id: r.json.id }, select: { tipo: true, origem: true, ordemServicoId: true, equipamentoId: true } });
    expect(o).toEqual({ tipo: "RECLAMACAO", origem: "PORTAL", ordemServicoId: "osA", equipamentoId: "eqA" });
    // Serviço vencido há muito: a reclamação entra sem OS
    const b = await chamar("portal/reclamacoes", "POST", {}, { descricao: "Barulho", equipamentoId: "eqB" });
    expect((await prisma.pmocOcorrencia.findUnique({ where: { id: b.json.id }, select: { ordemServicoId: true } })).ordemServicoId).toBeNull();
  });

  it("portal: a reclamação aberta no serviço concluído vai ligada a ele, mesmo fora da garantia; a OS em aberto não vale", async () => {
    sessao.portal = { user: { id: "ct1", name: "Contato Fictício", empresaId: "e1", clienteId: "c1", clienteNome: "Clínica", permissoes: { verOS: true, abrirChamados: true } } };
    const feita = await prisma.ordemServico.findFirst({ where: { empresaId: "e1", clienteId: "c1", status: "CONCLUIDA" }, orderBy: { dataConclusao: "asc" }, select: { id: true, numero: true, unidadeId: true } });
    const corpo = { descricao: "Voltou a pingar depois da visita", unidadeId: feita.unidadeId, ordemServicoId: feita.id };
    const r = await chamar("portal/reclamacoes", "POST", {}, corpo);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const o = await prisma.pmocOcorrencia.findUnique({ where: { id: r.json.id }, select: { ordemServicoId: true, unidadeId: true, eventos: { select: { texto: true } } } });
    expect(o).toMatchObject({ ordemServicoId: feita.id, unidadeId: feita.unidadeId });
    expect(o.eventos.map((e: any) => e.texto).join(" ")).toContain(`Serviço: ${feita.numero}`);
    // O segundo toque devolve a mesma
    expect((await chamar("portal/reclamacoes", "POST", {}, corpo)).json).toEqual({ id: r.json.id, repetido: true });
    const aberta = await prisma.ordemServico.create({ data: { empresaId: "e1", clienteId: "c1", numero: "OS-ABERTA", criadoPorId: "u1", descricao: "Em aberto", status: "AGENDADA" }, select: { id: true } });
    expect((await chamar("portal/reclamacoes", "POST", {}, { descricao: "Ainda não foi feita", ordemServicoId: aberta.id })).status).toBe(404);
    await prisma.ordemServico.delete({ where: { id: aberta.id } });
  });

  it("desempenho: a OS de garantia é retorno do técnico do serviço original (a reclamação do cliente não o livra); rodar de novo não duplica", async () => {
    const id = (globalThis as any).__osGarantia as string;
    const { sincronizarPenalidades } = await import("@/lib/desempenho/penalidades-server");
    await sincronizarPenalidades("e1");
    const itens = await prisma.desempenhoPenalidade.findMany({ where: { empresaId: "e1", tipo: "RETORNO" }, select: { tecnicoId: true, ordemServicoId: true, osRetornoId: true, situacao: true, descricao: true } });
    // A de garantia da OS-100 é do Carlos (t1); a por cortesia da OS-102 é da Bia (t2), que fez aquele serviço
    const doT1 = itens.filter((i: any) => i.tecnicoId === "t1");
    expect(doT1).toEqual([expect.objectContaining({ tecnicoId: "t1", ordemServicoId: "osA", osRetornoId: id, situacao: "A_REVISAR" })]);
    expect(itens.filter((i: any) => i.tecnicoId === "t2").map((i: any) => i.ordemServicoId)).toEqual(["osC"]);
    expect(doT1[0].descricao).toMatch(/\(garantia\) aberta \d+ dias? depois do serviço da OS-100$/);
    expect(await sincronizarPenalidades("e1")).toBe(0);
  });

  it("contrato: a OS de garantia não entra na medição por serviço; a mensalidade e a OS cobrada continuam", async () => {
    const { partesBR } = await import("@/lib/fuso");
    const { ano, mes: mes0 } = partesBR(new Date());
    await prisma.contrato.create({ data: { id: "ctG", empresaId: "e1", clienteId: "c1", numero: "CT-G", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01T12:00:00Z"), valorMensal: 1000, faturamentoAdicionais: "CONSOLIDADO" } });
    const osK = (id: string, numero: string, extra: Record<string, unknown>) => prisma.ordemServico.create({ data: {
      id, empresaId: "e1", numero, clienteId: "c1", unidadeId: "un1", contratoId: "ctG", criadoPorId: "u1", descricao: "Contrato", status: "CONCLUIDA", dataConclusao: new Date(), ...extra,
    } });
    await osK("osKg", "OS-900", { emGarantia: true, garantiaDeOsId: "osA" });
    await osK("osKn", "OS-901", {});
    const item = (ordemServicoId: string, descricao: string, valor: number) => ({ ordemServicoId, descricao, quantidade: 1, valorUnitario: valor, valorTotal: valor, valorBase: valor, executado: true });
    await prisma.osItemOrcamento.createMany({ data: [item("osKg", "Troca do sensor", 300), item("osKn", "Limpeza extra", 200)] });
    const { montarFatura } = await import("@/lib/faturamento/medicao-contrato-server");
    const [cliente, contrato] = await Promise.all([prisma.cliente.findUnique({ where: { id: "c1" } }), prisma.contrato.findUnique({ where: { id: "ctG" } })]);
    const { itens } = await montarFatura({ empresaId: "e1", cliente, contratos: [contrato], ano, mes: mes0 + 1, porContrato: true });
    const das = (osId: string) => itens.filter((i: any) => i.ordemServicoId === osId).map((i: any) => i.valorTotal);
    expect(das("osKg")).toEqual([]);
    expect(das("osKn")).toEqual([200]);
    expect(itens.some((i: any) => !i.ordemServicoId && i.valorTotal === 1000)).toBe(true); // a mensalidade não muda
    // O botão da OS recusa com a mensagem da garantia (antes da do contrato)
    logar();
    const r = await chamar("ordens/[id]/gerar-medicao", "POST", { id: "osKg" });
    expect([r.status, r.json.erro]).toEqual([409, "OS de garantia não gera cobrança."]);
    const { motivoNaoFaturarOs } = await import("@/lib/faturamento/fatura");
    expect(motivoNaoFaturarOs({ status: "CONCLUIDA", contratoId: "ctG", emGarantia: true })).toBe("OS de garantia não gera cobrança.");
  });

  it("a garantia da peça segue a peça: a preventiva feita depois não a apaga, e a evaporadora do lado não a herda", async () => {
    logar();
    const { garantiaNaOs } = await import("@/lib/garantia/servidor");
    const eq = (id: string) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "VRF", marca: "Marca", modelo: "M", nome: `Evaporadora ${id}` });
    await prisma.equipamento.createMany({ data: [eq("ev1"), eq("ev2"), eq("ev3")] });
    await prisma.produto.create({ data: { id: "pPlaca", empresaId: "e1", codigo: 9, nome: "Placa eletrônica (fictícia)", unidade: "un", saldo: 5, garantiaFabricanteMeses: 12 } });
    const servico = async (id: string, numero: string, dias: number, equipamentos: string[]) => {
      const quando = new Date(agora - dias * DIA);
      await prisma.ordemServico.create({ data: { id, empresaId: "e1", numero, clienteId: "c1", unidadeId: "un1", criadoPorId: "u1", descricao: "VRF", status: "CONCLUIDA", dataConclusao: quando, criadoEm: new Date(quando.getTime() - DIA) } });
      await prisma.atividadeOs.create({ data: { id: `a-${id}`, empresaId: "e1", ordemServicoId: id, titulo: "VRF", tecnicoId: "t1", status: "CONCLUIDA" } });
      await prisma.atividadeEquipamento.createMany({ data: equipamentos.map((equipamentoId) => ({ atividadeId: `a-${id}`, equipamentoId, feito: true, feitoEm: quando })) });
    };
    const usou = (ordemServicoId: string, equipamentoId: string, produtoId: string, extra = {}) => prisma.atividadeMaterial.create({ data: {
      empresaId: "e1", ordemServicoId, atividadeId: `a-${ordemServicoId}`, equipamentoId, produtoId, descricao: "x", quantidade: 1, clientId: randomUUID(), ...extra } });
    // Há 150 dias: a placa da ev1 foi trocada (e um compressor lançado por engano, tirado da OS). Há 10 dias: preventiva nas três
    await servico("osVrf", "OS-700", 150, ["ev1", "ev2", "ev3"]);
    await usou("osVrf", "ev1", "pPlaca");
    await usou("osVrf", "ev1", "pComp", { removidoEm: new Date() });
    await servico("osPrev", "OS-701", 10, ["ev1", "ev2", "ev3"]);

    const pecas = async (q: string) => ((await chamar("garantia/consulta", "GET", {}, undefined, `?equipamentoIds=${q}&unidadeId=un1`)).json.servico.pecas);
    expect(await pecas("ev1")).toEqual([expect.objectContaining({ nome: "Placa eletrônica (fictícia)", situacao: "vigente", osRotulo: "OS-700", equipamento: null })]);
    expect(await pecas("ev2")).toEqual([]);
    // As duas na mesma OS nova: a peça diz de qual aparelho é
    expect(await pecas("ev2,ev1")).toEqual([expect.objectContaining({ osRotulo: "OS-700", equipamento: "Evaporadora ev1" })]);

    // O cliente reclama pelo serviço da placa, já fora do prazo do serviço: a reclamação fica nele, e não na preventiva, a
    // última do aparelho; a peça segue em garantia, pela mesma OS
    sessao.portal = { user: { id: "ct1", name: "Contato Fictício", empresaId: "e1", clienteId: "c1", clienteNome: "Clínica", permissoes: { verOS: true, verEquipamentos: true, abrirChamados: true } } };
    const reclamar = async (ordemServicoId?: string) => {
      const r = await chamar("portal/reclamacoes", "POST", {}, { descricao: `Placa queimou ${ordemServicoId ?? ""}`, equipamentoId: "ev1", ...(ordemServicoId && { ordemServicoId }) });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      return prisma.pmocOcorrencia.findUnique({ where: { id: r.json.id }, select: { ordemServicoId: true, equipamentoId: true } });
    };
    expect(await reclamar("osVrf")).toEqual({ ordemServicoId: "osVrf", equipamentoId: "ev1" });
    expect(await reclamar()).toEqual({ ordemServicoId: "osPrev", equipamentoId: "ev1" });
    expect((await pecas("ev1")).map((p: any) => [p.osRotulo, p.situacao])).toEqual([["OS-700", "vigente"]]);

    // Trocada de novo na preventiva: vale a última troca
    await usou("osPrev", "ev1", "pPlaca");
    expect((await pecas("ev1")).map((p: any) => p.osRotulo)).toEqual(["OS-701"]);

    // A garantia do fabricante vence com a OS aberta: continua no topo, pela data de abertura (como o serviço e as peças)
    await prisma.equipamento.update({ where: { id: "ev3" }, data: { garantiaAte: new Date(agora - 2 * DIA) } });
    const aberta = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-702", clienteId: "c1", unidadeId: "un1", equipamentoId: "ev3", criadoPorId: "u1", descricao: "Não gela", status: "EM_ANDAMENTO", criadoEm: new Date(agora - 5 * DIA) } });
    const g = await garantiaNaOs("e1", { ...aberta, garantiaCortesiaMotivo: null }, { verCusto: false, temFatura: false });
    expect(g.equipamentos).toEqual([expect.objectContaining({ id: "ev3", situacao: "vencendo" })]);
  });
});
