/**
 * Importação por planilha — lado do servidor: permissões, contexto (o que já existe NA EMPRESA DA
 * SESSÃO) e gravação em lotes. Só cria e atualiza: nunca apaga, nunca inativa, nunca reativa.
 */
import { mapasDosLocaisFora } from "@/lib/importacao/locais-fora-server";
import { randomUUID } from "node:crypto";
import { colisaoDeSku } from "@/lib/produtos/codigo-server";
import { encerrarConvitesAbertos } from "@/lib/acesso/convite-acesso";
import { conferirVaga } from "@/lib/assinatura/plano-da-empresa";
import type { MarcarSemCampo } from "@/lib/clientes/escolha-server";
import { gravarItensDoContrato } from "@/lib/contratos/itens-server";
import { itensDaCobranca } from "@/lib/contratos/itens";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { aplicarMudanca } from "@/lib/equipamento/mudanca-server";
import { nomesDoEquipamento, registrarAlteracaoEquipamento } from "@/lib/equipamento/historico-cadastro-server";
import { plural } from "@/lib/texto/plural";
import { pode, type Permissoes } from "@/lib/permissoes";
import { CADASTROS, type Requisito } from "@/lib/cadastros/registro";
import { ErroRefEmpresa, validarRefEmpresa } from "@/lib/ref-empresa";
import { chaveNome, resumoDasLinhas, type Analise, type ContextoImportacao, type LinhaAnalisada, type OpcaoRef } from "@/lib/importacao/motor";
import { APELIDOS_TIPO_EQUIPAMENTO, CAMPOS_FISCAIS_FORNECEDOR, chaveCodigo, chaveParecido, chavePlaca, custoEntra, IMPORTACOES, PERMISSOES_IMPORTACAO, refsDeUnidades, statusImportado, umAvisoPorCategoria, type EntidadeImportacao } from "@/lib/importacao/entidades";
import { CUSTOS_INICIAIS } from "@/lib/importacao/lotes-regras";
import { proximoNumero, reservarNumeros } from "@/lib/numeracao-server";
import { formatarDataHora, LABELS_TIPO_EQUIPAMENTO } from "@/lib/utils";
import { resolverTipoEquipamento } from "@/lib/tipo-equipamento";
import { proximoCodigoServico } from "@/lib/cadastros/codigos";
import { proximoCodigoProduto } from "@/lib/cadastros/codigos-server";
import { ErroEstoque, movimentar, type Movimentado } from "@/lib/estoque/servidor";
import { MUDA_O_CUSTO_MEDIO, ultimosCustos } from "@/lib/estoque/custo";
import { PREFIXO_CUSTO } from "@/lib/estoque/movimentacao-manual";
import { arred, PREFIXO_SALDO_INICIAL } from "@/lib/estoque/regras";
import { PAPEL_LOGIN_DO_APP, avisoOutrosColaboradores, loginDoAppDoColaborador, outrosColaboradoresComEmail, trocaDeEmailDoColaborador } from "@/lib/colaborador/login-vinculado";
import { emailDeLoginEmUso, emailDePortalEmUso, MSG_EMAIL_LOGIN_EM_USO, MSG_EMAIL_PORTAL_EM_USO, normalizarEmailLogin } from "@/lib/acesso/email-unico";
import { mapaDeClientes } from "@/lib/clientes/sem-documento";
import { clientesPeloNome } from "@/lib/clientes/por-nome";
import { ErroLinha, MSG_NADA_GRAVADO, textoComErros } from "@/lib/importacao/erro-linha";
import { conferirTrocaEmailDoLogin, MSG_EMAIL_DO_LOGIN_SEM_PERMISSAO, recusaEmailDoPainelNaFicha } from "@/lib/colaborador/perfil-do-login";
import { camposExigidos, faltandoNoCliente, SELECT_PREFERENCIAS_CLIENTE } from "@/lib/clientes/campos-obrigatorios";
import { temEndereco, type EnderecoPrincipal } from "@/lib/clientes/endereco-principal";
import { ErroConta } from "@/lib/financeiro/parcelas-server";
import { resumoLigadasAContrato } from "@/lib/importacao/receitas";
import { carregarContextoReceitas, gravarReceita, prepararReceitas, type PreparoReceitas } from "@/lib/importacao/receitas-server";
import { carregarContextoDespesas, gravarDespesa, prepararDespesas, type PreparoDespesas } from "@/lib/importacao/despesas-server";
import { aplicarPerfilFornecedor } from "@/lib/clientes/perfis-server";
import { registrarPrecos } from "@/lib/auditoria/trilha-server";
import { mudou } from "@/lib/auditoria/trilha";
import { BANCOS } from "@/lib/financeiro/bancos";
import { motivoSemPadrao } from "@/lib/financeiro/contas-financeiras";

export { PERMISSOES_IMPORTACAO };
export { PERMISSOES_EXPORTACAO } from "@/lib/importacao/entidades";

export function temRequisito(req: Requisito, permissoes: Permissoes, role?: string) {
  return !req || req.some(([m, a]) => pode(permissoes, m, a, role));
}

/** "Principal" escrito na planilha continua sendo o local principal, mesmo depois de ganhar o nome de verdade */
function principalPeloNome(mapa: Map<string, string>, us: readonly { id: string; clienteId: string; principal: boolean }[]) {
  const nome = chaveNome("Principal");
  for (const u of us) if (u.principal && !mapa.has(`${u.clienteId}|${nome}`)) mapa.set(`${u.clienteId}|${nome}`, u.id);
}

/** O lançamento que dá custo ao produto (lib/estoque/custo) */
const comCustoMedio = () => ({ custoUnitario: { not: null }, OR: [...MUDA_O_CUSTO_MEDIO] }) satisfies Prisma.MovimentacaoEstoqueWhereInput;

