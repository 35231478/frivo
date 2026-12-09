# Ficha da OS, parte 4: a gaveta "Conversa e histórico"

Direção A aprovada (proposta, seções 3.6 e 5; maquete `a-3-conversa`). Depois das partes 1, 2, 3 e 5 (publicadas), esta parte tira a conversa e o histórico do fim da tela e os põe numa gaveta à direita, aberta pelo botão do cabeçalho. A tela da OS fica atrás, visível.

Sem SQL. Nenhuma permissão e nenhum dado mudam.

## O que muda

- O botão **Conversa e histórico** do cabeçalho (no celular, "Conversa") abre uma gaveta à direita. Antes, ele abria a seção "Conversa e histórico" no fim da tela e rolava até ela.
- A gaveta tem três abas:

| Aba | O que tem | Quando aparece |
|---|---|---|
| **Com o técnico** | A conversa com o campo (CHAT-1), a mesma da tela Conversas, com "Abrir na tela de conversas" | Sempre |
| **Entre as equipes** | A conversa da OS entre as equipes (A26) | Só com ela ligada na empresa (Equipes › App do colaborador), como já era |
| **Histórico** | O resumo e o registro completo, agora com os filtros **Tudo, Atendimento, Valores e Sistema**, cada um com a contagem | Sempre |

- **Número de não lidas.** O botão mostra quantas mensagens a pessoa ainda não leu nas duas conversas. Cada aba mostra o número dela. Abrir a aba é o que lê, como sempre: o número da aba some na hora, e o do botão relê ao fechar a gaveta.
- **Abertura.** O botão abre na conversa com o técnico. Se só há mensagem nova entre as equipes, abre nessa aba.
- **Fim da tela.** A seção "Conversa e histórico" saiu de lá. Ficam as 5 seções de escritório (Itens e valores, Materiais e compras, Cobrança, Relatório, fotos e anexos, Prazos e etapas).

## Os filtros do histórico

A regra pura está em `lib/os/historico.ts` (`categoriaDoEvento`, `categoriaDaLinha`, `contarPorFiltro`, `filtrar`). Cada ação gravada cai numa categoria:

| Filtro | O que entra |
|---|---|
| **Valores** | O que mexe no que se cobra: itens da OS (adicionado, editado, executado), preço de tabela, adicional cobrado, material de campo conferido ou removido da cobrança, conferência, orçamento, fatura, medição, NFS-e, quantidade executada na obra |
| **Sistema** | A OS em si: criada ou gerada (PMOC, obra, ocorrência), cancelada, status automático ou ajustado à mão, urgência, prazo e justificativa de atraso, vínculos (obra, conversa do WhatsApp), chamado aberto (WhatsApp, portal, emergência), pedido do cliente |
| **Atendimento** | O campo e a agenda: atividades e visitas, técnico a caminho e no local, equipamentos (etiqueta, QR, nº de série, posição), fotos e documentos, material usado e devolvido, confirmação do cliente, relatório enviado |
| **Tudo** | Tudo, sempre |

- A ordem das regras decide o que caberia em duas (Valores vem primeiro: "Quantidade executada na obra" é Valores).
- O que não se conhece cai em Sistema e continua em Tudo. Nenhum registro some.
- No resumo, a linha herda a categoria do evento que ela resume: "Atividade concluída · OS concluída" é Atendimento, mesmo trazendo o status automático junto. O status automático sozinho é Sistema.
- O filtro vale nas duas leituras (Resumo e Registro completo). A contagem de cada filtro é a da leitura aberta.

## Quem pode o quê (no servidor)

| O que | Rota | Permissão |
|---|---|---|
| O número de não lidas (novo) | `GET /api/ordens/<id>/conversa/nao-lidas` | Ordens › Visualizar, fora do modo técnico, e o "Ver só os próprios" (fora dele, 404). OS de outra empresa: 404 |
| Ler e escrever com o técnico | `GET`/`POST /api/ordens/<id>/comentarios` | Como já era (ver para ler, editar para escrever) |
| Ler e escrever entre as equipes | `GET`/`POST /api/ordens/<id>/conversa-os` | Como já era |

A rota nova **só conta**: não marca nada como lido. As contagens são as mesmas da tela Conversas (canal principal, sem as mensagens da própria pessoa) e da lista de conversas da OS do app (`naoLidasConversasOs`). Com a conversa entre as equipes desligada, ela responde zero e `equipesAtiva: false`.

## Links antigos

| Link | Antes | Depois |
|---|---|---|
| `?aba=historico` | Abria a seção Conversa e histórico | Abre a gaveta no Histórico |
| `?aba=conversa` | Abria a seção Conversa e histórico | Abre a gaveta na conversa com o técnico |
| `#conversa-os` (o aviso de mensagem no celular) | Abria a OS no topo: a seção estava fechada | Abre a gaveta na conversa entre as equipes. Com ela desligada, na conversa com o técnico |
| `#comentarios` | Abria a OS no topo | Abre a gaveta na conversa com o técnico |
| Os outros `?aba=` (financeiro, comercial, prazos, atividades...) | Abriam a seção ou o atendimento | Iguais |

