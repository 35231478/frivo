import { pode, type Acao, type Permissoes } from "@/lib/permissoes";
import { permissaoDeModuloDesligado, type ModulosDesligados } from "@/lib/modulos/catalogo";

/**
 * Ações em massa — definição PURA (tela e servidor): quais ações cada lista oferece e qual
 * permissão cada uma exige. A permissão é a MESMA da ação individual (RBAC do C4); o servidor
 * confere de novo, por item, em /api/acoes-massa.
 *
 * Ações reversíveis e seguras: inativar/reativar (soft-delete), exportar, gerar QR e aplicar
 * dados fiscais nos serviços (só os campos preenchidos).
 *
 * Exclusão definitiva em massa: só na tela Clientes e fornecedores (pedido do Edione, 23/12, como no Conta Azul) e só do
 * cadastro SEM nenhum histórico; com OS, orçamento, contrato, nota ou conta, o item é recusado com o motivo.
 *
 * A outra exceção irreversível é "cancelar" etiqueta QR (anotações de 02/12): etiqueta perdida/danificada precisa
 * morrer de vez para o equipamento receber outra — e nada é apagado (a etiqueta fica no banco, cancelada, com
 * motivo, quem, quando e de qual equipamento era). Ação irreversível leva `irreversivel` (a tela sempre pede a
 * confirmação reforçada, mesmo para um item só) e `motivoObrigatorio`.
 */

export const ENTIDADES = [
  "ordens", "equipamentos", "clientes", "orcamentos", "contratos", "veiculos", "colaboradores", "equipes",
  // Cadastros padronizados (lib/cadastros/registro.ts)
  "produtos", "servicos", "cargos", "categorias-financeiras", "perfis-acesso", "modelos-encargos",
  "tipos-equipamento", "tabelas-preco", "termos-referencia", "modelos-prazo", "fornecedores", "centros-custo", "categorias-produto", "marcas", "kits-material",
  "tipos-os", "motivos-pausa", "unidades-medida", "locais-estoque", "os-marcadores", "classificacoes-atividade",
  // Etiquetas QR (lib/qrcodes/regras.ts)
  "qrcodes",
  // Faturas: só seleção e exportar (cancelar segue pelo detalhe, um a um)
  "faturas",
] as const;
export type Entidade = (typeof ENTIDADES)[number];

export const ACOES_ITEM = ["inativar", "reativar", "gerar-qr", "aplicar-fiscal", "definir-categoria", "cancelar", "emitir-nfse", "excluir"] as const;
export type AcaoItem = (typeof ACOES_ITEM)[number];

/** Por requisição: acima disso o servidor recusa (evita timeout). A tela manda em partes menores. */
export const MAX_POR_REQUISICAO = 500;
/** Seleção máxima na tela (selecionar todos do filtro); o envio é dividido em partes. */
export const MAX_SELECAO = 2000;
/** Tamanho de cada parte enviada pela tela (para a barra de progresso andar). */
export const TAMANHO_PARTE = 50;
/** A partir daqui a confirmação pede para digitar a quantidade. */
export const LIMITE_CONFIRMACAO_REFORCADA = 50;

type Requisito = [modulo: string, acao: Acao];

export interface DefAcao {
  rotulo: string;
  /** Verbo no particípio para o resultado ("12 inativados") */
  feito: string;
  /** Basta UMA das permissões (igual à rota individual) */
  permissao: Requisito[];
  /** O que acontece, para o modal de confirmação */
  impacto: string;
  perigo?: boolean;
  /** Pede motivo (só onde ele é gravado: histórico da OS/contrato, observações de veículo/colaborador) */
  comMotivo?: boolean;
  /** O motivo é obrigatório (a tela não confirma sem ele e o servidor recusa o lote com 400) */
  motivoObrigatorio?: boolean;
  /** Não se desfaz: a tela sempre pede a confirmação reforçada (digitar a quantidade), mesmo para um item */
  irreversivel?: boolean;
  /** Exige TAMBÉM todas estas (além de uma de `permissao`) */
  exigeTambem?: Requisito[];
  /** Formulário no modal antes de confirmar (os valores vão junto com o lote) */
  formulario?: "fiscal-servico" | "categoria-produto";
  /**
   * A ação que devolve os registros ao que eram. Com ela, o resultado do lote oferece Desfazer, só para o que mudou agora e
   * só para o que volta inteiro (a regra do item avisa o que não volta, com `semVolta`: lib/acoes-massa/regras).
   */
  reversa?: AcaoItem;
  /** Resultado: "12 aplicados" (padrão: "12 feitas") */
  resultado?: [singular: string, plural: string];
  /** O título do modal e o botão de confirmar, antes do número (padrão: o rótulo): "Emitir NFS-e de" 2 faturas */
  titulo?: string;
  /** Quantos registros a tela manda por requisição (padrão TAMANHO_PARTE). Menor na ação que fala com outro sistema */
  tamanhoParte?: number;
}

