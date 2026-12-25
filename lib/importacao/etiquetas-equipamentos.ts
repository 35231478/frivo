/**
 * IMPORTAÇÃO "ETIQUETAS QR DOS EQUIPAMENTOS" (Implantação) — a parte pura: as colunas, o modelo e a ANÁLISE.
 * Para a empresa que já tem etiqueta de outro sistema colada nos aparelhos: o UUID do link vira o token da etiqueta do
 * Frivo, e a leitura do QR antigo abre o equipamento (lib/tecnico/qr-campo).
 *
 * A planilha: `numero_serie` (ou `patrimonio`) e `qr_code` (o UUID ou um link que termina nele). Cada linha cai em UMA
 * situação, e na dúvida não grava (a etiqueta errada abriria o equipamento de outro cliente):
 *  - "achado": o equipamento da empresa existe e não tem etiqueta → a etiqueta será criada já nele;
 *  - "nao_achado": sem número, ou nenhum equipamento com ele;
 *  - "repetido": o número está em mais de um equipamento, ou em mais de uma linha com QR Codes diferentes;
 *  - "ja_tem": o equipamento já tem etiqueta (que não é trocada);
 *  - "em_uso": o UUID já é de outra etiqueta. O token é único no sistema todo: o motivo é o mesmo para a etiqueta desta
 *    empresa e para a de outra, e nunca diz de quem é;
 *  - "invalido": o valor não é um UUID nem um link que termina num.
 */
import type { ColunaImportacao } from "@/lib/importacao/motor";
import { buscadorDeEquipamento, COLUNA_PATRIMONIO, COLUNA_SERIE, lerLinhas, lugar, type AbaPlanilha, type EquipamentoDaPlanilha, type PlanilhaLida } from "@/lib/importacao/planilha-equipamentos";
import { MAX_LINHAS_ETIQUETAS, type AnaliseEtiquetas, type LinhaEtiqueta } from "@/lib/importacao/etiquetas-equipamentos-regras";
import { tokenDoLink } from "@/lib/tecnico/qr-campo";

export * from "@/lib/importacao/etiquetas-equipamentos-regras";

export const COLUNAS_ETIQUETAS: ColunaImportacao[] = [
  COLUNA_SERIE, COLUNA_PATRIMONIO,
  { chave: "qr_code", titulo: "qr_code", obrig: true, ajuda: "O que a etiqueta colada traz: o link inteiro ou só o código do fim dele", exemplo: "https://exemplo.com.br/equipamento/3f2b8c1e-5a4d-4c7b-9e21-0d6f7a8b9c10", apelidos: ["qrcode", "qr", "codigo_qr", "link_qr_code", "link_do_qr_code", "url_qr_code", "url_do_qr_code", "etiqueta_qr", "uuid"] },
];

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** O UUID (em minúsculas) do valor da planilha: o próprio, ou o do fim do link. Outra coisa: null */
export function uuidDaEtiqueta(valor: string): string | null {
  const v = valor.trim();
  const uuid = UUID.test(v) ? v : tokenDoLink(v);
  return uuid && UUID.test(uuid) ? uuid.toLowerCase() : null;
}

export interface EquipamentoEtiqueta extends EquipamentoDaPlanilha { etiqueta: { codigo: string; token: string } | null }
export interface ContextoEtiquetas {
  equipamentos: EquipamentoEtiqueta[];
  /** Os UUIDs desta planilha que já são token de alguma etiqueta, desta empresa ou de outra */
  emUso: ReadonlySet<string>;
}

export const lerEtiquetas = (abas: AbaPlanilha[]) =>
  lerLinhas(abas, { colunas: COLUNAS_ETIQUETAS, valor: "qr_code", oQue: "o QR Code da etiqueta", deQue: "a etiqueta", limite: MAX_LINHAS_ETIQUETAS });
export const uuidsDaPlanilha = (lida: PlanilhaLida) => [...new Set(lida.linhas.flatMap((l) => uuidDaEtiqueta(l.valor) ?? []))];

export const MOTIVO_EM_USO = "este QR Code já está em outra etiqueta";

