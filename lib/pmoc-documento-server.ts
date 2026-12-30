/**
 * PMOC — Etapa 3 (servidor): lê do cadastro o que o documento precisa e gera o PDF; a configuração
 * da empresa; e o histórico do plano. As regras estão em lib/pmoc-documento (o que o documento diz)
 * e lib/pmoc-documento-pdf (como ele é desenhado).
 */
import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { SELECT_RESPONSAVEL_LOCAL } from "@/lib/localizacoes/responsavel";
import { corpoDoArquivo } from "@/lib/pdf/fluxo";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { contatosDoAssunto, contatosDoAssuntoEmLote, type ContatosDoAssunto } from "@/lib/cliente/contato-marcado";
import type { AlvoDoAviso } from "@/lib/portal/avisos-local";
import { comFormularios, vinculosDosTipos } from "@/lib/formularios/modelo-novo";
import { cobertoPeloPlano, dataISO } from "@/lib/pmoc";
import { carregarCronograma } from "@/lib/pmoc-cronograma-server";
import { descricaoEquipamento, enderecoDoc, linkRelatorioCliente, montarDocumento, type AtividadesDoTipo, type DadosDocumento } from "@/lib/pmoc-documento";
import { externaDoCadastro, textoExterna } from "@/lib/equipamento-externa";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { SELECT_EMPRESA_TIMBRE } from "@/lib/pdf/timbre";
import { gerarPdfDocumento, type ArquivoArt, type DocumentoPdf } from "@/lib/pmoc-documento-pdf";
import { CONFIG_PMOC_PADRAO, type ConfigPmoc } from "@/lib/pmoc-avisos";
import { chaveDiaBR } from "@/lib/fuso";
import { lerReferencia } from "@/lib/pmoc-renovacao";
import { ACAO_TROCA_RT, lerTrocas, rtDoDia, semMarcaDaTroca } from "@/lib/pmoc-troca-rt";
import { decodificarDataUrl } from "@/lib/anexos-server";
import { lerBytes } from "@/lib/arquivos/servidor";
import { arquivoDaArtDoPlano } from "@/lib/arts/art-server";
import { laudoAtual, parametrosDoBanco } from "@/lib/pmoc-laudos";
import { diasAvisoLaudo } from "@/lib/pmoc-laudos-server";
import { assinaturasDosPlanos } from "@/lib/pmoc-assinatura-server";
import { cpfMascarado } from "@/lib/pmoc-assinatura";
import { enderecoEmLinha } from "@/lib/orcamentos/proposta";
import { recortarPorLocal } from "@/lib/pmoc-local";
import { pdfPeloConteudo, versaoDoConteudo } from "@/lib/pdf-pelo-conteudo";
import { atendimentosDasOs, conteudoDosMeses, mudouDepoisDaAprovacao, type LocaisDaComparacao } from "@/lib/pmoc-aprovacao-server";

type Db = Prisma.TransactionClient | typeof prisma;

/* ───────── configuração da empresa ───────── */

export async function configPmoc(empresaId: string, db: Db = prisma): Promise<ConfigPmoc> {
  const c = await db.pmocConfiguracao.findUnique({ where: { empresaId }, select: { diasAviso: true, textoPadrao: true } });
  return c ? { diasAviso: c.diasAviso, textoPadrao: c.textoPadrao } : CONFIG_PMOC_PADRAO;
}

/* ───────── histórico ───────── */

/** A trilha do plano (A34: a ocorrência fora do PMOC não tem plano, e não grava aqui) */
export async function registrarHistorico(db: Db, h: { pmocId: string | null; usuarioId?: string | null; acao: string; detalhes?: string | null }) {
  if (!h.pmocId) return null;
  return db.pmocHistorico.create({ data: { pmocId: h.pmocId, usuarioId: h.usuarioId ?? null, acao: h.acao, detalhes: h.detalhes ?? null } });
}

