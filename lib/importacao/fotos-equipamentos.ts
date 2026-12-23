/**
 * IMPORTAÇÃO "FOTOS DOS EQUIPAMENTOS" (Implantação) — a parte pura: as colunas, o modelo e a ANÁLISE da planilha.
 * Serve para a empresa que vem do Field Control ou de outro sistema e tem a foto de cada equipamento num link.
 *
 * A planilha (CSV/XLSX): `numero_serie` (ou `patrimonio`) e `url_foto` (link https de uma imagem pública).
 * Cada linha cai em UMA situação (a prévia mostra todas antes de gravar):
 *  - "achado": o equipamento DA EMPRESA com essa chave existe → a foto será baixada e presa nele;
 *  - "nao_achado": sem chave, ou nenhum equipamento com essa chave;
 *  - "repetido": a mesma foto (equipamento + link) já apareceu numa linha anterior, ou já foi importada antes (e
 *    continua no equipamento), ou a chave está em mais de um equipamento (não dá para saber qual);
 *  - "link_erro": o link não é https, tem credencial/porta, aponta para endereço interno… (a forma; o download em si
 *    só acontece ao gravar, e o erro dele vai para o resultado);
 *  - "sem_espaco": o equipamento já tem (ou ficaria com) mais de 5 fotos — a foto antiga NUNCA é tirada.
 * A chave é normalizada como no resto da importação (`chaveCodigo`: sem espaço, hífen, ponto, barra; maiúsculas).
 * Várias linhas com links DIFERENTES para o mesmo equipamento = várias fotos, na ordem da planilha.
 */
import { createHash } from "node:crypto";
import type { Celula, Tabela } from "@/lib/folha/planilha";
import { chaveCodigo } from "@/lib/importacao/entidades";
import { ErroImportacao, mapearCabecalho, texto, type ColunaImportacao } from "@/lib/importacao/motor";
import { conferirLink } from "@/lib/arquivos/baixar-imagem";
import { MAX_FOTOS_EQUIPAMENTO, MAX_LINHAS_FOTOS, type AnaliseFotos, type LinhaFoto, type SituacaoFoto } from "@/lib/importacao/fotos-equipamentos-regras";

export * from "@/lib/importacao/fotos-equipamentos-regras";

export const COLUNAS_FOTOS: ColunaImportacao[] = [
  { chave: "numero_serie", titulo: "numero_serie", ajuda: "Nº de série do equipamento já cadastrado (com ou sem hífen/espaço; maiúscula ou minúscula, tanto faz)", exemplo: "LGX-0001", apelidos: ["serie", "n_serie", "no_de_serie", "n_de_serie", "numero_de_serie", "serial", "numero_serie_equipamento"] },
  { chave: "patrimonio", titulo: "patrimonio", ajuda: "Patrimônio ou TAG, quando não há nº de série", exemplo: "", apelidos: ["tag", "etiqueta", "patrimonio_tag", "codigo_patrimonio", "tag_patrimonio"] },
  { chave: "url_foto", titulo: "url_foto", obrig: true, ajuda: "Link https da foto (imagem pública, JPG/PNG/WebP/GIF, até 5 MB)", exemplo: "https://exemplo.com.br/fotos/lgx-0001.jpg", apelidos: ["url", "foto", "link", "link_foto", "url_imagem", "imagem", "foto_url"] },
];

/** O equipamento como a análise precisa (sem as fotos em si: só quantas tem) */
export interface EquipamentoFoto { id: string; numeroSerie: string | null; patrimonio: string | null; ativo: boolean; nFotos: number; rotulo: string }