/** Analisa a planilha lida. Nada é gravado; o servidor analisa DE NOVO a cada lote gravado. */
export function analisarEtiquetas(lida: PlanilhaLida, ctx: ContextoEtiquetas): AnaliseEtiquetas {
  const procurar = buscadorDeEquipamento(ctx.equipamentos);
  const exatas = new Set<LinhaEtiqueta>();
  const linhas = lida.linhas.map(({ serie, patrimonio, valor, ...onde }): LinhaEtiqueta => {
    const base = { ...onde, chave: serie ?? patrimonio ?? "", qr: valor };
    const b = procurar(serie, patrimonio);
    if (!b.equipamento) return { ...base, situacao: b.situacao, motivo: b.motivo };
    const e = b.equipamento;
    const comEquip = { ...base, equipamentoId: e.id, equipamento: e.rotulo };
    const uuid = uuidDaEtiqueta(valor);
    if (!uuid) return { ...comEquip, situacao: "invalido", motivo: "o QR Code não traz um código válido: confira o link ou o código da etiqueta" };
    if (e.etiqueta?.token.toLowerCase() === uuid) return { ...comEquip, uuid, situacao: "ja_tem", jaImportada: true, motivo: `esta etiqueta já está no equipamento (${e.etiqueta.codigo})` };
    if (e.etiqueta) return { ...comEquip, uuid, situacao: "ja_tem", motivo: `o equipamento já tem a etiqueta ${e.etiqueta.codigo}, que não é trocada` };
    if (ctx.emUso.has(uuid)) return { ...comEquip, uuid, situacao: "em_uso", motivo: MOTIVO_EM_USO };
    const l: LinhaEtiqueta = { ...comEquip, uuid, situacao: "achado" };
    if (b.exato) exatas.add(l);
    return l;
  });

  const mudar = (l: LinhaEtiqueta, situacao: LinhaEtiqueta["situacao"], motivo: string) => { l.situacao = situacao; l.motivo = motivo; };
  const grupos = (campo: "equipamentoId" | "uuid") => {
    const m = new Map<string, LinhaEtiqueta[]>();
    for (const l of linhas) if (l.situacao === "achado") m.set(l[campo]!, [...(m.get(l[campo]!) ?? []), l]);
    return [...m.values()].filter((g) => g.length > 1);
  };
  // O mesmo equipamento em mais de uma linha: a do número exato vence a parecida; QR Codes diferentes, nenhuma
  for (const g of grupos("equipamentoId")) {
    const exata = g.find((l) => exatas.has(l));
    const disputam = exata ? g.filter((l) => exatas.has(l)) : g;
    for (const l of g) if (!disputam.includes(l)) mudar(l, "repetido", `o número é só parecido, e a ${lugar(exata!)} traz o número exato deste equipamento`);
    const [primeira, ...outras] = disputam;
    if (new Set(disputam.map((l) => l.uuid)).size > 1)
      for (const l of disputam) mudar(l, "repetido", `o número está em ${disputam.length} linhas com QR Codes diferentes (${lugar(primeira)} e ${outras.length > 1 ? "outras" : lugar(outras[0])}): não é possível saber qual`);
    else for (const l of outras) mudar(l, "repetido", `a mesma etiqueta da ${lugar(primeira)}`);
  }
  // O mesmo QR Code em equipamentos diferentes: não dá para saber em qual a etiqueta está colada
  for (const g of grupos("uuid")) for (const l of g) mudar(l, "em_uso", `o mesmo QR Code está em ${g.length} equipamentos da planilha: não é possível saber qual`);

  const resumo = { total: linhas.length, achado: 0, nao_achado: 0, repetido: 0, ja_tem: 0, em_uso: 0, invalido: 0 };
  for (const l of linhas) resumo[l.situacao]++;
  return { linhas, resumo, colunasIgnoradas: lida.colunasIgnoradas, puladas: lida.puladas, abasIgnoradas: lida.abasIgnoradas };
}

/** O modelo: cabeçalho + exemplo e a aba de instruções */
export function modeloEtiquetas() {
  return {
    cabecalho: COLUNAS_ETIQUETAS.map((c) => c.titulo),
    exemplo: COLUNAS_ETIQUETAS.map((c) => c.exemplo),
    instrucoes: [
      ["coluna", "obrigatória", "o que preencher"],
      ...COLUNAS_ETIQUETAS.map((c) => [c.titulo, c.obrig ? "sim" : "uma das duas", c.ajuda]),
      [],
      ["Importante", "", "Os equipamentos precisam estar cadastrados (importe a planilha de equipamentos antes). A etiqueta entra no equipamento desta empresa com o mesmo nº de série (ou patrimônio)."],
      ["", "", "Cada equipamento tem uma etiqueta. O que já tem etiqueta fica como está."],
      ["", "", "A planilha de equipamentos exportada do sistema anterior também serve, com todas as abas. Linha sem QR Code é pulada."],
      ["", "", `Até ${MAX_LINHAS_ETIQUETAS} linhas por arquivo. Nada é gravado antes da confirmação na prévia.`],
      ["", "", "Desfazer a importação tira só as etiquetas que ela pôs e que não mudaram depois."],
    ],
  };
}