export interface LinhaHistorico {
  id: string; acao: string; detalhes: string | null; criadoEm: string; usuario: string | null;
  /** O outro plano a que a linha se refere (renovação): só vem se ele existe nesta empresa */
  plano: { id: string; nome: string } | null;
}
export async function historicoDoPlano(pmocId: string, empresaId: string): Promise<LinhaHistorico[] | null> {
  const p = await prisma.pmoc.findFirst({
    where: { id: pmocId, empresaId },
    select: { historico: { orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { id: true, acao: true, detalhes: true, criadoEm: true, usuario: { select: { nome: true } } } } },
  });
  if (!p) return null;
  // A linha que aponta para outro plano guarda o id dele nos detalhes: sai do texto e vira o link
  const linhas = p.historico.map((h) => ({ h, ref: lerReferencia(h.detalhes) }));
  const ids = [...new Set(linhas.map((l) => l.ref.pmocId).filter((id): id is string => !!id))];
  const planos = ids.length ? await prisma.pmoc.findMany({ where: { id: { in: ids }, empresaId }, select: { id: true, nome: true } }) : [];
  const porId = new Map(planos.map((x) => [x.id, x]));
  return linhas.map(({ h, ref }) => ({
    id: h.id, acao: h.acao, detalhes: h.acao === ACAO_TROCA_RT ? semMarcaDaTroca(ref.texto) : ref.texto, criadoEm: h.criadoEm.toISOString(), usuario: h.usuario?.nome ?? null,
    plano: (ref.pmocId && porId.get(ref.pmocId)) || null,
  }));
}

/* ───────── link público ───────── */

/** O token do link público do plano; nasce na primeira vez que alguém envia o documento */
export async function tokenDoPlano(pmocId: string): Promise<string> {
  const atual = await prisma.pmoc.findUnique({ where: { id: pmocId }, select: { tokenPublico: true } });
  if (atual?.tokenPublico) return atual.tokenPublico;
  const novo = randomBytes(24).toString("base64url");
  // Dois envios ao mesmo tempo: só grava se ainda estiver vazio, e devolve o que ficou
  await prisma.pmoc.updateMany({ where: { id: pmocId, tokenPublico: null }, data: { tokenPublico: novo } });
  return (await prisma.pmoc.findUnique({ where: { id: pmocId }, select: { tokenPublico: true } }))!.tokenPublico!;
}

/* ───────── para quem vai ───────── */

export interface DestinoDoCliente { contato: string | null; whatsapp: string | null; email: string | null; emails: string[] }
const limpo = (v: string | null | undefined) => (v ?? "").trim() || null;
const destinoDosContatos = ({ emails, whatsapp, principal }: ContatosDoAssunto, cliente: { email: string | null; celular: string | null; telefone: string | null } | null | undefined): DestinoDoCliente => {
  const reserva = principal?.email ?? limpo(cliente?.email);
  const para = emails.length ? emails : reserva ? [reserva] : [];
  return {
    contato: whatsapp ? whatsapp.nome : principal?.nome ?? null,
    whatsapp: whatsapp?.numero ?? principal?.whatsapp ?? principal?.telefone ?? limpo(cliente?.celular) ?? limpo(cliente?.telefone),
    email: para.join(", ") || null, emails: para,
  };
};
/**
 * Os contatos marcados em Ordens de Serviço e Agendamentos (a seção do PMOC na aba Comunicação); sem nenhum, o contato
 * principal; sem ele (ou sem o dado nele), o que está no cadastro do cliente. `alvo`: de que local é o documento.
 */
export async function destinoDoCliente(clienteId: string, empresaId: string, alvo: AlvoDoAviso = "CLIENTE"): Promise<DestinoDoCliente> {
  const [contatos, cliente] = await Promise.all([
    contatosDoAssunto(clienteId, "ORDENS", alvo),
    prisma.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { email: true, celular: true, telefone: true } }),
  ]);
  return destinoDosContatos(contatos, cliente);
}

/** O destino de cada plano da lista de PMOC, pela mesma regra do plano aberto (alvoDoPlano e destinoDoCliente): uma leitura para a página toda */
export async function destinosDosPlanos(planos: { id: string; clienteId: string; unidadeId: string; equipamentos: { equipamento: { unidadeId: string } }[] }[], empresaId: string): Promise<Map<string, DestinoDoCliente>> {
  const ids = [...new Set(planos.map((p) => p.clienteId))];
  if (!ids.length) return new Map();
  const clientes = await prisma.cliente.findMany({ where: { id: { in: ids }, empresaId }, select: { id: true, email: true, celular: true, telefone: true } });
  const contatos = await contatosDoAssuntoEmLote(clientes.map((c) => c.id), "ORDENS");
  return new Map(planos.map((p) => {
    const alvo: AlvoDoAviso = p.equipamentos.some((v) => v.equipamento.unidadeId !== p.unidadeId) ? "CLIENTE" : { unidadeId: p.unidadeId };
    return [p.id, destinoDosContatos(contatos(p.clienteId, alvo), clientes.find((c) => c.id === p.clienteId))];
  }));
}

