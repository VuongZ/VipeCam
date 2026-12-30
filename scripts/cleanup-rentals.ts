import "../src/lib/load-env";
import ExcelJS from "exceljs";
import { closeDatabase } from "../src/db";
import { sendTelegramDocument } from "../src/lib/telegram";
import { dateLabel, statusLabels } from "../src/lib/utils";
import { deleteRentalsByIds, findExpiredRentals } from "../src/services/booking";
import { todayInVietnam } from "../src/services/booking-rules";

function formatDateTimeVietnam(value: Date | string) {
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

async function buildExcelBuffer(
  rows: Awaited<ReturnType<typeof findExpiredRentals>>["rentals"],
) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "VipeCam";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Đơn thuê đã xóa", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.columns = [
    { header: "STT", key: "index", width: 6 },
    { header: "Mã đơn", key: "rentalCode", width: 18 },
    { header: "Trạng thái", key: "status", width: 16 },
    { header: "Khách hàng", key: "customerName", width: 22 },
    { header: "Zalo/SĐT", key: "phone", width: 15 },
    { header: "Email", key: "email", width: 26 },
    { header: "Thiết bị", key: "items", width: 38 },
    { header: "Ngày nhận", key: "startDate", width: 13 },
    { header: "Ngày trả", key: "endDate", width: 13 },
    { header: "Tiền thuê (đ)", key: "subtotal", width: 15 },
    { header: "Tiền cọc (đ)", key: "deposit", width: 15 },
    { header: "Tổng cộng (đ)", key: "totalAmount", width: 16 },
    { header: "Ghi chú", key: "note", width: 30 },
    { header: "Ngày tạo", key: "createdAt", width: 18 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };
  headerRow.alignment = { vertical: "middle", horizontal: "center" };

  rows.forEach((row, idx) => {
    const itemsText = row.items
      .map((item) => `${item.cameraName} × ${item.quantity} (${item.priceName})`)
      .join("\n");

    sheet.addRow({
      index: idx + 1,
      rentalCode: row.rentalCode,
      status: statusLabels[row.status] ?? row.status,
      customerName: row.customerName,
      phone: row.phone ?? "",
      email: row.email,
      items: itemsText,
      startDate: dateLabel(row.startDate),
      endDate: dateLabel(row.endDate),
      subtotal: row.subtotal,
      deposit: row.deposit,
      totalAmount: row.totalAmount,
      note: row.note ?? "",
      createdAt: formatDateTimeVietnam(row.createdAt),
    });
  });

  for (const key of ["subtotal", "deposit", "totalAmount"]) {
    sheet.getColumn(key).numFmt = "#,##0";
  }
  sheet.getColumn("items").alignment = { wrapText: true };
  sheet.getColumn("note").alignment = { wrapText: true };

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(arrayBuffer);
}

async function main() {
  const { cutoffDate, rentals: expired } = await findExpiredRentals(2);
  if (!expired.length) {
    console.log(`No expired rentals found with end_date < ${cutoffDate}.`);
    return;
  }

  const today = todayInVietnam();
  const filename = `vipecam-don-da-xoa-${today}.xlsx`;
  const content = await buildExcelBuffer(expired);
  const caption = [
    `📦 <b>Sao lưu trước khi xóa: ${expired.length} đơn thuê</b>`,
    `🗓️ Các đơn có ngày trả trước <b>${dateLabel(cutoffDate)}</b> (quá 2 tháng).`,
  ].join("\n");

  // Always upload backup to Telegram first; abort deletion if upload fails.
  await sendTelegramDocument({
    filename,
    content,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    caption,
  });

  const deletedCount = await deleteRentalsByIds(expired.map((r) => r.id));
  console.log(
    `Backed up ${filename} to Telegram and deleted ${deletedCount} expired rental(s) with end_date < ${cutoffDate}.`,
  );
}

main()
  .catch((error) => {
    console.error("Failed to clean up expired rentals:", error);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
