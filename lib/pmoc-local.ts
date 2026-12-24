/**
 * O DOCUMENTO DE UM LOCAL SÓ (segundo ano do plano, assunto 5): o plano que cobre vários locais é um só, e a fiscalização
 * chega em um deles. O recorte deixa no documento e no relatório do mês o endereço, os equipamentos, o cronograma, as
 * manutenções, os ambientes, as ocorrências e o laudo daquele local, e diz que o plano cobre os outros. O responsável
 * técnico, a ART, a vigência e o texto técnico são os do plano inteiro.
 */
import { equipamentoNoItem } from "@/lib/pmoc-cronograma";
import { equipamentosDoAmbiente } from "@/lib/pmoc-ambientes";
import type { DadosDocumento } from "@/lib/pmoc-documento";

/** O "?local=" das rotas: null = o plano inteiro. O local que o plano não cobre não vira o plano inteiro: a rota responde 404 */
export const localPedido = (v: string | null | undefined): string | null => v?.trim() || null;

/** Os dados só do local (null = o plano não cobre equipamento nenhum nele). O plano de um local só volta igual */
export function recortarPorLocal(d: DadosDocumento, unidadeId: string): DadosDocumento | null {
  const nele = <T extends { unidadeId: string }>(xs: T[]) => xs.filter((e) => e.unidadeId === unidadeId);
  const equipamentos = nele(d.equipamentos), ativos = equipamentos.filter((e) => e.ativo);
  if (!ativos.length) return null;
  const total = new Set(d.equipamentos.filter((e) => e.ativo).map((e) => e.unidadeId)).size;
  if (total === 1) return d;
  const retirados = nele(d.retirados ?? []), ids = new Set([...equipamentos, ...retirados].map((e) => e.id));
  const doEstado = d.estado.equipamentos.filter((e) => ids.has(e.id)), execucoes = d.estado.execucoes.filter((x) => ids.has(x.equipamentoId));
  const usados = new Set(execucoes.map((x) => x.cronogramaId));
  const itens = d.estado.itens.filter((i) => usados.has(i.id) || doEstado.some((e) => e.ativo && equipamentoNoItem(i, e, d.estado.tipos)));
  const unidade = d.locais?.find((l) => l.id === unidadeId) ?? { nome: ativos[0].unidadeNome ?? "" };
  return {
    ...d, unidade, locais: [unidade], equipamentos, retirados,
    estado: { ...d.estado, itens, equipamentos: doEstado, execucoes },
    ...(d.laudos ? { laudos: d.laudos.filter((l) => l.unidadeId === unidadeId) } : {}),
    ...(d.ambientes ? { ambientes: d.ambientes.filter((a) => equipamentosDoAmbiente(a, ativos).length > 0) } : {}),
    // A ocorrência sem equipamento não diz de que local é: vai em todos
    ...(d.ocorrencias ? { ocorrencias: d.ocorrencias.filter((o) => !o.equipamento || !o.equipamento.unidadeId || o.equipamento.unidadeId === unidadeId) } : {}),
    recorte: { local: unidade.nome, total },
  };
}
