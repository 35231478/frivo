import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { decodificarDataUrl, type ArquivoValidado } from "@/lib/anexos-server";
import { camposDoArquivo, criarComArquivo, guardar, type LinhaArquivo } from "@/lib/arquivos/servidor";
import { diferencas } from "@/lib/auditoria/trilha";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { nomeNoTermo, TIPOS_ADITIVO, type AditivoEntrada, type AditivoParaVer, type EquipamentoDoTermo, type TipoAditivo } from "@/lib/contratos/aditivos";
import { contratoPublico } from "@/lib/contratos/publico-server";
import { ErroDocumento } from "@/lib/documentos-empresa/servidor";
import { diaCivilDeChave } from "@/lib/fuso";

type Quem = { empresaId: string; usuarioId: string };
const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const num = (v: unknown) => (v == null ? null : Number(v));
const data = (v: string | null) => (v ? diaCivilDeChave(v) : null);

/** Os termos do contrato, na ordem em que passaram a valer (o mais novo primeiro) */
export async function listarAditivos(empresaId: string, contratoId: string): Promise<AditivoParaVer[]> {
  const l = await prisma.contratoAditivo.findMany({
    where: { empresaId, contratoId }, orderBy: [{ valeDesde: "desc" }, { criadoEm: "desc" }],
    select: { id: true, numero: true, tipo: true, assinadoEm: true, valeDesde: true, dataFimAnterior: true, dataFimNova: true, valorAnterior: true, valorNovo: true, equipamentos: true, motivo: true, arquivoNome: true },
  });
  return l.map((a) => ({
    ...a, tipo: a.tipo as TipoAditivo, assinadoEm: dia(a.assinadoEm), valeDesde: dia(a.valeDesde)!, dataFimAnterior: dia(a.dataFimAnterior), dataFimNova: dia(a.dataFimNova),
    valorAnterior: num(a.valorAnterior), valorNovo: num(a.valorNovo), equipamentos: (Array.isArray(a.equipamentos) ? a.equipamentos : []) as unknown as EquipamentoDoTermo[],
  }));
}

/** Os termos para a ficha do contrato. null = contrato particular: nada aparece */
export async function aditivosParaVer(empresaId: string, c: { id: string; cliente: { orgaoPublico: boolean } }): Promise<AditivoParaVer[] | null> {
  return (await contratoPublico(empresaId, c.id, c.cliente)) ? listarAditivos(empresaId, c.id) : null;
}

async function contratoDoTermo(empresaId: string, contratoId: string) {
  const c = await prisma.contrato.findFirst({ where: { id: contratoId, empresaId }, select: { id: true, numero: true, clienteId: true, cliente: { select: { orgaoPublico: true } } } });
  if (!c) throw new ErroDocumento("Contrato não encontrado. Atualize a página.", 404);
  return c;
}

/** O nome do equipamento fica gravado no termo: o que foi assinado não muda se a ficha mudar. Só equipamento do cliente */
async function equipamentosDoTermo(empresaId: string, clienteId: string, l: AditivoEntrada["equipamentos"], jaNoTermo: EquipamentoDoTermo[] = []): Promise<EquipamentoDoTermo[]> {
  const unicos = [...new Map(l.map((e) => [e.equipamentoId, e])).values()];
  if (!unicos.length) return [];
  const nomes = new Map((await prisma.equipamento.findMany({ where: { empresaId, id: { in: unicos.map((e) => e.equipamentoId) }, unidade: { clienteId } }, select: { id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, tipoEquipamento: { select: { nome: true } }, unidade: { select: { nome: true } } } }))
    .map((e) => [e.id, nomeNoTermo(e)]));
  // O que já estava no termo fica, mesmo que o equipamento tenha sido excluído depois
  for (const e of jaNoTermo) nomes.set(e.equipamentoId, e.nome);
  if (unicos.some((e) => !nomes.has(e.equipamentoId))) throw new ErroDocumento("Equipamento não encontrado neste cliente. Atualize a página.", 400, { equipamentos: "Equipamento não encontrado neste cliente." });
  return unicos.map((e) => ({ equipamentoId: e.equipamentoId, nome: nomes.get(e.equipamentoId)!, movimento: e.movimento }));
}

async function camposArquivo(empresaId: string, arquivo: ArquivoValidado | null) {
  if (!arquivo) return { g: null, campos: {} };
  const g = await guardar(empresaId, "contrato-publico", decodificarDataUrl(arquivo.conteudo) ?? new Uint8Array(), arquivo.tipo);
  return { g: g.ok ? g : null, campos: { arquivoNome: arquivo.nome.slice(0, 200), arquivoTipo: arquivo.tipo, arquivoTamanho: arquivo.tamanho, ...camposDoArquivo(g, arquivo.conteudo) } };
}

