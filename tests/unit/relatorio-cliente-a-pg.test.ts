/**
 * Revisão do relatório ao cliente (REL-4453 / OS-4477, higienização química de vários equipamentos numa escola, um
 * parado): erros e excesso (R1 a R11) com as rotas reais, Prisma real e PostgreSQL real (dados fictícios):
 *  - R1 a contagem por situação, sem contar o parado duas vezes;
 *  - R2 o tempo em serviço com as pausas; R3 um horário de conclusão só (sem "Conclusão:" no rodapé);
 *  - R4 sem "QR QR-"; R5 a "Execução técnica" com o serviço, a equipe e quem acompanhou, sem o título repetido;
 *  - R6 a tabela numerada é o índice e o cartão não repete o que ela diz; R7 o checklist igual em todos sai uma vez;
 *  - R8 todas as fotos na página e no PDF (o limite por equipamento do tipo de OS vem desligado; ligado, a divisão justa);
 *  - R9 a observação que só repete a situação some; R10 o tipo sem o complemento "(parede)";
 *  - R11 a foto geral só entra marcada; o escritório tira e põe a foto (galeria da OS), com histórico e isolamento por
 *    empresa; a foto tirada também não abre pelo endereço do link.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/relatorio-cliente-a-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesVazias } from "@/lib/permissoes";
import { textoDoPdf } from "./pmoc-pdf-util";
import { comoDataUrl, fotoFicticia, imagensDoPdf } from "./r1-pdf-util";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_rel_cliente_a_${process.pid}`;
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
const logar = (empresaId: string) => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "Ana", email: "a@x.com", empresaId, role: "ADMIN", permissoes: permissoesVazias() } };
};

const SALAS = ["Auditório", "Auditório", "Sala 101", "Sala dos professores"];

describe.skipIf(!URL_PG)("relatório ao cliente, erros e excesso (PostgreSQL real)", () => {
  let prisma: any;
  let token = "";

  const html = async () => {
    const { default: Pagina } = await import("@/app/(publico)/relatorio/atividade/[id]/page");
    return renderToStaticMarkup(await Pagina({ params: Promise.resolve({ id: "a1" }), searchParams: Promise.resolve({ t: token }) })).replace(/<!-- -->/g, "");
  };
  const pdfBytes = async () => {
    const { GET } = await import("@/app/(publico)/relatorio/atividade/[id]/pdf/route");
    const r = await GET(new NextRequest(`http://frivo.test/relatorio/atividade/a1/pdf?t=${token}`), { params: Promise.resolve({ id: "a1" }) });
    return new Uint8Array(await r.arrayBuffer());
  };
  const fotoLink = async (ref: string) => {
    const { GET } = await import("@/app/(publico)/relatorio/atividade/[id]/foto/[ref]/route");
    return (await GET(new NextRequest(`http://frivo.test/relatorio/atividade/a1/foto/${ref}?t=${token}&tam=mini`), { params: Promise.resolve({ id: "a1", ref }) })).status;
  };
  const marcar = async (osId: string, fotoId: string, origem: string, corpo: unknown) => {
    const { PATCH } = await import("@/app/api/ordens/[id]/fotos/[fotoId]/route");
    const r: Response = await PATCH(new NextRequest(`http://frivo.test/api/ordens/${osId}/fotos/${fotoId}?origem=${origem}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }), { params: Promise.resolve({ id: osId, fotoId }) });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const impressao = async (corpo: Record<string, unknown>) => {
    const { PUT } = await import("@/app/api/configuracoes/impressao-os/route");
    const { CONFIG_RELATORIO_PADRAO } = await import("@/lib/relatorio-os/config");
    const r = await PUT(new NextRequest("http://frivo.test/api/configuracoes/impressao-os", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...CONFIG_RELATORIO_PADRAO, ...corpo }) }));
    return { status: r.status, json: await r.json().catch(() => null) };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: e === "e1" ? "Clima Exemplo" : "Gelo Norte", cnpj: e === "e1" ? "11.111.111/0001-11" : "22.222.222/0001-22", email: `${e}@x.com` } });
      await prisma.configuracao.create({ data: { empresaId: e } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.com`, senha: "x" } });
    }
    const tec = (id: string, nome: string, e = "e1") => prisma.tecnico.create({ data: { id, empresaId: e, nome, cpf: id, telefone: "1", email: `${id}@x.com` } });
    await tec("t1", "Rafael Moura"); await tec("t2", "Diego Santos"); await tec("t3", "Paulo Alves"); await tec("tB", "Outro", "e2");
    await prisma.equipe.create({ data: { id: "eq-norte", empresaId: "e1", nome: "Norte", liderId: "t1" } });
    await prisma.tipoOs.createMany({ data: [
      { id: "th", empresaId: "e1", nome: "Higienização Química", modeloRelatorio: "HIGIENIZACAO" },
      { id: "tB", empresaId: "e2", nome: "Da outra" },
    ] });
    const tipoEq = await prisma.tipoEquipamentoCustom.create({ data: { empresaId: "e1", nome: "Split Hi-Wall (parede)", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    // A ordem do checklist é a do cadastro (`ordem`): com as duas em 0 o banco devolve em qualquer ordem e o teste oscilava
    const itens = await Promise.all(["Produto aplicado na evaporadora e bandeja", "Dreno livre"].map((texto, ordem) =>
      prisma.checklistTipoItem.create({ data: { empresaId: "e1", tipoEquipamentoId: tipoEq.id, texto, ordem } })));
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Exemplo", cpfCnpj: "33.333.333/0001-33" } });
    await prisma.cliente.create({ data: { id: "c2", empresaId: "e2", nome: "Outro cliente", cpfCnpj: "44.444.444/0001-44" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Prédio principal" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-4477", clienteId: "c1", unidadeId: "un1", criadoPorId: "u-e1", descricao: "Higienização", status: "CONCLUIDA", dataConclusao: new Date("2026-12-04T18:33:00Z") } });
    await prisma.ordemServico.create({ data: { id: "os2", empresaId: "e2", numero: "OS-1", clienteId: "c2", criadoPorId: "u-e2", descricao: "x", status: "CONCLUIDA" } });
    const a = await prisma.atividadeOs.create({ data: {
      id: "a1", ordemServicoId: "os1", empresaId: "e1", titulo: "Higienização Química", tipoOsId: "th", tecnicoId: "t1", equipeId: "eq-norte", status: "CONCLUIDA",
      iniciadaEm: new Date("2026-12-04T11:12:00Z"), concluidaEm: new Date("2026-12-04T18:31:00Z"),
      acompanhanteNome: "Marta Nunes", acompanhanteFuncao: "Vice-diretora",
    } });
    token = a.tokenRelatorio;
    await prisma.atividadeOs.create({ data: { id: "b1", ordemServicoId: "os2", empresaId: "e2", titulo: "x", tipoOsId: "tB", tecnicoId: "tB", status: "CONCLUIDA" } });
    await prisma.atividadeTecnico.createMany({ data: [{ atividadeId: "a1", tecnicoId: "t2" }, { atividadeId: "a1", tecnicoId: "t3" }] });
    await prisma.atividadeAviso.create({ data: { empresaId: "e1", atividadeId: "a1", evento: "CHEGOU", dia: new Date("2026-12-04"), registradoEm: new Date("2026-12-04T11:10:00Z"), usuarioId: "u-e1" } });
    // Almoço de 1 h 38 (das 11:50 às 13:28, no horário de Brasília)
    await prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId: "a1", motivo: "Almoço", impedimento: false, inicio: new Date("2026-12-04T14:50:00Z"), fim: new Date("2026-12-04T16:28:00Z"), clientId: "p1" } });

    const foto = comoDataUrl(await fotoFicticia(600, 800, 1));
    for (let i = 0; i < SALAS.length; i++) {
      const id = `q${i + 1}`;
      const parado = SALAS[i] === "Sala dos professores";
      await prisma.equipamento.create({ data: { id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: tipoEq.id, marca: "LG", modelo: "S4", localizacao: SALAS[i], setor: "Bloco A" } });
      await prisma.qrcode.create({ data: { empresaId: "e1", codigo: `QR-${1520 + i}`, equipamentoId: id } });
      await prisma.atividadeEquipamento.create({ data: {
        atividadeId: "a1", equipamentoId: id, feito: true, situacao: parado ? "PARADO" : "FUNCIONANDO",
        necessidade: parado ? "Religar o circuito no quadro" : null, observacao: parado ? "Sem energia no quadro." : "Em funcionamento",
      } });
      for (const it of itens) await prisma.checklistResposta.create({ data: { empresaId: "e1", atividadeId: "a1", equipamentoId: id, itemId: it.id, textoItem: it.texto, status: "OK" } });
      for (const momento of ["ANTES", "ANTES", "DEPOIS", "DEPOIS"]) await prisma.fotoAtendimento.create({ data: { empresaId: "e1", atividadeId: "a1", equipamentoId: id, momento, url: foto } });
    }
    // Fotos gerais: a do quadro marcada para o relatório; a do carro não
    await prisma.osAnexo.create({ data: { id: "axQuadro", ordemServicoId: "os1", atividadeId: "a1", nome: "q.jpg", tipo: "image/jpeg", tamanho: 10, conteudo: foto, legenda: "Quadro elétrico", noRelatorio: true } });
    await prisma.osAnexo.create({ data: { id: "axCarro", ordemServicoId: "os1", atividadeId: "a1", nome: "c.jpg", tipo: "image/jpeg", tamanho: 10, conteudo: foto, legenda: "Veículo no estacionamento" } });
    await prisma.osAnexo.create({ data: { id: "axOutra", ordemServicoId: "os2", atividadeId: "b1", nome: "o.jpg", tipo: "image/jpeg", tamanho: 10, conteudo: foto, legenda: "Da outra" } });
    await Promise.all([
      import("@/app/(publico)/relatorio/atividade/[id]/page"), import("@/app/(publico)/relatorio/atividade/[id]/pdf/route"),
      import("@/app/(publico)/relatorio/atividade/[id]/foto/[ref]/route"), import("@/app/api/ordens/[id]/fotos/[fotoId]/route"),
      import("@/app/api/configuracoes/impressao-os/route"),
    ]);
  }, 240_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a página: contagem por situação, tempo em serviço, checklist uma vez, índice numerado, execução e uma conclusão só", async () => {
    const h = await html();
    // R1
    expect(h).toContain("4 equipamentos higienizados · 1 parado");
    expect(h).not.toContain("com defeito");
    // R2: das 08:12 às 15:31 com 1 h 38 de pausa
    expect(h).toMatch(/data-hora="Tempo em serviço"[^]*?5 h 41 min \(pausas 1 h 38 min\)/);
    expect(h).not.toContain('data-hora="Duração"');
    // R3: o rodapé não traz outro horário de conclusão
    expect(h).not.toContain("Conclusão: ");
    // R4, R10
    expect(h).not.toContain("QR QR-");
    expect(h).not.toContain("(parede)");
    expect(h).toContain("Split Hi-Wall");
    // R7: o checklist igual em todos uma vez; nenhum cartão com o checklist
    expect(h).toContain("Em todos os 4:");
    expect(h).toContain("Produto aplicado na evaporadora e bandeja OK · Dreno livre OK");
    expect(h).not.toContain("data-excecoes-checklist");
    // R9: "Em funcionamento" num Normal não aparece; a do parado fica
    expect(h).not.toContain("Em funcionamento");
    expect(h).toContain("Sem energia no quadro.");
    // R6: a tabela numerada leva ao cartão de mesmo número; o parado primeiro; o "Precisa" uma vez só
    const numeros = [...h.matchAll(/data-numero-equipamento="(\d+)"/g)].map((m) => m[1]);
    expect(numeros).toEqual(["1", "2", "3", "4", "1", "2", "3", "4"]);
    expect(h.indexOf('href="#equipamento-q4"')).toBeLessThan(h.indexOf('href="#equipamento-q1"'));
    expect(h.split("Religar o circuito no quadro")).toHaveLength(2);
    // R5
    expect(h).toMatch(/data-execucao="servico"[^]*?Higienização Química/);
    expect(h.split("Higienização Química").length - 1).toBe(1);
    // A equipe agora é o bloco "Quem atendeu" (foto, nome e função de cada presente; anotação de 07/12)
    expect(h).not.toContain('data-execucao="equipe"');
    expect(h).toMatch(/data-quem-atendeu[^]*?Equipe Norte[^]*?Rafael Moura[^]*?Diego Santos[^]*?Paulo Alves/);
    expect(h).toMatch(/data-execucao="acompanhante"[^]*?Marta Nunes, Vice-diretora/);
  });

  it("R8 e R11: todas as fotos dos equipamentos; a foto geral só marcada (página, PDF e o endereço da foto)", async () => {
    const h = await html();
    expect([...h.matchAll(/data-foto="fa:/g)]).toHaveLength(16);
    expect(h).toContain("ax:axQuadro");
    expect(h).not.toContain("ax:axCarro");
    expect(await fotoLink("ax.axQuadro")).toBe(200);
    expect(await fotoLink("ax.axCarro")).toBe(404);
    const bytes = await pdfBytes();
    const t = await textoDoPdf(bytes);
    for (const s of ["4 equipamentos higienizados · 1 parado", "TEMPO EM SERVIÇO", "5 h 41 min (pausas 1 h 38 min)", "Em todos os 4: Produto aplicado na evaporadora e bandeja OK · Dreno livre OK",
      "SERVIÇO", "Higienização Química", "Equipe Norte", "ACOMPANHOU NO LOCAL", "Marta Nunes, Vice-diretora", "Nº", "Antes do serviço", "(2)"]) expect(t, s).toContain(s);
    for (const s of ["com defeito", "DURAÇÃO", "QR QR-", "(parede)", "Em funcionamento", "Veículo no estacionamento"]) expect(t, s).not.toContain(s);
    expect(await imagensDoPdf(bytes)).toHaveLength(17);
  });

  it("R11 pela galeria da OS: tira e põe a foto, fica no histórico; outra empresa e valor inválido recusados", async () => {
    logar("e1");
    const f = await prisma.fotoAtendimento.findFirst({ where: { equipamentoId: "q1" }, orderBy: { criadoEm: "asc" } });
    expect(await marcar("os1", f.id, "EXECUCAO", { noRelatorio: false })).toEqual({ status: 200, json: { noRelatorio: false } });
    expect(await marcar("os1", "axCarro", "ANEXO", { noRelatorio: true })).toEqual({ status: 200, json: { noRelatorio: true } });
    let h = await html();
    expect(h).not.toContain(`fa:${f.id}`);
    expect(h).toContain("ax:axCarro");
    expect(await fotoLink(`fa.${f.id}`)).toBe(404);
    // a galeria mostra a escolha
    const { carregarGaleria } = await import("@/lib/os/galeria-server");
    const g = await carregarGaleria("e1", "os1");
    expect(g.fotos.find((x) => x.id === f.id)!.noRelatorio).toBe(false);
    // Fotos fora do banco (b): a grade pede só a miniatura da foto do atendimento; a inteira só ao ampliar
    expect(g.fotos.find((x) => x.id === f.id)!.mini).toBe(`/api/fotos-atendimento/${f.id}?tam=mini`);
    expect(g.fotos.find((x) => x.id === f.id)!.src).toBe(`/api/fotos-atendimento/${f.id}`);
    expect(g.fotos.find((x) => x.id === "axCarro")!.noRelatorio).toBe(true);
    expect(g.fotos.find((x) => x.id === "axQuadro")!.noRelatorio).toBe(true);
    expect((await prisma.osHistorico.findMany({ where: { ordemServicoId: "os1" } })).map((x: any) => x.acao).sort()).toEqual(["Foto incluída no relatório", "Foto tirada do relatório"]);
    // valor inválido
    expect((await marcar("os1", "axCarro", "ANEXO", { noRelatorio: "sim" })).status).toBe(400);
    // a foto de outra empresa (pela OS desta, e pela OS dela) não muda
    expect((await marcar("os1", "axOutra", "ANEXO", { noRelatorio: true })).status).toBe(404);
    expect((await marcar("os2", "axOutra", "ANEXO", { noRelatorio: true })).status).toBe(404);
    expect((await prisma.osAnexo.findUnique({ where: { id: "axOutra" } })).noRelatorio).toBeNull();
    // volta como estava
    await marcar("os1", f.id, "EXECUCAO", { noRelatorio: true });
    await marcar("os1", "axCarro", "ANEXO", { noRelatorio: false });
    h = await html();
    expect([...h.matchAll(/data-foto="fa:/g)]).toHaveLength(16);
    expect(h).not.toContain("ax:axCarro");
  });

  it("R8: o limite de fotos por equipamento do tipo de OS (padrão todas); ligado, uma de antes e uma de depois", async () => {
    logar("e1");
    expect((await prisma.tipoOs.findUnique({ where: { id: "th" } })).relatorioFotosPorEquipamento).toBeNull();
    expect((await impressao({ fotosPorTipo: { th: 3 } })).status).toBe(400); // fora das opções
    expect((await impressao({ fotosPorTipo: { tB: 2 } })).status).toBe(400); // tipo de outra empresa
    expect((await prisma.tipoOs.findUnique({ where: { id: "tB" } })).relatorioFotosPorEquipamento).toBeNull();
    expect((await impressao({ fotosPorTipo: { th: 2 } })).status).toBe(200);
    const h = await html();
    expect([...h.matchAll(/data-foto="fa:/g)]).toHaveLength(8);
    expect([...h.matchAll(/data-faixa="antes"/g)]).toHaveLength(4);
    expect([...h.matchAll(/data-faixa="depois"/g)]).toHaveLength(4);
    expect((await impressao({ fotosPorTipo: { th: null } })).status).toBe(200);
    expect([...(await html()).matchAll(/data-foto="fa:/g)]).toHaveLength(16);
  });
});
