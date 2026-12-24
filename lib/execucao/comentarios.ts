/**
 * COMENTÁRIOS NA OS (a conversa da OS no CHAT-1) — lado do banco. Regras puras em lib/tecnico/comentarios.ts e
 * lib/chat/regras.ts; a lista de conversas e o tempo real em lib/chat/servidor.ts.
 *  - técnico (fila do app): `comentarDoApp` (idempotente pelo clientId; o contexto da execução garante que a atividade
 *    é dele); o retrato leva `comentariosDaOs`;
 *  - escritório: `comentariosParaEscritorio` (lê e marca como lido), `comentarDoEscritorio` (também idempotente);
 *  - "lida": `marcarConversaLida` — a leitura da pessoa (os_comentarios_lidos) e o ✓✓ das mensagens dos outros;
 *  - sino: `contarComentariosNovos` (OS com comentário do campo depois da última leitura da pessoa).
 * A foto da mensagem vai em os_comentarios_fotos (validada como os anexos da OS; nunca entra no relatório nem no portal).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { WHERE_QR_NAO_CANCELADO } from "@/lib/qrcode-server";
import { agendarPush, notificarMensagem } from "@/lib/push/eventos";
import { decodificarDataUrl, validarDataUrl } from "@/lib/anexos-server";
import { horaBR } from "@/lib/fuso";
import { apagarTextoDoAviso } from "@/lib/notificacoes/servidor";
import { apagarNuncaReferenciado, CACHE_MINIATURA_SEGUNDOS, camposDoArquivo, criarComArquivo, guardar } from "@/lib/arquivos/servidor";
import { TIPOS_IMAGEM } from "@/lib/anexos";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import { atividadesDoTecnico } from "@/lib/tecnico/escopo";
import { lerValorQr } from "@/lib/tecnico/qr-campo";
import { nomeEquipamento } from "@/lib/execucao/vinculos";
import { rotuloPorSala } from "@/lib/equipamento/rotulo-sala";
import {
  equipamentoEmAndamento, MSG_EQUIPAMENTO_FORA_DA_OS, MSG_FOTO_NAO_ENCONTRADA, MSG_FOTO_SEM_OS, SEM_VINCULO, trilhaDaCorrecao, vinculoDaFoto,
  type OrigemEquipamentoFoto, type QrDaFoto, type VinculoFoto,
} from "@/lib/chat/equipamento-foto";
import {
  DIAS_SINO_COMENTARIOS, FOTO_TAMANHO_MAX, MINIATURA_TAMANHO_MAX, MSG_COMENTARIO_DUPLICADO, osComNovidade, ordenarComentarios,
  type ComentarioTela, type DadosComentario, type OrigemComentario,
} from "@/lib/tecnico/comentarios";
import { dentroDoPrazoDeApagar, lidasPelaResposta, MSG_APAGADA, MSG_APAGAR_NO_RELATORIO, MSG_APAGAR_SO_AUTOR, MSG_PRAZO_APAGAR, MSG_CITADA_NAO_ENCONTRADA, MSG_OS_CANCELADA, ROTULO_CITACAO_INDISPONIVEL, somenteLeitura, trechoDaCitacao } from "@/lib/chat/regras";
import type { RefCitacao } from "@/lib/tecnico/comentarios";
import { daConversaOs, encarregadoDe, setorDe, SO_PRINCIPAL, type Canal } from "@/lib/chat/canais";
import { DO_APP } from "@/lib/colaborador/app";

type Resultado<T> = { ok: true; status: number; dados: T } | { ok: false; status: number; erro: string };

// A27: o equipamento da foto no balão é chamado pela sala ("Diretoria · Split 9.000"); o histórico da OS segue com o nome
const SELECT_NOME_EQUIP = { id: true, nome: true, marca: true, modelo: true, tipo: true, capacidade: true, localizacao: true, setor: true, tipoEquipamento: { select: { nome: true } } } as const;
type NomeEquip = {
  id: string; nome: string | null; marca: string; modelo: string; tipo: string; capacidade: string | null; localizacao: string | null; setor: string | null;
  tipoEquipamento: { nome: string } | null;
};
const equipTela = (e: NomeEquip | null | undefined) => (e ? { id: e.id, titulo: rotuloPorSala(e) } : null);

export const SELECT_MENSAGEM = {
  id: true, clientId: true, texto: true, autorNome: true, origem: true, criadoEm: true, usuarioId: true, lidaEm: true, lidaPorId: true,
  ordemServicoId: true, paraUsuarioId: true, canal: true, apagadaEm: true,
  atividade: { select: { titulo: true } },
  // A foto: só a miniatura (a inteira, `conteudo`, só ao ampliar) e o equipamento dela
  foto: { select: { id: true, miniatura: true, equipamentoOrigem: true, noRelatorio: true, equipamento: { select: SELECT_NOME_EQUIP }, equipamentoSugerido: { select: SELECT_NOME_EQUIP } } },
  ordemServico: { select: { id: true, numero: true, cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } } } },
  respostaA: { select: { id: true, clientId: true, autorNome: true, texto: true, usuarioId: true, foto: { select: { id: true, miniatura: true } } } },
} as const;
/**
 * O escritório (miniatura por endereço, `endereco`) não lê a miniatura base64 do banco: só o id da foto — a imagem vem
 * da rota da miniatura, com cache longo. Antes, cada abertura da conversa trazia todas as miniaturas e as jogava fora.
 */
export const SELECT_MENSAGEM_ENDERECO = {
  ...SELECT_MENSAGEM,
  foto: { select: { ...SELECT_MENSAGEM.foto.select, miniatura: false } },
  respostaA: { select: { ...SELECT_MENSAGEM.respostaA.select, foto: { select: { id: true } } } },
} as const;
type Linha = {
  id: string; clientId: string | null; texto: string; autorNome: string; origem: string; criadoEm: Date; usuarioId: string;
  lidaEm?: Date | null; lidaPorId?: string | null; atividade?: { titulo: string } | null;
  foto?: { id: string; miniatura?: string; equipamentoOrigem?: string | null; noRelatorio?: boolean; equipamento?: NomeEquip | null; equipamentoSugerido?: NomeEquip | null } | null;
  paraUsuarioId?: string | null;
  canal?: string;
  apagadaEm?: Date | null;
  ordemServico?: { id: string; numero: string; cliente: { nome: string; nomeFantasia: string | null } | null; unidade?: { nome: string } | null } | null;
  respostaA?: { id: string; clientId: string | null; autorNome: string; texto: string; usuarioId: string; foto: { id?: string; miniatura?: string } | null } | null;
};

/**
 * Como a miniatura sai: `embutida` (a data URL, para o app — ele guarda a conversa offline com ela) ou `endereco` (o
 * escritório: /api/conversas/fotos/<id>/miniatura, com cache longo; a rota confere a permissão).
 */
