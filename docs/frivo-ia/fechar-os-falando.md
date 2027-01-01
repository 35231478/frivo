# Fechar a OS falando: o desenho do cartão

"Fecha a OS do Sabor da Terra, usei 2 m de tubo, manda o relatório e o boleto para o dia 10" vira um cartão com todos os passos e um Confirmar. A regra está em `lib/ia/fechar-os.ts`; a tela, em `components/ia/formulario-fechar-os.tsx`.

## Os passos, na ordem em que saem

| Passo | Depende de | Campo no cartão |
| --- | --- | --- |
| Informar o material usado | | Quantidade de cada material |
| Concluir a OS | Material, quando a empresa exige a prestação de contas para concluir | |
| Faturar | Concluir | Os da cobrança, abaixo |
| Emitir NFS-e | Faturar | |
| Emitir boleto | Faturar | |
| Enviar o relatório da OS | Concluir | Quem recebe |

O material vem antes da conclusão por dois motivos: a empresa pode exigir a prestação de contas para concluir, e o material cobrado precisa estar na OS quando a fatura sai.

O boleto não espera a nota, a mesma regra da tela da fatura da OS. O passo avisa: "A nota ainda não foi emitida." Com retenção prevista, o boleto sai pelo líquido, e o aviso diz o valor. Se a nota sair depois com outro valor, a fatura avisa, e o boleto não muda sozinho. Nada sai sem o Confirmar: o passo só vem marcado quando a pessoa pede o boleto. Contrato e medição continuam esperando a nota.

## Os campos

Os nomes e a ordem são os das telas do Frivo.

| Parte | Campos, na ordem | A mesma tela |
| --- | --- | --- |
| Dados da OS (só leitura) | Cliente, Local, Prazo, Tipo de OS, Descrição | Ficha da OS |
| Formulários (só leitura) | Nome, situação e Respostas (n), com pergunta e resposta | Aba Formulários da OS |
| Cobrança, no passo Faturar | Data de competência, Valor, Categoria, Parcelamento, Vencimento, Forma de pagamento, Conta de recebimento | Nova receita |

- **As respostas vêm da rota da aba Formulários**, com a permissão dela. Não entram no selo nem no histórico da conversa.
- **A cobrança abre com o que a fatura já usaria:** o que foi vendido no orçamento de origem ou, sem ele, hoje, a categoria padrão da empresa e a conta padrão. "Manda o boleto" traz Boleto na forma de pagamento.
- **O valor é o da OS** e não se edita no cartão.
- **Parcelamento de 2x a 48x**, no mesmo dia de cada mês. O campo passa a 1º vencimento, e o cartão mostra o valor das parcelas e a última data.
- **Competência e categoria são obrigatórias**, como na Nova receita. Mês fechado, categoria de despesa e cadastro inativo são recusados antes de a OS ser concluída.
- **Sem a permissão de Contas a receber**, o passo mostra só valor, parcelamento e vencimento. O resto segue os padrões da empresa.
- **Ficam na tela da conta:** centro de custo, rateio, código de referência e repetição. O centro de custo do orçamento é mantido.

## O pagamento dito na frase

O Frivo lê o parcelamento, o prazo em dias e a forma de pagamento nas palavras da pessoa e preenche o cartão. A pessoa confere e confirma.

| A pessoa diz | O cartão abre com |
| --- | --- |
| "em 3x no Pix" | 3x, PIX, 1º vencimento padrão da empresa |
| "boleto para 30 dias" | À vista, Boleto, vencimento daqui a 30 dias |
| "entrada e mais duas", "1+2", "3x com entrada" | 3x, a primeira hoje |
| "30/60/90" | 3x, a primeira daqui a 30 dias, as outras no mesmo dia de cada mês |
| "à vista no Pix" | À vista, PIX, vencimento hoje |
| Nada sobre pagamento | O padrão da empresa |

- **Dito de dois jeitos** ("2x ou 3x", "Pix ou boleto"): o campo fica no padrão ou em branco, e o passo avisa.
- **O que o cartão não representa** (entrada com valor próprio, parcela a cada 15 dias, "15/30/45"): fica no padrão, e o passo avisa para dividir na tela da conta.
- **Vale até a frase que pediu o fechamento.** A condição de um pedido anterior não passa para outra OS. Dita de novo ("melhor em 5x"), vale a mais nova.
- **O texto da IA e o dos registros não contam**, só o que a pessoa digitou ou falou.

## As regras

- Entra o passo pedido, o que ele precisa e o que a empresa já usa. O pedido vem marcado; o que não foi pedido vem desmarcado.
- Desmarcar um passo desmarca os que dependem dele. Marcar um passo marca os que ele precisa.
- O que falta aparece no próprio passo, com o link de onde se resolve. Enquanto faltar, ele não se marca, nem os que dependem dele.
- O que a OS já tem feito aparece como "Já feito" e não se repete.
- O valor da fatura acompanha a quantidade do material novo.
- O Confirmar manda só as escolhas. O servidor confere cada uma contra o selo.
- Depois do Confirmar, cada passo diz se saiu. O que não saiu traz o motivo e o link.
- Não há Desfazer: cada passo se corrige na tela dele.

## No servidor

| Parte | Arquivo |
| --- | --- |
| O que a IA manda (nomes, números e datas) | `lib/ia/fechar-os-entrada.ts` |
| O preparo: acha a OS e o material, confere cada passo e assina | `lib/ia/fechar-os-server.ts` |
| O Confirmar, passo a passo | `app/api/ia/acoes/fechar-os.ts` |

- **Preparar não grava.** Cliente, OS ou material parecidos viram pergunta. Quantidade em unidade que não se converte fica em branco.
- **Cada passo chama a rota da tela dele**, com as travas e a permissão dela. A permissão de todos os passos é conferida antes de o primeiro gravar.
- **Concluir marca os itens da OS como executados**, a regra que o app já segue na última visita. Sem isso a fatura sairia com R$ 0,00.
- **O valor da fatura é o do cartão.** Se a OS mudou depois, a fatura não sai e o passo diz os dois valores.
- **Um passo que falha não derruba os outros.** Param só os que dependem dele.
- **Uma vez só.** A referência do cartão é reservada antes de gravar e só volta a valer se nada foi gravado. Dois cartões da mesma OS não correm juntos.
- **Sem resposta de um passo**, o cartão manda conferir na tela e não repete.
- **Nota só em homologação.** Com a empresa em produção, o passo manda emitir pela tela da fatura.

O banco de frases, com o acerto medido, está em `docs/frivo-ia/fechar-os-frases.md`.
