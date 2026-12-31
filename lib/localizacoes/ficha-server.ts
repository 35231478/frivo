import { prisma } from "@/lib/prisma";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { LABELS_STATUS_CONTRATO, LABELS_TIPO_CONTRATO } from "@/lib/utils";
import { anexosDoLocal, semTabela } from "@/lib/localizacoes/anexos-server";
import { conjuntoParaDesfazer } from "@/lib/clientes/inativar-conjunto-server";
import { textoDoConjunto } from "@/lib/clientes/inativar-conjunto";

export interface Vinculo { id: string; titulo: string; detalhe: string; href: string }
/** `total` conta todos; `itens` traz os primeiros */
export interface GrupoVinculos { id: "equipamentos" | "contratos" | "pmoc" | "projetos"; titulo: string; total: number; itens: Vinculo[]; hrefTodos: string | null }

/** Itens de cada grupo na aba Vínculos (o resto abre pela lista) */
const MAX_ITENS = 50;
const junta = (...partes: (string | null | undefined)[]) => partes.map((x) => (x ?? "").trim()).filter((x, i, todas) => x && todas.indexOf(x) === i).join(" · ");

/** O local com o cliente, os contatos, os vínculos que o perfil pode ver e os anexos. null = não é desta empresa */
export async function carregarLocal(empresaId: string, id: string, ve: Record<GrupoVinculos["id"], boolean>) {
  const local = await prisma.unidade.findFirst({
    where: { id, empresaId },
    include: { cliente: { select: {
      id: true, nome: true, nomeFantasia: true, ativo: true, endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true, telefone: true,
      contatosCliente: { where: { ativo: true }, orderBy: [{ principal: "desc" }, { nome: "asc" }], select: { id: true, nome: true, cargo: true, telefone: true, whatsapp: true, email: true, principal: true } },
    } } },
  });
  if (!local) return null;
  const { cliente: { contatosCliente, ...cliente }, ...unidade } = local;

  const [equipamentos, totalEquipamentos, contratos, pmocs, projetos, anexos, junto] = await Promise.all([
    ve.equipamentos ? prisma.equipamento.findMany({
      where: { empresaId, unidadeId: id, ativo: true }, orderBy: [{ nome: "asc" }, { marca: "asc" }, { modelo: "asc" }], take: MAX_ITENS,
      select: { id: true, nome: true, tipo: true, capacidade: true, marca: true, modelo: true, localizacao: true, setor: true, patrimonio: true, tipoEquipamento: { select: { nome: true } } },
    }) : [],
    ve.equipamentos ? prisma.equipamento.count({ where: { empresaId, unidadeId: id, ativo: true } }) : 0,
    ve.contratos ? prisma.contrato.findMany({
      where: { empresaId, unidades: { some: { unidadeId: id } } }, orderBy: { criadoEm: "desc" }, select: { id: true, numero: true, tipo: true, status: true },
    }) : [],
    ve.pmoc ? prisma.pmoc.findMany({ where: { empresaId, unidadeId: id, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }) : [],
    ve.projetos ? prisma.projeto.findMany({ where: { empresaId, unidadeId: id }, orderBy: { criadoEm: "desc" }, select: { id: true, numero: true, titulo: true } }) : [],
    anexosDoLocal(empresaId, id),
    local.ativo ? null : conjuntoParaDesfazer(empresaId, id).catch((e) => { if (semTabela(e)) return null; throw e; }),
  ]);

  const grupo = (g: GrupoVinculos["id"], titulo: string, itens: Vinculo[], total = itens.length, hrefTodos: string | null = null): GrupoVinculos[] =>
    ve[g] ? [{ id: g, titulo, total, itens: itens.slice(0, MAX_ITENS), hrefTodos }] : [];
  return {
    /** O que saiu junto com o local e o Desfazer reativa ("3 equipamentos e 1 plano em rascunho") */
    inativadoCom: junto && textoDoConjunto(junto.equipamentos.length, junto.planos.length),
    local: unidade, cliente, contatos: contatosCliente,
    vinculos: [
      ...grupo("equipamentos", "Equipamentos", equipamentos.map((e) => ({
        id: e.id, titulo: nomeDoEquipamento(e), detalhe: junta(e.setor, e.localizacao, e.patrimonio && `TAG ${e.patrimonio}`), href: `/equipamentos/${e.id}`,
      })), totalEquipamentos, `/equipamentos?cliente=${cliente.id}&unidade=${id}`),
      ...grupo("contratos", "Contratos", contratos.map((c) => ({ id: c.id, titulo: c.numero, detalhe: junta(LABELS_TIPO_CONTRATO[c.tipo], LABELS_STATUS_CONTRATO[c.status]), href: `/contratos/${c.id}` }))),
      ...grupo("pmoc", "PMOC", pmocs.map((p) => ({ id: p.id, titulo: p.nome, detalhe: "", href: `/pmoc/${p.id}` }))),
      ...grupo("projetos", "Obras", projetos.map((p) => ({ id: p.id, titulo: p.numero, detalhe: p.titulo, href: `/projetos/${p.id}` }))),
    ],
    /** null = o banco ainda não tem a tabela dos anexos do local */
    anexos: anexos?.map((a) => ({ ...a, criadoEm: a.criadoEm.toISOString() })) ?? null,
  };
}
export type DadosDoLocal = NonNullable<Awaited<ReturnType<typeof carregarLocal>>>;
