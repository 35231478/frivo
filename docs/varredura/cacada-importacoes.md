# Caçada de defeitos: Importações (22ª volta)

Base de QA (empresa Polar, dados fictícios, apagados no fim). Varridos: a planilha única de receitas e despesas, as planilhas de cada cadastro (Configurações › Importar dados), o histórico e o desfazer, a comparação com o que já existe, as permissões e a outra empresa. Também o Atendimento do WhatsApp (conversas, envio, alarmes, modelos, cliente da conversa, conexão do número), o fechamento das comissões, o encerramento da conta e o Compartilhar do celular, em 1440 e 390.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| U1 | A importação com conta vencida não podia ser desfeita. Abrir Contas a pagar, Contas a receber ou o Painel marca a conta como vencida, e o desfazer lia essa marca como alteração de uma pessoa ("alterada depois desta importação") | Importar uma despesa › deixar passar o vencimento › abrir Contas a pagar › voltar em Importar › Desfazer | A conta que só venceu sai no desfazer. A que recebeu pagamento, edição ou outro registro continua ficando, com o motivo |
| U2 | Cliente cadastrado sem CPF ou CNPJ aparecia como "não cadastrado" na planilha única, e a tela oferecia criar outro igual | Cliente sem documento › planilha com o nome dele em uma receita › Continuar | O cliente é achado pelo nome. Dois sem documento com o mesmo nome: a linha pede para escolher |
| U3 | A planilha de contas financeiras marcava como padrão uma conta que a tela recusa: cartão de crédito, caixinha ou conta inativa. A Nova receita e a Nova despesa passavam a vir com ela marcada | Configurações › Importar dados › Contas financeiras › linha com o nome do cartão e "Sim" em padrão | A linha vira erro na prévia, com o mesmo motivo da tela. A caixinha que já é a padrão continua passando |

Testes: `tests/unit/importar-despesas-pg.test.ts`, `tests/unit/importar-receitas-pg.test.ts`, `tests/unit/importar-lancamentos-pg.test.ts` e `tests/unit/mudanca-sistema-pg.test.ts` (PostgreSQL real).

## O que confere depois de publicar

- Clientes sem documento podem ter ficado em dobro por importações antigas: conferir em Clientes os nomes repetidos.
- Conta padrão: conferir em Contas financeiras se a marcada é uma conta corrente.

## Registrado, sem mudar

- Na prévia de produtos, o aviso "Alterado no Frivo em…" também aparece quando só o estoque andou. É só um aviso: não impede a importação.

## Lido e sem defeito

Gravação tudo ou nada, numeração das contas, contratos e PMOC suspensos na entrada, permissões por planilha, isolamento entre empresas, fila e dono da conversa do WhatsApp, janela de 24 horas, segredos da conexão, fechamento e reabertura do mês de comissões, prazo e avisos do encerramento.
