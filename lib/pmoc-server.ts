import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { TIPOS_ART, TAMANHO_MAX_ART, type PmocInput } from "@/lib/pmoc";
import { validarDataUrl } from "@/lib/anexos-server";
import { ErroArt, artDoCliente, SELECT_ARQUIVO_DA_ART } from "@/lib/arts/art-server";

/** `campo`: o erro mora num campo do formulário (padrão de erro no campo: a rota responde `{ erro, campos }`) */
export class ErroPmoc extends Error {
  constructor(message: string, public status = 400, public campo?: string) { super(message); }
}

/** A resposta da rota para um ErroPmoc: no campo, quando ele tem um */
export function respostaErroPmoc(e: ErroPmoc) {
  return NextResponse.json({ erro: e.message, ...(e.campo ? { campos: { [e.campo]: e.message } } : {}) }, { status: e.status });
}

/** Seleção usada no editor (nunca traz o arquivo da ART, só os metadados). */
export const SELECT_PMOC = {
  id: true, nome: true, descricao: true, clienteId: true, unidadeId: true, dataInicio: true, dataExpiracao: true, status: true,
  responsavelTecnicoId: true, rtNome: true, rtCrea: true, artNumero: true, artArquivoNome: true, artArquivoTipo: true,
  artArquivoTamanho: true, ativo: true, criadoEm: true, atualizadoEm: true,
  // Anotações 01/12 (D): a ART do cadastro único (o arquivo vem dela)
  artId: true, art: { select: SELECT_ARQUIVO_DA_ART },
  // PMOC B-1: quem executa as OS do cronograma e o contrato ligado
  tecnicoPadraoId: true, equipePadraoId: true, contratoId: true,
  contrato: { select: { id: true, numero: true, status: true, equipePreventiva: { select: { nome: true } }, tecnicoPreventiva: { select: { nome: true } } } }, // D4: o status pausa ou encerra o plano
  tecnicoPadrao: { select: { id: true, nome: true } }, equipePadrao: { select: { id: true, nome: true } },
  cliente: { select: { id: true, nome: true, nomeFantasia: true } },
  unidade: { select: { id: true, nome: true, cidade: true, estado: true } },
  equipamentos: {
    orderBy: { criadoEm: "asc" as const },
    select: {
      id: true,
      equipamento: {
        select: {
          id: true, nome: true, marca: true, modelo: true, patrimonio: true, tipo: true, capacidade: true, setor: true,
          localizacao: true, ativo: true, unidadeId: true,
          tipoEquipamento: { select: { nome: true } },
          unidade: { select: { nome: true, clienteId: true } }, // clienteId: o equipamento mudou de cliente? (cobertoPeloPlano)
        },
      },
    },
  },
} as const;

/** Unidade do cliente, cliente e RT da mesma empresa — nada de vínculo entre empresas. */
export async function validarVinculos(empresaId: string, d: Pick<PmocInput, "clienteId" | "unidadeId" | "responsavelTecnicoId"> & Partial<Pick<PmocInput, "contratoId">>) {
  const unidade = await prisma.unidade.findFirst({ where: { id: d.unidadeId, empresaId, clienteId: d.clienteId }, select: { id: true } });
  if (!unidade) throw new ErroPmoc("O local não é deste cliente. Escolha outro.", 400, "unidadeId");
  // PMOC B-1: o contrato ligado é do mesmo cliente (e da empresa)
  if (d.contratoId && !(await prisma.contrato.findFirst({ where: { id: d.contratoId, empresaId, clienteId: d.clienteId }, select: { id: true } })))
    throw new ErroPmoc("O contrato não é deste cliente.", 400, "contratoId");
  if (d.responsavelTecnicoId) {
    const rt = await prisma.tecnico.findFirst({ where: { id: d.responsavelTecnicoId, empresaId }, select: { id: true } });
    if (!rt) throw new ErroPmoc("Responsável técnico inválido. Escolha outro.", 400, "responsavelTecnicoId");
  }
}

/** PMOC B-1: o que grava do executor padrão e do contrato (ausente = fica o que estava) */
export function dadosB1(d: Partial<Pick<PmocInput, "tecnicoPadraoId" | "equipePadraoId" | "contratoId">>) {
  return {
    ...(d.tecnicoPadraoId !== undefined || d.equipePadraoId !== undefined ? { tecnicoPadraoId: d.tecnicoPadraoId ?? null, equipePadraoId: d.equipePadraoId ?? null } : {}),
    ...(d.contratoId !== undefined ? { contratoId: d.contratoId } : {}),
  };
}

export const MSG_ART_GRANDE = "Arquivo da ART acima de 3 MB. Envie um arquivo menor.";

/** O que mudou no arquivo da ART neste salvamento, para o histórico do plano (null = nada) */
export function mudancaDaArt(d: Pick<PmocInput, "artArquivo" | "artArquivoNome" | "removerArt">, nomeAnterior: string | null): { acao: string; detalhes: string | null } | null {
  if (d.removerArt) return nomeAnterior ? { acao: "Arquivo da ART excluído", detalhes: nomeAnterior } : null;
  if (!d.artArquivo) return null;
  return { acao: nomeAnterior ? "Arquivo da ART trocado" : "Arquivo da ART anexado", detalhes: (d.artArquivoNome ?? "ART").slice(0, 200) };
}

/** Dados do arquivo da ART a partir do body: troca, remove ou mantém (undefined). */
export function dadosArt(d: Pick<PmocInput, "artArquivo" | "artArquivoNome" | "removerArt">) {
  if (d.removerArt) return { artArquivo: null, artArquivoNome: null, artArquivoTipo: null, artArquivoTamanho: null };
  if (!d.artArquivo) return {};
  if (!/^data:[^;,]+;base64,[A-Za-z0-9+/=]+$/.test(d.artArquivo)) throw new ErroPmoc("Arquivo da ART inválido. Envie outro.");
  // O tipo é o do CONTEÚDO (primeiros bytes), não o que o navegador declarou: é este arquivo que entra no documento
  const r = validarDataUrl(d.artArquivo, d.artArquivoNome ?? "ART", { tipos: TIPOS_ART, tamanhoMax: TAMANHO_MAX_ART, mensagemTipo: "A ART deve ser PDF, JPG ou PNG." });
  if (!r.ok) throw new ErroPmoc(/muito grande/.test(r.erro) ? MSG_ART_GRANDE : r.erro, /muito grande/.test(r.erro) ? 413 : 400);
  return { artArquivo: r.arquivo.conteudo, artArquivoNome: (d.artArquivoNome ?? "ART").slice(0, 200), artArquivoTipo: r.arquivo.tipo, artArquivoTamanho: r.arquivo.tamanho };
}

/**
 * Anotações 01/12 (D): a ART do cadastro (do cliente do plano, ou a múltipla com item dele) manda no número do plano — `artNumero` vira o espelho
 * dela. `artId` ausente no body = não mexe; vazio/null = sem ART do cadastro (fica o número digitado de antes).
 */
export async function artDoPmoc(empresaId: string, d: PmocInput): Promise<{ artId?: string | null }> {
  if (d.artId === undefined) return {};
  try {
    const a = await artDoCliente(prisma, empresaId, d.clienteId, d.artId);
    if (a) d.artNumero = a.numero;
    return { artId: a?.id ?? null };
  } catch (e) {
    if (e instanceof ErroArt) throw new ErroPmoc(e.message, e.status, "artNumero");
    throw e;
  }
}

export const paraData = (iso: string) => new Date(`${iso}T00:00:00Z`);
