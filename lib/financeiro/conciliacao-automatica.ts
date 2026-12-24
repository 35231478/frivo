/**
 * Conciliação automática (como no Conta Azul): com a chave ligada, o extrato importado já chega com os pares de mesmo
 * valor e data conciliados. Regra pura, sem banco (o servidor é conciliacao-automatica-server).
 *
 * O Frivo só concilia sozinho quando não há dúvida: a linha do banco serve a um lançamento só e o lançamento serve a uma
 * linha só. Dois lançamentos iguais no mesmo dia, a conta com boleto valendo no banco (pode ser outro pagamento), a
 * folha para quem não a vê, o nome de outra pessoa na linha do banco e a data diferente sem nome nenhum ficam
 * pendentes, com o par sugerido, para uma pessoa conferir.
 */
import { combina, distanciaDias, ehAberto, nomeConfere, temBoletoEmitido, type CandidatoFrivo, type LinhaBanco, type PessoaDoBanco, type PreferenciasComAutomatica } from "@/lib/financeiro/conciliacao";

export interface ParAutomatico { linha: LinhaBanco; par: CandidatoFrivo }

const EXATA = { exata: true, aproximada: false };
const QUALQUER = { exata: true, aproximada: true };

/** O par serve para conciliar sem ninguém olhar? Folha escondida, boleto valendo e o que a pessoa não pode lançar, não */
const semPergunta = (c: CandidatoFrivo, poderes: { podeReceber: boolean; podePagar: boolean }) =>
  !c.folha && !temBoletoEmitido(c) && (!ehAberto(c) || (c.tipo === "ENTRADA" ? poderes.podeReceber : poderes.podePagar));

/**
 * O que o banco escreveu não deixa dúvida? O nome do lançamento, em qualquer data que a preferência aceite; sem nome
 * nenhum, só na mesma data. A transferência já foi lançada entre as duas contas: o nome é o da própria empresa.
 */
const semDuvida = (linha: LinhaBanco, c: CandidatoFrivo, pessoas: readonly PessoaDoBanco[]) => {
  if (c.origem === "TRANSFERENCIA") return true;
  const nome = nomeConfere(linha, pessoas)(c);
  return nome === "CONFERE" || (nome === "SEM_NOME" && distanciaDias(linha.dia, c.dia) === 0);
};

/**
 * Os pares para conciliar sozinho. `linhas` são as que entraram agora; `todas`, as pendentes da conta (uma linha antiga
 * que também serviria ao lançamento cria a dúvida). A data igual ganha da aproximada.
 */
export function paresAutomaticos(
  linhas: readonly LinhaBanco[], todas: readonly LinhaBanco[], candidatos: readonly CandidatoFrivo[],
  prefs: Pick<PreferenciasComAutomatica, "conciliarExata" | "conciliarAproximada">, poderes: { podeReceber: boolean; podePagar: boolean },
  pessoas: readonly PessoaDoBanco[] = [],
): ParAutomatico[] {
  const pares: ParAutomatico[] = [];
  const usadas = new Set<string>(), usados = new Set<string>();
  const unicos = (regra: typeof EXATA) => {
    for (const linha of linhas) {
      if (usadas.has(linha.id)) continue;
      const servem = candidatos.filter((c) => !usados.has(c.chave) && combina(linha, c, regra));
      if (servem.length !== 1) continue;
      const par = servem[0];
      if (todas.some((l) => l.id !== linha.id && !usadas.has(l.id) && combina(l, par, regra))) continue;
      usadas.add(linha.id); usados.add(par.chave);
      pares.push({ linha, par });
    }
  };
  if (prefs.conciliarExata) unicos(EXATA);
  if (prefs.conciliarAproximada) unicos(QUALQUER);
  return pares.filter((p) => semPergunta(p.par, poderes) && semDuvida(p.linha, p.par, pessoas));
}

/** As linhas sem nenhum lançamento parecido: só nelas a regra cria o lançamento (com um parecido, criar duplicaria) */
export const semParecido = (linhas: readonly LinhaBanco[], candidatos: readonly CandidatoFrivo[]) =>
  linhas.filter((l) => !candidatos.some((c) => combina(l, c, QUALQUER)));

/** O que a linha nova tem de igual a uma que a conta já tinha: data, valor e descrição (sem acento nem espaço sobrando) */
export const chaveDaRepetida = (l: { dia: string; valor: number; descricao: string }) =>
  `${l.dia}|${Math.round(l.valor * 100)}|${l.descricao.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim()}`;

/**
 * As linhas novas que são repetição de outra importação (o banco trocou o identificador). Conta por quantidade: duas
 * tarifas iguais no mesmo dia são duas linhas de verdade; se a conta já tinha as duas e o arquivo traz duas com outro
 * identificador, as duas são repetidas; se traz três, uma é nova. `antigas` são as linhas que a conta já tinha e que
 * não vieram neste arquivo com o mesmo identificador (a que veio já foi barrada por ele).
 * `jaRepetidas` são as que vieram neste arquivo e já estavam arquivadas como repetidas: cada uma já responde por uma antiga.
 */
export function linhasRepetidas<T extends { id: string; dia: string; valor: number; descricao: string }>(novas: readonly T[], antigas: readonly Omit<T, "id">[], jaRepetidas: readonly Omit<T, "id">[] = []): string[] {
  const saldo = new Map<string, number>();
  for (const a of antigas) { const k = chaveDaRepetida(a); saldo.set(k, (saldo.get(k) ?? 0) + 1); }
  for (const r of jaRepetidas) { const k = chaveDaRepetida(r); saldo.set(k, (saldo.get(k) ?? 0) - 1); }
  const repetidas: string[] = [];
  for (const n of novas) {
    const k = chaveDaRepetida(n), resta = saldo.get(k) ?? 0;
    if (resta > 0) { repetidas.push(n.id); saldo.set(k, resta - 1); }
  }
  return repetidas;
}

export const MOTIVO_REPETIDA = "REPETIDA";

export const MSG_AUTOMATICA = {
  sozinhos: (n: number) => (n === 1 ? "1 lançamento conciliado sozinho" : `${n} lançamentos conciliados sozinhos`),
  repetidas: (n: number) => (n === 1 ? "1 linha repetida foi para os arquivados." : `${n} linhas repetidas foram para os arquivados.`),
  desfeitas: (n: number) => (n === 1 ? "1 conciliação automática desfeita." : `${n} conciliações automáticas desfeitas.`),
  dica: "Ao importar o extrato, o par sem dúvida já entra conciliado. Valor repetido, nome diferente e boleto emitido ficam pendentes.",
  motivoDesfazer: "Conciliação automática desfeita",
  nadaParaDesfazer: "Não há conciliação automática para desfazer nesta importação.",
} as const;
