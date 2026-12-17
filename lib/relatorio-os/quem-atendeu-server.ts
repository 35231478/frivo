/**
 * "Quem atendeu" no PDF (anotação 07/12): a foto de perfil de cada técnico, já redonda e pequena, pronta para embutir.
 * A orientação do celular é aplicada aqui (a foto tirada deitada sai em pé) e os metadados saem.
 */
import sharp from "sharp";
import { prisma } from "@/lib/prisma";
import { decodificarDataUrl } from "@/lib/anexos-server";
import { COM_FOTO_DE_PERFIL } from "@/lib/relatorio-os/executado-por-server";

/** Lado do PNG: nítido a ~30 pt no PDF impresso, leve no arquivo */
const LADO = 128;

/** A foto quadrada, recortada no centro, com o fundo fora do círculo transparente (PNG); imagem que não abre: null */
export async function fotoRedonda(bytes: Uint8Array): Promise<Buffer | null> {
  try {
    const quadrada = await sharp(bytes, { failOn: "none" }).rotate().resize(LADO, LADO, { fit: "cover", position: "attention" }).png().toBuffer();
    const mascara = Buffer.from(`<svg width="${LADO}" height="${LADO}"><circle cx="${LADO / 2}" cy="${LADO / 2}" r="${LADO / 2}" fill="#fff"/></svg>`);
    return await sharp(quadrada).composite([{ input: mascara, blend: "dest-in" }]).png().toBuffer();
  } catch {
    return null;
  }
}

/** As fotos de perfil (data URL PNG redonda) dos técnicos pedidos, só os desta empresa que têm uma */
export async function fotosDePerfilParaPdf(empresaId: string, tecnicoIds: string[]): Promise<Record<string, string>> {
  if (!tecnicoIds.length) return {};
  const linhas = await prisma.tecnico.findMany({ where: { empresaId, id: { in: tecnicoIds }, ...COM_FOTO_DE_PERFIL }, select: { id: true, avatar: true } });
  const pares = await Promise.all(linhas.map(async (l): Promise<[string, string] | null> => {
    const bytes = l.avatar ? decodificarDataUrl(l.avatar) : null;
    const png = bytes?.length ? await fotoRedonda(bytes) : null;
    return png ? [l.id, `data:image/png;base64,${png.toString("base64")}`] : null;
  }));
  return Object.fromEntries(pares.filter((p): p is [string, string] => !!p));
}

/** 17/12: a foto da equipe (data URL PNG redonda), ao lado do nome da equipe; sem foto ou de outra empresa: null */
export async function fotoDaEquipeParaPdf(empresaId: string, equipeId: string): Promise<string | null> {
  const l = await prisma.equipe.findFirst({ where: { id: equipeId, empresaId }, select: { foto: true } });
  const bytes = l?.foto ? decodificarDataUrl(l.foto) : null;
  const png = bytes?.length ? await fotoRedonda(bytes) : null;
  return png ? `data:image/png;base64,${png.toString("base64")}` : null;
}