/** O responsável pelo local (cadastro do local), com o WhatsApp e o e-mail dele. null = sem responsável ativo */
export async function destinoDoLocal(unidadeId: string, clienteId: string, empresaId: string): Promise<(DestinoDoCliente & { local: string }) | null> {
  const u = await prisma.unidade.findFirst({ where: { id: unidadeId, clienteId, empresaId }, select: { nome: true, contatoResponsavel: { select: { nome: true, whatsapp: true, telefone: true, email: true, ativo: true } } } });
  if (!u) return null;
  const c = u.contatoResponsavel?.ativo ? u.contatoResponsavel : null, email = limpo(c?.email);
  return { local: u.nome, contato: limpo(c?.nome), whatsapp: limpo(c?.whatsapp) ?? limpo(c?.telefone), email, emails: email ? [email] : [] };
}

/** De que local é o plano, para escolher quem recebe: o do plano; com equipamento de outro local, é do cliente inteiro */
export async function alvoDoPlano(pmoc: { id: string; unidadeId: string }): Promise<AlvoDoAviso> {
  // sem-empresa: o plano vem de quem chama, lido com a empresa
  const deOutro = await prisma.pmocEquipamento.count({ where: { pmocId: pmoc.id, equipamento: { unidadeId: { not: pmoc.unidadeId } } } });
  return deOutro ? "CLIENTE" : { unidadeId: pmoc.unidadeId };
}

/* ───────── documento ───────── */

export type ReferenciaDoPlano = { id: string; empresaId: string } | { tokenPublico: string };

const SELECT_LOCAL = { nome: true, telefone: true, logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true, contatoResponsavel: SELECT_RESPONSAVEL_LOCAL } satisfies Prisma.UnidadeSelect;
const SELECT_EQUIPAMENTO = {
  id: true, ativo: true, patrimonio: true, nome: true, marca: true, modelo: true, tipo: true, tipoEquipamentoId: true, capacidade: true,
  setor: true, localizacao: true, unidadeId: true, tipoEquipamento: { select: { nome: true } }, unidade: { select: { clienteId: true, ...SELECT_LOCAL } },
  // T3 (17): a unidade externa (split 1 para 1) ou a condensadora a que ele está ligado (multi-split/VRF)
  externaMarca: true, externaModelo: true, externaNumeroSerie: true, externaLocal: true,
  ligadaA: { select: { nome: true, marca: true, modelo: true, patrimonio: true, localizacao: true } },
} satisfies Prisma.EquipamentoSelect;

const SELECT_DOCUMENTO = {
  id: true, empresaId: true, nome: true, descricao: true, status: true, ativo: true, dataInicio: true, dataExpiracao: true, clienteId: true, unidadeId: true,
  rtNome: true, rtCrea: true, artNumero: true, artArquivo: true, artArquivoNome: true, artId: true, contratoId: true,
  contrato: { select: { status: true } },
  responsavelTecnicoId: true, responsavelTecnico: { select: { registroUf: true, rnp: true, telefone: true, email: true } },
  historico: { where: { acao: ACAO_TROCA_RT }, orderBy: [{ criadoEm: "asc" as const }, { id: "asc" as const }], select: { detalhes: true } },
  cliente: { select: { nome: true, nomeFantasia: true, cpfCnpj: true, telefone: true, celular: true, email: true, endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true } },
  unidade: { select: SELECT_LOCAL },
  empresa: { select: SELECT_EMPRESA_TIMBRE },
  equipamentos: {
    orderBy: { criadoEm: "asc" as const },
    select: { equipamento: { select: SELECT_EQUIPAMENTO } },
  },
} satisfies Prisma.PmocSelect;

export interface DocumentoCarregado { pmocId: string; empresaId: string; status: string; ativo: boolean; dados: DadosDocumento; art: ArquivoArt | null }

/** Tudo o que o documento do plano precisa (null = plano não existe para esta referência) */
/**
 * `origem` ("https://app.exemplo"): com ela, o número de cada OS concluída vira link para a versão do cliente do relatório
 * dela; sem ela, o documento sai sem links.
 */
