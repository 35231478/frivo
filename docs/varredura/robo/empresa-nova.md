# Robô: empresa nova do zero

Rodada **completo** de 2026-12-18 22:59 (UTC), 2 min. Gerado por `tests/robo/empresa-nova.mjs`: não editar à mão.

Uma empresa criada pelo dono do Frivo a cada rodada, vazia: cadastro, troca da senha provisória, implantação, cada tela vazia e cada módulo opcional desligado (e religado).

## Resumo

| Grupo | Verificações | ok | Achados |
|---|---|---|---|
| cadastro | 3 | 3 | — |
| implantação | 2 | 2 | — |
| telas vazias | 143 | 143 | — |
| módulo desligado | 21 | 21 | — |

## Achados

Nenhum.

## Todas as verificações

### cadastro

- ok · o dono cria a empresa: CNPJ 74…; 1º administrador admin.1797634769737
- ok · senha provisória exige a troca: a API recusa até trocar
- ok · trocar a senha: a nova senha entra e a API abre

### implantação

- ok · marcar etapa sem dados: recusa com 400
- ok · a tela do começo (/inicio): HTTP 200

### telas vazias

- ok · /admissoes: abre sem erro
- ok · /arts: abre sem erro
- ok · /atendimento: abre sem erro
- ok · /atividades: abre sem erro
- ok · /calendario: abre sem erro
- ok · /clientes: estado vazio e botão de criar
- ok · /clientes/novo: abre sem erro
- ok · /colaboradores: estado vazio e botão de criar
- ok · /colaboradores/novo: abre sem erro
- ok · /compras/pedidos: estado vazio e botão de criar
- ok · /compras/pedidos/novo: abre sem erro
- ok · /configuracoes: abre sem erro
- ok · /configuracoes/admissao: abre sem erro
- ok · /configuracoes/cargos: abre sem erro
- ok · /configuracoes/categorias-produto: abre sem erro
- ok · /configuracoes/checklists-veiculo: abre sem erro
- ok · /configuracoes/classificacoes: abre sem erro
- ok · /configuracoes/conta: abre sem erro
- ok · /configuracoes/dados-fiscais: abre sem erro
- ok · /configuracoes/email: abre sem erro
- ok · /configuracoes/email/templates: abre sem erro
- ok · /configuracoes/financeiras: abre sem erro
- ok · /configuracoes/financeiro/categorias: abre sem erro
- ok · /configuracoes/financeiro/centros-custo: abre sem erro
- ok · /configuracoes/formularios: abre sem erro
- ok · /configuracoes/formularios-por-tipo: abre sem erro
- ok · /configuracoes/horario-comercial: abre sem erro
- ok · /configuracoes/impressao-os: abre sem erro
- ok · /configuracoes/integracoes/inter: abre sem erro
- ok · /configuracoes/kits-material: abre sem erro
- ok · /configuracoes/marcadores: abre sem erro
- ok · /configuracoes/modelos-documento: abre sem erro
- ok · /configuracoes/motivos-pausa: abre sem erro
- ok · /configuracoes/numeracao: abre sem erro
- ok · /configuracoes/operacionais: abre sem erro
- ok · /configuracoes/orcamento: abre sem erro
- ok · /configuracoes/perfis: abre sem erro
- ok · /configuracoes/portal: abre sem erro
- ok · /configuracoes/prazos: abre sem erro
- ok · /configuracoes/produtos: abre sem erro
- ok · /configuracoes/qr-code: abre sem erro
- ok · /configuracoes/retornos: abre sem erro
- ok · /configuracoes/servicos: abre sem erro
- ok · /configuracoes/tabelas-preco: abre sem erro
- ok · /configuracoes/termos: abre sem erro
- ok · /configuracoes/tipos-equipamento: abre sem erro
- ok · /configuracoes/tipos-os: abre sem erro
- ok · /configuracoes/usuarios: abre sem erro
- ok · /configuracoes/whatsapp: abre sem erro
- ok · /contratos: estado vazio e botão de criar
- ok · /contratos/novo: abre sem erro
- ok · /contratos/reajustes: abre sem erro
- ok · /contratos/relatorio: abre sem erro
- ok · /conversas: abre sem erro
- ok · /dashboard: abre sem erro
- ok · /desempenho: abre sem erro
- ok · /desempenho/configuracao: abre sem erro
- ok · /desempenho/fechamento: abre sem erro
- ok · /desempenho/premiacoes: abre sem erro
- ok · /desempenho/revisao: abre sem erro
- ok · /documentacao-equipe: estado vazio e botão de criar
- ok · /documentacao-equipe/novo: abre sem erro
- ok · /equipamentos: estado vazio e botão de criar
- ok · /equipamentos/conferir: abre sem erro
- ok · /equipamentos/novo: abre sem erro
- ok · /equipamentos/novo/foto: abre sem erro
- ok · /equipes: estado vazio e botão de criar
- ok · /equipes/app-colaborador: abre sem erro
- ok · /equipes/app-colaborador/metricas: abre sem erro
- ok · /equipes/montador: abre sem erro
- ok · /equipes/novo: abre sem erro
- ok · /estoque: abre sem erro
- ok · /estoque/contagens: abre sem erro
- ok · /estoque/devolucao: abre sem erro
- ok · /estoque/notas: abre sem erro
- ok · /estoque/separacao: abre sem erro
- ok · /financeiro: abre sem erro
- ok · /financeiro/categorias: abre sem erro
- ok · /financeiro/centros-custo: abre sem erro
- ok · /financeiro/competencia: abre sem erro
- ok · /financeiro/competencia/imprimir: abre sem erro
- ok · /financeiro/contas-bancarias: abre sem erro
- ok · /financeiro/contas-financeiras: abre sem erro
- ok · /financeiro/contas-pagar: estado vazio e botão de criar
- ok · /financeiro/contas-pagar/importar: abre sem erro
- ok · /financeiro/contas-pagar/nova: abre sem erro
- ok · /financeiro/contas-receber: estado vazio e botão de criar
- ok · /financeiro/contas-receber/importar: abre sem erro
- ok · /financeiro/contas-receber/nova: abre sem erro
- ok · /financeiro/custo-pessoal: abre sem erro
- ok · /financeiro/custo-pessoal/colaborador: abre sem erro
- ok · /financeiro/custo-pessoal/encargos: abre sem erro
- ok · /financeiro/custo-pessoal/importar: abre sem erro
- ok · /financeiro/despesas-campo: abre sem erro
- ok · /financeiro/extrato: abre sem erro
- ok · /financeiro/extrato/imprimir: abre sem erro
- ok · /financeiro/faturamento-contratos: abre sem erro
- ok · /financeiro/faturar: abre sem erro
- ok · /financeiro/faturas: estado vazio e botão de criar
- ok · /financeiro/faturas/nova: abre sem erro
- ok · /financeiro/fiscal: abre sem erro
- ok · /financeiro/fluxo-caixa: abre sem erro
- ok · /financeiro/fluxo-caixa/categorias: abre sem erro
- ok · /financeiro/fluxo-caixa/imprimir: abre sem erro
- ok · /financeiro/fornecedores: abre sem erro
- ok · /financeiro/historico: abre sem erro
- ok · /financeiro/medicoes: abre sem erro
- ok · /financeiro/notas-fiscais: abre sem erro
- ok · /financeiro/relatorios: abre sem erro
- ok · /financeiro/relatorios/dre: abre sem erro
- ok · /financeiro/relatorios/inadimplentes: abre sem erro
- ok · /financeiro/relatorios/relacao-contas: abre sem erro
- ok · /financeiro/relatorios/retencoes: abre sem erro
- ok · /financeiro/relatorios/visao-de-caixa: abre sem erro
- ok · /inicio: abre sem erro
- ok · /instalar: abre sem erro
- ok · /linha-do-tempo: abre sem erro
- ok · /mapa: abre sem erro
- ok · /ocorrencias: abre sem erro
- ok · /orcamentos: estado vazio e botão de criar
- ok · /orcamentos/novo: abre sem erro
- ok · /ordens: estado vazio e botão de criar
- ok · /ordens/conferir-materiais: abre sem erro
- ok · /ordens/cumprimento: abre sem erro
- ok · /ordens/etapas: abre sem erro
- ok · /ordens/nova: abre sem erro
- ok · /pendencias: abre sem erro
- ok · /perfil: abre sem erro
- ok · /perfis-acesso: abre sem erro
- ok · /pmoc: estado vazio e botão de criar
- ok · /pmoc/novo: abre sem erro
- ok · /prazos: abre sem erro
- ok · /projetos: abre sem erro
- ok · /qrcodes: abre sem erro
- ok · /qrcodes/imprimir: abre sem erro
- ok · /retornos: abre sem erro
- ok · /retornos/confirmar: abre sem erro
- ok · /tecnicos: estado vazio e botão de criar
- ok · /tecnicos/novo: abre sem erro
- ok · /veiculos: estado vazio e botão de criar
- ok · /veiculos/checklist: abre sem erro
- ok · /veiculos/novo: abre sem erro
- ok · hidratação do React: 1 tela(s) com o #418: vai para o relatório da varredura (relatorio.md), tela por tela

