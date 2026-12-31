import type { Metadata } from "next";
import { emailConfigAtiva } from "@/lib/email";
import { estadoDoConvite } from "@/lib/acesso/convite-acesso";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { notFound, redirect } from "next/navigation";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode, veDadosPessoais } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { colaboradoresSemNotificacao } from "@/lib/push/sem-notificacoes-server";
import { textoSemNotificacoes } from "@/lib/push/regras-app";
import { Dica } from "@/components/ui/dica";
import { PainelSobreLista } from "@/components/listagem/painel-sobre-lista";
import { CabecalhoColaborador } from "@/components/colaborador/cabecalho-colaborador";
import { ColaboradorForm } from "@/components/forms/colaborador-form";
import { documentosDoColaborador } from "@/lib/colaborador/documentos-server";
import { SELECT_FICHA_COLABORADOR } from "@/lib/colaborador/ficha";
import { VALIDADE_PADRAO } from "@/lib/admissao/admissao";
import { admissaoDoColaborador, configDaEmpresa } from "@/lib/admissao/admissao-server";
import { documentosDoColaborador as documentosGeradosDoColaborador } from "@/lib/documentos/documentos-server";
import { podeVerDadosPagamento } from "@/lib/reembolso/pagamento";
import { DadosPagamento } from "@/components/colaborador/dados-pagamento";
import { AssinaturaColaborador } from "@/components/colaborador/assinatura-colaborador";
import { assinaturaAtualDoTecnico } from "@/lib/colaborador/assinatura-server";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { empresaTemModulo } from "@/lib/modulos/catalogo";

export const metadata: Metadata = { title: "Editar colaborador" };

