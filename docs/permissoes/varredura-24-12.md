# Varredura de permissão e separação entre empresas, 24/12

Escopo: a `master` inteira no #1612 (`bc41cbad1`), com todas as telas e rotas. Tudo na base local, com duas empresas fictícias, um registro de cada tabela em cada empresa e um usuário por perfil. Nada foi testado contra a produção. O repositório é público: cada falha está em uma linha, sem o modo de repetir.

## Resultado

- **Separação entre empresas: nenhuma falha.** Nenhuma rota, tela, exportação, PDF ou link entregou dado da outra empresa nem gravou nela.
- **Permissão: 6 falhas, todas dentro da própria empresa, corrigidas em 3 PRs.** Nenhuma mostrava salário, CPF ou documento pessoal.
- **Rota nova sem permissão agora reprova no teste** (`rotas-permissao-declarada`, no [#1629](https://github.com/35231478/frivo/pull/1629)).

| Falha | Quem alcançava | PR |
|---|---|---|
| Apoio da nota de serviço e regra da NF-e respondiam a qualquer login | Quem não tem Fiscal | [#1629](https://github.com/35231478/frivo/pull/1629) |
| Preço de venda e reajuste no cadastro de produtos, serviços, kits e tabelas | Quem não abre tela com preço | [#1630](https://github.com/35231478/frivo/pull/1630) |
| Valor e cotação do pedido de compra | Quem só vê a OS | [#1630](https://github.com/35231478/frivo/pull/1630) |
| Valor do pedido do cliente | Quem não vê valor na OS | [#1630](https://github.com/35231478/frivo/pull/1630) |
| Custo de manutenção e valor de documento na consulta do veículo | Técnico e Auxiliar | [#1630](https://github.com/35231478/frivo/pull/1630) |
| Cancelar NFS-e e trocar o vendedor da proposta com o módulo desligado | Quem já tinha a permissão | [#1631](https://github.com/35231478/frivo/pull/1631) |

## O que foi provado

| Prova | Tamanho | Resultado |
|---|---|---|
| Ler com o id da outra empresa | 297 rotas | 0 falhas |
| Listas, por perfil | 269 rotas, 9 perfis | 0 falhas |
| Telas com o id da outra empresa | 251 telas | 0 falhas |
| Portal do cliente | 16 rotas, 18 telas | 0 falhas |
| Gravar pelo endereço com o id da outra empresa | 565 métodos | 0 falhas |
| Gravar com o id da outra empresa no corpo | 9.655 pedidos | 0 falhas |
| Valor, custo, salário e documento na resposta, por perfil | 1.164 endereços, 9 perfis | As falhas da tabela de cima |
| Conta de folha para quem tem o financeiro sem a permissão Folha | 723 respostas abertas | Só o total somado, como decidido |
| Todos os módulos desligados | 811 leituras, 690 gravações | 2 falhas, corrigidas |
| Teste vencido | 822 gravações | Só conta, assinatura, exportação e encerramento passam. Ver "Limite conhecido" |
| Empresa inativa, com a sessão ainda aberta | 562 leituras com 9 perfis, 822 gravações com o administrador | Tudo recusado; ninguém entra de novo |
| Usuário inativo | 9 perfis | Tudo recusado |

Em 93 das 297 leituras o robô não teve um pedido de controle que abrisse, e o "não encontrado" sozinho não prova. Essas foram lidas no código, uma a uma: todas filtram pela empresa.

Links públicos, avisos dos bancos, da prefeitura e do WhatsApp, rotinas agendadas e Frivo IA foram conferidos pelos testes que já existem (`links-varredura-pg`, `nfse-webhook-pg`, `itau-adaptador-pg`, `whatsapp-*-pg`, `frivo-ia-ataques-pg`, `frivo-ia-ferramentas-pg`) e pela leitura do código. As rotinas pulam a empresa inativa. A conferência de notas e boletos já emitidos continua, e os links já enviados continuam abrindo, como descrito em `docs/encerramento-conta.md`.

Depois das três correções juntas, os 1.164 endereços foram abertos de novo com os 9 perfis: os valores da tabela de cima sumiram para quem não devia ver, nenhum valor novo apareceu e o administrador continuou abrindo tudo.

## Limite conhecido

No teste vencido, quem já estava com a sessão aberta ainda consegue algumas gravações até a sessão ser renovada. Só atinge a própria empresa. Encerrar a conta não tem esse intervalo. Fechar esse intervalo pede consultar a assinatura a cada pedido, ou derrubar a sessão: não foi mudado.

## Para decidir

Nada disto foi mudado.

1. **Auxiliar e preços da OS**: a lista de OS esconde os totais, mas a tela da OS e o relatório mostram o preço dos itens.
2. **Auxiliar e veículos**: a consulta do app não leva mais valor, mas a tela da ficha do veículo ainda mostra o custo de manutenção e o valor dos documentos.
3. **Valor da ART**: aparece para Atendente, Vendedor e Supervisor.
4. **Atendente e financeiro**: abre Contas a pagar e Contas financeiras e baixa as planilhas, porque o perfil tem Financeiro › Visualizar.
5. **Categorias e centros de custo**: qualquer login com acesso ao escritório lê e baixa a lista. Não tem valor.
6. **Vendedor e parceiro**: não existem como perfil pronto. O vendedor foi testado como Personalizado (vende, vê só os próprios, sem custo e sem financeiro). Não há portal nem acesso de parceiro.

## Erros que não são de permissão

Pedido malfeito devolve erro 500 no lugar de 400: logo do cliente, logo da empresa e equipamento removido da OS. Nada é gravado. Não corrigido aqui.

## O que não foi provado

- As telas foram abertas no servidor, por perfil. O que cada botão faz no navegador não foi clicado.
- Bancos, prefeitura, WhatsApp e e-mail: a recusa foi provada, o envio de verdade não.
- A consulta de CNPJ não respondeu na base local, sem rede.

## Perfil x tela

Levantada na `master` do #1612, com todos os módulos ligados. As correções acima mudam o conteúdo da tela, não quem abre.

- **sim**: abre.
- **sim\***: a permissão deixa, mas o registro fictício não existe ou a função não está ligada na base local.
- **outra**: o endereço leva a outra tela, que confere a permissão dela.
- **próprios**: só o que é do próprio vendedor.
- **·**: não abre.

Adm. = Administrador, Sup. = Supervisor, Fin. = Financeiro, Aten. = Atendente (Administrativo), Vend. = Vendedor (Personalizado), Aux. = Auxiliar, Téc. = Técnico, Cont. = Contador, Sem = login sem nenhuma permissão.

### Início e conta

| Tela | Adm. | Sup. | Fin. | Aten. | Vend. | Aux. | Téc. | Cont. | Sem |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `/anotacoes` | · | · | · | · | · | · | · | · | · |
| `/compartilhar` | sim | · | sim | · | · | · | · | sim | · |
| `/dashboard` | sim | sim | sim | sim | sim | sim | · | outra | sim |
| `/frivo-ia` | sim | sim | sim | sim | sim | sim | · | sim | sim |
| `/instalar` | sim | sim | sim | sim | sim | sim | sim | sim | sim |
| `/notificacoes` | sim | sim | sim | sim | sim | sim | · | sim | sim |
| `/pendencias` | sim | sim | sim | sim | sim | sim | · | sim | sim |
| `/perfil` | sim | sim | sim | sim | sim | sim | · | sim | sim |
| `/recentes` | sim | sim | sim | sim | sim | sim | · | sim | sim |
| `/sem-permissao` | sim | sim | sim | sim | sim | sim | sim | sim | sim |

### Atendimento e agenda

| Tela | Adm. | Sup. | Fin. | Aten. | Vend. | Aux. | Téc. | Cont. | Sem |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `/atendimento` | sim | · | · | · | · | · | · | · | · |
| `/atividades` | sim | sim | sim | sim | · | sim | · | · | · |
| `/atividades-do-dia` | sim | sim | sim | sim | · | sim | · | · | · |
| `/calendario` | sim | sim | · | · | · | sim | · | · | · |
| `/conversas` | sim | sim | sim | sim | · | sim | · | · | · |
| `/linha-do-tempo` | sim | sim | · | · | · | sim | · | · | · |
| `/mapa` | sim | sim | · | · | · | · | · | · | · |
| `/ocorrencias` | sim | sim | · | · | · | · | · | · | · |
| `/prazos` | outra | outra | outra | outra | · | outra | · | · | · |
| `/retornos` | sim | sim | · | · | · | · | · | · | · |
| `/retornos/confirmar` | sim | sim | · | · | · | · | · | · | · |

### Ordens de serviço e app

| Tela | Adm. | Sup. | Fin. | Aten. | Vend. | Aux. | Téc. | Cont. | Sem |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `/ordens` | sim | sim | sim | sim | · | sim | · | · | · |
| `/ordens/[id]` | sim | sim | sim | sim | · | sim | · | · | · |
| `/ordens/[id]/atividades/[atividadeId]/executar` | sim | sim | sim | sim | · | sim | outra | · | · |
| `/ordens/[id]/relatorio` | sim | sim | sim | sim | · | sim | · | · | · |
| `/ordens/conferir-materiais` | outra | outra | outra | outra | · | outra | · | · | · |
| `/ordens/cumprimento` | outra | outra | outra | outra | outra | outra | · | outra | outra |
| `/ordens/etapas` | sim | sim | sim | sim | · | sim | · | · | · |
| `/ordens/nova` | sim | sim | outra | outra | · | outra | · | · | · |
| `/tecnico` | sim | sim | sim | sim | · | sim | sim | · | · |

### Clientes, locais e equipamentos

| Tela | Adm. | Sup. | Fin. | Aten. | Vend. | Aux. | Téc. | Cont. | Sem |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `/clientes` | sim | sim | sim | sim | sim | · | · | · | · |
| `/clientes/[id]` | sim | sim | sim | sim | sim | · | · | · | · |
| `/clientes/[id]/editar` | sim | sim | sim | sim | sim | · | · | · | · |
| `/clientes/fornecedor/[id]` | sim* | sim* | sim* | sim* | sim* | · | · | · | · |
| `/clientes/novo` | sim | sim | sim | · | sim | · | · | · | · |
| `/equipamentos` | sim | sim | · | · | sim | sim | · | · | · |
| `/equipamentos/[id]` | sim | sim | · | · | sim | sim | · | · | · |
| `/equipamentos/[id]/editar` | sim | sim | · | · | outra | outra | · | · | · |
| `/equipamentos/conferir` | sim | sim | · | · | sim | sim | · | · | · |
| `/equipamentos/manuais` | sim | sim | · | · | sim | sim | · | · | · |
| `/equipamentos/novo` | sim | sim | · | · | outra | outra | · | · | · |
| `/equipamentos/novo/foto` | sim | sim | · | · | outra | outra | · | · | · |
| `/localizacoes` | sim | sim | sim | sim | sim | · | · | · | · |
| `/localizacoes/nova` | sim | sim | · | · | sim | · | · | · | · |
| `/qrcodes` | sim | sim | · | · | · | · | · | · | · |
| `/qrcodes/imprimir` | sim | sim | · | · | · | · | · | · | · |

### Orçamentos, contratos, obras e licitações

| Tela | Adm. | Sup. | Fin. | Aten. | Vend. | Aux. | Téc. | Cont. | Sem |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `/contratos` | sim | · | sim | sim | sim | · | · | · | · |
| `/contratos/[id]` | sim | · | sim | sim | sim | · | · | · | · |
| `/contratos/[id]/editar` | sim | · | sim | outra | outra | · | · | · | · |
| `/contratos/novo` | sim | · | sim | · | · | · | · | · | · |
| `/contratos/reajustes` | sim | · | sim | · | · | · | · | · | · |
| `/contratos/relatorio` | sim | · | sim | sim | sim | · | · | · | · |
| `/documentos-empresa` | sim | sim | sim | · | · | · | · | · | · |
| `/leads-site` | sim | · | sim | sim | sim | · | · | · | · |
| `/licitacoes` | sim | sim | sim | · | · | · | · | · | · |
| `/licitacoes/[id]` | sim | sim | sim | · | · | · | · | · | · |
| `/licitacoes/[id]/proposta` | sim | sim | sim | · | · | · | · | · | · |
| `/orcamentos` | sim | · | sim | sim | sim | · | · | · | · |
| `/orcamentos/[id]` | sim | · | sim | sim | próprios | · | · | · | · |
| `/orcamentos/[id]/editar` | sim | · | sim | outra | próprios | · | · | · | · |
| `/orcamentos/imprimir` | sim | · | sim | sim | sim | · | · | · | · |
| `/orcamentos/novo` | sim | · | sim | outra | sim | · | · | · | · |
| `/projetos` | sim | · | · | · | · | · | · | · | · |
| `/projetos/[id]` | sim | · | · | · | · | · | · | · | · |
| `/servicos` | sim | · | · | · | · | · | · | · | · |

### PMOC e ART

| Tela | Adm. | Sup. | Fin. | Aten. | Vend. | Aux. | Téc. | Cont. | Sem |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `/arts` | sim | sim | sim | sim | sim | · | · | · | · |
| `/pmoc` | sim | sim | · | · | · | · | · | · | · |
| `/pmoc/[id]` | sim | sim | · | · | · | · | · | · | · |
| `/pmoc/novo` | sim | sim | · | · | · | · | · | · | · |

### Estoque e compras

| Tela | Adm. | Sup. | Fin. | Aten. | Vend. | Aux. | Téc. | Cont. | Sem |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `/compras/pedidos` | sim | · | sim | · | · | · | · | · | · |
| `/compras/pedidos/[id]` | sim | sim | sim | sim | · | sim | · | · | · |
| `/compras/pedidos/[id]/editar` | sim | · | sim | · | · | · | · | · | · |
| `/compras/pedidos/novo` | sim | · | sim | · | · | · | · | · | · |
| `/compras/recorrentes` | outra | · | outra | · | · | · | · | · | · |
| `/estoque` | sim | sim | sim | sim | · | · | · | · | · |
| `/estoque/[produtoId]` | sim | sim | sim | sim | · | · | · | · | · |
| `/estoque/categorias-produto` | sim | · | · | · | · | · | · | · | · |
| `/estoque/contagens` | sim | · | · | · | · | · | · | · | · |
| `/estoque/contagens/[id]` | sim | · | · | · | · | · | · | · | · |
| `/estoque/contagens/[id]/contar` | sim | · | · | · | · | · | · | · | · |
| `/estoque/contagens/nova` | sim | · | · | · | · | · | · | · | · |
| `/estoque/devolucao` | sim | sim | · | · | · | · | · | · | · |
| `/estoque/devolucao/[osId]` | sim | sim | · | · | · | · | · | · | · |
| `/estoque/locais` | sim | · | · | · | · | · | · | · | · |
| `/estoque/marcas` | sim | · | · | · | · | · | · | · | · |
| `/estoque/movimentacoes` | sim | sim | sim | sim | · | · | · | · | · |
| `/estoque/movimentacoes/[id]/editar` | sim* | sim* | · | · | · | · | · | · | · |
| `/estoque/movimentacoes/nova` | sim | sim | · | · | · | · | · | · | · |
| `/estoque/notas` | sim | sim | sim | sim | · | · | · | sim | · |
| `/estoque/notas/[id]` | sim | sim | sim | sim | · | · | · | sim | · |
| `/estoque/produtos` | sim | · | · | · | · | · | · | · | · |
| `/estoque/relatorios/giro-abc` | sim | sim | sim | sim | · | · | · | · | · |
| `/estoque/relatorios/movimentacoes` | sim | sim | sim | sim | · | · | · | · | · |
| `/estoque/separacao` | sim | sim | · | · | · | · | · | · | · |
| `/estoque/separacao/[osId]` | sim | sim | · | · | · | · | · | · | · |
| `/estoque/tabelas-preco` | sim | · | · | · | · | · | · | · | · |
| `/estoque/unidades` | sim | · | · | · | · | · | · | · | · |
| `/estoque/veiculos` | sim | sim | sim | sim | · | · | · | · | · |

### Financeiro e fiscal

| Tela | Adm. | Sup. | Fin. | Aten. | Vend. | Aux. | Téc. | Cont. | Sem |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `/financeiro` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/agendador` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/agendador/novo` | sim | · | sim | sim | · | · | · | · | · |
| `/financeiro/categorias` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/centros-custo` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/competencia` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/competencia/imprimir` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/contas-bancarias` | outra | · | outra | outra | · | · | · | outra | · |
| `/financeiro/contas-financeiras` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/contas-pagar` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/contas-pagar/[id]` | outra | · | outra | outra | · | · | · | outra | · |
| `/financeiro/contas-pagar/[id]/editar` | sim | · | sim | · | · | · | · | · | · |
| `/financeiro/contas-pagar/[id]/recibo` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/contas-pagar/duplicadas` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/contas-pagar/importar` | sim | · | sim | sim | · | · | · | · | · |
| `/financeiro/contas-pagar/nova` | sim | · | sim | · | · | · | · | · | · |
| `/financeiro/contas-receber` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/contas-receber/[id]/recibo` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/contas-receber/importar` | sim | · | sim | sim | · | · | · | · | · |
| `/financeiro/contas-receber/nova` | sim | · | sim | sim | · | · | · | · | · |
| `/financeiro/custo-pessoal` | sim | · | sim | · | · | · | · | · | · |
| `/financeiro/custo-pessoal/colaborador` | outra | · | outra | outra | · | · | · | outra | · |
| `/financeiro/custo-pessoal/configurar-lancamento` | sim | · | sim | · | · | · | · | · | · |
| `/financeiro/custo-pessoal/encargos` | sim | · | sim | · | · | · | · | · | · |
| `/financeiro/custo-pessoal/importar` | sim | · | sim | · | · | · | · | · | · |
| `/financeiro/custo-pessoal/lancar` | sim | · | sim | · | · | · | · | · | · |
| `/financeiro/despesas-campo` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/extrato` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/extrato/imprimir` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/faturamento-contratos` | sim | · | sim | sim | · | · | · | · | · |
| `/financeiro/faturar` | sim | · | sim | sim | · | · | · | · | · |
| `/financeiro/faturas` | sim | · | sim | sim | · | · | · | · | · |
| `/financeiro/faturas/[id]` | sim | · | sim | sim | · | · | · | · | · |
| `/financeiro/faturas/[id]/editar` | sim | · | sim | sim | · | · | · | · | · |
| `/financeiro/faturas/nova` | sim | · | sim | sim | · | · | · | · | · |
| `/financeiro/fechamento` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/fiscal` | sim | · | sim | · | · | · | · | · | · |
| `/financeiro/fluxo-caixa` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/fluxo-caixa/categorias` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/fluxo-caixa/imprimir` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/fornecedores` | outra | · | outra | outra | · | · | · | outra | · |
| `/financeiro/historico` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/importacoes` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/medicoes` | outra | · | outra | outra | · | · | · | outra | · |
| `/financeiro/notas-fiscais` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/notas-fiscais/[id]` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/notas-recebidas` | outra | · | outra | outra | · | · | · | outra | · |
| `/financeiro/relatorios` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/relatorios/analise-centros` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/relatorios/baixas` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/relatorios/categorias-mensal` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/relatorios/compras-categorias` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/relatorios/consulta` | sim* | · | sim* | sim* | · | · | · | sim* | · |
| `/financeiro/relatorios/dre` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/relatorios/dre-centro-custo` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/relatorios/dre/configurar` | sim | · | · | · | · | · | · | · | · |
| `/financeiro/relatorios/impostos-notas` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/relatorios/inadimplentes` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/relatorios/margem` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/relatorios/novo` | sim | · | sim | sim | · | · | · | · | · |
| `/financeiro/relatorios/posicao-contas` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/relatorios/relacao-contas` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/relatorios/retencoes` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/relatorios/situacao-contratos` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/relatorios/situacao-orcamentos` | sim | · | sim | sim | · | · | · | · | · |
| `/financeiro/relatorios/vendas-clientes` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/relatorios/vendas-itens` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/relatorios/vendas-relacao` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/relatorios/vendas-vendedores` | sim | · | sim | sim | · | · | · | sim | · |
| `/financeiro/relatorios/visao-de-caixa` | sim | · | sim | · | · | · | · | sim | · |
| `/financeiro/relatorios/visao-de-caixa/configurar` | sim | · | · | · | · | · | · | · | · |

### Relatórios

| Tela | Adm. | Sup. | Fin. | Aten. | Vend. | Aux. | Téc. | Cont. | Sem |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `/relatorios` | sim | sim | sim | · | · | · | · | · | · |

### Equipe

| Tela | Adm. | Sup. | Fin. | Aten. | Vend. | Aux. | Téc. | Cont. | Sem |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `/admissoes` | sim | · | · | · | · | · | · | · | · |
| `/colaboradores` | sim | sim | · | · | · | · | · | · | · |
| `/colaboradores/[id]/editar` | sim | sim | · | · | · | · | · | · | · |
| `/colaboradores/novo` | sim | sim | · | · | · | · | · | · | · |
| `/desempenho` | sim | sim | · | · | · | · | · | · | · |
| `/desempenho/configuracao` | sim | · | · | · | · | · | · | · | · |
| `/desempenho/fechamento` | sim | · | · | · | · | · | · | · | · |
| `/desempenho/premiacoes` | sim | sim | · | · | · | · | · | · | · |
| `/desempenho/revisao` | sim | · | · | · | · | · | · | · | · |
| `/documentacao-equipe` | sim | · | · | · | · | · | · | · | · |
| `/documentacao-equipe/novo` | sim | · | · | · | · | · | · | · | · |
| `/equipes` | sim | sim | · | · | · | · | · | · | · |
| `/equipes/[id]/editar` | sim | sim | · | · | · | · | · | · | · |
| `/equipes/app-colaborador` | outra | outra | outra | outra | outra | outra | · | outra | outra |
| `/equipes/app-colaborador/metricas` | sim | · | · | · | · | · | · | · | · |
| `/equipes/montador` | outra | outra | · | · | · | · | · | · | · |
| `/equipes/novo` | outra | outra | · | · | · | · | · | · | · |
| `/tecnicos` | outra | outra | outra | outra | outra | outra | · | outra | outra |
| `/tecnicos/[id]/editar` | outra | outra | outra | outra | outra | outra | · | · | outra |
| `/tecnicos/novo` | outra | outra | outra | outra | outra | outra | · | · | outra |

### Veículos

| Tela | Adm. | Sup. | Fin. | Aten. | Vend. | Aux. | Téc. | Cont. | Sem |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `/veiculos` | sim | sim | · | · | · | sim | · | · | · |
| `/veiculos/[id]/editar` | sim | sim | · | · | · | sim | · | · | · |
| `/veiculos/checklist` | sim | sim | · | · | · | sim | sim | · | · |
| `/veiculos/novo` | sim | sim | · | · | · | outra | · | · | · |
| `/veiculos/qrcode` | sim | sim | · | · | · | sim | · | · | · |
| `/veiculos/viagens` | sim | sim | · | · | · | sim | · | · | · |

### Configurações

| Tela | Adm. | Sup. | Fin. | Aten. | Vend. | Aux. | Téc. | Cont. | Sem |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `/configuracoes` | sim | sim | sim | sim | · | sim | · | · | · |
| `/configuracoes/admissao` | outra | outra | outra | outra | outra | outra | · | · | outra |
| `/configuracoes/assinatura` | sim* | · | · | · | · | · | · | · | · |
| `/configuracoes/cargos` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/categorias-produto` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/checklists-veiculo` | sim | sim | · | · | · | sim | · | · | · |
| `/configuracoes/classificacoes` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/conta` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/contador` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/dados-fiscais` | outra | outra | outra | outra | outra | outra | · | · | outra |
| `/configuracoes/email` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/email/templates` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/financeiras` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/financeiro/categorias` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/financeiro/centros-custo` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/formularios` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/formularios-por-tipo` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/frivo-ia` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/historico` | sim | · | · | · | · | · | · | · | · |
| `/configuracoes/horario-comercial` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/impressao-os` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/integracoes/inter` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/kits-material` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/locais-estoque` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/marcadores` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/marcas` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/modelos-documento` | outra | outra | outra | outra | outra | outra | · | · | outra |
| `/configuracoes/motivos-pausa` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/nfe-produto` | outra | outra | outra | outra | outra | outra | · | · | outra |
| `/configuracoes/numeracao` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/operacionais` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/orcamento` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/perfis` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/portal` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/prazos` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/produtos` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/produtos/etiquetas` | sim | · | · | · | · | · | · | · | · |
| `/configuracoes/qr-code` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/retornos` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/servicos` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/tabelas-preco` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/termos` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/tipos-equipamento` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/tipos-os` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/unidades-medida` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/usuarios` | outra | · | · | · | · | · | · | · | · |
| `/configuracoes/whatsapp` | outra | outra | outra | outra | outra | outra | · | · | outra |
| `/perfis-acesso` | outra | outra | outra | outra | outra | outra | · | · | outra |

### Painel do dono do Frivo

| Tela | Adm. | Sup. | Fin. | Aten. | Vend. | Aux. | Téc. | Cont. | Sem |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `/admin/assinaturas` | · | · | · | · | · | · | · | · | · |
| `/admin/empresas` | · | · | · | · | · | · | · | · | · |
| `/admin/empresas/encerramentos` | · | · | · | · | · | · | · | · | · |
| `/admin/empresas/guarda` | · | · | · | · | · | · | · | · | · |
| `/admin/rotinas` | · | · | · | · | · | · | · | · | · |