const colunas = (d: AditivoEntrada) => ({
  numero: d.numero, tipo: d.tipo, motivo: d.motivo, valorAnterior: d.valorAnterior, valorNovo: d.valorNovo,
  assinadoEm: data(d.assinadoEm), valeDesde: diaCivilDeChave(d.valeDesde)!, dataFimAnterior: data(d.dataFimAnterior), dataFimNova: data(d.dataFimNova),
});

export async function criarAditivo(q: Quem, contratoId: string, d: AditivoEntrada, arquivo: ArquivoValidado | null): Promise<{ id: string }> {
  const c = await contratoDoTermo(q.empresaId, contratoId);
  if (!(await contratoPublico(q.empresaId, c.id, c.cliente))) throw new ErroDocumento("O termo aditivo é só do contrato com órgão público ou Sistema S.", 409);
  const equipamentos = await equipamentosDoTermo(q.empresaId, c.clienteId, d.equipamentos);
  const { g, campos } = await camposArquivo(q.empresaId, arquivo);
  const novo = await criarComArquivo([g], () => prisma.contratoAditivo.create({
    data: { empresaId: q.empresaId, contratoId, criadoPorId: q.usuarioId, ...colunas(d), equipamentos: equipamentos as unknown as Prisma.InputJsonValue, ...campos }, select: { id: true },
  }));
  await registrarTrilha({ ...q, grupo: "CONTRATO", acao: "Registrou o termo", nome: `${d.numero}, contrato ${c.numero}`, mudancas: [TIPOS_ADITIVO[d.tipo]] });
  return novo;
}

export async function editarAditivo(q: Quem, contratoId: string, id: string, d: AditivoEntrada, arquivo: ArquivoValidado | null): Promise<void> {
  const c = await contratoDoTermo(q.empresaId, contratoId);
  const antes = await prisma.contratoAditivo.findFirst({ where: { id, contratoId, empresaId: q.empresaId } });
  if (!antes) throw new ErroDocumento("Termo não encontrado. Atualize a página.", 404);
  const equipamentos = await equipamentosDoTermo(q.empresaId, c.clienteId, d.equipamentos, (Array.isArray(antes.equipamentos) ? antes.equipamentos : []) as unknown as EquipamentoDoTermo[]);
  const { g, campos } = await camposArquivo(q.empresaId, arquivo);
  await criarComArquivo([g], () => prisma.contratoAditivo.update({ where: { id }, data: { ...colunas(d), equipamentos: equipamentos as unknown as Prisma.InputJsonValue, ...campos } }));
  const mudancas = diferencas([
    { key: "numero", label: "Número" }, { key: "tipo", label: "Tipo" }, { key: "assinadoEm", label: "Assinado em", formato: "data" }, { key: "valeDesde", label: "Vale desde", formato: "data" },
    { key: "dataFimAnterior", label: "Término anterior", formato: "data" }, { key: "dataFimNova", label: "Novo término", formato: "data" },
    { key: "valorAnterior", label: "Valor anterior", formato: "moeda" }, { key: "valorNovo", label: "Novo valor", formato: "moeda" },
  ], { ...antes, tipo: TIPOS_ADITIVO[antes.tipo as TipoAditivo] ?? antes.tipo }, { ...colunas(d), tipo: TIPOS_ADITIVO[d.tipo] });
  await registrarTrilha({ ...q, grupo: "CONTRATO", acao: "Editou o termo", nome: `${d.numero}, contrato ${c.numero}`, mudancas: [...mudancas, ...(arquivo ? ["Arquivo trocado"] : [])] });
}

export async function excluirAditivo(q: Quem, contratoId: string, id: string): Promise<void> {
  const c = await contratoDoTermo(q.empresaId, contratoId);
  const a = await prisma.contratoAditivo.findFirst({ where: { id, contratoId, empresaId: q.empresaId }, select: { numero: true } });
  if (!a) throw new ErroDocumento("Termo não encontrado. Atualize a página.", 404);
  await prisma.contratoAditivo.deleteMany({ where: { id, empresaId: q.empresaId } });
  await registrarTrilha({ ...q, grupo: "CONTRATO", acao: "Excluiu o termo", nome: `${a.numero}, contrato ${c.numero}` });
}

export const arquivoDoAditivo = async (empresaId: string, contratoId: string, id: string): Promise<(LinhaArquivo & { nome: string; tamanho: number | null }) | null> => {
  const e = await prisma.contratoAditivo.findFirst({ where: { id, contratoId, empresaId, arquivoNome: { not: null } }, select: { arquivoNome: true, arquivoTipo: true, arquivoTamanho: true, conteudo: true, chaveArquivo: true } });
  return e && { nome: e.arquivoNome!, tipo: e.arquivoTipo, tamanho: e.arquivoTamanho, conteudo: e.conteudo, chaveArquivo: e.chaveArquivo };
};
