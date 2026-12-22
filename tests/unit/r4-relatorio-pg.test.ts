/**
 * R4 (teste de campo 05/12): o conteúdo do relatório da atividade com as rotas reais, Prisma real e PostgreSQL real
 * (dados fictícios):
 *  - a página do link: título pelo tipo (vistoria), CNPJ, a localização com o endereço dela, horas reais (chegada do
 *    app, início, fim, duração), resumo (contagem sem zeros, escopo "N de M", tabela), QR do equipamento, código de
 *    verificação e a entrada do portal (só com o portal do cliente ligado);
 *  - o PDF: o mesmo conteúdo, sem "Agendada para"/"Duração prevista", com o código e o endereço do original;
 *  - o editor da OS (GET/PUT relatorio-conteudo): RBAC por perfil (ver / editar OS), a atividade de outra empresa dá a
 *    mesma 404 da inexistente, equipamento fora da atividade é recusado, nada de outra atividade muda;
 *  - Impressão da OS: o modelo por tipo de OS e o padrão da higienização; tipo de outra empresa recusa tudo.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/r4-relatorio-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesVazias, type Permissoes } from "@/lib/permissoes";
import { textoDoPdf } from "./pmoc-pdf-util";
import { comoDataUrl, fotoFicticia, imagensDoPdf } from "./r1-pdf-util";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_r4_relatorio_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 120_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
// Relatório único (c): o link da atividade leva ao relatório da OS (tests/unit/relatorio-links-antigos-pg). Aqui se
// confere o documento da atividade, que continua sendo o do PDF até o passo (e) e a página quando não há para onde ir
vi.mock("@/lib/relatorio-os/destino-unico-server", async (orig) => ({ ...(await orig<object>()), destinoDoLinkDaAtividade: async () => null }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

function logar(empresaId: string, permissoes: Permissoes | "ADMIN" = "ADMIN") {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "Ana", email: "a@x.com", empresaId, role: permissoes === "ADMIN" ? "ADMIN" : "OPERADOR", permissoes: permissoes === "ADMIN" ? permissoesVazias() : permissoes } };
}
const com = (modulo: string, ...acoes: string[]) => { const p = permissoesVazias(); (p as any)[modulo] = Object.fromEntries(acoes.map((a) => [a, true])); return p; };

describe.skipIf(!URL_PG)("R4: conteúdo do relatório da atividade (PostgreSQL real)", () => {
  let prisma: any;
  const tk: Record<string, string> = {};

  async function pagina(id: string) {
    const { default: Pagina } = await import("@/app/(publico)/relatorio/atividade/[id]/page");
    return renderToStaticMarkup(await Pagina({ params: Promise.resolve({ id }), searchParams: Promise.resolve({ t: tk[id] }) }));
  }
  async function pdf(id: string) {
    const { GET } = await import("@/app/(publico)/relatorio/atividade/[id]/pdf/route");
    const r = await GET(new NextRequest(`http://frivo.test/relatorio/atividade/${id}/pdf?t=${tk[id]}`), { params: Promise.resolve({ id }) });
    return textoDoPdf(new Uint8Array(await r.arrayBuffer()));
  }
  async function conteudo(metodo: "GET" | "PUT", osId: string, atividadeId: string, corpo?: unknown) {
    const mod = await import("@/app/api/ordens/[id]/atividades/[atividadeId]/relatorio-conteudo/route");
    const req = new NextRequest(`http://frivo.test/api/ordens/${osId}/atividades/${atividadeId}/relatorio-conteudo`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    const r: Response = await mod[metodo](req, { params: Promise.resolve({ id: osId, atividadeId }) });
    return { status: r.status, json: await r.json().catch(() => null) };
  }
  async function impressao(corpo: Record<string, unknown>) {
    const { PUT } = await import("@/app/api/configuracoes/impressao-os/route");
    const { CONFIG_RELATORIO_PADRAO } = await import("@/lib/relatorio-os/config");
    const r = await PUT(new NextRequest("http://frivo.test/api/configuracoes/impressao-os", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...CONFIG_RELATORIO_PADRAO, ...corpo }) }));
    return { status: r.status, json: await r.json().catch(() => null) };
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    for (const [e, cnpj] of [["e1", "11.111.111/0001-11"], ["e2", "22.222.222/0001-22"]]) {
      await prisma.empresa.create({ data: { id: e, nome: e === "e1" ? "Polar Clima" : "Gelo Norte", cnpj, email: `${e}@x.com` } });
      await prisma.configuracao.create({ data: { empresaId: e } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.com`, senha: "x" } });
      await prisma.tecnico.create({ data: { id: `t-${e}`, empresaId: e, nome: "Rafael Moura", cpf: e, telefone: "1", email: `rafael@${e}.com` } });
    }
    await prisma.tipoOs.createMany({ data: [
      { id: "tv", empresaId: "e1", nome: "Vistoria técnica", modeloRelatorio: "VISTORIA" },
      { id: "th", empresaId: "e1", nome: "Higienização" },
      { id: "tB", empresaId: "e2", nome: "Vistoria da outra" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Condomínio Exemplo", cpfCnpj: "33.333.333/0001-33", endereco: "Rua do Cliente, 1", cidade: "Recife", estado: "PE", portalAtivo: true } });
    await prisma.cliente.create({ data: { id: "c2", empresaId: "e2", nome: "Hospital Sul", cpfCnpj: "123.456.789-09", tipoPessoa: "FISICA" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Bloco Sul", logradouro: "Av. da Localização", numero: "200", bairro: "Boa Vista", cidade: "Recife", estado: "PE" } });
    await prisma.unidade.create({ data: { id: "un2", empresaId: "e2", clienteId: "c2", nome: "Sede" } });
    const eq = (id: string, e: string, nome: string, marca = "AGRATTO") => ({ id, empresaId: e, unidadeId: e === "e1" ? "un1" : "un2", tipo: "AR_CONDICIONADO_SPLIT", marca, modelo: "X", nome, localizacao: `Sala ${id}` });
    await prisma.equipamento.createMany({ data: [eq("q1", "e1", "Split recepção"), eq("q2", "e1", "Split auditório"), eq("q3", "e1", "Split copa"), eq("qB", "e2", "Split da outra")] });
    // R4: a foto do cadastro (a capa) do q2, do q3 e do da outra empresa; o q1 fica sem foto (vai o ícone)
    const capa = comoDataUrl(await fotoFicticia(800, 600, 1));
    await prisma.equipamento.updateMany({ where: { id: { in: ["q2", "q3", "qB"] } }, data: { fotos: [capa] } });
    await prisma.qrcode.create({ data: { id: "qr1", empresaId: "e1", codigo: "QR-7781", equipamentoId: "q1" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-4471", clienteId: "c1", unidadeId: "un1", criadoPorId: "u-e1", descricao: "Vistoria", status: "CONCLUIDA" } });
    await prisma.ordemServico.create({ data: { id: "os2", empresaId: "e2", numero: "OS-1", clienteId: "c2", criadoPorId: "u-e2", descricao: "Vistoria", status: "CONCLUIDA" } });
    const ativ = (id: string, os: string, e: string, x: object) => prisma.atividadeOs.create({ data: { id, ordemServicoId: os, empresaId: e, titulo: "Vistoria ala sul", tecnicoId: `t-${e}`, status: "CONCLUIDA", ...x } });
    for (const a of [
      await ativ("a1", "os1", "e1", {
        tipoOsId: "tv", dataAgendada: new Date("2026-12-05T11:00:00Z"), duracaoMin: 480,
        iniciadaEm: new Date("2026-12-05T12:10:00Z"), concluidaEm: new Date("2026-12-05T14:40:00Z"),
        observacao: "Dois equipamentos com problema.", resumo: "2 equipamentos, 0 fotos",
        acompanhanteNome: "Marta Nunes", acompanhanteFuncao: "Zeladora", relatorioConclusao: "A ala sul precisa de reparo.", relatorioProximoPasso: "Orçamento até 20/12.",
      }),
      await ativ("a2", "os1", "e1", { tipoOsId: "th" }),
      await ativ("b1", "os2", "e2", { tipoOsId: "tB" }),
    ]) tk[a.id] = a.tokenRelatorio;
    await prisma.atividadeAviso.create({ data: { empresaId: "e1", atividadeId: "a1", evento: "CHEGOU", dia: new Date("2026-12-05"), registradoEm: new Date("2026-12-05T12:02:00Z"), usuarioId: "u-e1" } });
    await prisma.atividadeEquipamento.createMany({ data: [
      { atividadeId: "a1", equipamentoId: "q1", feito: true, situacao: "FUNCIONANDO" },
      { atividadeId: "a1", equipamentoId: "q2", feito: true, situacao: "PARADO", necessidade: "Troca do compressor" },
      { atividadeId: "a2", equipamentoId: "q3", feito: true },
      { atividadeId: "b1", equipamentoId: "qB", feito: true },
    ] });
    await Promise.all([
      import("@/app/(publico)/relatorio/atividade/[id]/page"), import("@/app/(publico)/relatorio/atividade/[id]/pdf/route"),
      import("@/app/api/ordens/[id]/atividades/[atividadeId]/relatorio-conteudo/route"), import("@/app/api/configuracoes/impressao-os/route"),
    ]);
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a página do link: título pelo tipo, CNPJ, localização, horas reais, resumo, QR, verificação e portal", async () => {
    const html = (await pagina("a1")).replace(/<!-- -->/g, "");
    expect(html).toContain("RELATÓRIO DE VISTORIA");
    expect(html).toContain("CNPJ");
    expect(html).toMatch(/data-localizacao[\s\S]*Av\. da Localização/);
    expect(html).toMatch(/data-hora="Chegada"[^]*?09:02/);
    expect(html).toMatch(/data-hora="Início"[^]*?09:10/);
    expect(html).toMatch(/data-hora="Fim"[^]*?11:40/);
    expect(html).toMatch(/data-hora="Tempo em serviço"[^]*?2 h 30 min/);
    expect(html).not.toContain('data-hora="Duração"');
    expect(html).toContain("2 equipamentos vistoriados · 1 parado");
    expect(html).toContain("Atendidos 2 de 3 equipamentos do local");
    expect(html).toContain("Marta Nunes");
    expect(html).not.toContain("QR QR-");
    expect(html).toContain("Agratto");
    expect(html).not.toContain("AGRATTO");
    expect(html).toContain("Troca do compressor");
    expect(html).not.toContain("2 equipamentos, 0 fotos");
    expect(html).not.toMatch(/>0 OK</);
    expect(html).toMatch(/data-codigo-verificacao[^]*?[0-9A-F]{4}-[0-9A-F]{4}/);
    expect(html).toContain('data-entrar-portal');
    // O parado primeiro, no resumo e nos blocos; a sala é o título
    expect([...html.matchAll(/data-linha-resumo="([^"]+)"/g)].map((m) => m[1])).toEqual(["q2", "q1"]);
    expect([...html.matchAll(/data-equipamento="([^"]+)"/g)].map((m) => m[1])).toEqual(["q2", "q1"]);
    // A miniatura: a foto do cadastro pela rota do link; sem foto, o ícone do tipo (split: hi-wall)
    const blocoQ2 = html.slice(html.indexOf('data-equipamento="q2"'), html.indexOf('data-equipamento="q1"'));
    expect(blocoQ2).toContain('data-miniatura="foto"');
    expect(blocoQ2).toContain("/relatorio/atividade/a1/foto/eq.q2?");
    const blocoQ1 = html.slice(html.indexOf('data-equipamento="q1"'));
    expect(blocoQ1).toContain('data-miniatura="icone"');
    expect(blocoQ1).toContain('data-icone-equipamento="hiwall"');
    // No fim, só a observação geral do técnico
    expect(html).toMatch(/data-observacao-tecnico[^]*?Dois equipamentos com problema\./);
    expect(html).not.toContain("data-relato-tecnico");
  });

  it("a foto do cadastro pela rota do link: só de equipamento atendido NESTA atividade", async () => {
    const { GET } = await import("@/app/(publico)/relatorio/atividade/[id]/foto/[ref]/route");
    const foto = (id: string, ref: string, t = tk[id]) => GET(new NextRequest(`http://frivo.test/relatorio/atividade/${id}/foto/${ref}?t=${t}&tam=mini`), { params: Promise.resolve({ id, ref }) });
    const ok = await foto("a1", "eq.q2");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/jpeg");
    // q1 sem foto; q3 é da outra atividade da mesma OS; qB é de outra empresa; token errado
    for (const [id, ref, t] of [["a1", "eq.q1"], ["a1", "eq.q3"], ["a1", "eq.qB"], ["a1", "eq.q2", "x".repeat(43)]] as const) {
      expect((await foto(id, ref, t)).status, `${id} ${ref}`).toBe(404);
    }
  });

  it("sem o portal ligado, a página não oferece a entrada", async () => {
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "portal", ativo: false } });
    (await import("@/lib/modulos/servidor")).esquecerModulos("e1");
    expect(await pagina("a1")).not.toContain("data-entrar-portal");
    await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1", modulo: "portal" } });
    (await import("@/lib/modulos/servidor")).esquecerModulos("e1");
  });

  it("o PDF: o mesmo conteúdo, só as horas reais, o código e o endereço do original", async () => {
    const t = await pdf("a1");
    const { codigoVerificacao } = await import("@/lib/relatorio-atividade-link");
    for (const s of ["RELATÓRIO DE VISTORIA", "CNPJ", "LOCAL", "Av. da Localização", "CHEGADA", "09:02", "INÍCIO", "09:10", "FIM", "11:40", "2 h 30 min", "Resumo", "2 equipamentos vistoriados · 1 parado",
      "Atendidos 2 de 3 equipamentos do local", "Marta Nunes, Zeladora", "Precisa: Troca do compressor", "TEMPO EM SERVIÇO", "Conclusão",
      "Observação do técnico", "Dois equipamentos com problema.",
      "Próximo passo: Orçamento até 20/12.", `Código de verificação ${codigoVerificacao(tk.a1)}`, `/relatorio/atividade/a1?t=${tk.a1}`]) expect(t, s).toContain(s);
    for (const s of ["Agendada para", "Duração prevista", "DURAÇÃO", "QR QR-", "0 OK", "RELATÓRIO DE ATIVIDADE", "2 equipamentos, 0 fotos", "Resumo de defeitos"]) expect(t, s).not.toContain(s);
    // A foto do cadastro do q2 entra como miniatura (a única imagem: a atividade não tem fotos)
    const { GET } = await import("@/app/(publico)/relatorio/atividade/[id]/pdf/route");
    const r = await GET(new NextRequest(`http://frivo.test/relatorio/atividade/a1/pdf?t=${tk.a1}`), { params: Promise.resolve({ id: "a1" }) });
    expect(await imagensDoPdf(new Uint8Array(await r.arrayBuffer()))).toHaveLength(1);
  });

  it("editor da OS: ver pede 'ver OS', gravar pede 'editar OS' (por perfil, não pelo nome)", async () => {
    logar("e1", permissoesVazias());
    expect((await conteudo("GET", "os1", "a1")).status).toBe(403);
    logar("e1", com("ordens", "visualizar"));
    const lido = await conteudo("GET", "os1", "a1");
    expect(lido.status).toBe(200);
    expect(lido.json).toMatchObject({ acompanhanteNome: "Marta Nunes", modelo: "VISTORIA" });
    expect(lido.json.equipamentos.map((e: any) => [e.equipamentoId, e.titulo, e.situacao])).toEqual([["q1", "Split recepção", "FUNCIONANDO"], ["q2", "Split auditório", "PARADO"]]);
    expect((await conteudo("PUT", "os1", "a1", { acompanhanteNome: "Outra" })).status).toBe(403);
    expect((await prisma.atividadeOs.findUnique({ where: { id: "a1" } })).acompanhanteNome).toBe("Marta Nunes");
  });

  it("editor da OS: grava o que veio, limpa o que veio vazio e não toca o que não veio nem outra atividade", async () => {
    logar("e1", com("ordens", "visualizar", "editar"));
    const r = await conteudo("PUT", "os1", "a1", {
      acompanhanteNome: "  João Lima ", acompanhanteFuncao: "", relatorioConclusao: "Reparo necessário.",
      equipamentos: [{ equipamentoId: "q1", situacao: "COM_RESTRICAO", necessidade: "Limpar dreno" }],
    });
    expect(r.status).toBe(200);
    const a = await prisma.atividadeOs.findUnique({ where: { id: "a1" } });
    expect([a.acompanhanteNome, a.acompanhanteFuncao, a.relatorioConclusao, a.relatorioProximoPasso]).toEqual(["João Lima", null, "Reparo necessário.", "Orçamento até 20/12."]);
    const v = await prisma.atividadeEquipamento.findMany({ orderBy: { equipamentoId: "asc" }, select: { equipamentoId: true, situacao: true, necessidade: true } });
    expect(v).toEqual([
      { equipamentoId: "q1", situacao: "COM_RESTRICAO", necessidade: "Limpar dreno" },
      { equipamentoId: "q2", situacao: "PARADO", necessidade: "Troca do compressor" },
      { equipamentoId: "q3", situacao: null, necessidade: null },
      { equipamentoId: "qB", situacao: null, necessidade: null },
    ]);
    // equipamento de outra atividade (mesma OS): recusa, nada grava
    expect((await conteudo("PUT", "os1", "a1", { acompanhanteNome: "X", equipamentos: [{ equipamentoId: "q3", situacao: "PARADO" }] })).status).toBe(400);
    expect((await prisma.atividadeOs.findUnique({ where: { id: "a1" } })).acompanhanteNome).toBe("João Lima");
    // situação fora da lista, campo desconhecido: 400
    expect((await conteudo("PUT", "os1", "a1", { equipamentos: [{ equipamentoId: "q1", situacao: "QUEBRADO" }] })).status).toBe(400);
    expect((await conteudo("PUT", "os1", "a1", { empresaId: "e2" })).status).toBe(400);
  });

  it("editor da OS: atividade de outra empresa, de outra OS ou inexistente: a mesma 404", async () => {
    logar("e1", com("ordens", "visualizar", "editar"));
    for (const [os, a] of [["os2", "b1"], ["os1", "b1"], ["os1", "nao-existe"], ["os2", "a1"]]) {
      expect((await conteudo("GET", os, a)).status, `${os}/${a}`).toBe(404);
      expect((await conteudo("PUT", os, a, { acompanhanteNome: "Invasor" })).status, `${os}/${a}`).toBe(404);
    }
    expect((await prisma.atividadeOs.findUnique({ where: { id: "b1" } })).acompanhanteNome).toBeNull();
  });

  it("texto do técnico corrigido no Revisar e enviar: o original fica guardado, o relatório usa a correção", async () => {
    logar("e1", com("ordens", "visualizar"));
    expect((await conteudo("PUT", "os1", "a1", { relatorioTexto: "Outro texto." })).status).toBe(403);

    logar("e1", com("ordens", "visualizar", "editar"));
    const r = await conteudo("PUT", "os1", "a1", { relatorioTexto: "  Dois equipamentos com defeito: compressor e dreno.  " });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ observacao: "Dois equipamentos com problema.", relatorioTexto: "Dois equipamentos com defeito: compressor e dreno.", relatorioTextoPor: "Ana" });
    const a = await prisma.atividadeOs.findUnique({ where: { id: "a1" } });
    expect(a.observacao).toBe("Dois equipamentos com problema.");
    expect(a.relatorioTextoEm).toBeInstanceOf(Date);
    // o mesmo texto de novo: nada muda (nem quem, nem quando)
    await conteudo("PUT", "os1", "a1", { relatorioTexto: "Dois equipamentos com defeito: compressor e dreno." });
    expect((await prisma.atividadeOs.findUnique({ where: { id: "a1" } })).relatorioTextoEm).toEqual(a.relatorioTextoEm);
    // salvar o conteúdo do relatório (sem o texto) não toca a correção
    await conteudo("PUT", "os1", "a1", { relatorioConclusao: "Reparo necessário." });
    expect((await prisma.atividadeOs.findUnique({ where: { id: "a1" } })).relatorioTexto).toBe("Dois equipamentos com defeito: compressor e dreno.");

    const html = (await pagina("a1")).replace(/<!-- -->/g, "");
    expect(html).toContain("Dois equipamentos com defeito: compressor e dreno.");
    expect(html).not.toContain("Dois equipamentos com problema.");
    expect(await pdf("a1")).toContain("compressor e dreno.");

    // igual ao original, ou vazio: volta a valer o original e limpa quem e quando
    for (const volta of ["Dois equipamentos com problema.", null]) {
      await conteudo("PUT", "os1", "a1", { relatorioTexto: "Correção." });
      expect((await conteudo("PUT", "os1", "a1", { relatorioTexto: volta })).json).toMatchObject({ relatorioTexto: null, relatorioTextoPor: null, relatorioTextoEm: null });
    }
    expect(await pagina("a1")).toContain("Dois equipamentos com problema.");
    // texto longo demais: 400, nada grava
    expect((await conteudo("PUT", "os1", "a1", { relatorioTexto: "x".repeat(4001) })).status).toBe(400);
  });

  it("Impressão da OS: modelo por tipo e padrão da higienização; tipo de outra empresa recusa tudo", async () => {
    logar("e1", com("configuracoes", "visualizar", "gerenciar"));
    const outra = await impressao({ modelosPorTipo: { th: "HIGIENIZACAO", tB: "VISTORIA" }, higienizacao: { produto: "P", fabricante: null, registro: null, metodo: null } });
    expect(outra.status).toBe(400);
    expect((await prisma.tipoOs.findUnique({ where: { id: "th" } })).modeloRelatorio).toBeNull();
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).relatorioHigienizacao).toBeNull();
    // modelo ainda sem tela (preventiva) também é recusado
    expect((await impressao({ modelosPorTipo: { th: "PREVENTIVA" } })).status).toBe(400);

    const ok = await impressao({ modelosPorTipo: { th: "HIGIENIZACAO", tv: "VISTORIA" }, higienizacao: { produto: " Bactericida Fictício ", fabricante: "Química Exemplo", registro: "", metodo: "Pulverização." } });
    expect(ok.status).toBe(200);
    expect((await prisma.tipoOs.findUnique({ where: { id: "th" } })).modeloRelatorio).toBe("HIGIENIZACAO");
    expect((await prisma.tipoOs.findUnique({ where: { id: "tB" } })).modeloRelatorio).toBeNull();
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).relatorioHigienizacao).toEqual({ produto: "Bactericida Fictício", fabricante: "Química Exemplo", registro: null, metodo: "Pulverização." });
    // o relatório de higienização usa o padrão da empresa
    const html = (await pagina("a2")).replace(/<!-- -->/g, "");
    expect(html).toContain("RELATÓRIO DE HIGIENIZAÇÃO");
    expect(html).toContain("Bactericida Fictício");
    expect(html).toContain("Pulverização.");
    // sem 'gerenciar' em Configurações: 403
    logar("e1", com("configuracoes", "visualizar"));
    expect((await impressao({ modelosPorTipo: { th: null } })).status).toBe(403);
    expect((await prisma.tipoOs.findUnique({ where: { id: "th" } })).modeloRelatorio).toBe("HIGIENIZACAO");
  });

  it("a tela geral de Configurações devolve a configuração inteira e não apaga o padrão da higienização", async () => {
    logar("e1");
    const { GET, PUT } = await import("@/app/api/configuracoes/route");
    const lido = await (await GET()).json();
    const r = await PUT(new NextRequest("http://frivo.test/api/configuracoes", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...lido, relatorioHigienizacao: null }) }));
    expect(r.status).toBe(200);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).relatorioHigienizacao).toMatchObject({ produto: "Bactericida Fictício" });
  });
});