### módulo desligado

- ok · Frota: some do menu e do painel; 2 tela(s) e 4 rota(s) de API barradas; busca e avisos limpos
- ok · Compras: some do menu e do painel; 1 tela(s) e 2 rota(s) de API barradas; busca e avisos limpos
- ok · Equipamentos: some do menu e do painel; 2 tela(s) e 2 rota(s) de API barradas; busca e avisos limpos
- ok · QR Codes: some do menu e do painel; 2 tela(s) e 2 rota(s) de API barradas; busca e avisos limpos
- ok · PMOC: some do menu e do painel; 1 tela(s) e 1 rota(s) de API barradas; busca e avisos limpos
- ok · Estoque: some do menu e do painel; 1 tela(s) e 1 rota(s) de API barradas; busca e avisos limpos
- ok · Obras: some do menu e do painel; 1 tela(s) e 1 rota(s) de API barradas; busca e avisos limpos
- ok · Retorno programado: some do menu e do painel; 2 tela(s) e 2 rota(s) de API barradas; busca e avisos limpos
- ok · Orçamentos e leads: some do menu e do painel; 3 tela(s) e 2 rota(s) de API barradas; busca e avisos limpos
- ok · Contratos: some do menu e do painel; 1 tela(s) e 1 rota(s) de API barradas; busca e avisos limpos
- ok · Financeiro: some do menu e do painel; 1 tela(s) e 5 rota(s) de API barradas; busca e avisos limpos
- ok · NFS-e: some do menu e do painel; 2 tela(s) e 1 rota(s) de API barradas; busca e avisos limpos
- ok · Custo de pessoal: some do menu e do painel; 1 tela(s) e 1 rota(s) de API barradas; busca e avisos limpos
- ok · Desempenho: some do menu e do painel; 1 tela(s) e 5 rota(s) de API barradas; busca e avisos limpos
- ok · Admissão digital: some do menu e do painel; 2 tela(s) e 2 rota(s) de API barradas; busca e avisos limpos
- ok · Documentos do colaborador: some do menu e do painel; 1 tela(s) e 2 rota(s) de API barradas; busca e avisos limpos
- ok · Documentação da equipe: some do menu e do painel; 1 tela(s) e 2 rota(s) de API barradas; busca e avisos limpos
- ok · App do colaborador: some do menu e do painel; 1 tela(s) e 1 rota(s) de API barradas; busca e avisos limpos
- ok · Mapa da equipe: some do menu e do painel; 1 tela(s) e 1 rota(s) de API barradas; busca e avisos limpos
- ok · Portal do cliente: some do menu e do painel; 0 tela(s) e 1 rota(s) de API barradas; busca e avisos limpos
- ok · Relatórios gerenciais: some do menu e do painel; 1 tela(s) e 1 rota(s) de API barradas; busca e avisos limpos

