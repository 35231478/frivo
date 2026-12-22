# Varredura da linguagem

Regras em `docs/vocabulario.md` (guia de linguagem). Um PR por módulo, base `master`, prints antes e depois em 1440 e 390 em `docs/linguagem/prints/`. Os prints são dos dados de demonstração (Polar Clima, fictícios).

O que se corta: parágrafo que explica a tela, informação repetida, subtítulo que só repete o título, ajuda que ninguém precisa. O que é útil vai para a ⓘ. Aviso de dinheiro, fiscal, legal, segurança e erro fica visível: só encurta. Muda só o texto exibido.

## Módulos

| Módulo | Situação | O que mudou |
|---|---|---|
| Ordens de serviço (ficha, nova OS, envio do relatório) | PR aberto | Saíram 4 textos que explicavam a aba (Vínculos, Despesas, Conteúdo do relatório, Link de assinatura); 2 regras foram para a ⓘ (Concluir sem equipamento, Mensagem do relatório); 5 avisos ficaram mais curtos |
| Clientes e Locais | Falta | |
| Equipamentos | Falta | |
| Colaboradores e equipes | Falta | |
| Contratos e PMOC | Falta | |
| Orçamentos | Falta | |
| Estoque e compras | Falta | |
| Obras | Falta | |
| Agenda e atividades | Falta | |
| Configurações | Falta | Sem a tela de NF-e de produto, aberta em outros PRs |
| App do colaborador | Falta | |
| Portal do cliente | Falta | |
| E-mails, WhatsApp e PDFs | Falta | |
| Financeiro e fiscal | Depois | Há vários PRs abertos nessas telas; entra quando eles forem para a master |

## Revisão diária dos PRs novos

A cada dia: ler o texto exibido nos PRs novos das outras sessões, comparar com o guia e corrigir o que desviar. O teste `despoluicao-ratchet` já reprova termo proibido, tom de assistente, frase longa e orientação solta; a revisão pega o resto (subtítulo repetido, rótulo comprido, verbo errado no botão).