/** O que já existe na empresa (chaves de dedup → id) e as opções dos campos referenciados. */
export async function carregarContexto(
  entidade: EntidadeImportacao, empresaId: string, podeAtualizar: boolean, permitido?: ContextoImportacao["permitido"],
): Promise<ContextoImportacao> {
  const existentes = new Map<string, string>();
  const refs: Record<string, OpcaoRef[]> = {};
  const mapas: Record<string, Map<string, string>> = {};
  let noFrivo: ContextoImportacao["contas"];
  /** Clientes da empresa: documento (só dígitos), ou o nome de quem não tem documento → id; e o nome → documento */
  const clientesPorDoc = async () => {
    const [cs, fs] = await Promise.all([
      prisma.cliente.findMany({ where: { empresaId }, select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true } }),
      prisma.fornecedor.findMany({ where: { empresaId, documento: { not: null } }, select: { nome: true, documento: true } }),
    ]);
    mapas.clientes = mapaDeClientes(cs);
    // A planilha que só traz o nome do cliente (as do Field Control) também acha o cadastro
    const peloNome = clientesPeloNome(cs);
    mapas.clientesNome = peloNome.docs;
    mapas.clientesNomeAmbiguos = peloNome.ambiguos;
    // Para a linha com o documento de quem é só fornecedor dizer isso (e não "cliente não encontrado")
    mapas.fornecedoresPorDoc = new Map(fs.map((f) => [String(f.documento).replace(/\D/g, ""), f.nome]));
  };
  // id_sistema da planilha exportada: só os ids DESTA empresa casam
  const porId = (rs: { id: string }[]) => { for (const r of rs) existentes.set(`id:${r.id}`, r.id); };
  const porNome = (rs: { id: string; nome: string }[]) => { for (const r of rs) { const k = `nome:${chaveNome(r.nome)}`; if (!existentes.has(k)) existentes.set(k, r.id); } };
  const porCodigo = (rs: { id: string; codigo: string | number | null }[]) => { for (const r of rs) if (r.codigo != null) existentes.set(`cod:${r.codigo}`, r.id); };
  /** Chave que está em MAIS de um registro (CPF, placa, nome escritos de jeitos diferentes): nunca casa sozinha */
  const unicas = (pares: [string, string][]) => {
    const ids = new Map<string, Set<string>>();
    for (const [k, id] of pares) ids.set(k, (ids.get(k) ?? new Set()).add(id));
    mapas.ambiguas = new Map();
    for (const [k, s] of ids) {
      if (s.size === 1) existentes.set(k, [...s][0]);
      else mapas.ambiguas.set(k, String(s.size));
    }
  };
  switch (entidade) {
    case "clientes": {
      const [cs, tabelas, fs] = await Promise.all([
        prisma.cliente.findMany({ where: { empresaId }, select: { id: true, nome: true, cpfCnpj: true } }),
        prisma.tabelaPreco.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
        prisma.fornecedor.findMany({ where: { empresaId, documento: { not: null } }, select: { nome: true, documento: true } }),
      ]);
      // Quem é só fornecedor não vira cliente pela planilha sem a coluna perfil dizer "Cliente e fornecedor"
      mapas.fornecedoresPorDoc = new Map(fs.map((f) => [String(f.documento).replace(/\D/g, ""), f.nome]));
      porId(cs);
      // O cadastro guarda o documento formatado: a dedup compara só os dígitos
      for (const c of cs) if (c.cpfCnpj) existentes.set(`doc:${c.cpfCnpj.replace(/\D/g, "")}`, c.id);
      // Linha sem documento: vale o nome, desde que seja de um cliente só
      unicas(cs.map((c) => [`nome:${chaveNome(c.nome)}`, c.id]));
      // O mesmo nome com outro documento: o CPF/CNPJ corrigido no sistema anterior duplicaria o cliente
      mapas.clientesPorNome = new Map();
      for (const c of cs) if (c.cpfCnpj) { const k = chaveNome(c.nome); if (!mapas.clientesPorNome.has(k)) mapas.clientesPorNome.set(k, `${c.nome}|${c.cpfCnpj}`); }
      refs.tabela_preco = tabelas.map((t) => ({ valor: t.id, rotulo: t.nome }));
      break;
    }
    case "unidades": {
      await clientesPorDoc();
      const us = await prisma.unidade.findMany({ where: { empresaId }, select: { id: true, nome: true, clienteId: true } });
      porId(us);
      mapas.unidadeDoCliente = new Map(us.map((u) => [u.id, u.clienteId]));
      for (const u of us) { const k = `un:${u.clienteId}|${chaveNome(u.nome)}`; if (!existentes.has(k)) existentes.set(k, u.id); }
      break;
    }
    case "contatos": {
      await clientesPorDoc();
      const cs = await prisma.contatoCliente.findMany({ where: { empresaId }, select: { id: true, nome: true, email: true, clienteId: true } });
      porId(cs);
      mapas.contatoDoCliente = new Map(cs.map((c) => [c.id, c.clienteId]));
      for (const c of cs) {
        if (c.email) { const k = `ctmail:${c.clienteId}|${c.email.trim().toLowerCase()}`; if (!existentes.has(k)) existentes.set(k, c.id); }
        const k = `ctnome:${c.clienteId}|${chaveNome(c.nome)}`; if (!existentes.has(k)) existentes.set(k, c.id);
      }
      break;
    }
    case "equipamentos": {
      await clientesPorDoc();
      const [us, tipos, eqs] = await Promise.all([
        prisma.unidade.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true, clienteId: true, principal: true } }),
        prisma.tipoEquipamentoCustom.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true, chaveEnum: true }, orderBy: { nome: "asc" } }),
        prisma.equipamento.findMany({
          where: { empresaId },
          select: { id: true, numeroSerie: true, patrimonio: true, marca: true, modelo: true, capacidade: true, localizacao: true, ativo: true, unidadeId: true, unidade: { select: { clienteId: true } } },
        }),
      ]);
      // Unidade pelo nome no cliente; "*principal" = a unidade principal do cliente
      mapas.unidades = new Map();
      for (const u of us) {
        const k = `${u.clienteId}|${chaveNome(u.nome)}`;
        if (!mapas.unidades.has(k)) mapas.unidades.set(k, u.id);
        if (u.principal) mapas.unidades.set(`${u.clienteId}|*principal`, u.id);
      }
      principalPeloNome(mapas.unidades, us);
      // Tipos: os personalizados ativos da empresa primeiro; o tipo do sistema que um deles já representa
      // (chaveEnum) não repete — os apelidos dele passam para o personalizado
      const cobertos = new Set(tipos.map((t) => t.chaveEnum).filter(Boolean) as string[]);
      refs.tipo = [
        ...tipos.map((t) => ({ valor: `c:${t.id}`, rotulo: t.nome, aceitos: t.chaveEnum ? [t.chaveEnum, LABELS_TIPO_EQUIPAMENTO[t.chaveEnum] ?? "", ...(APELIDOS_TIPO_EQUIPAMENTO[t.chaveEnum] ?? [])].filter(Boolean) : [] })),
        ...Object.entries(LABELS_TIPO_EQUIPAMENTO).filter(([k]) => !cobertos.has(k)).map(([k, rotulo]) => ({ valor: `e:${k}`, rotulo, aceitos: [k, ...(APELIDOS_TIPO_EQUIPAMENTO[k] ?? [])] })),
      ];
      porId(eqs);
      mapas.equipamentoDoCliente = new Map(eqs.map((e) => [e.id, e.unidade.clienteId]));
      mapas.unidadeDoEquipamento = new Map(eqs.map((e) => [e.id, e.unidadeId]));
      // Série e patrimônio: repetidos em mais de um equipamento ficam "ambíguos" (nunca casam sozinhos)
      const contagem = new Map<string, string[]>();
      for (const e of eqs)
        for (const k of [e.numeroSerie?.trim() && `serie:${chaveCodigo(e.numeroSerie)}`, e.patrimonio?.trim() && `pat:${chaveCodigo(e.patrimonio)}`])
          if (k) contagem.set(k, [...(contagem.get(k) ?? []), e.id]);
      mapas.ambiguas = new Map();
      for (const [k, ids] of contagem) {
        if (ids.length === 1) existentes.set(k, ids[0]);
        else mapas.ambiguas.set(k, String(ids.length));
      }
      // Possíveis duplicados (só os ATIVOS): mesmo cliente, unidade, marca, modelo e capacidade
      const parecidos = new Map<string, string[]>();
      for (const e of eqs) {
        if (!e.ativo) continue;
        const k = chaveParecido(e.unidade.clienteId, e.unidadeId, e.marca, e.modelo, e.capacidade);
        const desc = `${e.marca} ${e.modelo}${e.capacidade ? ` ${e.capacidade}` : ""}${e.localizacao ? ` (${e.localizacao})` : ""}${e.numeroSerie ? `, série ${e.numeroSerie}` : ", sem série"}`;
        parecidos.set(k, [...(parecidos.get(k) ?? []), desc]);
      }
      // Em ordem alfabética: o relatório sai sempre igual, seja qual for a ordem do banco
      mapas.parecidos = new Map([...parecidos].map(([k, ds]) => { ds.sort((a, b) => a.localeCompare(b, "pt-BR")); return [k, ds.length > 3 ? `${ds.slice(0, 3).join("; ")} e mais ${ds.length - 3}` : ds.join("; ")]; }));
      break;
    }
    case "fornecedores": {
      const [fs, cs] = await Promise.all([
        prisma.fornecedor.findMany({ where: { empresaId }, select: { id: true, nome: true, documento: true } }),
        prisma.cliente.findMany({ where: { empresaId, cpfCnpj: { not: null }, fornecedor: null }, select: { id: true, nome: true, cpfCnpj: true } }),
      ]);
      // O cliente de mesmo documento que ainda não é fornecedor: a linha se liga a ele, sem virar um segundo cadastro
      mapas.clientesPorDoc = new Map(cs.map((c) => [String(c.cpfCnpj).replace(/\D/g, ""), c.id]));
      mapas.nomesPorCliente = new Map(cs.map((c) => [c.id, c.nome]));
      porId(fs);
      for (const f of fs) if (f.documento) existentes.set(`doc:${f.documento}`, f.id);
      porNome(fs);
      break;
    }
    case "servicos": { const ss = await prisma.servico.findMany({ where: { empresaId }, select: { id: true, nome: true, codigo: true } }); porId(ss); porCodigo(ss); porNome(ss); break; }
    case "produtos": {
      // As unidades de medida da empresa; o apelido ("caixa", "pç") continua valendo para as padrão
      // (a prévia só lê: a empresa que ainda não abriu o cadastro usa as padrão)
      const unidades = await prisma.unidadeMedida.findMany({ where: { empresaId, ativo: true }, orderBy: { criadoEm: "asc" }, select: { sigla: true, nome: true } });
      if (unidades.length) refs.unidade = refsDeUnidades(unidades);
      const categorias = await prisma.categoriaProduto.findMany({ where: { empresaId }, orderBy: { nome: "asc" }, select: { id: true, nome: true, ativo: true } });
      refs.categoriaProduto = categorias.filter((c) => c.ativo).map((c) => ({ valor: c.id, rotulo: c.nome }));
      const ativas = new Set(refs.categoriaProduto.map((c) => chaveNome(c.rotulo)));
      mapas.categoriasInativas = new Map(categorias.filter((c) => !c.ativo && !ativas.has(chaveNome(c.nome))).map((c) => [chaveNome(c.nome), c.id]));
      const ps = await prisma.produto.findMany({ where: { empresaId }, select: { id: true, nome: true, codigo: true, sku: true, codigoOrigem: true } });
      porId(ps); porCodigo(ps); porNome(ps);
      // O código do sistema anterior (codigo_origem): a 2ª importação da mesma planilha acha o produto por ele
      for (const p of ps) if (p.codigoOrigem) { const k = `orig:${chaveNome(p.codigoOrigem)}`; if (!existentes.has(k)) existentes.set(k, p.id); }
      // O Código (SKU) da empresa: acha o produto e não se repete (o número à vista de quem não tem SKU também conta)
      mapas.skus = new Map(ps.filter((p) => !p.sku && p.codigo != null).map((p) => [String(p.codigo), p.id]));
      for (const p of ps) if (p.sku) { mapas.skus.set(p.sku.toLowerCase(), p.id); existentes.set(`sku:${p.sku.toLowerCase()}`, p.id); }
      break;
    }
    case "estoque": {
      const [ps, movs, comCusto, iniciais] = await Promise.all([
        prisma.produto.findMany({ where: { empresaId }, select: { id: true, nome: true, codigo: true, sku: true, codigoOrigem: true, saldo: true, controlaEstoque: true, ativo: true } }),
        prisma.movimentacaoEstoque.groupBy({ by: ["produtoId"], where: { empresaId }, _count: { _all: true } }),
        prisma.movimentacaoEstoque.groupBy({ by: ["produtoId"], where: { empresaId, ...comCustoMedio() }, _count: { _all: true } }),
        prisma.movimentacaoEstoque.findMany({ where: { empresaId, refId: { startsWith: PREFIXO_SALDO_INICIAL } }, select: { produtoId: true, data: true, usuario: { select: { nome: true } } } }),
      ]);
      const inicial = new Map(iniciais.map((m) => [m.produtoId, m]));
      porId(ps); porCodigo(ps);
      // Virada: o código do sistema anterior (guardado pela planilha de produtos) também acha o produto; repetido = não casa
      unicas([
        ...ps.map((p): [string, string] => [`nome:${chaveNome(p.nome)}`, p.id]),
        ...ps.filter((p) => p.codigoOrigem).map((p): [string, string] => [`orig:${chaveNome(p.codigoOrigem!)}`, p.id]),
        ...ps.filter((p) => p.sku).map((p): [string, string] => [`sku:${p.sku!.toLowerCase()}`, p.id]),
      ]);
      mapas.saldos = new Map(ps.map((p) => [p.id, String(arred(Number(p.saldo)))]));
      mapas.semControle = new Map(ps.filter((p) => !p.controlaEstoque).map((p) => [p.id, "1"]));
      mapas.inativos = new Map(ps.filter((p) => !p.ativo).map((p) => [p.id, "1"]));
      // Quem já tem custo médio não muda: o aviso da linha. Enquanto o custo é só o da planilha, diz também de quem e de quando é
      mapas.comCusto = new Map(comCusto.map((m) => {
        const i = m._count._all === 1 ? inicial.get(m.produtoId) : undefined;
        return [m.produtoId, i ? `O custo médio não muda: é o Saldo inicial importado${i.usuario ? ` por ${i.usuario.nome}` : ""} em ${formatarDataHora(i.data)}.` : "O produto já tem custo médio, e ele não muda."];
      }));
      mapas.comMovimento = new Map(movs.map((m) => [m.produtoId, String(m._count._all)]));
      break;
    }
    case "colaboradores": {
      const [ts, cargos, tiposOs] = await Promise.all([
        prisma.tecnico.findMany({ where: { empresaId }, select: { id: true, cpf: true, tipo: true, tipoEquipe: true, crea: true } }),
        prisma.cargo.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
        prisma.tipoOs.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
      ]);
      refs.tipoOs = tiposOs.map((t) => ({ valor: t.id, rotulo: t.nome }));
      porId(ts);
      // O cadastro guarda o CPF como foi digitado: compara só os dígitos
      unicas(ts.map((t) => [`cpf:${t.cpf.replace(/\D/g, "")}`, t.id]));
      // Função, equipe e CREA de hoje: a planilha que muda só uma das colunas fica coerente com o resto (PJ4.2)
      mapas.tipoColaborador = new Map(ts.map((t) => [t.id, t.tipo]));
      mapas.equipeColaborador = new Map(ts.map((t) => [t.id, t.tipoEquipe]));
      mapas.creaColaborador = new Map(ts.filter((t) => t.crea?.trim()).map((t) => [t.id, "1"]));
      refs.cargo = cargos.filter((c) => c.ativo).map((c) => ({ valor: c.id, rotulo: c.nome }));
      // Inativo não é recriado: o nome do inativo (sem um ativo igual) vira erro na linha
      const ativos = new Set(refs.cargo.map((c) => chaveNome(c.rotulo)));
      mapas.cargosInativos = new Map(cargos.filter((c) => !c.ativo && !ativos.has(chaveNome(c.nome))).map((c) => [chaveNome(c.nome), c.id]));
      break;
    }
    case "contratos":
    case "pmocs": {
      await clientesPorDoc();
      const us = await prisma.unidade.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true, clienteId: true, principal: true } });
      mapas.unidades = new Map();
      for (const u of us) {
        const k = `${u.clienteId}|${chaveNome(u.nome)}`;
        if (!mapas.unidades.has(k)) mapas.unidades.set(k, u.id);
        if (u.principal) mapas.unidades.set(`${u.clienteId}|*principal`, u.id);
      }
      principalPeloNome(mapas.unidades, us);
      Object.assign(mapas, await mapasDosLocaisFora(empresaId, entidade, new Map(us.map((x) => [x.id, x.nome]))));
      if (entidade === "contratos") {
        const servicos = await prisma.servico.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true, codigo: true }, orderBy: { nome: "asc" } });
        refs.servico = servicos.map((s) => ({ valor: s.id, rotulo: s.nome, aceitos: s.codigo ? [s.codigo] : [] }));
        // A planilha só cadastra: o número que já existe vira erro na linha
        const cs = await prisma.contrato.findMany({
          where: { empresaId },
          select: { id: true, numero: true, clienteId: true, tipo: true, status: true, periodicidade: true, intervaloMeses: true, valorMensal: true, dataInicio: true, dataFim: true, diaVencimento: true,
            formaPagamento: true, servicoId: true, unidades: { select: { unidadeId: true } } },
        });
        // O contrato como está no Frivo: a linha igual fica de fora, a diferente diz o que mudou (lib/importacao/comparar)
        mapas.contratosNoFrivo = new Map();
        mapas.contratosParecidos = new Map(cs.map((c) => [`${c.clienteId}|${c.tipo}|${c.dataInicio.toISOString().slice(0, 10)}`, c.numero]));
        for (const c of cs) {
          const k = `num:${c.numero.trim().toUpperCase()}`;
          existentes.set(k, c.id);
          mapas.contratosNoFrivo.set(k, JSON.stringify({
            clienteId: c.clienteId, tipo: c.tipo, status: c.status, periodicidade: c.periodicidade, intervaloMeses: c.intervaloMeses,
            valorMensal: c.valorMensal === null ? null : Number(c.valorMensal), dataInicio: c.dataInicio.toISOString().slice(0, 10),
            dataFim: c.dataFim ? c.dataFim.toISOString().slice(0, 10) : null, diaVencimento: c.diaVencimento,
            formaPagamento: c.formaPagamento, servicoId: c.servicoId, unidadeIds: c.unidades.map((u) => u.unidadeId),
          }));
        }
      } else {
        const [ps, eqs] = await Promise.all([
          prisma.pmoc.findMany({ where: { empresaId }, select: { id: true, nome: true, unidadeId: true } }),
          // Equipamentos ATIVOS do cliente, pela série (a mesma regra da tela do PMOC)
          prisma.equipamento.findMany({ where: { empresaId, ativo: true, numeroSerie: { not: null } }, select: { id: true, numeroSerie: true, unidade: { select: { clienteId: true } } } }),
        ]);
        for (const pm of ps) existentes.set(`pmoc:${pm.unidadeId}|${chaveNome(pm.nome)}`, pm.id);
        const porSerie = new Map<string, string[]>();
        for (const e of eqs) {
          if (!e.numeroSerie?.trim()) continue;
          const k = `${e.unidade.clienteId}|serie:${chaveCodigo(e.numeroSerie)}`;
          porSerie.set(k, [...(porSerie.get(k) ?? []), e.id]);
        }
        mapas.series = new Map([...porSerie].filter(([, ids]) => ids.length === 1).map(([k, ids]) => [k, ids[0]]));
        mapas.seriesAmbiguas = new Map([...porSerie].filter(([, ids]) => ids.length > 1).map(([k, ids]) => [k, String(ids.length)]));
      }
      break;
    }
    case "receitas": {
      noFrivo = await carregarContextoReceitas(empresaId, existentes, refs, mapas, permitido);
      break;
    }
    // Mudança de sistema: o plano de categorias, os centros de custo e as contas financeiras com o saldo inicial
    case "categorias-financeiras": {
      const cs = await prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, tipo: true, grupo: true } });
      mapas.gruposCategoria = new Map();
      mapas.categoriasPorNome = new Map();
      mapas.categoriasSemTipo = new Map(cs.flatMap((c) => (!c.grupo && !c.tipo ? [[c.id, c.nome] as const] : [])));
      for (const c of cs) {
        const k = chaveNome(c.nome);
        if (c.grupo) { if (c.tipo) mapas.gruposCategoria.set(`${c.tipo}|${k}`, c.id); continue; }
        // "A classificar" (sem tipo) casa dos dois lados, como no seletor
        for (const t of c.tipo ? [c.tipo] : ["RECEITA", "DESPESA"]) if (!existentes.has(`cat:${t}|${k}`)) existentes.set(`cat:${t}|${k}`, c.id);
        if (c.tipo && !mapas.categoriasPorNome.has(k)) mapas.categoriasPorNome.set(k, c.tipo);
      }
      break;
    }
    case "centros-custo": {
      const cs = await prisma.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true, codigo: true, ativo: true } });
      porNome(cs);
      mapas.centrosInativos = new Map(cs.filter((c) => !c.ativo).map((c) => [c.id, c.nome]));
      mapas.centrosPorCodigo = new Map(cs.filter((c) => c.codigo).map((c) => [c.codigo!, chaveNome(c.nome)]));
      break;
    }
    case "contas-bancarias": {
      const contas = await prisma.contaBancaria.findMany({ where: { empresaId }, select: { id: true, nome: true, tipo: true, ativo: true, padrao: true } });
      porNome(contas);
      mapas.contaSemPadrao = new Map(contas.flatMap((c) => { const m = c.padrao ? null : motivoSemPadrao(c); return m ? [[c.id, m]] : []; }));
      mapas.bancos = new Map(BANCOS.map((b) => [b.codigo, b.nome]));
      mapas.bancosPorNome = new Map(BANCOS.map((b) => [chaveNome(b.nome), b.codigo]));
      break;
    }
    case "despesas": {
      noFrivo = await carregarContextoDespesas(empresaId, existentes, refs, mapas, permitido);
      break;
    }
    case "veiculos": {
      const [vs, ts] = await Promise.all([
        prisma.veiculo.findMany({ where: { empresaId }, select: { id: true, placa: true } }),
        prisma.tecnico.findMany({ where: { empresaId }, select: { id: true, cpf: true } }),
      ]);
      porId(vs);
      unicas(vs.map((v) => [`placa:${chavePlaca(v.placa)}`, v.id]));
      // Responsável pelo CPF (só os dígitos); CPF em dois colaboradores não decide sozinho
      const porCpf = new Map<string, string[]>();
      for (const t of ts) { const k = `cpf:${t.cpf.replace(/\D/g, "")}`; porCpf.set(k, [...(porCpf.get(k) ?? []), t.id]); }
      mapas.colaboradores = new Map([...porCpf].filter(([, ids]) => ids.length === 1).map(([k, ids]) => [k, ids[0]]));
      mapas.colaboradoresAmbiguos = new Map([...porCpf].filter(([, ids]) => ids.length > 1).map(([k, ids]) => [k, String(ids.length)]));
      break;
    }
  }
  const exportadas = entidade === "contratos" || entidade === "pmocs" ? await linhasExportadas(entidade, empresaId, refs) : undefined;
  return { existentes, refs, podeAtualizar, permitido, mapas, exportadas, contas: noFrivo, atuais: podeAtualizar ? await valoresAtuais(entidade, empresaId, refs) : undefined };
}

