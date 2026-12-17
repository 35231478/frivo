/**
 * Loja de Módulos — PR 9, o App do colaborador e o Mapa da equipe num PostgreSQL real (schema descartável, dados
 * fictícios):
 *  - App desligado: a página /tecnico mostra o aviso (nunca o "sem permissão", que trazia de volta para ela); as rotas
 *    do app respondem 403 com o módulo; a FILA DO APARELHO (/api/tecnico/sync) continua aplicando o que o técnico fez
 *    sem sinal; o checklist do veículo também; o push não vai para quem está no modo técnico (o escritório recebe);
 *  - Mapa desligado (ou o App, de que ele depende): a posição enviada responde "rastreio desligado" sem gravar (nunca
 *    403); o mapa (rota e página) fica barrado; a última posição guardada fica;
 *  - a tela "App do colaborador" continua (Conversas), com o aviso no lugar das opções do app;
 *  - multiempresa; desligar não apaga, religar devolve.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/modulos-app-pg
 */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PRESETS } from "@/lib/permissoes";
import { URL_PG, bancoDeTeste, chamarRota, contar, desligar, logarComo, religarTudo } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
const push = vi.hoisted(() => ({ enviados: [] as { endpoint: string; msg: any }[] }));
const app = vi.hoisted(() => ({ props: null as any }));
// Relógio fixo ao meio-dia de Brasília (15h UTC) do dia de HOJE no Brasil, andando normalmente (shouldAdvanceTime):
// as datas do teste são montadas uma vez ("hoje", "agora") e comparadas depois com o relógio. Rodando perto da
// meia-noite, o dia virava no meio da rodada e o teste falhava (falha de calendário, não do código).
vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), noBrasil.getUTCDate(), 15)));
});
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
// O app em si (o cliente pesado, com o banco do aparelho) é trocado por um marcador: aqui importa O QUE a página entrega
vi.mock("@/components/tecnico/app-tecnico", () => ({
  AppTecnico: (props: any) => { app.props = props; return "<app do técnico>"; },
}));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/tecnico",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("web-push", () => ({
  default: {
    setVapidDetails: vi.fn(),
    sendNotification: vi.fn(async (sub: { endpoint: string }, corpo: string) => { push.enviados.push({ endpoint: sub.endpoint, msg: JSON.parse(corpo) }); }),
  },
}));

vi.setConfig({ testTimeout: 60_000 });

const CHAVES = { VAPID_PUBLIC_KEY: "BPublicaFicticia", VAPID_PRIVATE_KEY: "privadaFicticia", VAPID_SUBJECT: "mailto:contato@exemplo.test" };
const comoTecnico = (empresaId = "e1") => logarComo(sessao, empresaId === "e1"
  ? { id: "uT", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" }
  : { id: "uT2", empresaId: "e2", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "tE2" });
const comoAdmin = (empresaId = "e1") => logarComo(sessao, { id: empresaId === "e1" ? "uAdmin" : "uOutra", empresaId });
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const leitura = () => ({ lat: -23.5505, lng: -46.6333, precisao: 12, em: new Date().toISOString(), motivo: "ABRIU_APP" });
const enviarPosicao = () => chamarRota("tecnico/posicao", "POST", { posicoes: [leitura()], agora: new Date().toISOString() });
const paginaTecnico = async () => {
  const Pagina = (await import("@/app/tecnico/page")).default;
  return renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve({}) }));
};
// D12 e 16/12: o App do colaborador abre na gaveta de Configurações › Equipe de campo
const paginaAppColaborador = async () => {
  const { TelaAppColaborador } = await import("@/components/config/telas/app-colaborador");
  return renderToStaticMarkup(await TelaAppColaborador());
};

/** As rotas do app que o técnico chama ao abrir: todas barradas com o App desligado */
const ROTAS_DO_APP: [string, string, Record<string, string>?][] = [
  ["tecnico/meu-dia", "GET"], ["tecnico/agenda", "GET"], ["tecnico/catalogo", "GET"], ["tecnico/despesas", "GET"],
  ["tecnico/pagamento", "GET"], ["tecnico/desempenho", "GET"], ["tecnico/conversas", "GET"],
  ["tecnico/atividades/[atividadeId]", "GET", { atividadeId: "a1" }],
];

const banco = bancoDeTeste("teste_mod_app");

