# Frivo IA: orçamento pela conversa

"Instalação de 3 splits de 12 mil na clínica do Dr. João, 5 metros de linha cada" vira um cartão de orçamento. A pessoa confere, muda o que precisar e confirma. Antes do Confirmar, nada é gravado. Depois, o orçamento fica em Rascunho e nada vai ao cliente.

## O cartão

Cliente, Local, Itens, Total, Prazo de execução, Validade, Garantia dos serviços, Garantia das peças e Descrição: os nomes e a ordem da tela Novo orçamento.

| Item | De onde vem |
| --- | --- |
| Cliente | O nome dito. Dois parecidos: pergunta qual, sem cartão |
| Local | O dito, ou o único do cliente. Com vários, a escolha fica no cartão |
| Item | O serviço ou produto do cadastro. Sem certeza, os parecidos ficam para escolher |
| Preço | Nesta ordem: dito na conversa, tabela do cliente, cadastro. Sem nenhum, em branco, com aviso |
| Metros de linha | Os ditos, por unidade, quando o serviço tem kit com metros. O metro a mais soma pelo valor do kit |
| Prazo | Só o dito |
| Garantia e validade | A garantia dita, ou o padrão de Configurações |

Cada item mostra a origem do preço. "12 mil" ao lado de um aparelho é a capacidade; "por 12 mil", "R$ 12 mil" e "12 mil reais" são preço.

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
| Montagem do cartão | `lib/ia/orcar-server.ts` |
| Tela | `components/ia/formulario-orcar.tsx` |
| Confirmar | `app/api/ia/acoes/orcar.ts`, que chama `POST /api/orcamentos` |

A gravação é a mesma da tela: não há outro caminho.
