import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { agendarPush, notificarSolicitacaoPortal } from "@/lib/push/eventos";
import type { OrdemServico } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { proximoNumeroOs } from "@/lib/os-server";
import { getPortalSession } from "@/lib/auth-portal";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { chamadoPortalSchema } from "@/lib/validations";
import { validarDataUrl, type ArquivoValidado } from "@/lib/anexos-server";
import { TIPOS_IMAGEM } from "@/lib/anexos";
import { conferirBloqueio, registrarTentativa } from "@/lib/acesso/limite";
import { proximoNumero } from "@/lib/numeracao-server";
import { criarComArquivo, prepararAnexos } from "@/lib/arquivos/servidor";
import { ACAO_EMERGENCIA, MSG_GATE, gateDoChamado, rotuloDaOs } from "@/lib/os/aceite";
import { aceiteObrigatorioNoPortal, pendenciasDoCliente } from "@/lib/os/aceite-server";
import { semDerrubar, sincronizarOcorrenciasDaOs } from "@/lib/pmoc-ocorrencias-auto-server";
import { PRIORIDADE_DA_URGENCIA, pedeMotivo } from "@/lib/portal/chamado-urgencia";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { temModulo } from "@/lib/modulos/servidor";
import { ACAO_CHAMADO_PORTAL } from "@/lib/os/quem-abriu";
import { escopoDasOs } from "@/lib/portal-server";
import { locaisDoContato } from "@/lib/portal/escopo-local";
import { ChamadoRepetido, chamadoReenviado, travarReenvio } from "@/lib/portal/reenvio-server";


