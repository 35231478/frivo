/**
 * FOTOS DO RELATÓRIO PELO LINK — regras puras (teste de campo 05/12, PR R1).
 *
 * A página pública não leva mais a foto inteira dentro do HTML (eram 65 MB numa OS com 99 fotos). Cada foto tem uma
 * `ref` (de onde veio) e a página aponta para a rota de foto do PRÓPRIO link, protegida pelo mesmo token:
 *   - `tam=mini`: a miniatura da grade (~320 px);
 *   - `tam=cheia`: o tamanho de impressão (lib/arquivos/foto-reduzir › reduzirFoto), aberta no toque.
 * Quem ainda usa a `url` de sempre (PDF, versão do escritório) não passa por aqui.
 *
 * Refs: "fa:<id>" fotos_atendimento · "re:<id>" resposta do formulário do equipamento · "ra:<id>" resposta do
 * formulário da atividade · "ax:<id>" foto do serviço (anexo da OS) · "cf:<id>" foto do chat posta no relatório ·
 * "sa:<id>" foto de serviço adicional · "eq:<id>" a foto do cadastro do equipamento (a capa; R4, miniatura do cabeçalho) ·
 * "tc:<id>" a foto de perfil do técnico que atendeu (anotação 07/12, bloco "Quem atendeu") ·
 * "tm:<id>" a foto da equipe da atividade (17/12, ao lado do nome da equipe no "Quem atendeu").
 */
import type { FotoRelatorio } from "@/lib/relatorio-os/dados";

export const ORIGENS_FOTO = ["fa", "re", "ra", "ax", "cf", "sa", "eq", "tc", "tm"] as const;
export type OrigemFoto = (typeof ORIGENS_FOTO)[number];
export type TamanhoFoto = "mini" | "cheia";

const ID_REF = /^[A-Za-z0-9_-]{1,64}$/;

export const refFoto = (origem: OrigemFoto, id: string) => `${origem}:${id}`;

/** "fa:abc" → { origem, id }; qualquer outra coisa → null */
export function lerRefFoto(ref: string | null | undefined): { origem: OrigemFoto; id: string } | null {
  const m = /^([a-z]{2})[:.]([A-Za-z0-9_-]+)$/.exec(ref ?? "");
  if (!m || !(ORIGENS_FOTO as readonly string[]).includes(m[1]) || !ID_REF.test(m[2])) return null;
  return { origem: m[1] as OrigemFoto, id: m[2] };
}

/** O tamanho pedido na rota: só "cheia" muda; o resto é miniatura */
export const tamanhoFoto = (v: string | null | undefined): TamanhoFoto => (v === "cheia" ? "cheia" : "mini");

/** Onde ficam as fotos de um link: a base da rota (sem a barra final) e o token, quando ele vai na consulta */
export interface LinkFotos { base: string; t?: string }

/** A URL da foto na rota do link ("fa:abc" vira "fa.abc" no caminho: nada a codificar) */
export function urlFoto(l: LinkFotos, ref: string, tam: TamanhoFoto): string {
  const q = new URLSearchParams();
  if (l.t) q.set("t", l.t);
  q.set("tam", tam);
  return `${l.base}/${ref.replace(":", ".")}?${q.toString()}`;
}

/**
 * A foto apontando para a rota: `url` = miniatura (na impressão, a cheia) e `urlCheia` = a do visualizador. Sem `ref`,
 * fica como veio (se ainda tiver url); sem url nem ref, sai.
 */
export function linkarFoto(f: FotoRelatorio, l: LinkFotos, impressao = false): FotoRelatorio | null {
  if (!f.ref) return f.url ? f : null;
  const cheia = urlFoto(l, f.ref, "cheia");
  return { ...f, url: impressao ? cheia : urlFoto(l, f.ref, "mini"), urlCheia: cheia };
}
export const linkarFotos = (fs: FotoRelatorio[], l: LinkFotos, impressao = false) =>
  fs.map((f) => linkarFoto(f, l, impressao)).filter((f): f is FotoRelatorio => !!f);

