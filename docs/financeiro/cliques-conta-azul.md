# Cliques: Conta Azul e Frivo, 30 tarefas do financeiro

Regra: o Frivo nunca tem mais cliques nem mais telas que o Conta Azul. A tabela é `cliques-conta-azul.csv`.

## Resultado

| | Antes | Com as correções |
|---|---|---|
| Ganha | 20 | 22 |
| Empata | 5 | 8 |
| Perde | 5 | 0 |

Cliques e telas das cinco que perdiam:

| Tarefa | Conta Azul | Antes (1440 / 390) | Depois (1440 / 390) | Correção |
|---|---|---|---|---|
| 01 Lançar despesa já paga | 3 e 1 | 6 e 3 / 7 e 3 | 3 e 1 / 3 e 1 | Chave "Pago" na Nova despesa e "Recebido" na Nova receita |
| 11 Transferir entre contas | 3 e 1 | 4 e 2 / 5 e 2 | 3 e 1 / 3 e 1 | Transferência no menu Novo do painel; a descrição se preenche sozinha |
| 18 Emitir a NFS-e de uma venda | 5 e 2 | 5 e 4 / 6 e 4 | 4 e 2 / 5 e 2 | Notas fiscais › Em aberto lista as faturas, com Emitir na linha |
| 19 Lançar a venda de um serviço | 2 e 2 | 4 e 3 / 5 e 3 | 2 e 2 / 2 e 2 | "Nova fatura" no gráfico de vendas do painel |
| 27 Achar um lançamento pelo valor | 2 e 1 | não achava | 1 e 1 / 2 e 1 | A pesquisa do Extrato, de Contas a receber e de Contas a pagar acha pelo valor |

O "depois" foi medido com os quatro lotes juntos, em todas as 30 tarefas.

Duas tarefas têm **um campo a mais** no Frivo: o motivo, ao desfazer uma baixa (10) e ao excluir em lote (29). Nos cliques
e nas telas o Frivo não perde nelas. Tirar o motivo é decisão do Edione, porque ele fica no histórico.

## Como foi contado

- **Partida:** a Visão geral, já aberta, nos dois sistemas.
- **Clique:** cada toque em botão, menu, linha ou caixa. Passar o mouse não conta. No celular, abrir o menu "Mais" conta.
- **Campo:** cada campo preenchido ou escolhido em uma lista. O clique para entrar nele já está dentro do campo.
- **Tela:** cada endereço novo ou janela que se abre por cima. A tela de partida, os menus e o calendário não contam.
- **Achar a linha** na lista não conta em nenhum dos dois.
- **O que a tela já traz preenchido** não conta, nos dois.

**Tempo.** A parte da pessoa é estimada do mesmo jeito nos dois lados: 2,65 s por clique e 5,45 s por campo. No Frivo entra a
espera medida, em servidor local e uma tarefa por vez. No Conta Azul a espera **não** foi medida: o tempo dele está sem ela,
e por isso aparece menor do que é.

**De onde vem o Conta Azul.** Da Central de Ajuda e das imagens dela, com o endereço em `fonte_conta_azul`. Ninguém mediu no
Conta Azul aberto. Onde a imagem pode ser de versão antiga, a tela está em "Falta print".

**Como o Frivo foi medido.** `cliques-robo.mjs` faz as 30 tarefas em 1440 e em 390, com dados fictícios, e confere no banco que
a tarefa foi mesmo feita. Nota, e-mail e banco são simulados.

## Falta print

O que muda uma contagem desta tabela. A lista completa das telas está em `auditoria-padrao-ca.md`.

1. **Nova despesa** com "Pago" marcado: a data e a conta aparecem ou não? (01)
2. **Nova despesa ▾** aberto. (01, 02)
3. **Nova despesa com Repetir**: a tela depois do OK e o que aparece ao salvar. (03)
4. **Contas a pagar › Selecionar lançamentos ▾** aberto. (07, 25, 29)
5. **Informar pagamento**: a janela inteira, com o valor mudado para uma baixa parcial. (09)
6. **Conta › Importar**: as telas depois de escolher o arquivo OFX. (12)
7. **Desfazer conciliação**: a pergunta "Apenas desfazer" e a que vem depois. (17)
8. **Vendas de serviços › Emitir NFS-e**: as telas da versão de hoje, até a nota sair. (18)
9. **Visão geral**: onde cai o clique em "Vencidos". (22)
10. **Editar parcela**: a tela inteira, com o vencimento e o anexo. (24, 26)
11. **Extrato › Exportar** aberto: pergunta Excel ou PDF? (30)
12. **Estornar pagamento**: a opção no menu e a janela que abre.
13. **Excluir despesa**: a pergunta na avulsa, em uma parcela de 3 e na que se repete. (Na que se repete, a D-70 já decidiu; o print confirma.)
14. **Detalhes da despesa** com pagamento parcial: como aparece o que falta pagar.
15. **Mexer em pagamento conciliado**: o aviso ao estornar ou editar.