export type ModoMiniatura = "embutida" | "endereco";
export const enderecoMiniatura = (fotoId: string) => `/api/conversas/fotos/${encodeURIComponent(fotoId)}/miniatura`;
const miniaturaDe = (f: { id?: string; miniatura?: string }, modo: ModoMiniatura) => (modo === "endereco" && f.id ? enderecoMiniatura(f.id) : f.miniatura ?? "");

/** Como a mensagem sai para a tela. `nomes` traduz quem leu e o destinatário (id → nome). */
export const apresentar = (c: Linha, usuarioId: string, nomes: Map<string, string> = new Map(), miniatura: ModoMiniatura = "embutida"): ComentarioTela => ({
  id: c.id, clientId: c.clientId, texto: c.texto, autor: c.autorNome, origem: c.origem as OrigemComentario, criadoEm: c.criadoEm.toISOString(), meu: c.usuarioId === usuarioId,
  atividade: c.atividade?.titulo ?? null,
  foto: c.foto ? {
    id: c.foto.id, miniatura: miniaturaDe(c.foto, miniatura), equipamento: equipTela(c.foto.equipamento), origemEquipamento: (c.foto.equipamentoOrigem ?? null) as OrigemEquipamentoFoto | null,
    sugerido: equipTela(c.foto.equipamentoSugerido), noRelatorio: !!c.foto.noRelatorio,
  } : null,
  lida: c.lidaEm ? { por: (c.lidaPorId && nomes.get(c.lidaPorId)) || "Alguém", em: c.lidaEm.toISOString() } : null,
  os: c.ordemServico ? {
    id: c.ordemServico.id, numero: c.ordemServico.numero, cliente: (c.ordemServico.cliente?.nomeFantasia || c.ordemServico.cliente?.nome || "").trim(),
    ...(c.ordemServico.unidade?.nome?.trim() && { local: c.ordemServico.unidade.nome.trim() }),
  } : null,
  // Nas conversas de canal o destinatário é sempre o técnico dono: o balão diz o papel ou o setor (CHAT-2), não "para Fulano"
  para: c.paraUsuarioId && (c.canal ?? "PRINCIPAL") === "PRINCIPAL" ? nomes.get(c.paraUsuarioId) ?? "Técnico" : null,
  ...(c.canal === "ENCARREGADO" && { canal: "ENCARREGADO" as const, papel: c.paraUsuarioId ? "encarregado" as const : "tecnico" as const }),
  ...(c.canal === "SETOR" && { canal: "SETOR" as const }),
  ...(c.canal === "OS" && { canal: "OS" as const }),
  ...(c.apagadaEm && { apagada: true }),
  respostaA: c.respostaA ? {
    id: c.respostaA.id, clientId: c.respostaA.clientId, autor: c.respostaA.autorNome, meu: c.respostaA.usuarioId === usuarioId,
    texto: trechoDaCitacao(c.respostaA.texto, !!c.respostaA.foto), miniatura: c.respostaA.foto ? miniaturaDe(c.respostaA.foto, miniatura) : null,
  } : null,
});

// ── Quem vê o quê (a conversa do técnico) — aqui para a gravação conferir a citada sem depender das telas ───────────

/**
 * A conversa do técnico T (o usuário U dele): o que ele escreveu, o que o escritório escreveu PARA ele e o que o
 * escritório escreveu sem destinatário numa OS em que ele tem atividade (= para todos os técnicos da OS).
 */
export const ondeConversaDoTecnico = (usuarioId: string, tecnicoId: string | null): Prisma.OsComentarioWhereInput => ({
  // CHAT-2: só a conversa PRINCIPAL (a do encarregado é outra conversa: lib/chat/canais.ts)
  AND: [SO_PRINCIPAL, {
    OR: [
      { usuarioId },
      { paraUsuarioId: usuarioId },
      ...(tecnicoId ? [{ paraUsuarioId: null, origem: "ESCRITORIO", ordemServico: { atividades: { some: atividadesDoTecnico(tecnicoId) } } }] : []),
    ],
  }],
});

/**
 * O que o técnico vê: a conversa principal dele, as mensagens PRINCIPAIS das OS em que tem atividade e as conversas do
 * encarregado que ele pode ver (`donos`: a dele e, se é líder, as da equipe — CHAT-2).
 */
export const ondeTecnicoVe = (usuarioId: string, tecnicoId: string | null, donos: readonly string[] = [usuarioId]): Prisma.OsComentarioWhereInput => ({
  OR: [
    ondeConversaDoTecnico(usuarioId, tecnicoId),
    encarregadoDe(donos),
    // CHAT-2 (PR B): as conversas dele com os setores (qualquer setor)
    setorDe(null, [usuarioId]),
    ...(tecnicoId ? [{ AND: [SO_PRINCIPAL, { ordemServico: { atividades: { some: atividadesDoTecnico(tecnicoId) } } }, principalParaMim(usuarioId)] }] : []),
  ],
});

/**
 * A26: a conversa das OS em que o técnico tem atividade (não cancelada) — a tela própria dela; não entra em
 * `ondeTecnicoVe` (que é a das outras conversas e a citação delas).
 */
export const conversasOsDoTecnico = (tecnicoId: string): Prisma.OsComentarioWhereInput =>
  ({ canal: "OS", ordemServico: { atividades: { some: { AND: [atividadesDoTecnico(tecnicoId), { status: { not: "CANCELADA" } }] } } } });

/**
 * Varredura do chat — da conversa principal, o técnico vê a mensagem para todos, a para ele e a dele: a do escritório
 * "para outro técnico" da mesma OS não chega a ele (docs/chat-1.md › Isolamento). Os outros canais passam como estão.
 */
export const principalParaMim = (usuarioId: string): Prisma.OsComentarioWhereInput =>
  ({ OR: [{ canal: { not: "PRINCIPAL" } }, { paraUsuarioId: null }, { paraUsuarioId: usuarioId }, { usuarioId }] });

/**
 * A citada que quem VÊ não pode ver (outra OS, fora do escopo dele) aparece sem o conteúdo: "Mensagem indisponível".
 * Uma consulta para a conversa toda.
 */
export async function protegerCitacoes(empresaId: string, mensagens: ComentarioTela[], visivel: Prisma.OsComentarioWhereInput): Promise<ComentarioTela[]> {
  const ids = [...new Set(mensagens.map((m) => m.respostaA?.id).filter((x): x is string => !!x))];
  if (!ids.length) return mensagens;
  const ve = new Set((await prisma.osComentario.findMany({ where: { AND: [{ empresaId, id: { in: ids } }, visivel] }, select: { id: true } })).map((m) => m.id));
  return mensagens.map((m) => (m.respostaA?.id && !ve.has(m.respostaA.id)
    ? { ...m, respostaA: { id: null, clientId: null, autor: "", meu: false, texto: ROTULO_CITACAO_INDISPONIVEL, miniatura: null, indisponivel: true } }
    : m));
}

