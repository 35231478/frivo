import { valorDaNegociacao } from "@/lib/orcamentos/valor-da-negociacao";
import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { BUSCA_SEM_ACENTO, ignorarAcento } from "@/lib/busca-sem-acento";
import { prisma } from "@/lib/prisma";
import { protegerFormula } from "@/lib/exportacao/formula";
import { documentoCsv } from "@/lib/exportacao/arquivos";
import { comEscopo, filtroOrcamentos, filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import {
  formatarData, nomeMes, LABELS_PRIORIDADE, LABELS_SEGMENTO, LABELS_STATUS_CONTRATO, LABELS_STATUS_MEDICAO, LABELS_STATUS_ORCAMENTO,
  LABELS_STATUS_OS, LABELS_TIPO_CONTRATO, LABELS_TIPO_MEDICAO, LABELS_TIPO_ORCAMENTO,
} from "@/lib/utils";
import { lerFiltros } from "@/lib/equipamento-listagem";
import { prazosAvisoDaEmpresa } from "@/lib/prazos-aviso-server";
import { whereListaEquipamentos } from "@/lib/equipamento/situacao-atual";
import { avariasEmAberto } from "@/lib/veiculos/avarias-server";
import { diasAvisoVeiculoDaEmpresa, documentosQuitados } from "@/lib/veiculos/despesas-server";
import { veiculosPertoDaRevisao } from "@/lib/veiculos/revisao-aviso-server";
import { LABELS_STATUS_VEICULO, TIPOS_VEICULO, lerFiltrosVeiculos, montarWhereVeiculos } from "@/lib/veiculo-listagem";
import { LABELS_FUNCAO, LABELS_STATUS_COLABORADOR, lerFiltrosColaboradores, montarWhereColaboradores } from "@/lib/colaborador-listagem";
import { spDaListaContratos, whereClientes, whereContratos, whereFornecedoresAvulsos, whereMedicoes, whereOrcamentos } from "@/lib/listas/filtros";
import { lerPeriodo } from "@/lib/periodo";
import { numeroFatura, rotuloStatusMedicao } from "@/lib/faturamento/fatura";
import { faturaSemAprovacao } from "@/lib/faturamento/fatura-detalhe";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { whereOrdensDaLista } from "@/lib/listas/filtros-server";
import { ocultaDadosPessoais, pode, type Acao } from "@/lib/permissoes";
import { FILTRO_VENCENDO } from "@/lib/orcamentos/ciclo";
import { diasOrcamentoVencendo } from "@/lib/orcamentos/ciclo-server";
import { diasAvisoContratoDaEmpresa } from "@/lib/contratos/renovacao-server";
import { prazoEfetivo } from "@/lib/os/prazo-execucao";
import { MAX_SELECAO, type AcaoItem, type Entidade } from "@/lib/acoes-massa/acoes";
import { idsCadastro, linhasCadastro, rotulosCadastro } from "@/lib/cadastros/servidor";
import { aplicarFiscalServico } from "@/lib/acoes-massa/fiscal-servicos";
import { definirCategoriaProduto } from "@/lib/acoes-massa/categoria-produtos";
import { emitirNfseDaFatura } from "@/lib/nfse/emitir-lote-server";
import { emitirNfseDoOrcamento } from "@/lib/nfse/emitir-orcamento-server";
import type { EntidadeCadastro } from "@/lib/cadastros/registro";
import {
  cancelarOrcamento, cancelarOs, excluirOrcamento, definirAtivoCadastro, definirAtivoEquipamento, gerarQrEquipamento, inativarColaborador,
  inativarVeiculo, inativarEquipe, reativarEquipe, reativarColaborador, reativarContrato, reativarOrcamento, reativarVeiculo, suspenderContrato,
  type ContextoItem, type ResultadoItem,
} from "@/lib/acoes-massa/regras";
import { definirAtivoDoCadastro, excluirDoCadastro } from "@/lib/clientes/massa-server";
import { abaPerfil, abaTemFornecedoresAvulsos, chaveDoAvulso, idDoAvulso, podeVerClientes, podeVerFornecedores } from "@/lib/clientes/perfis";
import { lerFiltrosEquipes, whereEquipes } from "@/lib/equipes/listagem";
import { cancelarQrcode, inativarQrcode, reativarQrcode } from "@/lib/qrcodes/regras";
import { filtrarQrcodes, lerFiltroQr, paraLinhaQr, SELECT_LINHA_QR } from "@/lib/qrcodes/lista";
import { rotuloPeriodicidade } from "@/lib/financeiro/contrato-previsao";

/** Executor de cada ação (as mesmas funções das rotas individuais). */
export const EXECUTORES: Record<Entidade, Partial<Record<AcaoItem, (id: string, ctx: ContextoItem) => Promise<ResultadoItem>>>> = {
  ordens: { inativar: (id, ctx) => cancelarOs(id, ctx) },
  equipamentos: {
    inativar: (id, ctx) => definirAtivoEquipamento(id, false, ctx),
    reativar: (id, ctx) => definirAtivoEquipamento(id, true, ctx),
    "gerar-qr": gerarQrEquipamento,
  },
  clientes: { inativar: (id, ctx) => definirAtivoDoCadastro(id, false, ctx), reativar: (id, ctx) => definirAtivoDoCadastro(id, true, ctx), excluir: excluirDoCadastro },
  orcamentos: { inativar: cancelarOrcamento, reativar: reativarOrcamento, "emitir-nfse": emitirNfseDoOrcamento, excluir: excluirOrcamento },
  contratos: { inativar: suspenderContrato, reativar: reativarContrato },
  equipes: { inativar: inativarEquipe, reativar: reativarEquipe },
  veiculos: { inativar: inativarVeiculo, reativar: reativarVeiculo },
  colaboradores: { inativar: inativarColaborador, reativar: reativarColaborador },
  produtos: { ...cadastro("produtos"), "definir-categoria": definirCategoriaProduto },
  servicos: { ...cadastro("servicos"), "aplicar-fiscal": aplicarFiscalServico },
  cargos: cadastro("cargos"),
  "categorias-financeiras": cadastro("categorias-financeiras"),
  "perfis-acesso": cadastro("perfis-acesso"),
  "modelos-encargos": cadastro("modelos-encargos"),
  "tipos-equipamento": cadastro("tipos-equipamento"),
  "tabelas-preco": cadastro("tabelas-preco"),
  "termos-referencia": cadastro("termos-referencia"),
  "modelos-prazo": cadastro("modelos-prazo"),
  fornecedores: cadastro("fornecedores"),
  "centros-custo": cadastro("centros-custo"),
  "categorias-produto": cadastro("categorias-produto"),
  marcas: cadastro("marcas"),
  "kits-material": cadastro("kits-material"),
  "tipos-os": cadastro("tipos-os"),
  "motivos-pausa": cadastro("motivos-pausa"),
  "unidades-medida": cadastro("unidades-medida"),
  "locais-estoque": cadastro("locais-estoque"),
  "os-marcadores": cadastro("os-marcadores"),
  "classificacoes-atividade": cadastro("classificacoes-atividade"),
  qrcodes: { inativar: inativarQrcode, reativar: reativarQrcode, cancelar: cancelarQrcode },
  faturas: { "emitir-nfse": emitirNfseDaFatura },
};

/** Cadastros padronizados: a mesma regra única de ativar/inativar da rota /api/cadastros. */
function cadastro(entidade: EntidadeCadastro) {
  return {
    inativar: (id: string, ctx: ContextoItem) => definirAtivoCadastro(entidade, id, false, ctx),
    reativar: (id: string, ctx: ContextoItem) => definirAtivoCadastro(entidade, id, true, ctx),
  };
}

/** Os cadastros só de fornecedor de uma seleção da tela única (os ids "f:<id>"), só da empresa da sessão */
async function fornecedoresAvulsos(ids: readonly string[], empresaId: string) {
  const deles = ids.map(idDoAvulso).filter((id): id is string => !!id);
  if (!deles.length) return [];
  return prisma.fornecedor.findMany({ where: { id: { in: deles }, empresaId, clienteId: null }, orderBy: { nome: "asc" }, select: { id: true, nome: true, documento: true, email: true, telefone: true, ativo: true, criadoEm: true } });
}

/** Nome legível de cada registro (para o resultado mostrar QUAL não pôde), só da empresa da sessão. */
export async function rotulos(entidade: Entidade, ids: string[], empresaId: string): Promise<Map<string, string>> {
  const where = { id: { in: ids }, empresaId };
  let pares: [string, string][] = [];
  switch (entidade) {
    case "ordens":
      pares = (await prisma.ordemServico.findMany({ where, select: { id: true, numero: true, chamadoNumero: true } })).map((r) => [r.id, r.chamadoNumero ?? r.numero]);
      break;
    case "equipamentos":
      pares = (await prisma.equipamento.findMany({ where, select: { id: true, nome: true, marca: true, modelo: true, numeroSerie: true } }))
        .map((r) => [r.id, [nomeOuFabricante(r), r.numeroSerie && `série ${r.numeroSerie}`].filter(Boolean).join(" · ")]);
      break;
    case "clientes":
      pares = (await prisma.cliente.findMany({ where, select: { id: true, nome: true, nomeFantasia: true } })).map((r) => [r.id, r.nomeFantasia || r.nome]);
      pares.push(...(await fornecedoresAvulsos(ids, empresaId)).map((f): [string, string] => [chaveDoAvulso(f.id), f.nome]));
      break;
    case "orcamentos":
      pares = (await prisma.orcamento.findMany({ where, select: { id: true, codigo: true, nome: true } })).map((r) => [r.id, `${r.codigo} · ${r.nome}`]);
      break;
    case "contratos":
      pares = (await prisma.contrato.findMany({ where, select: { id: true, numero: true } })).map((r) => [r.id, r.numero]);
      break;
    case "veiculos":
      pares = (await prisma.veiculo.findMany({ where, select: { id: true, placa: true, modelo: true } })).map((r) => [r.id, `${r.placa} · ${r.modelo}`]);
      break;
    case "equipes":
      pares = (await prisma.equipe.findMany({ where, select: { id: true, nome: true } })).map((r) => [r.id, r.nome]);
      break;
    case "colaboradores":
      pares = (await prisma.tecnico.findMany({ where, select: { id: true, nome: true } })).map((r) => [r.id, r.nome]);
      break;
    case "produtos": case "servicos": case "cargos": case "categorias-financeiras": case "perfis-acesso": case "modelos-encargos":
    case "tipos-equipamento": case "tabelas-preco": case "termos-referencia": case "modelos-prazo": case "fornecedores": case "centros-custo": case "categorias-produto": case "marcas": case "kits-material": case "tipos-os": case "motivos-pausa": case "unidades-medida": case "locais-estoque": case "os-marcadores": case "classificacoes-atividade":
      pares = await rotulosCadastro(entidade, ids, empresaId);
      break;
    case "qrcodes":
      pares = (await prisma.qrcode.findMany({ where, select: { id: true, codigo: true } })).map((r) => [r.id, r.codigo]);
      break;
    case "faturas":
      pares = (await prisma.medicao.findMany({ where, select: { id: true, numero: true } })).map((r) => [r.id, numeroFatura(r.numero)]);
      break;
  }
  return new Map(pares);
}

/** Ids que batem no filtro da lista (mesmo where da página), até MAX_SELECAO. */
/** `quem`: COM-1 — com "Ver só os próprios", só os registros do escopo da pessoa (ids e total). */
export async function idsDoFiltro(entidade: Entidade, filtro: string, empresaId: string, quem?: QuemVe): Promise<{ ids: string[]; total: number }> {
  const params = new URLSearchParams(filtro);
  const sp: Record<string, string> = Object.fromEntries(params.entries());
  const take = MAX_SELECAO + 1;
  const pegar = async (busca: Promise<{ id: string }[]>, contar: Promise<number>) => {
    const [linhas, total] = await Promise.all([busca, contar]);
    return { ids: linhas.slice(0, MAX_SELECAO).map((l) => l.id), total };
  };
  switch (entidade) {
    case "ordens": {
      const where = comEscopo(await whereOrdensDaLista(empresaId, sp), filtroOrdens(quem));
      return pegar(prisma.ordemServico.findMany({ where, select: { id: true }, orderBy: { criadoEm: "desc" }, take }), prisma.ordemServico.count({ where }));
    }
    case "equipamentos": {
      // O filtro de situação (Parado, Atenção) resolvido como na página; GER-05: a garantia com os dias da empresa
      const f = lerFiltros(sp);
      if (f.garantia || f.medicaoFora) {
        const prazos = await prazosAvisoDaEmpresa(empresaId);
        f.avisoGarantiaDias = prazos.garantiaEquipamento;
        f.foraDaFaixaDias = prazos.foraDaFaixa;
      }
      const where = await whereListaEquipamentos(empresaId, f);
      return pegar(prisma.equipamento.findMany({ where, select: { id: true }, take }), prisma.equipamento.count({ where }));
    }
    case "clientes": {
      // O status financeiro também vai no where (lib/listas/filtros), como na página
      // Tela única: só o lado que a pessoa vê e, nas abas Todos e Fornecedores, também quem é só fornecedor ("f:<id>")
      const p = (m: string, a: Acao) => !quem || pode(quem.permissoes, m, a, quem.role ?? undefined);
      const ve = { clientes: podeVerClientes(p), fornecedores: podeVerFornecedores(p) };
      const { where } = whereClientes(empresaId, sp, sp.busca ? await BUSCA_SEM_ACENTO.clientes(empresaId, sp.busca) : [], ve, filtroOrdens(quem));
      const dosClientes = await pegar(prisma.cliente.findMany({ where, select: { id: true }, orderBy: { nome: "asc" }, take }), prisma.cliente.count({ where }));
      const whereAvulsos = abaTemFornecedoresAvulsos(abaPerfil(sp.perfil, ve), ve) ? await ignorarAcento("Fornecedor", empresaId, whereFornecedoresAvulsos(empresaId, sp)) : null;
      if (!whereAvulsos) return dosClientes;
      const [avulsos, nAvulsos] = await Promise.all([
        prisma.fornecedor.findMany({ where: whereAvulsos, select: { id: true }, orderBy: { nome: "asc" }, take }), prisma.fornecedor.count({ where: whereAvulsos }),
      ]);
      return { ids: [...dosClientes.ids, ...avulsos.map((f) => chaveDoAvulso(f.id))].slice(0, MAX_SELECAO), total: dosClientes.total + nAvulsos };
    }
    case "orcamentos": {
      // "Vencendo" usa o prazo do aviso da empresa, como a lista e o painel de pendências
      const dias = sp.validade === FILTRO_VENCENDO ? await diasOrcamentoVencendo(empresaId) : undefined;
      const where = comEscopo(await ignorarAcento("Orcamento", empresaId, whereOrcamentos(empresaId, sp, new Date(), dias)), filtroOrcamentos(quem));
      return pegar(prisma.orcamento.findMany({ where, select: { id: true }, orderBy: { criadoEm: "desc" }, take }), prisma.orcamento.count({ where }));
    }
    case "contratos": {
      // "Vencendo" usa os dias de aviso da empresa, como a lista
      const dias = sp.status === "VENCENDO" ? await diasAvisoContratoDaEmpresa(empresaId) : undefined;
      const where = await ignorarAcento("Contrato", empresaId, whereContratos(empresaId, spDaListaContratos(sp), new Date(), dias));
      return pegar(prisma.contrato.findMany({ where, select: { id: true }, take }), prisma.contrato.count({ where }));
    }
    case "veiculos": {
      // Os mesmos avisos da lista: os dias da empresa e sem o documento já pago (D-43)
      const [dias, quitados, perto, avarias] = await Promise.all([diasAvisoVeiculoDaEmpresa(empresaId), documentosQuitados(empresaId), veiculosPertoDaRevisao(empresaId), avariasEmAberto(empresaId)]);
      const where = montarWhereVeiculos(empresaId, lerFiltrosVeiculos(sp), {}, dias, sp.q ? await BUSCA_SEM_ACENTO.veiculos(empresaId, sp.q) : [], quitados, perto, avarias.map((a) => a.veiculoId));
      return pegar(prisma.veiculo.findMany({ where, select: { id: true }, take }), prisma.veiculo.count({ where }));
    }
    case "equipes": {
      const where = whereEquipes(empresaId, lerFiltrosEquipes(sp));
      return pegar(prisma.equipe.findMany({ where, select: { id: true }, take }), prisma.equipe.count({ where }));
    }
    case "colaboradores": {
      const where = montarWhereColaboradores(empresaId, { ...lerFiltrosColaboradores(sp), semDadosPessoais: ocultaDadosPessoais(quem?.permissoes, quem?.role ?? undefined) }, {}, [], sp.q ? await BUSCA_SEM_ACENTO.colaboradores(empresaId, sp.q) : []);
      return pegar(prisma.tecnico.findMany({ where, select: { id: true }, take }), prisma.tecnico.count({ where }));
    }
    case "produtos": case "servicos": case "cargos": case "categorias-financeiras": case "perfis-acesso": case "modelos-encargos":
    case "tipos-equipamento": case "tabelas-preco": case "termos-referencia": case "modelos-prazo": case "fornecedores": case "centros-custo": case "categorias-produto": case "marcas": case "kits-material": case "tipos-os": case "motivos-pausa": case "unidades-medida": case "locais-estoque": case "os-marcadores": case "classificacoes-atividade":
      return idsCadastro(entidade, sp, empresaId, MAX_SELECAO);
    case "qrcodes": {
      // A tela filtra a lista inteira no cliente: aqui, o MESMO filtro (lib/qrcodes/lista) sobre as mesmas linhas
      const linhas = (await prisma.qrcode.findMany({ where: { empresaId }, select: SELECT_LINHA_QR, orderBy: { criadoEm: "desc" } })).map(paraLinhaQr);
      const ids = filtrarQrcodes(linhas, lerFiltroQr(sp)).map((l) => l.id);
      return { ids: ids.slice(0, MAX_SELECAO), total: ids.length };
    }
    case "faturas": {
      // O mesmo período (pela criação, padrão "todos") e o mesmo where da lista de faturas
      const periodo = lerPeriodo({ ...sp, de: sp.de ?? sp.dataInicio, ate: sp.ate ?? sp.dataFim }, new Date(), { permitirTodos: true, padrao: "todos" });
      const where = await ignorarAcento("Medicao", empresaId, whereMedicoes(empresaId, sp, periodo));
      return pegar(prisma.medicao.findMany({ where, select: { id: true }, orderBy: { criadoEm: "desc" }, take }), prisma.medicao.count({ where }));
    }
  }
}

const d = (v: Date | null | undefined) => (v ? formatarData(v) : "");
const n = (v: unknown) => (v == null ? "" : String(Number(v)).replace(".", ","));

/** Linhas do CSV (cabeçalho + dados) dos registros escolhidos, só da empresa da sessão. */
export async function linhasExportacao(entidade: Entidade, ids: string[], empresaId: string): Promise<string[][]> {
  const where = { id: { in: ids }, empresaId };
  switch (entidade) {
    case "ordens": {
      const rs = await prisma.ordemServico.findMany({
        where, orderBy: { criadoEm: "desc" },
        select: { numero: true, chamadoNumero: true, status: true, prioridade: true, descricao: true, criadoEm: true, previsaoConclusao: true, prazoExecucao: true, dataConclusao: true,
          cliente: { select: { nome: true } }, unidade: { select: { nome: true } }, responsavel: { select: { nome: true } }, contrato: { select: { numero: true } } },
      });
      return [["Identificador", "Chamado", "Cliente", "Local", "Status", "Prioridade", "Responsável", "Contrato", "Descrição", "Data de abertura", "Data prevista", "Prazo", "Data de conclusão"],
        ...rs.map((r) => [r.numero, r.chamadoNumero ?? "", r.cliente.nome, r.unidade?.nome ?? "", LABELS_STATUS_OS[r.status] ?? r.status, LABELS_PRIORIDADE[r.prioridade] ?? r.prioridade,
          r.responsavel?.nome ?? "", r.contrato?.numero ?? "", r.descricao, d(r.criadoEm), d(r.previsaoConclusao), d(prazoEfetivo(r)), d(r.dataConclusao)])];
    }
    case "equipamentos": {
      const rs = await prisma.equipamento.findMany({
        where, orderBy: [{ marca: "asc" }, { modelo: "asc" }],
        select: { nome: true, marca: true, modelo: true, numeroSerie: true, patrimonio: true, capacidade: true, setor: true, localizacao: true, garantiaAte: true, ativo: true,
          unidade: { select: { nome: true, cliente: { select: { nome: true } } } }, tipoEquipamento: { select: { nome: true } }, qrcode: { select: { codigo: true } } },
      });
      return [["Nome", "Tipo", "Marca", "Modelo", "Nº de série", "Patrimônio", "Capacidade", "Cliente", "Local", "Setor", "Localização", "Garantia até", "QR Code", "Situação"],
        ...rs.map((r) => [r.nome ?? "", r.tipoEquipamento?.nome ?? "", r.marca, r.modelo, r.numeroSerie ?? "", r.patrimonio ?? "", r.capacidade ?? "", r.unidade.cliente.nome, r.unidade.nome,
          r.setor ?? "", r.localizacao ?? "", d(r.garantiaAte), r.qrcode?.codigo ?? "", r.ativo ? "Ativo" : "Inativo"])];
    }
    case "clientes": {
      const rs = await prisma.cliente.findMany({
        where, orderBy: { nome: "asc" },
        select: { nome: true, nomeFantasia: true, cpfCnpj: true, email: true, telefone: true, celular: true, contato: true, segmento: true, cidade: true, estado: true, ativo: true, criadoEm: true },
      });
      return [["Nome / Razão social", "Nome fantasia", "CPF/CNPJ", "E-mail", "Telefone", "Celular", "Contato", "Segmento", "Cidade", "UF", "Situação", "Cadastrado em"],
        ...rs.map((r) => [r.nome, r.nomeFantasia ?? "", documentoCsv(r.cpfCnpj), r.email ?? "", r.telefone ?? "", r.celular ?? "", r.contato ?? "", r.segmento ? LABELS_SEGMENTO[r.segmento] ?? r.segmento : "",
          r.cidade ?? "", r.estado ?? "", r.ativo ? "Ativo" : "Inativo", d(r.criadoEm)]),
        ...(await fornecedoresAvulsos(ids, empresaId)).map((f) => [f.nome, "", documentoCsv(f.documento), f.email ?? "", f.telefone ?? "", "", "", "", "", "", f.ativo ? "Ativo" : "Inativo", d(f.criadoEm)])];
    }
    case "orcamentos": {
      const rs = await prisma.orcamento.findMany({
        where, orderBy: { criadoEm: "desc" },
        select: { codigo: true, nome: true, tipo: true, status: true, totalGeral: true, valorMensal: true, validadeEm: true, criadoEm: true, enviadoEm: true, assinadoEm: true, cliente: { select: { nome: true } } },
      });
      return [["Número", "Nome", "Cliente", "Tipo", "Situação", "Total (R$)", "Criado em", "Enviado em", "Validade", "Aprovado em"],
        ...rs.map((r) => [r.codigo, r.nome, r.cliente.nome, LABELS_TIPO_ORCAMENTO[r.tipo] ?? r.tipo, LABELS_STATUS_ORCAMENTO[r.status] ?? r.status, n(valorDaNegociacao(r)), d(r.criadoEm), d(r.enviadoEm), d(r.validadeEm), d(r.assinadoEm)])];
    }
    case "contratos": {
      const rs = await prisma.contrato.findMany({
        where, orderBy: { dataInicio: "desc" },
        select: { numero: true, tipo: true, status: true, periodicidade: true, intervaloMeses: true, valorMensal: true, dataInicio: true, dataFim: true, cliente: { select: { nome: true } } },
      });
      return [["Número", "Cliente", "Tipo", "Situação", "Frequência", "Valor mensal (R$)", "Data de início", "Data de término"],
        ...rs.map((r) => [r.numero, r.cliente.nome, LABELS_TIPO_CONTRATO[r.tipo] ?? r.tipo, LABELS_STATUS_CONTRATO[r.status] ?? r.status, rotuloPeriodicidade(r), n(r.valorMensal), d(r.dataInicio), d(r.dataFim)])];
    }
    case "veiculos": {
      const rs = await prisma.veiculo.findMany({
        where, orderBy: { placa: "asc" },
        select: { placa: true, marca: true, modelo: true, ano: true, tipo: true, status: true, quilometragemAtual: true, proximaRevisaoData: true, seguroVencimento: true,
          responsavel: { select: { nome: true } }, equipe: { select: { nome: true } } },
      });
      return [["Placa", "Marca", "Modelo", "Ano", "Tipo", "Status", "Km atual", "Próxima revisão", "Seguro vence", "Responsável", "Equipe"],
        ...rs.map((r) => [r.placa, r.marca ?? "", r.modelo, r.ano ?? "", TIPOS_VEICULO[r.tipo] ?? r.tipo, LABELS_STATUS_VEICULO[r.status] ?? r.status, r.quilometragemAtual != null ? String(r.quilometragemAtual) : "", d(r.proximaRevisaoData), d(r.seguroVencimento),
          r.responsavel?.nome ?? "", r.equipe?.nome ?? ""])];
    }
    case "equipes": {
      const rs = await prisma.equipe.findMany({
        where, orderBy: { nome: "asc" },
        select: { nome: true, status: true, criadoEm: true, lider: { select: { nome: true } },
          membros: { where: { ativo: true }, select: { nome: true }, orderBy: { nome: "asc" } },
          veiculos: { where: { status: { not: "INATIVO" } }, select: { placa: true }, orderBy: { placa: "asc" } } },
      });
      return [["Equipe", "Líder", "Colaboradores", "Veículos", "Situação", "Cadastrada em"],
        ...rs.map((r) => [r.nome, r.lider?.nome ?? "", r.membros.map((m) => m.nome).join(", "), r.veiculos.map((v) => v.placa).join(", "), r.status === "ATIVA" ? "Ativa" : "Inativa", d(r.criadoEm)])];
    }
    case "colaboradores": {
      // Sem salário, CPF/RG e endereço: a exportação da lista traz só o que a lista mostra
      const rs = await prisma.tecnico.findMany({
        where, orderBy: { nome: "asc" },
        select: { nome: true, tipo: true, telefone: true, email: true, dataAdmissao: true, ativo: true, statusColaborador: true, especialidades: true,
          cargo: { select: { nome: true } }, equipesMembro: { select: { nome: true } } },
      });
      return [["Nome", "Função", "Cargo", "Telefone", "E-mail", "Equipes", "Especialidades", "Admissão", "Situação"],
        ...rs.map((r) => [r.nome, LABELS_FUNCAO[r.tipo] ?? r.tipo, r.cargo?.nome ?? "", r.telefone, r.email ?? "", r.equipesMembro.map((e) => e.nome).join(", "),
          r.especialidades.join(", "), d(r.dataAdmissao), LABELS_STATUS_COLABORADOR[r.ativo ? r.statusColaborador : "INATIVO"]])];
    }
    case "produtos": case "servicos": case "cargos": case "categorias-financeiras": case "perfis-acesso": case "modelos-encargos":
    case "tipos-equipamento": case "tabelas-preco": case "termos-referencia": case "modelos-prazo": case "fornecedores": case "centros-custo": case "categorias-produto": case "marcas": case "kits-material": case "tipos-os": case "motivos-pausa": case "unidades-medida": case "locais-estoque": case "os-marcadores": case "classificacoes-atividade":
      return linhasCadastro(entidade, ids, empresaId);
    case "qrcodes": {
      const rs = (await prisma.qrcode.findMany({ where, select: SELECT_LINHA_QR, orderBy: { criadoEm: "desc" } })).map(paraLinhaQr);
      const situacao = { ativo: "Ativa", inativo: "Inativa", cancelado: "Cancelada" } as const;
      return [["Código", "Equipamento", "Local", "Situação", "Motivo", "Quem", "Quando", "Criada em"],
        ...rs.map((r) => {
          const ev = r.cancelamento ?? r.inativacao;
          return [r.codigo, r.equipamento?.nome ?? r.cancelamento?.equipamento ?? "", r.equipamento?.local ?? "", situacao[r.status],
            ev?.motivo ?? "", ev?.por ?? "", ev?.em ? formatarData(ev.em) : "", formatarData(r.criadoEm)];
        })];
    }
    case "faturas": {
      // As colunas da lista (a mesma situação: "Liberada", "A emitir"), mais o que fica a receber depois das retenções
      const rs = await prisma.medicao.findMany({
        where, orderBy: { criadoEm: "desc" },
        select: { numero: true, tipo: true, avulsa: true, status: true, mes: true, ano: true, valorLiquido: true, valorRetencoes: true, criadoEm: true,
          dataEnvio: true, dataAprovacao: true, assinadoPor: true,
          cliente: { select: { nome: true, nomeFantasia: true, cpfCnpj: true, tipoFaturamento: true } } },
      });
      return [["Número", "Cliente", "CPF/CNPJ", "Tipo", "Referência", "Situação", "Valor (R$)", "Retenções (R$)", "A receber (R$)", "Criada em"],
        ...rs.map((r) => {
          const semAprovacao = faturaSemAprovacao({ ...r, tipoFaturamento: r.cliente.tipoFaturamento });
          return [numeroFatura(r.numero), nomeExibido(r.cliente), documentoCsv(r.cliente.cpfCnpj), r.avulsa ? "Fatura avulsa" : LABELS_TIPO_MEDICAO[r.tipo] ?? r.tipo,
            r.mes ? `${nomeMes(r.mes)}/${r.ano}` : "", rotuloStatusMedicao({ ...r, semAprovacao }, LABELS_STATUS_MEDICAO),
            n(r.valorLiquido), n(r.valorRetencoes), n(Math.round((Number(r.valorLiquido) - Number(r.valorRetencoes)) * 100) / 100), d(r.criadoEm)];
        })];
    }
  }
}

/** CSV para o Excel brasileiro (`;` + BOM). Células que começam com = + - @ ganham ' (anti-injeção de fórmula, lib/exportacao/formula; números não). */
export function gerarCsvExportacao(linhas: string[][]) {
  const campo = (v: string) => {
    const s = String(protegerFormula(v ?? ""));
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + linhas.map((l) => l.map(campo).join(";")).join("\r\n") + "\r\n";
}
