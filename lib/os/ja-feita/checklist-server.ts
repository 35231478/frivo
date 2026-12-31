/**
 * OS DO QUE JÁ FOI FEITO: o checklist que a OS terá, antes de ela existir, com o que a fala responde. Só lê.
 * O modelo de cada tipo, os itens e o formulário vêm das mesmas funções da execução (lib/execucao/dados); as respostas
 * propostas, do Contar o que foi feito.
 */
import { prisma } from "@/lib/prisma";
import { itensDoLado } from "@/lib/checklist/lado-unidade";
import { ladosDosEquipamentos } from "@/lib/checklist/lado-unidade-server";
import { modelosDaAtividade } from "@/lib/checklist/modelos-server";
import { tipoDoItem } from "@/lib/checklist/tipo";
import { itemNaFaixaDoEquipamento } from "@/lib/equipamento/temperatura";
import { SELECT_EQUIP_EXECUCAO, apresentarEquipamento } from "@/lib/execucao/dados";
import { itensDoChecklist } from "@/lib/formularios/checklist-novo";
import { vinculosDaAtividade } from "@/lib/formularios/da-atividade-server";
import { comFormularios } from "@/lib/formularios/modelo-novo";
import { itensDoPerfil, perfilDoTipoOs } from "@/lib/os/perfil-tipo-os";
import { contextoContar, type EquipamentoParaContar } from "@/lib/tecnico/contar";
import type { ContextoContar, EquipamentoContado, ResultadoContar } from "@/lib/ia/contar";

const numero = (v: { toNumber(): number } | number | null | undefined) => (v === null || v === undefined ? null : typeof v === "number" ? v : v.toNumber());

export async function contextoAntesDaOs(empresaId: string, p: { clienteId: string; tipoOsId: string; equipamentoIds: string[] }): Promise<ContextoContar> {
  const [tipoOs, equipamentos] = await Promise.all([
    prisma.tipoOs.findFirst({ where: { id: p.tipoOsId, empresaId }, select: { id: true, etapasEquipamento: true, abaMateriais: true, checklistGeral: true } }),
    prisma.equipamento.findMany({ where: { empresaId, id: { in: p.equipamentoIds }, ativo: true, unidade: { clienteId: p.clienteId } }, select: SELECT_EQUIP_EXECUCAO }),
  ]);
  if (!tipoOs || !equipamentos.length) return { equipamentos: [], atualId: null, pmoc: false };
  const tipoIds = [...new Set(equipamentos.flatMap((e) => (e.tipoEquipamentoId ? [e.tipoEquipamentoId] : [])))];
  // A atividade ainda não existe: um id que não é de ninguém, e nada é congelado
  const nova = { id: "", empresaId, tipoOsId: tipoOs.id, status: "AGENDADA", iniciadaEm: null, criadoEm: new Date() };
  const modelos = await modelosDaAtividade(nova, tipoIds, { congelar: false });
  const [todos, lados, forms] = await Promise.all([
    tipoIds.length ? itensDoChecklist(empresaId, modelos) : [],
    ladosDosEquipamentos(empresaId, equipamentos.map((e) => e.id)),
    vinculosDaAtividade(empresaId, "", tipoOs.id, tipoIds).then((v) => comFormularios(v, (ids) => prisma.formularioTemplate.findMany({
      where: { empresaId, id: { in: ids }, ativo: true },
      select: { id: true, campos: { where: { ativo: true }, orderBy: { ordem: "asc" }, select: { id: true, label: true, tipo: true, obrigatorio: true, opcoes: true, ativo: true } } },
    }))),
  ]);
  const itens = itensDoPerfil(todos, perfilDoTipoOs(tipoOs)).filter((i) => i.ativo);
  const ordem = (id: string) => p.equipamentoIds.indexOf(id);
  const eqs: EquipamentoParaContar[] = [...equipamentos].sort((a, b) => ordem(a.id) - ordem(b.id)).map((e) => {
    const form = forms.find((f) => f.tipoEquipamentoId === e.tipoEquipamentoId)?.formularioTemplate;
    return {
      equipamento: apresentarEquipamento(e), respostas: {},
      itens: itensDoLado(itens.filter((i) => i.tipoEquipamentoId === e.tipoEquipamentoId), lados.get(e.id) ?? null, () => false)
        .map((i) => itemNaFaixaDoEquipamento({ ...i, tipoResposta: tipoDoItem(i), valorMin: numero(i.valorMin), valorMax: numero(i.valorMax) }, e)),
      formulario: form ? { id: form.id, campos: form.campos, respostas: {} } : null,
    };
  });
  // Um só: a fala toda é dele, mesmo sem dizer qual
  return contextoContar(eqs, eqs.length === 1 ? eqs[0].equipamento.id : null, false);
}

/** Um por equipamento, na ordem do cartão: o que a fala não citou entra com todos os itens em "faltou falar" */
export function umPorEquipamento(c: ContextoContar, r: ResultadoContar): EquipamentoContado[] {
  return c.equipamentos.map((e) => r.equipamentos.find((x) => x.equipamentoId === e.id) ?? {
    equipamentoId: e.id, nome: e.nome, itens: [], campos: [], pecas: [], observacao: null, parado: null, tudoNormal: null, perguntas: [],
    faltam: e.itens.filter((i) => i.ativo).map((i) => ({ itemId: i.id, texto: i.texto, tipoResposta: i.tipoResposta, unidade: i.unidade })),
  });
}