/**
 * A citada da resposta: só uma mensagem que quem responde pode citar (`citavel`: a mesma conversa/OS, a mesma
 * empresa). Pelo clientId e ainda inexistente no servidor: a citada nunca subiu (recusada ou descartada no aparelho) —
 * a resposta grava sem a citação, para não travar a fila.
 */
async function resolverCitada(empresaId: string, ref: RefCitacao, citavel: Prisma.OsComentarioWhereInput): Promise<{ ok: true; id: string | null } | { ok: false }> {
  const chave = ref.id ? { id: ref.id } : { clientId: ref.clientId! };
  const achada = await prisma.osComentario.findFirst({ where: { AND: [{ empresaId }, chave, citavel] }, select: { id: true } });
  if (achada) return { ok: true, id: achada.id };
  if (ref.clientId && !(await prisma.osComentario.findFirst({ where: { empresaId, clientId: ref.clientId }, select: { id: true } }))) return { ok: true, id: null };
  return { ok: false };
}

/** Os nomes de quem leu e dos destinatários (uma consulta para a conversa toda). */
export async function nomesDeQuemLeu(empresaId: string, linhas: Linha[]): Promise<Map<string, string>> {
  const ids = [...new Set(linhas.flatMap((l) => [l.lidaPorId, l.paraUsuarioId]).filter((x): x is string => !!x))];
  if (!ids.length) return new Map();
  const us = await prisma.usuario.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true } });
  return new Map(us.map((u) => [u.id, (u.nome ?? "").trim() || "Usuário"]));
}

async function nomeDe(empresaId: string, usuarioId: string) {
  const u = await prisma.usuario.findFirst({ where: { id: usuarioId, empresaId }, select: { nome: true } });
  return (u?.nome ?? "").trim() || "Usuário";
}

/** A foto e a miniatura (já reduzidas no aparelho), conferidas pelo conteúdo como os anexos da OS. */
type FotoValidada = { tipo: string; tamanho: number; conteudo: string; miniatura: string; tipoMiniatura: string };
function validarFoto(d: DadosComentario): { ok: true; foto: FotoValidada | null } | { ok: false; erro: string } {
  if (!d.foto || !d.miniatura) return { ok: true, foto: null };
  const opts = { tipos: TIPOS_IMAGEM, mensagemTipo: "Envie uma foto (JPG, PNG ou WEBP)." };
  const f = validarDataUrl(d.foto, "foto.jpg", { ...opts, tamanhoMax: FOTO_TAMANHO_MAX });
  if (!f.ok) return f;
  const m = validarDataUrl(d.miniatura, "miniatura.jpg", { ...opts, tamanhoMax: MINIATURA_TAMANHO_MAX });
  if (!m.ok) return m;
  return { ok: true, foto: { tipo: f.arquivo.tipo, tamanho: f.arquivo.tamanho, conteudo: f.arquivo.conteudo, miniatura: m.arquivo.conteudo, tipoMiniatura: m.arquivo.tipo } };
}

/** Os ids dos equipamentos DA OS: os das atividades dela e o principal (o mesmo critério da galeria da OS). */
export async function idsEquipamentosDaOs(empresaId: string, osId: string): Promise<string[]> {
  const [os, vinculos] = await Promise.all([
    prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { equipamentoId: true } }),
    prisma.atividadeEquipamento.findMany({ where: { atividade: { ordemServicoId: osId, empresaId } }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { equipamentoId: true } }),
  ]);
  return [...new Set([...vinculos.map((v) => v.equipamentoId), ...(os?.equipamentoId ? [os.equipamentoId] : [])])];
}

/** O QR lido na foto, na empresa de quem envia: o equipamento e se é do mesmo cliente da OS (e ativo). De outra empresa: nada. */
async function qrDaFoto(empresaId: string, valor: string, clienteDaOs: string): Promise<QrDaFoto | null> {
  const { token, codigo } = lerValorQr(valor);
  const q = await prisma.qrcode.findFirst({
    where: { empresaId, ...WHERE_QR_NAO_CANCELADO, OR: [{ tokenPublico: token }, { codigo }] }, // cancelada não vale
    select: { equipamento: { select: { id: true, empresaId: true, ativo: true, unidade: { select: { clienteId: true } } } } },
  });
  const e = q?.equipamento;
  if (!e || e.empresaId !== empresaId) return null;
  return { equipamentoId: e.id, mesmoCliente: e.ativo && e.unidade?.clienteId === clienteDaOs };
}

/** CHAT-1.1: o equipamento da foto na hora de gravar (as regras em lib/chat/equipamento-foto). */
async function vinculoNaGravacao(a: { empresaId: string; osId: string | null; origem: OrigemComentario; tecnicoId?: string | null; d: DadosComentario }): Promise<VinculoFoto> {
  const { empresaId, osId, d } = a;
  if (!osId || !d.foto) return SEM_VINCULO;
  const [ids, os] = await Promise.all([idsEquipamentosDaOs(empresaId, osId), prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { clienteId: true } })]);
  let emAndamento: string | null = null;
  let qr: QrDaFoto | null = null;
  if (a.origem === "APP") {
    if (a.tecnicoId) {
      const vs = await prisma.atividadeEquipamento.findMany({
        where: { atividade: { ordemServicoId: osId, empresaId, status: "EM_ANDAMENTO", ...atividadesDoTecnico(a.tecnicoId) } }, select: { equipamentoId: true, feito: true },
      });
      emAndamento = equipamentoEmAndamento(vs);
    }
    if (d.qr && os) qr = await qrDaFoto(empresaId, d.qr, os.clienteId);
  }
  return vinculoDaFoto({ origem: a.origem, temOs: true, equipamentosDaOs: ids, emAndamento, qr, escolha: d.equipamentoId });
}

/** Envia e confere a foto inteira e a miniatura (cada uma pode cair no banco sozinha; nenhuma falha impede a gravação) */
async function guardarFoto(empresaId: string, f: FotoValidada) {
  const [fotoG, miniG] = await Promise.all([
    guardar(empresaId, "chat", decodificarDataUrl(f.conteudo) ?? new Uint8Array(), f.tipo),
    guardar(empresaId, "chat-miniatura", decodificarDataUrl(f.miniatura) ?? new Uint8Array(), f.tipoMiniatura, { cacheSegundos: CACHE_MINIATURA_SEGUNDOS }),
  ]);
  return { foto: fotoG, miniatura: miniG };
}