/**
 * As colunas de cada registro como a exportação escreve (id → coluna → texto), para a importação saber o que mudou.
 * O estoque fica de fora: a linha dele não edita o cadastro, leva o saldo à quantidade contada.
 */
async function valoresAtuais(entidade: EntidadeImportacao, empresaId: string, refs: Record<string, OpcaoRef[]>) {
  if (entidade === "estoque") return undefined;
  const def = IMPORTACOES[entidade];
  return new Map((await carregarExportacao(entidade, empresaId)).map((r) => [String(r.id), def.exportar(r, refs)]));
}

/** Contratos e PMOC: as linhas como a exportação as escreve, pela chave delas (a planilha não tem id_sistema) */
async function linhasExportadas(entidade: "contratos" | "pmocs", empresaId: string, refs: Record<string, OpcaoRef[]>) {
  const def = IMPORTACOES[entidade];
  const por = new Map<string, Record<string, string>[]>();
  for (const r of await carregarExportacao(entidade, empresaId)) {
    const linha = def.exportar(r, refs);
    const k = def.chaveExportada!(linha);
    if (k) por.set(k, [...(por.get(k) ?? []), linha]);
  }
  return por;
}

/** Uma página da exportação (o backup da empresa lê em lotes, por id, para não carregar tudo na memória). */
export interface PaginaExportacao { depoisDe?: string | null; take: number }

/**
 * Registros DA EMPRESA para a planilha exportada (ativos e inativos). Sem `pagina`: todos, na ordem da lista
 * (o download de um cadastro). Com `pagina`: um lote em ordem de id, depois de `depoisDe` (o backup da empresa,
 * lib/exportacao) — os mesmos campos, então a mesma planilha.
 */
export async function carregarExportacao(entidade: EntidadeImportacao, empresaId: string, o: { verCusto?: boolean; semCpf?: boolean; pagina?: PaginaExportacao } = {}): Promise<Record<string, unknown>[]> {
  const pg = o.pagina;
  /** O filtro da empresa (sempre) + o "depois de" da página */
  const onde = <T extends Record<string, unknown>>(extra?: T) => ({ empresaId, ...(extra ?? {}), ...(pg?.depoisDe ? { id: { gt: pg.depoisDe } } : {}) });
  /** Na página, a ordem é por id (o cursor) */
  const porId = { id: "asc" as const };
  const take = pg?.take;
  switch (entidade) {
    case "clientes": return prisma.cliente.findMany({ where: onde(), include: { tabelaPreco: { select: { nome: true } } }, orderBy: pg ? porId : [{ nome: "asc" }, { id: "asc" }], take });
    case "unidades": return prisma.unidade.findMany({
      where: onde(), include: { cliente: { select: { cpfCnpj: true, nome: true } } },
      orderBy: pg ? porId : [{ cliente: { nome: "asc" } }, { principal: "desc" }, { nome: "asc" }, { id: "asc" }], take,
    });
    case "equipamentos": return prisma.equipamento.findMany({
      where: onde(), include: { tipoEquipamento: { select: { nome: true } }, unidade: { select: { nome: true, principal: true, cliente: { select: { cpfCnpj: true, nome: true } } } } },
      orderBy: pg ? porId : [{ unidade: { cliente: { nome: "asc" } } }, { unidade: { nome: "asc" } }, { marca: "asc" }, { id: "asc" }], take,
    }) as unknown as Promise<Record<string, unknown>[]>;
    case "contatos": return prisma.contatoCliente.findMany({
      where: onde(), select: { id: true, nome: true, cargo: true, tipo: true, email: true, telefone: true, whatsapp: true, principal: true, cliente: { select: { cpfCnpj: true, nome: true } } },
      orderBy: pg ? porId : [{ cliente: { nome: "asc" } }, { principal: "desc" }, { nome: "asc" }, { id: "asc" }], take,
    }) as unknown as Promise<Record<string, unknown>[]>;
    case "fornecedores": return prisma.fornecedor.findMany({ where: onde(), orderBy: pg ? porId : [{ nome: "asc" }, { id: "asc" }], take });
    case "servicos": return prisma.servico.findMany({ where: onde(), orderBy: pg ? porId : [{ codigo: "asc" }, { nome: "asc" }, { id: "asc" }], take });
    case "produtos": return prisma.produto.findMany({ where: onde(), include: { categoriaProduto: { select: { nome: true } } }, orderBy: pg ? porId : [{ codigo: "asc" }, { nome: "asc" }, { id: "asc" }], take });
    case "estoque": {
      // Os produtos que controlam estoque (ativos), com o saldo; o último custo só para quem vê custo
      const ps = await prisma.produto.findMany({
        where: onde({ controlaEstoque: true, ativo: true }), select: { id: true, codigo: true, nome: true, saldo: true },
        orderBy: pg ? porId : [{ codigo: "asc" }, { nome: "asc" }, { id: "asc" }], take,
      });
      const custos = o.verCusto ? await ultimosCustos(empresaId, ps.map((p) => p.id)) : new Map<string, number>();
      return ps.map((p) => ({ ...p, saldo: arred(Number(p.saldo)), ultimoCusto: custos.get(p.id) ?? null }));
    }
    case "colaboradores": return prisma.tecnico.findMany({
      where: onde(), orderBy: pg ? porId : [{ nome: "asc" }, { id: "asc" }], take,
      // Nunca salário, dados bancários ou documentos pessoais: só as colunas da planilha
      select: { id: true, nome: true, cpf: true, telefone: true, email: true, tipo: true, tipoEquipe: true, cargoId: true, cargo: { select: { nome: true } }, crea: true, endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true, observacoes: true,
        competencias: { where: { ativo: true }, select: { nome: true }, orderBy: { nome: "asc" } } },
    });
    case "contratos": return prisma.contrato.findMany({
      where: onde(), orderBy: pg ? porId : [{ numero: "asc" }, { id: "asc" }], take,
      select: {
        id: true, numero: true, tipo: true, status: true, dataInicio: true, dataFim: true, valorMensal: true, periodicidade: true, intervaloMeses: true, diaVencimento: true, diaFaturamento: true,
        formaPagamento: true, descricaoServicos: true, artNumero: true, observacoes: true, servico: { select: { nome: true } }, cliente: { select: { cpfCnpj: true, nome: true } },
        unidades: { where: { unidade: { empresaId } }, select: { unidade: { select: { nome: true } } }, orderBy: { unidade: { nome: "asc" } } },
      },
    }) as unknown as Promise<Record<string, unknown>[]>;
    // Plano excluído (ativo = false) não sai
    case "pmocs": return prisma.pmoc.findMany({
      where: onde({ ativo: true }), orderBy: pg ? porId : [{ cliente: { nome: "asc" } }, { nome: "asc" }, { id: "asc" }], take,
      select: {
        id: true, nome: true, dataInicio: true, dataExpiracao: true, rtNome: true, rtCrea: true, artNumero: true, descricao: true,
        cliente: { select: { cpfCnpj: true, nome: true } }, unidade: { select: { nome: true, principal: true } },
        equipamentos: { where: { equipamento: { empresaId } }, select: { equipamento: { select: { numeroSerie: true } } }, orderBy: { equipamento: { numeroSerie: "asc" } } },
      },
    }) as unknown as Promise<Record<string, unknown>[]>;
    // Receitas: a planilha só lança (a lista de Contas a receber tem o Exportar dela)
    case "receitas":
    // Despesas: idem (a lista de Contas a pagar tem o Exportar dela)
    case "despesas": return [];
    case "categorias-financeiras": return prisma.categoriaFinanceira.findMany({
      where: { ...onde(), grupo: false }, orderBy: pg ? porId : [{ tipo: "asc" }, { nome: "asc" }, { id: "asc" }], take, select: { id: true, nome: true, tipo: true, grupoPai: { select: { nome: true } } },
    }) as unknown as Promise<Record<string, unknown>[]>;
    case "centros-custo": return prisma.centroCusto.findMany({ where: onde(), orderBy: pg ? porId : [{ nome: "asc" }, { id: "asc" }], take });
    // Conta sem tipo (de antes do cadastro com tipo) sai também: no banco, "diferente de cartão" sozinho a deixaria de fora
    case "contas-bancarias": return prisma.contaBancaria.findMany({ where: { ...onde(), OR: [{ tipo: null }, { tipo: { not: "CARTAO_CREDITO" } }] }, orderBy: pg ? porId : [{ nome: "asc" }, { id: "asc" }], take });
    case "veiculos": return prisma.veiculo.findMany({
      where: onde(), orderBy: pg ? porId : [{ placa: "asc" }, { id: "asc" }], take,
      select: { id: true, placa: true, modelo: true, marca: true, ano: true, anoModelo: true, tipo: true, combustivel: true, cor: true, chassi: true, renavam: true, quilometragemAtual: true, observacoes: true, ...(!o.semCpf && { responsavel: { select: { cpf: true } } }) },
    }) as unknown as Promise<Record<string, unknown>[]>;
  }
}

