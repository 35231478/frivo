# Frivo IA: orçamento pela conversa

"Instalação de 3 splits de 12 mil na clínica do Dr. João, 5 metros de linha cada" vira um cartão de orçamento. A pessoa confere, muda o que precisar e confirma. Antes do Confirmar, nada é gravado. Depois, o orçamento fica em Rascunho e nada vai ao cliente.

## O cartão

Cliente, Local, Itens, Total, Prazo de execução, Validade, Garantia dos serviços, Garantia das peças e Descrição: os nomes e a ordem da tela Novo orçamento.

| Item | De onde vem |
| --- | --- |
| Cliente | O nome dito. Dois parecidos: pergunta qual, sem cartão |
| Local | O dito, ou o único do cliente. Com vários, a escolha fica no cartão |
| Item | O serviço ou produto do cadastro, também pelo outro nome que a empresa ensinou. Sem certeza, os parecidos ficam para escolher |
| Preço | Nesta ordem: dito na conversa, tabela do cliente, orçamento anterior, cadastro, sugerido pela formação de preço. Sem nenhum, em branco, com aviso |
| Metros de linha | Os ditos, por unidade, quando o serviço tem kit com metros. O metro a mais soma pelo valor do kit |
| Prazo | O dito, ou o do orçamento anterior |
| Garantia | A dita; a do orçamento anterior do mesmo cliente; o padrão de Configurações; a do orçamento de outro cliente |
| Validade | O padrão de Configurações |
| Descrição | Os itens, os metros e o local do cartão. Acompanha as mudanças até a pessoa escrever outra |

Cada item mostra a origem do preço. "12 mil" ao lado de um aparelho é a capacidade; "por 12 mil", "R$ 12 mil" e "12 mil reais" são preço.

## Em quais orçamentos se baseia

O mais recente com o mesmo item, primeiro os do mesmo cliente. O cartão mostra código, data, cliente e o link, e o preço do cadastro quando é outro.

Servem de base os orçamentos enviados, aprovados ou convertidos dos últimos 12 meses. Ficam fora:

- rascunho, recusado, cancelado e proposta de contrato;
- o que a pessoa não vê (Ver só os próprios, ou sem Visualizar em Orçamentos);
- o de outro cliente com tabela de preço própria: é preço de contrato;
- a linha com total digitado à mão e a de outra regra de cobrança de materiais.

O preço usado é o de antes dos metros e materiais a mais daquele orçamento, para não somar duas vezes.

## Memória da empresa

O outro nome do cliente e o outro nome do produto valem aqui, e o cartão diz qual regra usou. O nome igual ao do cadastro e o serviço já identificado ganham da regra. Trocar o produto no cartão conta como correção: na terceira igual, o cartão confirmado pergunta. Serviço não tem outro nome na memória. Preço, prazo e garantia também não se aprendem: vêm do orçamento anterior.

## Preço sugerido

Serviço sem preço no cadastro e sem orçamento anterior recebe o sugerido da formação de preço. É a mesma conta da tela do serviço: hora da equipe, materiais inclusos, deslocamento, impostos e margem.

- Custo que falta deixa o preço em branco, e o cartão diz o que informar.
- Só para quem vê custo de compra (Estoque ou Ver custo e margem), como na tela. Os demais veem o preço em branco.
- O preço do cadastro não muda ao confirmar.
- Produto não tem formação de preço: sem preço no cadastro, fica em branco.

## O que segura o Confirmar

- Preço ou quantidade em branco: o erro fica no campo.
- Preço diferente da tabela do cliente: pede o motivo. Sem a permissão, o preço da tabela não muda.
- Cadastro que mudou depois do cartão: o total é refeito no servidor. Se não for o do cartão, nada é gravado.

## Onde está

| Parte | Arquivo |
| --- | --- |
| Regra e conta do cartão | `lib/ia/orcar.ts` |
| A fala no termo do cadastro | `lib/ia/orcar-fala.ts` |
| O que o modelo manda | `lib/ia/orcar-entrada.ts` |
| Orçamentos anteriores | `lib/ia/orcar-base-server.ts` |
| Preço sugerido | `lib/ia/orcar-sugerido-server.ts` |
| Montagem do cartão | `lib/ia/orcar-server.ts` |
| Tela | `components/ia/formulario-orcar.tsx` |
| Confirmar | `app/api/ia/acoes/orcar.ts`, que chama `POST /api/orcamentos` |

A gravação é a mesma da tela: não há outro caminho.

## Banco de frases

90 frases em `docs/frivo-ia/orcar-frases.md`, geradas pelo teste `frivo-ia-orcar-frases-pg`. A meta é 98% dos cartões certos.

- Abreviação, erro de digitação e sinônimo só valem quando levam a um item do cadastro. Na dúvida, a pessoa escolhe.
- Capacidade, prazo, garantia e metros nunca viram preço.
- Capacidade fora do cadastro: o cartão mostra os serviços parecidos, sem preço.
