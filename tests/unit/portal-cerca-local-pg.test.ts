/**
 * ACESSOS POR LOCAL (#607, PC2-17): a CERCA, num PostgreSQL real (schema descartável). O Colégio tem a Unidade Norte e a
 * Unidade Sul, com de tudo nas duas: chamados com foto, serviço por confirmar, equipamentos, plano de PMOC, laudo,
 * contratos, obra, orçamento, relatório e fatura. O Rui é Usuário de local da Sul, com TODAS as permissões marcadas na
 * ficha. Com os ids da Norte, cada tela, API e arquivo do portal responde como se não existissem; as listas só trazem a
 * Sul; o que é do cliente inteiro (fatura, boleto, pedido de compra) não abre. O Carlos (Administrador) e a Paula (sem
 * papel, como todos os contatos de hoje) continuam vendo as duas unidades.
 *
 * A sessão é montada pelo caminho real (`conferirTokenPortal`, que relê o papel, os locais e as permissões do banco).
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/portal-cerca-local-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_portal_cerca_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("@/lib/portal-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/portal-server")>()),
  requirePortalSession: vi.fn(async () => sessao.portal),
}));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`NEXT_REDIRECT ${u}`); },
  useRouter: () => ({ replace: () => {}, push: () => {}, refresh: () => {} }),
  usePathname: () => "/portal",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/headers", async (orig) => ({ ...(await orig<object>()), headers: async () => new Headers({ host: "localhost" }) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (fn: () => void) => { void fn; } }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<object>()), agendarPush: () => {} }));

vi.setConfig({ testTimeout: 60_000 });

const TODAS = { verOS: true, abrirChamados: true, verDocumentos: true, verEquipamentos: true, verFinanceiro: true, verBoletos: true, aprovarMedicoes: true, verValores: true, enviarPedidoCompra: true };
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PDF = "data:application/pdf;base64,JVBERi0xLjQK";
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

describe.skipIf(!URL_PG)("cerca do local: o Usuário de local não vê nada de outro local (PostgreSQL real)", () => {
  let prisma: any;

  /** Entra como o contato: a sessão sai do banco pelo mesmo caminho do portal (papel, locais e permissões relidos) */
  async function entrar(id: string) {
    const { conferirTokenPortal } = await import("@/lib/sessao-portal");
    const t: any = await conferirTokenPortal({ id } as any, false);
    expect(t, `sessão de ${id}`).toBeTruthy();
    sessao.portal = { user: {
      id, empresaId: "e1", clienteId: "c1", clienteNome: "Colégio", email: null, name: "Contato",
      permissoes: t.permissoes, trocarSenha: false, papel: t.papel ?? null, locais: t.locais ?? [], localPadrao: t.localPadrao ?? null,
    } };
    return sessao.portal.user;
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.create({ data: { id: "e1", nome: "Polar Clima (fictícia)", cnpj: "12.345.678/0001-90", email: "e@x.test" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Marina", email: "m@x.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Colégio Horizonte (fictício)", cpfCnpj: "11222333000181", portalAtivo: true } });
    await prisma.unidade.createMany({ data: [
      { id: "uN", empresaId: "e1", clienteId: "c1", nome: "Unidade Norte" },
      { id: "uS", empresaId: "e1", clienteId: "c1", nome: "Unidade Sul" },
    ] });
    await prisma.contatoCliente.createMany({ data: [
      { id: "ctRui", empresaId: "e1", clienteId: "c1", nome: "Rui", email: "rui@x.test", senha: "$2a$04$hash", permissoes: TODAS, papelPortal: "LOCAL" },
      { id: "ctCarlos", empresaId: "e1", clienteId: "c1", nome: "Carlos", email: "carlos@x.test", senha: "$2a$04$hash", permissoes: TODAS, papelPortal: "ADMINISTRADOR" },
      { id: "ctPaula", empresaId: "e1", clienteId: "c1", nome: "Paula", email: "paula@x.test", senha: "$2a$04$hash", permissoes: TODAS },
    ] });
    await prisma.contatoClienteLocal.create({ data: { empresaId: "e1", contatoId: "ctRui", unidadeId: "uS", padrao: true } });

    // De tudo, nas duas unidades (Norte com "NORTE" no texto, Sul com "SUL")
    for (const [u, L] of [["uN", "N"], ["uS", "S"]] as const) {
      const nome = L === "N" ? "NORTE" : "SUL";
      await prisma.ordemServico.create({ data: {
        id: `os${L}`, numero: `OS-1${L === "N" ? 1 : 2}`, empresaId: "e1", clienteId: "c1", criadoPorId: "u1", unidadeId: u, prioridade: "NORMAL",
        origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO", contatoOrigemId: "ctCarlos", descricao: `Chamado da ${nome} pingando`,
      } });
      await prisma.osAnexo.create({ data: { id: `foto${L}`, ordemServicoId: `os${L}`, nome: "f.png", tipo: "image/png", tamanho: 70, conteudo: PNG } });
      await prisma.ordemServico.create({ data: {
        id: `feita${L}`, numero: `OS-2${L === "N" ? 1 : 2}`, empresaId: "e1", clienteId: "c1", criadoPorId: "u1", unidadeId: u, prioridade: "NORMAL",
        origem: "PORTAL_CLIENTE", status: "CONCLUIDA", dataConclusao: new Date(), descricao: `Limpeza feita na ${nome}`,
      } });
      await prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId: `feita${L}`, token: `tok-${nome}` } });
      await prisma.relatorioOs.create({ data: { empresaId: "e1", ordemServicoId: `feita${L}`, numero: `REL-${nome}`, mesReferencia: 12, anoReferencia: 2026, tokenPublico: `rel-${nome}` } });
      await prisma.equipamento.create({ data: { id: `eq${L}`, empresaId: "e1", unidadeId: u, tipo: "AR_CONDICIONADO_SPLIT", nome: `Split ${nome}`, marca: "Marca", modelo: "M", fotos: [PNG] } });
      await prisma.pmoc.create({ data: { id: `pmoc${L}`, empresaId: "e1", clienteId: "c1", unidadeId: u, nome: `PMOC ${nome}`, dataInicio: dia("2026-01-01"), dataExpiracao: dia("2030-12-31"), status: "PUBLICADO", artArquivo: PDF, artArquivoNome: "art.pdf" } });
      await prisma.laudoQualidadeAr.create({ data: {
        id: `laudo${L}`, empresaId: "e1", unidadeId: u, dataColeta: dia("2026-11-01"), laboratorio: "Lab", validade: dia("2027-05-01"), resultado: "CONFORME",
        arquivoNome: "laudo.pdf", arquivoTipo: "application/pdf", arquivoTamanho: 10, conteudo: PDF,
      } });
      await prisma.projeto.create({ data: { id: `obra${L}`, empresaId: "e1", numero: `OB-${nome}`, titulo: `Obra da ${nome}`, clienteId: "c1", unidadeId: u, situacao: "EM_EXECUCAO", dataInicio: dia("2026-11-02"), dataFim: dia("2027-02-26") } });
      await prisma.orcamento.create({ data: {
        id: `orc${L}`, empresaId: "e1", codigo: `ORC-${nome}`, nome: `Orçamento da ${nome}`, clienteId: "c1", unidadeId: u, criadoPorId: "u1",
        status: "ENVIADO", tokenPublico: `orc-${nome}`, contatoClienteId: "ctRui",
      } });
    }
    // Contratos: um só da Norte, um das duas, um só da Sul
    await prisma.contrato.createMany({ data: [
      { id: "ctrN", empresaId: "e1", clienteId: "c1", numero: "CT-NORTE", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: dia("2026-01-01") },
      { id: "ctrAmbas", empresaId: "e1", clienteId: "c1", numero: "CT-AMBAS", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: dia("2026-01-01") },
      { id: "ctrS", empresaId: "e1", clienteId: "c1", numero: "CT-SUL", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: dia("2026-01-01") },
    ] });
    await prisma.contratoUnidade.createMany({ data: [
      { contratoId: "ctrN", unidadeId: "uN" }, { contratoId: "ctrAmbas", unidadeId: "uN" }, { contratoId: "ctrAmbas", unidadeId: "uS" }, { contratoId: "ctrS", unidadeId: "uS" },
    ] });
    // Do cliente inteiro: a fatura para aprovar, a conta e o pedido de compra enviado pelo portal
    await prisma.medicao.create({ data: { id: "med1", empresaId: "e1", clienteId: "c1", numero: "MED-1", mes: 11, ano: 2026, status: "AGUARDANDO_APROVACAO", tokenPublico: "med-1", valorLiquido: 900 } });
    await prisma.contaReceber.create({ data: { id: "cr1", empresaId: "e1", clienteId: "c1", numero: "CR-1", descricao: "Fatura", valor: 900, dataVencimento: dia("2027-01-10") } });
    await prisma.pedidoCliente.create({ data: { id: "pc1", empresaId: "e1", clienteId: "c1", origem: "PORTAL", numero: "PC-1", data: dia("2026-12-01"), anexo: PDF, anexoNome: "pc.pdf", anexoTipo: "application/pdf" } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const pagina = async (rota: string, props: any = {}) => {
    const { default: P } = await import(`@/app/(portal)/portal/(protegido)/${rota}/page`);
    return renderToStaticMarkup(await P({ params: Promise.resolve(props.params ?? {}), searchParams: Promise.resolve(props.searchParams ?? {}) }) as any);
  };
  const get = async (mod: any, url: string, params: Record<string, string>) =>
    (await mod.GET(new NextRequest(`http://localhost${url}`), { params: Promise.resolve(params) })).status;
  const post = async (mod: any, url: string, corpo: unknown, params?: Record<string, string>) => (await mod.POST(new NextRequest(`http://localhost${url}`, {
    method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": `10.0.${Math.floor(Math.random() * 200)}.${Math.floor(Math.random() * 200)}` }, body: JSON.stringify(corpo),
  }), params ? { params: Promise.resolve(params) } : undefined));

  it("a sessão do Usuário de local: só a Sul, a Sul como padrão e sem as permissões do cliente inteiro", async () => {
    const rui = await entrar("ctRui");
    expect([rui.papel, rui.locais, rui.localPadrao]).toEqual(["LOCAL", ["uS"], "uS"]);
    expect(Object.keys(rui.permissoes).sort()).toEqual(["abrirChamados", "verDocumentos", "verEquipamentos", "verOS"]);
    const carlos = await entrar("ctCarlos");
    expect(carlos.permissoes).toEqual(TODAS);
    const paula = await entrar("ctPaula");
    expect([paula.papel, paula.permissoes]).toEqual([null, TODAS]);
  });

  it("telas com lista: Início, Chamados, Agenda, Equipamentos, Documentos e Obras só trazem a Sul", async () => {
    await entrar("ctRui");
    for (const rota of ["dashboard", "chamados", "agenda", "equipamentos", "documentos", "obras"]) {
      const html = await pagina(rota);
      expect(html, rota).not.toMatch(/NORTE|Norte/);
    }
    const inicio = await pagina("dashboard");
    expect(inicio).toContain("tok-SUL");
    expect(inicio).not.toContain("MED-1");
    expect(await pagina("chamados")).toContain("Chamado da SUL pingando");
    expect(await pagina("equipamentos")).toContain("Split SUL");
    const docs = await pagina("documentos");
    expect(docs).toContain("CT-SUL");
    // o contrato da rede só aparece no relatório mensal, preso no local dele: nem na lista de contratos, nem inteiro
    expect(docs.match(/CT-AMBAS/g)).toHaveLength(1);
    const daRede = docs.slice(docs.indexOf('data-relatorio-mensal-contrato="ctrAmbas"')).split("</form>")[0];
    expect(daRede).toContain("CT-AMBAS");
    expect(daRede).toMatch(/<input type="hidden"[^>]* name="local" value="uS"/);
    expect(daRede).not.toContain("Todos os locais");
    expect(docs).not.toContain("CT-NORTE");
    expect(docs).toContain("PMOC SUL");
    expect(await pagina("obras")).toContain("Obra da SUL");
  });

  it("aba Orçamentos (PC2-14): o Usuário de local só com a chave ligada, e só a Sul; o Administrador vê as duas", async () => {
    await entrar("ctRui");
    const desligada = await pagina("orcamentos");
    expect(desligada).not.toMatch(/ORC-NORTE|ORC-SUL/);
    await prisma.cliente.update({ where: { id: "c1" }, data: { portalLocalAprovaOrcamento: true } });
    try {
      await entrar("ctRui");
      const ligada = await pagina("orcamentos");
      expect(ligada).toContain("ORC-SUL");
      expect(ligada).not.toMatch(/NORTE|Norte/);
      // A Norte pela URL do filtro não abre nada (o valor fora dos locais dele é ignorado)
      expect(await pagina("orcamentos", { searchParams: { local: "uN" } })).not.toMatch(/NORTE|Norte/);
    } finally {
      await prisma.cliente.update({ where: { id: "c1" }, data: { portalLocalAprovaOrcamento: false } });
    }
    await entrar("ctCarlos");
    const carlos = await pagina("orcamentos");
    expect(carlos).toContain("ORC-SUL");
    expect(carlos).toContain("ORC-NORTE");
  });

  it("Locais (o gestor de rede): o resumo traz só os locais da pessoa, e os números são os das outras telas", async () => {
    const { resumoDosLocais, temResumoDeLocais } = await import("@/lib/portal/locais-server");
    await prisma.pmocOcorrencia.createMany({ data: ["N", "S"].flatMap((l) => ["PARADO", "ATENCAO"].map((tipo) => (
      { id: `oc${l}${tipo}`, empresaId: "e1", clienteId: "c1", unidadeId: `u${l}`, equipamentoId: `eq${l}`, data: new Date(), descricao: "Não liga", gravidade: "ALTA", tipo, etapa: "A_ORCAR", etapaEm: new Date() }
    ))) });
    try {
      // O Usuário de local: só a Sul, sem orçamento (a chave está desligada) e sem nada da Norte na tela
      const rui = await entrar("ctRui");
      const doRui = await resumoDosLocais(rui);
      expect(doRui.map((l) => l.nome)).toEqual(["Unidade Sul"]);
      // Um equipamento com duas ocorrências conta uma vez, como parado
      expect(doRui[0]).toMatchObject({ equipamentos: 1, parados: 1, atencao: 0, chamados: 1, orcamentos: null, laudo: { situacao: "EM_DIA", validade: "2027-05-01" } });
      const html = await pagina("locais");
      expect(html).toContain("Unidade Sul");
      expect(html).not.toMatch(/Norte|NORTE/);
      expect(await temResumoDeLocais(rui)).toBe(false);

      // O Administrador e o contato sem papel: os dois locais, com o orçamento de cada um
      for (const id of ["ctCarlos", "ctPaula"]) {
        const locais = await resumoDosLocais(await entrar(id));
        expect(locais.map((l) => [l.nome, l.parados, l.orcamentos])).toEqual([["Unidade Norte", 1, 1], ["Unidade Sul", 1, 1]]);
      }

      // Quem só cuida do financeiro não recebe nenhum número dos locais
      const carlos = await entrar("ctCarlos");
      const financeiro = { ...carlos, papel: null, permissoes: { verFinanceiro: true, verBoletos: true } };
      for (const l of await resumoDosLocais(financeiro)) expect(l).toMatchObject({ equipamentos: null, parados: null, aAgendar: null, laudo: null, chamados: null, visita: null });
    } finally {
      await prisma.pmocOcorrencia.deleteMany({ where: { id: { startsWith: "oc" } } });
    }
  });

  it("com os ids da Norte, cada detalhe é 404", async () => {
    await entrar("ctRui");
    await expect(pagina("chamados/[id]", { params: { id: "osN" } })).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(pagina("equipamentos/[id]", { params: { id: "eqN" } })).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(pagina("obras/[id]", { params: { id: "obraN" } })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await pagina("chamados/[id]", { params: { id: "osS" } })).toContain("Chamado da SUL pingando");
  });

  it("com os ids da Norte, cada API e arquivo responde 404 (e o da Sul abre)", async () => {
    await entrar("ctRui");
    const fotoChamado = await import("@/app/api/portal/chamados/[id]/fotos/[anexoId]/route");
    expect(await get(fotoChamado, "/x", { id: "osN", anexoId: "fotoN" })).toBe(404);
    expect(await get(fotoChamado, "/x", { id: "osS", anexoId: "fotoS" })).toBe(200);
    const fotoEq = await import("@/app/api/portal/equipamentos/[id]/foto/route");
    expect(await get(fotoEq, "/x?i=0", { id: "eqN" })).toBe(404);
    expect(await get(fotoEq, "/x?i=0", { id: "eqS" })).toBe(200);
    const docPmoc = await import("@/app/api/portal/pmocs/[id]/documento/route");
    expect(await get(docPmoc, "/x", { id: "pmocN" })).toBe(404);
    const artPmoc = await import("@/app/api/portal/pmocs/[id]/art/route");
    expect(await get(artPmoc, "/x", { id: "pmocN" })).toBe(404);
    expect(await get(artPmoc, "/x", { id: "pmocS" })).toBe(200);
    const laudo = await import("@/app/api/portal/laudos/[id]/arquivo/route");
    expect(await get(laudo, "/x", { id: "laudoN" })).toBe(404);
    expect(await get(laudo, "/x", { id: "laudoS" })).toBe(200);
    const mensal = await import("@/app/api/portal/contratos/[id]/relatorio-mensal/route");
    expect(await get(mensal, "/x?mes=2026-11", { id: "ctrN" })).toBe(404);
    expect(await get(mensal, "/x?mes=2026-11", { id: "ctrAmbas" })).toBe(404);
    expect(await get(mensal, "/x?mes=2026-11", { id: "ctrS" })).not.toBe(404);
    // o gerente da loja, no contrato da rede: só o relatório do local dele; o da outra loja, o inteiro e o que não existe, 404
    expect(await get(mensal, "/x?mes=2026-11&local=uS", { id: "ctrAmbas" })).toBe(200);
    for (const l of ["&local=uN", "&local=", "&local=uX", "&local=uN&local=uS"]) expect(await get(mensal, `/x?mes=2026-11${l}`, { id: "ctrAmbas" }), l).toBe(404);
    expect(await get(mensal, "/x?mes=2026-11&local=uN", { id: "ctrN" })).toBe(404);
    expect(await get(mensal, "/x?mes=2026-11&local=uS", { id: "ctrN" })).toBe(404);
    expect(await get(mensal, "/x?mes=2026-11&local=uN", { id: "ctrS" })).toBe(404);
    const obraRel = await import("@/app/api/portal/obras/[id]/relatorio/route");
    expect(await get(obraRel, "/x", { id: "obraN" })).toBe(404);
    const comentar = await import("@/app/api/portal/chamados/[id]/comentarios/route");
    expect((await post(comentar, "/x", { texto: "Alguma novidade?" }, { id: "osN" })).status).toBe(404);
  });

  it("o que é do cliente inteiro não abre: fatura, boleto e pedido de compra", async () => {
    await entrar("ctRui");
    expect(await pagina("financeiro")).toContain("Sem permissão para ver esta seção.");
    const boleto = await import("@/app/api/portal/boletos/[id]/pdf/route");
    expect(await get(boleto, "/x", { id: "cr1" })).toBe(403);
    const anexo = await import("@/app/api/portal/pedidos-compra/[id]/anexo/route");
    expect(await get(anexo, "/x", { id: "pc1" })).toBe(404);
    // os mesmos registros abrem para o Administrador (a recusa acima é do papel, não de dado faltando)
    await entrar("ctCarlos");
    expect(await pagina("financeiro")).not.toContain("Sem permissão para ver esta seção.");
    expect(await get(anexo, "/x", { id: "pc1" })).toBe(200);
  });

  it("abrir chamado: na Norte é recusado; sem local, entra na Sul (o padrão)", async () => {
    await entrar("ctRui");
    const chamados = await import("@/app/api/portal/chamados/route");
    const naNorte = await post(chamados, "/api/portal/chamados", { unidadeId: "uN", descricao: "Ar da sala não liga", urgencia: "NORMAL" });
    expect(naNorte.status).toBe(400);
    const comEquipNorte = await post(chamados, "/api/portal/chamados", { equipamentoId: "eqN", descricao: "Ar da sala não liga", urgencia: "NORMAL" });
    expect(comEquipNorte.status).toBe(400);
    const semLocal = await post(chamados, "/api/portal/chamados", { descricao: "Ar da sala dos professores não liga", urgencia: "NORMAL" });
    expect(semLocal.status).toBeLessThan(300);
    const criada = await prisma.ordemServico.findFirst({ where: { descricao: { contains: "sala dos professores" } }, select: { unidadeId: true, contatoOrigemId: true } });
    expect(criada).toEqual({ unidadeId: "uS", contatoOrigemId: "ctRui" });
  });

  it("caçada P4-4: chamado não abre em local inativo, nem pelo equipamento dele", async () => {
    await entrar("ctCarlos");
    const chamados = await import("@/app/api/portal/chamados/route");
    await prisma.unidade.update({ where: { id: "uN" }, data: { ativo: false } });
    try {
      const noLocal = await post(chamados, "/api/portal/chamados", { unidadeId: "uN", descricao: "Ar do local fechado", urgencia: "NORMAL" });
      expect(noLocal.status).toBe(400);
      const peloEquip = await post(chamados, "/api/portal/chamados", { equipamentoId: "eqN", descricao: "Ar do local fechado", urgencia: "NORMAL" });
      expect(peloEquip.status).toBe(400);
      expect(await prisma.ordemServico.count({ where: { descricao: { contains: "local fechado" } } })).toBe(0);
    } finally { await prisma.unidade.update({ where: { id: "uN" }, data: { ativo: true } }); }
  });

  it("o Administrador e o contato sem papel (todos os de hoje) seguem vendo as duas unidades", async () => {
    for (const id of ["ctCarlos", "ctPaula"]) {
      await entrar(id);
      const chamados = await pagina("chamados");
      expect(chamados, id).toContain("Chamado da NORTE pingando");
      expect(chamados, id).toContain("Chamado da SUL pingando");
      expect(await pagina("chamados/[id]", { params: { id: "osN" } }), id).toContain("Chamado da NORTE pingando");
      const docs = await pagina("documentos");
      expect(docs, id).toContain("CT-AMBAS");
      expect(docs, id).toContain("PMOC NORTE");
    }
  });

  it("trocou o local na ficha: a próxima leitura já vale (a sessão relê o banco)", async () => {
    await prisma.contatoClienteLocal.updateMany({ where: { contatoId: "ctRui" }, data: { unidadeId: "uN" } });
    await entrar("ctRui");
    const chamados = await pagina("chamados");
    expect(chamados).toContain("Chamado da NORTE pingando");
    expect(chamados).not.toContain("Chamado da SUL pingando");
    await prisma.contatoClienteLocal.updateMany({ where: { contatoId: "ctRui" }, data: { unidadeId: "uS" } });
  });
});
