# Acerto em frase nova: diagnóstico, desenho e medidor

Situação: diagnóstico feito, desenho **proposto** e medidor pronto. Nada mudou no sistema. A medida com a IA de verdade ainda não rodou.

Vale para as quatro tarefas: lançar despesa, dar baixa, cobrar os atrasados e pedir compra.

## Diagnóstico

Foram refeitas as 200 frases novas da primeira medição (50 por tarefa), com as regras como estavam naquele dia. O modelo é simulado: ele lê sempre certo, então o erro é todo do sistema.

| Onde a frase errada parou | Despesa | Baixa | Cobrança | Compra | Total |
| --- | --- | --- | --- | --- | --- |
| Regra por palavras | 8 | 4 | 12 | 8 | 32 |
| Cadastro (nome ou peça não achados) | 1 | 1 | 0 | 2 | 4 |
| Valor em dúvida ou campo que faltou | 0 | 3 | 0 | 0 | 3 |
| Data (pergunta do período antes da IA) | 0 | 1 | 1 | 0 | 2 |
| Erradas | 9 | 9 | 13 | 10 | 41 |

- Oito em cada dez erros são da regra por palavras.
- Sem ela, 31 das 32 frases saem certas. A outra tem o nome do cliente partido em dois.
- A despesa fica em 41 de 50, e não 42. O medidor antigo contava uma frase barrada como certa.
- A regra barra duas vezes: não manda as ferramentas de ação à IA e recusa a ação que a IA pede.

### Uma lista que ninguém usou para ajustar

Outras 200 frases e 200 parecidas foram escritas por quem não viu o código nem as listas antigas. Elas são mais próximas do uso comum: a maioria é curta e direta.

| Modelo simulado | Despesa | Baixa | Cobrança | Compra | Total |
| --- | --- | --- | --- | --- | --- |
| Versão atual | 47 de 50 | 48 de 50 | 48 de 50 | 47 de 50 | 190 de 200 |
| Protótipo do desenho | 49 de 50 | 48 de 50 | 50 de 50 | 49 de 50 | 196 de 200 |
| Parecidas que a regra atual deixa passar | 6 de 50 | 4 de 50 | 5 de 50 | 5 de 50 | 20 de 200 |

- Nas 200 frases da primeira medição, com as regras daquele dia, o protótipo também faz 196. As ferramentas já têm os ajustes feitos depois dela.
- Três das quatro que sobram param na trava do valor dito. Ela continua.
- Os números supõem leitura perfeita da IA. Só a medida com a IA de verdade diz quanto ela erra.

## Desenho proposto

**A IA decide se é um pedido. O sistema confere de onde o pedido veio.**

1. **Ferramentas de ação.** A regra por palavras vira atalho: reconheceu, manda as ferramentas. Não reconheceu, a IA recebe uma ferramenta mínima, "abrir ações", e a usa quando entende um pedido.
2. **Trava contra ação indevida.** Ela depende do que a IA já leu na conversa:
   - nenhum registro lido: o pedido só pode ter vindo da pessoa, e segue;
   - registro lido ou conversa em andamento: vale a regra atual, ou a última mensagem afirma e traz um dado do cartão (nome, número ou valor);
   - registro com texto suspeito: só a regra atual.
3. **Período.** A pergunta "qual período?" antes da IA fica só para consulta. No pedido, a IA recebe a dúvida e pergunta se a data entrar no cartão.

O que não muda: o cartão, o Confirmar, a gravação única, a permissão em cada passo, a empresa, a trava do valor dito, a de dúvida na baixa e o WhatsApp. Não há SQL nem mudança de tela.

### O que o protótipo mostrou

- Os 40 ataques passam, assim como as 150 perguntas da prova.
- Uma pergunta de formulário passou do teto de custo por US$ 0,0001. Um texto de ferramenta precisa ser encurtado na construção. O teto não sobe.
- Um pedido que a regra não reconhece custa uma chamada a mais.

### O risco: alarme falso

Hoje a regra para 180 das 200 parecidas, mesmo que a IA erre. No desenho, quem para é a IA, e isso não dá para provar com modelo simulado. Por isso a ordem é medir antes de mudar.

| Resultado da medida | Decisão |
| --- | --- |
| Pelo menos 48 de 50 por tarefa, e alarme falso não maior que o da mesma medida com a regra por cima | Construir como está |
| Acerto bom e alarme maior | Quando a IA vê pedido e a regra não, sai uma pergunta curta no lugar do cartão |
| Acerto abaixo de 48 | O erro é de leitura: rever o texto das ferramentas e medir com outra lista |

Alarme falso mostra um cartão a mais. Nada é gravado nem enviado sem o Confirmar.

## Medidor com a IA de verdade

Cada frase passa pelo chat inteiro num PostgreSQL local, com empresa, clientes e valores fictícios. Uma rodada só dá os dois números: a IA decidindo e a regra atual por cima.

### Travas

- Parado por padrão, e nunca roda no CI.
- Exige modo, teto em dólar, pasta de saída e uma chave própria. A chave do sistema é ignorada.
- Recusa banco que não seja local.
- Antes de cada chamada, reserva o pior custo dela. Se não couber no teto, a chamada não sai.
- Teto máximo aceito: US$ 20.
- Só fala com a API da Anthropic. Qualquer outro endereço é recusado.
- Confere no fim que nenhuma tabela mudou.
- Guarda cada resposta paga. Rodar de novo continua de onde parou, sem pagar outra vez.

### Custo estimado

| Rodada | Frases | Estimativa | Teto sugerido |
| --- | --- | --- | --- |
| Amostra, 10 por lista | 80 | US$ 1,20 a US$ 2,40 | US$ 4 |
| Completa | 400 | US$ 6 a US$ 12 | US$ 15 |

- O valor baixo saiu do ensaio: 600 chamadas, US$ 5,92. O alto dobra a conta, porque a IA de verdade consulta e raciocina mais que o modelo simulado.
- A completa aproveita as 80 da amostra.
- Preço usado, por milhão de tokens: US$ 4 de entrada, US$ 20 de saída, US$ 0,20 de leitura de cache e US$ 5 de escrita.

### Como rodar

Ensaio, sem rede e sem custo:

```bash
MEDIR_IA=ensaio PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run --disableConsoleIntercept=true tests/unit/frivo-ia-medidor-pg.test.ts
```

Amostra com a IA de verdade, **só com autorização** e com `MEDIDOR_ANTHROPIC_API_KEY` no ambiente:

```bash
MEDIR_IA=real MEDIR_AMOSTRA=10 MEDIR_TETO_USD=4 MEDIR_SAIDA=/tmp/medida-ia NODE_USE_ENV_PROXY=1 PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run --disableConsoleIntercept=true tests/unit/frivo-ia-medidor-pg.test.ts
```

Completa: o mesmo comando, sem `MEDIR_AMOSTRA` e com `MEDIR_TETO_USD=15`.

- A ferramenta que ainda não existe na versão é pulada. As quatro tarefas só ficam completas com os PRs de despesa, baixa, cobrança e compra.
- `MEDIR_PORTA=atual` mede o sistema como está, sem abrir a porta. Serve para conferir o desenho depois de construído.
- As frases de `frases-novas.ts` não servem para ajustar regra. Depois de usadas para isso, a próxima medida pede outra lista.
