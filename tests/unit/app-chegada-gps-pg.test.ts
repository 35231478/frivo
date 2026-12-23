/**
 * CHEGADA PELO GPS (segunda rodada do app, item 5) — rotas reais com o Prisma real num PostgreSQL real (schema
 * descartável via `prisma db push`), pela MESMA fila de sincronização do app:
 *  - o Meu dia diz, por OS, se a unidade está sem posição (só o sim/não; as coordenadas seguem a regra de sempre);
 *  - o "Cheguei" com a posição do aparelho grava a posição na unidade SEM posição: latitude/longitude, origem
 *    CHEGADA_APP, quando (hora do toque), quem e a precisão; e o histórico da OS conta;
 *  - nunca sobrescreve: unidade que já tinha posição, segunda chegada, fila que subiu tarde depois de o escritório pôr
 *    a posição — tudo fica como estava;
 *  - "Rastrear localização dos técnicos" desligado (ou o módulo Mapa da equipe) e GPS ruim: nada é gravado,
 *    o "Cheguei" segue normal;
 *  - multiempresa: só a unidade da OS da empresa da sessão;
 *  - o escritório que muda a posição (Clientes › Endereços) apaga a origem "chegada pelo app";
 *  - o raio é configuração da empresa (PUT /api/configuracoes), com padrão 150 e validação.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/app-chegada-gps-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_chegada_gps_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async () => ({ data: { id: "x" } }) }; } }));

const comoEscritorio = (empresaId = "e1") => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
};
const comoTecnico = () => {
  sessao.atual = { user: { id: "uT", name: "João", email: "joao@x.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const sync = async (operacoes: unknown[], agora = Date.now()) =>
  (await chamar("tecnico/sync", "POST", {}, { operacoes, agora: new Date(agora).toISOString() })).json.resultados as any[];
const POS = { lat: -23.561684, lng: -46.655981, precisao: 12 };
const cheguei = (atividadeId: string, posicaoLocal: unknown = POS, em = Date.now()) =>
  ({ id: randomUUID(), tipo: "avisoCliente", atividadeId, em: new Date(em).toISOString(), dados: { evento: "CHEGOU", ...(posicaoLocal ? { posicaoLocal } : {}) } });

describe.skipIf(!URL_PG)("Chegada pelo GPS: a posição da unidade (PostgreSQL real)", () => {
  let prisma: any;
  let esquecerModulos: (e?: string) => void;
  let n = 0;
  const unidade = (id: string) => prisma.unidade.findUnique({ where: { id }, select: { latitude: true, longitude: true, posicaoOrigem: true, posicaoRegistradaEm: true, posicaoRegistradaPorId: true, posicaoPrecisaoM: true } });
  const historico = (osId: string) => prisma.osHistorico.findMany({ where: { ordemServicoId: osId, acao: "Posição do local gravada" } });
  const permitir = (dados: Record<string, unknown>) => prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", ...dados }, update: dados });
  /** Uma unidade nova (sem posição, salvo dito) e uma OS dela com uma atividade de hoje do técnico */
  async function cenario(pos: { latitude: number | null; longitude: number | null } = { latitude: null, longitude: null }) {
    const k = ++n;
    await prisma.unidade.create({ data: { id: `un${k}`, empresaId: "e1", clienteId: "c1", nome: `Loja ${k}`, logradouro: "Rua Augusta", numero: String(k), cidade: "São Paulo", estado: "SP", ...pos } });
    await prisma.ordemServico.create({ data: { id: `os${k}`, empresaId: "e1", numero: `OS-${1000 + k}`, clienteId: "c1", unidadeId: `un${k}`, criadoPorId: "uA", descricao: "Preventiva" } });
    await prisma.atividadeOs.create({ data: { id: `at${k}`, empresaId: "e1", ordemServicoId: `os${k}`, titulo: "Preventiva", tecnicoId: "t1", status: "AGENDADA", dataAgendada: new Date() } });
    return { un: `un${k}`, os: `os${k}`, at: `at${k}` };
  }
  async function outraAtividade(osId: string) {
    const id = `at${++n}`;
    await prisma.atividadeOs.create({ data: { id, empresaId: "e1", ordemServicoId: osId, titulo: "Retorno", tecnicoId: "t1", status: "AGENDADA", dataAgendada: new Date() } });
    return id;
  }
  /**
   * O toque no passado (fila offline): a atividade agendada na hora do toque. Agendada "agora", o toque de horas antes
   * cai no dia anterior entre 0h e 2h de Brasília, e a trava N4 (OS de dia futuro) recusa o "Cheguei".
   */
  const agendarNoToque = (atividadeId: string, em: number) => prisma.atividadeOs.update({ where: { id: atividadeId }, data: { dataAgendada: new Date(em) } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ esquecerModulos } = await import("@/lib/modulos/servidor"));
    await Promise.all(["tecnico/sync", "tecnico/meu-dia", "unidades/[id]", "configuracoes"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Engenharia Ltda", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra Refrigeração Ltda", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "joao@x.com", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@x.com" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "1" },
      { id: "c2", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "2" },
    ] });
    await prisma.unidade.create({ data: { id: "unOutra", empresaId: "e2", clienteId: "c2", nome: "Matriz da outra" } });
    await permitir({ appRastrearLocalizacao: true });
  }, 180_000);
  // OS simultâneas LIVRE: cada caso chega a uma unidade nova sem concluir a anterior (a regra de simultâneas não é o assunto aqui)
  beforeEach(async () => {
    comoTecnico();
    await permitir({ appRastrearLocalizacao: true, appRaioChegadaM: 150, appOsSimultaneas: "LIVRE" });
    await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1" } });
    esquecerModulos("e1");
  });
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o Meu dia diz se a unidade da OS está sem posição (só o sim/não)", async () => {
    const sem = await cenario();
    const com = await cenario({ latitude: -23.5, longitude: -46.6 });
    const zero = await cenario({ latitude: 0, longitude: 0 });
    const r = await chamar("tecnico/meu-dia", "GET", {});
    expect(r.status).toBe(200);
    const porId = new Map((r.json.atividades as any[]).map((c) => [c.atividadeId, c]));
    expect(porId.get(sem.at).localSemPosicao).toBe(true);
    expect(porId.get(zero.at).localSemPosicao).toBe(true);
    expect(porId.get(com.at).localSemPosicao).toBe(false);
    // a rota segue a regra de sempre: coordenadas quando há, senão o endereço escrito
    expect(porId.get(com.at).rota).toContain(encodeURIComponent("-23.5,-46.6"));
    expect(porId.get(sem.at).rota).not.toMatch(/destination=-?\d/);
  });

  it("a primeira chegada a uma unidade SEM posição grava a do aparelho, com origem, quando, quem e precisão; o histórico conta", async () => {
    const c = await cenario();
    const em = Date.now() - 60_000;
    await agendarNoToque(c.at, em);
    const [r] = await sync([cheguei(c.at, POS, em)]);
    expect(r.ok).toBe(true);
    const u = await unidade(c.un);
    expect(u).toMatchObject({ latitude: POS.lat, longitude: POS.lng, posicaoOrigem: "CHEGADA_APP", posicaoRegistradaPorId: "uT", posicaoPrecisaoM: 12 });
    expect(Math.abs(u.posicaoRegistradaEm.getTime() - em)).toBeLessThan(2000);
    const h = await historico(c.os);
    expect(h).toHaveLength(1);
    expect(h[0].usuarioId).toBe("uT");
    expect(h[0].detalhes).toBe(`"Loja ${c.un.slice(2)}" não tinha posição no cadastro: ficou a do aparelho na chegada do técnico (precisão do GPS 12 m). Posição -23.561684, -46.655981. (app do colaborador)`);
    // a chegada em si é a de sempre
    expect(await prisma.atividadeAviso.count({ where: { atividadeId: c.at, evento: "CHEGOU" } })).toBe(1);
    // e o Meu dia já traz a unidade com posição (a rota com as coordenadas)
    const dia = await chamar("tecnico/meu-dia", "GET", {});
    // (à meia-noite, a chegada de "um minuto atrás" foi ontem: a visita vem em "anteriores")
    const cartao = ([...dia.json.atividades, ...dia.json.anteriores] as any[]).find((x) => x.atividadeId === c.at);
    expect(cartao.localSemPosicao).toBe(false);
    expect(cartao.rota).toContain(encodeURIComponent(`${POS.lat},${POS.lng}`));
  });

  it("nunca sobrescreve: a segunda chegada (outra atividade, outra leitura) não muda a posição nem escreve histórico de novo", async () => {
    const c = await cenario();
    await sync([cheguei(c.at)]);
    const at2 = await outraAtividade(c.os);
    const [r] = await sync([cheguei(at2, { lat: -23.4, lng: -46.5, precisao: 5 })]);
    expect(r.ok).toBe(true);
    expect(await unidade(c.un)).toMatchObject({ latitude: POS.lat, longitude: POS.lng, posicaoPrecisaoM: 12 });
    expect(await historico(c.os)).toHaveLength(1);
  });

  it("unidade que já tinha posição (do escritório): fica como estava, origem vazia, sem histórico", async () => {
    const c = await cenario({ latitude: -23.5, longitude: -46.6 });
    const [r] = await sync([cheguei(c.at)]);
    expect(r.ok).toBe(true);
    expect(await unidade(c.un)).toMatchObject({ latitude: -23.5, longitude: -46.6, posicaoOrigem: null, posicaoRegistradaPorId: null });
    expect(await historico(c.os)).toHaveLength(0);
  });

  it("offline: a fila subiu depois de o escritório pôr a posição — a do escritório fica", async () => {
    const c = await cenario();
    const em = Date.now() - 2 * 3600_000;
    await agendarNoToque(c.at, em);
    await prisma.unidade.update({ where: { id: c.un }, data: { latitude: -23.6, longitude: -46.7 } });
    const [r] = await sync([cheguei(c.at, POS, em)]);
    expect(r.ok).toBe(true);
    expect(await unidade(c.un)).toMatchObject({ latitude: -23.6, longitude: -46.7, posicaoOrigem: null });
  });

  it("offline: a fila que subiu tarde com a unidade ainda sem posição grava, com a hora do TOQUE", async () => {
    const c = await cenario();
    const em = Date.now() - 2 * 3600_000;
    await agendarNoToque(c.at, em);
    await sync([cheguei(c.at, POS, em)]);
    const u = await unidade(c.un);
    expect(u.posicaoOrigem).toBe("CHEGADA_APP");
    expect(Math.abs(u.posicaoRegistradaEm.getTime() - em)).toBeLessThan(2000);
  });

  it("'Rastrear localização dos técnicos' desligado: nada é gravado (mesmo que chegue) e o 'Cheguei' segue normal", async () => {
    await permitir({ appRastrearLocalizacao: false });
    const c = await cenario();
    const [r] = await sync([cheguei(c.at)]);
    expect(r.ok).toBe(true);
    expect(await unidade(c.un)).toMatchObject({ latitude: null, longitude: null, posicaoOrigem: null });
    expect(await historico(c.os)).toHaveLength(0);
    expect(await prisma.atividadeAviso.count({ where: { atividadeId: c.at, evento: "CHEGOU" } })).toBe(1);
  });

  it("módulo Mapa da equipe desligado (Loja de Módulos): vale o mesmo que o rastreamento desligado", async () => {
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "mapa", ativo: false } });
    esquecerModulos("e1");
    const c = await cenario();
    await sync([cheguei(c.at)]);
    expect(await unidade(c.un)).toMatchObject({ latitude: null, posicaoOrigem: null });
  });

  it("GPS ruim (precisão acima de 100 m, ou sem precisão): nada é gravado", async () => {
    const c = await cenario();
    await sync([cheguei(c.at, { ...POS, precisao: 350 })]);
    expect(await unidade(c.un)).toMatchObject({ latitude: null, posicaoOrigem: null });
    const at2 = await outraAtividade(c.os);
    await sync([cheguei(at2, { ...POS, precisao: null })]);
    expect(await unidade(c.un)).toMatchObject({ latitude: null, posicaoOrigem: null });
  });

  it("raio 0 (sem a pergunta) não impede a posição do local: ela depende só do rastreamento", async () => {
    await permitir({ appRastrearLocalizacao: true, appRaioChegadaM: 0 });
    const c = await cenario();
    await sync([cheguei(c.at)]);
    expect((await unidade(c.un)).posicaoOrigem).toBe("CHEGADA_APP");
  });

  it("OS sem unidade: nada a gravar (o 'Cheguei' segue normal)", async () => {
    const id = `at${++n}`;
    await prisma.ordemServico.create({ data: { id: `osSemUn${n}`, empresaId: "e1", numero: `OS-9${n}`, clienteId: "c1", criadoPorId: "uA", descricao: "Sem unidade" } });
    await prisma.atividadeOs.create({ data: { id, empresaId: "e1", ordemServicoId: `osSemUn${n}`, titulo: "Visita", tecnicoId: "t1", status: "AGENDADA", dataAgendada: new Date() } });
    const [r] = await sync([cheguei(id)]);
    expect(r.ok).toBe(true);
    expect(await unidade("unOutra")).toMatchObject({ latitude: null, posicaoOrigem: null });
  });

  it("a op com campo a mais na posição é recusada (nada de bateria, trilha ou outro dado)", async () => {
    const c = await cenario();
    const [r] = await sync([cheguei(c.at, { ...POS, bateria: 80 })]);
    expect(r.ok).toBe(false);
    expect(await unidade(c.un)).toMatchObject({ latitude: null });
  });

  it("o escritório muda a posição em Clientes › Endereços: a origem 'chegada pelo app' sai; editar sem mexer na posição a mantém", async () => {
    const c = await cenario();
    await sync([cheguei(c.at)]);
    comoEscritorio();
    const base = { clienteId: "c1", nome: `Loja ${c.un.slice(2)}`, logradouro: "Rua Augusta", cidade: "São Paulo", estado: "SP" };
    let r = await chamar("unidades/[id]", "PUT", { id: c.un }, { ...base, telefone: "1133334444", latitude: POS.lat, longitude: POS.lng });
    expect(r.status).toBe(200);
    expect((await unidade(c.un)).posicaoOrigem).toBe("CHEGADA_APP");
    r = await chamar("unidades/[id]", "PUT", { id: c.un }, { ...base, latitude: -23.56, longitude: -46.65 });
    expect(r.status).toBe(200);
    expect(await unidade(c.un)).toMatchObject({ latitude: -23.56, longitude: -46.65, posicaoOrigem: null, posicaoRegistradaEm: null, posicaoRegistradaPorId: null, posicaoPrecisaoM: null });
  });

  it("o raio é da empresa: padrão 150 (linha nova), PUT aceita 0 e 30 a 1000 e recusa o resto; só na empresa da sessão", async () => {
    comoEscritorio("e2");
    let r = await chamar("configuracoes", "GET", {});
    expect(r.json.appRaioChegadaM).toBe(150);
    expect(r.json.appRastrearLocalizacao).toBe(false);
    r = await chamar("configuracoes", "PUT", {}, { appRaioChegadaM: 300 });
    expect(r.status).toBe(200);
    expect(r.json.appRaioChegadaM).toBe(300);
    expect((await chamar("configuracoes", "PUT", {}, { appRaioChegadaM: 10 })).status).toBe(400);
    expect((await chamar("configuracoes", "PUT", {}, { appRaioChegadaM: 5000 })).status).toBe(400);
    expect((await chamar("configuracoes", "PUT", {}, { appRaioChegadaM: 0 })).status).toBe(200);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e2" } })).appRaioChegadaM).toBe(0);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).appRaioChegadaM).toBe(150);
  });
});
