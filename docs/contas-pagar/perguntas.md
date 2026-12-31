# Contas a pagar: perguntas para o Edione

Cada pergunta vem com a sugestão. **Todas respondidas, todas como a sugestão:** 1 a 6 em 09/12 (23:23, "pode
fazer tudo com sugestão"); 7 e 8 em 10/12 (06:32, "sim, igual à sugestão"). A proposta (`proposta.md`) já estava
escrita com a sugestão e agora diz que é o decidido.

**Regra desta fase (09/12):** seguir o Conta Azul de perto (mesma ordem, mesmos campos, mesmo caminho, mesmas
opções), com componentes, cores e identidade do Frivo, sem marca nem textos de ajuda deles. Melhorias próprias
do Frivo só depois que o financeiro estiver 100% concluído.

**Perguntas novas (10/12, 06:33):** "Posta todas as NOVAS perguntas sempre igual CÁ" (CÁ = Conta Azul). Toda pergunta nova se
resolve igual ao Conta Azul, sem esperar resposta: entra aqui já com a resposta "Igual ao Conta Azul (regra de
10/12)", com o print que mostra como é lá. Só volta ao Edione o que o Conta Azul não mostra ou o que bate de frente
com uma regra do Frivo (dado real, multiempresa, SQL só aditivo).

| # | Pergunta | Sugestão | Resposta | Onde entra |
|---|---|---|---|---|
| 1 | **Repetição sem data para terminar.** Na receita você decidiu: a repetição tem sempre fim e sempre mostra "N/M". O contas a pagar do Frivo hoje aceita "sem data para terminar" (aluguel, internet): abre 12 meses e o sistema vai abrindo os seguintes todo dia. Fica igual à receita (sempre com fim) ou mantém o "sem data para terminar" na despesa? | **Igual à receita, sempre com fim** (até 120 vezes, dez anos no mensal). Um jeito só nos dois lados, o "5/12" sempre completo e todas as contas nascem de uma vez. As repetições sem fim que já existem continuam rodando como estão; ao editar uma delas, a tela pede o término. Antes do PR, um script só de leitura mostra quantas existem em cada empresa. **Print de 10/12:** no Conta Azul a despesa também não tem "sem data para terminar" (só "N vezes" e, no Personalizar, "Após N ocorrências"): a sugestão fica mais forte | Sim (09/12) | Proposta 1.6, PR P4 |
| 2 | **Preencher com a ajuda da IA.** O Nova despesa ▾ do Conta Azul tem essa opção. Pelo print não dá para ver o que ela faz (ler um boleto, uma nota, uma foto?). Entra agora, e o que ela deve ler? | **Fica para depois do formulário**, com o print do que ela faz lá. O Frivo já lê a linha do boleto e já cadastra por foto (equipamento, documento do veículo); a IA da despesa usaria essas peças. Até lá, o botão abre direto o preenchimento manual. **Print de 10/12:** lá ela abre uma tela de Importações: o arquivo (enviado ou o boleto que chegou pelo banco) ao lado dos lançamentos que ela extraiu, para confirmar, editar ou descartar. A pergunta fica: entra, e lendo o quê (boleto em PDF, foto de nota)? | Sim (09/12) | Proposta 1.2 |
| 3 | **Conta vencida na lista.** O Conta Azul marca a linha vencida com uma barra vermelha fina à esquerda. O Frivo pinta a linha inteira de vermelho claro, e o padrão visual do Frivo proíbe a faixa colorida à esquerda (as exceções registradas são o calendário e a linha da OS no Meu dia). Segue o Conta Azul? | **Segue o Conta Azul**: barra fina à esquerda, registrada como exceção no padrão visual (como o calendário), e a linha volta ao fundo branco. Vale para receber e pagar ao mesmo tempo. **Print de 10/12:** confirmado, a linha vencida tem a barra vermelha fina à esquerda | Sim (09/12) | Proposta Parte 2, PR P6 |
| 4 | **Fornecedor obrigatório.** No Conta Azul o fornecedor da despesa é opcional (tarifa de banco, imposto). No Frivo é obrigatório desde a leva 5.2. Fica opcional? | **Opcional, como no Conta Azul.** A conta sem fornecedor mostra só a categoria na lista. As que nascem da nota de compra e do reembolso continuam com o fornecedor ou o colaborador de sempre | Sim (09/12) | Proposta 1.4, PR P1 |
| 5 | **Agendado.** O lote do Conta Azul tem "Marcar como agendado" e "Desmarcar como agendado" (o pagamento já foi agendado no banco, mas ainda não saiu). A equipe usa? | **Entra**: guarda quando foi agendado e quem marcou, e a situação mostra "Agendado" até a conta ser paga. Não mexe em saldo nem nos cards | Sim (09/12) | Proposta Parte 3, PR P7 |
| 6 | **Conta padrão.** O contas a pagar vai ganhar a conta de pagamento (de onde sai o dinheiro), que hoje não existe. A conta padrão do pagamento é a mesma do recebimento? | **A mesma**, a que já está marcada como padrão em Contas bancárias. Se algum dia precisar de duas, entra um segundo "padrão" no cadastro | Sim (09/12) | Proposta Parte 0, PR P0 |
| 7 | **Conta obrigatória no pagamento.** No "Informar pagamento" do Conta Azul a conta é obrigatória (print de 10/12). No Frivo, depois do P0, ela já vem marcada, mas dá para deixar "Não informada", como no recebimento hoje. Fica obrigatória? | **Obrigatória, nos dois lados ao mesmo tempo** (pagamento e recebimento, na linha e no lote): é o que faz o saldo das contas bancárias fechar. A janela já vem com a conta, então ninguém precisa escolher. Os pagamentos antigos sem conta ficam como estão | Sim (10/12). Feito no pagar (linha e lote); o receber liga na sessão de Contas a receber, com o mesmo campo comum | PR da pergunta 7 (pagar); o receber, na sessão de Contas a receber |
| 8 | **Editar e Excluir em lote.** O lote do Conta Azul termina com "Editar" e "Excluir". No Frivo conta lançada não se apaga (cancelar deixa no histórico) e não há edição em lote. Entram? | **Excluir vira o Cancelar de hoje**, com motivo. **Editar em lote fica para depois do financeiro 100%**: as ações "Alterar ..." já cobrem o que se muda em várias de uma vez | Sim (10/12). O Cancelar com motivo já é o do lote; o Editar em lote fica para depois. **Mudou em 30/12:** o lote e a linha têm Excluir, como no Conta Azul, e o Cancelar continua (`docs/financeiro/paridade-demais-telas.md`, Parte 7) | Proposta Parte 3, PR P7 |

## Prints do Conta Azul

Recebidos em 10/12, só para consulta (não entram no repositório): Mais filtros e Ações em lote inteiros, menu da
linha, Ver detalhes, Informar pagamento, Salvar ▾, configurações de repetição, Importar ▾, Relatórios ▾, o ⓘ da
coluna Pagamento e a tela da IA. O que eles mostram está na proposta (1.2, 1.7, Partes 2 a 5) e nas perguntas 1,
2, 3, 7 e 8. As janelas de "Alterar vencimento e/ou previsão" e "Alterar conta" são as mesmas do receber. Não
falta nenhum.