Com a gaveta aberta, o link guarda a aba (`?aba=conversa`, `?aba=equipes`, `?aba=historico`), e fechar limpa. A regra fica em `lib/os/abas.ts` (`destinoDoLink`, `linkDaGaveta`, `gavetaDaAncora`).

## Mapa de funções (nada sai)

| Função | Antes | Depois |
|---|---|---|
| Conversar com o técnico | Seção "Conversa e histórico", no fim da tela | Gaveta, aba "Com o técnico" |
| Abrir a conversa na tela Conversas | Link na conversa | Igual, dentro da gaveta |
| Conversa entre as equipes | Seção "Conversa e histórico", embaixo da conversa | Gaveta, aba "Entre as equipes" (some com ela desligada, como antes) |
| Histórico: resumo, registro completo, "Ver os N registros", "Ver todo o histórico" | Seção "Conversa e histórico", no fim | Gaveta, aba "Histórico", com os mesmos controles e mais os filtros |
| Saber se há mensagem nova da OS | Só pela tela Conversas e pelo sino de mensagens | Também pelo número no botão e nas abas |
| O resumo da seção fechada ("Com o técnico, entre as equipes · N registros") | Na seção | Saiu com a seção. O botão tem o número de não lidas, e a aba Histórico tem a contagem de cada filtro |
| Links `?aba=historico`, `?aba=conversa` | Abriam a seção | Abrem a gaveta |

## Prints (demonstração local, Polar Climatização)

Feitos como Marina Duarte (administradora), na OS-1220, em 1366 e 390. O "antes" é a master; o "depois", este PR.

Só no banco local de QA, para ter o que mostrar:

- **Conversa:** 3 mensagens de Rafael Moura e 1 de Marina com o técnico, e 1 de Rafael entre as equipes.
- **Histórico:** 18 registros de exemplo (atividade, itens, urgência, técnico a caminho e no local, fotos, consumo, conclusão, confirmação, relatório e preço).
- **Leitura:** antes de cada largura, a leitura da Marina foi zerada, para o número aparecer.

| Tela | Antes | Depois |
|---|---|---|
| Topo da OS | `antes-topo-*.png`: "Conversa e histórico", sem número | `depois-topo-*.png`: o mesmo botão com **4** (3 com o técnico, 1 entre as equipes) |
| O que o botão abre | `antes-conversa-*.png`: a seção no fim da tela, longe do atendimento | `depois-gaveta-tecnico-*.png`: a gaveta na conversa com o técnico, a OS atrás. "Entre as equipes 1" na aba |
| Entre as equipes | `antes-equipes-*.png`: embaixo da conversa, na mesma seção | `depois-gaveta-equipes-*.png`: a aba própria |
| Histórico | `antes-historico-*.png`: embaixo das duas conversas, sem filtro | `depois-gaveta-historico-*.png`: "Tudo 15 · Atendimento 10 · Valores 3 · Sistema 2" |
| Filtros | — | `depois-gaveta-historico-valores-*.png` (preço, item executado, itens adicionados), `depois-gaveta-historico-atendimento-*.png` |
| Registro completo filtrado | — | `depois-gaveta-historico-registro-*.png`: "Tudo 19 · Atendimento 11 · Valores 4 · Sistema 4" |
| Link antigo `?aba=historico` | Abria a seção | `depois-link-antigo-historico-*.png`: a gaveta no Histórico |
| Depois de ler e fechar | — | `depois-topo-depois-de-ler-*.png`: o número sai do botão |

## O que fica igual (e um aviso)

- **Visibilidade de valores.** O texto do histórico pode ter R$ (por exemplo, "Preço de tabela alterado: R$ 380,00 → R$ 420,00") também para quem não vê o financeiro. Já era assim na seção. Este PR não muda o que cada um vê, só onde fica e como se filtra. Esconder R$ do histórico para quem não vê valores é uma decisão à parte.
- **Componentes comuns.** As abas são desenhadas dentro da gaveta (`components/os/ficha/gaveta-conversa.tsx`). O componente comum `components/ui/drawer.tsx`, da sessão Configurações, não muda.

## Testes

- `tests/unit/os-historico-filtros.test.ts` (regra pura):
  - as ações gravadas hoje, cada uma na sua categoria;
  - o que não se conhece cai em Sistema;
  - a linha herda a categoria da causa, não a do status automático;
  - a contagem por filtro soma o total;
  - os filtros valem no registro completo.
- `tests/unit/os-gaveta-nao-lidas-pg.test.ts` (PostgreSQL real, pela rota real):
  - as duas contagens, sem as próprias mensagens;
  - só conta: nada fica lido;
  - abrir cada conversa zera só o número dela;
  - a conversa entre as equipes desligada;
  - "Ver só os próprios" (404), outra empresa (404), modo técnico (403), sem sessão (401).
- `tests/unit/os-central-ui.test.ts`, "parte 4":
  - o botão abre a gaveta sem abrir seção, e o link guarda e limpa a aba;
  - os links antigos;
  - o número no botão e nas abas, e a aba de abertura;
  - a conversa entre as equipes desligada;
  - o `#conversa-os` do aviso.
- Testes que já existiam, atualizados:
  - `os-central` e `os-ficha-secoes`: 5 seções, o destino dos links e a gaveta;
  - `os-central-ui`: 5 seções, os links, e o histórico do QA-24 lido na gaveta.