/**
 * Grava a mensagem (com a foto, se houver) — o mesmo caminho para o app e o escritório. A mesma gravação reenviada (o
 * clientId) devolve a primeira; o clientId usado em outra OS ou por outra pessoa é recusado.
 */
async function gravar(a: {
  empresaId: string; osId: string | null; usuarioId: string; origem: OrigemComentario; atividadeId: string | null; paraUsuarioId?: string | null; d: DadosComentario;
  /** CHAT-2: a conversa (padrão: a principal) e, no canal SETOR, o setor */
  canal?: Canal;
  setorId?: string | null;
  /** O que quem escreve pode citar (a mesma conversa/OS) */
  citavel: Prisma.OsComentarioWhereInput;
  /** O técnico que escreve pelo app (a atividade em andamento dele decide o equipamento da foto) */
  tecnicoId?: string | null;
}):
  Promise<Resultado<{ comentario: ComentarioTela }>> {
  const { empresaId, osId, usuarioId, d } = a;
  const paraUsuarioId = a.paraUsuarioId ?? null;
  const canal: Canal = a.canal ?? "PRINCIPAL";
  const buscar = () => prisma.osComentario.findUnique({ where: { empresaId_clientId: { empresaId, clientId: d.clientId } }, select: { ...SELECT_MENSAGEM, ordemServicoId: true, canal: true } });
  const ja = await buscar();
  if (ja) {
    if (ja.ordemServicoId !== osId || ja.usuarioId !== usuarioId || ja.canal !== canal) return { ok: false, status: 409, erro: MSG_COMENTARIO_DUPLICADO };
    return { ok: true, status: 200, dados: { comentario: apresentar(ja, usuarioId) } };
  }
  if (osId) {
    const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { status: true } });
    if (!os) return { ok: false, status: 404, erro: "OS não encontrada. Atualize a página." };
    if (somenteLeitura(os.status)) return { ok: false, status: 409, erro: MSG_OS_CANCELADA };
  }
  const foto = validarFoto(d);
  if (!foto.ok) return { ok: false, status: 400, erro: foto.erro };
  let respostaAId: string | null = null;
  if (d.respostaA) {
    const r = await resolverCitada(empresaId, d.respostaA, a.citavel);
    if (!r.ok) return { ok: false, status: 404, erro: MSG_CITADA_NAO_ENCONTRADA };
    respostaAId = r.id;
  }
  const vinculo = foto.foto && canal === "PRINCIPAL" ? await vinculoNaGravacao(a) : SEM_VINCULO;
  // ARQUIVOS FORA DO BANCO: só aqui (a mesma gravação reenviada já voltou acima, sem enviar de novo). A foto inteira vai
  // ao armazenamento (sem ele ou com falha: no banco, marcada para migrar); a miniatura TAMBÉM fica no banco sempre — o
  // app guarda a conversa offline com ela embutida —, e a cópia de fora dá ao escritório o endereço com cache longo.
  const guardadas = foto.foto ? await guardarFoto(empresaId, foto.foto) : null;
  try {
    const autorNome = await nomeDe(empresaId, usuarioId);
    // A hora é a do servidor: é ela que ordena a conversa entre o app e o escritório
    const c = await criarComArquivo([guardadas?.foto.ok ? guardadas.foto : null, guardadas?.miniatura.ok ? guardadas.miniatura : null], () => prisma.osComentario.create({
      data: {
        empresaId, ordemServicoId: osId, atividadeId: a.atividadeId, usuarioId, autorNome, origem: a.origem,
        texto: d.texto.trim(), clientId: d.clientId, paraUsuarioId, respostaAId, canal, setorId: canal === "SETOR" ? a.setorId ?? null : null,
        ...(foto.foto && guardadas && { foto: { create: {
          empresaId, tipo: foto.foto.tipo, tamanho: foto.foto.tamanho, miniatura: foto.foto.miniatura,
          ...camposDoArquivo(guardadas.foto, foto.foto.conteudo), chaveMiniatura: guardadas.miniatura.ok ? guardadas.miniatura.chave : null,
          equipamentoId: vinculo.equipamentoId, equipamentoOrigem: vinculo.origem, equipamentoSugeridoId: vinculo.sugeridoId,
        } } }),
      },
      select: SELECT_MENSAGEM,
    }));
    // Push: com OS e sem destinatário, os técnicos da OS e o escritório ligado a ela; para uma pessoa, só ela; do técnico
    // sem OS, o escritório que conversa com ele (menos o autor) — depois da resposta
    agendarPush(() => notificarMensagem({ empresaId, comentarioId: c.id, osId, autorId: usuarioId, paraUsuarioId, origem: a.origem, texto: c.texto || (c.foto ? "Foto" : ""), canal, setorId: a.setorId ?? null }));
    if (canal !== "PRINCIPAL") {
      // Quem escreveu leu a conversa de canal até aqui (a do técnico dono; A26: a da OS é pela OS)
      await marcarLeituraCanal(usuarioId, canal === "OS" && osId ? osId : paraUsuarioId ?? usuarioId, canal, canal === "SETOR" ? a.setorId ?? "" : "", c.criadoEm);
    } else {
      // Quem escreveu leu tudo até aqui: a OS e a conversa da pessoa (a do técnico; a do destinatário, no escritório)
      if (osId) await marcarConversaLida(empresaId, osId, usuarioId, c.criadoEm, a.origem === "APP" ? "APP" : "ESCRITORIO");
      const conversa = a.origem === "APP" ? usuarioId : paraUsuarioId;
      if (conversa) await marcarLeituraDaPessoa(usuarioId, conversa, c.criadoEm);
    }
    return { ok: true, status: 201, dados: { comentario: apresentar(c, usuarioId, await nomesDeQuemLeu(empresaId, [c])) } };
  } catch (e) {
    // Dois envios simultâneos da mesma gravação: o segundo perde na chave única e devolve o primeiro
    if ((e as { code?: string })?.code === "P2002") {
      const c = await buscar();
      if (c && c.ordemServicoId === osId && c.usuarioId === usuarioId) return { ok: true, status: 200, dados: { comentario: apresentar(c, usuarioId) } };
    }
    throw e;
  }
}

/** O técnico escreve pela fila do app (texto e/ou foto). A mesma gravação reenviada não duplica. */
export async function comentarDoApp(ctx: ContextoExecucao, d: DadosComentario): Promise<Resultado<{ comentario: ComentarioTela }>> {
  return gravar({ empresaId: ctx.empresaId, osId: ctx.atividade.ordemServico.id, usuarioId: ctx.usuarioId, origem: "APP", atividadeId: ctx.atividade.id, d,
    citavel: ondeTecnicoVe(ctx.usuarioId, ctx.escopo.tecnicoId), tecnicoId: ctx.escopo.tecnicoId });
}

