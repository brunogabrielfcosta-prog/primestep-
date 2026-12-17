// Relatório de antes e depois: fotos por área do tênis, o que foi feito e o resultado.
// Os dados ficam na tabela `relatorios` (um por pedido) e as fotos no bucket privado `relatorios`.
import React, { useEffect, useMemo, useRef, useState } from "react";
import imgTopo from "./assets/orcamento/topo.jpg";
import imgRodape from "./assets/orcamento/rodape.jpg";
import { salvarPostsAutomaticos } from "./PostAntesDepois.jsx";

const P = {
  geral: ["Higienização completa", "Desodorização", "Impermeabilização", "Secagem controlada"],
  cab: ["Escovação a seco", "Limpeza com espuma", "Remoção de manchas", "Escovação de camurça", "Hidratação do couro", "Retoque de cor", "Impermeabilização"],
  mid: ["Limpeza profunda", "Remoção de manchas", "Clareamento", "Repintura", "Selagem"],
  sola: ["Escovação pesada", "Limpeza dos sulcos", "Clareamento", "Remoção de manchas"],
  int: ["Higienização interna", "Sanitização antibacteriana", "Desodorização", "Secagem controlada"],
  palm: ["Lavagem", "Sanitização", "Desodorização", "Secagem controlada"],
  cad: ["Lavagem", "Clareamento", "Substituição"],
};
const AREAS_BASE = [["Visão geral do par", "geral"], ["Lateral externa", "cab"], ["Lateral interna", "cab"], ["Bico", "cab"], ["Calcanhar", "cab"], ["Entressola", "mid"], ["Solado", "sola"], ["Interior e forro", "int"], ["Palmilha", "palm"], ["Cadarços", "cad"]];
const DIAG = ["Sujeira superficial", "Sujeira profunda", "Manchas", "Amarelamento da sola", "Amarelamento da entressola", "Mau odor", "Desbotamento", "Arranhões", "Desgaste / descascado", "Cola soltando", "Rasgo ou furo"];
const ESTADOS = ["Bom", "Regular", "Crítico"];
const RES = [["Removido", "Removido por completo"], ["Atenuado", "Atenuado"], ["Limite", "Limite do material"], ["Ok", "Manutenção"]];
const LIM = [
  ["Manchas antigas", "Manchas antigas ou penetradas na fibra podem ser atenuadas, mas não totalmente removidas sem comprometer o material."],
  ["Desgaste", "Desgaste, descascado e arranhões são danos físicos ao material: a limpeza remove a sujeira, mas não repõe material perdido."],
  ["Sola amarelada", "O amarelamento de sola e entressola é uma reação da borracha ao tempo e à luz; o clareamento atenua, mas pode não devolver a cor original."],
  ["Camurça", "Camurça e nobuck podem apresentar leve variação de tom e textura após a higienização, por causa da natureza do material."],
  ["Tinta e graxa", "Tinta, caneta e graxa que penetraram na fibra podem não sair por completo."],
];
const MATERIAIS = ["Couro", "Couro e camurça", "Camurça", "Nobuck", "Tecido / knit", "Lona", "Sintético", "Misto"];
const CUIDADOS = "Guarde o par em local arejado, longe do sol direto.\nNão use máquina de lavar nem secadora.\nTire a poeira com uma escova macia entre um uso e outro.\nSe molhar, seque à sombra com papel dentro do tênis.";
const MSG = "Obrigado por confiar seu par à PrimeStep. Qualquer dúvida sobre este relatório, é só chamar a gente no WhatsApp ou no Instagram @primestepsneakers.";
const BUCKET = "relatorios";

const rid = () => Math.random().toString(36).slice(2, 10);
const novaArea = (nome, k) => ({ id: rid(), nome, opts: [...(P[k] || P.cab)], procs: [], res: "", nota: "", antes: null, depois: null });
const novoPar = (modelo) => ({ id: rid(), modelo: modelo || "", cor: "", tamanho: "", material: "", estado: "", diag: [], diagOpts: [...DIAG], diagObs: "", areas: AREAS_BASE.map(([n, k]) => novaArea(n, k)) });
const temConteudo = (a) => a.antes || a.depois || (a.procs && a.procs.length) || (a.nota || "").trim() || a.res;

function modelosDoTexto(tenis, n) {
  const partes = String(tenis || "").split(/\s*(?:,|\+|\/|;| e )\s*/).map((s) => s.trim()).filter(Boolean);
  return Array.from({ length: n }, (_, i) => (partes.length === n ? partes[i] : i === 0 ? tenis || "" : ""));
}

// Lista de pedidos que já têm relatório (para marcar nos cartões).
export async function carregarRelatorios(supabase) {
  const { data, error } = await supabase.from("relatorios").select("pedido_id, enviado_em, atualizado_em");
  if (error) return {};
  return Object.fromEntries((data || []).map((r) => [r.pedido_id, { enviado: r.enviado_em, atualizado: r.atualizado_em }]));
}

// Converte a foto do celular em JPEG 4:3 (sem cortar nada) para ficar padronizada no PDF.
function prepararFoto(file) {
  return new Promise((ok, no) => {
    const u = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      const W = 1400, H = 1050, c = document.createElement("canvas");
      c.width = W; c.height = H;
      const x = c.getContext("2d");
      x.fillStyle = "#e6e6e2"; x.fillRect(0, 0, W, H);
      const k = Math.min(W / im.naturalWidth, H / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
      x.imageSmoothingQuality = "high";
      x.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
      URL.revokeObjectURL(u);
      c.toBlob((b) => (b ? ok(b) : no(new Error("foto"))), "image/jpeg", 0.86);
    };
    im.onerror = () => { URL.revokeObjectURL(u); no(new Error("foto")); };
    im.src = u;
  });
}
const blobParaDataURL = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });

// ---------------------------------------------------------------- PDF com a arte da PrimeStep
// Cada página é desenhada como imagem (mesma arte do orçamento) e vira uma página A4 do PDF.
function carregarImg(src) { return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; }); }
async function carregarFontes() {
  if (!document.getElementById("fonte-montserrat")) {
    const l = document.createElement("link"); l.id = "fonte-montserrat"; l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700;800;900&display=swap";
    document.head.appendChild(l);
  }
  try { await Promise.race([Promise.all(["900 40px Montserrat", "800 40px Montserrat", "700 30px Montserrat", "600 24px Montserrat", "500 22px Montserrat"].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 4000))]); } catch (e) { /* fonte do sistema */ }
}

