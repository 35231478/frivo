# Contas a pagar: perguntas para o Edione

Cada pergunta vem com a sugestão. A proposta (`proposta.md`) já está escrita com a sugestão; se a resposta for
outra, muda só o item indicado.

**Regra desta fase (09/12):** seguir o Conta Azul de perto (mesma ordem, mesmos campos, mesmo caminho, mesmas
opções), com componentes, cores e identidade do Frivo, sem marca nem textos de ajuda deles. Melhorias próprias
do Frivo só depois que o financeiro estiver 100% concluído.

| # | Pergunta | Sugestão | Onde entra |
|---|---|---|---|
| 1 | **Repetição sem data para terminar.** Na receita você decidiu: a repetição tem sempre fim e sempre mostra "N/M". O contas a pagar do Frivo hoje aceita "sem data para terminar" (aluguel, internet): abre 12 meses e o sistema vai abrindo os seguintes todo dia. Fica igual à receita (sempre com fim) ou mantém o "sem data para terminar" na despesa? | **Igual à receita, sempre com fim** (até 120 vezes, dez anos no mensal). Um jeito só nos dois lados, o "5/12" sempre completo e todas as contas nascem de uma vez. As repetições sem fim que já existem continuam rodando como estão; ao editar uma delas, a tela pede o término. Antes do PR, um script só de leitura mostra quantas existem em cada empresa | Proposta 1.6, PR P4 |
| 2 | **Preencher com a ajuda da IA.** O Nova despesa ▾ do Conta Azul tem essa opção. Pelo print não dá para ver o que ela faz (ler um boleto, uma nota, uma foto?). Entra agora, e o que ela deve ler? | **Fica para depois do formulário**, com o print do que ela faz lá. O Frivo já lê a linha do boleto e já cadastra por foto (equipamento, documento do veículo); a IA da despesa usaria essas peças. Até lá, o botão abre direto o preenchimento manual | Proposta 1.2 |
| 3 | **Conta vencida na lista.** O Conta Azul marca a linha vencida com uma barra vermelha fina à esquerda. O Frivo pinta a linha inteira de vermelho claro, e o padrão visual do Frivo proíbe a faixa colorida à esquerda (as exceções registradas são o calendário e a linha da OS no Meu dia). Segue o Conta Azul? | **Segue o Conta Azul**: barra fina à esquerda, registrada como exceção no padrão visual (como o calendário), e a linha volta ao fundo branco. Vale para receber e pagar ao mesmo tempo | Proposta Parte 2, PR P6 |
| 4 | **Fornecedor obrigatório.** No Conta Azul o fornecedor da despesa é opcional (tarifa de banco, imposto). No Frivo é obrigatório desde a leva 5.2. Fica opcional? | **Opcional, como no Conta Azul.** A conta sem fornecedor mostra só a categoria na lista. As que nascem da nota de compra e do reembolso continuam com o fornecedor ou o colaborador de sempre | Proposta 1.4, PR P1 |
| 5 | **Agendado.** O lote do Conta Azul tem "Marcar como agendado" e "Desmarcar como agendado" (o pagamento já foi agendado no banco, mas ainda não saiu). A equipe usa? | **Entra**: guarda quando foi agendado e quem marcou, e a situação mostra "Agendado" até a conta ser paga. Não mexe em saldo nem nos cards | Proposta Parte 3, PR P7 |
| 6 | **Conta padrão.** O contas a pagar vai ganhar a conta de pagamento (de onde sai o dinheiro), que hoje não existe. A conta padrão do pagamento é a mesma do recebimento? | **A mesma**, a que já está marcada como padrão em Contas bancárias. Se algum dia precisar de duas, entra um segundo "padrão" no cadastro | Proposta Parte 0, PR P0 |

## Prints do Conta Azul que faltam

Só para consulta, como os outros: não entram no repositório. Os do Contas a receber (`docs/contas-receber/perguntas.md`)
valem para os dois lados (repetição, rateio, categorias). Para a despesa:

1. **Ações em lote**: a lista inteira (ela rola) e as janelas de "Alterar valor", "Alterar conta" e "Alterar
   vencimento e/ou previsão".
2. **Mais filtros**: a lista inteira (ela também rola).
3. **Preencher com a ajuda da IA**: a tela que abre.
4. **Menu da linha** de uma despesa e **o que abre ao clicar** numa despesa.
5. **Informar pagamento** (ou o nome que lá tiver): a janela.
6. **Salvar ▾** da Nova despesa aberto.
7. **Configurações de repetição** na despesa, com a lista aberta: para ver se lá a despesa oferece "sem data
   para terminar" (ajuda na pergunta 1).
8. **Importar ▾** e **Relatórios ▾** abertos, no contas a pagar.
9. O ⓘ da coluna **Pagamento**, aberto.

O PR P0 (conta de pagamento) não depende de nenhum deles. Cada um só é preciso no PR da sua parte.
