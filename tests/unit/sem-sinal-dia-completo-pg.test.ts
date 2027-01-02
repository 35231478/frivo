/**
 * O DIA INTEIRO SEM SINAL com tudo o que o escritório mudou no mesmo dia, e as quatro regras aprovadas somadas (Pacote BR):
 *  - D-78: a visita remarcada depois de feita volta para o dia em que foi feita;
 *  - D-79: a que passou para outro técnico, já feita inteira, volta a quem fez; se o outro já chegou, continua com ele;
 *  - D-80: a OS cancelada guarda o que foi feito antes da hora do cancelamento, sem reabrir, sem baixa e sem cobrança;
 *  - D-81: a exigência que entrou com a visita no celular não segura a conclusão.
 * Um celular só e um envio só, à noite, com a resposta perdida e o app fechado no meio. O que não entra (a OS cancelada
 * antes da visita e a visita que o outro já começou) o escritório fica sabendo. O motor do app, as rotas e o PostgreSQL de
 * verdade. Dados fictícios.
 *   PG_TESTE_URL="postgresql://ci:ci@localhost:5432/ci" npx vitest run tests/unit/sem-sinal-dia-completo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { diaSemSinal } from "../util/dia-sem-sinal-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const d = diaSemSinal("teste_dia_completo", sessao);
const hm = (x: Date) => new Date(+x - 3 * 3_600_000).toISOString().slice(11, 16);
const MUDOU = "Checklist alterado durante a visita", VOLTOU_A_DATA = "Data da visita voltou para o dia em que foi feita", DE_VOLTA = "Visita de volta a quem fez";
const ANTES_DE_CANCELAR = "Serviço feito antes do cancelamento", EXIGENCIA = "Exigência nova durante a visita", NAO_ENTROU = "Registro feito sem sinal não entrou";
const TODAS = [1, 2, 3, 4, 5, 6, 7, 8];
/** As visitas que o técnico fez e que entram inteiras */
const INTEIRAS = [1, 2, 3, 4, 5];

