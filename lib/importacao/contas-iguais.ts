/**
 * D-71: contas iguais na mesma planilha (duas tarifas do mesmo valor no mesmo dia). As duas entram, com aviso que diz
 * qual linha é igual a qual. Puro: a prévia e a gravação leem daqui.
 *
 * Cada conta do Frivo responde por UMA linha da planilha, no máximo. Por isso, no reenvio, só entra a linha que sobra:
 * duas no Frivo e duas na planilha, nenhuma; duas no Frivo e três na planilha, uma. A ligação é a que reconhece o maior
 * número de linhas (caminho aumentador): a ordem das linhas não faz uma conta entrar em dobro.
 */
import type { Chave, ContaLida, ContaNoFrivo, ContasNoFrivo } from "@/lib/importacao/ja-lancada";
import { chavesDaLinha } from "@/lib/importacao/ja-lancada";

/** A linha válida da planilha, com o que é preciso para achar a conta dela. Valores em reais, datas em "AAAA-MM-DD" */
export interface ContaDaLinha {
  lado: "receber" | "pagar";
  pessoa: string | null; descricao: string; codigoReferencia: string | null; vencimento: string; valor: number;
  /** Paga em parte no sistema anterior: o valor inteiro da parcela */
  parcela?: number;
  /** Data da baixa na planilha */
  baixa?: string | null;
}
export interface LinhaComConta { linha: number; conta: ContaDaLinha }

export interface Ligacao {
  /** Linha → a conta do Frivo que é ela (null: não está no Frivo, entra) */
  destino: Map<number, string | null>;
  avisos: Map<number, string>;
  erros: Map<number, string>;
}

const centavos = (v: number) => Math.round(v * 100);

/** Quanto menor, melhor: a mesma situação e o mesmo valor primeiro. Só escolhe entre contas que já combinam pela chave */
function distancia(l: ContaDaLinha, c: ContaNoFrivo): number {
  const situacao = c.situacao === "cancelada" ? 2 : (c.situacao === "baixada") === !!l.baixa ? 0 : 1;
  const valor = c.valor === centavos(l.valor) || (l.parcela !== undefined && c.valor === centavos(l.parcela)) ? 0 : 1;
  return valor * 8 + situacao * 2 + (!l.codigoReferencia && c.comCodigo ? 1 : 0);
}

/** Liga cada linha a uma conta do Frivo ainda livre. Linha com código primeiro: o código diz qual é. Sem `f`, não opina */
export function ligarAoFrivo(linhas: LinhaComConta[], f: ContasNoFrivo | undefined, chave: Chave): Map<number, string | null> {
  if (!f) return new Map();
  const destino = new Map<number, string | null>(linhas.map((l) => [l.linha, null]));
  const daConta = new Map<string, LinhaComConta>();
  const ordem = [...linhas.filter((l) => l.conta.codigoReferencia), ...linhas.filter((l) => !l.conta.codigoReferencia)];
  // Primeiro pelo vencimento com que a conta nasceu; depois pelo que ela tem hoje. Assim a de março adiada para abril
  // fica com a linha de março, e a de abril entra
  for (const soDeOrigem of [true, false]) {
    const lidas = new Map<string, string[]>();
    const candidatas = (l: ContaDaLinha) => {
      const ks = chavesDaLinha(l, chave), juntas = ks.join("\n");
      const achadas = lidas.get(juntas) ?? ks.flatMap((k) => (f.porChave.get(k) ?? []).filter((c) => !soDeOrigem || c.deOrigem).map((c) => c.id));
      lidas.set(juntas, achadas);
      return achadas;
    };
    /** Contas de onde já se viu que não há troca possível: não se procura de novo */
    const semSaida = new Set<string>();
    for (const inicio of ordem) {
      if (destino.get(inicio.linha)) continue;
      const vinda = new Map<string, LinhaComConta>(), fila = [inicio];
      let livre: string | undefined;
      for (let i = 0; i < fila.length && !livre; i++) {
        const l = fila[i];
        let melhor = Infinity;
        for (const id of candidatas(l.conta)) {
          if (vinda.has(id) || semSaida.has(id)) continue;
          vinda.set(id, l);
          const dona = daConta.get(id);
          if (dona) { fila.push(dona); continue; }
          const d = distancia(l.conta, f.porId.get(id)!);
          if (d < melhor) { melhor = d; livre = id; }
        }
      }
      if (!livre) { for (const id of vinda.keys()) semSaida.add(id); continue; }
      for (let id: string | null = livre; id;) {
        const l: LinhaComConta = vinda.get(id)!, antes: string | null = destino.get(l.linha) ?? null;
        destino.set(l.linha, id); daConta.set(id, l);
        id = l.linha === inicio.linha ? null : antes;
      }
    }
  }
  return destino;
}