/**
 * CHAT-2: escreve na conversa do encarregado (quem pode escrever para quem foi conferido antes, em
 * lib/chat/encarregado-conversa.ts). O dono é o técnico: o próprio autor, ou o membro para quem o líder escreve.
 */
export async function gravarNoEncarregado(a: { empresaId: string; usuarioId: string; paraUsuarioId: string | null; osId: string | null; atividadeId: string | null; d: DadosComentario; citavel: Prisma.OsComentarioWhereInput }) {
  return gravar({ empresaId: a.empresaId, osId: a.osId, usuarioId: a.usuarioId, origem: "APP", atividadeId: a.atividadeId, paraUsuarioId: a.paraUsuarioId, d: a.d, citavel: a.citavel, canal: "ENCARREGADO" });
}

/**
 * CHAT-2 (PR B): escreve na conversa de um setor (quem pode, e se o setor está ativo, foi conferido antes, em
 * lib/chat/setores-servidor.ts). O dono é o técnico: o próprio autor (pelo app), ou o técnico para quem quem atende escreve.
 */
export async function gravarNoSetor(a: { empresaId: string; usuarioId: string; origem: OrigemComentario; paraUsuarioId: string | null; setorId: string; osId: string | null; atividadeId: string | null; d: DadosComentario; citavel: Prisma.OsComentarioWhereInput }) {
  return gravar({ empresaId: a.empresaId, osId: a.osId, usuarioId: a.usuarioId, origem: a.origem, atividadeId: a.atividadeId, paraUsuarioId: a.paraUsuarioId, d: a.d, citavel: a.citavel, canal: "SETOR", setorId: a.setorId });
}

/**
 * A26: escreve na conversa da OS (quem participa, se está ligada e se ainda aceita mensagem foi conferido antes, em
 * lib/chat/conversa-os-servidor.ts). Sem destinatário: é de todos da OS. Cita só mensagem da mesma conversa.
 */
export async function gravarNaConversaOs(a: { empresaId: string; usuarioId: string; origem: OrigemComentario; osId: string; atividadeId: string | null; d: DadosComentario }) {
  return gravar({ empresaId: a.empresaId, osId: a.osId, usuarioId: a.usuarioId, origem: a.origem, atividadeId: a.atividadeId, d: a.d, citavel: daConversaOs(a.osId), canal: "OS" });
}

/** O técnico escreve SEM OS ("chego em 10 minutos") pela fila do app: só na conversa dele com o escritório. */
export async function comentarSemOsDoApp(ator: { empresaId: string; usuarioId: string; escopo?: { tecnicoId: string | null } }, d: DadosComentario): Promise<Resultado<{ comentario: ComentarioTela }>> {
  return gravar({ empresaId: ator.empresaId, osId: null, usuarioId: ator.usuarioId, origem: "APP", atividadeId: null, d, citavel: ondeTecnicoVe(ator.usuarioId, ator.escopo?.tecnicoId ?? null) });
}

/**
 * O escritório escreve para UMA pessoa (a conversa dela), com ou sem OS: só ela recebe; na OS aparece "para Fulano".
 * `citavel`: a conversa da pessoa, no que quem escreve pode ver (montado pela rota).
 */
export async function comentarParaPessoa(empresaId: string, usuarioId: string, paraUsuarioId: string, osId: string | null, d: DadosComentario, citavel: Prisma.OsComentarioWhereInput): Promise<Resultado<{ comentario: ComentarioTela }>> {
  return gravar({ empresaId, osId, usuarioId, origem: "ESCRITORIO", atividadeId: null, paraUsuarioId, d, citavel });
}

// ── CHAT-1.1: corrigir o equipamento da foto e pôr no relatório (a mensagem não muda; a trilha fica no histórico da OS) ──

const SELECT_FOTO_DA_MENSAGEM = {
  id: true, ordemServicoId: true, autorNome: true, criadoEm: true, ordemServico: { select: { status: true } },
  foto: { select: { id: true, equipamentoId: true, noRelatorio: true, equipamento: { select: SELECT_NOME_EQUIP } } },
} as const;

/** A mensagem com foto que quem corrige pode ver (pelo id, ou pelo clientId se ainda há pouco estava na fila). */
async function fotoParaCorrigir(empresaId: string, ref: RefCitacao, podeVer: Prisma.OsComentarioWhereInput, osId?: string) {
  const chave = ref.id ? { id: ref.id } : { clientId: ref.clientId! };
  // Varredura do chat: só a foto da conversa PRINCIPAL vai para equipamento e relatório (docs chat-2a/2b: a do setor e a do
  // encarregado nunca se vinculam — antes, a rota aceitava e a foto interna podia sair no relatório do cliente)
  const m = await prisma.osComentario.findFirst({ where: { AND: [{ empresaId }, chave, podeVer, SO_PRINCIPAL, { foto: { isNot: null } }] }, select: SELECT_FOTO_DA_MENSAGEM });
  if (!m?.foto || (osId && m.ordemServicoId !== osId)) return { ok: false as const, status: 404, erro: MSG_FOTO_NAO_ENCONTRADA };
  if (!m.ordemServicoId) return { ok: false as const, status: 409, erro: MSG_FOTO_SEM_OS };
  if (somenteLeitura(m.ordemServico?.status)) return { ok: false as const, status: 409, erro: MSG_OS_CANCELADA };
  return { ok: true as const, m: { ...m, ordemServicoId: m.ordemServicoId, foto: m.foto } };
}

const deQuem = (m: { autorNome: string; criadoEm: Date }) => `foto de ${m.autorNome}, ${m.criadoEm.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}`;

async function mensagemApresentada(empresaId: string, id: string, usuarioId: string): Promise<ComentarioTela> {
  const c = await prisma.osComentario.findFirstOrThrow({ where: { id, empresaId }, select: SELECT_MENSAGEM });
  return apresentar(c, usuarioId, await nomesDeQuemLeu(empresaId, [c]));
}

/**
 * Corrige (ou tira) o equipamento da foto: só um equipamento DESTA OS, ou nenhum. O mesmo valor de novo não muda nada
 * (idempotente: a fila do app pode reenviar). Cada mudança fica no histórico da OS (de → para, quem, de qual foto).
 */
