/**
 * IMPORTAÇÃO "FOTOS DOS EQUIPAMENTOS" (Implantação) — a parte pura: as colunas, o modelo e a ANÁLISE da planilha.
 * Serve para a empresa que vem do Field Control ou de outro sistema e tem a foto de cada equipamento num link.
 *
 * A planilha (CSV/XLSX): `numero_serie` (ou `patrimonio`) e `url_foto` (link https de uma imagem pública). A exportada do
 * outro sistema entra direto, com os cabeçalhos e as abas dela; linha sem foto é pulada (lib/importacao/planilha-equipamentos).
 * Cada linha cai em UMA situação (a prévia mostra todas antes de gravar):
 *  - "achado": o equipamento DA EMPRESA com essa chave existe → a foto será baixada e presa nele;
 *  - "nao_achado": sem chave, ou nenhum equipamento com essa chave;
 *  - "repetido": a mesma foto (equipamento + link) já apareceu numa linha anterior, ou já foi importada antes (e
 *    continua no equipamento), ou a chave está em mais de um equipamento (não dá para saber qual);
 *  - "link_erro": o link não é https, tem credencial/porta, aponta para endereço interno… (a forma; o download em si
 *    só acontece ao gravar, e o erro dele vai para o resultado);
 *  - "sem_espaco": o equipamento já tem (ou ficaria com) mais de 5 fotos — a foto antiga NUNCA é tirada.
 * O equipamento é procurado pelo número exato e, só se nenhum tem, pelo normalizado (`chaveCodigo`: sem espaço, hífen,
 * ponto, barra; maiúsculas).
 * Várias linhas com links DIFERENTES para o mesmo equipamento = várias fotos, na ordem da planilha.
 */
import { createHash } from "node:crypto";
import type { ColunaImportacao } from "@/lib/importacao/motor";
import { buscadorDeEquipamento, COLUNA_PATRIMONIO, COLUNA_SERIE, lerLinhas, lugar, type AbaPlanilha, type EquipamentoDaPlanilha } from "@/lib/importacao/planilha-equipamentos";
import { conferirLink } from "@/lib/arquivos/baixar-imagem";
import { MAX_FOTOS_EQUIPAMENTO, MAX_LINHAS_FOTOS, type AnaliseFotos, type LinhaFoto, type SituacaoFoto } from "@/lib/importacao/fotos-equipamentos-regras";

export * from "@/lib/importacao/fotos-equipamentos-regras";

export const COLUNAS_FOTOS: ColunaImportacao[] = [
  COLUNA_SERIE,
  { ...COLUNA_PATRIMONIO, apelidos: [...COLUNA_PATRIMONIO.apelidos!, "etiqueta"] },
  { chave: "url_foto", titulo: "url_foto", obrig: true, ajuda: "Link https da foto (imagem pública, JPG/PNG/WebP/GIF, até 5 MB)", exemplo: "https://exemplo.com.br/fotos/lgx-0001.jpg", apelidos: ["url", "foto", "link", "link_foto", "url_imagem", "imagem", "foto_url", "url_da_imagem", "url_da_foto", "link_da_foto", "link_da_imagem"] },
];

/** O equipamento como a análise precisa (sem as fotos em si: só quantas tem) */
export interface EquipamentoFoto extends EquipamentoDaPlanilha { nFotos: number }

export interface ContextoFotos {
  equipamentos: EquipamentoFoto[];
  /** `${equipamentoId}|${hashDoLink}` das fotos já importadas (e que continuam no equipamento) → o lote que pôs */
  jaImportadas: ReadonlyMap<string, { loteId: string }>;
}

/** O link normalizado para comparar (o mesmo link escrito igual) e o hash dele (16 hex) */
export const hashDoLink = (url: string) => createHash("sha256").update(url.trim()).digest("hex").slice(0, 16);

/**
 * O item do lote para UMA foto: `<equipamento>|<id da foto>|<hash do link>`. O id da foto é o que acha a foto na
 * lista para o desfazer (os 32 hex do nome do arquivo, ou o md5 da data URL quando ficou no banco).
 */
export const registroDaFoto = (equipamentoId: string, idFoto: string, hashLink: string) => `${equipamentoId}|${idFoto}|${hashLink}`;
export function lerRegistroDaFoto(r: string): { equipamentoId: string; idFoto: string; hashLink: string } | null {
  const m = /^([A-Za-z0-9_-]{1,64})\|([0-9a-f]{32})\|([0-9a-f]{16})$/.exec(r);
  return m ? { equipamentoId: m[1], idFoto: m[2], hashLink: m[3] } : null;
}