export interface DefEntidade {
  modulo: string;
  singular: string;
  plural: string;
  acoes: Partial<Record<AcaoItem, DefAcao>>;
  /** A permissão que abre a lista, quando não é "<modulo> › visualizar" (faturas: "Financeiro › Faturas") */
  verLista?: Requisito;
}

export const ENTIDADE: Record<Entidade, DefEntidade> = {
  ordens: {
    modulo: "ordens", singular: "OS", plural: "OS",
    acoes: {
      inativar: {
        rotulo: "Cancelar", feito: "canceladas", permissao: [["ordens", "excluir"]], perigo: true, comMotivo: true,
        impacto: "As OS viram CANCELADAS e saem da lista padrão (histórico, atividades e anexos ficam guardados). OS que já entraram no financeiro (medição) não são canceladas e aparecem no resultado com o motivo.",
      },
    },
  },
  equipamentos: {
    modulo: "equipamentos", singular: "equipamento", plural: "equipamentos",
    acoes: {
      inativar: { reversa: "reativar", rotulo: "Inativar", feito: "inativados", permissao: [["equipamentos", "excluir"]], perigo: true, impacto: "Os equipamentos saem das listas e seletores. O histórico de atendimentos fica guardado, e eles podem ser reativados depois." },
      reativar: { reversa: "inativar", rotulo: "Reativar", feito: "reativados", permissao: [["equipamentos", "editar"]], impacto: "Os equipamentos voltam às listas e seletores." },
      "gerar-qr": { rotulo: "Gerar QR Code", feito: "com QR", permissao: [["equipamentos", "editar"], ["equipamentos", "criar"]], impacto: "Cada equipamento sem QR ganha um QR novo já vinculado. Quem já tem QR fica como está. No fim, as etiquetas podem ser impressas." },
    },
  },
  clientes: {
    // A tela é única (Clientes e fornecedores): a seleção traz os dois ("f:<id>" = quem é só fornecedor)
    modulo: "clientes", singular: "cadastro", plural: "cadastros",
    acoes: {
      // IN-20: Inativar e Reativar, como na ficha, nos locais e nos contatos (volta pelo filtro Inativos)
      inativar: { reversa: "reativar", rotulo: "Inativar", feito: "inativados", permissao: [["clientes", "excluir"]], perigo: true, impacto: "Os cadastros saem da lista e dos campos de escolher, e continuam na situação Inativo. Nada é apagado: OS, contratos e financeiro ficam." },
      reativar: { reversa: "inativar", rotulo: "Reativar", feito: "reativados", permissao: [["clientes", "editar"]], impacto: "Os cadastros voltam à lista e aos campos de escolher." },
      excluir: {
        rotulo: "Excluir", feito: "excluídos", permissao: [["clientes", "excluir"]], perigo: true, irreversivel: true, resultado: ["excluído", "excluídos"],
        impacto: "Só o cadastro sem nenhum histórico sai de vez, com os contatos e os locais. O que tem OS, orçamento, contrato, nota ou conta fica como está e aparece no resultado com o motivo.",
      },
    },
  },
  orcamentos: {
    modulo: "orcamentos", singular: "orçamento", plural: "orçamentos",
    acoes: {
      // Como no Conta Azul: a NFS-e da fatura de cada venda marcada (lib/nfse/emitir-orcamento-server)
      "emitir-nfse": {
        rotulo: "Gerar notas fiscais de serviço", feito: "enviadas", permissao: [["financeiro", "fiscal"]], resultado: ["venda com nota enviada", "vendas com nota enviada"],
        tamanhoParte: 10, titulo: "Gerar notas fiscais de serviço de",
        impacto: "A NFS-e sai da fatura de cada venda, no ambiente dos Dados fiscais. A que não puder emitir aparece no resultado com o motivo.",
      },
      inativar: {
        rotulo: "Cancelar", feito: "cancelados", permissao: [["orcamentos", "excluir"]], perigo: true,
        impacto: "Os orçamentos passam para Cancelado (o link público mostra \"cancelado\" e os lembretes param). Orçamentos convertidos em contrato, no financeiro ou aprovados em execução não são cancelados e aparecem no resultado com o motivo.",
      },
      reativar: { rotulo: "Reabrir", feito: "reabertos", permissao: [["orcamentos", "editar"]], impacto: "Orçamentos cancelados voltam para Rascunho e podem ser editados. Os que não estão cancelados ficam como estão." },
      excluir: {
        rotulo: "Excluir", feito: "excluídos", permissao: [["orcamentos", "excluir"]], perigo: true, irreversivel: true, resultado: ["excluído", "excluídos"],
        impacto: "Os orçamentos saem de vez, com o link enviado ao cliente. O aprovado e o que tem OS, cobrança ou pedido ficam, com o motivo no resultado.",
      },
    },
  },
  contratos: {
    modulo: "contratos", singular: "contrato", plural: "contratos",
    acoes: {
      inativar: {
        rotulo: "Suspender", feito: "suspensos", permissao: [["contratos", "editar"]], perigo: true, comMotivo: true,
        impacto: "Os contratos passam para Suspenso (a mudança entra no histórico de status de cada um). Encerrados e cancelados não mudam. Eles podem ser reativados depois.",
      },
      reativar: { rotulo: "Reativar", feito: "reativados", permissao: [["contratos", "editar"]], impacto: "Contratos suspensos voltam para Ativo (com registro no histórico). Encerrados ou cancelados só pela tela do contrato." },
    },
  },
  veiculos: {
    modulo: "veiculos", singular: "veículo", plural: "veículos",
    acoes: {
      inativar: { reversa: "reativar", rotulo: "Inativar", feito: "inativados", permissao: [["veiculos", "excluir"]], perigo: true, comMotivo: true, impacto: "Os veículos saem das listas e do checklist. Checklists, manutenções e documentos ficam guardados (a inativação é anotada nas observações)." },
      reativar: { reversa: "inativar", rotulo: "Reativar", feito: "reativados", permissao: [["veiculos", "gerenciar"]], impacto: "Os veículos voltam às listas e ao checklist." },
    },
  },
  colaboradores: {
    modulo: "equipes", singular: "colaborador", plural: "colaboradores",
    acoes: {
      inativar: { reversa: "reativar", rotulo: "Inativar", feito: "inativados", permissao: [["equipes", "excluir"]], perigo: true, comMotivo: true, impacto: "Os colaboradores saem das listas e dos seletores de técnico. Atividades, OS e equipes ficam como estão (reatribua o que estiver em aberto). Não bloqueia o login de quem também é usuário." },
      reativar: { reversa: "inativar", rotulo: "Reativar", feito: "reativados", permissao: [["equipes", "gerenciar"]], impacto: "Os colaboradores voltam às listas e seletores." },
    },
  },
  equipes: {
    modulo: "equipes", singular: "equipe", plural: "equipes",
    acoes: {
      inativar: { rotulo: "Inativar", feito: "inativadas", permissao: [["equipes", "excluir"]], perigo: true, comMotivo: true, impacto: "As equipes saem da lista e dos campos de escolher. Colaboradores, líder e veículos continuam vinculados." },
      reativar: { rotulo: "Reativar", feito: "reativadas", permissao: [["equipes", "gerenciar"]], impacto: "As equipes voltam à lista e aos campos de escolher." },
    },
  },
  // Cadastros padronizados: inativar/reativar com a permissão do registro (lib/cadastros/registro.ts)
  produtos: {
    ...acoesCadastro("produto", "produtos"),
    acoes: {
      ...acoesCadastro("produto", "produtos").acoes,
      // E3.3 (bônus): a categoria (E3.1) de vários produtos de uma vez, pela mesma edição do cadastro
      "definir-categoria": {
        rotulo: "Definir categoria", feito: "atualizados", formulario: "categoria-produto", resultado: ["atualizado", "atualizados"],
        permissao: [["configuracoes", "gerenciar"]],
        impacto: "A categoria escolhida é gravada em todos os produtos selecionados (“Sem categoria” tira a categoria). Cada produto passa pela mesma validação do cadastro; o que já estava assim não muda.",
      },
    },
  },
  servicos: {
    ...acoesCadastro("serviço", "serviços"),
    acoes: {
      ...acoesCadastro("serviço", "serviços").acoes,
      // Mesmas permissões de editar o serviço + mudar dados fiscais (a trava por campo do registro)
      "aplicar-fiscal": {
        rotulo: "Aplicar dados fiscais (NFS-e)", feito: "atualizados", formulario: "fiscal-servico", resultado: ["aplicado", "aplicados"],
        permissao: [["financeiro", "fiscal"]], exigeTambem: [["configuracoes", "gerenciar"]],
        impacto: "Os campos preenchidos abaixo são gravados em todos os serviços selecionados. Campo vazio não muda nada. Cada serviço passa pela mesma validação do cadastro.",
      },
    },
  },
  cargos: acoesCadastro("cargo", "cargos"),
  "categorias-financeiras": acoesCadastro("categoria", "categorias", true),
  // Travas de cada um (perfil padrão, o próprio perfil, modelo padrão) valem por item no lote
  "perfis-acesso": acoesCadastro("perfil de acesso", "perfis de acesso"),
  "modelos-encargos": acoesCadastro("modelo de encargos", "modelos de encargos", false, ["financeiro", "folha"]),
  "tipos-equipamento": acoesCadastro("tipo de equipamento", "tipos de equipamento"),
  "tabelas-preco": acoesCadastro("tabela de preços", "tabelas de preços", true),
  "termos-referencia": acoesCadastro("termo de referência", "termos de referência"),
  "modelos-prazo": acoesCadastro("modelo de etapas", "modelos de etapas"),
  // como no cadastro: quem lança contas a pagar OU quem gerencia as configurações (com o Financeiro desligado, só a 2ª)
  fornecedores: acoesCadastro("fornecedor", "fornecedores", false, ["financeiro", "fluxoCaixa"], [["configuracoes", "gerenciar"]]),
  "centros-custo": acoesCadastro("centro de custo", "centros de custo"),
  "categorias-produto": acoesCadastro("categoria de produto", "categorias de produto", true),
  marcas: acoesCadastro("marca", "marcas", true),
  "kits-material": acoesCadastro("kit de produtos", "kits de produtos"),
  "tipos-os": acoesCadastro("tipo de OS", "tipos de OS"),
  "motivos-pausa": acoesCadastro("motivo de pausa", "motivos de pausa"),
  "unidades-medida": acoesCadastro("unidade de medida", "unidades de medida", true),
  "locais-estoque": acoesCadastro("local de estoque", "locais de estoque"),
  "os-marcadores": acoesCadastro("marcador", "marcadores"),
  "classificacoes-atividade": acoesCadastro("classificação", "classificações", true),
  // QR Codes: as três com "QR Codes › gerenciar" (a mesma permissão das ações da linha e das rotas /api/qrcodes)
  qrcodes: {
    modulo: "qrcodes", singular: "etiqueta", plural: "etiquetas",
    acoes: {
      inativar: {
        rotulo: "Inativar", feito: "inativadas", permissao: [["qrcodes", "gerenciar"]], perigo: true, comMotivo: true, motivoObrigatorio: true,
        resultado: ["inativada", "inativadas"],
        impacto: "A leitura das etiquetas deixa de abrir a página do equipamento (e o app do colaborador não as reconhece). O vínculo fica, e elas podem ser reativadas depois.",
      },
      reativar: {
        rotulo: "Reativar", feito: "reativadas", permissao: [["qrcodes", "gerenciar"]], resultado: ["reativada", "reativadas"],
        impacto: "As etiquetas inativas voltam a valer. Etiqueta cancelada não volta (aparece no resultado com o motivo).",
      },
      cancelar: {
        rotulo: "Cancelar etiqueta", feito: "canceladas", permissao: [["qrcodes", "gerenciar"]], perigo: true, irreversivel: true,
        comMotivo: true, motivoObrigatorio: true, resultado: ["cancelada", "canceladas"],
        impacto: "Para etiqueta perdida ou danificada. A etiqueta morre de vez: não abre mais nada, não é lida pelo app, não pode ser vinculada nem reativada. O equipamento dela fica SEM etiqueta e pode receber uma nova. Fica guardado quem cancelou, quando, o motivo e de qual equipamento era.",
      },
    },
  },
  faturas: {
    modulo: "financeiro", verLista: ["financeiro", "medicoes"], singular: "fatura", plural: "faturas",
    acoes: {
      // Lacuna do Conta Azul ("Gerar notas fiscais" na lista de vendas de serviço): a emissão de sempre, fatura a fatura
      // (lib/nfse/emitir-lote-server). De 10 em 10, porque cada nota passa pelo PlugNotas
      "emitir-nfse": {
        rotulo: "Emitir NFS-e", feito: "enviadas", permissao: [["financeiro", "fiscal"]], resultado: ["fatura com nota enviada", "faturas com nota enviada"],
        tamanhoParte: 10, titulo: "Emitir NFS-e de",
        impacto: "Cada fatura passa pela mesma emissão do botão \"Emitir NFS-e\" dela, no ambiente do emitente (homologação ou produção, como está em Dados fiscais). A fatura que ainda não foi aprovada, que já tem nota ou em que falta algum dado não emite: ela aparece no resultado com o motivo, e as outras seguem.",
      },
    },
  },
};

