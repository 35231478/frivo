/**
 * Tela central "Notas fiscais de serviço" — regras puras: período (mês ‹ › e intervalo, no relógio
 * de Brasília), filtros da URL, data da nota, `where` (período pela data fiscal, busca, situação,
 * ambiente) e as ações que cada status permite (nada de botão que não funciona).
 */
import { describe, expect, it } from "vitest";
import {
  acoesDaNota, acoesDeLeitura, AMBIENTES_FILTRO, faturasParaEmitir, whereAbertas, dataDaNota, GRUPOS_SITUACAO, hrefOrigem, lerFiltros, lerPeriodo, mesAtual, mesVizinho,
  motivoSemArquivo, rotuloMes, TOM_STATUS_NOTA, whereBusca, whereNotas, wherePeriodo,
} from "@/lib/nfse/central";

const agora = new Date("2026-10-29T12:00:00Z");
const iso = (d: Date | null) => d?.toISOString() ?? null;

describe("período", () => {
  it("padrão = mês corrente em Brasília (00:00 BRT = 03:00 UTC)", () => {
    const p = lerPeriodo({}, agora);
    expect([p.tipo, p.mes, p.rotulo, iso(p.gte), iso(p.lt)]).toEqual(["mes", "2026-10", "Outubro de 2026", "2026-10-01T03:00:00.000Z", "2026-11-01T03:00:00.000Z"]);
    // 1º/11 às 01:00 UTC ainda é 31/10 em Brasília
    expect(mesAtual(new Date("2026-11-01T01:00:00Z"))).toBe("2026-10");
    expect(mesAtual(new Date("2026-11-01T03:00:00Z"))).toBe("2026-11");
  });

  it("?mes=AAAA-MM; inválido = mês corrente; dezembro vira o ano", () => {
    const p = lerPeriodo({ mes: "2026-12" }, agora);
    expect([p.mes, iso(p.gte), iso(p.lt), p.rotulo]).toEqual(["2026-12", "2026-12-01T03:00:00.000Z", "2027-01-01T03:00:00.000Z", "Dezembro de 2026"]);
    for (const ruim of ["2026-13", "2026-00", "26-10", "2026-1", "abc"]) expect(lerPeriodo({ mes: ruim }, agora).mes).toBe("2026-10");
  });

  it("mês vizinho e rótulo", () => {
    expect([mesVizinho("2026-01", -1), mesVizinho("2026-12", 1), mesVizinho("2026-10", 1), mesVizinho("x", 1)]).toEqual(["2025-12", "2027-01", "2026-11", "x"]);
    expect([rotuloMes("2026-03"), rotuloMes("lixo")]).toEqual(["Março de 2026", "lixo"]);
  });

  it("intervalo personalizado (dias de Brasília, `ate` inclusivo) vence o mês; invertido é trocado", () => {
    const p = lerPeriodo({ de: "2026-10-05", ate: "2026-10-20", mes: "2026-01" }, agora);
    expect([p.tipo, p.mes, p.de, p.ate, iso(p.gte), iso(p.lt), p.rotulo]).toEqual(
      ["intervalo", null, "2026-10-05", "2026-10-20", "2026-10-05T03:00:00.000Z", "2026-10-21T03:00:00.000Z", "05/10/2026 a 20/10/2026"]);
    const t = lerPeriodo({ de: "2026-10-20", ate: "2026-10-05" }, agora);
    expect([t.de, t.ate]).toEqual(["2026-10-05", "2026-10-20"]);
  });

  it("só um lado do intervalo; datas que não existem são ignoradas", () => {
    expect(lerPeriodo({ de: "2026-10-05" }, agora)).toMatchObject({ tipo: "intervalo", lt: null, rotulo: "A partir de 05/10/2026" });
    expect(lerPeriodo({ ate: "2026-10-05" }, agora)).toMatchObject({ tipo: "intervalo", gte: null, rotulo: "Até 05/10/2026" });
    expect(lerPeriodo({ de: "2026-02-31", ate: "2026-13-01" }, agora)).toMatchObject({ tipo: "mes", mes: "2026-10" });
    expect(lerPeriodo({ de: "2026-02-31", ate: "2026-03-01" }, agora)).toMatchObject({ tipo: "intervalo", de: null, ate: "2026-03-01" });
  });
});

describe("filtros da URL", () => {
  it("situação e ambiente só da lista; busca aparada e limitada; paginação do padrão", () => {
    expect(lerFiltros({ situacao: "falha", ambiente: "PRODUCAO", q: "  Hospital  ", pagina: "2", por: "25" }, agora))
      .toMatchObject({ situacao: "falha", ambiente: "PRODUCAO", q: "Hospital", pagina: 2, porPagina: 25 });
    expect(lerFiltros({ situacao: "toString", ambiente: "prod", q: "x".repeat(300) }, agora))
      .toMatchObject({ situacao: null, ambiente: null, pagina: 1, porPagina: 50 });
    expect(lerFiltros({ q: "x".repeat(300) }, agora).q).toHaveLength(100);
    // A central aceita "Todo o período" (nota antiga): o seletor da lista oferece o atalho
    expect(lerFiltros({ periodo: "todos" }, agora).periodo.tipo).toBe("todos");
    expect([...AMBIENTES_FILTRO]).toEqual(["HOMOLOGACAO", "PRODUCAO"]);
  });

  it("grupos de situação dos cards", () => {
    expect(Object.fromEntries(Object.entries(GRUPOS_SITUACAO).map(([k, g]) => [k, [g.rotulo, [...g.status]]]))).toEqual({
      transmissao: ["Em transmissão", ["ENVIANDO", "PROCESSANDO"]],
      emitidas: ["Emitidas", ["CONCLUIDO"]],
      falha: ["Com falha", ["REJEITADO", "INTERROMPIDO"]],
      canceladas: ["Canceladas", ["CANCELADO"]],
    });
  });
});

