/**
 * O DOCUMENTO DE UM LOCAL SÓ (segundo ano do plano, assunto 5): o plano que cobre vários locais é um só, e a fiscalização
 * chega em um deles. O recorte deixa no documento e no relatório do mês o endereço, os equipamentos, o cronograma, as
 * manutenções, os ambientes, as ocorrências e o laudo daquele local, e diz que o plano cobre os outros. O responsável
 * técnico, a ART, a vigência e o texto técnico são os do plano inteiro.
 */
import { equipamentoNoItem } from "@/lib/pmoc-cronograma";
import { equipamentosDoAmbiente } from "@/lib/pmoc-ambientes";
import { resumoDosLocais } from "@/lib/pmoc";
import type { DadosDocumento } from "@/lib/pmoc-documento";

/** O "?local=" das rotas: null = o plano inteiro. O local que o plano não cobre não vira o plano inteiro: a rota responde 404 */
export const localPedido = (v: string | null | undefined): string | null => v?.trim() || null;

/** Os dados só do local, ou dos locais (null = o plano não cobre equipamento nenhum neles). Com todos os locais do plano, volta igual */
export function recortarPorLocal(d: DadosDocumento, locais: string | readonly string[]): DadosDocumento | null {
  const pedidos = new Set(typeof locais === "string" ? [locais] : locais);
  const nele = <T extends { unidadeId: string }>(xs: T[]) => xs.filter((e) => pedidos.has(e.unidadeId));
  const equipamentos = nele(d.equipamentos), ativos = equipamentos.filter((e) => e.ativo);
  if (!ativos.length) return null;
  const total = new Set(d.equipamentos.filter((e) => e.ativo).map((e) => e.unidadeId)).size, meus = [...new Map(ativos.map((e) => [e.unidadeId, e.unidadeNome ?? ""]))];
  if (meus.length === total) return d;
  const retirados = nele(d.retirados ?? []), ids = new Set([...equipamentos, ...retirados].map((e) => e.id));
  const doEstado = d.estado.equipamentos.filter((e) => ids.has(e.id)), execucoes = d.estado.execucoes.filter((x) => ids.has(x.equipamentoId));
  const usados = new Set(execucoes.map((x) => x.cronogramaId));
  const itens = d.estado.itens.filter((i) => usados.has(i.id) || doEstado.some((e) => e.ativo && equipamentoNoItem(i, e, d.estado.tipos)));
  const unidades = meus.map(([id, nome]) => d.locais?.find((l) => l.id === id) ?? { nome });
  return {
    ...d, unidade: unidades[0], locais: unidades, equipamentos, retirados,
    estado: { ...d.estado, itens, equipamentos: doEstado, execucoes },
    ...(d.laudos ? { laudos: d.laudos.filter((l) => !!l.unidadeId && pedidos.has(l.unidadeId)) } : {}),
    ...(d.ambientes ? { ambientes: d.ambientes.filter((a) => equipamentosDoAmbiente(a, ativos).length > 0) } : {}),
    // A ocorrência sem equipamento não diz de que local é: vai em todos
    ...(d.ocorrencias ? { ocorrencias: d.ocorrencias.filter((o) => !o.equipamento || !o.equipamento.unidadeId || pedidos.has(o.equipamento.unidadeId)) } : {}),
    recorte: { local: resumoDosLocais(unidades.map((u) => u.nome)), n: meus.length, total },
  };
}
