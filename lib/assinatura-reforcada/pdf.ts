/**
 * O PDF DA ASSINATURA REFORÇADA: o texto com os títulos em negrito, a rubrica no pé de todas as folhas, as assinaturas da
 * empresa e do colaborador e a prova (localização, código de integridade e vistos). Usado pelo contrato da admissão e pelos
 * documentos gerados. O papel assinado sem a prova reforçada não passa por aqui.
 */
import type { PDFDocument, PDFFont } from "pdf-lib";
import { C, MARGEM, type Desenho } from "@/lib/pdf/desenho";
import { embutirFoto } from "@/lib/pdf/imagem";
import type { EmpresaDoTimbre } from "@/lib/pdf/timbre";
import { formatarCpfCnpj, formatarData, formatarDataHora } from "@/lib/utils";
import { negritoDaLinha } from "@/lib/assinatura-reforcada/partes";
import { ROTULO_CANAL, textoDaLocalizacao, type CanalDaAssinatura } from "@/lib/assinatura-reforcada/regras";
import type { LinhaProva } from "@/lib/assinatura-reforcada/prova-server";

/** A prova pronta para o papel (só a já assinada) */
export interface ProvaNoPdf {
  canal: string; localizacao: string; hash: string; desenho: string | null;
  /** A hora em que a foto, o desenho e a localização foram colhidos, quando vieram de outra assinatura da mesma admissão */
  sequencia: string | null;
  representante: { nome: string; cargo: string; em: string } | null;
  vistos: { titulo: string; em: string }[];
}

const comSegundos = (d: Date) => formatarData(d, "dd/MM/yyyy HH:mm:ss");

/** null = o papel não tem a prova reforçada (assinado antes, ou com a chave desligada): segue o desenho de sempre */
export function provaParaPdf(p: LinhaProva | null | undefined): ProvaNoPdf | null {
  if (!p?.assinadaEm || !p.hash) return null;
  return {
    canal: ROTULO_CANAL[p.canal as CanalDaAssinatura] ?? "—",
    localizacao: `${textoDaLocalizacao(p)}${p.localizacaoEm ? `, às ${formatarData(p.localizacaoEm, "HH:mm:ss")} de ${formatarData(p.localizacaoEm)}` : ""}`,
    hash: p.hash, desenho: p.desenho, sequencia: p.sequenciaEm ? comSegundos(p.sequenciaEm) : null,
    representante: p.representanteNome ? { nome: p.representanteNome, cargo: p.representanteCargo ?? "", em: p.representanteEm ? formatarDataHora(p.representanteEm) : "" } : null,
    vistos: p.vistos.map((v) => ({ titulo: v.titulo, em: comSegundos(v.em) })),
  };
}

/** "Clima Modelo (Clima Modelo Refrigeração Ltda)": o nome fantasia com a razão social ao lado, quando são diferentes */
export function fantasiaERazao(e: Pick<EmpresaDoTimbre, "nome" | "nomeFantasia">): string {
  const fantasia = e.nomeFantasia?.trim();
  return fantasia && fantasia !== e.nome.trim() ? `${fantasia} (${e.nome.trim()})` : e.nome;
}

/** Quem é a empresa e quem é o colaborador, no alto do papel */
export const partesDoPapel = (e: Pick<EmpresaDoTimbre, "nome" | "nomeFantasia"> & { cnpj?: string | null }, c: { nome: string; cpf: string }) => [
  { rotulo: "Empresa", valor: fantasiaERazao(e) }, { rotulo: "CNPJ", valor: e.cnpj?.trim() ? formatarCpfCnpj(e.cnpj) : "—" },
  { rotulo: "Colaborador", valor: c.nome }, { rotulo: "CPF", valor: c.cpf || "—" },
];

/** O texto corrido com o título, a cláusula e o anexo em negrito. Só a aparência: nenhuma letra do texto muda. */
export function textoComTitulos(d: Desenho, texto: string, op: { tamanho?: number; entrelinha?: number; depois?: number } = {}) {
  const tamanho = op.tamanho ?? 9.5, entrelinha = op.entrelinha ?? tamanho * 1.45;
  const linhas = d.limpo(String(texto ?? "").trim()).split("\n");
  linhas.forEach((linha, i) => {
    if (!linha.trim()) { if (d.y > d.topo + 1) d.y += entrelinha; return; }
    const n = negritoDaLinha(linha, i ? linhas[i - 1] : undefined);
    const quebradas = n > 0 && n < linha.trimEnd().length
      ? emDoisPesos(d, linha.slice(0, n), linha.slice(n), tamanho)
      : d.linhas(linha, d.util, tamanho, n ? d.negrito : d.normal).map((t) => [{ t, x: 0, f: n ? d.negrito : d.normal }]);
    quebradas.forEach((trechos, k) => {
      const faltam = quebradas.length - k;
      // O título leva junto o começo do que ele nomeia; nem a primeira nem a última linha do parágrafo fica sozinha
      d.garantir(entrelinha * (k === 0 && n ? Math.min(faltam, 2) + 2 : k === 0 ? Math.min(faltam, faltam === 3 ? 3 : 2) : faltam === 2 && quebradas.length > 3 ? 2 : 1));
      for (const p of trechos) d.escrever(p.t, MARGEM + p.x, d.y, { tamanho, fonte: p.f });
      d.y += entrelinha;
    });
  });
  d.espaco(op.depois ?? 0);
}