/** Os blocos, os adicionais e as demais listas de fotos de um documento, todos pela rota */
export function linkarDocumento<T extends {
  equipamentos?: { fotos: FotoRelatorio[]; fotoCadastro?: FotoRelatorio | null }[]; blocos?: { fotos: FotoRelatorio[]; fotoCadastro?: FotoRelatorio | null }[] | null;
  adicionais?: { fotos: FotoRelatorio[] }[]; fotosServico?: FotoRelatorio[]; geral?: { fotos: FotoRelatorio[] };
  secoes?: { equipamentos: { fotos: FotoRelatorio[]; fotoCadastro?: FotoRelatorio | null }[]; adicionais: { fotos: FotoRelatorio[] }[]; geral: { fotos: FotoRelatorio[] };
    quem?: { pessoas: { foto: FotoRelatorio | null }[]; fotoEquipe: FotoRelatorio | null } | null }[];
}>(d: T, l: LinkFotos, impressao = false): T {
  const fs = (x: FotoRelatorio[]) => linkarFotos(x, l, impressao);
  // O bloco do equipamento: as fotos e a do cadastro (a miniatura do cabeçalho), todas pela rota
  const bloco = <B extends { fotos: FotoRelatorio[]; fotoCadastro?: FotoRelatorio | null }>(b: B): B =>
    ({ ...b, fotos: fs(b.fotos), ...(b.fotoCadastro && { fotoCadastro: linkarFoto(b.fotoCadastro, l, impressao) }) });
  return {
    ...d,
    ...(d.equipamentos && { equipamentos: d.equipamentos.map(bloco) }),
    ...(d.blocos && { blocos: d.blocos.map(bloco) }),
    ...(d.adicionais && { adicionais: d.adicionais.map((a) => ({ ...a, fotos: fs(a.fotos) })) }),
    ...(d.fotosServico && { fotosServico: fs(d.fotosServico) }),
    ...(d.geral && { geral: { ...d.geral, fotos: fs(d.geral.fotos) } }),
    // relatório único (a2): a seção de cada atividade traz os mesmos blocos, adicionais e formulário, também pela rota
    ...(d.secoes && { secoes: d.secoes.map((s) => ({
      ...s, equipamentos: s.equipamentos.map(bloco), adicionais: s.adicionais.map((a) => ({ ...a, fotos: fs(a.fotos) })),
      geral: { ...s.geral, fotos: fs(s.geral.fotos) },
      ...(s.quem && { quem: {
        ...s.quem, pessoas: s.quem.pessoas.map((p) => ({ ...p, foto: p.foto && linkarFoto(p.foto, l, impressao) })),
        fotoEquipe: s.quem.fotoEquipe && linkarFoto(s.quem.fotoEquipe, l, impressao),
      } }),
    })) }),
  };
}

/* ───────── Respostas de formulário (as telas antigas leem a resposta direto) ───────── */
type RespostaFoto = { id?: string; resposta?: string | null; arquivoUrl: string | null; arquivoCheio?: string | null; campo: { tipo: string } };
const ehImagem = (url: string | null | undefined) => !!url && /^data:image\//.test(url);

/** A resposta é uma foto? (campo de foto com arquivo, ou imagem num campo que não é assinatura; ou já apontada para a rota) */
export const ehFotoResposta = (r: RespostaFoto) =>
  !!r.arquivoUrl && (!!r.arquivoCheio || r.campo.tipo === "FOTO" || (r.campo.tipo !== "ASSINATURA" && ehImagem(r.arquivoUrl)));

/** As respostas-foto apontando para a rota ("ra:<id>"): `arquivoUrl` = miniatura (na impressão, a cheia), `arquivoCheio` = cheia */
export function linkarRespostas<R extends RespostaFoto>(rs: R[], l: LinkFotos, impressao = false): R[] {
  return rs.map((r) => {
    if (!r.id || !ehFotoResposta(r)) return r;
    const ref = refFoto("ra", r.id);
    const cheia = urlFoto(l, ref, "cheia");
    return { ...r, arquivoUrl: impressao ? cheia : urlFoto(l, ref, "mini"), arquivoCheio: cheia };
  });
}
