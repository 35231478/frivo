/**
 * A prova da Frivo IA lendo os formulários: os checklists e um formulário do equipamento sobre a semente da Fase 7
 * (helpers/prova-ia/semente: Gelo Bom, "agora" = terça, 15/12/2026, 10:00). Tudo fictício.
 *
 * Grava nas tabelas de hoje e o teste roda a cópia de produção (prisma/sql/2027-07-01_formularios_copia/2-copia.sql):
 * depois dela a Gelo Bom lê o modelo novo, como as empresas em produção.
 *
 * Visitas com checklist (cada uma respondida no dia dela, às 10:00):
 *  - Split UTI (Hospital): OS-101 05/11 Rafael, OS-102 28/11 Rafaela, OS-103 15/12 Rafael; dreno em Atenção e sucção
 *    baixa nas três; a visita cancelada de 14/12 e o Split recepção sem vínculo na OS-103 não contam;
 *  - Câmara fria (Padaria): OS-116 20/11 e OS-104 09/12, Ana; vedação em Atenção e temperatura alta nas duas;
 *  - Cassete salão (Restaurante): OS-107 11/12 Rafaela, tudo OK; OS-117 14/12 Rafael, filtro em Atenção e sucção baixa;
 *  - Split recepção (Hospital): OS-113 02/12 Ana, corrente alta e o formulário "Inspeção do gabinete" em Atenção;
 *  - Self mercearia (Bom Preço): OS-115 10/10 e OS-114 03/12, Bruno; correia em Atenção nas duas (OS do vendedor);
 *  - na OS-103 (Corretiva) o mesmo formulário em Atenção: o vínculo é só da Preventiva, mas o respondido continua na OS (#1462);
 *  - Frio Norte (outra empresa): um filtro SIGILOSO em Atenção que nunca pode aparecer.
 */
import { dia, hora } from "./semente";

/** O dia de cada visita (todas as respostas da visita são desse dia) */
export const VISITAS: Record<string, string> = {
  a101: "2026-11-05", a102: "2026-11-28", a103: "2026-12-15", a103c: "2026-12-14", a104: "2026-12-09", a107: "2026-12-11",
  a113: "2026-12-02", a114: "2026-12-03", a115: "2026-10-10", a116: "2026-11-20", a117: "2026-12-14", ax: "2026-12-10",
};