export interface ContextoFotos {
  equipamentos: EquipamentoFoto[];
  /** `${equipamentoId}|${hashDoLink}` das fotos já importadas (e que continuam no equipamento) → o lote e a linha que puseram */
  jaImportadas: ReadonlyMap<string, { loteId: string; linha: number | null }>;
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

const vazia = (c: Celula) => c == null || (typeof c === "string" && c.trim() === "");

/** Analisa a planilha. Nada é baixado nem gravado; o servidor analisa DE NOVO a cada lote gravado. */
export function analisarFotos(tabela: Tabela, ctx: ContextoFotos): AnaliseFotos {
  const iCab = tabela.findIndex((l) => l.some((c) => !vazia(c)));
  if (iCab < 0) throw new ErroImportacao("A planilha está vazia.");
  const { mapa, ignoradas } = mapearCabecalho(tabela[iCab], COLUNAS_FOTOS);
  if (!mapa.has("url_foto")) throw new ErroImportacao("Falta a coluna url_foto (o link da foto). Baixe o modelo e confira o cabeçalho.");
  if (!mapa.has("numero_serie") && !mapa.has("patrimonio")) throw new ErroImportacao("Falta a coluna numero_serie (ou patrimonio), que diz de qual equipamento é a foto.");
  const corpo = tabela.slice(iCab + 1).map((l, i) => ({ l, linha: iCab + 2 + i })).filter(({ l }) => l.some((c) => !vazia(c)));
  if (!corpo.length) throw new ErroImportacao("A planilha não tem nenhuma linha preenchida abaixo do cabeçalho.");
  if (corpo.length > MAX_LINHAS_FOTOS) throw new ErroImportacao(`A planilha tem ${corpo.length} linhas; o limite é ${MAX_LINHAS_FOTOS} por importação. Divida em arquivos menores.`);

  // Índices pela chave normalizada (a mesma regra da importação de equipamentos)
  const porSerie = new Map<string, EquipamentoFoto[]>();
  const porPat = new Map<string, EquipamentoFoto[]>();
  for (const e of ctx.equipamentos) {
    if (e.numeroSerie?.trim()) { const k = chaveCodigo(e.numeroSerie); porSerie.set(k, [...(porSerie.get(k) ?? []), e]); }
    if (e.patrimonio?.trim()) { const k = chaveCodigo(e.patrimonio); porPat.set(k, [...(porPat.get(k) ?? []), e]); }
  }
  // Mais de um com a mesma chave: se só UM está ativo, é ele (o inativo é o que foi trocado); senão, não adivinha
  const escolher = (l: EquipamentoFoto[] | undefined) => {
    if (!l?.length) return { e: undefined, n: 0 };
    if (l.length === 1) return { e: l[0], n: 1 };
    const ativos = l.filter((x) => x.ativo);
    return ativos.length === 1 ? { e: ativos[0], n: 1 } : { e: undefined, n: l.length };
  };
  const vistas = new Map<string, number>(); // equipamento|hash do link → 1ª linha
  const ocupadas = new Map<string, number>(); // equipamento → fotos que esta planilha já pôs
  const celula = (l: Celula[], k: string) => { const i = mapa.get(k); return i === undefined ? undefined : texto(l[i] ?? null); };

  const linhas: LinhaFoto[] = corpo.map(({ l, linha }) => {
    const serie = celula(l, "numero_serie");
    const pat = celula(l, "patrimonio");
    const url = celula(l, "url_foto") ?? "";
    const chave = serie ?? pat ?? "";
    const base = { linha, chave, url };
    if (!serie && !pat) return { ...base, situacao: "nao_achado", motivo: "sem nº de série nem patrimônio" };
    const porS = serie ? escolher(porSerie.get(chaveCodigo(serie))) : { e: undefined, n: 0 };
    const porP = !porS.e && !porS.n && pat ? escolher(porPat.get(chaveCodigo(pat))) : { e: undefined, n: 0 };
    const achado = porS.e ?? porP.e;
    const nAmbiguo = porS.n > 1 ? porS.n : porP.n > 1 ? porP.n : 0;
    if (!achado && nAmbiguo) return { ...base, situacao: "repetido", motivo: `${porS.n > 1 ? "o nº de série" : "o patrimônio"} “${porS.n > 1 ? serie : pat}” está em ${nAmbiguo} equipamentos: não é possível saber qual. Use o id_sistema` };
    if (!achado) return { ...base, situacao: "nao_achado", motivo: `nenhum equipamento com ${serie ? `o nº de série “${serie}”` : `o patrimônio “${pat}”`}` };
    const comEquip = { ...base, equipamentoId: achado.id, equipamento: achado.rotulo };
    if (!url) return { ...comEquip, situacao: "link_erro", motivo: "sem link da foto" };
    const c = conferirLink(url);
    if (!c.ok) return { ...comEquip, situacao: "link_erro", motivo: c.erro };
    const hashLink = hashDoLink(c.url.toString());
    const k = `${achado.id}|${hashLink}`;
    if (vistas.has(k)) return { ...comEquip, hashLink, situacao: "repetido", motivo: `a mesma foto da linha ${vistas.get(k)}` };
    vistas.set(k, linha);
    if (ctx.jaImportadas.has(k)) return { ...comEquip, hashLink, situacao: "repetido", motivo: "esta foto já foi importada para este equipamento" };
    const ja = (ocupadas.get(achado.id) ?? 0) + achado.nFotos;
    if (ja >= MAX_FOTOS_EQUIPAMENTO) return { ...comEquip, hashLink, situacao: "sem_espaco", motivo: `o equipamento já ${achado.nFotos >= MAX_FOTOS_EQUIPAMENTO ? "tem" : "ficaria com"} ${MAX_FOTOS_EQUIPAMENTO} fotos (as que ele já tem não são tiradas)` };
    ocupadas.set(achado.id, (ocupadas.get(achado.id) ?? 0) + 1);
    return { ...comEquip, hashLink, situacao: "achado" };
  });

  const resumo = { total: linhas.length, achado: 0, nao_achado: 0, repetido: 0, link_erro: 0, sem_espaco: 0 };
  for (const l of linhas) resumo[l.situacao]++;
  return { linhas, resumo, colunasIgnoradas: ignoradas };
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
    ["", "", "O link precisa ser https e abrir a imagem sem login (público). O sistema baixa, reduz para identificação e guarda; o link não é guardado."],
    ["", "", `Até ${MAX_LINHAS_FOTOS} linhas por arquivo. Nada é gravado antes da sua confirmação na prévia. Desfazer a importação tira só as fotos que ela pôs.`],
  ];
  return { cabecalho, exemplo, instrucoes };
}