describe("where", () => {
  const gte = new Date("2026-10-01T03:00:00Z"), lt = new Date("2026-11-01T03:00:00Z");

  it("período pela data fiscal: autorizada pela autorização; as outras pelo envio", () => {
    expect(wherePeriodo({ gte, lt })).toEqual({ OR: [{ autorizadaEm: { gte, lt } }, { autorizadaEm: null, criadoEm: { gte, lt } }] });
    expect(wherePeriodo({ gte, lt: null })).toEqual({ OR: [{ autorizadaEm: { gte } }, { autorizadaEm: null, criadoEm: { gte } }] });
    expect(wherePeriodo({ gte: null, lt: null })).toEqual({});
    expect(dataDaNota({ autorizadaEm: "2026-10-02", criadoEm: "2026-09-30" })).toBe("2026-10-02");
    expect(dataDaNota({ autorizadaEm: null, criadoEm: "2026-09-30" })).toBe("2026-09-30");
  });

  it("busca: número, tomador, OS, medição; CPF/CNPJ só com 3+ dígitos (sem pontuação)", () => {
    expect(whereBusca("")).toEqual({});
    expect(whereBusca("Hosp").OR).toHaveLength(4);
    const b = whereBusca("60.701.190");
    expect(b.OR).toHaveLength(5);
    expect(b.OR![4]).toEqual({ tomadorCpfCnpj: { contains: "60701190" } });
    expect(whereBusca("12").OR).toHaveLength(4);
    expect(whereBusca("123").OR![4]).toEqual({ tomadorCpfCnpj: { contains: "123" } });
    expect(b.OR!.slice(0, 4)).toEqual([
      { numero: { contains: "60.701.190", mode: "insensitive" } },
      { tomadorNome: { contains: "60.701.190", mode: "insensitive" } },
      { medicao: { numero: { contains: "60.701.190", mode: "insensitive" } } },
      { ordemServico: { numero: { contains: "60.701.190", mode: "insensitive" } } },
    ]);
  });

  it("where completo: empresa + período + busca + situação + ambiente (a situação escolhida manda, sem excluir canceladas de novo)", () => {
    const f = lerFiltros({ situacao: "falha", ambiente: "HOMOLOGACAO", q: "x" }, agora);
    const w = whereNotas("e1", f);
    expect(w.empresaId).toBe("e1");
    expect(w.AND[2]).toEqual({ status: { in: ["REJEITADO", "INTERROMPIDO"] } });
    // Com uma situação escolhida, o corte de canceladas não entra (fica {}); o ambiente vem depois
    expect(w.AND[3]).toEqual({});
    expect(w.AND[4]).toEqual({ ambiente: "HOMOLOGACAO" });
    // Sem situação e sem "Mostrar cancelados": a lista esconde as canceladas por padrão
    expect(whereNotas("e1", lerFiltros({}, agora)).AND.slice(1)).toEqual([{}, {}, { status: { notIn: ["CANCELADO"] } }, {}]);
    // "Canceladas" (grupo) ou cancelados=1 trazem as canceladas de volta (sem o corte)
    expect(whereNotas("e1", lerFiltros({ situacao: "canceladas" }, agora)).AND.slice(1)).toEqual([{}, { status: { in: ["CANCELADO"] } }, {}, {}]);
    expect(whereNotas("e1", lerFiltros({ cancelados: "1" }, agora)).AND.slice(1)).toEqual([{}, {}, {}, {}]);
  });

  it("faturas em aberto: só na lista padrão ou na situação delas; ambiente, nº da NFS-e e RPS tiram", () => {
    const abertas = (sp: Record<string, string>) => whereAbertas("e1", lerFiltros(sp, agora));
    expect(abertas({})).toMatchObject({ empresaId: "e1", status: "PC_RECEBIDO" });
    expect(abertas({ situacao: "aberto", ambiente: "PRODUCAO" })).not.toBeNull(); // a nota ainda não existe: o ambiente não vale
    for (const sp of [{ situacao: "falha" }, { ambiente: "PRODUCAO" }, { numero: "10" }, { rps: "7" }] as Record<string, string>[]) expect(abertas(sp)).toBeNull();
    expect(abertas({ negociacao: "contrato" })!.AND).toContainEqual({ contratoId: { not: null } });
    expect(abertas({ negociacao: "avulsa" })!.AND).toContainEqual({ contratoId: null });
    expect(lerFiltros({ situacao: "inventada", negociacao: "outra" }, agora)).toMatchObject({ situacao: null, negociacao: null });
  });
});