/** Analisa a planilha. Nada é baixado nem gravado; o servidor analisa DE NOVO a cada lote gravado. */
export function analisarFotos(abas: AbaPlanilha[], ctx: ContextoFotos): AnaliseFotos {
  const lida = lerLinhas(abas, { colunas: COLUNAS_FOTOS, valor: "url_foto", oQue: "o link da foto", deQue: "a foto", limite: MAX_LINHAS_FOTOS });
  const procurar = buscadorDeEquipamento(ctx.equipamentos);
  const vistas = new Map<string, LinhaFoto>(); // equipamento|hash do link → 1ª linha
  const ocupadas = new Map<string, number>(); // equipamento → fotos que esta planilha já pôs

  const linhas: LinhaFoto[] = lida.linhas.map(({ serie, patrimonio, valor: url, ...onde }) => {
    const base = { ...onde, chave: serie ?? patrimonio ?? "", url };
    const b = procurar(serie, patrimonio);
    if (!b.equipamento) return { ...base, situacao: b.situacao, motivo: b.motivo };
    const achado = b.equipamento;
    const comEquip = { ...base, equipamentoId: achado.id, equipamento: achado.rotulo };
    const c = conferirLink(url);
    if (!c.ok) return { ...comEquip, situacao: "link_erro", motivo: c.erro };
    const hashLink = hashDoLink(c.url.toString());
    const k = `${achado.id}|${hashLink}`;
    const antes = vistas.get(k);
    if (antes) return { ...comEquip, hashLink, situacao: "repetido", motivo: `a mesma foto da ${lugar(antes)}` };
    vistas.set(k, { ...comEquip, situacao: "achado" });
    if (ctx.jaImportadas.has(k)) return { ...comEquip, hashLink, situacao: "repetido", jaImportada: true, motivo: "esta foto já foi importada para este equipamento" };
    const ja = (ocupadas.get(achado.id) ?? 0) + achado.nFotos;
    if (ja >= MAX_FOTOS_EQUIPAMENTO) return { ...comEquip, hashLink, situacao: "sem_espaco", motivo: `o equipamento já ${achado.nFotos >= MAX_FOTOS_EQUIPAMENTO ? "tem" : "ficaria com"} ${MAX_FOTOS_EQUIPAMENTO} fotos (as que ele já tem não são tiradas)` };
    ocupadas.set(achado.id, (ocupadas.get(achado.id) ?? 0) + 1);
    return { ...comEquip, hashLink, situacao: "achado" };
  });

  const resumo = { total: linhas.length, achado: 0, nao_achado: 0, repetido: 0, link_erro: 0, sem_espaco: 0 };
  for (const l of linhas) resumo[l.situacao]++;
  return { linhas, resumo, colunasIgnoradas: lida.colunasIgnoradas, puladas: lida.puladas, abasIgnoradas: lida.abasIgnoradas };
}

/** O modelo: cabeçalho + exemplo e a aba de instruções */
export function modeloFotos() {
  const cabecalho = COLUNAS_FOTOS.map((c) => c.titulo);
  const exemplo = COLUNAS_FOTOS.map((c) => c.exemplo);
  const instrucoes = [
    ["coluna", "obrigatória", "o que preencher"],
    ...COLUNAS_FOTOS.map((c) => [c.titulo, c.obrig ? "sim" : c.chave === "patrimonio" ? "uma das duas" : "uma das duas", c.ajuda]),
    [],
    ["Importante", "", "Os equipamentos precisam estar cadastrados (importe a planilha de equipamentos antes). A foto se prende ao equipamento desta empresa com o mesmo nº de série (ou patrimônio)."],
    ["", "", "Se o equipamento já tem foto, a nova entra como a primeira (a capa) e a antiga continua. Cada equipamento tem no máximo 5 fotos."],
    ["", "", "Mais de uma foto do mesmo equipamento: uma linha para cada link, na ordem em que devem aparecer."],
    ["", "", "A planilha de equipamentos exportada do sistema anterior também serve, com todas as abas. Linha sem foto é pulada."],
    ["", "", "O link precisa ser https e abrir a imagem sem login (público). O sistema baixa, reduz para identificação e guarda; o link não é guardado."],
    ["", "", `Até ${MAX_LINHAS_FOTOS} linhas por arquivo. Nada é gravado antes da sua confirmação na prévia. Desfazer a importação tira só as fotos que ela pôs.`],
  ];
  return { cabecalho, exemplo, instrucoes };
}