async function montarPDF(D, base, jsPDF, imgs) {
  const [topo, rodape] = await Promise.all([carregarImg(imgTopo), carregarImg(imgRodape), carregarFontes()]);
  const fotos = {};
  await Promise.all(Object.entries(imgs).filter(([, u]) => u).map(async ([p, u]) => { try { fotos[p] = await carregarImg(u); } catch (e) { /* foto inválida */ } }));

  const PW = 1063, PH = 1503, X0 = 38, X1 = 1025, BW = X1 - X0, ESC = 1.5, TOPO = 175, LIM = PH - 78;
  const PRETO = "#0B0A09", BEGE = "#EED9BE", CINZA = "#BDB5AA", BRANCO = "#FFFFFF", ESCURO = "#3F3A35";
  const MS = (peso, px) => `${peso} ${px}px Montserrat, "Arial Black", Arial, sans-serif`;
  const pares = D.pares || [];
  const multi = pares.length > 1;
  const areasDe = (par) => (par.areas || []).filter(temConteudo);
  const nomeTenis = (par, i) => (String(par.modelo || "").trim() || `Tênis ${i + 1}`);
  const fmt = (d) => { const m = String(d || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
  const paginas = [], links = [], destinos = {};
  let c, y, semRodapeTexto = new Set();

  const T = (s, x, yy, { f = MS(600, 24), cor = PRETO, al = "left", esp = 0 } = {}) => {
    s = String(s ?? ""); c.font = f; c.fillStyle = cor; c.textBaseline = "alphabetic";
    if (!esp) { c.textAlign = al; c.fillText(s, x, yy); return c.measureText(s).width; }
    c.textAlign = "left"; let w = 0; for (const ch of s) w += c.measureText(ch).width + esp; w -= esp;
    let xx = al === "right" ? x - w : al === "center" ? x - w / 2 : x;
    for (const ch of s) { c.fillText(ch, xx, yy); xx += c.measureText(ch).width + esp; }
    return w;
  };
  const larg = (s, f) => { c.font = f; return c.measureText(String(s ?? "")).width; };
  const caber = (s, w, peso, px, min) => { let p = px; while (p > min && larg(s, MS(peso, p)) > w) p -= 2; return MS(peso, p); };
  const quebra = (s, w, f) => { c.font = f; const out = []; String(s || "").split("\n").forEach((par) => { let l = ""; par.split(/\s+/).filter(Boolean).forEach((p) => { const t = l ? l + " " + p : p; if (c.measureText(t).width > w && l) { out.push(l); l = p; } else l = t; }); if (l) out.push(l); }); return out; };
  const forma = (x, yy, w, h, r) => { c.beginPath(); if (c.roundRect) c.roundRect(x, yy, w, h, r); else c.rect(x, yy, w, h); };
  const rr = (x, yy, w, h, r, fill, stroke, lw = 3) => { forma(x, yy, w, h, r); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); } };
  const fita = (txt, x, yy, { f = MS(800, 26), cor = BEGE, tc = PRETO } = {}) => {
    const w = larg(txt, f) + 52, h = 46;
    c.fillStyle = cor; c.beginPath(); c.moveTo(x, yy + 4); c.lineTo(x + w, yy); c.lineTo(x + w - 9, yy + h / 2); c.lineTo(x + w, yy + h); c.lineTo(x, yy + h - 2); c.lineTo(x + 9, yy + h / 2); c.closePath(); c.fill();
    T(txt, x + 26, yy + h / 2 + 9, { f, cor: tc }); return w;
  };
  const pilula = (txt, x, yy, { f = MS(700, 20), fundo = PRETO, tc = BRANCO, borda = null } = {}) => {
    const w = larg(txt, f) + 32; rr(x, yy, w, 40, 20, fundo, borda, 2); T(txt, x + 16, yy + 27, { f, cor: tc }); return w;
  };
  const pilulas = (lista, x0, maxX, opts) => { let x = x0; lista.forEach((t) => { const w = larg(t, (opts && opts.f) || MS(700, 20)) + 32; if (x + w > maxX && x > x0) { x = x0; y += 50; } pilula(t, x, y, opts); x += w + 10; }); y += 50; };
  const alturaPilulas = (lista, w0, f = MS(700, 20)) => { let x = 0, linhas = 1; lista.forEach((t) => { const w = larg(t, f) + 32; if (x + w > w0 && x > 0) { x = 0; linhas++; } x += w + 10; }); return lista.length ? linhas * 50 : 0; };
  const foto = (path, x, yy, w, h, r = 18) => {
    c.save(); forma(x, yy, w, h, r); c.clip();
    c.fillStyle = "#E3DCD2"; c.fillRect(x, yy, w, h);
    const im = path && fotos[path];
    if (im) {
      // preenche a caixa sem distorcer (corta um pouco das bordas se precisar)
      const iw = im.naturalWidth, ih = im.naturalHeight, k = Math.max(w / iw, h / ih);
      const sw = w / k, sh = h / k; c.drawImage(im, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, yy, w, h);
    }
    else T("Sem foto", x + w / 2, yy + h / 2 + 8, { f: MS(600, 22), cor: "#8A8375", al: "center" });
    c.restore();
  };

  function novaPagina(capa) {
    const cv = document.createElement("canvas"); cv.width = PW * ESC; cv.height = PH * ESC;
    c = cv.getContext("2d"); c.scale(ESC, ESC);
    const g = c.createLinearGradient(0, 0, PW, 0); g.addColorStop(0, "#FCE7D2"); g.addColorStop(0.55, "#FDEBD9"); g.addColorStop(1, "#F8DBBE");
    c.fillStyle = g; c.fillRect(0, 0, PW, PH);
    paginas.push(cv);
    if (capa) { c.drawImage(topo, 0, 0); y = TOPO + 40; return; }
    // Páginas internas: faixa preta mais baixa com a marca no meio
    c.fillStyle = PRETO; c.fillRect(0, 0, PW, 110);
    c.drawImage(topo, (PW - 668) / 2, 0, 668, 110);
    if (multi) {
      const t = "‹ VOLTAR", w = larg(t, MS(800, 19)) + 32;
      rr(PW - X0 - w, 33, w, 44, 22, BEGE); T(t, PW - X0 - w + 16, 62, { f: MS(800, 19) });
      links.push({ page: paginas.length, x: PW - X0 - w - 10, y: 20, w: w + 20, h: 70, dest: "capa" });
    }
    y = 110 + 40;
  }
  const cabe = (h) => y + h <= LIM;
  const ensure = (h) => { if (!cabe(h)) novaPagina(false); };

  // ---------- Capa
  novaPagina(true);
  y = TOPO + 70;
  T("RELATÓRIO DE SERVIÇO", PW / 2, y, { f: caber("RELATÓRIO DE SERVIÇO", BW - 20, 900, 62, 40), al: "center" });
  y += 46;
  const sw = T("ANTES E DEPOIS", PW / 2, y, { f: MS(600, 32), al: "center", esp: 5 });
  c.fillStyle = PRETO; c.fillRect(X0 + 14, y - 11, (PW - sw) / 2 - X0 - 34, 2.5); c.fillRect(PW / 2 + sw / 2 + 20, y - 11, (PW - sw) / 2 - X0 - 34, 2.5);
  y += 30;
  // Cliente
  const ch = 82;
  rr(X0 + 12, y, BW - 24, ch, 16, BRANCO, PRETO, 3);
  c.save(); forma(X0 + 12, y, BW - 24, ch, 16); c.clip(); c.fillStyle = PRETO; c.fillRect(X0 + 12, y, 304, ch); c.restore();
  c.fillStyle = BRANCO; c.beginPath(); c.arc(X0 + 78, y + 30, 13, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.moveTo(X0 + 55, y + 64); c.quadraticCurveTo(X0 + 55, y + 45, X0 + 78, y + 45); c.quadraticCurveTo(X0 + 101, y + 45, X0 + 101, y + 64); c.closePath(); c.fill();
  T("Cliente:", X0 + 128, y + 53, { f: MS(700, 34), cor: BRANCO });
  T(base.cliente, X0 + 316 + (BW - 24 - 304) / 2 - 2, y + 57, { f: caber(base.cliente, BW - 24 - 304 - 40, 700, 48, 28), al: "center" });
  y += ch + 30;
  // Texto de abertura
  const nome1 = String(base.cliente || "").split(" ")[0];
  quebra(`${nome1 ? nome1 + ", aqui" : "Aqui"} está tudo o que foi feito ${multi ? "nos seus tênis" : "no seu tênis"}, área por área: como chegou, como ficou e o que o material permite.`, BW - 40, MS(500, 25))
    .forEach((l) => { T(l, PW / 2, y + 26, { f: MS(500, 25), cor: ESCURO, al: "center" }); y += 36; });
  y += 18;
  // Ficha do pedido
  const F = [["Pedido", base.codigo], ["Entrada", fmt(D.entrada)], ["Entrega", fmt(D.entrega)], ["Responsável", D.tecnico]].filter((f) => String(f[1] || "").trim());
  const temServ = String(D.servico || "").trim();
  if (F.length || temServ) {
    const fh = (F.length ? 112 : 0) + (temServ ? 92 : 0);
    rr(X0, y, BW, fh, 22, BRANCO, PRETO, 2.5);
    const cw = BW / Math.max(1, F.length);
    F.forEach(([a, b], i) => { const x = X0 + 30 + i * cw; T(a.toUpperCase(), x, y + 44, { f: MS(700, 18), cor: "#7A736B", esp: 1.5 }); T(b, x, y + 84, { f: caber(b, cw - 40, 800, 30, 20) }); });
    if (temServ) { const sy = y + (F.length ? 112 : 0); if (F.length) { c.fillStyle = "#E4DED5"; c.fillRect(X0 + 30, sy - 4, BW - 60, 2); } T("SERVIÇO CONTRATADO", X0 + 30, sy + 34, { f: MS(700, 18), cor: "#7A736B", esp: 1.5 }); T(temServ, X0 + 30, sy + 72, { f: caber(temServ, BW - 60, 800, 28, 18) }); }
    y += fh + 24;
  }
  // Números
  const todas = pares.flatMap(areasDe);
  const nFotos = todas.reduce((n, a) => n + (a.antes ? 1 : 0) + (a.depois ? 1 : 0), 0);
  const K = [[multi ? pares.length : todas.length, multi ? "tênis" : "áreas"], [nFotos, "fotos"], [todas.filter((a) => a.res === "Removido").length, "resolvidos"], [todas.filter((a) => a.res === "Atenuado").length, "atenuados"]];
  rr(X0, y, BW, 150, 26, PRETO);
  const kw = BW / 4;
  K.forEach(([n, l], i) => {
    const cx = X0 + kw * i + kw / 2;
    T(String(n), cx, y + 86, { f: MS(900, 66), cor: BEGE, al: "center" });
    T(l.toUpperCase(), cx, y + 122, { f: MS(700, 19), cor: BRANCO, al: "center", esp: 1.5 });
    if (i) { c.fillStyle = "#3A3733"; c.fillRect(X0 + kw * i, y + 30, 2, 90); }
  });
  y += 150 + 34;

  // Índice dos tênis
  if (multi) {
    ensure(110);
    fita("SEUS TÊNIS", X0, y); y += 62;
    T("Toque em um tênis para ver o antes e depois completo dele.", X0, y + 8, { f: MS(500, 23), cor: ESCURO }); y += 34;
    const COLS = 3, gap = 18, cw = (BW - gap * (COLS - 1)) / COLS, fw = cw - 20, fh = fw * 0.75, cardH = 10 + fh + 128;
    pares.forEach((par, pi) => {
      const col = pi % COLS;
      if (col === 0) ensure(cardH + 18);
      const x = X0 + col * (cw + gap);
      const ar = areasDe(par);
      const capaFoto = (ar.find((a) => a.depois) || {}).depois || (ar.find((a) => a.antes) || {}).antes;
      const nf = ar.reduce((n, a) => n + (a.antes ? 1 : 0) + (a.depois ? 1 : 0), 0);
      rr(x, y, cw, cardH, 22, PRETO);
      foto(capaFoto, x + 10, y + 10, fw, fh, 14);
      pilula(`${pi + 1}`, x + 20, y + 20, { f: MS(800, 18), fundo: BEGE, tc: PRETO });
      const nome = nomeTenis(par, pi);
      T(nome, x + 20, y + 10 + fh + 44, { f: caber(nome, cw - 40, 800, 27, 17), cor: BRANCO });
      T(`${ar.length} área${ar.length === 1 ? "" : "s"}  ·  ${nf} foto${nf === 1 ? "" : "s"}`, x + 20, y + 10 + fh + 78, { f: MS(500, 19), cor: CINZA });
      T("VER ANTES E DEPOIS ›", x + 20, y + 10 + fh + 110, { f: MS(800, 18), cor: BEGE });
      links.push({ page: paginas.length, x, y, w: cw, h: cardH, dest: "t" + pi });
      if (col === COLS - 1 || pi === pares.length - 1) y += cardH + 18;
    });
  }

  // ---------- Cada tênis
  const RESL = { Removido: ["REMOVIDO POR COMPLETO", PRETO, BRANCO, null], Atenuado: ["ATENUADO", BEGE, PRETO, null], Limite: ["LIMITE DO MATERIAL", BRANCO, PRETO, PRETO], Ok: ["MANUTENÇÃO", BEGE, PRETO, null] };
  pares.forEach((par, pi) => {
    if (multi) { novaPagina(false); destinos["t" + pi] = paginas.length; }
    else ensure(260);
    const ar = areasDe(par);
    fita(multi ? `TÊNIS ${pi + 1} DE ${pares.length}` : "SEU TÊNIS", X0, y); y += 66;
    const nl = quebra(nomeTenis(par, pi), BW, MS(900, 54)).slice(0, 2);
    nl.forEach((l) => { T(l, X0, y + 46, { f: MS(900, 54) }); y += 60; });
    const det = [par.cor, par.tamanho && "Tam. " + par.tamanho, par.material].map((s) => String(s || "").trim()).filter(Boolean).join("   ·   ");
    if (det) { T(det, X0, y + 22, { f: MS(600, 25), cor: ESCURO }); y += 40; }
    y += 8;
    const nf = ar.reduce((n, a) => n + (a.antes ? 1 : 0) + (a.depois ? 1 : 0), 0);
    const nr = ar.filter((a) => a.res === "Removido").length, na = ar.filter((a) => a.res === "Atenuado").length;
    const st = [`${ar.length} área${ar.length === 1 ? "" : "s"}`, `${nf} foto${nf === 1 ? "" : "s"}`];
    if (nr) st.push(`${nr} resolvido${nr === 1 ? "" : "s"}`); if (na) st.push(`${na} atenuado${na === 1 ? "" : "s"}`);
    pilulas(st, X0, X1);
    y += 10;

    // Como chegou
    const diag = par.diag || [], obs = String(par.diagObs || "").trim();
    if (par.estado || diag.length || obs) {
      const ol = obs ? quebra(obs, BW - 60, MS(500, 23)) : [];
      const dh = 92 + (par.estado ? 56 : 0) + alturaPilulas(diag, BW - 60) + ol.length * 32 + 20;
      ensure(dh + 20);
      rr(X0, y, BW, dh, 22, BRANCO, PRETO, 2.5);
      const y0 = y; y += 24;
      fita("COMO CHEGOU", X0 + 24, y); y += 68;
      if (par.estado) { const w = T("Estado geral na entrada:", X0 + 30, y + 26, { f: MS(600, 23) }); pilula(String(par.estado).toUpperCase(), X0 + 30 + w + 14, y, { f: MS(800, 19) }); y += 56; }
      if (diag.length) pilulas(diag, X0 + 30, X1 - 30, { f: MS(700, 20), fundo: BRANCO, tc: PRETO, borda: PRETO });
      ol.forEach((l) => { T(l, X0 + 30, y + 22, { f: MS(500, 23), cor: ESCURO }); y += 32; });
      y = y0 + dh + 30;
    }

    // Áreas
    ar.forEach((a) => {
      const procs = a.procs || [];
      const nota = String(a.nota || "").trim();
      const nlin = nota ? quebra(nota, BW, MS(500, 22)) : [];
      const gw = (BW - 20) / 2, gh = gw * 0.7;
      const temFoto = a.antes || a.depois;
      const h = 62 + (temFoto ? gh + 22 : 0) + (procs.length ? 34 + alturaPilulas(procs, BW, MS(700, 19)) : 0) + (nlin.length ? 34 + nlin.length * 30 + 6 : 0) + 30;
      ensure(h);
      const nomeW = a.res ? BW - larg(RESL[a.res][0], MS(800, 18)) - 60 : BW;
      T(a.nome, X0, y + 38, { f: caber(a.nome, nomeW, 800, 36, 22) });
      if (a.res) { const [t, fu, tc, bo] = RESL[a.res]; const w = larg(t, MS(800, 18)) + 32; pilula(t, X1 - w, y + 8, { f: MS(800, 18), fundo: fu, tc, borda: bo }); }
      y += 62;
      if (temFoto) {
        [["ANTES", a.antes], ["DEPOIS", a.depois]].forEach(([t, p], j) => {
          const x = X0 + j * (gw + 20);
          foto(p, x, y, gw, gh);
          pilula(t, x + 14, y + 14, { f: MS(800, 18), fundo: j ? PRETO : BRANCO, tc: j ? BRANCO : PRETO });
        });
        y += gh + 22;
      }
      if (procs.length) { T("O QUE FOI FEITO", X0, y + 20, { f: MS(700, 18), cor: "#7A736B", esp: 1.5 }); y += 34; pilulas(procs, X0, X1, { f: MS(700, 19), fundo: BEGE, tc: PRETO }); }
      if (nlin.length) { T("OBSERVAÇÃO", X0, y + 20, { f: MS(700, 18), cor: "#7A736B", esp: 1.5 }); y += 34; nlin.forEach((l) => { T(l, X0, y + 22, { f: MS(500, 22), cor: ESCURO }); y += 30; }); y += 6; }
      c.fillStyle = "rgba(11,10,9,.18)"; c.fillRect(X0, y + 8, BW, 2);
      y += 30;
    });
  });

  // ---------- Fechamento
  const lim = String(D.limites || "").trim(), cuid = String(D.cuidados || "").split("\n").map((s) => s.trim()).filter(Boolean), msg = String(D.msg || "").trim();
  if (multi && (lim || cuid.length || msg)) { novaPagina(false); destinos.fim = paginas.length; }
  if (lim) {
    const ll = quebra(lim, BW - 60, MS(500, 23));
    const bh = 96 + ll.length * 33 + 20; ensure(bh + 20);
    rr(X0, y, BW, bh, 22, BRANCO, PRETO, 2.5);
    fita("O QUE O MATERIAL PERMITE", X0 + 24, y + 24);
    ll.forEach((l, k) => T(l, X0 + 30, y + 120 + k * 33, { f: MS(500, 23), cor: ESCURO }));
    y += bh + 30;
  }
  if (cuid.length) {
    const it = cuid.map((s) => quebra(s, BW - 70, MS(600, 23)));
    ensure(70 + Math.min(it.reduce((n, l) => n + l.length * 32 + 14, 0), 300));
    fita("CUIDADOS PARA MANTER O RESULTADO", X0, y); y += 70;
    it.forEach((ls) => {
      ensure(ls.length * 32 + 14);
      c.fillStyle = PRETO; c.beginPath(); c.arc(X0 + 16, y + 14, 16, 0, Math.PI * 2); c.fill();
      c.strokeStyle = BEGE; c.lineWidth = 3.5; c.beginPath(); c.moveTo(X0 + 8, y + 14); c.lineTo(X0 + 14, y + 20); c.lineTo(X0 + 25, y + 8); c.stroke();
      ls.forEach((l, k) => T(l, X0 + 48, y + 22 + k * 32, { f: MS(600, 23) }));
      y += ls.length * 32 + 14;
    });
    y += 20;
  }
  if (msg) {
    const ml = quebra(msg, BW - 72, MS(700, 28));
    const bh = ml.length * 40 + 64 + (String(D.tecnico || "").trim() ? 40 : 0); ensure(bh + 20);
    rr(X0, y, BW, bh, 26, PRETO);
    ml.forEach((l, k) => T(l, X0 + 36, y + 56 + k * 40, { f: MS(700, 28), cor: BRANCO }));
    if (String(D.tecnico || "").trim()) T("Serviço executado por " + D.tecnico.trim(), X0 + 36, y + bh - 30, { f: MS(500, 21), cor: CINZA });
    y += bh + 20;
  }
  // Rodapé da arte no fim
  if (y + rodape.height > PH) novaPagina(false);
  c.drawImage(rodape, 0, PH - rodape.height);
  semRodapeTexto.add(paginas.length);

  // Números de página
  const n = paginas.length;
  paginas.forEach((cv, i) => {
    if (semRodapeTexto.has(i + 1)) return;
    c = cv.getContext("2d");
    T("PrimeStep  ·  Premium Sneaker Care  ·  @primestepsneakers", X0, PH - 32, { f: MS(500, 18), cor: "#7A736B" });
    T(`Página ${i + 1} de ${n}`, X1, PH - 32, { f: MS(600, 18), cor: "#7A736B", al: "right" });
  });

  // PDF: uma página A4 por imagem, com os links do índice
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const k = 210 / PW;
  paginas.forEach((cv, i) => { if (i) doc.addPage(); doc.addImage(cv.toDataURL("image/jpeg", 0.86), "JPEG", 0, 0, 210, 297, undefined, "FAST"); });
  destinos.capa = 1;
  links.forEach((l) => { if (destinos[l.dest]) { doc.setPage(l.page); doc.link(l.x * k, l.y * k, l.w * k, l.h * k, { pageNumber: destinos[l.dest] }); } });
  return doc;
}

// ---------------------------------------------------------------- Tela
const S = {
  overlay: { position: "fixed", inset: 0, background: "rgba(23,20,15,.55)", zIndex: 1000, overflowY: "auto", WebkitOverflowScrolling: "touch" },
  wrap: { maxWidth: 780, margin: "0 auto", minHeight: "100%", background: "var(--paper)", fontFamily: "Inter, sans-serif", color: "var(--ink)", paddingBottom: 120 },
  head: { position: "sticky", top: 0, zIndex: 2, background: "var(--ink)", color: "var(--paper)", padding: "12px 16px", display: "flex", alignItems: "center", gap: 10 },
  card: { background: "#FFFDF8", border: "1px solid var(--paper-line)", borderRadius: 10, padding: 14, margin: "12px 12px 0" },
  h2: { fontFamily: "Manrope, Inter, sans-serif", fontSize: 17, fontWeight: 800, margin: "0 0 4px" },
  d: { fontSize: 12.5, color: "var(--muted)", margin: "0 0 12px" },
  lbl: { fontSize: 11, fontWeight: 600, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--muted)", display: "block", marginBottom: 4 },
  inp: { width: "100%", boxSizing: "border-box", fontFamily: "Inter, sans-serif", fontSize: 16, padding: "10px 11px", borderRadius: 6, border: "1px solid var(--paper-line)", background: "#fff", color: "var(--ink)" },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 },
  chips: { display: "flex", flexWrap: "wrap", gap: 6 },
  btn: (on) => ({ border: `1px solid ${on ? "var(--ink)" : "var(--paper-line)"}`, background: on ? "var(--ink)" : "#fff", color: on ? "var(--paper)" : "var(--ink)", borderRadius: 99, padding: "8px 13px", minHeight: 38, fontSize: 13.5, cursor: "pointer", fontFamily: "Inter, sans-serif" }),
  acao: (prim) => ({ border: prim ? "none" : "1px solid var(--paper-line)", background: prim ? "var(--ink)" : "#fff", color: prim ? "var(--paper)" : "var(--ink)", borderRadius: 8, padding: "0 16px", minHeight: 46, fontSize: 14.5, fontWeight: 700, cursor: "pointer", fontFamily: "Inter, sans-serif", textDecoration: "none", display: "inline-flex", alignItems: "center" }),
  sub: { fontSize: 12, fontWeight: 600, color: "var(--muted)", margin: "12px 0 6px" },
};