export async function semearFormularios(prisma: any) {
  await prisma.usuario.createMany({ data: [
    { id: "u-vend", empresaId: "e1", nome: "Caio Vendas", email: "caio@gelobom.exemplo", senha: "x", role: "OPERADOR" },
    { id: "u-semos", empresaId: "e1", nome: "Rita Contas", email: "rita@gelobom.exemplo", senha: "x", role: "OPERADOR" },
  ] });
  await prisma.tipoOs.createMany({ data: [
    { id: "to-prev", empresaId: "e1", nome: "Preventiva", checklistGeral: true },
    { id: "to-corr", empresaId: "e1", nome: "Corretiva", checklistGeral: true },
    { id: "to-x", empresaId: "e2", nome: "Preventiva", checklistGeral: true },
  ] });
  await prisma.tipoEquipamentoCustom.createMany({ data: [
    { id: "te-split", empresaId: "e1", nome: "Split" },
    { id: "te-camara", empresaId: "e1", nome: "Câmara fria" },
    { id: "te-self", empresaId: "e1", nome: "Self contained" },
    { id: "te-x", empresaId: "e2", nome: "Split" },
  ] });
  const tipo = (ids: string[], tipoEquipamentoId: string) => prisma.equipamento.updateMany({ where: { id: { in: ids } }, data: { tipoEquipamentoId } });
  await tipo(["eq1", "eq2", "eq4", "eq6"], "te-split");
  await tipo(["eq3"], "te-camara");
  await tipo(["eq5"], "te-self");
  await tipo(["eqx"], "te-x");

  const ok = (id: string, tipoEquipamentoId: string, texto: string, ordem: number, empresaId = "e1") => ({ id, empresaId, tipoEquipamentoId, texto, ordem });
  const med = (id: string, tipoEquipamentoId: string, texto: string, ordem: number, unidade: string, valorMin: number | null, valorMax: number | null, grandeza?: string) =>
    ({ id, empresaId: "e1", tipoEquipamentoId, texto, ordem, tipoResposta: "MEDICAO", unidade, valorMin, valorMax, ...(grandeza && { grandeza }) });
  await prisma.checklistTipoItem.createMany({ data: [
    ok("s1", "te-split", "Filtro limpo", 1),
    ok("s2", "te-split", "Dreno desobstruído", 2),
    med("s3", "te-split", "Pressão de sucção", 3, "psi", 115, 140, "SUCCAO"),
    med("s4", "te-split", "Corrente do compressor", 4, "A", null, 12, "CORRENTE_COMPRESSOR"),
    med("s5", "te-split", "Temperatura de insuflamento", 5, "°C", 10, 16, "INSUFLAMENTO"),
    ok("k1", "te-camara", "Vedação da porta", 1),
    med("k2", "te-camara", "Pressão de descarga", 2, "psi", 250, 350, "DESCARGA"),
    med("k3", "te-camara", "Temperatura interna", 3, "°C", -2, 4),
    ok("f1", "te-self", "Correia do ventilador", 1),
    med("f2", "te-self", "Pressão de sucção", 2, "psi", 60, 80, "SUCCAO"),
    ok("x1", "te-x", "Filtro SIGILOSO", 1, "e2"),
  ] });

  // As OS novas (OS-114 e OS-115 são do vendedor: "ver só os próprios" mostra só elas)
  const os = (id: string, numero: string, clienteId: string, unidadeId: string, equipamentoId: string, criadoPorId = "u-dono") =>
    ({ id, empresaId: "e1", numero, clienteId, unidadeId, equipamentoId, criadoPorId, descricao: `Preventiva ${numero}`, status: "CONCLUIDA" });
  await prisma.ordemServico.createMany({ data: [
    os("o113", "OS-113", "c1", "un1", "eq1"),
    os("o114", "OS-114", "c6", "un6", "eq5", "u-vend"),
    os("o115", "OS-115", "c6", "un6", "eq5", "u-vend"),
    os("o116", "OS-116", "c2", "un2", "eq3"),
    os("o117", "OS-117", "c8", "un8", "eq6"),
  ] });
  const at = (id: string, ordemServicoId: string, tecnicoId: string, tipoOsId: string, status = "CONCLUIDA") =>
    ({ id, empresaId: "e1", ordemServicoId, tecnicoId, tipoOsId, dataAgendada: hora(`${VISITAS[id]}T08:00`), status, titulo: tipoOsId === "to-prev" ? "Preventiva" : "Corretiva" });
  await prisma.atividadeOs.createMany({ data: [
    at("a113", "o113", "t3", "to-prev"), at("a114", "o114", "t4", "to-prev"), at("a115", "o115", "t4", "to-prev"),
    at("a116", "o116", "t3", "to-prev"), at("a117", "o117", "t1", "to-prev"),
    // a visita cancelada da OS-103: as respostas dela não aparecem na tela
    at("a103c", "o103", "t1", "to-corr", "CANCELADA"),
  ] });
  for (const [ids, tipoOsId] of [[["a101", "a102", "a103", "a104"], "to-corr"], [["a107"], "to-prev"]] as const)
    await prisma.atividadeOs.updateMany({ where: { id: { in: [...ids] } }, data: { tipoOsId } });
  await prisma.atividadeOs.update({ where: { id: "ax" }, data: { tipoOsId: "to-x" } });
  await prisma.atividadeEquipamento.createMany({ data: [
    { atividadeId: "a113", equipamentoId: "eq1" }, { atividadeId: "a114", equipamentoId: "eq5" }, { atividadeId: "a115", equipamentoId: "eq5" },
    { atividadeId: "a116", equipamentoId: "eq3" }, { atividadeId: "a117", equipamentoId: "eq6" }, { atividadeId: "a103c", equipamentoId: "eq2" },
    { atividadeId: "ax", equipamentoId: "eqx" },
  ] });

  // As respostas: status nos itens de OK/Atenção, número nas medições (fora da faixa conforme o item)
  const ITENS: Record<string, { texto: string; unidade?: string; min?: number | null; max?: number | null }> = {
    s1: { texto: "Filtro limpo" }, s2: { texto: "Dreno desobstruído" },
    s3: { texto: "Pressão de sucção", unidade: "psi", min: 115, max: 140 }, s4: { texto: "Corrente do compressor", unidade: "A", min: null, max: 12 },
    s5: { texto: "Temperatura de insuflamento", unidade: "°C", min: 10, max: 16 },
    k1: { texto: "Vedação da porta" }, k2: { texto: "Pressão de descarga", unidade: "psi", min: 250, max: 350 }, k3: { texto: "Temperatura interna", unidade: "°C", min: -2, max: 4 },
    f1: { texto: "Correia do ventilador" }, f2: { texto: "Pressão de sucção", unidade: "psi", min: 60, max: 80 },
    x1: { texto: "Filtro SIGILOSO" },
  };
  let n = 0;
  const r = (atividadeId: string, equipamentoId: string, itemId: string, resposta: string | number, empresaId = "e1") => {
    const it = ITENS[itemId];
    const quando = hora(`${VISITAS[atividadeId]}T10:00`);
    const base = { id: `cr${++n}`, empresaId, atividadeId, equipamentoId, itemId, textoItem: it.texto, respondidoEm: quando };
    if (typeof resposta === "string") return { ...base, status: resposta };
    const fora = (it.min != null && resposta < it.min) || (it.max != null && resposta > it.max);
    return { ...base, valor: resposta, unidade: it.unidade, faixaMin: it.min ?? null, faixaMax: it.max ?? null, foraDaFaixa: fora };
  };
  await prisma.checklistResposta.createMany({ data: [
    // Split UTI (eq2)
    r("a101", "eq2", "s1", "OK"), r("a101", "eq2", "s2", "ATENCAO"), r("a101", "eq2", "s3", 98), r("a101", "eq2", "s4", 10.5), r("a101", "eq2", "s5", 13),
    r("a102", "eq2", "s1", "ATENCAO"), r("a102", "eq2", "s2", "ATENCAO"), r("a102", "eq2", "s3", 102), r("a102", "eq2", "s4", 11), r("a102", "eq2", "s5", 18),
    r("a103", "eq2", "s1", "OK"), r("a103", "eq2", "s2", "ATENCAO"), r("a103", "eq2", "s3", 95), r("a103", "eq2", "s4", 12.8), r("a103", "eq2", "s5", 14),
    r("a103c", "eq2", "s1", "ATENCAO"),
    // Split recepção respondido na OS-103 sem estar ligado a ela: a tela não mostra
    r("a103", "eq1", "s1", "ATENCAO"),
    // Câmara fria (eq3)
    r("a116", "eq3", "k1", "ATENCAO"), r("a116", "eq3", "k2", 300), r("a116", "eq3", "k3", 5),
    r("a104", "eq3", "k1", "ATENCAO"), r("a104", "eq3", "k2", 380), r("a104", "eq3", "k3", 6),
    // Cassete salão (eq6)
    r("a107", "eq6", "s1", "OK"), r("a107", "eq6", "s2", "OK"), r("a107", "eq6", "s3", 120), r("a107", "eq6", "s4", 9), r("a107", "eq6", "s5", 12),
    r("a117", "eq6", "s1", "ATENCAO"), r("a117", "eq6", "s2", "OK"), r("a117", "eq6", "s3", 112), r("a117", "eq6", "s4", 8), r("a117", "eq6", "s5", 11),
    // Split recepção (eq1)
    r("a113", "eq1", "s1", "OK"), r("a113", "eq1", "s2", "OK"), r("a113", "eq1", "s3", 130), r("a113", "eq1", "s4", 13.5), r("a113", "eq1", "s5", 11),
    // Self mercearia (eq5)
    r("a115", "eq5", "f1", "ATENCAO"), r("a115", "eq5", "f2", 70),
    r("a114", "eq5", "f1", "ATENCAO"), r("a114", "eq5", "f2", 55),
    // Frio Norte: nunca aparece
    r("ax", "eqx", "x1", "ATENCAO", "e2"),
  ] });

  // O formulário do equipamento (configurável), ligado ao Split na Preventiva
  await prisma.formularioTemplate.create({ data: {
    id: "fi", empresaId: "e1", nome: "Inspeção do gabinete",
    campos: { create: [{ id: "fi1", label: "Gabinete sem ferrugem", tipo: "SELECAO_UNICA", ordem: 1, opcoes: ["OK", "Atenção", "Não se aplica"] }] },
  } });
  await prisma.formTypeMapping.create({ data: { empresaId: "e1", tipoEquipamentoId: "te-split", tipoOsId: "to-prev", formularioTemplateId: "fi" } });
  await prisma.respostaFormularioEquipamento.createMany({ data: [
    { id: "rf1", empresaId: "e1", atividadeId: "a113", equipamentoId: "eq1", formularioId: "fi", campoId: "fi1", resposta: "Atenção", respondidoEm: hora("2026-12-02T10:05") },
    // na Corretiva o formulário não está vinculado: o respondido continua na aba (#1462)
    { id: "rf2", empresaId: "e1", atividadeId: "a103", equipamentoId: "eq2", formularioId: "fi", campoId: "fi1", resposta: "Atenção", respondidoEm: hora("2026-12-15T10:05") },
  ] });
  void dia;
}
