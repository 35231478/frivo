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
| Configurações | Revisado | Subtítulos das telas já curtos; NF-e de produto, régua de cobrança, formulários e contador estão em outros PRs |
| App do colaborador | PR aberto | "unidade" virou "local" (leitor de etiqueta, condensadoras, conferência rápida, cadastro); "Use" virou "Toque em" |
| Portal do cliente | PR aberto | Comentários do chamado e pedido de compra mais curtos |
| E-mails, WhatsApp, PDFs, notificações e erros | PR aberto | Páginas de erro com o problema no título ("Página indisponível", sai "Algo deu errado"); "criado com sucesso!" virou "criado."; erros de IBGE, CNPJ e exclusão de atividade mais diretos. E-mails e WhatsApp já seguiam o guia. Saudação ainda em dois estilos ("Olá, Nome." e "Prezado(a) Nome,"): decisão do Edione |
| Financeiro e fiscal | Depois | Há vários PRs abertos nessas telas; entra quando eles forem para a master |

## Revisão diária dos PRs novos

A cada dia: ler o texto exibido nos PRs novos das outras sessões, comparar com o guia e corrigir o que desviar. O teste `despoluicao-ratchet` já reprova termo proibido, tom de assistente, frase longa e orientação solta; a revisão pega o resto (subtítulo repetido, rótulo comprido, verbo errado no botão).
