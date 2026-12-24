/**
 * A13 — PRIMEIRO ACESSO GUIADO: o lado do servidor. Só servidor.
 *  - `situacaoPrimeiroAcesso`: as marcas que vão nas props da página do app (nenhum dado pessoal: só "feito" e versões);
 *  - `dadosParaConferir`: os dados do cadastro do PRÓPRIO colaborador, só leitura (GET /api/tecnico/primeiro-acesso,
 *    pedido quando o passo abre, sem cache: não ficam guardados na página);
 *  - `registrarPrimeiroAcesso`: a op "primeiroAcesso" da fila do aparelho (idempotente pelo client_id do usuário).
 */
import { prisma } from "@/lib/prisma";
import { formatarCpfCnpj, formatarTelefone } from "@/lib/utils";
import { temModulo } from "@/lib/modulos/servidor";
import { papeisDoUsuario } from "@/lib/comissoes/servidor";
import type { ConfigApp } from "@/lib/tecnico/config-app";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { PRIMEIRO_ACESSO_VAZIO, type PrimeiroAcessoServidor, type RegistroPrimeiroAcesso } from "@/lib/tecnico/primeiro-acesso";

/** Tem comissão no app: o Desempenho ligado e uma regra ativa (vendedor ou executor) que vale para esta pessoa */
async function temComissao(empresaId: string, usuarioId: string): Promise<boolean> {
  if (!(await temModulo(empresaId, "desempenho"))) return false;
  const p = await papeisDoUsuario(empresaId, usuarioId);
  return p.vendedor || p.executor;
}

/** A assinatura vigente existe? (a mais recente do histórico, a mesma que a tela e o relatório leem; sem ler o PNG) */
async function temAssinatura(empresaId: string, tecnicoId: string): Promise<boolean> {
  const ultima = await prisma.tecnicoAssinatura.findFirst({ where: { empresaId, tecnicoId }, orderBy: { criadoEm: "desc" }, select: { id: true, chave: true } });
  if (!ultima) return false;
  if (ultima.chave) return true;
  return (await prisma.tecnicoAssinatura.count({ where: { id: ultima.id, url: { not: null }, NOT: { url: "" } } })) > 0;
}

/** As marcas do primeiro acesso deste colaborador (o guia decide no aparelho, sem sinal também) */
export async function situacaoPrimeiroAcesso(p: {
  empresaId: string; usuarioId: string; tecnicoId: string | null; trocarSenha?: boolean; config: Pick<ConfigApp, "primeiroAcesso" | "lancarDespesas">;
}): Promise<PrimeiroAcessoServidor> {
  if (!p.config.primeiroAcesso.ativo) return { ...PRIMEIRO_ACESSO_VAZIO, temColaborador: !!p.tecnicoId };
  const [registros, assinatura, comissao] = await Promise.all([
    prisma.appPrimeiroAcessoRegistro.findMany({
      where: { empresaId: p.empresaId, usuarioId: p.usuarioId }, orderBy: { criadoEm: "desc" }, select: { item: true, versao: true },
    }),
    // A mais recente do histórico (a mesma que a tela e o relatório leem); removida = linha vazia
    p.tecnicoId ? temAssinatura(p.empresaId, p.tecnicoId) : Promise.resolve(false),
    p.config.lancarDespesas ? Promise.resolve(false) : temComissao(p.empresaId, p.usuarioId),
  ]);
  return {
    dados: registros.some((r) => r.item === "DADOS"),
    lgpdVersao: registros.find((r) => r.item === "LGPD")?.versao ?? null,
    pix: registros.some((r) => r.item === "PIX"),
    assinatura,
    trocarSenha: !!p.trocarSenha,
    pixAplica: p.config.lancarDespesas || comissao,
    temColaborador: !!p.tecnicoId,
  };
}

export interface LinhaConferir { rotulo: string; valor: string }

const juntar = (...partes: (string | null | undefined)[]) => partes.map((x) => (x ?? "").trim()).filter(Boolean).join(", ");

/**
 * Os dados do cadastro para conferir, SÓ do próprio colaborador (o da sessão, na empresa da sessão), em linhas de
 * rótulo e valor. Sem colaborador ligado: os do login (nome e e-mail).
 */
export async function dadosParaConferir(empresaId: string, usuarioId: string, tecnicoId: string | null): Promise<LinhaConferir[]> {
  const [u, t] = await Promise.all([
    prisma.usuario.findFirst({ where: { id: usuarioId, empresaId }, select: { nome: true, email: true, telefone: true } }),
    tecnicoId ? prisma.tecnico.findFirst({
      where: { id: tecnicoId, empresaId },
      select: {
        nome: true, cpf: true, email: true, telefone: true, celular: true, dataNascimento: true,
        endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true, cargo: { select: { nome: true } },
      },
    }) : null,
  ]);
  if (!t) return [{ rotulo: "Nome", valor: u?.nome ?? "" }, { rotulo: "E-mail", valor: u?.email ?? "" }, { rotulo: "Telefone", valor: u?.telefone ?? "" }];
  const local = juntar(juntar(t.endereco, t.numero), t.complemento, t.bairro, juntar(t.cidade && t.estado ? `${t.cidade}/${t.estado}` : t.cidade ?? t.estado), t.cep);
  return [
    { rotulo: "Nome", valor: t.nome },
    { rotulo: "CPF", valor: t.cpf ? formatarCpfCnpj(t.cpf) : "" },
    { rotulo: "Nascimento", valor: t.dataNascimento ? t.dataNascimento.toISOString().slice(0, 10).split("-").reverse().join("/") : "" },
    { rotulo: "Celular", valor: formatarTelefone(t.celular || t.telefone || "") },
    { rotulo: "E-mail", valor: t.email || u?.email || "" },
    { rotulo: "Endereço", valor: local },
    { rotulo: "Cargo", valor: t.cargo?.nome ?? "" },
  ];
}

/**
 * Grava um registro do primeiro acesso (op "primeiroAcesso", sem OS). Só da própria pessoa (o ator da sessão). O mesmo
 * client_id de novo (reenvio da fila) devolve o que já estava, sem duplicar.
 */
export async function registrarPrimeiroAcesso(ator: { empresaId: string; usuarioId: string }, d: RegistroPrimeiroAcesso): Promise<ResultadoAcao<{ registro: { item: string; resultado: string } }>> {
  const chave = { usuarioId_clientId: { usuarioId: ator.usuarioId, clientId: d.clientId } };
  const ja = await prisma.appPrimeiroAcessoRegistro.findUnique({ where: chave, select: { empresaId: true, item: true, resultado: true } });
  if (ja) {
    if (ja.empresaId !== ator.empresaId) return { ok: false, status: 409, erro: "Registro já usado em outra empresa." };
    return { ok: true, status: 200, dados: { registro: { item: ja.item, resultado: ja.resultado } } };
  }
  const r = await prisma.appPrimeiroAcessoRegistro.create({
    data: { empresaId: ator.empresaId, usuarioId: ator.usuarioId, item: d.item, resultado: d.resultado, versao: d.versao ?? null, texto: d.texto ?? null, clientId: d.clientId },
    select: { item: true, resultado: true },
  });
  return { ok: true, status: 201, dados: { registro: r } };
}
