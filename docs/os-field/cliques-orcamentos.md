# Orçamentos: o que cada clique faz

A continuação de `cliques.md` (a OS aberta) e `cliques-operacional.md` (Atividades) para os Orçamentos, com os prints
op04 (lista), op05 (Geral) e op06 (Itens) do Field como referência. A regra é a mesma: copiar o desenho não basta,
cada botão funciona de verdade e nenhum fica sem ação. O Field vem descrito com palavras nossas; os prints dele não
entram no repositório. Tela de gestão: só no computador, prints em 1366 com a empresa de demonstração (dados
fictícios). O link público do orçamento continua pensado para o celular.

"Ligado" quer dizer conferido de ponta a ponta no navegador e nos testes citados.

## Lista (parte 18a)

Testes: `tests/unit/orcamentos-lista-field.test.ts`. Prints: `prints/parte18-antes-lista-1366.png` (antes),
`prints/parte18-lista-1366.png` e `prints/parte18-chip-situacoes-1366.png` (depois).

### O alto da lista

| Clique | Field | Frivo | Situação |
|---|---|---|---|
| Exportar Excel | Baixa a planilha | Baixa a planilha (CSV com ";", abre no Excel) das linhas da tela: o mesmo período, os mesmos chips, a mesma busca e a mesma ordem, até 5000 linhas. Colunas: Identificador, Cliente, Nome, Situação, Moeda, Serviços, Produtos, Desconto, Total, Validade, Criado em, Criado por, Vendedor e OS gerada. O "Ver só os próprios" do vendedor vale também (`GET /api/orcamentos/exportar`) | Ligado |
| Colunas | Liga e desliga colunas | O menu Colunas da tabela (pesquisar, "Todas as colunas", arrastar, Restaurar padrão), agora no alto, como no Field. Guardado por pessoa | Ligado |
| Atualizar | Carrega a lista de novo | Igual, girando enquanto carrega, sem perder filtros nem página | Ligado |
| Novo orçamento | Abre o orçamento novo | Abre `/orcamentos/novo`. Só para quem pode criar orçamento | Ligado |

### Filtrar por (os chips)

Cada chip abre a lista de opções com marcar e desmarcar e vale na hora (a escolha vai para o endereço: recarregar
ou mandar o link mantém o filtro). Ligado, o chip fica destacado, mostra o que está escolhido e ganha um X que o
limpa. "Limpar", ao lado, desliga todos os chips. Esc e o clique fora fecham a lista do chip.

| Chip | Field | Frivo | Situação |
|---|---|---|---|
| Situações | Escolhe uma ou mais situações | Rascunho, Enviado, Visualizado, Aprovado, Recusado, Vencido, Cancelado e Convertido (o ciclo do Frivo). Mais de uma soma. Sem o chip, o cancelado fica fora da lista, como antes; escolher "Cancelado" traz os cancelados | Ligado |
| Moeda | Escolhe a moeda | O Frivo trabalha só em real: a única opção é "Real (R$)" | Ligado |
| Cliente | Escolhe um ou mais clientes | Igual, com Pesquisar. O link antigo `?clienteId=` continua valendo | Ligado |
| Criado por | Escolhe quem criou | Igual, com Pesquisar: só quem já criou orçamento na empresa | Ligado |
| Etiquetas do cliente, Contratante, Etiquetas do orçamento | Filtram pelo cadastro | Ainda não aparecem: o Frivo não tem esses cadastros. Entram nas partes seguintes (ver Pendências) | A fazer |

O que era "Status" e "Cliente" no "Mais filtros" virou chip. No "Mais filtros" ficam o Tipo (comum ou proposta de
contrato) e "Mostrar cancelados".

### Só o Frivo (ficam)

- O período pela criação, com ‹ › e "Todo o período", a busca e o "Mais filtros".
- Os cartões Em aberto, Aprovados, Recusados, Vencidos e Total do período, que filtram ao clicar.
- O indicador Vistorias e orçamentos e o painel de totais embaixo da tabela.
- Na linha: baixar o PDF, enviar por e-mail e WhatsApp, e Cancelar/Reabrir.

## Pendências

1. **Orçamento por cima da lista** (Geral, Itens, Anexos, Histórico; Reabrir, Mais ações, Compartilhar, X; Esc).
2. **Itens em Produtos, Serviços e Despesas**, com Desconto, Subtotal e Total.
3. **Expirado travado**, com o aviso no rodapé e o Reabrir.
4. **Aprovado vira OS e conta a receber sozinho** (gerar-os-server e faturar-server), as duas nas abas do orçamento.
5. **Etiquetas e Contratante**: os chips que faltam, com o cadastro (SQL aditivo).