describe.skipIf(!URL_PG)("o dia inteiro sem sinal, com o escritório mudando a agenda, o checklist e as exigências", () => {
  const horas: Record<number, Record<string, Date>> = {}, banco: Record<number, Awaited<ReturnType<typeof d.noBanco>>> = {};
  let c: Awaited<ReturnType<typeof d.celular>>, recusadas: string[];
  const atividade = (n: number, corpo: object) => d.escritorio("PUT", "ordens/[id]/atividades/[atividadeId]", { id: `os${n}`, atividadeId: `a${n}` }, corpo);
  const trocar = (n: number) => atividade(n, { tecnicoIds: ["t2"], responsavelId: "t2", equipeId: null, equipeIds: [] });
  const cancelar = (n: number) => d.escritorio("PUT", "ordens/[id]", { id: `os${n}` }, { status: "CANCELADA" });
  const linhas = (acao: string) => TODAS.map((n) => banco[n].historico.filter((x: any) => x.acao === acao).length);
  const detalhes = (n: number, acao: string) => banco[n].historico.filter((x: any) => x.acao === acao).map((x: any) => x.detalhes);

  beforeAll(async () => {
    await d.subir();
    // O banco carimba com o relógio de verdade: aqui o dia é simulado, e a hora de cada mudança é dita
    await d.prisma.checklistTipoItem.updateMany({ data: { criadoEm: d.hora(6, 30), atualizadoEm: d.hora(6, 30) } });
    await d.prisma.produto.update({ where: { id: "p1" }, data: { controlaEstoque: true, saldo: 20, valorPadrao: 50 } });
    await d.prisma.ordemServico.updateMany({ data: { cobrancaMateriais: "A_PARTE" } });
    c = await d.celular("t1");
    c.motor.exigeResumo = false;
    d.hora(7);
    for (const n of [1, 2, 3, 4, 5, 6, 7]) await c.motor.baixarRetrato(`a${n}`);
    const { tudoNormalNoEquipamento, estadoDaAtividade } = await import("@/lib/tecnico/offline/estado");
    // O "Tudo normal" leva os itens que marcou, como a tela faz. A visita 4 não teve material nem resumo
    const gravar = async (...ops: any[]) => {
      for (const o of ops) {
        if (o.atividadeId === "a4" && o.tipo === "material") continue;
        if (o.atividadeId === "a4" && o.tipo === "concluir") { await c.gravar({ ...o, dados: {} }); continue; }
        if (o.tipo !== "tudoOk") { await c.gravar(o); continue; }
        const x = estadoDaAtividade((await c.banco.retrato(o.atividadeId)).retrato, await c.banco.filaDaAtividade(o.atividadeId));
        await c.gravar({ ...o, itens: tudoNormalNoEquipamento(x.equipamentos.find((e) => e.equipamento.id === o.equipamentoId)!).marcados });
      }
    };
    c.rede = "sem-sinal";
    // 07:30: o escritório deixa a visita 8 em andamento em nome do técnico e cancela a OS 6, que ele ainda vai fazer
    await d.prisma.atividadeOs.update({ where: { id: "a8" }, data: { status: "EM_ANDAMENTO", iniciadaEm: d.hora(7, 30) } });
    await cancelar(6);
    // 07:45: passa a exigir formulário, mais fotos de antes, material e resumo
    d.hora(7, 45);
    await d.prisma.formularioTemplate.create({ data: { id: "laudo", empresaId: "e1", nome: "Laudo", campos: { create: { id: "laudo-1", label: "Pressão de alta", tipo: "TEXTO_CURTO", obrigatorio: true } } } });
    await d.prisma.formularioVinculo.create({ data: { empresaId: "e1", formularioId: "laudo", alvo: "TIPO_OS", tipoOsId: "to1", obrigatorioConcluir: true } });
    await d.prisma.tipoOs.update({ where: { id: "to1" }, data: { fotosAntesMinimo: 3, materiaisAoConcluir: "OBRIGATORIO" } });
    await d.prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appConclusaoObrigatoria: true } });
    d.hora(8); horas[1] = await d.visita({ gravar }, 1);
    d.hora(9, 10); horas[2] = await d.visita({ gravar }, 2);
    // 10:10: a visita 2, já feita, é remarcada, e o checklist ganha um item com foto
    d.hora(10, 10);
    await atividade(2, { dataAgendada: new Date(d.sete + 2 * 86_400_000 + 3 * 3_600_000).toISOString() });
    await d.prisma.checklistTipoItem.create({ data: { id: "suporte", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Fixação do suporte", ordem: 9, pedirFoto: true, criadoEm: d.hora(10, 10), atualizadoEm: d.hora(10, 10) } });
    d.hora(10, 20); horas[3] = await d.visita({ gravar }, 3);
    // 11:40: a visita 3, já feita, passa para o outro técnico, que não começa
    d.hora(11, 40);
    await trocar(3);
    d.hora(11, 50); horas[7] = await d.visita({ gravar }, 7);
    // 13:10: a visita 7 também passa para o outro, que chega ao cliente às 13:20
    d.hora(13, 10);
    await trocar(7);
    const outro = await d.celular("t2");
    d.hora(13, 20);
    await outro.gravar({ atividadeId: "a7", tipo: "avisoCliente", dados: { evento: "CHEGOU" } });
    await outro.subir();
    d.hora(14); horas[4] = await d.visita({ gravar }, 4);
    // 16:30: a OS da visita 5, já feita, é cancelada
    d.hora(15, 10); horas[5] = await d.visita({ gravar }, 5);
    d.hora(16, 30);
    await cancelar(5);
    d.hora(16, 40); horas[6] = await d.visita({ gravar }, 6);

    // 18:30: volta o sinal; a primeira resposta se perde, o app fecha e o resto sobe
    d.hora(18, 30);
    c.rede = "boa"; c.roteiro = ["resposta-perdida"];
    await c.motor.sincronizar(true); await c.motor.aguardar();
    await c.fechar(); await c.abrir();
    c.motor.exigeResumo = false;
    await c.subir(20);
    recusadas = await c.recusadas();
    for (const n of TODAS) banco[n] = await d.noBanco(n);
  }, 180_000);
  afterAll(async () => { await d.descer(); });

  it("as cinco visitas feitas entram inteiras, com quem fez e a hora do aparelho", () => {
    for (const n of INTEIRAS) {
      const b = banco[n], h = horas[n];
      expect([b.atividade.status, b.atividade.tecnicoId, b.respostas.length, b.fotos.length, b.fotosOs.length, b.materiais.length, b.pausas.length, b.aceite.length], `visita ${n}`)
        .toEqual(["CONCLUIDA", "t1", 8, 10, 1, n === 4 ? 0 : 1, 1, 1]);
      expect([hm(b.atividade.iniciadaEm), hm(b.atividade.concluidaEm), hm(b.aceite[0].confirmadoEm), hm(b.fotosOs[0].criadoEm)], `visita ${n}`).toEqual([h.chegada, h.conclusao, h.assinatura, h.fotoOs].map(hm));
      expect(hm(b.respostas.find((r: any) => r.equipamentoId === `eq${n}A` && r.itemId === "serpentina").respondidoEm)).toBe(hm(h.tudoOkA));
      expect(b.respostas.some((r: any) => r.itemId === "suporte")).toBe(false); // ninguém viu o item novo
    }
  });

  it("cada regra deixa a linha dela, só na visita dela e uma vez só", () => {
    expect(linhas(VOLTOU_A_DATA)).toEqual([0, 1, 0, 0, 0, 0, 0, 0]);
    expect(linhas(DE_VOLTA)).toEqual([0, 0, 1, 0, 0, 0, 0, 0]);
    expect(linhas(ANTES_DE_CANCELAR)).toEqual([0, 0, 0, 0, 1, 0, 0, 0]);
    expect(linhas(NAO_ENTROU)).toEqual([0, 0, 0, 0, 0, 1, 1, 0]);
    // As duas que valem para todas as concluídas: a exigência e o checklist que mudaram com a visita no celular
    expect(linhas(EXIGENCIA)).toEqual([1, 1, 1, 1, 1, 0, 0, 0]);
    expect(linhas(MUDOU)).toEqual([1, 1, 1, 1, 1, 0, 0, 0]);
  });

  it("D-78 e D-79: a remarcada volta ao dia feito, a trocada volta a quem fez, e o outro técnico é avisado", async () => {
    expect(+banco[2].atividade.dataAgendada).toBe(+horas[2].chegada);
    expect(detalhes(3, DE_VOLTA)).toEqual(['"Visita 3": feita inteira sem sinal por quem estava antes da troca. Sem início de Técnico Dois.']);
    await vi.waitFor(async () => expect(await d.prisma.pushEnvio.findMany({ where: { chave: { startsWith: "ja-feita:" } }, select: { usuarioId: true, titulo: true } })).toEqual([{ usuarioId: "uT2", titulo: "OS-0003 já foi feita" }]), { timeout: 5000 });
  });

  it("D-80: a cancelada depois de feita guarda tudo e segue cancelada, sem baixa nem cobrança; as outras baixam e cobram uma vez", async () => {
    expect(detalhes(5, ANTES_DE_CANCELAR)).toEqual([expect.stringMatching(/às 16:30\. Guardado: 11 fotos, 8 respostas, 1 material e a assinatura do cliente\. Material sem baixa no estoque e sem cobrança\. A OS continua cancelada\.$/)]);
    expect(banco[5].materiais.map((m: any) => [Number(m.quantidade), Number(m.baixado), m.osMaterialId])).toEqual([[2, 0, null]]);
    expect(Number((await d.prisma.produto.findUnique({ where: { id: "p1" } })).saldo)).toBe(20 - 3 * 2);
    expect((await d.prisma.osItemOrcamento.findMany({ select: { ordemServicoId: true }, orderBy: { ordemServicoId: "asc" } })).map((x: any) => x.ordemServicoId)).toEqual(["os1", "os2", "os3"]);
    expect((await d.prisma.ordemServico.findMany({ orderBy: { id: "asc" }, select: { status: true } })).map((x: any) => x.status).slice(0, 6))
      .toEqual(["CONCLUIDA", "CONCLUIDA", "CONCLUIDA", "CONCLUIDA", "CANCELADA", "CANCELADA"]);
  });

  it("D-81: o histórico diz o que ficou sem preencher em cada uma", () => {
    for (const n of INTEIRAS) expect(detalhes(n, EXIGENCIA)[0], `visita ${n}`).toMatch(/Sem preencher: formulário “Laudo”: “Pressão de alta”; .*fotos mínimas em /);
    expect(detalhes(4, EXIGENCIA)[0]).toContain("resumo da conclusão; materiais usados");
    expect(detalhes(1, EXIGENCIA)[0]).not.toMatch(/resumo da conclusão|materiais usados/);
  });

  it("o que não entra continua no celular com o motivo, e o escritório é avisado só dessas duas", async () => {
    expect([banco[6].atividade.iniciadaEm, banco[6].respostas.length, banco[6].fotos.length, banco[6].aceite.length]).toEqual([null, 0, 0, 0]);
    expect([banco[7].atividade.status, banco[7].atividade.tecnicoId, banco[7].respostas.length, banco[7].fotos.length, banco[7].materiais.length]).toEqual(["EM_ANDAMENTO", "t2", 8, 10, 0]);
    expect(hm(banco[7].atividade.iniciadaEm)).toBe("13:20");
    expect(new Set(recusadas.map((r) => r.slice(0, 2)))).toEqual(new Set(["a6", "a7"]));
    expect(detalhes(6, NAO_ENTROU)).toEqual([expect.stringContaining(`a chegada (${hm(horas[6].chegada)}). Motivo: OS cancelada.`)]);
    expect(detalhes(7, NAO_ENTROU)).toEqual([expect.stringContaining(`a chegada (${hm(horas[7].chegada)}). Motivo: OS com outro técnico.`)]);
    await vi.waitFor(async () => expect((await d.prisma.pushEnvio.findMany({ where: { usuarioId: "uE", tipo: "NAO_ENTROU" }, select: { titulo: true } })).map((x: any) => x.titulo).sort())
      .toEqual(["OS-0005 cancelada já tinha serviço feito", "Registro do app não entrou: OS-0006", "Registro do app não entrou: OS-0007"]), { timeout: 5000 });
  });

  it("a visita que o escritório deixou aberta não segurou o dia nem mudou; nada entrou em dobro", () => {
    expect([banco[8].atividade.status, banco[8].fotos.length]).toEqual(["EM_ANDAMENTO", 0]);
    for (const n of [...INTEIRAS, 7]) expect(new Set(banco[n].fotos.map((f: any) => f.clientId)).size).toBe(banco[n].fotos.length);
  });
});