/** Ações em massa de um cadastro padronizado: inativar/reativar com a permissão do registro. */
function acoesCadastro(singular: string, plural: string, feminino = false, requisito: Requisito = ["configuracoes", "gerenciar"], alternativas: Requisito[] = []): DefEntidade {
  const o = feminino ? "as" : "os";
  // as mesmas portas do cadastro (lib/cadastros/registro): qualquer uma passa
  const permissao = [requisito, ...alternativas];
  return {
    modulo: requisito[0], singular, plural,
    acoes: {
      inativar: {
        reversa: "reativar",
        rotulo: "Inativar", feito: `inativad${o}`, permissao, perigo: true,
        impacto: `${feminino ? "As" : "Os"} ${plural} saem das listas e dos seletores para novas escolhas. Nada é apagado: os registros que já ${feminino ? "as" : "os"} usam continuam iguais e dá para reativar depois.`,
      },
      reativar: { reversa: "inativar", rotulo: "Reativar", feito: `reativad${o}`, permissao, impacto: `${feminino ? "As" : "Os"} ${plural} voltam às listas e aos seletores.` },
    },
  };
}

/** Exportar: ver a lista + "Relatórios › Exportar". */
export function requisitosExportar(entidade: Entidade): Requisito[][] {
  return [[verLista(entidade)], [["relatorios", "exportar"]]];
}

