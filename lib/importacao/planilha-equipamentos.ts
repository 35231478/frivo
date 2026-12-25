/**
 * PLANILHA QUE COMPLETA OS EQUIPAMENTOS (fotos e etiquetas QR) — a parte comum e pura dos dois importadores: ler as
 * abas, achar as colunas, pular a linha sem valor e achar o equipamento pelo número.
 *
 *  - TODAS as abas são lidas: a planilha exportada de outro sistema traz uma aba por tipo de equipamento. Aba sem as
 *    colunas (ex.: "Instruções" do modelo) fica de fora; se nenhuma tem, o erro diz qual coluna falta;
 *  - linha sem o valor (sem foto, sem QR Code) só é pulada: não é erro nem conta no limite;
 *  - o equipamento é procurado primeiro pelo número EXATO (só as pontas aparadas) e só depois pelo número sem espaço,
 *    hífen, ponto e barra: "9000-01" e "9.000 01", de clientes diferentes, são dois equipamentos.
 */
import type { Celula, Tabela } from "@/lib/folha/planilha";
import { chaveCodigo } from "@/lib/importacao/entidades";
import { ErroImportacao, mapearCabecalho, texto, type ColunaImportacao } from "@/lib/importacao/motor";

export interface AbaPlanilha { nome: string; tabela: Tabela }
/** Onde está a linha: `linha` é única no arquivo (o que a tela pede para gravar); com várias abas, a aba e a linha DELA */
export interface LugarDaLinha { linha: number; aba?: string; linhaAba?: number }
/** "linha 5" ou "linha 5 da aba Split" */
export const lugar = (l: LugarDaLinha) => (l.aba ? `linha ${l.linhaAba} da aba ${l.aba}` : `linha ${l.linha}`);

/** Nº de série e patrimônio: as mesmas colunas nas duas planilhas (com os nomes que os outros sistemas usam) */
export const COLUNA_SERIE: ColunaImportacao = { chave: "numero_serie", titulo: "numero_serie", ajuda: "Nº de série do equipamento já cadastrado (com ou sem hífen/espaço; maiúscula ou minúscula, tanto faz)", exemplo: "LGX-0001", apelidos: ["serie", "n_serie", "no_de_serie", "n_de_serie", "numero_de_serie", "serial", "numero_serie_equipamento"] };
export const COLUNA_PATRIMONIO: ColunaImportacao = { chave: "patrimonio", titulo: "patrimonio", ajuda: "Patrimônio ou TAG, quando não há nº de série", exemplo: "", apelidos: ["tag", "patrimonio_tag", "codigo_patrimonio", "tag_patrimonio", "tag_de_identificacao"] };

const vazia = (c: Celula) => c == null || (typeof c === "string" && c.trim() === "");
/** O cabeçalho pode vir depois do título do relatório */
const LINHAS_ATE_O_CABECALHO = 10;

export interface LinhaLida extends LugarDaLinha { serie?: string; patrimonio?: string; valor: string }
export interface PlanilhaLida { linhas: LinhaLida[]; puladas: number; colunasIgnoradas: string[]; abasIgnoradas: string[] }

/** Lê as abas. `valor` é a coluna do que se importa (url_foto, qr_code), com o que ela é, para a mensagem. */
export function lerLinhas(abas: AbaPlanilha[], o: { colunas: ColunaImportacao[]; valor: string; oQue: string; deQue: string; limite: number }): PlanilhaLida {
  const comConteudo = abas.filter((a) => a.tabela.some((l) => l.some((c) => !vazia(c))));
  if (!comConteudo.length) throw new ErroImportacao("A planilha está vazia.");
  const lidas = comConteudo.map((a) => {
    const candidatos = a.tabela.flatMap((l, i) => (l.some((c) => !vazia(c)) ? [i] : [])).slice(0, LINHAS_ATE_O_CABECALHO)
      .map((iCab) => ({ iCab, ...mapearCabecalho(a.tabela[iCab], o.colunas) }));
    const cab = candidatos.find((c) => c.mapa.has(o.valor) && (c.mapa.has("numero_serie") || c.mapa.has("patrimonio")));
    return { ...a, cab, melhor: candidatos.find((c) => c.mapa.size > 0) };
  });
  const boas = lidas.filter((a) => a.cab);
  if (!boas.length) {
    // Nenhuma aba serve: o que falta na primeira que tem alguma das colunas
    const m = lidas.find((a) => a.melhor)?.melhor?.mapa;
    if (!m?.has(o.valor)) throw new ErroImportacao(`Falta a coluna ${o.valor} (${o.oQue}). Baixe o modelo e confira o cabeçalho.`);
    throw new ErroImportacao(`Falta a coluna numero_serie (ou patrimonio), que diz de qual equipamento é ${o.deQue}.`);
  }
  const varias = boas.length > 1;
  const linhas: LinhaLida[] = [];
  let puladas = 0, inicio = 0;
  for (const a of boas) {
    const { mapa, iCab } = a.cab!;
    const celula = (l: Celula[], k: string) => { const i = mapa.get(k); return i === undefined ? undefined : texto(l[i] ?? null); };
    a.tabela.slice(iCab + 1).forEach((l, i) => {
      if (!l.some((c) => !vazia(c))) return;
      const valor = celula(l, o.valor);
      if (!valor) { puladas++; return; }
      const naAba = iCab + 2 + i;
      linhas.push({ linha: inicio + naAba, ...(varias && { aba: a.nome, linhaAba: naAba }), serie: celula(l, "numero_serie"), patrimonio: celula(l, "patrimonio"), valor });
    });
    inicio += a.tabela.length;
  }
  if (!linhas.length && !puladas) throw new ErroImportacao("A planilha não tem nenhuma linha preenchida abaixo do cabeçalho.");
  if (linhas.length > o.limite) throw new ErroImportacao(`A planilha tem ${linhas.length} linhas; o limite é ${o.limite} por importação. Divida em arquivos menores.`);
  return {
    linhas, puladas, colunasIgnoradas: [...new Set(boas.flatMap((a) => a.cab!.ignoradas))],
    abasIgnoradas: lidas.filter((a) => !a.cab && a.nome !== ABA_INSTRUCOES).map((a) => a.nome),
  };
}
/** A aba de instruções dos modelos: fica de fora sem aviso */
export const ABA_INSTRUCOES = "Instruções";