export default async function EditarColaboradorPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<{ aba?: string; secao?: string }> }) {
  const { id } = await params;
  // ?secao=pagamento: o aviso de troca de PIX e a conta do reembolso abrem direto nos dados de pagamento
  const sp = await searchParams;
  const abaInicial = sp?.secao === "pagamento" ? "pagamento" : sp?.aba;
  const session = await exigirSessao();
  const empresaId = session.user.empresaId;
  // Ficha completa (CPF, RG, endereço, documentos): mesma permissão que a API exige (CA9)
  if (!pode(session.user.permissoes, "equipes", "gerenciar", session.user.role)) redirect("/sem-permissao");

  const user = session.user;
  // Os campos do formulário e nada mais: banco, PIX, admissão, salário, assinatura e GPS têm tela e permissão
  // próprias e não vão para o navegador por aqui (lib/colaborador/ficha)
  const [colaborador, desligados] = await Promise.all([
    prisma.tecnico.findFirst({ where: { id, empresaId }, select: SELECT_FICHA_COLABORADOR }),
    modulosDesligados(empresaId),
  ]);
  if (!colaborador) notFound();
  // Decisão de 22/12: o perfil com "Ocultar CPF, RG e documentos" gerencia a ficha sem receber esses dados
  const verDadosPessoais = veDadosPessoais(user.permissoes, user.role);

  // Loja de Módulos: Custo de pessoal desligado = a aba Folha some (a API dela responde 403 com o módulo)
  const podeFolha = pode(user.permissoes, "financeiro", "folha", user.role) && empresaTemModulo(desligados, "folha");
  // REEMBOLSO: os dados de pagamento (PIX/conta) são dado sensível — só Financeiro › Fluxo de caixa ou Custo de pessoal.
  // Cada porta só vale com o módulo dela ligado, como a API (com o Financeiro desligado, nenhuma: a seção não aparece)
  const podePagamento = podeVerDadosPagamento(user.permissoes, user.role, desligados);
  // Documentos da ficha: ver e anexar pede a mesma permissão da ficha completa (já conferida
  // acima); EXCLUIR pede a permissão alta, a mesma de inativar/apagar o colaborador.
  const podeExcluirDocumento = pode(user.permissoes, "equipes", "excluir", user.role);
  // Acesso ao app (criar/ligar login de técnico) é gestão de usuários → exige Configurações › gerenciar.
  const podeAcesso = pode(user.permissoes, "configuracoes", "gerenciar", user.role);
  const loginEmail = (colaborador.email ?? "").trim();
  // Admissão digital: dado sensível de pessoa, permissão própria ("Admissão digital › gerenciar")
  // Loja de Módulos: com a Admissão digital DESLIGADA a aba some (não se convida ninguém), mas o
  // contrato que já foi assinado continua na seção Documentos — é histórico da pessoa.
  const podeAdmissaoPerm = pode(user.permissoes, "admissao", "gerenciar", user.role);
  const podeAdmissao = podeAdmissaoPerm && empresaTemModulo(desligados, "admissao");
  // Documentos gerados por modelo: quem pode gerar vê o botão e o histórico; o disciplinar é
  // filtrado no servidor, não na tela.
  // Loja de Módulos: com Documentos do colaborador DESLIGADO some o "Gerar documento" e as ações
  // sobre o que foi gerado (assinar, cancelar: a API delas é do módulo). O que já foi assinado
  // continua na lista como qualquer anexo da ficha; o que aguardava assinatura volta ao religar.
  const podeGerarDocumento = verDadosPessoais && pode(user.permissoes, "documentos", "criar", user.role) && empresaTemModulo(desligados, "documentos");
  const podeDisciplinar = pode(user.permissoes, "documentos", "disciplinar", user.role);

  // Tudo o que depende só do colaborador, de uma vez
  const [documentos, loginUsuario, admissaoDados, docsGerados, semNotificacao, assinatura] = await Promise.all([
    verDadosPessoais ? documentosDoColaborador(colaborador.id, empresaId, { disciplinar: podeDisciplinar, folha: podeFolha }) : [],
    podeAcesso && loginEmail
      ? prisma.usuario.findFirst({ where: { empresaId, email: { equals: loginEmail, mode: "insensitive" } }, select: { id: true, ativo: true, role: true, ultimoAcesso: true } })
      : null,
    podeAdmissaoPerm
      ? Promise.all([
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
      : Promise.resolve([null, null, [], null] as const),
    podeGerarDocumento
      ? Promise.all([
          prisma.documentoModelo.findMany({
            where: { empresaId, ativo: true },
            orderBy: { nome: "asc" },
            select: { id: true, nome: true, tipo: true, texto: true, temItens: true, exigeAssinatura: true, validadeDias: true },
          }),
          documentosGeradosDoColaborador(colaborador.id, empresaId, podeDisciplinar),
        ])
      : Promise.resolve([[], []] as [never[], never[]]),
    // Aviso obrigatório (Equipes › App do colaborador) e o celular dele não recebe: a ficha avisa (a gestão conversa)
    colaborador.ativo ? colaboradoresSemNotificacao(empresaId, new Date(), colaborador.id).then((l) => l[0] ?? null) : null,
    assinaturaAtualDoTecnico(empresaId, colaborador.id),
  ]);
  const [admissao, cfgAdmissao, cargos, contratoLinha] = admissaoDados;
  const [modelosDoc, emitidos] = docsGerados;

  // A situação do convite (sem acesso, convite enviado — quando, por quem, expira em —, ativo, bloqueado)
  const acessoInicial = podeAcesso ? {
    email: colaborador.email ?? null, temLogin: !!loginUsuario, acessoAtivo: !!loginUsuario?.ativo, role: loginUsuario?.role ?? null,
    empresaNome: user.empresaNome ?? null,
    // Empresa sem e-mail configurado: o convite sai pelo WhatsApp ou pelo link
    emailSai: await emailConfigAtiva(empresaId),
    ...(await estadoDoConvite(loginUsuario)),
  } : undefined;

  const contratoAssinado = contratoLinha?.contratoTexto && contratoLinha.assinaturaEm
    ? { texto: contratoLinha.contratoTexto, assinadoEm: contratoLinha.assinaturaEm.toISOString(), assinadoPor: contratoLinha.assinaturaNome }
    : null;

  // Serializa para o client (Date → texto)
  const initialData = {
    ...colaborador,
    ...(!verDadosPessoais && { cpf: "", rg: null }),
    dataNascimento: colaborador.dataNascimento ? colaborador.dataNascimento.toISOString() : null,
    dataAdmissao: colaborador.dataAdmissao ? colaborador.dataAdmissao.toISOString() : null,
    dataDemissao: colaborador.dataDemissao ? colaborador.dataDemissao.toISOString() : null,
  };

  // Como no Field: o colaborador abre num painel por cima da lista (rota interceptada @camada/(.)[id]/editar);
  // por um link direto, o mesmo painel, com a lista por baixo (@camada/[id]/editar)
  return (
    <PainelSobreLista titulo={colaborador.nome} rotaLista="/colaboradores">
    <div >
      <CabecalhoColaborador id={colaborador.id} nome={colaborador.nome} ativo={colaborador.ativo}
        dataDemissao={initialData.dataDemissao} motivoDemissao={colaborador.motivoDemissao ?? null} />
      {semNotificacao && (
        <div data-aviso-sem-notificacao role="status" className="mb-4 bg-atencao-claro border border-atencao/30 text-atencao-texto rounded-card px-4 py-3 text-sm">
          <strong>{textoSemNotificacoes(semNotificacao.dias)}.</strong> A empresa exige e o celular dele não recebe.{" "}
          <Dica rotulo="Sem notificações" texto="O colaborador não ativou, negou a permissão no celular ou a inscrição caiu; o app mostra como ativar. A regra fica em Configurações › Equipe de campo › App do colaborador." />
        </div>
      )}
      <ProtegerSaida><ColaboradorForm
        key={`${colaborador.ativo}-${colaborador.statusColaborador}`} initialData={initialData}
        podeFolha={podeFolha} verDadosPessoais={verDadosPessoais}
        podeAcesso={podeAcesso}
        abaInicial={abaInicial}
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
        assinatura={<AssinaturaColaborador colaboradorId={colaborador.id} inicial={assinatura?.url ?? null} inicialEm={assinatura?.em?.toISOString() ?? null} podeEditar />}
        pagamento={podePagamento ? <DadosPagamento colaboradorId={colaborador.id} /> : undefined}
      /></ProtegerSaida>
    </div>
    </PainelSobreLista>
  );
}
