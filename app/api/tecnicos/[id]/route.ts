import { levarVeiculoAsFuturas, mudancaDoColaborador } from "@/lib/veiculos/veiculo-futuras-server";
import { textoVeiculoLevado } from "@/lib/veiculos/veiculo-futuras";
import { trilhaDoVeiculo } from "@/lib/veiculos/trilha-server";
import { grafiasDoCpf } from "@/lib/documento";
import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { emailDeLoginEmUso, MSG_EMAIL_LOGIN_EM_USO } from "@/lib/acesso/email-unico";
import { validarFoto } from "@/lib/anexos-server";
import { respostaRefEmpresa, validarRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { tecnicoSchema } from "@/lib/validations";
import { Prisma } from "@prisma/client";
import { jornadaDoCorpo } from "@/lib/colaborador/jornada";
import { encerrarConvitesAbertos } from "@/lib/acesso/convite-acesso";
import { PAPEL_LOGIN_DO_APP, trocaDeEmailDoColaborador } from "@/lib/colaborador/login-vinculado";
import { conferirPerfilNaFicha, conferirTrocaEmailDoLogin, recusaEmailDoPainelNaFicha, gravarPerfilNoLogin } from "@/lib/colaborador/perfil-do-login";
import { MSG_EMAIL_COM_LOGIN, MSG_RT_SEM_CREA, erroDoCadastro, funcaoDoCorpo, gravarFuncao } from "@/lib/colaborador/funcao";
import { MSG_RT_PRINCIPAL_SAIR, registroUfSchema, rnpSchema } from "@/lib/rt/registro";
import { caixaEmail, caixaNome } from "@/lib/texto/zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { semCamposForaDaFicha } from "@/lib/colaborador/ficha";
import { pode, veDadosPessoais, type Permissoes } from "@/lib/permissoes";
import { impactoColaborador, lerMotivo } from "@/lib/inativacao-server";
import { inativarColaborador, reativarColaborador, statusHttp } from "@/lib/acoes-massa/regras";
import { conferirLoginLigado, inativarLoginLigado } from "@/lib/colaborador/login-ligado-server";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { comOQueFica, conferirCadastro } from "@/lib/ao-mesmo-tempo/cadastro";
import { corpoMudou } from "@/lib/ao-mesmo-tempo/edicao";
import { CAMPOS_DO_COLABORADOR, ENDERECO_E_JORNADA, colaboradorNaFicha } from "@/lib/colaborador/edicao-simultanea";

type Params = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Params) {
  // Ficha completa (CPF/RG): só quem gerencia colaboradores. Os DOCUMENTOS têm rota própria
  // (/api/tecnicos/[id]/documentos) e não voltam aqui: o arquivo de cada um é grande e esta
  // resposta serve ao cadastro rápido. O salário só vai junto
  // para quem tem "Financeiro › Custo de pessoal". Seletores de técnico usam GET /api/tecnicos.
  const guard = await exigirPermissao("equipes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = (session.user as any).empresaId as string;

  const tecnico = await prisma.tecnico.findFirst({
    where: { id, empresaId },
    include: {
      competencias: { select: { id: true } },
    },
  });
  if (!tecnico) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(semSigilo(tecnico, session));
}

/** Tira da resposta o que tem tela própria (pagamento, admissão, posição), o salário (sem a permissão de folha) e o CPF e o RG (perfil com "Ocultar CPF, RG e documentos"). */
function semSigilo<T extends { salario?: unknown; cpf?: unknown; rg?: unknown }>(t: T, session: { user?: { permissoes?: any; role?: string } | null }) {
  const r = semCamposForaDaFicha(t, { salario: pode(session.user?.permissoes, "financeiro", "folha", session.user?.role) });
  if (!veDadosPessoais(session.user?.permissoes, session.user?.role)) { delete r.cpf; delete r.rg; }
  return r;
}

export async function PUT(req: NextRequest, { params }: Params) {
  // Editar colaborador exige "Equipes / Colaboradores › gerenciar" (antes bastava estar logado)
  const guard = await exigirPermissao("equipes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = (session.user as any).empresaId as string;

  const existente = await prisma.tecnico.findFirst({ where: { id, empresaId }, include: { competencias: { select: { id: true } } } });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json();
  // Quem não vê o CPF e o RG também não os troca: valem os do cadastro
  if (body && typeof body === "object" && !veDadosPessoais(session.user!.permissoes as Permissoes, session.user!.role))
    Object.assign(body, { cpf: existente.cpf, rg: existente.rg ?? undefined });
  const parsed = tecnicoSchema.safeParse(body);
  if (!parsed.success) {
    return erroDeValidacao(parsed.error, erroDoCadastro(parsed.error));
  }

  // 35ª volta: duas pessoas na mesma ficha. O que esta tela não mexeu fica como a outra deixou (o perfil de acesso, a
  // situação); o que as duas mudaram, pergunta
  const gravada = body?.antes ? colaboradorNaFicha(existente) : {};
  const lida = body?.antes ? tecnicoSchema.safeParse(body.antes) : null;
  const juntas = conferirCadastro({ antes: body?.antes, antesLido: lida?.success ? lida.data : null, enviado: parsed.data, gravado: gravada, campos: CAMPOS_DO_COLABORADOR, juntos: ENDERECO_E_JORNADA });
  if (body?.gravarPorCima !== true && juntas.conflitos.length) {
    for (const c of juntas.conflitos) {
      if (c.campo === "cargoId" && existente.cargoId) c.agora = (await prisma.cargo.findFirst({ where: { id: existente.cargoId, empresaId }, select: { nome: true } }))?.nome ?? c.agora;
      if (c.campo === "perfilAcessoId" && existente.perfilAcessoId) c.agora = (await prisma.perfilAcesso.findFirst({ where: { id: existente.perfilAcessoId, empresaId }, select: { nome: true } }))?.nome ?? c.agora;
      if (c.campo === "veiculoId" && existente.veiculoId) c.agora = (await prisma.veiculo.findFirst({ where: { id: existente.veiculoId, empresaId }, select: { placa: true } }))?.placa ?? c.agora;
    }
    return NextResponse.json(corpoMudou(null, juntas.conflitos), { status: 409 });
  }
  parsed.data = comOQueFica(parsed.data, gravada, juntas.fica);

  if (parsed.data.cpf !== existente.cpf) {
    const dup = await prisma.tecnico.findFirst({
      where: { empresaId, id: { not: id }, cpf: { in: grafiasDoCpf(parsed.data.cpf) } },
    });
    if (dup) return erroNoCampo("cpf", "CPF já cadastrado", 409);
  }

  const { competenciaIds, dataNascimento, dataAdmissao, cargoId, perfilAcessoId: perfilDoCorpo, email, veiculoId, jornadaFaixas, jornadaEntrada, jornadaSaida, jornadaDias, jornadaEscala, tipo: tipoCorpo, tipoEquipe: equipeCorpo, ...rest } = parsed.data;
  // Perfil de acesso fora do corpo = não muda (antes virava "Sem perfil")
  const perfilAcessoId = perfilDoCorpo === undefined ? existente.perfilAcessoId : perfilDoCorpo || null;
  // tipo × tipoEquipe sempre coerentes no banco (sem equipe no corpo, ela sai do tipo); RT não fica sem CREA
  const funcao = funcaoDoCorpo(tipoCorpo, equipeCorpo);
  if (funcao.tipo === "RESPONSAVEL_TECNICO" && !rest.crea?.trim()) return erroNoCampo("crea", MSG_RT_SEM_CREA);
  // Leva J: a jornada em faixas (ou, de um cliente antigo, os campos antigos)
  const jornada = jornadaDoCorpo({ jornadaFaixas, jornadaEntrada, jornadaSaida, jornadaDias, jornadaEscala });
  // Veículo padrão (opcional): só muda quando enviado; precisa ser da mesma empresa
  if (veiculoId && !(await prisma.veiculo.findFirst({ where: { id: veiculoId, empresaId }, select: { id: true } })))
    return erroNoCampo("veiculoId", "Veículo inválido. Escolha outro.");
  // Cargo, perfil de acesso e competências (tipos de OS) precisam ser da mesma empresa
  try {
    await Promise.all([
      validarRefEmpresa("cargo", cargoId, empresaId, "Cargo", { novoAtivo: true, manter: [existente.cargoId] }),
      validarRefEmpresa("perfilAcesso", perfilAcessoId, empresaId, "Perfil de acesso", { novoAtivo: true, manter: [existente.perfilAcessoId] }),
      validarRefsEmpresa("tipoOs", competenciaIds, empresaId, "Competência"),
    ]);
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }

  // Avatar e documentos: tipo decidido pelos BYTES; grava o data URL normalizado
  if (rest.avatar) {
    const r = validarFoto(rest.avatar);
    if (!r.ok) return NextResponse.json({ erro: `Foto do colaborador: ${r.erro}` }, { status: 400 });
    rest.avatar = r.arquivo.conteudo;
  }
  // O login do APP acompanha o e-mail do colaborador (o vínculo é por e-mail). Só o login de papel TECNICO, ligado a
  // ESTE colaborador sem ambiguidade, muda junto; login de painel (dono, administrador…) nunca muda por aqui
  // (lib/colaborador/login-vinculado). O e-mail novo não pode ser login de outro usuário do Frivo (de qualquer
  // empresa: lib/acesso/email-unico). Confere ANTES de gravar: nada muda se não der.
  const emailNovo = (email ?? "").trim();
  // Varredura 22/12: o e-mail de um login do painel também não entra na ficha por quem só gerencia colaboradores
  const doPainel = await recusaEmailDoPainelNaFicha(empresaId, { role: session.user!.role, permissoes: session.user!.permissoes as Permissoes }, { emailAntigo: existente.email, emailNovo });
  if (doPainel) return erroNoCampo("email", doPainel, 403);
  const troca = await trocaDeEmailDoColaborador(prisma, { empresaId, tecnicoId: id, emailAntigo: existente.email, emailNovo });
  const login = emailNovo ? troca.login : null;
  if (login && await emailDeLoginEmUso(emailNovo, login.id)) return erroNoCampo("email", MSG_EMAIL_LOGIN_EM_USO, 409);
  // SEG-02: o e-mail do login é por onde chega o "Esqueci minha senha": trocar é dar o acesso (Configurações › gerenciar,
  // sem acessos além dos seus — lib/colaborador/perfil-do-login)
  if (login) {
    const recusa = await conferirTrocaEmailDoLogin(empresaId, { role: session.user!.role, permissoes: session.user!.permissoes as Permissoes }, login.id);
    if (recusa) return erroNoCampo("email", recusa, 403);
  }
  // Apagar o e-mail de quem tem login do app deixaria o login no e-mail velho, solto do colaborador: recusa
  if (!emailNovo && troca.login) return erroNoCampo("email", MSG_EMAIL_COM_LOGIN);
  // EQ-01: o perfil da ficha vale para o login do app ligado (pelo e-mail de antes desta gravação). Só quem gerencia
  // Configurações troca o perfil, com as travas de Configurações › Usuários (lib/colaborador/perfil-do-login)
  const perfil = await conferirPerfilNaFicha({
    ator: { id: session.user!.id, role: session.user!.role, permissoes: session.user!.permissoes as Permissoes },
    empresaId, tecnicoId: id, email: existente.email, perfilAtual: existente.perfilAcessoId, perfilNovo: perfilAcessoId,
  });
  if (!perfil.ok) return erroNoCampo("perfilAcessoId", perfil.erro, perfil.status);

  // Status "Inativo" no formulário = inativar o colaborador pela MESMA função do botão e da ação em
  // massa (impacto/bloqueio, motivo e anotação nas observações; exige "excluir"). Sair de "Inativo"
  // = reativar pela mesma função. `ativo` só muda por essas funções.
  const u = session.user!;
  const ctxStatus = { empresaId, usuarioId: u.id, usuarioNome: u.name ?? "usuário", motivo: lerMotivo({ motivo: body?.motivoInativacao }), role: u.role, permissoes: u.permissoes as Permissoes };
  const virandoInativo = rest.statusColaborador === "INATIVO" && existente.ativo;
  const saindoDeInativo = rest.statusColaborador !== "INATIVO" && (!existente.ativo || existente.statusColaborador === "INATIVO");
  if (virandoInativo) {
    if (!pode(u.permissoes, "equipes", "excluir", u.role))
      return NextResponse.json({ erro: "Sem permissão para inativar colaboradores. Fale com o administrador." }, { status: 403 });
    const impacto = await impactoColaborador(id, empresaId);
    if (impacto?.bloqueio) return NextResponse.json({ erro: impacto.bloqueio }, { status: 409 });
  }
  if (saindoDeInativo) {
    const r = await reativarColaborador(id, ctxStatus);
    if (!r.ok) return NextResponse.json({ erro: r.motivo }, { status: statusHttp(r) });
  }

  // "Levar o veículo às N OS futuras" (a caixa da tela). Mexer na OS pede também Ordens de serviço › Editar.
  const levar = body?.levarVeiculo === true && veiculoId !== undefined && !virandoInativo && pode(u.permissoes, "ordens", "editar", u.role);
  const mudancas = levar ? await mudancaDoColaborador(prisma, empresaId, id, veiculoId || null) : [];
  const trilha = await trilhaDoVeiculo({ empresaId, usuarioId: u.id }, veiculoId !== undefined && (veiculoId || null) !== existente.veiculoId ? [existente.veiculoId, veiculoId] : []);
  const atualizado = await prisma.tecnico.update({
    where: { id },
    data: {
      ...rest, ...funcao,
      ...jornada, jornadaFaixas: jornada.jornadaFaixas ?? Prisma.DbNull,
      email: email || null,
      cargoId: cargoId || null,
      perfilAcessoId,
      ...(veiculoId !== undefined && { veiculoId: veiculoId || null }),
      dataNascimento: dataNascimento ? new Date(dataNascimento) : null,
      dataAdmissao: dataAdmissao ? new Date(dataAdmissao) : null,
      competencias: { set: competenciaIds.map((cid) => ({ id: cid })) },
      // Os DOCUMENTOS não entram aqui. Até esta leva, salvar a ficha fazia `deleteMany` e recriava
      // a lista inteira: perdia a data de envio e o id de cada arquivo, e apagava sem rastro o que
      // o colaborador tivesse mandado pela admissão depois de a tela ter carregado. Cada documento
      // agora tem a sua própria rota (anexar, baixar, excluir com rastro) — salvar o cadastro não
      // mexe nos papéis da pessoa.
    },
  });
  await trilha.gravar();
  const osVeiculo = textoVeiculoLevado(await levarVeiculoAsFuturas({ empresaId, usuarioId: u.id }, mudancas));
  // O convite que foi ao e-mail antigo deixa de valer (o reenvio vai ao novo).
  // Renomeia o login junto (evita um login órfão no e-mail velho); a unicidade já foi conferida acima
  if (login) {
    await prisma.usuario.update({ where: { id: login.id, role: PAPEL_LOGIN_DO_APP }, data: { email: emailNovo } });
    await encerrarConvitesAbertos(login.id, "CANCELADO");
    await registrarTrilha({ empresaId, usuarioId: u.id, grupo: "ACESSO", acao: "Alterou o usuário", nome: atualizado.nome, mudancas: [`E-mail de login: ${existente.email ?? "—"} → ${emailNovo}`] });
  }
  await gravarPerfilNoLogin(empresaId, perfil.login, session.user!.id);
  // Avisos (gravou mesmo assim): e-mail repetido entre colaboradores, login de painel que não mudou
  const todosAvisos = [...troca.avisos, ...perfil.avisos];
  const avisos = todosAvisos.length ? { avisos: todosAvisos } : {};
  if (virandoInativo) {
    const r = await inativarColaborador(id, ctxStatus);
    if (!r.ok) return NextResponse.json({ erro: r.motivo }, { status: statusHttp(r) });
    return NextResponse.json({ ...semSigilo({ ...atualizado, ativo: false, statusColaborador: "INATIVO" as const }, session), ...avisos });
  }
  return NextResponse.json({ ...semSigilo(atualizado, session), ...avisos, ...(osVeiculo && { osVeiculo }) });
}

/**
 * Inativa o colaborador — soft-delete (ativo=false + status INATIVO). Atividades, OS,
 * equipes e histórico ficam preservados; ele sai das listas e dos seletores.
 * Exige "excluir" do módulo Equipes/Colaboradores. Body opcional: { motivo }.
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipes", "excluir");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const corpo = await req.json().catch(() => ({}));
  const motivo = lerMotivo(corpo);
  const u = session.user!;
  const ctx = { empresaId, usuarioId: u.id, usuarioNome: u.name ?? "usuário", motivo, role: u.role, permissoes: u.permissoes as Permissoes };

  // Inativar o USUÁRIO de login junto (opcional): mesma regra e travas de Configurações › Usuários,
  // conferidas ANTES de mexer no colaborador (nada pela metade)
  const login = await conferirLoginLigado(id, corpo?.inativarUsuario, ctx);
  if (!login.ok) return NextResponse.json({ erro: login.erro }, { status: login.status });

  // Mesma regra da ação em massa (lib/acoes-massa/regras.ts)
  const r = await inativarColaborador(id, ctx);
  if (!r.ok) return NextResponse.json({ erro: r.codigo === "nao_encontrado" ? "Registro não encontrado. Atualize a página." : r.motivo }, { status: statusHttp(r) });
  const falhou = await inativarLoginLigado(login.usuarioId, ctx);
  if (falhou) return NextResponse.json({ ok: true, aviso: `Colaborador inativado, mas o usuário não: ${falhou}` });
  return NextResponse.json({ ok: true, usuarioInativado: !!login.usuarioId });
}

/**
 * Edição parcial pelo "editar no contexto" de um seletor e pela lista de responsáveis técnicos: nome, telefone,
 * registro e formação (o resto é da ficha). `rt` põe na lista ou tira dela (só a função: o colaborador continua).
 */
const edicaoRapidaSchema = z.object({
  nome: z.string().trim().min(2, "Nome deve ter pelo menos 2 caracteres").transform(caixaNome).optional(),
  telefone: z.string().trim().min(8, "Telefone inválido. Confira o DDD e o número.").optional(),
  crea: z.string().trim().max(60).optional(),
  formacao: z.string().trim().max(80, "A formação pode ter até 80 caracteres").optional(),
  // Responsáveis técnicos (anotação do Edione, 16/12): e-mail, RNP e UF do registro; vazio apaga
  email: z.string().trim().email("E-mail inválido: confira o endereço.").or(z.literal("")).transform(caixaEmail).optional(),
  rnp: rnpSchema,
  registroUf: registroUfSchema,
  rt: z.boolean().optional(),
}).strict().refine((d) => Object.keys(d).length > 0, "Nada para alterar");

/**
 * Exige "gerenciar". Dois usos:
 * - { ativo: true } reativa o colaborador (ativo=true + status ATIVO);
 * - { nome?, telefone?, crea?, formacao?, email?, rnp?, registroUf?, rt? } corrige esses campos sem passar pela ficha inteira.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const corpo = await req.json().catch(() => null);
  if (corpo?.ativo !== true) {
    const parsed = edicaoRapidaSchema.safeParse(corpo);
    if (!parsed.success) {
      // Campo conhecido com valor ruim: diz qual; qualquer outra coisa (vazio, { ativo: false }, campo estranho) é ação inválida
      const campo = parsed.error.issues.find((i) => i.code !== "unrecognized_keys" && i.path.length > 0);
      return NextResponse.json({ erro: campo?.message ?? "Ação inválida. Atualize a página e tente de novo." }, { status: 400 });
    }
    const atual = await prisma.tecnico.findFirst({ where: { id, empresaId }, select: { id: true, tipo: true, tipoEquipe: true, crea: true, email: true } });
    if (!atual) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
    const { crea, formacao, email, rnp, registroUf, rt, ...resto } = parsed.data;
    const seraRt = rt ?? atual.tipo === "RESPONSAVEL_TECNICO";
    // Responsável técnico não fica sem o registro (é o que sai impresso no orçamento, no PMOC e na ART)
    // (o RT antigo sem registro continua podendo corrigir o nome sem mexer nele)
    const semRegistro = (crea !== undefined && !crea) || (rt === true && crea === undefined && !atual.crea?.trim());
    if (seraRt && semRegistro) return erroNoCampo("crea", MSG_RT_SEM_CREA);
    // O principal da empresa não sai da lista: antes, outro vira o principal
    if (rt === false && atual.tipo === "RESPONSAVEL_TECNICO") {
      const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { responsavelTecnicoId: true } });
      if (empresa?.responsavelTecnicoId === id) return NextResponse.json({ erro: MSG_RT_PRINCIPAL_SAIR }, { status: 409 });
    }
    const funcao = rt === undefined ? {} : gravarFuncao({ campo: atual.tipoEquipe === "CAMPO", rt }, atual.tipo);
    // O e-mail segue a MESMA regra da ficha: o login do app acompanha, e-mail de outro login é recusado, e quem tem
    // login do app não fica sem e-mail (lib/colaborador/login-vinculado). Confere antes de gravar.
    const trocaEmail = email !== undefined && (email || "") !== (atual.email ?? "")
      ? await trocaDeEmailDoColaborador(prisma, { empresaId, tecnicoId: id, emailAntigo: atual.email, emailNovo: email || "" })
      : null;
    const loginEmail = email && trocaEmail ? trocaEmail.login : null;
    if (loginEmail && await emailDeLoginEmUso(email!, loginEmail.id)) return erroNoCampo("email", MSG_EMAIL_LOGIN_EM_USO, 409);
    // SEG-02: a mesma trava da ficha (trocar o e-mail do login é dar o acesso)
    if (loginEmail) {
      const u = guard.session.user!;
      const recusa = await conferirTrocaEmailDoLogin(empresaId, { role: u.role, permissoes: u.permissoes as Permissoes }, loginEmail.id);
      if (recusa) return erroNoCampo("email", recusa, 403);
    }
    if (trocaEmail) {
      const u = guard.session.user!;
      const doPainel = await recusaEmailDoPainelNaFicha(empresaId, { role: u.role, permissoes: u.permissoes as Permissoes }, { emailAntigo: atual.email, emailNovo: email });
      if (doPainel) return erroNoCampo("email", doPainel, 403);
    }
    if (trocaEmail && !email && trocaEmail.login) return erroNoCampo("email", MSG_EMAIL_COM_LOGIN);
    const t = await prisma.tecnico.update({
      where: { id },
      data: {
        ...resto, ...funcao, ...(crea !== undefined && { crea: crea || null }), ...(formacao !== undefined && { formacao: formacao || null }),
        ...(email !== undefined && { email: email || null }), ...(rnp !== undefined && { rnp: rnp || null }),
        ...(registroUf !== undefined && { registroUf: registroUf || null }),
      },
      select: { id: true, nome: true, telefone: true, crea: true, formacao: true, email: true, rnp: true, registroUf: true, tipo: true, ativo: true },
    });
    if (loginEmail) {
      await prisma.usuario.update({ where: { id: loginEmail.id, role: PAPEL_LOGIN_DO_APP }, data: { email: email! } });
      await encerrarConvitesAbertos(loginEmail.id, "CANCELADO");
      await registrarTrilha({ empresaId, usuarioId: guard.session.user!.id, grupo: "ACESSO", acao: "Alterou o usuário", nome: t.nome, mudancas: [`E-mail de login: → ${email}`] });
    }
    return NextResponse.json(trocaEmail?.avisos.length ? { ...t, avisos: trocaEmail.avisos } : t);
  }

  const r = await reativarColaborador(id, { empresaId, usuarioId: guard.session.user!.id, usuarioNome: guard.session.user!.name ?? "usuário" });
  if (!r.ok) return NextResponse.json({ erro: r.codigo === "nao_encontrado" ? "Registro não encontrado. Atualize a página." : r.motivo }, { status: statusHttp(r) });
  return NextResponse.json({ ok: true });
}
