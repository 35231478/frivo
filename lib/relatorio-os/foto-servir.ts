/**
 * FOTOS DO RELATÓRIO PELO LINK — a rota (servidor). Teste de campo 05/12, PR R1.
 *
 * A página pública aponta cada foto para a rota de foto do próprio link (lib/relatorio-os/foto-link). Aqui:
 *  1. o ESCOPO sai do token do link (o mesmo segredo da página): a atividade (relatório da atividade) ou a OS (relatório
 *     da OS; o de escopo ATIVIDADE fica só na atividade dele). Sem token certo: null → a mesma 404 da página;
 *  2. a foto pedida (`ref`) só é lida se for DAQUELE escopo e da empresa dele (foto de outra atividade, de outra OS ou
 *     de outra empresa: a mesma 404). Na OS inteira, atividade cancelada não entra (ela não sai no relatório);
 *  3. a foto é lida de onde mora (armazenamento, quando tem chave; senão, o banco) e reduzida: `mini` (~320 px) ou
 *     `cheia` (o tamanho de impressão, `reduzirFoto`). Orientação do celular aplicada e metadados retirados.
 * A URL leva o token: cache privado e imutável, sem referrer, fora dos buscadores.
 */
import { prisma } from "@/lib/prisma";
import { decodificarDataUrl } from "@/lib/anexos-server";
import { chaveDaEmpresa } from "@/lib/arquivos/chave";
import { lerBytes } from "@/lib/arquivos/servidor";
import { lerFotoAtendimento, SELECT_LEITURA_FOTO_ATENDIMENTO } from "@/lib/arquivos/foto-atendimento";
import { lerFotoEquipamento } from "@/lib/arquivos/foto-equipamento";
import { reduzirFoto, reduzirMiniatura } from "@/lib/arquivos/foto-reduzir";
import { tokenRelatorioNoFormato } from "@/lib/relatorio-atividade-link";
import { atividadeDoRelatorioCancelada, osCancelada } from "@/lib/publico/cancelado";
import { linkVencido } from "@/lib/publico/validade";
import { aceiteVencidoNoLink, atividadeVencidaNoLink, relatorioVencidoNoLink } from "@/lib/publico/validade-server";
import { lerRefFoto, tamanhoFoto, type TamanhoFoto } from "@/lib/relatorio-os/foto-link";
import { SELECT_FOTOS_CHAT } from "@/lib/relatorio-os/dados";
import { COM_FOTO_DE_PERFIL } from "@/lib/relatorio-os/executado-por-server";

/** De onde o link pode ler fotos: a empresa, a OS e, no relatório de uma atividade, só ela */
export interface EscopoFotoLink { empresaId: string; ordemServicoId: string; atividadeId: string | null }

/** Link do relatório da atividade (/relatorio/atividade/<id>?t=<token>): procura pelo token, confere o id */
export async function escopoDaAtividade(atividadeId: string, token: unknown): Promise<EscopoFotoLink | null> {
  if (!tokenRelatorioNoFormato(token)) return null;
  const a = await prisma.atividadeOs.findUnique({
    where: { tokenRelatorio: token }, select: { id: true, empresaId: true, ordemServicoId: true, status: true, criadoEm: true, concluidaEm: true, ordemServico: { select: { status: true, clienteId: true } } },
  });
  if (!a || a.id !== atividadeId) return null;
  // SEG-12: cancelado, as fotos também não saem pelo link
  if (atividadeDoRelatorioCancelada(a.ordemServico.status, a.status)) return null;
  // Link vencido: as fotos param junto com a página. A criação recente já responde, sem mais idas ao banco por foto
  if (linkVencido([a.criadoEm]) && (await atividadeVencidaNoLink(a))) return null;
  return { empresaId: a.empresaId, ordemServicoId: a.ordemServicoId, atividadeId: a.id };
}

const FORMATO_TOKEN_RELATORIO = /^[A-Za-z0-9_-]{8,80}$/;

/**
 * Link do relatório pelo token público (/relatorio/os/<token> e /relatorio/<token>): a OS do relatório, na empresa
 * dele. A OS toda porque as duas páginas mostram fotos de todas as atividades dela (o /relatorio/<token> de uma
 * atividade também lista o "Relatório técnico" de cada atividade da OS).
 */
export async function escopoDoRelatorio(token: unknown): Promise<EscopoFotoLink | null> {
  if (typeof token !== "string" || !FORMATO_TOKEN_RELATORIO.test(token)) return null;
  const r = await prisma.relatorioOs.findUnique({ where: { tokenPublico: token }, select: { empresaId: true, ordemServicoId: true, criadoEm: true, ordemServico: { select: { status: true } } } });
  if (r && osCancelada(r.ordemServico.status)) return null; // SEG-12
  if (r && linkVencido([r.criadoEm]) && (await relatorioVencidoNoLink(token))) return null;
  return r ? { empresaId: r.empresaId, ordemServicoId: r.ordemServicoId, atividadeId: null } : null;
}

/**
 * DOC-23 — link do aceite (/relatorio/aceite/<token>): a página mostra o relatório da OS do aceite, então a OS toda, na
 * empresa do aceite. Token fora do formato ou inexistente: null.
 */
