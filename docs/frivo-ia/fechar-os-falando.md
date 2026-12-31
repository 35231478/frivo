# Fechar a OS falando: o desenho do cartão

"Fecha a OS do Sabor da Terra, usei 2 m de tubo, manda o relatório e o boleto para o dia 10" vira um cartão com todos os passos e um Confirmar. A regra está em `lib/ia/fechar-os.ts`; a tela, em `components/ia/formulario-fechar-os.tsx`.

## Os passos, na ordem em que saem

| Passo | Depende de | Campo no cartão |
| --- | --- | --- |
| Informar o material usado | | Quantidade de cada material |
| Concluir a OS | Material, quando a empresa exige a prestação de contas para concluir | |
| Faturar | Concluir | Vencimento |
| Emitir boleto | Faturar | |
| Emitir NFS-e | Faturar | |
| Enviar o relatório da OS | Concluir | Quem recebe |

O material vem antes da conclusão por dois motivos: a empresa pode exigir a prestação de contas para concluir, e o material cobrado precisa estar na OS quando a fatura sai.

## As regras

- Entra o passo pedido, o que ele precisa e o que a empresa já usa. O pedido vem marcado; o que não foi pedido vem desmarcado.
- Desmarcar um passo desmarca os que dependem dele. Marcar um passo marca os que ele precisa.
- O que falta aparece no próprio passo, com o link de onde se resolve. Enquanto faltar, ele não se marca, nem os que dependem dele.
- O que a OS já tem feito aparece como "Já feito" e não se repete.
- O valor da fatura acompanha a quantidade do material novo.
- O Confirmar manda só as escolhas. O servidor confere cada uma contra o selo.
- Depois do Confirmar, cada passo diz se saiu. O que não saiu traz o motivo e o link.
- Não há Desfazer: cada passo se corrige na tela dele.
