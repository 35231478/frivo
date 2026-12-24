# Caçada: duas pessoas na mesma configuração (41ª volta, 24/12/2026)

Base de QA e uma cópia descartável dela, com dados fictícios. A abre a tela, B muda e salva, A salva outra coisa.
Continua a docs/varredura/cacada-mesmo-cadastro.md, que deixou as configurações e os cadastros da lista de fora.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| AE1 | A configuração que uma pessoa mudou volta com o Salvar da outra, sem aviso, em 26 telas | A abre QR Code; B troca o WhatsApp e salva; A escreve a mensagem de boas-vindas e salva: o WhatsApp antigo volta | As duas mudanças ficam. O mesmo campo mudado pelas duas pergunta antes de gravar |
| AE2 | A chave PIX e o banco da empresa voltam ao que a outra tela tinha aberto | A abre Dados da empresa; B troca a chave PIX; A corrige o telefone e salva: a cobrança seguinte sai com a chave antiga | A chave de B continua. O endereço vale junto: a rua de uma não se mistura com o número da outra |
| AE3 | Permissão retirada de um perfil de acesso volta | A abre o perfil; B desmarca o Financeiro; A muda o nome e salva: todos com o perfil enxergam o Financeiro de novo | A permissão continua desmarcada. Se as duas mexeram nas permissões, pergunta |
| AE4 | Compra recorrente pausada volta a comprar, ou compra duas vezes | A abre a regra; B pausa, ou a rotina gera o pedido do mês; A muda a observação e salva: a regra religa e a próxima data volta à que já foi gerada | A pausa e a data nova continuam. Trocar a data que já andou pergunta |
| AE5 | Salário e modelo de encargos voltam na ficha de folha do colaborador | A abre os dados financeiros; B muda o salário; A preenche o vale-transporte e salva | O salário de B continua. O tipo de contrato e o modelo de encargos valem juntos |
| AE6 | Local e contato do cliente voltam ao endereço e ao telefone antigos | A abre o local; B troca a rua e o número; A escreve a observação e salva | O endereço de B continua |
| AE7 | Cliente ligado a uma tabela de preços sai dela sozinho | A abre a tabela; B liga a Padaria; A liga o Hotel e salva: a Padaria volta ao catálogo padrão. O mesmo nos contratos da tabela | Ficam os dois. Quem B tirou não volta |
| AE8 | Nos cadastros da lista, o mesmo campo mudado por duas pessoas ficava com o último valor, sem aviso | A e B abrem o mesmo produto; B muda o preço para R$ 70,00; A salva R$ 60,80 | Pergunta antes: "Alterado por outra pessoa. Valor de venda (R$): R$ 70,00." Vale também na edição em lote da lista |
| AE9 | Dois contatos incluídos no mesmo fornecedor: só o último ficava | A e B abrem o fornecedor; B inclui a Ana; A inclui a Bia | Pergunta antes, com os contatos de agora |

## Como ficou

- O que a pessoa não mexeu não é regravado. Quem trabalha sozinho não vê pergunta nenhuma.
- A pergunta traz o nome do campo e o valor de agora. Lista, vínculo e código saem só com o nome do campo.
- Integração, e tela aberta antes da atualização, gravam como sempre.
- Sem SQL.

## Conferido nas telas de verdade

- Uma pessoa sozinha mudou e salvou, campo por campo, 22 configurações e 21 cadastros: nenhuma pergunta falsa.
- Com duas pessoas em campos diferentes, as duas mudanças ficaram em todas as telas medidas.
- Com as duas no mesmo campo, a pergunta sai em 1440 e 390. "Voltar" não grava e "Salvar mesmo assim" grava.
- Conferidos só pelos testes, sem passar pela tela: DRE, Visão de caixa, Comissões, Checklist de veículo, WhatsApp, Conta financeira, Modelo de documento e Centro de custo.

## Fica como está

- Licitação e ART vão com arquivo anexo e ainda gravam o formulário inteiro.
- A edição rápida, de dentro de um orçamento ou de uma OS, manda só o campo mudado, sem perguntar.
- Interruptor de liga e desliga não pergunta: duas pessoas que o mudaram mudaram para o mesmo lado.
- A configuração não guarda quem mudou: a pergunta diz "outra pessoa", sem o nome.
