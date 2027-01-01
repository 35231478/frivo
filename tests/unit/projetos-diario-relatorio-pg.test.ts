/**
 * Projetos / obras (O-5, PR A) — o diário de obra e o relatório geral, com Prisma real, PostgreSQL real e as rotas
 * reais: o diário montado das atividades (sem redigitar nada), a anotação do dia com trilha, a foto, o relatório pelo
 * link (só com o token, nunca custos), o período, as medições opcionais, o envio registrado e o novo link. Dados
 * fictícios.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-diario-relatorio-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import sharp from "sharp";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_diario_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query ? `?${query}` : ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, tipo, cache: res.headers.get("cache-control"), json: tipo.includes("json") ? await res.json().catch(() => null) : null, bytes: tipo.includes("json") ? null : new Uint8Array(await res.arrayBuffer()) };
}
const br = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`);
const DIARIO = "projetos/[id]/diario", FOTO = "projetos/[id]/diario/foto/[fotoId]", RELATORIO = "projetos/[id]/relatorio", ENVIAR = "projetos/[id]/relatorio/enviar", PDF = "projetos/[id]/relatorio/pdf";

describe.skipIf(!URL_PG)("Projetos O-5, PR A — o diário e o relatório geral (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string, os1: string, os2: string, os3: string, osFora: string;
  const novaOs = async (numero: string, status: string, extra: Record<string, unknown> = {}, ligada = true, etapaId: string | null = null, quantidade: number | null = null) => {
    const o = await prisma.ordemServico.create({ data: { empresaId: "e1", numero, clienteId: "c1", criadoPorId: "uA", descricao: `OS ${numero} (fictícia)`, status, ...extra } });
    if (ligada) await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: obra, ordemServicoId: o.id, origem: "VINCULADA", etapaId, quantidadeExecutada: quantidade } });
    return o.id as string;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["projetos", DIARIO, FOTO, RELATORIO, ENVIAR, PDF].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181", celular: "62999990000", email: "sindico@aurora.exemplo" }] });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Torre A" } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca (fictícia)", modelo: "M1", nome: "Split hall" } });
    await prisma.tecnico.createMany({ data: [
      { id: "rita", empresaId: "e1", nome: "Rita Campos (fictícia)", cpf: "00000000191", telefone: "62999990001" },
      { id: "bruno", empresaId: "e1", nome: "Bruno Lima (fictício)", cpf: "00000000272", telefone: "62999990002" },
    ] });
  }, 180_000);
  afterAll(async () => { vi.useRealTimers(); await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  beforeEach(async () => {
    await prisma.contaReceber.deleteMany({});
    await prisma.projeto.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.numeracao.deleteMany({});
    como();
    obra = (await chamar("projetos", "POST", {}, { titulo: "Galpão logístico (fictício)", clienteId: "c1", unidadeId: "un1", dataInicio: "2027-01-04", dataFim: "2027-02-26" })).json.id;
    const et = await prisma.projetoEtapa.create({ data: { empresaId: "e1", projetoId: obra, ordem: 1, nome: "Suportes", peso: 100, quantidadePrevista: 40, unidadeQuantidade: "suportes", dataInicio: new Date("2027-01-04"), dataFim: new Date("2027-01-29") } });
    os1 = await novaOs("OS-901", "CONCLUIDA", { dataConclusao: br("2027-01-05", "11:00") }, true, et.id, 12);
    os2 = await novaOs("OS-902", "AGENDADA", {}, true, et.id);
    os3 = await novaOs("OS-903", "CONCLUIDA", { dataConclusao: br("2027-02-10", "16:00") }, true, et.id, 8);
    osFora = await novaOs("OS-999", "CONCLUIDA", { dataConclusao: br("2027-01-05", "11:00") }, false);
  });

  /** As atividades: a OS-901 de 04 a 05/01 (Rita e Bruno), com pausa, foto e observação; a da OS fora da obra não entra */
  async function cenario() {
    const a1 = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os1, titulo: "Fixação dos suportes", tecnicoId: "rita", status: "CONCLUIDA",
      iniciadaEm: br("2027-01-04", "08:00"), concluidaEm: br("2027-01-05", "11:00"), resumo: "12 suportes fixados no 2º pavimento." } });
    await prisma.atividadeTecnico.create({ data: { atividadeId: a1.id, tecnicoId: "bruno" } });
    // Uma atividade anterior da mesma OS (02/01): a quantidade da OS vai só para a última concluída
    await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os1, titulo: "Marcação dos pontos", tecnicoId: "rita", status: "CONCLUIDA",
      iniciadaEm: br("2027-01-02", "08:00"), concluidaEm: br("2027-01-02", "12:00"), resumo: "Pontos marcados." } });
    await prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId: a1.id, inicio: br("2027-01-05", "09:00"), fim: br("2027-01-05", "09:40"), motivo: "Falta de energia (fictícia)", impedimento: true, observacao: "Quadro desligado pelo condomínio", clientId: "p1" } });
    const foto = await prisma.fotoAtendimento.create({ data: { empresaId: "e1", atividadeId: a1.id, equipamentoId: "eq1", url: "data:image/png;base64,iVBORw0KGgo=", criadoEm: br("2027-01-05", "10:30") } });
    await prisma.osComentario.create({ data: { empresaId: "e1", ordemServicoId: os1, atividadeId: a1.id, usuarioId: "uA", autorNome: "Rita Campos (fictícia)", origem: "APP", texto: "Laje sem furação prevista no eixo 3.", criadoEm: br("2027-01-04", "15:00") } });
    // A observação do escritório na OS não entra (só o que veio do campo)
    await prisma.osComentario.create({ data: { empresaId: "e1", ordemServicoId: os1, atividadeId: a1.id, usuarioId: "uA", autorNome: "Escritório", origem: "WEB", texto: "Interno", criadoEm: br("2027-01-04", "16:00") } });
    await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: osFora, titulo: "Fora da obra", tecnicoId: "rita", status: "CONCLUIDA", iniciadaEm: br("2027-01-04", "08:00"), concluidaEm: br("2027-01-04", "10:00") } });
    return { a1: a1.id as string, foto: foto.id as string };
  }

  describe("o diário", () => {
    it("monta os dias das atividades da obra: quem, o que, quanto, pausa, foto e observação do campo; nada da OS fora", async () => {
      const { a1, foto } = await cenario();
      const r = await chamar(DIARIO, "GET", { id: obra }, undefined, "de=2027-01-01&ate=2027-01-31");
      expect(r.status).toBe(200);
      expect(r.json.dias.map((d: any) => [d.dia, d.pessoas])).toEqual([
        ["2027-01-05", ["Bruno Lima (fictício)", "Rita Campos (fictícia)"]], ["2027-01-04", ["Bruno Lima (fictício)", "Rita Campos (fictícia)"]], ["2027-01-02", ["Rita Campos (fictícia)"]],
      ]);
      const [dia5, dia4, dia2] = r.json.dias;
      expect(dia2.itens[0]).toMatchObject({ titulo: "Marcação dos pontos", concluidaNoDia: true, feito: "Pontos marcados.", quantidade: null });
      expect(dia5.itens).toHaveLength(1);
      expect(dia5.itens[0]).toMatchObject({
        atividadeId: a1, osNumero: "OS-901", etapa: "Suportes", concluidaNoDia: true, feito: "12 suportes fixados no 2º pavimento.", quantidade: 12, unidade: "suportes",
        pausas: [{ motivo: "Falta de energia (fictícia)", impedimento: true, observacao: "Quadro desligado pelo condomínio" }],
        fotos: [{ id: foto, src: `/api/projetos/${obra}/diario/foto/${foto}` }],
      });
      expect(dia4.itens[0]).toMatchObject({ emAndamento: true, feito: null, quantidade: null, comentarios: [{ autor: "Rita Campos (fictícia)", texto: "Laje sem furação prevista no eixo 3." }] });
      expect(JSON.stringify(r.json)).not.toMatch(/Fora da obra|Interno/);
      // A foto do diário abre pela obra; a de outra obra (ou empresa) não
      const f = await chamar(FOTO, "GET", { id: obra, fotoId: foto });
      expect([f.status, f.tipo]).toEqual([200, "image/png"]);
      const outra = (await chamar("projetos", "POST", {}, { titulo: "Outra obra (fictícia)", clienteId: "c1" })).json.id;
      expect((await chamar(FOTO, "GET", { id: outra, fotoId: foto })).status).toBe(404);
      como(permissoesTotais(), "e2");
      expect((await chamar(FOTO, "GET", { id: obra, fotoId: foto })).status).toBe(404);
      expect((await chamar(DIARIO, "GET", { id: obra })).status).toBe(404);
    });

    it("fotos fora do banco (b): a tela pede a miniatura (a pronta, sem mandar a inteira) e o navegador guarda a foto", async () => {
      const { a1, foto } = await cenario();
      // A foto antiga, no banco: sai e o navegador guarda (antes: só 1 hora)
      const doBanco = await chamar(FOTO, "GET", { id: obra, fotoId: foto });
      expect([doBanco.status, doBanco.cache]).toEqual([200, "private, max-age=86400"]);
      // A foto nova, no armazenamento: a miniatura pronta, sem ler a inteira
      const { armazenamentoEmMemoria } = await import("@/lib/arquivos/memoria");
      const { definirArmazenamento } = await import("@/lib/arquivos/armazenamento");
      const { guardarFotoAtendimento } = await import("@/lib/arquivos/foto-atendimento");
      const memoria = armazenamentoEmMemoria();
      definirArmazenamento(memoria);
      try {
        const jpeg = new Uint8Array(await sharp({ create: { width: 1200, height: 900, channels: 3, background: { r: 30, g: 120, b: 200 } } }).jpeg().toBuffer());
        const g = await guardarFotoAtendimento("e1", jpeg);
        expect(g?.campos.chaveMiniatura).toBeTruthy();
        const nova = await prisma.fotoAtendimento.create({ data: { empresaId: "e1", atividadeId: a1, equipamentoId: "eq1", ...g!.campos, criadoEm: br("2027-01-05", "10:45") } });
        const pronta = memoria.arquivos.get(g!.campos.chaveMiniatura!)!.bytes;
        const inteira = memoria.arquivos.get(g!.campos.chaveArquivo!)!.bytes;
        const mini = await chamar(FOTO, "GET", { id: obra, fotoId: nova.id }, undefined, "tam=mini");
        expect([mini.status, mini.tipo, mini.cache]).toEqual([200, "image/jpeg", "private, max-age=2592000, immutable"]);
        expect(Buffer.from(mini.bytes!).equals(Buffer.from(pronta))).toBe(true);
        expect(mini.bytes!.length).toBeLessThan(inteira.length);
        const cheia = await chamar(FOTO, "GET", { id: obra, fotoId: nova.id });
        expect(Buffer.from(cheia.bytes!).equals(Buffer.from(inteira))).toBe(true);
        // A miniatura também não abre por outra obra
        const outra = (await chamar("projetos", "POST", {}, { titulo: "Outra obra (fictícia)", clienteId: "c1" })).json.id;
        expect((await chamar(FOTO, "GET", { id: outra, fotoId: nova.id }, undefined, "tam=mini")).status).toBe(404);
      } finally {
        definirArmazenamento(undefined);
      }
    });

    it("o período: o padrão são os últimos 30 dias; o inválido é recusado no campo", async () => {
      await cenario();
      // Os dados são de janeiro: em 15/02/2027, já fora dos últimos 30 dias
      vi.useFakeTimers({ toFake: ["Date"], now: br("2027-02-15", "12:00") });
      expect((await chamar(DIARIO, "GET", { id: obra })).json.dias).toEqual([]);
      vi.useRealTimers();
      const r = await chamar(DIARIO, "GET", { id: obra }, undefined, "de=2027-01-10&ate=2027-01-01");
      expect([r.status, r.json.campos]).toEqual([400, { ate: "Período inválido. Confira a data." }]);
    });

    it("a anotação do dia: grava com a trilha, edita só o que mudou, vazia apaga; dia futuro e sem Editar recusados", async () => {
      await cenario();
      // O relógio em 15/02/2027 (os dados são de janeiro)
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(br("2027-02-15", "12:00"));
      const put = (corpo: unknown) => chamar(DIARIO, "PUT", { id: obra }, corpo);
      expect((await put({ dia: "2027-01-05", clima: "CHUVOSO", visitaCliente: "Síndico vistoriou os suportes", observacao: "" })).json).toEqual({ mudou: true });
      expect((await put({ dia: "2027-01-05", clima: "CHUVOSO", visitaCliente: "Síndico vistoriou os suportes", observacao: null })).json).toEqual({ mudou: false });
      expect((await put({ dia: "2027-01-05", clima: "NUBLADO", visitaCliente: "Síndico vistoriou os suportes" })).json).toEqual({ mudou: true });
      // Um dia sem atividade, só com a anotação
      await put({ dia: "2027-01-08", observacao: "Concretagem da laje: acesso fechado." });
      const dias = (await chamar(DIARIO, "GET", { id: obra }, undefined, "de=2027-01-01&ate=2027-01-31")).json.dias;
      expect(dias.map((d: any) => [d.dia, d.nota?.clima ?? null, d.nota?.observacao ?? null, d.itens.length])).toEqual([
        ["2027-01-08", null, "Concretagem da laje: acesso fechado.", 0], ["2027-01-05", "NUBLADO", null, 1], ["2027-01-04", null, null, 1], ["2027-01-02", null, null, 1],
      ]);
      expect(dias[1].nota).toMatchObject({ visitaCliente: "Síndico vistoriou os suportes", atualizadoPorNome: "Gabriela (fictícia)" });
      const trilha = await prisma.projetoHistorico.findMany({ where: { projetoId: obra, acao: "DIARIO" }, orderBy: { criadoEm: "asc" }, select: { detalhes: true } });
      expect(trilha.map((t: any) => t.detalhes)).toEqual([
        "Diário de 05/01/2027: Clima: — → Chuvoso; Visita do cliente: Síndico vistoriou os suportes",
        "Diário de 05/01/2027: Clima: Chuvoso → Nublado",
        "Diário de 08/01/2027: Observação: Concretagem da laje: acesso fechado.",
      ]);
      // Tudo vazio apaga a anotação (com trilha)
      await put({ dia: "2027-01-08" });
      expect(await prisma.projetoDiarioNota.count({ where: { projetoId: obra } })).toBe(1);
      // O dia que não chegou, no campo; clima inválido, no campo; sem Editar, 403; a outra empresa, 404
      const futuro = await put({ dia: "2099-01-01", clima: "NUBLADO" });
      expect([futuro.status, futuro.json.campos]).toEqual([400, { dia: "Não é possível anotar um dia que ainda não chegou." }]);
      expect((await put({ dia: "2027-01-05", clima: "GRANIZO" })).json.campos).toEqual({ clima: "Clima inválido. Escolha outro." });
      como(montarPermissoes({ projetos: ["visualizar"] }));
      expect((await put({ dia: "2027-01-06", clima: "NUBLADO" })).status).toBe(403);
      como(permissoesTotais(), "e2");
      expect((await put({ dia: "2027-01-06", clima: "NUBLADO" })).status).toBe(404);
      expect(await prisma.projetoDiarioNota.count()).toBe(1);
      vi.useRealTimers();
    });
  });

  describe("o relatório geral", () => {
    async function relatorioOs(osId: string, token: string) {
      await prisma.relatorioOs.create({ data: { empresaId: "e1", ordemServicoId: osId, numero: `REL-${token.slice(0, 4)}`, mesReferencia: 1, anoReferencia: 2027, tokenPublico: token } });
    }

    it("enviar cria o link (registrado na trilha); pelo token: a obra, as etapas e TODAS as OS, a concluída com o link do relatório dela; nunca custo", async () => {
      await relatorioOs(os1, "tokenrelatorioos901aaaaa");
      await prisma.projetoItem.create({ data: { empresaId: "e1", projetoId: obra, capituloId: (await prisma.projetoCapitulo.create({ data: { empresaId: "e1", projetoId: obra, planilha: "CUSTO", ordem: 1, nome: "Material", grupo: "MATERIAL" } })).id,
        planilha: "CUSTO", ordem: 1, descricao: "Suporte (custo fictício)", unidade: "un", quantidade: 40, valorUnitario: 77.77 } });
      const r = await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK" });
      expect(r.status).toBe(200);
      const token = (await prisma.projeto.findUnique({ where: { id: obra } })).relatorioToken as string;
      expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);
      expect(r.json.publicUrl).toBe(`http://localhost/obra/relatorio/${token}`);
      expect((await prisma.projetoHistorico.findFirst({ where: { projetoId: obra, acao: "RELATORIO" } })).detalhes).toBe("Enviou o relatório da obra pelo link copiado (desde o início da obra).");
      const { carregarRelatorio } = await import("@/lib/projetos/relatorio-server");
      const rel = (await carregarRelatorio({ token }, "https://app.exemplo", { de: null, ate: null }, br("2027-02-01", "12:00")))!;
      expect(rel.obra).toMatchObject({ numero: expect.stringMatching(/^OBR-/), cliente: "Condomínio Aurora (fictício)", local: "Torre A" });
      // 12 + 8 = 20 de 40 suportes = 50%
      expect(rel.resumo).toMatchObject({ avanco: 50, os: { total: 3, concluidas: 2 } });
      expect(rel.etapas).toEqual([{ nome: "Suportes", dataInicio: "2027-01-04", dataFim: "2027-01-29", avanco: 50, situacao: "ATRASADA", situacaoRotulo: "Atrasada" }]);
      expect(rel.os.map((o) => [o.numero, o.situacao, o.href])).toEqual([
        ["OS-901", "Concluída", "https://app.exemplo/relatorio/os/tokenrelatorioos901aaaaa"], ["OS-903", "Concluída", null], ["OS-902", "Agendada", null],
      ]);
      expect(rel.financeiro).toBeNull();
      expect(JSON.stringify(rel)).not.toMatch(/77[.,]77|custo|margem|lucro/i);
      // O segundo envio usa o mesmo link
      await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK" });
      expect((await prisma.projeto.findUnique({ where: { id: obra } })).relatorioToken).toBe(token);
    });

    it("o período filtra as OS (e vai no link); WhatsApp e e-mail registram o destino", async () => {
      const w = await chamar(ENVIAR, "POST", { id: obra }, { canal: "WHATSAPP", de: "2027-01-01", ate: "2027-01-31" });
      const token = (await prisma.projeto.findUnique({ where: { id: obra } })).relatorioToken;
      expect(w.json.publicUrl).toBe(`http://localhost/obra/relatorio/${token}?de=2027-01-01&ate=2027-01-31`);
      expect(w.json.whatsappUrl).toMatch(/^https:\/\/wa\.me\/5562999990000\?text=/);
      const e = await chamar(ENVIAR, "POST", { id: obra }, { canal: "EMAIL" });
      expect(e.json.mailtoUrl).toMatch(/^mailto:sindico%40aurora\.exemplo\?subject=/);
      expect((await prisma.projetoHistorico.findMany({ where: { projetoId: obra, acao: "RELATORIO" }, orderBy: { criadoEm: "asc" } })).map((h: any) => h.detalhes)).toEqual([
        "Enviou o relatório da obra por WhatsApp para 62999990000 (01/01/2027 a 31/01/2027).",
        "Enviou o relatório da obra por e-mail para sindico@aurora.exemplo (desde o início da obra).",
      ]);
      const { carregarRelatorio } = await import("@/lib/projetos/relatorio-server");
      const rel = (await carregarRelatorio({ token }, null, { de: "2027-01-01", ate: "2027-01-31" }))!;
      expect(rel.os.map((o) => o.numero)).toEqual(["OS-901"]);
      expect(rel.periodoTexto).toBe("01/01/2027 a 31/01/2027");
      // Fim antes do início: no campo
      expect((await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK", de: "2027-02-01", ate: "2027-01-01" })).json.campos).toEqual({ ate: "O fim do período precisa ser depois do início." });
    });

    it("as medições e o recebido só com a opção ligada (com trilha); o rascunho e a cancelada não aparecem", async () => {
      await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK" });
      const token = (await prisma.projeto.findUnique({ where: { id: obra } })).relatorioToken;
      const med = (numero: number, situacao: string, bruto: number, liquido: number) => prisma.projetoMedicao.create({ data: {
        empresaId: "e1", projetoId: obra, numero, situacao, base: "ETAPAS", periodoInicio: new Date("2027-01-01"), periodoFim: new Date("2027-01-31"), valorBruto: bruto, valorLiquido: liquido, tokenPublico: `tokenmedicao${numero}aaaaaaaaaaaa` } });
      await med(1, "FATURADA", 10000, 9500); await med(2, "RASCUNHO", 5000, 5000); await med(3, "CANCELADA", 7000, 7000);
      const conta = await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "c1", numero: "CR-1", descricao: "Medição 1 (fictícia)", valor: 9500, projetoId: obra } });
      await prisma.contaReceberRecebimento.createMany({ data: [
        { empresaId: "e1", contaReceberId: conta.id, valor: 4000, data: new Date("2027-02-05") },
        { empresaId: "e1", contaReceberId: conta.id, valor: 1000, data: new Date("2027-02-06"), estornadoEm: new Date("2027-02-07") },
      ] });
      const { carregarRelatorio } = await import("@/lib/projetos/relatorio-server");
      expect((await carregarRelatorio({ token }, null))!.financeiro).toBeNull();
      expect((await chamar(RELATORIO, "PUT", { id: obra }, { financeiro: true })).json).toEqual({ financeiro: true, temLink: true });
      const f = (await carregarRelatorio({ token }, "https://app.exemplo"))!.financeiro!;
      // Medido: só a faturada (10.000,00); recebido: 4.000,00 (o estornado não conta)
      expect(f).toEqual({
        medicoes: [{ titulo: "Medição 1", periodo: "01/01/2027 a 31/01/2027", valor: 9500, situacao: "Faturada", href: "https://app.exemplo/obra/medicao/tokenmedicao1aaaaaaaaaaaa" }],
        medido: 10000, recebido: 4000,
      });
      expect((await prisma.projetoHistorico.findFirst({ where: { projetoId: obra, acao: "RELATORIO", detalhes: { contains: "passou a mostrar" } } }))).toBeTruthy();
    });

    it("gerar novo link: o anterior deixa de abrir (com trilha); a obra inativa não abre; o token errado não abre", async () => {
      await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK" });
      const antigo = (await prisma.projeto.findUnique({ where: { id: obra } })).relatorioToken;
      await chamar(RELATORIO, "PUT", { id: obra }, { novoLink: true });
      const novo = (await prisma.projeto.findUnique({ where: { id: obra } })).relatorioToken;
      expect(novo).not.toBe(antigo);
      const { carregarRelatorio } = await import("@/lib/projetos/relatorio-server");
      expect(await carregarRelatorio({ token: antigo }, null)).toBeNull();
      expect(await carregarRelatorio({ token: novo }, null)).not.toBeNull();
      expect(await carregarRelatorio({ token: "curto" }, null)).toBeNull();
      expect((await prisma.projetoHistorico.findFirst({ where: { projetoId: obra, acao: "RELATORIO", detalhes: { startsWith: "Gerou novo link" } } }))).toBeTruthy();
      await prisma.projeto.update({ where: { id: obra }, data: { ativo: false } });
      expect(await carregarRelatorio({ token: novo }, null)).toBeNull();
      expect((await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK" })).status).toBe(400);
    });

    it("o PDF: pelo escritório e pelo link público, sem custo; sem Editar não envia; outra empresa não vê", async () => {
      await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK" });
      const token = (await prisma.projeto.findUnique({ where: { id: obra } })).relatorioToken;
      const pdf = await chamar(PDF, "GET", { id: obra });
      expect(pdf.tipo).toBe("application/pdf");
      expect(Buffer.from(pdf.bytes!.slice(0, 5)).toString()).toBe("%PDF-");
      const publico = await import("@/app/(publico)/obra/relatorio/[token]/pdf/route");
      const res = await publico.GET(new NextRequest("http://localhost/obra/relatorio/x/pdf?de=2027-01-01"), { params: Promise.resolve({ token }) });
      expect([res.status, res.headers.get("content-type")]).toEqual([200, "application/pdf"]);
      const nao = await publico.GET(new NextRequest("http://localhost/obra/relatorio/x/pdf"), { params: Promise.resolve({ token: "tokeninexistenteaaaaaaaaaa" }) });
      expect(nao.status).toBe(404);
      como(montarPermissoes({ projetos: ["visualizar"] }));
      expect((await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK" })).status).toBe(403);
      expect((await chamar(RELATORIO, "PUT", { id: obra }, { financeiro: true })).status).toBe(403);
      expect((await chamar(PDF, "GET", { id: obra })).status).toBe(200);
      como(permissoesTotais(), "e2");
      expect((await chamar(PDF, "GET", { id: obra })).status).toBe(404);
      expect((await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK" })).status).toBe(404);
    });
  });
});
