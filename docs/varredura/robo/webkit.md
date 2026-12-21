# Robô: celular de verdade (WebKit/Safari)

Rodada **completo** de 2026-12-19 02:27 (UTC), 2 min. Gerado por `tests/robo/webkit.mjs`: não editar à mão.

O app do técnico e o portal (contato administrador e contato de um local) abertos num celular emulado com o WebKit, o motor do Safari (390 px, toque), lado a lado com o Chrome em 390. Em cada tela: erro de servidor, tela em branco, 404, erro não tratado, erro no console, requisição com erro, rolagem horizontal e texto cortado no topo; no app do técnico, cada aba e botão de navegação é tocado.

O que dá errado só no Safari é achado desta suíte. O que dá errado nos dois já está no relatório da varredura e aparece aqui só como nota. A diferença de hidratação (#418) fica de fora: é do fuso do servidor do robô e já está na varredura.

## Resumo

| Grupo | Verificações | ok | Achados |
|---|---|---|---|
| Técnico (app) | 7 | 7 | — |
| Portal: contato administrador | 16 | 16 | — |
| Portal: contato de um local | 16 | 16 | — |

## Achados

Nenhum.

## Todas as verificações

### Técnico (app)

- ok · entrar no Safari: o login funciona no WebKit
- ok · /tecnico: sem problema no Safari
- ok · /tecnico › tocar em "Meu dia": sem problema no Safari
- ok · /tecnico › tocar em "Agenda": sem problema no Safari
- ok · /tecnico › tocar em "Chat": sem problema no Safari
- ok · /tecnico › tocar em "Desempenho": sem problema no Safari
- ok · /tecnico › tocar em "Perfil": sem problema no Safari

### Portal: contato administrador

- ok · entrar no Safari: o login funciona no WebKit
- ok · /portal/agenda: sem problema no Safari
- ok · /portal/chamados: sem problema no Safari
- ok · /portal/chamados/novo: sem problema no Safari
- ok · /portal/dashboard: sem problema no Safari
- ok · /portal/documentos: sem problema no Safari
- ok · /portal/equipamentos: sem problema no Safari
- ok · /portal/financeiro: sem problema no Safari
- ok · /portal/obras: sem problema no Safari
- ok · /portal/orcamentos: sem problema no Safari
- ok · /portal/pedidos-compra: sem problema no Safari
- ok · /portal/perfil: sem problema no Safari
- ok · /portal/pessoas: sem problema no Safari
- ok · /portal/reclamacao: sem problema no Safari
- ok · /portal/chamados/[id]: sem problema no Safari
- ok · /portal/equipamentos/[id]: sem problema no Safari

### Portal: contato de um local

- ok · entrar no Safari: o login funciona no WebKit
- ok · /portal/agenda: sem problema no Safari
- ok · /portal/chamados: sem problema no Safari
- ok · /portal/chamados/novo: sem problema no Safari
- ok · /portal/dashboard: sem problema no Safari
- ok · /portal/documentos: sem problema no Safari
- ok · /portal/equipamentos: sem problema no Safari
- ok · /portal/financeiro: sem problema no Safari
- ok · /portal/obras: sem problema no Safari
- ok · /portal/orcamentos: sem problema no Safari
- ok · /portal/pedidos-compra: sem problema no Safari
- ok · /portal/perfil: sem problema no Safari
- ok · /portal/pessoas: sem problema no Safari
- ok · /portal/reclamacao: sem problema no Safari
- ok · /portal/chamados/[id]: sem problema no Safari
- ok · /portal/equipamentos/[id]: sem problema no Safari

