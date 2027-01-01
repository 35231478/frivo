import { grafiasDoCpf } from "@/lib/documento";
import { idsManter } from "@/lib/cadastros/manter";
import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { avisoOutrosColaboradores, outrosColaboradoresComEmail } from "@/lib/colaborador/login-vinculado";
import { validarFoto } from "@/lib/anexos-server";
import { respostaRefEmpresa, validarRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { tecnicoSchema } from "@/lib/validations";
import { Prisma, TipoTecnico } from "@prisma/client";
import { daLista } from "@/lib/listagem/valor-do-endereco";
import { jornadaDoCorpo } from "@/lib/colaborador/jornada";
import { MSG_RT_SEM_CREA, erroDoCadastro, funcaoDoCorpo } from "@/lib/colaborador/funcao";
import { exigirAlgumaPermissao, exigirPermissao } from "@/lib/permissoes-server";
import { semCamposForaDaFicha } from "@/lib/colaborador/ficha";
import { veDadosPessoais, type Acao, type Permissoes } from "@/lib/permissoes";
import { conferirPerfilNaFicha, gravarPerfilNoLogin, recusaEmailDoPainelNaFicha } from "@/lib/colaborador/perfil-do-login";
import { comFotoPorEndereco } from "@/lib/colaborador/foto-server";
import { ordenarRts } from "@/lib/rt/registro";
import { empresaComecouAgora } from "@/lib/implantacao/primeiros-passos-servidor";
import { conferirVaga } from "@/lib/assinatura/plano-da-empresa";

/**
 * Quem pode LISTAR os colaboradores (nome, telefone, CREA): as telas que têm um seletor de colaborador.
 * Cada par é um chamador conferido — Equipes (cadastro de equipe), Ordens (seletor de execução da OS,
 * Gerar OS do orçamento), Calendário (agenda), PMOC e Contratos (responsável técnico, técnico da
 * recorrência), Veículos (responsável) e Financeiro (conta a pagar de um colaborador). Sem nenhuma
 * delas, a lista não sai (antes bastava estar logado).
 */
const PERMISSOES_LISTAR_COLABORADORES: [string, Acao][] = [
  ["equipes", "visualizar"], ["ordens", "visualizar"], ["calendario", "visualizar"], ["pmoc", "visualizar"],
  ["contratos", "visualizar"], ["veiculos", "visualizar"], ["financeiro", "visualizar"], ["orcamentos", "visualizar"],
];

export async function GET(req: NextRequest) {
  const guard = await exigirAlgumaPermissao(PERMISSOES_LISTAR_COLABORADORES);
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { searchParams } = new URL(req.url);
  const tipo = daLista(searchParams.get("tipo"), TipoTecnico);
  const tipoOsId = searchParams.get("tipoOsId");

  // manter=: a pessoa que o registro em edição já usa vem junto, mesmo inativa
  const manter = idsManter(searchParams);
  const filtro = {
    ativo: true,
    ...(tipo && { tipo: tipo as any }),
    ...(tipoOsId && { competencias: { some: { id: tipoOsId } } }),
  };
  const tecnicos = await prisma.tecnico.findMany({
    where: { empresaId, ...(manter.length ? { OR: [filtro, { id: { in: manter } }] } : filtro) },
    orderBy: { nome: "asc" },
    select: {
      id: true, nome: true, telefone: true, especialidades: true, tipo: true, crea: true, formacao: true, atualizadoEm: true, ativo: true,
      competencias: { select: { id: true } },
      veiculoId: true,
    },
  });

  // Os responsáveis técnicos vêm com o principal da empresa marcado (o padrão dos documentos novos) e na frente
  if (tipo === "RESPONSAVEL_TECNICO") {
    const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { responsavelTecnicoId: true } });
    const comPrincipal = ordenarRts(tecnicos.map((t) => ({ ...t, principal: t.id === empresa?.responsavelTecnicoId })));
    return NextResponse.json(await comFotoPorEndereco(comPrincipal));
  }

  // A foto vai como endereço, não o base64 de cada um (lib/colaborador/foto-server)
  return NextResponse.json(await comFotoPorEndereco(tecnicos));
}

