import type { Customer } from "../db/types";
import { money, prettyDate, qty, round2 } from "../lib/format";
import { getSettings } from "../lib/settings";
import type { OrderDetail } from "./orders";

/**
 * Draws a simple invoice as a PNG (business name, address, phone, order, items, total),
 * so it can be pasted into WhatsApp as an image.
 */
const W = 1080;
const PAD = 72;
const FONT = '"Inter Variable", Inter, Arial, sans-serif';

type Ctx = CanvasRenderingContext2D;

function font(weight: number, size: number) {
  return `${weight} ${size}px ${FONT}`;
}

/** Splits text into lines that fit the width. */
function wrap(ctx: Ctx, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Lays the invoice out top to bottom. With ctx = null it only measures and returns the height. */
function layout(ctx: Ctx | null, detail: OrderDetail, customer: Customer | null): number {
  const s = getSettings();
  const cur = s.currency;
  const o = detail.order;
  const measure = ctx ?? (document.createElement("canvas").getContext("2d") as Ctx);
  let y = 110;

  const text = (str: string, x: number, yy: number, weight: number, size: number, align: CanvasTextAlign = "left", color = "#0a0a0a") => {
    if (!ctx) return;
    ctx.font = font(weight, size);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "alphabetic";
    ctx.fillText(str, x, yy);
  };
  const center = (str: string, yy: number, weight: number, size: number, color?: string) => text(str, W / 2, yy, weight, size, "center", color);
  const left = (str: string, yy: number, weight: number, size: number, color?: string) => text(str, PAD, yy, weight, size, "left", color);
  const right = (str: string, yy: number, weight: number, size: number, color?: string) => text(str, W - PAD, yy, weight, size, "right", color);
  const dashed = (yy: number) => {
    if (!ctx) return;
    ctx.save();
    ctx.strokeStyle = "#0a0a0a";
    ctx.lineWidth = 3;
    ctx.setLineDash([18, 12]);
    ctx.beginPath();
    ctx.moveTo(PAD, yy);
    ctx.lineTo(W - PAD, yy);
    ctx.stroke();
    ctx.restore();
  };
  const para = (str: string, weight: number, size: number, lineH: number, color?: string, align: "left" | "center" = "left") => {
    measure.font = font(weight, size);
    for (const l of wrap(measure, str, W - PAD * 2)) {
      if (align === "center") center(l, y, weight, size, color);
      else left(l, y, weight, size, color);
      y += lineH;
    }
  };

  // Header: business name, phone and address.
  center(s.businessName || "Print Press", y, 800, 66);
  y += 70;
  if (s.businessPhone) {
    center(`WhatsApp / Call: ${s.businessPhone}`, y, 500, 38);
    y += 50;
  }
  if (s.businessAddress) {
    para(s.businessAddress, 500, 34, 46, "#0a0a0a", "center");
  }
  y += 10;
  dashed(y);
  y += 60;

  // Invoice and order details.
  center("INVOICE", y, 800, 50);
  y += 62;
  left("Order", y, 700, 38);
  right(o.invoice_no ?? `#${o.id}`, y, 800, 38);
  y += 50;
  left("Date", y, 400, 36);
  right(prettyDate(o.order_date), y, 400, 36);
  y += 50;
  const lastPayment = detail.payments[detail.payments.length - 1];
  left("Payment", y, 400, 36);
  right(lastPayment?.payment_method ?? "—", y, 400, 36);
  y += 36;
  dashed(y);
  y += 58;

  // Customer.
  const name = customer?.name ?? o.customer_name ?? "Walk-in customer";
  left(name, y, 800, 42);
  y += 52;
  const phone = customer?.phone ?? o.customer_phone;
  if (phone) {
    left(phone, y, 400, 36);
    y += 46;
  }
  if (customer?.address) {
    para(customer.address, 400, 36, 46);
  }
  y += 14;
  dashed(y);
  y += 58;

  // Items.
  for (const it of detail.items) {
    left(it.product_name ?? "", y, 800, 38);
    y += 46;
    const variant = [it.variant_name, it.sku].filter(Boolean).join(" · ");
    if (variant) {
      left(variant, y, 400, 30, "#525252");
      y += 40;
    }
    left(`${qty(it.qty)} × ${money(it.unit_price, "").trim()}`, y, 400, 36);
    right(money(round2(it.subtotal), "").trim(), y, 800, 36);
    y += 62;
  }
  dashed(y);
  y += 56;

  // Totals.
  left("Subtotal", y, 400, 38);
  right(money(o.total_amount, cur), y, 400, 38);
  y += 52;
  if (o.discount > 0) {
    left("Discount", y, 400, 38);
    right(`− ${money(o.discount, cur)}`, y, 400, 38);
    y += 52;
  }
  y += 10;
  left("TOTAL", y + 20, 800, 64);
  right(money(o.net_amount, cur), y + 20, 800, 64);
  y += 84;

  const paid = round2(o.paid_amount);
  const due = round2(o.due_amount);
  if (due <= 0) {
    center("PAID — nothing to pay", y, 800, 40, "#047857");
  } else if (paid > 0) {
    center(`Paid ${money(paid, cur)} · Balance due ${money(due, cur)}`, y, 800, 38, "#b45309");
  } else {
    center(`Balance due ${money(due, cur)}`, y, 800, 40, "#b45309");
  }
  y += 56;
  dashed(y);
  y += 58;

  center("Thank you for your business!", y, 800, 40);
  y += 52;
  return y + 40;
}

/** Renders the invoice as a PNG file. */
export async function renderInvoicePng(detail: OrderDetail, customer: Customer | null): Promise<Blob> {
  try {
    await document.fonts.load(font(800, 40));
    await document.fonts.load(font(400, 40));
  } catch {
    // Fall back to the system font if the font cannot load.
  }
  const height = layout(null, detail, customer);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = Math.ceil(height);
  const ctx = canvas.getContext("2d") as Ctx;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  layout(ctx, detail, customer);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not create the image"))), "image/png"),
  );
}

/** Pakistani numbers: 0312... becomes 92312..., and the country code is kept as typed. */
export function whatsappNumber(raw: string | null | undefined): string {
  let d = (raw ?? "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = `92${d.slice(1)}`;
  return d;
}

/**
 * Copies the invoice image to the clipboard and opens WhatsApp Web with the
 * customer chat and a message already typed. The admin pastes the image with Ctrl+V.
 * If the clipboard is not allowed, the image is downloaded instead.
 */
export async function sendInvoiceToWhatsApp(detail: OrderDetail, customer: Customer | null): Promise<"copied" | "downloaded"> {
  const blob = await renderInvoicePng(detail, customer);
  let copied = false;
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    copied = true;
  } catch {
    copied = false;
  }
  if (!copied) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${detail.order.invoice_no ?? "invoice"}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const phone = whatsappNumber(customer?.phone ?? detail.order.customer_phone);
  const name = customer?.name ?? detail.order.customer_name ?? "";
  const msg = `Assalam o Alaikum${name ? ` ${name}` : ""}. Aap ka invoice ${detail.order.invoice_no ?? ""} tayyar hai. Shukriya.`;
  const url = phone
    ? `https://web.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(msg)}`
    : "https://web.whatsapp.com/";
  window.open(url, "_blank", "noopener");
  return copied ? "copied" : "downloaded";
}
