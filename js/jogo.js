/* ===================== Sabichão — lógica do jogo ===================== */
(() => {
  "use strict";

  // ---------- Configuração ----------
  const MODOS = {
    classico:      { nome: "Clássico",      tempoPergunta: 20, perguntas: 10, ajudas: true,  vidas: 0 },
    relampago:     { nome: "Relâmpago",     tempoTotal: 60,                    ajudas: false, vidas: 0 },
    sobrevivencia: { nome: "Sobrevivência", tempoPergunta: 15,                 ajudas: true,  vidas: 3 },
  };
  const BONUS_ACERTO_RELAMPAGO = 2;   // segundos
  const PENALIDADE_RELAMPAGO = 3;     // segundos
  const CHAVE = "sabichao-v1";
  const LETRAS = ["A", "B", "C", "D"];

  // ---------- Banco de perguntas (achatado, com id estável) ----------
  const TODAS = [];
  CATEGORIAS.forEach((cat) => {
    cat.perguntas.forEach((p, i) => {
      TODAS.push({ id: `${cat.id}-${i}`, cat, texto: p[0], opcoes: p[1], dif: p[2], info: p[3] });
    });
  });
  const catPorId = Object.fromEntries(CATEGORIAS.map((c) => [c.id, c]));

  // ---------- Armazenamento ----------
  const padrao = () => ({ nome: "", som: true, vistas: [], ranking: { classico: [], relampago: [], sobrevivencia: [] }, stats: { jogos: 0, acertos: 0, respondidas: 0, porCat: {} } });
  let dados;
  try {
    dados = Object.assign(padrao(), JSON.parse(localStorage.getItem(CHAVE)) || {});
    dados.ranking = Object.assign(padrao().ranking, dados.ranking);
    dados.stats = Object.assign(padrao().stats, dados.stats);
  } catch { dados = padrao(); }
  const salvar = () => { try { localStorage.setItem(CHAVE, JSON.stringify(dados)); } catch { /* modo privado: segue sem salvar */ } };

  // ---------- Atalhos de DOM ----------
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const embaralhar = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fmt = (n) => Math.round(n).toLocaleString("pt-BR");

  // ---------- Som (Web Audio, sem arquivos) ----------
  let audio;
  function tocar(notas, tipo = "sine", vol = 0.12) {
    if (!dados.som) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === "suspended") audio.resume(); // iPhone/Safari só libera o som depois de um toque
      let t = audio.currentTime;
      notas.forEach(([freq, dur]) => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = tipo; o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(audio.destination);
        o.start(t); o.stop(t + dur + 0.02);
        t += dur * 0.85;
      });
    } catch { /* navegador sem áudio */ }
  }
  const SONS = {
    acerto: () => tocar([[660, 0.09], [880, 0.09], [1320, 0.16]], "triangle"),
    erro:   () => tocar([[220, 0.16], [165, 0.26]], "sawtooth", 0.07),
    tique:  () => tocar([[1000, 0.04]], "square", 0.03),
    clique: () => tocar([[520, 0.04]], "triangle", 0.06),
    fim:    () => tocar([[523, 0.12], [659, 0.12], [784, 0.12], [1047, 0.3]], "triangle"),
    ajuda:  () => tocar([[440, 0.07], [554, 0.07], [659, 0.12]], "sine"),
  };

  // ---------- Navegação entre telas ----------
  function irPara(id) {
    $$(".tela").forEach((t) => t.classList.toggle("ativa", t.id === `tela-${id}`));
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (id === "inicio") { pararRelogio(); montarInicio(); }
  }
  $$("[data-ir]").forEach((b) => b.addEventListener("click", () => {
    if (estado.emJogo && !confirm("Sair da partida? Seu progresso será perdido.")) return;
    estado.emJogo = false;
    irPara(b.dataset.ir);
  }));

  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg; t.classList.add("mostrar");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove("mostrar"), 2200);
  }

  // ---------- Tela inicial ----------
  let modoEscolhido = "classico";
  let catEscolhida = "tudo";

  function montarInicio() {
    $("#totalPerguntas").textContent = TODAS.length;
    $("#nomeJogador").value = dados.nome || "";

    const lista = $("#listaCategorias");
    const opcoes = [{ id: "tudo", nome: "Tudo misturado", icone: "🎲", cor: "#E8772E", perguntas: TODAS }, ...CATEGORIAS];
    lista.innerHTML = opcoes.map((c) => {
      const s = dados.stats.porCat[c.id];
      const pct = c.id !== "tudo" && s && s.t ? `${Math.round((s.c / s.t) * 100)}%` : "";
      return `<button class="categoria${c.id === catEscolhida ? " selecionada" : ""}" role="radio" aria-checked="${c.id === catEscolhida}"
        data-cat="${c.id}" style="--c:${c.cor}">
        <span class="cat-icone">${c.icone}</span>
        <strong>${c.nome}</strong>
        <small>${c.perguntas.length} perguntas</small>
        ${pct ? `<span class="cat-barra" title="Seu aproveitamento">${pct}</span>` : ""}
      </button>`;
    }).join("");

    const melhores = Object.entries(dados.ranking).map(([m, r]) => r[0] && { m, ...r[0] }).filter(Boolean);
    const box = $("#recordeGeral");
    if (melhores.length) {
      const top = melhores.sort((a, b) => b.pts - a.pts)[0];
      box.innerHTML = `🏆 Recorde: <b>${fmt(top.pts)}</b> pontos de ${esc(top.nome)} no ${MODOS[top.m].nome}`;
      box.hidden = false;
    } else box.hidden = true;
  }

  $(".modos").addEventListener("click", (e) => {
    const b = e.target.closest(".modo"); if (!b) return;
    modoEscolhido = b.dataset.modo;
    $$(".modo").forEach((m) => { const on = m === b; m.classList.toggle("selecionado", on); m.setAttribute("aria-checked", on); });
    SONS.clique();
  });
  $("#listaCategorias").addEventListener("click", (e) => {
    const b = e.target.closest(".categoria"); if (!b) return;
    catEscolhida = b.dataset.cat;
    $$(".categoria").forEach((c) => { const on = c === b; c.classList.toggle("selecionada", on); c.setAttribute("aria-checked", on); });
    SONS.clique();
  });
  $("#btnComecar").addEventListener("click", () => comecar());
  $("#nomeJogador").addEventListener("keydown", (e) => { if (e.key === "Enter") comecar(); });

  // ---------- Montagem da fila de perguntas ----------
  // Perguntas que a pessoa já viu recentemente vão para o fim, para variar as partidas.
  function priorizarNovas(lista) {
    const vistas = new Set(dados.vistas);
    const s = embaralhar(lista);
    return [...s.filter((p) => !vistas.has(p.id)), ...s.filter((p) => vistas.has(p.id))];
  }

  function montarFila(modo, cat) {
    const base = cat === "tudo" ? TODAS : TODAS.filter((p) => p.cat.id === cat);
    if (modo === "classico") {
      const quero = { 1: 4, 2: 3, 3: 3 };
      const escolhidas = [];
      [1, 2, 3].forEach((d) => escolhidas.push(...priorizarNovas(base.filter((p) => p.dif === d)).slice(0, quero[d])));
      // Completa se a categoria tiver poucas perguntas de algum nível
      const resto = priorizarNovas(base.filter((p) => !escolhidas.includes(p)));
      while (escolhidas.length < MODOS.classico.perguntas && resto.length) escolhidas.push(resto.shift());
      escolhidas.sort((a, b) => a.dif - b.dif);
      return { fila: escolhidas, reserva: resto };
    }
    if (modo === "sobrevivencia") {
      const fila = [1, 2, 3].flatMap((d) => priorizarNovas(base.filter((p) => p.dif === d)));
      return { fila, reserva: [] };
    }
    return { fila: priorizarNovas(base), reserva: [] };
  }

  // ---------- Estado da partida ----------
  const estado = { emJogo: false };

  function comecar(repetir = false) {
    if (!repetir) {
      dados.nome = ($("#nomeJogador").value || "").trim().slice(0, 16);
      salvar();
    }
    const modo = MODOS[modoEscolhido];
    const { fila, reserva } = montarFila(modoEscolhido, catEscolhida);
    Object.assign(estado, {
      emJogo: true, modo: modoEscolhido, cat: catEscolhida, fila, reserva, indice: 0,
      pontos: 0, seq: 0, maiorSeq: 0, acertos: 0, respondidas: 0, vidas: modo.vidas,
      ajudas: { meio: modo.ajudas, pular: modo.ajudas, tempo: modo.ajudas },
      log: [], tempos: [], respondeu: false, atual: null,
    });

    $("#boxVidas").hidden = !modo.vidas;
    $("#ajudas").hidden = !modo.ajudas;
    $$(".ajuda").forEach((b) => (b.disabled = false));
    $("#rotuloProgresso").textContent = modoEscolhido === "classico" ? "Pergunta" : "Acertos";
    atualizarPlacar();
    irPara("jogo");

    if (modoEscolhido === "relampago") {
      estado.prazoTotal = performance.now() + modo.tempoTotal * 1000;
      estado.duracaoRef = modo.tempoTotal * 1000;
    }
    mostrarPergunta();
    if (modoEscolhido === "relampago") iniciarRelogio();
  }

  function mostrarPergunta() {
    const p = estado.fila[estado.indice];
    if (!p) return terminar(estado.modo === "classico" ? "fim" : "zerou");
    estado.atual = p;
    estado.respondeu = false;
    estado.inicioPergunta = performance.now();

    const opcoes = embaralhar(p.opcoes.map((t, i) => ({ t, certa: i === 0 })));
    estado.opcoes = opcoes;

    const cartao = $("#cartaoPergunta");
    cartao.style.setProperty("--cat", p.cat.cor);
    cartao.classList.remove("trocar"); void cartao.offsetWidth; cartao.classList.add("trocar");
    $("#etiquetaCategoria").textContent = `${p.cat.icone} ${p.cat.nome}`;
    $("#nivelPergunta").textContent = "●".repeat(p.dif) + "○".repeat(3 - p.dif);
    $("#nivelPergunta").setAttribute("aria-label", `Dificuldade ${["fácil", "média", "difícil"][p.dif - 1]}`);
    $("#textoPergunta").textContent = p.texto;
    $("#alternativas").innerHTML = opcoes.map((o, i) =>
      `<button class="alt" data-i="${i}"><span class="letra">${LETRAS[i]}</span><span>${esc(o.t)}</span></button>`).join("");
    $("#voceSabia").hidden = true;
    $(".ajudas").classList.remove("travado");
    atualizarAjudas();
    atualizarPlacar();

    if (estado.modo !== "relampago") {
      const seg = MODOS[estado.modo].tempoPergunta;
      estado.prazo = performance.now() + seg * 1000;
      estado.duracaoRef = seg * 1000;
      iniciarRelogio();
    }
  }

  // ---------- Relógio ----------
  let rafId = null, ultimoSegundo = null;
  function iniciarRelogio() {
    pararRelogio();
    ultimoSegundo = null;
    const passo = () => {
      const prazo = estado.modo === "relampago" ? estado.prazoTotal : estado.prazo;
      const resta = Math.max(0, prazo - performance.now());
      const frac = Math.min(1, resta / estado.duracaoRef);
      $("#barraTempo").style.transform = `scaleX(${frac})`;
      const seg = Math.ceil(resta / 1000);
      $("#numTempo").textContent = seg;
      const rel = $(".relogio");
      rel.classList.toggle("alerta", frac <= 0.5 && seg > 5);
      rel.classList.toggle("critico", seg <= 5);
      if (seg <= 5 && seg !== ultimoSegundo && seg > 0) SONS.tique();
      ultimoSegundo = seg;
      if (resta <= 0) {
        rafId = null;
        if (estado.modo === "relampago") return terminar("tempo");
        return responder(-1);
      }
      rafId = requestAnimationFrame(passo);
    };
    rafId = requestAnimationFrame(passo);
  }
  function pararRelogio() { if (rafId) cancelAnimationFrame(rafId); rafId = null; }

  // ---------- Resposta ----------
  function multiplicador(seq) { return 1 + 0.25 * Math.min(seq, 4); }

  function responder(i) {
    if (!estado.emJogo || estado.respondeu) return;
    estado.respondeu = true;
    const relampago = estado.modo === "relampago";
    if (!relampago) pararRelogio();

    const p = estado.atual;
    const tempoGasto = performance.now() - estado.inicioPergunta;
    const restaMs = relampago ? 0 : Math.max(0, estado.prazo - performance.now());
    const escolhida = estado.opcoes[i];
    const acertou = !!(escolhida && escolhida.certa);
    const idxCerta = estado.opcoes.findIndex((o) => o.certa);

    estado.respondidas++;
    estado.tempos.push(tempoGasto);
    const st = dados.stats.porCat[p.cat.id] || (dados.stats.porCat[p.cat.id] = { c: 0, t: 0 });
    st.t++;
    dados.vistas = [...dados.vistas.filter((id) => id !== p.id), p.id].slice(-60);

    let ganho = 0;
    if (acertou) {
      const mult = multiplicador(estado.seq);
      const bonusTempo = relampago ? 0 : 50 * p.dif * (restaMs / estado.duracaoRef);
      ganho = Math.round((100 * p.dif + bonusTempo) * mult);
      estado.pontos += ganho;
      estado.acertos++; st.c++;
      estado.seq++;
      estado.maiorSeq = Math.max(estado.maiorSeq, estado.seq);
      if (relampago) estado.prazoTotal += BONUS_ACERTO_RELAMPAGO * 1000;
      SONS.acerto();
      voar(`+${fmt(ganho)}`);
      if (estado.seq >= 2) $("#mult").classList.add("pulsar");
    } else {
      estado.seq = 0;
      if (estado.vidas) estado.vidas--;
      if (relampago) { estado.prazoTotal -= PENALIDADE_RELAMPAGO * 1000; voar(`−${PENALIDADE_RELAMPAGO}s`, true); }
      SONS.erro();
    }
    estado.log.push({ p, escolhida: escolhida ? escolhida.t : null, acertou, ganho });

    $$(".alt").forEach((b, k) => {
      b.disabled = true;
      if (k === idxCerta) b.classList.add("certa");
      else if (k === i) b.classList.add("errada");
      else b.classList.add("esmaecida");
    });
    $(".ajudas").classList.add("travado");
    $$(".ajuda").forEach((b) => (b.disabled = true));
    atualizarPlacar();
    setTimeout(() => $("#mult").classList.remove("pulsar"), 450);

    const acabouVidas = MODOS[estado.modo].vidas && estado.vidas <= 0;

    if (relampago) {
      setTimeout(() => { if (estado.emJogo) { estado.indice++; mostrarPergunta(); } }, acertou ? 450 : 900);
      return;
    }

    const v = $("#veredito");
    v.className = "veredito " + (acertou ? "ok" : "nao");
    v.textContent = acertou
      ? ["Isso aí!", "Acertou em cheio!", "Mandou bem!", "Sabichão demais!", "Na mosca!"][Math.floor(Math.random() * 5)] + ` +${fmt(ganho)}`
      : i === -1 ? `Tempo esgotado! A resposta era "${p.opcoes[0]}".` : `Não foi dessa vez. A resposta era "${p.opcoes[0]}".`;
    $("#sabiaTexto").textContent = p.info;
    const ultima = estado.modo === "classico" && estado.indice + 1 >= estado.fila.length;
    $("#btnProxima").innerHTML = acabouVidas || ultima ? 'Ver resultado <span aria-hidden="true">→</span>' : 'Próxima <span aria-hidden="true">→</span>';
    $("#voceSabia").hidden = false;
    $("#btnProxima").focus({ preventScroll: true });
    estado.fimPendente = acabouVidas ? "vidas" : null;
  }

  function proxima() {
    if (!estado.emJogo || !estado.respondeu || estado.modo === "relampago") return;
    if (estado.fimPendente) return terminar(estado.fimPendente);
    estado.indice++;
    mostrarPergunta();
  }
  $("#btnProxima").addEventListener("click", proxima);
  $("#alternativas").addEventListener("click", (e) => {
    const b = e.target.closest(".alt"); if (b && !b.disabled) responder(+b.dataset.i);
  });

  function voar(txt, negativo = false) {
    const s = document.createElement("span");
    s.textContent = txt; if (negativo) s.className = "neg";
    $("#pontosVoando").appendChild(s);
    setTimeout(() => s.remove(), 1200);
  }

  function atualizarPlacar() {
    const m = estado.modo;
    $("#progresso").textContent = m === "classico" ? `${Math.min(estado.indice + 1, estado.fila.length)}/${estado.fila.length}` : estado.acertos;
    $("#pontos").textContent = fmt(estado.pontos);
    $("#seqNum").textContent = estado.seq;
    $("#mult").textContent = `×${multiplicador(estado.seq).toLocaleString("pt-BR")}`;
    if (MODOS[m] && MODOS[m].vidas) $("#vidas").textContent = "❤️".repeat(estado.vidas) + "🤍".repeat(MODOS[m].vidas - estado.vidas);
  }

  // ---------- Ajudas ----------
  function atualizarAjudas() {
    $$(".ajuda").forEach((b) => (b.disabled = !estado.ajudas[b.dataset.ajuda]));
    if (!estado.reserva.length && estado.modo === "classico") $('[data-ajuda="pular"]').disabled = true;
  }
  $("#ajudas").addEventListener("click", (e) => {
    const b = e.target.closest(".ajuda");
    if (!b || b.disabled || estado.respondeu) return;
    const tipo = b.dataset.ajuda;
    estado.ajudas[tipo] = false;
    SONS.ajuda();
    if (tipo === "meio") {
      const erradas = embaralhar(estado.opcoes.map((o, i) => (!o.certa ? i : -1)).filter((i) => i >= 0)).slice(0, 2);
      erradas.forEach((i) => { const alt = $(`.alt[data-i="${i}"]`); alt.disabled = true; alt.classList.add("apagada"); });
      toast("Duas alternativas erradas foram removidas.");
    } else if (tipo === "tempo") {
      estado.prazo += 10000;
      estado.duracaoRef = Math.max(estado.duracaoRef, estado.prazo - performance.now());
      voar("+10s");
      toast("Ganhou 10 segundos!");
    } else if (tipo === "pular") {
      pararRelogio();
      if (estado.modo === "classico") {
        const atual = estado.atual;
        const i = estado.reserva.findIndex((p) => p.dif === atual.dif);
        const nova = estado.reserva.splice(i >= 0 ? i : 0, 1)[0];
        estado.fila[estado.indice] = nova;
      } else {
        estado.indice++;
      }
      toast("Pergunta trocada!");
      mostrarPergunta();
      return;
    }
    atualizarAjudas();
  });

  // ---------- Fim de partida ----------
  function terminar(motivo) {
    if (!estado.emJogo) return;
    estado.emJogo = false;
    pararRelogio();

    const modo = MODOS[estado.modo];
    const precisao = estado.respondidas ? estado.acertos / estado.respondidas : 0;
    const catNome = estado.cat === "tudo" ? "Tudo misturado" : catPorId[estado.cat].nome;

    // Estatísticas e ranking
    dados.stats.jogos++;
    dados.stats.acertos += estado.acertos;
    dados.stats.respondidas += estado.respondidas;
    const lista = dados.ranking[estado.modo];
    const recordeAntigo = lista[0] ? lista[0].pts : 0;
    const novoRecorde = estado.pontos > 0 && estado.pontos > recordeAntigo;
    if (estado.pontos > 0) {
      lista.push({ nome: dados.nome || "Jogador", pts: estado.pontos, cat: catNome, acertos: estado.acertos, total: estado.respondidas, data: Date.now() });
      lista.sort((a, b) => b.pts - a.pts);
      lista.length = Math.min(lista.length, 10);
    }
    salvar();

    // Estrelas
    let estrelas = precisao >= 0.9 ? 3 : precisao >= 0.7 ? 2 : precisao >= 0.4 ? 1 : 0;
    if (estado.modo === "relampago") estrelas = estado.acertos >= 15 ? 3 : estado.acertos >= 10 ? 2 : estado.acertos >= 5 ? 1 : 0;
    if (estado.modo === "sobrevivencia") estrelas = estado.acertos >= 20 ? 3 : estado.acertos >= 12 ? 2 : estado.acertos >= 5 ? 1 : 0;
    if (estado.respondidas === 0) estrelas = 0;

    const titulos = [
      ["Bora tentar de novo?", "Todo sabichão começou assim."],
      ["Bom começo!", "Já dá para sentir o potencial."],
      ["Mandou bem!", "Faltou pouco para a perfeição."],
      ["Sabichão de verdade!", "Desempenho de campeão."],
    ];
    let titulo = titulos[estrelas][0];
    if (motivo === "zerou") titulo = estado.modo === "sobrevivencia" ? "Você zerou o jogo!" : "Acabaram as perguntas!";
    if (motivo === "vidas") titulo = estrelas >= 2 ? "Caiu lutando!" : titulo;
    if (motivo === "tempo" && estrelas >= 2) titulo = "Rápido como um raio!";

    $("#estrelas").innerHTML = "<span>⭐</span><span>⭐</span><span>⭐</span>";
    $("#resultadoModo").textContent = `${modo.nome} · ${catNome}`;
    $("#tituloResultado").textContent = titulo;
    $("#seloRecorde").hidden = !novoRecorde;
    $("#resAcertos").textContent = `${estado.acertos}/${estado.respondidas}`;
    $("#resPrecisao").textContent = `${Math.round(precisao * 100)}%`;
    $("#resSequencia").textContent = estado.maiorSeq;
    const media = estado.tempos.length ? estado.tempos.reduce((a, b) => a + b, 0) / estado.tempos.length / 1000 : 0;
    $("#resTempo").textContent = `${media.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}s`;

    $("#listaRevisao").innerHTML = estado.log.map((r) => `
      <li class="${r.acertou ? "" : "erro"}">
        <p class="rv-p">${r.acertou ? "✅" : "❌"} ${esc(r.p.texto)}</p>
        <p class="rv-r">${r.acertou
          ? `Resposta: <b>${esc(r.p.opcoes[0])}</b> · +${fmt(r.ganho)} pts`
          : `${r.escolhida ? `Você marcou <s>${esc(r.escolhida)}</s> · ` : "Sem resposta · "}Certa: <b>${esc(r.p.opcoes[0])}</b>`}</p>
      </li>`).join("");
    $("#revisao").hidden = !estado.log.length;

    estado.resumo = { pts: estado.pontos, modo: modo.nome, cat: catNome, acertos: estado.acertos, total: estado.respondidas, estrelas };

    irPara("resultado");
    animarNumero($("#pontuacaoFinal"), estado.pontos);
    $$("#estrelas span").forEach((s, k) => setTimeout(() => { if (k < estrelas) { s.classList.add("acesa"); SONS.clique(); } }, 500 + k * 280));
    SONS.fim();
    if (novoRecorde || estrelas === 3) setTimeout(confete, 400);
  }

  function animarNumero(el, alvo) {
    const ini = performance.now(), dur = 1100;
    const passo = (t) => {
      const k = Math.min(1, (t - ini) / dur);
      el.textContent = fmt(alvo * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  }

  $("#btnJogarDeNovo").addEventListener("click", () => comecar(true));
  $("#btnSair").addEventListener("click", () => {
    if (confirm("Desistir da partida? Os pontos até aqui vão para o ranking.")) terminar("desistiu");
  });
  $("#btnCompartilhar").addEventListener("click", async () => {
    const r = estado.resumo; if (!r) return;
    const texto = `🧠 Fiz ${fmt(r.pts)} pontos no Sabichão! ${"⭐".repeat(r.estrelas)}\nModo ${r.modo} · ${r.cat} · ${r.acertos}/${r.total} acertos.\nDuvido você me passar!`;
    try { await navigator.clipboard.writeText(texto); }
    catch {
      const ta = document.createElement("textarea"); ta.value = texto; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); } catch { /* sem área de transferência */ }
      ta.remove();
    }
    toast("Resultado copiado! É só colar no WhatsApp.");
  });

  // ---------- Confete ----------
  function confete() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const cv = $("#confete"), ctx = cv.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.scale(dpr, dpr);
    const cores = ["#E8772E", "#F6C343", "#23A26A", "#2F7DE1", "#D9486B", "#7A4FD6"];
    const pecas = Array.from({ length: 160 }, () => ({
      x: innerWidth / 2 + (Math.random() - 0.5) * 200, y: innerHeight * 0.35,
      vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 14 - 4, r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3, w: 6 + Math.random() * 6, h: 10 + Math.random() * 8, c: cores[Math.floor(Math.random() * cores.length)],
    }));
    const ini = performance.now();
    const passo = (t) => {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      pecas.forEach((p) => {
        p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      });
      if (t - ini < 3500) requestAnimationFrame(passo); else ctx.clearRect(0, 0, innerWidth, innerHeight);
    };
    requestAnimationFrame(passo);
  }

  // ---------- Ranking e desempenho ----------
  let abaAtual = "classico";
  function montarRanking() {
    $$(".aba").forEach((a) => { const on = a.dataset.aba === abaAtual; a.classList.toggle("ativa", on); a.setAttribute("aria-selected", on); });
    const box = $("#conteudoRanking");
    if (abaAtual === "stats") {
      const s = dados.stats;
      const pct = s.respondidas ? Math.round((s.acertos / s.respondidas) * 100) : 0;
      box.innerHTML = `
        <div class="stat-resumo">
          <div><strong>${s.jogos}</strong><small>partidas</small></div>
          <div><strong>${s.respondidas}</strong><small>respondidas</small></div>
          <div><strong>${pct}%</strong><small>de acertos</small></div>
        </div>
        ${CATEGORIAS.map((c) => {
          const st = s.porCat[c.id] || { c: 0, t: 0 };
          const p = st.t ? Math.round((st.c / st.t) * 100) : 0;
          return `<div class="stat-linha" style="--c:${c.cor}"><span>${c.icone} ${c.nome}</span>
            <div class="stat-barra" role="img" aria-label="${p}% de acertos"><div style="width:${p}%"></div></div><span>${st.t ? p + "%" : "–"}</span></div>`;
        }).join("")}`;
      return;
    }
    const lista = dados.ranking[abaAtual];
    if (!lista.length) { box.innerHTML = `<p class="vazio">Ninguém jogou este modo ainda.<br>Que tal ser o primeiro?</p>`; return; }
    const medalhas = ["🥇", "🥈", "🥉"];
    box.innerHTML = `<ol class="tabela-rank">${lista.map((r, i) => `
      <li><span class="pos">${medalhas[i] || i + 1}</span>
        <span class="quem"><b>${esc(r.nome)}</b><small>${esc(r.cat)} · ${r.acertos}/${r.total} acertos · ${new Date(r.data).toLocaleDateString("pt-BR")}</small></span>
        <span class="pts">${fmt(r.pts)}</span></li>`).join("")}</ol>`;
  }
  $("#btnRanking").addEventListener("click", () => {
    if (estado.emJogo) return toast("Termine a partida para ver o ranking.");
    montarRanking(); $("#dialogRanking").showModal();
  });
  $("#fecharRanking").addEventListener("click", () => $("#dialogRanking").close());
  $("#dialogRanking").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  $(".abas").addEventListener("click", (e) => { const a = e.target.closest(".aba"); if (a) { abaAtual = a.dataset.aba; montarRanking(); } });
  $("#btnZerar").addEventListener("click", () => {
    if (!confirm("Apagar todo o ranking e as estatísticas deste aparelho?")) return;
    const { nome, som } = dados; dados = Object.assign(padrao(), { nome, som }); salvar();
    montarRanking(); montarInicio(); toast("Tudo zerado.");
  });

  // ---------- Som liga/desliga ----------
  function atualizarBotaoSom() {
    const b = $("#btnSom");
    b.textContent = dados.som ? "🔊" : "🔇";
    b.setAttribute("aria-label", dados.som ? "Desligar som" : "Ligar som");
  }
  $("#btnSom").addEventListener("click", () => { dados.som = !dados.som; salvar(); atualizarBotaoSom(); SONS.clique(); });

  // ---------- Teclado ----------
  document.addEventListener("keydown", (e) => {
    if (!$("#tela-jogo").classList.contains("ativa") || e.target.tagName === "INPUT" || $("#dialogRanking").open) return;
    const mapa = { 1: 0, 2: 1, 3: 2, 4: 3, a: 0, b: 1, c: 2, d: 3 };
    const k = e.key.toLowerCase();
    if (k in mapa && !estado.respondeu) {
      const alt = $(`.alt[data-i="${mapa[k]}"]`);
      if (alt && !alt.disabled) { e.preventDefault(); responder(mapa[k]); }
    } else if (k === "enter" && estado.respondeu && e.target.id !== "btnProxima") {
      e.preventDefault(); proxima();
    }
  });

  // Pausa justa: se a pessoa trocar de aba no meio de uma pergunta, o tempo não corre.
  let pausadoEm = null;
  document.addEventListener("visibilitychange", () => {
    if (!estado.emJogo) return;
    if (document.hidden) { pausadoEm = performance.now(); pararRelogio(); }
    else if (pausadoEm) {
      const d = performance.now() - pausadoEm; pausadoEm = null;
      estado.prazo += d; estado.prazoTotal += d; estado.inicioPergunta += d;
      if (estado.modo === "relampago" || !estado.respondeu) iniciarRelogio();
    }
  });

  // ---------- App instalável / offline ----------
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }

  // ---------- Início ----------
  atualizarBotaoSom();
  montarInicio();
})();