export async function carregarDocumento(ref: ReferenciaDoPlano, agora: Date = new Date(), origem?: string | null): Promise<DocumentoCarregado | null> {
  const p = await prisma.pmoc.findFirst({ where: "tokenPublico" in ref ? { tokenPublico: ref.tokenPublico } : { id: ref.id, empresaId: ref.empresaId }, select: SELECT_DOCUMENTO });
  if (!p) return null;
  const cron = await carregarCronograma(prisma, p.id, p.empresaId);
  if (!cron) return null;
  const paraODocumento = (e: Prisma.EquipamentoGetPayload<{ select: typeof SELECT_EQUIPAMENTO }>) => ({
    // O que mudou para outro cliente sai do documento, como o inativo (lib/pmoc › cobertoPeloPlano)
    id: e.id, ativo: cobertoPeloPlano(e, p.clienteId), patrimonio: e.patrimonio, nome: e.nome, marca: e.marca, modelo: e.modelo, tipo: e.tipo, tipoEquipamentoId: e.tipoEquipamentoId,
    tipoNome: e.tipoEquipamento?.nome ?? null, capacidade: e.capacidade, setor: e.setor, localizacao: e.localizacao, unidadeId: e.unidadeId, unidadeNome: e.unidade?.nome ?? null,
    unidadeExterna: textoExterna(externaDoCadastro(e))
      ?? (e.ligadaA ? [e.ligadaA.patrimonio && `TAG ${e.ligadaA.patrimonio}`, descricaoEquipamento(e.ligadaA), e.ligadaA.localizacao].filter(Boolean).join(", ") : null),
  });
  const equipamentos = p.equipamentos.map(({ equipamento: e }) => paraODocumento(e));
  // O equipamento tirado do plano continua no registro do que foi feito nele, com a TAG e o nome
  const noPlano = new Set(equipamentos.map((e) => e.id));
  const saiu = [...new Set(cron.estado.execucoes.map((x) => x.equipamentoId))].filter((id) => !noPlano.has(id));
  const retirados = saiu.length
    ? (await prisma.equipamento.findMany({ where: { id: { in: saiu }, empresaId: p.empresaId }, select: SELECT_EQUIPAMENTO })).map((e) => ({ ...paraODocumento(e), ativo: false }))
    : [];

  // Atividades: o checklist de cada tipo de equipamento coberto e os formulários ligados aos serviços do plano
  const ativos = equipamentos.filter((e) => e.ativo);
  const enums = [...new Set(ativos.filter((e) => !e.tipoEquipamentoId).map((e) => e.tipo))];
  const idsDiretos = [...new Set(ativos.map((e) => e.tipoEquipamentoId).filter((id): id is string => !!id))];
  const tipos = await prisma.tipoEquipamentoCustom.findMany({
    where: { empresaId: p.empresaId, OR: [{ id: { in: idsDiretos } }, { chaveEnum: { in: enums } }] },
    select: { id: true, nome: true, chaveEnum: true },
  });
  const servicos = [...new Set(cron.estado.itens.filter((i) => i.ativo).map((i) => i.tipoOsId))];
  const idsTipos = tipos.map((t) => t.id);
  const enderecoDoLocal = new Map(p.equipamentos.map(({ equipamento: e }) => [e.unidadeId, e.unidade]));
  // O laudo da qualidade do ar: o local do plano e os locais dos equipamentos cobertos (o do plano primeiro)
  const locais = [...new Map([[p.unidadeId, p.unidade?.nome ?? ""], ...ativos.map((e) => [e.unidadeId, e.unidadeNome ?? ""] as [string, string])]).entries()];
  const [checklist, formularios, config, ocorrencias, laudos, diasLaudo, ambientes] = await Promise.all([
    prisma.checklistTipoItem.findMany({ where: { empresaId: p.empresaId, tipoEquipamentoId: { in: idsTipos }, ativo: true, modeloId: null }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }], select: { tipoEquipamentoId: true, texto: true } }),
    // Formulários, modelo único: os vínculos do modelo novo; sem a cópia feita, os de form_type_mappings
    vinculosDosTipos(p.empresaId, servicos, idsTipos).then((v) => comFormularios(v, (ids) => prisma.formularioTemplate.findMany({
      where: { empresaId: p.empresaId, id: { in: ids }, ativo: true },
      select: { id: true, nome: true, campos: { where: { ativo: true }, orderBy: { ordem: "asc" }, select: { label: true } } },
    }))),
    configPmoc(p.empresaId),
    // O livro de ocorrências: só as que estão valendo (a excluída não entra no documento)
    prisma.pmocOcorrencia.findMany({
      where: { pmocId: p.id, ativo: true }, orderBy: [{ data: "asc" }, { criadoEm: "asc" }],
      select: {
        data: true, criadoEm: true, descricao: true, gravidade: true, situacao: true, resolvidaEm: true, resolucao: true, equipamento: { select: { patrimonio: true, nome: true, marca: true, modelo: true, unidadeId: true } },
        ordemServico: { select: { id: true, numero: true } }, osCorretiva: { select: { id: true, numero: true } },
      },
    }),
    prisma.laudoQualidadeAr.findMany({
      where: { empresaId: p.empresaId, unidadeId: { in: locais.map(([id]) => id) }, ativo: true },
      select: { unidadeId: true, dataColeta: true, criadoEm: true, laboratorio: true, validade: true, resultado: true, observacao: true, parametros: true },
    }),
    diasAvisoLaudo(p.empresaId),
    // A relação dos ambientes climatizados (a capacidade instalada é calculada em lib/pmoc-ambientes, não é gravada)
    prisma.pmocAmbiente.findMany({
      where: { pmocId: p.id, empresaId: p.empresaId },
      select: { id: true, nome: true, setor: true, areaM2: true, areaEstimada: true, ocupantesFixos: true, ocupantesFlutuantes: true, atividade: true, cargaTermicaBtuh: true },
    }),
  ]);
  const atividades: AtividadesDoTipo[] = tipos.map((t) => ({
    tipoEquipamentoId: t.id, nome: t.nome, chaveEnum: t.chaveEnum,
    checklist: checklist.filter((c) => c.tipoEquipamentoId === t.id).map((c) => c.texto),
    formularios: formularios.filter((f) => f.tipoEquipamentoId === t.id).map((f) => ({ tipoOsId: f.tipoOsId, nome: f.formularioTemplate.nome, campos: f.formularioTemplate.campos.map((c) => c.label) })),
  }));

  // O relatório de cada OS (o geral, versão do cliente) — só da OS concluída, e só se houver a origem para o endereço
  const idsOs = [...new Set([
    ...cron.estado.execucoes.map((x) => x.os?.id),
    ...ocorrencias.map((o) => o.ordemServico?.id ?? o.osCorretiva?.id),
  ].filter((id): id is string => !!id))];
  const relatorios = origem && idsOs.length ? await prisma.relatorioOs.findMany({
    where: { empresaId: p.empresaId, ordemServicoId: { in: idsOs }, escopo: "GERAL", ordemServico: { status: "CONCLUIDA" } },
    orderBy: { criadoEm: "desc" }, select: { ordemServicoId: true, tokenPublico: true, ordemServico: { select: { status: true } } },
  }) : [];
  const linksOs: Record<string, string> = {};
  for (const r of relatorios) {
    const url = linkRelatorioCliente({ status: r.ordemServico.status, tokenGeral: r.tokenPublico }, origem);
    if (url && !linksOs[r.ordemServicoId]) linksOs[r.ordemServicoId] = url; // o mais recente
  }

  // Anotações 01/12 (D): a ART do cadastro manda no arquivo; sem arquivo nela, o anexo antigo do plano
  // Troca de RT: o plano encerrado fica com o RT e a ART do último dia dele, e o anexo de quem saiu não vai com a ART nova
  const trocasRt = lerTrocas(p.historico), fimDoPlano = dataISO(p.dataExpiracao)!, hoje = chaveDiaBR(agora);
  const rt = rtDoDia(trocasRt, {
    tecnicoId: p.responsavelTecnicoId, nome: p.rtNome, crea: p.rtCrea, registroUf: p.responsavelTecnico?.registroUf ?? null, rnp: p.responsavelTecnico?.rnp ?? null, artId: p.artId, artNumero: p.artNumero,
  }, fimDoPlano < hoje ? fimDoPlano : hoje);
  const doCadastro = rt.artId ? await arquivoDaArtDoPlano(p.empresaId, rt.artId, p) : null;
  const anexo = p.artArquivo && !trocasRt.some((t) => t.arquivoAnterior && t.arquivoAnterior === p.artArquivoNome) ? p.artArquivo : null;
  const bytesArt = doCadastro ? await lerBytes(doCadastro) : anexo ? decodificarDataUrl(anexo) : null;
  const nomeArt = doCadastro ? doCadastro.nome : anexo ? p.artArquivoNome : null;
  const assinado = (await assinaturasDosPlanos(p.empresaId, [p.id])).get(p.id);
  const { logo: _logo, ...cadastro } = p.empresa; // a logo já vai em `empresa.logo`
  return {
    pmocId: p.id, empresaId: p.empresaId, status: p.status, ativo: p.ativo,
    dados: {
      empresa: { nome: nomeExibido(p.empresa), cnpj: p.empresa.cnpj, telefone: p.empresa.telefone ?? p.empresa.celular, email: p.empresa.email, site: p.empresa.site, endereco: enderecoEmLinha(p.empresa), logo: p.empresa.logo, cadastro },
      pmoc: { nome: p.nome, descricao: p.descricao, status: p.status, ativo: p.ativo, contrato: p.contrato, dataInicio: dataISO(p.dataInicio)!, dataExpiracao: dataISO(p.dataExpiracao)!, rtNome: rt.nome, rtCrea: rt.crea, artNumero: rt.artNumero, artArquivoNome: nomeArt,
        rtRegistroUf: rt.registroUf, rtRnp: rt.rnp, rtTecnicoId: rt.tecnicoId, trocasRt,
        rtContato: rt.tecnicoId !== p.responsavelTecnicoId ? null : [p.responsavelTecnico?.telefone, p.responsavelTecnico?.email].map((v) => (v ?? "").trim()).filter(Boolean).join(" · ") || null },
      cliente: {
        nome: p.cliente.nome, nomeFantasia: p.cliente.nomeFantasia, cpfCnpj: p.cliente.cpfCnpj,
        endereco: enderecoDoc({ ...p.cliente, logradouro: p.cliente.endereco }) || null,
        contato: [p.cliente.telefone?.trim() || p.cliente.celular, p.cliente.email].map((v) => (v ?? "").trim()).filter(Boolean).join(" · ") || null,
      },
      unidade: p.unidade, equipamentos, retirados,
      locais: locais.map(([id, nome]) => ({ ...((id === p.unidadeId ? p.unidade : enderecoDoLocal.get(id)) ?? { nome }), id })), estado: cron.estado,
      itens: cron.linhas.map((l) => ({
        id: l.id, tipoOsNome: l.tipoOs.nome, tipoEquipamentoNome: l.tipoEquipamento?.nome ?? null,
        equipamentoRotulo: l.equipamento ? [l.equipamento.patrimonio, nomeOuFabricante(l.equipamento)].filter(Boolean).join(" · ") : null,
      })),
      atividades, textoPadrao: config.textoPadrao, geradoEm: agora,
      assinaturaCliente: assinado && assinado.situacao !== "SEM" ? { situacao: assinado.situacao, nome: assinado.nome ?? "", cpf: cpfMascarado(assinado.cpf), em: assinado.em!, imagem: assinado.imagem } : null,
      laudos: locais.map(([unidadeId, local]) => {
        const l = laudoAtual(laudos.filter((x) => x.unidadeId === unidadeId));
        return { local, unidadeId, laudo: l ? { dataColeta: dataISO(l.dataColeta)!, laboratorio: l.laboratorio, validade: dataISO(l.validade)!, resultado: l.resultado, observacao: l.observacao, parametros: parametrosDoBanco(l.parametros) ?? undefined } : null };
      }),
      diasAvisoLaudo: diasLaudo,
      ambientes: ambientes.map((a) => ({ ...a, areaM2: a.areaM2 === null ? null : Number(a.areaM2) })),
      linksOs,
      ocorrencias: ocorrencias.map(({ ordemServico, osCorretiva, ...o }) => ({
        ...o, data: dataISO(o.data)!, criadoEm: o.criadoEm.toISOString(), resolvidaEm: dataISO(o.resolvidaEm), os: ordemServico?.numero ?? osCorretiva?.numero ?? null, osId: ordemServico?.id ?? osCorretiva?.id ?? null,
      })),
    },
    art: bytesArt?.length ? { nome: nomeArt, bytes: bytesArt } : null,
  };
}