export async function corrigirEquipamentoDaFoto(a: {
  empresaId: string; usuarioId: string; ref: RefCitacao; equipamentoId: string | null; podeVer: Prisma.OsComentarioWhereInput; osId?: string; doApp: boolean;
}): Promise<Resultado<{ comentario: ComentarioTela }>> {
  const r = await fotoParaCorrigir(a.empresaId, a.ref, a.podeVer, a.osId);
  if (!r.ok) return r;
  const { m } = r;
  let para: NomeEquip | null = null;
  if (a.equipamentoId) {
    if (!(await idsEquipamentosDaOs(a.empresaId, m.ordemServicoId)).includes(a.equipamentoId)) return { ok: false, status: 422, erro: MSG_EQUIPAMENTO_FORA_DA_OS };
    para = await prisma.equipamento.findFirst({ where: { id: a.equipamentoId, empresaId: a.empresaId }, select: SELECT_NOME_EQUIP });
    if (!para) return { ok: false, status: 422, erro: MSG_EQUIPAMENTO_FORA_DA_OS };
  }
  const de = m.foto.equipamento;
  const trilha = trilhaDaCorrecao(de ? { id: de.id, nome: nomeEquipamento(de) } : null, para ? { id: para.id, nome: nomeEquipamento(para) } : null);
  if (trilha) {
    await prisma.$transaction([
      // Só o id de volta: sem select, o Prisma devolve a linha inteira, com a foto (fotos fora do banco, parte b)
      prisma.osComentarioFoto.update({ where: { id: m.foto.id }, data: { equipamentoId: para?.id ?? null, equipamentoOrigem: "CORRIGIDO" }, select: { id: true } }),
      prisma.osHistorico.create({ data: {
        ordemServicoId: m.ordemServicoId, usuarioId: a.usuarioId, acao: trilha.acao,
        detalhes: `${trilha.detalhes} (${deQuem(m)})${a.doApp ? ` ${DO_APP}` : ""}`.slice(0, 1000),
      } }),
    ]);
  }
  return { ok: true, status: 200, dados: { comentario: await mensagemApresentada(a.empresaId, m.id, a.usuarioId) } };
}

/**
 * O escritório põe (ou tira) a foto do relatório da atividade: por REFERÊNCIA (o relatório lê a foto daqui; nada é
 * copiado). O chat é interno: por padrão, fora. Registrado no histórico da OS.
 */
export async function fotoNoRelatorio(a: { empresaId: string; usuarioId: string; comentarioId: string; noRelatorio: boolean; podeVer: Prisma.OsComentarioWhereInput }):
  Promise<Resultado<{ comentario: ComentarioTela }>> {
  const r = await fotoParaCorrigir(a.empresaId, { id: a.comentarioId }, a.podeVer);
  if (!r.ok) return r;
  const { m } = r;
  if (m.foto.noRelatorio !== a.noRelatorio) {
    await prisma.$transaction([
      prisma.osComentarioFoto.update({ where: { id: m.foto.id }, data: { noRelatorio: a.noRelatorio }, select: { id: true } }),
      prisma.osHistorico.create({ data: {
        ordemServicoId: m.ordemServicoId, usuarioId: a.usuarioId,
        acao: a.noRelatorio ? "Foto do chat incluída no relatório" : "Foto do chat retirada do relatório", detalhes: deQuem(m),
      } }),
    ]);
  }
  return { ok: true, status: 200, dados: { comentario: await mensagemApresentada(a.empresaId, m.id, a.usuarioId) } };
}

/**
 * O autor apaga a PRÓPRIA mensagem em até 15 minutos (a hora é a do servidor). O texto sai do banco e vira "Mensagem
 * apagada" — a citação, a prévia da lista e a busca, que leem o texto, mostram o mesmo —, e a foto é apagada com o
 * arquivo dela. Vale em qualquer conversa. Repetir não muda nada. Na OS, o histórico guarda que foi apagada (sem o texto).
 */
export async function apagarMensagem(a: { empresaId: string; usuarioId: string; comentarioId: string; doApp: boolean }, agora: Date = new Date()): Promise<Resultado<{ comentario: ComentarioTela }>> {
  const m = await prisma.osComentario.findFirst({
    where: { id: a.comentarioId, empresaId: a.empresaId },
    select: { id: true, usuarioId: true, criadoEm: true, apagadaEm: true, canal: true, ordemServicoId: true, ordemServico: { select: { status: true } }, foto: { select: { noRelatorio: true, chaveArquivo: true, chaveMiniatura: true } } },
  });
  // A de outra pessoa: a mesma resposta de "não existe" (não confirma mensagem de conversa que quem pede não vê)
  if (!m || m.usuarioId !== a.usuarioId) return { ok: false, status: 404, erro: MSG_APAGAR_SO_AUTOR };
  if (!m.apagadaEm) {
    if (somenteLeitura(m.ordemServico?.status)) return { ok: false, status: 409, erro: MSG_OS_CANCELADA };
    if (!dentroDoPrazoDeApagar(m.criadoEm, agora)) return { ok: false, status: 409, erro: MSG_PRAZO_APAGAR };
    const apagou = await prisma.$transaction(async (tx) => {
      // A foto que está no relatório fica: a condição vai no próprio apagar (alguém pode pô-la no relatório agora)
      const { count } = await tx.osComentario.updateMany({
        where: { id: m.id, apagadaEm: null, OR: [{ foto: { is: null } }, { foto: { is: { noRelatorio: false } } }] }, data: { texto: MSG_APAGADA, apagadaEm: agora },
      });
      if (!count) return false;
      await tx.osComentarioFoto.deleteMany({ where: { comentarioId: m.id } });
      // O histórico da OS só para as conversas que a OS mostra (a do setor e a do encarregado são reservadas)
      if (m.ordemServicoId && (m.canal === "PRINCIPAL" || m.canal === "OS")) {
        await tx.osHistorico.create({ data: { ordemServicoId: m.ordemServicoId, usuarioId: a.usuarioId, acao: "Mensagem do chat apagada", detalhes: `Enviada às ${horaBR(m.criadoEm)}${m.foto ? ", com foto" : ""}${a.doApp ? ` ${DO_APP}` : ""}` } });
      }
      return true;
    });
    if (!apagou && !(await prisma.osComentario.count({ where: { id: m.id, apagadaEm: { not: null } } }))) return { ok: false, status: 409, erro: MSG_APAGAR_NO_RELATORIO };
    if (apagou) await apagarTextoDoAviso(a.empresaId, m.id, MSG_APAGADA, agora);
    // O arquivo sai do armazenamento só se nada mais aponta para ele (uma falha aqui não desfaz o apagar)
    if (apagou) for (const chave of [m.foto?.chaveArquivo, m.foto?.chaveMiniatura]) if (chave) await apagarNuncaReferenciado(chave).catch(() => false);
  }
  return { ok: true, status: 200, dados: { comentario: await mensagemApresentada(a.empresaId, m.id, a.usuarioId) } };
}

/** CHAT-2: até quando esta pessoa leu a conversa de canal do técnico (o encarregado ou um setor) */
export async function marcarLeituraCanal(usuarioId: string, conversaUsuarioId: string, canal: Canal, setorId = "", agora: Date = new Date()) {
  await prisma.conversaLeituraCanal.upsert({
    where: { usuarioId_conversaUsuarioId_canal_setorId: { usuarioId, conversaUsuarioId, canal, setorId } },
    create: { usuarioId, conversaUsuarioId, canal, setorId, lidoEm: agora }, update: { lidoEm: agora },
  });
}