export async function escopoDoAceite(token: unknown): Promise<EscopoFotoLink | null> {
  if (typeof token !== "string" || !token || token.length > 200) return null;
  const a = await prisma.osAceite.findUnique({ where: { token }, select: { empresaId: true, ordemServicoId: true, criadoEm: true, ordemServico: { select: { status: true } } } });
  if (a && osCancelada(a.ordemServico.status)) return null; // SEG-12
  if (a && linkVencido([a.criadoEm]) && (await aceiteVencidoNoLink(token))) return null;
  return a ? { empresaId: a.empresaId, ordemServicoId: a.ordemServicoId, atividadeId: null } : null;
}

/** O formulário Interno não sai no relatório: a foto dele também não sai pelo link */
const NAO_INTERNO = { formulario: { visibilidade: { not: "INTERNO" as const } } };

/** A atividade da foto tem de ser do escopo (e, na OS inteira, não cancelada) */
const ondeAtividade = (e: EscopoFotoLink) => ({
  empresaId: e.empresaId, ordemServicoId: e.ordemServicoId,
  ...(e.atividadeId ? { id: e.atividadeId } : { status: { not: "CANCELADA" as const } }),
});

type Fonte = { ok: true; bytes: Uint8Array; miniaturaPronta?: boolean } | { ok: false; motivo: "sem-foto" | "indisponivel" };
const SEM_FOTO: Fonte = { ok: false, motivo: "sem-foto" };
const doDataUrl = (url: string | null | undefined): Fonte => {
  const bytes = url ? decodificarDataUrl(url) : null;
  return bytes?.length ? { ok: true, bytes } : SEM_FOTO;
};
/** Linha com arquivo no armazenamento (só chave desta empresa) ou no banco */
async function doArquivo(e: EscopoFotoLink, l: { conteudo: string; chaveArquivo: string | null; tipo: string }): Promise<Fonte> {
  if (l.chaveArquivo && !chaveDaEmpresa(l.chaveArquivo, e.empresaId)) return SEM_FOTO;
  const bytes = await lerBytes(l);
  return bytes?.length ? { ok: true, bytes } : l.chaveArquivo ? { ok: false, motivo: "indisponivel" } : SEM_FOTO;
}

/** Revisão do relatório ao cliente: a foto que o escritório tirou do relatório não abre pelo link */
const NAO_TIRADA = { OR: [{ noRelatorio: null }, { noRelatorio: true }] };