/** Quem executou cada OS do plano e os meses que o RT aprovou (e se o registro mudou depois): Portaria 3.523, Anexo I, item 5 */
async function registroDoPlano(c: DocumentoCarregado, locais: LocaisDaComparacao | null): Promise<Pick<DadosDocumento, "atendimentos" | "aprovacoes">> {
  const [atendimentos, aprovados] = await Promise.all([
    atendimentosDasOs([...new Set(c.dados.estado.execucoes.flatMap((x) => (x.os ? [x.os.id] : [])))]),
    prisma.pmocAprovacaoMes.findMany({ where: { pmocId: c.pmocId, empresaId: c.empresaId, ativo: true }, select: { mes: true, rtNome: true, aprovadoEm: true, conteudo: true } }),
  ]);
  const agora = await conteudoDosMeses(c, aprovados.map((a) => a.mes), atendimentos);
  return {
    atendimentos: atendimentos.map(({ osId, equipamentoId, feitoEm, tecnico }) => ({ osId, equipamentoId, feitoEm, tecnico })),
    aprovacoes: await Promise.all(aprovados.map(async (a) => ({ mes: a.mes, rtNome: a.rtNome, em: chaveDiaBR(a.aprovadoEm), alterada: await mudouDepoisDaAprovacao(a.conteudo, agora.get(a.mes), locais) }))),
  };
}

