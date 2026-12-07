/**
 * A27 — o SELETOR DE EQUIPAMENTO do app (regras puras; o componente é components/equipamento/seletor-equipamento).
 * Um só para o chat e para quem mais precisar escolher "qual aparelho" no local:
 *  - a busca acha pela sala, pelo bloco, pela TAG, pela marca, pelo tipo e pelo código do QR (sem acento, sem caixa,
 *    cada palavra em qualquer campo);
 *  - os resultados vêm agrupados pelo bloco (na ordem natural: "Bloco 2" antes de "Bloco 10"; sem bloco, no fim) e,
 *    dentro do bloco, pela sala;
 *  - as sugestões no topo: o equipamento aberto na execução, o último usado no chat e o do QR da foto, nessa ordem,
 *    sem repetir.
 */

/** Um equipamento como o seletor mostra: a sala grande, o equipamento pequeno, a miniatura do cadastro */
export interface OpcaoEquipamento {
  id: string;
  /** O rótulo completo ("Diretoria · Split 9.000"), também o que o leitor de tela lê */
  titulo: string;
  sala?: string | null;
  bloco?: string | null;
  /** O que é, curto ("Split 9.000") */
  equipamento?: string | null;
  tag?: string | null;
  marca?: string | null;
  /** Tem a foto do cadastro (a miniatura vem pela rota de quem mostra) */
  temFoto?: boolean;
  /** Os códigos do QR do equipamento (a busca acha por eles) */
  codigos?: readonly string[];
}

export type MotivoSugestao = "EXECUCAO" | "CHAT" | "QR";
export const ROTULO_SUGESTAO: Record<MotivoSugestao, string> = { EXECUCAO: "Em execução", CHAT: "Último no chat", QR: "QR da foto" };

const comparar = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" });
export const normalizarBusca = (v: string | null | undefined) => (v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Cada palavra da busca precisa aparecer em algum campo (sala, bloco, TAG, marca, tipo, QR) */
export function bateBusca(o: OpcaoEquipamento, busca: string): boolean {
  const palavras = normalizarBusca(busca).split(" ").filter(Boolean);
  if (!palavras.length) return true;
  const onde = normalizarBusca([o.sala, o.bloco, o.equipamento, o.tag && `tag ${o.tag}`, o.marca, o.titulo, ...(o.codigos ?? [])].filter(Boolean).join(" "));
  return palavras.every((p) => onde.includes(p));
}

export interface GrupoDeBloco<T> { bloco: string | null; itens: T[] }

/** Agrupado pelo bloco (sem bloco no fim) e, dentro dele, pela sala */
export function gruposPorBloco<T extends OpcaoEquipamento>(lista: readonly T[]): GrupoDeBloco<T>[] {
  const mapa = new Map<string, T[]>();
  for (const o of lista) {
    const b = (o.bloco ?? "").trim();
    mapa.set(b, [...(mapa.get(b) ?? []), o]);
  }
  return [...mapa.entries()]
    .sort(([a], [b]) => (!a ? 1 : !b ? -1 : comparar(a, b)))
    .map(([b, itens]) => ({ bloco: b || null, itens: [...itens].sort((x, y) => comparar(x.sala || x.titulo, y.sala || y.titulo)) }));
}

/** As sugestões do topo, na ordem (execução, chat, QR), só as que estão na lista, sem repetir */
export function sugestoesDoSeletor<T extends OpcaoEquipamento>(opcoes: readonly T[], s: { execucao?: string | null; chat?: string | null; qr?: string | null }): { opcao: T; motivo: MotivoSugestao }[] {
  const vistos = new Set<string>();
  const saida: { opcao: T; motivo: MotivoSugestao }[] = [];
  for (const [motivo, id] of [["EXECUCAO", s.execucao], ["CHAT", s.chat], ["QR", s.qr]] as const) {
    const o = id ? opcoes.find((x) => x.id === id) : undefined;
    if (!o || vistos.has(o.id)) continue;
    vistos.add(o.id);
    saida.push({ opcao: o, motivo });
  }
  return saida;
}