/** Até quando `usuarioId` leu a conversa do técnico `conversaUsuarioId` (o contador por pessoa). */
export async function marcarLeituraDaPessoa(usuarioId: string, conversaUsuarioId: string, agora: Date = new Date()) {
  await prisma.conversaLeitura.upsert({
    where: { usuarioId_conversaUsuarioId: { usuarioId, conversaUsuarioId } },
    create: { usuarioId, conversaUsuarioId, lidoEm: agora }, update: { lidoEm: agora },
  });
}

/** O escritório escreve na conversa da OS (texto e/ou foto); idempotente pelo clientId como o app. */
export async function comentarDoEscritorio(empresaId: string, osId: string, usuarioId: string, d: DadosComentario): Promise<Resultado<{ comentario: ComentarioTela }>> {
  // Pela OS: cita só mensagem da mesma OS
  // (varredura do chat: só da conversa principal — a do setor ou do encarregado não vira citação na principal)
  return gravar({ empresaId, osId, usuarioId, origem: "ESCRITORIO", atividadeId: null, d, citavel: { ordemServicoId: osId, ...SO_PRINCIPAL } });
}

/** Quantas mensagens uma conversa traz (as mais recentes) e, ao ir até uma citada antiga, no máximo quantas */
export const LIMITE_MENSAGENS_OS = 500;
export const LIMITE_ATE_CITADA = 2_000;

/**
 * As mensagens de uma conversa (um filtro de os_comentarios): as mais recentes, mais antiga primeiro. `ate`: o id de
 * uma mensagem antiga (a citada que a tela quer mostrar) — traz desde ela, até LIMITE_ATE_CITADA. A citação que quem
 * vê não pode ver sai sem o conteúdo (`visivel`).
 */
export async function mensagensDaConversa(empresaId: string, onde: Prisma.OsComentarioWhereInput, usuarioId: string,
  op: { limite: number; ate?: string | null; visivel: Prisma.OsComentarioWhereInput; miniatura?: ModoMiniatura }): Promise<ComentarioTela[]> {
  const where: Prisma.OsComentarioWhereInput = { AND: [{ empresaId }, onde] };
  let take = op.limite;
  if (op.ate) {
    const citada = await prisma.osComentario.findFirst({ where: { AND: [where, { id: op.ate }] }, select: { criadoEm: true } });
    if (citada) take = Math.min(LIMITE_ATE_CITADA, Math.max(take, await prisma.osComentario.count({ where: { AND: [where, { criadoEm: { gte: citada.criadoEm } }] } })));
  }
  // O id desempata mensagens do mesmo instante (sem isso a ordem delas mudava conforme o banco regravava as linhas)
  // Por endereço (escritório), sem a miniatura base64: a tela não a usa
  const ordem: Prisma.OsComentarioOrderByWithRelationInput[] = [{ criadoEm: "desc" }, { id: "desc" }];
  const linhas: Linha[] = op.miniatura === "endereco"
    ? await prisma.osComentario.findMany({ where, orderBy: ordem, take, select: SELECT_MENSAGEM_ENDERECO })
    : await prisma.osComentario.findMany({ where, orderBy: ordem, take, select: SELECT_MENSAGEM });
  linhas.reverse();
  const nomes = await nomesDeQuemLeu(empresaId, linhas);
  return protegerCitacoes(empresaId, linhas.map((c) => apresentar(c, usuarioId, nomes, op.miniatura)), op.visivel);
}

/**
 * As mensagens da OS (o retrato do app, o card da OS e o chat), mais antiga primeiro. A citação aparece igual; a de
 * outra conversa só se quem vê pode vê-la (`visivel`; sem ele, só as da mesma OS).
 */
export async function comentariosDaOs(empresaId: string, osId: string, usuarioId: string,
  op: { ate?: string | null; visivel?: Prisma.OsComentarioWhereInput; miniatura?: ModoMiniatura; canais?: Prisma.OsComentarioWhereInput } = {}): Promise<ComentarioTela[]> {
  // CHAT-2: por padrão só a conversa principal; o encarregado e o setor só para quem pode (lib/chat/canais.ts)
  const daOs: Prisma.OsComentarioWhereInput = { AND: [{ ordemServicoId: osId }, op.canais ?? SO_PRINCIPAL] };
  return ordenarComentarios(await mensagensDaConversa(empresaId, daOs, usuarioId,
    { limite: LIMITE_MENSAGENS_OS, ate: op.ate, visivel: op.visivel ?? daOs, miniatura: op.miniatura }));
}

/**
 * A pessoa leu a conversa até `agora`: avança a leitura dela (os_comentarios_lidos — o contador de não lidas e o sino)
 * e marca o ✓✓ das mensagens dos OUTROS que ainda não tinham sido lidas por ninguém (a 1ª leitura fica: quem e quando).
 */
export async function marcarConversaLida(empresaId: string, osId: string, usuarioId: string, agora: Date = new Date(), lado: LadoDoLeitor = "ESCRITORIO") {
  // Só avança a leitura quando chegou mensagem desde a última: reler sem novidade não muda nada (a marca do tempo real
  // inclui a leitura de quem pergunta — avançar sempre faria a tela reler em laço)
  const antes = await prisma.osComentarioLeitura.findUnique({ where: { usuarioId_ordemServicoId: { usuarioId, ordemServicoId: osId } }, select: { lidoEm: true } });
  // CHAT-2: a leitura pela OS é a da conversa principal (a do encarregado tem a leitura dela)
  const novidade = !antes || !!(await prisma.osComentario.findFirst({ where: { empresaId, ordemServicoId: osId, canal: "PRINCIPAL", criadoEm: { gt: antes.lidoEm, lte: agora } }, select: { id: true } }));
  if (novidade) {
    await prisma.osComentarioLeitura.upsert({
      where: { usuarioId_ordemServicoId: { usuarioId, ordemServicoId: osId } },
      create: { usuarioId, ordemServicoId: osId, lidoEm: agora },
      update: { lidoEm: agora },
    });
  }
  // O ✓✓ só toca o que ainda não foi lido por ninguém, e só o do outro lado (varredura do chat): sem nada, não muda nada
  await prisma.osComentario.updateMany({
    where: { AND: [{ empresaId, ordemServicoId: osId, canal: "PRINCIPAL", usuarioId: { not: usuarioId }, lidaEm: null, criadoEm: { lte: agora } }, doOutroLado(lado, usuarioId)] },
    data: { lidaEm: agora, lidaPorId: usuarioId },
  });
}

