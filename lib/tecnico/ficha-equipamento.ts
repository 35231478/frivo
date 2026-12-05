/**
 * T3 (7, campo 05/12): a FICHA do equipamento em leitura, dentro da OS — o que o aparelho já tem do equipamento,
 * sem depender de sinal. Módulo PURO (aparelho e testes).
 */
import { formatarCapacidade } from "@/lib/equipamento-descricao";
import { internasLigadas, textoExterna } from "@/lib/equipamento-externa";
import { seloGarantia } from "@/lib/tecnico/garantia";
import type { EquipamentoInfo } from "@/lib/tecnico/offline/tipos";

export interface LinhaFicha { chave: string; rotulo: string; valor: string }

const txt = (v: string | null | undefined) => (v ?? "").trim();

/** A marca que vai na linha da lista e no topo (retrato antigo, sem o campo: nada) */
export const marcaDoEquipamento = (e: Pick<EquipamentoInfo, "marca">): string | null => txt(e.marca) || null;

/**
 * As linhas da ficha, na ordem do ofício (o que é, como se identifica, onde está). Campo vazio não aparece.
 * T3 (17): por último a unidade externa — a do mesmo cadastro (split 1 para 1), a condensadora a que ele está ligado
 * e, se ele É a condensadora, as internas ligadas a ele. `conhecidos` = o que o aparelho tem da unidade e da OS.
 */
export function linhasDaFicha(e: EquipamentoInfo, qr?: string | null, conhecidos: readonly EquipamentoInfo[] = []): LinhaFicha[] {
  const ligadaA = e.ligadaAId ? conhecidos.find((c) => c.id === e.ligadaAId) : null;
  const vistos = new Set<string>();
  const internas = internasLigadas(e.id, conhecidos.filter((c) => !vistos.has(c.id) && vistos.add(c.id)));
  const linhas: [string, string, string | null | undefined][] = [
    ["tipo", "Tipo", e.tipo?.nome],
    ["marca", "Marca", e.marca],
    ["modelo", "Modelo", e.modelo],
    ["capacidade", "Capacidade", formatarCapacidade(e.capacidade)],
    ["serie", "Nº de série", e.numeroSerie],
    ["tag", "TAG", e.tag],
    ["qr", "QR", qr],
    // Retrato antigo (sem ambiente e setor separados): o local como veio
    ...(e.ambiente !== undefined || e.setor !== undefined
      ? ([["ambiente", "Ambiente", e.ambiente], ["setor", "Setor", e.setor]] as [string, string, string | null | undefined][])
      : ([["local", "Local", e.local]] as [string, string, string | null | undefined][])),
    ["unidade", "Unidade", e.unidade],
    ["garantia", "Garantia", seloGarantia(e.garantiaAte)?.texto],
    ["externa", "Unidade externa", textoExterna(e.externa)],
    ["ligadaA", "Ligada a", e.ligadaAId ? (ligadaA ? [ligadaA.titulo, ligadaA.local].filter(Boolean).join(", ") : "Unidade externa cadastrada") : null],
    ["internas", "Unidades internas", internas.map((i) => [i.titulo, i.local].filter(Boolean).join(", ")).join("; ")],
  ];
  return linhas.filter(([, , v]) => !!txt(v)).map(([chave, rotulo, v]) => ({ chave, rotulo, valor: txt(v) }));
}
