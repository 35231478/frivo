/**
 * DA VISTORIA AO ORÇAMENTO — REGRA PURA. O que o técnico mediu (lib/tecnico/medidas) vira linha pronta do catálogo:
 *  - cada ambiente entra na sua linha, com o serviço de INSTALAÇÃO que atende a capacidade, a quantidade de aparelhos,
 *    os metros medidos (o kit recalcula os materiais e o metro adicional; lib/orcamentos/metros-linha) e a observação
 *    com o ambiente, que o cliente lê na proposta;
 *  - só com sinal de instalação: metros de tubulação medidos, ou "instalar" no que foi pedido ou escrito;
 *  - o serviço é o de menor capacidade que atende ("até 24.000 BTU/h"); sem capacidade no nome, só quando há um único.
 *    Na dúvida, nenhum (não adivinha): a medida fica na descrição e a pessoa escolhe.
 * As linhas são sugeridas, como as demais (lib/orcamentos/sugestoes-os): editáveis e removíveis, com o motivo.
 */
import { descricaoDosEquipamentos } from "@/lib/orcamentos/pendencia";
import type { ItemDoCatalogo, ItemSugeridoDaOs } from "@/lib/orcamentos/sugestoes-os";
import { detalheDaMedida, textoDaMedida, type MedidaAmbiente } from "@/lib/tecnico/medidas";
import { rotuloDaOs } from "@/lib/os/rotulo";

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** O texto fala em instalar aparelho? */
export const pedeInstalacao = (...textos: (string | null | undefined)[]) => textos.some((t) => /\b(instalar|instalacao|instalacoes)\b/.test(semAcento(t ?? "")));

/** A capacidade no nome do serviço: "até 24.000 BTU/h" (teto), "9.000 a 12.000" (faixa) ou "18.000 BTU/h" (exata) */
export function faixaDoServico(nome: string): { min: number; max: number } | null {
  const t = semAcento(nome);
  const nums = [...t.matchAll(/\b(\d{1,2})[.\s]?000\b|\b(\d{1,2})\s*k\b/g)].map((m) => Number(m[1] ?? m[2]) * 1000);
  if (!nums.length) return null;
  const max = Math.max(...nums), min = Math.min(...nums);
  if (nums.length > 1) return { min, max };
  if (/\bate\b/.test(t)) return { min: 0, max };
  if (/\b(acima|a partir|mais de)\b/.test(t)) return { min: max, max: Infinity };
  return { min: max, max };
}

/** Serviço de instalar o aparelho: fala em instalação e não é desinstalação, infraestrutura, elétrica nem suporte */
const ehInstalacao = (nome: string) => {
  const t = semAcento(nome);
  return /\binstalacao\b/.test(t) && !/\b(desinstalacao|infra|infraestrutura|eletrica|eletrico|suporte|dreno|bomba|cortina|exaustor)\b/.test(t);
};

export function servicoDaMedida<T extends ItemDoCatalogo>(m: MedidaAmbiente, servicos: readonly T[]): T | null {
  const candidatos = servicos.filter((s) => ehInstalacao(s.nome)).map((s) => ({ s, f: faixaDoServico(s.nome) }));
  const semFaixa = candidatos.filter((c) => !c.f);
  if (m.btu != null) {
    const servem = candidatos.filter((c) => c.f && m.btu! >= c.f.min && m.btu! <= c.f.max).sort((a, b) => a.f!.max - b.f!.max);
    // Dois com o mesmo teto (split e cassete até 24.000): não dá para saber qual
    if (servem.length) return servem.length > 1 && servem[0].f!.max === servem[1].f!.max ? null : servem[0].s;
    return semFaixa.length === 1 ? semFaixa[0].s : null;
  }
  return candidatos.length === 1 ? candidatos[0].s : semFaixa.length === 1 ? semFaixa[0].s : null;
}

/** As linhas do orçamento, uma por ambiente medido (o que não casa com o catálogo fica só na descrição) */
export function itensDasMedidas(e: { medidas: readonly MedidaAmbiente[]; servicos: readonly ItemDoCatalogo[]; instalacao: boolean }): ItemSugeridoDaOs[] {
  return e.medidas.flatMap((m) => {
    const s = e.instalacao || m.metros != null ? servicoDaMedida(m, e.servicos) : null;
    if (!s) return [];
    return [{
      tipo: "SERVICO" as const, catalogoId: s.id, nome: s.nome, quantidade: m.aparelhos, valorUnitario: s.valorPadrao ?? 0,
      motivo: `Medida da vistoria: ${textoDaMedida(m)}`, observacao: textoDaMedida(m), metros: m.metros,
    }];
  });
}

/** As medidas primeiro; do texto, só o que elas não trouxeram (o mesmo serviço não entra duas vezes) */
export function juntarItens(medidos: readonly ItemSugeridoDaOs[], doTexto: readonly ItemSugeridoDaOs[]): ItemSugeridoDaOs[] {
  const chave = (i: ItemSugeridoDaOs) => `${i.tipo}:${i.catalogoId}`;
  const ja = new Set(medidos.map(chave));
  return [...medidos, ...doTexto.filter((i) => {
    if (ja.has(chave(i)) || (medidos.length && i.tipo === "SERVICO" && ehInstalacao(i.nome))) return false;
    ja.add(chave(i));
    return true;
  })];
}

/** A descrição do orçamento: os ambientes medidos e os equipamentos da OS, um por linha (segue para a OS gerada) */
export function descricaoDaVistoria(numeroOs: string, medidas: readonly MedidaAmbiente[], equipamentos: { titulo: string; detalhe: string | null }[]): string | null {
  const ambientes = medidas.length ? [`Ambientes medidos na ${rotuloDaOs(numeroOs)}:`, ...medidas.map((m) => `- ${m.ambiente}: ${detalheDaMedida(m)}`)].join("\n") : null;
  return [ambientes, descricaoDosEquipamentos(numeroOs, equipamentos)].filter(Boolean).join("\n\n") || null;
}