describe("ações por nota", () => {
  const base = { medicaoId: "m1", ordemServicoId: null, temPdf: true, temXml: true };

  it("autorizada: PDF/XML (se o PlugNotas disponibilizou), cancelar (abre a janela de cancelamento); sem reconsultar nem reemitir", () => {
    expect(acoesDaNota({ ...base, status: "CONCLUIDO" })).toEqual({
      origem: "/financeiro/faturas/m1", contrato: null, pdf: true, xml: true, reconsultar: false, cancelar: true, reemitir: null, excluir: false, emitir: null, descartarRascunho: false, visualizarAberta: false, excluirAberta: false,
    });
    expect(acoesDaNota({ ...base, status: "CONCLUIDO", temPdf: false, temXml: false })).toMatchObject({ pdf: false, xml: false });
  });

  it("em transmissão: só reconsultar (sem arquivos, sem cancelar)", () => {
    for (const status of ["ENVIANDO", "PROCESSANDO"]) {
      expect(acoesDaNota({ ...base, status })).toMatchObject({ pdf: false, xml: false, reconsultar: true, cancelar: false, reemitir: null });
    }
  });

  it("rejeitada/interrompida: corrigir e reemitir pela medição (abre a emissão); sem medição, não", () => {
    for (const status of ["REJEITADO", "INTERROMPIDO"]) {
      expect(acoesDaNota({ ...base, status })).toMatchObject({ reemitir: "/financeiro/faturas/m1?nfse=emitir#nfse", reconsultar: false, cancelar: false, pdf: false, excluir: true });
    }
    expect(acoesDaNota({ ...base, medicaoId: null, status: "REJEITADO" }).reemitir).toBeNull();
  });

  it("cancelada: o PDF e o XML continuam para baixar; de resto, só ver e abrir a origem", () => {
    expect(acoesDaNota({ ...base, status: "CANCELADO" })).toEqual({ origem: "/financeiro/faturas/m1", contrato: null, pdf: true, xml: true, reconsultar: false, cancelar: false, reemitir: null, excluir: false, visualizarAberta: false, excluirAberta: false, emitir: null, descartarRascunho: false });
  });

  it("em aberto: emitir pela fatura; com rascunho, descartar; a seleção emite as em aberto e as com falha, uma vez por fatura", () => {
    const aberta = { ...base, status: "EM_ABERTO", temPdf: false, temXml: false };
    expect(acoesDaNota(aberta)).toMatchObject({ emitir: "/financeiro/faturas/m1?nfse=emitir#nfse", descartarRascunho: false, excluir: false, reemitir: null, pdf: false });
    expect(acoesDaNota({ ...aberta, temRascunho: true }).descartarRascunho).toBe(true);
    // Como no Conta Azul (linha 425): a pronta para envio tem Visualizar e Excluir; o somente leitura não exclui
    expect(acoesDaNota(aberta)).toMatchObject({ visualizarAberta: true, excluirAberta: true });
    expect(acoesDeLeitura(acoesDaNota(aberta)).excluirAberta).toBe(false);
    expect(faturasParaEmitir([
      { status: "EM_ABERTO", medicaoId: "m1" }, { status: "REJEITADO", medicaoId: "m1" }, { status: "INTERROMPIDO", medicaoId: "m2" },
      { status: "CONCLUIDO", medicaoId: "m3" }, { status: "CANCELADO", medicaoId: "m4" }, { status: "REJEITADO", medicaoId: null },
    ])).toEqual(["m1", "m2"]);
  });

  it("origem: a OS quando a nota partiu dela; senão a medição; sem nada, null", () => {
    expect(hrefOrigem({ medicaoId: "m1", ordemServicoId: "os1", origem: "OS" })).toBe("/ordens/os1");
    expect(hrefOrigem({ medicaoId: "m1", ordemServicoId: "os1", origem: "MEDICAO" })).toBe("/financeiro/faturas/m1");
    expect(hrefOrigem({ medicaoId: null, ordemServicoId: "os1", origem: "MEDICAO" })).toBe("/ordens/os1");
    expect(hrefOrigem({ medicaoId: null, ordemServicoId: null })).toBeNull();
  });

  it("dica do arquivo indisponível e a cor de cada status", () => {
    expect(motivoSemArquivo("PROCESSANDO", "pdf")).toBe("Disponível após a autorização da nota.");
    expect(motivoSemArquivo("CONCLUIDO", "pdf")).toBe("O PlugNotas ainda não disponibilizou o PDF desta nota.");
    expect(motivoSemArquivo("CONCLUIDO", "xml")).toBe("O PlugNotas ainda não disponibilizou o XML desta nota.");
    expect(TOM_STATUS_NOTA).toEqual({ EM_ABERTO: "previsto", ENVIANDO: "atencao", PROCESSANDO: "atencao", CONCLUIDO: "ok", REJEITADO: "atrasado", INTERROMPIDO: "atrasado", CANCELADO: "previsto" });
  });
});