/** O aviso da linha que entra e é igual a outra. `numero`: a conta do Frivo que já é a outra linha */
export const avisoIgual = (linha: number, numero?: string) =>
  `Igual à linha ${linha}${numero ? `, já lançada na ${numero}: entra como outra conta` : ": entra também"}. Se é repetição, apague esta linha.`;
export const erroMesmoCodigo = (linha: number) =>
  `codigo_de_referencia: é o mesmo da linha ${linha}, com descrição ou valor diferente. Escreva um código diferente em cada uma.`;

/**
 * As linhas de um lado (receitas ou despesas) contra o Frivo e entre elas. Duas linhas com códigos diferentes são duas
 * contas, sem aviso. O mesmo código e vencimento com descrição ou valor diferente é erro: o código não diria qual é qual.
 */
export function conferirIguais(linhas: LinhaComConta[], f: ContasNoFrivo | undefined, chave: Chave): Ligacao {
  const destino = ligarAoFrivo(linhas, f, chave);
  const avisos = new Map<number, string>(), erros = new Map<number, string>();
  const semCodigo = (c: ContaDaLinha) => chave({ ...c, valor: c.parcela ?? c.valor, codigoReferencia: null });
  const comCodigo = (c: ContaDaLinha) => (c.codigoReferencia ? chave(c) : "");
  // A primeira linha de cada igualdade: a que já está no Frivo e a que vem antes na planilha
  const lancadas = new Map<string, number>(), primeiras = new Map<string, number>(), doCodigo = new Map<string, LinhaComConta>();
  for (const l of linhas) {
    const base = semCodigo(l.conta), cod = comCodigo(l.conta);
    for (const k of [`${base}|*`, `${base}|${cod}`]) {
      if (!primeiras.has(k)) primeiras.set(k, l.linha);
      if (destino.get(l.linha) && !lancadas.has(k)) lancadas.set(k, l.linha);
    }
    if (cod && !doCodigo.has(cod)) doCodigo.set(cod, l);
  }
  for (const l of linhas) {
    if (destino.get(l.linha)) continue;
    const base = semCodigo(l.conta), cod = comCodigo(l.conta);
    const mesmoCodigo = cod ? doCodigo.get(cod)! : undefined;
    if (mesmoCodigo && semCodigo(mesmoCodigo.conta) !== base) { erros.set(l.linha, erroMesmoCodigo(mesmoCodigo.linha)); continue; }
    // Com código, só é igual à de mesmo código ou à sem código
    const chaves = cod ? [`${base}|${cod}`, `${base}|`] : [`${base}|*`];
    const lancada = chaves.map((k) => lancadas.get(k)).find((n) => n !== undefined);
    const antes = chaves.map((k) => primeiras.get(k)).find((n) => n !== undefined && n < l.linha);
    if (lancada !== undefined) avisos.set(l.linha, avisoIgual(lancada, f?.porId.get(destino.get(lancada)!)?.numero));
    else if (antes !== undefined) avisos.set(l.linha, avisoIgual(antes));
  }
  return { destino, avisos, erros };
}

/** As contas que apareceram depois da conferência da planilha: as que ela viu já responderam por uma linha, ou por nenhuma */
export const lancadasDepois = (vivas: ContaLida[], vistas: ReadonlySet<string> | undefined) => vivas.filter((c) => !vistas?.has(c.id));
