import type { Metadata } from "next";
import { estadoDoConvite } from "@/lib/acesso/convite-acesso";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { colaboradoresSemNotificacao } from "@/lib/push/sem-notificacoes-server";
import { textoSemNotificacoes } from "@/lib/push/regras-app";
import { Dica } from "@/components/ui/dica";
import { PageHeader } from "@/components/ui/page-header";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { ColaboradorForm } from "@/components/forms/colaborador-form";
import { documentosDoColaborador } from "@/lib/colaborador/documentos-server";
import { VALIDADE_PADRAO } from "@/lib/admissao/admissao";
import { admissaoDoColaborador, configDaEmpresa } from "@/lib/admissao/admissao-server";
import { documentosDoColaborador as documentosGeradosDoColaborador } from "@/lib/documentos/documentos-server";
import { podeVerDadosPagamento } from "@/lib/reembolso/pagamento";
import { DadosPagamento } from "@/components/colaborador/dados-pagamento";
import { AssinaturaColaborador } from "@/components/colaborador/assinatura-colaborador";
import { assinaturaAtualDoTecnico } from "@/lib/colaborador/assinatura-server";
import { modulosDesligados, temModulo } from "@/lib/modulos/servidor";
import { empresaTemModulo } from "@/lib/modulos/catalogo";

export const metadata: Metadata = { title: "Editar colaborador" };