/** Os bytes ORIGINAIS da foto `ref`, só se ela for do escopo; a miniatura já pronta no armazenamento quando há */
export async function fonteDaFoto(ref: string, e: EscopoFotoLink, tam: TamanhoFoto): Promise<Fonte> {
  const r = lerRefFoto(ref);
  if (!r) return SEM_FOTO;
  const atividade = ondeAtividade(e);
  switch (r.origem) {
    case "fa": {
      const l = await prisma.fotoAtendimento.findFirst({ where: { id: r.id, empresaId: e.empresaId, atividade, ...NAO_TIRADA }, select: SELECT_LEITURA_FOTO_ATENDIMENTO });
      if (!l) return SEM_FOTO;
      // miniatura: a do armazenamento quando existe (servida como está); senão, a foto, reduzida aqui
      const pronta = tam === "mini" && !!l.chaveMiniatura;
      const lida = await lerFotoAtendimento(e.empresaId, pronta ? l : { ...l, chaveMiniatura: null }, { miniatura: pronta });
      return lida.ok ? { ok: true, bytes: lida.bytes, miniaturaPronta: pronta && lida.tipo === "image/jpeg" } : lida;
    }
    case "re": {
      const l = await prisma.respostaFormularioEquipamento.findFirst({ where: { id: r.id, empresaId: e.empresaId, atividade, ...NAO_INTERNO }, select: { arquivoUrl: true } });
      return doDataUrl(l?.arquivoUrl);
    }
    case "ra": {
      const l = await prisma.atividadeResposta.findFirst({ where: { id: r.id, atividade, ...NAO_INTERNO }, select: { arquivoUrl: true } });
      return doDataUrl(l?.arquivoUrl);
    }
    case "ax": {
      const l = await prisma.osAnexo.findFirst({
        where: {
          id: r.id, ordemServicoId: e.ordemServicoId, ordemServico: { empresaId: e.empresaId }, tipo: { startsWith: "image/" }, atividade: { is: atividade },
          // A mesma regra do relatório (lib/relatorio-os/fotos › fotoNoRelatorio): marcada, ou de equipamento e não tirada
          OR: [{ noRelatorio: true }, { noRelatorio: null, equipamentoId: { not: null } }],
        },
        select: { conteudo: true, chaveArquivo: true, tipo: true },
      });
      return l ? doArquivo(e, l) : SEM_FOTO;
    }
    case "cf": {
      // Pela atividade, com o MESMO filtro do relatório (SELECT_FOTOS_CHAT: só a conversa principal e só a foto posta
      // no relatório): o relatório nunca lê o chat por conta própria (tests/unit/app-campo-leva2-pg)
      const daFoto = { ...SELECT_FOTOS_CHAT.where, foto: { is: { ...SELECT_FOTOS_CHAT.where.foto.is, id: r.id, empresaId: e.empresaId } } };
      // FOTOS FORA DO BANCO (b): a miniatura do link sai da miniatura do chat (≤ 15 KB, já reduzida no aparelho; a cópia
      // de fora quando há), sem ler a foto inteira; sem miniatura utilizável, a foto inteira, como antes
      const daAtividade = <S extends object>(select: S) => prisma.atividadeOs.findFirst({
        where: { ...atividade, comentarios: { some: daFoto } },
        select: { comentarios: { where: daFoto, take: 1, select: { foto: { select } } } },
      });
      if (tam === "mini") {
        const a = await daAtividade({ miniatura: true, chaveMiniatura: true });
        const m = a?.comentarios[0]?.foto as { miniatura: string; chaveMiniatura: string | null } | null | undefined;
        if (!m) return SEM_FOTO;
        const daMini = await doArquivo(e, { conteudo: m.miniatura, chaveArquivo: m.chaveMiniatura, tipo: "image/jpeg" });
        if (daMini.ok) return daMini;
        if (m.chaveMiniatura && m.miniatura) {
          const doBanco = doDataUrl(m.miniatura);
          if (doBanco.ok) return doBanco;
        }
      }
      const a = await daAtividade({ conteudo: true, chaveArquivo: true, tipo: true });
      const l = a?.comentarios[0]?.foto as { conteudo: string; chaveArquivo: string | null; tipo: string } | null | undefined;
      return l ? doArquivo(e, l) : SEM_FOTO;
    }
    case "sa": {
      // Fotos fora do banco (b): no banco ou no armazenamento, como a foto do atendimento (miniatura pronta quando há)
      const l = await prisma.servicoAdicionalFoto.findFirst({ where: { id: r.id, empresaId: e.empresaId, servico: { atividade }, ...NAO_TIRADA }, select: SELECT_LEITURA_FOTO_ATENDIMENTO });
      if (!l) return SEM_FOTO;
      const pronta = tam === "mini" && !!l.chaveMiniatura;
      const lida = await lerFotoAtendimento(e.empresaId, pronta ? l : { ...l, chaveMiniatura: null }, { miniatura: pronta });
      return lida.ok ? { ok: true, bytes: lida.bytes, miniaturaPronta: pronta && lida.tipo === "image/jpeg" } : lida;
    }
    case "eq": {
      // R4: a foto do cadastro (a capa) só de equipamento ATENDIDO numa atividade do escopo
      const l = await prisma.equipamento.findFirst({ where: { id: r.id, empresaId: e.empresaId, atividades: { some: { atividade } } }, select: { fotos: true } });
      const lida = await lerFotoEquipamento(e.empresaId, l?.fotos[0]);
      return lida.ok ? { ok: true, bytes: lida.bytes } : lida;
    }
    case "tc": {
      // Anotação 07/12: a foto de perfil só de técnico de uma atividade do escopo (o responsável ou da equipe dela)
      const l = await prisma.tecnico.findFirst({
        where: { id: r.id, empresaId: e.empresaId, ...COM_FOTO_DE_PERFIL, OR: [{ atividadesOs: { some: atividade } }, { atividadesEquipe: { some: { atividade } } }] },
        select: { avatar: true },
      });
      return doDataUrl(l?.avatar);
    }
    case "tm": {
      // 17/12: a foto da equipe só da equipe de uma atividade do escopo
      const l = await prisma.equipe.findFirst({ where: { id: r.id, empresaId: e.empresaId, atividadesOs: { some: atividade } }, select: { foto: true } });
      return doDataUrl(l?.foto);
    }
  }
}

/** Um ano: a URL leva o token e a foto da ref não muda */
const CACHE_FOTO_LINK = "private, max-age=31536000, immutable";
const CABECALHOS_LINK = { "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" };

/** A 404 do link (a mesma para token errado, foto de outro escopo e foto que não existe) */
export const naoEncontrada = () =>
  new Response("Não encontrado", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...CABECALHOS_LINK } });

/** A resposta da rota de foto do link. `escopo` null (token errado) → 404 */
export async function respostaFotoLink(escopo: EscopoFotoLink | null, ref: string, tamParam: string | null): Promise<Response> {
  if (!escopo) return naoEncontrada();
  const tam = tamanhoFoto(tamParam);
  const fonte = await fonteDaFoto(ref, escopo, tam);
  if (!fonte.ok) {
    return fonte.motivo === "indisponivel"
      ? new Response("Foto indisponível no momento", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "30", ...CABECALHOS_LINK } })
      : naoEncontrada();
  }
  const bytes = fonte.miniaturaPronta ? fonte.bytes : await (tam === "mini" ? reduzirMiniatura : reduzirFoto)(fonte.bytes);
  if (!bytes) return naoEncontrada(); // imagem que o servidor não abre (ou corrompida)
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(bytes.length),
      "Content-Disposition": "inline",
      "Cache-Control": CACHE_FOTO_LINK,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      ...CABECALHOS_LINK,
    },
  });
}
