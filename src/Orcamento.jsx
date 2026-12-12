// Orçamento em PDF a partir de uma venda do sistema, para mandar ao cliente pelo WhatsApp.
import React, { useMemo, useState } from "react";
// O QR Code do Pix usa a biblioteca "qrcode" (carregada só na hora de gerar o PDF).

const CHAVE_PREFS = "ps-orcamento-prefs";

// ---------- Pix (chave CNPJ da PrimeStep) ----------
export const PIX_CNPJ = "60383980000180";
const PIX_NOME = "PRIMESTEP";
const PIX_CIDADE = "CUIABA";
export const cnpjFormatado = (c) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
function crc16(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
const campo = (id, v) => id + String(v.length).padStart(2, "0") + v;
// Código "Pix copia e cola" (BR Code estático) com o valor já preenchido.
export function pixCopiaECola(valor, txid) {
  const conta = campo("00", "BR.GOV.BCB.PIX") + campo("01", PIX_CNPJ);
  const ref = (String(txid || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 25)) || "***";
  const corpo =
    campo("00", "01") + campo("26", conta) + campo("52", "0000") + campo("53", "986") +
    (valor > 0 ? campo("54", Number(valor).toFixed(2)) : "") +
    campo("58", "BR") + campo("59", PIX_NOME) + campo("60", PIX_CIDADE) + campo("62", campo("05", ref)) + "6304";
  return corpo + crc16(corpo);
}
const brl = (n) => "R$ " + Number(n || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtData = (iso) => { const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
function somarDias(iso, n) {
  const [y, m, d] = String(iso).split("-").map(Number);
  const dt = new Date(y, m - 1, d + n);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}
function hoje() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
function lerPrefs() { try { return JSON.parse(localStorage.getItem(CHAVE_PREFS) || "{}"); } catch (e) { return {}; } }
function salvarPrefs(p) { try { localStorage.setItem(CHAVE_PREFS, JSON.stringify(p)); } catch (e) { /* sem armazenamento */ } }

// Números do orçamento a partir da venda: itens, desconto, total e o que já foi pago.
export function numerosDaVenda(v) {
  const itens = (v.itens || []).map((it) => ({ servico: it.servico, quantidade: Number(it.quantidade) || 1, valor: Number(it.valor) || 0 }));
  const subtotal = itens.length ? itens.reduce((s, it) => s + it.valor, 0) : Number(v.valor || 0);
  const total = v.valorPago != null ? Number(v.valorPago) : subtotal;
  const desconto = Math.max(0, Math.round((subtotal - total) * 100) / 100);
  const pago = v.status === "pago" ? total : v.status === "parcial" ? Number(v.entrada || 0) : 0;
  return { itens, subtotal, desconto, total, pago, falta: Math.max(0, total - pago) };
}

function montarPDF({ v, numero, cond, descricoes, pix }, jsPDF) {
  const N = numerosDaVenda(v);
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const W = 210, H = 297, M = 14, CW = W - 2 * M;
  const INK = [17, 17, 17], MUT = [110, 110, 104], LINE = [212, 212, 206], BG = [245, 245, 242], WH = [255, 255, 255];
  const fc = (c) => doc.setFillColor(...c), dc = (c) => doc.setDrawColor(...c), tc = (c) => doc.setTextColor(...c);
  const font = (s, w) => { doc.setFont("helvetica", w || "normal"); doc.setFontSize(s); };
  const cl = (s) => String(s || "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/[^\x00-\xFF]/g, "").trim();
  const split = (t, w) => doc.splitTextToSize(cl(t), w);
  let y;
  const bg = () => { fc(BG); doc.rect(0, 0, W, H, "F"); };
  const logo = (x, yy, k) => {
    font(19 * k, "bold"); tc(INK); const t = "primestep", tw = doc.getTextWidth(t);
    dc(INK); doc.setLineWidth(0.55 * k); doc.rect(x, yy, tw + 8 * k, 10.5 * k); doc.text(t, x + 4 * k, yy + 7.2 * k);
    font(5.3 * k, "normal"); doc.setCharSpace(1.05 * k); doc.text("PREMIUM SNEAKER CARE", x + 0.3 * k, yy + 15 * k); doc.setCharSpace(0);
  };
  const label = (t, x, yy, align) => { font(6.8, "bold"); tc(MUT); doc.setCharSpace(0.35); doc.text(cl(t).toUpperCase(), x, yy, align ? { align } : undefined); doc.setCharSpace(0); };
  const novaPagina = () => { doc.addPage(); bg(); logo(M, 9, 0.55); dc(LINE); doc.setLineWidth(0.3); doc.line(M, 21, W - M, 21); y = 29; };
  const ensure = (h) => { if (y + h > H - 17) novaPagina(); };
  const sec = (t) => { ensure(16); font(12.5, "bold"); tc(INK); doc.text(cl(t), M, y + 4.5); const w = doc.getTextWidth(cl(t)); dc(LINE); doc.setLineWidth(0.3); doc.line(M + w + 4, y + 3.2, W - M, y + 3.2); y += 10; };

  bg(); logo(M, 14, 1);
  font(7.5, "bold"); tc(MUT); doc.text("ORÇAMENTO", W - M, 17.5, { align: "right" });
  font(12, "bold"); tc(INK); doc.text(cl(numero), W - M, 24, { align: "right" });
  font(8.5, "normal"); tc(MUT); doc.text("Emitido em " + fmtData(cond.emissao), W - M, 29, { align: "right" });
  y = 46; font(25, "bold"); tc(INK); doc.text("Seu orçamento", M, y); y += 8;
  font(10, "normal"); tc(MUT);
  const nome1 = cl(v.cliente).split(" ")[0];
  const intro = split(`${nome1 ? nome1 + ", aqui" : "Aqui"} estão os serviços combinados para o seu par, com o valor de cada um e as condições. Qualquer dúvida, é só chamar a gente.`, CW);
  doc.text(intro, M, y); y += intro.length * 4.85 + 6;

  // Ficha
  const F = [["Cliente", v.cliente], ["Pares", cond.pares ? String(cond.pares) : ""], ["Válido até", fmtData(cond.validade)], ["Prazo de entrega", cond.prazo ? "até " + fmtData(cond.prazo) : ""]].filter((f) => cl(f[1]));
  const cw = (CW - 8) / Math.max(1, F.length);
  fc(WH); dc(LINE); doc.setLineWidth(0.3); doc.roundedRect(M, y, CW, 18, 2.5, 2.5, "FD");
  F.forEach((f, i) => { const x = M + 4 + i * cw; label(f[0], x, y + 7); font(10, "bold"); tc(INK); doc.text(split(f[1], cw - 4)[0], x, y + 12.5); });
  y += 26;

  // Itens
  sec("Serviços");
  const xQ = W - M - 42, xV = W - M - 4;
  fc(INK); doc.rect(M, y, CW, 8, "F");
  font(7, "bold"); tc(WH); doc.setCharSpace(0.35); doc.text("SERVIÇO", M + 4, y + 5.3); doc.text("QTD", xQ, y + 5.3, { align: "center" }); doc.text("VALOR", xV, y + 5.3, { align: "right" }); doc.setCharSpace(0);
  y += 8;
  N.itens.forEach((it, i) => {
    const desc = descricoes[it.servico] || "";
    font(8.5, "normal"); const dl = desc ? split(desc, xQ - M - 14) : [];
    const h = 9 + dl.length * 3.8 + (dl.length ? 2 : 0);
    ensure(h);
    fc(i % 2 ? [250, 250, 248] : WH); doc.rect(M, y, CW, h, "F");
    font(10.5, "bold"); tc(INK); doc.text(split(it.servico, xQ - M - 14)[0], M + 4, y + 6);
    if (dl.length) { font(8.5, "normal"); tc(MUT); doc.text(dl, M + 4, y + 10.3); }
    font(10, "normal"); tc(INK); doc.text(String(it.quantidade), xQ, y + 6, { align: "center" });
    font(10.5, "bold"); doc.text(brl(it.valor), xV, y + 6, { align: "right" });
    y += h; dc(LINE); doc.setLineWidth(0.2); doc.line(M, y, W - M, y);
  });
  if (!N.itens.length) { font(10, "normal"); tc(INK); fc(WH); doc.rect(M, y, CW, 10, "F"); doc.text("Serviço", M + 4, y + 6.5); doc.text(brl(N.subtotal), xV, y + 6.5, { align: "right" }); y += 10; }

  // Totais
  y += 5;
  const linhas = [];
  if (N.desconto > 0) { linhas.push(["Subtotal", brl(N.subtotal)]); linhas.push(["Desconto", "- " + brl(N.desconto)]); }
  ensure(linhas.length * 6 + 22 + (N.pago > 0 ? 14 : 0));
  const bx = W - M - 86;
  linhas.forEach(([a, b]) => { font(9.5, "normal"); tc(MUT); doc.text(a, bx + 4, y + 4); tc(INK); doc.text(b, xV, y + 4, { align: "right" }); y += 6; });
  fc(INK); doc.roundedRect(bx, y, 86, 15, 2.5, 2.5, "F");
  font(8, "bold"); tc([210, 210, 205]); doc.text("TOTAL", bx + 5, y + 9.3);
  font(16, "bold"); tc(WH); doc.text(brl(N.total), xV - 1, y + 10, { align: "right" });
  y += 19;
  if (N.pago > 0) {
    font(9.5, "normal"); tc(MUT); doc.text(N.falta > 0 ? "Sinal já pago" : "Pagamento", bx + 4, y + 4); tc(INK); doc.text(N.falta > 0 ? brl(N.pago) : "confirmado", xV, y + 4, { align: "right" }); y += 6;
    if (N.falta > 0) { font(9.5, "bold"); tc(INK); doc.text("Falta pagar", bx + 4, y + 4); doc.text(brl(N.falta), xV, y + 4, { align: "right" }); y += 6; }
  }
  y += 3;

  // Pix: QR Code + chave + copia e cola, com o valor que falta pagar.
  if (pix) {
    ensure(62);
    font(12.5, "bold"); tc(INK); doc.text("Pague com Pix", M, y + 4.5); const w0 = doc.getTextWidth("Pague com Pix"); dc(LINE); doc.setLineWidth(0.3); doc.line(M + w0 + 4, y + 3.2, W - M, y + 3.2); y += 10;
    const q = 44, bh = 50;
    fc(WH); dc(INK); doc.setLineWidth(0.35); doc.roundedRect(M, y, CW, bh, 2.5, 2.5, "FD");
    try { doc.addImage(pix.qr, "PNG", M + 3, y + 3, q, q); } catch (e) { /* sem QR */ }
    const tx = M + q + 8, tw = W - M - tx - 5;
    label("Valor", tx, y + 7); font(15, "bold"); tc(INK); doc.text(brl(pix.valor), tx, y + 14);
    label("Chave Pix (CNPJ)", tx, y + 21); font(10.5, "bold"); tc(INK); doc.text(cnpjFormatado(PIX_CNPJ) + "  ·  PrimeStep", tx, y + 26.5);
    label("Pix copia e cola", tx, y + 33); font(6.6, "normal"); tc(INK);
    doc.text(doc.splitTextToSize(pix.codigo, tw).slice(0, 4), tx, y + 37.5);
    y += bh + 4;
    font(8.5, "normal"); tc(MUT); doc.text("Abra o app do banco, escolha Pix > Ler QR Code, ou copie o código acima e cole em Pix copia e cola.", M, y + 1);
    y += 8;
  }

  // Condições
  const C = [["Forma de pagamento", cond.pagamento], ["Observações", cond.obs]].filter((c) => cl(c[1]));
  if (C.length) {
    sec("Condições");
    C.forEach(([a, b]) => { font(9.5, "normal"); const l = split(b, CW); ensure(l.length * 4.5 + 8); label(a, M, y + 2); font(9.5, "normal"); tc(INK); doc.text(l, M, y + 7); y += l.length * 4.5 + 6; });
  }

  // Fechamento
  font(11, "bold"); const fl = split("Para aprovar, é só responder esta mensagem no WhatsApp. A gente combina a coleta e cuida do resto.", CW - 12);
  const bh = fl.length * 5 + 10; ensure(bh);
  fc(INK); doc.roundedRect(M, y, CW, bh, 2.5, 2.5, "F"); font(11, "bold"); tc(WH); doc.text(fl, M + 6, y + 7.5);

  const n = doc.getNumberOfPages();
  for (let pg = 1; pg <= n; pg++) {
    doc.setPage(pg); dc(LINE); doc.setLineWidth(0.3); doc.line(M, H - 12, W - M, H - 12);
    font(7.5, "normal"); tc(MUT); doc.text("PrimeStep  ·  Premium Sneaker Care  ·  @primestepsneakers", M, H - 7.5); doc.text(`Página ${pg} de ${n}`, W - M, H - 7.5, { align: "right" });
  }
  return doc;
}


// ---------- Imagem (PNG) do orçamento: aparece direto na conversa do WhatsApp ----------
async function montarImagem({ v, numero, cond, descricoes, pix }) {
  const N = numerosDaVenda(v);
  try { await Promise.all(["800 40px Manrope", "700 30px Inter", "400 24px Inter"].map((f) => document.fonts.load(f))); } catch (e) { /* usa a fonte do sistema */ }
  const W = 1080, P = 64, CW = W - 2 * P;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = 5000;
  const c = cv.getContext("2d");
  const INK = "#111111", MUT = "#6E6E68", LINE = "#D4D4CE", BG = "#F5F5F2", WH = "#FFFFFF";
  const T = (s, x, y, { f = "400 26px Inter, Arial, sans-serif", cor = INK, al = "left", esp = 0 } = {}) => {
    c.font = f; c.fillStyle = cor; c.textAlign = al; c.textBaseline = "alphabetic";
    if (!esp) { c.fillText(s, x, y); return c.measureText(s).width; }
    let w = 0; for (const ch of s) w += c.measureText(ch).width + esp;
    let xx = al === "right" ? x - w : x; c.textAlign = "left";
    for (const ch of s) { c.fillText(ch, xx, y); xx += c.measureText(ch).width + esp; }
    return w;
  };
  const quebra = (s, w, f) => { c.font = f; const out = []; let l = ""; String(s || "").split(/\s+/).forEach((p) => { const t = l ? l + " " + p : p; if (c.measureText(t).width > w && l) { out.push(l); l = p; } else l = t; }); if (l) out.push(l); return out; };
  const rr = (x, y, w, h, r, fill, stroke) => { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = 2; c.stroke(); } };
  const ROT = "700 19px Inter, Arial, sans-serif";

  c.fillStyle = BG; c.fillRect(0, 0, W, cv.height);
  // Logo
  c.font = "800 50px Manrope, Inter, Arial, sans-serif"; const lw = c.measureText("primestep").width;
  c.strokeStyle = INK; c.lineWidth = 3.5; c.strokeRect(P, 56, lw + 44, 74);
  T("primestep", P + 22, 108, { f: "800 50px Manrope, Inter, Arial, sans-serif" });
  T("PREMIUM SNEAKER CARE", P + 2, 162, { f: "500 15px Inter, Arial, sans-serif", esp: 5 });
  T("ORÇAMENTO", W - P, 78, { f: ROT, cor: MUT, al: "right", esp: 2 });
  T(numero, W - P, 116, { f: "700 32px Inter, Arial, sans-serif", al: "right" });
  T("Emitido em " + fmtData(cond.emissao), W - P, 152, { f: "400 22px Inter, Arial, sans-serif", cor: MUT, al: "right" });

  let y = 262;
  T("Seu orçamento", P, y, { f: "800 76px Manrope, Inter, Arial, sans-serif" });
  y += 50; T("Para " + v.cliente, P, y, { f: "500 30px Inter, Arial, sans-serif", cor: MUT });
  y += 44;

  // Ficha
  const F = [["Pares", cond.pares ? String(cond.pares) : ""], ["Prazo de entrega", cond.prazo ? "até " + fmtData(cond.prazo) : ""], ["Válido até", fmtData(cond.validade)]].filter((f) => f[1]);
  if (F.length) {
    rr(P, y, CW, 118, 20, WH, LINE);
    const cw = CW / F.length;
    F.forEach(([a, b], i) => { const x = P + 32 + i * cw; T(a.toUpperCase(), x, y + 46, { f: ROT, cor: MUT, esp: 1.5 }); T(b, x, y + 88, { f: "700 32px Inter, Arial, sans-serif" }); });
    y += 150;
  }

  // Itens
  T("SERVIÇOS", P, y + 10, { f: ROT, cor: MUT, esp: 2 }); y += 30;
  rr(P, y, CW, 10, 0, null, null);
  const fNome = "700 32px Inter, Arial, sans-serif", fDesc = "400 23px Inter, Arial, sans-serif";
  const itens = N.itens.length ? N.itens : [{ servico: "Serviço", quantidade: 1, valor: N.subtotal }];
  const alturas = itens.map((it) => { const d = quebra(descricoes[it.servico] || "", CW - 64, fDesc).slice(0, 3); return { d, h: 74 + d.length * 32 }; });
  rr(P, y, CW, alturas.reduce((s, a) => s + a.h, 0) + 8, 20, WH, LINE);
  y += 4;
  itens.forEach((it, i) => {
    const { d, h } = alturas[i];
    const nw = T(it.servico, P + 32, y + 52, { f: fNome });
    if (it.quantidade > 1) T("x" + it.quantidade, P + 32 + nw + 14, y + 52, { f: "600 26px Inter, Arial, sans-serif", cor: MUT });
    T(brl(it.valor), W - P - 32, y + 52, { f: fNome, al: "right" });
    d.forEach((l, k) => T(l, P + 32, y + 88 + k * 32, { f: fDesc, cor: MUT }));
    y += h;
    if (i < itens.length - 1) { c.fillStyle = LINE; c.fillRect(P + 32, y, CW - 64, 2); }
  });
  y += 30;

  // Totais
  if (N.desconto > 0) {
    T("Subtotal", P + 32, y + 26, { f: "400 26px Inter, Arial, sans-serif", cor: MUT }); T(brl(N.subtotal), W - P - 32, y + 26, { f: "500 26px Inter, Arial, sans-serif", al: "right" }); y += 42;
    T("Desconto", P + 32, y + 26, { f: "400 26px Inter, Arial, sans-serif", cor: MUT }); T("- " + brl(N.desconto), W - P - 32, y + 26, { f: "500 26px Inter, Arial, sans-serif", al: "right" }); y += 50;
  }
  rr(P, y, CW, 124, 20, INK);
  T("TOTAL", P + 36, y + 74, { f: "700 22px Inter, Arial, sans-serif", cor: "#CFCFCA", esp: 3 });
  T(brl(N.total), W - P - 36, y + 84, { f: "800 64px Manrope, Inter, Arial, sans-serif", cor: WH, al: "right" });
  y += 124;
  if (N.pago > 0) {
    y += 20;
    if (N.falta > 0) {
      T("Sinal já pago", P + 32, y + 26, { f: "400 26px Inter, Arial, sans-serif", cor: MUT }); T(brl(N.pago), W - P - 32, y + 26, { f: "500 26px Inter, Arial, sans-serif", al: "right" }); y += 42;
      T("Falta pagar", P + 32, y + 26, { f: "700 28px Inter, Arial, sans-serif" }); T(brl(N.falta), W - P - 32, y + 26, { f: "700 28px Inter, Arial, sans-serif", al: "right" }); y += 30;
    } else { T("Pagamento confirmado", P + 32, y + 26, { f: "700 26px Inter, Arial, sans-serif" }); y += 30; }
  }
  y += 40;

  // Pix
  if (pix) {
    const q = 300, bh = q + 48;
    rr(P, y, CW, bh, 20, WH, INK);
    const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = pix.qr; });
    c.imageSmoothingEnabled = false; c.drawImage(im, P + 24, y + 24, q, q); c.imageSmoothingEnabled = true;
    const tx = P + q + 64;
    T("PAGUE COM PIX", tx, y + 66, { f: ROT, cor: MUT, esp: 2 });
    T(brl(pix.valor), tx, y + 128, { f: "800 56px Manrope, Inter, Arial, sans-serif" });
    T("CHAVE PIX (CNPJ)", tx, y + 186, { f: ROT, cor: MUT, esp: 2 });
    T(cnpjFormatado(PIX_CNPJ), tx, y + 226, { f: "700 32px Inter, Arial, sans-serif" });
    quebra("Abra o app do banco, escolha Pix e aponte a câmera para o QR Code.", W - P - 32 - tx, "400 22px Inter, Arial, sans-serif").slice(0, 2)
      .forEach((l, k) => T(l, tx, y + 276 + k * 30, { f: "400 22px Inter, Arial, sans-serif", cor: MUT }));
    y += bh + 40;
  }

  // Condições
  [["Forma de pagamento", cond.pagamento], ["Observações", cond.obs]].filter((x) => String(x[1] || "").trim()).forEach(([a, b]) => {
    T(a.toUpperCase(), P, y + 10, { f: ROT, cor: MUT, esp: 2 }); y += 20;
    quebra(b, CW, "400 27px Inter, Arial, sans-serif").forEach((l) => { y += 38; T(l, P, y, { f: "400 27px Inter, Arial, sans-serif" }); });
    y += 34;
  });

  // Rodapé
  y += 6;
  const fl = quebra("Para aprovar, é só responder esta mensagem. A gente combina a coleta e cuida do resto.", CW - 72, "700 30px Inter, Arial, sans-serif");
  const fh = fl.length * 42 + 96;
  rr(P, y, CW, fh, 20, INK);
  fl.forEach((l, k) => T(l, P + 36, y + 58 + k * 42, { f: "700 30px Inter, Arial, sans-serif", cor: WH }));
  T("@primestepsneakers", P + 36, y + fh - 30, { f: "500 23px Inter, Arial, sans-serif", cor: "#CFCFCA" });
  y += fh + P;

  const out = document.createElement("canvas"); out.width = W; out.height = Math.ceil(y);
  out.getContext("2d").drawImage(cv, 0, 0);
  return await new Promise((ok) => out.toBlob(ok, "image/png"));
}

const S = {
  overlay: { position: "fixed", inset: 0, background: "rgba(23,20,15,.55)", zIndex: 1000, overflowY: "auto", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "16px 10px" },
  box: { width: "100%", maxWidth: 520, background: "var(--paper)", borderRadius: 10, fontFamily: "Inter, sans-serif", color: "var(--ink)", overflow: "hidden" },
  lbl: { fontSize: 11, fontWeight: 600, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--muted)", display: "block", marginBottom: 4 },
  inp: { width: "100%", boxSizing: "border-box", fontFamily: "Inter, sans-serif", fontSize: 16, padding: "10px 11px", borderRadius: 6, border: "1px solid var(--paper-line)", background: "#fff", color: "var(--ink)" },
  acao: (prim, cor) => ({ border: prim ? "none" : "1px solid var(--paper-line)", background: prim ? (cor || "var(--ink)") : "#fff", color: prim ? "#fff" : "var(--ink)", borderRadius: 8, padding: "0 16px", minHeight: 46, fontSize: 14.5, fontWeight: 700, cursor: "pointer", fontFamily: "Inter, sans-serif", textDecoration: "none", display: "inline-flex", alignItems: "center", justifyContent: "center" }),
};

export function OrcamentoModal({ venda: v, codigo, pares, prazoSugerido, telefone, descricoes = {}, onClose }) {
  const prefs = useMemo(lerPrefs, []);
  const N = numerosDaVenda(v);
  const emissao = hoje();
  const [validadeDias, setValidadeDias] = useState(String(prefs.validadeDias || 7));
  const [prazo, setPrazo] = useState(prazoSugerido || somarDias(v.data || emissao, 5));
  const [pagamento, setPagamento] = useState(prefs.pagamento || "");
  const [obs, setObs] = useState("");
  const [pdf, setPdf] = useState(null); // arquivo gerado: imagem ou PDF
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState("");
  // Pix: vai com o que falta pagar. Venda já marcada como paga começa sem Pix (dá para ligar).
  const valorPix = N.falta > 0.009 ? N.falta : N.total;
  const [comPix, setComPix] = useState(N.falta > 0.009);
  const [copiado, setCopiado] = useState(false);
  const codigoPix = useMemo(() => pixCopiaECola(valorPix, codigo || "PRIMESTEP"), [valorPix, codigo]);
  const validade = somarDias(emissao, Math.max(1, parseInt(validadeDias, 10) || 7));
  const numero = codigo ? `Orçamento ${codigo}` : `Orçamento ${fmtData(v.data || emissao).slice(0, 5)}`;
  const nome1 = String(v.cliente || "").split(" ")[0];

  const mudou = (fn) => (e) => { fn(e.target.value); setPdf(null); };
  const nomeArquivo = ["PrimeStep", "Orcamento", codigo, v.cliente].filter(Boolean).join(" - ").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ._-]/g, "").replace(/\s+/g, " ").trim().slice(0, 100) + ".pdf";

  const texto = [
    `Oi, ${nome1}! Segue o orçamento da PrimeStep:`,
    "",
    ...N.itens.map((it) => `• ${it.servico}${it.quantidade > 1 ? ` (x${it.quantidade})` : ""}: ${brl(it.valor)}`),
    ...(N.desconto > 0 ? ["", `Desconto: - ${brl(N.desconto)}`] : []),
    "",
    `*Total: ${brl(N.total)}*`,
    ...(N.pago > 0 && N.falta > 0 ? [`Sinal pago: ${brl(N.pago)} · falta ${brl(N.falta)}`] : []),
    prazo ? `Prazo de entrega: até ${fmtData(prazo)}` : null,
    pagamento.trim() ? `Pagamento: ${pagamento.trim()}` : null,
    `Válido até ${fmtData(validade)}`,
    ...(obs.trim() ? ["", obs.trim()] : []),
    ...(comPix ? ["", `*Pix ${brl(valorPix)}*`, `Chave CNPJ: ${cnpjFormatado(PIX_CNPJ)}`] : []),
    "",
    "Para aprovar, é só responder aqui que a gente combina a coleta.",
  ].filter((l) => l !== null).join("\n").replace(/\n{3,}/g, "\n\n").trim();

  async function gerar(tipo) {
    setGerando(tipo); setErro("");
    salvarPrefs({ validadeDias: parseInt(validadeDias, 10) || 7, pagamento: pagamento.trim() });
    try {
      const QR = comPix ? await import("qrcode") : null;
      const pix = comPix ? { valor: valorPix, codigo: codigoPix, qr: await (QR.default || QR).toDataURL(codigoPix, { margin: 1, width: 600, errorCorrectionLevel: "M" }) } : null;
      const dados = { v, numero, descricoes, pix, cond: { emissao, validade, prazo, pagamento, obs, pares } };
      if (tipo === "imagem") {
        const blob = await montarImagem(dados);
        setPdf(new File([blob], nomeArquivo.replace(/\.pdf$/, ".png"), { type: "image/png" }));
      } else {
        const { jsPDF } = await import("jspdf");
        setPdf(new File([montarPDF(dados, jsPDF).output("blob")], nomeArquivo, { type: "application/pdf" }));
      }
    } catch (e) { setErro("Não consegui montar o orçamento. Tente de novo."); }
    setGerando(false);
  }
  const ehImagem = pdf && pdf.type === "image/png";
  const [previa, setPrevia] = useState(null);
  React.useEffect(() => { if (!ehImagem) { setPrevia(null); return; } const u = URL.createObjectURL(pdf); setPrevia(u); return () => URL.revokeObjectURL(u); }, [pdf]);
  const podeCompartilhar = pdf && typeof navigator !== "undefined" && navigator.canShare && navigator.canShare({ files: [pdf] });
  async function compartilhar() { try { await navigator.share({ files: [pdf], title: "Orçamento PrimeStep" }); } catch (e) { /* cancelou */ } }
  function baixar() {
    const u = URL.createObjectURL(pdf), a = document.createElement("a");
    a.href = u; a.download = pdf.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
  }

  return (
    <div style={S.overlay} role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={S.box}>
        <div style={{ background: "var(--ink)", color: "var(--paper)", padding: "12px 16px", display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11, opacity: 0.7, letterSpacing: ".06em", textTransform: "uppercase" }}>{numero}</div>
            <div style={{ fontFamily: "Manrope, Inter, sans-serif", fontWeight: 800, fontSize: 17, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{v.cliente}</div>
          </div>
          <button type="button" onClick={onClose} style={{ background: "none", border: "1px solid rgba(255,255,255,.35)", color: "var(--paper)", borderRadius: 8, minHeight: 40, padding: "0 12px", cursor: "pointer", fontWeight: 600 }}>Fechar</button>
        </div>

        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Resumo da venda, como vai no orçamento */}
          <div style={{ background: "#FFFDF8", border: "1px solid var(--paper-line)", borderRadius: 8, padding: "10px 12px" }}>
            {N.itens.map((it, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 14, padding: "5px 0", borderBottom: "1px solid var(--paper-line)" }}>
                <span>{it.servico}{it.quantidade > 1 ? ` (x${it.quantidade})` : ""}</span>
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 600 }}>{brl(it.valor)}</span>
              </div>
            ))}
            {N.desconto > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, padding: "5px 0", color: "var(--muted)" }}>
                <span>Desconto</span><span style={{ fontFamily: "'JetBrains Mono', monospace" }}>- {brl(N.desconto)}</span>
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", paddingTop: 8 }}>
              <strong style={{ fontSize: 14 }}>Total</strong>
              <strong style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 22 }}>{brl(N.total)}</strong>
            </div>
            {N.pago > 0 && N.falta > 0 && <div style={{ fontSize: 12.5, color: "var(--muted)", textAlign: "right" }}>Sinal pago {brl(N.pago)} · falta {brl(N.falta)}</div>}
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>Valores puxados da venda. Para mudar, edite a venda.</div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 10 }}>
            <label><span style={S.lbl}>Prazo de entrega</span><input type="date" style={S.inp} value={prazo} onChange={mudou(setPrazo)} /></label>
            <label><span style={S.lbl}>Válido por (dias)</span><input inputMode="numeric" style={S.inp} value={validadeDias} onChange={mudou(setValidadeDias)} /></label>
          </div>
          <label><span style={S.lbl}>Forma de pagamento</span><input style={S.inp} value={pagamento} placeholder="Ex.: Pix ou cartão" onChange={mudou(setPagamento)} /></label>
          <label><span style={S.lbl}>Observações (opcional)</span><textarea style={{ ...S.inp, minHeight: 64, resize: "vertical" }} value={obs} placeholder="Ex.: coleta e entrega inclusas." onChange={mudou(setObs)} /></label>

          {/* Pix */}
          <div style={{ background: "#FFFDF8", border: `1px solid ${comPix ? "var(--ink)" : "var(--paper-line)"}`, borderRadius: 8, padding: "10px 12px" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", minHeight: 36 }}>
              <input type="checkbox" checked={comPix} onChange={(e) => { setComPix(e.target.checked); setPdf(null); }} style={{ width: 20, height: 20 }} />
              <span style={{ fontWeight: 700, fontSize: 14.5 }}>Cobrar com Pix: {brl(valorPix)}</span>
            </label>
            <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>
              {comPix
                ? `QR Code e Pix copia e cola na chave CNPJ ${cnpjFormatado(PIX_CNPJ)}, já com o valor${N.pago > 0 && N.falta > 0 ? " que falta pagar" : ""}.`
                : N.falta > 0.009 ? "Sem Pix neste orçamento." : "A venda está marcada como paga, por isso o Pix veio desligado."}
            </div>
            {comPix && (
              <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(codigoPix); setCopiado(true); setTimeout(() => setCopiado(false), 2000); } catch (e) { setErro("Não consegui copiar o código."); } }} style={{ ...S.acao(false), minHeight: 40, fontSize: 13, marginTop: 8 }}>
                {copiado ? "Copiado ✓" : "Copiar Pix copia e cola"}
              </button>
            )}
          </div>

          {erro && <div style={{ color: "var(--rust)", fontWeight: 600, fontSize: 13 }}>{erro}</div>}

          {previa && <img src={previa} alt="Prévia do orçamento" style={{ width: "100%", borderRadius: 8, border: "1px solid var(--paper-line)" }} />}

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {!pdf ? (
              <>
                <button type="button" onClick={() => gerar("imagem")} disabled={!!gerando} style={{ ...S.acao(true), opacity: gerando ? 0.6 : 1 }}>{gerando === "imagem" ? "Montando imagem…" : "Gerar imagem do orçamento"}</button>
                <button type="button" onClick={() => gerar("pdf")} disabled={!!gerando} style={{ ...S.acao(false), opacity: gerando ? 0.6 : 1 }}>{gerando === "pdf" ? "Montando PDF…" : "Gerar em PDF"}</button>
              </>
            ) : (
              <>
                {podeCompartilhar
                  ? <button type="button" onClick={compartilhar} style={S.acao(true, "#1DA851")}>Enviar {ehImagem ? "imagem" : "PDF"} (WhatsApp)</button>
                  : <button type="button" onClick={baixar} style={S.acao(true)}>Baixar {ehImagem ? "imagem" : "PDF"}</button>}
                <button type="button" onClick={() => setPdf(null)} style={{ ...S.acao(false), minHeight: 40, fontSize: 13 }}>Voltar</button>
              </>
            )}
            {telefone ? (
              <a href={`https://wa.me/${telefone}?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer" style={{ ...S.acao(false), minHeight: 40, fontSize: 13 }}>Mandar só em texto no WhatsApp</a>
            ) : null}
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              {pdf ? (podeCompartilhar ? "Toque em Enviar e escolha a conversa do cliente." : "Baixe e anexe na conversa do cliente.") : "A imagem aparece direto na conversa do cliente, com o QR Code do Pix."}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
