# OS aberta com o Field Control como referência

Fase 1, só documento: nenhum arquivo de produto muda. Pedido do Edione em 10/12/2026: a tela da OS aberta (o
detalhe, não a lista) "ainda ficou muito confusa" e deve seguir a mesma lógica do financeiro com o Conta Azul,
agora com o Field Control como referência.

**Regra desta fase (10/12).** Seguir o Field de perto (mesma ordem, mesmos blocos, mesmo caminho), porque a equipe
já trabalha assim, com componentes, cores e identidade do Frivo. As melhorias próprias do Frivo ficam para
depois. O Edione aprova este documento antes de qualquer construção.

| Arquivo | O que tem |
|---|---|
| `igual-ao-field.md` | **Vale este (10/12, tarde).** A tela bem igual ao Field, tela por tela (Field, Frivo hoje, como fica), os prints do rascunho e as partes da construção |
| `diagnostico.md` | A OS aberta de hoje contra o Field: por que está confusa, topo, abas, Geral (cliente, local, dados da OS, atividades), Editar atividade, cada aba, Compartilhar, Mais opções, relatório do cliente, o que é só do Frivo e o celular |
| `proposta.md` | Oito partes no jeito do Field (painel, abas e topo primeiro, sem banco), os links antigos `?aba=`, onde fica cada ação de hoje, o SQL aditivo e a ordem dos PRs da fase 2 |
| `perguntas.md` | As 15 perguntas com a resposta do Edione (10/12: "Quero igual ao Field e depois iremos melhorar"), a lista do que o Frivo usa e o Field não tem, para ele confirmar, e os prints do Field da próxima ronda |
| `rascunho/index.html` | Rascunho navegável da OS aberta (dados fictícios), uma aba por endereço. `rascunho/prints.mjs` gera os prints |
| `passagem.md` | Decisões do Edione, ordem das partes da fase 2, regras de cada PR, onde mexer no código e o que falta. Para uma sessão nova continuar |
| `prints/` | `antes-*`: o Frivo de hoje, na empresa de demonstração. `rascunho-*`: o rascunho. Tudo em 1366 e 390 |

**Regra dos prints do Field.** Servem só para olhar. Nunca entram no repositório nem em PR: têm dados reais de
clientes e a tela é de outro produto. Os documentos descrevem com palavras próprias o que o Field faz, sem nomes
de clientes, sem números de OS e sem valores.

**Antes e depois.**
- Hoje: uma coluna com o atendimento aberto na frente, a ficha ao lado, cinco seções fechadas embaixo e a
  conversa numa gaveta. A OS-1220 tem 1.915 px de altura a 1366, e uns 1.350 deles são a visita aberta.
- Proposto: a OS num painel por cima da lista, as abas do Field no topo e uma Geral em duas colunas, com os dados da OS à esquerda e as atividades
  em cards curtos à direita. A altura é parecida (1.745 px), mas a Geral mostra o resumo, o cliente, o local,
  os dados, os valores e as duas atividades. Cada outro assunto tem a sua aba, com o número de itens no nome.

| Hoje | Rascunho |
|---|---|
| ![](prints/antes-concluida-inteira-1366.png) | ![](prints/rascunho-geral-1366.png) |

Liga com a direção A da Ficha da OS (`docs/os-redesenho/parte-1` a `parte-6`), cuja próxima ação, conferência,
plano de visitas e OS grande ficam; com `docs/vocabulario.md` (por isso "Marcadores" no lugar das "Etiquetas" do
Field); e com `docs/design-system.md`.