function Chip({ on, onClick, children }) {
  return <button type="button" aria-pressed={on} onClick={onClick} style={S.btn(on)}>{children}</button>;
}
function Campo({ label, children, wide }) {
  return <label style={wide ? { gridColumn: "1 / -1" } : undefined}><span style={S.lbl}>{label}</span>{children}</label>;
}
function Adicionar({ placeholder, onAdd }) {
  const [v, setV] = useState("");
  const go = () => { if (v.trim()) { onAdd(v.trim()); setV(""); } };
  return (
    <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
      <input value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); go(); } }} placeholder={placeholder} style={{ ...S.inp, flex: 1, padding: "8px 10px" }} />
      <button type="button" onClick={go} style={{ ...S.acao(false), minHeight: 42, fontSize: 13 }}>Adicionar</button>
    </div>
  );
}

function Slot({ tipo, path, url, enviando, onFile, onLimpar }) {
  const dep = tipo === "depois";
  return (
    <label style={{ position: "relative", aspectRatio: "4 / 3", background: "#ECEAE4", borderRadius: 8, overflow: "hidden", display: "grid", placeItems: "center", cursor: "pointer", border: "1px dashed var(--paper-line)" }}>
      <span style={{ position: "absolute", top: 7, left: 7, zIndex: 1, fontSize: 10.5, fontWeight: 700, letterSpacing: ".06em", padding: "3px 7px", borderRadius: 3, background: dep ? "var(--ink)" : "#fff", color: dep ? "var(--paper)" : "var(--ink)" }}>{dep ? "DEPOIS" : "ANTES"}</span>
      {url ? <img alt="" src={url} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain" }} /> : (
        <span style={{ fontSize: 13, color: "var(--muted)", textAlign: "center", padding: 8 }}>{enviando ? "Enviando…" : path ? "Carregando…" : <>Toque para<br />adicionar foto</>}</span>
      )}
      <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} style={{ position: "absolute", width: 1, height: 1, opacity: 0 }} />
      {path && (
        <button type="button" aria-label="Remover foto" onClick={(e) => { e.preventDefault(); onLimpar(); }} style={{ position: "absolute", top: 4, right: 4, zIndex: 2, width: 34, height: 34, borderRadius: 99, border: "none", background: "#fff", fontSize: 18, cursor: "pointer" }}>×</button>
      )}
    </label>
  );
}