export default async function EditarColaboradorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const empresaId = session!.user!.empresaId;
  // Ficha completa (CPF, RG, endereço, documentos): mesma permissão que a API exige (CA9)
  if (!pode(session!.user!.permissoes, "equipes", "gerenciar", session!.user!.role)) redirect("/sem-permissao");

  const colaborador = await prisma.tecnico.findFirst({
    where: { id, empresaId },
    include: { competencias: { select: { id: true } } },
  });
  if (!colaborador) notFound();

  const user = session!.user!;
  // Loja de Módulos: Custo de pessoal desligado = a aba Folha some (a API dela responde 403 com o módulo)
  const desligados = await modulosDesligados(empresaId);
  const podeFolha = pode(user.permissoes, "financeiro", "folha", user.role) && empresaTemModulo(desligados, "folha");
  // REEMBOLSO: os dados de pagamento (PIX/conta) são dado sensível — só Financeiro › Fluxo de caixa ou Custo de pessoal.
  // Cada porta só vale com o módulo dela ligado, como a API (com o Financeiro desligado, nenhuma: a seção não aparece)
  const podePagamento = podeVerDadosPagamento(user.permissoes, user.role, desligados);
  // Documentos da ficha: ver e anexar pede a mesma permissão da ficha completa (já conferida
  // acima); EXCLUIR pede a permissão alta, a mesma de inativar/apagar o colaborador.
  const podeExcluirDocumento = pode(user.permissoes, "equipes", "excluir", user.role);
  const documentos = await documentosDoColaborador(colaborador.id, empresaId);
  // Acesso ao app (criar/ligar login de técnico) é gestão de usuários → exige Configurações › gerenciar.
  const podeAcesso = pode(user.permissoes, "configuracoes", "gerenciar", user.role);
  const loginEmail = (colaborador.email ?? "").trim();
  const loginUsuario = podeAcesso && loginEmail
    ? await prisma.usuario.findFirst({ where: { empresaId, email: { equals: loginEmail, mode: "insensitive" } }, select: { id: true, ativo: true, role: true, ultimoAcesso: true } })
    : null;
  // A situação do convite (sem acesso, convite enviado — quando, por quem, expira em —, ativo, bloqueado)
  const acessoInicial = podeAcesso ? {
    email: colaborador.email ?? null, temLogin: !!loginUsuario, acessoAtivo: !!loginUsuario?.ativo, role: loginUsuario?.role ?? null,
    empresaNome: user.empresaNome ?? null,
    ...(await estadoDoConvite(loginUsuario)),
  } : undefined;

  // Admissão digital: dado sensível de pessoa, permissão própria ("Admissão digital › gerenciar")
  // Loja de Módulos: com a Admissão digital DESLIGADA a aba some (não se convida ninguém), mas o
  // contrato que já foi assinado continua na seção Documentos — é histórico da pessoa.
  const podeAdmissaoPerm = pode(user.permissoes, "admissao", "gerenciar", user.role);
  const podeAdmissao = podeAdmissaoPerm && await temModulo(empresaId, "admissao");
  const [admissao, cfgAdmissao, cargos, contratoLinha] = podeAdmissaoPerm
    ? await Promise.all([
        podeAdmissao ? admissaoDoColaborador(empresaId, colaborador.id) : null,
        podeAdmissao ? configDaEmpresa(empresaId) : null,
        podeAdmissao ? prisma.cargo.findMany({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }) : [],
        // O contrato assinado aparece na MESMA seção Documentos. Só para quem tem a permissão da
        // admissão: é lá que esse papel nasce.
        prisma.admissao.findFirst({
          where: { empresaId, colaboradorId: colaborador.id, assinaturaEm: { not: null } },
          orderBy: { assinaturaEm: "desc" },
          select: { assinaturaEm: true, assinaturaNome: true, contratoTexto: true },
        }),
      ])
    : [null, null, [], null];
  // Documentos gerados por modelo: quem pode gerar vê o botão e o histórico; o disciplinar é
  // filtrado no servidor, não na tela.
  // Loja de Módulos: com Documentos do colaborador DESLIGADO some o "Gerar documento" e as ações
  // sobre o que foi gerado (assinar, cancelar: a API delas é do módulo). O que já foi assinado
  // continua na lista como qualquer anexo da ficha; o que aguardava assinatura volta ao religar.
  const podeGerarDocumento = pode(user.permissoes, "documentos", "criar", user.role) && await temModulo(empresaId, "documentos");
  const podeDisciplinar = pode(user.permissoes, "documentos", "disciplinar", user.role);
  const [modelosDoc, emitidos] = podeGerarDocumento
    ? await Promise.all([
        prisma.documentoModelo.findMany({
          where: { empresaId, ativo: true },
          orderBy: { nome: "asc" },
          select: { id: true, nome: true, tipo: true, texto: true, temItens: true, exigeAssinatura: true, validadeDias: true },
        }),
        documentosGeradosDoColaborador(colaborador.id, empresaId, podeDisciplinar),
      ])
    : [[], []];

  // Aviso obrigatório (Equipes › App do colaborador) e o celular dele não recebe: a ficha avisa (a gestão conversa)
  const semNotificacao = colaborador.ativo ? (await colaboradoresSemNotificacao(empresaId)).find((x) => x.tecnicoId === colaborador.id) ?? null : null;

  const contratoAssinado = contratoLinha?.contratoTexto && contratoLinha.assinaturaEm
    ? { texto: contratoLinha.contratoTexto, assinadoEm: contratoLinha.assinaturaEm.toISOString(), assinadoPor: contratoLinha.assinaturaNome }
    : null;

  // Serializa para o client (Decimal/Date → tipos simples). O salário NÃO vai para o navegador:
  // quem tem a permissão de folha vê/edita na aba "Dados financeiros / Folha" (API própria).
  // R1: a assinatura também não vai no formulário (tem seção e rota próprias, abaixo)
  const { salario: _salario, assinaturaUrl: _assUrl, assinaturaChave: _assChave, assinaturaEm: _assEm, ...semSalario } = colaborador;
  const assinatura = await assinaturaAtualDoTecnico(empresaId, colaborador.id);
  const initialData = {
    ...semSalario,
    dataNascimento: colaborador.dataNascimento ? colaborador.dataNascimento.toISOString() : null,
    dataAdmissao: colaborador.dataAdmissao ? colaborador.dataAdmissao.toISOString() : null,
  };

  return (
    <div className="max-w-4xl mx-auto">
      <PageHeader
        title="Editar colaborador" description={colaborador.nome} backHref="/colaboradores"
        actions={<InativarRegistro url={`/api/tecnicos/${colaborador.id}`} modulo="equipes" acaoReativar="gerenciar" variante="botao" ativo={colaborador.ativo} nome={colaborador.nome} entidade="colaborador" />}
      />
      {!colaborador.ativo && (
        <div data-aviso-inativo className="mb-4 bg-surface-page border border-surface-border text-ink rounded-card px-4 py-3 text-sm">
          Este colaborador está <strong>inativo</strong>: não aparece nas listas nem nos seletores de técnico. Use “Reativar” para voltar a usá-lo.
        </div>
      )}
      {semNotificacao && (
        <div data-aviso-sem-notificacao role="status" className="mb-4 bg-atencao-claro border border-atencao/30 text-atencao-texto rounded-card px-4 py-3 text-sm">
          <strong>{textoSemNotificacoes(semNotificacao.dias)}.</strong> A empresa exige e o celular dele não recebe.{" "}
          <Dica rotulo="Sem notificações" texto="Nunca ativou, negou a permissão no celular ou a inscrição caiu. O app mostra a ele como ativar. A regra fica em Equipes › App do colaborador." />
        </div>
      )}
      <ProtegerSaida><ColaboradorForm
        key={`${colaborador.ativo}-${colaborador.statusColaborador}`} initialData={initialData}
        somenteLeitura={!pode(user.permissoes, "equipes", "gerenciar", user.role)}
        podeFolha={podeFolha}
        podeAcesso={podeAcesso}
        acessoInicial={acessoInicial}
        podeAdmissao={podeAdmissao}
        admissao={admissao}
        cargosAdmissao={cargos.map((c) => ({ value: c.id, label: c.nome }))}
        validadeAdmissao={cfgAdmissao?.validadeDias ?? VALIDADE_PADRAO}
        documentosIniciais={documentos}
        podeGerarDocumento={podeGerarDocumento}
        podeDisciplinar={podeDisciplinar}
        modelosDocumento={modelosDoc}
        emitidosIniciais={emitidos}
        podeExcluirDocumento={podeExcluirDocumento}
        contratoAssinado={contratoAssinado}
      /></ProtegerSaida>
      <AssinaturaColaborador colaboradorId={colaborador.id} inicial={assinatura?.url ?? null} inicialEm={assinatura?.em?.toISOString() ?? null} podeEditar={pode(user.permissoes, "equipes", "gerenciar", user.role)} />
      {podePagamento && <DadosPagamento colaboradorId={colaborador.id} />}
    </div>
  );
}