/** Muda quando o layout do PDF do documento muda (a versão guardada deixa de valer) */
const GERADOR_DOCUMENTO = "pmoc-documento-8"; // 8: o título da seção na folha do começo do que vem embaixo; 7: o registro das execuções, a periodicidade por tipo e o contato do cliente; 6: as tabelas agrupadas por local no plano de mais de um; 5: todos os locais do plano na capa; 4: a última folha com menos de um terço aperta os espaços; 3: o padrão dos documentos (docs/varredura/pdfs.md)

/**
 * O PDF do documento do plano, inteiro ou de um `local` só (null = plano não existe para esta referência, ou não cobre o local). DOC-83: guardado pelo conteúdo
 * (lib/pdf-pelo-conteudo): a mesma versão do modelo e da ART não gera o PDF de novo; `versao` vira o ETag.
 */
export async function gerarDocumento(ref: ReferenciaDoPlano, agora: Date = new Date(), origem?: string | null, local?: string | readonly string[] | null): Promise<(DocumentoPdf & { versao: string; carregado: DocumentoCarregado }) | null> {
  const c = await carregarDocumento(ref, agora, origem);
  if (!c) return null;
  const dados = local ? recortarPorLocal(c.dados, local) : c.dados;
  if (!dados) return null;
  const modelo = montarDocumento({ ...dados, ...(await registroDoPlano(c, dados.recorte && local ? { empresaId: c.empresaId, unidadeIds: typeof local === "string" ? [local] : [...local] } : null)) });
  const versao = versaoDoConteudo(GERADOR_DOCUMENTO, { modelo, art: c.art?.nome ?? null }, [c.art?.bytes]);
  return { ...(await pdfPeloConteudo(versao, () => gerarPdfDocumento(modelo, c.art))), versao, carregado: c };
}

