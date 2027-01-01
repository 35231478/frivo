/**
 * As páginas do painel (app/(dashboard)/**\/page.tsx), com todo parâmetro de rota escrito como "[id]".
 *
 * Uso: a trilha do topo só faz link de um segmento que tem página (auditoria 05/12, N1). Sem isso, "/compras",
 * "/veiculos/<id>" e "/ordens/<id>/atividades" viravam link para 404.
 *
 * A lista é conferida contra os arquivos reais em tests/unit/pontas-soltas-pr1.test.ts: página nova sem entrada aqui
 * (ou entrada sem página) quebra o teste.
 */
export const PAGINAS_DO_PAINEL: readonly string[] = [
  "/admin/assinaturas", "/admin/empresas", "/admin/empresas/encerramentos", "/admin/empresas/guarda", "/admin/rotinas", "/admissoes", "/assinatura/simulacao/[id]", "/anotacoes", "/arts", "/atendimento", "/atividades", "/atividades-do-dia", "/calendario",
  "/clientes", "/clientes/[id]", "/clientes/[id]/editar", "/clientes/fornecedor/[id]", "/clientes/novo",
  "/colaboradores", "/colaboradores/[id]/editar", "/colaboradores/novo",
  "/compras/pedidos", "/compras/pedidos/[id]", "/compras/pedidos/[id]/editar", "/compras/pedidos/novo", "/compras/recorrentes",
  "/configuracoes", "/configuracoes/admissao", "/configuracoes/assinatura", "/configuracoes/cargos", "/configuracoes/categorias-produto",
  "/configuracoes/checklists-veiculo", "/configuracoes/conta", "/configuracoes/contador", "/configuracoes/dados-fiscais", "/configuracoes/email",
  "/configuracoes/email/templates", "/configuracoes/financeiras", "/configuracoes/financeiro/categorias",
  "/configuracoes/financeiro/centros-custo", "/configuracoes/formularios", "/configuracoes/formularios-por-tipo",
  "/configuracoes/frivo-ia", "/configuracoes/historico", "/configuracoes/horario-comercial", "/configuracoes/feriados", "/configuracoes/impressao-os", "/configuracoes/integracoes/inter",
  "/configuracoes/kits-material", "/configuracoes/locais-estoque", "/configuracoes/unidades-medida", "/configuracoes/marcadores", "/configuracoes/memoria-da-empresa", "/configuracoes/marcas", "/configuracoes/classificacoes", "/configuracoes/modelos-documento", "/configuracoes/motivos-pausa", "/configuracoes/nfe-produto",
  "/configuracoes/numeracao", "/configuracoes/operacionais", "/configuracoes/orcamento", "/configuracoes/perfis",
  "/configuracoes/portal", "/configuracoes/prazos", "/configuracoes/produtos", "/configuracoes/produtos/etiquetas", "/configuracoes/qr-code",
  "/configuracoes/retornos", "/configuracoes/servicos", "/configuracoes/tabelas-preco", "/configuracoes/termos", "/configuracoes/tipos-equipamento",
  "/configuracoes/tipos-os", "/configuracoes/usuarios", "/configuracoes/whatsapp",
  "/contratos", "/contratos/[id]", "/contratos/[id]/editar", "/contratos/novo", "/contratos/reajustes", "/contratos/relatorio",
  "/compartilhar", "/conversas", "/dashboard",
  "/desempenho", "/desempenho/colaborador/[id]", "/desempenho/configuracao", "/desempenho/fechamento",
  "/desempenho/premiacoes", "/desempenho/revisao",
  "/documentacao-equipe", "/documentacao-equipe/novo", "/documentos-em-lote", "/documentos-em-lote/[id]", "/documentos-em-lote/novo", "/documentos-empresa",
  "/equipamentos", "/equipamentos/[id]", "/equipamentos/conferir", "/equipamentos/manuais", "/equipamentos/[id]/editar", "/equipamentos/novo", "/equipamentos/novo/foto",
  "/equipes", "/equipes/[id]/editar", "/equipes/app-colaborador", "/equipes/app-colaborador/metricas", "/equipes/montador", "/equipes/novo",
  "/estoque", "/estoque/[id]", "/estoque/contagens", "/estoque/contagens/nova", "/estoque/contagens/[id]", "/estoque/contagens/[id]/contar",
  "/estoque/categorias-produto", "/estoque/devolucao", "/estoque/devolucao/[id]", "/estoque/marcas", "/estoque/unidades", "/estoque/locais", "/estoque/notas", "/estoque/notas/[id]", "/estoque/produtos", "/estoque/separacao", "/estoque/tabelas-preco",
  "/estoque/separacao/[id]", "/estoque/veiculos", "/estoque/movimentacoes", "/estoque/movimentacoes/nova", "/estoque/movimentacoes/[id]/editar",
  "/estoque/relatorios/giro-abc", "/estoque/relatorios/movimentacoes", "/financeiro/relatorios/compras-categorias",
  "/financeiro", "/financeiro/categorias", "/financeiro/centros-custo", "/financeiro/contas-bancarias", "/financeiro/contas-financeiras", "/financeiro/contas-financeiras/[id]", "/financeiro/contas-financeiras/[id]/editar", "/financeiro/contas-pagar", "/financeiro/contas-pagar/[id]",
  "/financeiro/contas-pagar/[id]/editar", "/financeiro/contas-pagar/duplicadas", "/financeiro/contas-pagar/importar", "/financeiro/contas-pagar/nova", "/financeiro/contas-receber", "/financeiro/relatorios/baixas", "/financeiro/relatorios/consulta", "/financeiro/relatorios/novo", "/financeiro/relatorios/vendas-clientes", "/financeiro/relatorios/vendas-vendedores", "/financeiro/relatorios/vendas-relacao", "/financeiro/relatorios/vendas-itens",
  "/financeiro/contas-receber/importar", "/financeiro/contas-receber/nova", "/financeiro/custo-pessoal", "/financeiro/custo-pessoal/colaborador",
  "/financeiro/relatorios/impostos-notas",
  "/financeiro/folha-do-mes", "/financeiro/folha-do-mes/configurar",
  "/financeiro/custo-pessoal/colaborador/[id]", "/financeiro/custo-pessoal/encargos", "/financeiro/custo-pessoal/importar", "/financeiro/custo-pessoal/lancar", "/financeiro/custo-pessoal/configurar-lancamento",
  "/financeiro/competencia", "/financeiro/competencia/imprimir", "/financeiro/despesas-campo", "/financeiro/extrato", "/financeiro/extrato/imprimir", "/financeiro/faturamento-contratos", "/financeiro/faturar", "/financeiro/faturas", "/financeiro/faturas/[id]", "/financeiro/faturas/[id]/editar", "/financeiro/faturas/nova", "/financeiro/relatorios/margem", "/financeiro/relatorios/analise-centros", "/financeiro/relatorios/categorias-mensal",
  "/financeiro/fiscal", "/financeiro/fluxo-caixa", "/financeiro/fluxo-caixa/categorias", "/financeiro/fluxo-caixa/imprimir", "/financeiro/fornecedores", "/financeiro/historico", "/financeiro/importacoes", "/financeiro/relatorios/dre", "/financeiro/relatorios/visao-de-caixa","/financeiro/medicoes",
  "/financeiro/agendador", "/financeiro/agendador/[id]", "/financeiro/agendador/novo", "/financeiro/relatorios/dre/configurar", "/financeiro/relatorios/visao-de-caixa/configurar", "/financeiro/fechamento", "/financeiro/notas-fiscais", "/financeiro/notas-fiscais/[id]", "/financeiro/notas-recebidas", "/financeiro/relatorios", "/financeiro/relatorios/dre-centro-custo", "/financeiro/relatorios/inadimplentes", "/financeiro/relatorios/relacao-contas", "/financeiro/relatorios/posicao-contas", "/financeiro/relatorios/situacao-contratos", "/financeiro/relatorios/situacao-orcamentos", "/financeiro/relatorios/retencoes",
  "/frivo-ia", "/frivo-ia/pedido/[id]", "/instalar", "/leads-site", "/licitacoes", "/licitacoes/[id]", "/linha-do-tempo", "/localizacoes", "/localizacoes/[id]", "/localizacoes/nova", "/mapa",
  "/ocorrencias",
  "/orcamentos", "/orcamentos/[id]", "/orcamentos/[id]/editar", "/orcamentos/imprimir", "/orcamentos/novo",
  "/ordens", "/ordens/[id]", "/ordens/[id]/atividades/[id]/executar", "/ordens/conferir-materiais", "/ordens/cumprimento", "/ordens/etapas", "/ordens/ja-feita", "/ordens/nova",
  "/notificacoes", "/pendencias", "/perfil", "/perfis-acesso", "/pmoc", "/pmoc/[id]", "/pmoc/aprovar", "/pmoc/novo", "/prazos", "/projetos", "/projetos/[id]",
  "/qrcodes", "/qrcodes/imprimir", "/recentes", "/relatorios", "/retornos", "/retornos/confirmar","/sem-permissao", "/servicos", "/solicitacoes",
  "/tecnicos", "/tecnicos/[id]/editar", "/tecnicos/novo",
  "/veiculos", "/veiculos/[id]/editar", "/veiculos/checklist", "/veiculos/novo", "/veiculos/qrcode", "/veiculos/viagens",
];

const PAGINAS = new Set(PAGINAS_DO_PAINEL);

/** O caminho (com ids de verdade) tem página no painel? `ehId` diz quais segmentos são id de registro. */
export function temPaginaNoPainel(caminho: string, ehId: (seg: string) => boolean): boolean {
  const padrao = "/" + caminho.split("/").filter(Boolean).map((s) => (ehId(s) ? "[id]" : s)).join("/");
  return PAGINAS.has(padrao);
}