describe.skipIf(!URL_PG)("Loja de Módulos — App do colaborador e Mapa da equipe (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@exemplo.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdmin", empresaId: "e1", nome: "Ana (fictícia)", email: "uAdmin@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "João (fictício)", email: "uT@ficticio.test", senha: "x", role: "TECNICO" },
      { id: "uOutra", empresaId: "e2", nome: "Otto (fictício)", email: "uOutra@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uT2", empresaId: "e2", nome: "Zeca (fictício)", email: "uT2@ficticio.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João (fictício)", cpf: "1", telefone: "1", email: "uT@ficticio.test" },
      { id: "tE2", empresaId: "e2", nome: "Zeca (fictício)", cpf: "2", telefone: "2", email: "uT2@ficticio.test" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital (fictício)", cpfCnpj: "1" },
      { id: "c2", empresaId: "e2", nome: "Padaria (fictícia)", cpfCnpj: "2" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" },
      { id: "un2", empresaId: "e2", clienteId: "c2", nome: "Loja" },
    ] });
    await prisma.ordemServico.createMany({ data: [
      { id: "os1", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uAdmin", descricao: "Preventiva (fictícia)" },
      { id: "os2", empresaId: "e2", numero: "OS-0001", clienteId: "c2", unidadeId: "un2", criadoPorId: "uOutra", descricao: "Corretiva (fictícia)" },
    ] });
    const hoje = new Date();
    await prisma.atividadeOs.createMany({ data: [
      { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Preventiva", tecnicoId: "t1", dataAgendada: hoje, status: "AGENDADA" },
      { id: "a2", empresaId: "e1", ordemServicoId: "os1", titulo: "Retorno", tecnicoId: "t1", dataAgendada: hoje, status: "AGENDADA" },
      { id: "aE2", empresaId: "e2", ordemServicoId: "os2", titulo: "Corretiva", tecnicoId: "tE2", dataAgendada: hoje, status: "AGENDADA" },
    ] });
    // O rastreio da empresa ligado nas duas (a opção do App do colaborador): só o módulo decide aqui
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1", appRastrearLocalizacao: true }, { empresaId: "e2", appRastrearLocalizacao: true }] });
    const sub = (id: string, userId: string, empresaId: string) => ({ id, userId, empresaId, endpoint: `https://push.exemplo/${id}`, p256dh: "p", auth: "a" });
    await prisma.pushSubscription.createMany({ data: [sub("admin", "uAdmin", "e1"), sub("joao", "uT", "e1"), sub("zeca", "uT2", "e2")] });
  }, 180_000);

  afterAll(() => banco.descer());
  afterEach(async () => {
    await religarTudo(prisma);
    push.enviados = [];
    for (const k of Object.keys(CHAVES)) delete process.env[k];
  });

  describe("App do colaborador desligado", () => {
    it("a página do app mostra o aviso claro (nunca o 'sem permissão'); religado, o app volta", async () => {
      comoTecnico();
      await desligar(prisma, "e1", "app-tecnico");
      const fora = await paginaTecnico();
      expect(fora).toContain("data-app-desligado");
      expect(fora).toContain("O app está desligado");
      // Varredura g1-36
      expect(fora).toContain(">A empresa desligou o app do técnico. Fale com o escritório.</p>");

      await religarTudo(prisma);
      const ligado = await paginaTecnico();
      expect(ligado).toContain("&lt;app do técnico&gt;");
      expect(ligado).not.toContain("data-app-desligado");
    });

    it("as rotas do app respondem 403 com o módulo; a outra empresa segue; religado, voltam", async () => {
      await desligar(prisma, "e1", "app-tecnico");
      comoTecnico();
      for (const [rota, metodo, params] of ROTAS_DO_APP) {
        const r = await chamarRota(rota, metodo, undefined, params);
        expect([rota, r.status, r.json?.modulo]).toEqual([rota, 403, "app-tecnico"]);
      }
      comoTecnico("e2");
      expect((await chamarRota("tecnico/meu-dia", "GET")).status).toBe(200);

      await religarTudo(prisma);
      comoTecnico();
      const dia = await chamarRota("tecnico/meu-dia", "GET");
      expect(dia.status).toBe(200);
      expect(dia.json.atividades.map((a: any) => a.atividadeId).sort()).toEqual(["a1", "a2"]);
    });

    it("a fila do aparelho NUNCA é barrada: o que o técnico fez sem sinal entra com o App desligado", async () => {
      await desligar(prisma, "e1", "app-tecnico");
      comoTecnico();
      const r = await chamarRota("tecnico/sync", "POST", { operacoes: [op("iniciar", "a1")], agora: new Date().toISOString() });
      expect(r.status).toBe(200);
      expect(r.json.resultados[0]).toMatchObject({ ok: true });
      expect((await prisma.atividadeOs.findUnique({ where: { id: "a1" } })).status).toBe("EM_ANDAMENTO");
    });

    it("o checklist do veículo (Frota) também sobe com o App desligado", async () => {
      await desligar(prisma, "e1", "app-tecnico");
      comoTecnico();
      const r = await chamarRota("tecnico/checklist-diario", "POST", {});
      // O corpo vazio é recusado pela validação (400), não pelo módulo: a rota está aberta
      expect(r.status).not.toBe(403);
      expect(r.json?.modulo).toBeUndefined();
    });

    it("push: quem está no modo técnico não recebe (o aviso abriria o app desligado); o escritório recebe; sem retroativo", async () => {
      Object.assign(process.env, CHAVES);
      const { enviarPush } = await import("@/lib/push/servidor");
      const mandar = (chave: string) => enviarPush({ empresaId: "e1", tipo: "TESTE", alcance: "pessoal", usuarios: ["uT", "uAdmin"], chave, mensagem: { titulo: "Nova OS (fictícia)", corpo: "x", url: "/tecnico" } as any });

      await desligar(prisma, "e1", "app-tecnico");
      const fora = await mandar("teste:1");
      expect(fora.enviados.map((e) => e.usuarioId)).toEqual(["uAdmin"]);
      expect(push.enviados.map((e) => e.endpoint)).toEqual(["https://push.exemplo/admin"]);
      expect(await prisma.pushEnvio.count({ where: { usuarioId: "uT" } })).toBe(0);

      await religarTudo(prisma);
      push.enviados = [];
      const ligado = await mandar("teste:2");
      expect(ligado.enviados.map((e) => e.usuarioId).sort()).toEqual(["uAdmin", "uT"]);
    });

    it("a tela 'App do colaborador' fica (as Conversas), com o aviso no lugar das opções do app", async () => {
      comoAdmin();
      const ligado = await paginaAppColaborador();
      expect(ligado).not.toContain("data-app-desligado-config");
      expect(ligado).toContain("data-secao-localizacao");

      await desligar(prisma, "e1", "app-tecnico");
      const fora = await paginaAppColaborador();
      expect(fora).toContain("data-app-desligado-config");
      expect(fora).not.toContain("data-secao-localizacao");
      expect(fora).not.toContain("data-secao-notificacoes");
      expect(fora).toContain("Conversa");
    });
  });

  describe("Mapa da equipe desligado", () => {
    it("a posição responde 'rastreio desligado' SEM gravar (nunca 403); a guardada fica; religado, grava", async () => {
      comoTecnico();
      expect((await enviarPosicao()).json).toEqual({ rastreio: true, gravada: true });
      const guardada = await prisma.tecnicoPosicao.findUnique({ where: { tecnicoId: "t1" } });

      await desligar(prisma, "e1", "mapa");
      const r = await enviarPosicao();
      expect(r.status).toBe(200);
      expect(r.json).toEqual({ rastreio: false, gravada: false });
      const depois = await prisma.tecnicoPosicao.findUnique({ where: { tecnicoId: "t1" } });
      expect(depois.registradoEm).toEqual(guardada.registradoEm); // não andou e não sumiu

      // A outra empresa segue gravando
      comoTecnico("e2");
      expect((await enviarPosicao()).json).toEqual({ rastreio: true, gravada: true });

      await religarTudo(prisma);
      comoTecnico();
      expect((await enviarPosicao()).json.rastreio).toBe(true);
    });

    it("com o App desligado o Mapa cai junto (dependência): a posição não grava", async () => {
      await desligar(prisma, "e1", "app-tecnico");
      comoTecnico();
      const antes = await contar(prisma, ["tecnicoPosicao"], { empresaId: "e1" });
      expect((await enviarPosicao()).json).toEqual({ rastreio: false, gravada: false });
      expect(await contar(prisma, ["tecnicoPosicao"], { empresaId: "e1" })).toEqual(antes);
    });

    it("o mapa: a rota responde 403 com o módulo, a página manda para /sem-permissao, nada é apagado", async () => {
      comoAdmin();
      expect((await chamarRota("mapa/posicoes", "GET")).status).toBe(200);
      const antes = await contar(prisma, ["tecnicoPosicao", "tecnico"], { empresaId: "e1" });

      await desligar(prisma, "e1", "mapa");
      const r = await chamarRota("mapa/posicoes", "GET");
      expect([r.status, r.json.modulo]).toEqual([403, "mapa"]);
      const Pagina = (await import("@/app/(dashboard)/mapa/page")).default;
      await expect(Pagina({})).rejects.toThrow("REDIRECT /sem-permissao?modulo=mapa");
      const { posicoesDoMapa } = await import("@/lib/tecnico/posicao-server");
      expect((await posicoesDoMapa("e1")).tecnicos).toEqual([]);
      expect(await contar(prisma, ["tecnicoPosicao", "tecnico"], { empresaId: "e1" })).toEqual(antes);

      comoAdmin("e2");
      expect((await chamarRota("mapa/posicoes", "GET")).status).toBe(200);

      await religarTudo(prisma);
      comoAdmin();
      expect((await chamarRota("mapa/posicoes", "GET")).json.tecnicos.length).toBeGreaterThan(0);
    });

    it("com o App ligado e o Mapa desligado, o app nem pede o GPS (o rastreio chega desligado na página)", async () => {
      comoTecnico();
      await paginaTecnico();
      expect(app.props.config.rastrearLocalizacao).toBe(true);

      await desligar(prisma, "e1", "mapa");
      const html = await paginaTecnico();
      expect(html).not.toContain("data-app-desligado"); // o app continua
      expect(app.props.config.rastrearLocalizacao).toBe(false);
      // A opção da empresa não muda: religando o Mapa, o rastreio volta como estava
      expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).appRastrearLocalizacao).toBe(true);
    });
  });
});
