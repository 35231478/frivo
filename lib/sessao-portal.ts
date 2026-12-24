import { cache } from "react";
import type { JWT } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";
import { impressaoDaSenha } from "@/lib/acesso/impressao-senha";
import { escopoDoCadastro, permissoesDoPapel } from "@/lib/portal/escopo-local";
import { codigoDaSessao, sessaoFoiEncerrada } from "@/lib/acesso/sessoes-encerradas";
import { sessaoPortalVencida } from "@/lib/portal/sessao-cookie-portal";
import { randomUUID } from "crypto";
import { nomeExibido } from "@/lib/clientes/nome-exibido";

/**
 * Sessão do PORTAL (JWT: 7 dias sem uso, 30 dias no máximo — SEG-15) x cadastro atual: revogar ou bloquear o acesso, inativar o contato ou o
 * cliente, desligar o portal ou redefinir a senha derrubam a sessão na requisição seguinte — sem
 * esperar o token expirar. As permissões também são relidas do banco a cada leitura, então tirar
 * uma permissão do contato vale na hora.
 *
 * Falha de banco não derruba ninguém (a requisição em si já vai falhar ao consultar o banco).
 * `cache`: layout e página leem a sessão na mesma renderização — uma consulta só por requisição.
 */
const lerContato = cache(async (contatoId: string) => {
  try {
    const c = await prisma.contatoCliente.findUnique({
      where: { id: contatoId },
      select: {
        ativo: true,
        senha: true,
        trocarSenha: true,
        acessoBloqueadoEm: true,
        sessoesEncerradas: true,
        permissoes: true,
        // Acessos por local (#607): o papel e os locais também valem na hora (trocou o local, a próxima tela já filtra)
        papelPortal: true,
        locaisPortal: { select: { unidadeId: true, padrao: true }, orderBy: { criadoEm: "asc" } },
        clienteId: true,
        cliente: { select: { nome: true, nomeFantasia: true, ativo: true, portalAtivo: true, empresa: { select: { ativo: true } } } },
      },
    });
    return c ?? "removido";
  } catch (e) {
    console.error("[portal] não foi possível conferir o contato", e);
    return null;
  }
});

/** Callback `jwt` do portal: confere o cadastro e atualiza as permissões a cada leitura. */
export async function conferirTokenPortal(token: JWT | null, acabouDeEntrar: boolean): Promise<JWT | null> {
  if (!token || acabouDeEntrar) return token; // no login o authorize já exigiu contato/cliente ativos
  const id = typeof token.id === "string" ? token.id : null;
  if (!id) return null;
  // SEG-15: 30 dias desde o login, no máximo, mesmo com uso (os 7 dias sem uso são o próprio vencimento do token)
  if (sessaoPortalVencida(token)) return null;
  // Token de antes desta regra: ganha o código do login e o início agora (o cookie é regravado na renovação)
  const comCodigo: JWT = {
    ...token,
    sid: codigoDaSessao(token, "sid") ?? randomUUID(),
    inicio: typeof token.inicio === "number" ? token.inicio : Date.now(),
  };
  const c = await lerContato(id);
  if (c === null) return comCodigo;
  // #607, item e: bloqueado pela empresa, a sessão aberta cai na hora
  if (c === "removido" || !c.ativo || !c.senha || c.acessoBloqueadoEm || !c.cliente.ativo || !c.cliente.portalAtivo || !c.cliente.empresa.ativo) {
    return null;
  }
  // SEG-15: este login usou o "Sair" (lib/acesso/sair): o token que ficou em algum lugar não vale mais
  if (sessaoFoiEncerrada(c.sessoesEncerradas, codigoDaSessao(token, "sid"))) return null;
  const escopo = escopoDoCadastro(c);
  // O Usuário de local perde as permissões do cliente inteiro (fatura, boleto, valores): lib/portal/escopo-local
  const permissoes = permissoesDoPapel(escopo.papel, (c.permissoes as Record<string, boolean> | null) ?? {});
  // Senha redefinida depois deste login (impressão diferente) → sessão antiga cai
  const atual = impressaoDaSenha(c.senha);
  if (typeof token.fs === "string" && token.fs !== atual) return null;
  // O campo `permissoes` do JWT é tipado para o painel; no portal ele guarda as chaves do contato
  // A troca obrigatória segue o cadastro (gerou nova senha provisória → volta a pedir; trocou → libera)
  return {
    ...comCodigo, fs: atual, trocarSenha: c.trocarSenha === true, permissoes: permissoes as unknown as JWT["permissoes"],
    papel: escopo.papel, locais: escopo.locais, localPadrao: escopo.localPadrao,
    // O cadastro do contato mudou (dois cadastros juntados): a sessão aberta segue o cadastro de agora
    clienteId: c.clienteId, clienteNome: nomeExibido(c.cliente),
  };
}
