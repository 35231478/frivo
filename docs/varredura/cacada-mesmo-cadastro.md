# Caçada: duas pessoas no mesmo cadastro (35ª volta, 24/12/2026)

Base de QA e uma cópia descartável dela, com dados fictícios. A abre o cadastro, B muda e salva, A salva outra coisa.
Continua a docs/varredura/ao-mesmo-tempo.md, que parou em contas, OS, contrato e orçamento.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| Y1 | Item da fatura some da cobrança, sem aviso | A abre o rascunho de R$ 300,00; B inclui uma visita de R$ 850,00; A escreve a observação e salva: a fatura volta a R$ 300,00 | Pergunta antes: "Alterado por outra pessoa. Valor da fatura: R$ 1.150,00." |
| Y2 | OS já faturada volta a poder ser cobrada | No mesmo caso, os itens ganhavam outro número interno a cada gravação. A segunda gravação perdia a ligação com a OS e com o material de campo | O item guarda o número dele e a ligação. O item que B removeu não volta |
| Y3 | Cadastro do cliente e do fornecedor volta ao que a outra tela tinha aberto | A abre o cliente; B troca o e-mail de cobrança; A muda a observação e salva: o e-mail antigo volta. Cliente inativado era reativado | Cada mudança fica. O mesmo campo mudado pelas duas pergunta, com quem mudou, a hora e o valor |
| Y4 | Perfil de acesso retirado de um colaborador volta | A abre a ficha; B troca o perfil de Financeiro para Só agenda; A muda a observação e salva | O perfil, a situação, o cargo e a jornada continuam como B deixou |
| Y5 | IPVA lançado no veículo some, e a conta a pagar pode nascer duas vezes | A abre o veículo; B inclui o IPVA de R$ 900,00; A salva outro campo: o documento some. Se A incluir o mesmo IPVA, nasce a segunda conta | O documento continua. O mesmo documento reaproveita a conta que já existe |
| Y6 | Quilometragem do veículo volta | Com a ficha aberta, o checklist grava 1.500 km; ao salvar outro campo, voltava a 1.000 | Fica a do checklist |
| Y7 | Valor fechado da obra volta | A abre Editar obra; B muda o valor para R$ 12.500,00; A muda o título e salva | O valor de B continua |

## Como ficou

- O que a pessoa não mexeu não é regravado. Quem trabalha sozinho não vê pergunta nenhuma.
- O endereço vale junto: a rua de uma pessoa não se mistura com o número da outra. O mesmo para as datas da obra e a jornada.
- "Salvar mesmo assim" troca só o que está na pergunta. Na fatura, troca a fatura inteira, porque os itens valem juntos.
- Sem SQL.

## Conferido, sem defeito

- Equipamento já recusava, e pede para atualizar a página.
- Equipe manda só a foto, os veículos e a observação, e pergunta antes de tirar um veículo.
- Produtos, serviços, categorias, contas financeiras e os demais cadastros da lista mandam só o campo mudado.
- Tabela de preços já junta item por item.

## Fica como está

- Fornecedor, colaborador e veículo não guardam quem mudou: a pergunta diz "outra pessoa", sem o nome.
- Nos cadastros da lista, o mesmo campo mudado por duas pessoas fica com o último valor. A mudança aparece no histórico.
- Local e contato do cliente ainda gravam a gaveta inteira. São poucos campos, e a gaveta fica aberta por pouco tempo.
- Dados da empresa e preferências em Configurações: idem.
