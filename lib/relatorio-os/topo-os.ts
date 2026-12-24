/**
 * O ALTO DO RELATÓRIO DA OS (24/12, OS com 18 equipamentos: o cliente rolava mais de 40 telas para achar o parado).
 * Puro. Sai do que já está no relatório, pelas mesmas regras do resumo por equipamento (lib/relatorio-os/
 * resumo-equipamentos); nada é inventado e nada sai de baixo:
 *  - a contagem por situação ("14 Normal, 3 Atenção, 1 Parado, 1 não atendido"), com mais de um equipamento;
 *  - "Fora do normal": cada equipamento em atenção ou parado, com o que foi encontrado, e os não atendidos;
 *  - "Para decidir": o que cada equipamento precisa e o próximo passo da conclusão;
 *  - o índice: todos os equipamentos, na ordem do relatório e por setor, com a situação. Só com mais de um.
 * Seção desligada em Configurações › Impressão da OS não volta pelo alto: `ve` diz o que está ligado.
 */
import { resumoDosEquipamentos, tituloDoEquipamento, type LinhaResumo } from "@/lib/relatorio-os/resumo-equipamentos";
import { PESO_SITUACAO, type SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import type { SecaoRelatorioId } from "@/lib/relatorio-os/config";
import type { RelatorioOsDados } from "@/lib/relatorio-os/dados";

/** Até tantos equipamentos em cada lista do alto; os demais ficam no índice, logo abaixo */
export const MAX_ITENS_TOPO = 6;
/** Até tantos achados de cada equipamento no alto (o que o técnico escreveu primeiro); todos continuam no equipamento */
export const MAX_ACHADOS_TOPO = 3;

export interface ItemTopo { id: string; onde: string; situacao: SituacaoEquipamento | null; textos: string[] }
export interface LinhaIndice { id: string; onde: string; equipamento: string; situacao: SituacaoEquipamento | null }
export interface TopoDaOs {
  /** Quantos em cada situação (sem os zeros), na ordem Normal, Atenção, Parado; vazio com um equipamento só */
  contagem: { situacao: SituacaoEquipamento; n: number }[];
  naoAtendidos: { id: string; onde: string }[];
  foraDoNormal: ItemTopo[];
  decidir: { id: string; onde: string; texto: string }[];
  /** O próximo passo de cada conclusão (o do escritório; em branco, o automático) */
  proximosPassos: string[];
  /** null = um equipamento só, ou nenhum: sem índice */
  indice: { setor: string | null; linhas: LinhaIndice[] }[] | null;
}

const maiuscula = (t: string) => t.charAt(0).toLocaleUpperCase("pt-BR") + t.slice(1);
const distintos = (xs: string[]) => [...new Set(xs)];

export function topoDaOs(d: Pick<RelatorioOsDados, "equipamentos" | "naoAtendidos" | "secoes">, ve: (s: SecaoRelatorioId) => boolean): TopoDaOs {
  // Só o que tem bloco embaixo: com a OS aberta, a visita por fazer ainda não está no relatório
  const comBloco = new Set(d.secoes.flatMap((s) => s.equipamentos.map((e) => e.id)));
  const blocos = ve("equipamentos") || ve("fotos") ? d.equipamentos.filter((b) => comBloco.has(b.id)) : [];
  const verSituacao = ve("situacaoEquipamento");
  const r = resumoDosEquipamentos(blocos, { verSituacao });
  const deId = new Map(r.linhas.map((l) => [l.id, l]));
  // Na ordem do relatório; a sala repetida (dois aparelhos no mesmo ambiente) leva a identificação junto
  const linhas = blocos.map((b) => deId.get(b.id)!);
  const nome = (l: LinhaResumo) => tituloDoEquipamento({ local: { principal: l.sala, complemento: null, unidade: null }, titulo: r.nomes[l.id] });
  const setores = distintos(linhas.map((l) => l.setor ?? ""));
  const varios = setores.filter(Boolean).length > 1;
  const onde = (l: LinhaResumo) => [nome(l), varios && l.setor].filter(Boolean).join(", ");

  // O que o técnico escreveu sobre o equipamento diz mais que o nome do item: vem primeiro
  const obs = new Map(blocos.map((b) => [b.id, new Set(b.observacoes.map((o) => o.trim()))]));
  const achados = (l: LinhaResumo) => [...l.encontrado].sort((a, b) => Number(obs.get(l.id)!.has(b)) - Number(obs.get(l.id)!.has(a))).slice(0, MAX_ACHADOS_TOPO);

  const defeito = verSituacao ? linhas.filter((l) => l.defeito).sort((a, b) => PESO_SITUACAO[a.situacao!] - PESO_SITUACAO[b.situacao!]) : [];
  const muitos = blocos.length > 1;
  return {
    contagem: muitos && verSituacao
      ? (["FUNCIONANDO", "COM_RESTRICAO", "PARADO"] as const).map((s) => ({ situacao: s, n: linhas.filter((l) => l.situacao === s).length })).filter((c) => c.n > 0)
      : [],
    naoAtendidos: ve("naoAtendidos") ? d.naoAtendidos.map((n) => ({ id: n.id, onde: n.local || n.titulo })) : [],
    foraDoNormal: defeito.map((l) => ({ id: l.id, onde: onde(l), situacao: l.situacao, textos: achados(l) })),
    decidir: linhas.flatMap((l) => (l.precisa ? [{ id: l.id, onde: onde(l), texto: l.precisa }] : [])),
    proximosPassos: ve("conclusao") ? distintos(d.secoes.map((s) => (s.conclusao?.proximoPasso ?? "").trim()).filter(Boolean)).map(maiuscula) : [],
    indice: muitos
      ? (varios ? setores.sort((a, b) => Number(!a) - Number(!b)) : [null]).map((s) => ({
          setor: s || null,
          linhas: linhas.filter((l) => s === null || (l.setor ?? "") === s).map((l) => ({ id: l.id, onde: nome(l), equipamento: l.equipamento, situacao: l.situacao })),
        }))
      : null,
  };
}