type Delegate = {
  create: (a: { data: Record<string, unknown> }) => Promise<unknown>;
  updateMany: (a: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<{ count: number }>;
  count: (a: { where: Record<string, unknown> }) => Promise<number>;
};
const MODELO: Record<EntidadeImportacao, string> = {
  clientes: "cliente", unidades: "unidade", contatos: "contatoCliente", equipamentos: "equipamento", fornecedores: "fornecedor", servicos: "servico", produtos: "produto",
  estoque: "produto", colaboradores: "tecnico", veiculos: "veiculo", contratos: "contrato", pmocs: "pmoc", receitas: "contaReceber", despesas: "contaPagar",
  "categorias-financeiras": "categoriaFinanceira", "centros-custo": "centroCusto", "contas-bancarias": "contaBancaria",
};
const tabela = (e: EntidadeImportacao, db: Tx) => (db as unknown as Record<string, Delegate>)[MODELO[e]];
const semIndefinidos = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/* ───────── PJ4.2 (item 15): e-mail único, como na ficha ───────── */

/** Quem importa (papel e permissões da sessão): a troca do e-mail de um login do app depende dele (SEG-02) */
export type AtorDaImportacao = { role?: string; permissoes: Permissoes };

/** O e-mail mudou (sem diferença de maiúsculas e espaços)? Vazio na planilha não muda nada (não apaga). */
export const emailMudou = (atual: string | null | undefined, novo: unknown) => {
  const n = normalizarEmailLogin(typeof novo === "string" ? novo : null);
  return !!n && n !== normalizarEmailLogin(atual);
};

/** Por que o e-mail desta linha não pode ser gravado (null = pode). Lê o cadastro de hoje. */
async function erroDeEmailUnico(entidade: EntidadeImportacao, l: LinhaAnalisada, empresaId: string, ator: AtorDaImportacao | null): Promise<string | null> {
  const novo = l.dados?.email;
  if (typeof novo !== "string") return null;
  // Varredura 22/12: colaborador novo com o e-mail de um login do painel, a mesma trava da ficha
  if (l.status === "criar" && entidade === "colaboradores") {
    const doPainel = await recusaEmailDoPainelNaFicha(empresaId, ator, { emailNovo: novo });
    return doPainel ? `email: ${doPainel}` : null;
  }
  if (l.status !== "atualizar" || !l.existenteId) return null;
  if (entidade === "colaboradores") {
    const t = await prisma.tecnico.findFirst({ where: { id: l.existenteId, empresaId }, select: { email: true } });
    if (!t || !emailMudou(t.email, novo)) return null;
    const doPainel = await recusaEmailDoPainelNaFicha(empresaId, ator, { emailAntigo: t.email, emailNovo: novo });
    if (doPainel) return `email: ${doPainel}`;
    // Só o login do APP ligado a este colaborador muda junto (lib/colaborador/login-vinculado)
    const { login } = await loginDoAppDoColaborador(prisma, empresaId, l.existenteId, t.email);
    if (!login) return null;
    // SEG-02: trocar o e-mail do login é dar o acesso (a mesma trava da ficha); sem quem importa, recusa
    const recusa = ator ? await conferirTrocaEmailDoLogin(empresaId, ator, login.id) : MSG_EMAIL_DO_LOGIN_SEM_PERMISSAO;
    if (recusa) return `email: ${recusa}`;
    return (await emailDeLoginEmUso(novo, login.id)) ? `email: ${MSG_EMAIL_LOGIN_EM_USO}` : null;
  }
  if (entidade === "contatos") {
    const c = await prisma.contatoCliente.findFirst({ where: { id: l.existenteId, empresaId }, select: { email: true, senha: true } });
    if (!c?.senha || !emailMudou(c.email, novo)) return null;
    return (await emailDePortalEmUso(novo, l.existenteId)) ? `email: ${MSG_EMAIL_PORTAL_EM_USO}` : null;
  }
  return null;
}

/**
 * A mesma checagem da ficha, na PRÉVIA (e de novo no confirmar, que reanalisa o arquivo): trocar o e-mail de um
 * colaborador que tem login exige que o novo não seja login de outro usuário do Frivo (a gravação troca o login
 * junto); trocar o de um contato com acesso ao portal exige que não seja acesso de outro contato. Linhas novas não
 * têm login nem portal (a planilha não cria acesso). A linha que não passa vira erro, e o resumo é refeito.
 */
export async function conferirEmailsUnicos(entidade: EntidadeImportacao, analise: Analise, empresaId: string, ator: AtorDaImportacao | null = null): Promise<Analise> {
  if (entidade !== "colaboradores" && entidade !== "contatos") return analise;
  if (entidade === "colaboradores") await avisosDeEmailDeColaborador(analise, empresaId);
  const candidatas = analise.linhas.filter((l) => (l.status === "atualizar" || (l.status === "criar" && entidade === "colaboradores")) && typeof l.dados?.email === "string");
  if (!candidatas.length && entidade !== "colaboradores") return analise;
  const erros = await Promise.all(candidatas.map((l) => erroDeEmailUnico(entidade, l, empresaId, ator)));
  candidatas.forEach((l, i) => {
    const e = erros[i];
    if (e) Object.assign(l, { status: "erro" as const, erros: [e], dados: undefined, existenteId: undefined, chave: undefined, avisos: undefined });
  });
  const ls = analise.linhas;
  analise.resumo = resumoDasLinhas(ls);
  return analise;
}

/**
 * CF-01: os campos que a empresa exige no cadastro de clientes (Configurações › Cadastro de clientes), com o endereço, valem na planilha: a linha
 * que CRIA um cliente sem um deles vira erro, já na prévia. A linha que atualiza só grava o que veio preenchido (nunca
 * apaga um campo), então não é cobrada.
 */
export async function conferirObrigatoriosCliente(entidade: EntidadeImportacao, analise: Analise, empresaId: string): Promise<Analise> {
  if (entidade !== "clientes") return analise;
  const prefs = await prisma.configuracao.findUnique({ where: { empresaId }, select: { clienteExigirUnidade: true, ...SELECT_PREFERENCIAS_CLIENTE } });
  if (!prefs?.clienteExigirUnidade && !camposExigidos(prefs).size) return analise;
  let mudou = false;
  for (const l of analise.linhas) {
    if (l.status !== "criar") continue;
    const faltando = Object.keys(faltandoNoCliente(prefs, l.dados ?? {}));
    // "Exigir pelo menos um endereço": a rua, o CEP ou a cidade da linha (é o que vira o local Principal)
    if (prefs?.clienteExigirUnidade && !temEndereco((l.dados ?? {}) as EnderecoPrincipal)) faltando.push("endereco");
    if (!faltando.length) continue;
    Object.assign(l, { status: "erro" as const, erros: faltando.map((c) => `${c}: obrigatório nas preferências da empresa.`), dados: undefined, existenteId: undefined, chave: undefined, avisos: undefined });
    mudou = true;
  }
  if (mudou) analise.resumo = resumoDasLinhas(analise.linhas);
  return analise;
}


/**
 * Colaboradores: os avisos de e-mail na prévia, como na ficha — o e-mail que já é de outro colaborador do cadastro e o
 * login do painel que NÃO muda junto (lib/colaborador/login-vinculado). Não recusa. (O mesmo e-mail em duas linhas da
 * planilha já é erro: emailRepetidoNaPlanilha.)
 */
async function avisosDeEmailDeColaborador(analise: Analise, empresaId: string) {
  for (const l of analise.linhas) {
    const e = normalizarEmailLogin(l.dados?.email as string | undefined);
    if (!e || (l.status !== "criar" && l.status !== "atualizar")) continue;
    let avisos: string[];
    if (l.status === "atualizar" && l.existenteId) {
      const t = await prisma.tecnico.findFirst({ where: { id: l.existenteId, empresaId }, select: { email: true } });
      avisos = (await trocaDeEmailDoColaborador(prisma, { empresaId, tecnicoId: l.existenteId, emailAntigo: t?.email, emailNovo: e })).avisos;
    } else {
      const outros = await outrosColaboradoresComEmail(prisma, empresaId, e);
      avisos = outros.length ? [avisoOutrosColaboradores(outros.map((o) => o.nome))] : [];
    }
    if (avisos.length) l.avisos = [...(l.avisos ?? []), ...avisos];
  }
}

/**
 * Atualiza a linha casada. Sem nada a mudar (ex.: casou pelo nome e só o nome veio), só confere que o
 * registro continua na empresa — um update vazio contaria 0 e viraria um erro falso.
 */
async function atualizar(
  t: { updateMany: (a: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<{ count: number }>; count: (a: { where: Record<string, unknown> }) => Promise<number> },
  where: Record<string, unknown>, data: Record<string, unknown>,
) {
  const n = Object.keys(data).length ? (await t.updateMany({ where, data })).count : await t.count({ where });
  if (n !== 1) throw new Error("O registro a atualizar não foi encontrado na sua empresa.");
}

type Tx = Prisma.TransactionClient;

/** Erro de UMA linha, com a mensagem que a pessoa vê (nada da planilha entra). */
export { ErroLinha, textoComErros };

/**
 * O que a gravação de UMA linha fez: o registro dela (criado ou atualizado) e o que criou por conta própria
 * (ex.: a unidade "Principal" do cliente novo). Vira os itens do lote de importação (leva 5).
 */
type Feito = { r: "criado" | "atualizado" | "igual"; id?: string; extras?: { entidade: string; id: string; linha?: number }[] };

/** O que a gravação fez além de criar/atualizar a linha (vira uma frase no resultado). */
interface Efeitos { unidadesPrincipais: number; clientesInativos: number; principaisTrocados: number; saldosIguais: number; contratosSuspensos: number; receitasRecebidas: number; despesasPagas: number; /** O lote que está sendo gravado (a marca do custo de saldo inicial leva o id dele) */ loteId: string; ligadasAContrato?: { refAno: number; refMes: number }[]; mudaram?: MudouDeLocal[] }

/** Endereço do cliente → a unidade "Principal" (mesmos campos da unidade). */
function unidadePrincipalDe(c: Record<string, unknown>, empresaId: string, clienteId: string) {
  const s = (k: string) => (typeof c[k] === "string" && (c[k] as string).trim() ? (c[k] as string) : null);
  return {
    empresaId, clienteId, nome: "Principal", principal: true,
    logradouro: s("endereco"), numero: s("numero"), complemento: s("complemento"), bairro: s("bairro"),
    cidade: s("cidade"), estado: s("estado"), cep: s("cep"), telefone: s("telefone"),
  };
}

/**
 * Cliente: cria (com a unidade "Principal" com o endereço dele, na mesma transação) ou atualiza;
 * cliente atualizado que ainda não tem NENHUMA unidade também ganha a "Principal".
 */
async function gravarCliente(tx: Tx, l: LinhaAnalisada, dados: Record<string, unknown>, empresaId: string, ef: Efeitos): Promise<Feito> {
  if (dados.tabelaPrecoId)
    await validarRefEmpresa("tabelaPreco", dados.tabelaPrecoId as string, empresaId, "Tabela de preço", { novoAtivo: true, db: tx });
  let clienteId: string;
  let resultado: "criado" | "atualizado";
  /** O cliente recém-criado não tem unidade: não precisa contar nem reler */
  let novo: Record<string, unknown> | null = null;
  if (l.status === "criar") {
    const { jaFornecedor, inativo, ...resto } = dados;
    const c = await tx.cliente.create({ data: { ...(resto as Prisma.ClienteUncheckedCreateInput), empresaId, ativo: inativo !== true } });
    if (inativo === true) ef.clientesInativos++;
    // "Cliente e fornecedor" de quem já era fornecedor: um cadastro só, com as duas etiquetas, como na tela
    if (jaFornecedor) await aplicarPerfilFornecedor(empresaId, c, true, tx);
    clienteId = c.id; resultado = "criado"; novo = c as unknown as Record<string, unknown>;
  } else {
    await atualizar(tx.cliente as unknown as Delegate, { id: l.existenteId, empresaId }, dados);
    clienteId = l.existenteId!; resultado = "atualizado";
  }
  const extras: { entidade: string; id: string }[] = [];
  if (novo || (await tx.unidade.count({ where: { clienteId, empresaId } })) === 0) {
    // O endereço gravado (no update, o que já estava + o que veio preenchido)
    const c = novo ?? (await tx.cliente.findFirstOrThrow({ where: { id: clienteId, empresaId } })) as unknown as Record<string, unknown>;
    const u = await tx.unidade.create({ data: unidadePrincipalDe(c, empresaId, clienteId), select: { id: true } });
    extras.push({ entidade: "unidades", id: u.id });
    ef.unidadesPrincipais++;
  }
  return { r: resultado, id: clienteId, extras };
}

/**
 * Unidade ou contato (vivem dentro do cliente): cria ou atualiza; "principal = Sim" tira a marcação
 * do principal anterior DO MESMO CLIENTE (na mesma transação). Unidade nova de um cliente sem nenhuma
 * unidade vira a principal (o cliente sempre tem um endereço principal). Nunca muda o cliente.
 */
async function gravarDoCliente(tx: Tx, entidade: "unidades" | "contatos", l: LinhaAnalisada, dados: Record<string, unknown>, empresaId: string, ef: Efeitos): Promise<Feito> {
  const clienteId = String(dados.clienteId);
  delete dados.clienteId;
    const cliente = await tx.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { id: true } });
  if (!cliente) throw new Error("O cliente desta linha não foi encontrado na sua empresa.");
  const t = (entidade === "unidades" ? tx.unidade : tx.contatoCliente) as unknown as Delegate;
  // Unidade: "Não" só quer dizer "não vira a principal" — a principal só troca quando OUTRA vem "Sim"
  // (o cliente nunca fica sem endereço principal, como na tela)
  if (entidade === "unidades" && dados.principal === false) delete dados.principal;
  if (entidade === "unidades" && l.status === "criar" && dados.principal === undefined
    && (await t.count({ where: { clienteId, empresaId } })) === 0) dados.principal = true;
  if (dados.principal === true) {
    const r = await t.updateMany({ where: { clienteId, empresaId, principal: true, ...(l.existenteId && { NOT: { id: l.existenteId } }) }, data: { principal: false } });
    ef.principaisTrocados += r.count;
  }
  if (l.status === "criar") {
    const novo = await t.create({ data: { ...dados, principal: dados.principal === true, empresaId, clienteId } }) as { id: string };
    return { r: "criado", id: novo.id } as Feito;
  }
  // Contato com acesso ao portal: o e-mail é o login dele — o novo não pode ser acesso de outro contato do Frivo
  if (entidade === "contatos" && typeof dados.email === "string") {
    const c = await tx.contatoCliente.findFirst({ where: { id: l.existenteId, empresaId }, select: { email: true, senha: true } });
    if (c?.senha && emailMudou(c.email, dados.email) && (await emailDePortalEmUso(dados.email, l.existenteId, tx)))
      throw new ErroLinha(`email: ${MSG_EMAIL_PORTAL_EM_USO}`);
  }
  if (l.chave?.includes("|") && !l.chave.startsWith("ctmail:")) delete dados.nome; // casou pelo nome: não renomeia
  await atualizar(t, { id: l.existenteId, empresaId, clienteId }, dados);
  return { r: "atualizado", id: l.existenteId } as Feito;
}

