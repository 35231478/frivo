/**
 * R1 "Executado por": GRAVAR e LER a assinatura do colaborador, no servidor. Um jeito só de gravar
 * (`gravarAssinaturaTecnico`), chamado pela ficha do escritório (PUT/DELETE /api/tecnicos/<id>/assinatura) e pelo
 * Perfil do app do técnico (que grava no MESMO campo).
 *
 *  - Armazenamento LIGADO: o PNG vai para o armazenamento (tipo "assinatura-tecnico", conferido por tamanho e SHA-256)
 *    e a linha guarda só a chave (url vazia). DESLIGADO ou falhou: o data URL fica na própria linha (chave vazia).
 *  - O HISTÓRICO não é gravado aqui: o gatilho do banco (prisma/sql/2027-04-12_tecnico_assinatura.sql) insere em
 *    `tecnico_assinaturas` a cada troca ou remoção, e preenche `assinatura_em`. Por isso vale para qualquer escritor.
 *  - Arquivo antigo NUNCA é apagado: o histórico aponta para ele (relatório concluído antes da troca).
 */
import { prisma } from "@/lib/prisma";
import { decodificarDataUrl } from "@/lib/anexos-server";
import { identificarTipo } from "@/lib/anexos";
import { chaveDaEmpresa } from "@/lib/arquivos/chave";
import { conteudoComoDataUrl, criarComArquivo, guardar } from "@/lib/arquivos/servidor";
import { ASSINATURA_TECNICO_MAX_BYTES, ehPngDataUrl } from "@/lib/colaborador/assinatura";

export type ResultadoAssinatura = { ok: true; temAssinatura: boolean } | { ok: false; erro: "nao-encontrado" | "invalida" };

/**
 * Grava (ou, com `dataUrl` null, remove) a assinatura do colaborador DESTA empresa. Colaborador de outra empresa ou
 * inexistente: "nao-encontrado" (nada muda). PNG inválido ou grande demais: "invalida".
 */
export async function gravarAssinaturaTecnico(empresaId: string, tecnicoId: string, dataUrl: string | null): Promise<ResultadoAssinatura> {
  const t = await prisma.tecnico.findFirst({ where: { id: tecnicoId, empresaId }, select: { id: true } });
  if (!t) return { ok: false, erro: "nao-encontrado" };

  if (dataUrl === null) {
    await prisma.tecnico.update({ where: { id: t.id }, data: { assinaturaUrl: null, assinaturaChave: null } });
    return { ok: true, temAssinatura: false };
  }

  const bytes = ehPngDataUrl(dataUrl) ? decodificarDataUrl(dataUrl) : null;
  if (!bytes || bytes.length > ASSINATURA_TECNICO_MAX_BYTES || identificarTipo(bytes) !== "image/png") return { ok: false, erro: "invalida" };

  const g = await guardar(empresaId, "assinatura-tecnico", bytes, "image/png");
  const dados = g.ok ? { assinaturaChave: g.chave, assinaturaUrl: null } : { assinaturaUrl: dataUrl, assinaturaChave: null };
  // Se gravar a linha falhar, o arquivo enviado (nunca referenciado) é apagado
  await criarComArquivo([g.ok ? g : null], () => prisma.tecnico.update({ where: { id: t.id }, data: dados }));
  return { ok: true, temAssinatura: true };
}

/** Uma assinatura guardada (linha de `tecnicos` ou do histórico) como data URL, para a tela e o PDF. null: sem ou indisponível */
export async function assinaturaComoDataUrl(a: { url: string | null; chave: string | null }, empresaId: string): Promise<string | null> {
  if (a.chave) {
    if (!chaveDaEmpresa(a.chave, empresaId)) return null;
    return conteudoComoDataUrl({ conteudo: "", chaveArquivo: a.chave, tipo: "image/png" });
  }
  return a.url && ehPngDataUrl(a.url) ? a.url : null;
}

/** A assinatura ATUAL do colaborador (ficha do escritório, Perfil do app). null: sem assinatura */
export async function assinaturaAtualDoTecnico(empresaId: string, tecnicoId: string): Promise<{ url: string; em: Date | null } | null> {
  const t = await prisma.tecnico.findFirst({ where: { id: tecnicoId, empresaId }, select: { assinaturaUrl: true, assinaturaChave: true, assinaturaEm: true } });
  if (!t) return null;
  const url = await assinaturaComoDataUrl({ url: t.assinaturaUrl, chave: t.assinaturaChave }, empresaId);
  return url ? { url, em: t.assinaturaEm } : null;
}
