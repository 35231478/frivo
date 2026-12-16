# Ficha da OS, parte 3: ficha, valores e seções recolhidas

Direção A aprovada. Esta parte tira as 5 abas (Resumo, Comercial, Materiais & Compras, Financeiro, Relatórios & Anexos). A tela fica assim:

- à esquerda, o atendimento (parte 2) e, embaixo dele, seções recolhidas para o que é de escritório;
- à direita, estreita, a ficha (quem, onde, quando), a descrição e o cartão Valores.

No celular, uma coluna só: o atendimento, a ficha e os valores, depois as seções.

## Prints (demonstração local, Polar Climatização, entrando como administradora)

"Antes" é a tela com a parte 2 (`docs/os-redesenho/parte-2/depois-*.png`).

| Momento | Antes | Depois |
|---|---|---|
| Agendada, técnico a caminho (OS-1227) | `../parte-2/depois-agendada-1366.png`, `../parte-2/depois-agendada-390.png` | `depois-agendada-1366.png`, `depois-agendada-390.png` |
| Em execução (OS-1226) | `../parte-2/depois-em-execucao-1366.png`, `../parte-2/depois-em-execucao-390.png` | `depois-em-execucao-1366.png`, `depois-em-execucao-390.png` |
| Concluída, cliente confirmou (OS-1259) | `../parte-2/depois-concluida-1366.png`, `../parte-2/depois-concluida-390.png` | `depois-concluida-1366.png`, `depois-concluida-390.png` |
| Concluída, aguardando o cliente confirmar (OS-1225) | `../parte-2/depois-aguardando-1366.png`, `../parte-2/depois-aguardando-390.png` | `depois-aguardando-1366.png`, `depois-aguardando-390.png` |
| Concluída, com a seção Itens e valores aberta (`?aba=comercial`) | | `depois-concluida-itens-1366.png`, `depois-concluida-itens-390.png` |

## As seções

Fechada, cada seção mostra uma linha com o que tem ("1 item · R$ 1.200,00 · 1 orçamento", "2 a separar", "Pago · 1 medição"). Ela acende ("Pendente") quando uma pendência da central aponta para ela. Um clique abre o conteúdo embaixo, sem sair da tela. Várias podem ficar abertas. Como na aba, o conteúdo só carrega quando a seção abre.

| Seção | O que tem | De onde veio |
|---|---|---|
| Itens e valores | Previsto x executado, orçamentos do comercial, itens da OS | Aba Comercial e o cartão "Previsto x executado" do Resumo |
| Materiais e compras | Conferência dos materiais, separação, materiais do campo, compras | Aba Materiais & Compras, igual |
| Cobrança | Faturamento, medições, contas, NFS-e, despesas do campo | Aba Financeiro, igual |
| Relatório, fotos e anexos | Relatórios, fotos e documentos | Aba Relatórios & Anexos, igual |
| Prazos e etapas | Prazo de atendimento do contrato, prazo de execução da OS e das atividades, atraso justificado, etapas com prazo | Três cartões do Resumo |
| Conversa e histórico | Conversa com o técnico, conversa entre as equipes, histórico (resumo e registro completo) | Três blocos do Resumo. Viram a gaveta da parte 4 |

## Onde foi parar cada coisa do Resumo e das abas (nenhuma função saiu)

Conferido contra o inventário do diagnóstico (seções 3.3, 3.4 e 3.6).

| Antes | Depois |
|---|---|
| As 5 abas | As 6 seções recolhidas |
| Resumo › "O que falta" (a parte 2 já o tirou) | No cabeçalho: a próxima ação e o "Também falta (n)", cada item levando ao lugar certo. O prazo da OS vencido está na frase. A seção que tem pendência acende |
| Resumo › Cliente e local (com o lápis do cliente e do local), Contrato, PMOC, Obra, Responsável e Origem (portal, QR, WhatsApp, conversa, orçamento de origem, pedido do cliente), Aberta por | Ficha, à direita. O lápis é o mesmo. Responsável e Origem são as linhas que a parte 2 tirou de baixo do cabeçalho (`components/os/ficha/dados-ficha.tsx`) |
| Resumo › Datas (abertura, data prevista, prazo com a pílula, atraso justificado e prazo do contrato, início, conclusão) | Ficha, à direita |
| Resumo › Descrição e observações | Cartão Descrição, embaixo da ficha |
| Resumo › Previsto x executado | Seção Itens e valores, no alto |
| Resumo › Prazo de atendimento, Prazo de execução (com Justificar atraso), Etapas com prazo | Seção Prazos e etapas |
| Resumo › Histórico | Seção Conversa e histórico |
| Resumo › Conversa com o técnico e Conversa entre as equipes | Seção Conversa e histórico. O botão "Conversa e histórico" do cabeçalho abre a seção |
| Resumo › Aviso de chegada sem aviso ao cliente | No alto do atendimento |
| Cartões "Valor (orçado · medido)" e "Pagamento" do cabeçalho antigo (tirados na parte 1) | Cartão Valores, embaixo da ficha: orçado, executado e faturado (avulsa) ou medido (contrato), pagamento. Cada linha abre a seção onde o número se resolve |
| Emitir NFS-e (Mais) | Abre a seção Cobrança com a nota |
| "Ver relatório" na visita | Abre a seção Relatório, fotos e anexos |

## Os links antigos

| Link | Abre |
|---|---|
| `?aba=comercial`, `?aba=orcamentos`, `?aba=orcamento` | Itens e valores |
| `?aba=materiais`, `?aba=compras` | Materiais e compras |
| `?aba=financeiro` | Cobrança |
| `?aba=relatorios`, `?aba=anexos` | Relatório, fotos e anexos |
| `?aba=prazos` | Prazos e etapas |
| `?aba=historico` | Conversa e histórico |
| `?aba=atividades`, `?aba=formularios` | Rola até o atendimento e o destaca |
| `?aba=resumo`, `?aba=geral` | O topo da OS |

A seção aberta continua no link (`?aba=financeiro`), com o mesmo id da aba de antes.

## Valores e permissão

O cartão Valores e o R$ nas linhas das seções só aparecem para quem tem Financeiro › visualizar, com o módulo ligado. As contas a receber já vinham do servidor só para essa permissão. Faturar, gerar medição, emitir nota e cobrar continuam nas rotas de sempre, conferidas no servidor. Nenhuma ação nova.

## Arquivos

- Regras puras: `lib/os/abas.ts` (as seções, o destino dos links e das pendências) e `lib/os/ficha/secoes.ts` (o resumo de cada seção e as linhas do cartão Valores), com testes em `tests/unit/os-ficha-secoes.test.ts`.
- Componentes novos em `components/os/ficha/`: `ficha-os.tsx`, `valores-os.tsx`, `secoes-os.tsx`, `prazos-os.tsx` e `historico-os.tsx`. O histórico só mudou de arquivo.
- Saíram `components/os/central/resumo-os.tsx` (os pedaços foram para os arquivos acima) e `components/os/central/painel-atividades.tsx` (sem uso desde a parte 2).
- `components/os/central/cabecalho-os.tsx` está sem uso desde a parte 1. Fica para um PR de limpeza, porque dez testes da gaveta de edição ainda o montam.
- Sem SQL.