/**
 * Responder é ler, para trás: na conversa (`onde`), as mensagens sem ✓✓ que o outro lado respondeu depois ficam lidas
 * por quem respondeu, na hora da resposta (lidasPelaResposta). Roda ao abrir a conversa; sem nada pendente, uma consulta.
 */
export async function marcarRespondidas(empresaId: string, onde: Prisma.OsComentarioWhereInput) {
  const where: Prisma.OsComentarioWhereInput = { AND: [{ empresaId }, onde] };
  const primeira = await prisma.osComentario.findFirst({ where: { AND: [where, { lidaEm: null }] }, orderBy: { criadoEm: "asc" }, select: { criadoEm: true } });
  if (!primeira) return;
  const msgs = await prisma.osComentario.findMany({
    where: { AND: [where, { criadoEm: { gte: primeira.criadoEm } }] }, orderBy: { criadoEm: "asc" },
    select: { id: true, origem: true, usuarioId: true, criadoEm: true, lidaEm: true },
  });
  for (const g of lidasPelaResposta(msgs)) {
    await prisma.osComentario.updateMany({ where: { id: { in: g.ids }, lidaEm: null }, data: { lidaEm: g.lidaEm, lidaPorId: g.lidaPorId } });
  }
}

/** Escritório abre a conversa: lê as mensagens e marca como lidas até agora (o sino e o contador apagam para esta pessoa). */
export async function comentariosParaEscritorio(empresaId: string, osId: string, usuarioId: string, agora: Date = new Date(),
  op: { ate?: string | null; visivel?: Prisma.OsComentarioWhereInput; canais?: Prisma.OsComentarioWhereInput } = {}): Promise<ComentarioTela[] | null> {
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { id: true } });
  if (!os) return null;
  const leitura = await prisma.osComentarioLeitura.findUnique({ where: { usuarioId_ordemServicoId: { usuarioId, ordemServicoId: osId } }, select: { lidoEm: true } });
  // "novo": de outra pessoa, depois da última vez que esta pessoa leu (nunca leu: todos os dos outros)
  const desde = leitura?.lidoEm?.toISOString() ?? null;
  await marcarRespondidas(empresaId, { ordemServicoId: osId, canal: "PRINCIPAL" });
  await marcarConversaLida(empresaId, osId, usuarioId, agora);
  // TODAS as mensagens da OS, de todas as atividades (a do app vem com a atividade de onde foi escrita), já com o ✓✓.
  // A miniatura vai como endereço (cache longo): o escritório não guarda a conversa offline
  const todos = await comentariosDaOs(empresaId, osId, usuarioId, { ...op, miniatura: "endereco" });
  return todos.map((c) => ({ ...c, novo: !c.meu && (!desde || c.criadoEm > desde) }));
}

export type FotoDaMensagem = { comentarioId: string; conteudo: string; chaveArquivo: string | null; tipo: string; tamanho: number };

/**
 * A foto inteira de uma mensagem (para ampliar), só da empresa. Quem pode ver a conversa é conferido na rota.
 * Com chave, a foto mora no armazenamento (`conteudo` vazio); sem chave, no banco, como sempre.
 */
export async function fotoDaMensagem(empresaId: string, fotoId: string): Promise<FotoDaMensagem | null> {
  const f = await prisma.osComentarioFoto.findFirst({
    where: { id: fotoId, empresaId },
    select: { conteudo: true, chaveArquivo: true, tipo: true, tamanho: true, comentario: { select: { id: true } } },
  });
  return f ? { comentarioId: f.comentario.id, conteudo: f.conteudo, chaveArquivo: f.chaveArquivo, tipo: f.tipo, tamanho: f.tamanho } : null;
}

/** Só a miniatura da foto (a do banco e a chave da cópia de fora) — nunca lê a foto inteira. Permissão: na rota. */
export async function miniaturaDaMensagem(empresaId: string, fotoId: string): Promise<{ comentarioId: string; miniatura: string; chaveMiniatura: string | null } | null> {
  const f = await prisma.osComentarioFoto.findFirst({ where: { id: fotoId, empresaId }, select: { miniatura: true, chaveMiniatura: true, comentario: { select: { id: true } } } });
  return f ? { comentarioId: f.comentario.id, miniatura: f.miniatura, chaveMiniatura: f.chaveMiniatura } : null;
}

/**
 * Varredura do chat — o ✓✓ é do OUTRO lado: o escritório lê o que veio do app; o técnico, o que o escritório mandou para
 * ele (ou para todos da OS). Ler a conversa nunca marca a mensagem de um colega do mesmo lado (o técnico ainda não leu a
 * do escritório que outro do escritório abriu; o técnico A não lê a mensagem "para B").
 */
export type LadoDoLeitor = "APP" | "ESCRITORIO";
export function doOutroLado(lado: LadoDoLeitor, usuarioId: string): Prisma.OsComentarioWhereInput {
  return lado === "ESCRITORIO" ? { origem: "APP" } : { origem: { not: "APP" }, OR: [{ paraUsuarioId: null }, { paraUsuarioId: usuarioId }] };
}

/** Sino: OS com comentário do campo que esta pessoa ainda não leu (janela de DIAS_SINO_COMENTARIOS). */
export async function contarComentariosNovos(empresaId: string, usuarioId: string, agora: Date = new Date(), op: { ordens?: Prisma.OrdemServicoWhereInput } = {}): Promise<{ comentariosCampo: number; comentarioCampoOsId: string | null }> {
  const desde = new Date(agora.getTime() - DIAS_SINO_COMENTARIOS * 86_400_000);
  // Varredura do chat: com "Ver só os próprios", só as OS da pessoa (as dos outros nem abrem — o aviso nunca apagaria)
  const escopo = op.ordens && Object.keys(op.ordens).length ? { ordemServico: op.ordens } : {};
  // CHAT-2: o sino do escritório é da conversa principal
  const grupos = await prisma.osComentario.groupBy({ by: ["ordemServicoId"], where: { empresaId, origem: "APP", canal: "PRINCIPAL", ordemServicoId: { not: null }, criadoEm: { gte: desde }, ...escopo }, _max: { criadoEm: true } });
  const ultimos = grupos.filter((u): u is typeof u & { ordemServicoId: string } => !!u.ordemServicoId);
  if (!ultimos.length) return { comentariosCampo: 0, comentarioCampoOsId: null };
  const lidos = await prisma.osComentarioLeitura.findMany({ where: { usuarioId, ordemServicoId: { in: ultimos.map((u) => u.ordemServicoId) } }, select: { ordemServicoId: true, lidoEm: true } });
  const novas = osComNovidade(new Map(ultimos.map((u) => [u.ordemServicoId, u._max.criadoEm!])), new Map(lidos.map((l) => [l.ordemServicoId, l.lidoEm])));
  return { comentariosCampo: novas.length, comentarioCampoOsId: novas[0] ?? null };
}