interface Trecho { t: string; x: number; f: PDFFont }
/** A cláusula que segue com o texto na mesma linha: o rótulo em negrito e o resto normal, quebrando juntos */
function emDoisPesos(d: Desenho, rotulo: string, resto: string, tamanho: number): Trecho[][] {
  const palavras = [...rotulo.split(/\s+/).filter(Boolean).map((t) => ({ t, f: d.negrito })), ...resto.split(/\s+/).filter(Boolean).map((t) => ({ t, f: d.normal }))];
  const linhas: Trecho[][] = [[]], espaco = d.normal.widthOfTextAtSize(" ", tamanho);
  let x = 0;
  for (const { t, f } of palavras) {
    const partes = f.widthOfTextAtSize(t, tamanho) > d.util ? d.linhas(t, d.util, tamanho, f) : [t];
    for (const p of partes) {
      const w = f.widthOfTextAtSize(p, tamanho);
      if (x && x + espaco + w > d.util) { linhas.push([]); x = 0; }
      const linha = linhas[linhas.length - 1], ultimo = linha[linha.length - 1];
      if (x) x += espaco;
      // As palavras do mesmo peso são um texto só: o PDF continua copiável e pesquisável
      if (ultimo && ultimo.f === f) ultimo.t += ` ${p}`; else linha.push({ t: p, x, f });
      x += w;
    }
  }
  return linhas;
}

/** Liga a rubrica no pé de todas as folhas. Chamar ANTES da primeira folha: o pé reserva o espaço dela. */
export async function comRubrica(doc: PDFDocument, d: Desenho, p: ProvaNoPdf, assinatura: { nome: string | null; em: string | null }) {
  d.m.rubrica = { imagem: await embutirFoto(doc, p.desenho), texto: `Rubrica: ${assinatura.nome ?? "—"} · ${assinatura.em ?? "—"} · Código ${p.hash.slice(0, 16)}` };
}

/** As assinaturas e a prova inteira, no fim do papel */
export async function provaReforcada(doc: PDFDocument, d: Desenho, p: ProvaNoPdf, dados: {
  empresa: Pick<EmpresaDoTimbre, "nome" | "nomeFantasia">; colaborador: { nome: string; cpf: string }; selfie: string | null;
  assinatura: { nome: string | null; em: string | null; ip: string | null; navegador: string | null };
}) {
  const imagem = d.m.rubrica?.imagem ?? null, a = dados.assinatura;
  const quem = [
    ...(p.representante ? [{ nome: p.representante.nome, apoio: [p.representante.cargo, dados.empresa.nome.trim(), `Assinado em ${p.representante.em}`].filter(Boolean).join("\n") }] : []),
    { nome: a.nome ?? dados.colaborador.nome, apoio: `CPF ${dados.colaborador.cpf}\nAssinado em ${a.em ?? "—"}`, imagem },
  ];
  d.espaco(6);
  d.titulo("Assinaturas", 120);
  d.assinaturas(quem);
  d.espaco(10);

  const prova = [
    { rotulo: "Assinado por", valor: a.nome?.trim() || "—" }, { rotulo: "Data e hora", valor: a.em ?? "—" },
    { rotulo: "Endereço de IP", valor: a.ip?.trim() || "—" }, { rotulo: "Assinado por meio de", valor: p.canal },
  ];
  const largos = [
    ...(p.sequencia ? [{ rotulo: "Foto, desenho e localização", valor: `Colhidos em ${p.sequencia}, na mesma sequência de assinaturas da admissão` }] : []),
    { rotulo: "Localização", valor: p.localizacao }, { rotulo: "Navegador", valor: a.navegador?.trim() || "—" }, { rotulo: "Código de integridade do texto (SHA-256)", valor: p.hash }];
  d.manterJunto(23 + d.alturaCampos(prova) + d.alturaCampos(largos, { colunas: 1 }));
  d.titulo("Prova da assinatura");
  d.campos(prova);
  d.campos(largos, { colunas: 1 });

  d.tabela([{ titulo: "Parte lida", largura: d.util - 130 }, { titulo: "Visto em", largura: 130 }], p.vistos.map((v) => [v.titulo, v.em]), { secao: "Vistos" });

  const foto = await embutirFoto(doc, dados.selfie);
  if (foto) {
    const escala = Math.min(150 / foto.width, 200 / foto.height, 1), w = foto.width * escala, h = foto.height * escala;
    d.garantir(h + 26);
    d.escrever("Foto tirada na assinatura", MARGEM, d.y, { tamanho: 8.25, cor: C.apoio });
    d.y += 14;
    d.pagina.drawImage(foto, { x: MARGEM, y: d.altura - d.y - h, width: w, height: h });
    d.y += h; d.espaco(12);
  }
  d.paragrafo("Documento assinado eletronicamente. O código de integridade é o do texto guardado no sistema: qualquer letra diferente gera outro código.", { tamanho: 8.25, cor: C.apoio });
}
