# Varredura da linguagem

Regras em `docs/vocabulario.md` (guia de linguagem). Um PR por módulo, base `master`, prints antes e depois em 1440 e 390 em `docs/linguagem/prints/`. Os prints são dos dados de demonstração (Polar Clima, fictícios).

O que se corta: parágrafo que explica a tela, informação repetida, subtítulo que só repete o título, ajuda que ninguém precisa. O que é útil vai para a ⓘ. Aviso de dinheiro, fiscal, legal, segurança e erro fica visível: só encurta. Muda só o texto exibido.

## Módulos

| Módulo | Situação | O que mudou |
|---|---|---|
| Ordens de serviço (ficha, nova OS, envio do relatório) | PR aberto | Saíram 4 textos que explicavam a aba (Vínculos, Despesas, Conteúdo do relatório, Link de assinatura); 2 regras foram para a ⓘ (Concluir sem equipamento, Mensagem do relatório); 5 avisos ficaram mais curtos |
| Clientes e Locais | PR aberto | Próxima manutenção: a regra foi para a ⓘ e o vazio ficou numa linha; acesso ao portal mais curto; aviso de permissão sem "Seu perfil" |
| Equipamentos | PR aberto | Saiu o subtítulo de Novo equipamento; "Gás refrigerante" virou "Fluido refrigerante"; "endereço" virou "local"; ARTs com vazio curto |
| Colaboradores e equipes | PR aberto | Dicas curtas (agenda, Enter ou +); documentação sem "Puxe" |
| Contratos e PMOC | PR aberto | Vazio do cronograma e materiais da medição mais curtos; assinatura sem "Por favor" nos três aceites públicos (medição, orçamento, relatório) |
| Orçamentos | Depois | Telas abertas em outros PRs; só o aceite público mudou (assinatura) |
| Estoque e compras | PR aberto | Leitor de código com "pesquise"; CRLV por foto mais curto |
| Obras | Depois | Lista aberta em outro PR; os demais textos já estavam no guia |
| Agenda e atividades | Depois | Lista aberta em outro PR; os demais textos já estavam no guia |
| Configurações | PR aberto | Gavetas abertas uma a uma: "app de campo", "finalizar", "você", "unidades" e "reply-to" corrigidos; subtítulos repetidos de Serviços e Horário comercial saíram. Contador, catálogo e NF-e estão em outros PRs |
| App do colaborador | PR aberto | "unidade" virou "local" (leitor de etiqueta, condensadoras, conferência rápida, cadastro); "Use" virou "Toque em" |
| Portal do cliente | PR aberto | Comentários do chamado e pedido de compra mais curtos |
| E-mails, WhatsApp, PDFs, notificações e erros | PR aberto | Páginas de erro com o problema no título ("Página indisponível", sai "Algo deu errado"); "criado com sucesso!" virou "criado."; erros de IBGE, CNPJ e exclusão de atividade mais diretos. E-mails e WhatsApp já seguiam o guia. Saudação "Olá, Nome." em toda mensagem ao cliente (decisão do Edione, 22/12/2026), pelo `saudacao()`; os "Prezado(a)" que restam estão em PRs abertos de outras sessões |
| Financeiro e fiscal | Depois | Há vários PRs abertos nessas telas; entra quando eles forem para a master |

## Passada com as telas abertas (22/12/2026)

As 170 telas do escritório abertas em 1440 e 390 na base de QA, mais o app do colaborador em 390 (primeiro acesso, Meu dia, Agenda, Chat, Perfil e a OS). O portal do cliente ficou de fora: a base de QA não tem contato com acesso ao portal.

O que o teste não pega e a passada achou:

| Tipo | Onde | O que mudou |
| --- | --- | --- |
| Termo do guia | Nova OS e Editar OS | "Prazo para finalizar" virou "Prazo para concluir" |
| Termo do guia | Configurações › Tela inicial e Preferências | "app de campo" virou "app do colaborador"; "para finalizar a OS" virou "para concluir a OS" |
| Termo do guia | Implantação | "Clientes, unidades e contatos" virou "Clientes, locais e contatos"; "Como você cobra materiais?" virou "Cobrança de materiais" |
| Termo do guia | Métricas do app | "Por técnico" virou "Por colaborador" |
| Texto repetido | Cumprimento de prazos | A frase do "sem registro" aparecia na legenda e de novo embaixo: ficou só na legenda, mais curta |
| Texto repetido | Orçamento aprovado | "Orçamento aprovado, ainda sem obra/contrato" repetia a situação do cartão: virou "Sem obra." e "Sem contrato." |
| Texto repetido | Checklists de veículo | A linha embaixo do título repetia a ⓘ: saiu |
| Explicação solta | Produto do estoque | A fórmula de margem e markup foi para a ⓘ |
| Explicação solta | Admissões e Documentação da equipe | O vazio não manda mais clicar no botão |
| Subtítulo que repete o título | Novo colaborador, Serviços, Horário comercial e Instalar | Saiu o subtítulo |
| Inglês | E-mail transacional | "E-mail de resposta (reply-to)" virou "E-mail de resposta" |
| Inglês | Instalar | "funciona offline" virou "funciona sem internet" |
| Inglês | Dados fiscais (NFS-e) | "Login" virou "Usuário" na autenticação da prefeitura |

Prints antes e depois (dados de demonstração): `prints/cumprimento-prazos-*`, `prints/checklist-veiculo-config-*`, `prints/produto-estoque-*` e `prints/tela-inicial-config-*`.

Achados em arquivos de PRs abertos de outras sessões (anotados e enviados à dona, quando ela foi achada):

| Tela | Arquivo (PR) | Correção pedida |
| --- | --- | --- |
| Configurações › Contador | `components/config/telas/contador.tsx` (#1249) | O subtítulo diz "somente leitura" e o cartão repete. Fica só "O contador cria a própria senha pelo link do convite."; "Contam os ativos e os convites pendentes. Revogado não conta." vai para a ⓘ do contador |
| Catálogo de Configurações | `lib/navegacao/configuracoes.ts` (#1239, #1242) | "app de campo" (Tela inicial e App do colaborador) e "Cargo do funcionário" (Cargos). Corrigido pela sessão do NF-e nos PRs dela |
| Mensagem de cobrança | `components/financeiro/conta-receber-acoes.tsx` (#1239, #1242, #1250) | "Prezado(a)" vira `saudacao()`. Fica na mensagem do boleto, que a sessão do NF-e não pode mexer: entra depois, com quem cuida do boleto |
| E-mail formal | `lib/email-templates.ts` (#1249) | "Prezado(a)" vira `saudacao()` |
| E-mail do orçamento | `lib/orcamento-helpers.ts` e `components/forms/orcamento-form.tsx` (#1266, #1244) | "Prezados," vira `saudacao()`; sai o subtítulo "Proposta comercial para o cliente" do Novo orçamento |
| Pendências técnicas | `components/ocorrencias/painel-ocorrencias.tsx` (#1280) | "Nenhuma pendência aberta aqui." vira "Nenhuma pendência aberta." |

Para decidir: o rótulo "Status" do contrato (e "mude o status do contrato" na renovação). O Field usa "Status" e o Conta Azul usa "Situação". Ficou como está até o Edione escolher.

## Revisão diária dos PRs novos

A cada dia: ler o texto exibido nos PRs novos das outras sessões, comparar com o guia e corrigir o que desviar. O teste `despoluicao-ratchet` já reprova termo proibido, tom de assistente, frase longa e orientação solta; a revisão pega o resto (subtítulo repetido, rótulo comprido, verbo errado no botão).