type TipoResolvido = { tipo: string; tipoEquipamentoId: string | null };

/**
 * Equipamento: a unidade é conferida de novo (da empresa E do cliente da linha); o tipo já veio
 * resolvido (uma vez por planilha). Cria nunca sem tipo (vazio = Outro); atualiza sem mudar de
 * cliente (pode mudar de unidade dentro do mesmo cliente) e só o que veio preenchido.
 */
/** O equipamento que a planilha levou para outro local do mesmo cliente */
interface MudouDeLocal { id: string; de: string; para: string; clienteId: string }

async function gravarEquipamento(tx: Tx, l: LinhaAnalisada, dados: Record<string, unknown>, empresaId: string, tipos: Map<string, TipoResolvido>, mudaram: MudouDeLocal[]): Promise<Feito> {
  const { clienteId, tipoRef, semChave: _s, ...campos } = dados as Record<string, unknown> & { clienteId: string; tipoRef?: string };
  for (const c of ["dataInstalacao", "garantiaInicio", "garantiaAte"]) if (campos[c]) campos[c] = new Date(String(campos[c]));
  const unidade = await tx.unidade.findFirst({ where: { id: String(campos.unidadeId), empresaId, clienteId }, select: { id: true } });
  if (!unidade) throw new ErroLinha("O local desta linha não foi encontrado no cliente.");
  const tipo = tipoRef ? tipos.get(tipoRef) : undefined;
  if (tipoRef && !tipo) throw new ErroLinha("Tipo de equipamento não encontrado (ou inativo).");
  if (l.status === "criar") {
    const t = tipo ?? tipos.get("e:OUTRO");
    if (!t) throw new ErroLinha("Tipo de equipamento não encontrado. Atualize a página.");
    // Marca e modelo podem esperar a visita, como no cadastro pelo escritório
    const novo = await tx.equipamento.create({ data: { ...(campos as Prisma.EquipamentoUncheckedCreateInput), marca: String(campos.marca ?? ""), modelo: String(campos.modelo ?? ""), tipo: t.tipo as Prisma.EquipamentoUncheckedCreateInput["tipo"], tipoEquipamentoId: t.tipoEquipamentoId, empresaId, ativo: true, fotos: [] }, select: { id: true } });
    return { r: "criado", id: novo.id };
  }
  const existe = await tx.equipamento.findFirst({ where: { id: l.existenteId, empresaId, unidade: { clienteId } }, select: { unidadeId: true } });
  if (!existe) throw new ErroLinha("O equipamento a atualizar não foi encontrado neste cliente (na sua empresa).");
  await atualizar(tx.equipamento as unknown as Delegate, { id: l.existenteId, empresaId }, { ...campos, ...(tipo && { tipo: tipo.tipo, tipoEquipamentoId: tipo.tipoEquipamentoId }) });
  if (l.existenteId && existe.unidadeId !== unidade.id) mudaram.push({ id: l.existenteId, de: existe.unidadeId, para: unidade.id, clienteId });
  return { r: "atualizado", id: l.existenteId };
}

/**
 * Tipos de equipamento da planilha, resolvidos UMA vez e em sequência antes de gravar (o tipo do
 * sistema sem personalizado ganha o personalizado na 1ª vez — gravar em paralelo criaria vários).
 */
async function resolverTipos(tx: Tx, linhas: LinhaAnalisada[], empresaId: string, criados: string[] = []) {
  const refs = new Set(linhas.filter((l) => l.status === "criar" || l.dados?.tipoRef).map((l) => String(l.dados?.tipoRef ?? "e:OUTRO")));
  const tipos = new Map<string, TipoResolvido>();
  for (const ref of refs) {
    // Tipo do sistema que ainda não tem o personalizado: a resolução CRIA o personalizado (entra no lote)
    const antes = ref.startsWith("e:") ? await tx.tipoEquipamentoCustom.count({ where: { empresaId, chaveEnum: ref.slice(2) } }) : 1;
    const r = ref.startsWith("c:") ? await resolverTipoEquipamento(empresaId, "OUTRO", ref.slice(2), null, tx) : await resolverTipoEquipamento(empresaId, ref.slice(2), null, null, tx);
    if (!("erro" in r)) {
      tipos.set(ref, r);
      if (antes === 0 && r.tipoEquipamentoId) criados.push(r.tipoEquipamentoId);
    }
  }
  return tipos;
}

export const OBS_SALDO_INICIAL = "Saldo inicial (planilha de implantação)";

/**
 * Estoque: leva o saldo do produto à quantidade da linha, lançando SÓ a diferença, com a linha do produto
 * travada (o saldo é relido aqui, nunca o da prévia). Subindo = ENTRADA de origem Inventário; descendo = ajuste de
 * inventário; igual = nada. O custo só entra no produto que ainda não tem nenhum (ex.: contado pelo celular): com a
 * entrada, quando o saldo sobe; num ajuste de custo médio, quando não. O lançamento que o traz fica marcado como Saldo
 * inicial, com o lote, e é um item dele: é o que o desfazer tira. Quem já tem custo médio não muda.
 */
async function gravarEstoque(tx: Tx, l: LinhaAnalisada, dados: Record<string, unknown>, empresaId: string, usuarioId: string | null, ef: Efeitos): Promise<Feito> {
  const produtoId = l.existenteId!;
  const quantidade = Number(dados.quantidade);
  const custo = dados.custoUnitario === undefined ? null : Number(dados.custoUnitario);
    const p = await tx.produto.update({ where: { id: produtoId, empresaId }, data: { saldo: { increment: 0 } }, select: { saldo: true, controlaEstoque: true, ativo: true } })
    .catch((e: { code?: string }) => { throw e?.code === "P2025" ? new ErroLinha("O produto desta linha não foi encontrado na sua empresa.") : e; });
  if (!p.controlaEstoque || !p.ativo) throw new ErroLinha("Este produto não controla estoque ou está inativo.");
  const atual = arred(Number(p.saldo));
  const entra = custoEntra(custo, quantidade, false) && !(await tx.movimentacaoEstoque.count({ where: { empresaId, produtoId, ...comCustoMedio() } }));
  if (quantidade === atual && !entra) { ef.saldosIguais++; return { r: "igual" } as Feito; }
  const marca = { custoUnitario: custo, refId: `${PREFIXO_SALDO_INICIAL}${ef.loteId}` };
  let comOCusto: Movimentado | undefined;
  const base = { empresaId, produtoId, usuarioId, observacao: OBS_SALDO_INICIAL, origem: "INVENTARIO" as const };
  if (quantidade > atual) comOCusto = await movimentar({ ...base, operacao: "ENTRADA", valor: arred(quantidade - atual), ...(entra && marca) }, tx);
  else if (quantidade < atual) await movimentar({ ...base, operacao: "INVENTARIO", valor: quantidade }, tx);
  if (entra && quantidade <= atual) comOCusto = await movimentar({ empresaId, produtoId, usuarioId, localId: null, operacao: "CUSTO_MEDIO", valor: 0, ...marca, observacao: `${PREFIXO_CUSTO}${OBS_SALDO_INICIAL}` }, tx);
  const mov = entra ? comOCusto?.movimentacao : null;
  return { r: "atualizado", id: produtoId, ...(mov && { extras: [{ entidade: CUSTOS_INICIAIS, id: mov.id, linha: l.linha }] }) } as Feito;
}

