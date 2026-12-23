# Caçada de defeitos: Exportar dados (16ª volta)

Base de QA (empresa Polar, dados fictícios, apagados no fim). Varridos: Configurações › Exportar dados (por parte, com fotos e o Backup da conta), o download, o vencimento do link e as planilhas do pacote, conferidas com as telas de Contas a receber e Contas a pagar.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| X1 | A receita parcelada saía em dobro: o lançamento e as parcelas. A soma da planilha era maior que a da tela | Nova receita de R$ 200,00 em 2 vezes › Exportar dados › Financeiro › somar "valor" em 18-contas-receber | Uma linha por parcela, como na tela, com o contrato ou o orçamento do lançamento |
| X2 | A coluna parcela ("2/3") virava data no Excel (2 de março) | Abrir 18-contas-receber no Excel | Sai "2 de 3", como na planilha de Contas a receber |
| X3 | CNPJ e CPF gravados só com números perdiam o zero da frente ou viravam 9,03E+13 no Excel, e a planilha não importava de volta | Cliente com o documento sem pontuação, ou qualquer NFS-e | Todos saem com a pontuação |
| X4 | Contas a pagar saía sem categoria, centro de custo, rateio, conta, competência e parcela. Quem muda de sistema perdia a classificação | Exportar › 19-contas-pagar | As colunas entram no fim, antes de id_sistema. Em Contas a receber entram centro de custo, rateio, conta e competência |
| X5 | Contas a pagar trazia o nome antigo do fornecedor e o CNPJ vazio na conta ligada ao cadastro | Conta com fornecedor do cadastro › renomear o fornecedor › Exportar | O nome e o documento do cadastro, como na tela |
| X6 | A conta cancelada saía com saldo em aberto | Cancelar uma conta a pagar › Exportar | Saldo 0,00, como na tela |
| X7 | Dois pedidos juntos (duplo clique ou duas abas) geravam duas exportações | Quatro pedidos ao mesmo tempo | Só um entra. Os outros recebem "Já há uma exportação sendo gerada" |

Teste: `tests/unit/exportar-dados-pg.test.ts` (PostgreSQL real, com o ZIP aberto).

## O que muda para quem usa

- A soma de 18-contas-receber cai para quem tem receita parcelada: passa a ser a da tela.
- As colunas de antes ficam na mesma ordem. As novas entram antes de id_sistema.

## Lido e sem defeito

O Backup da conta (senha de novo, aviso aos administradores, link de 24 horas, só quem gerou baixa), as fotos, o vencimento e a limpeza diária, a permissão das rotas e a separação entre empresas.
