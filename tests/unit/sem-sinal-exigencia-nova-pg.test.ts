/**
 * D-81, o dia sem sinal: com a visita já no celular, o escritório passa a exigir formulário, mais fotos, material e resumo.
 * Vale o que o técnico viu: a visita e a OS concluem, e o histórico diz o que ficou sem preencher. Antes, a conclusão
 * voltava recusada, uma exigência de cada vez, com o técnico já fora do cliente. O que o aparelho cobrava continua valendo.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { exigenciasVistas, fotosDoQueViu } from "@/lib/tecnico/exigencias-vistas";
import { URL_PG } from "../util/modulos-pg";
import { FOTO, diaSemSinal } from "../util/dia-sem-sinal-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const d = diaSemSinal("exigencia_nova", sessao);
const linhas = (b: any) => b.historico.filter((x: any) => x.acao === "Exigência nova durante a visita").map((x: any) => x.detalhes);

describe("o que o aparelho cobra, do retrato guardado", () => {
  const retrato = (tipoOs: any, mais: any = {}) => ({ execucao: { atividade: { tipoOs }, equipamentos: [], formulariosAtividade: [
    { obrigatorioConcluir: true, campos: [{ id: "a", ativo: true, obrigatorio: true }, { id: "b", ativo: true, obrigatorio: false }, { id: "c", ativo: false, obrigatorio: true }] },
    { obrigatorioIniciar: true, campos: [{ id: "d", ativo: true }] }, { obrigatorioImpedir: true, campos: [{ id: "e", ativo: true, obrigatorio: true }] },
  ] }, ...mais }) as any;
  it("só as perguntas obrigatórias do momento, as fotos mínimas do tipo e o passo Materiais", () => {
    expect(exigenciasVistas(retrato({ materiaisAoConcluir: "OBRIGATORIO", fotosMinimas: { antes: 2, depois: 1 } }), "concluir", true)).toEqual({ resumo: true, materiais: true, fotos: { antes: 2, depois: 1 }, campos: ["a", "d"] });
    expect(exigenciasVistas(retrato(null), "naoConcluida")).toEqual({ materiais: false, fotos: null, campos: ["e"] });
  });
  it("Materiais opcional só pede resposta com material previsto", () => {
    const previsto = { semEquipamento: [{ produtoId: "p1", nome: "Filtro", unidade: "un", quantidade: 1 }] };
    expect(exigenciasVistas(retrato({ materiaisAoConcluir: "OPCIONAL" }), "concluir").materiais).toBe(false);
    expect(exigenciasVistas(retrato({ materiaisAoConcluir: "OPCIONAL" }, { materialPadrao: previsto }), "concluir").materiais).toBe(true);
  });
  it("fotos: o mínimo de hoje vale até o que o técnico conhecia; o que diminuiu vale para todos", () => {
    expect(fotosDoQueViu({ antes: 3, depois: 1 }, { antes: 1, depois: 1 })).toEqual({ antes: 1, depois: 1 });
    expect(fotosDoQueViu({ antes: 0, depois: 1 }, { antes: 2, depois: 2 })).toEqual({ antes: 0, depois: 1 });
    expect(fotosDoQueViu({ antes: 1, depois: 1 }, null)).toBeNull();
  });
});

describe.skipIf(!URL_PG)("sem sinal: a exigência que entrou com a visita no celular", () => {
  let c: Awaited<ReturnType<typeof d.celular>>;
  /** A visita inteira, sem material e sem resumo */
  const visita = (n: number) => d.visita({ gravar: async (...ops) => { for (const o of ops) if (o.tipo !== "material") await c.gravar(o.tipo === "concluir" ? { ...o, dados: {} } : o); } }, n);
  const formulario = (id: string, nome: string, pergunta: string) => d.prisma.formularioTemplate.create({ data: { id, empresaId: "e1", nome, campos: { create: { id: `${id}-1`, label: pergunta, tipo: "TEXTO_CURTO", obrigatorio: true } } } });

  beforeAll(async () => {
    await d.subir();
    c = await d.celular("t1");
    c.motor.exigeResumo = false;
    d.hora(7);
    for (const n of [1, 2, 3]) await c.motor.baixarRetrato(`a${n}`);
    c.rede = "sem-sinal";
    // 10:00, no escritório: dois formulários obrigatórios (o da visita e o do equipamento), 3 fotos de antes, material e resumo
    d.hora(10);
    await formulario("laudo", "Laudo", "Pressão de alta");
    await formulario("ficha", "Ficha do split", "Estado do suporte");
    await d.prisma.formularioVinculo.create({ data: { empresaId: "e1", formularioId: "laudo", alvo: "TIPO_OS", tipoOsId: "to1", obrigatorioConcluir: true, obrigatorioImpedir: true } });
    await d.prisma.formTypeMapping.create({ data: { empresaId: "e1", tipoEquipamentoId: "te1", tipoOsId: "to1", formularioTemplateId: "ficha", obrigatorioConcluir: true } });
    await d.prisma.tipoOs.update({ where: { id: "to1" }, data: { fotosAntesMinimo: 3, materiaisAoConcluir: "OBRIGATORIO" } });
    await d.prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appConclusaoObrigatoria: true } });
  }, 180_000);
  afterAll(async () => { await d.descer(); });

  it("a visita e a OS concluem, e o histórico diz o que ficou sem preencher, uma vez só", async () => {
    d.hora(14);
    await visita(1);
    d.hora(18, 30);
    c.rede = "boa";
    c.roteiro = ["resposta-perdida"];
    await c.subir();
    expect(await c.recusadas()).toEqual([]);
    const b = await d.noBanco(1);
    expect([b.atividade.status, b.aceite.length]).toEqual(["CONCLUIDA", 1]);
    expect((await d.prisma.ordemServico.findUnique({ where: { id: "os1" } })).status).toBe("CONCLUIDA");
    expect(linhas(b)).toEqual([expect.stringMatching(/^"Visita 1": a visita já estava no celular\. Sem preencher: formulário “Laudo”: “Pressão de alta”; .*formulário “Ficha do split”: “Estado do suporte”; .*resumo da conclusão; materiais usados; fotos mínimas em .+\.$/)]);
  }, 60_000);

  it("encerrar sem concluir segue a mesma regra", async () => {
    c.rede = "sem-sinal";
    const pausa = "pausa-3-00000000";
    await c.gravar({ atividadeId: "a3", tipo: "iniciar" }, { atividadeId: "a3", tipo: "pausar", dados: { clientId: pausa, motivoId: null, motivo: "Sem acesso", impedimento: true } },
      { atividadeId: "a3", tipo: "naoConcluida", dados: { pausaClientId: pausa } });
    c.rede = "boa";
    await c.subir();
    expect(await c.recusadas()).toEqual([]);
    const b = await d.noBanco(3);
    expect([b.atividade.status, b.pausas[0].naoConcluida]).toEqual(["AGENDADA", true]);
    expect(linhas(b)).toEqual(['"Visita 3": a visita já estava no celular. Sem preencher: formulário “Laudo”: “Pressão de alta”.']);
  });

  it("com a visita baixada de novo, tudo o que o aparelho cobra continua obrigatório", async () => {
    await c.motor.baixarRetrato("a2");
    c.motor.exigeResumo = true;
    const concluir = async (dados: any) => {
      await c.gravar({ atividadeId: "a2", tipo: "concluir", dados });
      await c.subir(1);
      const [op] = (await c.fila()).filter((o: any) => o.estado === "erro");
      await c.motor.descartar(op.seq);
      return op.erro as string;
    };
    await c.gravar({ atividadeId: "a2", tipo: "iniciar" }, { atividadeId: "a2", tipo: "tudoOk", equipamentoId: "eq2A" }, { atividadeId: "a2", tipo: "resposta", equipamentoId: "eq2A", itemId: "insuflamento", dados: { valor: 12, unidade: "°C" } },
      { atividadeId: "a2", tipo: "foto", equipamentoId: "eq2A", dados: { dataUrl: FOTO, clientId: "foto-a2-dreno", itemId: "dreno" } });
    await c.subir();
    expect(await concluir({})).toBe("Preencha o resumo da conclusão para concluir a atividade.");
    expect(await concluir({ resumo: "Feita" })).toContain("Materiais: confirme");
    await c.gravar({ atividadeId: "a2", tipo: "semMaterial", dados: { marcar: true } });
    expect(await concluir({ resumo: "Feita" })).toMatch(/foto/i);
    await c.gravar(...["ANTES", "ANTES", "ANTES", "DEPOIS"].map((momento, i) => ({ atividadeId: "a2", tipo: "foto", equipamentoId: "eq2A", dados: { dataUrl: FOTO, clientId: `foto-a2-${i}`, momento } })));
    const falta = await concluir({ resumo: "Feita" });
    expect(falta).toContain("Pressão de alta");
    expect(falta).toContain("Estado do suporte");
    expect((await d.noBanco(2)).atividade.status).toBe("EM_ANDAMENTO");
  });
});