/** Colaborador: cria (com o CPF formatado e o cargo conferido) ou atualiza só o que veio — nunca o CPF. */
async function gravarColaborador(tx: Tx, l: LinhaAnalisada, dados: Record<string, unknown>, empresaId: string): Promise<Feito> {
  if (dados.cargoId) await validarRefEmpresa("cargo", dados.cargoId as string, empresaId, "Cargo", { novoAtivo: true, db: tx });
  delete dados.cargoNovo; // já virou cargoId (resolverCargos)
  // Tipos de OS (Habilidades): só os ativos da empresa
  const tipoOsIds = dados.tipoOsIds as string[] | undefined;
  delete dados.tipoOsIds;
  const tiposOs = tipoOsIds?.length ? await tx.tipoOs.findMany({ where: { empresaId, ativo: true }, select: { id: true } }) : [];
  if (tipoOsIds?.some((id) => !tiposOs.some((t) => t.id === id))) throw new ErroLinha("tipos_os: um dos tipos de OS foi inativado ou excluído. Envie a planilha de novo.");
  if (l.status === "criar") {
    // Assinatura do Frivo: técnico de campo novo precisa de vaga no plano (a linha que passa do limite fica de fora)
    if ((dados.tipoEquipe ?? "CAMPO") === "CAMPO") {
      const semVaga = await conferirVaga(empresaId, "tecnicos", 1, tx);
      if (semVaga) throw new ErroLinha(semVaga);
    }
    // Sem telefone entra vazio (a coluna é obrigatória), como na planilha da folha; a prévia avisou
    const novo = await tx.tecnico.create({ data: { ...(dados as Prisma.TecnicoUncheckedCreateInput), telefone: (dados.telefone as string | undefined) ?? "", empresaId, ativo: true, ...(tipoOsIds && { competencias: { connect: tipoOsIds.map((id) => ({ id })) } }) }, select: { id: true } });
    return { r: "criado", id: novo.id };
  }
  const { cpf: _cpf, ...resto } = dados;
  // O login do APP acompanha o e-mail (o vínculo é por e-mail), como na ficha: muda junto, na mesma transação, e o
  // novo não pode ser login de outro usuário do Frivo (a prévia já conferiu; aqui confere de novo, perto de gravar).
  // Só o login de papel TECNICO ligado a ESTE colaborador sem ambiguidade; login de painel nunca (lib/colaborador/login-vinculado)
  const atual = await tx.tecnico.findFirst({ where: { id: l.existenteId, empresaId }, select: { email: true } });
  const { login } = atual && emailMudou(atual.email, resto.email) ? await loginDoAppDoColaborador(tx, empresaId, l.existenteId!, atual.email) : { login: null };
  if (login && (await emailDeLoginEmUso(String(resto.email), login.id, tx))) throw new ErroLinha(`email: ${MSG_EMAIL_LOGIN_EM_USO}`);
  if (Object.values(resto).some((v) => v !== undefined) || !tipoOsIds) await atualizar(tx.tecnico as unknown as Delegate, { id: l.existenteId, empresaId }, resto);
  // Vale a lista da planilha; o tipo inativo que a ficha ainda guarda não aparece nela e fica como está
  if (tipoOsIds) await tx.tecnico.update({
    where: { id: l.existenteId!, empresaId },
    data: { competencias: { disconnect: tiposOs.filter((t) => !tipoOsIds.includes(t.id)), connect: tipoOsIds.map((id) => ({ id })) } },
  });
  if (login) {
    await tx.usuario.update({ where: { id: login.id, role: PAPEL_LOGIN_DO_APP }, data: { email: String(resto.email).trim() } });
    // O convite que foi ao e-mail antigo deixa de valer
    await encerrarConvitesAbertos(login.id, "CANCELADO", tx as typeof prisma);
  }
  return { r: "atualizado", id: l.existenteId } as Feito;
}

/** Veículo: cria com a placa normalizada ou atualiza só o que veio — nunca a placa. Responsável conferido na empresa. */
async function gravarVeiculo(tx: Tx, l: LinhaAnalisada, dados: Record<string, unknown>, empresaId: string): Promise<Feito> {
  if (dados.responsavelId) await validarRefEmpresa("tecnico", dados.responsavelId as string, empresaId, "Responsável", { db: tx });
  if (l.status === "criar") {
    const novo = await tx.veiculo.create({ data: { ...(dados as Prisma.VeiculoUncheckedCreateInput), empresaId, fotos: [] }, select: { id: true } });
    return { r: "criado", id: novo.id };
  }
  const { placa: _placa, ...resto } = dados;
  await atualizar(tx.veiculo as unknown as Delegate, { id: l.existenteId, empresaId }, resto);
  return { r: "atualizado", id: l.existenteId };
}

/** "AAAA-MM-DD" da planilha → a data (meio-dia UTC: o dia não muda em nenhum fuso do Brasil) */
const dataDe = (iso: unknown) => (typeof iso === "string" && iso ? new Date(`${iso}T12:00:00.000Z`) : null);

/**
 * Contrato da planilha (leva 6): SÓ cadastra. Nasce com tudo que cobra ou agenda DESLIGADO e, se veio "ativo",
 * SUSPENSO (só contrato ATIVO gera previsão de contas a receber, entra nas medições e gera OS — regra CO2). Não
 * chama a previsão nem a recorrência que a tela chama ao salvar. O número vazio vem da numeração da empresa.
 */
async function gravarContrato(tx: Tx, dados: Record<string, unknown>, empresaId: string, usuarioId: string | null, ef: Efeitos): Promise<Feito> {
  const clienteId = dados.clienteId as string;
  await validarRefEmpresa("cliente", clienteId, empresaId, "Cliente", { db: tx });
  const unidadeIds = (dados.unidadeIds as string[] | undefined) ?? [];
  if (unidadeIds.length && (await tx.unidade.count({ where: { id: { in: unidadeIds }, empresaId, clienteId } })) !== unidadeIds.length)
    throw new ErroLinha("unidades: um dos locais não é mais deste cliente. Gere a prévia de novo.");
  const situacao = String(dados.situacao ?? "ATIVO");
  const status = statusImportado(situacao) as "SUSPENSO" | "ENCERRADO" | "CANCELADO";
  const autor = usuarioId && (await tx.usuario.count({ where: { id: usuarioId, empresaId } })) ? usuarioId : null;
  const servicoId = (dados.servicoId as string | undefined) ?? null;
  await validarRefEmpresa("servico", servicoId, empresaId, "Serviço", { db: tx });
  const diaFaturamento = (dados.diaFaturamento as number | undefined) ?? null;
  const diaVencimento = (dados.diaVencimento as number | undefined) ?? null;
  const numero = (dados.numero as string | undefined) ?? await proximoNumero(tx, empresaId, "contrato");
  const c = await tx.contrato.create({
    data: {
      empresaId, clienteId, numero, status,
      tipo: dados.tipo as Prisma.ContratoUncheckedCreateInput["tipo"],
      periodicidade: dados.periodicidade as Prisma.ContratoUncheckedCreateInput["periodicidade"],
      intervaloMeses: (dados.intervaloMeses as number | null | undefined) ?? null,
      dataInicio: dataDe(dados.dataInicio)!, dataFim: dataDe(dados.dataFim),
      valorMensal: (dados.valorMensal as number | undefined) ?? null, diaVencimento, diaFaturamento, servicoId,
      // Com o dia da geração, o vencimento vira dia fixo do mês: sem isso valeria o prazo a partir da geração
      ...(diaFaturamento && diaVencimento ? { tipoVencimento: "DIA_FIXO_MES" as const, diaFixoMes: diaVencimento } : {}),
      formaPagamento: (dados.formaPagamento as Prisma.ContratoUncheckedCreateInput["formaPagamento"]) ?? null,
      descricaoServicos: (dados.descricaoServicos as string | undefined) ?? null, artNumero: (dados.artNumero as string | undefined) ?? null,
      observacoes: (dados.observacoes as string | undefined) ?? null,
      // DESLIGADO até a revisão (explícito: não depende do padrão do banco)
      faturamentoAutomatico: false, aprovacaoAutomatica: false, emitirNfseAuto: false, emitirBoletoAuto: false,
      recorrencia: false, renovacaoAutomatica: false, reajusteAtivo: false, reajusteNotificar: false,
      notificarClienteRenovacao: false, alertaEmailCliente: false,
      unidades: { create: unidadeIds.map((unidadeId) => ({ unidadeId })) },
    },
    select: { id: true, numero: true, valorMensal: true, periodicidade: true, intervaloMeses: true, servicoId: true },
  });
  // Contratos (itens, 15/12): o valor da planilha vira o item único do contrato
  await gravarItensDoContrato(tx, c.id, itensDaCobranca(c));
  if (status === "SUSPENSO" && autor)
    await tx.contratoHistoricoStatus.create({
      data: {
        empresaId, contratoId: c.id, statusAnterior: "ATIVO", statusNovo: "SUSPENSO", usuarioId: autor,
        motivo: "Importado por planilha (ativo na planilha): suspenso até a revisão de cobrança, NFS-e, boleto e recorrência.",
      },
    });
  if (status === "SUSPENSO") ef.contratosSuspensos++;
  return { r: "criado", id: c.id };
}

/** Plano PMOC da planilha (leva 6): SÓ cadastra, sempre em RASCUNHO (não gera cronograma, OS nem aviso). */
async function gravarPmoc(tx: Tx, dados: Record<string, unknown>, empresaId: string, usuarioId: string | null): Promise<Feito> {
  const clienteId = dados.clienteId as string;
  const unidadeId = dados.unidadeId as string;
  await validarRefEmpresa("cliente", clienteId, empresaId, "Cliente", { db: tx });
  if (!(await tx.unidade.count({ where: { id: unidadeId, empresaId, clienteId, ativo: true } })))
    throw new ErroLinha("unidade: não é mais um local ativo deste cliente. Gere a prévia de novo.");
  const equipamentoIds = (dados.equipamentoIds as string[] | undefined) ?? [];
  if (equipamentoIds.length && (await tx.equipamento.count({ where: { id: { in: equipamentoIds }, empresaId, ativo: true, unidade: { clienteId } } })) !== equipamentoIds.length)
    throw new ErroLinha("equipamentos: algum equipamento foi inativado ou não é mais deste cliente. Gere a prévia de novo.");
  const autor = usuarioId && (await tx.usuario.count({ where: { id: usuarioId, empresaId } })) ? usuarioId : null;
  const p = await tx.pmoc.create({
    data: {
      empresaId, clienteId, unidadeId, status: "RASCUNHO", criadoPorId: autor,
      nome: dados.nome as string, descricao: (dados.descricao as string | undefined) ?? null,
      dataInicio: dataDe(dados.dataInicio)!, dataExpiracao: dataDe(dados.dataExpiracao)!,
      rtNome: (dados.rtNome as string | undefined) ?? null, rtCrea: (dados.rtCrea as string | undefined) ?? null, artNumero: (dados.artNumero as string | undefined) ?? null,
      equipamentos: { create: equipamentoIds.map((equipamentoId) => ({ equipamentoId })) },
    },
    select: { id: true },
  });
  return { r: "criado", id: p.id };
}

/**
 * Cargos que a planilha cita e não existem: criados UMA vez cada (sem acento/maiúsculas), em sequência, antes de
 * gravar; o que já existe ativo (criado enquanto se importava) é reaproveitado. As linhas passam a ter o cargoId.
 */
export async function resolverCargos(linhas: LinhaAnalisada[], empresaId: string, criadosIds: string[] = [], tx: Tx | typeof prisma = prisma): Promise<string[]> {
  return resolverNomes(linhas, "cargoNovo", "cargoId", tx.cargo as unknown as DelegateDeNome, empresaId, criadosIds);
}
/** O mesmo com as categorias de produto */
const resolverCategorias = (linhas: LinhaAnalisada[], empresaId: string, criadosIds: string[], tx: Tx) =>
  resolverNomes(linhas, "categoriaNova", "categoriaProdutoId", tx.categoriaProduto as unknown as DelegateDeNome, empresaId, criadosIds);