export async function POST(req: NextRequest) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  // Senha provisória ainda não trocada: nada é feito até o contato criar a própria
  if (sessao.user.trocarSenha) return NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 });
  // Loja de Módulos: portal desligado pela empresa = 403 com o módulo
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId);
  if (semModulo) return semModulo;
  if (!sessao.user.permissoes?.abrirChamados) {
    return NextResponse.json({ erro: "Sem permissão para abrir chamados. Fale com a empresa." }, { status: 403 });
  }
  const { clienteId, empresaId } = sessao.user;
  const contatoId = sessao.user.id;

  // Limite por contato (PC-04): quem abre aqui já entrou com a própria senha, então o limite é da pessoa. Por IP ele
  // travava o escritório inteiro do cliente (todos saem pelo mesmo IP). Só o chamado aceito conta (registrado adiante).
  const alvos = { usuarioId: contatoId };
  const bloqueio = await conferirBloqueio("CHAMADO_PUBLICO", alvos);
  if (bloqueio.bloqueado) {
    return NextResponse.json({ erro: `Muitos chamados abertos na última hora. Tente de novo em ${bloqueio.minutos} min ou ligue para a empresa.` }, { status: 429 });
  }

  const parsed = chamadoPortalSchema.safeParse(await req.json());
  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }
  const d = parsed.data;
  // Loja de Módulos (campo-ponte): Equipamentos desligado = o chamado abre sem o equipamento (if, nunca recusa)
  if (d.equipamentoId && !(await temModulo(empresaId, "equipamentos"))) d.equipamentoId = undefined;

  // Confirmações de serviço pendentes: por padrão só aparecem na tela (não travam). Com a opção da
  // empresa ligada, o chamado só abre depois de confirmar — ou pela saída de emergência, que existe sempre
  const obrigatorio = await aceiteObrigatorioNoPortal(empresaId);
  // PC-03: a trava conta só o que o contato vê e pode confirmar (a mesma lista da tela do novo chamado)
  const pendentes = obrigatorio ? await pendenciasDoCliente(empresaId, clienteId, escopoDasOs(sessao.user)) : [];
  const gate = gateDoChamado({ obrigatorio, pendentes: pendentes.length, emergencia: d.emergencia });
  if (gate === "BLOQUEADO") return NextResponse.json({ erro: MSG_GATE, pendentes: pendentes.length }, { status: 409 });

  // Validações de tenant: local/equipamento precisam ser do próprio cliente
  // Acessos por local (#607): o Usuário de local só abre chamado nos locais dele; sem local escolhido, vai o padrão dele
  const meusLocais = locaisDoContato(sessao.user);
  let unidadeId = d.unidadeId || (meusLocais && !d.equipamentoId ? sessao.user.localPadrao ?? null : null);
  if (meusLocais && !unidadeId && !d.equipamentoId) return erroNoCampo("unidadeId", "Escolha o local.");
  if (unidadeId) {
    // Caçada do portal P4-4: só local ativo (a tela já lista só os ativos; o local padrão do Usuário de local pode ter sido inativado)
    const u = await prisma.unidade.findFirst({ where: { id: unidadeId, clienteId, empresaId, ativo: true }, select: { id: true } });
    if (!u || (meusLocais && !meusLocais.includes(u.id))) return erroNoCampo("unidadeId", "Local inválido. Escolha outro.");
  }
  if (d.equipamentoId) {
    const e = await prisma.equipamento.findFirst({
      where: { id: d.equipamentoId, empresaId, ativo: true, unidade: { clienteId, ativo: true, ...(meusLocais ? { id: { in: meusLocais } } : {}) } }, select: { id: true, unidadeId: true },
    });
    if (!e) return erroNoCampo("equipamentoId", "Equipamento inválido. Escolha outro.");
    // PC-01/PC-02: o local do chamado é o do equipamento. Escolheu só o equipamento, o local vem dele; local e
    // equipamento de lugares diferentes é recusado no campo (a OS não pode apontar dois locais).
    if (unidadeId && unidadeId !== e.unidadeId) return erroNoCampo("equipamentoId", "Este equipamento é de outro local.");
    unidadeId = e.unidadeId;
  }

  // Fotos chegam como data URL do navegador do cliente: só imagens, conferidas pelo conteúdo
  const fotos: ArquivoValidado[] = [];
  for (const f of d.fotos) {
    const v = validarDataUrl(f.conteudo, f.nome, {
      tipos: TIPOS_IMAGEM,
      mensagemTipo: "Envie apenas fotos (JPG, PNG ou WEBP).",
    });
    if (!v.ok) return erroNoCampo("fotos", `Foto "${f.nome}": ${v.erro}`);
    fotos.push(v.arquivo);
  }

  // Responsável interno pela criação (gestor/admin da empresa)
  const gestor = await prisma.usuario.findFirst({
    where: { empresaId, ativo: true, role: { in: ["ADMIN", "GERENTE"] } },
    select: { id: true },
    orderBy: { criadoEm: "asc" },
  }) ?? await prisma.usuario.findFirst({ where: { empresaId, ativo: true }, select: { id: true } });
  // O cliente não vê o motivo interno (empresa sem usuário ativo): só que não deu e o que fazer
  if (!gestor) return NextResponse.json({ erro: "Não foi possível abrir o chamado agora. Fale com a empresa por telefone." }, { status: 400 });

  // Rodada 2 (B+C): o tipo do problema é o do cadastro da empresa (ativo); o motivo da urgência, da lista da empresa e da
  // urgência escolhida. Nada disso trava: o que não confere é ignorado (o chamado abre do mesmo jeito)
  const tipo = d.tipoProblemaId
    ? await prisma.tipoProblema.findFirst({ where: { id: d.tipoProblemaId, empresaId, ativo: true }, select: { id: true, nome: true, tipoOs: { select: { id: true, ativo: true } } } })
    : null;
  const nomeTipo = tipo?.nome ?? (d.tipoProblemaId ? null : d.tipoProblema) ?? null;
  const motivo = pedeMotivo(d.urgencia) && d.motivoUrgenciaId
    ? await prisma.motivoUrgencia.findFirst({ where: { id: d.motivoUrgenciaId, empresaId, nivel: d.urgencia, ativo: true }, select: { nome: true } })
    : null;

  const descricao = (nomeTipo ? `[${nomeTipo}] ` : "") + d.descricao;
  // Internet ruim: o chamado já foi aberto e só a resposta se perdeu. O segundo toque devolve o mesmo chamado
  const igual = { empresaId, clienteId, contatoOrigemId: contatoId, descricao, unidadeId, equipamentoId: d.equipamentoId || null, canalAbertura: "PORTAL",
    tipoProblemaId: tipo?.id ?? null, urgenciaCliente: d.urgencia, motivoUrgenciaCliente: motivo?.nome ?? null };
  const jaAberto = await chamadoReenviado(prisma, igual, fotos);
  if (jaAberto) return NextResponse.json({ ...jaAberto, repetido: true });
  // Só o chamado que passou nas validações conta no limite (erro de digitação não gasta a vez de ninguém)
  await registrarTentativa("CHAMADO_PUBLICO", alvos);

  // OS e chamado numerados pelo contador da empresa (sob trava, na mesma transação do INSERT):
  // nunca "total + 1", que repetia número depois de uma exclusão
  // As fotos vão ao armazenamento de arquivos (quando ligado) antes da OS; se a criação falhar, o que foi enviado é apagado
  const anexos = await prepararAnexos(empresaId, fotos);
  let os: OrdemServico;
  try {
  os = await criarComArquivo(anexos.guardados, () => prisma.$transaction(async (tx) => {
  await travarReenvio(tx, contatoId);
  const gravadoAgora = await chamadoReenviado(tx, igual, fotos);
  if (gravadoAgora) throw new ChamadoRepetido(gravadoAgora);
  const numero = await proximoNumeroOs(tx, empresaId);
  const chamadoNumero = await proximoNumero(tx, empresaId, "chamado");
  return tx.ordemServico.create({
    data: {
      empresaId,
      numero,
      chamadoNumero,
      clienteId,
      unidadeId,
      equipamentoId: d.equipamentoId || null,
      contatoOrigemId: contatoId,
      criadoPorId: gestor.id,
      status: "AGUARDANDO_ATENDIMENTO",
      origem: "PORTAL_CLIENTE",
      // QA-24: quem pediu e por onde (o gestor acima é só o dono técnico do registro)
      canalAbertura: "PORTAL",
      solicitanteNome: sessao.user.name?.trim() || null,
      // É daqui que o prazo de atendimento do contrato conta (os limites são fixados no aceite,
      // quando a equipe define o contrato e a prioridade — lib/atendimento/prazo-server.ts)
      chamadoAbertoEm: new Date(),
      prioridade: PRIORIDADE_DA_URGENCIA[d.urgencia] ?? "NORMAL",
      tipoProblemaId: tipo?.id ?? null,
      // O chamado já nasce com o tipo de OS do problema escolhido (quem aceita pode trocar)
      tipoOsId: tipo?.tipoOs?.ativo ? tipo.tipoOs.id : null,
      urgenciaCliente: d.urgencia,
      motivoUrgenciaCliente: motivo?.nome ?? null,
      descricao,
      anexos: fotos.length > 0 ? { create: anexos.linhas } : undefined,
    },
  });
  }));
  } catch (e) {
    if (e instanceof ChamadoRepetido) return NextResponse.json({ ...e.chamado, repetido: true });
    throw e;
  }

  // O escritório recebe o push "Chamado novo do portal" (depois da resposta)
  agendarPush(() => notificarSolicitacaoPortal(empresaId, os.id));
  await prisma.osHistorico.create({
    data: { ordemServicoId: os.id, usuarioId: gestor.id, acao: ACAO_CHAMADO_PORTAL, detalhes: `${os.chamadoNumero} — ${sessao.user.name ?? "cliente"}` },
  });

  if (gate === "EMERGENCIA") {
    await prisma.osHistorico.create({
      data: {
        ordemServicoId: os.id, usuarioId: gestor.id, acao: ACAO_EMERGENCIA,
        detalhes: `O cliente declarou emergência com ${pendentes.length === 1 ? "1 confirmação pendente" : `${pendentes.length} confirmações pendentes`}: ${pendentes.map((p) => rotuloDaOs(p.numero)).join(", ")}`.slice(0, 1000),
      },
    });
  }

  // PMOC: o chamado de equipamento coberto por plano vigente vira ocorrência do plano
  await semDerrubar("chamado do portal", () => sincronizarOcorrenciasDaOs(os.id, empresaId, gestor.id));
  return NextResponse.json({ id: os.id, chamadoNumero: os.chamadoNumero }, { status: 201 });
}
