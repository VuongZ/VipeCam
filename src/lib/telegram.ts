import { dateLabel, money } from "@/lib/utils";

export type NewBookingNotification = {
  rentalCode: string;
  customerName: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  cameraName: string;
  priceName: string;
  quantity: number;
  startDate: string;
  endDate: string;
  subtotal: number;
  deposit: number;
  totalAmount: number;
  note?: string | null;
};

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function formatBookingMessage(order: NewBookingNotification) {
  const lines = [
    `📸 <b>Đơn thuê mới: ${escapeHtml(order.rentalCode)}</b>`,
    "",
    `👤 Khách hàng: ${escapeHtml(order.customerName)}`,
  ];

  if (order.customerPhone) {
    lines.push(`📞 Zalo/SĐT: ${escapeHtml(order.customerPhone)}`);
  }
  if (order.customerEmail) {
    lines.push(`✉️ Email: ${escapeHtml(order.customerEmail)}`);
  }

  lines.push(
    "",
    `📷 Thiết bị: ${escapeHtml(order.cameraName)} × ${order.quantity}`,
    `📦 Gói thuê: ${escapeHtml(order.priceName)}`,
    `📅 Thời gian: ${dateLabel(order.startDate)} → ${dateLabel(order.endDate)}`,
    "",
    `💰 Tiền thuê: ${money(order.subtotal)}`,
    `🔒 Tiền cọc: ${money(order.deposit)}`,
    `💵 Tổng cộng: <b>${money(order.totalAmount)}</b>`,
  );

  if (order.note?.trim()) {
    lines.push(`📝 Ghi chú: ${escapeHtml(order.note.trim())}`);
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "");
  if (appUrl && /^https?:\/\//.test(appUrl)) {
    lines.push("", `👉 <a href="${appUrl}/admin/rentals">Xem đơn trong Admin</a>`);
  }

  return lines.join("\n");
}

export async function sendTelegramMessage(text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const rawChatIds = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !rawChatIds) return;

  const chatIds = rawChatIds
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  if (!chatIds.length) return;

  const url = `https://api.telegram.org/bot${token}/sendMessage`;

  await Promise.all(
    chatIds.map(async (chatId) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text,
            parse_mode: "HTML",
            disable_web_page_preview: true,
          }),
          signal: controller.signal,
        });
        if (!res.ok) {
          console.error(
            `[telegram] sendMessage failed (${res.status}):`,
            await res.text().catch(() => ""),
          );
        } else {
          await res.body?.cancel();
        }
      } catch (error) {
        console.error("[telegram] sendMessage error:", error);
      } finally {
        clearTimeout(timer);
      }
    }),
  );
}

export async function notifyNewBooking(order: NewBookingNotification) {
  await sendTelegramMessage(formatBookingMessage(order));
}

export async function sendTelegramDocument(file: {
  filename: string;
  content: Uint8Array;
  mimeType: string;
  caption?: string;
}) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const rawChatIds = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !rawChatIds) {
    throw new Error(
      "Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID for Telegram document upload.",
    );
  }

  const chatIds = rawChatIds
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  if (!chatIds.length) {
    throw new Error("TELEGRAM_CHAT_ID is empty.");
  }

  const url = `https://api.telegram.org/bot${token}/sendDocument`;

  for (const chatId of chatIds) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const form = new FormData();
      form.append("chat_id", chatId);
      if (file.caption) {
        form.append("caption", file.caption);
        form.append("parse_mode", "HTML");
      }
      const bytes = new Uint8Array(file.content);
      form.append(
        "document",
        new Blob([bytes], { type: file.mimeType }),
        file.filename,
      );

      const res = await fetch(url, {
        method: "POST",
        body: form,
        signal: controller.signal,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(
          `Telegram sendDocument failed (${res.status}) for chat ${chatId}: ${body}`,
        );
      }
      await res.body?.cancel();
    } finally {
      clearTimeout(timer);
    }
  }
}