interface DelegateDeNome { findFirst(a: unknown): Promise<{ id: string } | null>; create(a: unknown): Promise<{ id: string }> }
async function resolverNomes(linhas: LinhaAnalisada[], campoNovo: string, campoId: string, tabela: DelegateDeNome, empresaId: string, criadosIds: string[]): Promise<string[]> {
  const novos = new Map<string, string>(); // chave → nome como veio na 1ª linha
  for (const l of linhas) { const n = l.dados?.[campoNovo] as string | undefined; if (n && !novos.has(chaveNome(n))) novos.set(chaveNome(n), n); }
  const ids = new Map<string, string>();
  const criados: string[] = [];
  for (const [k, nome] of novos) {
    const existe = await tabela.findFirst({ where: { empresaId, ativo: true, nome: { equals: nome, mode: "insensitive" } }, select: { id: true } });
    if (existe) { ids.set(k, existe.id); continue; }
    const c = await tabela.create({ data: { empresaId, nome }, select: { id: true } });
    ids.set(k, c.id); criados.push(nome); criadosIds.push(c.id);
  }
  for (const l of linhas) {
    const n = l.dados?.[campoNovo] as string | undefined;
    if (n) l.dados = { ...l.dados, [campoId]: ids.get(chaveNome(n)), [campoNovo]: undefined };
  }
  return criados.sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/** Uma linha: cria (com os padrões do cadastro) ou atualiza só o que veio preenchido. */
async function gravarLinha(tx: Tx, entidade: EntidadeImportacao, l: LinhaAnalisada, empresaId: string, p: PreparoGravacao): Promise<Feito> {
  const { ef, tipos, usuarioId } = p;
  const dados = semIndefinidos(l.dados ?? {});
  // Nunca deixa a planilha escolher empresa, id ou situação
  delete dados.empresaId; delete dados.id; delete dados.ativo;
  if (entidade === "clientes") return gravarCliente(tx, l, dados, empresaId, ef);
  if (entidade === "unidades" || entidade === "contatos") return gravarDoCliente(tx, entidade, l, dados, empresaId, ef);
  if (entidade === "equipamentos") return gravarEquipamento(tx, l, dados, empresaId, tipos, (ef.mudaram ??= []));
  if (entidade === "estoque") return gravarEstoque(tx, l, dados, empresaId, usuarioId, ef);
  if (entidade === "colaboradores") return gravarColaborador(tx, l, dados, empresaId);
  if (entidade === "veiculos") return gravarVeiculo(tx, l, dados, empresaId);
  // Contratos e PMOC só cadastram: uma linha que "casou" com um existente nunca chega aqui (é erro na prévia)
  // Receitas: só lançam, pelo caminho da Nova receita (lib/importacao/receitas-server)
  if (entidade === "receitas") {
    if (l.status !== "criar") throw new ErroLinha("A planilha só lança receitas novas.");
    const r = await gravarReceita(tx, l, dados, p.receitas!);
    if (r.recebida) ef.receitasRecebidas++;
    if (r.refAno && r.refMes) (ef.ligadasAContrato ??= []).push({ refAno: r.refAno, refMes: r.refMes });
    return { r: "criado", id: r.id };
  }
  // Despesas: só lançam, pelo caminho da Nova despesa (lib/importacao/despesas-server)
  if (entidade === "despesas") {
    if (l.status !== "criar") throw new ErroLinha("A planilha só lança despesas novas.");
    const r = await gravarDespesa(tx, l, dados, p.despesas!);
    if (r.paga) ef.despesasPagas++;
    return { r: "criado", id: r.id };
  }
  if (entidade === "categorias-financeiras" || entidade === "centros-custo" || entidade === "contas-bancarias") return gravarFinanceiroDaImplantacao(tx, entidade, l, dados, empresaId);
  if (entidade === "contratos" || entidade === "pmocs") {
    if (l.status !== "criar") throw new ErroLinha(`A planilha só cadastra ${entidade === "contratos" ? "contratos" : "planos PMOC"} novos.`);
    return entidade === "contratos" ? gravarContrato(tx, dados, empresaId, usuarioId, ef) : gravarPmoc(tx, dados, empresaId, usuarioId);
  }
  if (l.status === "criar") {
    // O código já foi reservado para a linha (gravarImportacao); o schema do produto não aceita código
    const { codigo, ...semCodigo } = dados;
    // O formulário curto do fornecedor não tem o endereço, os dados fiscais nem o cliente ligado: entram depois do schema dele
    const fiscais: Record<string, unknown> = {};
    if (entidade === "fornecedores") for (const c of [...CAMPOS_FISCAIS_FORNECEDOR, "clienteId"]) { if (semCodigo[c] !== undefined) fiscais[c] = semCodigo[c]; delete semCodigo[c]; }
    const cad = CADASTROS[entidade as "fornecedores" | "servicos" | "produtos"];
    const base = cad.schemaCriar.parse(semCodigo) as Record<string, unknown>;
    // Campo estruturado (ex.: materiais padrão do serviço, E3.2) não vem da planilha: o padrão do schema (lista vazia) fica de fora da gravação
    for (const c of cad.campos) if (c.tipo === "estruturado") delete base[c.key];
    const novo = await tabela(entidade, tx).create({ data: { ...base, ...fiscais, ...(codigo !== undefined && { codigo }), empresaId, ativo: true } }) as { id: string };
    return { r: "criado", id: novo.id };
  }
  // Casou pelo nome: o nome é a chave — "gas r410a" na planilha não renomeia o "Gás R410A" do cadastro
  if (l.chave?.startsWith("nome:")) delete dados.nome;
  const comPreco = (entidade === "produtos" || entidade === "servicos") && dados.valorPadrao !== undefined;
  const antes = comPreco ? await (tabela(entidade, tx) as unknown as { findFirst(a: unknown): Promise<{ nome: string; valorPadrao: unknown } | null> })
    .findFirst({ where: { id: l.existenteId, empresaId }, select: { nome: true, valorPadrao: true } }) : null;
  await atualizar(tabela(entidade, tx), { id: l.existenteId, empresaId }, dados);
  // Kit de produtos: o nome e a descrição são os mesmos do kit que os serviços usam
  if (entidade === "produtos" && (dados.nome !== undefined || dados.descricao !== undefined)) {
    await tx.kitMaterial.updateMany({ where: { produtoId: l.existenteId, empresaId }, data: { ...(dados.nome !== undefined && { nome: String(dados.nome) }), ...(dados.descricao !== undefined && { descricao: dados.descricao as string | null }) } });
  }
  // O lote guarda quem e quando; o preço de antes só fica aqui
  const m = antes && mudou("Valor de venda", antes.valorPadrao, dados.valorPadrao, "moeda");
  if (m) await registrarPrecos({ empresaId, usuarioId, acao: "Alterou o preço", itens: [{ itemId: l.existenteId!, mudancas: [m, "Pela importação de planilha"] }] }, tx);
  return { r: "atualizado", id: l.existenteId };
}

/**
 * Categorias, centros de custo e contas financeiras (mudança de sistema). A categoria que já existe só muda de grupo
 * (quando a planilha traz um grupo do plano); o centro que já existe só recebe o código; a conta que já existe recebe banco,
 * agência, conta e saldo inicial. Conta padrão: uma por empresa (marcar esta desmarca a outra, na mesma transação).
 */
async function gravarFinanceiroDaImplantacao(
  tx: Tx, entidade: "categorias-financeiras" | "centros-custo" | "contas-bancarias", l: LinhaAnalisada, dados: Record<string, unknown>, empresaId: string,
): Promise<Feito> {
  if (entidade === "categorias-financeiras") {
    if (l.status === "criar") {
      const c = await tx.categoriaFinanceira.create({ data: { empresaId, nome: String(dados.nome), tipo: String(dados.tipo), grupo: false, grupoId: (dados.grupoId as string | undefined) ?? null }, select: { id: true } });
      return { r: "criado", id: c.id };
    }
    // A classificar: a planilha diz o lado. Já classificada por outra pessoa no meio do caminho, não muda
    if (dados.classificar) await tx.categoriaFinanceira.updateMany({ where: { id: l.existenteId, empresaId, grupo: false, tipo: null }, data: { tipo: String(dados.tipo), grupoId: (dados.grupoId as string | undefined) ?? null } });
    else await atualizar(tabela(entidade, tx), { id: l.existenteId, empresaId, grupo: false }, dados.grupoId ? { grupoId: dados.grupoId } : {});
    return { r: "atualizado", id: l.existenteId };
  }
  if (entidade === "centros-custo") {
    if (l.status === "criar") {
      const c = await tx.centroCusto.create({ data: { empresaId, nome: String(dados.nome), codigo: (dados.codigo as string | undefined) ?? null, ativo: true }, select: { id: true } });
      return { r: "criado", id: c.id };
    }
    await atualizar(tabela(entidade, tx), { id: l.existenteId, empresaId }, { ...(dados.codigo ? { codigo: dados.codigo } : {}), ...(dados.reativar === true && { ativo: true }) });
    return { r: "atualizado", id: l.existenteId };
  }
  const { nome, saldoInicialEm, ...resto } = dados;
  const data: Record<string, unknown> = { ...resto, ...(typeof saldoInicialEm === "string" && { saldoInicialEm: new Date(`${saldoInicialEm}T00:00:00.000Z`) }) };
  let id = l.existenteId;
  if (l.status === "criar") id = (await tx.contaBancaria.create({ data: { ...data, nome: String(nome), empresaId, ativo: true } as Prisma.ContaBancariaUncheckedCreateInput, select: { id: true } })).id;
  else if (Object.keys(data).length) {
    const n = (await tx.contaBancaria.updateMany({ where: { id, empresaId }, data })).count;
    if (n !== 1) throw new Error("O registro a atualizar não foi encontrado na sua empresa.");
  }
  if (data.padrao === true) await tx.contaBancaria.updateMany({ where: { empresaId, padrao: true, id: { not: id } }, data: { padrao: false } });
  return { r: l.status === "criar" ? "criado" as const : "atualizado" as const, id };
}

/**
 * A importação grava TUDO OU NADA: uma transação só para o arquivo inteiro (linhas, tipos e cargos novos, lote). Uma
 * linha que falhe, o tempo esgotado ou a conexão que caia desfazem tudo. A rota tem 300 s; o que sobra é da resposta.
 */
export const TEMPO_GRAVACAO_MS = 270_000;

/** A gravação parou: nada entrou. A mensagem diz a linha e o que corrigir. */
export class ErroGravacao extends Error {
  constructor(mensagem: string, public linha?: LinhaAnalisada, public motivo = mensagem) { super(mensagem); }
}

/** O que é lido ou reservado uma vez por planilha, e não por linha */
interface PreparoGravacao { ef: Efeitos; tipos: Map<string, TipoResolvido>; usuarioId: string | null; receitas?: PreparoReceitas; despesas?: PreparoDespesas }

export interface ResultadoImportacao {
  criados: number;
  atualizados: number;
  /** O que mais aconteceu (ex.: "2 clientes ganharam a unidade “Principal”…"), em frases para a tela */
  observacoes: string[];
  /** Linhas GRAVADAS com aviso (sem chave, possível duplicado…), para a pessoa revisar */
  avisos: (Pick<LinhaAnalisada, "linha" | "rotulo" | "valores"> & { avisos: string[] })[];
  /** Linhas que ficaram de fora de propósito (o motivo em `erros`): não são erro e não vão para a planilha de erros */
  fora: Pick<LinhaAnalisada, "linha" | "rotulo" | "erros">[];
  /** Saldo de estoque: quantos produtos ganharam custo (o que o desfazer tira) */
  custosIniciais?: number;
  /** O lote desta importação (Implantação › Importações), quando registrado */
  loteId?: string;
}

/** O cadastro do registro de cada planilha, nos itens do lote (a de estoque ATUALIZA produtos) */
export const ENTIDADE_DO_ITEM: Record<EntidadeImportacao, string> = {
  clientes: "clientes", unidades: "unidades", contatos: "contatos", equipamentos: "equipamentos", fornecedores: "fornecedores",
  servicos: "servicos", produtos: "produtos", estoque: "produtos", colaboradores: "colaboradores", veiculos: "veiculos",
  contratos: "contratos", pmocs: "pmocs", receitas: "receitas", despesas: "despesas",
  "categorias-financeiras": "categorias-financeiras", "centros-custo": "centros-custo", "contas-bancarias": "contas-bancarias",
};

type ItemLote = { entidade: string; registroId: string; acao: "CRIADO" | "ATUALIZADO"; linha: number | null };

/**
 * Reserva os códigos das linhas NOVAS antes de gravar (uma vez, e não por linha): produto =
 * o maior da empresa + 1, + 2…; serviço sem código = o próximo do prefixo do nome, contando os já usados
 * e os que a própria planilha trouxe.
 */
async function reservarCodigos(tx: Tx, entidade: EntidadeImportacao, linhas: LinhaAnalisada[], empresaId: string) {
  const novas = linhas.filter((l) => l.status === "criar");
  if (!novas.length) return;
  if (entidade === "produtos") {
    let proximo = await proximoCodigoProduto(empresaId, tx);
    for (const l of novas) l.dados = { ...l.dados, codigo: proximo++ };
  } else if (entidade === "servicos") {
    const usados = (await tx.servico.findMany({ where: { empresaId, codigo: { not: null } }, select: { codigo: true } })).map((s) => s.codigo as string);
    for (const l of novas) if (l.dados?.codigo) usados.push(String(l.dados.codigo));
    for (const l of novas) {
      if (l.dados?.codigo) continue;
      const codigo = proximoCodigoServico(String(l.dados?.nome ?? ""), usados);
      usados.push(codigo);
      l.dados = { ...l.dados, codigo };
    }
  }
}

/** Por que a linha não gravou, para quem importa ler */
export function motivoDaFalha(e: unknown, entidade: EntidadeImportacao): string {
  const x = e as { code?: string; message?: string; meta?: { target?: unknown } };
  if (e instanceof ErroRefEmpresa || e instanceof ErroLinha || e instanceof ErroEstoque || e instanceof ErroConta) return e.message;
  if (entidade === "produtos" && colisaoDeSku(e)) return "sku: este código já é de outro produto.";
  if (x?.code === "P2002" && String(x.meta?.target ?? "").includes("codigo")) return "Este código já é de outro cadastro (ou foi usado enquanto a planilha era gravada). Gere a prévia de novo.";
  if (x?.code === "P2002")
    return `Já existe um registro com ${entidade === "veiculos" ? "esta placa" : entidade === "colaboradores" ? "este CPF" : entidade === "contratos" ? "este número de contrato" : "este documento"} (cadastrado enquanto a planilha era gravada). Gere a prévia de novo.`;
  if (x?.message?.includes("não foi encontrado")) return x.message;
  return "Não foi possível salvar esta linha. Gere a prévia de novo.";
}
/** A transação acabou antes da gravação (tempo ou conexão): a culpa não é da linha */
export const transacaoEncerrada = (e: unknown) => ["P2028", "P1001", "P1002", "P1008", "P1017", "P2024"].includes((e as { code?: string })?.code ?? "");

/**
 * Grava a planilha inteira ou nada. Com UMA linha em erro na análise, recusa antes de começar; se uma linha falhar ao
 * gravar, a transação volta e o erro diz qual foi. O lote (Implantação › Importações, com o desfazer) nasce junto.
 */
export async function gravarImportacao(
  entidade: EntidadeImportacao, analise: Analise, empresaId: string,
  /** arquivo: o nome do arquivo enviado — com ele, a importação vira um LOTE (leva 5) */
  o: { usuarioId?: string | null; arquivo?: string; marcar?: MarcarSemCampo | null; tempoMs?: number; /** Quando o pedido chegou (a leitura e a análise contam) */ inicio?: number; /** Quem importa pode cancelar OS (a preventiva que fica vazia ao mudar o equipamento de local) */ podeCancelarOs?: boolean } = {},
): Promise<ResultadoImportacao> {
  const primeira = analise.linhas.find((l) => l.status === "erro");
  if (primeira) throw new ErroGravacao(textoComErros(analise.resumo.erros), primeira);
  const gravar = analise.linhas.filter((l) => l.status === "criar" || l.status === "atualizar");
  // CR- e CP- são reservados antes, numa transação curta: segurar a numeração até o fim travaria quem lança conta na tela
  const numeros = entidade === "receitas" || entidade === "despesas"
    ? await prisma.$transaction((tx) => reservarNumeros(tx, empresaId, entidade === "receitas" ? "conta_receber" : "conta_pagar", gravar.length), { timeout: 20_000 })
    : [];
  const resta = Math.max(1_000, (o.tempoMs ?? TEMPO_GRAVACAO_MS) - (Date.now() - (o.inicio ?? Date.now())));
  try {
    const mudaram: MudouDeLocal[] = [];
    const res = await prisma.$transaction((tx) => gravarTudo(tx, entidade, analise, gravar, numeros, empresaId, o, mudaram), { timeout: resta, maxWait: 15_000 });
    await depoisDeMudarDeLocal(res, mudaram, empresaId, o);
    return res;
  } catch (e) {
    if (e instanceof ErroGravacao) throw e;
    console.error("[importacao] nada gravado", { entidade, linhas: gravar.length }, e);
    throw new ErroGravacao(transacaoEncerrada(e)
      ? `A gravação não terminou a tempo. ${MSG_NADA_GRAVADO} Tente de novo ou divida a planilha em arquivos menores.`
      : `Não foi possível gravar a planilha. ${MSG_NADA_GRAVADO} Tente de novo.`);
  }
}

/** Como na edição pela tela: o histórico guarda de onde para onde, e as preventivas futuras passam para o local novo */
async function depoisDeMudarDeLocal(res: ResultadoImportacao, mudaram: MudouDeLocal[], empresaId: string, o: { usuarioId?: string | null; podeCancelarOs?: boolean }) {
  if (!mudaram.length || !o.usuarioId) return;
  const usuarioId = o.usuarioId;
  const usuarioNome = (await prisma.usuario.findUnique({ where: { id: usuarioId }, select: { nome: true } }))?.nome ?? null;
  let falhas = 0;
  for (const m of mudaram) {
    try {
      const [antes, depois] = await Promise.all([nomesDoEquipamento(empresaId, m.de, null, null), nomesDoEquipamento(empresaId, m.para, null, null)]);
      await registrarAlteracaoEquipamento(m.id, "ATUALIZADO", { empresaId, usuarioId, usuarioNome }, { local: antes.local }, { local: depois.local });
      await aplicarMudanca(m.id, { empresaId, usuarioId, usuarioNome, podeCancelarOs: !!o.podeCancelarOs }, m.de, { unidadeId: m.para, clienteId: m.clienteId });
    } catch (e) { falhas++; console.error("[importacao] mudança de local", m.id, e); }
  }
  res.observacoes.push(`${plural(mudaram.length, "equipamento mudou", "equipamentos mudaram")} de local: as preventivas futuras acompanham.`);
  if (falhas) res.observacoes.push(`${plural(falhas, "equipamento ficou", "equipamentos ficaram")} com preventiva no local antigo. Confira o plano de manutenção.`);
}

async function gravarTudo(
  tx: Tx, entidade: EntidadeImportacao, analise: Analise, gravar: LinhaAnalisada[], numeros: string[], empresaId: string,
  o: { usuarioId?: string | null; arquivo?: string; marcar?: MarcarSemCampo | null }, mudaram: MudouDeLocal[] = [],
): Promise<ResultadoImportacao> {
  // Duas importações da mesma empresa ao mesmo tempo: a segunda espera e enxerga o que a primeira gravou
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`importacao:${empresaId}`}))`;
  const res: ResultadoImportacao = { criados: 0, atualizados: 0, observacoes: [], avisos: [],
    fora: analise.linhas.filter((l) => l.status === "fora").map(({ linha, rotulo, erros }) => ({ linha, rotulo, erros })) };
  const ef: Efeitos = { unidadesPrincipais: 0, clientesInativos: 0, principaisTrocados: 0, saldosIguais: 0, contratosSuspensos: 0, receitasRecebidas: 0, despesasPagas: 0, mudaram, loteId: randomUUID() };
  const usuarioId = o.usuarioId && (await tx.usuario.count({ where: { id: o.usuarioId } })) ? o.usuarioId : null;
  await reservarCodigos(tx, entidade, gravar, empresaId);
  const itens: ItemLote[] = [];
  const tiposCriados: string[] = [];
  const cargosCriadosIds: string[] = [];
  const tipos = entidade === "equipamentos" ? await resolverTipos(tx, gravar, empresaId, tiposCriados) : new Map<string, TipoResolvido>();
  const cargosCriados = entidade === "colaboradores" ? await resolverCargos(gravar, empresaId, cargosCriadosIds, tx) : [];
  const categoriasCriadasIds: string[] = [];
  if (entidade === "produtos") umAvisoPorCategoria(gravar, 0);
  const categoriasCriadas = entidade === "produtos" ? await resolverCategorias(gravar, empresaId, categoriasCriadasIds, tx) : [];
  for (const id of categoriasCriadasIds) itens.push({ entidade: "categoriasProduto", registroId: id, acao: "CRIADO", linha: null });
  for (const id of tiposCriados) itens.push({ entidade: "tiposEquipamento", registroId: id, acao: "CRIADO", linha: null });
  for (const id of cargosCriadosIds) itens.push({ entidade: "cargos", registroId: id, acao: "CRIADO", linha: null });
  const preparo: PreparoGravacao = {
    ef, tipos, usuarioId: o.usuarioId ?? null,
    ...(entidade === "receitas" && { receitas: await prepararReceitas(tx, { empresaId, usuarioId: o.usuarioId ?? null, numeros, arquivo: o.arquivo, marcar: o.marcar, vistas: analise.contasVistas }) }),
    ...(entidade === "despesas" && { despesas: await prepararDespesas(tx, { empresaId, usuarioId: o.usuarioId ?? null, numeros, marcar: o.marcar, vistas: analise.contasVistas }) }),
  };

  // Uma linha por vez: é uma transação só, e a 1ª que falha encerra tudo
  for (const l of gravar) {
    let f: Feito;
    try { f = await gravarLinha(tx, entidade, l, empresaId, preparo); } catch (e) {
      if (transacaoEncerrada(e)) throw e;
      const motivo = motivoDaFalha(e, entidade);
      if (motivo.startsWith("Não foi possível salvar esta linha")) console.error("[importacao] linha não gravada", { entidade, linha: l.linha }, e);
      throw new ErroGravacao(`Linha ${l.linha}${l.rotulo ? ` (${l.rotulo})` : ""}: ${motivo} ${MSG_NADA_GRAVADO}`, l, motivo);
    }
    if (f.r === "criado") res.criados++; else if (f.r === "atualizado") res.atualizados++;
    if (f.id && f.r !== "igual") itens.push({ entidade: ENTIDADE_DO_ITEM[entidade], registroId: f.id, acao: f.r === "criado" ? "CRIADO" : "ATUALIZADO", linha: l.linha });
    for (const x of f.extras ?? []) itens.push({ entidade: x.entidade, registroId: x.id, acao: "CRIADO", linha: x.linha ?? null });
    if (l.avisos?.length) res.avisos.push({ linha: l.linha, rotulo: l.rotulo, valores: l.valores, avisos: l.avisos });
  }
  res.avisos.sort((a, b) => a.linha - b.linha);
  if (ef.contratosSuspensos)
    res.observacoes.push(`${ef.contratosSuspensos === 1 ? "1 contrato ativo entrou SUSPENSO" : `${ef.contratosSuspensos} contratos ativos entraram SUSPENSOS`}: faturamento automático, NFS-e, boleto, recorrência de OS, renovação automática e reajuste estão desligados. Revise e ative cada um na tela do contrato: só então a cobrança começa.`);
  if (ef.receitasRecebidas)
    res.observacoes.push(`${ef.receitasRecebidas === 1 ? "1 receita entrou recebida" : `${ef.receitasRecebidas} receitas entraram recebidas`}, com o recebimento na data da planilha (sem e-mail de confirmação ao cliente).`);
  const ligadas = resumoLigadasAContrato(ef.ligadasAContrato ?? []);
  if (ligadas) res.observacoes.push(ligadas);
  if (ef.despesasPagas)
    res.observacoes.push(`${ef.despesasPagas === 1 ? "1 despesa entrou paga" : `${ef.despesasPagas} despesas entraram pagas`}, com o pagamento na data da planilha.`);
  if (ef.clientesInativos)
    res.observacoes.push(`${ef.clientesInativos === 1 ? "1 cliente entrou inativo" : `${ef.clientesInativos} clientes entraram inativos`}, como no sistema anterior.`);
  if (ef.unidadesPrincipais)
    res.observacoes.push(`${ef.unidadesPrincipais} ${ef.unidadesPrincipais === 1 ? "cliente ganhou" : "clientes ganharam"} o local “Principal”, com o endereço do cadastro.`);
  if (cargosCriados.length)
    res.observacoes.push(`${cargosCriados.length === 1 ? "Cargo criado" : "Cargos criados"} (revise em Configurações › Cargos): ${cargosCriados.join(", ")}.`);
  if (categoriasCriadas.length)
    res.observacoes.push(`${categoriasCriadas.length === 1 ? "Categoria criada" : "Categorias criadas"} (revise em Estoque › Categorias de produto): ${categoriasCriadas.join(", ")}.`);
  const custos = itens.filter((x) => x.entidade === CUSTOS_INICIAIS).length;
  if (custos) {
    res.custosIniciais = custos;
    res.observacoes.push(`${custos === 1 ? "1 custo entrou" : `${custos} custos entraram`} como Saldo inicial.`);
  }
  if (ef.saldosIguais)
    res.observacoes.push(`${ef.saldosIguais} ${ef.saldosIguais === 1 ? "produto já estava" : "produtos já estavam"} com esse saldo: nada foi lançado.`);
  if (ef.principaisTrocados)
    res.observacoes.push(`${ef.principaisTrocados} ${entidade === "contatos" ? (ef.principaisTrocados === 1 ? "contato deixou" : "contatos deixaram") : (ef.principaisTrocados === 1 ? "local deixou" : "locais deixaram")} de ser o principal: a planilha marcou outro.`);
  // O lote: quem, quando, o arquivo e cada registro (para "Desfazer lote"). Por último: a data dele separa o que a
  // importação fez do movimento que veio depois
  if (o.arquivo !== undefined) {
    const lote = await tx.importacaoLote.create({
      data: { id: ef.loteId, empresaId, usuarioId, entidade, arquivo: o.arquivo.slice(0, 200) || "planilha", criados: res.criados, atualizados: res.atualizados, comErro: 0, avisos: res.avisos.length, criadoEm: new Date() },
      select: { id: true },
    });
    if (itens.length) await tx.importacaoLoteItem.createMany({ data: itens.map((x) => ({ ...x, empresaId, loteId: lote.id })) });
    res.loteId = lote.id;
  }
  return res;
}
