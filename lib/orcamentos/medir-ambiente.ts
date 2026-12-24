/**
 * MEDIR O AMBIENTE dentro do orçamento (24/12), regra pura: o vendedor na casa do cliente informa as medidas e o uso, a
 * carga térmica sai da mesma conta da calculadora do site (lib/leads/btu), e o cadastro da empresa dá o aparelho, a
 * instalação e a tubulação. É uma indicação: tudo entra como linha comum, que se edita e se tira.
 */
import { CAPACIDADES, TIPOS_AMBIENTE, arredondarCapacidade, calcularAmbiente, type TipoAmbiente } from "@/lib/leads/btu";
import { faixaDoServico, servicoDaMedida } from "@/lib/orcamentos/vistoria";
import type { ItemDoCatalogo } from "@/lib/orcamentos/sugestoes-os";
import { lerNumero, type MedidaAmbiente } from "@/lib/tecnico/medidas";

/** O formulário como foi digitado */
export interface FormMedida {
  ambiente: string; tipo: TipoAmbiente; largura: string; comprimento: string; area: string; pessoas: string; aparelhos: string;
  sol: boolean; cobertura: boolean; metros: string; quantidade: string;
}
export const FORM_MEDIDA: FormMedida = { ambiente: "", tipo: "quarto", largura: "", comprimento: "", area: "", pessoas: "2", aparelhos: "", sol: false, cobertura: false, metros: "", quantidade: "1" };

const valido = (v: string) => { const n = lerNumero(v); return n != null && Number.isFinite(n) && n > 0 ? n : null; };

/** A área digitada ou, sem ela, largura × comprimento */
export function areaDaMedida(f: FormMedida): number | null {
  const direta = valido(f.area);
  if (direta != null) return direta;
  const l = valido(f.largura), c = valido(f.comprimento);
  return l != null && c != null ? Math.round(l * c * 100) / 100 : null;
}

export interface Medido extends MedidaAmbiente { calculado: number }

/** A medida completa com a carga térmica; `erro` diz o que falta */
export function medir(f: FormMedida): { medida: Medido | null; erro: string | null } {
  const area = areaDaMedida(f);
  if (area == null) return { medida: null, erro: "Informe a largura e o comprimento, ou a área." };
  if (area > 100_000) return { medida: null, erro: "Área inválida. Confira o campo." };
  const metros = f.metros.trim() ? valido(f.metros) : null;
  if (f.metros.trim() && (metros == null || metros > 1_000)) return { medida: null, erro: "Metros de tubulação inválidos. Confira o campo." };
  const quantidade = valido(f.quantidade);
  if (quantidade == null || !Number.isInteger(quantidade) || quantidade > 200) return { medida: null, erro: "Quantidade inválida. Confira o campo." };
  const { btuCalculado: calculado } = calcularAmbiente({
    nome: f.ambiente, tipo: f.tipo, areaM2: area, pessoas: valido(f.pessoas) ?? 1, aparelhos: valido(f.aparelhos) ?? 0, solTarde: f.sol, cobertura: f.cobertura,
  });
  // Vários aparelhos no mesmo ambiente dividem a carga
  const cada = calculado / quantidade, maior = CAPACIDADES[CAPACIDADES.length - 1];
  if (cada > maior) return { medida: null, erro: `A carga passa de ${maior.toLocaleString("pt-BR")} BTU/h por aparelho. Aumente a quantidade.` };
  const rotulo = TIPOS_AMBIENTE.find((t) => t.valor === f.tipo)?.rotulo ?? "Ambiente";
  return { medida: { ambiente: f.ambiente.trim() || rotulo, area, btu: arredondarCapacidade(cada), metros, aparelhos: quantidade, calculado }, erro: null };
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const ehAparelho = (nome: string) => {
  const t = semAcento(nome);
  return /\b(split|ar[- ]condicionado|cassete|piso[- ]teto|hi[- ]?wall|inverter)\b/.test(t) && !/\b(kit|suporte|controle|placa|capa|filtro|dreno|tubulacao|tubo|cabo|compressor|instalacao)\b/.test(t);
};

/** Os aparelhos do cadastro que atendem a carga, do menor para o maior (na mesma capacidade, o mais barato primeiro) */
export function aparelhosQueAtendem<T extends ItemDoCatalogo>(btu: number, produtos: readonly T[]): T[] {
  return produtos.flatMap((p) => { const f = ehAparelho(p.nome) ? faixaDoServico(p.nome) : null; return f && Number.isFinite(f.max) && f.max >= btu ? [{ p, cap: f.max }] : []; })
    .sort((a, b) => a.cap - b.cap || Number(a.p.valorPadrao ?? 0) - Number(b.p.valorPadrao ?? 0)).map((x) => x.p);
}

/** A tubulação vendida por metro, quando o cadastro tem uma só (a instalação com kit já traz a dela) */
export function tubulacaoPorMetro<T extends ItemDoCatalogo & { unidade?: string | null }>(produtos: readonly T[]): T | null {
  const c = produtos.filter((p) => /\b(tubulacao|tubo)\b/.test(semAcento(p.nome)) && /^(m|mt|mts|metros?)$/.test(semAcento(p.unidade ?? "").trim()));
  return c.length === 1 ? c[0] : null;
}

/** O que entra no orçamento: o aparelho escolhido, a instalação que atende a capacidade dele e a tubulação medida */
export function itensDoAmbiente<S extends ItemDoCatalogo & { temMateriais?: boolean }, P extends ItemDoCatalogo & { unidade?: string | null }>(
  m: Medido, aparelho: P | null, servicos: readonly S[], produtos: readonly P[],
): { aparelho: P | null; instalacao: S | null; tubulacao: { item: P; metros: number } | null; medida: Medido } {
  // O aparelho escolhido manda na capacidade (o de 18.000 no lugar do de 12.000 pede a instalação dele)
  const medida = { ...m, btu: (aparelho && faixaDoServico(aparelho.nome)?.max) || m.btu };
  const instalacao = servicoDaMedida(medida, servicos);
  const tubo = m.metros != null && !instalacao?.temMateriais ? tubulacaoPorMetro(produtos) : null;
  return { aparelho, instalacao, tubulacao: tubo ? { item: tubo, metros: Math.round(m.metros! * m.aparelhos * 100) / 100 } : null, medida };
}
