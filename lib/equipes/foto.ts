import { prisma } from "@/lib/prisma";
import { validarFoto } from "@/lib/anexos-server";

/**
 * FOTO DA EQUIPE (anotação do Edione, Operacional 1: "foto do colaborador ou da equipe no lugar das iniciais").
 * O colaborador já tinha foto; a equipe só tinha a cor. A foto é opcional: sem ela, a lista de OS continua com a
 * bolinha da cor.
 *
 * Como a do colaborador (lib/colaborador/foto-server): as listas levam o ENDEREÇO (/api/equipes/:id/foto), nunca o
 * base64, e `?v=` muda quando a equipe é salva, para o navegador não mostrar a foto antiga.
 */
export const urlFotoEquipe = (id: string, versao: Date | number) =>
  `/api/equipes/${id}/foto?v=${typeof versao === "number" ? versao : versao.getTime()}`;

/** O endereço da foto de cada equipe pedida que tem foto (sem ler a foto). */
export async function fotosDasEquipes(ids: string[]): Promise<Map<string, string>> {
  const unicos = [...new Set(ids)];
  if (!unicos.length) return new Map();
  const linhas = await prisma.$queryRaw<{ id: string; versao: Date }[]>`
    SELECT id, atualizado_em AS versao FROM equipes WHERE id = ANY(${unicos}) AND foto IS NOT NULL AND foto <> ''`;
  return new Map(linhas.map((l) => [l.id, urlFotoEquipe(l.id, new Date(l.versao))]));
}

/**
 * O campo `foto` que veio do formulário, pronto para gravar:
 *  - ausente: não mexe (undefined);
 *  - vazio: tira a foto (null);
 *  - imagem: o data URL normalizado, com o tipo decidido pelos bytes (o mesmo filtro da foto do colaborador).
 */
export function fotoParaGravar(valor: string | undefined): { ok: true; foto: string | null | undefined } | { ok: false; erro: string } {
  if (valor === undefined) return { ok: true, foto: undefined };
  if (!valor.trim()) return { ok: true, foto: null };
  const r = validarFoto(valor);
  if (!r.ok) return { ok: false, erro: `Foto da equipe: ${r.erro}` };
  return { ok: true, foto: r.arquivo.conteudo };
}