export interface EquipamentoDaPlanilha { id: string; numeroSerie: string | null; patrimonio: string | null; ativo: boolean; rotulo: string }
/** "Daikin FTX — Sala 201 (série LGX-0001)" */
export const rotuloDoEquipamento = (e: { marca: string | null; modelo: string | null; localizacao: string | null; numero_serie: string | null; patrimonio: string | null }) =>
  [[e.marca, e.modelo].filter(Boolean).join(" ") || "Equipamento", e.localizacao].filter(Boolean).join(" — ")
  + (e.numero_serie ? ` (série ${e.numero_serie})` : e.patrimonio ? ` (patrimônio ${e.patrimonio})` : "");
export type Busca<E> =
  | { equipamento: E; exato: boolean }
  | { equipamento: null; situacao: "nao_achado" | "repetido"; motivo: string };

/** Procura o equipamento da linha: nº de série (exato, depois normalizado) e, se nenhum tem esse número, o patrimônio */
export function buscadorDeEquipamento<E extends EquipamentoDaPlanilha>(equipamentos: E[]) {
  const indice = (campo: "numeroSerie" | "patrimonio") => {
    const exatos = new Map<string, E[]>(), parecidos = new Map<string, E[]>();
    const por = (m: Map<string, E[]>, k: string, e: E) => { const l = m.get(k); if (l) l.push(e); else m.set(k, [e]); };
    for (const e of equipamentos) {
      const v = e[campo]?.trim();
      if (v && chaveCodigo(v)) { por(exatos, v, e); por(parecidos, chaveCodigo(v), e); }
    }
    return (v: string) => { const l = exatos.get(v.trim()); return { exato: !!l, lista: l ?? parecidos.get(chaveCodigo(v)) ?? [] }; };
  };
  const porSerie = indice("numeroSerie"), porPatrimonio = indice("patrimonio");
  return (serieLida: string | undefined, patrimonioLido: string | undefined): Busca<E> => {
    // "-" e "." no lugar do número são célula vazia
    const [serie, patrimonio] = [serieLida, patrimonioLido].map((v) => (v && chaveCodigo(v) ? v : undefined));
    if (!serie && !patrimonio) return { equipamento: null, situacao: "nao_achado", motivo: "sem nº de série nem patrimônio" };
    for (const [valor, nome, busca] of [[serie, "o nº de série", porSerie], [patrimonio, "o patrimônio", porPatrimonio]] as const) {
      const { lista, exato } = valor ? busca(valor) : { lista: [], exato: false };
      if (!lista.length) continue;
      // Mais de um com o mesmo número: se só UM está ativo, é ele (o inativo é o que foi trocado); senão, não adivinha
      const ativos = lista.filter((e) => e.ativo);
      const unico = lista.length === 1 ? lista[0] : ativos.length === 1 ? ativos[0] : null;
      if (unico) return { equipamento: unico, exato };
      return { equipamento: null, situacao: "repetido", motivo: `${nome} “${valor}” está em ${lista.length} equipamentos: não é possível saber qual` };
    }
    return { equipamento: null, situacao: "nao_achado", motivo: `nenhum equipamento com ${serie ? `o nº de série “${serie}”` : `o patrimônio “${patrimonio}”`}` };
  };
}