export async function POST(req: NextRequest) {
  // Cadastrar colaborador (inclusive pelo cadastro rápido) exige "Equipes / Colaboradores › gerenciar"
  const guard = await exigirPermissao("equipes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;

  const empresaId = session.user!.empresaId;
  const body = await req.json();
  const parsed = tecnicoSchema.safeParse(body);

  if (!parsed.success) {
    return erroDeValidacao(parsed.error, erroDoCadastro(parsed.error));
  }

  const existente = await prisma.tecnico.findFirst({
    where: { empresaId, cpf: { in: grafiasDoCpf(parsed.data.cpf) } },
  });
  if (existente) return erroNoCampo("cpf", "CPF já cadastrado", 409);

  const { competenciaIds: idsDoCorpo, dataNascimento, dataAdmissao, cargoId, perfilAcessoId, email, veiculoId, jornadaFaixas, jornadaEntrada, jornadaSaida, jornadaDias, jornadaEscala, tipo: tipoCorpo, tipoEquipe: equipeCorpo, ...rest } = parsed.data;
  // tipo × tipoEquipe sempre coerentes no banco (sem equipe no corpo, ela sai do tipo); RT não fica sem CREA
  const funcao = funcaoDoCorpo(tipoCorpo, equipeCorpo);
  if (funcao.tipo === "RESPONSAVEL_TECNICO" && !rest.crea?.trim()) return erroNoCampo("crea", MSG_RT_SEM_CREA);
  // Assinatura do Frivo: o técnico de campo novo precisa de vaga no plano (quem já está cadastrado não muda)
  if (funcao.tipoEquipe === "CAMPO") {
    const semVaga = await conferirVaga(empresaId, "tecnicos");
    if (semVaga) return NextResponse.json({ erro: semVaga, limitePlano: "tecnicos" }, { status: 409 });
  }
  // Empresa nova: o cadastro curto (sem a aba Habilidades) já nasce com todos os tipos de OS. Sem isto, o técnico
  // recém-cadastrado não aparecia em OS nenhuma. Vale também para o feito dentro da OS, que manda só o tipo dela
  const competenciaIds = (body.competenciaIds === undefined || body.cadastroCurto === true) && funcao.tipoEquipe === "CAMPO" && (await empresaComecouAgora(empresaId))
    ? (await prisma.tipoOs.findMany({ where: { empresaId, ativo: true }, select: { id: true } })).map((t) => t.id)
    : idsDoCorpo;
  // Leva J: a jornada em faixas (ou, de um cliente antigo, os campos antigos)
  const jornada = jornadaDoCorpo({ jornadaFaixas, jornadaEntrada, jornadaSaida, jornadaDias, jornadaEscala });
  // Veículo padrão (opcional) precisa ser da mesma empresa
  if (veiculoId && !(await prisma.veiculo.findFirst({ where: { id: veiculoId, empresaId }, select: { id: true } })))
    return erroNoCampo("veiculoId", "Veículo inválido. Escolha outro.");
  // Cargo, perfil de acesso e competências (tipos de OS) precisam ser da mesma empresa
  try {
    await Promise.all([
      validarRefEmpresa("cargo", cargoId, empresaId, "Cargo", { novoAtivo: true }),
      validarRefEmpresa("perfilAcesso", perfilAcessoId, empresaId, "Perfil de acesso", { novoAtivo: true }),
      validarRefsEmpresa("tipoOs", competenciaIds, empresaId, "Competência"),
    ]);
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  // EQ-01: escolher o perfil de acesso é coisa de quem gerencia Configurações; com um login do app já no e-mail,
  // o perfil vale para ele (lib/colaborador/perfil-do-login)
  const perfil = await conferirPerfilNaFicha({
    ator: { id: session.user!.id, role: session.user!.role, permissoes: session.user!.permissoes as Permissoes },
    empresaId, tecnicoId: null, email, perfilAtual: null, perfilNovo: perfilAcessoId || null,
  });
  if (!perfil.ok) return erroNoCampo("perfilAcessoId", perfil.erro, perfil.status);
  // Varredura 22/12: a mesma trava da edição (o e-mail de um login do painel liga a ficha a ele)
  const doPainel = await recusaEmailDoPainelNaFicha(empresaId, { role: session.user!.role, permissoes: session.user!.permissoes as Permissoes }, { emailNovo: email });
  if (doPainel) return erroNoCampo("email", doPainel, 403);

  // Avatar: tipo decidido pelos BYTES; grava o data URL normalizado
  if (rest.avatar) {
    const r = validarFoto(rest.avatar);
    if (!r.ok) return NextResponse.json({ erro: `Foto do colaborador: ${r.erro}` }, { status: 400 });
    rest.avatar = r.arquivo.conteudo;
  }
  const tecnico = await prisma.tecnico.create({
    data: {
      ...rest, ...funcao,
      ...jornada, jornadaFaixas: jornada.jornadaFaixas ?? Prisma.DbNull,
      empresaId,
      email: email || null,
      cargoId: cargoId || null,
      perfilAcessoId: perfilAcessoId || null,
      veiculoId: veiculoId || null,
      dataNascimento: dataNascimento ? new Date(dataNascimento) : null,
      dataAdmissao: dataAdmissao ? new Date(dataAdmissao) : null,
      competencias: { connect: competenciaIds.map((id) => ({ id })) },
      // Documentos: só depois de o colaborador existir, pela rota própria — é lá que fica o
      // registro de quem anexou.
    },
  });

  await gravarPerfilNoLogin(empresaId, perfil.login, session.user!.id);

  // Salário, pagamento e dados da admissão têm tela e permissão próprias: não voltam na resposta do cadastro geral
  const resto = semCamposForaDaFicha(tecnico);
  const { cpf: _cpf, rg: _rg, ...semDocumentos } = resto;
  const resposta = veDadosPessoais(session.user!.permissoes as Permissoes, session.user!.role) ? resto : semDocumentos;
  // E-mail repetido entre colaboradores: grava, mas avisa (o vínculo com o login do app fica ambíguo)
  const outros = await outrosColaboradoresComEmail(prisma, empresaId, email, tecnico.id);
  const avisos = [...(outros.length ? [avisoOutrosColaboradores(outros.map((o) => o.nome))] : []), ...perfil.avisos];
  return NextResponse.json({ ...resposta, ...(avisos.length && { avisos }) }, { status: 201 });
}