/** O nome do arquivo só com letras sem acento, para o navegador que não lê o nome em UTF-8 */
export const nomeAscii = (nome: string) => nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2012-\u2015]/g, "-").replace(/[^\x20-\x7e]|["\\]/g, "_");

/**
 * Resposta HTTP com o PDF (inline = abre no navegador; senão, baixa). DOC-83: com a `versao` (o conteúdo) e o `pedido`,
 * a versão vai como ETag e o navegador confere a cada abertura ("no-cache"): já tem esta versão, recebe 304 sem o
 * arquivo. Sem versão, como antes: nada fica no navegador.
 */
export function respostaPdf(pdf: Pick<DocumentoPdf, "bytes" | "nomeArquivo"> & { versao?: string }, inline: boolean, pedido?: Request): Response {
  const etag = pdf.versao && pedido ? `"${pdf.versao}"` : null;
  const cache: Record<string, string> = etag ? { "Cache-Control": "private, no-cache", ETag: etag } : { "Cache-Control": "private, no-store" };
  const comuns: Record<string, string> = { ...cache,"X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" };
  if (etag && pedido!.headers.get("if-none-match")?.split(",").map((x) => x.trim()).includes(etag)) {
    return new Response(null, { status: 304, headers: comuns });
  }
  return new Response(corpoDoArquivo(pdf.bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.bytes.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${nomeAscii(pdf.nomeArquivo)}"; filename*=UTF-8''${encodeURIComponent(pdf.nomeArquivo)}`,
      ...comuns,
    },
  });
}