/**
 * `desligados` (os módulos desligados da empresa): a mesma regra do servidor — basta UMA porta aceita que a
 * pessoa TEM fora de módulo desligado (ex.: "Aplicar dados fiscais" some com a NFS-e desligada).
 */
export function podeAcao(permissoes: Permissoes | null | undefined, role: string | undefined, entidade: Entidade, acao: AcaoItem, desligados?: ModulosDesligados | null) {
  const def = ENTIDADE[entidade].acoes[acao];
  return !!def && def.permissao.some(([m, a]) => pode(permissoes, m, a, role) && !permissaoDeModuloDesligado(desligados, m, a))
    && (def.exigeTambem ?? []).every(([m, a]) => pode(permissoes, m, a, role));
}

export function podeExportar(permissoes: Permissoes | null | undefined, role: string | undefined, entidade: Entidade) {
  return requisitosExportar(entidade).every((grupo) => grupo.some(([m, a]) => pode(permissoes, m, a, role)));
}

export function podeVerLista(permissoes: Permissoes | null | undefined, role: string | undefined, entidade: Entidade) {
  const [m, a] = verLista(entidade);
  return pode(permissoes, m, a, role);
}

function verLista(entidade: Entidade): Requisito {
  return ENTIDADE[entidade].verLista ?? [ENTIDADE[entidade].modulo, "visualizar"];
}

/** O perfil tem alguma ação em massa nesta lista? (sem nenhuma, a lista não mostra checkboxes) */
export function temAcaoMassa(permissoes: Permissoes | null | undefined, role: string | undefined, entidade: Entidade) {
  return podeExportar(permissoes, role, entidade) || ACOES_ITEM.some((a) => podeAcao(permissoes, role, entidade, a));
}