export function RelatorioModal({ supabase, pedido, nPares = 1, servicoSugerido = "", telefone = "", aviso = "", onClose, onAtualizado }) {
  const [D, setD] = useState(null);
  const [enviadoEm, setEnviadoEm] = useState(null);
  const [urls, setUrls] = useState({});
  const [enviando, setEnviando] = useState({});
  const [parIdx, setParIdx] = useState(0);
  const [status, setStatus] = useState("");
  const [erro, setErro] = useState("");
  const [pdf, setPdf] = useState(null);
  const [gerando, setGerando] = useState(false);
  const sujo = useRef(false);
  const relId = "rel-" + pedido.id;
  const base = { cliente: pedido.cliente, codigo: pedido.codigo };

  // Carrega o relatório salvo (ou cria um novo já preenchido com os dados do pedido).
  useEffect(() => {
    let vivo = true;
    (async () => {
      const { data, error } = await supabase.from("relatorios").select("dados, enviado_em").eq("pedido_id", pedido.id).maybeSingle();
      if (!vivo) return;
      if (error) { setErro("Não consegui abrir o relatório. Confira a internet e tente de novo."); return; }
      let dados = data?.dados;
      if (!dados || !dados.pares) {
        const n = Math.max(1, nPares || 1);
        dados = { servico: servicoSugerido || "", tecnico: "", entrada: pedido.dataEntrada || "", entrega: pedido.dataEntrega || pedido.prazo || "", limites: "", cuidados: CUIDADOS, msg: MSG, pares: modelosDoTexto(pedido.tenis, n).map(novoPar) };
      }
      setD(dados); setEnviadoEm(data?.enviado_em || null);
      const paths = dados.pares.flatMap((p) => p.areas.flatMap((a) => [a.antes, a.depois])).filter(Boolean);
      if (paths.length) {
        const { data: s } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 60 * 60 * 6);
        if (vivo && s) setUrls((u) => ({ ...Object.fromEntries(s.filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl])), ...u }));
      }
    })();
    return () => { vivo = false; };
  }, [pedido.id]);

  // Salva sozinho um segundo depois de cada mudança.
  useEffect(() => {
    if (!D || !sujo.current) return;
    setStatus("Salvando…");
    const t = setTimeout(async () => {
      const { error } = await supabase.from("relatorios").upsert({ id: relId, pedido_id: pedido.id, dados: D, atualizado_em: new Date().toISOString() }, { onConflict: "pedido_id" });
      if (error) setStatus("Não salvou. Confira a internet.");
      else { sujo.current = false; setStatus("Salvo"); onAtualizado && onAtualizado(); }
    }, 1000);
    return () => clearTimeout(t);
  }, [D]);

  const upd = (fn) => { sujo.current = true; setPdf(null); setD((d) => { const c = JSON.parse(JSON.stringify(d)); fn(c); return c; }); };
  const par = D?.pares[parIdx];
  const updPar = (fn) => upd((c) => fn(c.pares[parIdx]));
  const updArea = (id, fn) => updPar((p) => { const a = p.areas.find((x) => x.id === id); if (a) fn(a); });

  async function subirFoto(area, tipo, file) {
    const chave = area.id + tipo;
    setEnviando((e) => ({ ...e, [chave]: true }));
    try {
      const blob = await prepararFoto(file);
      const path = `${pedido.id}/${rid()}${rid()}.jpg`;
      const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
      if (error) throw error;
      setUrls((u) => ({ ...u, [path]: URL.createObjectURL(blob) }));
      const antigo = area[tipo];
      updArea(area.id, (a) => { a[tipo] = path; });
      if (antigo) supabase.storage.from(BUCKET).remove([antigo]);
    } catch (e) {
      alertar("Não consegui enviar essa foto. Tente de novo.");
    }
    setEnviando((e) => ({ ...e, [chave]: false }));
  }
  function limparFoto(area, tipo) {
    const antigo = area[tipo];
    updArea(area.id, (a) => { a[tipo] = null; });
    if (antigo) supabase.storage.from(BUCKET).remove([antigo]);
  }
  function alertar(t) { setErro(t); setTimeout(() => setErro(""), 5000); }

  const nomeArquivo = useMemo(() => {
    const s = ["PrimeStep", "Relatorio", pedido.codigo, pedido.cliente].filter(Boolean).join(" - ");
    return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ._-]/g, "").replace(/\s+/g, " ").trim().slice(0, 100) + ".pdf";
  }, [pedido.codigo, pedido.cliente]);

  async function gerar() {
    const paths = D.pares.flatMap((p) => p.areas.filter(temConteudo).flatMap((a) => [a.antes, a.depois])).filter(Boolean);
    if (!paths.length) { alertar("Adicione pelo menos uma foto antes de gerar o PDF."); return; }
    setGerando(true); setErro("");
    try {
      const [{ jsPDF }, imgs] = await Promise.all([
        import("jspdf"),
        Promise.all(paths.map(async (p) => {
          const { data, error } = await supabase.storage.from(BUCKET).download(p);
          return [p, error ? null : await blobParaDataURL(data)];
        })).then(Object.fromEntries),
      ]);
      const doc = await montarPDF(D, base, jsPDF, imgs);
      setPdf(new File([doc.output("blob")], nomeArquivo, { type: "application/pdf" }));
      // Aproveita as mesmas fotos para guardar a arte de post (aba Posts). Não vai para o cliente.
      salvarPostsAutomaticos(supabase, { id: pedido.id, cliente: pedido.cliente, codigo: pedido.codigo }, D);
    } catch (e) {
      alertar("Não consegui montar o PDF. Tente de novo.");
    }
    setGerando(false);
  }
  async function marcarEnviado() {
    const agora = new Date().toISOString();
    setEnviadoEm(agora);
    await supabase.from("relatorios").update({ enviado_em: agora }).eq("pedido_id", pedido.id);
    onAtualizado && onAtualizado();
  }
  const podeCompartilhar = pdf && typeof navigator !== "undefined" && navigator.canShare && navigator.canShare({ files: [pdf] });
  async function compartilhar() {
    try {
      await navigator.share({ files: [pdf], title: "Relatório PrimeStep" });
      marcarEnviado();
    } catch (e) { /* cancelou */ }
  }
  function baixar() {
    const u = URL.createObjectURL(pdf), a = document.createElement("a");
    a.href = u; a.download = pdf.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
    marcarEnviado();
  }
  const primeiroNome = String(pedido.cliente || "").split(" ")[0];
  const textoWhats = `Oi, ${primeiroNome}! Segue o relatório completo do seu tênis, com o antes e depois de cada detalhe e tudo o que foi feito. Qualquer dúvida é só chamar!`;

  const nFotosPar = (p) => p.areas.reduce((n, a) => n + (a.antes ? 1 : 0) + (a.depois ? 1 : 0), 0);

  return (
    <div style={S.overlay} role="dialog" aria-modal="true">
      <div style={S.wrap}>
        <div style={S.head}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11, opacity: 0.7, letterSpacing: ".06em", textTransform: "uppercase" }}>Antes e depois {pedido.codigo ? "· " + pedido.codigo : ""}</div>
            <div style={{ fontFamily: "Manrope, Inter, sans-serif", fontWeight: 800, fontSize: 17, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{pedido.cliente}</div>
          </div>
          <span style={{ fontSize: 12, opacity: 0.75 }}>{status}</span>
          <button type="button" onClick={onClose} style={{ background: "none", border: "1px solid rgba(255,255,255,.35)", color: "var(--paper)", borderRadius: 8, minHeight: 40, padding: "0 12px", cursor: "pointer", fontWeight: 600 }}>Fechar</button>
        </div>

        {aviso && <div style={{ ...S.card, background: "var(--ink)", color: "var(--paper)", border: "none" }}>{aviso}</div>}
        {enviadoEm && <div style={{ ...S.card, fontSize: 13, borderColor: "var(--green)", color: "var(--green)", fontWeight: 600 }}>Relatório já enviado em {new Date(enviadoEm).toLocaleDateString("pt-BR")}. Se mudar algo, gere e envie de novo.</div>}
        {!D && !erro && <div style={{ ...S.card, color: "var(--muted)" }}>Abrindo relatório…</div>}

        {D && (
          <>
            <div style={S.card}>
              <h2 style={S.h2}>Pedido</h2>
              <p style={S.d}>Já veio preenchido do sistema. Ajuste se precisar.</p>
              <div style={S.grid}>
                <Campo label="Serviço contratado" wide><input style={S.inp} value={D.servico} onChange={(e) => upd((c) => { c.servico = e.target.value; })} /></Campo>
                <Campo label="Entrada"><input type="date" style={S.inp} value={D.entrada || ""} onChange={(e) => upd((c) => { c.entrada = e.target.value; })} /></Campo>
                <Campo label="Entrega"><input type="date" style={S.inp} value={D.entrega || ""} onChange={(e) => upd((c) => { c.entrega = e.target.value; })} /></Campo>
                <Campo label="Responsável"><input style={S.inp} value={D.tecnico} placeholder="Quem fez" onChange={(e) => upd((c) => { c.tecnico = e.target.value; })} /></Campo>
              </div>
            </div>

            {/* Abas dos pares */}
            <div style={{ ...S.card, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              {D.pares.map((p, i) => (
                <Chip key={p.id} on={i === parIdx} onClick={() => setParIdx(i)}>{(p.modelo || "").trim() ? p.modelo.trim().slice(0, 22) : `Tênis ${i + 1}`} · {nFotosPar(p)} fotos</Chip>
              ))}
              <button type="button" onClick={() => { upd((c) => { c.pares.push(novoPar("")); }); setParIdx(D.pares.length); }} style={{ ...S.btn(false), borderStyle: "dashed" }}>+ Tênis</button>
              {D.pares.length > 1 && (
                <button type="button" onClick={() => { const i = parIdx; upd((c) => { c.pares.splice(i, 1); }); setParIdx(0); }} style={{ ...S.btn(false), color: "var(--rust)", borderColor: "transparent" }}>Remover este tênis</button>
              )}
            </div>

            <div style={S.card}>
              <h2 style={S.h2}>{(par.modelo || "").trim() || `Tênis ${parIdx + 1}`}</h2>
              <div style={S.grid}>
                <Campo label="Modelo" wide><input style={S.inp} value={par.modelo} placeholder="Ex.: Air Jordan 1 Mid" onChange={(e) => updPar((p) => { p.modelo = e.target.value; })} /></Campo>
                <Campo label="Cor"><input style={S.inp} value={par.cor} onChange={(e) => updPar((p) => { p.cor = e.target.value; })} /></Campo>
                <Campo label="Tamanho"><input style={S.inp} inputMode="numeric" value={par.tamanho} onChange={(e) => updPar((p) => { p.tamanho = e.target.value; })} /></Campo>
                <Campo label="Material"><input style={S.inp} list="rel-mats" value={par.material} onChange={(e) => updPar((p) => { p.material = e.target.value; })} /></Campo>
              </div>
              <datalist id="rel-mats">{MATERIAIS.map((m) => <option key={m}>{m}</option>)}</datalist>
            </div>

            <div style={S.card}>
              <h2 style={S.h2}>Como chegou</h2>
              <p style={S.d}>O diagnóstico de entrada. É o que justifica o resultado lá na frente.</p>
              <span style={S.lbl}>Estado geral</span>
              <div style={{ ...S.chips, marginBottom: 12 }}>
                {ESTADOS.map((e) => <Chip key={e} on={par.estado === e} onClick={() => updPar((p) => { p.estado = p.estado === e ? "" : e; })}>{e}</Chip>)}
              </div>
              <span style={S.lbl}>Pontos identificados</span>
              <div style={S.chips}>
                {par.diagOpts.map((t) => <Chip key={t} on={par.diag.includes(t)} onClick={() => updPar((p) => { p.diag = p.diag.includes(t) ? p.diag.filter((x) => x !== t) : [...p.diag, t]; })}>{t}</Chip>)}
              </div>
              <Adicionar placeholder="Outro ponto" onAdd={(v) => updPar((p) => { if (!p.diagOpts.includes(v)) p.diagOpts.push(v); if (!p.diag.includes(v)) p.diag.push(v); })} />
              <label style={{ display: "block", marginTop: 12 }}>
                <span style={S.lbl}>Observações da entrada</span>
                <textarea style={{ ...S.inp, minHeight: 70, resize: "vertical" }} value={par.diagObs} placeholder="Ex.: mancha escura na lateral interna do pé direito." onChange={(e) => updPar((p) => { p.diagObs = e.target.value; })} />
              </label>
            </div>

            <div style={S.card}>
              <h2 style={S.h2}>Área por área</h2>
              <p style={S.d}>Áreas sem foto e sem marcação ficam fora do PDF. Use “Adicionar detalhe” para closes, como uma mancha específica.</p>
              {par.areas.map((a) => (
                <div key={a.id} style={{ border: "1px solid var(--paper-line)", borderRadius: 10, padding: 12, marginBottom: 10, background: "#fff" }}>
                  <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 10 }}>
                    <input value={a.nome} aria-label="Nome da área" onChange={(e) => updArea(a.id, (x) => { x.nome = e.target.value; })} style={{ flex: 1, minWidth: 0, border: "none", fontFamily: "Manrope, Inter, sans-serif", fontWeight: 800, fontSize: 16, padding: "4px 0", background: "transparent", color: "var(--ink)" }} />
                    <button type="button" onClick={() => { [a.antes, a.depois].filter(Boolean).length && supabase.storage.from(BUCKET).remove([a.antes, a.depois].filter(Boolean)); updPar((p) => { p.areas = p.areas.filter((x) => x.id !== a.id); }); }} style={{ border: "none", background: "none", color: "var(--muted)", fontSize: 12.5, minHeight: 40, cursor: "pointer" }}>Remover</button>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 8 }}>
                    {["antes", "depois"].map((t) => (
                      <Slot key={t} tipo={t} path={a[t]} url={a[t] && urls[a[t]]} enviando={enviando[a.id + t]} onFile={(f) => subirFoto(a, t, f)} onLimpar={() => limparFoto(a, t)} />
                    ))}
                  </div>
                  <div style={S.sub}>O que foi feito</div>
                  <div style={S.chips}>
                    {a.opts.map((t) => <Chip key={t} on={a.procs.includes(t)} onClick={() => updArea(a.id, (x) => { x.procs = x.procs.includes(t) ? x.procs.filter((y) => y !== t) : [...x.procs, t]; })}>{t}</Chip>)}
                  </div>
                  <Adicionar placeholder="Outro procedimento" onAdd={(v) => updArea(a.id, (x) => { if (!x.opts.includes(v)) x.opts.push(v); if (!x.procs.includes(v)) x.procs.push(v); })} />
                  <div style={S.sub}>Resultado</div>
                  <div style={S.chips}>
                    {RES.map(([k, l]) => <Chip key={k} on={a.res === k} onClick={() => updArea(a.id, (x) => { x.res = x.res === k ? "" : k; })}>{l}</Chip>)}
                  </div>
                  <div style={S.sub}>Observação para o cliente</div>
                  <textarea style={{ ...S.inp, minHeight: 60, resize: "vertical" }} value={a.nota} placeholder="Opcional." onChange={(e) => updArea(a.id, (x) => { x.nota = e.target.value; })} />
                </div>
              ))}
              <Adicionar placeholder="Ex.: Close da mancha no bico" onAdd={(v) => updPar((p) => { p.areas.push(novaArea(v, "cab")); })} />
            </div>

            <div style={S.card}>
              <h2 style={S.h2}>O que o material permite</h2>
              <p style={S.d}>Seja transparente sobre o que não saiu e por quê. Toque numa frase pronta para inserir.</p>
              <div style={S.chips}>
                {LIM.map(([n, t]) => <Chip key={n} on={(D.limites || "").includes(t)} onClick={() => upd((c) => { if (!(c.limites || "").includes(t)) c.limites = ((c.limites || "").trim() ? c.limites.trim() + "\n" : "") + t; })}>+ {n}</Chip>)}
              </div>
              <textarea style={{ ...S.inp, minHeight: 100, marginTop: 10, resize: "vertical" }} value={D.limites} placeholder="Explique os limites deste par, se houver." onChange={(e) => upd((c) => { c.limites = e.target.value; })} />
            </div>

            <div style={S.card}>
              <h2 style={S.h2}>Cuidados e fechamento</h2>
              <span style={S.lbl}>Cuidados (um por linha)</span>
              <textarea style={{ ...S.inp, minHeight: 110, resize: "vertical" }} value={D.cuidados} onChange={(e) => upd((c) => { c.cuidados = e.target.value; })} />
              <span style={{ ...S.lbl, marginTop: 10 }}>Mensagem final</span>
              <textarea style={{ ...S.inp, minHeight: 70, resize: "vertical" }} value={D.msg} onChange={(e) => upd((c) => { c.msg = e.target.value; })} />
            </div>
          </>
        )}

        {erro && <div style={{ ...S.card, borderColor: "var(--rust)", color: "var(--rust)", fontWeight: 600 }}>{erro}</div>}
      </div>

      {D && (
        <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 1001, fontFamily: "Inter, sans-serif", background: "#FFFDF8", borderTop: "1px solid var(--paper-line)", padding: "10px 12px calc(10px + env(safe-area-inset-bottom))" }}>
          <div style={{ maxWidth: 780, margin: "0 auto", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {!pdf ? (
              <button type="button" onClick={gerar} disabled={gerando} style={{ ...S.acao(true), opacity: gerando ? 0.6 : 1 }}>{gerando ? "Montando PDF…" : "Gerar PDF"}</button>
            ) : (
              <>
                {podeCompartilhar && <button type="button" onClick={compartilhar} style={{ ...S.acao(true), background: "#1DA851" }}>Enviar PDF (WhatsApp)</button>}
                <button type="button" onClick={baixar} style={S.acao(!podeCompartilhar)}>Baixar PDF</button>
                {telefone && <a href={`https://wa.me/${telefone}?text=${encodeURIComponent(textoWhats)}`} target="_blank" rel="noreferrer" style={S.acao(false)}>Abrir conversa</a>}
              </>
            )}
            <span style={{ fontSize: 12, color: "var(--muted)", flex: "1 1 160px" }}>
              {pdf ? (podeCompartilhar ? "Toque em Enviar e escolha o WhatsApp do cliente." : "Baixe e anexe na conversa do cliente.") : "Tudo fica salvo sozinho. Pode fechar e voltar depois."}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
