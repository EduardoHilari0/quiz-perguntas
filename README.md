# Sabichão 🧠

Jogo de perguntas e respostas em português, feito com HTML, CSS e JavaScript puro (sem instalar nada).

## Como jogar
Abra o arquivo `index.html` no navegador. Pronto.

## O que tem
- **99 perguntas** em 9 categorias: Brasil, Ciências, História, Matemática, Mundo, Esportes, Português, Libras e Tecnologia
- **3 modos de jogo**
  - 🎯 **Clássico**: 10 perguntas do fácil ao difícil, 20 segundos cada
  - ⚡ **Relâmpago**: 60 segundos; acertou ganha +2s, errou perde 3s
  - ❤️ **Sobrevivência**: 3 vidas, as perguntas ficam mais difíceis
- **Pontuação** por dificuldade + bônus de rapidez + multiplicador de sequência (até ×2)
- **Ajudas**: 50/50, Pular e +10 segundos
- **"Você sabia?"**: uma curiosidade depois de cada resposta
- **Ranking** (top 10 por modo) e **desempenho por categoria**, salvos no próprio navegador
- Revisão das respostas no final, estrelas, confete no recorde e botão para copiar o resultado
- Sons gerados pelo navegador (dá para desligar), atalhos de teclado (1–4 e Enter), funciona no celular

## Como adicionar perguntas
Edite `js/perguntas.js`. Cada pergunta segue o formato:
```js
["Enunciado?", ["Resposta certa", "Errada", "Errada", "Errada"], dificuldade, "Curiosidade"]
```
A resposta certa vem sempre primeiro; o jogo embaralha as alternativas sozinho. Dificuldade vai de 1 (fácil) a 3 (difícil).

## Estrutura
```
index.html        telas do jogo
css/style.css     visual
js/perguntas.js   banco de perguntas
js/jogo.js        lógica (modos, tempo, pontos, ranking)
```
